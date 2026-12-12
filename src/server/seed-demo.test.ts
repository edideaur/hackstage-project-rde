import {afterAll, beforeAll, describe, expect, test} from 'bun:test';
import {buildFeedbackReport} from './admin-feedback-api';
import {closeDatabase, ensureDatabase, type Database} from './db';
import {publicApiRoutes} from './public-api';
import {buildReport} from './report-api';
import {
  pastSampleAssemblyId,
  pastSampleFeedbackSeeds,
  seedDatabase,
} from './seed';
import {findRecommendation, validateSummary} from './summary-generator';

// Offline regression test for the demo story (EDI-27): a freshly seeded
// in-memory database must give one labelled sample assembly with future
// deadlines, three cited and neutral agenda items, and one open sample proposal.

// public-api hides vote counts below this number (see `>= 3` in getAssembly).
const SUPPRESSION_THRESHOLD = 3;

let db: Database;
let previousDatabaseUrl: string | undefined;
let previousDataDir: string | undefined;

beforeAll(async () => {
  previousDatabaseUrl = Bun.env.DATABASE_URL;
  previousDataDir = Bun.env.PGLITE_DATA_DIR;
  delete Bun.env.DATABASE_URL;
  Bun.env.PGLITE_DATA_DIR = 'memory://';
  await closeDatabase();
  db = await ensureDatabase();
});

afterAll(async () => {
  await closeDatabase();
  if (previousDatabaseUrl === undefined) delete Bun.env.DATABASE_URL;
  else Bun.env.DATABASE_URL = previousDatabaseUrl;
  if (previousDataDir === undefined) delete Bun.env.PGLITE_DATA_DIR;
  else Bun.env.PGLITE_DATA_DIR = previousDataDir;
});

type AgendaRow = {
  id: string;
  title: string;
  summary_short: string;
  summary_long: string;
  impact_performer: string | null;
  impact_songwriter: string | null;
  impact_producer: string | null;
  citations: unknown;
  status: string;
};

function parseCitations(value: unknown): Array<{page: number; quote: string}> {
  return typeof value === 'string' ? JSON.parse(value) : (value as Array<{page: number; quote: string}>);
}

async function approvedItems(assemblyId = 'upfr-aga-2026') {
  return db.query<AgendaRow>(
    `SELECT * FROM agenda_item WHERE status = 'approved' AND assembly_id = $1 ORDER BY order_index`,
    [assemblyId],
  );
}

