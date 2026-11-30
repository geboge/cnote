'use strict';
/* Cnote als installierte Web-App (PC): hält die Programmdateien für den Start ohne Netz bereit.
   Programmdateien kommen bevorzugt frisch aus dem Netz (so wirkt jede neue Fassung sofort) und sonst aus dem Zwischenspeicher.
   Anfragen an andere Server (GitHub, GitLab) werden nicht angefasst. Die Notizen selbst liegen nicht hier, sondern im Speicher des Browsers. */
const V = 'cnote-13';
const CORE = ['./', 'index.html', 'app.css', 'theme.js', 'app.js', 'sync.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png',
  'lib/perfect-freehand.js', 'lib/pdf-lib.min.js', 'lib/fontkit.umd.min.js', 'lib/pdf.min.js', 'lib/pdf.worker.min.js',
  'fonts/cmu-serif-500-roman.woff2', 'fonts/cmu-serif-500-italic.woff2', 'fonts/cmu-serif-700-roman.woff2', 'fonts/cmu-typewriter-text-500-roman.woff2'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== self.location.origin) return;
  const lasting = /\/(lib|fonts)\//.test(u.pathname);           // Bibliotheken und Schriften ändern sich nicht → zuerst aus dem Speicher
  e.respondWith((async () => {
    const c = await caches.open(V);
    if (lasting) { const hit = await c.match(r, { ignoreSearch: true }); if (hit) return hit; }
    try {
      const res = await fetch(r);
      if (res.ok && !u.search) c.put(r, res.clone());
      return res;
    } catch (err) {
      const hit = await c.match(r, { ignoreSearch: true }) || (r.mode === 'navigate' ? await c.match('index.html') : null);
      if (hit) return hit;
      throw err;
    }
  })());
});
