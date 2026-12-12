import {randomUUID} from 'node:crypto';
import {hashIp, logAudit, requestIp, type IpServer} from './audit';
import {getDatabase} from './db';
import type {Database} from './db';
import {
  canTransition,
  checkLength,
  cleanText,
  diffFields,
  fieldBounds,
  isProposalStatus,
  proposalStatuses,
  validateFields,
  type ProposalFields,
} from './proposal-rules';
import {fieldsOf, proposalSelect, type ProposalRecord} from './proposer-api';
import {checkNeutralityPhrases, type NeutralityFlag} from './summary-checks';

// Admin moderation of member proposals. Review is about accuracy and neutrality of
// the wording, not about viewpoint. Every action, including blocked ones, writes
// audit_log; wording edits are also stored in proposal_edit so the proposer sees them.

const noStore = {'Cache-Control': 'no-store'};

export type Actor = {id: string; name: string; email: string};
export type AdminGuard = (request: Request, server?: IpServer | null) => Promise<{ok: true; user: Actor} | {ok: false; response: Response}>;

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

// Appends an audit_log row through the shared writer: actor email, before/after
// snapshots and the hashed client address. `detail` keeps the extra context.
async function audit(
  request: Request,
  server: IpServer | null | undefined,
  actor: Actor,
  action: string,
  objectType: 'proposal' | 'member' | 'proposal_report',
  objectId: string,
  snapshot: {before?: unknown; after?: unknown; [key: string]: unknown},
) {
  const {before, after, ...detail} = snapshot;
  await logAudit({
    actor: actor.email,
    action,
    objectType,
    objectId,
    before,
    after,
    detail,
    ipHash: hashIp(requestIp(request, server)),
  });
}

type ProposalAdminRow = ProposalRecord & {
  reviewed_by: string | null;
  proposer_name: string | null;
  open_reports: number;
};

const adminSelect = `
  SELECT p.id, p.society_id, s.name AS society_name, p.title, p.summary, p.rationale,
         p.requested_action, p.sources, p.status, p.rejection_reason, p.proposer_id,
         p.proposer_public, p.created_at, p.submitted_at, p.reviewed_at, p.reviewed_by,
         m.name AS proposer_name,
         (SELECT count(*)::int FROM proposal_report r
          WHERE r.proposal_id = p.id AND r.resolved_at IS NULL) AS open_reports
  FROM proposal p
  JOIN society s ON s.id = p.society_id
  LEFT JOIN member m ON m.id = p.proposer_id
`;

type EditRow = {
  id: string;
  proposal_id: string;
  editor: string;
  editor_role: string;
  note: string | null;
  before_state: unknown;
  after_state: unknown;
  at: string | Date;
};

function neutralityFlags(fields: ProposalFields): NeutralityFlag[] {
  return checkNeutralityPhrases({
    title: fields.title,
    summary: fields.summary,
    rationale: fields.rationale,
    requestedAction: fields.requestedAction,
  });
}

function present(row: ProposalAdminRow, edits: EditRow[]) {
  const fields = fieldsOf(row);
  return {
    id: row.id,
    society: {id: row.society_id, name: row.society_name},
    ...fields,
    neutrality: neutralityFlags(fields),
    status: row.status,
    rejectionReason: row.rejection_reason,
    proposer: row.proposer_id
      ? {id: row.proposer_id, name: row.proposer_name, showsName: row.proposer_public}
      : null,
    openReports: row.open_reports,
    createdAt: iso(row.created_at),
    submittedAt: iso(row.submitted_at),
    reviewedAt: iso(row.reviewed_at),
    reviewedBy: row.reviewed_by,
    edits: edits.filter(edit => edit.proposal_id === row.id).map(edit => ({
      id: edit.id,
      by: edit.editor_role === 'admin' ? edit.editor : 'propunător',
      role: edit.editor_role,
      note: edit.note,
      before: parseJson<Record<string, unknown>>(edit.before_state, {}),
      after: parseJson<Record<string, unknown>>(edit.after_state, {}),
      at: iso(edit.at),
    })),
  };
}