describe('demo assembly', () => {
  test('there are four labelled sample assemblies: three upcoming, one past', async () => {
    const rows = await db.query<{
      id: string;
      title: string;
      place: string;
      date: Date;
      proxy_deadline: Date;
      proposal_deadline: Date;
      status: string;
    }>(`SELECT * FROM assembly WHERE is_sample ORDER BY date`);
    expect(rows).toHaveLength(4);
    expect(rows.map(row => row.id).sort()).toEqual(
      ['credidam-aga-2026', 'ucmr-ada-aga-2026', 'upfr-aga-2026', 'upfr-aga-past-demo'].sort(),
    );

    const pastAssembly = rows.find(row => row.id === pastSampleAssemblyId)!;
    const upcoming = rows.find(row => row.id === 'upfr-aga-2026')!;
    expect(upcoming.status).toBe('upcoming');
    expect(upcoming.title.toLowerCase()).toContain('demonstrativ');
    expect(upcoming.place.toLowerCase()).toContain('demonstrativ');
    for (const id of ['ucmr-ada-aga-2026', 'credidam-aga-2026']) {
      const societyAssembly = rows.find(row => row.id === id)!;
      expect(societyAssembly.status).toBe('upcoming');
      expect(societyAssembly.title.toLowerCase()).toContain('demonstrativ');
    }

    const now = Date.now();
    const date = new Date(upcoming!.date).getTime();
    const proxy = new Date(upcoming!.proxy_deadline).getTime();
    const proposal = new Date(upcoming!.proposal_deadline).getTime();
    expect(proposal).toBeGreaterThan(now);
    expect(proxy).toBeGreaterThan(proposal);
    expect(date).toBeGreaterThan(proxy);

    expect(pastAssembly!.id).toBe(pastSampleAssemblyId);
    expect(pastAssembly!.status).toBe('past');
    expect(pastAssembly!.title.toLowerCase()).toContain('demonstrativ');
    expect(pastAssembly!.place.toLowerCase()).toContain('demonstrativ');
    expect(new Date(pastAssembly!.date).getTime()).toBeLessThan(now);
  });

  test('the past sample has three approved items copied verbatim from the verified UPFR set', async () => {
    const upcomingItems = await approvedItems();
    const pastItems = await approvedItems(pastSampleAssemblyId);
    expect(pastItems).toHaveLength(3);

    const byTitle = new Map(upcomingItems.map(item => [item.title, item]));
    for (const item of pastItems) {
      const source = byTitle.get(item.title);
      expect(source).toBeTruthy();
      expect(item.summary_short).toBe(source!.summary_short);
      expect(item.summary_long).toBe(source!.summary_long);
      expect(parseCitations(item.citations)).toEqual(parseCitations(source!.citations));
    }
  });

  test('a stale sample assembly is moved forward on the next start, a real one is not', async () => {
    await db.query(`
      INSERT INTO assembly (id, society_id, title, date, place, proxy_deadline, proposal_deadline, status, is_sample)
      VALUES ('real-test', 'upfr', 'Adunare reală', '2020-01-01', 'Undeva', '2019-12-20', '2019-12-01', 'past', false)
    `);
    await db.query(`
      UPDATE assembly SET date = '2020-01-01', proxy_deadline = '2019-12-20', proposal_deadline = '2019-12-01',
        title = 'Adunarea Generală a Membrilor UPFR'
      WHERE id = 'upfr-aga-2026'
    `);
    await seedDatabase(db);

    const sample = (await db.query<{date: Date; title: string}>(`SELECT date, title FROM assembly WHERE id = 'upfr-aga-2026'`))[0]!;
    expect(new Date(sample.date).getTime()).toBeGreaterThan(Date.now());
    expect(sample.title.toLowerCase()).toContain('demonstrativ');
    const real = (await db.query<{date: Date}>(`SELECT date FROM assembly WHERE id = 'real-test'`))[0]!;
    expect(new Date(real.date).getUTCFullYear()).toBe(2020);
    await db.query(`DELETE FROM assembly WHERE id = 'real-test'`);
  });
});

describe('demo agenda', () => {
  test('exactly three approved items, each with a citation and impact for every member type', async () => {
    const items = await approvedItems();
    expect(items).toHaveLength(3);
    for (const item of items) {
      expect(parseCitations(item.citations).length).toBeGreaterThanOrEqual(1);
      expect(item.summary_short.trim()).not.toBe('');
      expect(item.summary_long.trim()).not.toBe('');
      expect(item.impact_performer?.trim()).toBeTruthy();
      expect(item.impact_songwriter?.trim()).toBeTruthy();
      expect(item.impact_producer?.trim()).toBeTruthy();
    }
  });

  test('every item passes the same checks as an AI draft: verbatim citations, 3-5 sentences, no voting advice', async () => {
    const chunks = await db.query<{page: number; section: string | null; text: string}>(
      `SELECT page, section, text FROM chunk WHERE document_id = 'upfr-policy-2026'`,
    );
    expect(chunks.length).toBeGreaterThan(0);
    for (const item of [...await approvedItems(), ...await approvedItems(pastSampleAssemblyId)]) {
      const result = validateSummary({
        one_line: item.summary_short,
        explanation: item.summary_long,
        impact_performer: item.impact_performer,
        impact_songwriter: item.impact_songwriter,
        impact_producer: item.impact_producer,
        citations: parseCitations(item.citations).map(({page, quote}) => ({page, quote})),
      }, chunks);
      expect({id: item.id, ...result}).toMatchObject({id: item.id, ok: true});
    }
  });

  test('no seeded text tells the member how to vote', async () => {
    const texts: string[] = [];
    for (const item of [...await approvedItems(), ...await approvedItems(pastSampleAssemblyId)]) {
      texts.push(item.title, item.summary_short, item.summary_long,
        item.impact_performer ?? '', item.impact_songwriter ?? '', item.impact_producer ?? '');
    }
    const proposals = await db.query<{title: string; summary: string; rationale: string; threshold_note: string | null}>(
      'SELECT title, summary, rationale, threshold_note FROM proposal',
    );
    for (const proposal of proposals) {
      texts.push(proposal.title, proposal.summary, proposal.rationale, proposal.threshold_note ?? '');
    }
    for (const text of texts) expect({text, hit: findRecommendation(text)}).toEqual({text, hit: null});
  });
});

