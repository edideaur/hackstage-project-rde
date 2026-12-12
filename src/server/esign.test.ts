import {afterAll, beforeAll, describe, expect, test} from 'bun:test';
import {createHmac} from 'node:crypto';
import {mkdtempSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {closeDatabase, ensureDatabase, type Database} from './db';
import {esignApiRoutes} from './esign-api';
import {
  createHttpEsignProvider,
  createMockEsignProvider,
  esignWebhookSignature,
  readEsignConfig,
} from './esign';
import {memberApiRoutes} from './member-api';

const dataDir = mkdtempSync(join(tmpdir(), 'quorum-esign-'));
Bun.env.PGLITE_DATA_DIR = dataDir;

const assemblyId = 'upfr-aga-2026';
const agendaItemId = 'upfr-yt-reporting';
const webhookSecret = 'test-esign-webhook-secret';
const envKeys = [
  'ESIGN_PROVIDER', 'ESIGN_API_URL', 'ESIGN_API_KEY', 'ESIGN_WEBHOOK_SECRET', 'ESIGN_MOCK',
] as const;
const originalEnv = Object.fromEntries(envKeys.map(key => [key, Bun.env[key]]));

let db: Database;

type Json = Record<string, any>;
type SignedUp = {body: Json; cookie: string};

function setEsignEnv(values: Partial<Record<(typeof envKeys)[number], string | undefined>>) {
  for (const key of envKeys) {
    const value = values[key];
    if (value === undefined) delete Bun.env[key];
    else Bun.env[key] = value;
  }
}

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

function get(path: string, cookie?: string) {
  return new Request(`http://quorum.test${path}`, {headers: cookie ? {Cookie: cookie} : {}});
}

function cookieFrom(response: Response) {
  const header = response.headers.get('set-cookie');
  if (!header) throw new Error('missing session cookie');
  return header.split(';')[0];
}

async function signUp(name: string): Promise<SignedUp> {
  const response = await memberApiRoutes['/api/member/session'].POST(post('/api/member/session', {
    name,
    consent: true,
    societies: ['upfr'],
    memberNumbers: {},
  }));
  return {body: await response.json() as Json, cookie: cookieFrom(response)};
}

async function prepareProxy(cookie: string, holderName = 'Mandatar Test') {
  const response = await memberApiRoutes['/api/member/proxy'].PUT(put('/api/member/proxy', {
    assemblyId,
    holderName,
    instructions: {[agendaItemId]: 'for'},
  }, cookie));
  expect(response.status).toBe(200);
}

function webhookRequest(body: string, signature?: string) {
  return new Request('http://quorum.test/api/esign/webhook', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(signature ? {'x-esign-signature': signature} : {}),
    },
    body,
  });
}

async function rowFor(requestId: string) {
  const rows = await db.query<{
    status: string;
    signature_level: string | null;
    completed_at: string | null;
    provider: string;
  }>(
    `SELECT status, signature_level, completed_at, provider FROM esign_request WHERE request_id = $1`,
    [requestId],
  );
  return rows[0];
}

beforeAll(async () => {
  await rm(dataDir, {recursive: true, force: true});
  db = await ensureDatabase();
});

afterAll(async () => {
  for (const key of envKeys) {
    const value = originalEnv[key];
    if (value === undefined) delete Bun.env[key];
    else Bun.env[key] = value;
  }
  await closeDatabase();
  await rm(dataDir, {recursive: true, force: true});
});

describe('unconfigured provider', () => {
  test('requires a member session for both status and signing', async () => {
    setEsignEnv({});

    const status = await esignApiRoutes['/api/member/esign/proxy'].GET(
      get(`/api/member/esign/proxy?assemblyId=${assemblyId}`),
    );
    expect(status.status).toBe(401);

    const sign = await esignApiRoutes['/api/member/esign/proxy'].POST(
      post('/api/member/esign/proxy', {assemblyId}),
    );
    expect(sign.status).toBe(401);
  });

  test('returns a 503 with Romanian print-and-sign fallback copy', async () => {
    setEsignEnv({});
    const member = await signUp('Membru Fără Furnizor');

    const status = await esignApiRoutes['/api/member/esign/proxy'].GET(
      get(`/api/member/esign/proxy?assemblyId=${assemblyId}`, member.cookie),
    );
    expect(status.status).toBe(200);
    const state = await status.json() as Json;
    expect(state.configured).toBe(false);
    expect(state.provider).toBeNull();
    expect(state.message).toContain('nu este configurată');

    const response = await esignApiRoutes['/api/member/esign/proxy'].POST(
      post('/api/member/esign/proxy', {assemblyId}, member.cookie),
    );
    expect(response.status).toBe(503);
    const body = await response.json() as Json;
    expect(body.code).toBe('esign_unconfigured');
    expect(body.message).toContain('Descarcă procura, semneaz-o cu pixul');
    expect(body.message).toContain('Quorum nu primește documentul semnat');
    expect(body.fallbackSteps).toHaveLength(3);

    const rows = await db.query<{total: number}>(
      `SELECT count(*)::int AS total FROM esign_request WHERE member_id = $1`,
      [member.body.member.id],
    );
    expect(rows[0]?.total).toBe(0);
  });
});

