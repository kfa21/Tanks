// TankForge app-shell service worker.
// It caches the static app shell so the page opens offline. It never touches
// localStorage, IndexedDB, saved projects, or cross-origin requests (Supabase,
// GitHub), so normal saves and cloud sync work exactly as before.
const CACHE = 'tankforge-shell-v3';
const SHELL = [
  './',
  './index.html',
  './privacy.html',
  './manifest.webmanifest',
  './assets/styles.css',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/apple-touch-icon.png',
  './src/config.js',
  './src/ai/corpus.js',
  './src/ai/extract.js',
  './src/ai/features.js',
  './src/ai/model.js',
  './src/ai/model.json',
  './src/ai/pdf.js',
  './src/ai/weights.js',
  './src/data/cities.js',
  './src/data/fluids.js',
  './src/data/girders.js',
  './src/data/openings.js',
  './src/data/paintSpecs.js',
  './src/data/standards.js',
  './src/engine/commercial.js',
  './src/engine/core.js',
  './src/engine/docs.js',
  './src/engine/dxf.js',
  './src/engine/excel.js',
  './src/engine/floating.js',
  './src/engine/hydrotest.js',
  './src/engine/index.js',
  './src/engine/inspection.js',
  './src/engine/insulation.js',
  './src/engine/layouts.js',
  './src/engine/materialchecks.js',
  './src/engine/materials.js',
  './src/engine/nozzleSchedule.js',
  './src/engine/openings.js',
  './src/engine/painting.js',
  './src/engine/pressure.js',
  './src/engine/proposal.js',
  './src/engine/quantities.js',
  './src/engine/recommendations.js',
  './src/engine/resources.js',
  './src/engine/roofchecks.js',
  './src/engine/schedule.js',
  './src/engine/seismic.js',
  './src/engine/systems.js',
  './src/engine/welding.js',
  './src/render/attachments.js',
  './src/render/drawings.js',
  './src/render/view3d.js',
  './src/state/farm.js',
  './src/state/store.js',
  './src/ui/admin.js',
  './src/ui/ai.js',
  './src/ui/app.js',
  './src/ui/print.js',
  './src/ui/views.js',
  './src/vendor/xlsx.mjs',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function putCache(request, response) {
  if (response && response.ok) {
    const copy = response.clone();
    caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    // Network first for pages, so a new release is picked up at once. Fall back
    // to the cached page when offline.
    event.respondWith(
      fetch(req)
        .then((res) => putCache(req, res))
        .catch(async () => {
          const cached = (await caches.match(req))
            || (url.pathname.endsWith('/privacy.html') ? await caches.match('./privacy.html') : null)
            || (await caches.match('./index.html'))
            || (await caches.match('./'));
          return cached || new Response('TankForge is offline and this page is not cached.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
        }),
    );
    return;
  }

  // Static files: serve from the app shell cache at once, and refresh the cache
  // in the background so a new release is picked up on the next load.
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) {
        event.waitUntil(fetch(req).then((res) => putCache(req, res)).catch(() => {}));
        return cached;
      }
      return fetch(req).then((res) => putCache(req, res));
    }),
  );
});
