const C = 'kauppalista-v1';
const SHELL = ['/index.html', '/app.js', '/shared.js', '/manifest.webmanifest', '/icon.svg', '/icon-180.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.pathname.startsWith('/api/')) return;
  // Verkko ensin (päivitykset tulevat heti), välimuisti jos ei yhteyttä
  const isPage = e.request.mode === 'navigate';
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok && !isPage) { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); }
    return r;
  }).catch(() => caches.match(isPage ? '/index.html' : e.request)));
});
