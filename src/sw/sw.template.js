/* FORGE Service Worker – vollständiger Offline-Betrieb nach der ersten Installation. */
const VERSION = '__VERSION__';
const CACHE = `forge-${VERSION}`;
const FILES = __FILES__;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))),
  );
  // Erstinstallation sofort aktiv; Updates warten auf Freigabe durch die App (nie während eines Trainings)
  if (!self.registration.active) self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('forge-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    event.respondWith(
      caches.open(CACHE).then(async (c) => (await c.match('./index.html', { ignoreVary: true, ignoreSearch: true })) || (await c.match('./', { ignoreVary: true, ignoreSearch: true })) || fetch(req)),
    );
    return;
  }
  event.respondWith(
    caches.open(CACHE).then(async (c) => {
      const hit = await c.match(req, { ignoreSearch: true, ignoreVary: true });
      if (hit) return hit;
      try {
        return await fetch(req);
      } catch (e) {
        return new Response('', { status: 504, statusText: 'offline' });
      }
    }),
  );
});
