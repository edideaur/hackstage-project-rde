import {afterAll, beforeAll, describe, expect, test} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import type {Database} from './db';
import schemaSql from './schema.sql' with {type: 'text'};
import {
  applyUnsubscribe,
  backoffMs,
  buildMessage,
  createResendProvider,
  createUnsubscribeToken,
  EmailSendError,
  enqueueEmail,
  maxAttempts,
  processQueue,
  reminderStep,
  scanAssemblyAnnounced,
  scanProxyDeadlines,
  scanSummariesPublished,
  suppressAddress,
  verifyUnsubscribeToken,
  type EmailProvider,
  type OutgoingEmail,
} from './email';
import {emailApiRoutes} from './email-api';
import {emailCategories, renderEmail, type EmailPayload} from './email-templates';

const day = 24 * 60 * 60 * 1000;
const links = {
  actionUrl: 'https://quorum.example/members/assemblies/aga',
  unsubscribeUrl: 'https://quorum.example/api/email/unsubscribe?token=t',
  preferencesUrl: 'https://quorum.example/members/notifications',
};
const payload: EmailPayload = {
  assemblyId: 'aga',
  assemblyTitle: 'Adunarea Generală a Membrilor',
  society: 'UPFR',
  date: '2027-03-20T08:00:00.000Z',
  place: 'București',
  proxyDeadline: '2027-03-13T21:59:59.000Z',
  proposalDeadline: '2027-02-20T21:59:59.000Z',
  daysLeft: 3,
  itemTitles: ['Politica de repartiție', 'Raportul anual'],
};

describe('templates', () => {
  test('every category renders Romanian HTML with a plain-text fallback', () => {
    for (const category of emailCategories) {
      const mail = renderEmail(category, payload, links);
      expect(mail.html).toContain('<html lang="ro">');
      expect(mail.html).toContain('charset="utf-8"');
      expect(mail.html).toContain(links.unsubscribeUrl);
      expect(mail.text).toContain(links.unsubscribeUrl);
      expect(mail.text).not.toMatch(/<[a-z][^>]*>/i);
      expect(mail.subject.length).toBeGreaterThan(10);
      expect(mail.text).toContain('Spațiul artiștilor');
    }
  });

  test('keeps Romanian diacritics and formats dates in Romanian', () => {
    const announced = renderEmail('assembly_announced', payload, links);
    expect(announced.subject).toBe('Adunare generală anunțată: Adunarea Generală a Membrilor');
    expect(announced.text).toContain('martie 2027');
    expect(announced.html).toContain('Termen pentru procură');
    const proxy = renderEmail('proxy_deadline', {...payload, daysLeft: 1}, links);
    expect(proxy.subject).toBe('Procură: mai ai o zi · Adunarea Generală a Membrilor');
    expect(renderEmail('proxy_deadline', {...payload, daysLeft: 7}, links).subject).toContain('7 zile');
    expect(renderEmail('summary_published', payload, links).text).toContain('- Politica de repartiție');
  });

  test('escapes untrusted text in HTML', () => {
    const mail = renderEmail('assembly_announced', {...payload, assemblyTitle: '<script>alert(1)</script>'}, links);
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).toContain('&lt;script&gt;');
  });
});

describe('deadline windows', () => {
  const now = new Date('2027-03-01T12:00:00Z');
  const at = (days: number) => new Date(now.getTime() + days * day);
  test('selects 7, 3 or 1 day windows and nothing outside them', () => {
    expect(reminderStep(at(10), now)).toBeNull();
    expect(reminderStep(at(7.0001), now)).toBeNull();
    expect(reminderStep(at(7), now)).toBe(7);
    expect(reminderStep(at(5), now)).toBe(7);
    expect(reminderStep(at(3), now)).toBe(3);
    expect(reminderStep(at(2.5), now)).toBe(3);
    expect(reminderStep(at(1), now)).toBe(1);
    expect(reminderStep(at(0.2), now)).toBe(1);
    expect(reminderStep(at(0), now)).toBeNull();
    expect(reminderStep(at(-1), now)).toBeNull();
  });

  test('backoff is exponential and capped', () => {
    expect(backoffMs(1)).toBe(60_000);
    expect(backoffMs(2)).toBe(120_000);
    expect(backoffMs(3)).toBe(240_000);
    expect(backoffMs(30)).toBe(6 * 60 * 60 * 1000);
  });
});

