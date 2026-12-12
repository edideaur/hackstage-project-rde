import type {Database} from './db';

// Scheduled retention for personal data (EDI-45).
//
// One atomic statement deletes or anonymises every row class whose period has passed.
// The sweep is idempotent: a second run on the same clock matches nothing. It never
// deletes shared content (society, document, assembly, agenda_item, proposal) and it
// never touches the anonymous count views; they simply count the rows that remain.
//
// Membership proof files are handled by startProofRetentionSweep() in membership-proof.ts,
// because file storage is not part of the database transaction.

export type RetentionConfig = {
  /** Days after the assembly date before vote intentions are deleted. */
  intentionGraceDays: number;
  /** Days after the assembly date before prepared proxy records are deleted. */
  proxyGraceDays: number;
  /** Days after the first view before agenda_view rows are deleted. */
  agendaViewDays: number;
  /** Days to keep delivered, failed or skipped email_outbox rows. */
  emailDays: number;
  /** Days without a push handshake before a subscription is treated as stale. */
  pushDays: number;
  /** Days to keep question_log rate-limit rows (the question text is never stored). */
  questionDays: number;
  /** Months after an audit row before its actor and IP hash are anonymised. */
  auditAnonymiseDays: number;
};

export type RetentionResult = {
  sessions: number;
  intentions: number;
  proxyForms: number;
  agendaViews: number;
  emailOutbox: number;
  pushSubscriptions: number;
  questionLogs: number;
  auditActors: number;
};

const dayMs = 24 * 60 * 60 * 1000;

function intEnv(name: string, fallback: number) {
  const raw = Bun.env[name]?.trim();
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : fallback;
}

// Safe defaults: short for sensitive opinions, long only where the law or
// accountability needs it. Override per deployment, never in a page.
export function retentionConfig(): RetentionConfig {
  return {
    intentionGraceDays: intEnv('RETENTION_INTENTION_GRACE_DAYS', 30),
    proxyGraceDays: intEnv('RETENTION_PROXY_GRACE_DAYS', 30),
    agendaViewDays: intEnv('RETENTION_AGENDA_VIEW_DAYS', 365),
    emailDays: intEnv('RETENTION_EMAIL_DAYS', 90),
    pushDays: intEnv('RETENTION_PUSH_DAYS', 180),
    questionDays: intEnv('RETENTION_QUESTION_LOG_DAYS', 90),
    auditAnonymiseDays: intEnv('RETENTION_AUDIT_ANONYMISE_DAYS', 24 * 30),
  };
}

export const emptyRetentionResult = (): RetentionResult => ({
  sessions: 0,
  intentions: 0,
  proxyForms: 0,
  agendaViews: 0,
  emailOutbox: 0,
  pushSubscriptions: 0,
  questionLogs: 0,
  auditActors: 0,
});

// The same predicates are used by the dry run and by the deleting statement.
const conditions = {
  sessions: `expires_at <= $1::timestamptz`,
  intentions: `EXISTS (
    SELECT 1 FROM agenda_item ai JOIN assembly a ON a.id = ai.assembly_id
    WHERE ai.id = vote_intention.agenda_item_id
      AND a.date <= $1::timestamptz - make_interval(days => $2::int)
  )`,
  proxyForms: `EXISTS (
    SELECT 1 FROM assembly a
    WHERE a.id = proxy_form.assembly_id
      AND a.date <= $1::timestamptz - make_interval(days => $3::int)
  )`,
  agendaViews: `viewed_at <= $1::timestamptz - make_interval(days => $4::int)`,
  emailOutbox: `status IN ('sent', 'failed', 'skipped')
    AND COALESCE(sent_at, created_at) <= $1::timestamptz - make_interval(days => $5::int)`,
  pushSubscriptions: `last_seen_at <= $1::timestamptz - make_interval(days => $6::int)`,
  questionLogs: `asked_at <= $1::timestamptz - make_interval(days => $7::int)`,
  auditActors: `at <= $1::timestamptz - make_interval(days => $8::int)
    AND (ip_hash IS NOT NULL OR (actor LIKE '%@%' AND actor <> 'anonymised'))`,
};

function params(now: Date, config: RetentionConfig) {
  return [
    now.toISOString(),
    config.intentionGraceDays,
    config.proxyGraceDays,
    config.agendaViewDays,
    config.emailDays,
    config.pushDays,
    config.questionDays,
    config.auditAnonymiseDays,
  ];
}