async function loadAdminProposal(db: Database, id: string) {
  const rows = await db.query<ProposalAdminRow>(`${adminSelect} WHERE p.id = $1 LIMIT 1`, [id]);
  const row = rows[0];
  if (!row) return null;
  const edits = await db.query<EditRow>(
    'SELECT * FROM proposal_edit WHERE proposal_id = $1 ORDER BY at',
    [id],
  );
  return present(row, edits);
}

async function listProposals(guard: AdminGuard, request: Request, server?: IpServer | null) {
  const gate = await guard(request, server);
  if (!gate.ok) return gate.response;
  const status = new URL(request.url).searchParams.get('status') ?? 'pending_review';
  if (status !== 'all' && !isProposalStatus(status)) return fail('Stare necunoscută.');

  const db = await getDatabase();
  // Drafts belong to the proposer until they submit; they are not in the moderation queue.
  const rows = await db.query<ProposalAdminRow>(
    status === 'all'
      ? `${adminSelect} WHERE p.status <> 'draft' ORDER BY p.created_at DESC LIMIT 200`
      : `${adminSelect} WHERE p.status = $1 ORDER BY COALESCE(p.submitted_at, p.created_at) LIMIT 200`,
    status === 'all' ? [] : [status],
  );
  const edits = rows.length > 0
    ? await db.query<EditRow>(
        'SELECT * FROM proposal_edit WHERE proposal_id = ANY($1::text[]) ORDER BY at',
        [rows.map(row => row.id)],
      )
    : [];
  const counts = await db.query<{status: string; total: number}>(
    `SELECT status, count(*)::int AS total FROM proposal WHERE status <> 'draft' GROUP BY status`,
  );
  return json({
    proposals: rows.map(row => present(row, edits)),
    counts: Object.fromEntries(counts.map(row => [row.status, row.total])),
    statuses: proposalStatuses,
  });
}

async function moderateProposal(guard: AdminGuard, request: Request, server?: IpServer | null) {
  const gate = await guard(request, server);
  if (!gate.ok) return gate.response;
  const actor = gate.user;

  const body = await readJson(request);
  if (!body) return fail('Cererea nu este validă.');
  const id = typeof body.id === 'string' ? body.id : '';
  const action = body.action;
  if (action !== 'edit' && action !== 'approve' && action !== 'reject') return fail('Acțiune necunoscută.');

  const db = await getDatabase();
  const rows = await db.query<ProposalRecord>(`${proposalSelect} WHERE p.id = $1 LIMIT 1`, [id]);
  const current = rows[0];
  if (!current || !isProposalStatus(current.status)) return fail('Propunerea nu există.', 404);
  const status = current.status;

  const blocked = async (message: string, httpStatus = 409) => {
    await audit(request, server, actor, `proposal.${action}_blocked`, 'proposal', id, {status, reason: message});
    return fail(message, httpStatus);
  };

  if (action === 'edit') {
    if (status !== 'pending_review' && status !== 'open') {
      return blocked('Doar propunerile în verificare sau deschise pot fi editate.');
    }
    const note = cleanText(body.note);
    const noteError = checkLength(note, 'Motivul modificării', fieldBounds.editNote);
    if (noteError) return fail(noteError);
    const validated = validateFields(body, true);
    if (!validated.ok) return fail(validated.message);

    const before = fieldsOf(current);
    const after: ProposalFields = {...before, ...validated.value};
    if (after.sources.length === 0) return fail('O propunere are nevoie de cel puțin o sursă.');
    const diff = diffFields(before, after);
    if (!diff.changed) return fail('Nu ai schimbat nimic.');

    await db.query(`
      UPDATE proposal SET title = $2, summary = $3, rationale = $4, requested_action = $5, sources = $6
      WHERE id = $1
    `, [id, after.title, after.summary, after.rationale, after.requestedAction, JSON.stringify(after.sources)]);
    await db.query(`
      INSERT INTO proposal_edit (id, proposal_id, editor, editor_role, note, before_state, after_state)
      VALUES ($1, $2, $3, 'admin', $4, $5, $6)
    `, [randomUUID(), id, actor.email, note, JSON.stringify(diff.before), JSON.stringify(diff.after)]);
    await audit(request, server, actor, 'proposal.edit', 'proposal', id, {before: diff.before, after: diff.after, note});
  } else if (action === 'approve') {
    if (!canTransition(status, 'open') || status !== 'pending_review') {
      return blocked('Doar o propunere în verificare poate fi aprobată.');
    }
    if (fieldsOf(current).sources.length === 0) return blocked('O propunere fără surse nu poate fi aprobată.');
    // The publication date shown to members is created_at, so it moves to approval time.
    await db.query(`
      UPDATE proposal SET status = 'open', reviewed_by = $2, reviewed_at = now(),
                          rejection_reason = NULL, created_at = now()
      WHERE id = $1
    `, [id, actor.email]);
    await audit(request, server, actor, 'proposal.approve', 'proposal', id, {
      before: {status},
      after: {status: 'open'},
      neutrality: neutralityFlags(fieldsOf(current)).map(flag => ({
        field: flag.field,
        text: flag.text,
        reason: flag.reason,
      })),
    });
  } else {
    if (!canTransition(status, 'rejected')) return blocked('Această propunere nu poate fi respinsă.');
    const reason = cleanText(body.reason);
    const reasonError = checkLength(reason, 'Motivul respingerii', fieldBounds.rejectionReason);
    if (reasonError) return fail(reasonError);
    await db.query(`
      UPDATE proposal SET status = 'rejected', reviewed_by = $2, reviewed_at = now(), rejection_reason = $3
      WHERE id = $1
    `, [id, actor.email, reason]);
    await audit(request, server, actor, 'proposal.reject', 'proposal', id, {
      before: {status}, after: {status: 'rejected'}, reason,
    });
  }

  return json({proposal: await loadAdminProposal(db, id)});
}

