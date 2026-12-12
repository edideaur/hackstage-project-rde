// Member API for the proposal submission pack (EDI-68). Proposer only.
//
//   GET  /api/member/proposals/pack?id=<proposalId>[&format=zip|cover|json]
//        zip (default) and cover download the pack / cover letter PDF; json returns
//        readiness, threshold, checklist and deadline for the UI. Below the
//        threshold, or with an unconfirmed threshold, everything is a labelled
//        preview and is never reported as ready.
//   POST /api/member/proposals/pack/prepared  {proposalId}
//        records "prepared" (never "submitted"), only when the pack is ready.

import {randomUUID} from 'node:crypto';
import {getDatabase, type Database} from './db';
import {getRequestMember} from './member-api';
import {PACK_VERSION, buildCoverLetterPdf, buildPack, loadPackData, type PackData} from './submission-pack';

const noStore = {'Cache-Control': 'no-store'};

function json(data: unknown, status = 200) {
  return Response.json(data, {status, headers: noStore});
}

function fail(message: string, status: number) {
  return json({message}, status);
}

type Gate =
  | {ok: false; response: Response}
  | {ok: true; data: PackData; memberId: string};

async function gate(db: Database, request: Request, proposalId: string): Promise<Gate> {
  const member = await getRequestMember(request);
  if (!member) return {ok: false, response: fail('Trebuie să intri în cont.', 401)};
  if (!proposalId) return {ok: false, response: fail('Lipsește propunerea.', 400)};

  const rows = await db.query<{proposer_id: string | null; status: string}>(
    'SELECT proposer_id, status FROM proposal WHERE id = $1 LIMIT 1',
    [proposalId],
  );
  const proposal = rows[0];
  if (!proposal) return {ok: false, response: fail('Propunerea nu există.', 404)};
  if (!proposal.proposer_id || proposal.proposer_id !== member.id) {
    return {ok: false, response: fail('Pachetul este disponibil doar propunătorului.', 403)};
  }
  if (proposal.status !== 'open' && proposal.status !== 'closed') {
    return {ok: false, response: fail('Pachetul nu este disponibil pentru această propunere.', 409)};
  }

  const data = await loadPackData(db, proposalId);
  if (!data) return {ok: false, response: fail('Propunerea nu există.', 404)};
  return {ok: true, data, memberId: member.id};
}

async function lastPrepared(db: Database, proposalId: string) {
  const rows = await db.query<{
    id: string;
    prepared_at: string | Date;
    pack_version: number;
    backers_total: number;
    named_backer_ids: unknown;
  }>(`
    SELECT id, prepared_at, pack_version, backers_total, named_backer_ids
    FROM proposal_pack WHERE proposal_id = $1 ORDER BY prepared_at DESC LIMIT 1
  `, [proposalId]);
  const row = rows[0];
  if (!row) return null;
  const ids = typeof row.named_backer_ids === 'string' ? JSON.parse(row.named_backer_ids) : row.named_backer_ids;
  return {
    id: row.id,
    preparedAt: row.prepared_at instanceof Date ? row.prepared_at.toISOString() : row.prepared_at,
    packVersion: row.pack_version,
    backersTotal: row.backers_total,
    namedCount: Array.isArray(ids) ? ids.length : 0,
  };
}

async function auditDownload(db: Database, memberId: string, data: PackData, kind: string) {
  await db.query(
    `INSERT INTO audit_log (id, actor, action, object_type, object_id, detail)
     VALUES ($1, $2, $3, 'proposal', $4, $5)`,
    [
      randomUUID(), `member:${memberId}`, `proposal.pack.${kind}`, data.proposal.id,
      JSON.stringify({
        readiness: data.readiness,
        backersTotal: data.backers.total,
        namedBackerIds: data.backers.named.map(backer => backer.id),
      }),
    ],
  );
}

