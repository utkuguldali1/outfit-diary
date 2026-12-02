// Offline cache for the app shell. Bump VERSION whenever app files change.
const VERSION = 'v10-photo-fix';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/db.js', 'js/image.js', 'js/ai.js', 'js/local/color.js', 'js/local/tagger.js', 'js/local/style.js', 'js/local/engine.js', 'js/local/pose.js', 'js/local/vision.js', 'js/local/classify.js', 'js/backup.js', 'js/items.js', 'js/garments.js', 'js/ui.js',
  'js/views/wardrobe.js', 'js/views/review.js', 'js/views/item.js', 'js/views/editor.js',
  'js/views/settings.js', 'js/views/soon.js',
  'js/mannequin.js', 'js/profile.js', 'js/views/profile.js', 'js/views/body.js', 'js/views/style.js',
  'js/mock.js', 'js/weather.js', 'js/outfits.js', 'js/stylist.js', 'js/outfit-render.js', 'js/views/today.js',
  'js/log.js', 'js/matcher.js', 'js/camera.js', 'js/views/log.js',
  'js/recap.js', 'js/recap-card.js', 'js/views/recap.js', 'js/demo.js', 'js/repair.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Never cache live weather.
  if (url.hostname.includes('open-meteo')) return;

  if (url.origin === location.origin) {
    // Network first so updates show up, cache when offline.
    e.respondWith(fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(VERSION).then((c) => c.put(req, copy));
      return res;
    }).catch(() => caches.match(req).then((r) => r || caches.match('index.html'))));
    return;
  }
  // CDN files (pose model, fonts): cache first, they are versioned.
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok || res.type === 'opaque') {
      const copy = res.clone();
      caches.open(VERSION).then((c) => c.put(req, copy));
    }
    return res;
  })));
});