async function listProposers(guard: AdminGuard, request: Request, server?: IpServer | null) {
  const gate = await guard(request, server);
  if (!gate.ok) return gate.response;
  const db = await getDatabase();
  const rows = await db.query<{
    id: string; name: string | null; societies: string; is_proposer: boolean;
    granted_by: string | null; granted_at: string | Date | null;
  }>(`
    SELECT m.id, m.name,
           COALESCE((SELECT string_agg(s.name, ', ' ORDER BY s.sort_order)
                     FROM membership ms JOIN society s ON s.id = ms.society_id
                     WHERE ms.member_id = m.id AND ms.status = 'verified'), '') AS societies,
           (g.member_id IS NOT NULL) AS is_proposer, g.granted_by, g.granted_at
    FROM member m
    LEFT JOIN proposer_grant g ON g.member_id = m.id
    WHERE g.member_id IS NOT NULL
       OR EXISTS (SELECT 1 FROM membership ms WHERE ms.member_id = m.id AND ms.status = 'verified')
    ORDER BY (g.member_id IS NULL), m.name
    LIMIT 200
  `);
  return json({
    members: rows.map(row => ({
      id: row.id,
      name: row.name,
      verifiedSocieties: row.societies,
      isProposer: row.is_proposer,
      grantedBy: row.granted_by,
      grantedAt: iso(row.granted_at),
    })),
  });
}

async function changeProposer(guard: AdminGuard, request: Request, server?: IpServer | null) {
  const gate = await guard(request, server);
  if (!gate.ok) return gate.response;
  const actor = gate.user;

  const body = await readJson(request);
  if (!body) return fail('Cererea nu este validă.');
  const memberId = typeof body.memberId === 'string' ? body.memberId : '';
  const action = body.action;
  if (action !== 'grant' && action !== 'revoke') return fail('Acțiune necunoscută.');

  const db = await getDatabase();
  const members = await db.query<{id: string; name: string | null}>('SELECT id, name FROM member WHERE id = $1', [memberId]);
  const target = members[0];
  if (!target) return fail('Membrul nu există.', 404);

  const blocked = async (message: string) => {
    await audit(request, server, actor, `proposer.${action}_blocked`, 'member', memberId, {reason: message});
    return fail(message, 409);
  };
  const granted = await db.query('SELECT 1 FROM proposer_grant WHERE member_id = $1', [memberId]);

  if (action === 'grant') {
    if (granted.length > 0) return blocked('Membrul are deja rolul de propunător.');
    const verified = await db.query(
      `SELECT 1 FROM membership WHERE member_id = $1 AND status = 'verified' LIMIT 1`,
      [memberId],
    );
    if (verified.length === 0) return blocked('Rolul se acordă doar membrilor cu apartenență verificată.');
    await db.query('INSERT INTO proposer_grant (member_id, granted_by) VALUES ($1, $2)', [memberId, actor.email]);
    await audit(request, server, actor, 'proposer.grant', 'member', memberId, {
      before: {isProposer: false}, after: {isProposer: true}, name: target.name,
    });
  } else {
    if (granted.length === 0) return blocked('Membrul nu are rolul de propunător.');
    await db.query('DELETE FROM proposer_grant WHERE member_id = $1', [memberId]);
    await audit(request, server, actor, 'proposer.revoke', 'member', memberId, {
      before: {isProposer: true}, after: {isProposer: false}, name: target.name,
    });
  }
  return json({memberId, isProposer: action === 'grant'});
}

