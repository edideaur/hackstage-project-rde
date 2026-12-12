import {afterAll, beforeAll, describe, expect, test} from 'bun:test';
import {mkdtempSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {closeDatabase, ensureDatabase, type Database} from './db';
import {consentVersion, memberApiRoutes} from './member-api';

const dataDir = mkdtempSync(join(tmpdir(), 'quorum-privacy-'));
Bun.env.PGLITE_DATA_DIR = dataDir;

type Json = Record<string, any>;
type SignedUp = Awaited<ReturnType<typeof signUp>>;

let db: Database;
let exportFixture: {a: SignedUp; b: SignedUp; item: {id: string; assembly_id: string}};

function post(path: string, body: unknown, cookie?: string) {
  return new Request(`http://quorum.test${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? {Cookie: cookie} : {}),
    },
    body: JSON.stringify(body),
  });
}

function put(path: string, body: unknown, cookie: string) {
  return new Request(`http://quorum.test${path}`, {
    method: 'PUT',
    headers: {'Content-Type': 'application/json', Cookie: cookie},
    body: JSON.stringify(body),
  });
}

function del(path: string, body: unknown, cookie: string) {
  return new Request(`http://quorum.test${path}`, {
    method: 'DELETE',
    headers: {'Content-Type': 'application/json', Cookie: cookie},
    body: JSON.stringify(body),
  });
}

function get(path: string, cookie?: string) {
  return new Request(`http://quorum.test${path}`, {
    headers: cookie ? {Cookie: cookie} : {},
  });
}

function cookieFrom(response: Response) {
  const header = response.headers.get('set-cookie');
  if (!header) throw new Error('missing session cookie');
  return header.split(';')[0];
}

async function signUp(name: string, societies: string[] = []) {
  const response = await memberApiRoutes['/api/member/session'].POST(post('/api/member/session', {
    name,
    consent: true,
    societies,
    memberNumbers: {},
  }));
  const body = await response.json() as Json;
  return {response, body, cookie: cookieFrom(response)};
}

async function countFor(table: string, memberId: string) {
  const rows = await db.query<{total: number}>(
    `SELECT count(*)::int AS total FROM ${table} WHERE member_id = $1`,
    [memberId],
  );
  return rows[0]?.total ?? 0;
}

beforeAll(async () => {
  await rm(dataDir, {recursive: true, force: true});
  db = await ensureDatabase();
});

afterAll(async () => {
  await closeDatabase();
  await rm(dataDir, {recursive: true, force: true});
});

describe('consent at sign-up', () => {
  test('refuses to create a member without an explicit consent', async () => {
    const response = await memberApiRoutes['/api/member/session'].POST(post('/api/member/session', {
      name: 'Fără Acord',
      consent: false,
      societies: [],
      memberNumbers: {},
    }));

    expect(response.status).toBe(400);
    const rows = await db.query<{id: string}>('SELECT id FROM member WHERE name = $1', ['Fără Acord']);
    expect(rows.length).toBe(0);
  });

  test('stores consent_at and the notice version when consent is given', async () => {
    const {response, body} = await signUp('Membru Consimțământ');

    expect(response.status).toBe(200);
    expect(body.member.consentAt).toBeTruthy();
    expect(body.member.consentVersion).toBe(consentVersion);

    const rows = await db.query<{consent_at: string; consent_version: string}>(
      'SELECT consent_at, consent_version FROM member WHERE id = $1',
      [body.member.id],
    );
    expect(rows[0]?.consent_at).toBeTruthy();
    expect(rows[0]?.consent_version).toBe(consentVersion);
  });
});

describe('export', () => {
  test('returns only the session member data, never another member', async () => {
    const a = await signUp('Export Ana', ['upfr']);
    const b = await signUp('Export Bogdan');

    await db.query(`
      INSERT INTO membership (member_id, society_id, member_number, status)
      VALUES ($1, 'upfr', 'B-SECRET-999', 'claimed')
    `, [b.body.member.id]);

    const items = await db.query<{id: string; assembly_id: string}>(
      `SELECT id, assembly_id FROM agenda_item
       WHERE status = 'approved' AND assembly_id = 'upfr-aga-2026' ORDER BY order_index LIMIT 1`,
    );
    const item = items[0];
    expect(item).toBeTruthy();

    const intentionResponse = await memberApiRoutes['/api/member/intention'].PUT(put('/api/member/intention', {
      agendaItemId: item.id,
      choice: 'for',
    }, a.cookie));
    expect(intentionResponse.status).toBe(200);

    const backingResponse = await memberApiRoutes['/api/member/backing'].PUT(put('/api/member/backing', {
      proposalId: 'youtube-monitoring',
      named: true,
    }, a.cookie));
    expect(backingResponse.status).toBe(200);

    const proxyResponse = await memberApiRoutes['/api/member/proxy'].PUT(put('/api/member/proxy', {
      assemblyId: item.assembly_id,
      holderName: 'Mandatar Ana',
      instructions: {[item.id]: 'for'},
    }, a.cookie));
    expect(proxyResponse.status).toBe(200);

    await db.query(`
      INSERT INTO vote_intention (member_id, agenda_item_id, choice)
      VALUES ($1, $2, 'against')
    `, [b.body.member.id, item.id]);

    const response = await memberApiRoutes['/api/member/export'].GET(get('/api/member/export', a.cookie));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toContain('attachment; filename="quorum-datele-mele-');

    const text = await response.text();
    const payload = JSON.parse(text) as Json;
    expect(payload.profile.id).toBe(a.body.member.id);
    expect(payload.profile.name).toBe('Export Ana');
    expect(payload.profile.consentVersion).toBe(consentVersion);
    expect(payload.memberships).toHaveLength(1);
    expect(payload.intentions).toHaveLength(1);
    expect(payload.intentions[0].choice).toBe('for');
    expect(payload.backings).toHaveLength(1);
    expect(payload.backings[0].named).toBe(true);
    expect(payload.proxyForms).toHaveLength(1);
    expect(payload.proxyForms[0].holderName).toBe('Mandatar Ana');

    expect(text).not.toContain(b.body.member.id);
    expect(text).not.toContain('Export Bogdan');
    expect(text).not.toContain('B-SECRET-999');
    expect(text).not.toContain('Mandatar Bogdan');

    const audit = await db.query<{object_id: string; detail: unknown}>(
      `SELECT object_id, detail FROM audit_log WHERE action = 'member.data.export' ORDER BY at DESC LIMIT 1`,
    );
    expect(audit.length).toBe(1);
    expect(audit[0]?.object_id.startsWith('member:')).toBe(true);
    expect(JSON.stringify(audit[0]?.detail)).not.toContain('Export Ana');

    // Keep these two members for the deletion test below.
    exportFixture = {a, b, item};
  });
});

