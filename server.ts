import './sentry/backend';
import {authIPHeader, createAuth, isLocalDemo} from './auth-server';
import {galleryAssets} from './gallery-data';
import {productDetailPath, productDetailPrefix, publicGalleryPath, signInPath, workspacePath} from './gallery-navigation';
import index from './index.html';
import {adminPath, membersPath, proxyConfirmPath, quorumWorkspaces} from './src/app/quorum/navigation';
import {createAdminRoutes} from './src/server/admin-api';
import {createAuthTwoFactorRoutes} from './src/server/admin-2fa';
import {askApiRoutes} from './src/server/ask-api';
import {hashIp, logAudit} from './src/server/audit';
import {createDemoRoutes} from './src/server/demo-api';
import {demoStatus, isDemoMode} from './src/server/demo-mode';
import {proposalsForIssueType} from './src/server/civic/royalty-links';
import {ensureDatabase} from './src/server/db';
import {earningsApiRoutes} from './src/server/earnings-api';
import {emailApiRoutes} from './src/server/email-api';
import {esignApiRoutes} from './src/server/esign-api';
import {startEmailWorker} from './src/server/email';
import {engineDemoApiRoutes} from './src/server/engine-demo-api';
import {handleServerError} from './src/server/errors';
import {getRequestMember, memberApiRoutes} from './src/server/member-api';
import {memberMembershipProofRoutes} from './src/server/member-membership-proof-api';
import {startProofRetentionSweep} from './src/server/membership-proof';
import {createProposerRoutes} from './src/server/proposer-api';
import {proxyDeliveryRoutes} from './src/server/proxy-delivery';
import {proxyPdfRoutes} from './src/server/proxy-pdf-api';
import {publicApiRoutes} from './src/server/public-api';
import {pushApiRoutes} from './src/server/push-api';
import {createRadioApiRoutes} from './src/server/radio/api';
import {reportApiRoutes} from './src/server/report-api';
import {createSecurity, securityWarnings} from './src/server/security';
import {startRetentionSweep} from './src/server/retention';
import {createRoyaltyRoutes, originIssueType} from './src/server/royalty/api';
import {royaltyAvailable} from './src/server/royalty/db';
import {seedRoyaltyCivicDemo} from './src/server/royalty/demo';
import {injectShareMeta, shareMetaForPath} from './src/server/share-meta';
import {submissionPackApiRoutes} from './src/server/submission-pack-api';
import {radioPath, radioStreamUrl} from './src/shared/radio';

const hostname = Bun.env.HOST ?? '127.0.0.1';
const development = Bun.env.NODE_ENV === 'development';
const database = await ensureDatabase();
const royaltyDemo = Bun.env.ROYALTY_DEMO === '1' || isLocalDemo(hostname, development);
startProofRetentionSweep(database);
startRetentionSweep(database);
startEmailWorker(database); // no-op unless EMAIL_WORKER=1
const auth = await createAuth(hostname, development);
const noCache = {'Cache-Control': 'no-store'};
const radioStreamOrigin = new URL(radioStreamUrl).origin;
const security = createSecurity({
  production: !development,
  allowedOrigins: [Bun.env.BETTER_AUTH_URL, ...(Bun.env.APP_ORIGIN?.split(',') ?? [])].flatMap(value => value?.trim() ?? []),
  proxyIpHeader: Bun.env.TRUSTED_PROXY_IP_HEADER?.trim().toLowerCase() || undefined,
  connectSrc: [radioStreamOrigin, ...(Bun.env.CSP_CONNECT_SRC?.split(/\s+/).filter(Boolean) ?? [])],
  mediaSrc: [radioStreamOrigin, 'blob:'],
  // Local development and the test harness opt out; production keeps them on.
  rateLimits: Bun.env.SECURITY_RATE_LIMITS !== 'off',
});
for (const warning of securityWarnings(Bun.env)) console.warn(warning);
const gallery = galleryAssets.map(({file, ...image}) => image);
const assetRoutes = Object.fromEntries(
  galleryAssets.map(({src, file}) => [src, new Response(Bun.file(file))]),
);
const publicFile = (path: string, type: string, cache = 'public, max-age=3600') =>
  new Response(Bun.file(path), {headers: {'Content-Type': type, 'Cache-Control': cache}});
const publicRoutes = {
  '/manifest.webmanifest': publicFile('public/manifest.webmanifest', 'application/manifest+json'),
  '/sw.js': publicFile('public/sw.js', 'text/javascript; charset=utf-8', 'no-cache'),
  '/icons/icon.svg': publicFile('public/icons/icon.svg', 'image/svg+xml', 'public, max-age=86400'),
  '/icons/icon-192.png': publicFile('public/icons/icon-192.png', 'image/png', 'public, max-age=86400'),
  '/icons/icon-512.png': publicFile('public/icons/icon-512.png', 'image/png', 'public, max-age=86400'),
  '/icons/icon-maskable-512.png': publicFile('public/icons/icon-maskable-512.png', 'image/png', 'public, max-age=86400'),
  '/icons/apple-touch-icon.png': publicFile('public/icons/apple-touch-icon.png', 'image/png', 'public, max-age=86400'),
  // Public pre-registration for the participation report (EDI-64).
  '/reporting-methodology.md': publicFile('docs/reporting-methodology.md', 'text/markdown; charset=utf-8', 'public, max-age=300'),
};

const productRoutes = Object.fromEntries(
  gallery.flatMap(({slug}) => [
    [productDetailPath(slug), index],
    [productDetailPath(slug, 'all', true), index],
  ]),
);
const quorumRoutes = Object.fromEntries(
  Object.values(quorumWorkspaces).flatMap(workspace => workspace.pages.map(page => [page.path, index])),
);