describe('mock provider', () => {
  test('creates a signing request and returns a signing URL without storing PDF bytes', async () => {
    setEsignEnv({
      ESIGN_MOCK: '1',
      ESIGN_PROVIDER: 'mocktest',
      ESIGN_WEBHOOK_SECRET: webhookSecret,
    });
    const member = await signUp('Membru Mock');
    await prepareProxy(member.cookie, 'Mandatar Mock');

    const response = await esignApiRoutes['/api/member/esign/proxy'].POST(
      post('/api/member/esign/proxy', {assemblyId}, member.cookie),
    );
    expect(response.status).toBe(200);
    const body = await response.json() as Json;
    expect(body.provider).toBe('mocktest');
    expect(body.requestId.startsWith('esr_mock_')).toBe(true);
    expect(body.signingUrl).toContain('/semnare/');
    expect(body.request.status).toBe('signing_requested');

    const row = await rowFor(body.requestId);
    expect(row?.status).toBe('signing_requested');
    expect(row?.provider).toBe('mocktest');
    expect(row?.signature_level).toBeNull();

    // The row is a hand-off only: no column and no value carries the PDF.
    const stored = await db.query<Json>(`SELECT * FROM esign_request WHERE request_id = $1`, [body.requestId]);
    expect(JSON.stringify(stored[0])).not.toContain('%PDF');
    const columns = await db.query<{data_type: string}>(`
      SELECT data_type FROM information_schema.columns
      WHERE table_name = 'esign_request' AND data_type IN ('bytea', 'blob')
    `);
    expect(columns).toHaveLength(0);

    const audit = await db.query<{action: string; object_id: string; detail: unknown}>(
      `SELECT action, object_id, detail FROM audit_log WHERE action = 'proxy.esign.requested' ORDER BY at DESC LIMIT 1`,
    );
    expect(audit[0]?.object_id.startsWith('member:')).toBe(true);
    expect(JSON.stringify(audit[0]?.detail)).not.toContain('Mandatar Mock');
    expect(JSON.stringify(audit[0]?.detail)).not.toContain('signingUrl');

    // Quorum never moves the prepared proxy to "submitted".
    const proxyRows = await db.query<Json>(
      `SELECT * FROM proxy_form WHERE member_id = $1 AND assembly_id = $2`,
      [member.body.member.id, assemblyId],
    );
    expect(proxyRows).toHaveLength(1);
    expect(JSON.stringify(proxyRows[0])).not.toContain('submitted');
    const proxyColumns = await db.query<{column_name: string}>(`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'proxy_form' AND column_name = 'status'
    `);
    expect(proxyColumns).toHaveLength(0);
  });

  test('rejects missing, wrong and tampered webhook signatures', async () => {
    setEsignEnv({
      ESIGN_MOCK: '1',
      ESIGN_PROVIDER: 'mocktest',
      ESIGN_WEBHOOK_SECRET: webhookSecret,
    });
    const member = await signUp('Membru Webhook');
    await prepareProxy(member.cookie, 'Mandatar Semnare');
    const created = await esignApiRoutes['/api/member/esign/proxy'].POST(
      post('/api/member/esign/proxy', {assemblyId}, member.cookie),
    );
    const {requestId} = await created.json() as Json;

    const signedBody = JSON.stringify({event: 'signed', requestId, signatureLevel: 'qualified'});
    const tamperedBody = JSON.stringify({event: 'signed', requestId, signatureLevel: 'simple'});

    const missing = await esignApiRoutes['/api/esign/webhook'].POST(webhookRequest(signedBody));
    expect(missing.status).toBe(401);

    const wrong = await esignApiRoutes['/api/esign/webhook'].POST(
      webhookRequest(signedBody, esignWebhookSignature('alt-secret', signedBody)),
    );
    expect(wrong.status).toBe(401);

    const tampered = await esignApiRoutes['/api/esign/webhook'].POST(
      webhookRequest(tamperedBody, esignWebhookSignature(webhookSecret, signedBody)),
    );
    expect(tampered.status).toBe(401);

    expect((await rowFor(requestId))?.status).toBe('signing_requested');
  });

  test('records a confirmed signature without document bytes and audits once', async () => {
    setEsignEnv({
      ESIGN_MOCK: '1',
      ESIGN_PROVIDER: 'mocktest',
      ESIGN_WEBHOOK_SECRET: webhookSecret,
    });
    const member = await signUp('Membru Semnat');
    await prepareProxy(member.cookie, 'Mandatar Semnat');
    const created = await esignApiRoutes['/api/member/esign/proxy'].POST(
      post('/api/member/esign/proxy', {assemblyId}, member.cookie),
    );
    const {requestId} = await created.json() as Json;

    const body = JSON.stringify({
      event: 'signed',
      requestId,
      signatureLevel: 'qualified',
      completedAt: '2026-12-12T10:00:00.000Z',
    });
    const response = await esignApiRoutes['/api/esign/webhook'].POST(
      webhookRequest(body, esignWebhookSignature(webhookSecret, body)),
    );
    expect(response.status).toBe(200);

    const row = await rowFor(requestId);
    expect(row?.status).toBe('signed_by_member');
    expect(row?.signature_level).toBe('qualified');
    expect(row?.completed_at).toBeTruthy();

    const stored = await db.query<Json>(`SELECT * FROM esign_request WHERE request_id = $1`, [requestId]);
    expect(JSON.stringify(stored[0])).not.toContain('%PDF');
    expect(JSON.stringify(stored[0])).not.toContain('signingUrl');

    const audits = await db.query<{action: string; detail: unknown}>(
      `SELECT action, detail FROM audit_log WHERE action = 'proxy.esign.signed' ORDER BY at DESC LIMIT 1`,
    );
    expect(audits[0]?.action).toBe('proxy.esign.signed');
    expect(JSON.stringify(audits[0]?.detail)).toContain('qualified');
    expect(JSON.stringify(audits[0]?.detail)).not.toContain(requestId);

    // A provider retry of the same event is idempotent and does not audit twice.
    const retry = await esignApiRoutes['/api/esign/webhook'].POST(
      webhookRequest(body, esignWebhookSignature(webhookSecret, body)),
    );
    expect(retry.status).toBe(200);
    expect((await retry.json() as Json).duplicate).toBe(true);
    const count = await db.query<{total: number}>(
      `SELECT count(*)::int AS total FROM audit_log WHERE action = 'proxy.esign.signed'`,
    );
    expect(count[0]?.total).toBe(1);

    const status = await esignApiRoutes['/api/member/esign/proxy'].GET(
      get(`/api/member/esign/proxy?assemblyId=${assemblyId}`, member.cookie),
    );
    const state = await status.json() as Json;
    expect(state.configured).toBe(true);
    expect(state.provider).toBe('mocktest');
    expect(state.request.status).toBe('signed_by_member');
    expect(state.request.signatureLevel).toBe('qualified');

    // The member export includes the hand-off metadata, never the document.
    const exported = await memberApiRoutes['/api/member/export'].GET(
      get('/api/member/export', member.cookie),
    );
    const payload = await exported.json() as Json;
    expect(payload.esignRequests).toHaveLength(1);
    expect(payload.esignRequests[0].status).toBe('signed_by_member');
    expect(payload.esignRequests[0].provider).toBe('mocktest');
    expect(JSON.stringify(payload)).not.toContain('%PDF');

    // Signing again is refused instead of creating a duplicate hand-off.
    const again = await esignApiRoutes['/api/member/esign/proxy'].POST(
      post('/api/member/esign/proxy', {assemblyId}, member.cookie),
    );
    expect(again.status).toBe(409);
    expect((await again.json() as Json).code).toBe('esign_already_signed');
  });

  test('records a failed provider event and audits it', async () => {
    setEsignEnv({
      ESIGN_MOCK: '1',
      ESIGN_PROVIDER: 'mocktest',
      ESIGN_WEBHOOK_SECRET: webhookSecret,
    });
    const member = await signUp('Membru Eșuat');
    await prepareProxy(member.cookie, 'Mandatar Eșuat');
    const created = await esignApiRoutes['/api/member/esign/proxy'].POST(
      post('/api/member/esign/proxy', {assemblyId}, member.cookie),
    );
    const {requestId} = await created.json() as Json;

    const body = JSON.stringify({event: 'failed', requestId, reason: 'declined'});
    const response = await esignApiRoutes['/api/esign/webhook'].POST(
      webhookRequest(body, esignWebhookSignature(webhookSecret, body)),
    );
    expect(response.status).toBe(200);
    expect((await rowFor(requestId))?.status).toBe('failed');

    const audit = await db.query<{action: string}>(
      `SELECT action FROM audit_log WHERE action = 'proxy.esign.failed' ORDER BY at DESC LIMIT 1`,
    );
    expect(audit[0]?.action).toBe('proxy.esign.failed');
  });
});

