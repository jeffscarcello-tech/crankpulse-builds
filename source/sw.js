// CrankPulse service worker, build __BUILD__
const CACHE = 'crankpulse-__BUILD__';
const CORE = ['/', '/manifest.webmanifest?v=__BUILD__', '/icon.svg?v=__BUILD__', '/icon-192.png?v=__BUILD__', '/apple-touch-icon.png?v=__BUILD__', '/leaflet.js?v=__BUILD__', '/leaflet.css?v=__BUILD__'];
/* the map code (1.6 MB) is kept in its own cache by its version, so it is fetched once, not with every app update, and the
   saved maps work with no signal even before a map was opened since the update */
const MLV = '6.23.1', LIB = 'cp-lib-' + MLV, LIBF = ['/maplibre-gl.mjs', '/maplibre-gl-worker.mjs', '/maplibre-gl.css', '/leaflet-maplibre-gl.js'].map(f => f + '?v=' + MLV);
const libFill = () => caches.open(LIB).then(c => c.match(LIBF[0]).then(h => h || c.addAll(LIBF))).catch(() => {});
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(libFill).then(() => self.skipWaiting())); });
/* on activate: drop old caches and refill this build's copy (Update now may have cleared it mid-install) */
const MAPS = 'cp-maps';   // maps saved for riding with no signal: kept across app updates
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== MAPS && k !== LIB).map(k => caches.delete(k)))).then(() => caches.open(CACHE)).then(c => c.keys().then(k => k.length ? 0 : c.addAll(CORE))).then(() => self.clients.claim())); });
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
/* OpenFreeMap: a saved map square is used first (also with signal: saved squares are the same map), found by zoom/x/y so a newer
   map version still finds it; the style, fonts and symbols come from the network when it answers within 4 s, else the saved copy */
const TILE = /^\/planet\/[^/]+\/(\d+)\/(\d+)\/(\d+)\.pbf$/;
const tileKey = (z, x, y) => 'https://cp-tiles.invalid/t/' + z + '/' + x + '/' + y;
function mapFetch(e, u) {
  const t = TILE.exec(u.pathname);
  if (t) return caches.open(MAPS).then(c => c.match(tileKey(t[1], t[2], t[3])).then(hit => hit || fetch(e.request)));
  return caches.open(MAPS).then(c => {
    const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request.url, r.clone()); return r; });
    const late = new Promise(ok => setTimeout(ok, 4000));
    return Promise.race([net.catch(() => null), late]).then(r => r || c.match(e.request.url).then(hit => hit || net));
  });
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method === 'GET' && u.hostname === 'tiles.openfreemap.org') { e.respondWith(mapFetch(e, u)); return; }
  if (e.request.method === 'GET' && u.origin === location.origin && LIBF.indexOf(u.pathname + u.search) >= 0) { e.respondWith(caches.open(LIB).then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })))); return; }
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/') || u.pathname.startsWith('/admin') || u.pathname.startsWith('/strava/')) return;
  /* /index.html is never answered from the saved copy: iOS reads the status bar setting from the page when the icon is added, so
     there has to be an address that always shows the newest page */
  if (u.pathname === '/index.html') return;
  /* serve this build's cached copy so the app opens with no signal; new builds arrive through the update check */
  const key = e.request.mode === 'navigate' ? '/' : e.request;
  e.respondWith(caches.open(CACHE).then(c => c.match(key).then(hit => hit || fetch(e.request).then(r => { if (r.ok && e.request.mode !== 'navigate') c.put(e.request, r.clone()); return r; }))));
});