async function authRequest(request: Bun.BunRequest, server: Bun.Server<unknown>) {
  if (!auth) {
    return request.method === 'GET'
      ? Response.json(null, {headers: noCache})
      : Response.json({message: 'Sign-in isn’t configured. Browse the public area or contact the operator.'}, {
          status: 503,
          headers: noCache,
        });
  }

  // Use the connection address rather than trusting a client-supplied forwarding header.
  const headers = new Headers(request.headers);
  headers.set(authIPHeader, server.requestIP(request)?.address ?? '');
  const response = await auth.handler(new Request(request, {headers}));
  response.headers.set('Cache-Control', 'no-store');
  return response;
}

// Admin sign-in is the only account this app has. Record the attempt without
// the password and with only a hashed client address.
async function signInRequest(request: Bun.BunRequest, server: Bun.Server<unknown>) {
  const ip = server.requestIP(request)?.address;
  let email = '';
  try {
    const body = await request.clone().json() as {email?: unknown};
    if (typeof body?.email === 'string') email = body.email.trim().toLowerCase().slice(0, 200);
  } catch {
    // Better Auth rejects a malformed body; the attempt is still audited.
  }

  const response = await authRequest(request, server);
  if (auth) {
    try {
      await logAudit({
        actor: email || 'necunoscut',
        action: response.ok ? 'admin.signin' : 'admin.signin_failed',
        objectType: 'admin_session',
        objectId: email || 'necunoscut',
        ipHash: hashIp(ip),
        detail: {status: response.status},
      });
    } catch (error) {
      console.warn('audit_log write failed for a sign-in attempt', error);
    }
  }
  return response;
}

const server = Bun.serve(security.serveOptions({
  hostname,
  development,
  // 16 KB for JSON, raised to fit a 5 MB membership proof upload (EDI-48); the upload
  // handler enforces its own 5 MB limit.
  maxRequestBodySize: 6 * 1024 * 1024,
  error: error => handleServerError(error),
  routes: {
    '/': index,
    [radioPath]: index,
    [membersPath]: index,
    [adminPath]: index,
    [`${adminPath}/*`]: index,
    [proxyConfirmPath]: index,
    [publicGalleryPath]: index,
    [signInPath]: index,
    [workspacePath]: index,
    ...publicRoutes,
    '/api/health': {GET: () => Response.json({status: 'ok', database: database.driver, demo: demoStatus()})},
    ...memberApiRoutes,
    ...memberMembershipProofRoutes,
    ...createDemoRoutes(isLocalDemo(hostname, development), royaltyDemo || isDemoMode(),
      royaltyDemo && royaltyAvailable(database) ? database : undefined),
    ...createProposerRoutes((memberId, value, societyId) => originIssueType(database, memberId, value, societyId)),
    ...createRoyaltyRoutes({
      db: database,
      demo: royaltyDemo,
      development,
      memberFor: getRequestMember,
      fixesFor: async types => {
        if (royaltyDemo && types.includes('unallocated_foreign')) await seedRoyaltyCivicDemo(database);
        return proposalsForIssueType(database, types);
      },
      societyName: async id => (await database.query<{name: string}>('SELECT name FROM public.society WHERE id = $1', [id]))[0]?.name ?? id,
    }),
    ...proxyPdfRoutes,
    ...proxyDeliveryRoutes,
    ...esignApiRoutes,
    ...publicApiRoutes,
    ...createRadioApiRoutes(),
    ...reportApiRoutes,
    ...askApiRoutes,
    ...earningsApiRoutes,
    ...engineDemoApiRoutes,
    ...pushApiRoutes,
    ...emailApiRoutes,
    ...submissionPackApiRoutes,
    ...createAdminRoutes(auth, {enforceTwoFactor: !isLocalDemo(hostname, development)}),
    '/api/gallery': {GET: () => Response.json(gallery)},
    '/api/workspace/gallery': {
      GET: async request => {
        const session = await auth?.api.getSession({headers: request.headers});
        return session
          ? Response.json(gallery, {headers: noCache})
          : new Response(null, {status: 401, headers: noCache});
      },
    },
    '/api/auth/get-session': {GET: authRequest},
    '/api/auth/sign-in/email': {POST: signInRequest},
    '/api/auth/sign-out': {POST: authRequest},
    ...createAuthTwoFactorRoutes(auth),
    ...assetRoutes,
    ...productRoutes,
    ...quorumRoutes,
  },
  async fetch(request, server) {
    const {pathname} = new URL(request.url);
    if (
      (request.method === 'GET' || request.method === 'HEAD') &&
      pathname.startsWith(`${membersPath}/`)
    ) {
      const entry = await fetch(new URL('/', server.url), {method: request.method});
      let html = await entry.text();
      const meta = await shareMetaForPath(database, pathname, server.url);
      if (meta) html = injectShareMeta(html, meta);
      return new Response(html, {
        headers: {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache'},
      });
    }

    if (
      (request.method === 'GET' || request.method === 'HEAD') &&
      (pathname.startsWith(productDetailPrefix) || pathname.startsWith(`${workspacePath}${productDetailPrefix}`))
    ) {
      // Reuse Bun's processed HTML entry while keeping the missing photo's status.
      const entry = await fetch(new URL('/', server.url), {method: request.method});
      return new Response(entry.body, {
        status: 404,
        headers: {...noCache, 'Content-Type': 'text/html; charset=utf-8'},
      });
    }

    return new Response('Not found', {status: 404});
  },
}, [index]));

console.log(`Quorum is listening on ${server.url}`);