describe('unsubscribe tokens', () => {
  test('round-trips member and category', () => {
    const token = createUnsubscribeToken('mem_1', 'proxy_deadline');
    expect(verifyUnsubscribeToken(token)).toEqual({memberId: 'mem_1', category: 'proxy_deadline'});
  });

  test('rejects tampered, swapped and malformed tokens', () => {
    const token = createUnsubscribeToken('mem_1', 'proxy_deadline');
    const [body, signature] = token.split('.');
    const other = createUnsubscribeToken('mem_2', 'proxy_deadline').split('.')[0];
    expect(verifyUnsubscribeToken(`${other}.${signature}`)).toBeNull();
    expect(verifyUnsubscribeToken(`${body}.${signature.slice(0, -2)}AA`)).toBeNull();
    expect(verifyUnsubscribeToken(`${body}`)).toBeNull();
    expect(verifyUnsubscribeToken(`${body}.${signature}.x`)).toBeNull();
    expect(verifyUnsubscribeToken('')).toBeNull();
    expect(verifyUnsubscribeToken(null)).toBeNull();
    expect(verifyUnsubscribeToken('a'.repeat(1000))).toBeNull();
    const forged = Buffer.from('u1|mem_1|not_a_category').toString('base64url');
    expect(verifyUnsubscribeToken(`${forged}.${signature}`)).toBeNull();
  });
});

describe('resend provider', () => {
  const message: OutgoingEmail = {
    to: 'a@example.ro', from: 'Quorum <n@quorum.example>', subject: 'S', html: '<p>x</p>', text: 'x',
    headers: {'List-Unsubscribe': '<u>'}, idempotencyKey: 'eml_1',
  };

  test('posts the message with an idempotency key and returns the provider id', async () => {
    let seen: {url: string; init: RequestInit} | undefined;
    const provider = createResendProvider({
      apiKey: 'k', baseUrl: 'http://stub/',
      fetchImpl: (async (url: string, init: RequestInit) => {
        seen = {url, init};
        return Response.json({id: 'r_1'});
      }) as unknown as typeof fetch,
    });
    expect(await provider.send(message)).toEqual({id: 'r_1'});
    expect(seen?.url).toBe('http://stub/emails');
    const headers = seen?.init.headers as Record<string, string>;
    expect(headers['Idempotency-Key']).toBe('eml_1');
    expect(headers.Authorization).toBe('Bearer k');
    const body = JSON.parse(String(seen?.init.body));
    expect(body.to).toEqual(['a@example.ro']);
    expect(body.text).toBe('x');
    expect(body.headers['List-Unsubscribe']).toBe('<u>');
  });

  test('classifies 5xx/429 as retryable and other 4xx as permanent', async () => {
    const make = (status: number) => createResendProvider({
      apiKey: 'k', baseUrl: 'http://stub',
      fetchImpl: (async () => new Response('nope', {status})) as unknown as typeof fetch,
    });
    for (const [status, retryable] of [[500, true], [429, true], [422, false], [401, false]] as const) {
      const error = await make(status).send(message).catch(cause => cause) as EmailSendError;
      expect(error).toBeInstanceOf(EmailSendError);
      expect(error.retryable).toBe(retryable);
    }
  });
});

