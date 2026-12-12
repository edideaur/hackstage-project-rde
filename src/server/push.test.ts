import {afterAll, beforeAll, describe, expect, test} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import type {Database} from './db';
import schemaSql from './schema.sql' with {type: 'text'};
import {createPushRoutes, type PushApiDeps} from './push-api';
import {
  buildPayload,
  isAllowedPushEndpoint,
  isInQuietHours,
  quietHoursEnd,
  safeMembersPath,
  shouldDeliver,
  type QuietHours,
} from './push-logic';
import {sendToMember, type PushSender} from './push';

const quiet = (start: string, end: string, timezone = 'UTC', enabled = true): QuietHours => ({
  enabled,
  start,
  end,
  timezone,
});

describe('quiet hours', () => {
  test('same-day window is [start, end)', () => {
    const q = quiet('13:00', '15:00');
    expect(isInQuietHours(new Date('2026-06-01T12:59:00Z'), q)).toBe(false);
    expect(isInQuietHours(new Date('2026-06-01T13:00:00Z'), q)).toBe(true);
    expect(isInQuietHours(new Date('2026-06-01T14:59:00Z'), q)).toBe(true);
    expect(isInQuietHours(new Date('2026-06-01T15:00:00Z'), q)).toBe(false);
  });

  test('window wrapping midnight covers both sides', () => {
    const q = quiet('22:00', '08:00');
    expect(isInQuietHours(new Date('2026-06-01T21:59:00Z'), q)).toBe(false);
    expect(isInQuietHours(new Date('2026-06-01T22:00:00Z'), q)).toBe(true);
    expect(isInQuietHours(new Date('2026-06-01T23:59:00Z'), q)).toBe(true);
    expect(isInQuietHours(new Date('2026-06-02T00:00:00Z'), q)).toBe(true);
    expect(isInQuietHours(new Date('2026-06-02T07:59:00Z'), q)).toBe(true);
    expect(isInQuietHours(new Date('2026-06-02T08:00:00Z'), q)).toBe(false);
  });

  test('uses the member timezone, including DST', () => {
    const q = quiet('22:00', '08:00', 'Europe/Bucharest');
    // Summer: UTC+3, so 19:30Z is 22:30 local -> quiet; 18:30Z is 21:30 local -> not quiet.
    expect(isInQuietHours(new Date('2026-07-01T19:30:00Z'), q)).toBe(true);
    expect(isInQuietHours(new Date('2026-07-01T18:30:00Z'), q)).toBe(false);
    // Winter: UTC+2, so 19:30Z is 21:30 local -> not quiet; 20:30Z is 22:30 local -> quiet.
    expect(isInQuietHours(new Date('2026-12-01T19:30:00Z'), q)).toBe(false);
    expect(isInQuietHours(new Date('2026-12-01T20:30:00Z'), q)).toBe(true);
  });

  test('different timezones disagree about the same instant', () => {
    const instant = new Date('2026-07-01T03:00:00Z');
    expect(isInQuietHours(instant, quiet('22:00', '08:00', 'Europe/Bucharest'))).toBe(true); // 06:00
    expect(isInQuietHours(instant, quiet('22:00', '08:00', 'Asia/Tokyo'))).toBe(false); // 12:00
  });

  test('disabled, empty or invalid windows are never quiet', () => {
    const now = new Date('2026-06-01T23:00:00Z');
    expect(isInQuietHours(now, quiet('22:00', '08:00', 'UTC', false))).toBe(false);
    expect(isInQuietHours(now, quiet('22:00', '22:00'))).toBe(false);
    expect(isInQuietHours(now, quiet('25:00', '08:00'))).toBe(false);
    expect(isInQuietHours(now, quiet('22:00', '08:00', 'Not/AZone'))).toBe(false);
  });

  test('quietHoursEnd gives the next end across midnight', () => {
    const q = quiet('22:00', '08:00');
    expect(quietHoursEnd(new Date('2026-06-01T23:30:20Z'), q)?.toISOString()).toBe('2026-06-02T08:00:00.000Z');
    expect(quietHoursEnd(new Date('2026-06-02T01:00:00Z'), q)?.toISOString()).toBe('2026-06-02T08:00:00.000Z');
    expect(quietHoursEnd(new Date('2026-06-02T12:00:00Z'), q)).toBeNull();
  });
});

