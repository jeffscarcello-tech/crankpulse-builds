/* CrankPulse live: LiveTrack (a link family can open to watch the ride on a map), the group ride (teammates on the map and
   quick messages), and shared places and hazards. Everything waits on the phone when there is no signal and is sent later;
   every message has an id made on the phone, so sending it twice keeps one copy. */
(function (root) {
  const CP = root.CP = root.CP || {};
  const U = CP.u, A = () => CP.app;
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [].slice.call((r || document).querySelectorAll(s));
  const S = () => CP.ride.cfg();
  const st = () => A().st();
  const now = () => (root.__cpNow ? root.__cpNow() : Date.now());
  const QUICK = ['Flat tire', 'Wait up', 'Regroup', 'All good', 'Stopping', 'Need water'];
  const KINDS = [['pothole', 'Pothole', '🕳'], ['hazard', 'Hazard', '⚠'], ['closure', 'Road closed', '⛔'], ['gravel', 'Gravel', '🪨'], ['water', 'Water', '💧'], ['cafe', 'Café', '☕'], ['toilet', 'Toilet', '🚻'], ['shop', 'Bike shop', '🔧'], ['home', 'Home', '🏠'], ['other', 'Other', '📍']];
  const KIND = {}; KINDS.forEach(k => { KIND[k[0]] = k; });
  const WARN = { pothole: 1, hazard: 1, closure: 1, gravel: 1 };
  const BASE = 10000, SLOW = 60000;
  const L = { timer: null, delay: BASE, errAt: 0, okAt: 0, mates: [], msgs: [], seen: {}, map: null, warned: {}, placesAt: 0, lastQ: 0, busy: false, viewer: null };
  const rid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  const share = () => { const s = S(); if (!s.share || typeof s.share !== 'object') s.share = { pub: false, team: '', tname: '' }; return s.share; };
  const acc = () => CP.riders.accountFor(CP.ride.state().who || CP.riders.cur());
  const call = (p, o, tok) => CP.sync.call(p, o, tok || acc().tok);
  const post = (p, b, tok) => call(p, { method: 'POST', body: JSON.stringify(b || {}) }, tok);
  const ago = ms => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? s + ' s ago' : s < 3600 ? Math.round(s / 60) + ' min ago' : Math.round(s / 3600) + ' h ago'; };
  const sess = () => st().live || null;

  /* ---------- the Share line on the Ride tab ---------- */
  function idleItem() {
    const s = share(), on = [s.pub ? 'LiveTrack link' : '', s.team ? 'Group ride: ' + (s.tname || 'team') : ''].filter(Boolean);
    return '<button class="item" id="shPick"><span class="l"><b>Share this ride</b><small>' + U.esc(on.length ? on.join(' · ') : 'Family can watch you live, ride with your team') + '</small></span><span class="r">' + (on.length ? 'On' : 'Off') + '</span></button>';
  }
  function bindIdle() { const b = $('#shPick'); if (b) b.onclick = shareSheet; }
  function shareSheet() {
    const s = share();
    A().sheet('<h3>Share this ride</h3><div class="list">' +
      '<button class="item" id="shPub"><span class="l"><b>LiveTrack link</b><small>Send a link so family can watch you on a map. Anyone with the link can watch while you ride and for 3 days after.</small></span><span class="r">' + (s.pub ? 'On' : 'Off') + '</span></button>' +
      '<button class="item" id="shTeam"><span class="l"><b>Group ride</b><small>See teammates on the map, send quick messages and mark hazards for the team</small></span><span class="r">' + U.esc(s.team ? s.tname || 'On' : 'Off') + '</span></button>' + (s.team && CP.pack ? CP.pack.item() : '') + '</div>' +
      '<p class="dim" style="font-size:13px">Sharing starts when you start the ride and stops when you end it.</p><button class="btn pri" id="shOk">Done</button>');
    $('#shOk').onclick = () => { A().closeSheet(); A().render(); };
    $('#shPub').onclick = () => { s.pub = !s.pub; A().save(); shareSheet(); };
    if (CP.pack) CP.pack.bind(shareSheet);
    $('#shTeam').onclick = () => {
      A().sheet('<h3>Group ride</h3><p class="dim">Loading your teams…</p>');
      call('/api/teams', {}, CP.riders.accountFor(CP.riders.cur()).tok).then(j => {
        const ts = j.teams || [];
        if (!ts.length) { A().sheet('<h3>Group ride</h3><p class="dim">' + (j.teams ? 'Join or make a team on the Teams tab first. Everyone in the team sees you on their map while you ride.' : 'Loading teams needs a connection.') + '</p><button class="btn" id="tgNo">Back</button>'); $('#tgNo').onclick = shareSheet; return; }
        A().choose('Ride with which team?', [['', 'No group ride']].concat(ts.map(t => [t.id, t.name])), s.team, v => { const t = ts.find(x => x.id === v); s.team = t ? t.id : ''; s.tname = t ? t.name : ''; A().save(); if (t) loadPlaces(true); shareSheet(); });
      }).catch(() => { A().sheet('<h3>Group ride</h3><p class="dim">Loading teams needs a connection.</p><button class="btn" id="tgNo">Back</button>'); $('#tgNo').onclick = shareSheet; });
    };
  }

  /* ---------- the live session ---------- */
  function begin() {
    const s = share(); L.warned = {}; L.mates = []; L.msgs = []; L.seen = {}; L.lastQ = 0; L.errAt = 0; L.okAt = 0;
    if (!s.pub && !s.team) { st().live = null; A().save(); return; }
    const a = acc(), r = CP.riders.get(CP.ride.state().who || CP.riders.cur());
    st().live = { id: null, key: null, url: null, pub: !!s.pub, team: s.team || '', tname: s.tname || '', uid: a.uid, name: CP.riders.name(r), c: r && r.c || null, q: [], mq: [], pq: [], since: 0, startedAt: now(), shown: false };
    A().save(); loadPlaces(); pump(0);
  }
  function resume() { if (sess()) { if (!sess().ended) pump(0); } }
  function end() {
    const v = sess(); if (!v) return;
    v.ended = true; A().save(); L.mates = []; paintMap();
    clearTimeout(L.timer); L.timer = null;
    if (!v.id) { st().live = null; A().save(); return; }
    send(v, true).then(ok => { if (ok) { if (st().live === v) st().live = null; A().save(); } else { st().liveEnd = v; st().live = null; A().save(); } });
  }
  /* each GPS fix: a point for the live map every 5 s, and the hazard warnings */
  function fix(f) {
    const v = sess(); if (!v || v.ended || !CP.ride.active()) return;
    const t = f.t || now(); if (t - L.lastQ >= 5000) { L.lastQ = t; v.q.push([t, +f.lat.toFixed(5), +f.lon.toFixed(5)]); if (v.q.length > 3000) v.q.splice(0, v.q.length - 3000); }
    warn(f);
  }
  /* the newest ride numbers, sent with each batch */
  function stats() { const s = CP.ride.state(), rec = s.rec; if (!rec) return null; const v = rec.get(now()); return { dist: Math.round(v.distance), timer: Math.round(v.timer), spd: v.speed || 0, hr: v.hr == null ? null : Math.round(v.hr), pwr: v.p3 == null ? null : Math.round(v.p3), asc: Math.round(v.ascent || 0), st: v.status, bat: s.battery == null ? null : Math.round(s.battery * 100) }; }
  async function send(v, last) {
    const tok = CP.riders.accountFor(CP.ride.state().who || CP.riders.cur()).tok || st().token;
    try {
      if (!v.id) {
        const j = await post('/api/live', { name: v.name, c: v.c, team: v.team || undefined, pub: v.pub ? 1 : 0 }, tok);
        if (!j.ok) { if (j._status === 404 && v.team) { v.team = ''; share().team = ''; if (!v.pub) { st().live = null; A().save(); return true; } } throw new Error(j.error || 'start'); }
        v.id = j.id; v.key = j.key; v.url = location.origin + '/l/' + j.id; A().save();
        if (v.pub && !v.shown && CP.ride.active()) { v.shown = true; A().save(); shareLink(true); }
      }
      const batch = v.q.slice(0, 600), j = await post('/api/live/' + v.id, { key: v.key, pts: batch, s: stats(), end: last ? 1 : undefined }, tok);
      if (j._status === 410) return true;
      if (!j.ok) throw new Error(j.error || 'send');
      const lt = batch.length ? batch[batch.length - 1][0] : -1; v.q = v.q.filter(q => q[0] > lt); A().save();
      return true;
    } catch (e) { return false; }
  }
  async function group(v) {
    if (!v.team) return true;
    try {
      for (const m of v.mq.slice()) { const j = await post('/api/teams/' + v.team + '/msg', { id: m.id, text: m.text, name: v.name }); if (j.ok || j._status === 400) v.mq = v.mq.filter(x => x !== m); else throw new Error(); }
      for (const p of v.pq.slice()) { const j = await post('/api/teams/' + v.team + '/places', { kind: p.kind, lat: p.lat, lon: p.lon, note: p.note }); if (j.ok || j._status === 400) { v.pq = v.pq.filter(x => x !== p); const c = placesOf(v.team), x = c.find(y => y.id === p.id); if (x && j.id) x.id = j.id; } else throw new Error(); }
      A().save();
      /* "since" is in the server's time (the phone's clock can be off); messages from before the ride are not shown */
      const j = await call('/api/teams/' + v.team + '/live' + (v.since ? '?since=' + v.since : '')); if (!j.riders) throw new Error();
      L.mates = j.riders.filter(r => !r.me);
      const first = !v.since; v.since = j.now - 5000;
      (j.msgs || []).forEach(m => { if (L.seen[m.id]) return; L.seen[m.id] = 1; if (first && m.at < j.now - 120000) return; L.msgs.push(m); if (L.msgs.length > 30) L.msgs.shift(); if (!m.me) { CP.ride.alert('💬 ' + m.name + ': ' + m.text, 2); if (CP.guide) CP.guide.speak(m.name + ' says: ' + m.text); } });
      A().save(); paintMap(); if (now() - L.placesAt > 300000) loadPlaces();
      return true;
    } catch (e) { return false; }
  }
  /* check every 10 s; after an error every 60 s; again at once when the signal or the screen comes back */
  function pump(ms) {
    clearTimeout(L.timer);
    L.timer = setTimeout(async () => {
      L.timer = null; const v = sess(); if (!v || v.ended) { retryEnd(); return; }
      if (L.busy) { L.again = true; return; } L.busy = true; L.again = false;
      const ok = navigator.onLine !== false && (await send(v)) && (await group(v));
      L.busy = false; if (ok) { L.okAt = now(); L.errAt = 0; L.delay = BASE; } else { L.errAt = now(); L.delay = SLOW; }
      paint(); if (sess() === v && !v.ended) pump(L.again ? 0 : L.delay);
    }, ms == null ? L.delay : ms);
  }
  function retryEnd() { const v = st().liveEnd; if (!v || L.busy) return; L.busy = true; send(v, true).then(ok => { L.busy = false; if (ok) { st().liveEnd = null; A().save(); } }); }
  const kick = () => { if (sess() && !sess().ended) pump(0); else retryEnd(); };
  addEventListener('online', kick);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') kick(); });

  /* the pill on the ride screen: Live / N waiting / No signal */
  function pill() {
    const v = sess(); if (!v || v.ended) return null;
    const wait = v.q.length + v.mq.length + v.pq.length;
    if (navigator.onLine === false) return { t: 'No signal', c: 'bad' };
    if (!v.id) return { t: L.errAt ? 'No signal' : 'Starting…', c: L.errAt ? 'bad' : 'mid' };
    if (L.errAt && wait) return { t: wait + ' waiting', c: 'mid' };
    return { t: 'Live', c: 'ok' };
  }
  function paint() { const e = $('#rLive'); if (!e) return; const p = pill(); if (!p) { e.hidden = true; return; } e.hidden = false; if (e.textContent !== '● ' + p.t) e.textContent = '● ' + p.t; e.className = 'lpill ' + p.c; }
  function tick() { paint(); }

  /* ---------- the map: teammates and places ---------- */
  function onMap(m) { L.map = m; paintMap(); }
  function offMap(m) { if (L.map === m) L.map = null; }
  function paintMap() {
    const m = L.map; if (!m) return; const v = sess();
    m.setMarks('mates', (v && !v.ended ? L.mates : []).map(r => ({ lat: r.lat, lon: r.lon, cls: 'mmate', html: '<i class="' + (r.look ? 'fc' : '') + '" style="background:' + (r.c || '#2f9bff') + '">' + (r.look ? CP.avatar.bust(r.look, 30) : U.esc((r.name || '?').trim()[0].toUpperCase())) + '</i><span>' + U.esc(r.name || 'Rider') + '</span>', size: [34, 34], title: r.name, z: 500 })));
    const team = v ? v.team : share().team;
    m.setMarks('places', (team ? placesOf(team) : []).map(p => ({ lat: p.lat, lon: p.lon, cls: 'mplace' + (WARN[p.kind] ? ' warn' : ''), html: (KIND[p.kind] || KIND.other)[2], size: [28, 28], title: (KIND[p.kind] || KIND.other)[1] + (p.note ? ': ' + p.note : '') })));
  }

  /* ---------- places and hazards ---------- */
  const placesOf = tid => { const s = st(); s.places = s.places || {}; return s.places[tid] || (s.places[tid] = []); };
  function loadPlaces(force) {
    const tid = (sess() && sess().team) || share().team; if (!tid) return Promise.resolve([]);
    if (!force && now() - L.placesAt < 60000) return Promise.resolve(placesOf(tid));
    L.placesAt = now();
    return call('/api/teams/' + tid + '/places', {}, CP.riders.accountFor(CP.riders.cur()).tok).then(j => {
      if (!j.places) return placesOf(tid);
      const v = sess(), waiting = v && v.team === tid ? v.pq.map(p => Object.assign({}, p)) : [];
      st().places[tid] = j.places.map(p => ({ id: p.id, kind: p.kind, lat: p.lat, lon: p.lon, note: p.note || '', byName: p.byName, canDelete: p.canDelete, at: p.at })).concat(waiting);
      A().save(); paintMap(); return st().places[tid];
    }).catch(() => placesOf(tid));
  }
  /* a warning once per ride when a hazard is within 100 m */
  function warn(f) {
    const v = sess(), tid = v && v.team; if (!tid) return;
    placesOf(tid).forEach(p => {
      if (!WARN[p.kind] || L.warned[p.id]) return;
      const d = CP.geo.dist(f.lat, f.lon, p.lat, p.lon); if (d > 100) return;
      L.warned[p.id] = 1; const k = KIND[p.kind]; CP.ride.alert(k[2] + ' ' + k[1] + ' ahead' + (p.note ? ': ' + p.note : ''), 3); if (CP.guide) CP.guide.speak(k[1] + ' ahead' + (p.note ? ', ' + p.note : '') + '.');
    });
  }
  function markSheet(at) {
    const v = sess(), tid = (v && v.team) || share().team;
    if (!tid) { A().sheet('<h3>Mark a place</h3><p class="dim">Places and hazards are shared with a team. Turn on Group ride in Share this ride and pick a team.</p><button class="btn" id="mkNo">Close</button>'); $('#mkNo').onclick = A().closeSheet; return; }
    const s = CP.ride.state(), f = at || (s.rec && s.rec.lastFix);
    if (!f || f.lat == null) { A().toast('Waiting for GPS'); return; }
    let kind = 'pothole';
    A().sheet('<h3>Mark this spot</h3><p class="dim">Everyone in the team sees it on their map and gets a warning near a hazard.</p><div class="kgrid" id="mkK">' + KINDS.map(k => '<button data-k="' + k[0] + '" aria-pressed="' + (k[0] === kind) + '"><span>' + k[2] + '</span>' + k[1] + '</button>').join('') + '</div><label class="dim" for="mkNote">Note (optional)</label><input class="field" id="mkNote" maxlength="80" placeholder="Deep, on the right side"><div class="row"><button class="btn" id="mkNo">Cancel</button><button class="btn pri" id="mkOk">Save</button></div>');
    $$('#mkK button').forEach(b => { b.onclick = () => { kind = b.dataset.k; $$('#mkK button').forEach(x => x.setAttribute('aria-pressed', x === b)); }; });
    $('#mkNo').onclick = A().closeSheet;
    $('#mkOk').onclick = () => {
      const p = { id: rid('t'), kind, lat: +f.lat.toFixed(6), lon: +f.lon.toFixed(6), note: ($('#mkNote').value || '').trim().slice(0, 80), byName: 'You', canDelete: true, at: now() };
      placesOf(tid).unshift(p); L.warned[p.id] = 1;
      const cur = sess();
      if (cur && cur.team === tid && !cur.ended) { cur.pq.push(p); A().save(); pump(0); }
      else post('/api/teams/' + tid + '/places', { kind: p.kind, lat: p.lat, lon: p.lon, note: p.note }, CP.riders.accountFor(CP.riders.cur()).tok).then(j => { if (j.id) p.id = j.id; else A().toast('Could not save the place'); A().save(); }).catch(() => A().toast('Saving a place needs a connection'));
      A().save(); A().closeSheet(); paintMap(); A().toast((KIND[kind])[1] + ' marked');
    };
  }

  /* ---------- quick messages ---------- */
  function msgSheet() {
    const v = sess(); if (!v || !v.team) return;
    A().sheet('<h3>Message ' + U.esc(v.tname || 'the team') + '</h3><div class="qgrid">' + QUICK.map(q => '<button class="btn" data-q="' + U.esc(q) + '">' + U.esc(q) + '</button>').join('') + '</div>' +
      (L.msgs.length ? '<div class="list qlog">' + L.msgs.slice(-6).reverse().map(m => '<div class="item"><span class="l"><b>' + U.esc(m.me ? 'You' : m.name) + ': ' + U.esc(m.text) + '</b><small>' + ago(now() - m.at) + '</small></span></div>').join('') + '</div>' : '') +
      '<p></p><button class="btn" id="qNo">Close</button>');
    $('#qNo').onclick = A().closeSheet;
    $$('#sheetBody [data-q]').forEach(b => { b.onclick = () => sendMsg(b.dataset.q); });
  }
  function sendMsg(text) {
    const v = sess(); if (!v || !v.team) return;
    const m = { id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), text };
    v.mq.push(m); L.seen[m.id] = 1; L.msgs.push({ id: m.id, name: v.name, text, at: now(), me: true }); A().save(); A().closeSheet(); A().toast('Sent: ' + text); pump(0);
  }

  /* ---------- sharing the LiveTrack link ---------- */
  function shareLink(first) {
    const v = sess(); if (!v) return;
    if (!v.url) { A().toast(navigator.onLine === false ? 'LiveTrack starts when you have signal' : 'LiveTrack is starting…'); return; }
    A().sheet('<h3>LiveTrack is on</h3><p class="dim">' + (first ? 'Send this link to family so they can watch your ride on a map.' : 'Anyone with this link can watch your ride.') + '</p><input class="field" id="lkUrl" readonly value="' + U.esc(v.url) + '"><div class="row"><button class="btn" id="lkNo">' + (first ? 'Not now' : 'Close') + '</button><button class="btn" id="lkCopy">Copy</button><button class="btn pri" id="lkShare">Share</button></div>');
    $('#lkNo').onclick = A().closeSheet;
    $('#lkCopy').onclick = () => { const i = $('#lkUrl'); i.select(); try { (navigator.clipboard ? navigator.clipboard.writeText(v.url) : Promise.reject()).then(() => A().toast('Link copied'), () => { document.execCommand('copy'); A().toast('Link copied'); }); } catch (e) { A().toast('Select the link and copy it'); } };
    $('#lkShare').onclick = () => { if (navigator.share) navigator.share({ title: 'Watch my ride', text: v.name + ' is riding. Watch live on CrankPulse:', url: v.url }).catch(() => {}); else $('#lkCopy').click(); };
  }
  function moreItems() {
    const v = sess(), out = [];
    if (v && !v.ended && v.pub) out.push(['mLink', 'Share the LiveTrack link', 'Family can watch you live']);
    if (v && !v.ended && v.team) out.push(['mMsg', 'Message the group', QUICK.slice(0, 3).join(', ') + '…']);
    out.push(['mMark', 'Mark a hazard here', 'Pothole, closure, gravel… for your team']);
    return out;
  }
  function bindMore() { if ($('#mLink')) $('#mLink').onclick = () => shareLink(false); if ($('#mMsg')) $('#mMsg').onclick = msgSheet; if ($('#mMark')) $('#mMark').onclick = () => markSheet(); }

  /* ---------- the Teams tab: who is riding now, and the team's places ---------- */
  function teamCard(el, tid, tok) {
    if (!el) return;
    call('/api/teams/' + tid + '/live', {}, tok).then(j => {
      if (!el.isConnected || !j.riders) return;
      const rs = j.riders, n = placesOf(tid).length;
      el.innerHTML = '<div class="card"><h2>Riding now</h2>' + (rs.length ? '<div class="list">' + rs.map(r => '<button class="item" data-lw="' + U.esc(r.live) + '"><span class="l"><b>' + U.esc(r.me ? 'You' : r.name) + '</b><small>' + (r.s ? U.dist(r.s.dist) + ' km · ' : '') + 'updated ' + ago(j.now - r.upd) + '</small></span><span class="r">Watch ›</span></button>').join('') + '</div>' : '<p class="dim" style="margin:0">Nobody is on a group ride right now.</p>') +
        '<button class="btn" id="tmPl" style="margin-top:12px">Places and hazards' + (n ? ' (' + n + ')' : '') + '</button></div>';
      $$('[data-lw]', el).forEach(b => { b.onclick = () => { location.href = '/l/' + b.dataset.lw; }; });
      $('#tmPl').onclick = () => placesSheet(tid, tok);
    }).catch(() => {});
    call('/api/teams/' + tid + '/places', {}, tok).then(j => { if (j.places) { st().places = st().places || {}; st().places[tid] = j.places; A().save(); const b = $('#tmPl'); if (b) b.textContent = 'Places and hazards' + (j.places.length ? ' (' + j.places.length + ')' : ''); } }).catch(() => {});
  }
  function placesSheet(tid, tok) {
    const ps = placesOf(tid);
    A().sheet('<h3>Places and hazards</h3>' + (ps.length ? '<div class="hmap" id="plMap"></div><div class="list">' + ps.map(p => { const k = KIND[p.kind] || KIND.other; return '<div class="item"><span class="l"><b>' + k[2] + ' ' + U.esc(k[1]) + '</b><small>' + U.esc((p.note ? p.note + ' · ' : '') + 'by ' + (p.byName || 'Rider') + (p.at ? ' · ' + new Date(p.at).toLocaleDateString() : '')) + '</small></span>' + (p.canDelete ? '<button class="mini" data-pd="' + U.esc(p.id) + '" aria-label="Delete">✕</button>' : '') + '</div>'; }).join('') + '</div>' : '<p class="dim">No places yet. During a group ride, tap More, then Mark a hazard here.</p>') + '<p></p><button class="btn" id="plNo">Close</button>');
    $('#plNo').onclick = A().closeSheet;
    $$('#sheetBody [data-pd]').forEach(b => { b.onclick = () => call('/api/teams/' + tid + '/places/' + b.dataset.pd, { method: 'DELETE' }, tok).then(j => { if (j.ok || j._status === 404) { st().places[tid] = ps.filter(p => p.id !== b.dataset.pd); A().save(); placesSheet(tid, tok); } else A().toast('Could not delete it'); }).catch(() => A().toast('Deleting needs a connection')); });
    const mc = $('#plMap'); if (mc) CP.map.create(mc, { follow: false }).then(m => { if (!m) return; if (!mc.isConnected) return m.destroy(); m.setMarks('places', ps.map(p => ({ lat: p.lat, lon: p.lon, cls: 'mplace' + (WARN[p.kind] ? ' warn' : ''), html: (KIND[p.kind] || KIND.other)[2], size: [28, 28] }))); m.fitAll(ps.map(p => [p.lat, p.lon])); }).catch(() => { mc.remove(); });
  }

  /* ---------- the LiveTrack page (/l/<id>): no sign-in for a public link ---------- */
  function viewer(app, id) {
    const V = L.viewer = { id, pts: [], gen: null, n: 0, map: null, timer: null, last: null };
    app.innerHTML = '<div class="lvw"><div class="lvh"><h1><img class="tlogo" src="/icon.svg" alt="">Crank<b>Pulse</b> <span>LiveTrack</span></h1><div class="lvn" id="lvN">Loading…</div><div class="lvs" id="lvS"></div></div><div class="lvm" id="lvMap"></div><div class="lvg" id="lvG"></div></div>';
    CP.map.create($('#lvMap'), { follow: true }).then(m => { if (!m) return; V.map = m; m.setTrack(V.pts.map(p => ({ lat: p[1], lon: p[2] }))); const l = V.pts[V.pts.length - 1]; if (l) m.setPos(l[1], l[2]); m.onFree(() => {}); }).catch(() => { $('#lvMap').innerHTML = '<p class="dim" style="padding:24px;text-align:center">The map needs a connection.</p>'; });
    const cell = (l, v) => '<div class="st"><span class="lb">' + l + '</span><b class="big">' + v + '</b></div>';
    const get = () => {
      const q = V.gen == null ? '' : '?from=' + V.n + '&gen=' + V.gen;
      fetch('/api/live/' + id + q, { cache: 'no-store', headers: st().token ? { Authorization: 'Bearer ' + st().token } : {} }).then(r => r.json().then(j => { j._status = r.status; return j; })).then(j => {
        if (j._status === 404) { $('#lvN').textContent = 'This LiveTrack link is not right, or it has ended.'; $('#lvN').className = 'lvn msg'; $('#lvS').textContent = 'Links stop working 3 days after the ride.'; return; }
        if (!j.id) throw new Error();
        if (j.from === 0) V.pts = j.pts; else V.pts = V.pts.concat(j.pts); V.gen = j.gen; V.n = j.n; V.last = j;
        $('#lvN').textContent = j.name || 'Rider'; $('#lvN').className = 'lvn';
        const s = j.s || {}, live = !j.ended && j.now - j.upd < 5 * 60000;
        const ss = $('#lvS'); ss.textContent = j.ended ? 'Ride ended ' + ago(j.now - j.ended) : (live ? '● Riding now · updated ' + ago(j.now - j.upd) : 'No update for ' + ago(j.now - j.upd).replace(' ago', '') + '. The phone may have no signal.'); ss.className = 'lvs ' + (j.ended ? '' : live ? 'ok' : 'bad');
        $('#lvG').innerHTML = '<div class="stats2">' + cell('Distance', U.dist(s.dist) + ' km') + cell('Ride time', U.time(s.timer)) + cell('Speed', U.speed(s.spd) + ' km/h') + cell('Climbed', U.int(s.asc) + ' m') + (s.hr != null ? cell('Heart rate', U.int(s.hr) + ' bpm') : '') + (s.pwr != null ? cell('Power', U.int(s.pwr) + ' W') : '') + (s.bat != null ? cell('Phone battery', U.int(s.bat) + '%') : '') + cell('Started', U.clock(j.started)) + '</div>';
        $$('#lvG .big').forEach(e => A().fit(e, 12)); A().fit($('#lvN'), 14);
        if (V.map) { V.map.setTrack(V.pts.map(p => ({ lat: p[1], lon: p[2] }))); const l = V.pts[V.pts.length - 1]; if (l) V.map.setPos(l[1], l[2]); }
        if (j.ended) { clearInterval(V.timer); V.timer = null; if (V.map) V.map.fit(); }
      }).catch(() => { $('#lvS').textContent = 'No connection. Trying again…'; $('#lvS').className = 'lvs bad'; });
    };
    get(); V.timer = setInterval(get, 15000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && V.timer) get(); });
  }

  CP.live = { idleItem, bindIdle, shareSheet, begin, resume, end, fix, tick, pill, onMap, offMap, moreItems, bindMore, msgSheet, sendMsg, markSheet, loadPlaces, teamCard, placesSheet, viewer, shareLink, QUICK, KINDS, state: () => L, pump };
})(typeof window !== 'undefined' ? window : globalThis);
