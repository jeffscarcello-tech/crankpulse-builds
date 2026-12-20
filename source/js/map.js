/* CrankPulse map: the built-in map (Leaflet with OpenStreetMap tiles) with a breadcrumb trail and a position dot.
   Without signal the tiles are missing but the trail still draws. (The Google map is added when a Google key is provided.) */
(function (root) {
  const CP = root.CP = root.CP || {};
  let lp = null;
  function leaflet() {
    if (root.L) return Promise.resolve(root.L);
    if (lp) return lp;
    lp = new Promise((ok, bad) => {
      const v = (CP.build || ''), css = document.createElement('link'); css.rel = 'stylesheet'; css.href = '/leaflet.css?v=' + v; document.head.appendChild(css);
      const s = document.createElement('script'); s.src = '/leaflet.js?v=' + v; s.onload = () => ok(root.L); s.onerror = () => { lp = null; bad(new Error('map')); }; document.head.appendChild(s);
    });
    return lp;
  }
  /* opts: { follow: true } keeps the dot centred until the rider drags the map */
  CP.map = {
    create(el, opts) {
      opts = opts || {};
      return leaflet().then(L => {
        if (!el.isConnected) return null;
        el.innerHTML = '';
        const map = L.map(el, { zoomControl: false, attributionControl: true, zoomSnap: 0.5 }).setView([49.9, -97.1], 15);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
        let line = L.polyline([], { color: '#d7ff3a', weight: 5, opacity: 0.95, className: 'cp-trail' }).addTo(map), dot = null, follow = opts.follow !== false, onFree = null, last = null;
        const M = {
          kind: 'leaflet', map,
          setTrack(pts) { line.setLatLngs(pts.filter(p => p.lat != null).map(p => [p.lat, p.lon])); },
          addPoint(lat, lon) { line.addLatLng([lat, lon]); },
          setPos(lat, lon) { last = [lat, lon]; if (!dot) dot = L.circleMarker(last, { radius: 9, color: '#fff', weight: 3, fillColor: '#2f9bff', fillOpacity: 1 }).addTo(map); else dot.setLatLng(last); if (follow) map.setView(last, map.getZoom(), { animate: false }); },
          fit() { const b = line.getBounds(); if (b.isValid()) map.fitBounds(b, { padding: [24, 24], maxZoom: 17 }); },
          recenter() { follow = true; if (last) map.setView(last, Math.max(map.getZoom(), 15), { animate: false }); },
          onFree(cb) { onFree = cb; },
          invalidate() { map.invalidateSize(); },
          destroy() { try { map.remove(); } catch (e) {} }
        };
        map.on('dragstart', () => { if (follow) { follow = false; if (onFree) onFree(); } });
        return M;
      });
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
