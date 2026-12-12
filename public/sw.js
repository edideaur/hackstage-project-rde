const VERSION = 'quorum-v3';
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
  '/icons/icon.svg?v=2',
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

// Web push (EDI-50). Every push must show a notification (iOS and Chrome revoke the
// subscription otherwise), so a malformed payload still produces a generic one.
self.addEventListener('push', event => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === 'string' && data.title ? data.title : 'Quorum';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof data.body === 'string' ? data.body : '',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      lang: 'ro',
      tag: typeof data.tag === 'string' ? data.tag : undefined,
      data: {url: safeMembersPath(data.url)},
    }),
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL(safeMembersPath(event.notification.data && event.notification.data.url), self.location.origin);
  event.waitUntil(
    self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(clients => {
      const open = clients.find(client => new URL(client.url).origin === target.origin);
      if (open && 'navigate' in open) {
        return open.navigate(target.href).then(client => (client || open).focus());
      }
      return self.clients.openWindow(target.href);
    }),
  );
});

// The browser rotated the subscription: register the new one if the member is still signed in.
self.addEventListener('pushsubscriptionchange', event => {
  event.waitUntil(
    fetch('/api/push/public-key')
      .then(response => response.json())
      .then(config => {
        if (!config.enabled) return null;
        return self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: base64UrlToBytes(config.publicKey),
        });
      })
      .then(subscription => {
        if (!subscription) return null;
        return fetch('/api/member/push/subscription', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify(subscription.toJSON()),
        });
      })
      .catch(() => {}),
  );
});

// Notifications may only open pages inside the members area.
function safeMembersPath(value) {
  if (typeof value === 'string' && /^\/members(\/[A-Za-z0-9._~\-/%?=&#]*)?$/.test(value) && !value.includes('//')) {
    return value;
  }
  return '/members';
}

function base64UrlToBytes(value) {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  const raw = atob(padded);
  return Uint8Array.from(raw, char => char.charCodeAt(0));
}
