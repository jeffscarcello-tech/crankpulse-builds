/* CrankPulse bike radar and gears.
   Radar: cars coming from behind, from a Garmin Varia (or a radar that works like one) paired in Settings, Sensors.
   Only the distance of each car is used (see gatt.js parseRadar). A strip at the right edge of the ride screen shows each car
   moving up toward you, a beep and "Car behind" when one appears, and a short tone when the road behind is clear again.
   Gears: which gear you are in, worked out from speed and cadence and the chainrings and cogs you set (no electronic gears needed). */
(function (root) {
  const CP = root.CP = root.CP || {};
  const U = CP.u, A = () => CP.app, S = () => CP.ride.cfg();
  const $ = (s, r) => (r || document).querySelector(s);
  const now = () => (root.__cpNow ? root.__cpNow() : Date.now());
  const STALE = 2000;    // a car the radar stopped naming for 2 s has passed or turned off
  const QUIET = 3000;    // no message at all for 3 s: the radar is not talking (shown grey, never "clear")
  const FAR = 150, NEAR = 40;

  /* ---------- radar ---------- */
  const R = { tracks: {}, heard: 0, seen: 0, base: 0, alertAt: 0, had: false };
  const opt = () => { const s = S(); if (!s.radar || typeof s.radar !== 'object') s.radar = { alert: true, voice: true, clear: true }; return s.radar; };
  function sweep(t) { Object.keys(R.tracks).forEach(k => { if (t - R.tracks[k].at > STALE) delete R.tracks[k]; }); }
  function feed(p, t) {
    if (!p || p.kind === 'bad') return;
    R.heard = t; let fresh = false;
    if (p.kind === 'cars') {
      const named = {}; p.cars.forEach(c => { named[c.id] = 1; });
      p.cars.forEach(c => {
        let tr = R.tracks[c.id]; const sib = R.tracks[c.id ^ 0x40];
        /* the same car can come back under the other form of its id: carry it on if it was heard a moment ago, close by */
        if (!tr && sib && !named[c.id ^ 0x40] && t - sib.at <= 1000 && Math.abs(sib.d - c.d) <= 10) { tr = sib; delete R.tracks[c.id ^ 0x40]; R.tracks[c.id] = tr; }
        if (!tr) { tr = R.tracks[c.id] = { born: t, d: c.d, at: t }; R.seen++; fresh = true; }
        tr.d = c.d; tr.at = t;
      });
    }
    sweep(t); check(t, fresh);
  }
  function gone() { R.heard = 0; R.tracks = {}; R.had = false; }
  function cars(t) { t = t == null ? now() : t; sweep(t); return Object.keys(R.tracks).map(k => R.tracks[k]).sort((a, b) => a.d - b.d); }
  const device = () => (CP.ble ? CP.ble.list().find(x => x.kind === 'radar') : null);
  /* none: no radar paired; off: paired, not connected; quiet: connected but silent; clear; cars */
  function state(t) {
    t = t == null ? now() : t; const d = device();
    if (!d) return 'none'; if (d.state !== 'on') return 'off'; if (!R.heard || t - R.heard > QUIET) return 'quiet';
    return cars(t).length ? 'cars' : 'clear';
  }
  const riding = () => CP.ride && CP.ride.active && CP.ride.active();
  function check(t, fresh) {
    const n = cars(t).length, o = opt();
    if (fresh && n > 0 && riding() && t - R.alertAt > 2500) {
      R.alertAt = t;
      if (o.alert && S().sound) CP.ride.beep(2);
      if (o.voice && CP.guide) CP.guide.speak(n > 1 ? n + ' cars behind' : 'Car behind', { update: true });
    }
    if (n > 0) R.had = true;
    else if (R.had && state(t) === 'clear') { R.had = false; if (o.clear && S().sound && riding()) CP.ride.beep(1); }
  }
  function begin() { R.base = R.seen; R.had = false; }
  const passed = () => R.seen - R.base;

  /* the strip on the ride screen: you at the top, cars below at their distance, 0 to 150 m */
  function stripHtml() { return device() ? '<div class="rdr" id="rRdr" role="img" aria-label="Radar"><b>▲</b><div class="rdl" id="rRdl"></div></div>' : ''; }
  function paint(t) {
    t = t == null ? now() : t; const e = $('#rRdr'); if (!e) return;
    const st = state(t), cs = st === 'cars' ? cars(t) : [], near = cs.length && cs[0].d < NEAR;
    if (riding()) check(t, false);
    const cls = 'rdr ' + st + (near ? ' near' : '');
    if (e.className !== cls) e.className = cls;
    const key = cs.map(c => c.d).join(',');
    if (e.dataset.k !== key) {
      e.dataset.k = key;
      $('#rRdl', e).innerHTML = cs.slice(0, 8).map(c => '<i style="top:' + Math.min(100, c.d / FAR * 100).toFixed(1) + '%"' + (c.d < NEAR ? ' class="n"' : '') + '></i>').join('');
    }
    e.setAttribute('aria-label', st === 'cars' ? 'Radar: ' + cs.length + (cs.length > 1 ? ' cars' : ' car') + ', nearest ' + cs[0].d + ' m' : st === 'clear' ? 'Radar: clear' : 'Radar: no signal');
  }
  const NA = () => U.NA;
  const field = {
    cars: () => { const st = state(); return st === 'cars' ? String(cars().length) : st === 'clear' ? '0' : NA(); },
    near: () => { const st = state(); return st === 'cars' ? String(cars()[0].d) : NA(); },
    passed: () => (device() ? String(passed()) : NA())
  };
  function settingsSheet() {
    const o = opt(), on = k => (o[k] ? 'On' : 'Off');
    A().sheet('<h3>Bike radar</h3><p class="dim">A rear radar light (Garmin Varia, or one that works with it) sees cars up to about 140 m behind you. The strip at the right of the ride screen shows each car coming closer; it turns red under ' + NEAR + ' m. CrankPulse shows how far away cars are, not how fast they are coming. Always look behind before you move over.</p><div class="list">' +
      '<button class="item" id="rdA"><span class="l"><b>Beep for a car</b></span><span class="r">' + on('alert') + '</span></button>' +
      '<button class="item" id="rdV"><span class="l"><b>Say "Car behind"</b></span><span class="r">' + on('voice') + '</span></button>' +
      '<button class="item" id="rdC"><span class="l"><b>Tone when the road is clear</b></span><span class="r">' + on('clear') + '</span></button></div><p></p><button class="btn pri" id="rdOk">Done</button>');
    const flip = k => () => { o[k] = !o[k]; A().save(); settingsSheet(); };
    $('#rdA').onclick = flip('alert'); $('#rdV').onclick = flip('voice'); $('#rdC').onclick = flip('clear'); $('#rdOk').onclick = A().closeSheet;
  }

  /* ---------- gears from speed and cadence ---------- */
  const PRESETS = [
    ['road', 'Road 2×11 (50/34, 11–28)', [50, 34], [11, 12, 13, 14, 15, 17, 19, 21, 23, 25, 28]],
    ['road12', 'Road 2×12 (48/35, 10–33)', [48, 35], [10, 11, 12, 13, 14, 15, 17, 19, 21, 24, 27, 30, 33]],
    ['gravel', 'Gravel 1×11 (40, 11–42)', [40], [11, 13, 15, 17, 19, 21, 24, 28, 32, 36, 42]],
    ['mtb', 'Mountain bike 1×12 (32, 10–51)', [32], [10, 12, 14, 16, 18, 21, 24, 28, 33, 39, 45, 51]],
    ['kid', 'Kids 1×7 (32, 11–28)', [32], [11, 13, 15, 18, 21, 24, 28]]
  ];
  const G = { front: null, at: 0 };
  function gears() { const g = S().gears; return g && Array.isArray(g.front) && Array.isArray(g.rear) && g.front.length && g.rear.length ? g : null; }
  /* how many times the wheel turns for one turn of the pedals; needs pedalling (cadence 40+) and moving (7 km/h+) */
  /* the wheel sensor's speed when there is one: GPS speed lags a few seconds behind a shift */
  function ratio(v) {
    const b = CP.ble ? CP.ble.values() : {}, spd = b.spd != null ? b.spd : v && v.speed, cad = b.cad != null ? b.cad : v && v.cad;
    if (cad == null || spd == null || cad < 40 || spd < 2) return null;
    const circ = (S().wheel || 2105) / 1000; return spd / (cad / 60 * circ);
  }
  function gear(v) {
    const r = ratio(v), g = gears(); if (r == null || !g) return null;
    const all = [];
    g.front.forEach(f => g.rear.forEach(c => all.push({ f, c, e: Math.abs(r - f / c) / (f / c) })));
    all.sort((a, b) => a.e - b.e); let best = all[0];
    /* two chainrings can give almost the same gear: stay on the chainring you were on while it fits */
    if (g.front.indexOf(G.front) < 0) G.front = null;
    if (G.front != null && best.f !== G.front) { const same = all.find(x => x.f === G.front); if (same.e < 0.02) best = same; }
    /* between gears (mid-shift) or slipping: show nothing rather than a wrong gear. Near-identical gears on two rings are one choice */
    const next = all.find(x => x !== best && Math.abs(x.f / x.c - best.f / best.c) / (best.f / best.c) > 0.02);
    if (best.e > 0.025 || (next && next.e < best.e * 2)) return null;
    G.front = best.f; return best;
  }
  const gearText = v => { const g = gear(v); return g ? (gears().front.length > 1 ? g.f + '×' + g.c : String(g.c)) : NA(); };
  const ratioText = v => { const r = ratio(v); return r == null ? NA() : r.toFixed(2); };
  const nums = s => String(s || '').split(/[^0-9]+/).map(Number).filter(n => n >= 6 && n <= 80);
  function gearSheet() {
    const g = gears(), cur = g ? (g.preset || 'own') : '';
    A().sheet('<h3>Gears</h3><p class="dim">CrankPulse works out your gear from speed and cadence, so it needs a cadence sensor, and a wheel speed sensor for the best result. Add a <b>Gear</b> field to a ride screen.</p><div class="list">' +
      PRESETS.map(p => '<button class="item" data-gp="' + p[0] + '"><span class="l"><b>' + p[1] + '</b></span><span class="r">' + (cur === p[0] ? '✓' : '') + '</span></button>').join('') +
      '<button class="item" id="gpOwn"><span class="l"><b>My own</b><small>' + (g && cur === 'own' ? g.front.join('/') + ' · ' + g.rear.join(', ') : 'Type the teeth on your chainrings and cogs') + '</small></span><span class="r">' + (cur === 'own' ? '✓' : '') + '</span></button>' +
      (g ? '<button class="item" id="gpOff"><span class="l"><b>Do not show gears</b></span></button>' : '') + '</div><p></p><button class="btn" id="gpNo">Close</button>');
    document.querySelectorAll('#sheetBody [data-gp]').forEach(b => { b.onclick = () => { const p = PRESETS.find(x => x[0] === b.dataset.gp); S().gears = { preset: p[0], front: p[2].slice(), rear: p[3].slice() }; G.front = null; A().save(); A().closeSheet(); A().toast('Gears set: ' + p[1]); A().render(); }; });
    $('#gpOwn').onclick = ownSheet; $('#gpNo').onclick = A().closeSheet;
    if ($('#gpOff')) $('#gpOff').onclick = () => { S().gears = null; A().save(); A().closeSheet(); A().render(); };
  }
  function ownSheet() {
    const g = gears();
    A().sheet('<h3>My gears</h3><p class="dim">The number of teeth, separated by commas. Most are printed on the part.</p><label class="lbl" for="gpF">Chainrings at the pedals</label><input class="field" id="gpF" inputmode="numeric" placeholder="50, 34" value="' + (g ? g.front.join(', ') : '') + '">' +
      '<label class="lbl" for="gpR">Cogs at the back wheel</label><input class="field" id="gpR" inputmode="numeric" placeholder="11, 12, 13, 14, 15, 17, 19, 21, 23, 25, 28" value="' + (g ? g.rear.join(', ') : '') + '"><div class="err" id="gpErr"></div><div class="row"><button class="btn" id="gpBack">Back</button><button class="btn pri" id="gpSave">Save</button></div>');
    $('#gpBack').onclick = gearSheet;
    $('#gpSave').onclick = () => {
      const f = nums($('#gpF').value), r = nums($('#gpR').value);
      if (!f.length || f.length > 3) return ($('#gpErr').textContent = 'Enter 1 to 3 chainrings, like 50, 34.');
      if (!r.length || r.length > 14) return ($('#gpErr').textContent = 'Enter 1 to 14 cogs, like 11, 13, 15.');
      S().gears = { preset: 'own', front: f.sort((a, b) => b - a), rear: r.sort((a, b) => a - b) }; G.front = null; A().save(); A().closeSheet(); A().toast('Gears saved'); A().render();
    };
  }
  const gearLabel = () => { const g = gears(); if (!g) return 'Off'; const p = PRESETS.find(x => x[0] === g.preset); return p ? p[1].split(' (')[0] : g.front.join('/') + ' × ' + g.rear.length; };

  CP.radar = { feed, gone, cars, state, begin, passed, stripHtml, paint, field, settingsSheet, device, gearSheet, gearLabel, gear, ratio, gearText, ratioText, PRESETS, NEAR, FAR, _r: R };
})(typeof window !== 'undefined' ? window : globalThis);
