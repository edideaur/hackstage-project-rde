const VERSION = 'quorum-v2';
const SHELL_CACHE = `${VERSION}-shell`;
const PAGE_CACHE = `${VERSION}-pages`;
const ASSET_CACHE = `${VERSION}-assets`;
// The demo walks through the assembly list and the UPFR agenda, so both are
// precached with the shell. API responses stay live/local and are never cached.
const SHELL = [
  '/members',
  '/members/assemblies',
  '/members/assemblies/upfr-aga-2026',
  '/manifest.webmanifest',
  '/icons/icon.svg',
  '/icons/icon-192.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(cache => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => !key.startsWith(VERSION)).map(key => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(PAGE_CACHE).then(cache => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => {
          return (await caches.match(request)) ||
            (await caches.match('/members')) ||
            new Response(offlinePage(), {headers: {'Content-Type': 'text/html; charset=utf-8'}});
        }),
    );
    return;
  }

  const isStatic = ['script', 'style', 'image', 'font', 'manifest'].includes(request.destination) ||
    url.pathname.endsWith('.webmanifest') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.png');

  if (isStatic) {
    event.respondWith(
      caches.match(request).then(cached => {
        if (cached) return cached;
        return fetch(request).then(response => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(ASSET_CACHE).then(cache => cache.put(request, copy));
          }
          return response;
        });
      }),
    );
  }
});

function offlinePage() {
  return `<!doctype html>
<html lang="ro">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Offline · Quorum</title>
    <style>
      body{margin:0;min-height:100vh;display:grid;place-items:center;background:#11100e;color:#f4f1ea;font:16px/1.5 system-ui,sans-serif;padding:24px}
      main{max-width:32rem}
      h1{font-size:1.75rem;line-height:1.2;margin:0 0 .75rem}
      p{color:#c9c4b8;margin:0 0 1rem}
      a{color:#e9c46a}
    </style>
  </head>
  <body>
    <main>
      <h1>Ești offline.</h1>
      <p>Pagina asta nu este încă salvată pe telefon. Reconnectează-te și încearcă din nou.</p>
      <p><a href="/members">Deschide spațiul artiștilor</a></p>
    </main>
  </body>
</html>`;
}
