/* CrankPulse offline maps: save OpenFreeMap's free map for riding with no signal.
   Two kinds: a route's map (a strip 300 m each side of the route) and the area around you (2 to 20 km).
   OpenFreeMap's terms for offline saving, kept here: each download is started by the rider, is at most 3,000 map squares
   (tiles) and 50 MB, and asks for at most 4 squares at a time. A long route is split into parts; the rider starts each one.
   Squares are kept in the cache 'cp-maps' by zoom/x/y (the service worker serves them first), with the style, fonts and
   symbols the map needs. Deleting a saved map removes only squares no other saved map uses. */
(function (root) {
  const CP = root.CP = root.CP || {};
  const U = CP.u, A = () => CP.app, S = () => CP.ride.cfg();
  const $ = (s, r) => (r || document).querySelector(s);
  const now = () => (root.__cpNow ? root.__cpNow() : Date.now());
  const MAX_TILES = 3000, MAX_BYTES = 50 * 1048576, PARALLEL = 4, ZMAX = 14, STRIP = 300;
  const CACHE = 'cp-maps', LIST = 'cp.offmaps';
  const SIZES = [[2000, '2 km'], [5000, '5 km'], [10000, '10 km'], [20000, '20 km']];
  const RANGES = ['0-255', '256-511', '8192-8447'];
  const tileKey = (z, x, y) => 'https://cp-tiles.invalid/t/' + z + '/' + x + '/' + y;
  const idxKey = id => 'https://cp-tiles.invalid/a/' + id;
  const O = { busy: false, ctl: null, prog: null, size: 5000, est: null };
  const mb = b => (b / 1048576).toFixed(b < 10485760 ? 1 : 0) + ' MB';
  const n0 = n => Number(n).toLocaleString('en-US');
  const REF = { referrerPolicy: 'strict-origin-when-cross-origin' };

  /* ---------- the saved list (on this phone) ---------- */
  function list() { try { const v = JSON.parse(localStorage.getItem(LIST) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function keep(l) { try { localStorage.setItem(LIST, JSON.stringify(l)); } catch (e) {} }
  const forRoute = rid => list().filter(m => m.rid === rid);

  /* ---------- map squares ---------- */
  const lonX = (lon, z) => Math.min((1 << z) - 1, Math.max(0, Math.floor((lon + 180) / 360 * (1 << z))));
  const latY = (lat, z) => { const r = Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI / 180; return Math.min((1 << z) - 1, Math.max(0, Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * (1 << z)))); };
  function boxAt(s, w, n, e, z, add) { for (let x = lonX(w, z); x <= lonX(e, z); x++) for (let y = latY(n, z); y <= latY(s, z); y++) add(z, x, y); }
  const around = (lat, lon, m) => { const dl = m / 111320, dn = m / (111320 * Math.max(0.05, Math.cos(lat * Math.PI / 180))); return [lat - dl, lon - dn, lat + dl, lon + dn]; };
  /* every zoom from 0 to 14 over a box */
  function areaTiles(lat, lon, m) {
    const b = around(lat, lon, m), out = [], seen = new Set();
    for (let z = 0; z <= ZMAX; z++) boxAt(b[0], b[1], b[2], b[3], z, (z, x, y) => { const k = z + '/' + x + '/' + y; if (!seen.has(k)) { seen.add(k); out.push([z, x, y]); } });
    return out;
  }
  /* a strip along the route at zoom 14, in route order, plus the squares above it (zoom 0 to 13); split so each part fits */
  function routeParts(pts) {
    const z14 = [], seen = new Set();
    const addPt = (lat, lon) => { const b = around(lat, lon, STRIP); boxAt(b[0], b[1], b[2], b[3], ZMAX, (z, x, y) => { const k = x + '/' + y; if (!seen.has(k)) { seen.add(k); z14.push([x, y]); } }); };
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[i + 1]; addPt(p[0], p[1]); if (!q) break;
      const d = CP.geo.dist(p[0], p[1], q[0], q[1]);
      for (let k = 1, n = Math.floor(d / 120); k <= n; k++) { const f = k / (n + 1); addPt(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f); }
    }
    const parts = []; let cur = null;
    const start = () => { cur = { set: new Set(), tiles: [] }; parts.push(cur); };
    const ups = (x, y) => { const a = []; for (let z = ZMAX; z >= 0; z--) a.push([z, x >> (ZMAX - z), y >> (ZMAX - z)]); return a; };
    start();
    for (const [x, y] of z14) {
      const fresh = ups(x, y).filter(t => !cur.set.has(t.join('/')));
      if (cur.tiles.length + fresh.length > MAX_TILES) { start(); fresh.length = 0; ups(x, y).forEach(t => fresh.push(t)); }
      fresh.forEach(t => { cur.set.add(t.join('/')); cur.tiles.push(t); });
    }
    return parts.map(p => p.tiles.sort((a, b) => a[0] - b[0]));
  }

  /* ---------- what the map needs besides the squares: the style, the map description, symbols and letters ---------- */
  async function getJ(c, url) {
    const r = await fetch(url, REF); if (!r.ok) throw new Error('busy');
    const j = await r.clone().json(); await c.put(new Request(url), r); return j;
  }
  async function keepUrl(c, url, signal) { try { const r = await fetch(url, Object.assign({ signal }, REF)); if (r.ok) { const b = await r.arrayBuffer(); await c.put(new Request(url), new Response(b, { headers: { 'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream' } })); return b.byteLength; } } catch (e) { if (signal && signal.aborted) throw e; } return 0; }
  function fontsOf(style) {
    const out = new Set();
    (style.layers || []).forEach(l => { let f = l.layout && l.layout['text-font']; if (Array.isArray(f) && f[0] === 'literal') f = f[1]; if (Array.isArray(f) && f.length && f.every(x => typeof x === 'string')) out.add(f.join(',')); });
    return [...out].slice(0, 6);
  }
  async function extras(c, signal) {
    const style = await getJ(c, CP.map.STYLE);
    const src = Object.values(style.sources || {}).find(s => s && s.type === 'vector' && (s.url || s.tiles));
    if (!src) throw new Error('busy');
    const tj = src.url ? await getJ(c, src.url) : { tiles: src.tiles };
    const tpl = tj && Array.isArray(tj.tiles) && tj.tiles[0]; if (!tpl) throw new Error('busy');
    const urls = [], sp = style.sprite;
    (Array.isArray(sp) ? sp.map(x => x && x.url) : [sp]).filter(x => typeof x === 'string').forEach(b => ['.json', '.png', '@2x.json', '@2x.png'].forEach(e => urls.push(b + e)));
    if (typeof style.glyphs === 'string') fontsOf(style).forEach(f => RANGES.forEach(r => urls.push(style.glyphs.replace('{fontstack}', f).replace('{range}', r))));
    let bytes = 0; for (let i = 0; i < urls.length; i += PARALLEL) { const got = await Promise.all(urls.slice(i, i + PARALLEL).map(u => keepUrl(c, u, signal))); got.forEach(b => { bytes += b; }); }
    return { tpl, bytes };
  }

  /* ---------- one download: at most 3,000 squares, 50 MB, 4 at a time ---------- */
  async function download(tiles, meta) {
    if (O.busy) throw new Error('one at a time');
    if (tiles.length > MAX_TILES) throw new Error('too big');
    O.busy = true; O.ctl = new AbortController(); const signal = O.ctl.signal;
    O.prog = { done: 0, n: tiles.length, bytes: 0, name: meta.name };
    try {
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      const c = await caches.open(CACHE);
      const ex = await extras(c, signal); O.prog.bytes += ex.bytes; paint();
      let i = 0, fails = 0, full = false, big = 0; const keys = [];
      const one = async t => {
        const k = tileKey(t[0], t[1], t[2]); keys.push(k);
        if (await c.match(k)) return;
        /* stay under 50 MB counting what is still on the way: up to 4 squares as big as the biggest so far */
        if (O.prog.bytes + PARALLEL * Math.max(big, 65536) > MAX_BYTES) { full = true; keys.splice(keys.indexOf(k), 1); O.ctl.abort(); return; }
        const url = ex.tpl.replace('{z}', t[0]).replace('{x}', t[1]).replace('{y}', t[2]);
        for (let a = 0; a < 2; a++) {
          let r; try { r = await fetch(url, Object.assign({ signal }, REF)); } catch (e) { if (signal.aborted) throw e; r = null; }
          if (r && (r.status === 204 || r.status === 404)) { await c.put(k, new Response(new Uint8Array(0), { headers: { 'Content-Type': 'application/x-protobuf' } })); return; }
          if (r && r.ok) { const b = await r.arrayBuffer(); O.prog.bytes += b.byteLength; big = Math.max(big, b.byteLength); await c.put(k, new Response(b, { headers: { 'Content-Type': 'application/x-protobuf' } })); return; }
          if (a === 0) await new Promise(ok => setTimeout(ok, 1000));
        }
        keys.splice(keys.indexOf(k), 1); if (++fails > 25) { O.ctl.abort(); throw new Error('busy'); }
      };
      const worker = async () => { while (i < tiles.length && !signal.aborted) { const t = tiles[i++]; try { await one(t); } catch (e) { if (!signal.aborted) throw e; } O.prog.done++; if (O.prog.done % 10 === 0 || O.prog.done === tiles.length) paint(); } };
      await Promise.all(Array.from({ length: PARALLEL }, worker));
      const stopped = signal.aborted && !full;
      if (stopped) throw new Error('stopped');
      const id = 'om' + now().toString(36) + Math.random().toString(36).slice(2, 6);
      await c.put(idxKey(id), new Response(JSON.stringify(keys), { headers: { 'Content-Type': 'application/json' } }));
      const m = Object.assign({ id, at: now(), n: keys.length, bytes: O.prog.bytes, full, missed: fails }, meta);
      const l = list().filter(x => !(meta.rid && x.rid === meta.rid && x.part === meta.part)); l.push(m); keep(l);
      return m;
    } finally { O.busy = false; O.ctl = null; O.prog = null; }
  }
  async function remove(id) {
    const l = list(), m = l.find(x => x.id === id); if (!m) return;
    try {
      const c = await caches.open(CACHE), keysOf = async i => { const r = await c.match(idxKey(i)); return r ? r.json().catch(() => []) : []; };
      const mine = await keysOf(id), others = new Set();
      for (const x of l) if (x.id !== id) (await keysOf(x.id)).forEach(k => others.add(k));
      for (const k of mine) if (!others.has(k)) await c.delete(k);
      await c.delete(idxKey(id));
    } catch (e) {}
    keep(list().filter(x => x.id !== id));
  }
  const used = () => list().reduce((a, m) => a + (m.bytes || 0), 0);

  /* ---------- the progress sheet ---------- */
  function paint() {
    const el = $('#ofProg'); if (!el || !O.prog) return;
    const p = O.prog; el.textContent = n0(Math.min(p.done, p.n)) + ' of ' + n0(p.n) + ' map squares · ' + mb(p.bytes);
    const bar = $('#ofBar'); if (bar) bar.style.width = Math.round(100 * Math.min(1, p.done / Math.max(1, p.n))) + '%';
  }
  function run(tiles, meta, back) {
    A().sheet('<h3>Saving the map</h3><p class="dim">' + U.esc(meta.name) + '</p><div class="ofbar"><i id="ofBar"></i></div><p id="ofProg">Getting ready…</p><p class="dim">Keep CrankPulse open until it is done. Wi-Fi is best.</p><button class="btn" id="ofStop">Stop</button>');
    $('#ofStop').onclick = () => { if (O.ctl) O.ctl.abort(); };
    return download(tiles, meta).then(m => {
      A().toast(m.full ? 'Saved what fits in 50 MB. Pick a smaller area for the rest.' : 'Map saved for riding with no signal', 4000);
      if (back) back(); else A().closeSheet();
    }).catch(e => {
      const msg = e && e.message === 'stopped' ? 'Stopped. Nothing was kept from this download.' : e && e.message === 'one at a time' ? 'Another map is still saving.' : navigator.onLine === false ? 'Saving a map needs a signal.' : 'The free map service is busy. Try again later.';
      A().toast(msg, 4000); if (back) back(); else A().closeSheet();
    });
  }
  const busyNote = () => (O.busy && O.prog ? '<p class="dim">Saving now: ' + U.esc(O.prog.name) + '</p>' : '');

  /* ---------- a route's map (route page) ---------- */
  function routeLine(r, sel) {
    const el = typeof sel === 'string' ? $(sel) : sel; if (!el || !r || !r.pts || r.pts.length < 2) return;
    const parts = routeParts(r.pts), have = forRoute(r.id), done = parts.filter((p, i) => have.some(m => m.part === i + 1)).length;
    el.innerHTML = '<button class="item" id="ofRoute"><span class="l"><b>' + (done && done === parts.length ? '✅ Map saved for no signal' : '📥 Save this map for no signal') + '</b><small>' +
      (done ? done + ' of ' + parts.length + ' part' + (parts.length > 1 ? 's' : '') + ' saved · ' + mb(have.reduce((a, m) => a + (m.bytes || 0), 0)) : parts.length > 1 ? 'A long route: ' + parts.length + ' downloads, you start each one' : n0(parts[0].length) + ' map squares, one download') + '</small></span><span class="r">›</span></button>';
    $('#ofRoute', el).onclick = () => routeSheet(r, () => routeLine(r, el));
  }
  function routeSheet(r, after) {
    const parts = routeParts(r.pts), have = forRoute(r.id);
    const back = () => { if (after) after(); routeSheet(r, after); };
    A().sheet('<h3>Map for no signal</h3><p class="dim">Saves the map 300 m each side of ' + U.esc(r.name) + ', so it shows with no signal. ' +
      (parts.length > 1 ? 'The free map service allows 3,000 map squares a download, so this route is saved in ' + parts.length + ' parts.' : '') + '</p>' + busyNote() +
      '<div class="list">' + parts.map((p, i) => { const m = have.find(x => x.part === i + 1); return '<button class="item" data-ofp="' + (i + 1) + '"><span class="l"><b>' + (parts.length > 1 ? 'Part ' + (i + 1) + ' of ' + parts.length : 'The whole route') + '</b><small>' + (m ? 'Saved ' + new Date(m.at).toLocaleDateString() + ' · ' + mb(m.bytes) + (m.full ? ' · stopped at 50 MB' : '') : n0(p.length) + ' map squares') + '</small></span><span class="r">' + (m ? 'Save again' : 'Save') + '</span></button>'; }).join('') + '</div>' +
      (have.length ? '<button class="btn bad" id="ofRDel">Delete the saved map</button>' : '') + '<button class="btn" id="ofRNo">Close</button>');
    document.querySelectorAll('[data-ofp]').forEach(b => { b.onclick = () => { const i = +b.dataset.ofp; run(parts[i - 1], { kind: 'route', rid: r.id, part: i, parts: parts.length, name: r.name + (parts.length > 1 ? ' (part ' + i + ' of ' + parts.length + ')' : '') }, back); }; });
    if ($('#ofRDel')) $('#ofRDel').onclick = () => { Promise.all(forRoute(r.id).map(m => remove(m.id))).then(() => { A().toast('Saved map deleted'); back(); }); };
    $('#ofRNo').onclick = () => { A().closeSheet(); if (after) after(); };
  }

  /* ---------- Settings: the saved maps, the area around you, simple map ---------- */
  function item() { const n = list().length; return '<button class="item" id="sfOff"><span class="l"><b>Maps for no signal</b><small>Save the map of a route or the area around you</small></span><span class="r">' + (n ? n + ' saved' : 'None') + '</span></button>'; }
  function sheet(msg) {
    const l = list().slice().sort((a, b) => b.at - a.at), est = O.est;
    A().sheet('<h3>Maps for no signal</h3><p class="dim">Saved maps show on every CrankPulse map with no signal. Save a route\'s map on its page in Routes, or the area around you here.</p>' + busyNote() +
      (l.length ? '<div class="list">' + l.map(m => '<div class="item"><span class="l"><b>' + U.esc(m.name) + '</b><small>' + new Date(m.at).toLocaleDateString() + ' · ' + mb(m.bytes || 0) + (m.full ? ' · stopped at 50 MB' : '') + '</small></span><button class="mini bad" data-ofd="' + U.esc(m.id) + '" aria-label="Delete ' + U.esc(m.name) + '">🗑</button></div>').join('') + '</div>' : '<p class="dim">No maps saved yet.</p>') +
      '<p class="dim">Save the map around me</p><div class="tx" id="ofSz">' + SIZES.map(x => '<button data-ofa="' + x[0] + '" aria-pressed="' + (O.size === x[0]) + '">' + x[1] + '</button>').join('') + '</div>' +
      '<button class="btn pri" id="ofHere">📥 Save the map around me</button><div class="err" id="ofErr">' + U.esc(msg || '') + '</div>' +
      '<p class="dim" id="ofUse">Saved maps use ' + mb(used()) + (est ? ' · this phone has ' + mb(Math.max(0, est.quota - est.usage)) + ' free for CrankPulse' : '') + '.</p>' +
      '<div class="list"><button class="item" id="ofSimple"><span class="l"><b>Simple map</b><small>The older map, online only. For phones the new map is slow on</small></span><span class="r">' + (S().mapSimple ? 'On' : 'Off') + '</span></button></div>' +
      '<p class="dim">Map: OpenFreeMap © OpenMapTiles © OpenStreetMap contributors. Free, with no promise it is always there.</p><button class="btn" id="ofOk">Done</button>');
    if (!est && navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(e => { O.est = e; const u = $('#ofUse'); if (u) u.textContent = 'Saved maps use ' + mb(used()) + ' · this phone has ' + mb(Math.max(0, e.quota - e.usage)) + ' free for CrankPulse.'; }).catch(() => {});
    document.querySelectorAll('[data-ofd]').forEach(b => { b.onclick = () => remove(b.dataset.ofd).then(() => { A().toast('Saved map deleted'); sheet(); }); });
    document.querySelectorAll('[data-ofa]').forEach(b => { b.onclick = () => { O.size = +b.dataset.ofa; sheet(); }; });
    $('#ofSimple').onclick = () => { S().mapSimple = !S().mapSimple; A().save(); sheet(); };
    $('#ofOk').onclick = () => { A().closeSheet(); A().render(); };
    $('#ofHere').onclick = () => {
      if (O.busy) return sheet('Another map is still saving.');
      const go = (lat, lon) => {
        const t = areaTiles(lat, lon, O.size), lab = (SIZES.find(x => x[0] === O.size) || [0, ''])[1];
        if (t.length > MAX_TILES) return sheet('Too big for one download. Pick a smaller size.');
        run(t, { kind: 'area', lat: +lat.toFixed(4), lon: +lon.toFixed(4), r: O.size, name: 'Around ' + lat.toFixed(3) + ', ' + lon.toFixed(3) + ' (' + lab + ')' }, () => sheet());
      };
      const R = CP.ride.state(), f = R.rec && R.rec.lastFix;
      if (f && now() - (f.t || 0) < 120000) return go(f.lat, f.lon);
      if (!navigator.geolocation || !navigator.geolocation.getCurrentPosition) return sheet('This phone cannot give a location.');
      $('#ofErr').textContent = 'Finding where you are…';
      navigator.geolocation.getCurrentPosition(p => go(p.coords.latitude, p.coords.longitude), () => sheet('Location is off for CrankPulse. Turn it on in the phone settings.'), { enableHighAccuracy: false, timeout: 20000, maximumAge: 300000 });
    };
  }
  function bind() { const b = $('#sfOff'); if (b) b.onclick = () => sheet(); }

  CP.offmap = { item, bind, sheet, routeLine, routeSheet, routeParts, areaTiles, list, remove, download, busy: () => O.busy, LIMITS: { MAX_TILES, MAX_BYTES, PARALLEL } };
})(typeof window !== 'undefined' ? window : globalThis);
