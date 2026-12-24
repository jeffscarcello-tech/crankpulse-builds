/* CrankPulse routes: the saved routes (a GPX, TCX or FIT file from Komoot, Ride with GPS or Strava, a route drawn on the map,
   or a past ride), a preview with the climbs, and the route for the next ride. The routes stay on this phone, and go along in the backup (Settings, Your data). */
(function (root) {
  const CP = root.CP = root.CP || {};
  const U = CP.u, A = () => CP.app, N = () => CP.nav;
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [].slice.call((r || document).querySelectorAll(s));
  const S = () => CP.ride.cfg();
  const MAX = 100;
  const RT = { list: null, cache: {}, open: null, build: null, map: null, host: null, cur: null };
  const km = m => U.dist(m) + ' km';
  /* ---------- road routes: the server asks OpenRouteService (its key stays there); straight lines when that fails ---------- */
  const RD = { ok: null };
  const prof = () => ({ road: 'road', race: 'road', mtb: 'mtb' })[S().profile] || 'bike';
  function roadCall(body) {
    const tok = A().st().token;
    if (!tok || navigator.onLine === false) return Promise.reject(new Error('offline'));
    if (RD.ok === false && !body.force) return Promise.reject(new Error('no_routing'));
    return CP.sync.call('/api/route', { method: 'POST', body: JSON.stringify(Object.assign({ profile: prof(), easy: !!S().easyRoutes }, body)) }, tok).then(j => {
      if (j._status === 200 && j.pts && j.pts.length > 1) { RD.ok = true; return j; }
      if (j.error === 'no_routing') RD.ok = false;
      throw new Error(j.error || 'failed');
    }, () => { throw new Error('offline'); });
  }
  const roadMsg = e => ({ no_routing: 'Road routes are not set up yet, so the line goes straight', no_road: 'No road near that point, so the line goes straight there', slow_down: 'Too many road routes in a short time, so the line goes straight', routing_busy: 'The road map is busy, so the line goes straight', offline: 'No signal, so the line goes straight' })[e && e.message] || 'Could not find a road, so the line goes straight';
  const SRC = { team: 'From your team', file: 'From a file', drawn: 'Drawn on the map', ride: 'From a ride', back: 'Back to start', round: 'Round trip' };

  /* ---------- saved routes ---------- */
  const rec = r => Object.assign(N().pack(r), { len: Math.round(r.len), asc: r.asc, ncl: r.climbs.length, hasEle: r.hasEle, start: r.pts[0].slice(0, 2) });
  function load() { return CP.store.listRoutes().then(a => { RT.list = a; return a; }).catch(() => { RT.list = RT.list || []; return RT.list; }); }
  function save(r) {
    return (RT.list ? Promise.resolve(RT.list) : load()).then(a => {
      if (a.length >= MAX && !a.some(x => x.id === r.id)) throw new Error('full');
      RT.cache[r.id] = r; kept([r.id]); return CP.store.putRoute(rec(r));
    }).then(load).then(() => { A().autoSoon(); }).then(() => r);
  }
  function get(id) {
    if (!id) return Promise.resolve(null);
    if (RT.cache[id]) return Promise.resolve(RT.cache[id]);
    return CP.store.getRoute(id).then(o => { if (!o) return null; const r = N().unpack(o); RT.cache[id] = r; return r; }).catch(() => null);
  }
  /* routes deleted on this phone: the backup drops these, and keeps any other route it has that is not here (another phone's) */
  function kept(ids) { const s = A().st(); if (s.rtGone && s.rtGone.some(x => ids.indexOf(x) >= 0)) { s.rtGone = s.rtGone.filter(x => ids.indexOf(x) < 0); A().save(); } }
  function del(id) { delete RT.cache[id]; const s = A().st(); s.rtGone = (s.rtGone || []).filter(x => x !== id).concat([id]).slice(-300); A().save(); if (S().routeId === id) { S().routeId = ''; A().save(); } return CP.store.deleteRoute(id).then(load); }
  /* ---------- routes in the backup ---------- */
  /* the points as small steps between whole numbers (exact: points have 6 decimals, heights 1), then packed like a ride: about 4 characters a point */
  function squash(o) {
    const steps = (k, m) => { let z = 0; return o.pts.map(q => { const v = Math.round(q[k] * m), d = v - z; z = v; return d; }); }, c = Object.assign({}, o);
    delete c.pts; c.la = steps(0, 1e6); c.lo = steps(1, 1e6); c.el = o.pts.some(q => q[2] == null) ? null : steps(2, 10); return c;
  }
  function unsquash(c) {
    const sum = (a, m) => { let z = 0; return a.map(d => { z += d; return z / m; }); }, la = sum(c.la, 1e6), lo = sum(c.lo, 1e6), el = c.el && sum(c.el, 10), o = Object.assign({}, c);
    delete o.la; delete o.lo; delete o.el; o.pts = la.map((v, i) => [v, lo[i], el ? el[i] : null]);
    if (typeof o.id !== 'string' || !o.id || o.pts.length < 2 || o.pts.some(q => !isFinite(q[0]) || !isFinite(q[1]))) throw new Error('bad route'); return o;
  }
  /* the picked route first, then the newest, as many as fit in room characters; left: the names of those that do not */
  async function toBackup(room, old) {
    const all = await CP.store.listRoutes(), list = [], left = [], cur = S().routeId; all.sort((x, y) => (y.id === cur) - (x.id === cur));
    for (const o of all) { const p = await CP.sync.pack(squash(o)), it = { id: o.id, z: p.z, d: p.d }, n = JSON.stringify(it).length + 1; if (n > room) { left.push(o.name); continue; } room -= n; list.push(it); }
    const gone = A().st().rtGone || []; for (const it of old || []) { if (!it || !it.id || all.some(o => o.id === it.id) || gone.indexOf(it.id) >= 0) continue; const n = JSON.stringify(it).length + 1; if (n <= room) { room -= n; list.push(it); } }
    return { list, left, all: all.length };
  }
  /* put back the routes this phone does not have; one that is already here stays as it is */
  async function fromBackup(list) {
    const have = {}; let bad = 0; (await CP.store.listRoutes()).forEach(o => { have[o.id] = 1; });
    for (const it of list || []) { if (have[it.id]) continue; try { await CP.store.putRoute(unsquash(await CP.sync.unpack(it.d, it.z))); } catch (e) { bad++; } }
    await load(); return { bad };
  }

  /* the route for the next ride (loaded ahead, so starting a ride does not wait) */
  function prep() { const id = S().routeId; if (!id) { RT.cur = null; return Promise.resolve(null); } return get(id).then(r => { RT.cur = r && r.id === S().routeId ? r : null; if (!r) { S().routeId = ''; A().save(); } return RT.cur; }); }
  const chosen = () => (RT.cur && RT.cur.id === S().routeId ? RT.cur : null);
  function choose(r) { S().routeId = r ? r.id : ''; RT.cur = r || null; A().save(); }

  /* a straight line between tapped points, with a point every 20 m so the turns and the off-course check work */
  function densify(pts) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]; out.push([a[0], a[1], null]); const b = pts[i + 1]; if (!b) break;
      const n = Math.floor(CP.geo.dist(a[0], a[1], b[0], b[1]) / 20);
      for (let k = 1; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, null]);
    }
    return out;
  }
  function reverse(r) { return N().make(r.pts.slice().reverse(), { name: (r.name + ' (reversed)').slice(0, 60), src: r.src === 'file' ? 'drawn' : r.src }); }

  /* ---------- the elevation profile, each part coloured by how steep it is ---------- */
  /* x0..x1: the part of the route to draw; at: a marker for where the rider is */
  function profileSvg(r, x0, x1, at) {
    if (!r.hasEle) return '';
    x0 = x0 || 0; x1 = x1 == null ? r.len : x1; if (x1 - x0 < 50) x1 = x0 + 50;
    const span = x1 - x0, step = Math.max(25, span / 160), s = []; for (let x = x0; x <= x1 + 1e-6; x += step) s.push([x, N().eleAt(r, Math.min(x, r.len))]);
    let lo = Infinity, hi = -Infinity; s.forEach(p => { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }); if (hi - lo < 20) { const m = (hi + lo) / 2; lo = m - 10; hi = m + 10; }
    const W = 1000, H = 200, X = x => (x - x0) / span * W, Y = e => H - 8 - (e - lo) / (hi - lo) * (H - 24);
    let g = '';
    for (let i = 1; i < s.length; i++) { const a = s[i - 1], b = s[i], gr = (b[1] - a[1]) / (b[0] - a[0]) * 100; g += '<polygon class="gb' + N().band(gr) + '" points="' + X(a[0]).toFixed(1) + ',' + H + ' ' + X(a[0]).toFixed(1) + ',' + Y(a[1]).toFixed(1) + ' ' + X(b[0]).toFixed(1) + ',' + Y(b[1]).toFixed(1) + ' ' + X(b[0]).toFixed(1) + ',' + H + '"/>'; }
    const line = s.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join('');
    const mk = at != null && at >= x0 && at <= x1 ? '<line class="pfat" x1="' + X(at).toFixed(1) + '" x2="' + X(at).toFixed(1) + '" y1="0" y2="' + H + '"/>' : '';
    return '<svg class="pfs" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="Elevation profile">' + g + '<path class="pfl" d="' + line + '"/>' + mk + '</svg>' +
      '<div class="pfk"><span>' + Math.round(hi) + ' m</span><span>' + Math.round(lo) + ' m</span></div>';
  }
  const legend = () => '<div class="gleg">' + ['0–3', '3–6', '6–9', '9–12', '12+'].map((t, i) => '<span><i class="gk' + i + '"></i>' + t + '%</span>').join('') + '</div>';
  const climbName = (c, i) => 'Climb ' + (i + 1) + (c.cat ? ' · ' + (c.cat === 'HC' ? 'HC' : 'Cat ' + c.cat) : '');
  const climbBar = c => '<div class="cbar">' + c.seg.map(s => '<i class="gk' + s.b + '" style="flex:' + (s.d1 - s.d0).toFixed(0) + '"></i>').join('') + '</div>';
  function climbList(r, from) {
    const cl = (r.climbs || []).map((c, i) => [c, i]).filter(x => from == null || x[0].end > from);
    if (!cl.length) return '<p class="dim">' + (r.hasEle ? 'No climbs on this route.' : 'This route has no heights, so climbs cannot be shown. Routes from Komoot, Ride with GPS and Strava have heights.') + '</p>';
    return '<div class="list">' + cl.map(x => { const c = x[0]; return '<div class="item cli"><span class="l"><b>' + U.esc(climbName(c, x[1])) + '</b><small>At ' + km(c.start) + ' · ' + km(c.len) + ' · ' + c.grade.toFixed(1) + '% avg · max ' + c.max.toFixed(0) + '% · ' + U.int(c.gain) + ' m up</small>' + climbBar(c) + '</span></div>'; }).join('') + '</div>';
  }

  /* ---------- the Routes screen ---------- */
  function html() { return '<div id="rtBody"><div class="card"><p class="dim">Loading…</p></div></div>'; }
  function mount(el) { RT.host = el; cleanup(); if (RT.build) return builder(el); if (RT.open) return preview(el, RT.open); list(el); }
  function cleanup() { if (RT.map) { RT.map.destroy(); RT.map = null; } }
  function back() { cleanup(); RT.open = null; RT.build = null; A().go('ride'); }
  function list(el) {
    const paint = () => {
      const a = RT.list || [], cur = S().routeId;
      el.innerHTML = '<button class="btn" id="rtBack" style="margin-bottom:12px">‹ Ride</button>' +
        '<div class="card"><h2>Routes</h2><p class="dim" style="font-size:14px">Follow a route with turn prompts, an off-course warning and the climbs ahead.</p>' +
        '<div class="row"><button class="btn" id="rtImp">Import</button><button class="btn" id="rtNew">Draw</button><button class="btn" id="rtRound">Round trip</button></div>' +
        '<input type="file" id="rtFile" hidden><p class="dim" style="font-size:13px;margin:10px 0 0">Import a GPX, TCX or FIT file from Komoot, Ride with GPS, Strava or Garmin.</p>' +
        '<div class="list"><button class="item" id="rtEasy" aria-pressed="' + !!S().easyRoutes + '"><span class="l"><b>Easy routes</b><small>For drawn routes and round trips: bike paths and quiet streets where it can, and flatter. Good with kids</small></span><span class="r">' + (S().easyRoutes ? 'On' : 'Off') + '</span></button></div></div>' +
        '<div class="card"><h2>Saved routes</h2>' + (a.length ? '<div class="list">' + a.map(o => '<button class="item" data-rt="' + U.esc(o.id) + '"><span class="l"><b class="nm">' + U.esc(o.name) + '</b><small>' + km(o.len) + (o.hasEle ? ' · ' + U.int(o.asc) + ' m up' : '') + (o.ncl ? ' · ' + o.ncl + (o.ncl === 1 ? ' climb' : ' climbs') : '') + '</small></span><span class="r">' + (o.id === cur ? '✓ Next ride' : '›') + '</span></button>').join('') + '</div>' : '<p class="dim">No routes yet.</p>') + '</div>';
      $('#rtBack').onclick = back;
      $('#rtEasy').onclick = () => { S().easyRoutes = !S().easyRoutes; A().save(); paint(); };
      $('#rtImp').onclick = () => $('#rtFile').click();
      $('#rtFile').onchange = e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) importFile(f); };
      $('#rtNew').onclick = () => { RT.build = { pts: [] }; builder(el); };
      $('#rtRound').onclick = roundSheet;
      $$('[data-rt]', el).forEach(b => { b.onclick = () => { RT.open = b.dataset.rt; preview(el, RT.open); }; });
      $$('.nm', el).forEach(e => A().fit(e, 12));
    };
    if (RT.list) paint(); else load().then(() => { if (RT.host === el && !RT.open && !RT.build) paint(); });
    if (RT.list) load().then(() => { if (RT.host === el && !RT.open && !RT.build && el.isConnected) paint(); });
  }
  function importFile(f) {
    if (f.size > 15 * 1048576) return A().toast('That file is too big for a route');
    const fr = new FileReader();
    fr.onload = () => {
      let r; try { r = N().parse(new Uint8Array(fr.result), f.name); } catch (e) { return A().toast(e && e.message === 'no route in this file' ? 'There is no route in that file' : 'That is not a GPX, TCX or FIT route', 4000); }
      save(r).then(() => { A().toast('Route added: ' + r.name); RT.open = r.id; if (RT.host && RT.host.isConnected) preview(RT.host, r.id); })
        .catch(e => A().toast(e && e.message === 'full' ? 'You have ' + MAX + ' routes. Delete some first.' : 'Could not save the route. Is the phone storage full?', 4000));
    };
    fr.onerror = () => A().toast('Could not read that file');
    fr.readAsArrayBuffer(f);
  }
  function here() { const s = CP.ride.state(), f = s.rec && s.rec.lastFix; return f && f.lat != null ? [f.lat, f.lon] : null; }
  function locate() {
    const h = here(); if (h) return Promise.resolve(h);
    return new Promise((ok, bad) => { if (!navigator.geolocation) return bad(new Error('gps')); navigator.geolocation.getCurrentPosition(p => ok([p.coords.latitude, p.coords.longitude]), () => bad(new Error('gps')), { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }); });
  }

  /* round trip: a new loop on roads from here (OpenRouteService), or one of your own past rides that starts near here */
  function loop(at, k, seed) {
    return roadCall({ pts: [at], round: { m: Math.round(k * 1000), seed } }).then(j => { const x = N().road(j); if (!x) throw new Error('no_road'); const r = N().make(x.pts, { name: 'Loop', src: 'round', cues: x.cues, road: true, seed: j.seed == null ? seed : j.seed, mix: x.mix, easy: !!S().easyRoutes });
      r.name = 'Loop ' + U.one(r.len / 1000) + ' km';   // its real length, not the one asked for
      if (Math.abs(r.len / 1000 / k - 1) > 0.15) r._far = 'The closest loop from here is ' + U.one(r.len / 1000) + ' km. Try another loop for a different one.';
      return r; });
  }
  const farNote = r => { const m = r._far; delete r._far; return () => { if (m) A().toast(m, 6000); }; };
  function roundSheet() {
    A().sheet('<h3>Round trip</h3><p class="dim">How far do you want to ride? CrankPulse makes a loop on roads from where you are, or finds your past rides that start near here.</p><label class="dim" for="rtKm">Distance (km)</label><input class="field" id="rtKm" type="number" inputmode="decimal" min="2" max="400" value="' + (S().roundKm || 20) + '"><div class="err" id="rtErr"></div>' +
      '<button class="btn pri" id="rtLoop">Make a loop on roads</button><p></p><div class="row"><button class="btn" id="rtNo">Cancel</button><button class="btn" id="rtFind">My past rides</button></div>');
    $('#rtNo').onclick = A().closeSheet;
    const km_ = () => { const k = parseFloat($('#rtKm').value); if (!(k >= 2 && k <= 400)) { $('#rtErr').textContent = 'Enter 2 to 400 km.'; return null; } S().roundKm = k; A().save(); return k; };
    $('#rtLoop').onclick = () => {
      const k = km_(); if (!k) return; if (k > 200) return ($('#rtErr').textContent = 'A loop on roads can be up to 200 km.');
      $('#rtErr').textContent = 'Making a loop…'; $('#rtLoop').disabled = true;
      locate().then(h => loop(h, k, Math.floor(Math.random() * 1000))).then(r => { const note = farNote(r); return save(r).then(() => { A().closeSheet(); RT.open = r.id; if (RT.host) preview(RT.host, r.id); note(); }); })
        .catch(e => { const er = $('#rtErr'), b = $('#rtLoop'); if (b) b.disabled = false; if (er) er.textContent = e && e.message === 'gps' ? 'CrankPulse needs your location for this. Allow location and try again.' : e && e.message === 'full' ? 'You have ' + MAX + ' routes. Delete some first.' : ({ no_routing: 'Loops on roads are not set up yet. Try My past rides.', offline: 'Making a loop needs a signal.', no_road: 'No roads found near here.', slow_down: 'Too many routes in a short time. Wait a minute.', routing_busy: 'The road map is busy. Try again in a minute.' })[e && e.message] || 'Could not make a loop. Try again.'; });
    };
    $('#rtFind').onclick = () => {
      const k = km_(); if (!k) return;
      $('#rtErr').textContent = 'Finding where you are…';
      Promise.all([locate(), CP.store.listMeta()]).then(x => {
        const me = CP.riders.cur(), hits = N().roundTrips(x[1].filter(m => (m.who || 'me') === me || !CP.riders.get(m.who)), x[0], k).slice(0, 8);
        if (!hits.length) {
          A().sheet('<h3>No ride found</h3><p class="dim">None of your rides of about ' + U.one(k) + ' km starts near here. Draw a loop on the map instead, or ride one and it shows up here next time.</p><div class="row"><button class="btn" id="rtNo">Close</button><button class="btn pri" id="rtDraw">Draw a loop</button></div>');
          $('#rtNo').onclick = A().closeSheet; $('#rtDraw').onclick = () => { A().closeSheet(); RT.build = { pts: [] }; if (RT.host) builder(RT.host); }; return;
        }
        A().sheet('<h3>Rides of about ' + U.one(k) + ' km from here</h3><div class="list">' + hits.map(m => '<button class="item" data-rd="' + U.esc(m.id) + '"><span class="l"><b>' + U.esc(m.name || 'Ride') + '</b><small>' + U.esc(U.dateTime(m.startT)) + ' · ' + km(m.dist) + ' · ' + U.int(m.asc) + ' m up</small></span><span class="r">›</span></button>').join('') + '</div><p></p><button class="btn" id="rtNo">Cancel</button>');
        $('#rtNo').onclick = A().closeSheet;
        $$('#sheetBody [data-rd]').forEach(b => { b.onclick = () => CP.store.getRide(b.dataset.rd).then(rd => { const r = rd && N().fromRide(rd, 'Round trip: ' + (rd.name || 'ride')); if (!r) return A().toast('That ride has no route'); r.src = 'round'; return save(r).then(() => { A().closeSheet(); RT.open = r.id; if (RT.host) preview(RT.host, r.id); }); }).catch(() => A().toast('Could not make the route')); });
      }).catch(e => { const er = $('#rtErr'); if (er) er.textContent = e && e.message === 'gps' ? 'CrankPulse needs your location for this. Allow location and try again.' : 'Could not look through your rides.'; });
    };
  }

  /* ---------- drawing a route: tap the map to add points (the line follows roads when it can) ---------- */
  /* B.pts: the tapped points; B.legs[i]: the way from point i to point i+1 ({ pts, road, wait }) */
  function builder(el) {
    const B = RT.build; B.legs = B.legs || []; const snap = () => S().snap !== false;
    el.innerHTML = '<div class="card bcard"><div class="bhd"><button class="btn" id="bdBack">‹ Routes</button><b id="bdKm">0 km</b></div>' +
      '<button class="item" id="bdSnap" style="min-height:44px"><span class="l"><b>Follow roads</b><small id="bdHow"></small></span><span class="r" id="bdSnapV"></span></button>' +
      '<div class="bmap" id="bdMap"></div><div class="row" style="margin-top:10px"><button class="btn" id="bdUndo">Undo</button><button class="btn" id="bdLoop">Back to start</button><button class="btn" id="bdClr">Clear</button></div>' +
      '<button class="btn pri" id="bdSave" style="margin-top:10px">Save route</button></div>';
    const legLen = l => { let d = 0; for (let i = 1; i < l.pts.length; i++) d += CP.geo.dist(l.pts[i - 1][0], l.pts[i - 1][1], l.pts[i][0], l.pts[i][1]); return d; };
    const line = () => { const out = []; B.legs.forEach((l, i) => l.pts.forEach((p, k) => { if (k || !i) out.push(p); })); return out.length ? out : B.pts.slice(); };
    const waiting = () => B.legs.some(l => l.wait);
    const paint = () => {
      if (RT.build !== B || !$('#bdKm')) return;
      $('#bdKm').textContent = waiting() ? 'Finding the road…' : km(B.legs.reduce((d, l) => d + legLen(l), 0));
      $('#bdSave').disabled = B.pts.length < 2 || waiting(); $('#bdUndo').disabled = !B.pts.length; $('#bdClr').disabled = !B.pts.length; $('#bdLoop').disabled = B.pts.length < 2;
      $('#bdSnapV').textContent = snap() ? 'On' : 'Off';
      $('#bdHow').textContent = snap() ? 'Tap the map to add points. The line follows roads and bike paths between them.' : 'Tap the map to add points. The line goes straight, so add a point at every turn.';
      if (RT.map) { RT.map.setCourse(line()); RT.map.setMarks('bd', B.pts.map((p, i) => ({ lat: p[0], lon: p[1], cls: 'bpt' + (i === 0 ? ' b0' : ''), html: '', size: [16, 16] }))); }
    };
    let told = '';
    const addLeg = () => {
      const a = B.pts[B.pts.length - 2], b = B.pts[B.pts.length - 1], leg = { pts: [a.slice(0, 2), b.slice(0, 2)], road: false, wait: snap() };
      B.legs.push(leg);
      if (!leg.wait) return;
      roadCall({ pts: [a, b] }).then(j => { leg.pts = j.pts; leg.road = true; }).catch(e => { const m = roadMsg(e); if (m !== told) { told = m; A().toast(m, 3500); } }).then(() => { leg.wait = false; paint(); });
    };
    $('#bdSnap').onclick = () => { S().snap = !snap(); A().save(); if (snap()) RD.ok = null; paint(); };
    $('#bdBack').onclick = () => { if (B.pts.length > 1) { A().sheet('<h3>Leave without saving?</h3><p class="dim">The points you added are lost.</p><div class="row"><button class="btn" id="lvNo">Keep drawing</button><button class="btn bad" id="lvYes">Leave</button></div>'); $('#lvNo').onclick = A().closeSheet; $('#lvYes').onclick = () => { A().closeSheet(); RT.build = null; cleanup(); list(el); }; return; } RT.build = null; cleanup(); list(el); };
    $('#bdUndo').onclick = () => { B.pts.pop(); if (B.legs.length >= B.pts.length) B.legs.length = Math.max(0, B.pts.length - 1); paint(); };
    $('#bdClr').onclick = () => { B.pts = []; B.legs = []; paint(); };
    $('#bdLoop').onclick = () => { if (B.pts.length > 1) { B.pts.push(B.pts[0].slice()); addLeg(); paint(); } };
    $('#bdSave').onclick = () => {
      if (B.pts.length < 2 || waiting()) return;
      A().sheet('<h3>Name this route</h3><input class="field" id="bdName" maxlength="60" value="' + U.esc('Route ' + new Date().toLocaleDateString()) + '"><div class="row"><button class="btn" id="bdNo">Cancel</button><button class="btn pri" id="bdOk">Save</button></div>');
      $('#bdNo').onclick = A().closeSheet;
      $('#bdOk').onclick = () => {
        const name = ($('#bdName').value || '').trim() || 'My route', allRoad = B.legs.length && B.legs.every(l => l.road);
        $('#bdOk').disabled = true;
        /* all on roads: ask once more for the whole route, for the turn prompts with street names */
        (allRoad && B.pts.length <= 60 ? roadCall({ pts: B.pts }).then(j => N().road(j)).catch(() => null) : Promise.resolve(null)).then(x => {
          const pts = []; B.legs.forEach((l, i) => { const P = l.road ? l.pts : densify(l.pts); P.forEach((p, k) => { if (k || !i) pts.push(p); }); });
          const r = x ? N().make(x.pts, { name, src: 'drawn', cues: x.cues, road: true, mix: x.mix, easy: !!S().easyRoutes }) : N().make(pts, { name, src: 'drawn' });
          return save(r).then(() => { A().closeSheet(); RT.build = null; RT.open = r.id; cleanup(); preview(el, r.id); A().toast('Route saved'); });
        }).catch(e => { A().toast(e && e.message === 'full' ? 'You have ' + MAX + ' routes. Delete some first.' : 'Could not save the route'); const b = $('#bdOk'); if (b) b.disabled = false; });
      };
    };
    paint();
    CP.map.create($('#bdMap'), { follow: false }).then(m => {
      if (!m || RT.host !== el || RT.build !== B) { if (m) m.destroy(); return; }
      RT.map = m; const h = here();
      if (B.pts.length) m.fitAll(B.pts); else if (h) m.view(h[0], h[1], 14); else locate().then(p => { if (RT.map === m && !B.pts.length) m.view(p[0], p[1], 14); }).catch(() => {});
      if (h) m.setPos(h[0], h[1]);
      m.onTap((lat, lon) => { const cap = snap() ? 60 : 400; if (B.pts.length >= cap) return A().toast('At most ' + cap + ' points'); B.pts.push([+lat.toFixed(6), +lon.toFixed(6)]); if (B.pts.length > 1) addLeg(); paint(); });
      paint();
    }).catch(() => { $('#bdMap').innerHTML = '<p class="dim" style="padding:24px;text-align:center">Drawing a route needs a connection for the map.</p>'; });
  }

  /* ---------- one route ---------- */
  function preview(el, id) {
    el.innerHTML = '<div class="card"><p class="dim">Loading…</p></div>';
    get(id).then(r => {
      if (RT.host !== el || RT.open !== id) return;
      if (!r) { RT.open = null; return list(el); }
      const isCur = S().routeId === r.id, turns = r.cues.filter(c => c.type !== 'finish').length;
      el.innerHTML = '<button class="btn" id="rvBack" style="margin-bottom:12px">‹ Routes</button>' +
        '<div class="card"><button class="item" id="rvName" style="padding:6px 0;min-height:44px"><span class="l"><b class="big nm" style="font-size:22px;white-space:normal">' + U.esc(r.name) + '</b><small>' + U.esc(SRC[r.src] || '') + '</small></span><span class="r">Rename</span></button>' +
        '<div class="stats2">' + cell('Distance', km(r.len)) + cell('Ascent', r.hasEle ? U.int(r.asc) + ' m' : U.NA) + cell('Climbs', r.hasEle ? String(r.climbs.length) : U.NA) + cell('Turn prompts', String(turns)) + '</div>' +
        '<button class="btn pri" id="rvUse" style="margin-top:12px">' + (isCur ? 'Ride without this route' : 'Ride this route') + '</button></div>' +
        '<div class="card"><h2>Map</h2><div class="hmap" id="rvMap"></div><p class="dim rvBest" id="rvBest"></p><div id="rvStops"></div><div class="list" id="rvOff"></div></div>' + mixCard(r) +
        (r.hasEle ? '<div class="card"><h2>Elevation</h2><div class="pfw">' + profileSvg(r) + '</div>' + legend() + '</div>' : '') +
        '<div class="card"><h2>Climbs</h2>' + climbList(r) + '</div>' +
        (r.src === 'round' && r.road ? '<button class="btn" id="rvAgain" style="margin-bottom:10px">Try another loop</button>' : '') +
        '<button class="btn" id="rvTeam" style="margin-bottom:10px">Send to team</button><div class="row"><button class="btn" id="rvRev">Reverse</button><button class="btn bad" id="rvDel">Delete</button></div>';
      $('#rvBack').onclick = () => { RT.open = null; cleanup(); list(el); };
      $('#rvTeam').onclick = () => CP.tplan.sendSheet(r);
      $('#rvUse').onclick = () => { if (S().routeId === r.id) { choose(null); A().toast('No route for the next ride'); preview(el, id); } else { choose(r); A().toast('Ready: start your ride to follow ' + r.name, 3500); cleanup(); RT.open = null; A().go('ride'); } };
      $('#rvName').onclick = () => { A().sheet('<h3>Rename route</h3><input class="field" id="rnIn" maxlength="60" value="' + U.esc(r.name) + '"><div class="row"><button class="btn" id="rnNo">Cancel</button><button class="btn pri" id="rnOk">Save</button></div>'); $('#rnNo').onclick = A().closeSheet; $('#rnOk').onclick = () => { const n = $('#rnIn').value.trim(); if (!n) return; r.name = n.slice(0, 60); save(r).then(() => { A().closeSheet(); preview(el, id); }); }; };
      if ($('#rvAgain')) $('#rvAgain').onclick = () => {
        const b = $('#rvAgain'); b.disabled = true; b.textContent = 'Making a loop…';
        loop(r.pts[0].slice(0, 2), S().roundKm || Math.max(2, Math.round(r.len / 1000)), ((r.seed || 0) + 1 + Math.floor(Math.random() * 50)) % 1000).then(x => { const note = farNote(x); return save(x).then(() => del(r.id)).then(() => { if (S().routeId === r.id) choose(x); RT.open = x.id; cleanup(); preview(el, x.id); note(); }); })
          .catch(e => { A().toast(e && e.message === 'offline' ? 'Making a loop needs a signal' : 'Could not make another loop', 3500); const c = $('#rvAgain'); if (c) { c.disabled = false; c.textContent = 'Try another loop'; } });
      };
      $('#rvRev').onclick = () => { const x = reverse(r); save(x).then(() => { RT.open = x.id; cleanup(); preview(el, x.id); A().toast('Reversed route saved'); }).catch(() => A().toast('Could not save the route')); };
      $('#rvDel').onclick = () => { A().sheet('<h3>Delete this route?</h3><p class="dim">It is removed from this phone.</p><div class="row"><button class="btn" id="dNo">Keep it</button><button class="btn bad" id="dYes">Delete</button></div>'); $('#dNo').onclick = A().closeSheet; $('#dYes').onclick = () => { del(r.id).then(() => { A().closeSheet(); RT.open = null; cleanup(); A().toast('Route deleted'); list(el); }); }; };
      $$('.big', el).forEach(e => A().fit(e, 12));
      if (CP.ghost) CP.ghost.line(r, CP.riders.cur(), '#rvBest');
      if (CP.offmap) CP.offmap.routeLine(r, '#rvOff');
      CP.map.create($('#rvMap'), { follow: false }).then(m => {
        if (!m || RT.host !== el || RT.open !== id) { if (m) m.destroy(); return; }
        RT.map = m; m.setCourse(r.pts); m.setMarks('ends', ends(r)); m.fitCourse();
        if (CP.outside) CP.outside.routeLine(r, '#rvStops', m);
      }).catch(() => { $('#rvMap').innerHTML = '<p class="dim" style="padding:24px;text-align:center">The map needs a connection the first time.</p>'; });
    });
  }
  /* what the route is made of (road routes from openrouteservice): surface and type of way, by distance */
  const SURF = { 0: 'Unknown', 1: 'Paved', 2: 'Unpaved', 3: 'Asphalt', 4: 'Concrete', 6: 'Metal', 7: 'Wood', 8: 'Compacted gravel', 10: 'Gravel', 11: 'Dirt', 12: 'Ground', 13: 'Ice', 14: 'Paving stones', 15: 'Sand', 17: 'Grass', 18: 'Grass paver' };
  const WAY = { 0: 'Unknown', 1: 'Main roads', 2: 'Roads', 3: 'Streets', 4: 'Paths', 5: 'Tracks', 6: 'Bike paths', 7: 'Footways', 8: 'Steps', 9: 'Ferry', 10: 'Under construction' };
  const SMOOTH = [1, 3, 4, 14], BUSY = [1];
  function mixRows(o, names) { const tot = Object.values(o || {}).reduce((a, b) => a + b, 0); if (!tot) return []; return Object.keys(o).map(k => ({ k: +k, n: names[k] || 'Other', m: o[k], f: o[k] / tot })).filter(x => x.f >= 0.01).sort((a, b) => b.m - a.m); }
  function mixCard(r) {
    if (!r.mix || (!r.mix.s && !r.mix.w)) return '';
    const s = mixRows(r.mix.s, SURF), w = mixRows(r.mix.w, WAY), pc = f => Math.round(f * 100) + '%';
    const busy = w.filter(x => BUSY.indexOf(x.k) >= 0).reduce((a, x) => a + x.f, 0), paths = w.filter(x => x.k === 4 || x.k === 6).reduce((a, x) => a + x.f, 0), smooth = s.filter(x => SMOOTH.indexOf(x.k) >= 0).reduce((a, x) => a + x.f, 0);
    const bar = (rows, cls) => '<div class="mixb">' + rows.map((x, i) => '<i class="' + cls + (i % 6) + '" style="width:' + (x.f * 100).toFixed(1) + '%"></i>').join('') + '</div><div class="mixl">' + rows.map((x, i) => '<span><i class="' + cls + (i % 6) + '"></i>' + U.esc(x.n) + ' ' + pc(x.f) + '</span>').join('') + '</div>';
    return '<div class="card" id="rvMix"><h2>What the way is like</h2>' + (r.easy ? '<p class="dim">Made as an easy route: bike paths and quiet streets where it can, and flatter.</p>' : '') +
      '<p>' + [paths ? pc(paths) + ' on bike paths and paths' : '', busy >= 0.01 ? pc(busy) + ' on main roads' : 'no main roads', s.length ? pc(smooth) + ' smooth' : ''].filter(Boolean).join(' · ') + '</p>' +
      (w.length ? '<p class="dim">Type of way</p>' + bar(w, 'mw') : '') + (s.length ? '<p class="dim">Surface</p>' + bar(s, 'ms') : '') +
      '<p class="dim" style="font-size:12px">From OpenStreetMap, through openrouteservice. Check it before riding with kids.</p></div>';
  }
  const cell = (l, v) => '<div class="st"><span class="lb">' + U.esc(l) + '</span><b class="big">' + U.esc(v) + '</b></div>';
  const ends = r => { const a = r.pts[0], b = r.pts[r.pts.length - 1]; return [{ lat: a[0], lon: a[1], cls: 'mst', html: 'S', size: [24, 24], z: 10 }].concat(CP.geo.dist(a[0], a[1], b[0], b[1]) > 30 ? [{ lat: b[0], lon: b[1], cls: 'mfi', html: '🏁', size: [26, 26] }] : []); };

  /* "Ride this route" on a saved ride */
  function fromRide(ride) {
    const r = N().fromRide(ride, ride.name || 'Ride'); if (!r) return A().toast('That ride has no route');
    save(r).then(() => { choose(r); RT.open = r.id; RT.build = null; A().go('routes'); A().toast('Saved as a route. It is set for your next ride.', 3500); }).catch(e => A().toast(e && e.message === 'full' ? 'You have ' + MAX + ' routes. Delete some first.' : 'Could not save the route'));
  }

  /* ---------- the Route line on the Ride tab ---------- */
  function idleItem() {
    const r = chosen();
    return '<button class="item" id="rtPick"><span class="l"><b>' + (r ? U.esc(r.name) : 'Route') + '</b><small>' + (r ? km(r.len) + (r.hasEle ? ' · ' + U.int(r.asc) + ' m up' : '') + ' · turn prompts on' : 'Follow a route, or ride free') + '</small></span><span class="r">' + (r ? 'Change' : 'Choose') + '</span></button>';
  }
  function bindIdle() {
    const b = $('#rtPick'); if (b) b.onclick = () => { RT.open = null; RT.build = null; A().go('routes'); };
    if (S().routeId && !chosen()) prep().then(r => { if (r && $('#rtPick')) $('#rtPick').outerHTML = idleItem(), bindIdle(); });
  }

  CP.routes = { toBackup, fromBackup, kept, load, save, get, del, prep, chosen, choose, densify, reverse, profileSvg, legend, climbList, climbBar, climbName, html, mount, cleanup, fromRide, idleItem, bindIdle, ends, state: () => RT, importFile, roadCall, road: RD };
})(typeof window !== 'undefined' ? window : globalThis);
