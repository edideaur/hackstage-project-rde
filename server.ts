import './sentry/backend';
import {authIPHeader, createAuth} from './auth-server';
import {galleryAssets} from './gallery-data';
import {productDetailPath, productDetailPrefix, publicGalleryPath, signInPath, workspacePath} from './gallery-navigation';
import index from './index.html';
import {adminPath, membersPath, quorumWorkspaces} from './src/app/quorum/navigation';
import {createAdminRoutes} from './src/server/admin-api';
import {ensureDatabase} from './src/server/db';
import {memberApiRoutes} from './src/server/member-api';

const hostname = Bun.env.HOST ?? '127.0.0.1';
const development = Bun.env.NODE_ENV === 'development';
const database = await ensureDatabase();
const auth = await createAuth(hostname, development);
const noCache = {'Cache-Control': 'no-store'};
const gallery = galleryAssets.map(({file, ...image}) => image);
const assetRoutes = Object.fromEntries(
  galleryAssets.map(({src, file}) => [src, new Response(Bun.file(file))]),
);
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

const server = Bun.serve({
  hostname,
  development,
  maxRequestBodySize: 16 * 1024,
  routes: {
    '/': index,
    [membersPath]: index,
    [`${membersPath}/*`]: index,
    [adminPath]: index,
    [`${adminPath}/*`]: index,
    [publicGalleryPath]: index,
    [signInPath]: index,
    [workspacePath]: index,
    '/api/health': {GET: () => Response.json({status: 'ok', database: database.driver})},
    ...memberApiRoutes,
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
    '/api/auth/sign-in/email': {POST: authRequest},
    '/api/auth/sign-out': {POST: authRequest},
    ...assetRoutes,
    ...productRoutes,
    ...quorumRoutes,
  },
  async fetch(request, server) {
    const {pathname} = new URL(request.url);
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