async function countDue(db: Database, now: Date, config: RetentionConfig): Promise<RetentionResult> {
  const rows = await db.query<RetentionResult>(`
    SELECT
      (SELECT count(*)::int FROM member_session WHERE ${conditions.sessions}) AS sessions,
      (SELECT count(*)::int FROM vote_intention WHERE ${conditions.intentions}) AS intentions,
      (SELECT count(*)::int FROM proxy_form WHERE ${conditions.proxyForms}) AS "proxyForms",
      (SELECT count(*)::int FROM agenda_view WHERE ${conditions.agendaViews}) AS "agendaViews",
      (SELECT count(*)::int FROM email_outbox WHERE ${conditions.emailOutbox}) AS "emailOutbox",
      (SELECT count(*)::int FROM push_subscription WHERE ${conditions.pushSubscriptions}) AS "pushSubscriptions",
      (SELECT count(*)::int FROM question_log WHERE ${conditions.questionLogs}) AS "questionLogs",
      (SELECT count(*)::int FROM audit_log WHERE ${conditions.auditActors}) AS "auditActors"
  `, params(now, config));
  return {...emptyRetentionResult(), ...rows[0]};
}

// Runs every rule in one data-modifying statement, so it commits or rolls back as a unit.
// Pass {dryRun: true} to report the rows that would change without changing anything.
export async function runRetentionSweep(
  db: Database,
  now: Date = new Date(),
  options: {dryRun?: boolean} = {},
): Promise<RetentionResult> {
  const config = retentionConfig();
  if (options.dryRun) return countDue(db, now, config);

  const rows = await db.query<RetentionResult>(`
    WITH
    expired_sessions AS (
      DELETE FROM member_session WHERE ${conditions.sessions} RETURNING 1
    ),
    stale_intentions AS (
      DELETE FROM vote_intention WHERE ${conditions.intentions} RETURNING 1
    ),
    stale_proxy_forms AS (
      DELETE FROM proxy_form WHERE ${conditions.proxyForms} RETURNING 1
    ),
    old_agenda_views AS (
      DELETE FROM agenda_view WHERE ${conditions.agendaViews} RETURNING 1
    ),
    old_email_outbox AS (
      DELETE FROM email_outbox WHERE ${conditions.emailOutbox} RETURNING 1
    ),
    stale_push_subscriptions AS (
      DELETE FROM push_subscription WHERE ${conditions.pushSubscriptions} RETURNING 1
    ),
    old_question_logs AS (
      DELETE FROM question_log WHERE ${conditions.questionLogs} RETURNING 1
    ),
    anonymised_audit AS (
      UPDATE audit_log SET actor = 'anonymised', ip_hash = NULL
      WHERE ${conditions.auditActors} RETURNING 1
    )
    SELECT
      (SELECT count(*)::int FROM expired_sessions) AS sessions,
      (SELECT count(*)::int FROM stale_intentions) AS intentions,
      (SELECT count(*)::int FROM stale_proxy_forms) AS "proxyForms",
      (SELECT count(*)::int FROM old_agenda_views) AS "agendaViews",
      (SELECT count(*)::int FROM old_email_outbox) AS "emailOutbox",
      (SELECT count(*)::int FROM stale_push_subscriptions) AS "pushSubscriptions",
      (SELECT count(*)::int FROM old_question_logs) AS "questionLogs",
      (SELECT count(*)::int FROM anonymised_audit) AS "auditActors"
  `, params(now, config));
  return {...emptyRetentionResult(), ...rows[0]};
}

export function retentionTotal(result: RetentionResult) {
  return Object.values(result).reduce((total, value) => total + value, 0);
}

const defaultSweepMs = 6 * 60 * 60 * 1000;

function sweepIntervalMs() {
  const raw = Bun.env.RETENTION_SWEEP_MS?.trim();
  const parsed = raw ? Number(raw) : Number.NaN;
  return Number.isFinite(parsed) && parsed >= 1000 ? Math.floor(parsed) : defaultSweepMs;
}

// Runs at start-up and every six hours (RETENTION_SWEEP_MS overrides). Set
// RETENTION_SWEEP=0 to leave the scheduler off, for example in a migration job.
export function startRetentionSweep(db: Database) {
  if (Bun.env.RETENTION_SWEEP === '0') return null;
  const interval = sweepIntervalMs();
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      const result = await runRetentionSweep(db);
      if (retentionTotal(result) > 0) console.log('[retention] sweep', JSON.stringify(result));
    } catch (error) {
      console.error('[retention] sweep failed', error);
    } finally {
      running = false;
    }
  };
  console.log(`[retention] sweep on, every ${interval} ms; config ${JSON.stringify(retentionConfig())}`);
  void run();
  const timer = setInterval(() => void run(), interval);
  timer.unref();
  return timer;
}

// Exported for the dry-run script and for tests that want to print a summary.
export function describeRetention(result: RetentionResult) {
  const parts = Object.entries(result)
    .filter(([, value]) => value > 0)
    .map(([key, value]) => `${key}=${value}`);
  return parts.length > 0 ? parts.join(', ') : 'nothing due';
}

// Kept for callers that want the same day arithmetic as the SQL (documentation/tests).
export {dayMs};
