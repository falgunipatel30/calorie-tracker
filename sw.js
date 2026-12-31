// Keeps the app working offline. The build stamps VERSION, so each release replaces the old files.
const VERSION = 'calories-7df43fe3dd', FILES = ['./', 'index.html', 'standalone.js', 'firebase-config.js', 'firebase.js', 'outfit.woff2', 'manifest.webmanifest', 'privacy.html', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('calories-') && x !== VERSION).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), fixed = /\/(firebase\.js|outfit\.woff2)$/.test(u.pathname); // only change with VERSION
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const save = r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(VERSION).then(k => k.put(e.request, c))) } return r };
  // Own files: newest when online, saved copy when not. Large fixed files: saved copy first.
  e.respondWith(fixed ? caches.match(e.request).then(m => m || fetch(e.request).then(save)) : fetch(e.request).then(save).catch(() => caches.match(e.request, { ignoreSearch: true }).then(m => m || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
