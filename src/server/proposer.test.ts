import {afterAll, beforeAll, describe, expect, test} from 'bun:test';
import {createAdminProposalRoutes, type AdminGuard} from './admin-proposals-api';
import {closeDatabase, ensureDatabase, getDatabase} from './db';
import {memberApiRoutes} from './member-api';
import {canTransition, normalizeSources, parseSourceUrl, proposalLimits} from './proposal-rules';
import {proposerApiRoutes} from './proposer-api';
import {publicApiRoutes} from './public-api';

// Runs against an in-memory PGlite database, no network.
process.env.PGLITE_DATA_DIR = 'memory://';
delete process.env.DATABASE_URL;

const admin = {id: 'admin-1', name: 'Admin', email: 'admin@quorum.test'};
const guard: AdminGuard = async () => ({ok: true, user: admin});
const denied: AdminGuard = async () => ({ok: false, response: Response.json({message: 'Acces interzis.'}, {status: 403})});
const adminRoutes = createAdminProposalRoutes(guard);

const base = 'http://localhost';
const valid = {
  societyId: 'upfr',
  title: 'Publicarea rapoartelor de repartiție',
  rationale: 'Raportul anual nu detaliază sumele repartizate pe categorii, deci membrii nu pot verifica calculul.',
  requestedAction: 'Cerem publicarea unui raport anual de repartiție pe categorii de drepturi.',
  sources: ['https://upfr.ro/ro/transparenta/'],
};

