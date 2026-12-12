const headLinks = [
  {rel: 'manifest', href: '/manifest.webmanifest'},
  {rel: 'icon', type: 'image/svg+xml', href: '/icons/icon.svg?v=2'},
  {rel: 'apple-touch-icon', href: '/icons/apple-touch-icon.png'},
];

export function installPwaHead() {
  for (const attributes of headLinks) {
    if (document.head.querySelector(`link[rel="${attributes.rel}"]`)) continue;
    const link = document.createElement('link');
    for (const [name, value] of Object.entries(attributes)) link.setAttribute(name, value);
    document.head.append(link);
  }
}

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  const explicitlyEnabled = new URLSearchParams(location.search).has('sw');
  if (local && !explicitlyEnabled) return;

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // The app still works without installability or offline support.
    });
  });
}
