/* CrankPulse coach screens: sensors and training settings, the workout picker and builder, the workout and trainer
   pages on the ride screen, and what to offer after a ride (a new FTP, a new max heart rate). */
(function (root) {
  const CP = root.CP = root.CP || {};
  const U = CP.u, A = () => CP.app, T = () => CP.train, B = () => CP.ble;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [].slice.call((r || document).querySelectorAll(s));
  const now = () => (root.__cpNow ? root.__cpNow() : Date.now());
  const S = () => CP.ride.cfg();
  const STATE = { on: 'Connected', connecting: 'Connecting…', lost: 'Reconnecting…', off: 'Not connected' };
  const KN = k => (B().KINDS[k] || { name: k }).name;

  /* what to say when a sensor does not connect: the browser's reason helps to find the cause */
  const noConn = d => d.name + ' did not connect (' + (d.err || 'no answer') + '). Close any other app that is using it, then tap it to try again.';
  const noPair = e => 'Pairing did not work (' + B().why(e) + '). Try again, or send this with Report a problem.';

  /* a strap can be connected without reading a pulse: say so, because the cure is different from a lost connection */
  const stateOf = d => (d.state === 'on' && d.kind === 'hr' && d.pulse === false ? 'Connected, no pulse' : STATE[d.state]);
  const hrHelp = d => (d.kind !== 'hr' || !(d.drops || d.noPulse) ? '' : '<p class="dim">Since you opened CrankPulse: connection lost <b>' + (d.drops || 0) + '</b> ×, no pulse read <b>' + (d.noPulse || 0) + '</b> ×.</p><p class="dim">' + ((d.drops || 0) >= (d.noPulse || 0) ? 'Connection lost: put the phone in front of you, close other apps and machines that use the strap, and try a new battery.' : 'No pulse: wet the pads, tighten the strap, and check that it sits just below the chest muscles.') + '</p>');

  /* one sensor: how it is doing, connect it, or unpair it (Settings and the Ride tab) */
  function sensorSheet(id) {
    const d = B().list().find(x => x.id === id); if (!d) return;
    A().sheet('<h3>' + U.esc(d.name) + '</h3><p class="dim">' + KN(d.kind) + ' · ' + stateOf(d) + (d.batt != null ? ' · battery ' + d.batt + '%' : '') + '</p>' + hrHelp(d) + '<p class="dim">Unpair it to stop CrankPulse using it, or to free it for another app or phone. You can pair it again any time.</p>' +
      (d.state === 'off' ? '<button class="btn pri" id="fxCn">Connect</button><p></p>' : '') + '<div class="row"><button class="btn" id="fxNo">Keep</button><button class="btn bad" id="fxYes">Unpair</button></div>');
    $('#fxNo').onclick = A().closeSheet;
    $('#fxYes').onclick = () => { B().forget(id); A().closeSheet(); A().toast(d.name + ' unpaired', 3000); A().render(); };
    if ($('#fxCn')) $('#fxCn').onclick = () => { A().closeSheet(); connectOne(d); };
  }
  function connectOne(d) {
    if (d.state === 'connecting') return;
    if (!B().available()) return A().toast('Open CrankPulse in Bluefy to connect Bluetooth sensors', 4000);
    B().connect(d.id).then(ok => { A().toast(ok ? d.name + ' connected' : noConn(d), ok ? 3500 : 7000); A().render(); }).catch(e => { if (!B().cancelled(e)) A().toast(noPair(e), 7000); A().render(); });
  }
  /* tapping a sensor connects it when it is off, and otherwise opens its sheet */
  const tapSensor = id => { const d = B().list().find(x => x.id === id); if (d) d.state === 'off' ? connectOne(d) : sensorSheet(id); };

  /* ---------- sensors (Settings) ---------- */
  function sensorRows() {
    return B().list().map(d => '<div class="item"><button class="l snl" data-cn="' + U.esc(d.id) + '"><b>' + U.esc(d.name) + '</b><small>' + KN(d.kind) + ' · <span class="sn-' + d.state + '">' + stateOf(d) + '</span>' + (d.batt != null ? ' · battery ' + d.batt + '%' : '') + '</small></button><button class="mini" data-fx="' + U.esc(d.id) + '" aria-label="Unpair ' + U.esc(d.name) + '">✕</button></div>').join('');
  }
  function sensorsHtml() {
    const s = S();
    return '<div class="card"><h2>Sensors</h2>' + (B().available() ? '' : '<p class="dim" style="font-size:14px">To pair Bluetooth sensors on iPhone, open CrankPulse in the free <b>Bluefy</b> browser (App Store). Safari cannot use Bluetooth. The App Store version of CrankPulse will pair them directly.</p>') +
      '<div class="list" id="snList">' + sensorRows() +
      '<button class="item" id="snAdd"><span class="l"><b>Add a sensor</b><small>Heart rate, speed/cadence, power meter, smart trainer, bike radar, e-bike</small></span><span class="r">+</span></button>' +
      (CP.radar && CP.radar.device() ? '<button class="item" id="snRadar"><span class="l"><b>Bike radar</b><small>Beeps and the strip on the ride screen</small></span></button>' : '') +
      '<button class="item" id="snGear"><span class="l"><b>Gears</b><small>Show your gear from speed and cadence</small></span><span class="r">' + (CP.radar ? CP.radar.gearLabel() : '') + '</span></button>' +
      '<button class="item" id="snWheel"><span class="l"><b>Wheel size</b><small>For a wheel speed sensor</small></span><span class="r">' + s.wheel + ' mm</span></button>' +
      '<button class="item" id="snBuy"><span class="l"><b>Which sensors to get</b><small>What works with CrankPulse</small></span></button></div></div>';
  }
  function bindSensors() {
    const done = () => { A().save(); A().render(); };
    $$('button[data-fx]').forEach(b => { b.onclick = () => sensorSheet(b.dataset.fx); });
    $$('button[data-cn]').forEach(b => { b.onclick = () => tapSensor(b.dataset.cn); });
    $('#snAdd').onclick = addSensor;
    if ($('#snRadar')) $('#snRadar').onclick = () => CP.radar.settingsSheet();
    $('#snGear').onclick = () => CP.radar.gearSheet();
    $('#snWheel').onclick = () => A().choose('Wheel size', [['2105', '700 x 25c road (2105 mm)'], ['2096', '700 x 23c (2096 mm)'], ['2136', '700 x 28c (2136 mm)'], ['2155', '700 x 32c (2155 mm)'], ['2205', '700 x 40c gravel (2205 mm)'], ['2234', '29 x 2.1 MTB (2234 mm)'], ['2186', '27.5 x 2.25 MTB (2186 mm)'], ['2068', '26 x 2.1 (2068 mm)'], ['1953', '24 inch (1953 mm)'], ['1615', '20 inch (1615 mm)']], String(S().wheel), v => { S().wheel = +v; done(); });
    $('#snBuy').onclick = () => A().sheet('<h3>Sensors that work with CrankPulse</h3><p class="dim">Anything that uses standard Bluetooth works. Good choices:</p>' +
      '<p><b>Heart rate strap</b><br>Garmin HRM-Dual, Wahoo TICKR or Polar H10.</p><p><b>Speed and cadence</b><br>Wahoo RPM set or Garmin Speed Sensor 2 + Cadence Sensor 2.</p><p><b>Power meter</b> (later)<br>Pedals or a crank arm with Bluetooth.</p>' +
      '<p><b>Smart trainer</b><br>Your trainer works if it says <b>Bluetooth FTMS</b> (most from 2020 on: Wahoo, Tacx, Elite, Saris, JetBlack, Zwift Hub). Then CrankPulse can set the power (ERG), resistance and slope.</p><button class="btn pri" id="byOk">Got it</button>') || ($('#byOk').onclick = A().closeSheet);
  }
  function addSensor() {
    if (!B().available()) return A().sheet('<h3>Bluetooth needs Bluefy</h3><p class="dim">On iPhone, Safari cannot use Bluetooth sensors. Install the free Bluefy browser from the App Store, open CrankPulse there and sign in, then pair your sensors. Your rides and settings sync through your account backup.</p><button class="btn pri" id="nbOk">OK</button>') || ($('#nbOk').onclick = A().closeSheet);
    A().sheet('<h3>Add a sensor</h3><p class="dim">Wake the sensor first: put on the strap, spin the wheel or pedals, or turn the trainer on.</p><div class="list">' + Object.keys(B().KINDS).map(k => '<button class="item" data-k="' + k + '"><span class="l"><b>' + KN(k) + '</b><small>' + B().KINDS[k].help + '</small></span><span class="r">›</span></button>').join('') + '</div><p></p><button class="btn" id="adNo">Cancel</button>');
    $('#adNo').onclick = A().closeSheet;
    $$('#sheetBody .item[data-k]').forEach(b => { b.onclick = () => { A().closeSheet(); B().pair(b.dataset.k).then(r => { A().save(); if (r.none) { A().render(); A().sheet('<h3>Nothing to read</h3><p>' + U.esc(r.d.name) + ' connected, but it shares no standard Bluetooth signals. Either it is not your bike, or it talks only to its maker\'s own app.</p><p class="dim">Speed still works from GPS, and you can add a heart rate strap or a cadence sensor.</p><button class="btn pri" id="ebOk">OK</button>'); $('#ebOk').onclick = A().closeSheet; return; } A().toast(r.ok ? r.d.name + ' paired' : noConn(r.d), r.ok ? 4000 : 7000); A().render(); }).catch(e => { if (!B().cancelled(e)) A().toast(noPair(e), 7000); }); }; });
  }

  /* ---------- training (Settings) ---------- */
  function trainingHtml() {
    const s = S(), al = s.alerts, an = Object.keys(al).filter(k => al[k] > 0).length;
    return '<div class="card"><h2>Training</h2><div class="list">' +
      '<button class="item" id="trFtp"><span class="l"><b>FTP</b><small>' + (s.ftpAt ? 'Set ' + U.esc(new Date(s.ftpAt).toLocaleDateString()) : 'The power you can hold for an hour') + '</small></span><span class="r">' + s.ftp + ' W</span></button>' +
      '<button class="item" id="trMax"><span class="l"><b>Max heart rate</b></span><span class="r">' + s.maxHr + ' bpm</span></button>' +
      '<button class="item" id="trZn"><span class="l"><b>Zones</b><small>Power and heart rate</small></span></button>' +
      '<button class="item" id="trAl"><span class="l"><b>Range alerts</b><small>Heart rate, power, cadence too high or low</small></span><span class="r">' + (an ? an + ' on' : 'Off') + '</span></button>' +
      '<button class="item" id="trWk"><span class="l"><b>Workouts</b><small>Library, FTP tests, your own</small></span><span class="r">' + (s.workouts.length ? s.workouts.length + ' yours' : '') + '</span></button></div></div>';
  }
  function numSheet(title, help, val, lo, hi, unit, cb) {
    A().sheet('<h3>' + title + '</h3><p class="dim">' + help + '</p><input class="field" id="nsIn" type="number" inputmode="numeric" min="' + lo + '" max="' + hi + '" value="' + val + '"><div class="err" id="nsErr"></div><div class="row"><button class="btn" id="nsNo">Cancel</button><button class="btn pri" id="nsOk">Save</button></div>');
    $('#nsNo').onclick = A().closeSheet; $('#nsOk').onclick = () => { const n = Math.round(parseFloat($('#nsIn').value)); if (!(n >= lo && n <= hi)) return ($('#nsErr').textContent = 'Enter ' + lo + ' to ' + hi + ' ' + unit + '.'); A().closeSheet(); cb(n); };
  }
  function bindTraining() {
    const done = () => { A().save(); A().render(); };
    $('#trFtp').onclick = () => numSheet('FTP', 'Functional threshold power: about the most you can hold for an hour. Not sure? Use 2.5 × your weight in kg, then do an FTP test.', S().ftp, 30, 600, 'W', n => { S().ftp = n; S().ftpAt = now(); done(); });
    $('#trMax').onclick = () => numSheet('Max heart rate', 'The highest heart rate you reach going all out. CrankPulse offers to raise it when a ride goes higher.', S().maxHr, 100, 230, 'bpm', n => { S().maxHrAt = now(); S().maxHr = n; done(); });
    $('#trZn').onclick = zonesSheet;
    $('#trAl').onclick = alertsSheet;
    $('#trWk').onclick = () => pickWorkout(null, true);
  }
  function zonesSheet() {
    const s = S(), row = z => '<div class="item"><span class="l"><b>Zone ' + z.n + ' · ' + z.name + '</b></span><span class="r">' + z.lo + (z.hi != null ? '–' + z.hi : '+') + '</span></div>';
    A().sheet('<h3>Zones</h3><p class="dim">Power, from your FTP of ' + s.ftp + ' W</p><div class="list zl">' + T().powerZones(s.ftp).map(row).join('') + '</div><p class="dim">Heart rate, from your max of ' + s.maxHr + ' bpm</p><div class="list zl">' + T().hrZones(s.maxHr).map(row).join('') + '</div><p></p><button class="btn pri" id="znOk">Done</button>');
    $('#znOk').onclick = A().closeSheet;
  }
  function alertsSheet() {
    const a = S().alerts, inp = (k, l) => '<div><label class="dim" for="al_' + k + '">' + l + '</label><input class="field" id="al_' + k + '" type="number" inputmode="numeric" min="0" max="2000" placeholder="Off" value="' + (a[k] || '') + '"></div>';
    A().sheet('<h3>Range alerts</h3><p class="dim">A beep and a message when you stay outside a range for 10 seconds. Leave empty for off.</p>' +
      '<div class="row two">' + inp('hrLo', 'Heart rate below') + inp('hrHi', 'Heart rate above') + '</div><div class="row two">' + inp('pwrLo', 'Power below (W)') + inp('pwrHi', 'Power above (W)') + '</div><div class="row two">' + inp('cadLo', 'Cadence below') + inp('cadHi', 'Cadence above') + '</div>' +
      '<div class="row"><button class="btn" id="alNo">Cancel</button><button class="btn pri" id="alOk">Save</button></div>');
    $('#alNo').onclick = A().closeSheet; $('#alOk').onclick = () => { const o = {}; Object.keys(a).forEach(k => { const n = parseFloat($('#al_' + k).value); o[k] = n > 0 ? n : 0; }); S().alerts = o; A().closeSheet(); A().save(); A().render(); };
  }

  /* ---------- workouts: pick, build ---------- */
  const allWorkouts = () => T().LIB.concat(S().workouts);
  const byId = id => allWorkouts().find(w => w.id === id) || null;
  const wkLine = w => U.time(T().total(w) * 1000) + ' · TSS ' + T().plannedTss(w);
  function pickWorkout(cb, manage) {
    CP.riders.rides().catch(() => []).then(rides => {
      const sg = T().suggest(rides, now(), S().ftpAt), cur = S().wkId;
      const it = w => '<div class="item"><button class="l wkl" data-w="' + U.esc(w.id) + '"><b>' + U.esc(w.name) + (cur === w.id && !manage ? ' ✓' : '') + '</b><small>' + U.esc(wkLine(w)) + '</small></button>' + (w.mine ? '<button class="mini" data-we="' + U.esc(w.id) + '" aria-label="Edit ' + U.esc(w.name) + '">✎</button>' : '') + '</div>';
      A().sheet('<h3>' + (manage ? 'Workouts' : 'Choose a workout') + '</h3>' +
        '<div class="sug"><small class="dim">Suggested today</small><b>' + U.esc(sg.w.name) + '</b><span class="dim">' + U.esc(sg.why) + '</span></div>' +
        '<div class="list">' + it(sg.w) + '</div><p class="dim">All workouts</p><div class="list">' + T().LIB.filter(w => w.id !== sg.w.id).map(it).join('') + '</div>' +
        '<p class="dim">Your workouts</p><div class="list">' + S().workouts.map(it).join('') + '<button class="item" id="wbNew"><span class="l"><b>Build a workout</b></span><span class="r">+</span></button></div><p></p>' +
        '<div class="row">' + (manage ? '' : '<button class="btn" id="wkNone">No workout</button>') + '<button class="btn" id="wkNo">Close</button></div>');
      $('#wkNo').onclick = A().closeSheet; if ($('#wkNone')) $('#wkNone').onclick = () => { S().wkId = ''; A().save(); A().closeSheet(); if (cb) cb(null); };
      $$('.wkl').forEach(b => { b.onclick = () => showWorkout(byId(b.dataset.w), cb, manage); });
      $$('button[data-we]').forEach(b => { b.onclick = () => builder(JSON.parse(JSON.stringify(byId(b.dataset.we))), () => pickWorkout(cb, manage)); });
      $('#wbNew').onclick = () => builder(null, () => pickWorkout(cb, manage));
    });
  }
  function profileSvg(w, ftp) {
    const st = T().flat(w.steps), tot = T().total(w) || 1, H = 60; let x = 0, d = '';
    st.forEach(s => { const x1 = x + s.dur / tot * 300, y0 = H - Math.min(H, s.lo / 200 * H), y1 = H - Math.min(H, (s.ramp ? s.hi : s.lo) / 200 * H), cls = s.kind === 'work' ? 'w' : 'r'; d += '<path class="' + cls + '" d="M' + x.toFixed(1) + ' ' + H + 'L' + x.toFixed(1) + ' ' + (s.free && !s.test ? H * 0.55 : y0).toFixed(1) + 'L' + x1.toFixed(1) + ' ' + (s.free && !s.test ? H * 0.55 : s.ramp ? y1 : y0).toFixed(1) + 'L' + x1.toFixed(1) + ' ' + H + 'Z"/>'; x = x1; });
    return '<svg class="wkprof" viewBox="0 0 300 ' + H + '" preserveAspectRatio="none" aria-hidden="true">' + d + '</svg>';
  }
  function showWorkout(w, cb, manage) {
    if (!w) return;
    const ftp = S().ftp, st = T().flat(w.steps);
    A().sheet('<h3>' + U.esc(w.name) + '</h3><p class="dim">' + U.esc(w.desc || '') + '</p>' + profileSvg(w, ftp) + '<p class="dim">' + U.esc(wkLine(w)) + '</p><div class="list">' +
      st.map(s => '<div class="item"><span class="l"><b>' + U.esc(s.name) + (s.rounds ? ' ' + s.round + '/' + s.rounds : '') + '</b><small>' + U.time(s.dur * 1000) + '</small></span><span class="r">' + (s.free ? (s.test ? 'All out' : 'By feel') : s.ramp ? Math.round(ftp * s.lo / 100) + '→' + Math.round(ftp * s.hi / 100) + ' W' : Math.round(ftp * s.lo / 100) + ' W') + '</span></div>').join('') + '</div><p></p>' +
      '<div class="row"><button class="btn" id="swBack">Back</button>' + (manage ? '' : '<button class="btn pri" id="swPick">Ride this</button>') + '</div>');
    $('#swBack').onclick = () => pickWorkout(cb, manage);
    if ($('#swPick')) $('#swPick').onclick = () => { S().wkId = w.id; A().save(); A().closeSheet(); if (cb) cb(w); };
  }
  /* the builder: steps and repeat blocks (work + rest, n times) */
  function builder(w, back) {
    w = w || { id: 'my' + now(), mine: true, name: 'My workout', desc: '', steps: [{ name: 'Warm up', dur: 600, kind: 'warm', lo: 50, hi: 70, ramp: true }, { name: 'Work', dur: 600, kind: 'work', lo: 88, hi: 88 }, { name: 'Cool down', dur: 300, kind: 'cool', lo: 50, hi: 50 }] };
    const line = s => s.rep ? 'Repeat ' + s.rep + ' ×: ' + s.steps.map(x => U.time(x.dur * 1000) + ' at ' + x.lo + '%').join(', ') : U.time(s.dur * 1000) + ' at ' + (s.ramp ? s.lo + '→' + s.hi : s.lo) + '% FTP';
    const draw = () => {
      A().sheet('<h3>Build a workout</h3><label class="dim" for="wbName">Name</label><input class="field" id="wbName" maxlength="40" value="' + U.esc(w.name) + '">' + profileSvg(w, S().ftp) +
        '<div class="list">' + w.steps.map((s, i) => '<div class="item"><button class="l" data-ws="' + i + '"><b>' + U.esc(s.rep ? 'Intervals' : s.name) + '</b><small>' + U.esc(line(s)) + '</small></button><button class="mini" data-wu="' + i + '" aria-label="Move up">↑</button><button class="mini" data-wx="' + i + '" aria-label="Delete step">✕</button></div>').join('') + '</div><p></p>' +
        '<div class="row"><button class="btn" id="wbStep">+ Step</button><button class="btn" id="wbRep">+ Intervals</button></div><p></p>' +
        '<div class="row">' + (S().workouts.some(x => x.id === w.id) ? '<button class="btn bad" id="wbDel">Delete</button>' : '') + '<button class="btn" id="wbNo">Cancel</button><button class="btn pri" id="wbSave">Save</button></div>');
      const keep = () => { w.name = ($('#wbName').value || '').trim() || 'My workout'; };
      $$('button[data-ws]').forEach(b => { b.onclick = () => { keep(); stepEditor(w.steps[+b.dataset.ws], s => { w.steps[+b.dataset.ws] = s; draw(); }, draw); }; });
      $$('button[data-wu]').forEach(b => { b.onclick = () => { keep(); const i = +b.dataset.wu; if (i > 0) { const a = w.steps; [a[i - 1], a[i]] = [a[i], a[i - 1]]; } draw(); }; });
      $$('button[data-wx]').forEach(b => { b.onclick = () => { keep(); if (w.steps.length <= 1) return A().toast('Keep at least one step'); w.steps.splice(+b.dataset.wx, 1); draw(); }; });
      $('#wbStep').onclick = () => { keep(); if (w.steps.length >= 30) return A().toast('At most 30 steps'); w.steps.splice(Math.max(0, w.steps.length - 1), 0, { name: 'Work', dur: 300, kind: 'work', lo: 90, hi: 90 }); draw(); };
      $('#wbRep').onclick = () => { keep(); if (w.steps.length >= 30) return A().toast('At most 30 steps'); w.steps.splice(Math.max(0, w.steps.length - 1), 0, { rep: 4, steps: [{ name: 'Hard', dur: 180, kind: 'work', lo: 110, hi: 110 }, { name: 'Easy', dur: 180, kind: 'rest', lo: 50, hi: 50 }] }); draw(); };
      $('#wbNo').onclick = back;
      if ($('#wbDel')) $('#wbDel').onclick = () => { S().workouts = S().workouts.filter(x => x.id !== w.id); if (S().wkId === w.id) S().wkId = ''; A().save(); back(); };
      $('#wbSave').onclick = () => { keep(); w.desc = 'Your workout'; const a = S().workouts.filter(x => x.id !== w.id); a.push(w); S().workouts = a; A().save(); A().toast('Workout saved'); back(); };
    };
    draw();
  }
  const KINDS = [['warm', 'Warm up'], ['work', 'Work'], ['rest', 'Rest'], ['cool', 'Cool down']];
  function stepEditor(s, ok, cancel) {
    const num = (id, l, v, lo, hi) => '<div><label class="dim" for="' + id + '">' + l + '</label><input class="field" id="' + id + '" type="number" inputmode="decimal" min="' + lo + '" max="' + hi + '" value="' + v + '"></div>';
    const get = (id, lo, hi, d) => { const n = parseFloat($('#' + id).value); return n >= lo && n <= hi ? n : d; };
    if (s.rep) {
      const [a, b] = s.steps;
      A().sheet('<h3>Intervals</h3>' + num('seN', 'How many times', s.rep, 1, 30) + '<p class="dim">Hard part</p><div class="row two">' + num('seAm', 'Minutes', a.dur / 60, 0.1, 120) + num('seAp', '% of FTP', a.lo, 30, 250) + '</div><p class="dim">Easy part</p><div class="row two">' + num('seBm', 'Minutes', b.dur / 60, 0.1, 120) + num('seBp', '% of FTP', b.lo, 30, 250) + '</div>' +
        '<div class="row"><button class="btn" id="seNo">Cancel</button><button class="btn pri" id="seOk">Done</button></div>');
      $('#seNo').onclick = cancel;
      $('#seOk').onclick = () => { const ap = get('seAp', 30, 250, a.lo), bp = get('seBp', 30, 250, b.lo); ok({ rep: Math.round(get('seN', 1, 30, s.rep)), steps: [{ name: 'Hard', kind: 'work', dur: Math.round(get('seAm', 0.1, 120, a.dur / 60) * 60), lo: ap, hi: ap }, { name: 'Easy', kind: 'rest', dur: Math.round(get('seBm', 0.1, 120, b.dur / 60) * 60), lo: bp, hi: bp }] }); };
      return;
    }
    let kind = s.kind;
    A().sheet('<h3>Step</h3><div class="seg" id="seK">' + KINDS.map(k => '<button data-k="' + k[0] + '" aria-pressed="' + (k[0] === kind) + '">' + k[1] + '</button>').join('') + '</div><p></p>' + num('seM', 'Minutes', +(s.dur / 60).toFixed(2), 0.1, 240) +
      '<div class="row two">' + num('seLo', 'Start, % of FTP', s.lo, 30, 250) + num('seHi', 'End, % of FTP', s.ramp ? s.hi : s.lo, 30, 250) + '</div><p class="dim" style="font-size:13px">A different end makes a ramp.</p>' +
      '<div class="row"><button class="btn" id="seNo">Cancel</button><button class="btn pri" id="seOk">Done</button></div>');
    $$('#seK button').forEach(b => { b.onclick = () => { kind = b.dataset.k; $$('#seK button').forEach(x => x.setAttribute('aria-pressed', x === b)); }; });
    $('#seNo').onclick = cancel;
    $('#seOk').onclick = () => { const lo = get('seLo', 30, 250, s.lo), hi = get('seHi', 30, 250, lo); ok({ name: KINDS.find(k => k[0] === kind)[1], kind, dur: Math.round(get('seM', 0.1, 240, s.dur / 60) * 60), lo, hi, ramp: hi !== lo || undefined }); };
  }

  /* ---------- the Ride tab before a ride: sensors and the workout ---------- */
  function idleHtml() {
    const list = B().list(), w = byId(S().wkId);
    return '<div class="card"><div class="list">' +
      list.map(d => '<div class="item"><button class="l snl" data-ic="' + U.esc(d.id) + '"><b>' + U.esc(d.name) + '</b><small>' + KN(d.kind) + ' · <span class="sn-' + d.state + '">' + (d.state === 'on' ? (d.batt != null ? d.batt + '% · ' : '') + (d.kind === 'hr' && d.pulse === false ? 'On, no pulse' : 'On') : d.state === 'off' ? 'Tap to connect' : STATE[d.state]) + '</span></small></button><button class="mini" data-im="' + U.esc(d.id) + '" aria-label="Options for ' + U.esc(d.name) + '">⋯</button></div>').join('') +
      '<button class="item" id="icAdd"><span class="l"><b>' + (list.length ? 'Add a sensor' : 'Sensors') + '</b><small>Heart rate, power, cadence, smart trainer</small></span><span class="r">' + (list.length ? '+' : 'Add') + '</span></button>' +
      '<button class="item" id="icWk"><span class="l"><b>Workout</b><small>' + (w ? U.esc(wkLine(w)) : 'Ride freely, or follow a plan') + '</small></span><span class="r">' + (w ? U.esc(w.name) : 'None') + '</span></button></div></div>';
  }
  function bindIdle() {
    $$('button[data-ic]').forEach(b => { b.onclick = () => tapSensor(b.dataset.ic); });
    $$('button[data-im]').forEach(b => { b.onclick = () => sensorSheet(b.dataset.im); });
    if ($('#icAdd')) $('#icAdd').onclick = addSensor;
    $('#icWk').onclick = () => pickWorkout(() => A().render());
  }

  /* ---------- ride pages: the workout and the trainer ---------- */
  function workoutPage() {
    return '<div class="wkp"><div class="wkh"><span id="wkName" class="wkn"></span><span id="wkRnd" class="dim"></span></div>' +
      '<div class="wkt fb"><div class="lb">Target</div><div class="vl"><span id="wkTgt">--</span></div><div class="un" id="wkRange"></div></div>' +
      '<div class="wkr"><div class="cell"><div class="lb">Power 3s</div><div class="vl"><span id="wkPw">--</span></div><div class="un">W</div></div><div class="cell"><div class="lb">Step left</div><div class="vl"><span id="wkLeft">--</span></div><div class="un"></div></div></div>' +
      '<div class="wkbar"><i id="wkBar"></i></div><div class="wkx"><span id="wkNext" class="dim"></span><span id="wkRem" class="dim"></span></div>' +
      '<div class="row"><button class="btn" id="wkSkip">Next step</button><button class="btn" id="wkEnd" hidden>End test</button></div></div>';
  }
  function trainerPage() {
    return '<div class="trp"><div class="seg" id="trMode">' + [['erg', 'ERG'], ['level', 'Resistance'], ['sim', 'Slope'], ['off', 'Off']].map(m => '<button data-m="' + m[0] + '">' + m[1] + '</button>').join('') + '</div>' +
      '<div class="trt"><button class="btn" id="tDn" aria-label="Lower">−</button><div class="trv fb"><div class="lb" id="tLb">Target</div><div class="vl"><span id="tVal">--</span></div><div class="un" id="tUn"></div></div><button class="btn" id="tUp" aria-label="Higher">+</button></div>' +
      '<p class="dim trs" id="tSt"></p><div class="wkr"><div class="cell"><div class="lb">Power</div><div class="vl"><span id="tPw">--</span></div><div class="un">W</div></div><div class="cell"><div class="lb">Speed</div><div class="vl"><span id="tSp">--</span></div><div class="un">km/h</div></div><div class="cell"><div class="lb">Cadence</div><div class="vl"><span id="tCd">--</span></div><div class="un">rpm</div></div></div></div>';
  }
  /* a number grows to fill its box and shrinks to fit when it gets longer */
  function fitIn(span) {
    const box = span.closest('.cell, .fb'), vl = span.parentNode; if (!box) return;
    const w = box.clientWidth - 14, h = box.clientHeight - 38; if (w <= 0 || h <= 0) return;
    let fs = Math.max(14, Math.min(h * 0.86, w * 0.9, box.classList.contains('fb') ? 120 : 72)); vl.style.fontSize = fs + 'px';
    const sw = span.getBoundingClientRect().width; if (sw > w) vl.style.fontSize = Math.max(10, Math.floor(fs * w / sw)) + 'px';
  }
  const txt = (id, t) => { const e = $('#' + id); if (e && e.textContent !== t) { const n = e.textContent.length; e.textContent = t; if (e.parentNode.classList.contains('vl') && (t.length !== n || !e.dataset.fit)) { e.dataset.fit = 1; fitIn(e); } } };
  const refit = () => $$('.wkp .vl span, .trp .vl span').forEach(fitIn);
  function paintWorkout(v, wk) {
    if (!$('#wkTgt')) return;
    if (!wk || wk.done) { txt('wkName', wk ? 'Workout complete' : 'No workout'); txt('wkTgt', '✓'); txt('wkRange', 'Ride on freely, or stop to save'); txt('wkLeft', U.NA); txt('wkNext', ''); txt('wkRem', ''); $('#wkBar').style.width = '100%'; $('#wkSkip').hidden = true; $('#wkEnd').hidden = true; txt('wkPw', v.p3 == null ? U.NA : U.int(v.p3)); return; }
    const s = wk.step; txt('wkName', s.name); txt('wkRnd', s.rounds ? s.round + ' of ' + s.rounds : 'Step ' + (wk.i + 1) + ' of ' + wk.n);
    txt('wkTgt', s.free ? (s.test ? 'All out' : 'By feel') : String(wk.watts)); txt('wkRange', s.free ? (s.test ? 'As hard as you can hold' : 'Go hard') : 'W  (' + wk.lo + '–' + wk.hi + ')' + (s.cad ? ' · ' + s.cad + ' rpm' : ''));
    txt('wkLeft', U.time(wk.left * 1000)); txt('wkPw', v.p3 == null ? U.NA : U.int(v.p3)); txt('wkNext', wk.next ? 'Next: ' + wk.next.name + (wk.nextWatts != null ? ' ' + wk.nextWatts + ' W' : '') : 'Last step'); txt('wkRem', U.time(wk.remaining * 1000) + ' left');
    $('#wkBar').style.width = Math.min(100, wk.into / Math.max(1, s.dur) * 100).toFixed(1) + '%';
    const pw = $('#wkPw'); if (pw) pw.className = !s.free && v.p3 != null ? (v.p3 < wk.lo ? 'lo' : v.p3 > wk.hi ? 'hi' : 'in') : '';
    $('#wkEnd').hidden = !(CP.ride.workout() && CP.ride.workout().w.test === 'ramp' && s.kind === 'work');
  }
  function paintTrainer(v) {
    if (!$('#tVal')) return;
    const tr = B().trainer(), cfg = S().trainer, m = cfg.mode;
    $$('#trMode button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m));
    const L = { erg: ['Target power', String(cfg.erg), 'W'], level: ['Resistance', String(cfg.level), '%'], sim: ['Slope', cfg.sim.toFixed(1), '%'], off: ['Trainer', 'Free', ''] }[m];
    txt('tLb', L[0]); txt('tVal', CP.ride.workout() && m === 'erg' && tr && tr.target != null ? String(Math.round(tr.target)) : L[1]); txt('tUn', L[2]);
    txt('tSt', !tr ? (B().list().some(d => d.kind === 'trainer') ? 'Trainer not connected. Tap it on the Ride tab to connect.' : 'No smart trainer paired. Add one in Settings, Sensors.') : tr.err && !tr.ok ? tr.err : m !== 'off' && tr.res && !tr.res.ok ? (tr.res.code === 2 ? 'This trainer does not support ' + L[0].toLowerCase() + '. Try another mode.' : tr.res.code < 1 ? 'The trainer did not answer. Trying again.' : 'The trainer refused this setting.') : m === 'erg' && CP.ride.workout() ? 'The workout sets the power' : m !== 'off' && tr.res && tr.res.ok ? 'Trainer connected and following this setting' : 'Trainer connected');
    const tv = B().values(); txt('tPw', tv.pwr == null ? U.NA : U.int(tv.pwr)); txt('tSp', tv.spd == null ? U.NA : U.speed(tv.spd)); txt('tCd', tv.cad == null ? U.NA : U.int(tv.cad));
  }
  function bindTrainer() {
    if (!$('#trMode')) return;
    const cfg = () => S().trainer;
    $$('#trMode button').forEach(b => { b.onclick = () => { cfg().mode = b.dataset.m; A().save(); CP.ride.driveTrainer(true); paintTrainer({}); }; });
    const step = d => { const c = cfg(); if (c.mode === 'erg') c.erg = Math.max(30, Math.min(1500, c.erg + d * 5)); else if (c.mode === 'level') c.level = Math.max(0, Math.min(100, c.level + d * 5)); else if (c.mode === 'sim') c.sim = Math.max(-15, Math.min(20, Math.round((c.sim + d * 0.5) * 10) / 10)); A().save(); CP.ride.driveTrainer(true); paintTrainer({}); };
    $('#tDn').onclick = () => step(-1); $('#tUp').onclick = () => step(1);
  }

  /* ---------- after a ride: new FTP, new max heart rate ---------- */
  function afterRide(ride, done) {
    const s = S(), offers = [], sum = ride.sum || {};
    const f = CP.train.ftpFrom(ride, ride.workoutTest);
    if (f && (ride.workoutTest || f.ftp > s.ftp * 1.02)) offers.push({ k: 'ftp', v: f.ftp, msg: (ride.workoutTest ? 'Test result: ' : 'That was a strong ride! ') + 'your FTP looks like <b>' + f.ftp + ' W</b> (' + U.esc(f.how) + '). It is ' + s.ftp + ' W now.' });
    if (sum.maxHr && sum.maxHr > s.maxHr && sum.maxHr <= 230) offers.push({ k: 'hr', v: sum.maxHr, msg: 'You reached <b>' + sum.maxHr + ' bpm</b>, above your max heart rate of ' + s.maxHr + '.' });
    const next = () => { const o = offers.shift(); if (!o) return done(); A().sheet('<h3>' + (o.k === 'ftp' ? 'New FTP?' : 'New max heart rate?') + '</h3><p>' + o.msg + '</p><div class="row"><button class="btn" id="ofNo">Keep mine</button><button class="btn pri" id="ofYes">Use ' + o.v + (o.k === 'ftp' ? ' W' : '') + '</button></div>');
      $('#ofNo').onclick = () => { A().closeSheet(); next(); }; $('#ofYes').onclick = () => { if (o.k === 'ftp') { s.ftp = o.v; s.ftpAt = now(); } else { s.maxHr = o.v; s.maxHrAt = now(); } A().save(); A().closeSheet(); A().toast(o.k === 'ftp' ? 'FTP is now ' + o.v + ' W' : 'Max heart rate is now ' + o.v); next(); }; };
    next();
  }

  CP.coach = { refit, sensorsHtml, bindSensors, trainingHtml, bindTraining, pickWorkout, builder, idleHtml, bindIdle, workoutPage, trainerPage, paintWorkout, paintTrainer, bindTrainer, afterRide, byId, addSensor };
})(typeof window !== 'undefined' ? window : globalThis);
