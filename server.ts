import './sentry/backend';
import {createGalleryAuth} from './gallery-auth';
import {galleryAssets} from './gallery-data';
import {productDetailPath, productDetailPrefix, publicGalleryPath, signInPath, workspacePath} from './gallery-navigation';
import index from './index.html';
import {quorumWorkspaces} from './src/app/quorum/navigation';

const hostname = Bun.env.HOST ?? '127.0.0.1';
const development = Bun.env.NODE_ENV === 'development';
const auth = createGalleryAuth(hostname, development);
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

const server = Bun.serve({
  hostname,
  development,
  maxRequestBodySize: 16 * 1024,
  routes: {
    '/': index,
    [publicGalleryPath]: index,
    [signInPath]: index,
    [workspacePath]: index,
    '/api/health': {GET: () => Response.json({status: 'ok'})},
    '/api/gallery': {GET: () => Response.json(gallery)},
    '/api/workspace/gallery': {
      GET: request => auth.hasSession(request)
        ? Response.json(gallery, {headers: noCache})
        : new Response(null, {status: 401, headers: noCache}),
    },
    '/api/auth/session': {
      GET: request => new Response(null, {
        status: auth.hasSession(request) ? 204 : 401,
        headers: noCache,
      }),
    },
    '/api/auth/login': {
      POST: (request, server) =>
        auth.signIn(request, server.requestIP(request)?.address ?? 'unknown'),
    },
    '/api/auth/logout': {POST: auth.signOut},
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
