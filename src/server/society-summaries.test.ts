import {afterAll, beforeAll, describe, expect, test} from 'bun:test';
import {reviewAction, listReviewItems} from './admin-review-api';
import type {Database} from './db';
import {publicApiRoutes} from './public-api';
import {seedDatabase} from './seed';
import {findRecommendation, verifyCitations, type SourceChunk} from './summary-checks';
import {openTestDatabase} from './test-helpers';

// EDI-54: UCMR-ADA and CREDIDAM have their own labelled sample assemblies with
// reviewed summaries and verbatim citations from the public statutes, while the
// existing UPFR demo keeps working.

type AgendaRow = {
  id: string;
  assembly_id: string;
  title: string;
  summary_short: string;
  summary_long: string;
  impact_performer: string | null;
  impact_songwriter: string | null;
  impact_producer: string | null;
  citations: unknown;
  status: string;
  reviewed_by: string | null;
  source_document_id: string | null;
  source_url: string | null;
};

const newItemIds = [
  'ucmr-distribution-rules',
  'ucmr-quarterly-distribution',
  'ucmr-proxy-rules',
  'credidam-distribution-policy',
  'credidam-proxy-one-assembly',
  'credidam-member-documents',
];

function parseCitations(value: unknown): Array<{page: number; quote: string; section?: string}> {
  return typeof value === 'string' ? JSON.parse(value) : (value as Array<{page: number; quote: string}>);
}

let db: Database;
let cleanup: () => Promise<void>;

beforeAll(async () => {
  ({db, cleanup} = await openTestDatabase());
}, 60_000);

afterAll(async () => {
  await cleanup();
});

async function approvedSocietyItems() {
  return db.query<AgendaRow>(`
    SELECT ai.*, d.source_url
    FROM agenda_item ai
    LEFT JOIN document d ON d.id = ai.source_document_id
    WHERE ai.status = 'approved' AND ai.id = ANY($1::text[])
    ORDER BY ai.id
  `, [newItemIds]);
}

async function chunksFor(documentId: string) {
  return db.query<SourceChunk>(
    'SELECT page, section, text FROM chunk WHERE document_id = $1 ORDER BY page, id',
    [documentId],
  );
}

describe('sample assemblies', () => {
  test('all three societies have a labelled upcoming sample assembly, plus the past demo', async () => {
    const rows = await db.query<{
      id: string;
      society_id: string;
      title: string;
      place: string;
      date: Date;
      proxy_deadline: Date;
      proposal_deadline: Date;
      status: string;
      is_sample: boolean;
    }>('SELECT * FROM assembly WHERE is_sample ORDER BY id');
    expect(rows).toHaveLength(4);
    const upcoming = rows.filter(row => row.status === 'upcoming');
    expect(upcoming.map(row => row.society_id).sort()).toEqual(['credidam', 'ucmr-ada', 'upfr']);
    expect(rows.some(row => row.status === 'past')).toBe(true);
    for (const row of upcoming) {
      expect(row.is_sample).toBe(true);
      expect(row.status).toBe('upcoming');
      expect(row.title.toLowerCase()).toContain('demonstrativ');
      expect(row.place.toLowerCase()).toContain('demonstrativ');
      expect(new Date(row.proposal_deadline).getTime()).toBeGreaterThan(Date.now());
      expect(new Date(row.proxy_deadline).getTime()).toBeGreaterThan(new Date(row.proposal_deadline).getTime());
      expect(new Date(row.date).getTime()).toBeGreaterThan(new Date(row.proxy_deadline).getTime());
    }
  });

  test('the two new assemblies each have three approved items with the demo reviewer label', async () => {
    const items = await approvedSocietyItems();
    expect(items).toHaveLength(6);
    for (const item of items) {
      expect(item.reviewed_by).toBe('Echipa Quorum (demonstrativ)');
      expect(item.summary_short.trim()).not.toBe('');
      expect(item.summary_long.trim()).not.toBe('');
      expect(item.impact_performer?.trim()).toBeTruthy();
      expect(item.impact_songwriter?.trim()).toBeTruthy();
      expect(item.impact_producer?.trim()).toBeTruthy();
    }
  });
});

