import {createHash} from 'node:crypto';
import {afterEach, beforeEach, describe, expect, test} from 'bun:test';
import type {Database} from './db';
import {handleAgendaView, memberApiRoutes} from './member-api';
import {buildReport, createReportRoutes} from './report-api';
import {
  addBacking,
  addIntention,
  addMember,
  addProxy,
  addView,
  createTestDatabase,
  seedReportFixture,
} from './test-db';

let db: Database;

beforeEach(async () => {
  db = await createTestDatabase();
  await seedReportFixture(db);
});

afterEach(async () => {
  await db.close();
});

async function countsFor(assemblyId = 'asm-1') {
  const report = await buildReport(db);
  const assembly = report.assemblies.find(item => item.id === assemblyId);
  if (!assembly) throw new Error(`missing assembly ${assemblyId}`);
  return assembly.counts;
}

describe('report suppression', () => {
  test('hides every count below 3, never showing 1 or 2', async () => {
    for (const id of ['m1', 'm2']) {
      await addMember(db, id);
      await addView(db, id, 'item-1');
      await addView(db, id, 'item-2');
      await addIntention(db, id, 'item-1');
      await addProxy(db, `proxy-${id}`, id);
      await addBacking(db, id);
    }

    expect(await countsFor()).toEqual({
      informed: null,
      intentions: null,
      proxies: null,
      proposalBackers: null,
    });

    await addMember(db, 'm3');
    await addView(db, 'm3', 'item-1');
    await addView(db, 'm3', 'item-2');
    await addIntention(db, 'm3', 'item-1');
    await addProxy(db, 'proxy-m3', 'm3');
    await addBacking(db, 'm3');

    expect(await countsFor()).toEqual({
      informed: 3,
      intentions: 3,
      proxies: 3,
      proposalBackers: 3,
    });
  });

  test('keeps zero as suppressed too', async () => {
    expect((await countsFor()).informed).toBeNull();
    expect((await countsFor()).proxies).toBeNull();
  });
});

describe('informed members', () => {
  test('counts a member who opened two distinct approved items once', async () => {
    for (const id of ['m1', 'm2', 'm3']) {
      await addMember(db, id);
      await addView(db, id, 'item-1');
      await addView(db, id, 'item-2');
    }
    expect((await countsFor()).informed).toBe(3);
  });

  test('ignores a repeated view of the same item, a single item and draft items', async () => {
    for (const id of ['m1', 'm2', 'm3']) {
      await addMember(db, id);
      await addView(db, id, 'item-1');
      await addView(db, id, 'item-2');
    }
    await addMember(db, 'm4');
    await addView(db, 'm4', 'item-1');
    await addView(db, 'm4', 'item-1');

    await addMember(db, 'm5');
    await addView(db, 'm5', 'item-1');

    await addMember(db, 'm6');
    await addView(db, 'm6', 'item-2');
    await addView(db, 'm6', 'item-draft');

    expect((await countsFor()).informed).toBe(3);
    const rows = await db.query<{total: number}>(
      `SELECT count(*)::int AS total FROM agenda_view WHERE member_id = 'm4'`,
    );
    expect(rows[0]?.total).toBe(1);
  });
});

describe('previous assembly comparison', () => {
  test('links the previous assembly of the same society only', async () => {
    await db.query(`
      INSERT INTO assembly (id, society_id, title, date, place, status)
      VALUES ('asm-2', 'upfr', 'Adunarea următoare', '2028-03-20T10:00:00+02:00', 'Cluj', 'upcoming')
    `);
    await db.query(`
      INSERT INTO agenda_item (
        id, assembly_id, order_index, title, summary_short, summary_long,
        citations, status, reviewed_by, reviewed_at
      ) VALUES ('item-4', 'asm-2', 1, 'Punct nou', 'Rezumat', 'Rezumat lung', '[]'::jsonb, 'approved', 'Test', now())
    `);

    const report = await buildReport(db);
    const [latest, oldest] = report.assemblies;
    expect(latest?.id).toBe('asm-2');
    expect(latest?.previous?.id).toBe('asm-1');
    expect(latest?.previous?.counts).toEqual(oldest?.counts ?? null);
    expect(oldest?.previous).toBeNull();
  });
});

describe('public report payload', () => {
  test('contains no member identifiers or individual vote data', async () => {
    await addMember(db, 'mem-secret-id', 'Ana Secret');
    await addView(db, 'mem-secret-id', 'item-1');
    await addView(db, 'mem-secret-id', 'item-2');
    await addIntention(db, 'mem-secret-id', 'item-1');
    await addProxy(db, 'proxy-secret', 'mem-secret-id');
    await addBacking(db, 'mem-secret-id');

    const routes = createReportRoutes(async () => db);
    const response = await routes['/api/report'].GET();
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');

    const text = await response.text();
    expect(text).not.toContain('mem-secret-id');
    expect(text).not.toContain('Ana Secret');
    expect(text).not.toContain('member_id');
    expect(text).not.toContain('memberId');
    expect(text).not.toContain('agenda_view');
    expect(text).not.toContain('"for"');
    expect(text).not.toContain('"against"');

    const payload = JSON.parse(text) as {
      suppression: {minimum: number};
      assemblies: Array<Record<string, unknown>>;
    };
    expect(payload.suppression.minimum).toBe(3);
    expect(payload.assemblies).toHaveLength(1);
    expect(Object.keys(payload.assemblies[0] ?? {}).sort()).toEqual([
      'agendaItemCount',
      'counts',
      'date',
      'id',
      'isSample',
      'previous',
      'society',
      'status',
      'title',
    ]);
  });
});

describe('agenda-view endpoint', () => {
  test('is registered as a POST-only member route', () => {
    expect(Object.keys(memberApiRoutes['/api/member/agenda-view'])).toEqual(['POST']);
  });

  function post(body: unknown, token?: string) {
    return new Request('http://localhost/api/member/agenda-view', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? {cookie: `quorum_member=${token}`} : {}),
      },
      body: JSON.stringify(body),
    });
  }

  test('requires a member session', async () => {
    const response = await handleAgendaView(post({agendaItemId: 'item-1'}), async () => db);
    expect(response.status).toBe(401);
  });

  test('is idempotent and rejects unpublished items', async () => {
    await addMember(db, 'm1');
    const token = 'agenda-view-token';
    const hash = createHash('sha256').update(token).digest('hex');
    await db.query(`
      INSERT INTO member_session (token_hash, member_id, expires_at)
      VALUES ($1, 'm1', now() + interval '1 day')
    `, [hash]);

    const first = await handleAgendaView(post({agendaItemId: 'item-1'}, token), async () => db);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({agendaItemId: 'item-1', recorded: true});

    const second = await handleAgendaView(post({agendaItemId: 'item-1'}, token), async () => db);
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({agendaItemId: 'item-1', recorded: false});

    const rows = await db.query<{total: number}>('SELECT count(*)::int AS total FROM agenda_view');
    expect(rows[0]?.total).toBe(1);

    const draft = await handleAgendaView(post({agendaItemId: 'item-draft'}, token), async () => db);
    expect(draft.status).toBe(404);
  });
});
