import {createHash, randomUUID} from 'node:crypto';
import type {Database} from './db';
import {getProofStorage, newProofKey} from './proof-storage';
import {scanProof} from './proof-scan';
import {validateProofBytes, type ProofMime} from './proof-validation';

// Core of the membership verification flow (EDI-48): upload, decision, retention.
//
// Membership status lifecycle:
//   claimed --upload--> pending --approve--> verified
//                          |  ^--upload (replace)
//                          +--reject--> rejected --upload--> pending
// A verified membership is final here: no upload, no second decision. (If the member later
// changes the member number, member-api.ts drops it back to "claimed".)
//
// AI pre-check extension point (NOT implemented, no model is called): precheckProof() below
// is where a suggestion could be produced for the admin queue. It may only SUGGEST, shown
// next to the proof; it must never call decideProof() or change a status.

export type MembershipStatus = 'claimed' | 'pending' | 'verified' | 'rejected';
export type ProofEvent = 'upload' | 'approve' | 'reject';

const transitions: Record<MembershipStatus, Partial<Record<ProofEvent, MembershipStatus>>> = {
  claimed: {upload: 'pending'},
  pending: {upload: 'pending', approve: 'verified', reject: 'rejected'},
  rejected: {upload: 'pending'},
  verified: {},
};

export function nextMembershipStatus(current: MembershipStatus, event: ProofEvent): MembershipStatus | null {
  return transitions[current]?.[event] ?? null;
}

export type ProofSuggestion = {verdict: 'looks_consistent' | 'unclear'; note: string};

// Extension point only. Returns null until someone wires a model in; the result is advisory.
export async function precheckProof(_proofId: string): Promise<ProofSuggestion | null> {
  return null;
}

export function retentionDays() {
  const raw = Bun.env.PROOF_RETENTION_DAYS?.trim();
  const parsed = raw ? Number(raw) : Number.NaN;
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : 30;
}

// Audit rows never carry file contents, only ids, statuses and the admin's reason.
export async function writeMembershipAudit(
  db: Database,
  actor: string,
  action: string,
  objectId: string,
  detail: Record<string, unknown>,
) {
  await db.query(
    `INSERT INTO audit_log (id, actor, action, object_type, object_id, detail)
     VALUES ($1, $2, $3, 'membership', $4, $5)`,
    [randomUUID(), actor, action, objectId, JSON.stringify(detail)],
  );
}

export const membershipObjectId = (memberId: string, societyId: string) => `${memberId}:${societyId}`;

type Fail = {ok: false; status: number; message: string};

export type SubmitResult =
  | {ok: true; proofId: string; status: 'pending'; scanned: boolean}
  | Fail;

export async function submitProof(
  db: Database,
  member: {id: string},
  societyId: string,
  bytes: Uint8Array,
): Promise<SubmitResult> {
  const validation = validateProofBytes(bytes);
  if (!validation.ok) return validation;

  const memberships = await db.query<{status: MembershipStatus}>(
    'SELECT status FROM membership WHERE member_id = $1 AND society_id = $2 LIMIT 1',
    [member.id, societyId],
  );
  const current = memberships[0];
  if (!current) {
    return {ok: false, status: 404, message: 'Adaugă mai întâi societatea în contul tău, apoi încarcă dovada.'};
  }
  if (!nextMembershipStatus(current.status, 'upload')) {
    return {ok: false, status: 409, message: 'Apartenența ta este deja verificată. Nu mai ai nimic de încărcat.'};
  }

  const scan = await scanProof(bytes);
  if (scan.status === 'infected') {
    return {ok: false, status: 422, message: 'Fișierul a fost blocat de verificarea de securitate. Încearcă cu un alt fișier.'};
  }
  if (scan.status === 'error') {
    console.error('Proof scan failed:', scan.message);
    return {ok: false, status: 503, message: 'Nu am putut verifica fișierul acum. Încearcă din nou peste câteva minute.'};
  }

  const storage = getProofStorage();
  const key = newProofKey();
  const proofId = `proof_${randomUUID()}`;
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  await storage.put(key, bytes, validation.mime);

  let previousKey: string | null = null;
  try {
    const previous = await db.query<{storage_key: string}>(
      'SELECT storage_key FROM membership_proof WHERE member_id = $1 AND society_id = $2 LIMIT 1',
      [member.id, societyId],
    );
    previousKey = previous[0]?.storage_key ?? null;

    await db.query(`
      INSERT INTO membership_proof (id, member_id, society_id, storage_key, mime, size, sha256, status, uploaded_at, delete_after)
      VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending', now(), NULL)
      ON CONFLICT (member_id, society_id) DO UPDATE SET
        id = EXCLUDED.id, storage_key = EXCLUDED.storage_key, mime = EXCLUDED.mime, size = EXCLUDED.size,
        sha256 = EXCLUDED.sha256, status = 'pending', uploaded_at = now(), delete_after = NULL
    `, [proofId, member.id, societyId, key, validation.mime, bytes.length, sha256]);
    await db.query(`
      UPDATE membership SET status = 'pending', rejection_reason = NULL
      WHERE member_id = $1 AND society_id = $2
    `, [member.id, societyId]);
  } catch (error) {
    await storage.delete(key).catch(() => undefined);
    throw error;
  }

  if (previousKey && previousKey !== key) await storage.delete(previousKey).catch(() => undefined);

  await writeMembershipAudit(db, `member:${member.id}`, 'membership.proof_upload', membershipObjectId(member.id, societyId), {
    before: {status: current.status},
    after: {status: 'pending'},
    proofId,
    mime: validation.mime,
    size: bytes.length,
    sha256,
    replaced: previousKey !== null,
    scan: scan.status,
  });
  return {ok: true, proofId, status: 'pending', scanned: scan.status === 'clean'};
}

