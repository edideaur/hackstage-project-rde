import {createHash, randomUUID} from 'node:crypto';
import {hashIp, logAudit, requestIp, type IpServer} from './audit';
import {getDatabase, type Database} from './db';
import {getRequestMember, type RequestMember} from './member-api';
import {
  canTransition,
  cleanText,
  checkLength,
  deriveSummary,
  diffFields,
  fieldBounds,
  isProposalStatus,
  proposalLimits,
  publicStatuses,
  validateFields,
  type ProposalFields,
  type ProposalSource,
  type ProposalStatus,
} from './proposal-rules';

// Proposer role: members with a grant (given by an admin after a membership check)
// can draft proposals, edit them while they are drafts or rejected, and submit them
// for admin review. Nothing is public until an admin approves it.

const noStore = {'Cache-Control': 'no-store'};

function json(data: unknown, status = 200) {
  return Response.json(data, {status, headers: noStore});
}

function fail(message: string, status = 400) {
  return json({message}, status);
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json();
    return body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

function iso(value: string | Date | null): string | null {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? value.toISOString() : value;
}

function parseJson<T>(value: unknown, fallback: T): T {
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return (value as T) ?? fallback;
}

export type ProposalRecord = {
  id: string;
  society_id: string;
  society_name: string;
  title: string;
  summary: string;
  rationale: string;
  requested_action: string | null;
  sources: unknown;
  status: string;
  rejection_reason: string | null;
  proposer_id: string | null;
  proposer_public: boolean;
  created_at: string | Date;
  submitted_at: string | Date | null;
  reviewed_at: string | Date | null;
};

export const proposalSelect = `
  SELECT p.id, p.society_id, s.name AS society_name, p.title, p.summary, p.rationale,
         p.requested_action, p.sources, p.status, p.rejection_reason, p.proposer_id,
         p.proposer_public, p.created_at, p.submitted_at, p.reviewed_at
  FROM proposal p
  JOIN society s ON s.id = p.society_id
`;

export function fieldsOf(row: ProposalRecord): ProposalFields {
  return {
    title: row.title,
    summary: row.summary,
    rationale: row.rationale,
    requestedAction: row.requested_action ?? '',
    sources: parseJson<ProposalSource[]>(row.sources, []),
  };
}

export async function isProposer(db: Database, memberId: string) {
  const rows = await db.query('SELECT 1 FROM proposer_grant WHERE member_id = $1', [memberId]);
  return rows.length > 0;
}

export async function verifiedSocieties(db: Database, memberId: string) {
  return db.query<{id: string; name: string}>(`
    SELECT s.id, s.name
    FROM membership ms JOIN society s ON s.id = ms.society_id
    WHERE ms.member_id = $1 AND ms.status = 'verified'
    ORDER BY s.sort_order
  `, [memberId]);
}

async function activeCount(db: Database, memberId: string) {
  const rows = await db.query<{total: number}>(`
    SELECT count(*)::int AS total FROM proposal
    WHERE proposer_id = $1 AND status IN ('draft', 'pending_review', 'open')
  `, [memberId]);
  return rows[0]?.total ?? 0;
}

async function recentCount(db: Database, table: 'proposal' | 'proposal_report', column: string, memberId: string) {
  const rows = await db.query<{total: number}>(
    `SELECT count(*)::int AS total FROM ${table}
     WHERE ${column} = $1 AND created_at > now() - interval '1 hour'`,
    [memberId],
  );
  return rows[0]?.total ?? 0;
}

type Gate = {ok: true; member: RequestMember} | {ok: false; response: Response};

async function requireProposer(db: Database, request: Request): Promise<Gate> {
  const member = await getRequestMember(request);
  if (!member) return {ok: false, response: fail('Trebuie să intri în cont.', 401)};
  if (!(await isProposer(db, member.id))) {
    return {
      ok: false,
      response: fail('Doar membrii cu rol de propunător pot crea propuneri. Rolul se acordă după verificarea apartenenței.', 403),
    };
  }
  return {ok: true, member};
}

function readFields(body: Record<string, unknown>) {
  // The short summary is optional in the form: derive it from the requested action.
  const requestedAction = cleanText(body.requestedAction);
  const summary = cleanText(body.summary) || deriveSummary(requestedAction);
  return validateFields({...body, summary}, false);
}

type ResolveIssueType = (memberId: string, value: unknown, societyId: string) => Promise<string | null>;

async function createProposal(request: Request, resolveIssueType?: ResolveIssueType) {
  const db = await getDatabase();
  const gate = await requireProposer(db, request);
  if (!gate.ok) return gate.response;
  const {member} = gate;

  const body = await readJson(request);
  if (!body) return fail('Cererea nu este validă.');
  const fields = readFields(body);
  if (!fields.ok) return fail(fields.message);
  const societyId = typeof body.societyId === 'string' ? body.societyId : '';
  const societies = await verifiedSocieties(db, member.id);
  if (!societies.some(society => society.id === societyId)) {
    return fail('Poți propune doar pentru o societate în care apartenența ta este verificată.', 403);
  }

  if (await recentCount(db, 'proposal', 'proposer_id', member.id) >= proposalLimits.createsPerHour) {
    return fail('Ai creat prea multe propuneri într-o oră. Încearcă mai târziu.', 429);
  }
  if (await activeCount(db, member.id) >= proposalLimits.maxActivePerMember) {
    return fail(`Poți avea cel mult ${proposalLimits.maxActivePerMember} propuneri active (ciorne, în verificare sau deschise).`, 409);
  }

  const value = fields.value as ProposalFields;
  const origin = body.originIssue === undefined ? null : await resolveIssueType?.(member.id, body.originIssue, societyId);
  if (body.originIssue !== undefined && !origin) return fail('Problema selectată nu este disponibilă pentru această societate.', 404);
  const id = `prop_${randomUUID()}`;
  await db.query(`
    INSERT INTO proposal (
      id, society_id, title, summary, rationale, requested_action, sources, status,
      proposer_id, proposer_public, is_sample, origin_issue_type
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'draft', $8, $9, false, $10)
  `, [
    id, societyId, value.title, value.summary, value.rationale, value.requestedAction,
    JSON.stringify(value.sources), member.id, body.showName === true, origin,
  ]);
  return json({proposal: await presentMine(db, id)}, 201);
}

async function loadOwn(db: Database, id: string, memberId: string) {
  const rows = await db.query<ProposalRecord>(`${proposalSelect} WHERE p.id = $1 AND p.proposer_id = $2`, [id, memberId]);
  return rows[0] ?? null;
}

async function editProposal(request: Request) {
  const db = await getDatabase();
  const gate = await requireProposer(db, request);
  if (!gate.ok) return gate.response;
  const {member} = gate;

  const body = await readJson(request);
  if (!body) return fail('Cererea nu este validă.');
  const id = typeof body.id === 'string' ? body.id : '';
  const current = id ? await loadOwn(db, id, member.id) : null;
  if (!current) return fail('Propunerea nu există.', 404);
  if (current.status !== 'draft' && current.status !== 'rejected') {
    return fail('Propunerea poate fi modificată doar cât este ciornă sau după ce a fost respinsă.', 409);
  }

  const fields = readFields(body);
  if (!fields.ok) return fail(fields.message);
  const value = fields.value as ProposalFields;
  const before = fieldsOf(current);
  await db.query(`
    UPDATE proposal SET title = $2, summary = $3, rationale = $4, requested_action = $5,
                        sources = $6, proposer_public = $7
    WHERE id = $1
  `, [id, value.title, value.summary, value.rationale, value.requestedAction,
    JSON.stringify(value.sources), body.showName === true]);

  // Changes made after a review are kept, so the reviewer can see what was reworded.
  const diff = diffFields(before, value);
  if (current.status === 'rejected' && diff.changed) {
    await db.query(`
      INSERT INTO proposal_edit (id, proposal_id, editor, editor_role, before_state, after_state)
      VALUES ($1, $2, $3, 'proposer', $4, $5)
    `, [randomUUID(), id, member.id, JSON.stringify(diff.before), JSON.stringify(diff.after)]);
  }
  return json({proposal: await presentMine(db, id)});
}

async function submitProposal(request: Request) {
  const db = await getDatabase();
  const gate = await requireProposer(db, request);
  if (!gate.ok) return gate.response;
  const {member} = gate;

  const body = await readJson(request);
  if (!body) return fail('Cererea nu este validă.');
  const id = typeof body.id === 'string' ? body.id : '';
  const current = id ? await loadOwn(db, id, member.id) : null;
  if (!current) return fail('Propunerea nu există.', 404);
  if (!isProposalStatus(current.status) || !canTransition(current.status, 'pending_review')) {
    return fail('Propunerea nu poate fi trimisă la verificare din starea curentă.', 409);
  }

  const fields = fieldsOf(current);
  if (fields.sources.length === 0) return fail('Adaugă cel puțin o sursă (link http sau https) înainte de trimitere.');
  const societies = await verifiedSocieties(db, member.id);
  if (!societies.some(society => society.id === current.society_id)) {
    return fail('Apartenența ta la această societate nu mai este verificată.', 403);
  }
  // A rejected proposal does not count as active, so resubmitting it takes a slot again.
  if (current.status === 'rejected' && await activeCount(db, member.id) >= proposalLimits.maxActivePerMember) {
    return fail(`Poți avea cel mult ${proposalLimits.maxActivePerMember} propuneri active.`, 409);
  }

  await db.query(`
    UPDATE proposal SET status = 'pending_review', submitted_at = now(), rejection_reason = NULL
    WHERE id = $1
  `, [id]);
  return json({proposal: await presentMine(db, id)});
}

async function presentMine(db: Database, id: string) {
  const rows = await db.query<ProposalRecord>(`${proposalSelect} WHERE p.id = $1`, [id]);
  const edits = await db.query<{id: string; note: string | null; before_state: unknown; after_state: unknown; at: string | Date}>(`
    SELECT id, note, before_state, after_state, at FROM proposal_edit
    WHERE proposal_id = $1 AND editor_role = 'admin' ORDER BY at
  `, [id]);
  return presentRow(rows[0]!, edits);
}

function presentRow(
  row: ProposalRecord,
  edits: Array<{id: string; note: string | null; before_state: unknown; after_state: unknown; at: string | Date}>,
) {
  const fields = fieldsOf(row);
  return {
    id: row.id,
    society: {id: row.society_id, name: row.society_name},
    ...fields,
    showName: row.proposer_public,
    status: row.status,
    rejectionReason: row.rejection_reason,
    createdAt: iso(row.created_at),
    submittedAt: iso(row.submitted_at),
    reviewedAt: iso(row.reviewed_at),
    // Wording changes made by the moderation team are always visible to the proposer.
    adminEdits: edits.map(edit => ({
      id: edit.id,
      note: edit.note,
      before: parseJson<Record<string, unknown>>(edit.before_state, {}),
      after: parseJson<Record<string, unknown>>(edit.after_state, {}),
      at: iso(edit.at),
    })),
  };
}

async function myProposals(request: Request) {
  const db = await getDatabase();
  const member = await getRequestMember(request);
  if (!member) return fail('Trebuie să intri în cont.', 401);

  const rows = await db.query<ProposalRecord>(
    `${proposalSelect} WHERE p.proposer_id = $1 ORDER BY p.created_at DESC`,
    [member.id],
  );
  const edits = rows.length > 0
    ? await db.query<{id: string; proposal_id: string; note: string | null; before_state: unknown; after_state: unknown; at: string | Date}>(`
        SELECT id, proposal_id, note, before_state, after_state, at FROM proposal_edit
        WHERE proposal_id = ANY($1::text[]) AND editor_role = 'admin' ORDER BY at
      `, [rows.map(row => row.id)])
    : [];

  return json({
    isProposer: await isProposer(db, member.id),
    societies: await verifiedSocieties(db, member.id),
    limits: {
      maxActive: proposalLimits.maxActivePerMember,
      active: await activeCount(db, member.id),
      bounds: fieldBounds,
    },
    proposals: rows.map(row => presentRow(row, edits.filter(edit => edit.proposal_id === row.id))),
  });
}

// Audit rows must stay useful without keeping more personal data than needed.
function memberAuditRef(memberId: string) {
  return `member:${createHash('sha256').update(memberId).digest('hex').slice(0, 24)}`;
}

// Any signed-in member can flag a public proposal. One report per member per proposal.
async function reportProposal(request: Request, server?: IpServer | null) {
  const db = await getDatabase();
  const member = await getRequestMember(request);
  if (!member) return fail('Trebuie să intri în cont.', 401);

  const body = await readJson(request);
  if (!body) return fail('Cererea nu este validă.');
  const proposalId = typeof body.proposalId === 'string' ? body.proposalId : '';
  const reason = cleanText(body.reason);
  const reasonError = checkLength(reason, 'Motivul', fieldBounds.reportReason);
  if (reasonError) return fail(reasonError);

  const rows = await db.query<{id: string; status: string; proposer_id: string | null}>(
    'SELECT id, status, proposer_id FROM proposal WHERE id = $1 LIMIT 1',
    [proposalId],
  );
  const proposal = rows[0];
  if (!proposal || !(publicStatuses as string[]).includes(proposal.status)) {
    return fail('Propunerea nu există.', 404);
  }
  if (proposal.proposer_id === member.id) return fail('Nu îți poți raporta propria propunere.', 409);

  if (await recentCount(db, 'proposal_report', 'reporter_id', member.id) >= proposalLimits.reportsPerHour) {
    return fail('Ai trimis prea multe raportări într-o oră. Încearcă mai târziu.', 429);
  }

  const reportId = `rep_${randomUUID()}`;
  const inserted = await db.query(`
    INSERT INTO proposal_report (id, proposal_id, reporter_id, reason)
    VALUES ($1, $2, $3, $4)
    ON CONFLICT (proposal_id, reporter_id) DO NOTHING
    RETURNING id
  `, [reportId, proposalId, member.id, reason]);
  if (inserted.length === 0) return fail('Ai raportat deja această propunere.', 409);

  await logAudit({
    actor: 'member-self',
    action: 'proposal.report',
    objectType: 'proposal_report',
    objectId: reportId,
    detail: {proposalId, reporterRef: memberAuditRef(member.id)},
    ipHash: hashIp(requestIp(request, server)),
  });
  return json({ok: true, message: 'Mulțumim. Echipa Quorum va verifica propunerea.'}, 201);
}

export function createProposerRoutes(resolveIssueType?: ResolveIssueType) {
  return {
    '/api/member/proposals': {POST: (request: Request) => createProposal(request, resolveIssueType), PUT: editProposal},
    '/api/member/proposals/submit': {POST: submitProposal},
    '/api/member/my-proposals': {GET: myProposals},
    '/api/proposals/report': {POST: (request: Request, server?: IpServer | null) => reportProposal(request, server)},
  };
}

export const proposerApiRoutes = createProposerRoutes();

export type {ProposalStatus};
