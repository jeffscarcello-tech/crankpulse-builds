/* CrankPulse ride screen: GPS watching, the swipeable data pages, controls, alerts, crash recovery, and the riding settings. */
(function (root) {
  const CP = root.CP = root.CP || {};
  const U = CP.u, A = () => CP.app;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [].slice.call((r || document).querySelectorAll(s));
  const now = () => (root.__cpNow ? root.__cpNow() : Date.now());
  const DEFAULTS = { mapSimple: false, profile: 'road', weight: 75, autoPause: true, autoLapKm: 0, autoLapStart: false, autoScroll: 0, sound: true, remind: { time: 0, dist: 0, eat: 0, drink: 0, kcal: 0 }, pages: {},
    radar: null, gears: null,
    ftp: 200, maxHr: 190, ftpAt: 0, maxHrAt: 0, look: null, birth: 0, sex: '', restHr: 0, exp: '', bike: '', bikeKg: 0, care: null, tyre: null, area: null, check: null, packGap: 200, stopKinds: null, wheel: 2105, sensors: [], alerts: { hrLo: 0, hrHi: 0, pwrLo: 0, pwrHi: 0, cadLo: 0, cadHi: 0 }, workouts: [], wkId: '', trainer: { mode: 'erg', erg: 150, level: 30, sim: 0 } };
  /* the riding settings, filled in with defaults in place (always the same object, so S().x = f(S().y) is safe) */
  function S() {
    const st = A().st(), r = st.ride && typeof st.ride === 'object' ? st.ride : (st.ride = {});
    for (const k of Object.keys(DEFAULTS)) if (r[k] === undefined || r[k] === null) r[k] = JSON.parse(JSON.stringify(DEFAULTS[k]));
    ['remind', 'alerts', 'trainer'].forEach(k => { for (const j of Object.keys(DEFAULTS[k])) if (r[k][j] === undefined) r[k][j] = DEFAULTS[k][j]; });
    return r;
  }
  const pagesFor = p => (S().pages[p] && S().pages[p].length ? S().pages[p] : CP.defaultPages(p, S().sensors.length > 0));
  /* the pages of the ride in progress: the workout and trainer pages come first when they apply */
  const ridePages = () => (R.wk ? [{ t: 'workout' }] : []).concat(CP.guide ? CP.guide.pages() : []).concat(S().sensors.some(x => x.kind === 'trainer') ? [{ t: 'trainer' }] : []).concat(pagesFor(profile()).filter(p => !(p.t === 'map' && CP.helpers && CP.helpers.saving())));
  const R = { who: null, wk: null, rng: {}, rec: null, watch: null, gps: { state: 'idle', acc: null }, ticker: null, wake: null, pg: 0, map: null, cells: [], al: {}, lastSave: 0, lastElev: 0, scrollT: null, mounted: false, recover: null, ctlKey: '', sunAt: 0, sun: null, battery: null, touchT: 0, hiddenAt: 0, profile: null, mapN: 0 };
  const GPS_PROFILE = p => CP.profiles[p].gps !== false;

  function opts(p) { const s = S(); p = p || profile(); return { weightKg: s.weight, autoPause: s.autoPause, autoLapM: s.autoLapKm * 1000, autoLapPos: !!s.autoLapStart, indoor: !GPS_PROFILE(p), ftp: s.ftp, maxHr: s.maxHr,
    age: CP.profile ? CP.profile.age(s) : 0, sex: s.sex || '', restHr: s.restHr || 0, bikeKg: CP.profile ? CP.profile.bikeKg(s) : 0, ebike: s.bike === 'ebike' }; }
  function newRec(pre, p) { const r = new CP.Recorder(opts(p)); if (pre) r.pre = pre; return r; }
  function active() { return !!R.rec && R.rec.status !== 'idle' && R.rec.status !== 'stopped'; }
  function profile() { return R.profile || S().profile; }

  /* ---------- GPS ---------- */
  function gpsOn() {
    if (R.watch != null) return;
    if (!navigator.geolocation) { R.gps = { state: 'none', acc: null }; return; }
    if (R.gps.state !== 'ok') R.gps = { state: 'wait', acc: null };
    R.watch = navigator.geolocation.watchPosition(onPos, onErr, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
  }
  function gpsOff() { if (R.watch != null) { try { navigator.geolocation.clearWatch(R.watch); } catch (e) {} R.watch = null; } }
  function onPos(p) {
    const c = p.coords, f = { t: p.timestamp || now(), lat: c.latitude, lon: c.longitude, alt: c.altitude == null ? undefined : c.altitude, acc: c.accuracy, spd: c.speed == null ? undefined : c.speed };
    R.gps = { state: 'ok', acc: c.accuracy };
    if (!R.rec) R.rec = newRec();
    const n = R.rec.points.length; R.rec.fix(f);
    if (R.map) { if (R.rec.points.length > n) R.mapDirty = true; if (!R.swiping && shown('#rMap')) mapCatchUp(); }   // the map is drawn only while it is on screen (saves battery on long rides)
    if (active()) { if (CP.guide) CP.guide.fix(f); if (CP.live) CP.live.fix(f); }
    else if (CP.outside) { const w = document.getElementById('wxIdle'); if (w && !w.firstChild && !w.dataset.ask) { w.dataset.ask = '1'; CP.outside.bindIdle(); } }
    paintGps();
  }
  function onErr(e) { R.gps = { state: e && e.code === 1 ? 'denied' : 'wait', acc: null }; paintGps(); }
  function gpsText() {
    const g = R.gps, a = g.acc;
    if (g.state === 'denied') return { cls: 'bad', short: 'No location', long: 'Location is off for this app. On iPhone: Settings, Privacy & Security, Location Services, then turn it on for your browser (or for CrankPulse).' };
    if (g.state === 'none') return { cls: 'bad', short: 'No GPS', long: 'This browser cannot give a location.' };
    if (g.state !== 'ok') return { cls: 'wait', short: 'GPS…', long: 'Looking for GPS. A clear view of the sky helps.' };
    const m = Math.round(a);
    return a <= 12 ? { cls: 'good', short: 'GPS ±' + m + ' m', long: 'GPS ready (±' + m + ' m)' } : a <= 35 ? { cls: 'ok', short: 'GPS ±' + m + ' m', long: 'GPS is OK (±' + m + ' m). It gets better after a minute outside.' } : { cls: 'weak', short: 'GPS ±' + m + ' m', long: 'GPS is weak (±' + m + ' m). Wait a little for a better fix.' };
  }
  function paintGps() {
    const t = gpsText(), a = $('#rGps'), b = $('#gpsLine');
    if (a) { a.textContent = profile() && !GPS_PROFILE(profile()) ? 'Indoor' : t.short; a.className = 'gps ' + (GPS_PROFILE(profile()) ? t.cls : 'good'); }
    if (b) { b.textContent = GPS_PROFILE(S().profile) ? t.long : 'Indoor ride: no GPS needed. Time and calories are recorded.'; b.className = 'gpsl ' + (GPS_PROFILE(S().profile) ? t.cls : 'good'); }
  }

  /* ---------- sound, wake lock, vibration ---------- */
  function beep(n) {
    try {
      const C = root.AudioContext || root.webkitAudioContext; if (!C) return;
      R.ac = R.ac || new C(); const ac = R.ac; if (ac.state === 'suspended') ac.resume();
      const t0 = ac.currentTime;
      for (let i = 0; i < n; i++) { const o = ac.createOscillator(), g = ac.createGain(), s = t0 + i * 0.22; o.frequency.value = i % 2 ? 1320 : 990; g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(0.4, s + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, s + 0.18); o.connect(g); g.connect(ac.destination); o.start(s); o.stop(s + 0.2); }
    } catch (e) {}
  }
  function wakeOn() { try { if (navigator.wakeLock && !R.wake) navigator.wakeLock.request('screen').then(w => { R.wake = w; w.addEventListener('release', () => { R.wake = null; }); }).catch(() => {}); } catch (e) {} }
  function wakeOff() { try { if (R.wake) { R.wake.release().catch(() => {}); R.wake = null; } } catch (e) {} }
  function buzz() { try { if (navigator.vibrate) navigator.vibrate([200, 100, 200]); } catch (e) {} }

  /* ---------- the ride screen ---------- */
  const cellHtml = id => { const f = CP.fields.by(id); return '<div class="cell" data-f="' + id + '"><div class="lb">' + U.esc(f.name) + '</div><div class="vl"><span>' + U.NA + '</span></div><div class="un">' + U.esc(f.unit) + '</div></div>'; };
  function pageHtml(p) {
    if (p.t === 'map') return '<div class="mapw"><div class="mapc" id="rMap"></div><div class="mapb"><button data-z="1" aria-label="Zoom in">+</button><button data-z="-1" aria-label="Zoom out">−</button><button id="mMove" aria-label="Move the map" aria-pressed="false">✋</button><button id="mRe" aria-label="Centre on me" hidden>◎</button></div></div>';
    if (p.t === 'workout') return CP.coach.workoutPage();
    if (p.t === 'nav' || p.t === 'climb') return CP.guide.pageHtml(p);
    if (p.t === 'trainer') return CP.coach.trainerPage();
    if (p.t === 'elev') return '<div class="elw"><canvas class="elc"></canvas><div class="elt" id="rElT"></div></div>';
    return '<div class="grid g' + p.n + '">' + CP.cells(p).map(cellHtml).join('') + '</div>';
  }
  function fitCell(c) {
    if (R.swiping) { R.fitLater = true; return; }   // measured again once the pages stop moving
    const box = c.el, vl = c.vs.parentNode, w = box.clientWidth - 14, h = box.clientHeight - 38;
    if (w <= 0 || h <= 0) return;
    let fs = Math.max(14, Math.min(h * 0.86, w * 0.9, 150)); vl.style.fontSize = fs + 'px';
    const sw = c.vs.getBoundingClientRect().width; if (sw > w) { fs = Math.max(10, Math.floor(fs * w / sw)); vl.style.fontSize = fs + 'px'; }
  }
  function fitAll() { R.cells.forEach(c => { c.len = c.txt ? c.txt.length : -1; fitCell(c); }); CP.coach.refit(); }

  /* Changing screens: a short swipe anywhere on the ride screen turns the page, over numbers, the map and the charts alike.
     v0.15.1: the pages sit in one strip (.trk) that only this code moves, with a transform. Before, they were also a scrolling
     area of the phone's own, and the two could fight over a swipe; and only the first finger on the screen counted, so a thumb
     resting on it (or a touch the phone never ended) made every swipe do nothing. Now the newest finger is followed, whatever
     else is touching. A fifth of the screen, or a quick flick of 30 px, is enough. Up-and-down drags and pinches are left alone. */
  function swipe(pgs, trk) {
    const pn = () => performance.now(), n = () => trk.children.length, w = () => pgs.clientWidth || 1;
    const F = { id: null, on: false, block: 0 }; let raf = 0, restT = 0, lostT = 0;
    const put = (i, d, ms) => { trk.style.transition = ms ? 'transform ' + ms + 'ms cubic-bezier(.2,.8,.25,1)' : 'none'; trk.style.transform = 'translate3d(calc(' + (-100 * i) + '% + ' + d + 'px),0,0)'; };
    const at = () => trk.getBoundingClientRect().left - pgs.getBoundingClientRect().left;   // where the strip is seen now, also part way through a glide
    function rest() {
      clearTimeout(restT); if (!pgs.isConnected) return; put(R.pg, 0, 0); R.swiping = false;
      if (R.fitLater) { R.fitLater = false; fitAll(); } if (shown('#rMap')) mapCatchUp(); if (shown('.elc')) R.lastElev = 0;
    }
    /* go to a page: the glide keeps the speed of the flick (v, px per ms) */
    function go(i, v, quick) {
      if (!pgs.isConnected) return; i = Math.max(0, Math.min(n() - 1, i)); const off = Math.abs(at() + i * w());
      if (i !== R.pg) { R.pg = i; lockMap(); $$('#rDots button').forEach((b, k) => b.setAttribute('aria-current', k === i)); }
      if (quick || off < 1) return rest();
      const ms = Math.round(Math.max(160, Math.min(380, off / Math.max(0.9, Math.abs(v || 0)) * 1.6)));
      void trk.offsetWidth; R.swiping = true; put(i, 0, ms); clearTimeout(restT); restT = setTimeout(rest, ms + 30);
    }
    function begin(id, x, y) { Object.assign(F, { id, on: false, x, y, dx: 0, want: 0, hx: [[pn(), x]] }); }
    /* true when this move belongs to a swipe */
    function move(x, y) {
      const dx = x - F.x, dy = y - F.y;
      if (!F.on) {
        if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 0.85) return false;
        F.on = true; F.x = x - (dx > 0 ? 4 : -4); F.base = at(); clearTimeout(restT); R.swiping = true;   // a page still gliding is caught where it is
      }
      F.dx = x - F.x; let p = F.base + F.dx; const lo = -(n() - 1) * w(); if (p > 0) p /= 3; if (p < lo) p = lo + (p - lo) / 3;   // a gentle stretch past the first and last screens
      F.want = p; F.hx.push([pn(), x]); while (F.hx.length > 2 && pn() - F.hx[0][0] > 120) F.hx.shift();
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (F.on) put(0, F.want, 0); });   // once a frame, however often the finger reports
      clearTimeout(lostT); lostT = setTimeout(finish, 3000);   // a touch the phone never ends must not leave the pages half way
      return true;
    }
    /* the finger is up, or the phone took the touch away: the same rule for both, so a long enough swipe always counts */
    function finish() {
      clearTimeout(lostT); if (raf) { cancelAnimationFrame(raf); raf = 0; } const on = F.on; F.id = null; F.on = false; if (!on) return; R.touchT = now(); put(0, F.want, 0);
      const h = F.hx[0], z = F.hx[F.hx.length - 1], v = pn() - z[0] > 90 ? 0 : (z[1] - h[1]) / Math.max(16, z[0] - h[0]), W = w();
      go(R.pg + (F.dx < -W * 0.2 || (F.dx < -30 && v < -0.3) ? 1 : F.dx > W * 0.2 || (F.dx > 30 && v > 0.3) ? -1 : 0), v);
    }
    /* fingers. Moves are heard on the thing that was touched, so they keep coming even if it is redrawn in the meantime */
    const inMap = t => { const m = $('#rMap'); return !!m && m.contains(t.target); }, seen = {}, KEYS = ['touchmove', 'touchend', 'touchcancel'];
    const mine = e => Array.prototype.find.call(e.changedTouches, t => t.identifier === F.id);
    const hear = e => { const t = mine(e); if (e.type === 'touchmove') { if (t && move(t.clientX, t.clientY) && e.cancelable) e.preventDefault(); return; }
      for (const c of e.changedTouches) delete seen[c.identifier]; if (t) finish();
      if (!e.targetTouches.length) KEYS.forEach(k => e.currentTarget.removeEventListener(k, hear)); };
    pgs.addEventListener('touchstart', e => {
      R.touchT = now(); const t = e.changedTouches[0], T = pn(), live = Array.prototype.map.call(e.touches, o => String(o.identifier));
      Object.keys(seen).forEach(k => { if (!live.includes(k)) delete seen[k]; });
      const near = live.some(k => k !== String(t.identifier) && T - (seen[k] || 0) < 300 && seen[k]);
      for (const c of e.changedTouches) seen[c.identifier] = T;
      KEYS.forEach(k => e.target.addEventListener(k, hear, { passive: false }));
      if (F.on && live.includes(String(F.id))) return;                                        // busy with a swipe: another finger changes nothing
      if (F.on) finish();                                                                     // that finger is gone, though the phone never said so
      if (e.changedTouches.length > 1 || near) { F.id = null; return; }                       // two fingers put down together: a pinch
      if (R.map && R.map.dragging() && inMap(t)) { F.id = null; return; }                     // ✋ is on: this finger moves the map
      if (e.touches.length > 1 && inMap(t)) e.stopPropagation();                              // a thumb resting on the screen and a swipe are not a pinch of the map
      begin(t.identifier, t.clientX, t.clientY);
    }, { capture: true, passive: true });
    /* a mouse on a computer */
    pgs.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || e.button || (R.map && R.map.dragging() && inMap(e))) return; R.touchT = now(); begin('m', e.clientX, e.clientY); });
    pgs.addEventListener('pointermove', e => { if (F.id !== 'm' || e.pointerType !== 'mouse') return; if (move(e.clientX, e.clientY)) { F.block = pn(); try { pgs.setPointerCapture(e.pointerId); } catch (x) {} } });
    for (const k of ['pointerup', 'pointercancel']) pgs.addEventListener(k, e => { if (F.id === 'm' && e.pointerType === 'mouse') { if (F.on) F.block = pn(); finish(); } });
    pgs.addEventListener('click', e => { if (pn() - F.block < 350) { e.stopPropagation(); e.preventDefault(); } }, true);   // a mouse drag that ends on a button does not press it
    /* VoiceOver or a keyboard can bring something on another page into view: turn that into a real page change */
    pgs.addEventListener('scroll', () => { const k = Math.round(pgs.scrollLeft / w()); pgs.scrollLeft = 0; pgs.scrollTop = 0; if (k) go(R.pg + k, 0, true); });
    put(R.pg, 0, 0); R.go = go; R.dragging = () => F.on;
  }
  /* the map goes back to following you, and one-finger swipes turn the page again */
  /* is this part of the ride screen on the screen now (its page is the one showing, and the app is not hidden)? */
  function shown(sel) {
    if (document.hidden) return false; const e = $(sel), pgs = $('#rPages'); if (!e) return false; if (!pgs) return true;
    const pg = e.closest('.pg'); return !pg || +pg.dataset.i === R.pg;
  }
  /* bring the map up to date: the new part of the track (all of it after a while away), and where you are */
  function mapCatchUp() {
    const m = R.map, P = R.rec && R.rec.points; if (!m || !P) return; const f = R.rec.lastFix;
    if (R.mapDirty) { const k = R.mapDrawn || 0; if (P.length - k > 1 || !k) m.setTrack(P); else m.addPoint(P[P.length - 1].lat, P[P.length - 1].lon); R.mapDrawn = P.length; R.mapDirty = false; }
    if (f) m.setPos(f.lat, f.lon);
  }
  function lockMap() { if (!R.map || !R.map.dragging()) return; R.map.drag(false); R.map.recenter(); const mv = $('#mMove'), re = $('#mRe'); if (mv) mv.setAttribute('aria-pressed', 'false'); if (re) re.hidden = true; }

  function mount(app) {
    const pages = ridePages();
    R.mapN = 0;
    const rdr = CP.radar ? CP.radar.stripHtml() : '';
    app.innerHTML = '<div class="rs' + (rdr ? ' hasr' : '') + '">' + rdr + '<div class="rtop"><span id="rGps" class="gps"></span><span id="rSt" class="rstat"></span><span id="rLive" class="lpill" hidden></span><span id="rClk" class="rclk"></span><button id="rMore" class="rmore" aria-label="More">•••</button></div>' +
      '<div class="pages" id="rPages"><div class="trk">' + pages.map((p, i) => '<section class="pg" data-i="' + i + '">' + pageHtml(p) + '</section>').join('') + '</div></div>' +
      '<div class="rlines"><div class="rgrp" id="rGrp" hidden></div><div class="rgh" id="rGh" hidden></div></div>' +
      '<div class="dots" id="rDots">' + pages.map((p, i) => '<button data-i="' + i + '" aria-label="Screen ' + (i + 1) + '" aria-current="' + (i === R.pg) + '"></button>').join('') + '</div>' +
      '<div class="ralert" id="rAlert" hidden></div><div class="row ctl" id="rCtl"></div></div>';
    R.mounted = true; R.ctlKey = '';
    if (R.pg >= pages.length) R.pg = 0;
    R.cells = $$('.cell[data-f]', app).map(el => ({ el, def: CP.fields.by(el.dataset.f), vs: $('.vl span', el), txt: '', len: -1 }));
    const pgs = $('#rPages'); R.swiping = false; swipe(pgs, $('.trk', pgs));
    $$('#rDots button').forEach(b => { b.onclick = () => { R.touchT = now(); R.go(+b.dataset.i); }; });
    $('#rAlert').onclick = () => { $('#rAlert').hidden = true; };
    $('#rMore').onclick = () => CP.guide.moreSheet();
    const mc = $('#rMap');
    if (mc) {
      CP.map.create(mc, { drag: false }).then(m => { if (!m || !R.mounted) { if (m) m.destroy(); return; } R.map = m; m.setTrack(R.rec.points); R.mapDrawn = R.rec.points.length; R.mapDirty = false; const v = R.rec.lastFix; if (v) m.setPos(v.lat, v.lon); if (CP.guide) CP.guide.onMap(m); if (CP.outside) CP.outside.onMap(m); if (CP.live) CP.live.onMap(m);
        m.onFree(() => { const b = $('#mRe'); if (b) b.hidden = false; }); const re = $('#mRe'); if (re) re.onclick = () => { m.recenter(); re.hidden = true; lockMap(); };
        const mv = $('#mMove'); if (mv) mv.onclick = () => { if (m.dragging()) { lockMap(); return; } m.drag(true); mv.setAttribute('aria-pressed', 'true'); $('#mRe').hidden = false; A().toast('Drag the map to look around. ◎ goes back to you and to swiping.'); };
        $$('.mapb button[data-z]').forEach(b => { b.onclick = () => m.map.setZoom(m.map.getZoom() + (+b.dataset.z)); }); }).catch(() => { mc.innerHTML = '<p class="dim" style="padding:24px;text-align:center">The map needs a connection the first time. Your route is still recorded.</p>'; });
    }
    const wkS = $('#wkSkip'); if (wkS) wkS.onclick = () => { if (!R.wk) return; R.wk.player.next(R.rec.get(now()).timer / 1000); tick(); };
    const wkE = $('#wkEnd'); if (wkE) wkE.onclick = () => { if (!R.wk) return; R.wk.player.endTest(R.rec.get(now()).timer / 1000); R.wk.ended = true; A().toast('Test over. Cool down now.'); tick(); };
    CP.coach.bindTrainer();
    const v0 = R.rec.get(now()), r = S().remind; R.al = { time: r.time ? Math.floor(v0.timer / 60000 / r.time) : 0, dist: r.dist ? Math.floor(v0.distance / 1000 / r.dist) : 0, eat: r.eat ? Math.floor(v0.timer / 60000 / r.eat) : 0, drink: r.drink ? Math.floor(v0.timer / 60000 / r.drink) : 0, kcal: r.kcal ? Math.floor(v0.calories / r.kcal) : 0 };
    clearInterval(R.ticker); R.ticker = setInterval(tick, CP.helpers && CP.helpers.saving() ? 2000 : 500); if (CP.helpers) CP.helpers.paintSaver();
    clearInterval(R.scrollT); const as = S().autoScroll;
    if (as > 0) R.scrollT = setInterval(() => { if (now() - R.touchT < 10000 || !R.mounted) return; const n = $$('.pg').length; if (n < 2 || R.dragging()) return; R.go((R.pg + 1) % n); }, as * 1000);
    paintGps(); tick(true); setTimeout(fitAll, 30);
  }
  function unmount() {
    clearInterval(R.ticker); clearInterval(R.scrollT); R.ticker = R.scrollT = null; R.mounted = false; if (CP.helpers) CP.helpers.paintSaver();
    if (R.map) { if (CP.guide) CP.guide.offMap(R.map); if (CP.outside) CP.outside.offMap(R.map); if (CP.live) CP.live.offMap(R.map); R.map.destroy(); R.map = null; } R.cells = [];
  }
  function ctx(t) {
    const f = R.rec.lastFix;
    if (f && t - R.sunAt > 60000) { R.sunAt = t; try { R.sun = CP.geo.sun(new Date(t), f.lat, f.lon); } catch (e) { R.sun = null; } }
    return { now: t, sun: f ? R.sun : null, battery: R.battery, wk: R.wkAt || null, home: CP.helpers ? CP.helpers.home() : null };
  }
  const STAT = { recording: 'RECORDING', paused: 'PAUSED', autopaused: 'AUTO-PAUSED' };
  function tick(force) {
    if (!R.mounted || !R.rec) return;
    const t0 = now(); if (active()) { R.rec.sensor(CP.ble.values(t0)); R.rec.tick(t0); }
    const t = t0, v = R.rec.get(t);
    workoutTick(v, t); driveTrainer();
    const c = ctx(t);
    CP.coach.paintWorkout(v, R.wkAt); CP.coach.paintTrainer(v);
    if (CP.guide) CP.guide.tick(v); if (CP.live) CP.live.tick(v); if (CP.safety && active()) CP.safety.tick(v, t); if (CP.helpers && active()) CP.helpers.tick(v, t); if (CP.check && active() && GPS_PROFILE(R.profile)) CP.check.tick(t);
    if (active()) { if (CP.pack) CP.pack.tick(v, t); if (CP.area) CP.area.tick(v, t); if (CP.ghost) CP.ghost.tick(v); if (CP.outside && GPS_PROFILE(profile())) CP.outside.tick(v, t); }
    R.cells.forEach(cl => { const txt = cl.def.get(v, c); if (txt !== cl.txt) { cl.txt = txt; cl.vs.textContent = txt; if (txt.length !== cl.len) { cl.len = txt.length; fitCell(cl); } } });
    if (CP.radar) CP.radar.paint(t);
    const st = $('#rSt'); if (st) { st.textContent = STAT[v.status] || ''; st.className = 'rstat ' + v.status; }
    const ck = $('#rClk'); if (ck) ck.textContent = U.clock(t);
    paintCtl();
    const el = $('#rElT'); if (el) el.textContent = v.alt == null ? 'No elevation yet' : 'Grade ' + v.grade.toFixed(1) + '%   Ascent ' + U.int(v.ascent) + ' m   Now ' + U.int(v.alt) + ' m';
    if (force || (t - R.lastElev > (CP.helpers && CP.helpers.saving() ? 30000 : 5000) && shown('.elc'))) { R.lastElev = t; const cv = $('.elc'); if (cv) CP.elevChart(cv, R.rec.points, v.distance); }
    if (v.status === 'recording') { alerts(v); ranges(v, t); }
    if (t - R.lastSave > 15000) persist();
  }
  function alerts(v) {
    const r = S().remind, a = R.al;
    const chk = (k, val, every, msg) => { if (!(every > 0)) return; const n = Math.floor(val / every); if (n > (a[k] || 0)) { a[k] = n; fire(msg); } };
    chk('time', v.timer / 60000, r.time, 'Ride time ' + U.time(v.timer)); chk('dist', v.distance / 1000, r.dist, U.dist(v.distance) + ' km done');
    chk('eat', v.timer / 60000, r.eat, 'Time to eat'); chk('drink', v.timer / 60000, r.drink, 'Time to drink'); chk('kcal', v.calories, r.kcal, U.int(v.calories) + ' kcal burned');
  }
  /* heart rate, power or cadence outside the set range (or the workout's power target) for 10 s: one alert, then quiet for a minute */
  function ranges(v, t) {
    const a = S().alerts, out = [], wk = R.wkAt, tr = CP.ble.trainer(), erg = tr && tr.mode === 'erg';
    if (a.hrHi && v.hr > a.hrHi) out.push(['hrHi', 'Heart rate high: ' + Math.round(v.hr)]); if (a.hrLo && v.hr != null && v.hr < a.hrLo) out.push(['hrLo', 'Heart rate low: ' + Math.round(v.hr)]);
    if (a.pwrHi && v.p3 > a.pwrHi) out.push(['pwrHi', 'Power high: ' + Math.round(v.p3) + ' W']); if (a.pwrLo && v.p3 != null && v.p3 < a.pwrLo) out.push(['pwrLo', 'Power low: ' + Math.round(v.p3) + ' W']);
    if (a.cadHi && v.cad > a.cadHi) out.push(['cadHi', 'Cadence high: ' + Math.round(v.cad)]); if (a.cadLo && v.cad != null && v.cad < a.cadLo) out.push(['cadLo', 'Cadence low: ' + Math.round(v.cad)]);
    if (wk && !wk.done && wk.watts != null && !erg && v.p10 != null && wk.into > 15) { if (v.p10 < wk.lo) out.push(['wkLo', 'Push harder: target ' + wk.watts + ' W']); else if (v.p10 > wk.hi) out.push(['wkHi', 'Ease off: target ' + wk.watts + ' W']); }
    const on = {}; out.forEach(o => { on[o[0]] = 1; const r = R.rng[o[0]] || (R.rng[o[0]] = { since: t, fired: 0 }); if (t - r.since >= 10000 && t - r.fired >= 60000) { r.fired = t; fire(o[1]); } });
    Object.keys(R.rng).forEach(k => { if (!on[k]) R.rng[k].since = Infinity; });
    Object.keys(on).forEach(k => { if (R.rng[k].since === Infinity) R.rng[k].since = t; });
  }
  /* the workout: where you are by ride time, a lap and beeps at each new step, a countdown at the end of a step */
  function workoutTick(v, t) {
    if (!R.wk) { R.wkAt = null; return; }
    const a = R.wk.player.at(v.timer / 1000); R.wkAt = a;
    if (a.done) { if (!R.wk.fin) { R.wk.fin = true; fire('Workout complete. Well done!'); } return; }
    if (a.i !== R.wk.lastI) {
      if (R.wk.lastI >= 0 && R.rec.status !== 'stopped') { R.rec.lap(t, 'workout'); if (S().sound) beep(3); buzz(); A().toast(a.step.name + (a.watts != null ? ' · ' + a.watts + ' W' : ''), 2500); }
      R.wk.lastI = a.i; R.wk.cd = null;
    } else if (a.left <= 3 && a.left > 0 && v.status === 'recording') { const k = Math.ceil(a.left); if (R.wk.cd !== k) { R.wk.cd = k; if (S().sound) beep(1); } }
  }
  /* what the trainer should do now: the workout's power in ERG, else the mode and target on the trainer page */
  function driveTrainer(force) {
    const tr = CP.ble.trainer(); if (!tr || !active()) return;
    const c = S().trainer, a = R.wkAt;
    if (force) tr.sent = {};
    if (c.mode === 'off') { if (tr.mode !== 'off') tr.set('off', null); return; }
    if (a && !a.done && c.mode === 'erg') { if (a.watts != null) tr.set('erg', a.watts); else tr.set('level', c.level); return; }
    tr.set(c.mode, c.mode === 'erg' ? c.erg : c.mode === 'level' ? c.level : (CP.ride.simGrade ? CP.ride.simGrade() : c.sim));
  }
  function fire(msg, n) { const e = $('#rAlert'); if (!e) return; e.textContent = msg; e.hidden = false; if (S().sound) beep(n == null ? 3 : n); buzz(); clearTimeout(R.alT); R.alT = setTimeout(() => { e.hidden = true; }, 8000); }
  function paintCtl() {
    const s = R.rec.status, key = s === 'recording' ? 'rec' : 'pau'; if (key === R.ctlKey) return; R.ctlKey = key;
    $('#rCtl').innerHTML = '<button class="btn' + (key === 'pau' ? ' pri' : '') + '" id="cP">' + (key === 'rec' ? 'Pause' : 'Resume') + '</button><button class="btn" id="cL">Lap</button><button class="btn" id="cB">Bell</button><button class="btn bad" id="cS">Stop</button>';
    $('#cP').onclick = () => { const t = now(); if (R.rec.status === 'recording') R.rec.pause(t, 'manual'); else R.rec.resume(t); persist(); tick(); };
    $('#cL').onclick = () => { R.rec.lap(now()); const l = R.rec.curLap(); A().toast('Lap ' + l.n + ' started'); persist(); };
    $('#cB').onclick = () => { if (S().sound) beep(2); A().toast('Ding ding!', 1200); };
    $('#cS').onclick = stopSheet;
  }

  /* ---------- starting, stopping, saving ---------- */
  function persist() { if (!R.rec || !active()) return; R.lastSave = now(); CP.store.putActive({ profile: profile(), who: R.who, savedAt: now(), state: R.rec.save(), wk: R.wk ? { id: R.wk.w.id, skip: R.wk.player.skip, done: R.wk.player.done, fin: !!R.wk.fin } : null }).catch(() => {}); }
  function newWorkout(id, saved) { const w = id && CP.coach.byId(id); if (!w) return null; const p = new CP.train.Player(w, S().ftp); if (saved) { p.skip = saved.skip || 0; p.done = !!saved.done; } return { w, player: p, lastI: saved ? -2 : -1, fin: !!(saved && saved.fin) }; }
  function start() { if (CP.tplan && GPS_PROFILE(S().profile)) CP.tplan.beforeStart(start1); else start1(); }
  function start1() { const p = S().profile; if (CP.check) CP.check.before(start2, GPS_PROFILE(p)); else start2(); }
  function start2() {
    const p = S().profile;
    if (GPS_PROFILE(p) && R.gps.state !== 'ok') {
      A().sheet('<h3>No GPS yet</h3><p class="dim">' + U.esc(gpsText().long) + ' You can start now and the route is recorded as soon as GPS arrives.</p><div class="row"><button class="btn" id="gsNo">Wait</button><button class="btn pri" id="gsGo">Start anyway</button></div>');
      $('#gsNo').onclick = A().closeSheet; $('#gsGo').onclick = () => { A().closeSheet(); go(); }; return;
    }
    go();
  }
  function go() {
    const p = S().profile; R.profile = p; beep(0);
    const pre = R.rec && R.rec.lastFix; R.rec = newRec(pre ? { lat: pre.lat, lon: pre.lon, alt: pre.alt, acc: pre.acc, t: pre.t } : null, p); R.rec.lastFix = pre || null; R.rec.profile = p;
    R.wk = newWorkout(S().wkId); R.wkAt = null; R.rng = {}; R.who = CP.riders.cur();
    R.rec.start(now()); R.pg = 0; if (CP.radar) CP.radar.begin(); if (CP.check) CP.check.begin(); if (GPS_PROFILE(p)) gpsOn(); wakeOn(); R.lastSave = 0; persist();
    extras(GPS_PROFILE(p), false); A().render();
  }
  /* the route, sharing and crash detection for this ride */
  function extras(gps, again) {
    if (CP.guide) CP.guide.begin(CP.routes && CP.routes.chosen(), { indoor: !gps });
    if (CP.live) { if (again && A().st().live) CP.live.resume(); else CP.live.begin(); }
    if (CP.safety) CP.safety.begin(gps);
    if (CP.helpers) CP.helpers.begin(again ? R.rec.get(now()) : null);
    if (CP.pack) CP.pack.begin(); if (CP.area) CP.area.begin();
    if (CP.ghost) { const G = CP.guide && CP.guide.state(); CP.ghost.begin(G && G.r && !G.temp && gps ? G.r : null, R.who || CP.riders.cur()); }
    if (CP.outside && gps) CP.outside.begin();
  }
  function stopSheet() {
    const rec = R.rec; if (rec.status === 'recording') rec.pause(now(), 'manual');
    const v = rec.get(now()), short = v.distance < 100 && v.timer < 60000;
    A().sheet('<h3>End this ride?</h3><p class="dim">' + U.dist(v.distance) + ' km in ' + U.time(v.timer) + (short ? '. This ride is very short.' : '') + '</p><label for="rdName" class="dim">Name</label><input class="field" id="rdName" maxlength="60" value="' + U.esc(defaultName(rec)) + '">' +
      (CP.strava ? CP.strava.saveHtml(R.who || CP.riders.cur()) : '') + '<button class="btn pri" id="sSave">Save ride</button><p></p><div class="row"><button class="btn" id="sRes">Keep riding</button><button class="btn bad" id="sDis">Discard</button></div>');
    $('#sRes').onclick = () => { A().closeSheet(); rec.resume(now()); R.ctlKey = ''; persist(); tick(); };
    if (CP.strava) CP.strava.bindSave();
    $('#sSave').onclick = () => finish(($('#rdName').value || '').trim() || defaultName(rec), CP.strava ? CP.strava.saveChoice() : false);
    $('#sDis').onclick = () => { A().sheet('<h3>Discard this ride?</h3><p class="dim">The ride is deleted. This cannot be undone.</p><div class="row"><button class="btn" id="dNo">Go back</button><button class="btn bad" id="dYes">Discard</button></div>'); $('#dNo').onclick = stopSheet; $('#dYes').onclick = () => { A().closeSheet(); end(null); }; };
  }
  function defaultName(rec) { const h = new Date(rec.startT || now()).getHours(); return (h < 5 ? 'Night' : h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : h < 21 ? 'Evening' : 'Night') + ' ' + CP.profiles[profile()].name + ' ride'; }
  function finish(name, toStrava) {
    const rec = R.rec; rec.stop(now());
    const ride = rec.ride({ id: 'r' + rec.startT, name, who: R.who || CP.riders.cur(), profile: profile(), weightKg: S().weight, build: CP.build, workout: R.wk ? R.wk.w.name : null, workoutTest: R.wk && R.wk.w.test ? R.wk.w.test : null }, (g => (g && g.r ? { routeName: String(g.r.name || '').slice(0, 60), routeDone: !!g.done } : {}))(CP.guide.state()));
    if (R.wk && !CP.train.finished(R.wk.w, ride)) ride.workoutPart = true;   // stopped early: no trophy, XP or plan tick for it
    /* time in each zone, for the Fitness page */
    const z = CP.goals.zoneSecs(ride.pws, ride.hrs, ride.ftp, ride.maxHr); ride.sum.pz = z.pz; ride.sum.hz = z.hz;
    if (R.wk && !ride.workoutPart && S().wkId === R.wk.w.id) S().wkId = '';   // finished: the next ride starts free
    CP.store.putRide(ride).then(() => { A().closeSheet(); end(ride.id); if (CP.strava) CP.strava.afterSave(ride, toStrava); CP.coach.afterRide(ride, () => CP.progress.afterRide(ride)); CP.sync.soon(500); }).catch(() => A().toast('Could not save the ride. Is the phone storage full?', 5000));
  }
  function end(savedId) {
    const tr = CP.ble.trainer(); if (tr) tr.set('off', null);
    if (CP.guide) CP.guide.end(); if (CP.live) CP.live.end(); if (CP.safety) CP.safety.end(); if (CP.helpers) CP.helpers.end(); if (CP.ghost) CP.ghost.end();
    unmount(); wakeOff(); clearTimeout(R.alT); R.wk = null; R.wkAt = null; R.who = null; const pre = R.rec && R.rec.lastFix; R.rec = newRec(pre); R.rec.lastFix = pre || null; R.profile = null; R.ctlKey = '';
    CP.store.clearActive().catch(() => {}); R.recover = null;
    if (savedId) { A().toast('Ride saved'); CP.history.open(savedId); A().go('history'); } else { A().toast('Ride discarded'); A().go('ride'); }
  }

  /* ---------- an interrupted ride (the app closed or the phone restarted) ---------- */
  function checkRecover() {
    return CP.store.getActive().then(a => { if (a && a.state && (a.state.status === 'recording' || a.state.status === 'paused' || a.state.status === 'autopaused') && !active()) { R.recover = a; A().render(); } }).catch(() => {});
  }
  function recoverHtml() {
    const a = R.recover, s = a.state, d = (s.dist || 0), tm = s.timer || 0;
    return '<div class="card"><h2>Ride interrupted</h2><p>A ride was in progress when the app closed: <b>' + U.dist(d) + ' km</b> in <b>' + U.time(tm) + '</b>, started ' + U.esc(U.dateTime(s.startT)) + '.</p><button class="btn pri" id="rcGo">Continue this ride</button><p></p><div class="row"><button class="btn" id="rcSave">Save it</button><button class="btn bad" id="rcDis">Discard</button></div></div>';
  }
  function recoverRec() {
    const a = R.recover, rec = CP.Recorder.load(a.state, opts(a.profile)); R.wk = newWorkout(a.wk && a.wk.id, a.wk); const lastT = rec.points.length ? rec.points[rec.points.length - 1].t : rec.lastT;
    if (rec.status === 'recording') { rec.status = 'paused'; rec.events.push({ t: lastT, type: 'stop' }); }
    rec.last = null; rec.slowSince = null; rec.lastT = lastT; rec.profile = a.profile; return rec;
  }
  function bindRecover() {
    const a = R.recover; if (!a) return;
    $('#rcGo').onclick = () => { R.rec = recoverRec(); R.profile = a.profile; R.who = a.who || CP.riders.cur(); R.recover = null; R.pg = 0; if (GPS_PROFILE(R.profile)) gpsOn(); wakeOn(); extras(GPS_PROFILE(R.profile), true); A().render(); };
    $('#rcSave').onclick = () => { R.rec = recoverRec(); R.profile = a.profile; R.who = a.who || CP.riders.cur(); R.recover = null; finish(defaultName(R.rec), !!(CP.strava && CP.strava.wants(R.who))); };
    $('#rcDis').onclick = () => { A().sheet('<h3>Discard the interrupted ride?</h3><p class="dim">It is deleted. This cannot be undone.</p><div class="row"><button class="btn" id="dNo">Go back</button><button class="btn bad" id="dYes">Discard</button></div>'); $('#dNo').onclick = A().closeSheet; $('#dYes').onclick = () => { A().closeSheet(); R.recover = null; CP.store.clearActive().catch(() => {}); A().render(); }; };
  }

  /* ---------- the Ride tab before a ride ---------- */
  function idleHtml() {
    const s = S();
    return (R.recover ? recoverHtml() : '') +
      '<div class="card"><h2>Ready to ride</h2><div class="seg" id="pfSeg">' + Object.keys(CP.profiles).map(k => '<button data-p="' + k + '" aria-pressed="' + (s.profile === k) + '">' + (k === 'mtb' ? 'MTB' : CP.profiles[k].name) + '</button>').join('') + '</div>' +
      '<p class="gpsl" id="gpsLine"></p><button class="btn pri startb" id="rStart">Start ride</button></div>' +
      (CP.tplan ? CP.tplan.banner() : '') + (CP.welcome ? CP.welcome.html() : '') + '<div class="card"><h2>Before you go</h2><div class="list">' + CP.routes.idleItem() + CP.live.idleItem() + (CP.care ? CP.care.idleItem() : '') + (CP.outside && GPS_PROFILE(profile()) ? CP.outside.idleItem() : '') + '</div></div>' + CP.coach.idleHtml() +
      '<p class="dim" style="font-size:13px;text-align:center">Keep CrankPulse open and the screen on while you ride. iPhone web apps stop GPS when the screen locks, so the screen stays awake for you.</p>';
  }
  function bindIdle() {
    $$('#pfSeg button').forEach(b => { b.onclick = () => { S().profile = b.dataset.p; A().save(); if (GPS_PROFILE(b.dataset.p)) gpsOn(); else gpsOff(); A().render(); }; });
    $('#rStart').onclick = start; bindRecover(); CP.coach.bindIdle(); CP.routes.bindIdle(); if (CP.tplan) CP.tplan.bindBanner(); if (CP.welcome) CP.welcome.bind(); CP.live.bindIdle(); if (CP.care) CP.care.bindIdle(); if (CP.outside && GPS_PROFILE(profile())) CP.outside.bindIdle();
    if (GPS_PROFILE(S().profile)) gpsOn(); else gpsOff(); paintGps();
  }
  function leave() { if (!active()) gpsOff(); }

  /* ---------- riding settings (shown in Settings) ---------- */
  const descPage = p => p.t === 'map' ? 'Map' : p.t === 'elev' ? 'Elevation profile' : p.n + (p.n === 1 ? ' field: ' : ' fields: ') + CP.cells(p).map(i => CP.fields.by(i).name).join(', ');
  function settingsHtml() {
    const s = S(), lap = s.autoLapStart ? 'At the start point' : s.autoLapKm ? 'Every ' + s.autoLapKm + ' km' : 'Off', rm = s.remind, rn = Object.keys(rm).filter(k => rm[k] > 0).length;
    return '<div class="card"><h2>Riding</h2><div class="list">' +
      '<button class="item" id="rsW"><span class="l"><b>Your weight</b><small>Used for calories</small></span><span class="r">' + s.weight + ' kg</span></button>' +
      '<button class="item" id="rsAP"><span class="l"><b>Auto-pause</b><small>Stops the timer when you stop</small></span><span class="r">' + (s.autoPause ? 'On' : 'Off') + '</span></button>' +
      '<button class="item" id="rsAL"><span class="l"><b>Auto-lap</b></span><span class="r">' + lap + '</span></button>' +
      '<button class="item" id="rsAS"><span class="l"><b>Auto-scroll screens</b></span><span class="r">' + (s.autoScroll ? 'Every ' + s.autoScroll + ' s' : 'Off') + '</span></button>' +
      '<button class="item" id="rsRM"><span class="l"><b>Reminders</b><small>Time, distance, eat, drink, calories</small></span><span class="r">' + (rn ? rn + ' on' : 'Off') + '</span></button>' +
      '<button class="item" id="rsSD"><span class="l"><b>Sounds</b></span><span class="r">' + (s.sound ? 'On' : 'Off') + '</span></button>' +
      (CP.helpers ? CP.helpers.items() : '') + (CP.check ? CP.check.items() : '') +
      '<button class="item" id="rsPG"><span class="l"><b>Ride screens</b><small>Choose what each screen shows</small></span></button></div></div>';
  }
  function bindSettings() {
    const done = () => { A().save(); A().render(); };
    $('#rsW').onclick = () => { A().sheet('<h3>Your weight</h3><p class="dim">Calories are worked out from your weight and speed.</p><input class="field" id="wIn" type="number" inputmode="decimal" min="30" max="250" value="' + S().weight + '"><div class="err" id="wErr"></div><div class="row"><button class="btn" id="wNo">Cancel</button><button class="btn pri" id="wOk">Save</button></div>');
      $('#wNo').onclick = A().closeSheet; $('#wOk').onclick = () => { const w = parseFloat($('#wIn').value); if (!(w >= 30 && w <= 250)) return ($('#wErr').textContent = 'Enter a weight between 30 and 250 kg.'); S().weight = Math.round(w * 10) / 10; A().closeSheet(); done(); }; };
    $('#rsAP').onclick = () => A().choose('Auto-pause', [['1', 'On'], ['0', 'Off']], S().autoPause ? '1' : '0', v => { S().autoPause = v === '1'; done(); });
    $('#rsAL').onclick = () => A().choose('Auto-lap', [['off', 'Off'], ['1', 'Every 1 km'], ['2', 'Every 2 km'], ['5', 'Every 5 km'], ['10', 'Every 10 km'], ['start', 'At the start point']], S().autoLapStart ? 'start' : S().autoLapKm ? String(S().autoLapKm) : 'off', v => { const s = S(); s.autoLapStart = v === 'start'; s.autoLapKm = /^\d+$/.test(v) ? +v : 0; done(); });
    $('#rsAS').onclick = () => A().choose('Auto-scroll screens', [['0', 'Off'], ['5', 'Every 5 seconds'], ['10', 'Every 10 seconds'], ['15', 'Every 15 seconds'], ['30', 'Every 30 seconds']], String(S().autoScroll), v => { S().autoScroll = +v; done(); });
    $('#rsSD').onclick = () => A().choose('Sounds', [['1', 'On'], ['0', 'Off']], S().sound ? '1' : '0', v => { S().sound = v === '1'; done(); });
    $('#rsRM').onclick = () => {
      const r = S().remind, row = (k, l, u) => '<label class="dim" for="rm_' + k + '">' + l + '</label><input class="field" id="rm_' + k + '" type="number" inputmode="numeric" min="0" max="999" placeholder="Off" value="' + (r[k] || '') + '" aria-label="' + l + ' (' + u + ')">';
      A().sheet('<h3>Reminders</h3><p class="dim">A beep and a message while you ride. Leave empty for off.</p>' + row('time', 'Every … minutes of riding', 'minutes') + row('dist', 'Every … km', 'km') + row('eat', 'Eat every … minutes', 'minutes') + row('drink', 'Drink every … minutes', 'minutes') + row('kcal', 'Every … calories', 'kcal') + '<div class="row"><button class="btn" id="rmNo">Cancel</button><button class="btn pri" id="rmOk">Save</button></div>');
      $('#rmNo').onclick = A().closeSheet; $('#rmOk').onclick = () => { const o = {}; ['time', 'dist', 'eat', 'drink', 'kcal'].forEach(k => { const n = parseFloat($('#rm_' + k).value); o[k] = n > 0 ? n : 0; }); S().remind = o; A().closeSheet(); done(); };
    };
    $('#rsPG').onclick = () => editor(S().profile);
    if (CP.helpers) CP.helpers.bindSettings(); if (CP.check) CP.check.bindSettings();
  }
  function setPages(p, arr) { const s = S(); s.pages[p] = arr; A().save(); }
  function editor(p) {
    const pages = pagesFor(p);
    A().sheet('<h3>Ride screens</h3><div class="seg" id="edPf">' + Object.keys(CP.profiles).map(k => '<button data-p="' + k + '" aria-pressed="' + (k === p) + '">' + (k === 'mtb' ? 'MTB' : CP.profiles[k].name) + '</button>').join('') + '</div>' +
      '<div class="list">' + pages.map((q, i) => '<div class="item"><button class="l edl" data-e="' + i + '"><b>Screen ' + (i + 1) + '</b><small>' + U.esc(descPage(q)) + '</small></button><button class="mini" data-u="' + i + '" aria-label="Move up">↑</button><button class="mini" data-d="' + i + '" aria-label="Move down">↓</button><button class="mini" data-x="' + i + '" aria-label="Delete">✕</button></div>').join('') + '</div><p></p>' +
      '<div class="row"><button class="btn" id="edAdd">Add</button><button class="btn" id="edRst">Reset</button><button class="btn pri" id="edOk">Done</button></div>');
    $$('#edPf button').forEach(b => { b.onclick = () => editor(b.dataset.p); });
    $$('.edl').forEach(b => { b.onclick = () => pageEditor(p, +b.dataset.e); });
    $$('button[data-u]').forEach(b => { b.onclick = () => { const i = +b.dataset.u, a = pages.slice(); if (i > 0) { [a[i - 1], a[i]] = [a[i], a[i - 1]]; setPages(p, a); } editor(p); }; });
    $$('button[data-d]').forEach(b => { b.onclick = () => { const i = +b.dataset.d, a = pages.slice(); if (i < a.length - 1) { [a[i + 1], a[i]] = [a[i], a[i + 1]]; setPages(p, a); } editor(p); }; });
    $$('button[data-x]').forEach(b => { b.onclick = () => { const a = pages.slice(); if (a.length <= 1) { A().toast('Keep at least one screen'); return; } a.splice(+b.dataset.x, 1); setPages(p, a); editor(p); }; });
    $('#edAdd').onclick = () => { const a = pages.slice(); if (a.length >= 8) { A().toast('At most 8 screens'); return; } a.push({ t: 'fields', n: 4, f: ['speed', 'distance', 'rideTime', 'avgSpeed'] }); setPages(p, a); pageEditor(p, a.length - 1); };
    $('#edRst').onclick = () => { const s = S(); delete s.pages[p]; A().save(); editor(p); };
    $('#edOk').onclick = () => { A().closeSheet(); A().render(); };
  }
  function pageEditor(p, i) {
    const pages = pagesFor(p).slice(), q = pages[i]; if (!q) return editor(p);
    const sel = (k, cur) => '<select class="field" data-c="' + k + '" aria-label="Field ' + (k + 1) + '">' + CP.fields.list.map(f => '<option value="' + f.id + '"' + (f.id === cur ? ' selected' : '') + '>' + U.esc(f.name) + '</option>').join('') + '</select>';
    let h = '<h3>Screen ' + (i + 1) + '</h3><div class="seg" id="pgT">' + [['fields', 'Fields'], ['map', 'Map'], ['elev', 'Elevation']].map(x => '<button data-t="' + x[0] + '" aria-pressed="' + (q.t === x[0]) + '">' + x[1] + '</button>').join('') + '</div>';
    if (q.t === 'fields') { h += '<p class="dim">Fields on this screen</p><div class="seg" id="pgN" style="flex-wrap:wrap">' + CP.fields.sizes.map(n => '<button data-n="' + n + '" aria-pressed="' + (q.n === n) + '">' + n + '</button>').join('') + '</div><p></p>' + CP.cells(q).map((id, k) => sel(k, id)).join(''); }
    h += '<div class="row"><button class="btn pri" id="peOk">Done</button></div>';
    A().sheet(h);
    const put = o => { const cur = pagesFor(p).slice(); cur[i] = o; setPages(p, cur); pageEditor(p, i); };
    $$('#pgT button').forEach(b => { b.onclick = () => { const c = pagesFor(p)[i]; put(b.dataset.t === 'fields' ? { t: 'fields', n: c.n || 4, f: c.f || CP.cells({ n: 4, f: [] }) } : { t: b.dataset.t, n: c.n, f: c.f }); }; });
    $$('#pgN button').forEach(b => { b.onclick = () => { const n = +b.dataset.n, cur = CP.cells(pagesFor(p)[i]), f = []; for (let k = 0; k < n; k++) f.push(cur[k] || 'speed'); put({ t: 'fields', n, f }); }; });
    $$('select[data-c]').forEach(s => { s.onchange = () => { const cur = pagesFor(p).slice(), f = CP.cells(cur[i]); f[+s.dataset.c] = s.value; cur[i] = { t: 'fields', n: cur[i].n, f }; setPages(p, cur); }; });
    $('#peOk').onclick = () => editor(p);
  }

  /* ---------- elevation chart (also used on the ride detail) ---------- */
  CP.elevChart = function (cv, points, curDist) {
    const dpr = root.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const cs = getComputedStyle(document.documentElement), acc = cs.getPropertyValue('--acc').trim() || '#d7ff3a', dim = cs.getPropertyValue('--dim').trim() || '#999', line = cs.getPropertyValue('--line').trim() || '#333';
    const pts = points.filter(p => p.alt != null && p.d != null); g.font = '12px -apple-system,sans-serif'; g.textBaseline = 'middle';
    if (pts.length < 2) { g.fillStyle = dim; g.textAlign = 'center'; g.fillText('The elevation profile appears as you ride', w / 2, h / 2); return; }
    const step = Math.max(1, Math.floor(pts.length / 300)), s = []; for (let i = 0; i < pts.length; i += step) s.push(pts[i]); s.push(pts[pts.length - 1]);
    let lo = Infinity, hi = -Infinity; s.forEach(p => { lo = Math.min(lo, p.alt); hi = Math.max(hi, p.alt); }); if (hi - lo < 10) { const m = (hi + lo) / 2; lo = m - 5; hi = m + 5; }
    const L = 38, T = 10, B = 22, W = w - L - 8, H = h - T - B, d0 = s[0].d, d1 = Math.max(s[s.length - 1].d, d0 + 1);
    const X = d => L + (d - d0) / (d1 - d0) * W, Y = a => T + H - (a - lo) / (hi - lo) * H;
    g.strokeStyle = line; g.lineWidth = 1; g.beginPath(); [0, 0.5, 1].forEach(f => { const y = T + H * f; g.moveTo(L, y); g.lineTo(L + W, y); }); g.stroke();
    g.fillStyle = dim; g.textAlign = 'right'; g.fillText(Math.round(hi) + ' m', L - 4, T); g.fillText(Math.round(lo) + ' m', L - 4, T + H);
    g.textAlign = 'left'; g.fillText(U.dist(d0) + ' km', L, h - 8); g.textAlign = 'right'; g.fillText(U.dist(d1) + ' km', L + W, h - 8);
    g.beginPath(); s.forEach((p, i) => { i ? g.lineTo(X(p.d), Y(p.alt)) : g.moveTo(X(p.d), Y(p.alt)); });
    g.lineTo(X(s[s.length - 1].d), T + H); g.lineTo(X(s[0].d), T + H); g.closePath(); const gr = g.createLinearGradient(0, T, 0, T + H); gr.addColorStop(0, acc + '99'); gr.addColorStop(1, acc + '10'); g.fillStyle = gr; g.fill();
    g.beginPath(); s.forEach((p, i) => { i ? g.lineTo(X(p.d), Y(p.alt)) : g.moveTo(X(p.d), Y(p.alt)); }); g.strokeStyle = acc; g.lineWidth = 2; g.stroke();
    if (curDist != null) { const l = s[s.length - 1]; g.beginPath(); g.arc(X(l.d), Y(l.alt), 4, 0, 7); g.fillStyle = '#fff'; g.fill(); }
  };

  /* ---------- wiring ---------- */
  document.addEventListener('visibilitychange', () => {
    if (!active()) return;
    if (document.visibilityState === 'hidden') { R.hiddenAt = now(); persist(); }
    else { wakeOn(); if (R.hiddenAt && now() - R.hiddenAt > 10000) A().toast('The screen was off for ' + U.time(now() - R.hiddenAt) + '. That time is not counted.', 6000); R.hiddenAt = 0; setTimeout(() => { fitAll(); if (shown('#rMap')) mapCatchUp(); R.lastElev = 0; }, 50); }
  });
  root.addEventListener('pagehide', persist);
  root.addEventListener('resize', () => { if (R.mounted) { setTimeout(() => { fitAll(); if (R.map) R.map.invalidate(); const cv = $('.elc'); if (cv) CP.elevChart(cv, R.rec.points, R.rec.dist); }, 80); } });
  try { if (navigator.getBattery) navigator.getBattery().then(b => { R.battery = b.level; b.addEventListener('levelchange', () => { R.battery = b.level; }); }).catch(() => {}); } catch (e) {}

  CP.ride = { page: i => { if (R.mounted && R.go) R.go(i, 0, true); }, cfg: S, defaults: () => JSON.parse(JSON.stringify(DEFAULTS)), workout: () => R.wk, driveTrainer, active, mount, unmount, idleHtml, bindIdle, leave, checkRecover, settingsHtml, bindSettings, gpsOff, tick, state: () => R, beep, alert: fire };
})(typeof window !== 'undefined' ? window : globalThis);
