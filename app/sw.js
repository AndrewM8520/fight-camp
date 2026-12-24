// Keeps the whole app on the device so it opens without signal. Every file is cached
// together under one version, so old and new files never mix.
// `npm run stamp` rewrites the two lines below; CI fails if they're out of date.
const VERSION = '88f831636af5';
const FILES = ["./","css/base.css","css/components.css","css/screens.css","fonts/kanit-500.woff2","fonts/kanit-600.woff2","icons/apple-touch-icon.png","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable-512.png","icons/icon.svg","js/core/alerts.js","js/core/game.js","js/core/gym.js","js/core/merge.js","js/core/nutrition.js","js/core/plan.js","js/core/recovery.js","js/core/russian.js","js/core/timer.js","js/core/week.js","js/data/ru-alphabet.js","js/data/ru-vocab.js","js/lib/actions.js","js/lib/dates.js","js/lib/dom.js","js/main.js","js/services/auth.js","js/services/claude.js","js/services/photos.js","js/services/push.js","js/services/sound.js","js/services/speech.js","js/services/store.js","js/services/sync.js","js/ui/alerts.js","js/ui/app.js","js/ui/art.js","js/ui/celebrate.js","js/ui/chart.js","js/ui/checkin.js","js/ui/entries.js","js/ui/food.js","js/ui/gym.js","js/ui/log.js","js/ui/more.js","js/ui/notebook.js","js/ui/practice.js","js/ui/progress.js","js/ui/russian.js","js/ui/strength.js","js/ui/timer.js","js/ui/today.js","manifest.webmanifest"];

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

// Alerts. Every push has to show something, or iPhones cancel the subscription.
self.addEventListener('push', event => {
  let alert = {};
  try { alert = event.data.json(); } catch { /* shown as a plain nudge */ }
  event.waitUntil(self.registration.showNotification(alert.title || 'Fight Camp', {
    body: alert.body || '', tag: alert.tag || 'fight-camp', icon: 'icons/icon-192.png', data: { open: alert.open || 'today' },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const { open } = event.notification.data;
  event.waitUntil((async () => {
    const [app] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (!app) return self.clients.openWindow(`./?open=${encodeURIComponent(open)}`);
    app.postMessage({ open });
    return app.focus();
  })());
});
