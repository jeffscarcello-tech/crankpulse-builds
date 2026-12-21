/* CrankPulse and Strava: connect a rider's Strava (once, on the Strava site), then each saved ride is sent as its FIT file.
   The Strava keys stay on the server; the phone only knows "connected as <name>". Rides wait on the phone when there is
   no signal and go when it comes back. One Strava per account: riders without their own account use the phone owner's. */
(function (root) {
  const CP = root.CP = root.CP || {};
  const U = CP.u, A = () => CP.app;
  const $ = (s, r) => (r || document).querySelector(s);
  const QK = 'cp-strava-q', RK = 'cp-strava-r', SK = 'cp-strava-s';
  const V = { busy: false, timer: null, checks: {} };
  const ORANGE = '#FC5200';

  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const queue = () => load(QK, []).filter(q => q && q.rid);
  const results = () => load(RK, {});
  const setResult = (rid, v) => { const r = results(); r[rid] = Object.assign({ at: Date.now() }, v); const keys = Object.keys(r); if (keys.length > 400) keys.sort((a, b) => r[a].at - r[b].at).slice(0, keys.length - 400).forEach(k => delete r[k]); store(RK, r); };
  const call = (p, o, tok) => CP.sync.call(p, o, tok);

  /* which rider can use Strava: the phone owner, or a rider with their own linked account */
  function account(who) { who = who || CP.riders.cur(); const r = CP.riders.get(who); if (who !== 'me' && !(r && r.link && r.link.tok && !r.link.lost)) return null; const a = CP.riders.accountFor(who); return a && a.tok && a.uid ? a : null; }
  const statusOf = uid => (load(SK, {})[uid] || null);
  function setStatus(uid, s) { const all = load(SK, {}); if (s) all[uid] = s; else delete all[uid]; store(SK, all); }
  const connected = who => { const a = account(who); const s = a && statusOf(a.uid); return !!(s && s.connected); };
  const auto = () => CP.ride.cfg().svAuto !== false;

  function refresh(who) {
    const a = account(who); if (!a || !navigator.onLine) return Promise.resolve(a ? statusOf(a.uid) : null);
    return call('/api/strava/status', {}, a.tok).then(j => { if (j._status !== 200) return statusOf(a.uid); const s = { on: !!j.on, connected: !!j.connected, name: j.name || '' }; setStatus(a.uid, s); return s; }).catch(() => statusOf(a.uid));
  }

  /* ---------- Settings card ---------- */
  function settingsHtml() {
    const who = CP.riders.cur(), a = account(who), s = a && statusOf(a.uid), nm = U.esc(CP.riders.name(CP.riders.get(who)));
    let body;
    if (!a) body = '<div class="item"><span class="l"><b>Strava</b><small>' + nm + ' needs their own account first: Settings, Riders on this phone, Link an account</small></span></div>';
    else if (s && s.on === false) body = '<div class="item"><span class="l"><b>Send to Strava by file</b><small>Open a ride in History and tap FIT, then upload the file at strava.com/upload/select</small></span></div>';
    else if (s && s.connected) body = '<button class="item" id="svCon"><span class="l"><b>Strava</b><small>Connected as ' + U.esc(s.name) + '</small></span><span class="r">Disconnect</span></button>' +
      '<button class="item" id="svAuto"><span class="l"><b>Send rides automatically</b><small>You can still choose for each ride when you save it</small></span><span class="r">' + (auto() ? 'On' : 'Off') + '</span></button>';
    else body = '<button class="item" id="svCon"><span class="l"><b>Connect with Strava</b><small>' + nm + '\u2019s rides go to Strava after each ride, with the name you choose</small></span><span class="r" style="color:' + ORANGE + ';font-weight:800">Connect</span></button>';
    const q = queue().filter(x => !x.who || x.who === who).length;
    return '<div class="card" id="svCard"><h2>Strava</h2><div class="list">' + body + (q ? '<div class="item"><span class="l"><b>Waiting to send</b><small id="svQ">' + q + ' ride' + (q > 1 ? 's' : '') + ', sent when there is signal</small></span></div>' : '') + '</div>' +
      '<p class="dim" style="font-size:13px">TrainingPeaks: open a ride in History and tap FIT, then upload the file on trainingpeaks.com.</p></div>';
  }
  function bindSettings() {
    const card = $('#svCard'); if (!card) return;
    const who = CP.riders.cur(), a = account(who); if (!a) return;
    const b = $('#svCon');
    if (b) b.onclick = () => (connected(who) ? disconnectSheet(who) : connect(who));
    if ($('#svAuto')) $('#svAuto').onclick = () => { CP.ride.cfg().svAuto = !auto(); A().save(); A().render(); };
    const before = JSON.stringify(statusOf(a.uid));
    refresh(who).then(s => { if (JSON.stringify(s) !== before && $('#svCard') === card && A().tab && A().tab() === 'settings') { card.outerHTML = settingsHtml(); bindSettings(); } });
  }
  function connect(who) {
    const a = account(who); if (!a) return;
    if (!navigator.onLine) return A().toast('Connecting Strava needs signal');
    call('/api/strava/start', { method: 'POST', body: '{}' }, a.tok).then(j => {
      if (j.url) { store('cp-strava-who', who); root.location.assign(j.url); return; }
      A().toast(j.error === 'no_strava' ? 'Strava is not set up on this site yet' : j.error === 'slow_down' ? 'Too many tries. Wait a while and try again.' : 'Could not reach Strava. Try again.');
    }).catch(() => A().toast('Could not reach Strava. Try again.'));
  }
  function disconnectSheet(who) {
    const a = account(who), s = a && statusOf(a.uid);
    A().sheet('<h3>Disconnect Strava?</h3><p class="dim">New rides will not go to ' + U.esc(s ? s.name : 'Strava') + '\u2019s Strava. Rides already there stay there.</p><div class="row"><button class="btn" id="svdNo">Keep it</button><button class="btn bad" id="svdYes">Disconnect</button></div>');
    $('#svdNo').onclick = A().closeSheet;
    $('#svdYes').onclick = () => {
      $('#svdYes').disabled = true;
      call('/api/strava/disconnect', { method: 'POST', body: '{}' }, a.tok).then(j => {
        if (!j.ok) throw 0; setStatus(a.uid, { on: true, connected: false, name: '' });
        store(QK, queue().filter(q => (account(q.who) || {}).uid !== a.uid));
        A().closeSheet(); A().render(); A().toast('Strava disconnected');
      }).catch(() => { A().closeSheet(); A().toast('No connection. Try again with signal.'); });
    };
  }
  /* back from the Strava site: /?strava=ok (or no, scope, again) */
  function fromLink() {
    let v; try { v = new URLSearchParams(root.location.search).get('strava'); } catch (e) { v = null; } if (!v) return;
    try { root.history.replaceState(null, '', root.location.pathname); } catch (e) {}
    const who = load('cp-strava-who', null) || CP.riders.cur(); localStorage.removeItem('cp-strava-who');
    if (who !== CP.riders.cur() && CP.riders.get(who)) { try { CP.riders.switchTo(who); } catch (e) {} }
    const msg = { ok: 'Strava is connected', no: 'Strava was not connected', scope: 'Strava needs "Upload your activities" ticked', again: 'Try connecting Strava again' }[v] || '';
    refresh(who).then(() => { if (A().tab && A().tab() === 'settings') A().render(); if (msg) A().toast(msg, 3500); run(); });
  }

  /* ---------- when a ride is saved ---------- */
  function saveHtml(who) {
    if (!connected(who)) return '';
    return '<button class="item" id="svSend" aria-pressed="' + auto() + '" style="margin-bottom:10px"><span class="l"><b>Send to Strava</b><small>With the name above</small></span><span class="r" id="svSendV">' + (auto() ? 'Yes' : 'No') + '</span></button>';
  }
  function bindSave() { const b = $('#svSend'); if (b) b.onclick = () => { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(on)); $('#svSendV').textContent = on ? 'Yes' : 'No'; }; }
  const saveChoice = () => { const b = $('#svSend'); return !!b && b.getAttribute('aria-pressed') === 'true'; };
  function afterSave(ride, send) { if (!send || !ride) return; send_(ride.id, ride.who || 'me'); }
  function send_(rid, who) { const q = queue().filter(x => x.rid !== rid); q.push({ rid, who, at: Date.now() }); store(QK, q); setResult(rid, { st: 'wait' }); run(); }

  /* ---------- sending: one ride at a time, waiting rides kept on the phone ---------- */
  function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); return btoa(s); }
  function later(ms) { clearTimeout(V.timer); V.timer = setTimeout(run, ms); }
  async function run() {
    if (V.busy) return; const q = queue(); if (!q.length) return;
    if (!navigator.onLine) return later(60000);
    V.busy = true; let wait = 0;
    try {
      for (const item of q) {
        const a = account(item.who); if (!a) { drop(item.rid); setResult(item.rid, { st: 'error', err: 'No account for this rider' }); continue; }
        const ride = await CP.store.getRide(item.rid).catch(() => null);
        if (!ride) { drop(item.rid); continue; }
        let fit; try { fit = CP.exp.encodeFit(ride); } catch (e) { drop(item.rid); setResult(item.rid, { st: 'error', err: 'Could not make the FIT file' }); continue; }
        setResult(item.rid, { st: 'sending' }); paint(item.rid);
        let j; try { j = await call('/api/strava/upload', { method: 'POST', body: JSON.stringify({ rid: item.rid, name: ride.name || 'Ride', trainer: ride.profile === 'indoor', fit: b64(fit instanceof Uint8Array ? fit : new Uint8Array(fit)) }) }, a.tok); } catch (e) { setResult(item.rid, { st: 'wait' }); paint(item.rid); wait = 60000; break; }
        if (j.state) { drop(item.rid); took(item.rid, j, a); continue; }
        if (j.error === 'strava_reconnect') { drop(item.rid); setStatus(a.uid, { on: true, connected: false, name: '' }); setResult(item.rid, { st: 'reconnect' }); paint(item.rid); continue; }
        if (j.error === 'strava_refused' || j.error === 'bad_ride' || j.error === 'too_big') { drop(item.rid); setResult(item.rid, { st: 'error', err: j.detail || (j.error === 'too_big' ? 'The ride file is too big' : 'Strava could not read this ride') }); paint(item.rid); continue; }
        if (j.error === 'signed_out') { drop(item.rid); setResult(item.rid, { st: 'error', err: 'Signed out. Sign in and send it again.' }); paint(item.rid); continue; }
        setResult(item.rid, { st: 'wait' }); paint(item.rid); wait = j.error === 'slow_down' ? 1800000 : 60000; break;   // Strava busy, no Strava on the site, server error
      }
    } finally { V.busy = false; }
    if (wait) later(wait);
  }
  function drop(rid) { store(QK, queue().filter(q => q.rid !== rid)); }
  function took(rid, j, a) {
    if (j.state === 'done') setResult(rid, { st: 'done', act: j.act });
    else if (j.state === 'error') setResult(rid, { st: 'error', err: j.error });
    else { setResult(rid, { st: 'processing' }); check(rid, a, 0); }
    paint(rid);
  }
  /* Strava takes a few seconds to turn the file into an activity: ask again, slower each time */
  function check(rid, a, n) {
    if (V.checks[rid]) return; const delay = [3000, 5000, 8000, 15000, 30000, 60000][Math.min(n, 5)];
    V.checks[rid] = setTimeout(() => {
      delete V.checks[rid];
      call('/api/strava/upload?rid=' + encodeURIComponent(rid), {}, a.tok).then(j => {
        if (j.state === 'done' || j.state === 'error') { took(rid, j, a); return; }
        if (j.state === 'reconnect') { setResult(rid, { st: 'reconnect' }); paint(rid); return; }
        if (n < 20) check(rid, a, n + 1);
      }).catch(() => { if (n < 20) check(rid, a, n + 1); });
    }, delay);
  }
  /* rides still being made into activities when the app was closed */
  function resume() { const r = results(); Object.keys(r).forEach(rid => { if (r[rid].st === 'processing') { CP.store.getRide(rid).then(ride => { const a = ride && account(ride.who || 'me'); if (a) check(rid, a, 2); }).catch(() => {}); } }); run(); }

  /* ---------- a ride's Strava line in History ---------- */
  function rideHtml(r) {
    const a = account(r.who || 'me'); if (!a) return '';
    const res = results()[r.id], conn = connected(r.who || 'me'), st = res ? res.st : null;
    let line, btn = '';
    if (st === 'done') { line = 'On Strava'; btn = '<a class="btn" id="svView" href="https://www.strava.com/activities/' + encodeURIComponent(res.act) + '" target="_blank" rel="noopener" style="color:' + ORANGE + ';font-weight:800">View on Strava</a>'; }
    else if (st === 'sending' || st === 'processing') line = 'Sending to Strava…';
    else if (st === 'wait') line = navigator.onLine ? 'Waiting to send to Strava' : 'Waiting for signal to send to Strava';
    else if (st === 'reconnect') { line = 'Strava needs connecting again (Settings, Strava)'; }
    else if (st === 'error') { line = 'Strava said: ' + U.esc(res.err || 'it could not take this ride'); if (conn) btn = '<button class="btn" id="svSendR">Try again</button>'; }
    else if (conn) { line = 'Not sent to Strava'; btn = '<button class="btn" id="svSendR">Send to Strava</button>'; }
    else return '';
    return '<div class="card" id="svRide"><h2>Strava</h2><p id="svLine" style="margin:0 0 ' + (btn ? '12px' : '0') + '">' + line + '</p>' + btn + '</div>';
  }
  function bindRide(r) { const b = $('#svSendR'); if (b) b.onclick = () => { b.disabled = true; send_(r.id, r.who || 'me'); }; }
  function paint(rid) {
    const card = $('#svRide'), h = CP.history && CP.history.state(); if (!card || !h || h.id !== rid) return;
    CP.store.getRide(rid).then(r => { if (!r || !$('#svRide')) return; const html = rideHtml(r); if (html) { $('#svRide').outerHTML = html; bindRide(r); } }).catch(() => {});
  }

  if (root.addEventListener) root.addEventListener('online', () => later(1500));
  CP.strava = { settingsHtml, bindSettings, connect, fromLink, wants: who => connected(who) && auto(), saveHtml, bindSave, saveChoice, afterSave, run, resume, rideHtml, bindRide, refresh, connected, account, queue, results, state: () => V };
})(typeof window !== 'undefined' ? window : globalThis);
