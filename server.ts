import './sentry/backend';
import {authIPHeader, createAuth} from './auth-server';
import {galleryAssets} from './gallery-data';
import {productDetailPath, productDetailPrefix, publicGalleryPath, signInPath, workspacePath} from './gallery-navigation';
import index from './index.html';
import {adminPath, membersPath, quorumWorkspaces} from './src/app/quorum/navigation';
import {createAdminRoutes} from './src/server/admin-api';
import {askApiRoutes} from './src/server/ask-api';
import {hashIp, logAudit} from './src/server/audit';
import {demoStatus} from './src/server/demo-mode';
import {ensureDatabase} from './src/server/db';
import {earningsApiRoutes} from './src/server/earnings-api';
import {memberApiRoutes} from './src/server/member-api';
import {proposerApiRoutes} from './src/server/proposer-api';
import {publicApiRoutes} from './src/server/public-api';

const hostname = Bun.env.HOST ?? '127.0.0.1';
const development = Bun.env.NODE_ENV === 'development';
const database = await ensureDatabase();
const auth = await createAuth(hostname, development);
const noCache = {'Cache-Control': 'no-store'};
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
};

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

async function shareMeta(pathname: string, baseUrl: URL) {
  const proposal = pathname.match(/^\/members\/proposals\/([^/]+)$/);
  if (proposal) {
    const rows = await database.query<{title: string; summary: string; society: string}>(`
      SELECT p.title, p.summary, s.name AS society
      FROM proposal p JOIN society s ON s.id = p.society_id
      WHERE p.id = $1 AND p.status IN ('open', 'closed') LIMIT 1
    `, [decodeURIComponent(proposal[1])]);
    const row = rows[0];
    if (!row) return null;
    return {
      title: row.title,
      description: `${row.society} · ${row.summary}`,
      image: new URL('/icons/icon-512.png', baseUrl).href,
    };
  }

  const assembly = pathname.match(/^\/members\/assemblies\/([^/]+)$/);
  if (assembly) {
    const rows = await database.query<{title: string; place: string; date: string; society: string}>(`
      SELECT a.title, a.place, a.date, s.name AS society
      FROM assembly a JOIN society s ON s.id = a.society_id
      WHERE a.id = $1 LIMIT 1
    `, [decodeURIComponent(assembly[1])]);
    const row = rows[0];
    if (!row) return null;
    const date = new Intl.DateTimeFormat('ro-RO', {
      day: 'numeric', month: 'long', year: 'numeric',
    }).format(new Date(row.date));
    return {
      title: row.title,
      description: `${row.society} · ${date} · ${row.place}`,
      image: new URL('/icons/icon-512.png', baseUrl).href,
    };
  }

  return null;
}

function injectShareMeta(html: string, meta: {title: string; description: string; image: string}) {
  const title = escapeHtml(meta.title);
  const description = escapeHtml(meta.description);
  return html
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${title} · Quorum</title>`)
    .replace(
      /<meta\s+property="og:title"[^>]*>/i,
      `<meta property="og:title" content="${title}" />`,
    )
    .replace(
      /<meta\s+property="og:description"[^>]*>/i,
      `<meta property="og:description" content="${description}" />`,
    )
    .replace(
      /<meta\s+name="description"[^>]*>/i,
      `<meta name="description" content="${description}" />`,
    )
    .replace(
      /<meta\s+property="og:image"[^>]*>/i,
      `<meta property="og:image" content="${escapeHtml(meta.image)}" />`,
    );
}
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

const server = Bun.serve({
  hostname,
  development,
  maxRequestBodySize: 16 * 1024,
  routes: {
    '/': index,
    [membersPath]: index,
    [adminPath]: index,
    [`${adminPath}/*`]: index,
    [publicGalleryPath]: index,
    [signInPath]: index,
    [workspacePath]: index,
    ...publicRoutes,
    '/api/health': {GET: () => Response.json({status: 'ok', database: database.driver, demo: demoStatus()})},
    ...memberApiRoutes,
    ...proposerApiRoutes,
    ...publicApiRoutes,
    ...askApiRoutes,
    ...earningsApiRoutes,
    ...createAdminRoutes(auth),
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
      const meta = await shareMeta(pathname, server.url);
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
});

console.log(`Quorum is listening on ${server.url}`);
