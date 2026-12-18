// Vite supplies the current build's script and stylesheet names.
const scope = self.registration.scope;
const prefix = `ledgerflow:${scope}:`;
const cacheName = prefix + self.ledgerFlowBuild.revision;
const index = new URL('index.html', scope).href;
const files = new Set([
  'index.html', 'manifest.webmanifest', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png',
  ...self.ledgerFlowBuild.assets,
].map((path) => new URL(path, scope).href));

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...files].map((url) => new Request(url, { cache: 'reload', redirect: 'error' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(prefix) && key !== cacheName)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (request.mode === 'navigate') url.search = '';
  const key = url.href === scope ? index : url.href;
  if (!files.has(key)) return;

  event.respondWith((async () => {
    const cached = await caches.match(key, { cacheName }).catch(() => undefined);
    if (key !== index && cached) return cached;
    const response = await fetch(request).catch(() => null);
    return response?.ok ? response : cached || response || Response.error();
  })());
});
