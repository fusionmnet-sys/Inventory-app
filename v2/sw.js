// Makes the app work with no signal. It always runs from one complete saved set of files.
// A new VERSION makes phones fetch a new set. It is set by: npm run stamp
const PREFIX = 'kitchen2-files-';
const VERSION = '566e4affc8';
const CACHE = PREFIX + VERSION;
const FILES = [
  './', 'index.html', 'css/app.css', 'fonts/manrope.woff2', 'manifest.webmanifest',
  'js/check.js', 'js/app.js', 'js/main.js', 'js/ui.js', 'js/today.js', 'js/stock.js', 'js/orders.js', 'js/menu.js', 'js/more.js', 'js/scan.js', 'js/line.js',
  'js/units.js', 'js/cost.js', 'js/plan.js', 'js/store.js', 'js/sample.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))); });
self.addEventListener('activate', (e) => { e.waitUntil((async () => { for (const n of await caches.keys()) if (n.startsWith(PREFIX) && n !== CACHE) await caches.delete(n); await self.clients.claim(); })()); });
self.addEventListener('message', (e) => { if (e.data === 'switch') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const req = e.request; if (req.method !== 'GET' || !req.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => (await (await caches.open(CACHE)).match(req.mode === 'navigate' ? './' : req, { ignoreSearch: true })) || fetch(req))());
});
