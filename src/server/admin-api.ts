import {createAdminProposalRoutes} from './admin-proposals-api';
import {getAiUsageReport} from './ai-cost';
import {auditCsv, parseAuditFilters, queryAuditExport, queryAuditPage} from './audit-api';
import {hashIp, logAudit, requestIp, type IpServer} from './audit';
import {createFeedbackRoutes} from './admin-feedback-api';
import {createMembershipRoutes} from './admin-membership-api';
import {listReviewItems, reviewAction} from './admin-review-api';
import {isDemoMode} from './demo-mode';
import {getDatabase} from './db';
import {generateDraftForItem} from './summary-generator';

const noStore = {'Cache-Control': 'no-store'};

type AdminUser = {id: string; name: string; email: string; twoFactorEnabled?: boolean | null};
type AdminAuth = {
  api: {
    getSession: (options: {headers: Headers}) => Promise<{user: AdminUser} | null>;
  };
} | null;

export type AdminAccessOptions = {
  // Production always passes true. The local development demo is the only
  // exemption; there is deliberately no environment-variable bypass.
  enforceTwoFactor?: boolean;
};

const twoFactorHintCookie = /(?:^|;\s*)(?:__Secure-)?quorum\.two_factor=/;

// Better Auth removes the password session and sends a signed challenge
// cookie while a 2FA login is waiting for its code. The cookie is only a UI
// hint here; the security boundary is requireAdmin().
function hasTwoFactorChallenge(request: Request) {
  return twoFactorHintCookie.test(request.headers.get('cookie') ?? '');
}

function json(data: unknown, status = 200) {
  return Response.json(data, {status, headers: noStore});
}

type Guard =
  | {ok: true; user: AdminUser}
  | {ok: false; response: Response};

export async function requireAdmin(
  auth: AdminAuth,
  request: Request,
  server?: IpServer | null,
  options: AdminAccessOptions = {},
): Promise<Guard> {
  if (!auth) {
    return {ok: false, response: json({message: 'Autentificarea de administrare nu este configurată.'}, 503)};
  }
  const session = await auth.api.getSession({headers: request.headers});
  const twoFactorMissing = !!session?.user && options.enforceTwoFactor && session.user.twoFactorEnabled !== true;
  if (!session?.user || twoFactorMissing) {
    // A blocked admin call is an auditable event too. Never let an audit
    // failure turn a 403 into a 500.
    try {
      await logAudit({
        actor: session?.user?.email ?? 'anonim',
        action: 'admin.access_denied',
        objectType: 'admin_api',
        objectId: new URL(request.url).pathname,
        ipHash: hashIp(requestIp(request, server)),
        detail: {
          method: request.method,
          status: 403,
          ...(twoFactorMissing ? {reason: 'two_factor_required'} : {}),
        },
      });
    } catch (error) {
      console.warn('audit_log write failed for a denied admin request', error);
    }
    return {ok: false, response: json({message: 'Acces interzis.'}, 403)};
  }
  return {ok: true, user: session.user};
}

async function getAdminSession(auth: AdminAuth, request: Request, options: AdminAccessOptions = {}) {
  if (!auth) return json({isAdmin: false});
  const session = await auth.api.getSession({headers: request.headers});
  if (!session?.user) {
    // The password step succeeded but the TOTP/recovery step has not. The
    // admin UI renders the challenge instead of bouncing back to the login.
    return json(hasTwoFactorChallenge(request) ? {isAdmin: false, twoFactorPending: true} : {isAdmin: false});
  }
  if (options.enforceTwoFactor && session.user.twoFactorEnabled !== true) {
    // First production sign-in: the session may only reach the enrollment
    // screen. Every requireAdmin() call still answers 403 until a TOTP code
    // has been verified.
    return json({isAdmin: false, enrollmentRequired: true, twoFactorEnabled: false});
  }
  return json({
    isAdmin: true,
    user: {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      twoFactorEnabled: session.user.twoFactorEnabled === true,
    },
  });
}

async function overview(auth: AdminAuth, request: Request, server?: IpServer | null, options: AdminAccessOptions = {}) {
  const guard = await requireAdmin(auth, request, server, options);
  if (!guard.ok) return guard.response;

  const db = await getDatabase();
  const [societies, assemblies, summaries, proposals, documents] = await Promise.all([
    db.query<{total: number}>('SELECT count(*)::int AS total FROM society'),
    db.query<{total: number}>('SELECT count(*)::int AS total FROM assembly'),
    db.query<{status: string; total: number}>(`
      SELECT status, count(*)::int AS total FROM agenda_item GROUP BY status
    `),
    db.query<{total: number}>('SELECT count(*)::int AS total FROM proposal'),
    db.query<{total: number}>('SELECT count(*)::int AS total FROM document'),
  ]);

  return json({
    admin: {id: guard.user.id, name: guard.user.name, email: guard.user.email},
    societies: societies[0]?.total ?? 0,
    assemblies: assemblies[0]?.total ?? 0,
    documents: documents[0]?.total ?? 0,
    proposals: proposals[0]?.total ?? 0,
    summaries: Object.fromEntries(summaries.map(row => [row.status, row.total])),
  });
}