function request(path: string, method: string, body?: unknown, cookie?: string) {
  return new Request(`${base}${path}`, {
    method,
    headers: {'Content-Type': 'application/json', ...(cookie ? {cookie} : {})},
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function newMember(name: string, verified = true) {
  const response = await memberApiRoutes['/api/member/session'].POST(
    request('/api/member/session', 'POST', {name, consent: true, societies: ['upfr']}),
  );
  const cookie = (response.headers.get('set-cookie') ?? '').split(';')[0];
  const data = await response.json() as {member: {id: string}};
  const db = await getDatabase();
  if (verified) {
    await db.query(`UPDATE membership SET status = 'verified' WHERE member_id = $1`, [data.member.id]);
  }
  return {id: data.member.id, cookie};
}

async function grant(memberId: string) {
  return adminRoutes['/api/admin/proposers'].POST(
    request('/api/admin/proposers', 'POST', {memberId, action: 'grant'}),
  );
}

async function create(cookie: string, overrides: Record<string, unknown> = {}) {
  return proposerApiRoutes['/api/member/proposals'].POST(
    request('/api/member/proposals', 'POST', {...valid, ...overrides}, cookie),
  );
}

async function createDraft(cookie: string, overrides: Record<string, unknown> = {}) {
  const response = await create(cookie, overrides);
  expect(response.status).toBe(201);
  return (await response.json() as {proposal: {id: string}}).proposal.id;
}

function submit(cookie: string, id: string) {
  return proposerApiRoutes['/api/member/proposals/submit'].POST(
    request('/api/member/proposals/submit', 'POST', {id}, cookie),
  );
}

function moderate(body: Record<string, unknown>) {
  return adminRoutes['/api/admin/proposals'].POST(request('/api/admin/proposals', 'POST', body));
}

async function auditActions(objectId: string) {
  const db = await getDatabase();
  const rows = await db.query<{action: string; actor: string; object_type: string; detail: unknown; before: unknown; after: unknown}>(
    'SELECT action, actor, object_type, detail, before, after FROM audit_log WHERE object_id = $1 ORDER BY at, id',
    [objectId],
  );
  return rows;
}

async function publicIds() {
  const response = await publicApiRoutes['/api/proposals'].GET(new Request(`${base}/api/proposals`));
  const data = await response.json() as {proposals: Array<{id: string}>};
  return data.proposals.map(item => item.id);
}

beforeAll(async () => {
  await ensureDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe('rules', () => {
  test('state machine only allows the review flow', () => {
    expect(canTransition('draft', 'pending_review')).toBe(true);
    expect(canTransition('pending_review', 'open')).toBe(true);
    expect(canTransition('pending_review', 'rejected')).toBe(true);
    expect(canTransition('rejected', 'pending_review')).toBe(true);
    expect(canTransition('draft', 'open')).toBe(false);
    expect(canTransition('draft', 'rejected')).toBe(false);
    expect(canTransition('rejected', 'open')).toBe(false);
    expect(canTransition('closed', 'open')).toBe(false);
  });

  test('source links must be http or https with a real host', () => {
    expect(parseSourceUrl('https://upfr.ro/politica.pdf')).toBe('https://upfr.ro/politica.pdf');
    expect(parseSourceUrl('http://upfr.ro/politica.pdf')).toBe('http://upfr.ro/politica.pdf');
    expect(parseSourceUrl('ftp://upfr.ro')).toBeNull();
    expect(parseSourceUrl('javascript:alert(1)')).toBeNull();
    expect(parseSourceUrl('https://user:pw@upfr.ro')).toBeNull();
    expect(parseSourceUrl('https://localhost/x')).toBeNull();
    expect(parseSourceUrl('https://127.0.0.1/x')).toBeNull();
    const result = normalizeSources([{label: 'Politica', url: 'https://upfr.ro/a'}, 'https://upfr.ro/a']);
    expect(result.ok && result.value.length).toBe(1);
  });
});

describe('proposer role', () => {
  test('a member without the role cannot create proposals', async () => {
    const member = await newMember('Fără rol');
    const response = await create(member.cookie);
    expect(response.status).toBe(403);
  });

  test('signed-out requests are refused', async () => {
    expect((await create('')).status).toBe(401);
  });

  test('the role needs a verified membership, and grant and revoke are audited', async () => {
    const unverified = await newMember('Neverificat', false);
    const refused = await grant(unverified.id);
    expect(refused.status).toBe(409);
    expect((await auditActions(unverified.id)).map(row => row.action)).toEqual(['proposer.grant_blocked']);

    const member = await newMember('Verificat');
    expect((await grant(member.id)).status).toBe(200);
    expect((await create(member.cookie)).status).toBe(201);

    const revoke = await adminRoutes['/api/admin/proposers'].POST(
      request('/api/admin/proposers', 'POST', {memberId: member.id, action: 'revoke'}),
    );
    expect(revoke.status).toBe(200);
    expect((await create(member.cookie)).status).toBe(403);

    const rows = await auditActions(member.id);
    expect(rows.map(row => row.action)).toEqual(['proposer.grant', 'proposer.revoke']);
    expect(rows.every(row => row.actor === admin.email && row.object_type === 'member')).toBe(true);
  });

  test('admin routes refuse non-admins', async () => {
    const routes = createAdminProposalRoutes(denied);
    expect((await routes['/api/admin/proposals'].GET(request('/api/admin/proposals', 'GET'))).status).toBe(403);
    expect((await routes['/api/admin/proposers'].POST(request('/api/admin/proposers', 'POST', {}))).status).toBe(403);
    expect((await routes['/api/admin/proposal-reports'].GET(request('/api/admin/proposal-reports', 'GET'))).status).toBe(403);
  });

  test('a proposer can only propose for a society where they are verified', async () => {
    const member = await newMember('Altă societate');
    await grant(member.id);
    expect((await create(member.cookie, {societyId: 'unknown'})).status).toBe(403);
  });

  test('losing membership verification blocks new drafts with a clear message', async () => {
    const member = await newMember('Verificare retrasă');
    await grant(member.id);
    const db = await getDatabase();
    await db.query(`UPDATE membership SET status = 'rejected' WHERE member_id = $1`, [member.id]);
    const response = await create(member.cookie);
    expect(response.status).toBe(403);
    expect((await response.json() as {message: string}).message).toContain('verificată');
  });
});

describe('validation', () => {
  test('rejects short text and non-https sources with Romanian messages', async () => {
    const member = await newMember('Validare');
    await grant(member.id);
    const short = await create(member.cookie, {title: 'Scurt'});
    expect(short.status).toBe(400);
    expect((await short.json() as {message: string}).message).toContain('Titlul');
    const http = await create(member.cookie, {sources: ['ftp://example.com/a']});
    expect(http.status).toBe(400);
    expect((await http.json() as {message: string}).message).toContain('http');
  });

  test('a proposal needs a source before it can be submitted', async () => {
    const member = await newMember('Fără surse');
    await grant(member.id);
    const id = await createDraft(member.cookie, {sources: []});
    expect((await submit(member.cookie, id)).status).toBe(400);
  });
});

describe('review flow', () => {
  test('neutrality phrase list flags recommendation and judgment language', async () => {
    const member = await newMember('Limbaj neutru');
    await grant(member.id);
    const id = await createDraft(member.cookie, {
      rationale: 'Această regulă este nedreaptă și trebuie să votezi pentru schimbare, este evident că nouă ne convine.',
    });
    await submit(member.cookie, id);

    const queue = await (await adminRoutes['/api/admin/proposals'].GET(
      request('/api/admin/proposals?status=pending_review', 'GET'),
    )).json() as {proposals: Array<{id: string; neutrality: Array<{field: string; text: string; reason: string}>}>};
    const item = queue.proposals.find(proposal => proposal.id === id)!;
    expect(item.neutrality.length).toBeGreaterThan(0);
    expect(item.neutrality.some(flag => flag.field === 'rationale')).toBe(true);
    expect(item.neutrality.some(flag => flag.reason.includes('vot') || flag.reason.includes('judecată'))).toBe(true);
  });

  test('draft -> pending_review -> open, with edits visible to the proposer and audit rows', async () => {
    const member = await newMember('Ana Propunătoare');
    await grant(member.id);
    const id = await createDraft(member.cookie);

    // Draft and pending proposals are not public and cannot be fetched by id.
    expect(await publicIds()).not.toContain(id);
    expect((await publicApiRoutes['/api/proposal'].GET(new Request(`${base}/api/proposal?id=${id}`))).status).toBe(404);

    expect((await submit(member.cookie, id)).status).toBe(200);
    expect((await submit(member.cookie, id)).status).toBe(409);
    expect(await publicIds()).not.toContain(id);

    // The proposer cannot edit while the proposal is in review.
    const locked = await proposerApiRoutes['/api/member/proposals'].PUT(
      request('/api/member/proposals', 'PUT', {...valid, id, title: 'Titlu schimbat de propunător'}, member.cookie),
    );
    expect(locked.status).toBe(409);

    // Admin wording edit needs a note and stores history.
    const noNote = await moderate({id, action: 'edit', title: 'Publicarea neutră a rapoartelor'});
    expect(noNote.status).toBe(400);
    const edited = await moderate({
      id, action: 'edit', title: 'Publicarea neutră a rapoartelor', note: 'Formulare neutră, fără calificative.',
    });
    expect(edited.status).toBe(200);
    expect((await moderate({id, action: 'edit', title: 'Publicarea neutră a rapoartelor', note: 'Aceeași formulare'})).status).toBe(400);

    const approved = await moderate({id, action: 'approve'});
    expect(approved.status).toBe(200);
    expect(await publicIds()).toContain(id);
    expect((await moderate({id, action: 'approve'})).status).toBe(409);

    const mine = await (await proposerApiRoutes['/api/member/my-proposals'].GET(
      request('/api/member/my-proposals', 'GET', undefined, member.cookie),
    )).json() as {proposals: Array<{id: string; status: string; adminEdits: Array<{note: string; before: {title: string}; after: {title: string}}>}>};
    const own = mine.proposals.find(item => item.id === id)!;
    expect(own.status).toBe('open');
    expect(own.adminEdits).toHaveLength(1);
    expect(own.adminEdits[0].note).toBe('Formulare neutră, fără calificative.');
    expect(own.adminEdits[0].before.title).toBe(valid.title);
    expect(own.adminEdits[0].after.title).toBe('Publicarea neutră a rapoartelor');

    // The edit row stores who made the change, when, and the before/after wording.
    const db = await getDatabase();
    const storedEdits = await db.query<{editor: string; editor_role: string; note: string; at: string | Date}>(
      `SELECT editor, editor_role, note, at FROM proposal_edit WHERE proposal_id = $1`,
      [id],
    );
    expect(storedEdits).toHaveLength(1);
    expect(storedEdits[0].editor).toBe(admin.email);
    expect(storedEdits[0].editor_role).toBe('admin');
    expect(storedEdits[0].at).toBeTruthy();

    const rows = await auditActions(id);
    expect(rows.map(row => row.action)).toEqual(['proposal.edit', 'proposal.approve', 'proposal.approve_blocked']);
    expect(rows.every(row => row.actor === admin.email && row.object_type === 'proposal')).toBe(true);
    // Snapshots land in the shared before/after columns of audit_log.
    expect(rows[0].before).toEqual({title: valid.title});
    expect(rows[0].after).toEqual({title: 'Publicarea neutră a rapoartelor'});
    expect(rows[1].before).toEqual({status: 'pending_review'});
    expect(rows[1].after).toEqual({status: 'open'});
  });

  test('reject needs a reason; the proposer sees it, can rework and resubmit', async () => {
    const member = await newMember('Rejectat');
    await grant(member.id);
    const id = await createDraft(member.cookie);
    await submit(member.cookie, id);

    expect((await moderate({id, action: 'reject'})).status).toBe(400);
    expect((await moderate({id, action: 'reject', reason: 'scurt'})).status).toBe(400);
    const rejected = await moderate({id, action: 'reject', reason: 'Afirmația din motivare nu are sursă verificabilă.'});
    expect(rejected.status).toBe(200);
    expect(await publicIds()).not.toContain(id);

    const mine = await (await proposerApiRoutes['/api/member/my-proposals'].GET(
      request('/api/member/my-proposals', 'GET', undefined, member.cookie),
    )).json() as {proposals: Array<{id: string; status: string; rejectionReason: string}>};
    const own = mine.proposals.find(item => item.id === id)!;
    expect(own.status).toBe('rejected');
    expect(own.rejectionReason).toContain('sursă verificabilă');

    const reworked = await proposerApiRoutes['/api/member/proposals'].PUT(
      request('/api/member/proposals', 'PUT', {...valid, id, rationale: `${valid.rationale} Sursă adăugată.`}, member.cookie),
    );
    expect(reworked.status).toBe(200);
    expect((await submit(member.cookie, id)).status).toBe(200);
    expect((await moderate({id, action: 'approve'})).status).toBe(200);

    expect((await auditActions(id)).map(row => row.action)).toEqual([
      'proposal.reject', 'proposal.approve',
    ]);
  });

  test('public lists exclude draft, pending and rejected; rejected cannot skip review', async () => {
    const member = await newMember('Liste');
    await grant(member.id);
    const draft = await createDraft(member.cookie);
    const pending = await createDraft(member.cookie);
    await submit(member.cookie, pending);
    const rejected = await createDraft(member.cookie);
    await submit(member.cookie, rejected);
    await moderate({id: rejected, action: 'reject', reason: 'Formulare care atacă o persoană.'});

    const ids = await publicIds();
    for (const id of [draft, pending, rejected]) expect(ids).not.toContain(id);
    expect(ids).toContain('youtube-monitoring');
    // A draft cannot be approved directly.
    expect((await moderate({id: draft, action: 'approve'})).status).toBe(409);
    // Admin queue lists pending items but never drafts.
    const queue = await (await adminRoutes['/api/admin/proposals'].GET(
      request('/api/admin/proposals?status=all', 'GET'),
    )).json() as {proposals: Array<{id: string}>};
    expect(queue.proposals.map(item => item.id)).toContain(pending);
    expect(queue.proposals.map(item => item.id)).not.toContain(draft);
  });

  test('public page shows "Membru verificat" unless the proposer opts in to their name', async () => {
    const member = await newMember('Nume Public');
    await grant(member.id);
    const anonymous = await createDraft(member.cookie);
    const named = await createDraft(member.cookie, {showName: true});
    for (const id of [anonymous, named]) {
      await submit(member.cookie, id);
      await moderate({id, action: 'approve'});
    }
    const detail = async (id: string) => (await (await publicApiRoutes['/api/proposal'].GET(
      new Request(`${base}/api/proposal?id=${id}`),
    )).json() as {proposal: {proposerName: string; requestedAction: string}}).proposal;
    expect((await detail(anonymous)).proposerName).toBe('Membru verificat');
    expect((await detail(named)).proposerName).toBe('Nume Public');
    expect((await detail(named)).requestedAction).toBe(valid.requestedAction);
  });
});

describe('limits', () => {
  test('at most 3 active proposals per member', async () => {
    const member = await newMember('Limită');
    await grant(member.id);
    for (let index = 0; index < proposalLimits.maxActivePerMember; index += 1) await createDraft(member.cookie);
    const over = await create(member.cookie);
    expect(over.status).toBe(409);
    expect((await over.json() as {message: string}).message).toContain('cel mult 3');
  });

  test('a rejected proposal frees its slot but resubmitting needs a free one', async () => {
    const member = await newMember('Reînnoire');
    await grant(member.id);
    const first = await createDraft(member.cookie);
    await submit(member.cookie, first);
    await moderate({id: first, action: 'reject', reason: 'Formulare care trebuie reluată.'});
    await createDraft(member.cookie);
    await createDraft(member.cookie);
    await createDraft(member.cookie);
    expect((await submit(member.cookie, first)).status).toBe(409);
  });

  test('creation is rate limited per hour', async () => {
    const member = await newMember('Ritm');
    await grant(member.id);
    const db = await getDatabase();
    for (let index = 0; index < proposalLimits.createsPerHour; index += 1) {
      const id = await createDraft(member.cookie);
      // Close each one so the active limit is not what stops the next create.
      await db.query(`UPDATE proposal SET status = 'closed' WHERE id = $1`, [id]);
    }
    const blocked = await create(member.cookie);
    expect(blocked.status).toBe(429);
  });
});

describe('reports', () => {
  async function openProposal() {
    const proposer = await newMember('Autor raportat');
    await grant(proposer.id);
    const id = await createDraft(proposer.cookie);
    await submit(proposer.cookie, id);
    await moderate({id, action: 'approve'});
    return {id, proposer};
  }

  const report = (cookie: string, proposalId: string, reason = 'Afirmația despre o persoană nu este susținută.') =>
    proposerApiRoutes['/api/proposals/report'].POST(
      request('/api/proposals/report', 'POST', {proposalId, reason}, cookie),
    );

  test('one report per member per proposal; resolving writes audit', async () => {
    const {id, proposer} = await openProposal();
    const reporter = await newMember('Cititor');
    const other = await newMember('Alt cititor');

    expect((await report('', id)).status).toBe(401);
    expect((await report(reporter.cookie, id, 'scurt')).status).toBe(400);
    expect((await report(reporter.cookie, id)).status).toBe(201);
    expect((await report(reporter.cookie, id)).status).toBe(409);
    expect((await report(other.cookie, id)).status).toBe(201);
    expect((await report(proposer.cookie, id)).status).toBe(409);

    const db = await getDatabase();
    const stored = await db.query<{id: string; reporter_id: string}>(
      'SELECT id, reporter_id FROM proposal_report WHERE proposal_id = $1 ORDER BY created_at',
      [id],
    );
    expect(stored).toHaveLength(2);
    const reporterRows = stored.filter(row => row.reporter_id === reporter.id);
    expect(reporterRows).toHaveLength(1);

    // The report itself is audited with a hashed reporter reference, not a raw id.
    const reportAudit = await auditActions(reporterRows[0].id);
    expect(reportAudit.map(row => row.action)).toEqual(['proposal.report']);
    expect(reportAudit[0].actor).toBe('member-self');
    expect(reportAudit[0].object_type).toBe('proposal_report');
    expect(JSON.stringify(reportAudit[0].detail)).not.toContain(reporter.id);
    expect(JSON.stringify(reportAudit[0].detail)).toContain('member:');

    const list = await (await adminRoutes['/api/admin/proposal-reports'].GET(
      request('/api/admin/proposal-reports', 'GET'),
    )).json() as {reports: Array<{id: string; proposal: {id: string}}>};
    const mine = list.reports.filter(item => item.proposal.id === id);
    expect(mine).toHaveLength(2);

    const resolve = await adminRoutes['/api/admin/proposal-reports'].POST(
      request('/api/admin/proposal-reports', 'POST', {id: mine[0].id, action: 'resolve'}),
    );
    expect(resolve.status).toBe(200);
    expect((await auditActions(mine[0].id)).map(row => row.action)).toEqual([
      'proposal.report', 'proposal_report.resolve',
    ]);
  });

  test('only public proposals can be reported', async () => {
    const proposer = await newMember('Ciornă raportată');
    await grant(proposer.id);
    const draft = await createDraft(proposer.cookie);
    const reporter = await newMember('Cititor ciornă');
    expect((await report(reporter.cookie, draft)).status).toBe(404);
  });

  test('an admin can take down an open proposal after reports', async () => {
    const {id} = await openProposal();
    expect((await moderate({id, action: 'reject', reason: 'Conținut inexact semnalat de membri.'})).status).toBe(200);
    expect(await publicIds()).not.toContain(id);
    expect((await auditActions(id)).map(row => row.action)).toEqual(['proposal.approve', 'proposal.reject']);
  });
});
