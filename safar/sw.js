/* Safar service worker: offline app shell + map tile cache */
const V = 'safar-v1.4.1';
const SHELL = ['./', 'index.html', 'css/app.css', 'manifest.webmanifest', 'vendor/leaflet/leaflet.css', 'vendor/leaflet/leaflet.js', 'vendor/mqtt.min.js', 'vendor/qrcode.js',
  'js/data.js', 'js/util.js', 'js/store.js', 'js/db.js', 'js/sync.js', 'js/maps.js', 'js/forms.js', 'js/money.js', 'js/group.js', 'js/viewer.js', 'js/vault.js', 'js/memories.js', 'js/tools.js', 'js/i18n.js', 'js/native.js', 'js/app.js',
  'vendor/xlsx.mini.min.js', 'vendor/pdfjs/pdf.min.js', 'vendor/pdfjs/pdf.worker.min.js', 'vendor/mammoth.browser.min.js', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V && k !== 'safar-tiles').map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (/tile\.openstreetmap\.org|arcgisonline\.com/.test(u.host)) {
    e.respondWith(caches.open('safar-tiles').then(async (c) => { const hit = await c.match(e.request); if (hit) return hit;
      try { const r = await fetch(e.request); if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; } catch (x) { return hit || Response.error(); } }));
    return;
  }
  if (u.origin === location.origin) {
    e.respondWith(fetch(e.request).then((r) => { const cp = r.clone(); caches.open(V).then((c) => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request).then((h) => h || caches.match('index.html'))));
  }
});