export type QueueEntry = {
  id: string;
  memberId: string;
  memberName: string | null;
  societyId: string;
  societyName: string;
  memberNumber: string | null;
  mime: string;
  size: number;
  uploadedAt: string;
  fileUrl: string;
  suggestion: ProofSuggestion | null;
};

export async function listPendingProofs(db: Database): Promise<QueueEntry[]> {
  const rows = await db.query<{
    id: string;
    member_id: string;
    member_name: string | null;
    society_id: string;
    society_name: string;
    member_number: string | null;
    mime: string;
    size: number;
    uploaded_at: string | Date;
  }>(`
    SELECT p.id, p.member_id, m.name AS member_name, p.society_id, s.name AS society_name,
           ms.member_number, p.mime, p.size, p.uploaded_at
    FROM membership_proof p
    JOIN member m ON m.id = p.member_id
    JOIN society s ON s.id = p.society_id
    JOIN membership ms ON ms.member_id = p.member_id AND ms.society_id = p.society_id
    WHERE p.status = 'pending' AND ms.status = 'pending'
    ORDER BY p.uploaded_at
  `);
  return Promise.all(rows.map(async row => ({
    id: row.id,
    memberId: row.member_id,
    memberName: row.member_name,
    societyId: row.society_id,
    societyName: row.society_name,
    memberNumber: row.member_number,
    mime: row.mime,
    size: row.size,
    uploadedAt: new Date(row.uploaded_at).toISOString(),
    fileUrl: `/api/admin/membership-proof/${encodeURIComponent(row.id)}/file`,
    suggestion: await precheckProof(row.id),
  })));
}

export type DecisionResult =
  | {ok: true; status: 'verified' | 'rejected'}
  | Fail;

export const minReasonLength = 10;
export const maxReasonLength = 500;