async function listReports(guard: AdminGuard, request: Request, server?: IpServer | null) {
  const gate = await guard(request, server);
  if (!gate.ok) return gate.response;
  const includeResolved = new URL(request.url).searchParams.get('resolved') === '1';
  const db = await getDatabase();
  const rows = await db.query<{
    id: string; proposal_id: string; title: string; status: string; reason: string;
    reporter_id: string; reporter_name: string | null; created_at: string | Date;
    resolved_at: string | Date | null; resolved_by: string | null;
  }>(`
    SELECT r.id, r.proposal_id, p.title, p.status, r.reason, r.reporter_id,
           m.name AS reporter_name, r.created_at, r.resolved_at, r.resolved_by
    FROM proposal_report r
    JOIN proposal p ON p.id = r.proposal_id
    JOIN member m ON m.id = r.reporter_id
    ${includeResolved ? '' : 'WHERE r.resolved_at IS NULL'}
    ORDER BY r.created_at DESC
    LIMIT 200
  `);
  return json({
    reports: rows.map(row => ({
      id: row.id,
      proposal: {id: row.proposal_id, title: row.title, status: row.status},
      reason: row.reason,
      reporter: {id: row.reporter_id, name: row.reporter_name},
      createdAt: iso(row.created_at),
      resolvedAt: iso(row.resolved_at),
      resolvedBy: row.resolved_by,
    })),
  });
}

async function resolveReport(guard: AdminGuard, request: Request, server?: IpServer | null) {
  const gate = await guard(request, server);
  if (!gate.ok) return gate.response;
  const actor = gate.user;
  const body = await readJson(request);
  if (!body) return fail('Cererea nu este validă.');
  const id = typeof body.id === 'string' ? body.id : '';
  if (body.action !== 'resolve') return fail('Acțiune necunoscută.');

  const db = await getDatabase();
  const rows = await db.query<{proposal_id: string; resolved_at: string | null}>(
    'SELECT proposal_id, resolved_at FROM proposal_report WHERE id = $1',
    [id],
  );
  const report = rows[0];
  if (!report) return fail('Raportarea nu există.', 404);
  if (report.resolved_at) {
    await audit(request, server, actor, 'proposal_report.resolve_blocked', 'proposal_report', id, {reason: 'already resolved'});
    return fail('Raportarea este deja închisă.', 409);
  }
  await db.query('UPDATE proposal_report SET resolved_at = now(), resolved_by = $2 WHERE id = $1', [id, actor.email]);
  await audit(request, server, actor, 'proposal_report.resolve', 'proposal_report', id, {
    proposalId: report.proposal_id, before: {resolved: false}, after: {resolved: true},
  });
  return json({id, resolved: true});
}

export function createAdminProposalRoutes(guard: AdminGuard) {
  return {
    '/api/admin/proposals': {
      GET: (request: Request, server?: IpServer | null) => listProposals(guard, request, server),
      POST: (request: Request, server?: IpServer | null) => moderateProposal(guard, request, server),
    },
    '/api/admin/proposers': {
      GET: (request: Request, server?: IpServer | null) => listProposers(guard, request, server),
      POST: (request: Request, server?: IpServer | null) => changeProposer(guard, request, server),
    },
    '/api/admin/proposal-reports': {
      GET: (request: Request, server?: IpServer | null) => listReports(guard, request, server),
      POST: (request: Request, server?: IpServer | null) => resolveReport(guard, request, server),
    },
  };
}
