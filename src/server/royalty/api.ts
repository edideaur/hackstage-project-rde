import type {ImportSummary, Issue, Workspace, WorkspaceKind} from '../../shared/royalty';
import type {Database, QuerySession} from '../db';
import {inWorkspaceSession, royaltyAudit, royaltyAvailable} from './db';
import {demoArtistStatement, demoRepertoire, demoStatement, makeDemoPdf} from './demo';
import {readImport} from './imports';
import {claimDraft} from './letters';
import {changeImport, connectDemo, createWorkspace, dashboard, getWorkspace, listWorkspaces, revokeConnection,
  RoyaltyError, saveReview, summaryForMember} from './service';
import {mockHealthy} from './youtube/client';

const noStore = {'Cache-Control': 'private, no-store'};
const json = (body: unknown, status = 200) => Response.json(body, {status, headers: noStore});
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const memberCode = /^mem_[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function requireId(value: unknown) {
  if (typeof value !== 'string' || !uuid.test(value)) throw new RoyaltyError(400, 'Identificator invalid.');
  return value;
}

async function object(request: Request) {
  const value = await request.json().catch(() => null);
  if (!value || Array.isArray(value) || typeof value !== 'object') throw new RoyaltyError(400, 'Cererea nu este validă.');
  return value as Record<string, unknown>;
}

type Options = {
  db: Database;
  demo: boolean;
  development: boolean;
  memberFor: (request: Request) => Promise<{id: string} | null>;
  fixesFor: (types: Issue['type'][]) => Promise<import('../../shared/royalty').MoneyData['fixes']>;
  societyName: (id: string) => Promise<string>;
};

async function lockWorkspace(tx: QuerySession, id: string, owner?: boolean) {
  await getWorkspace(tx, id, owner);
  await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [id]);
  return getWorkspace(tx, id, owner);
}

