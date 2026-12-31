// Keeps the app working offline. The build stamps VERSION, so each release replaces the old files.
const VERSION = 'calories-0580c0c461', FILES = ['./', 'index.html', 'standalone.js', 'manifest.webmanifest', 'privacy.html', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('calories-') && x !== VERSION).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), font = /^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (e.request.method !== 'GET' || (u.origin !== location.origin && !font)) return;
  const save = r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(VERSION).then(k => k.put(e.request, c))) } return r };
  // Own files: newest when online, saved copy when not. Fonts: saved copy first.
  e.respondWith(font ? caches.match(e.request).then(m => m || fetch(e.request).then(save)) : fetch(e.request).then(save).catch(() => caches.match(e.request, { ignoreSearch: true }).then(m => m || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
