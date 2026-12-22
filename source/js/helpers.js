/* CrankPulse ride helpers: spoken updates, the battery saver and the head-home alert.
   - Spoken updates: every so many km or minutes, the phone says the distance, time, speed and heart rate (like Strava and Cyclemeter).
     They wait for a turn prompt to finish instead of cutting it off.
   - Battery saver: a black screen with dimmer numbers, no live map (the route prompts still work) and a slower screen refresh.
     'Auto' turns it on at 20% battery where the browser tells the battery level (not on iPhone).
   - Head home: a turn-around alert after so many minutes or km, and a "be home by" time or sunset. It works out how long the ride
     home takes from the distance back to the start and your average speed, and warns 10 minutes before you need to leave. */
(function (root) {
  const CP = root.CP = root.CP || {};
  const U = CP.u, A = () => CP.app, S = () => CP.ride.cfg();
  const $ = (s, r) => (r || document).querySelector(s);
  const now = () => (root.__cpNow ? root.__cpNow() : Date.now());
  const TALK = [['0', 'Off'], ['k1', 'Every 1 km'], ['k2', 'Every 2 km'], ['k5', 'Every 5 km'], ['m5', 'Every 5 minutes'], ['m10', 'Every 10 minutes'], ['m15', 'Every 15 minutes']];
  const SAYS = [['dist', 'Distance'], ['time', 'Ride time'], ['spd', 'Average speed'], ['hr', 'Heart rate'], ['pwr', 'Power'], ['clock', 'Time of day']];
  const SAVER = [['off', 'Off'], ['on', 'On for every ride'], ['auto', 'Auto at 20% battery']];
  const H = { on: false, auto: false, n: 0, pend: null, pendAt: 0, hm: 0, hk: 0, w1: 0, w2: 0, est: null, estAt: 0 };
  const cfg = () => { const s = S(); if (!s.talk || typeof s.talk !== 'object') s.talk = { every: '0', say: ['dist', 'time', 'spd', 'hr'] }; if (!Array.isArray(s.talk.say)) s.talk.say = ['dist', 'time', 'spd', 'hr'];
    if (!s.home || typeof s.home !== 'object') s.home = { min: 0, km: 0, by: '', sun: false }; if (!s.saver) s.saver = 'off'; return s; };
  const nm = (arr, v) => (arr.find(x => x[0] === v) || [])[1] || '';

  /* ---------- spoken updates ---------- */
  const every = () => { const e = cfg().talk.every || '0'; return e === '0' ? null : { k: e[0], n: +e.slice(1) }; };
  const count = (v, e) => (e.k === 'k' ? Math.floor(v.distance / 1000 / e.n) : Math.floor(v.timer / 60000 / e.n));
  function spokenTime(ms) { const m = Math.floor(ms / 60000), h = Math.floor(m / 60), r = m % 60; return h ? h + (h === 1 ? ' hour' : ' hours') + (r ? ' ' + r + (r === 1 ? ' minute' : ' minutes') : '') : m + (m === 1 ? ' minute' : ' minutes'); }
  function updateText(v) {
    const say = cfg().talk.say, out = [], has = k => say.indexOf(k) >= 0;
    if (has('dist')) { const k = Math.round(v.distance / 100) / 10; out.push(k + (k === 1 ? ' kilometre' : ' kilometres')); }
    if (has('time')) out.push(spokenTime(v.timer));
    if (has('spd') && v.avgSpeed > 0) out.push('average ' + Math.round(v.avgSpeed * 3.6) + ' kilometres an hour');
    if (has('hr') && v.hr != null) out.push('heart rate ' + Math.round(v.hr));
    if (has('pwr') && v.p30 != null) out.push('power ' + Math.round(v.p30) + ' watts');
    if (has('clock')) out.push('the time is ' + U.clock(now()));
    if (CP.ghost && CP.ghost.spoken()) out.push(CP.ghost.spoken());
    return out.length ? out.join('. ') + '.' : '';
  }
  /* say it now, or wait (up to 20 s) for the voice to be free */
  function say(t) { if (!t || !CP.guide) return; if (CP.guide.speak(t, { update: true, soft: true }) === false) { H.pend = t; H.pendAt = now(); } else H.pend = null; }
  function talkTick(v) {
    const e = every(); if (!e) return;
    const n = count(v, e); if (n > H.n) { H.n = n; say(updateText(v)); }
    else if (H.pend && now() - H.pendAt < 20000) { if (CP.guide.speak(H.pend, { update: true, soft: true }) !== false) H.pend = null; }
    else H.pend = null;
  }

  /* ---------- battery saver ---------- */
  function paintSaver() { document.documentElement.classList.toggle('saver', !!H.on && CP.ride.state().mounted); }
  function setSaver(on, why) {
    if (!!on === H.on) return; H.on = !!on; A().render();
    if (why) { A().toast(why, 4000); if (CP.guide) CP.guide.speak(why, { update: true }); }
  }
  function saverTick() {
    if (cfg().saver !== 'auto' || H.on || H.auto) return;
    const b = CP.ride.state().battery; if (b != null && b <= 0.2) { H.auto = true; setSaver(true, 'Battery low. Battery saver is on.'); }
  }

  /* ---------- head home ---------- */
  function deadline(t) {
    const h = cfg().home, R = CP.ride.state(), out = [];
    if (/^\d{1,2}:\d{2}$/.test(h.by || '')) { const [hh, mm] = h.by.split(':').map(Number), d = new Date(R.rec && R.rec.startT ? R.rec.startT : t); d.setHours(hh, mm, 0, 0); if (d.getTime() < (R.rec && R.rec.startT || t) - 60000) d.setDate(d.getDate() + 1); out.push([d.getTime(), h.by]); }
    if (h.sun && R.sun && R.sun.set) out.push([R.sun.set.getTime(), 'sunset']);
    out.sort((a, b) => a[0] - b[0]); return out[0] || null;
  }
  /* how far it is back to the start and how long that takes */
  function estimate(v, t) {
    const R = CP.ride.state(), rec = R.rec; if (!rec) return null;
    const f = rec.lastFix, p0 = rec.startPos || (rec.points.find(p => p.lat != null) || null);
    let d = null;
    if (f && p0) {
      const G = CP.guide && CP.guide.state();
      d = Math.min(CP.geo.dist(f.lat, f.lon, p0.lat, p0.lon) * 1.3, v.distance || 0);
      if (G && G.r && !G.temp && !G.done && G.r.pts && G.r.pts.length) { const e = G.r.pts[G.r.pts.length - 1]; d = Math.max(0, G.r.len - G.x) + CP.geo.dist(e[0], e[1], p0.lat, p0.lon) * 1.3; }
    }
    const spd = v.avgSpeed > 2 ? v.avgSpeed : 3, need = d == null ? null : d / spd * 1000, dl = deadline(t);
    return { d, need, by: dl ? dl[0] : null, byName: dl ? dl[1] : '', leave: dl && need != null ? dl[0] - need : null };
  }
  function homeTick(v, t) {
    const h = cfg().home;
    if (h.min > 0 && !H.hm && v.timer >= h.min * 60000) { H.hm = 1; alert('↩ Time to turn around', 'Time to turn around. You have ridden ' + spokenTime(v.timer) + '.'); }
    if (h.km > 0 && !H.hk && v.distance >= h.km * 1000) { H.hk = 1; alert('↩ Time to turn around: ' + U.dist(v.distance) + ' km done', 'Time to turn around. You have ridden ' + (Math.round(v.distance / 100) / 10) + ' kilometres.'); }
    const e = H.est; if (!e || e.by == null || e.need == null || e.d < 300 || v.timer < 120000) return;
    const slack = e.by - t - e.need, when = e.byName === 'sunset' ? 'before sunset' : 'by ' + e.byName, mins = Math.max(1, Math.round(e.need / 60000));
    if (slack <= 0 && !H.w2) { H.w2 = H.w1 = 1; alert('🏠 Head home now: about ' + mins + ' min to get back ' + when, 'Head home now. It is about ' + mins + ' minutes back, and you want to be home ' + when + '.'); }
    else if (slack <= 600000 && !H.w1) { H.w1 = 1; alert('🏠 Head home in 10 min to be back ' + when, 'Head home in about 10 minutes to be back ' + when + '. It is about ' + mins + ' minutes back.'); }
  }
  function alert(msg, words) { CP.ride.alert(msg, 3); if (CP.guide) CP.guide.speak(words, { update: true }); }

  /* ---------- called by the ride screen ---------- */
  function begin(v) {
    const e = every(); Object.assign(H, { n: e && v ? count(v, e) : 0, pend: null, hm: 0, hk: 0, w1: 0, w2: 0, est: null, estAt: 0, auto: false });
    H.on = cfg().saver === 'on';
    if (v) { const h = cfg().home; if (h.min > 0 && v.timer >= h.min * 60000) H.hm = 1; if (h.km > 0 && v.distance >= h.km * 1000) H.hk = 1; }
  }
  function end() { H.on = false; H.pend = null; H.est = null; document.documentElement.classList.remove('saver'); }
  function tick(v, t) {
    if (t - H.estAt > 4000 || !H.est) { H.estAt = t; H.est = estimate(v, t); }
    if (v.status !== 'recording') return;
    talkTick(v); saverTick(); homeTick(v, t);
  }

  /* ---------- settings (in Settings, Riding) ---------- */
  function homeText() { const h = cfg().home, a = []; if (h.min) a.push(h.min + ' min'); if (h.km) a.push(h.km + ' km'); if (h.by) a.push('by ' + h.by); if (h.sun) a.push('sunset'); return a.length ? a.join(', ') : 'Off'; }
  function items() {
    const s = cfg();
    return '<button class="item" id="rsTK"><span class="l"><b>Spoken updates</b><small>Says your distance, time and speed as you ride</small></span><span class="r">' + U.esc(nm(TALK, s.talk.every) || 'Off') + '</span></button>' +
      '<button class="item" id="rsBS"><span class="l"><b>Battery saver</b><small>Black screen, no live map, slower refresh</small></span><span class="r">' + U.esc(nm(SAVER, s.saver).replace(' for every ride', '').replace(' at 20% battery', '')) + '</span></button>' +
      '<button class="item" id="rsHH"><span class="l"><b>Head home alert</b><small>Turn around in time, or be home by a time or sunset</small></span><span class="r">' + U.esc(homeText()) + '</span></button>';
  }
  function talkSheet() {
    const s = cfg();
    A().sheet('<h3>Spoken updates</h3><p class="dim">The phone speaks while you ride, so you can keep your eyes on the road. Sounds must be on.</p><div class="list">' + TALK.map(x => '<button class="item" data-tk="' + x[0] + '" aria-pressed="' + (s.talk.every === x[0]) + '"><span class="l"><b>' + x[1] + '</b></span><span class="r">' + (s.talk.every === x[0] ? '✓' : '') + '</span></button>').join('') + '</div>' +
      '<p class="dim">What to say</p><div class="tx" id="tkSay">' + SAYS.map(x => '<button data-sy="' + x[0] + '" aria-pressed="' + (s.talk.say.indexOf(x[0]) >= 0) + '">' + x[1] + '</button>').join('') + '</div><p></p>' +
      '<div class="row"><button class="btn" id="tkTry">▶ Hear one</button><button class="btn pri" id="tkOk">Done</button></div>');
    document.querySelectorAll('[data-tk]').forEach(b => { b.onclick = () => { cfg().talk.every = b.dataset.tk; A().save(); talkSheet(); }; });
    document.querySelectorAll('[data-sy]').forEach(b => { b.onclick = () => { const a = cfg().talk.say, k = b.dataset.sy, i = a.indexOf(k); if (i >= 0) a.splice(i, 1); else a.push(k); A().save(); b.setAttribute('aria-pressed', i < 0); }; });
    $('#tkTry').onclick = () => { const t = updateText({ distance: 12400, timer: 2520000, avgSpeed: 5.1, hr: 138, p30: 165 }) || 'Choose something to say.'; if (CP.guide) CP.guide.speak(t, { update: true }); A().toast(t, 4000); };
    $('#tkOk').onclick = () => { A().closeSheet(); A().render(); };
  }
  function homeSheet() {
    const h = cfg().home;
    A().sheet('<h3>Head home alert</h3><p class="dim">A beep, a message and a voice when it is time to head back. Leave a box empty for off.</p>' +
      '<label class="dim" for="hhMin">Turn around after … minutes</label><input class="field" id="hhMin" type="number" inputmode="numeric" min="0" max="600" placeholder="Off" value="' + (h.min || '') + '">' +
      '<label class="dim" for="hhKm">Turn around after … km</label><input class="field" id="hhKm" type="number" inputmode="decimal" min="0" max="500" placeholder="Off" value="' + (h.km || '') + '">' +
      '<label class="dim" for="hhBy">Be home by</label><input class="field" id="hhBy" type="time" value="' + U.esc(h.by || '') + '">' +
      '<div class="list"><button class="item" id="hhSun" aria-pressed="' + !!h.sun + '"><span class="l"><b>Be home before sunset</b><small>From where you are and today\'s date</small></span><span class="r">' + (h.sun ? 'On' : 'Off') + '</span></button></div>' +
      '<p class="dim" style="font-size:13px">With a time or sunset, CrankPulse works out how long the ride back to your start takes at your average speed, and tells you 10 minutes before you need to leave.</p>' +
      '<div class="err" id="hhErr"></div><div class="row"><button class="btn" id="hhNo">Cancel</button><button class="btn pri" id="hhOk">Save</button></div>');
    let sun = !!h.sun;
    $('#hhSun').onclick = () => { sun = !sun; $('#hhSun').setAttribute('aria-pressed', sun); $('#hhSun .r').textContent = sun ? 'On' : 'Off'; };
    $('#hhNo').onclick = A().closeSheet;
    $('#hhOk').onclick = () => {
      const mi = parseFloat($('#hhMin').value), km = parseFloat($('#hhKm').value), by = ($('#hhBy').value || '').trim();
      if (by && !/^\d{1,2}:\d{2}$/.test(by)) return ($('#hhErr').textContent = 'Enter a time like 17:30.');
      cfg().home = { min: mi > 0 ? Math.round(mi) : 0, km: km > 0 ? Math.round(km * 10) / 10 : 0, by: by.slice(0, 5), sun };
      A().save(); A().closeSheet(); A().render();
    };
  }
  function bindSettings() {
    if ($('#rsTK')) $('#rsTK').onclick = talkSheet;
    if ($('#rsBS')) $('#rsBS').onclick = () => A().choose('Battery saver', SAVER, cfg().saver, v => { cfg().saver = v; A().save(); A().render(); });
    if ($('#rsHH')) $('#rsHH').onclick = homeSheet;
  }
  /* the ride's More sheet: saver on or off now, and an update on demand */
  function moreItems() { return [['mSaver', H.on ? 'Turn battery saver off' : 'Turn battery saver on', H.on ? 'Brings the map back' : 'Black screen and no live map'], ['mSay', 'Say an update now', 'Distance, time and speed']]; }
  function bindMore() {
    if ($('#mSaver')) $('#mSaver').onclick = () => { A().closeSheet(); setSaver(!H.on); };
    if ($('#mSay')) $('#mSay').onclick = () => { A().closeSheet(); const R = CP.ride.state(), v = R.rec.get(now()); const t = updateText(v) || 'Nothing to say yet.'; if (CP.guide) CP.guide.speak(t, { update: true }); A().toast(t, 4000); };
  }

  CP.helpers = { begin, end, tick, saving: () => H.on, paintSaver, home: () => H.est, items, bindSettings, moreItems, bindMore, updateText, estimate, state: () => H, TALK, SAVER };
})(typeof window !== 'undefined' ? window : globalThis);
