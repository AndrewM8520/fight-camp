// Keeps the whole app on the device so it opens without signal. Every file is cached
// together under one version, so old and new files never mix.
// `npm run stamp` rewrites the two lines below; CI fails if they're out of date.
const VERSION = '7e939c145980';
const FILES = ["./","css/base.css","css/components.css","css/screens.css","fonts/kanit-500.woff2","fonts/kanit-600.woff2","icons/apple-touch-icon.png","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable-512.png","icons/icon.svg","js/core/game.js","js/core/ics.js","js/core/merge.js","js/core/nutrition.js","js/core/plan.js","js/core/road.js","js/core/russian.js","js/core/week.js","js/data/ru-alphabet.js","js/data/ru-vocab.js","js/lib/actions.js","js/lib/dates.js","js/lib/dom.js","js/main.js","js/services/auth.js","js/services/claude.js","js/services/photos.js","js/services/speech.js","js/services/store.js","js/services/sync.js","js/ui/app.js","js/ui/art.js","js/ui/celebrate.js","js/ui/chart.js","js/ui/log.js","js/ui/more.js","js/ui/progress.js","js/ui/russian.js","js/ui/today.js","manifest.webmanifest"];

const CACHE = 'fight-camp-' + VERSION;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(FILES.map(file => new Request(file, { cache: 'reload' })));
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('fight-camp-') && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => { if (event.data === 'activate') self.skipWaiting(); });

self.addEventListener('fetch', event => {
  const { request } = event;
  // Only the app's own files: sync and Claude always go to the network
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(request.mode === 'navigate' ? './' : request, { ignoreSearch: true });
    return cached || fetch(request);
  })());
});
