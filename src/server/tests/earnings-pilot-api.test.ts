import {afterAll, beforeAll, describe, expect, test} from 'bun:test';
import {startTestServer, type TestServer} from '../test-helpers';

let server: TestServer;
let fake: ReturnType<typeof Bun.serve>;
let mode: 'ok' | 'unauthorized' = 'ok';
let exchanges = 0;

beforeAll(async () => {
  fake = Bun.serve({
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      if (url.pathname === '/api/engine/session') {
        exchanges += 1;
        if (request.headers.get('authorization') !== 'Bearer master-api-test') {
          return Response.json({message: 'bad master token'}, {status: 401});
        }
        const body = await request.json() as {memberId?: unknown};
        return Response.json({
          token: `scoped-${body.memberId ?? 'none'}-${exchanges}`,
          expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
          scopes: ['earnings:read'],
        });
      }
      if (url.pathname === '/api/member-earnings') {
        if (mode === 'unauthorized') return Response.json({message: 'expired'}, {status: 401});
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

  server = await startTestServer({
    env: {
      ENGINE_API_URL: fake.url.toString().replace(/\/$/, ''),
      ENGINE_API_TOKEN: 'master-api-test',
      // AI is configured but the kill switch is on: the ask route must fall
      // back to the local documents without ever calling this URL.
      LLM_API_URL: 'http://127.0.0.1:9/v1/chat/completions',
      LLM_API_KEY: 'test-key',
      AI_KILL_SWITCH: '1',
      AI_MONTHLY_CAP_USD: '5',
    },
  });
}, 60_000);

afterAll(async () => {
  await server.stop();
  fake.stop(true);
});

const anonymous = () => server.client.fresh();

describe('engine link pilot API', () => {
  test('every member-only engine route rejects an anonymous caller', async () => {
    expect((await anonymous().get('/api/member-earnings')).status).toBe(401);
    expect((await anonymous().post('/api/engine/session', {json: {}})).status).toBe(401);
    expect((await anonymous().delete('/api/member/engine-link')).status).toBe(401);
  });

  test('connect, read the scoped catalogue, then disconnect', async () => {
    const member = anonymous();
    await member.joinAsMember('Pilot Membru', ['upfr']);

    const before = await member.get('/api/member-earnings');
    expect(before.status).toBe(200);
    expect(before.body).toMatchObject({connected: false, isMock: false, rows: []});

    const connected = await member.post('/api/engine/session', {json: {}});
    expect(connected.status).toBe(200);
    expect(connected.body).toMatchObject({connected: true, mode: 'engine', scopes: ['earnings:read']});

    const after = await member.get('/api/member-earnings');
    expect(after.status).toBe(200);
    expect(after.body).toMatchObject({connected: true, isMock: false, currency: 'RON', total: 2100});
    expect(after.body.rows).toHaveLength(2);
    expect(after.body.note).toContain('sumă confirmată');

    const disconnected = await member.delete('/api/member/engine-link');
    expect(disconnected.status).toBe(200);
    expect(disconnected.body).toMatchObject({connected: false, revoked: true});

    const closed = await member.get('/api/member-earnings');
    expect(closed.body).toMatchObject({connected: false, rows: []});
  });

  test('an expired scoped token asks the member to reconnect', async () => {
    const member = anonymous();
    await member.joinAsMember('Pilot Expirat');
    expect((await member.post('/api/engine/session', {json: {}})).status).toBe(200);

    mode = 'unauthorized';
    try {
      const expired = await member.get('/api/member-earnings');
      expect(expired.status).toBe(200);
      expect(expired.body).toMatchObject({connected: false, needsReconnect: true});
      expect(expired.body.note).toContain('Reconectează');

      // The link is revoked, so a plain read stays disconnected.
      const again = await member.get('/api/member-earnings');
      expect(again.body.connected).toBe(false);
    } finally {
      mode = 'ok';
    }
  });
});

describe('AI cost admin endpoint and fallback', () => {
  test('GET /api/admin/ai-usage is admin-only', async () => {
    expect((await anonymous().get('/api/admin/ai-usage')).status).toBe(403);
    const admin = anonymous();
    await admin.signInAsAdmin();
    const response = await admin.get('/api/admin/ai-usage');
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({monthlyCapUsd: 5, killSwitch: true});
    expect(response.body.features.summary).toMatchObject({capUsd: 3, costUsd: 0});
  });

  test('with the kill switch on, ask serves the local answer and says AI is unavailable', async () => {
    const member = anonymous();
    await member.joinAsMember('Membru Fără AI');
    const response = await member.post('/api/ask', {
      json: {question: 'Ce surse digitale ia în calcul politica? YouTube?'},
    });
    expect(response.status).toBe(200);
    expect(response.body.answered).toBe(true);
    expect(response.body.aiLimited).toBe(true);
    expect(response.body.citations[0].page).toBeGreaterThan(0);
    expect(response.text).not.toContain('test-key');
  });
});
