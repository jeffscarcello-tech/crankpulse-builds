// CrankPulse service worker, build __BUILD__
const CACHE = 'crankpulse-__BUILD__';
const CORE = ['/', '/manifest.webmanifest?v=__BUILD__', '/icon.svg?v=__BUILD__', '/icon-192.png?v=__BUILD__', '/apple-touch-icon.png?v=__BUILD__', '/leaflet.js?v=__BUILD__', '/leaflet.css?v=__BUILD__'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
/* on activate: drop old caches and refill this build's copy (Update now may have cleared it mid-install) */
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => caches.open(CACHE)).then(c => c.keys().then(k => k.length ? 0 : c.addAll(CORE))).then(() => self.clients.claim())); });
/* family alerts: a crash alert from the server, shown even with the app closed; tapping it opens the map */
self.addEventListener('push', e => {
  let m = {}; try { m = e.data ? e.data.json() : {}; } catch (x) { m = { title: 'CrankPulse alert', body: e.data ? e.data.text() : '' }; }
  const urgent = m.kind === 'crash' || m.kind === 'sos';
  e.waitUntil(self.registration.showNotification(m.title || 'CrankPulse alert', { body: m.body || '', icon: '/icon-192.png?v=__BUILD__', badge: '/icon-192.png?v=__BUILD__', tag: m.tag || 'cp-alert', renotify: true, requireInteraction: urgent, vibrate: urgent ? [500, 200, 500, 200, 500] : [200], data: { url: m.url || '/' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close(); const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => { for (const c of cs) if (c.url === url && 'focus' in c) return c.focus(); return self.clients.openWindow(url); }));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/') || u.pathname.startsWith('/admin') || u.pathname.startsWith('/strava/')) return;
  /* serve this build's cached copy so the app opens with no signal; new builds arrive through the update check */
  const key = e.request.mode === 'navigate' ? '/' : e.request;
  e.respondWith(caches.open(CACHE).then(c => c.match(key).then(hit => hit || fetch(e.request).then(r => { if (r.ok && e.request.mode !== 'navigate') c.put(e.request, r.clone()); return r; }))));
});
