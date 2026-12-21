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
  /* opts: { follow: true } keeps the dot centred until the rider drags the map; { drag: false } starts with one-finger dragging off,
     so a swipe on the ride screen's map turns the page instead (drag(true) turns it on) */
  CP.map = {
    create(el, opts) {
      opts = opts || {};
      return leaflet().then(L => {
        if (!el.isConnected) return null;
        el.innerHTML = '';
        const map = L.map(el, { zoomControl: false, attributionControl: true, zoomSnap: 0.5, dragging: opts.drag !== false }).setView([49.9, -97.1], 15);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
        let line = L.polyline([], { color: '#d7ff3a', weight: 5, opacity: 0.95, className: 'cp-trail' }).addTo(map), dot = null, follow = opts.follow !== false, onFree = null, last = null, course = null, dead = false; const groups = {};
        const M = {
          kind: 'leaflet', map,
          setTrack(pts) { if (dead) return; line.setLatLngs(pts.filter(p => p.lat != null).map(p => [p.lat, p.lon])); },
          addPoint(lat, lon) { if (dead) return; line.addLatLng([lat, lon]); },
          setPos(lat, lon) { if (dead) return; last = [lat, lon]; if (!dot) dot = L.circleMarker(last, { radius: 9, color: '#fff', weight: 3, fillColor: '#2f9bff', fillOpacity: 1 }).addTo(map); else dot.setLatLng(last); if (follow) map.setView(last, map.getZoom(), { animate: false }); },
          fit() { if (dead) return; const b = line.getBounds(); if (b.isValid()) map.fitBounds(b, { padding: [24, 24], maxZoom: 17, animate: false }); },
          recenter() { if (dead) return; follow = true; if (last) map.setView(last, Math.max(map.getZoom(), 15), { animate: false }); },
          /* the route to follow, drawn under the trail */
          setCourse(pts) { if (dead) return; if (course) { course.remove(); course = null; } if (pts && pts.length > 1) { course = L.polyline(pts.map(p => [p[0], p[1]]), { color: '#c04cff', weight: 7, opacity: 0.75, className: 'cp-course' }).addTo(map); line.bringToFront(); } },
          /* a way back to the route on roads, dashed */
          setDetour(pts) { if (dead) return; if (M._det) { M._det.remove(); M._det = null; } if (pts && pts.length > 1) { M._det = L.polyline(pts.map(p => [p[0], p[1]]), { color: '#ff9f1a', weight: 6, opacity: 0.9, dashArray: '10 8', className: 'cp-detour' }).addTo(map); line.bringToFront(); } },
          fitCourse() { if (dead) return; if (course) { const b = course.getBounds(); if (b.isValid()) map.fitBounds(b, { padding: [24, 24], maxZoom: 16, animate: false }); } },
          fitAll(pts) { if (dead) return; if (pts && pts.length) map.fitBounds(L.latLngBounds(pts.map(p => [p[0], p[1]])), { padding: [30, 30], maxZoom: 16, animate: false }); },
          /* a set of markers by name (teammates, places, route points): [{ lat, lon, html, cls, title, tap }] */
          setMarks(key, list) {
            if (dead) return;
            (groups[key] || []).forEach(m => m.remove()); groups[key] = (list || []).map(o => { const mk = L.marker([o.lat, o.lon], { icon: L.divIcon({ className: 'cpm ' + (o.cls || ''), html: o.html || '', iconSize: o.size || [30, 30] }), title: o.title || '', keyboard: false, zIndexOffset: o.z || 0 }).addTo(map); if (o.tap) mk.on('click', o.tap); return mk; });
          },
          onTap(cb) { map.on('click', e => cb(e.latlng.lat, e.latlng.lng)); },
          center() { const c = map.getCenter(); return [c.lat, c.lng]; },
          view(lat, lon, z) { if (dead) return; map.setView([lat, lon], z || map.getZoom(), { animate: false }); },
          follow(on) { follow = !!on; },
          drag(on) { if (dead) return; if (on) map.dragging.enable(); else map.dragging.disable(); },
          dragging() { return !dead && map.dragging.enabled(); },
          onFree(cb) { onFree = cb; },
          invalidate() { if (dead) return; map.invalidateSize(); },
          destroy() { dead = true; try { map._animatingZoom = false; map.stop(); map.off(); map.remove(); } catch (e) {} }   // a zoom still running when the screen closes must not finish on a removed map
        };
        map.on('dragstart', () => { if (follow) { follow = false; if (onFree) onFree(); } });
        return M;
      });
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
