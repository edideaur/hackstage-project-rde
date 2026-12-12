import {afterAll, beforeAll, describe, expect, test} from 'bun:test';
import {startTestServer, type TestClient, type TestServer} from '../test-helpers';

// Fixture review items: one with a made-up quote, one without citations and
// one with a real quote that only differs in case and spacing.
const fixtureSql = `
  INSERT INTO agenda_item (id, assembly_id, order_index, title, source_document_id, summary_short, summary_long, citations, status)
  VALUES
    ('fx-fake-quote', 'upfr-aga-2026', 4, 'Punct cu citat inventat', 'upfr-policy-2026', 'Scurt', 'Lung',
      '[{"page": 11, "quote": "Aceasta frază nu apare nicăieri în document."}]'::jsonb, 'needs_review'),
    ('fx-no-citation', 'upfr-aga-2026', 5, 'Punct fără citate', 'upfr-policy-2026', 'Scurt', 'Lung', '[]'::jsonb, 'needs_review'),
    ('fx-noisy-quote', 'upfr-aga-2026', 6, 'Punct cu citat valid', 'upfr-policy-2026', 'Scurt', 'Lung',
      '[{"page": 11, "quote": "SURSELE  digitale luate în considerare în cadrul procesului de repartiție se limitează exclusiv la YouTube."}]'::jsonb, 'needs_review');
`;

let server: TestServer;
let admin: TestClient;
const anonymous = () => server.client.fresh();
const review = (id: string, action: string, extra: Record<string, unknown> = {}) =>
  admin.post('/api/admin/review', {json: {id, action, ...extra}});

beforeAll(async () => {
  server = await startTestServer({fixtureSql});
  admin = server.client.fresh();
  await admin.signInAsAdmin();
}, 60_000);
afterAll(async () => {
  await server.stop();
});

describe('admin boundary', () => {
  test('every admin route answers 403 without an admin session', async () => {
    expect((await anonymous().get('/api/admin/overview')).status).toBe(403);
    expect((await anonymous().get('/api/admin/review')).status).toBe(403);
    expect((await anonymous().post('/api/admin/review', {json: {id: 'x', action: 'approve'}})).status).toBe(403);
    expect((await anonymous().post('/api/admin/summaries/generate', {json: {id: 'x'}})).status).toBe(403);
  });

  test('a signed-in member is not an admin', async () => {
    const member = anonymous();
    await member.joinAsMember();
    expect((await member.get('/api/admin/overview')).status).toBe(403);
    expect((await member.get('/api/admin/session')).body).toEqual({isAdmin: false});
  });

  test('GET /api/admin/session reports the operator', async () => {
    expect((await anonymous().get('/api/admin/session')).body).toEqual({isAdmin: false});
    const response = await admin.get('/api/admin/session');
    expect(response.body).toMatchObject({isAdmin: true, user: {email: 'demo@everyday.gallery'}});
  });

  test('GET /api/admin/overview returns the counters and is never cached', async () => {
    const response = await admin.get('/api/admin/overview');
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.body).toMatchObject({societies: 3, assemblies: 4, documents: 3, proposals: 1});
    expect(response.body.summaries).toEqual({approved: 12, needs_review: 3});
  });
});

describe('summary review', () => {
  test('GET /api/admin/review lists every item with a per-citation verification flag', async () => {
    const response = await admin.get('/api/admin/review');
    expect(response.status).toBe(200);
    const byId = new Map<string, {allCitationsVerified: boolean; status: string}>(
      response.body.items.map((item: {id: string; allCitationsVerified: boolean; status: string}) => [item.id, item]),
    );
    expect(byId.get('upfr-yt-single-source')?.allCitationsVerified).toBe(true);
    expect(byId.get('fx-fake-quote')?.allCitationsVerified).toBe(false);
    expect(byId.get('fx-no-citation')?.allCitationsVerified).toBe(false);
    expect(byId.get('fx-noisy-quote')?.allCitationsVerified).toBe(true);
  });

  test('POST /api/admin/review validates the request', async () => {
    expect((await admin.post('/api/admin/review', {body: 'x'})).status).toBe(400);
    expect((await review('fx-fake-quote', 'publish')).status).toBe(400);
    expect((await review('nu-exista', 'approve')).status).toBe(404);
  });

  test('approval is blocked (409) for a made-up quote and for no citations, and stays unpublished', async () => {
    const fake = await review('fx-fake-quote', 'approve');
    expect(fake.status).toBe(409);
    expect(fake.body.message).toContain('cuvânt cu cuvânt');
    expect((await review('fx-no-citation', 'approve')).status).toBe(409);

    const agenda = (await anonymous().get('/api/assembly?id=upfr-aga-2026')).body.agenda;
    expect(agenda.map((item: {id: string}) => item.id)).not.toContain('fx-fake-quote');
  });

  test('a quote that only differs in case and whitespace is accepted and published', async () => {
    const response = await review('fx-noisy-quote', 'approve');
    expect(response.status).toBe(200);
    expect(response.body.item).toMatchObject({status: 'approved', reviewedBy: 'demo@everyday.gallery'});
    const agenda = (await anonymous().get('/api/assembly?id=upfr-aga-2026')).body.agenda;
    expect(agenda.map((item: {id: string}) => item.id)).toContain('fx-noisy-quote');
  });

  test('unpublish hides a summary from members; edit validates and keeps what it did not change', async () => {
    const unpublished = await review('fx-noisy-quote', 'unpublish');
    expect(unpublished.body.item.status).toBe('needs_review');
    const agenda = (await anonymous().get('/api/assembly?id=upfr-aga-2026')).body.agenda;
    expect(agenda.map((item: {id: string}) => item.id)).not.toContain('fx-noisy-quote');

    expect((await review('fx-noisy-quote', 'edit', {summaryShort: '   '})).status).toBe(400);
    const edited = await review('fx-noisy-quote', 'edit', {summaryShort: 'Rezumat nou'});
    expect(edited.status).toBe(200);
    expect(edited.body.item).toMatchObject({summaryShort: 'Rezumat nou', summaryLong: 'Lung'});
  });
});

describe('summary generation', () => {
  test('POST /api/admin/summaries/generate validates the request', async () => {
    expect((await admin.post('/api/admin/summaries/generate', {body: 'x'})).status).toBe(400);
    expect((await admin.post('/api/admin/summaries/generate', {json: {}})).status).toBe(400);
    const unknown = await admin.post('/api/admin/summaries/generate', {json: {id: 'nu-exista'}});
    expect(unknown.status).toBe(422);
    expect(unknown.body.status).toBe('failed');
  });

  test('never overwrites an approved summary, and falls back offline without a model', async () => {
    const approved = await admin.post('/api/admin/summaries/generate', {json: {id: 'upfr-yt-single-source'}});
    expect(approved.status).toBe(200);
    expect(approved.body.status).toBe('skipped_approved');

    const draft = await admin.post('/api/admin/summaries/generate', {json: {id: 'fx-fake-quote'}});
    expect(draft.status).toBe(200);
    expect(draft.body.status).toBe('fallback');
  });
});
