import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, test} from 'bun:test';
import type {Database} from './db';
import {
  activeEngineLink,
  connectEngineLink,
  disconnectEngineLink,
  memberEarnings,
  resetEnginePilotState,
} from './engine-pilot';
import {createTestDatabase} from './test-db';

type Mode = 'ok' | 'empty' | 'partial' | 'down' | 'unauthorized';

let db: Database;
let mode: Mode = 'ok';
let exchanges = 0;
let earningsCalls = 0;
let lastToken = '';
const tokensByMember = new Map<string, string>();
let fake: ReturnType<typeof Bun.serve>;

const envKeys = ['ENGINE_API_URL', 'ENGINE_API_TOKEN', 'ENGINE_EARNINGS_CACHE_TTL_MS', 'ENGINE_EARNINGS_STALE_TTL_MS'];
const savedEnv = new Map<string, string | undefined>();

beforeAll(async () => {
  fake = Bun.serve({
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      if (url.pathname === '/api/engine/session') {
        exchanges += 1;
        if (request.headers.get('authorization') !== 'Bearer master-test') {
          return Response.json({message: 'bad master token'}, {status: 401});
        }
        if (mode === 'down') return Response.json({message: 'down'}, {status: 500});
        const body = await request.json() as {memberId?: unknown};
        const memberId = typeof body.memberId === 'string' ? body.memberId : '';
        const token = `scoped-${memberId}-${exchanges}`;
        tokensByMember.set(memberId, token);
        return Response.json({
          token,
          expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
          scopes: ['earnings:read'],
        });
      }
      if (url.pathname === '/api/member-earnings') {
        earningsCalls += 1;
        lastToken = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
        if (mode === 'unauthorized') return Response.json({message: 'expired'}, {status: 401});
        if (mode === 'down') return Response.json({message: 'down'}, {status: 500});
        if (mode === 'empty') {
          return Response.json({asOf: '2026-12-12', currency: 'RON', total: 0, rows: []});
        }
        if (mode === 'partial') {
          return Response.json({
            asOf: '2026-12-12',
            currency: 'RON',
            total: 1240,
            rows: [{society: 'UPFR', song: 'Piesa pilot', amount: 1240, status: 'estimate'}],
            missingSocieties: ['UCMR-ADA', 'CREDIDAM'],
          });
        }
        return Response.json({
          asOf: '2026-12-12',
          currency: 'RON',
          total: 2100,
          rows: [
            {society: 'UPFR', song: 'Piesa pilot', amount: 1240, status: 'estimate'},
            {society: 'UCMR-ADA', song: 'Piesa pilot', amount: 860, status: 'estimate'},
          ],
        });
      }
      return new Response('not found', {status: 404});
    },
  });

  db = await createTestDatabase();
  for (const id of ['mem_engine_a', 'mem_engine_b']) {
    await db.query(`
      INSERT INTO member (id, name, language, consent_at) VALUES ($1, $1, 'ro', now())
    `, [id]);
  }
});

afterAll(async () => {
  fake.stop(true);
  await db.close();
  for (const key of envKeys) {
    const previous = savedEnv.get(key);
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
  }
});

beforeEach(() => {
  mode = 'ok';
  exchanges = 0;
  earningsCalls = 0;
  lastToken = '';
  tokensByMember.clear();
  resetEnginePilotState();
  savedEnv.set('ENGINE_API_URL', process.env.ENGINE_API_URL);
  savedEnv.set('ENGINE_API_TOKEN', process.env.ENGINE_API_TOKEN);
  savedEnv.set('ENGINE_EARNINGS_CACHE_TTL_MS', process.env.ENGINE_EARNINGS_CACHE_TTL_MS);
  savedEnv.set('ENGINE_EARNINGS_STALE_TTL_MS', process.env.ENGINE_EARNINGS_STALE_TTL_MS);
  process.env.ENGINE_API_URL = fake.url.toString().replace(/\/$/, '');
  process.env.ENGINE_API_TOKEN = 'master-test';
  delete process.env.ENGINE_EARNINGS_CACHE_TTL_MS;
  delete process.env.ENGINE_EARNINGS_STALE_TTL_MS;
});

afterEach(async () => {
  resetEnginePilotState();
  await db.exec('DELETE FROM engine_link');
  for (const key of envKeys) {
    const previous = savedEnv.get(key);
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
    savedEnv.delete(key);
  }
});

describe('engine token exchange', () => {
  test('exchanges the master credential for a token scoped to each member', async () => {
    const first = await connectEngineLink('mem_engine_a', db);
    const second = await connectEngineLink('mem_engine_b', db);
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(tokensByMember.get('mem_engine_a')).toContain('mem_engine_a');
    expect(tokensByMember.get('mem_engine_b')).toContain('mem_engine_b');
    expect(tokensByMember.get('mem_engine_a')).not.toBe(tokensByMember.get('mem_engine_b'));

    await memberEarnings('mem_engine_a', db);
    expect(lastToken).toContain('mem_engine_a');
    await memberEarnings('mem_engine_b', db);
    expect(lastToken).toContain('mem_engine_b');
  });

  test('stores only a token hash and no earnings rows', async () => {
    await connectEngineLink('mem_engine_a', db);
    const link = await db.query<{token_hash: string}>('SELECT token_hash FROM engine_link WHERE member_id = $1', ['mem_engine_a']);
    const token = tokensByMember.get('mem_engine_a') ?? '';
    expect(link[0]?.token_hash).toHaveLength(64);
    expect(link[0]?.token_hash).not.toBe(token);

    await memberEarnings('mem_engine_a', db);
    const tables = await db.query<{table_name: string}>(`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name ILIKE '%earning%'
    `);
    expect(tables).toEqual([]);
    const linkRows = await db.query<{total: number}>('SELECT count(*)::int AS total FROM engine_link');
    expect(linkRows[0]?.total).toBe(1);
  });
});