export async function decideProof(
  db: Database,
  proofId: string,
  decision: 'approve' | 'reject',
  reason: string,
  adminEmail: string,
): Promise<DecisionResult> {
  const trimmed = reason.trim();
  if (decision === 'reject' && trimmed.length < minReasonLength) {
    return {
      ok: false,
      status: 400,
      message: 'Scrie un motiv de cel puțin 10 caractere, care îi spune membrului ce să încarce sau să corecteze.',
    };
  }
  if (trimmed.length > maxReasonLength) {
    return {ok: false, status: 400, message: 'Motivul este prea lung (cel mult 500 de caractere).'};
  }

  const rows = await db.query<{
    member_id: string;
    society_id: string;
    proof_status: string;
    membership_status: MembershipStatus;
    member_number: string | null;
    verified_at: string | Date | null;
  }>(`
    SELECT p.member_id, p.society_id, p.status AS proof_status, ms.status AS membership_status,
           ms.member_number, ms.verified_at
    FROM membership_proof p
    JOIN membership ms ON ms.member_id = p.member_id AND ms.society_id = p.society_id
    WHERE p.id = $1 LIMIT 1
  `, [proofId]);
  const row = rows[0];
  if (!row) return {ok: false, status: 404, message: 'Dovada nu există sau a fost ștearsă.'};

  const next = nextMembershipStatus(row.membership_status, decision);
  if (!next || row.proof_status !== 'pending') {
    return {ok: false, status: 409, message: 'Această dovadă a fost deja procesată.'};
  }

  // The status guard makes a double click or a second admin lose cleanly.
  const claimed = await db.query<{id: string}>(`
    UPDATE membership_proof
    SET status = $2, delete_after = now() + make_interval(days => $3)
    WHERE id = $1 AND status = 'pending'
    RETURNING id
  `, [proofId, next, retentionDays()]);
  if (claimed.length === 0) return {ok: false, status: 409, message: 'Această dovadă a fost deja procesată.'};

  if (next === 'verified') {
    await db.query(`
      UPDATE membership
      SET status = 'verified', verified_at = now(), verified_by = $3, rejection_reason = NULL
      WHERE member_id = $1 AND society_id = $2
    `, [row.member_id, row.society_id, adminEmail]);
  } else {
    await db.query(`
      UPDATE membership
      SET status = 'rejected', rejection_reason = $3, verified_at = NULL, verified_by = NULL
      WHERE member_id = $1 AND society_id = $2
    `, [row.member_id, row.society_id, trimmed]);
  }

  await writeMembershipAudit(
    db,
    adminEmail,
    decision === 'approve' ? 'membership.proof_approve' : 'membership.proof_reject',
    membershipObjectId(row.member_id, row.society_id),
    {
      before: {status: row.membership_status},
      after: {status: next},
      proofId,
      memberNumber: row.member_number,
      ...(decision === 'reject' ? {reason: trimmed} : {}),
    },
  );
  return {ok: true, status: next as 'verified' | 'rejected'};
}

export async function loadProofFile(db: Database, proofId: string) {
  const rows = await db.query<{id: string; storage_key: string; mime: ProofMime; member_id: string; society_id: string}>(
    'SELECT id, storage_key, mime, member_id, society_id FROM membership_proof WHERE id = $1 LIMIT 1',
    [proofId],
  );
  const row = rows[0];
  if (!row) return null;
  const stored = await getProofStorage().get(row.storage_key);
  return stored ? {row, bytes: stored.bytes} : null;
}

// Deletes proof files whose retention period has passed and drops the proof rows. Only the
// decision survives, in membership.verified_at / rejection_reason and the audit log.
// Safe to run repeatedly; a file that cannot be deleted stays queued for the next run.
export async function deleteExpiredProofs(db: Database, now: Date = new Date()) {
  const due = await db.query<{id: string; storage_key: string; member_id: string; society_id: string}>(`
    SELECT id, storage_key, member_id, society_id FROM membership_proof
    WHERE delete_after IS NOT NULL AND delete_after <= $1::timestamptz
  `, [now.toISOString()]);
  const storage = getProofStorage();
  let deleted = 0;
  for (const proof of due) {
    try {
      await storage.delete(proof.storage_key);
    } catch (error) {
      console.error('Could not delete expired proof file:', proof.id, error);
      continue;
    }
    await db.query('DELETE FROM membership_proof WHERE id = $1', [proof.id]);
    await writeMembershipAudit(db, 'system', 'membership.proof_deleted', membershipObjectId(proof.member_id, proof.society_id), {
      proofId: proof.id,
      reason: 'retention_expired',
    });
    deleted += 1;
  }
  return deleted;
}

// Used when a member deletes the account or removes a society: delete the files first,
// because the database cascade would remove the rows but leave the files behind.
export async function deleteProofFilesFor(db: Database, memberId: string, societyId?: string) {
  const rows = societyId
    ? await db.query<{id: string; storage_key: string}>(
        'SELECT id, storage_key FROM membership_proof WHERE member_id = $1 AND society_id = $2',
        [memberId, societyId],
      )
    : await db.query<{id: string; storage_key: string}>(
        'SELECT id, storage_key FROM membership_proof WHERE member_id = $1',
        [memberId],
      );
  const storage = getProofStorage();
  for (const row of rows) {
    await storage.delete(row.storage_key);
    await db.query('DELETE FROM membership_proof WHERE id = $1', [row.id]);
  }
  return rows.length;
}

const sweepIntervalMs = 6 * 60 * 60 * 1000;

// Runs deleteExpiredProofs() at start-up and every six hours.
export function startProofRetentionSweep(db: Database) {
  const run = () => deleteExpiredProofs(db).catch(error => console.error('Proof retention sweep failed:', error));
  void run();
  const timer = setInterval(run, sweepIntervalMs);
  timer.unref();
  return timer;
}
