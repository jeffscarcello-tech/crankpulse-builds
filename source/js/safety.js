/* CrankPulse safety: crash detection with the phone's motion sensor, the emergency contacts of each rider, and the alert
   email to them (with the location and the LiveTrack link). A hard knock while riding, then no movement for 10 s, starts a
   60 s countdown with loud beeps; the alert goes out unless the rider taps I'm OK. */
(function (root) {
  const CP = root.CP = root.CP || {};
  const U = CP.u, A = () => CP.app;
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [].slice.call((r || document).querySelectorAll(s));
  const S = () => CP.ride.cfg();
  const now = () => (root.__cpNow ? root.__cpNow() : Date.now());
  const MAX_ICE = 5, COUNT = 60;
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  /* ---------- the detector (no screen, so it can be tested on its own) ----------
     impact: the phone feels more than 3.5 g while you were riding faster than 2.5 m/s in the last 5 s.
     then: after 3 s to come to a stop, slower than 1.5 m/s for 10 s. Riding on (faster than 1.5 m/s) cancels it. */
  function Detector(o) {
    o = o || {};
    this.g = (o.g || 3.5) * 9.81; this.fast = o.fast || 2.5; this.slow = o.slow || 1.5; this.stillMs = o.stillMs || 10000; this.settle = o.settle || 3000;
    this.fastAt = -Infinity; this.hit = null; this.slowSince = null; this.peak = 0;
  }
  Detector.prototype.speed = function (t, v) {
    v = v || 0; if (v >= this.fast) this.fastAt = t;
    if (!this.hit || t - this.hit.t < this.settle) return;
    if (v > this.slow) { this.hit = null; this.slowSince = null; return; }
    if (this.slowSince == null) this.slowSince = t;
  };
  Detector.prototype.motion = function (t, x, y, z) {
    const a = Math.sqrt((x || 0) * (x || 0) + (y || 0) * (y || 0) + (z || 0) * (z || 0)); this.peak = Math.max(this.peak, a);
    if (a >= this.g && t - this.fastAt <= 5000 && !this.hit) { this.hit = { t, a }; this.slowSince = null; }
  };
  /* true once, when a crash is detected */
  Detector.prototype.check = function (t) {
    if (this.hit && this.slowSince != null && t - this.slowSince >= this.stillMs) { const h = this.hit; this.hit = null; this.slowSince = null; this.fastAt = -Infinity; return h; }
    if (this.hit && t - this.hit.t > 120000) { this.hit = null; this.slowSince = null; }
    return null;
  };
  Detector.prototype.reset = function () { this.hit = null; this.slowSince = null; this.fastAt = -Infinity; };

  const X = { det: null, on: false, cd: null, listening: false, q: null, qT: null, sentTo: [], lastKind: null };
  /* ---------- emergency contacts (per rider, kept with the rider's settings) ---------- */
  const rider = () => CP.riders.get(CP.ride.state().who || CP.riders.cur());
  const contacts = r => ((r || rider() || {}).ice || []).filter(c => c && (EMAIL.test(c.email || '') || c.phone));
  const riderName = r => CP.riders.name(r || rider());
  const tel = p => String(p || '').replace(/[^\d+]/g, '');
  const famN = r => +((r || rider() || {}).fam) || 0;
  const anyone = r => contacts(r).length > 0 || famN(r) > 0;
  const who_ = r => contacts(r).map(c => c.name || c.email || c.phone).concat(famN(r) ? [famN(r) === 1 ? '1 family phone' : famN(r) + ' family phones'] : []);

  /* ---------- during the ride ---------- */
  function onMotion(e) {
    if (!X.on || !X.det) return; const a = e.accelerationIncludingGravity || e.acceleration; if (!a) return;
    X.det.motion(now(), a.x, a.y, a.z);
  }
  function begin(gps) {
    X.det = new Detector(); X.on = !!(gps && S().crash);
    if (X.on && !X.listening) { root.addEventListener('devicemotion', onMotion); X.listening = true; }
  }
  function end() { X.on = false; if (X.listening) { root.removeEventListener('devicemotion', onMotion); X.listening = false; } if (X.cd) stopCountdown(); }
  function tick(v, t) {
    if (!X.on || !X.det) return;
    if (v.status !== 'recording' && v.status !== 'autopaused') { X.det.reset(); return; }
    X.det.speed(t, v.status === 'autopaused' ? 0 : v.speed || 0);
    const h = X.det.check(t); if (h && !X.cd) countdown('crash');
  }

  /* ---------- the countdown ---------- */
  function countdown(kind) {
    const list = contacts(), any = anyone();
    X.cd = { kind, left: COUNT, t: null, list };
    const paint = () => {
      A().sheet('<div class="crs"><h3>' + (kind === 'crash' ? 'Did you crash?' : 'Send for help?') + '</h3><p>' + (any ? 'An alert with your location goes to ' + U.esc(who_().join(', ')) + ' in' : 'You have no emergency contacts. Add them in Settings, Safety.') + '</p>' +
        '<div class="crn" id="crN">' + X.cd.left + '</div><button class="btn pri crok" id="crOk">I\'m OK</button>' + (any ? '<button class="btn bad" id="crGo">Send now</button>' : '') + '</div>');
      $('#crOk').onclick = () => { stopCountdown(); A().closeSheet(); A().toast('Glad you are OK'); };
      if ($('#crGo')) $('#crGo').onclick = () => { stopCountdown(); alertNow(kind); };
    };
    paint(); buzz(); if (CP.guide) CP.guide.speak(kind === 'crash' ? 'Crash detected. Tap I am OK to cancel the alert.' : '');
    X.cd.t = setInterval(() => {
      if (!X.cd) return; X.cd.left--; const n = $('#crN'); if (n) n.textContent = X.cd.left; else paint();
      CP.ride.beep(X.cd.left <= 10 ? 3 : 1); if (X.cd.left % 5 === 0) buzz();
      if (X.cd.left <= 0) { const k = X.cd.kind; stopCountdown(); if (any) alertNow(k); else { A().closeSheet(); } }
    }, 1000);
  }
  function stopCountdown() { if (X.cd) clearInterval(X.cd.t); X.cd = null; }
  function buzz() { try { if (navigator.vibrate) navigator.vibrate([400, 150, 400]); } catch (e) {} }

  /* ---------- sending the alert (tried again every 10 s with no signal) ---------- */
  function where() { const s = CP.ride.state(), f = s.rec && s.rec.lastFix; return f && f.lat != null ? { lat: +f.lat.toFixed(5), lon: +f.lon.toFixed(5) } : {}; }
  function payload(kind, r) { const p = where(), v = A().st().live; return { kind, rider: riderName(r), contacts: contacts(r).filter(c => EMAIL.test(c.email || '')).map(c => ({ name: c.name || '', email: c.email })), lat: p.lat, lon: p.lon, live: v && v.id && v.pub ? v.id : undefined }; }
  function textBody(kind) { const p = where(), v = A().st().live; return (kind === 'ok' ? 'I am OK. ' : kind === 'crash' ? 'CrankPulse: I may have crashed. ' : 'CrankPulse: I need help. ') + (p.lat != null ? 'I am here: https://maps.google.com/?q=' + p.lat + ',' + p.lon : '') + (v && v.url && kind !== 'ok' ? ' Live map: ' + v.url : ''); }
  function alertNow(kind) {
    const r = rider(), body = payload(kind, r); X.lastKind = kind;
    X.q = { body, tok: CP.riders.accountFor(r ? r.id : 'me').tok, tries: 0 };
    sentSheet(kind, 'Sending…'); trySend();
  }
  function trySend() {
    clearTimeout(X.qT); const q = X.q; if (!q) return;
    if (!q.body.contacts.length && !famN()) { X.q = null; sentSheet(q.body.kind, 'Nobody has an email. Use the buttons to text or call.'); return; }
    q.tries++;
    CP.sync.call('/api/alert', { method: 'POST', body: JSON.stringify(Object.assign({}, q.body, where().lat != null ? where() : {})) }, q.tok).then(j => {
      if (j.ok) { X.q = null; X.sentTo = q.body.contacts.filter(c => !(j.failed || []).includes(c.email)).map(c => c.name || c.email).concat(j.pushed ? [j.pushed === 1 ? '1 family phone' : j.pushed + ' family phones'] : []); sentSheet(q.body.kind, (q.body.kind === 'test' ? 'Test email sent to ' : q.body.kind === 'ok' ? '"I\'m OK" sent to ' : 'Alert sent to ') + X.sentTo.join(', ') + (j.failed && j.failed.length ? '. Not sent to ' + j.failed.join(', ') + '.' : '.')); return; }
      if (j._status === 429) { X.q = null; sentSheet(q.body.kind, 'Too many alerts were sent today. Use the buttons to text or call.'); return; }
      if (j.error === 'no_contacts') { X.q = null; const r = rider(); if (r) { r.fam = 0; A().save(); } sentSheet(q.body.kind, 'No family phone gets your alerts any more, and nobody has an email. Use the buttons to text or call.'); return; }
      if (j._status === 400 || j._status === 401) { X.q = null; sentSheet(q.body.kind, j._status === 401 ? 'You are signed out, so the email could not be sent. Text or call instead.' : 'The email could not be sent. Text or call instead.'); return; }
      throw new Error();
    }).catch(() => { if (X.q !== q) return; sentSheet(q.body.kind, 'No signal. Trying again every 10 seconds…'); X.qT = setTimeout(trySend, 10000); });
  }
  if (root.addEventListener) root.addEventListener('online', () => { if (X.q) trySend(); });
  /* after the alert: text or call each contact (works without data), and tell them you are OK */
  function sentSheet(kind, msg) {
    const list = contacts(), sms = encodeURIComponent(textBody(kind));
    A().sheet('<h3>' + (kind === 'test' ? 'Test alert' : kind === 'ok' ? 'I\'m OK' : 'Emergency alert') + '</h3><p id="alMsg">' + U.esc(msg) + '</p>' +
      (list.some(c => c.phone) ? '<div class="list">' + list.filter(c => c.phone).map(c => '<div class="item"><span class="l"><b>' + U.esc(c.name || c.phone) + '</b><small>' + U.esc(c.phone) + '</small></span><a class="mini lk" href="sms:' + tel(c.phone) + '&body=' + sms + '">Text</a><a class="mini lk" href="tel:' + tel(c.phone) + '">Call</a></div>').join('') + '</div>' : '') +
      '<p></p>' + (kind === 'crash' || kind === 'sos' ? '<button class="btn pri" id="alOk">I\'m OK now: tell them</button><p></p>' : '') + '<button class="btn" id="alNo">Close</button>');
    if ($('#alOk')) $('#alOk').onclick = () => alertNow('ok');
    $('#alNo').onclick = () => { clearTimeout(X.qT); if (X.q && X.q.body.kind === 'test') X.q = null; A().closeSheet(); };
  }

  /* ---------- the More menu ---------- */
  function moreItems() { return [['mSos', 'Emergency: send for help', anyone() ? 'Alerts ' + who_().join(', ') : 'Add emergency contacts in Settings', 'sos']]; }
  function bindMore() { const b = $('#mSos'); if (b) b.onclick = () => countdownSos(); }
  function countdownSos() { if (!anyone()) { A().sheet('<h3>No emergency contacts</h3><p class="dim">Add them in Settings, Safety. In an emergency call your local emergency number.</p><button class="btn" id="sxNo">Close</button>'); $('#sxNo').onclick = A().closeSheet; return; } countdown('sos'); X.cd.left = 10; const n = $('#crN'); if (n) n.textContent = '10'; }

  /* ---------- the Safety card in Settings ---------- */
  function settingsHtml() {
    const r = rider(), n = contacts(r).length, s = S();
    return '<div class="card"><h2>Safety and navigation</h2><div class="list">' +
      '<button class="item" id="sfCr"><span class="l"><b>Crash detection</b><small>A hard knock, then no movement: a 60 s countdown, then your contacts get an email with your location</small></span><span class="r">' + (s.crash ? 'On' : 'Off') + '</span></button>' +
      '<button class="item" id="sfIce"><span class="l"><b>Emergency contacts</b><small>For ' + U.esc(riderName(r)) + '</small></span><span class="r">' + (n || 'Add') + '</span></button>' +
      '<button class="item" id="sfFp"><span class="l"><b>Alerts on family phones</b><small>A notification on their phone, free (no texts)</small></span><span class="r">' + (famN(r) || 'Set up') + '</span></button>' +
      (CP.area ? CP.area.item() : '') +
      '<button class="item" id="sfTest"><span class="l"><b>Send a test alert</b><small>So your contacts know what it looks like</small></span></button>' +
      '<button class="item" id="sfFam"><span class="l"><b>Get alerts for someone else</b><small>' + (CP.family && CP.family.mine().length ? 'This phone gets alerts for ' + U.esc(CP.family.mine().map(w => w.rider).join(', ')) : 'With their code, on this phone') + '</small></span><span class="r">›</span></button>' +
      (CP.offmap ? CP.offmap.item() : '') +
      '<button class="item" id="sfVo"><span class="l"><b>Voice for turns</b><small>Spoken turn prompts and warnings</small></span><span class="r">' + (s.voice === false ? 'Off' : 'On') + '</span></button></div></div>';
  }
  function bindSettings() {
    if (CP.area) CP.area.bind();
    if (CP.offmap) CP.offmap.bind();
    $('#sfCr').onclick = () => {
      if (S().crash) { S().crash = false; A().save(); A().render(); return; }
      const ok = () => { S().crash = true; A().save(); A().render(); A().toast(contacts().length ? 'Crash detection is on for outdoor rides' : 'Crash detection is on. Add emergency contacts too.', 3500); };
      const D = root.DeviceMotionEvent;
      if (D && typeof D.requestPermission === 'function') D.requestPermission().then(p => { if (p === 'granted') ok(); else A().toast('Motion access was not allowed. Allow it in Settings, Safari, Motion & Orientation.', 5000); }).catch(() => A().toast('Could not turn on the motion sensor'));
      else if (!D) A().toast('This phone has no motion sensor for CrankPulse'); else ok();
    };
    $('#sfIce').onclick = () => iceSheet();
    $('#sfFp').onclick = () => CP.family.riderSheet(rider());
    $('#sfFam').onclick = () => CP.family.manageSheet();
    $('#sfTest').onclick = () => { const l = contacts().filter(c => EMAIL.test(c.email || '')); if (!l.length && !famN()) return iceSheet(); A().sheet('<h3>Send a test alert?</h3><p class="dim">' + (l.length ? 'An email saying "This is only a test" goes to ' + U.esc(l.map(c => c.name || c.email).join(', ')) + (famN() ? ', and a test notification to ' + (famN() === 1 ? '1 family phone' : famN() + ' family phones') : '') + '. The email tells your contacts how to make a real alert ring like a text.' : 'A test notification goes to ' + (famN() === 1 ? '1 family phone' : famN() + ' family phones') + '.') + '</p><div class="row"><button class="btn" id="tsNo">Cancel</button><button class="btn pri" id="tsGo">Send test</button></div>'); $('#tsNo').onclick = A().closeSheet; $('#tsGo').onclick = () => alertNow('test'); };
    $('#sfVo').onclick = () => { S().voice = S().voice === false; A().save(); A().render(); };
  }
  function iceSheet() {
    const r = rider(); if (!r) return; const list = (r.ice || []).slice();
    const row = (c, i) => '<div class="icr"><input class="field" data-n="' + i + '" maxlength="40" placeholder="Name" value="' + U.esc(c.name || '') + '" aria-label="Name ' + (i + 1) + '"><input class="field" data-e="' + i + '" type="email" inputmode="email" autocapitalize="off" maxlength="120" placeholder="Email (for the alert)" value="' + U.esc(c.email || '') + '" aria-label="Email ' + (i + 1) + '"><input class="field" data-p="' + i + '" type="tel" inputmode="tel" maxlength="30" placeholder="Phone (to text or call)" value="' + U.esc(c.phone || '') + '" aria-label="Phone ' + (i + 1) + '"></div>';
    if (!list.length) list.push({});
    A().sheet('<h3>Emergency contacts for ' + U.esc(riderName(r)) + '</h3><p class="dim">They get an email with your location if a crash is detected. With a phone number you also get buttons to text or call them. Then send a test alert: it tells them how to make the email ring like a text. They can also get alerts on their phone (Alerts on family phones).</p>' + list.map(row).join('') + '<div class="err" id="icErr"></div>' +
      (list.length < MAX_ICE ? '<button class="btn" id="icAdd">Add another</button><p></p>' : '') + '<div class="row"><button class="btn" id="icNo">Cancel</button><button class="btn pri" id="icOk">Save</button></div>');
    const read = () => list.map((c, i) => ({ name: $('[data-n="' + i + '"]').value.trim(), email: $('[data-e="' + i + '"]').value.trim().toLowerCase(), phone: $('[data-p="' + i + '"]').value.trim() }));
    $('#icNo').onclick = A().closeSheet;
    if ($('#icAdd')) $('#icAdd').onclick = () => { const cur = read(); cur.push({}); r.ice = r.ice || []; const keep = r.ice; r.ice = cur; iceSheet(); r.ice = keep; };
    $('#icOk').onclick = () => {
      const out = read().filter(c => c.name || c.email || c.phone);
      const bad = out.find(c => c.email && !EMAIL.test(c.email)); if (bad) return ($('#icErr').textContent = 'Check the email for ' + (bad.name || bad.email) + '.');
      if (out.some(c => !c.email && !c.phone)) return ($('#icErr').textContent = 'Each contact needs an email or a phone number.');
      r.ice = out.slice(0, MAX_ICE); A().save(); A().closeSheet(); A().render(); A().toast(out.length ? 'Emergency contacts saved' : 'Emergency contacts removed');
    };
  }

  CP.safety = { Detector, begin, end, tick, countdown, stopCountdown, alertNow, moreItems, bindMore, settingsHtml, bindSettings, iceSheet, contacts, state: () => X, onMotion };
})(typeof window !== 'undefined' ? window : globalThis);
