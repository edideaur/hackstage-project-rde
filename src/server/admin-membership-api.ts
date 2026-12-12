import {getDatabase} from './db';
import {
  decideProof,
  listPendingProofs,
  loadProofFile,
  membershipObjectId,
  writeMembershipAudit,
} from './membership-proof';

// Admin side of membership verification (EDI-48). Registered in admin-api.ts; every
// handler runs behind requireAdmin, which is passed in to avoid a circular import.
//
//   GET  /api/admin/membership-proofs            queue of pending proofs
//   GET  /api/admin/membership-proof/:id/file    the file itself, admin session only
//   POST /api/admin/membership-proof/decision    {id, decision: 'approve'|'reject', reason?}

const noStore = {'Cache-Control': 'no-store'};

type Guard = {ok: true; user: {id: string; name: string; email: string}} | {ok: false; response: Response};
export type RequireAdmin = (request: Request) => Promise<Guard>;

function json(data: unknown, status = 200) {
  return Response.json(data, {status, headers: noStore});
}

export function createMembershipRoutes(requireAdmin: RequireAdmin) {
  return {
    '/api/admin/membership-proofs': {
      GET: async (request: Request) => {
        const guard = await requireAdmin(request);
        if (!guard.ok) return guard.response;
        return json({proofs: await listPendingProofs(await getDatabase())});
      },
    },
    '/api/admin/membership-proof/:id/file': {
      GET: async (request: Bun.BunRequest<'/api/admin/membership-proof/:id/file'>) => {
        const guard = await requireAdmin(request);
        if (!guard.ok) return guard.response;
        const db = await getDatabase();
        const found = await loadProofFile(db, request.params.id);
        if (!found) return json({message: 'Dovada nu există sau a fost ștearsă.'}, 404);
        await writeMembershipAudit(db, guard.user.email, 'membership.proof_view', membershipObjectId(found.row.member_id, found.row.society_id), {
          proofId: found.row.id,
        });
        // Stream the bytes inline with the type we verified at upload, never one the browser guesses.
        return new Response(found.bytes as Uint8Array<ArrayBuffer>, {
          headers: {
            'Content-Type': found.row.mime,
            'Content-Disposition': 'inline; filename="dovada"',
            'Content-Length': String(found.bytes.length),
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
            'Cross-Origin-Resource-Policy': 'same-origin',
            'X-Frame-Options': 'SAMEORIGIN',
          },
        });
      },
    },
    '/api/admin/membership-proof/decision': {
      POST: async (request: Request) => {
        const guard = await requireAdmin(request);
        if (!guard.ok) return guard.response;
        let body: {id?: unknown; decision?: unknown; reason?: unknown};
        try {
          body = await request.json() as typeof body;
        } catch {
          return json({message: 'Cererea nu este validă.'}, 400);
        }
        const id = typeof body.id === 'string' ? body.id : '';
        if (!id || (body.decision !== 'approve' && body.decision !== 'reject')) {
          return json({message: 'Alege dovada și decizia (aprobă sau respinge).'}, 400);
        }
        const reason = typeof body.reason === 'string' ? body.reason : '';
        const result = await decideProof(await getDatabase(), id, body.decision, reason, guard.user.email);
        if (!result.ok) return json({message: result.message}, result.status);
        return json({id, status: result.status});
      },
    },
  };
}
