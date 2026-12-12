// Transactional email for Quorum members (EDI-49): provider adapter, outbox queue with
// retries, event scanners and signed one-click unsubscribe tokens.
// Notification categories only; essential security email must NOT go through this queue.
import {createHmac, randomUUID, timingSafeEqual} from 'node:crypto';
import type {Database} from './db';
import {
  isEmailCategory,
  renderEmail,
  subjectFor,
  type EmailCategory,
  type EmailPayload,
} from './email-templates';

export {emailCategories, isEmailCategory, type EmailCategory} from './email-templates';

const dayMs = 24 * 60 * 60 * 1000;
export const maxAttempts = 5;
export const proxyReminderSteps = [7, 3, 1] as const;
export const proposalReminderDays = 3;
const announceWindowDays = 14;
const staleSendingMs = 10 * 60 * 1000;

// ---------------------------------------------------------------- configuration

function env(name: string) {
  return Bun.env[name]?.trim() || undefined;
}

export function appBaseUrl() {
  const base = env('APP_URL') ?? env('BETTER_AUTH_URL') ?? `http://localhost:${env('PORT') ?? '3000'}`;
  return base.replace(/\/+$/, '');
}

function tokenSecret() {
  const secret = env('EMAIL_TOKEN_SECRET') ?? env('BETTER_AUTH_SECRET');
  if (secret) return secret;
  if (Bun.env.NODE_ENV === 'production') {
    throw new Error('EMAIL_TOKEN_SECRET (or BETTER_AUTH_SECRET) must be set in production.');
  }
  return 'quorum-dev-only-email-secret';
}

// ---------------------------------------------------------------- unsubscribe tokens

function b64url(input: string | Buffer) {
  return Buffer.from(input).toString('base64url');
}

function sign(data: string) {
  return createHmac('sha256', tokenSecret()).update(data).digest();
}

// The token is stateless: it never expires, so an old email can always opt out.
export function createUnsubscribeToken(memberId: string, category: EmailCategory) {
  const payload = `u1|${memberId}|${category}`;
  return `${b64url(payload)}.${b64url(sign(payload))}`;
}