describe('demo proposal', () => {
  test('is open, flagged sample, attributed and has a labelled threshold', async () => {
    const rows = await db.query<{
      status: string;
      is_sample: boolean;
      threshold: number | null;
      threshold_note: string | null;
      sources: unknown;
      proposer_name: string | null;
    }>(`
      SELECT p.status, p.is_sample, p.threshold, p.threshold_note, p.sources, m.name AS proposer_name
      FROM proposal p LEFT JOIN member m ON m.id = p.proposer_id
      WHERE p.id = 'youtube-monitoring'
    `);
    expect(rows).toHaveLength(1);
    const proposal = rows[0]!;
    expect(proposal.status).toBe('open');
    expect(proposal.is_sample).toBe(true);
    expect(proposal.threshold).toBeGreaterThan(0);
    expect(proposal.threshold_note?.toLowerCase()).toContain('demonstrativ');
    expect(proposal.proposer_name?.toLowerCase()).toContain('demonstrativ');
    const sources = typeof proposal.sources === 'string' ? JSON.parse(proposal.sources) : proposal.sources;
    expect((sources as unknown[]).length).toBeGreaterThanOrEqual(1);
  });

  test('has at least as many demo backers as the count-suppression threshold', async () => {
    const response = await publicApiRoutes['/api/proposal'].GET(new Request('http://localhost/api/proposal?id=youtube-monitoring'));
    const body = await response.json() as {proposal: {backers: number; threshold: number | null}};
    expect(body.proposal.backers).toBeGreaterThanOrEqual(SUPPRESSION_THRESHOLD);
    expect(body.proposal.backers).toBeLessThan(body.proposal.threshold ?? Infinity);
  });

  test('every agenda item shows at least one visible intention count to an anonymous reader', async () => {
    const response = await publicApiRoutes['/api/assembly'].GET(new Request('http://localhost/api/assembly?id=upfr-aga-2026'));
    const body = await response.json() as {agenda: Array<{counts: {for: number | null; total: number}}>};
    expect(body.agenda).toHaveLength(3);
    for (const item of body.agenda) {
      expect(item.counts.total).toBeGreaterThanOrEqual(SUPPRESSION_THRESHOLD);
      expect(item.counts.for).not.toBeNull();
    }
  });
});