describe('engine link lifecycle', () => {
  test('a member without a link sees a disconnected empty state', async () => {
    const snapshot = await memberEarnings('mem_engine_a', db);
    expect(snapshot.connected).toBe(false);
    expect(snapshot.rows).toEqual([]);
    expect(snapshot.isMock).toBe(false);
    expect(snapshot.note).toContain('Conectează');
  });

  test('disconnect revokes the link and clears the cache', async () => {
    await connectEngineLink('mem_engine_a', db);
    expect(await activeEngineLink('mem_engine_a', db)).not.toBeNull();
    expect(await disconnectEngineLink('mem_engine_a', db)).toBe(true);

    expect(await activeEngineLink('mem_engine_a', db)).toBeNull();
    const snapshot = await memberEarnings('mem_engine_a', db);
    expect(snapshot.connected).toBe(false);
    expect(snapshot.total).toBe(0);
    // A second disconnect is harmless.
    expect(await disconnectEngineLink('mem_engine_a', db)).toBe(false);
  });
});

describe('pilot catalogue states', () => {
  test('serves the engine rows with an as-of date and estimate note', async () => {
    await connectEngineLink('mem_engine_a', db);
    const snapshot = await memberEarnings('mem_engine_a', db);
    expect(snapshot).toMatchObject({
      connected: true,
      isMock: false,
      degraded: false,
      stale: false,
      asOf: '2026-12-12',
      currency: 'RON',
      total: 2100,
    });
    expect(snapshot.rows).toHaveLength(2);
    expect(snapshot.note).toContain('sumă confirmată');
    expect(snapshot.formulaUrl).toContain('#formula');
  });

  test('handles an empty catalogue without inventing rows', async () => {
    mode = 'empty';
    await connectEngineLink('mem_engine_a', db);
    const snapshot = await memberEarnings('mem_engine_a', db);
    expect(snapshot.connected).toBe(true);
    expect(snapshot.rows).toEqual([]);
    expect(snapshot.total).toBe(0);
    expect(snapshot.isMock).toBe(false);
  });

  test('reports missing societies for partial data', async () => {
    mode = 'partial';
    await connectEngineLink('mem_engine_a', db);
    const snapshot = await memberEarnings('mem_engine_a', db);
    expect(snapshot.missingSocieties).toEqual(['UCMR-ADA', 'CREDIDAM']);
    expect(snapshot.rows).toHaveLength(1);
  });

  test('falls back to the last cached estimate when the engine is down', async () => {
    process.env.ENGINE_EARNINGS_CACHE_TTL_MS = '0';
    process.env.ENGINE_EARNINGS_STALE_TTL_MS = '10000';
    await connectEngineLink('mem_engine_a', db);
    const fresh = await memberEarnings('mem_engine_a', db);
    expect(fresh.rows).toHaveLength(2);

    mode = 'down';
    const stale = await memberEarnings('mem_engine_a', db);
    expect(stale.connected).toBe(true);
    expect(stale.stale).toBe(true);
    expect(stale.degraded).toBe(true);
    expect(stale.source).toBe('cache');
    expect(stale.rows).toHaveLength(2);
    expect(stale.note).toContain('temporar indisponibil');
  });

  test('uses a labelled mock when the engine is down and nothing is cached', async () => {
    await connectEngineLink('mem_engine_a', db);
    mode = 'down';
    const snapshot = await memberEarnings('mem_engine_a', db);
    expect(snapshot.connected).toBe(true);
    expect(snapshot.isMock).toBe(true);
    expect(snapshot.degraded).toBe(true);
    expect(snapshot.note).toContain('demonstrative');
  });

  test('caches a successful response for the TTL and then refetches', async () => {
    process.env.ENGINE_EARNINGS_CACHE_TTL_MS = '50';
    await connectEngineLink('mem_engine_a', db);
    await memberEarnings('mem_engine_a', db);
    await memberEarnings('mem_engine_a', db);
    expect(earningsCalls).toBe(1);

    await Bun.sleep(90);
    await memberEarnings('mem_engine_a', db);
    expect(earningsCalls).toBe(2);
  });

  test('a 401 from the engine revokes the link and asks for a reconnect', async () => {
    await connectEngineLink('mem_engine_a', db);
    mode = 'unauthorized';
    const snapshot = await memberEarnings('mem_engine_a', db);
    expect(snapshot.connected).toBe(false);
    expect(snapshot.needsReconnect).toBe(true);
    expect(snapshot.note).toContain('expirat');
    expect(await activeEngineLink('mem_engine_a', db)).toBeNull();
  });
});
