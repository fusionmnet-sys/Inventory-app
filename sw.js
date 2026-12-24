// Makes the app work with no signal, and open fast on a weak one.
// The app always runs from one complete saved set of files, so old and new files never mix.
// A new VERSION makes phones fetch a new set. It is set by: npm run stamp
const PREFIX = 'kitchen-stock-';
const VERSION = '13b821c115';
const CACHE = PREFIX + VERSION;
const FILES = [
  './', 'index.html', 'css/styles.css', 'manifest.webmanifest',
  'js/check.js', 'js/app.js', 'js/ui-core.js', 'js/ui-stock.js', 'js/ui-count.js', 'js/ui-shop.js', 'js/ui-recipes.js', 'js/ui-more.js',
  'js/units.js', 'js/cost.js', 'js/store.js', 'js/sample.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith(PREFIX) && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => { if (event.data === 'switch') self.skipWaiting(); });

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.registration.scope)) return;
  if (req.url.startsWith(self.registration.scope + 'v2/')) return; // version 2 looks after itself
  if (req.url.startsWith(self.registration.scope + 'dashboard')) return; // so does the line dashboard, which needs live numbers
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(req.mode === 'navigate' ? './' : req, { ignoreSearch: true });
    return saved || fetch(req);
  })());
});