async function getPack(request: Request) {
  const db = await getDatabase();
  const params = new URL(request.url).searchParams;
  const result = await gate(db, request, params.get('id') ?? '');
  if (!result.ok) return result.response;
  const {data, memberId} = result;
  const format = params.get('format') ?? 'zip';

  if (format === 'json') {
    return json({
      proposalId: data.proposal.id,
      society: data.society,
      packVersion: PACK_VERSION,
      readiness: data.readiness,
      isPreview: data.readiness !== 'ready',
      previewReasons: data.previewReasons,
      threshold: {
        state: data.threshold.state,
        value: data.threshold.state === 'unknown' ? null : data.threshold.threshold,
        citation: data.threshold.state === 'confirmed' ? data.requirements.thresholdCitation : null,
        reason: data.threshold.state === 'confirmed' ? null : data.threshold.reason,
      },
      backers: {
        total: data.backers.total,
        named: data.backers.named.length,
        anonymous: data.backers.anonymous,
      },
      checklist: data.requirements.submissionChecklist,
      deadlineNote: data.requirements.deadlineNote,
      deadline: data.deadline,
      coverLetterConfirmed: data.requirements.coverLetterFormat.confirmed,
      lastPrepared: await lastPrepared(db, data.proposal.id),
    });
  }

  if (format !== 'zip' && format !== 'cover') return fail('Format necunoscut.', 400);

  // Downloads are only for a ready pack: the statutory threshold is confirmed
  // and reached. Everything else stays a preview in the UI and is never served
  // as a file that could be mistaken for an official submission.
  if (data.readiness !== 'ready') {
    return json(
      {
        message:
          'Pachetul nu poate fi descărcat: pragul statutar nu este confirmat și atins. ' +
          'Până atunci, previzualizarea din pagină arată progresul, lista de verificare și termenul.',
        readiness: data.readiness,
        reasons: data.previewReasons,
      },
      409,
    );
  }

  const headers = (name: string, type: string) => ({
    ...noStore,
    'Content-Type': type,
    'Content-Disposition': `attachment; filename="${name}"`,
    'X-Pack-Status': data.readiness,
  });

  if (format === 'cover') {
    const pdf = await buildCoverLetterPdf(data);
    const name = `scrisoare-de-insotire-${data.proposal.id}.pdf`;
    return new Response(new Uint8Array(pdf), {headers: headers(name.replace(/[^\w.-]/g, '-'), 'application/pdf')});
  }

  const pack = await buildPack(data);
  // The ZIP names the opted-in backers, so each download leaves an audit trail.
  await auditDownload(db, memberId, data, 'downloaded');
  return new Response(new Uint8Array(pack.zip), {headers: headers(pack.zipFileName, 'application/zip')});
}

async function markPrepared(request: Request) {
  const db = await getDatabase();
  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const proposalId = body && typeof body === 'object' && typeof (body as {proposalId?: unknown}).proposalId === 'string'
    ? (body as {proposalId: string}).proposalId
    : '';
  const result = await gate(db, request, proposalId);
  if (!result.ok) return result.response;
  const {data, memberId} = result;

  if (data.readiness !== 'ready') {
    return json({message: 'Pachetul este doar o previzualizare. Poate fi marcat ca pregătit după ce pragul statutar este confirmat și atins.', reasons: data.previewReasons}, 409);
  }

  const packId = `pack_${randomUUID()}`;
  const namedIds = data.backers.named.map(backer => backer.id);
  // One statement, so the "prepared" record and its audit row exist together or not at all.
  const rows = await db.query<{prepared_at: string | Date}>(`
    WITH inserted AS (
      INSERT INTO proposal_pack (id, proposal_id, prepared_by, pack_version, backers_total, named_backer_ids)
      VALUES ($1, $2, $3, $4, $5, $6::jsonb)
      RETURNING prepared_at
    ), audited AS (
      INSERT INTO audit_log (id, actor, action, object_type, object_id, detail)
      VALUES ($7, $8, 'proposal.pack.prepared', 'proposal', $2, $9::jsonb)
    )
    SELECT prepared_at FROM inserted
  `, [
    packId, data.proposal.id, memberId, PACK_VERSION, data.backers.total, JSON.stringify(namedIds),
    randomUUID(), `member:${memberId}`,
    JSON.stringify({
      packId,
      packVersion: PACK_VERSION,
      backersTotal: data.backers.total,
      anonymousCount: data.backers.anonymous,
      namedCount: namedIds.length,
      namedBackerIds: namedIds,
      threshold: data.threshold.state === 'confirmed' ? data.threshold.threshold : null,
    }),
  ]);
  const preparedAt = rows[0]?.prepared_at;

  return json({
    packId,
    proposalId: data.proposal.id,
    status: 'prepared',
    preparedAt: preparedAt instanceof Date ? preparedAt.toISOString() : preparedAt,
    packVersion: PACK_VERSION,
    backersTotal: data.backers.total,
    namedCount: namedIds.length,
    note: 'Pregătit, nu depus. Trimite tu pachetul societății.',
  });
}

export const submissionPackApiRoutes = {
  '/api/member/proposals/pack': {GET: getPack},
  '/api/member/proposals/pack/prepared': {POST: markPrepared},
};