export function createRoyaltyRoutes({db, demo, development, memberFor, fixesFor, societyName}: Options) {
  function authenticated(handler: (request: Request, memberId: string) => Promise<Response>) {
    return async (request: Request) => {
      try {
        const member = await memberFor(request);
        if (!member) return json({code: 'session_required', message: 'Intră în cont.'}, 401);
        if (!royaltyAvailable(db)) return json({message: 'Modulul de venituri nu este configurat.'}, 503);
        return await handler(request, member.id);
      } catch (error) {
        if (error instanceof RoyaltyError) return json({message: error.message}, error.status);
        if (typeof error === 'object' && error && (
          ('code' in error && error.code === '23503') || ('errno' in error && error.errno === '23503')
        )) {
          return json({message: 'Membrul sau piesa nu există.'}, 404);
        }
        // Financial payloads and filenames may appear in database error details.
        console.error('Royalty request failed', error instanceof Error ? error.name : '');
        return json({message: 'Cererea nu a putut fi finalizată.'}, 500);
      }
    };
  }

  function signed(handler: (session: QuerySession, request: Request, memberId: string) => Promise<Response>) {
    return authenticated((request, memberId) => inWorkspaceSession(db, memberId, tx => handler(tx, request, memberId)));
  }

  function checked(handler: (
    tx: QuerySession, request: Request, member: string, workspace: Workspace, data: Record<string, unknown>,
  ) => Promise<Response>, owner = false) {
    return signed(async (tx, request, actor) => {
      const body = await object(request);
      const workspace = await lockWorkspace(tx, requireId(body.workspaceId), owner);
      return handler(tx, request, actor, workspace, body);
    });
  }

  function checkImport(workspace: Workspace, kind: ImportSummary['kind'], file: File) {
    if (kind === 'repertoire' && (workspace.role !== 'owner' || workspace.kind === 'artist_self')) {
      throw new RoyaltyError(403, 'Repertoriul poate fi importat de proprietarul unui spațiu profesional.');
    }
    if (!file.size || file.size > 2 * 1024 * 1024) throw new RoyaltyError(413, 'Fișierul trebuie să aibă sub 2 MB.');
    const format = file.name.split('.').at(-1)?.toLowerCase();
    if (format !== 'csv' && !(format === 'pdf' && kind === 'statement')) {
      throw new RoyaltyError(415, 'Folosește CSV pentru repertoriu sau CSV/PDF pentru extrase.');
    }
  }

  return {
    '/api/royalty/workspaces': {
      GET: signed(async (tx, _request, member) => json({workspaces: await listWorkspaces(tx, member), demo})),
      POST: signed(async (tx, request, member) => {
        const body = await object(request);
        const kind = body.kind;
        const name = kind === 'artist_self' ? 'Personal' : typeof body.name === 'string' ? body.name.trim() : '';
        if ((kind !== 'artist_self' && kind !== 'label' && kind !== 'publisher') || !name || name.length > 100) {
          throw new RoyaltyError(400, 'Alege un nume și un tip de spațiu.');
        }
        const id = await createWorkspace(tx, name, kind as WorkspaceKind);
        return json({id, workspaces: await listWorkspaces(tx, member), demo}, 201);
      }),
    },
    '/api/royalty/dashboard': {
      GET: async (request: Request) => {
        let data: Awaited<ReturnType<typeof dashboard>> | undefined;
        const response = await signed(async (tx, inner) => {
          const workspace = await getWorkspace(tx, requireId(new URL(inner.url).searchParams.get('workspace')));
          // A single snapshot for evidence, comparisons and statement rows.
          await tx.query('SELECT pg_advisory_xact_lock_shared(hashtextextended($1, 0))', [workspace.id]);
          data = await dashboard(tx, workspace);
          return new Response(null);
        })(request);
        if (!response.ok || !data) return response;
        // Civic data is fetched after the royalty transaction has closed.
        return json({...data, fixes: await fixesFor([...new Set(data.issues.map(issue => issue.type))])});
      },
    },
    '/api/royalty/member-summary': {
      GET: authenticated(async (_request, memberId) => json({summary: await summaryForMember(db, memberId)})),
    },
    '/api/royalty/connection': {
      POST: checked(async (tx, _request, actor, workspace) => {
        if (!demo) throw new RoyaltyError(503, 'Conectarea YouTube nu este disponibilă.');
        await connectDemo(tx, workspace, actor);
        return json({ok: true});
      }, true),
      DELETE: checked(async (tx, _request, actor, workspace) => {
        await revokeConnection(tx, workspace, actor);
        return json({ok: true});
      }, true),
    },
    '/api/royalty/imports': {
      POST: authenticated(async (request, member) => {
        const body = await request.formData().catch(() => null);
        const kind = body?.get('kind');
        const file = body?.get('file');
        if (!(file instanceof File) || (kind !== 'statement' && kind !== 'repertoire')) {
          throw new RoyaltyError(400, 'Alege fișierul și tipul de import.');
        }
        const workspaceId = requireId(body?.get('workspaceId'));
        const workspace = await inWorkspaceSession(db, member, tx => getWorkspace(tx, workspaceId));
        checkImport(workspace, kind, file);
        const parsed = await readImport(file, kind, !demo);
        if (parsed.synthetic && !demo) throw new RoyaltyError(409, 'Fișierele sintetice sunt disponibile doar în modul demo.');
        return inWorkspaceSession(db, member, async tx => {
          const current = await lockWorkspace(tx, workspaceId);
          checkImport(current, kind, file);
          return json({id: await saveReview(tx, current, member, kind, file.name, parsed)}, 201);
        });
      }),
      PATCH: checked(async (tx, _request, actor, workspace, body) => {
        await changeImport(tx, workspace, actor, requireId(body.importId), false);
        return json({ok: true});
      }),
      DELETE: checked(async (tx, _request, actor, workspace, body) => {
        await changeImport(tx, workspace, actor, requireId(body.importId), true);
        return json({ok: true});
      }),
    },
    '/api/royalty/demo-file': {
      GET: signed(async (_tx, request) => {
        if (!demo) return json({message: 'Demonstrația nu este activă.'}, 404);
        const fixture = new URL(request.url).searchParams.get('name');
        switch (fixture) {
          case 'repertoire': return new Response(demoRepertoire, {headers: {
            ...noStore, 'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="SYNTHETIC_repertoire_lumen_publishing.csv"',
          }});
          case 'label': return new Response(demoStatement, {headers: {
            ...noStore, 'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="SYNTHETIC_rosong_2025.csv"',
          }});
          case 'artist': return new Response(demoArtistStatement, {headers: {
            ...noStore, 'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="SYNTHETIC_rosong_nova_lune.csv"',
          }});
          case 'pdf': return new Response(new Uint8Array(await makeDemoPdf(demoStatement)), {headers: {
            ...noStore, 'Content-Type': 'application/pdf',
            'Content-Disposition': 'attachment; filename="SYNTHETIC_rosong_2025.pdf"',
          }});
          default: return json({message: 'Fișierul nu există.'}, 404);
        }
      }),
    },
    '/api/royalty/claim-draft': {
      POST: async (request: Request) => {
        let issue: Issue | undefined;
        const response = await checked(async (tx, _request, actor, workspace, body) => {
          if (typeof body.issueId !== 'string') throw new RoyaltyError(400, 'Problemă invalidă.');
          [issue] = await tx.query<Issue>(`
            SELECT id,type,work_id AS "workId",society_id AS "societyId",country,period,at_stake_bani::float8 AS "atStakeBani",evidence
            FROM royalty.issue WHERE workspace_id = $1 AND id = $2
          `, [workspace.id, body.issueId]);
          if (!issue) throw new RoyaltyError(404, 'Problema nu există.');
          await royaltyAudit(tx, actor, 'issue.letter_drafted', workspace.id);
          return new Response(null);
        })(request);
        return issue && response.ok ? json({draft: await claimDraft(issue, await societyName(issue.societyId), demo)}) : response;
      },
    },
    '/api/royalty/access': {
      POST: checked(async (tx, _request, actor, workspace, body) => {
        if (workspace.kind === 'artist_self') throw new RoyaltyError(403, 'Spațiul personal nu se partajează.');
        if (typeof body.memberId !== 'string' || !memberCode.test(body.memberId) || actor === body.memberId) {
          throw new RoyaltyError(400, 'Codul de membru este invalid.');
        }
        if (body.action === 'invite') {
          await tx.query(`INSERT INTO public.workspace_member(workspace_id,member_id,role)
            VALUES ($1,$2,'analyst') ON CONFLICT DO NOTHING`, [workspace.id, body.memberId]);
        } else if (['share', 'revoke'].includes(String(body.action)) && typeof body.workId === 'string') {
          if (body.action === 'share') {
            await tx.query(`
              INSERT INTO public.work_share(workspace_id,work_id,member_id) VALUES ($1,$2,$3)
              ON CONFLICT (workspace_id,work_id,member_id) DO UPDATE SET revoked_at = NULL, shared_at = now()
            `, [workspace.id, body.workId, body.memberId]);
            await royaltyAudit(tx, actor, 'work.shared', workspace.id);
          } else {
            await tx.query('UPDATE public.work_share SET revoked_at = now() WHERE workspace_id=$1 AND work_id=$2 AND member_id=$3',
              [workspace.id, body.workId, body.memberId]);
          }
        } else {
          throw new RoyaltyError(400, 'Acțiune necunoscută.');
        }
        return json({ok: true});
      }, true),
    },
    '/api/royalty/mock-health': {
      GET: async () => {
        if (!development) return json({}, 404);
        const ok = await mockHealthy();
        return json({ok}, ok ? 200 : 503);
      },
    },
  };
}

export async function originIssueType(db: Database, memberId: string, value: unknown, societyId: string) {
  if (!value || typeof value !== 'object' || !royaltyAvailable(db)) return null;
  const {workspaceId, issueId} = value as {workspaceId?: unknown; issueId?: unknown};
  if (typeof workspaceId !== 'string' || !uuid.test(workspaceId) || typeof issueId !== 'string' || issueId.length > 500) return null;
  return inWorkspaceSession(db, memberId, async tx => {
    const [row] = await tx.query<{type: Issue['type']}>(`
      SELECT type FROM royalty.issue WHERE workspace_id = $1 AND id = $2 AND society_id = $3
    `, [workspaceId, issueId, societyId]);
    return row?.type ?? null;
  });
}
