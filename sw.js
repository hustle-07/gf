const CACHE_NAME = 'sherlock-studio-v2.2';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon.svg',
  './css/styles.css',
  './js/app.js',
  './js/cropper.js',
  './js/face-ai.js',
  './js/samples.js',
  './js/similarity.js',
  './js/social-parser.js',
  './js/storage.js',
  './assets/query-portrait.jpg',
  './assets/sample-cafe.jpg',
  './assets/sample-gallery.jpg',
  './assets/sample-studio.jpg',
  './assets/sample-brick.jpg',
  './assets/sample-coastal.jpg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Only cache same-origin shell & bundled assets; leave CDN/external links untouched
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(req).then((cached) => {
      const fetchPromise = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return res;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
