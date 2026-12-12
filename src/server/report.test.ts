import {createHash} from 'node:crypto';
import {afterEach, beforeEach, describe, expect, test} from 'bun:test';
import type {Database} from './db';
import {handleAgendaView, handleMemberEvent, memberApiRoutes} from './member-api';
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
      proxiesSent: null,
      proxiesConfirmed: null,
      guidesPrepared: null,
      printedGuides: null,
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
      proxiesSent: null,
      proxiesConfirmed: null,
      guidesPrepared: 3,
      printedGuides: null,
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
    expect(oldest?.comparison.status).toBe('n/a');
    expect(oldest?.comparison.note).toContain('n/a');
    expect(latest?.comparison.status).toBe('available');
    expect(latest?.comparisons.find(item => item.key === 'informed')?.status).toBe('insufficient');
    expect(latest?.comparisons.find(item => item.key === 'proposalBackers')?.status).toBe('not-comparable');
  });

  test('shows a real difference once both sides clear the suppression threshold', async () => {
    for (const id of ['m1', 'm2', 'm3']) {
      await addMember(db, id);
      await addView(db, id, 'item-1');
      await addView(db, id, 'item-2');
    }
    await db.query(`
      INSERT INTO assembly (id, society_id, title, date, place, status)
      VALUES ('asm-2', 'upfr', 'Adunarea următoare', '2028-03-20T10:00:00+02:00', 'Cluj', 'upcoming')
    `);
    for (const [index, id] of ['item-4', 'item-5'].entries()) {
      await db.query(`
        INSERT INTO agenda_item (
          id, assembly_id, order_index, title, summary_short, summary_long,
          citations, status, reviewed_by, reviewed_at
        ) VALUES ($1, 'asm-2', $2, 'Punct nou', 'Rezumat', 'Rezumat lung', '[]'::jsonb, 'approved', 'Test', now())
      `, [id, index + 1]);
    }
    for (const id of ['m1', 'm2', 'm3', 'm4', 'm5']) {
      await addMember(db, id);
      await addView(db, id, 'item-4');
      await addView(db, id, 'item-5');
    }
    // m6 opened only one item of asm-2 and must not count as informed there.
    await addMember(db, 'm6');
    await addView(db, 'm6', 'item-4');

    const report = await buildReport(db);
    const latest = report.assemblies[0];
    expect(latest?.counts.informed).toBe(5);
    const informed = latest?.comparisons.find(item => item.key === 'informed');
    expect(informed?.status).toBe('compared');
    expect(informed?.difference).toBe(2);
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
      methodology: {version: string; path: string; causalLimits: string[]; exclusions: string[]};
      metrics: Array<{key: string}>;
      funnel: {steps: Array<{key: string; count: number | null}>};
      assemblies: Array<Record<string, unknown>>;
    };
    expect(payload.suppression.minimum).toBe(3);
    expect(payload.methodology.version).toBe('1.1');
    expect(payload.methodology.path).toBe('/reporting-methodology.md');
    expect(payload.methodology.causalLimits.length).toBeGreaterThan(3);
    expect(payload.methodology.exclusions.length).toBeGreaterThan(2);
    expect(payload.funnel.steps.map(step => step.key)).toEqual([
      'home', 'joined', 'society', 'assembly', 'informed', 'intention', 'guide', 'backing',
    ]);
    expect(payload.assemblies).toHaveLength(1);
    expect(Object.keys(payload.assemblies[0] ?? {}).sort()).toEqual([
      'agendaItemCount',
      'comparison',
      'comparisons',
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

  test('publishes the methodology block with exact definitions and no raw table names', async () => {
    const report = await buildReport(db);
    expect(report.methodology.definitions.informed).toContain('2 puncte distincte');
    expect(report.methodology.collectionWindow.to).toBe(report.generatedAt);
    const text = JSON.stringify(report);
    expect(text).not.toContain('member_event');
    expect(text).not.toContain('assembly_feedback');
  });
});

describe('printed guides and activation funnel', () => {
  test('counts an explicit print once per member and union with prepared proxies', async () => {
    for (const id of ['m1', 'm2', 'm3']) {
      await addMember(db, id);
      await db.query(`
        INSERT INTO member_event (id, member_id, assembly_id, kind)
        VALUES ($1, $2, 'asm-1', 'guide_print')
      `, [`evt-${id}`, id]);
    }
    // m1 also prepared a proxy; the union must not count m1 twice.
    await addProxy(db, 'proxy-m1', 'm1');

    const counts = await countsFor();
    expect(counts.printedGuides).toBe(3);
    expect(counts.guidesPrepared).toBe(3);
    expect(counts.proxies).toBeNull();
  });

  test('suppresses every funnel step below 3 including zero', async () => {
    const report = await buildReport(db);
    for (const step of report.funnel.steps) {
      expect(step.count).toBeNull();
    }
  });

  test('publishes funnel steps once three distinct members reach them', async () => {
    for (const id of ['m1', 'm2', 'm3']) {
      await addMember(db, id);
      await db.query(`
        INSERT INTO member_event (id, member_id, assembly_id, kind)
        VALUES ($1, $2, 'asm-1', 'assembly_open')
      `, [`evt-open-${id}`, id]);
      await db.query(`
        INSERT INTO member_event (id, member_id, kind)
        VALUES ($1, $2, 'home_visit')
      `, [`evt-home-${id}`, id]);
      await addView(db, id, 'item-1');
      await addView(db, id, 'item-2');
      await addIntention(db, id, 'item-1');
      await addProxy(db, `proxy-${id}`, id);
      await addBacking(db, id);
    }
    const report = await buildReport(db);
    const byKey = new Map(report.funnel.steps.map(step => [step.key, step.count]));
    expect(byKey.get('home')).toBe(3);
    expect(byKey.get('joined')).toBe(3);
    expect(byKey.get('society')).toBeNull();
    expect(byKey.get('assembly')).toBe(3);
    expect(byKey.get('informed')).toBe(3);
    expect(byKey.get('intention')).toBe(3);
    expect(byKey.get('guide')).toBe(3);
    expect(byKey.get('backing')).toBe(3);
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

describe('member event endpoint', () => {
  test('is registered as a POST-only member route', () => {
    expect(Object.keys(memberApiRoutes['/api/member/event'])).toEqual(['POST']);
  });

  function post(body: unknown, token?: string) {
    return new Request('http://localhost/api/member/event', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? {cookie: `quorum_member=${token}`} : {}),
      },
      body: JSON.stringify(body),
    });
  }

  async function signIn(id: string) {
    await addMember(db, id);
    const token = `event-token-${id}`;
    const hash = createHash('sha256').update(token).digest('hex');
    await db.query(`
      INSERT INTO member_session (token_hash, member_id, expires_at)
      VALUES ($1, $2, now() + interval '1 day')
    `, [hash, id]);
    return token;
  }

  test('requires a member session and a known kind', async () => {
    expect((await handleMemberEvent(post({kind: 'home_visit'}), async () => db)).status).toBe(401);
    const token = await signIn('m1');
    expect((await handleMemberEvent(post({kind: 'other'}, token), async () => db)).status).toBe(400);
    expect((await handleMemberEvent(post({kind: 'guide_print'}, token), async () => db)).status).toBe(400);
    expect((await handleMemberEvent(post({kind: 'assembly_open', assemblyId: 'nu'}, token), async () => db)).status).toBe(404);
  });

  test('is idempotent and records a print for the assembly', async () => {
    const token = await signIn('m1');
    const first = await handleMemberEvent(post({kind: 'guide_print', assemblyId: 'asm-1'}, token), async () => db);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({kind: 'guide_print', assemblyId: 'asm-1', recorded: true});

    const second = await handleMemberEvent(post({kind: 'guide_print', assemblyId: 'asm-1'}, token), async () => db);
    expect(await second.json()).toEqual({kind: 'guide_print', assemblyId: 'asm-1', recorded: false});

    const home = await handleMemberEvent(post({kind: 'home_visit'}, token), async () => db);
    expect(await home.json()).toEqual({kind: 'home_visit', assemblyId: null, recorded: true});

    await signIn('m2');
    await signIn('m3');
    for (const id of ['m2', 'm3']) {
      await handleMemberEvent(post({kind: 'guide_print', assemblyId: 'asm-1'}, `event-token-${id}`), async () => db);
    }
    expect((await countsFor()).printedGuides).toBe(3);
  });

  test('cascades with account deletion', async () => {
    const token = await signIn('m-delete');
    await handleMemberEvent(post({kind: 'home_visit'}, token), async () => db);
    await db.query(`DELETE FROM member WHERE id = 'm-delete'`);
    const rows = await db.query<{total: number}>(
      `SELECT count(*)::int AS total FROM member_event WHERE member_id = 'm-delete'`,
    );
    expect(rows[0]?.total).toBe(0);
  });
});
