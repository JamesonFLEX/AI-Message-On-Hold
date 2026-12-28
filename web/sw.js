const C = 'aimoh-0.10.0', SHELL = ['./', 'app.js', 'net.js', 'styles.css', 'figtree.woff2', 'legal.html', 'manifest.json', 'icon.svg', 'icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('aimoh') && n !== C).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  // Only the app shell is ever cached. Caller data and recordings never are.
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/api/') || e.request.headers.has('range') || /\.wav$/.test(u.pathname)) return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
self.addEventListener('push', e => { const d = e.data?.json() || {}; e.waitUntil(self.registration.showNotification(d.title || 'Caller waiting', { body: d.body || '', icon: 'icon-192.png', tag: d.tag || 'call', renotify: true, requireInteraction: true, vibrate: [300, 150, 300, 150, 300] })); });
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window' }).then(w => w[0] ? w[0].focus() : self.clients.openWindow('./'))); });
