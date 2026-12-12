import {afterAll, beforeAll, describe, expect, test} from 'bun:test';
import {createHash} from 'node:crypto';
import {closeDatabase, ensureDatabase, getDatabase, type Database} from './db';
import {deleteMemberAccount, memberApiRoutes} from './member-api';
import {proxyDeliveryRoutes} from './proxy-delivery';
import {buildReport} from './report-api';

const assemblyId = 'upfr-aga-2026';
let db: Database;

function request(
  path: string,
  options: {method?: string; cookie?: string; body?: unknown} = {},
) {
  const headers: Record<string, string> = {};
  if (options.cookie) headers.Cookie = options.cookie;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  return new Request(`http://localhost${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

async function newMember(name: string) {
  const response = await memberApiRoutes['/api/member/session'].POST(request('/api/member/session', {
    method: 'POST',
    body: {consent: true, name, societies: []},
  }));
  expect(response.status).toBe(200);
  const data = await response.json() as {member: {id: string}};
  const cookie = (response.headers.get('set-cookie') ?? '').split(';')[0]!;
  expect(cookie).toContain('quorum_member=');
  return {cookie, memberId: data.member.id};
}

async function prepareProxy(cookie: string, holderName = 'Ioana Popescu', id = assemblyId) {
  return memberApiRoutes['/api/member/proxy'].PUT(request('/api/member/proxy', {
    method: 'PUT',
    cookie,
    body: {assemblyId: id, holderName, instructions: {}},
  }));
}

function getStatus(cookie: string, id = assemblyId) {
  return proxyDeliveryRoutes['/api/member/proxy/status'].GET(
    request(`/api/member/proxy/status?assemblyId=${encodeURIComponent(id)}`, {cookie}),
  );
}

function markSent(cookie: string, id = assemblyId) {
  return proxyDeliveryRoutes['/api/member/proxy/sent'].POST(request('/api/member/proxy/sent', {
    method: 'POST',
    cookie,
    body: {assemblyId: id},
  }));
}

function createToken(cookie: string, id = assemblyId) {
  return proxyDeliveryRoutes['/api/member/proxy/holder-token'].POST(
    request('/api/member/proxy/holder-token', {
      method: 'POST',
      cookie,
      body: {assemblyId: id},
    }),
  );
}

function confirmGet(token: string) {
  return proxyDeliveryRoutes['/api/proxy/confirm'].GET(
    request(`/api/proxy/confirm?token=${encodeURIComponent(token)}`),
  );
}

function confirmPost(token: string) {
  return proxyDeliveryRoutes['/api/proxy/confirm'].POST(request('/api/proxy/confirm', {
    method: 'POST',
    body: {token},
  }));
}

async function deliveryRow(memberId: string) {
  const rows = await db.query<{
    state: string;
    sent_at: string | Date | null;
    confirmed_at: string | Date | null;
    expires_at: string | Date;
    token_hash: string | null;
    token_expires_at: string | Date | null;
    token_used_at: string | Date | null;
    confirmation_method: string | null;
  }>(`
    SELECT state, sent_at, confirmed_at, expires_at, token_hash, token_expires_at,
           token_used_at, confirmation_method
    FROM proxy_delivery WHERE member_id = $1 LIMIT 1
  `, [memberId]);
  return rows[0] ?? null;
}

beforeAll(async () => {
  Bun.env.PGLITE_DATA_DIR = 'memory://';
  delete Bun.env.DATABASE_URL;
  await closeDatabase();
  db = await ensureDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe('proxy delivery tracking', () => {
  test('is member-only and starts from a prepared proxy', async () => {
    expect((await getStatus('')).status).toBe(401);
    expect((await markSent('')).status).toBe(401);
    expect((await createToken('')).status).toBe(401);

    const {cookie} = await newMember('Flux Complet');
    expect((await (await getStatus(cookie)).json()).delivery).toBeNull();

    const prepared = await prepareProxy(cookie);
    expect(prepared.status).toBe(200);

    const status = await getStatus(cookie);
    expect(status.status).toBe(200);
    const statusBody = await status.json() as {delivery: Record<string, unknown>};
    expect(statusBody.delivery).toMatchObject({
      state: 'prepared',
      sentAt: null,
      confirmedAt: null,
      hasActiveToken: false,
    });

    // The sequence cannot be skipped: a confirmation link needs a self-reported send.
    const earlyToken = await createToken(cookie);
    expect(earlyToken.status).toBe(409);
    expect((await earlyToken.json()).message).toBe('Marchează mai întâi că ai trimis procura.');
  });

  test('prepared -> sent -> holder confirmed, then the same token is rejected', async () => {
    const {cookie, memberId} = await newMember('Flux Mandatar');
    await prepareProxy(cookie, 'Ioana Popescu');

    const sent = await markSent(cookie);
    expect(sent.status).toBe(200);
    expect((await sent.json()).delivery).toMatchObject({state: 'sent_by_member'});
    expect((await markSent(cookie)).status).toBe(409);

    const created = await createToken(cookie);
    expect(created.status).toBe(200);
    const createdBody = await created.json() as {
      token: string;
      path: string;
      expiresAt: string;
      delivery: {hasActiveToken: boolean; state: string};
    };
    expect(createdBody.token.length).toBeGreaterThanOrEqual(32);
    expect(createdBody.path).toBe(`/proxy/confirm?token=${encodeURIComponent(createdBody.token)}`);
    expect(createdBody.delivery).toMatchObject({state: 'sent_by_member', hasActiveToken: true});

    const stored = await deliveryRow(memberId);
    expect(stored?.token_hash).toBe(createHash('sha256').update(createdBody.token).digest('hex'));
    expect(stored?.token_hash).not.toBe(createdBody.token);
    expect(new Date(stored!.token_expires_at!).getTime()).toBe(new Date(stored!.expires_at).getTime());

    // GET explains the confirmation and never records it.
    const explained = await confirmGet(createdBody.token);
    expect(explained.status).toBe(200);
    const explainedBody = await explained.json() as {
      confirmation: {assemblyTitle: string; holderName: string; societyName: string};
    };
    expect(explainedBody.confirmation.holderName).toBe('Ioana Popescu');
    expect(explainedBody.confirmation.assemblyTitle).toContain('Adunarea');
    expect((await deliveryRow(memberId))?.state).toBe('sent_by_member');

    const confirmed = await confirmPost(createdBody.token);
    expect(confirmed.status).toBe(200);
    const confirmedBody = await confirmed.json() as {ok: boolean; confirmedAt: string};
    expect(confirmedBody.ok).toBe(true);
    expect(confirmedBody.confirmedAt).toBeTruthy();

    const after = await deliveryRow(memberId);
    expect(after).toMatchObject({
      state: 'holder_confirmed',
      confirmation_method: 'holder_token',
    });
    expect(after?.sent_at).not.toBeNull();
    expect(after?.confirmed_at).not.toBeNull();
    expect(after?.token_used_at).not.toBeNull();

    // A one-time token cannot be replayed, by GET or POST.
    const reusedGet = await confirmGet(createdBody.token);
    expect(reusedGet.status).toBe(410);
    expect((await reusedGet.json()).message).toContain('deja folosit');
    const reusedPost = await confirmPost(createdBody.token);
    expect(reusedPost.status).toBe(410);
    const confirmedStatus = await getStatus(cookie);
    expect((await confirmedStatus.json()).delivery.state).toBe('holder_confirmed');

    // Audit rows are useful but identify neither the holder nor the member.
    const audits = await db.query<{action: string; detail: unknown; object_id: string}>(
      `SELECT action, detail, object_id FROM audit_log
       WHERE action LIKE 'proxy.%' ORDER BY at`,
    );
    expect(audits.map(row => row.action)).toEqual([
      'proxy.sent',
      'proxy.holder_token.created',
      'proxy.holder_confirmed',
    ]);
    const auditText = JSON.stringify(audits);
    expect(auditText).not.toContain('Ioana');
    expect(auditText).not.toContain(createdBody.token);
    expect(auditText).not.toContain('Flux Mandatar');
    expect(auditText).not.toContain(memberId);
  });

  test('the delivery table cannot hold a signed file, CNP or contact data', async () => {
    const columns = await db.query<{column_name: string; data_type: string}>(
      `SELECT column_name, data_type FROM information_schema.columns
       WHERE table_name = 'proxy_delivery'`,
    );
    expect(columns.length).toBeGreaterThan(0);
    expect(columns.map(column => column.data_type)).not.toContain('bytea');
    expect(columns.map(column => column.column_name).join(' ')).not.toMatch(
      /pdf|file|signed|cnp|contact|phone|email/,
    );
  });

  test('an expired link and deadline cannot be used to confirm', async () => {
    const {cookie, memberId} = await newMember('Flux Expirat');
    await prepareProxy(cookie, 'Mandatar Expirat');
    await markSent(cookie);
    const created = await createToken(cookie);
    const {token} = await created.json() as {token: string};

    await db.query(`
      UPDATE proxy_delivery
      SET expires_at = now() - interval '1 hour',
          token_expires_at = now() - interval '1 hour'
      WHERE member_id = $1
    `, [memberId]);

    const expiredGet = await confirmGet(token);
    expect(expiredGet.status).toBe(410);
    expect((await expiredGet.json()).message).toContain('expirat');
    const expiredPost = await confirmPost(token);
    expect(expiredPost.status).toBe(410);
    expect((await deliveryRow(memberId))?.state).toBe('expired');

    const status = await getStatus(cookie);
    expect((await status.json()).delivery.state).toBe('expired');
    expect((await markSent(cookie)).status).toBe(409);
    expect((await createToken(cookie)).status).toBe(409);
  });

  test('unknown tokens stay generic and attempts are rate-limited', async () => {
    const short = await proxyDeliveryRoutes['/api/proxy/confirm'].GET(
      request('/api/proxy/confirm?token=prea-scurt'),
    );
    expect(short.status).toBe(404);

    const unknownToken = 'A'.repeat(43);
    const unknown = await confirmGet(unknownToken);
    expect(unknown.status).toBe(404);
    const message = (await unknown.json()).message as string;
    expect(message).toBe('Linkul de confirmare nu este valid. Verifică adresa sau cere un link nou membrului.');
    expect(message).not.toContain('Ioana');

    const limitedToken = 'B'.repeat(43);
    let last: Response | null = null;
    for (let attempt = 0; attempt < 11; attempt += 1) {
      last = await confirmGet(limitedToken);
      if (last.status === 429) break;
      expect(last.status).toBe(404);
    }
    expect(last?.status).toBe(429);
    expect((await last!.json()).message).toContain('Prea multe încercări');
    expect(Number(last!.headers.get('retry-after'))).toBeGreaterThan(0);
  });

  test('account deletion cascades the delivery row', async () => {
    const {cookie, memberId} = await newMember('Flux Șters');
    await prepareProxy(cookie);
    await markSent(cookie);
    expect(await deliveryRow(memberId)).not.toBeNull();

    const deleted = await deleteMemberAccount(db, memberId);
    expect(deleted.member).toBe(1);
    expect(await deliveryRow(memberId)).toBeNull();
    const forms = await db.query<{total: number}>(
      'SELECT count(*)::int AS total FROM proxy_form WHERE member_id = $1',
      [memberId],
    );
    expect(forms[0]?.total).toBe(0);
  });

  test('report counts sent and confirmed with the same <3 suppression and no names', async () => {
    await db.query(`
      INSERT INTO assembly (id, society_id, title, date, place, status, proxy_deadline)
      VALUES ('report-proxy-asm', 'upfr', 'Adunare pentru raportul de procuri',
              '2027-06-01T10:00:00Z', 'Online', 'upcoming', '2027-05-25T10:00:00Z')
      ON CONFLICT (id) DO NOTHING
    `);

    const add = async (suffix: string, state: 'sent_by_member' | 'holder_confirmed') => {
      await db.query(
        `INSERT INTO member (id, name, language, consent_at) VALUES ($1, $2, 'ro', now())
         ON CONFLICT (id) DO NOTHING`,
        [`rp-${suffix}`, `Membru raport ${suffix}`],
      );
      await db.query(
        `INSERT INTO proxy_form (id, member_id, assembly_id, holder_name)
         VALUES ($1, $2, 'report-proxy-asm', 'Mandatar raport') ON CONFLICT (id) DO NOTHING`,
        [`rp-form-${suffix}`, `rp-${suffix}`],
      );
      await db.query(`
        INSERT INTO proxy_delivery
          (proxy_form_id, member_id, assembly_id, state, sent_at, confirmed_at, expires_at)
        VALUES ($1, $2, 'report-proxy-asm', $3, now(), $4, '2027-05-25T10:00:00Z')
        ON CONFLICT (proxy_form_id) DO NOTHING
      `, [
        `rp-form-${suffix}`,
        `rp-${suffix}`,
        state,
        state === 'holder_confirmed' ? new Date().toISOString() : null,
      ]);
    };

    await add('1', 'sent_by_member');
    await add('2', 'holder_confirmed');
    let report = await buildReport(db);
    let row = report.assemblies.find(item => item.id === 'report-proxy-asm');
    expect(row?.counts.proxiesSent).toBeNull();
    expect(row?.counts.proxiesConfirmed).toBeNull();

    await add('3', 'holder_confirmed');
    await db.query(`
      UPDATE proxy_delivery SET state = 'holder_confirmed', confirmed_at = now()
      WHERE proxy_form_id = 'rp-form-1'
    `);
    report = await buildReport(db);
    row = report.assemblies.find(item => item.id === 'report-proxy-asm');
    expect(row?.counts.proxiesSent).toBe(3);
    expect(row?.counts.proxiesConfirmed).toBe(3);

    const payload = JSON.stringify(row);
    expect(payload).not.toContain('Membru raport');
    expect(payload).not.toContain('rp-1');
  });
});