describe('provider adapter', () => {
  test('reads configuration only when every value is present', () => {
    expect(readEsignConfig({})).toBeNull();
    expect(readEsignConfig({ESIGN_PROVIDER: 'certsign'})).toBeNull();
    const mock = readEsignConfig({ESIGN_MOCK: '1', ESIGN_PROVIDER: 'mock', NODE_ENV: 'test'});
    expect(mock?.mock).toBe(true);
    expect(mock?.provider).toBe('mock');
    expect(readEsignConfig({
      ESIGN_MOCK: '1',
      ESIGN_PROVIDER: 'mock',
      NODE_ENV: 'production',
    })).toBeNull();
    const configured = readEsignConfig({
      ESIGN_PROVIDER: 'certsign',
      ESIGN_API_URL: 'https://esign.example',
      ESIGN_API_KEY: 'key',
      ESIGN_WEBHOOK_SECRET: 'secret',
      NODE_ENV: 'production',
    });
    expect(configured?.mock).toBe(false);
  });

  test('mock provider creates a request without any network call', async () => {
    const provider = createMockEsignProvider({provider: 'mock', baseUrl: 'https://mock.example'});
    const result = await provider.createSigningRequest({
      memberId: 'mem_1',
      documentType: 'proxy',
      assemblyId,
      pdf: new Uint8Array([1, 2, 3]),
    });
    expect(result.provider).toBe('mock');
    expect(result.requestId.startsWith('esr_mock_')).toBe(true);
    expect(result.signingUrl).toBe('https://mock.example/semnare/' + encodeURIComponent(result.requestId) + '?tip=proxy');
  });

  test('HTTP provider streams the PDF once and never retries', async () => {
    let calls = 0;
    let fileBytes = 0;
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      calls += 1;
      const form = init?.body as FormData;
      const file = form.get('file') as File;
      fileBytes = (await file.arrayBuffer()).byteLength;
      const idempotencyKey = (init?.headers as Record<string, string>)['Idempotency-Key'];
      expect(idempotencyKey.startsWith('quorum-')).toBe(true);
      return Response.json({id: 'req-1', signingUrl: 'https://provider.example/sign/req-1'});
    }) as unknown as typeof fetch;

    const provider = createHttpEsignProvider({
      provider: 'certsign',
      apiUrl: 'https://provider.example/api',
      apiKey: 'key',
      fetchImpl,
    });
    const result = await provider.createSigningRequest({
      memberId: 'mem_1',
      documentType: 'proxy',
      assemblyId,
      pdf: new TextEncoder().encode('%PDF-1.4 test'),
    });
    expect(result.requestId).toBe('req-1');
    expect(fileBytes).toBeGreaterThan(0);
    expect(calls).toBe(1);

    let failedCalls = 0;
    const failing = createHttpEsignProvider({
      provider: 'certsign',
      apiUrl: 'https://provider.example/api',
      apiKey: 'key',
      fetchImpl: (async () => {
        failedCalls += 1;
        return new Response('boom', {status: 500});
      }) as unknown as typeof fetch,
    });
    await expect(failing.createSigningRequest({
      memberId: 'mem_1',
      documentType: 'proxy',
      assemblyId,
      pdf: new Uint8Array([1]),
    })).rejects.toThrow('provider 500');
    expect(failedCalls).toBe(1);
  });
});