export function verifyUnsubscribeToken(token: unknown): {memberId: string; category: EmailCategory} | null {
  if (typeof token !== 'string' || token.length > 512) return null;
  const [encoded, signature, extra] = token.split('.');
  if (!encoded || !signature || extra !== undefined) return null;
  let payload: string;
  try {
    payload = Buffer.from(encoded, 'base64url').toString('utf8');
  } catch {
    return null;
  }
  const expected = sign(payload);
  const given = Buffer.from(signature, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const [version, memberId, category, ...rest] = payload.split('|');
  if (version !== 'u1' || !memberId || rest.length > 0 || !isEmailCategory(category)) return null;
  return {memberId, category};
}

export function unsubscribeUrl(memberId: string, category: EmailCategory) {
  return `${appBaseUrl()}/api/email/unsubscribe?token=${createUnsubscribeToken(memberId, category)}`;
}

export async function applyUnsubscribe(db: Database, memberId: string, category: EmailCategory) {
  await db.query(`
    INSERT INTO email_preference (member_id, category, enabled, updated_at)
    SELECT id, $2, false, now() FROM member WHERE id = $1
    ON CONFLICT (member_id, category) DO UPDATE SET enabled = false, updated_at = now()
  `, [memberId, category]);
  // Anything already queued for this category must not go out after an opt-out.
  await db.query(`
    UPDATE email_outbox SET status = 'skipped', last_error = 'opted_out'
    WHERE member_id = $1 AND category = $2 AND status = 'queued'
  `, [memberId, category]);
}

// Bounce / complaint: stop all mail to that address until the member sets a new one.
export async function suppressAddress(db: Database, address: string) {
  const normalized = address.trim().toLowerCase();
  const rows = await db.query<{id: string}>(`
    UPDATE member SET email_suppressed_at = now()
    WHERE lower(email) = $1 AND email_suppressed_at IS NULL
    RETURNING id
  `, [normalized]);
  await db.query(`
    UPDATE email_outbox SET status = 'skipped', last_error = 'suppressed'
    WHERE lower(to_address) = $1 AND status = 'queued'
  `, [normalized]);
  return rows.length;
}

// ---------------------------------------------------------------- provider

export type OutgoingEmail = {
  to: string;
  from: string;
  subject: string;
  html: string;
  text: string;
  headers: Record<string, string>;
  idempotencyKey: string;
};

export type EmailProvider = {
  name: string;
  send: (message: OutgoingEmail) => Promise<{id: string | null}>;
};

export class EmailSendError extends Error {
  retryable: boolean;
  constructor(message: string, retryable: boolean) {
    super(message);
    this.name = 'EmailSendError';
    this.retryable = retryable;
  }
}

export function createResendProvider(options: {
  apiKey: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}): EmailProvider {
  const baseUrl = (options.baseUrl ?? 'https://api.resend.com').replace(/\/+$/, '');
  const doFetch = options.fetchImpl ?? fetch;
  return {
    name: 'resend',
    async send(message) {
      let response: Response;
      try {
        response = await doFetch(`${baseUrl}/emails`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${options.apiKey}`,
            'Content-Type': 'application/json',
            'Idempotency-Key': message.idempotencyKey,
          },
          body: JSON.stringify({
            from: message.from,
            to: [message.to],
            subject: message.subject,
            html: message.html,
            text: message.text,
            headers: message.headers,
          }),
          signal: AbortSignal.timeout(15_000),
        });
      } catch (error) {
        throw new EmailSendError(`network: ${error instanceof Error ? error.message : String(error)}`, true);
      }
      if (response.ok) {
        const data = await response.json().catch(() => null) as {id?: string} | null;
        return {id: data?.id ?? null};
      }
      const detail = (await response.text().catch(() => '')).slice(0, 300);
      // 429 and 5xx are transient; other 4xx (bad address, bad domain, bad key) are not.
      const retryable = response.status === 429 || response.status >= 500;
      throw new EmailSendError(`provider ${response.status}: ${detail}`, retryable);
    },
  };
}

export function providerFromEnv(): {provider: EmailProvider; from: string} | null {
  const apiKey = env('RESEND_API_KEY');
  const from = env('EMAIL_FROM');
  if (!apiKey || !from) return null;
  return {provider: createResendProvider({apiKey, baseUrl: env('RESEND_API_URL')}), from};
}

// ---------------------------------------------------------------- deadline windows

// Returns the reminder step (7, 3 or 1 day) whose window the deadline is in right now.
// (3d, 7d] -> 7, (1d, 3d] -> 3, (0, 1d] -> 1; otherwise null.
export function reminderStep(deadline: Date, now: Date, steps: readonly number[] = proxyReminderSteps) {
  const days = (deadline.getTime() - now.getTime()) / dayMs;
  if (!(days > 0)) return null;
  const sorted = [...steps].sort((a, b) => a - b);
  return sorted.find(step => days <= step) ?? null;
}

export function backoffMs(attempts: number) {
  const base = Number(env('EMAIL_RETRY_BASE_MS')) || 60_000;
  return Math.min(base * 2 ** Math.max(0, attempts - 1), 6 * 60 * 60 * 1000);
}

// ---------------------------------------------------------------- enqueue + scanners

type Recipient = {id: string; email: string};

async function recipientsFor(
  db: Database,
  societyId: string,
  category: EmailCategory,
  options: {consentBefore?: Date; withoutProxyFor?: string} = {},
) {
  return db.query<Recipient>(`
    SELECT m.id, m.email
    FROM member m
    JOIN email_preference p ON p.member_id = m.id AND p.category = $2 AND p.enabled
    JOIN membership ms ON ms.member_id = m.id AND ms.society_id = $1 AND ms.status <> 'rejected'
    WHERE m.email IS NOT NULL
      AND m.email_consent_at IS NOT NULL
      AND m.email_suppressed_at IS NULL
      AND ($3::timestamptz IS NULL OR m.email_consent_at <= $3::timestamptz)
      AND ($4::text IS NULL OR NOT EXISTS (
        SELECT 1 FROM proxy_form pf WHERE pf.member_id = m.id AND pf.assembly_id = $4
      ))
  `, [
    societyId,
    category,
    options.consentBefore?.toISOString() ?? null,
    options.withoutProxyFor ?? null,
  ]);
}

// Idempotent: the UNIQUE (member_id, event_key) constraint means the same event is
// never queued twice for the same member, however often a scanner runs.
export async function enqueueEmail(db: Database, input: {
  memberId: string;
  category: EmailCategory;
  eventKey: string;
  to: string;
  payload: EmailPayload;
  now?: Date;
}) {
  const rows = await db.query<{id: string}>(`
    INSERT INTO email_outbox (id, member_id, category, event_key, to_address, subject, payload, next_attempt_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8::timestamptz)
    ON CONFLICT (member_id, event_key) DO NOTHING
    RETURNING id
  `, [
    `eml_${randomUUID()}`,
    input.memberId,
    input.category,
    input.eventKey,
    input.to,
    subjectFor(input.category, input.payload),
    JSON.stringify(input.payload),
    (input.now ?? new Date()).toISOString(),
  ]);
  return rows.length > 0;
}

type AssemblyRow = {
  id: string;
  society_id: string;
  society: string;
  title: string;
  date: string | Date;
  place: string;
  proxy_deadline: string | Date | null;
  proposal_deadline: string | Date | null;
  created_at: string | Date;
};

const iso = (value: string | Date | null) => (value ? new Date(value).toISOString() : null);

function basePayload(a: AssemblyRow): EmailPayload {
  return {
    assemblyId: a.id,
    assemblyTitle: a.title,
    society: a.society,
    date: iso(a.date)!,
    place: a.place,
    proxyDeadline: iso(a.proxy_deadline),
    proposalDeadline: iso(a.proposal_deadline),
  };
}

async function openAssemblies(db: Database, now: Date) {
  return db.query<AssemblyRow>(`
    SELECT a.id, a.society_id, s.name AS society, a.title, a.date, a.place,
           a.proxy_deadline, a.proposal_deadline, a.created_at
    FROM assembly a JOIN society s ON s.id = a.society_id
    WHERE a.status NOT IN ('past', 'cancelled') AND a.date > $1::timestamptz
  `, [now.toISOString()]);
}

export async function scanAssemblyAnnounced(db: Database, now = new Date()) {
  let queued = 0;
  for (const a of await openAssemblies(db, now)) {
    const createdAt = new Date(a.created_at);
    if (now.getTime() - createdAt.getTime() > announceWindowDays * dayMs) continue;
    // Only members who had opted in when the assembly was announced are told about it.
    for (const r of await recipientsFor(db, a.society_id, 'assembly_announced', {consentBefore: createdAt})) {
      const added = await enqueueEmail(db, {
        memberId: r.id, category: 'assembly_announced', eventKey: `assembly_announced:${a.id}`,
        to: r.email, payload: basePayload(a), now,
      });
      if (added) queued += 1;
    }
  }
  return queued;
}

export async function scanProxyDeadlines(db: Database, now = new Date()) {
  let queued = 0;
  for (const a of await openAssemblies(db, now)) {
    if (!a.proxy_deadline) continue;
    const step = reminderStep(new Date(a.proxy_deadline), now);
    if (step === null) continue;
    for (const r of await recipientsFor(db, a.society_id, 'proxy_deadline', {withoutProxyFor: a.id})) {
      const added = await enqueueEmail(db, {
        memberId: r.id, category: 'proxy_deadline', eventKey: `proxy_deadline:${a.id}:${step}d`,
        to: r.email, payload: {...basePayload(a), daysLeft: step}, now,
      });
      if (added) queued += 1;
    }
  }
  return queued;
}

export async function scanProposalDeadlines(db: Database, now = new Date()) {
  let queued = 0;
  for (const a of await openAssemblies(db, now)) {
    if (!a.proposal_deadline) continue;
    if (reminderStep(new Date(a.proposal_deadline), now, [proposalReminderDays]) === null) continue;
    for (const r of await recipientsFor(db, a.society_id, 'proposal_deadline')) {
      const added = await enqueueEmail(db, {
        memberId: r.id, category: 'proposal_deadline', eventKey: `proposal_deadline:${a.id}`,
        to: r.email, payload: basePayload(a), now,
      });
      if (added) queued += 1;
    }
  }
  return queued;
}

// One mail per assembly, sent once its first approved summary has settled for a while
// (default 60 minutes) so a reviewer approving items one by one does not trigger it early.
export async function scanSummariesPublished(db: Database, now = new Date()) {
  const settleMs = (Number(env('EMAIL_SUMMARY_SETTLE_MINUTES') ?? 60) || 0) * 60_000;
  let queued = 0;
  for (const a of await openAssemblies(db, now)) {
    const items = await db.query<{title: string; reviewed_at: string | Date}>(`
      SELECT title, reviewed_at FROM agenda_item
      WHERE assembly_id = $1 AND status = 'approved' AND reviewed_at IS NOT NULL
      ORDER BY order_index
    `, [a.id]);
    if (items.length === 0) continue;
    const first = new Date(Math.min(...items.map(item => new Date(item.reviewed_at).getTime())));
    const age = now.getTime() - first.getTime();
    if (age < settleMs || age > announceWindowDays * dayMs) continue;
    const payload = {...basePayload(a), itemTitles: items.map(item => item.title)};
    for (const r of await recipientsFor(db, a.society_id, 'summary_published', {consentBefore: first})) {
      const added = await enqueueEmail(db, {
        memberId: r.id, category: 'summary_published', eventKey: `summary_published:${a.id}`,
        to: r.email, payload, now,
      });
      if (added) queued += 1;
    }
  }
  return queued;
}

export async function scanAll(db: Database, now = new Date()) {
  return {
    assemblyAnnounced: await scanAssemblyAnnounced(db, now),
    proxyDeadline: await scanProxyDeadlines(db, now),
    proposalDeadline: await scanProposalDeadlines(db, now),
    summaryPublished: await scanSummariesPublished(db, now),
  };
}

// ---------------------------------------------------------------- queue worker

type OutboxRow = {
  id: string;
  member_id: string;
  category: string;
  event_key: string;
  to_address: string;
  subject: string;
  payload: EmailPayload | string;
  attempts: number;
};

type MemberMailState = {
  email: string | null;
  email_consent_at: string | null;
  email_suppressed_at: string | null;
  enabled: boolean | null;
};

function actionUrlFor(category: EmailCategory, payload: EmailPayload) {
  const base = appBaseUrl();
  return category === 'proposal_deadline'
    ? `${base}/members/proposals`
    : `${base}/members/assemblies/${encodeURIComponent(payload.assemblyId)}`;
}

export function buildMessage(
  row: Pick<OutboxRow, 'id' | 'member_id' | 'to_address'> & {category: EmailCategory; payload: EmailPayload},
  from: string,
  to = row.to_address,
): OutgoingEmail {
  const unsubscribe = unsubscribeUrl(row.member_id, row.category);
  const rendered = renderEmail(row.category, row.payload, {
    actionUrl: actionUrlFor(row.category, row.payload),
    unsubscribeUrl: unsubscribe,
    preferencesUrl: `${appBaseUrl()}/members/notifications`,
  });
  return {
    to,
    from,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    headers: {
      'List-Unsubscribe': `<${unsubscribe}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    idempotencyKey: row.id,
  };
}

export type QueueResult = {sent: number; skipped: number; retried: number; failed: number};

export async function processQueue(
  db: Database,
  options: {
    now?: Date;
    batchSize?: number;
    provider?: EmailProvider | null;
    from?: string;
    log?: (message: string) => void;
  } = {},
): Promise<QueueResult> {
  const now = options.now ?? new Date();
  const nowIso = now.toISOString();
  const log = options.log ?? ((message: string) => console.log(`[email] ${message}`));
  const configured = options.provider === undefined ? providerFromEnv() : null;
  const provider = options.provider ?? configured?.provider ?? null;
  const from = options.from ?? configured?.from ?? env('EMAIL_FROM') ?? '';
  const result: QueueResult = {sent: 0, skipped: 0, retried: 0, failed: 0};

  // A worker that died mid-send leaves rows in 'sending'; hand them back to the queue.
  await db.query(`
    UPDATE email_outbox SET status = 'queued'
    WHERE status = 'sending' AND next_attempt_at < $1::timestamptz
  `, [new Date(now.getTime() - staleSendingMs).toISOString()]);

  // One atomic statement claims the batch, so two overlapping ticks never take the same row.
  const claimed = await db.query<OutboxRow>(`
    UPDATE email_outbox SET status = 'sending', attempts = attempts + 1, next_attempt_at = $1::timestamptz
    WHERE id IN (
      SELECT id FROM email_outbox
      WHERE status = 'queued' AND next_attempt_at <= $1::timestamptz
      ORDER BY next_attempt_at LIMIT $2
    ) AND status = 'queued'
    RETURNING id, member_id, category, event_key, to_address, subject, payload, attempts
  `, [nowIso, options.batchSize ?? 25]);

  for (const row of claimed) {
    const category = row.category as EmailCategory;
    const payload = (typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload) as EmailPayload;

    const state = (await db.query<MemberMailState>(`
      SELECT m.email, m.email_consent_at, m.email_suppressed_at, p.enabled
      FROM member m
      LEFT JOIN email_preference p ON p.member_id = m.id AND p.category = $2
      WHERE m.id = $1
    `, [row.member_id, category]))[0];

    const skip = async (reason: string) => {
      await db.query(`UPDATE email_outbox SET status = 'skipped', last_error = $2 WHERE id = $1`, [row.id, reason]);
      result.skipped += 1;
    };

    // Re-check at send time: opt-out, consent withdrawal or suppression win over the queue.
    if (!state?.email || !state.email_consent_at || state.enabled !== true) { await skip('opted_out'); continue; }
    if (state.email_suppressed_at) { await skip('suppressed'); continue; }
    if (!provider || !from) {
      log(`no provider configured; skipping "${row.subject}" to ${state.email}`);
      await skip('no_provider_configured');
      continue;
    }

    try {
      const message = buildMessage({...row, category, payload}, from, state.email);
      const sent = await provider.send(message);
      await db.query(`
        UPDATE email_outbox SET status = 'sent', sent_at = $2::timestamptz, provider_id = $3, last_error = NULL
        WHERE id = $1
      `, [row.id, nowIso, sent.id]);
      result.sent += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const retryable = error instanceof EmailSendError ? error.retryable : true;
      if (retryable && row.attempts < maxAttempts) {
        await db.query(`
          UPDATE email_outbox SET status = 'queued', last_error = $2, next_attempt_at = $3::timestamptz
          WHERE id = $1
        `, [row.id, message.slice(0, 500), new Date(now.getTime() + backoffMs(row.attempts)).toISOString()]);
        result.retried += 1;
      } else {
        await db.query(`UPDATE email_outbox SET status = 'failed', last_error = $2 WHERE id = $1`, [
          row.id, message.slice(0, 500),
        ]);
        result.failed += 1;
      }
    }
  }
  return result;
}

export async function runEmailTick(db: Database, options: Parameters<typeof processQueue>[1] = {}) {
  const now = options.now ?? new Date();
  const scanned = await scanAll(db, now);
  const queue = await processQueue(db, {...options, now});
  return {scanned, queue};
}

// Runs only when EMAIL_WORKER=1. Safe to call unconditionally from server.ts.
export function startEmailWorker(db: Database) {
  if (Bun.env.EMAIL_WORKER !== '1') return null;
  const interval = Math.max(1000, Number(env('EMAIL_TICK_MS')) || 60_000);
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const result = await runEmailTick(db);
      const total = Object.values(result.scanned).reduce((a, b) => a + b, 0)
        + Object.values(result.queue).reduce((a, b) => a + b, 0);
      if (total > 0) console.log('[email] tick', JSON.stringify(result));
    } catch (error) {
      console.error('[email] tick failed', error);
    } finally {
      running = false;
    }
  };
  console.log(`[email] worker on, tick every ${interval} ms`);
  void tick();
  return setInterval(() => void tick(), interval);
}