describe('queue and scanners', () => {
  let pg: PGlite;
  let db: Database;
  const sent: OutgoingEmail[] = [];
  const okProvider: EmailProvider = {name: 'fake', send: async message => { sent.push(message); return {id: 'p_1'}; }};
  const now = new Date('2027-03-10T12:00:00Z');

  async function member(id: string, options: {email?: string | null; enabled?: string[]; consentAt?: string} = {}) {
    const email = options.email === undefined ? `${id}@example.ro` : options.email;
    await db.query(`
      INSERT INTO member (id, name, email, email_consent_at) VALUES ($1, $1, $2, $3::timestamptz)
    `, [id, email, email ? (options.consentAt ?? '2027-01-01T00:00:00Z') : null]);
    await db.query(`INSERT INTO membership (member_id, society_id) VALUES ($1, 'soc')`, [id]);
    for (const category of options.enabled ?? []) {
      await db.query(`INSERT INTO email_preference (member_id, category, enabled) VALUES ($1, $2, true)`, [id, category]);
    }
  }

  async function status(id: string, key: string) {
    return (await db.query<{status: string; attempts: number; last_error: string | null}>(
      'SELECT status, attempts, last_error FROM email_outbox WHERE member_id = $1 AND event_key = $2', [id, key],
    ))[0];
  }

  beforeAll(async () => {
    pg = new PGlite();
    await pg.waitReady;
    db = {
      driver: 'pglite',
      query: (async (text: string, params: unknown[] = []) => (await pg.query(text, params as never[])).rows) as Database['query'],
      exec: async text => { await pg.exec(text); },
      close: async () => { await pg.close(); },
    };
    await db.exec(schemaSql);
    await db.query(`INSERT INTO society (id, name, full_name, rights_type, collects, represents)
      VALUES ('soc', 'UPFR', 'Uniunea', 'producers', 'c', 'r')`);
    // Proxy deadline in 2 days (the "3 day" window) and the assembly created yesterday.
    await db.query(`
      INSERT INTO assembly (id, society_id, title, date, place, proxy_deadline, proposal_deadline, created_at)
      VALUES ('aga', 'soc', 'Adunarea Generală', $1::timestamptz, 'București', $2::timestamptz, $3::timestamptz, $4::timestamptz)
    `, [
      new Date(now.getTime() + 10 * day).toISOString(),
      new Date(now.getTime() + 2 * day).toISOString(),
      new Date(now.getTime() + 20 * day).toISOString(),
      new Date(now.getTime() - 1 * day).toISOString(),
    ]);
    await member('m_in', {enabled: ['assembly_announced', 'proxy_deadline', 'summary_published']});
    await member('m_off', {enabled: []});
    await member('m_noemail', {email: null, enabled: ['proxy_deadline']});
    await member('m_proxy', {enabled: ['proxy_deadline']});
    await member('m_late', {enabled: ['assembly_announced'], consentAt: '2027-03-09T18:00:00Z'});
    await db.query(`INSERT INTO proxy_form (id, member_id, assembly_id, holder_name) VALUES ('pf', 'm_proxy', 'aga', 'X')`);
  });

  afterAll(async () => {
    await pg.close();
  });

  test('enqueue is idempotent: the same event twice yields one row', async () => {
    const input = {memberId: 'm_in', category: 'proxy_deadline' as const, eventKey: 'dup:1', to: 'm_in@example.ro', payload, now};
    expect(await enqueueEmail(db, input)).toBe(true);
    expect(await enqueueEmail(db, input)).toBe(false);
    const rows = await db.query('SELECT 1 FROM email_outbox WHERE event_key = $1', ['dup:1']);
    expect(rows.length).toBe(1);
    await db.query(`DELETE FROM email_outbox WHERE event_key = 'dup:1'`);
  });

  test('proxy scan queues only opted-in members with an email and no proxy yet, once per window', async () => {
    expect(await scanProxyDeadlines(db, now)).toBe(1);
    expect(await scanProxyDeadlines(db, now)).toBe(0);
    expect(await scanProxyDeadlines(db, new Date(now.getTime() + 60_000))).toBe(0);
    expect((await status('m_in', 'proxy_deadline:aga:3d'))?.status).toBe('queued');
    expect(await status('m_off', 'proxy_deadline:aga:3d')).toBeUndefined();
    expect(await status('m_noemail', 'proxy_deadline:aga:3d')).toBeUndefined();
    expect(await status('m_proxy', 'proxy_deadline:aga:3d')).toBeUndefined();
    // A day later the deadline is in the 1-day window: a new, separate event.
    expect(await scanProxyDeadlines(db, new Date(now.getTime() + 1.5 * day))).toBe(1);
    expect((await status('m_in', 'proxy_deadline:aga:1d'))?.status).toBe('queued');
  });

  test('announcement only reaches members who had opted in before it was announced', async () => {
    expect(await scanAssemblyAnnounced(db, now)).toBe(1);
    expect(await scanAssemblyAnnounced(db, now)).toBe(0);
    expect(await status('m_in', 'assembly_announced:aga')).toBeDefined();
    expect(await status('m_late', 'assembly_announced:aga')).toBeUndefined();
  });

  test('summary mail waits for approved summaries to settle', async () => {
    await db.query(`
      INSERT INTO agenda_item (id, assembly_id, order_index, title, summary_short, summary_long, status, reviewed_by, reviewed_at)
      VALUES ('i1', 'aga', 1, 'Politica', 's', 'l', 'approved', 'rev', $1::timestamptz)
    `, [new Date(now.getTime() - 10 * 60_000).toISOString()]);
    expect(await scanSummariesPublished(db, now)).toBe(0);
    expect(await scanSummariesPublished(db, new Date(now.getTime() + 2 * 60 * 60_000))).toBe(1);
    expect(await scanSummariesPublished(db, new Date(now.getTime() + 3 * 60 * 60_000))).toBe(0);
  });

  test('worker sends Romanian mail with one-click unsubscribe headers and marks it sent', async () => {
    const result = await processQueue(db, {now, provider: okProvider, from: 'Quorum <n@quorum.example>'});
    expect(result.sent).toBeGreaterThan(0);
    const mail = sent.find(message => message.subject.startsWith('Adunare generală anunțată'));
    expect(mail).toBeDefined();
    expect(mail!.to).toBe('m_in@example.ro');
    expect(mail!.headers['List-Unsubscribe']).toMatch(/^<http.*\/api\/email\/unsubscribe\?token=.+>$/);
    expect(mail!.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    expect(mail!.text).toContain('Nu mai trimite acest tip de mesaje');
    expect((await status('m_in', 'assembly_announced:aga'))?.status).toBe('sent');
    // Nothing is sent twice.
    const again = await processQueue(db, {now, provider: okProvider, from: 'x@y.ro'});
    expect(again).toEqual({sent: 0, skipped: 0, retried: 0, failed: 0});
  });

  test('opt-out after queueing is respected at send time', async () => {
    await enqueueEmail(db, {memberId: 'm_in', category: 'proposal_deadline', eventKey: 'pd:1', to: 'm_in@example.ro', payload, now});
    // m_in never enabled proposal_deadline, so the worker must skip it.
    const result = await processQueue(db, {now, provider: okProvider, from: 'x@y.ro'});
    expect(result.skipped).toBe(1);
    expect((await status('m_in', 'pd:1'))?.last_error).toBe('opted_out');
  });

  test('unsubscribe disables the category and cancels queued mail', async () => {
    await enqueueEmail(db, {memberId: 'm_in', category: 'summary_published', eventKey: 'unsub:1', to: 'm_in@example.ro', payload, now});
    await applyUnsubscribe(db, 'm_in', 'summary_published');
    const pref = await db.query<{enabled: boolean}>(
      `SELECT enabled FROM email_preference WHERE member_id = 'm_in' AND category = 'summary_published'`);
    expect(pref[0].enabled).toBe(false);
    expect((await status('m_in', 'unsub:1'))?.status).toBe('skipped');
    // Other categories stay on.
    const other = await db.query<{enabled: boolean}>(
      `SELECT enabled FROM email_preference WHERE member_id = 'm_in' AND category = 'proxy_deadline'`);
    expect(other[0].enabled).toBe(true);
  });

  test('retries transient failures with backoff, then gives up; permanent errors fail at once', async () => {
    await enqueueEmail(db, {memberId: 'm_in', category: 'proxy_deadline', eventKey: 'retry:1', to: 'm_in@example.ro', payload, now});
    await enqueueEmail(db, {memberId: 'm_in', category: 'proxy_deadline', eventKey: 'perm:1', to: 'm_in@example.ro', payload, now});
    const flaky: EmailProvider = {
      name: 'flaky',
      send: async message => {
        throw new EmailSendError('boom', !message.idempotencyKey.includes('never'));
      },
    };
    const permanent: EmailProvider = {name: 'perm', send: async () => { throw new EmailSendError('invalid address', false); }};
    await db.query(`UPDATE email_outbox SET status = 'skipped' WHERE event_key = 'perm:1'`);

    let at = now;
    const first = await processQueue(db, {now: at, provider: flaky, from: 'x@y.ro'});
    expect(first.retried).toBe(1);
    const row = await status('m_in', 'retry:1');
    expect(row).toMatchObject({status: 'queued', attempts: 1, last_error: 'boom'});
    // Not due yet.
    expect((await processQueue(db, {now: at, provider: flaky, from: 'x@y.ro'})).retried).toBe(0);
    for (let attempt = 2; attempt <= maxAttempts; attempt += 1) {
      at = new Date(at.getTime() + backoffMs(attempt - 1) + 1000);
      await processQueue(db, {now: at, provider: flaky, from: 'x@y.ro'});
    }
    expect(await status('m_in', 'retry:1')).toMatchObject({status: 'failed', attempts: maxAttempts});

    await db.query(`UPDATE email_outbox SET status = 'queued', attempts = 0 WHERE event_key = 'perm:1'`);
    expect((await processQueue(db, {now: at, provider: permanent, from: 'x@y.ro'})).failed).toBe(1);
  });

  test('without a provider the message is recorded as skipped, not lost silently', async () => {
    await enqueueEmail(db, {memberId: 'm_in', category: 'proxy_deadline', eventKey: 'noprov:1', to: 'm_in@example.ro', payload, now});
    const lines: string[] = [];
    const result = await processQueue(db, {now, provider: null, from: '', log: line => lines.push(line)});
    expect(result.skipped).toBe(1);
    expect((await status('m_in', 'noprov:1'))?.last_error).toBe('no_provider_configured');
    expect(lines.join('\n')).toContain('no provider configured');
  });

  test('suppression after a bounce stops queued and future mail to that address', async () => {
    await enqueueEmail(db, {memberId: 'm_in', category: 'proxy_deadline', eventKey: 'bounce:1', to: 'm_in@example.ro', payload, now});
    expect(await suppressAddress(db, 'M_IN@example.ro')).toBe(1);
    expect((await status('m_in', 'bounce:1'))?.last_error).toBe('suppressed');
    const rows = await db.query<{email_suppressed_at: string | null}>(`SELECT email_suppressed_at FROM member WHERE id = 'm_in'`);
    expect(rows[0].email_suppressed_at).not.toBeNull();
    // A suppressed member is not picked up by new events (m_sup would be queued otherwise).
    await member('m_sup', {enabled: ['proxy_deadline']});
    expect(await suppressAddress(db, 'm_sup@example.ro')).toBe(1);
    expect(await scanProxyDeadlines(db, new Date(now.getTime() + 1.6 * day))).toBe(0);
    expect(await status('m_sup', 'proxy_deadline:aga:1d')).toBeUndefined();
  });

  test('buildMessage signs the unsubscribe link for the right member and category', () => {
    const message = buildMessage({id: 'eml_9', member_id: 'm_9', to_address: 'a@b.ro', category: 'proposal_deadline', payload}, 'x@y.ro');
    const token = new URL(message.headers['List-Unsubscribe'].slice(1, -1)).searchParams.get('token');
    expect(verifyUnsubscribeToken(token)).toEqual({memberId: 'm_9', category: 'proposal_deadline'});
    expect(message.idempotencyKey).toBe('eml_9');
  });
});

describe('email routes', () => {
  test('registers unsubscribe, webhook and member preference endpoints', () => {
    expect(Object.keys(emailApiRoutes).sort()).toEqual([
      '/api/email/unsubscribe',
      '/api/email/webhook',
      '/api/member/email-preferences',
    ]);
    expect(Object.keys(emailApiRoutes['/api/email/unsubscribe']).sort()).toEqual(['GET', 'POST']);
    expect(Object.keys(emailApiRoutes['/api/email/webhook'])).toEqual(['POST']);
    expect(Object.keys(emailApiRoutes['/api/member/email-preferences']).sort()).toEqual(['GET', 'PUT']);
  });
});