describe('citations and neutrality', () => {
  test('every new approved item has citations that verify verbatim on their indexed page', async () => {
    const items = await approvedSocietyItems();
    for (const item of items) {
      expect(item.source_document_id).toBeTruthy();
      const citations = parseCitations(item.citations);
      expect({id: item.id, citations: citations.length > 0}).toEqual({id: item.id, citations: true});
      const chunks = await chunksFor(item.source_document_id!);
      expect(chunks.length).toBeGreaterThan(0);
      const checks = verifyCitations(citations, chunks);
      expect({id: item.id, checks}).toEqual({
        id: item.id,
        checks: citations.map(citation => ({
          page: citation.page,
          quote: citation.quote,
          ok: true,
          reason: null,
          foundOnPage: citation.page,
        })),
      });
      expect(item.source_url).toMatch(/^https:\/\/(ucmr-ada\.ro|credidam\.ro)\//);
    }
  });

  test('no new item claims an official convocation or tells the member how to vote', async () => {
    for (const item of await approvedSocietyItems()) {
      expect(item.summary_long).toContain('demonstrativ');
      expect(item.summary_long).toContain('nu este o convocare oficială');
      const texts = [
        item.title, item.summary_short, item.summary_long,
        item.impact_performer ?? '', item.impact_songwriter ?? '', item.impact_producer ?? '',
      ];
      for (const text of texts) {
        expect({text, hit: findRecommendation(text)}).toEqual({text, hit: null});
      }
      expect(texts.join(' ').toLowerCase()).not.toContain('convocator');
    }
  });
});

describe('public API', () => {
  test('lists all three assemblies and exposes the two new ones with isSample', async () => {
    const response = await publicApiRoutes['/api/assemblies'].GET();
    const body = await response.json() as {assemblies: Array<{id: string; isSample: boolean; agendaCount: number}>};
    expect(body.assemblies).toHaveLength(4);
    for (const id of ['ucmr-ada-aga-2026', 'credidam-aga-2026']) {
      expect(body.assemblies.find(assembly => assembly.id === id)).toMatchObject({isSample: true, agendaCount: 3});
    }

    const detail = await publicApiRoutes['/api/assembly'].GET(
      new Request('http://localhost/api/assembly?id=ucmr-ada-aga-2026'),
    );
    const detailBody = await detail.json() as {
      assembly: {isSample: boolean; title: string};
      agenda: Array<{id: string; sourceUrl: string; citations: Array<{page: number; quote: string}>}>;
    };
    expect(detailBody.assembly.isSample).toBe(true);
    expect(detailBody.assembly.title.toLowerCase()).toContain('demonstrativ');
    expect(detailBody.agenda).toHaveLength(3);
    for (const item of detailBody.agenda) {
      expect(item.sourceUrl).toContain('ucmr-ada.ro');
      expect(item.citations.length).toBeGreaterThan(0);
    }
  });
});

describe('seed idempotence', () => {
  test('running the seed twice adds no rows', async () => {
    const count = async (table: string) =>
      (await db.query<{n: number}>(`SELECT count(*)::int AS n FROM ${table}`))[0]!.n;
    const tables = ['society', 'document', 'chunk', 'assembly', 'agenda_item', 'proposal', 'backing', 'member'];
    const before = await Promise.all(tables.map(count));
    await seedDatabase(db);
    await seedDatabase(db);
    expect(await Promise.all(tables.map(count))).toEqual(before);
  });

  test('the UPFR demo still has its three cited items', async () => {
    const items = await db.query<AgendaRow>(`
      SELECT ai.*, d.source_url FROM agenda_item ai
      LEFT JOIN document d ON d.id = ai.source_document_id
      WHERE ai.assembly_id = 'upfr-aga-2026' AND ai.status = 'approved'
      ORDER BY ai.order_index
    `);
    expect(items).toHaveLength(3);
    for (const item of items) {
      expect(item.reviewed_by).toBe('Echipa Quorum');
      const citations = parseCitations(item.citations);
      expect(citations.length).toBeGreaterThan(0);
      const checks = verifyCitations(citations, await chunksFor('upfr-policy-2026'));
      expect(checks.every(check => check.ok)).toBe(true);
      expect(item.source_url).toContain('upfr.ro');
    }
  });
});

describe('admin review', () => {
  test('new items appear with their citations and can be unpublished', async () => {
    const response = await listReviewItems();
    const body = await response.json() as {
      items: Array<{
        id: string;
        status: string;
        reviewedBy: string | null;
        citations: Array<{isVerified: boolean}>;
      }>;
    };
    for (const id of newItemIds) {
      const item = body.items.find(candidate => candidate.id === id);
      expect(item).toBeDefined();
      expect(item).toMatchObject({status: 'approved', reviewedBy: 'Echipa Quorum (demonstrativ)'});
      expect(item!.citations.length).toBeGreaterThan(0);
      expect(item!.citations.every(citation => citation.isVerified)).toBe(true);
    }

    const actor = {id: 'admin-test', name: 'Test', email: 'admin-test@example.test'};
    const action = (id: string, name: 'approve' | 'unpublish') => reviewAction(
      new Request('http://test.local/api/admin/review', {
        method: 'POST',
        body: JSON.stringify({id, action: name}),
      }),
      actor,
    );

    const unpublish = await action('ucmr-distribution-rules', 'unpublish');
    expect(unpublish.status).toBe(200);
    expect((await unpublish.json() as {item: {status: string}}).item.status).toBe('needs_review');

    const hidden = await publicApiRoutes['/api/assembly'].GET(
      new Request('http://localhost/api/assembly?id=ucmr-ada-aga-2026'),
    );
    const hiddenBody = await hidden.json() as {agenda: Array<{id: string}>};
    expect(hiddenBody.agenda.map(item => item.id)).not.toContain('ucmr-distribution-rules');

    // Restore the seed state so this test leaves the demo as it found it.
    await db.query(`
      UPDATE agenda_item SET status = 'approved', reviewed_by = 'Echipa Quorum (demonstrativ)', reviewed_at = now()
      WHERE id = 'ucmr-distribution-rules'
    `);
  });
});
