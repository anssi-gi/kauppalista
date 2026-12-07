// Välimuisti: sovelluksen runko toimii myös ilman verkkoa. Versio vaihtuu joka julkaisussa.
const BUILD = '__BUILD__';
const CACHE = 'kauppalista-' + BUILD;
const V = '?v=' + BUILD;
const SHELL = ['/index.html', '/styles.css' + V, '/theme.js' + V, '/icons.js' + V, '/shared.js' + V, '/core.js' + V, '/list.js' + V, '/week.js' + V,
  '/recipes.js' + V, '/home.js' + V, '/settings.js' + V, '/app.js' + V, '/manifest.webmanifest', '/icon.svg', '/icon-180.png',
  '/fonts/finlandica-latin-wght-normal.woff2'];

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/') || u.pathname === '/healthz') return;
  if (e.request.mode === 'navigate') {
    // Sivu aina verkosta (uusin versio); ilman verkkoa välimuistista
    e.respondWith(fetch(e.request).catch(() => caches.match('/index.html')));
    return;
  }
  // Versioidut tiedostot ja fontit: välimuisti ensin
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  })));
});
