/* CrankPulse riding area: a circle a rider should stay in (good for kids riding round the neighbourhood).
   Set on the rider's own phone (Settings, Safety and navigation, Riding area): the middle is where the phone is, and the size
   is 300 m to 5 km. Riding out of it for 15 s: a beep, a message and a voice on that phone ("You have left your riding area"),
   and, if chosen, a notification on the family phones that get this rider's alerts, with where they are. Coming back in
   tells them too. At most 3 notifications a ride. No emails are sent for this. */
(function (root) {
  const CP = root.CP = root.CP || {};
  const U = CP.u, A = () => CP.app, S = () => CP.ride.cfg();
  const $ = (s, r) => (r || document).querySelector(s);
  const now = () => (root.__cpNow ? root.__cpNow() : Date.now());
  const SIZES = [[300, '300 m'], [500, '500 m'], [1000, '1 km'], [2000, '2 km'], [5000, '5 km']];
  const Z = { out: false, since: 0, inSince: 0, sent: 0, said: false, q: [], qT: null, busy: false };
  const area = () => { const a = S().area; return a && typeof a === 'object' && isFinite(a.lat) && isFinite(a.lon) ? a : null; };
  const size = r => (SIZES.find(x => x[0] === r) || [r, U.dist(r) + ' km'])[1];
  const rider = () => CP.riders.get(CP.ride.state().who || CP.riders.cur());
  const fam = () => +((rider() || {}).fam) || 0;

  /* ---------- telling the family phones (tried again every 30 s with no signal) ---------- */
  function tell(kind) {
    const a = area(); if (!a || !a.fam || !fam()) return; if (kind === 'area') { if (Z.sent >= 3) return; Z.sent++; }
    const f = CP.ride.state().rec && CP.ride.state().rec.lastFix, v = A().st().live;
    Z.q.push({ kind, rider: CP.riders.name(rider()), contacts: [], lat: f ? +f.lat.toFixed(5) : undefined, lon: f ? +f.lon.toFixed(5) : undefined, live: v && v.id && v.pub ? v.id : undefined }); flush();
  }
  /* one at a time, oldest first */
  function flush() {
    clearTimeout(Z.qT); const b = Z.q[0]; if (!b || Z.busy) return; Z.busy = true;
    CP.sync.call('/api/alert', { method: 'POST', body: JSON.stringify(b) }, CP.riders.accountFor(rider() ? rider().id : 'me').tok).then(j => {
      Z.busy = false;
      if (j.ok || j._status === 400 || j._status === 401 || j._status === 429) { Z.q.shift(); flush(); return; }
      throw new Error();
    }).catch(() => { Z.busy = false; Z.qT = setTimeout(flush, 30000); });
  }

  /* ---------- the ride ---------- */
  function begin() { Object.assign(Z, { out: false, since: 0, inSince: 0, sent: 0, said: false }); }
  function tick(v, t) {
    const a = area(), f = CP.ride.state().rec && CP.ride.state().rec.lastFix; if (!a || !a.on || !f || v.status !== 'recording') return;
    const d = CP.geo.dist(a.lat, a.lon, f.lat, f.lon);
    if (!Z.out) {
      if (d > a.r + 25) { if (!Z.since) Z.since = t; if (t - Z.since >= 15000) { Z.out = true; Z.inSince = 0; CP.ride.alert('🧭 You have left your riding area. Please head back.', 3); if (CP.guide) CP.guide.speak('You have left your riding area. Please head back.', { update: true }); tell('area'); } }
      else Z.since = 0;
    } else if (d < a.r - 25) {
      if (!Z.inSince) Z.inSince = t;
      if (t - Z.inSince >= 10000) { Z.out = false; Z.since = 0; A().toast('🧭 Back in your riding area'); if (CP.guide) CP.guide.speak('Back in your riding area.', { update: true }); if (Z.sent) tell('back'); }
    } else Z.inSince = 0;
  }

  /* ---------- Settings, Safety and navigation ---------- */
  function item() { const a = area(); return '<button class="item" id="sfArea"><span class="l"><b>Riding area</b><small>Warn when riding out of an area. Good for kids</small></span><span class="r">' + (a && a.on ? size(a.r) : 'Off') + '</span></button>'; }
  function sheet(msg) {
    const a = area() || { on: false, r: 1000, fam: true }, hasFam = fam() > 0;
    A().sheet('<h3>Riding area</h3><p class="dim">Set this on the phone of the rider who should stay close, standing at home (or where they ride). Riding out of the circle warns them, and can tell your family phones.</p>' +
      (a.lat != null ? '<p>Middle: <a href="https://www.openstreetmap.org/?mlat=' + a.lat + '&mlon=' + a.lon + '#map=15/' + a.lat + '/' + a.lon + '" target="_blank" rel="noopener">' + a.lat.toFixed(4) + ', ' + a.lon.toFixed(4) + '</a></p>' : '<p class="dim">No middle set yet.</p>') +
      '<button class="btn" id="arHere">📍 Use where I am now</button><div class="err" id="arErr">' + U.esc(msg || '') + '</div>' +
      '<p class="dim">How far from the middle</p><div class="tx" id="arR">' + SIZES.map(x => '<button data-ar="' + x[0] + '" aria-pressed="' + (a.r === x[0]) + '">' + x[1] + '</button>').join('') + '</div>' +
      '<div class="list"><button class="item" id="arFam" aria-pressed="' + !!a.fam + '"><span class="l"><b>Tell family phones</b><small>' + (hasFam ? 'A notification when ' + U.esc(CP.riders.name(rider())) + ' leaves or comes back' : 'Set up Alerts on family phones first') + '</small></span><span class="r">' + (a.fam && hasFam ? 'On' : 'Off') + '</span></button>' +
      '<button class="item" id="arOn" aria-pressed="' + !!a.on + '"><span class="l"><b>Riding area alert</b></span><span class="r">' + (a.on ? 'On' : 'Off') + '</span></button></div><p></p><button class="btn pri" id="arOk">Done</button>');
    const put = o => { S().area = Object.assign({}, area() || { on: false, r: 1000, fam: true }, o); A().save(); };
    $('#arHere').onclick = () => {
      const R = CP.ride.state(), f = R.rec && R.rec.lastFix;
      const use = (lat, lon) => { put({ lat: +lat.toFixed(5), lon: +lon.toFixed(5), on: true }); sheet(); A().toast('Riding area set here'); };
      if (f && now() - (f.t || 0) < 120000) return use(f.lat, f.lon);
      if (!navigator.geolocation || !navigator.geolocation.getCurrentPosition) return sheet('This phone cannot give a location.');
      $('#arErr').textContent = 'Finding where you are…';
      navigator.geolocation.getCurrentPosition(p => use(p.coords.latitude, p.coords.longitude), () => sheet('Location is off for CrankPulse. Turn it on in the phone settings.'), { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
    };
    document.querySelectorAll('[data-ar]').forEach(b => { b.onclick = () => { put({ r: +b.dataset.ar }); sheet(); }; });
    $('#arFam').onclick = () => { if (!hasFam) { A().toast('First: Alerts on family phones, in Settings', 3500); return; } put({ fam: !(area() || {}).fam }); sheet(); };
    $('#arOn').onclick = () => { if (!area() || area().lat == null) return sheet('Tap Use where I am now first.'); put({ on: !area().on }); sheet(); };
    $('#arOk').onclick = () => { A().closeSheet(); A().render(); };
  }
  function bind() { const b = $('#sfArea'); if (b) b.onclick = () => sheet(); }
  CP.area = { begin, tick, item, bind, sheet, state: () => Z, SIZES };
})(typeof window !== 'undefined' ? window : globalThis);