describe('account deletion', () => {
  test('requires the typed confirmation', async () => {
    const {a} = exportFixture;
    const response = await memberApiRoutes['/api/member/account'].DELETE(
      del('/api/member/account', {confirm: 'nu'}, a.cookie),
    );
    expect(response.status).toBe(400);

    const rows = await db.query<{id: string}>('SELECT id FROM member WHERE id = $1', [a.body.member.id]);
    expect(rows.length).toBe(1);
  });

  test('cascades every personal row, keeps anonymous counts and audits without personal data', async () => {
    const {a, b, item} = exportFixture;
    const memberId = a.body.member.id as string;

    await db.query(
      `INSERT INTO question_log (id, member_id) VALUES ($1, $2)`,
      ['question_privacy_test', memberId],
    );
    await db.query(`
      INSERT INTO proposal (id, society_id, title, summary, rationale, proposer_id, is_sample)
      VALUES ('privacy-test-proposal', 'upfr', 'Test ștergere', 'Test', 'Test', $1, true)
    `, [memberId]);

    const backingBefore = await db.query<{total: number}>(
      `SELECT count(*)::int AS total FROM backing WHERE proposal_id = 'youtube-monitoring'`,
    );
    const intentionBefore = await db.query<{total: number}>(
      `SELECT count(*)::int AS total FROM vote_intention WHERE agenda_item_id = $1`,
      [item.id],
    );

    const response = await memberApiRoutes['/api/member/account'].DELETE(
      del('/api/member/account', {confirm: 'ȘTERGE'}, a.cookie),
    );
    const body = await response.json() as Json;

    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(body.ok).toBe(true);
    expect(body.deleted.member).toBe(1);
    expect(body.deleted.memberships).toBe(1);
    expect(body.deleted.intentions).toBe(1);
    expect(body.deleted.backings).toBe(1);
    expect(body.deleted.proxyForms).toBe(1);
    expect(body.deleted.sessions).toBe(1);
    expect(body.deleted.questions).toBe(1);

    for (const table of ['membership', 'vote_intention', 'backing', 'proxy_form', 'member_session', 'question_log']) {
      expect(await countFor(table, memberId)).toBe(0);
    }

    const memberRows = await db.query<{id: string}>('SELECT id FROM member WHERE id = $1', [memberId]);
    expect(memberRows.length).toBe(0);

    const proposal = await db.query<{proposer_id: string | null}>(
      `SELECT proposer_id FROM proposal WHERE id = 'privacy-test-proposal'`,
    );
    expect(proposal[0]?.proposer_id).toBeNull();

    // The other member is untouched.
    expect(await countFor('membership', b.body.member.id)).toBe(1);
    expect(await countFor('vote_intention', b.body.member.id)).toBe(1);

    // Old cookie no longer resolves to a member.
    const session = await memberApiRoutes['/api/member/session'].GET(
      get('/api/member/session', a.cookie),
    );
    const sessionBody = await session.json() as Json;
    expect(sessionBody.member).toBeNull();

    // Anonymous aggregates drop by exactly one row and keep working.
    const backingAfter = await db.query<{total: number}>(
      `SELECT count(*)::int AS total FROM backing WHERE proposal_id = 'youtube-monitoring'`,
    );
    const intentionAfter = await db.query<{total: number}>(
      `SELECT count(*)::int AS total FROM vote_intention WHERE agenda_item_id = $1`,
      [item.id],
    );
    expect(backingAfter[0]?.total).toBe((backingBefore[0]?.total ?? 0) - 1);
    expect(intentionAfter[0]?.total).toBe((intentionBefore[0]?.total ?? 0) - 1);

    const audit = await db.query<{actor: string; object_id: string; detail: unknown}>(
      `SELECT actor, object_id, detail FROM audit_log
       WHERE action = 'member.account.delete' ORDER BY at DESC LIMIT 1`,
    );
    expect(audit.length).toBe(1);
    expect(audit[0]?.actor).toBe('member-self');
    expect(audit[0]?.object_id.startsWith('member:')).toBe(true);
    expect(audit[0]?.object_id).not.toBe(memberId);
    const detail = JSON.stringify(audit[0]?.detail);
    expect(detail).not.toContain('Export Ana');
    expect(detail).not.toContain('Mandatar Ana');
    expect(detail).not.toContain('B-SECRET-999');
  });
});