async function reviewList(auth: AdminAuth, request: Request, server?: IpServer | null, options: AdminAccessOptions = {}) {
  const guard = await requireAdmin(auth, request, server, options);
  if (!guard.ok) return guard.response;
  return listReviewItems();
}

async function reviewPost(auth: AdminAuth, request: Request, server?: IpServer | null, options: AdminAccessOptions = {}) {
  const guard = await requireAdmin(auth, request, server, options);
  if (!guard.ok) return guard.response;
  return reviewAction(request, guard.user, server);
}

async function generatePost(auth: AdminAuth, request: Request, server?: IpServer | null, options: AdminAccessOptions = {}) {
  const guard = await requireAdmin(auth, request, server, options);
  if (!guard.ok) return guard.response;
  let id = '';
  try {
    const body = await request.json() as {id?: unknown};
    id = typeof body.id === 'string' ? body.id : '';
  } catch {
    return json({message: 'Cererea nu este validă.'}, 400);
  }
  if (!id) return json({message: 'Alege un punct de agendă.'}, 400);
  if (isDemoMode()) {
    return json({
      status: 'demo_mode',
      reason: 'Mod demo: generarea AI este dezactivată. Se folosește conținutul pre-generat din data/demo.',
    });
  }
  const result = await generateDraftForItem(await getDatabase(), id, guard.user.email);
  const status = result.status === 'failed' ? 422 : 200;
  return json(
    result.status === 'generated'
      ? {status: result.status, itemId: id, checksPassed: result.report.passed}
      : result,
    status,
  );
}

async function aiUsage(auth: AdminAuth, request: Request, server?: IpServer | null, options: AdminAccessOptions = {}) {
  const guard = await requireAdmin(auth, request, server, options);
  if (!guard.ok) return guard.response;
  try {
    return json(await getAiUsageReport());
  } catch (error) {
    console.error('ai usage report failed', error);
    return json({message: 'Raportul de cost AI nu a putut fi încărcat.'}, 500);
  }
}

async function auditList(auth: AdminAuth, request: Request, server?: IpServer | null, options: AdminAccessOptions = {}) {
  const guard = await requireAdmin(auth, request, server, options);
  if (!guard.ok) return guard.response;

  const parsed = parseAuditFilters(new URL(request.url).searchParams);
  if (!parsed.ok) return json({message: parsed.message}, 400);

  try {
    return json(await queryAuditPage(parsed.filters));
  } catch (error) {
    console.error('audit list failed', error);
    return json({message: 'Jurnalul de audit nu a putut fi încărcat.'}, 500);
  }
}

async function auditCsvDownload(auth: AdminAuth, request: Request, server?: IpServer | null, options: AdminAccessOptions = {}) {
  const guard = await requireAdmin(auth, request, server, options);
  if (!guard.ok) return guard.response;

  const parsed = parseAuditFilters(new URL(request.url).searchParams);
  if (!parsed.ok) return json({message: parsed.message}, 400);

  try {
    const items = await queryAuditExport(parsed.filters);
    const today = new Date().toISOString().slice(0, 10);
    return new Response(auditCsv(items), {
      headers: {
        ...noStore,
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="quorum-audit-${today}.csv"`,
      },
    });
  } catch (error) {
    console.error('audit export failed', error);
    return json({message: 'Exportul jurnalului de audit nu a putut fi făcut.'}, 500);
  }
}

export function createAdminRoutes(auth: AdminAuth, options: AdminAccessOptions = {}) {
  return {
    '/api/admin/review': {
      GET: (request: Request, server?: IpServer | null) => reviewList(auth, request, server, options),
      POST: (request: Request, server?: IpServer | null) => reviewPost(auth, request, server, options),
    },
    '/api/admin/summaries/generate': {
      POST: (request: Request, server?: IpServer | null) => generatePost(auth, request, server, options),
    },
    '/api/admin/session': {GET: (request: Request) => getAdminSession(auth, request, options)},
    '/api/admin/overview': {
      GET: (request: Request, server?: IpServer | null) => overview(auth, request, server, options),
    },
    '/api/admin/ai-usage': {
      GET: (request: Request, server?: IpServer | null) => aiUsage(auth, request, server, options),
    },
    '/api/admin/audit': {
      GET: (request: Request, server?: IpServer | null) => auditList(auth, request, server, options),
    },
    '/api/admin/audit.csv': {
      GET: (request: Request, server?: IpServer | null) => auditCsvDownload(auth, request, server, options),
    },
    ...createMembershipRoutes(request => requireAdmin(auth, request, undefined, options)),
    ...createAdminProposalRoutes((request, server) => requireAdmin(auth, request, server, options)),
    ...createFeedbackRoutes(request => requireAdmin(auth, request, undefined, options)),
  };
}
