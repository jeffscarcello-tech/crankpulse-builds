/* CrankPulse guide: following a route during the ride. Turn prompts with a beep and a voice, an off-course warning with
   the way back, the finish, Back to start, the ClimbPro page (the climb you are on and the ones ahead), and the route's
   slope sent to a smart trainer on an indoor ride. Also the ride screen's More menu. */
(function (root) {
  const CP = root.CP = root.CP || {};
  const U = CP.u, A = () => CP.app, N = () => CP.nav;
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [].slice.call((r || document).querySelectorAll(s));
  const S = () => CP.ride.cfg();
  const now = () => (root.__cpNow ? root.__cpNow() : Date.now());
  const G = { det: null, detAt: 0, detBusy: false, detNo: false, r: null, f: null, s: null, indoor: false, x: 0, map: null, offSaid: 0, climbKey: '', svgAt: 0, temp: false, said: [] };
  const dm = m => (m == null ? U.NA : m < 1000 ? (m < 100 ? Math.round(m / 5) * 5 : Math.round(m / 10) * 10) + ' m' : U.dist(m) + ' km');
  const spokenM = m => (m < 1000 ? Math.round(m / 10) * 10 + ' metres' : (Math.round(m / 100) / 10) + ' kilometres');

  /* ---------- voice ---------- */
  /* o.update: a spoken update or helper alert (on with sounds, even when the turn voice is off); o.soft: do not cut off what is being said (returns false) */
  function speak(t, o) {
    o = o || {}; if (!t) return true;
    const ss = root.speechSynthesis; if (o.soft && ss && ss.speaking) return false;
    G.said.push(t); if (G.said.length > 30) G.said.shift();
    if (!S().sound || (!o.update && S().voice === false)) return true;
    try { if (!ss || typeof SpeechSynthesisUtterance === 'undefined') return true; ss.cancel(); const u = new SpeechSynthesisUtterance(t); u.rate = 1.05; u.lang = 'en'; ss.speak(u); } catch (e) {}
    return true;
  }

  /* ---------- starting and ending ---------- */
  function begin(r, o) {
    o = o || {}; dropDetour(); G.detAt = 0; G.detNo = false; G.r = r || null; G.f = r ? new (N().Follower)(r) : null; G.s = null; G.indoor = !!o.indoor; G.x = 0; G.offSaid = 0; G.climbKey = ''; G.temp = !!o.temp; G.done = false;
    if (!r) return;
    if (G.indoor) { const c = S().trainer; if (r.hasEle && c.mode !== 'off' && !CP.ride.workout()) { c.mode = 'sim'; A().save(); } }
    else { const s = CP.ride.state(), f = s.rec && s.rec.lastFix; if (f && f.lat != null) { G.s = G.f.update({ lat: f.lat, lon: f.lon, t: now() }); G.s.ev.forEach(e => event(e, G.s)); } }
    if (G.map) course(G.map);
  }
  function end() { dropDetour(); G.r = null; G.f = null; G.s = null; G.temp = false; if (G.map) { try { G.map.setCourse(null); G.map.setMarks('ends', []); } catch (e) {} } }
  const on = () => !!G.r;
  /* the extra ride screens: the turn page outdoors, the climbs page when the route has heights */
  function pages() { if (!G.r) return []; return (G.indoor ? [] : [{ t: 'nav' }]).concat(G.r.hasEle ? [{ t: 'climb' }] : []); }
  function course(m) { if (!G.r) return; m.setCourse(G.r.pts); m.setMarks('ends', CP.routes.ends(G.r)); const s = CP.ride.state(); if (!(s.rec && s.rec.lastFix)) m.fitCourse(); }
  function onMap(m) { G.map = m; if (G.r) course(m); if (G.det) m.setDetour(G.det.r.pts); }
  function offMap(m) { if (G.map === m) G.map = null; }

  /* ---------- the page html ---------- */
  function pageHtml(p) {
    if (p.t === 'nav') return '<div class="navp" id="nvP"><div class="nvTop" id="nvTop"><div class="nvA" id="nvA" aria-hidden="true">⬆</div><div class="nvD"><div class="nvTo" id="nvTo">' + U.NA + '</div><div class="nvW" id="nvW">Head to the start of the route</div></div></div>' +
      '<div class="nvG"><div class="nvc"><span class="lb">To finish</span><b id="nvEnd">' + U.NA + '</b></div><div class="nvc"><span class="lb">Climbing left</span><b id="nvAsc">' + U.NA + '</b></div><div class="nvc"><span class="lb">Then</span><b id="nvThen">' + U.NA + '</b></div><div class="nvc"><span class="lb">Route</span><b id="nvName">' + U.esc(G.r ? G.r.name : '') + '</b></div></div></div>';
    if (p.t === 'climb') return '<div class="clp" id="clP"><div class="clh"><b id="clT">Climbs</b><span id="clC"></span></div><div class="clv"><div><b id="clA">' + U.NA + '</b><span class="lb" id="clAl">km left</span></div><div><b id="clB">' + U.NA + '</b><span class="lb" id="clBl">m to climb</span></div><div><b id="clG">' + U.NA + '</b><span class="lb" id="clGl">% now</span></div></div><div class="pfw clsvg" id="clSvg"></div><div class="cll" id="clList"></div></div>';
    return '';
  }

  /* ---------- each GPS fix ---------- */
  function fix(f) {
    if (!G.f || G.indoor || !CP.ride.active()) return;
    const s = G.f.update({ lat: f.lat, lon: f.lon, t: f.t || now() }); G.s = s; G.x = s.along;
    s.ev.forEach(e => event(e, s));
    detour(f, s);
    if (s.off && !G.det && now() - G.offSaid > 60000 && s.rejoin) { G.offSaid = now(); if (s.ev.every(e => e.k !== 'off')) speak('Still off course. The route is ' + spokenM(s.rejoin.m) + ' to the ' + N().compass(s.rejoin.brg) + '.'); }
    paint();
  }
  /* ---------- reroute: off course for a while, a way back to the route on roads (when road routes are set up) ---------- */
  function ptAt(r, x) { const d = r.d; let i = 0; while (i < d.length - 2 && d[i + 1] < x) i++; const f = d[i + 1] > d[i] ? Math.max(0, Math.min(1, (x - d[i]) / (d[i + 1] - d[i]))) : 0, a = r.pts[i], b = r.pts[i + 1] || a; return [+(a[0] + (b[0] - a[0]) * f).toFixed(6), +(a[1] + (b[1] - a[1]) * f).toFixed(6)]; }
  function dropDetour() { G.det = null; if (G.map) { try { G.map.setDetour(null); } catch (e) {} } }
  function detour(f, s) {
    if (!s.off) { if (G.det) dropDetour(); return; }
    if (G.det) {
      const d = G.det, ds = d.f.update({ lat: f.lat, lon: f.lon, t: f.t || now() }); d.s = ds;
      ds.ev.forEach(e => { if (e.k === 'turn') event(e, ds); if (e.k === 'off') { dropDetour(); G.detAt = 0; } });
      if (ds.done && G.det) dropDetour();
      if (G.det) return;
    }
    if (G.detBusy || G.detNo || !s.rejoin || now() - G.detAt < 30000 || !CP.routes.roadCall) return;
    G.detBusy = true; G.detAt = now();
    const r = G.r, to = ptAt(r, Math.min(r.len, Math.max(s.rejoin.x || 0, s.along) + 300)), from = [+f.lat.toFixed(6), +f.lon.toFixed(6)];
    CP.routes.roadCall({ pts: [from, to] }).then(j => {
      const x = N().road(j); if (!x || G.r !== r || !G.s || !G.s.off) return;
      const dr = N().make(x.pts, { name: 'Back to the route', src: 'drawn', cues: x.cues, road: true }), df = new (N().Follower)(dr);
      const ds = df.update({ lat: f.lat, lon: f.lon, t: now() }); G.det = { r: dr, f: df, s: ds };
      if (G.map) G.map.setDetour(dr.pts);
      const n = ds.next; speak('New way back to the route. ' + (n && n.type !== 'finish' ? 'In ' + spokenM(n.to) + ', ' + N().say(n).toLowerCase() + '.' : 'The route is ' + spokenM(dr.len) + ' ahead.'));
      CP.ride.alert('↪ New way back: ' + dm(dr.len), 2); paint();
    }).catch(e => { if (e && e.message === 'no_routing') G.detNo = true; }).then(() => { G.detBusy = false; });
  }
  function event(e, s) {
    const R = CP.ride, nm = c => N().say(c);
    if (e.k === 'start') { speak('Route started. ' + (s.next ? 'First, ' + nm(s.next).toLowerCase() + ' in ' + spokenM(s.next.to) + '.' : '')); A().toast('On the route: ' + G.r.name); }
    if (e.k === 'turn') {
      const w = nm(e.cue);
      if (e.at === 500) { if (S().sound) R.beep(1); speak('In ' + spokenM(e.to) + ', ' + w.toLowerCase() + '.'); }
      else if (e.at === 150) { R.alert(N().ARROW[e.cue.type] + ' ' + w + ' in ' + dm(e.to), 2); speak('In ' + spokenM(e.to) + ', ' + w.toLowerCase() + '.'); }
      else { R.alert(N().ARROW[e.cue.type] + ' ' + w + ' now', 2); speak(w + ' now.'); }
    }
    if (e.k === 'nearEnd' && e.at <= 150) speak('The finish is in ' + spokenM(e.to) + '.');
    if (e.k === 'off') { G.offSaid = now(); const j = s.rejoin; R.alert('Off course' + (j ? ': route ' + dm(j.m) + ' ' + N().compass(j.brg) : ''), 3); speak('Off course. ' + (j ? 'The route is ' + spokenM(j.m) + ' to the ' + N().compass(j.brg) + '.' : '')); }
    if (e.k === 'back') { R.alert('Back on course', 2); speak('Back on course.'); }
    if (e.k === 'finish') { R.alert('🏁 Route finished!', 3); speak('You have finished the route. Well done!'); G.done = true; }
  }
  /* indoor: the distance ridden moves you along the route; the trainer gets the slope there */
  function tick(v) {
    if (!G.r) return;
    if (G.indoor) { const x = Math.min(v.distance || 0, G.r.len); if (x >= G.r.len && !G.done) { G.done = true; CP.ride.alert('🏁 Route finished!', 3); speak('You have finished the route.'); } G.x = x; }
    paint();
  }
  function simGrade() {
    if (G.r && G.indoor && G.r.hasEle) { if (G.done) return 0; const g = N().gradeAt(G.r, G.x); return Math.max(-10, Math.min(15, Math.round((g || 0) * 2) / 2)); }
    return S().trainer.sim;
  }

  /* ---------- painting ---------- */
  function ascLeft(x) { if (!G.r.hasEle) return null; if (!G.ascCum || G.ascR !== G.r) { G.ascR = G.r; const s = N().sample(G.r, 25), c = [0]; for (let i = 1; i < s.length; i++) c.push(c[i - 1] + Math.max(0, s[i].e - s[i - 1].e)); G.ascCum = c; } const c = G.ascCum, i = Math.max(0, Math.min(c.length - 1, Math.round(x / 25))); return c[c.length - 1] - c[i]; }
  function paint() {
    if (!G.r) return;
    const top = $('#nvTop');
    if (top) {
      const s = G.s, r = G.r, T = (id, t) => { const e = $('#' + id); if (e && e.textContent !== t) e.textContent = t; };
      let cls = 'nvTop', arrow = '⬆', to = U.NA, w = 'Waiting for GPS', rot = 0;
      if (s && !s.started) { const j = s.rejoin; cls += ' wait'; arrow = '➤'; rot = j ? j.brg - 90 : 0; to = j ? dm(j.m) : U.NA; w = 'To the start of the route' + (j ? ', ' + N().compass(j.brg) : ''); }
      else if (s && s.off && G.det && G.det.s && G.det.s.next) { const n = G.det.s.next; cls += ' off'; arrow = n.type === 'finish' ? '↪' : N().ARROW[n.type] || '⬆'; to = dm(n.to); w = n.type === 'finish' ? 'Rejoin the route' : 'Way back: ' + N().say(n); }
      else if (s && s.off) { const j = s.rejoin; cls += ' off'; arrow = '➤'; rot = j ? j.brg - 90 : 0; to = j ? dm(j.m) : U.NA; w = 'Off course: route ' + (j ? N().compass(j.brg) : 'nearby'); }
      else if (s && s.done) { cls += ' fin'; arrow = '🏁'; to = 'Done'; w = 'Route finished'; }
      else if (s && s.next) { arrow = N().ARROW[s.next.type] || '⬆'; to = dm(s.next.to); w = N().say(s.next); if (s.next.to <= 150) cls += ' soon'; }
      if (top.className !== cls) top.className = cls;
      const a = $('#nvA'); if (a.textContent !== arrow) a.textContent = arrow; a.style.transform = rot ? 'rotate(' + Math.round(rot) + 'deg)' : '';
      T('nvTo', to); T('nvW', w);
      T('nvEnd', s ? dm(s.toEnd) : dm(r.len)); const al = ascLeft(s ? s.along : 0); T('nvAsc', al == null ? U.NA : U.int(al) + ' m');
      const nx = s && s.next ? r.cues.filter(c => c.d > s.along + s.next.to + 5)[0] : null; T('nvThen', nx ? (N().ARROW[nx.type] || '') + ' ' + dm(nx.d - s.along) : U.NA);
      CP.app.fit($('#nvTo'), 20); CP.app.fit($('#nvW'), 12);
    }
    if ($('#clP')) paintClimb();
  }
  function paintClimb() {
    const r = G.r, x = G.x, c = N().climbAt(r, x), T = (id, t) => { const e = $('#' + id); if (e && e.textContent !== t) e.textContent = t; };
    const i = c ? r.climbs.indexOf(c.c) : -1, g = N().gradeAt(r, x);
    if (!c) { T('clT', r.climbs.length ? 'No more climbs' : 'No climbs on this route'); T('clC', ''); T('clA', dm(Math.max(0, r.len - x))); T('clAl', 'to finish'); T('clB', U.NA); T('clBl', 'm to climb'); T('clG', g == null ? U.NA : g.toFixed(1)); T('clGl', '% now'); }
    else if (c.on) { T('clT', CP.routes.climbName(c.c, i).split(' · ')[0] + ' of ' + r.climbs.length); T('clC', c.c.cat ? (c.c.cat === 'HC' ? 'HC' : 'Cat ' + c.c.cat) : c.c.grade.toFixed(1) + '% avg'); T('clA', U.dist(c.left)); T('clAl', 'km to the top'); T('clB', U.int(c.gainLeft)); T('clBl', 'm to climb'); T('clG', g == null ? U.NA : g.toFixed(1)); T('clGl', '% now'); }
    else { T('clT', 'Next: ' + CP.routes.climbName(c.c, i).split(' · ')[0]); T('clC', c.c.cat ? (c.c.cat === 'HC' ? 'HC' : 'Cat ' + c.c.cat) : ''); T('clA', U.dist(c.to)); T('clAl', 'km to go'); T('clB', U.dist(c.c.len)); T('clBl', 'km long'); T('clG', c.c.grade.toFixed(1)); T('clGl', '% avg'); }
    const key = (c ? r.climbs.indexOf(c.c) + (c.on ? 'on' : 'next') : 'none');
    const sv = $('#clSvg');
    if (sv && (key !== G.climbKey || now() - G.svgAt > 4000 || !sv.firstChild)) {
      G.climbKey = key; G.svgAt = now();
      sv.innerHTML = c ? CP.routes.profileSvg(r, c.c.start, c.c.end, x) : CP.routes.profileSvg(r, 0, r.len, x);
      const l = $('#clList'); if (l) { const ahead = r.climbs.map((k, j) => [k, j]).filter(z => z[0].start > x && (!c || z[0] !== c.c)).slice(0, 3); l.innerHTML = ahead.map(z => '<div class="clr"><b>' + U.esc(CP.routes.climbName(z[0], z[1]).split(' · ')[0]) + '</b><span>in ' + dm(z[0].start - x) + ' · ' + dm(z[0].len) + ' · ' + z[0].grade.toFixed(1) + '%</span>' + CP.routes.climbBar(z[0]) + '</div>').join(''); }
    }
  }

  /* ---------- Back to start: the ride so far, backwards ---------- */
  function backToStart() {
    const s = CP.ride.state(), pts = s.rec ? s.rec.points : [];
    const r = N().fromRide({ points: pts }, 'Back to start', true);
    if (!r || r.len < 100) return A().toast('You are still near the start');
    begin(r, { temp: true }); A().closeSheet(); A().render(); speak('Back to start. Follow your way back.'); A().toast('Back to start: ' + dm(r.len) + ' the way you came', 3500);
  }

  /* ---------- the More menu on the ride screen ---------- */
  function moreSheet() {
    const items = [];
    const gps = !CP.ride.state().profile || CP.profiles[CP.ride.state().profile || S().profile].gps !== false;
    if (gps) items.push(['mBack', 'Back to start', 'Turn prompts the way you came']);
    if (G.r) items.push(['mStop', 'Stop following the route', G.r.name]);
    (CP.live ? CP.live.moreItems() : []).forEach(x => items.push(x));
    (CP.safety ? CP.safety.moreItems() : []).forEach(x => items.push(x));
    (CP.helpers ? CP.helpers.moreItems() : []).forEach(x => items.push(x));
    A().sheet('<h3>More</h3><div class="list">' + items.map(x => '<button class="item' + (x[3] ? ' ' + x[3] : '') + '" id="' + x[0] + '"><span class="l"><b>' + U.esc(x[1]) + '</b>' + (x[2] ? '<small>' + U.esc(x[2]) + '</small>' : '') + '</span><span class="r">›</span></button>').join('') + '</div><p></p><button class="btn" id="mClose">Close</button>');
    $('#mClose').onclick = A().closeSheet;
    if ($('#mBack')) $('#mBack').onclick = backToStart;
    if ($('#mStop')) $('#mStop').onclick = () => { A().sheet('<h3>Stop following the route?</h3><p class="dim">Your ride keeps recording.</p><div class="row"><button class="btn" id="msNo">Keep it</button><button class="btn bad" id="msYes">Stop</button></div>'); $('#msNo').onclick = moreSheet; $('#msYes').onclick = () => { end(); A().closeSheet(); A().render(); A().toast('Route stopped'); }; };
    if (CP.live) CP.live.bindMore(); if (CP.safety) CP.safety.bindMore(); if (CP.helpers) CP.helpers.bindMore();
  }

  CP.guide = { detour: () => G.det, begin, end, on, pages, pageHtml, fix, tick, simGrade, onMap, offMap, moreSheet, backToStart, speak, state: () => G, dm };
  CP.ride.simGrade = simGrade;
})(typeof window !== 'undefined' ? window : globalThis);