describe('preference filtering', () => {
  const now = new Date('2026-06-01T12:00:00Z');
  const open = quiet('22:00', '08:00', 'UTC', false);

  test('types default to enabled and can be switched off', () => {
    expect(shouldDeliver('assembly_announced', {}, open, now)).toEqual({deliver: true});
    expect(shouldDeliver('assembly_announced', {assembly_announced: false}, open, now))
      .toEqual({deliver: false, reason: 'disabled'});
    expect(shouldDeliver('summary_published', {assembly_announced: false}, open, now)).toEqual({deliver: true});
  });

  test('quiet hours can be bypassed but a disabled type cannot', () => {
    const night = new Date('2026-06-01T23:00:00Z');
    const q = quiet('22:00', '08:00');
    expect(shouldDeliver('deadline_reminder', {}, q, night)).toEqual({deliver: false, reason: 'quiet_hours'});
    expect(shouldDeliver('deadline_reminder', {}, q, night, {ignoreQuietHours: true})).toEqual({deliver: true});
    expect(shouldDeliver('deadline_reminder', {deadline_reminder: false}, q, night, {ignoreQuietHours: true}))
      .toEqual({deliver: false, reason: 'disabled'});
  });
});

describe('endpoint and payload safety', () => {
  test('only https push-service hosts are accepted', () => {
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    expect(isAllowedPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/abc')).toBe(true);
    expect(isAllowedPushEndpoint('https://web.push.apple.com/abc')).toBe(true);
    expect(isAllowedPushEndpoint('https://wns2-par02p.notify.windows.com/?token=x')).toBe(true);
    expect(isAllowedPushEndpoint('http://fcm.googleapis.com/fcm/send/abc')).toBe(false);
    expect(isAllowedPushEndpoint('https://evil.example.com/fcm.googleapis.com')).toBe(false);
    expect(isAllowedPushEndpoint('https://notfcm.googleapis.com.evil.com/x')).toBe(false);
    expect(isAllowedPushEndpoint('https://127.0.0.1/x')).toBe(false);
    expect(isAllowedPushEndpoint('https://user:pw@fcm.googleapis.com/x')).toBe(false);
    expect(isAllowedPushEndpoint('https://push.test.example/x', ['push.test.example'])).toBe(true);
  });

  test('notification links stay inside /members', () => {
    expect(safeMembersPath('/members/assemblies/abc')).toBe('/members/assemblies/abc');
    expect(safeMembersPath('https://evil.example.com')).toBe('/members');
    expect(safeMembersPath('//evil.example.com')).toBe('/members');
    expect(safeMembersPath('/admin')).toBe('/members');
    expect(safeMembersPath('/members/../admin//x')).toBe('/members');
    expect(JSON.parse(buildPayload('summary_published', {title: 'T', body: 'B', url: '/x'})).url).toBe('/members');
  });
});

// A real (in-memory) Postgres for the tables, with a stub sender so nothing leaves the process.
let db: Database;
let pg: PGlite;

beforeAll(async () => {
  pg = new PGlite();
  await pg.waitReady;
  db = {
    driver: 'pglite',
    query: async (text, params = []) => (await pg.query(text, params as never[])).rows as never,
    exec: async text => void (await pg.exec(text)),
    close: () => pg.close(),
  };
  await db.exec(schemaSql);
  await db.exec(`
    INSERT INTO member (id, name) VALUES ('mem_a', 'Ana'), ('mem_b', 'Bogdan');
    INSERT INTO member_session (token_hash, member_id, expires_at) VALUES ('x', 'mem_a', now() + interval '1 day');
  `);
});

afterAll(async () => {
  await db.close();
});

const endpointA = 'https://fcm.googleapis.com/fcm/send/aaaa';
const endpointB = 'https://updates.push.services.mozilla.com/wpush/v2/bbbb';
const keys = {p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg'};

function apiFor(memberId: string | null): ReturnType<typeof createPushRoutes> {
  const deps: PushApiDeps = {
    getDb: async () => db,
    getMember: async () => (memberId ? {id: memberId} : null),
    isConfigured: () => true,
    publicKey: () => 'PUBLIC',
    extraHosts: () => [],
  };
  return createPushRoutes(deps);
}

const post = (endpoint: string) => new Request('http://x/api/member/push/subscription', {
  method: 'POST',
  headers: {'Content-Type': 'application/json', 'User-Agent': 'TestAgent/1.0'},
  body: JSON.stringify({endpoint, keys}),
});

describe('push API', () => {
  test('every member route answers 401 without a session', async () => {
    const api = apiFor(null);
    expect((await api['/api/member/push/subscription'].POST(post(endpointA))).status).toBe(401);
    expect((await api['/api/member/push/subscription'].DELETE(
      new Request(`http://x/api/member/push/subscription?endpoint=${endpointA}`, {method: 'DELETE'}),
    )).status).toBe(401);
    expect((await api['/api/member/push/preferences'].GET(new Request('http://x/'))).status).toBe(401);
    expect((await api['/api/member/push/preferences'].PUT(
      new Request('http://x/', {method: 'PUT', body: '{}'}),
    )).status).toBe(401);
    expect((await db.query('SELECT 1 FROM push_subscription')).length).toBe(0);
  });

  test('public key is public and reports disabled without VAPID keys', async () => {
    const enabled = await apiFor(null)['/api/push/public-key'].GET();
    expect(await enabled.json()).toEqual({enabled: true, publicKey: 'PUBLIC'});
    const disabled = createPushRoutes({...{
      getDb: async () => db, getMember: async () => null, extraHosts: () => [],
    }, isConfigured: () => false, publicKey: () => null});
    expect(await (await disabled['/api/push/public-key'].GET()).json()).toEqual({enabled: false, publicKey: null});
  });

  test('subscribing twice with the same endpoint keeps one row', async () => {
    const api = apiFor('mem_a');
    expect((await api['/api/member/push/subscription'].POST(post(endpointA))).status).toBe(200);
    expect((await api['/api/member/push/subscription'].POST(post(endpointA))).status).toBe(200);
    const rows = await db.query<{user_agent: string}>('SELECT user_agent FROM push_subscription');
    expect(rows.length).toBe(1);
    expect(rows[0].user_agent).toBe('TestAgent/1.0');
  });

  test('rejects bad endpoints and keys', async () => {
    const api = apiFor('mem_a');
    expect((await api['/api/member/push/subscription'].POST(post('https://internal.example/x'))).status).toBe(400);
    const badKeys = new Request('http://x/', {
      method: 'POST',
      body: JSON.stringify({endpoint: endpointA, keys: {p256dh: '!!', auth: 'x'}}),
    });
    expect((await api['/api/member/push/subscription'].POST(badKeys)).status).toBe(400);
  });

  test('an endpoint moves to the member who registers it last', async () => {
    await apiFor('mem_b')['/api/member/push/subscription'].POST(post(endpointA));
    const rows = await db.query<{member_id: string}>('SELECT member_id FROM push_subscription WHERE endpoint = $1', [endpointA]);
    expect(rows).toEqual([{member_id: 'mem_b'}]);
  });

  test('delete only removes the caller\'s own subscription', async () => {
    const del = (member: string) => apiFor(member)['/api/member/push/subscription'].DELETE(
      new Request(`http://x/api/member/push/subscription?endpoint=${encodeURIComponent(endpointA)}`, {method: 'DELETE'}),
    );
    await del('mem_a');
    expect((await db.query('SELECT 1 FROM push_subscription WHERE endpoint = $1', [endpointA])).length).toBe(1);
    await del('mem_b');
    expect((await db.query('SELECT 1 FROM push_subscription WHERE endpoint = $1', [endpointA])).length).toBe(0);
  });

  test('preferences round-trip with validation', async () => {
    const api = apiFor('mem_a');
    const put = (body: unknown) => api['/api/member/push/preferences'].PUT(
      new Request('http://x/', {method: 'PUT', body: JSON.stringify(body)}),
    );
    const initial = await (await api['/api/member/push/preferences'].GET(new Request('http://x/'))).json() as {
      types: Array<{type: string; enabled: boolean}>; quietHours: QuietHours;
    };
    expect(initial.types.every(item => item.enabled)).toBe(true);
    expect(initial.quietHours.enabled).toBe(false);

    const saved = await (await put({
      types: {deadline_reminder: false},
      quietHours: {enabled: true, start: '23:00', end: '07:30', timezone: 'Europe/Bucharest'},
    })).json() as {types: Array<{type: string; enabled: boolean}>; quietHours: QuietHours};
    expect(saved.types.find(item => item.type === 'deadline_reminder')?.enabled).toBe(false);
    expect(saved.quietHours).toEqual({enabled: true, start: '23:00', end: '07:30', timezone: 'Europe/Bucharest'});

    expect((await put({types: {nope: true}})).status).toBe(400);
    expect((await put({quietHours: {enabled: true, start: '9pm', end: '08:00'}})).status).toBe(400);
    expect((await put({quietHours: {enabled: true, start: '08:00', end: '08:00'}})).status).toBe(400);
    expect((await put({quietHours: {timezone: 'Mars/Base'}})).status).toBe(400);
  });
});

describe('sendToMember', () => {
  async function reset() {
    await db.exec(`
      DELETE FROM push_subscription; DELETE FROM push_preference; DELETE FROM push_quiet_hours;
      INSERT INTO push_subscription (id, member_id, endpoint, p256dh, auth) VALUES
        ('s1', 'mem_a', '${endpointA}', 'k1', 'a1'),
        ('s2', 'mem_a', '${endpointB}', 'k2', 'a2');
    `);
  }

  test('delivers to every device and builds a safe payload', async () => {
    await reset();
    const calls: Array<{endpoint: string; payload: string}> = [];
    const sender: PushSender = async (subscription, payload) => {
      calls.push({endpoint: subscription.endpoint, payload});
    };
    const result = await sendToMember('mem_a', 'summary_published', {title: 'Rezumat', body: 'Gata', url: '/members/assemblies/x'}, {db, sender});
    expect(result).toEqual({sent: 2, removed: 0, failed: 0});
    expect(calls.map(call => call.endpoint).sort()).toEqual([endpointA, endpointB].sort());
    expect(JSON.parse(calls[0].payload)).toMatchObject({type: 'summary_published', url: '/members/assemblies/x'});
  });

  test('removes subscriptions that answer 404 or 410 and keeps the rest', async () => {
    await reset();
    const sender: PushSender = async subscription => {
      if (subscription.endpoint === endpointA) throw Object.assign(new Error('Gone'), {statusCode: 410});
    };
    const result = await sendToMember('mem_a', 'assembly_announced', {title: 'T', body: 'B'}, {db, sender});
    expect(result).toEqual({sent: 1, removed: 1, failed: 0});
    const left = await db.query<{endpoint: string}>('SELECT endpoint FROM push_subscription');
    expect(left).toEqual([{endpoint: endpointB}]);

    const notFound: PushSender = async () => { throw Object.assign(new Error('nf'), {statusCode: 404}); };
    expect(await sendToMember('mem_a', 'assembly_announced', {title: 'T', body: 'B'}, {db, sender: notFound}))
      .toEqual({sent: 0, removed: 1, failed: 0});
    expect((await db.query('SELECT 1 FROM push_subscription')).length).toBe(0);
  });

  test('keeps subscriptions on transient errors', async () => {
    await reset();
    const sender: PushSender = async () => { throw Object.assign(new Error('boom'), {statusCode: 503}); };
    const result = await sendToMember('mem_a', 'assembly_announced', {title: 'T', body: 'B'}, {db, sender});
    expect(result).toEqual({sent: 0, removed: 0, failed: 2});
    expect((await db.query('SELECT 1 FROM push_subscription')).length).toBe(2);
  });

  test('skips switched-off types and quiet hours without calling the sender', async () => {
    await reset();
    let called = 0;
    const sender: PushSender = async () => { called += 1; };
    await db.exec(`INSERT INTO push_preference (member_id, type, enabled) VALUES ('mem_a', 'deadline_reminder', false)`);
    expect((await sendToMember('mem_a', 'deadline_reminder', {title: 'T', body: 'B'}, {db, sender})).skipped).toBe('disabled');

    await db.exec(`INSERT INTO push_quiet_hours (member_id, enabled, quiet_hours_start, quiet_hours_end, timezone)
      VALUES ('mem_a', true, '22:00', '08:00', 'Europe/Bucharest')`);
    const night = new Date('2026-07-01T20:00:00Z'); // 23:00 in Bucharest
    const quietResult = await sendToMember('mem_a', 'summary_published', {title: 'T', body: 'B'}, {db, sender, now: night});
    expect(quietResult.skipped).toBe('quiet_hours');
    expect(quietResult.retryAfter?.toISOString()).toBe('2026-07-02T05:00:00.000Z');
    expect(called).toBe(0);

    const morning = new Date('2026-07-02T06:00:00Z'); // 09:00 in Bucharest
    expect((await sendToMember('mem_a', 'summary_published', {title: 'T', body: 'B'}, {db, sender, now: morning})).sent).toBe(2);
  });

  test('reports members without subscriptions', async () => {
    await reset();
    const sender: PushSender = async () => {};
    expect((await sendToMember('mem_b', 'summary_published', {title: 'T', body: 'B'}, {db, sender})).skipped)
      .toBe('no_subscription');
  });

  test('deleting a member cascades to push rows', async () => {
    await reset();
    await db.exec(`INSERT INTO push_preference (member_id, type, enabled) VALUES ('mem_a', 'deadline_reminder', false)`);
    await db.exec(`DELETE FROM member WHERE id = 'mem_a'`);
    expect((await db.query('SELECT 1 FROM push_subscription')).length).toBe(0);
    expect((await db.query('SELECT 1 FROM push_preference')).length).toBe(0);
  });
});