describe('past demo feedback', () => {
  test('seeds labelled demo feedback from demo members only', async () => {
    const rows = await db.query<{
      id: string;
      member_id: string;
      comment: string;
      share_name: boolean;
      member_name: string;
    }>(`
      SELECT af.id, af.member_id, af.comment, af.share_name, m.name AS member_name
      FROM assembly_feedback af
      JOIN member m ON m.id = af.member_id
      WHERE af.assembly_id = $1
      ORDER BY af.submitted_at, af.id
    `, [pastSampleAssemblyId]);

    expect(rows).toHaveLength(pastSampleFeedbackSeeds.length);
    expect(rows.map(row => row.id)).toEqual(pastSampleFeedbackSeeds.map(seed => seed.id));
    for (const row of rows) {
      expect(row.member_id).toMatch(/^demo-member-\d{2}$/);
      expect(row.comment.startsWith('Eșantion demonstrativ:')).toBe(true);
    }
    expect(rows.filter(row => row.share_name)).toHaveLength(1);
    expect(rows.find(row => row.share_name)?.member_name).toBe('Membru demo 1');
  });

  test('admin feedback shows the past sample assembly with suppression still applied', async () => {
    const report = await buildFeedbackReport(db, pastSampleAssemblyId);
    expect(report.assemblies).toHaveLength(1);
    expect(report.assemblies[0]).toMatchObject({
      id: pastSampleAssemblyId,
      status: 'past',
      responses: 6,
      averageRating: 3.8,
      ratings: {'1': null, '2': null, '3': null, '4': null, '5': null},
      blockers: [{key: 'timp', label: 'Lipsă de timp', count: 3}],
    });
    expect(report.comments).toHaveLength(pastSampleFeedbackSeeds.length);
    expect(report.comments.filter(item => item.displayName === 'Anonim')).toHaveLength(5);
    expect(report.comments.filter(item => item.displayName === 'Membru demo 1')).toHaveLength(1);
    for (const item of report.comments) {
      expect(item.assemblyId).toBe(pastSampleAssemblyId);
      expect(item.comment?.startsWith('Eșantion demonstrativ:')).toBe(true);
    }
    expect(JSON.stringify(report)).not.toContain('demo-member-');
  });

  test('the public report lists the past assembly with every attendance count suppressed', async () => {
    const report = await buildReport(db);
    const past = report.assemblies.find(assembly => assembly.id === pastSampleAssemblyId);
    expect(past).toBeTruthy();
    expect(past!.isSample).toBe(true);
    expect(past!.status).toBe('past');
    expect(past!.agendaItemCount).toBe(3);
    const attendance = {...past!.counts};
    // Proposal support is measured per society, not per assembly, so it stays
    // visible; every assembly-level count must remain below the threshold.
    expect(attendance.proposalBackers).toBeGreaterThanOrEqual(SUPPRESSION_THRESHOLD);
    delete (attendance as {proposalBackers?: number | null}).proposalBackers;
    expect(Object.values(attendance)).toEqual(Array(7).fill(null));
    expect(past!.comparison.status).toBe('n/a');
    // Feedback is private and never becomes a public report count.
    expect(JSON.stringify(report)).not.toContain('Eșantion demonstrativ');
  });
});

describe('seed idempotence', () => {
  test('running the seed again changes no row counts', async () => {
    const count = async (table: string) => (await db.query<{n: number}>(`SELECT count(*)::int AS n FROM ${table}`))[0]!.n;
    const tables = ['society', 'assembly', 'agenda_item', 'proposal', 'backing', 'vote_intention', 'chunk', 'member', 'assembly_feedback'];
    const before = await Promise.all(tables.map(count));
    await seedDatabase(db);
    expect(await Promise.all(tables.map(count))).toEqual(before);
  });

  test('an upgraded database gets the threshold and proposer, a human-edited item is left alone', async () => {
    await db.query(`UPDATE proposal SET threshold = NULL, threshold_note = NULL, proposer_id = NULL WHERE id = 'youtube-monitoring'`);
    await db.query(`UPDATE agenda_item SET summary_short = 'Text editat de un om', reviewed_by = 'admin@example.org' WHERE id = 'upfr-yt-reporting'`);
    await db.query(`UPDATE agenda_item SET summary_short = 'Text vechi' WHERE id = 'upfr-yt-single-source'`);
    await seedDatabase(db);

    const proposal = (await db.query<{threshold: number | null; proposer_id: string | null}>(
      `SELECT threshold, proposer_id FROM proposal WHERE id = 'youtube-monitoring'`))[0]!;
    expect(proposal.threshold).toBeGreaterThan(0);
    expect(proposal.proposer_id).toBe('demo-proposer');
    const items = await db.query<{id: string; summary_short: string}>(
      `SELECT id, summary_short FROM agenda_item WHERE id IN ('upfr-yt-reporting', 'upfr-yt-single-source')`);
    expect(items.find(item => item.id === 'upfr-yt-reporting')?.summary_short).toBe('Text editat de un om');
    expect(items.find(item => item.id === 'upfr-yt-single-source')?.summary_short).not.toBe('Text vechi');
  });
});
