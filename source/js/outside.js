/* CrankPulse outside: the weather and the stops along the way.
   - Weather (Open-Meteo, free, through the CrankPulse server): on the Ride tab before you go (now, wind, rain in the next hours),
     a rain warning during the ride, and two ride fields: Wind (head, tail or cross wind for the way you are going) and
     Air temperature. It is checked again every 20 minutes while you ride.
   - Stops (OpenStreetMap, through the CrankPulse server): toilets, water, playgrounds, ice cream, cafés, bike shops and repair
     stands within 150 m of a route, on the route page and the ride map, and the Next stop field. Riding free, the stops
     around you are shown on the ride map. Choose which kinds in the route page. */
(function (root) {
  const CP = root.CP = root.CP || {};
  const U = CP.u, A = () => CP.app, S = () => CP.ride.cfg();
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const now = () => (root.__cpNow ? root.__cpNow() : Date.now());
  const KINDS = [['toilet', 'Toilets', '🚻'], ['water', 'Drinking water', '💧'], ['play', 'Playgrounds', '🛝'], ['ice', 'Ice cream', '🍦'], ['cafe', 'Cafés', '☕'], ['shop', 'Bike shops', '🔧'], ['fix', 'Repair stands', '🛠']];
  const KIND = {}; KINDS.forEach(k => KIND[k[0]] = k);
  const W = { data: null, at: 0, lat: null, lon: null, busy: null, rain: false, err: 0 };
  const P = { cache: {}, ride: null, rideAt: null, map: null };
  const near = (a, b, c, d) => CP.geo.dist(a, b, c, d);
  const call = p => CP.sync.call(p, {}, CP.riders.accountFor(CP.riders.cur()).tok);

  /* ---------- weather ---------- */
  const ICON = c => (c == null ? '🌡' : c === 0 ? '☀️' : c <= 2 ? '🌤' : c === 3 ? '☁️' : c <= 48 ? '🌫' : c <= 57 ? '🌦' : c <= 67 ? '🌧' : c <= 77 ? '🌨' : c <= 82 ? '🌧' : c <= 86 ? '🌨' : '⛈');
  const CMP = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
  const from = deg => CMP[Math.round(((deg % 360) + 360) % 360 / 45) % 8];
  function weather(lat, lon, force) {
    if (lat == null) return Promise.resolve(null);
    if (!force && W.data && now() - W.at < 20 * 60000 && near(lat, lon, W.lat, W.lon) < 5000) return Promise.resolve(W.data);
    if (W.busy) return W.busy;
    return (W.busy = call('/api/weather?lat=' + lat.toFixed(3) + '&lon=' + lon.toFixed(3)).then(j => {
      W.busy = null; if (!j || !j.now) { W.err = now(); return W.data; }
      W.data = j; W.at = now(); W.lat = lat; W.lon = lon; return j;
    }).catch(() => { W.busy = null; W.err = now(); return W.data; }));
  }
  /* rain in the next hours: the first hour with a 60% chance or 0.5 mm */
  function rainAt(j, within) { const t0 = now(); return (j.hours || []).find(h => h.t + 3600000 > t0 && h.t < t0 + within && (h.pop >= 60 || h.rain >= 0.5)) || null; }
  function summary(j) {
    const n = j.now, r = rainAt(j, 6 * 3600000);
    return { icon: ICON(n.code), line: Math.round(n.temp) + '° · wind ' + Math.round(n.wind) + ' km/h from the ' + from(n.dir), rain: r ? 'Rain likely ' + (r.t <= now() ? 'now' : 'at ' + U.clock(r.t)) + (r.pop != null ? ' (' + r.pop + '%)' : '') : 'No rain expected for 6 hours' };
  }
  function idleItem() { return '<div id="wxIdle"></div>'; }
  function bindIdle() {
    const f = CP.ride.state().rec && CP.ride.state().rec.lastFix; if (!f || !A().st().token) return;
    weather(f.lat, f.lon).then(j => { const el = $('#wxIdle'); if (!el) return; if (!j || !j.now) { delete el.dataset.ask; return; } const s = summary(j);
      el.innerHTML = '<button class="item" id="wxGo"><span class="l"><b>' + s.icon + ' ' + U.esc(s.line) + '</b><small>' + U.esc(s.rain) + '</small></span><span class="r">›</span></button>';
      $('#wxGo').onclick = sheet; });
  }
  function sheet() {
    const j = W.data; if (!j) return;
    const t0 = now(), hrs = (j.hours || []).filter(h => h.t + 3600000 > t0).slice(0, 10);
    A().sheet('<h3>Weather here</h3><p>' + U.esc(summary(j).line) + (j.now.gust ? ', gusts ' + Math.round(j.now.gust) + ' km/h' : '') + '</p><div class="list wxl">' +
      hrs.map(h => '<div class="item"><span class="l"><b>' + U.clock(h.t) + '</b></span><span class="wxi">' + ICON(h.code) + '</span><span class="wxt">' + Math.round(h.temp) + '°</span><span class="wxr">' + (h.pop != null ? h.pop + '%' : '') + '</span><span class="wxw">' + Math.round(h.wind) + ' km/h ' + from(h.dir).replace(/(north|south|east|west)/g, m => m[0].toUpperCase()).replace(/-/g, '') + '</span></div>').join('') +
      '</div><p class="dim" style="font-size:12px">Weather data by Open-Meteo.com (CC BY 4.0). % is the chance of rain.</p><button class="btn pri" id="wxOk">Done</button>');
    $('#wxOk').onclick = A().closeSheet;
  }
  /* which way am I going (degrees), from the last ~60 m */
  function course(rec) {
    const p = rec.points; if (p.length < 2) return null; const l = p[p.length - 1];
    for (let i = p.length - 2; i >= 0 && i >= p.length - 60; i--) if (l.d - p[i].d >= 40) { const y = Math.sin((l.lon - p[i].lon) * Math.PI / 180) * Math.cos(l.lat * Math.PI / 180), x = Math.cos(p[i].lat * Math.PI / 180) * Math.sin(l.lat * Math.PI / 180) - Math.sin(p[i].lat * Math.PI / 180) * Math.cos(l.lat * Math.PI / 180) * Math.cos((l.lon - p[i].lon) * Math.PI / 180); return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360; }
    return null;
  }
  /* the wind for the way you are going: head (+) or tail (-), and cross */
  function wind(rec) {
    const j = W.data; if (!j || !j.now || !rec) return null; const c = course(rec); if (c == null) return { kind: 'calm', v: j.now.wind };
    const a = (j.now.dir - c) * Math.PI / 180, head = j.now.wind * Math.cos(a), cross = Math.abs(j.now.wind * Math.sin(a));
    if (j.now.wind < 4) return { kind: 'calm', v: j.now.wind };
    return Math.abs(head) >= cross ? { kind: head > 0 ? 'head' : 'tail', v: Math.abs(head) } : { kind: 'cross', v: cross };
  }
  const windText = rec => { const w = wind(rec); if (!w) return U.NA; return (w.kind === 'head' ? 'Head ' : w.kind === 'tail' ? 'Tail ' : w.kind === 'cross' ? 'Cross ' : 'Calm ') + Math.round(w.v); };
  const airText = () => { const j = W.data; return j && j.now ? String(Math.round(j.now.temp)) : U.NA; };

  /* ---------- stops ---------- */
  function bboxOf(pts, m) { let s = 90, w = 180, n = -90, e = -180; pts.forEach(p => { s = Math.min(s, p[0]); n = Math.max(n, p[0]); w = Math.min(w, p[1]); e = Math.max(e, p[1]); }); return [s - m, w - m, n + m, e + m].map(x => Math.round(x * 1000) / 1000); }
  function stopsIn(b) {
    const key = b.join(','); if (P.cache[key]) return P.cache[key];
    if (b[2] - b[0] > 0.6 || b[3] - b[1] > 0.6) return Promise.resolve({ stops: [], big: true });
    return (P.cache[key] = call('/api/stops?b=' + key).then(j => { if (!j || !j.stops) { delete P.cache[key]; return { stops: [], err: true }; } return j; }).catch(() => { delete P.cache[key]; return { stops: [], err: true }; }));
  }
  const kinds = () => { const s = S(); if (!Array.isArray(s.stopKinds)) s.stopKinds = KINDS.map(k => k[0]); return s.stopKinds; };
  /* the stops within 150 m of the route, with how far along it they are */
  function along(r, list) {
    const out = [], P2 = r.pts, d = r.d || [];
    list.forEach(s => { let best = 1e9, bi = 0; for (let i = 0; i < P2.length; i += 2) { const x = near(s.lat, s.lon, P2[i][0], P2[i][1]); if (x < best) { best = x; bi = i; } } if (best <= 150) out.push(Object.assign({ x: d[bi] != null ? d[bi] : 0, off: Math.round(best) }, s)); });
    return out.sort((a, b) => a.x - b.x);
  }
  function routeStops(r) { if (!r || !r.pts || r.pts.length < 2) return Promise.resolve({ list: [] }); return stopsIn(bboxOf(r.pts, 0.003)).then(j => ({ list: along(r, j.stops || []), big: j.big, err: j.err })); }
  const marks = list => list.filter(s => kinds().indexOf(s.k) >= 0).map(s => ({ lat: s.lat, lon: s.lon, cls: 'mstop', html: (KIND[s.k] || KIND.toilet)[2], size: [26, 26], title: (KIND[s.k] || KIND.toilet)[1] + (s.n ? ': ' + s.n : '') }));
  /* on the route page: counts by kind, the kinds to show, markers on its map */
  function routeLine(r, el, map) {
    const e = typeof el === 'string' ? $(el) : el; if (!e) return;
    e.innerHTML = '<p class="dim">Looking for stops along the route…</p>';
    routeStops(r).then(o => {
      if (!e.isConnected) return; const on = kinds();
      if (o.big) { e.innerHTML = '<p class="dim">This route is too big to look for stops.</p>'; return; }
      if (o.err) { e.innerHTML = '<p class="dim">Stops along the route need a connection.</p>'; return; }
      const n = {}; o.list.forEach(s => { n[s.k] = (n[s.k] || 0) + 1; });
      e.innerHTML = '<p class="dim">Stops along the route (within 150 m)</p><div class="tx stk">' + KINDS.map(k => '<button data-sk="' + k[0] + '" aria-pressed="' + (on.indexOf(k[0]) >= 0) + '">' + k[2] + ' ' + k[1] + ' ' + (n[k[0]] || 0) + '</button>').join('') + '</div>' +
        (o.list.length ? '' : '<p class="dim" style="font-size:13px">No stops found near this route.</p>') + '<p class="dim" style="font-size:12px">Stops © OpenStreetMap contributors. Check opening times.</p>';
      $$('[data-sk]', e).forEach(b => { b.onclick = () => { const a = kinds(), k = b.dataset.sk, i = a.indexOf(k); if (i >= 0) a.splice(i, 1); else a.push(k); A().save(); b.setAttribute('aria-pressed', i < 0); if (map) map.setMarks('stops', marks(o.list)); }; });
      if (map) map.setMarks('stops', marks(o.list));
    });
  }

  /* ---------- the ride ---------- */
  function begin() {
    W.rain = false; P.ride = null; P.rideAt = null;
    const G = CP.guide && CP.guide.state(), r = G && G.r && !G.temp ? G.r : null;
    if (r) routeStops(r).then(o => { P.ride = o.list; paintMap(); });
  }
  function onMap(m) { P.map = m; paintMap(); }
  function offMap(m) { if (P.map === m) P.map = null; }
  function paintMap() { if (P.map && P.ride) P.map.setMarks('stops', marks(P.ride)); }
  function tick(v, t) {
    const R = CP.ride.state(), f = R.rec && R.rec.lastFix; if (!f) return;
    /* weather every 20 minutes, and a rain warning in the next 45 minutes */
    if (navigator.onLine !== false && (!W.data || now() - W.at > 20 * 60000) && now() - W.err > 120000 && !W.busy) weather(f.lat, f.lon, true);
    if (W.data && !W.rain && v.status === 'recording') { const r = rainAt(W.data, 45 * 60000); if (r) { W.rain = true; const mins = Math.max(0, Math.round((r.t - now()) / 60000)); const m = mins < 10 ? 'soon' : 'in about ' + (Math.round(mins / 5) * 5) + ' min'; CP.ride.alert('🌧 Rain likely ' + m + (r.pop != null ? ' (' + r.pop + '%)' : ''), 2); if (CP.guide) CP.guide.speak('Rain is likely ' + (mins < 10 ? 'soon' : 'in about ' + (Math.round(mins / 5) * 5) + ' minutes') + '.', { update: true }); } }
    /* riding free: the stops around you, again every 2 km */
    const G = CP.guide && CP.guide.state();
    if (!(G && G.r && !G.temp) && (!P.rideAt || near(f.lat, f.lon, P.rideAt[0], P.rideAt[1]) > 2000)) { P.rideAt = [f.lat, f.lon]; const b = [f.lat - 0.02, f.lon - 0.03, f.lat + 0.02, f.lon + 0.03].map(x => Math.round(x * 100) / 100); stopsIn(b).then(j => { P.ride = (j.stops || []).map(s => Object.assign({ x: null }, s)); paintMap(); }); }
  }
  /* the Next stop field: the next one ahead on the route */
  function next() {
    const G = CP.guide && CP.guide.state(); if (!P.ride || !G || !G.r || G.temp) return null; const on = kinds();
    return P.ride.find(s => s.x != null && s.x > G.x + 20 && on.indexOf(s.k) >= 0) || null;
  }
  const nextText = () => { const s = next(), G = CP.guide && CP.guide.state(); return s ? (KIND[s.k] || KIND.toilet)[2] + ' ' + U.dist(s.x - G.x) : U.NA; };

  CP.outside = { ICON, from, weather, summary, rainAt, wind, windText, airText, course, idleItem, bindIdle, sheet, routeStops, routeLine, along, stopsIn, begin, tick, onMap, offMap, next, nextText, KINDS, state: () => ({ W, P }) };
})(typeof window !== 'undefined' ? window : globalThis);
