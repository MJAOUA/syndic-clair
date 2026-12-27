// Réseau d'abord, copie locale sinon : l'appli s'ouvre hors ligne sans jamais rester sur une vieille version.
const CACHE = 'sc-2', FICHIERS = ['./', 'style.css', 'app.js', 'regles.js', 'exemple.js', 'config.js', 'qr.js', 'manifest.webmanifest', 'icone.svg', 'icone-192.png', 'icone-512.png'];
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS))); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(CACHE).then((x) => x.put(e.request, c))); } return r; }).catch(async () => await caches.match(e.request, { ignoreSearch: true }) || Response.error()));
});
