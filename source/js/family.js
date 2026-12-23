/* CrankPulse family alerts: push notifications on family phones when a rider's crash alert goes out. No texts, no cost.
   The rider shows a 6-letter code (or sends a link). A family phone opens CrankPulse (no account needed), types the code
   and allows notifications. On iPhone this works only in the Home Screen app (iOS 16.4 and newer). */
(function (root) {
  const CP = root.CP = root.CP || {};
  const U = CP.u, A = () => CP.app;
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [].slice.call((r || document).querySelectorAll(s));
  const KEY = 'cp-watch';
  const F = { busy: false };
  const call = (p, o, tok) => CP.sync.call(p, o, tok);

  /* ---------- this phone, getting alerts for others ---------- */
  function mine() { try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a.filter(w => w && w.id && w.tok) : []; } catch (e) { return []; } }
  function keep(a) { try { localStorage.setItem(KEY, JSON.stringify(a.slice(0, 20))); } catch (e) {} }
  const ios = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const homeApp = () => { try { return !!(navigator.standalone || (root.matchMedia && root.matchMedia('(display-mode: standalone)').matches)); } catch (e) { return false; } };
  const canPush = () => 'serviceWorker' in navigator && 'PushManager' in root && 'Notification' in root;
  function keyBytes(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), c => c.charCodeAt(0)); }
  const cleanCode = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

  /* the list of riders this phone gets alerts for, with Test and Stop */
  function manageSheet() {
    const a = mine();
    A().sheet('<h3>Alerts on this phone</h3>' + (a.length ? '<p class="dim">This phone gets an alert if one of these riders crashes or presses the emergency button.</p><div class="list">' + a.map(w => '<div class="item"><span class="l"><b>' + U.esc(w.rider) + '</b><small>Since ' + U.esc(new Date(w.at).toLocaleDateString()) + '</small></span><button class="mini" data-ft="' + U.esc(w.id) + '">Test</button><button class="mini" data-fs="' + U.esc(w.id) + '">Stop</button></div>').join('') + '</div>' : '<p class="dim">This phone gets no alerts yet. Ask the rider for their CrankPulse alerts code (Settings, Safety, Alerts on family phones).</p>') +
      '<div class="err" id="faMsg"></div><button class="btn pri" id="faAdd">' + (a.length ? 'Add another rider' : 'Enter a code') + '</button><p></p><button class="btn" id="faNo">Close</button>');
    $('#faNo').onclick = A().closeSheet; $('#faAdd').onclick = () => joinSheet('');
    $$('[data-ft]').forEach(b => { b.onclick = () => { const w = mine().find(x => x.id === b.dataset.ft); if (!w) return; b.disabled = true; call('/api/watch/test', { method: 'POST', body: JSON.stringify({ id: w.id, tok: w.tok }) }).then(j => { b.disabled = false; $('#faMsg').textContent = j.ok ? 'A test alert is on its way to this phone.' : j._status === 404 ? 'These alerts were turned off. Enter the code again.' : j._status === 429 ? 'Too many tests. Try again later.' : 'The test did not arrive. Check that notifications are allowed for CrankPulse.'; if (j._status === 404) { keep(mine().filter(x => x.id !== w.id)); } }).catch(() => { b.disabled = false; $('#faMsg').textContent = 'The test needs a signal.'; }); }; });
    $$('[data-fs]').forEach(b => { b.onclick = () => { const w = mine().find(x => x.id === b.dataset.fs); if (!w) return; A().sheet('<h3>Stop alerts for ' + U.esc(w.rider) + '?</h3><p class="dim">This phone will not get their crash alerts.</p><div class="row"><button class="btn" id="fsNo">Keep them</button><button class="btn bad" id="fsYes">Stop</button></div>'); $('#fsNo').onclick = manageSheet; $('#fsYes').onclick = () => { call('/api/watch/leave', { method: 'POST', body: JSON.stringify({ id: w.id, tok: w.tok }) }).catch(() => {}); keep(mine().filter(x => x.id !== w.id)); A().toast('Alerts stopped for ' + w.rider); manageSheet(); }; }; });
  }

  /* typing the code; on an iPhone outside the Home Screen app, how to get there first */
  function joinSheet(code) {
    code = cleanCode(code);
    if (!canPush()) {
      if (ios() && !homeApp()) {
        A().sheet('<h3>Get crash alerts on this iPhone</h3><p>Alerts work in the CrankPulse Home Screen app:</p><ol class="steps"><li>In Safari, tap <b>Share</b> (the square with an arrow). Can\'t see it? Tap <b>•••</b> first.</li><li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li><li>Open <b>CrankPulse</b> from your Home Screen.</li><li>Tap <b>Get alerts with a code</b> and type the code' + (code ? ':' : '.') + '</li></ol>' + (code ? '<div class="fcode" id="faCode">' + U.esc(code) + '</div>' : '') + '<p class="dim">The iPhone needs iOS 16.4 or newer.</p><button class="btn" id="faNo">Close</button>');
      } else A().sheet('<h3>Alerts are not possible here</h3><p class="dim">This browser cannot show notifications. On an iPhone, update to iOS 16.4 or newer and use the Home Screen app. On Android, use Chrome.</p><button class="btn" id="faNo">Close</button>');
      $('#faNo').onclick = A().closeSheet; return;
    }
    A().sheet('<h3>Get crash alerts</h3><p class="dim">Type the code the rider gave you. This phone then gets an alert with their location if they crash or press the emergency button.</p>' +
      '<label class="dim" for="faIn">Code</label><input class="field fcin" id="faIn" maxlength="6" autocapitalize="characters" autocomplete="off" spellcheck="false" value="' + U.esc(code) + '" placeholder="ABC234">' +
      '<label class="dim" for="faNm">Your name (the rider sees it)</label><input class="field" id="faNm" maxlength="40" value="' + U.esc(localStorage.getItem('cp-watch-name') || '') + '" placeholder="Mum">' +
      '<div class="err" id="faErr"></div><div class="row"><button class="btn" id="faNo">Cancel</button><button class="btn pri" id="faOn">Turn on alerts</button></div>');
    $('#faNo').onclick = A().closeSheet;
    $('#faOn').onclick = () => {
      const c = cleanCode($('#faIn').value), nm = $('#faNm').value.trim(), err = t => { const e = $('#faErr'); if (e) e.textContent = t; const b = $('#faOn'); if (b) b.disabled = false; };
      if (c.length !== 6) return err('The code has 6 letters and numbers.');
      if (!nm) return err('Add your name, so the rider knows whose phone it is.');
      if (navigator.onLine === false) return err('Turning on alerts needs a signal.');
      try { localStorage.setItem('cp-watch-name', nm); } catch (e) {}
      $('#faOn').disabled = true; err(''); $('#faOn').disabled = true; $('#faErr').textContent = 'Asking to allow notifications…';
      Promise.resolve(Notification.requestPermission()).then(p => {
        if (p !== 'granted') throw new Error(p === 'denied' ? 'denied' : 'later');
        $('#faErr').textContent = 'Turning on…';
        return Promise.all([call('/api/watch/key'), navigator.serviceWorker.ready]);
      }).then(x => {
        if (!x[0].key) throw new Error(x[0]._status === 503 ? 'nopush' : 'net');
        return x[1].pushManager.getSubscription().then(s => s || x[1].pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(x[0].key) }));
      }).then(sub => call('/api/watch/join', { method: 'POST', body: JSON.stringify({ code: c, name: nm, sub: sub.toJSON ? sub.toJSON() : sub }) })).then(j => {
        if (!j.ok) throw new Error(j.error || 'net');
        keep(mine().filter(w => w.id !== j.id).concat([{ id: j.id, tok: j.tok, rider: j.rider, at: Date.now() }]));
        A().sheet('<h3>Alerts are on</h3><p>This phone gets an alert if <b>' + U.esc(j.rider) + '</b> crashes or presses the emergency button.</p><p class="dim">Keep notifications for CrankPulse allowed, with sound. Tap Test to check one arrives.</p><div class="err" id="faMsg"></div><div class="row"><button class="btn" id="faT">Test</button><button class="btn pri" id="faNo">Done</button></div>');
        $('#faNo').onclick = () => { A().closeSheet(); A().render(); };
        $('#faT').onclick = () => call('/api/watch/test', { method: 'POST', body: JSON.stringify({ id: j.id, tok: j.tok }) }).then(t => { $('#faMsg').textContent = t.ok ? 'A test alert is on its way to this phone.' : 'The test did not arrive. Check that notifications are allowed for CrankPulse.'; }).catch(() => { $('#faMsg').textContent = 'The test needs a signal.'; });
      }).catch(e => {
        const m = e && e.message;
        err(m === 'denied' ? 'Notifications are blocked for CrankPulse. Allow them in the phone\'s Settings, Notifications, CrankPulse, then try again.' : m === 'later' ? 'Tap Allow when the phone asks, so alerts can arrive.' : m === 'bad_code' ? 'That code is not right or has run out. Ask the rider for a new one.' : m === 'full' ? 'That rider already has 10 phones getting alerts.' : m === 'slow_down' ? 'Too many tries. Wait an hour and try again.' : m === 'nopush' ? 'Family alerts are not set up on the server yet.' : 'Could not turn on alerts. Check the signal and try again.');
      });
    };
    setTimeout(() => { const i = $('#faIn'); if (i && !code) i.focus(); }, 50);
  }

  /* the card on the sign-in screen (family members need no account) */
  function signInCard() {
    const a = mine();
    return '<div class="card" id="faCard"><h2>Family alerts</h2><p class="dim" style="font-size:14px">' + (a.length ? 'This phone gets crash alerts for ' + U.esc(a.map(w => w.rider).join(', ')) + '.' : 'Get an alert on this phone if a family rider crashes. No account needed.') + '</p><button class="btn" id="faGo">' + (a.length ? 'Manage alerts' : 'Get alerts with a code') + '</button></div>';
  }
  function bindSignIn() { const b = $('#faGo'); if (b) b.onclick = () => (mine().length ? manageSheet() : joinSheet('')); }

  /* ---------- the rider: which family phones get their alerts ---------- */
  function riderSheet(r) {
    r = r || CP.riders.get(CP.ride.state().who || CP.riders.cur()); if (!r) return;
    const acc = CP.riders.accountFor(r.id), name = CP.riders.name(r);
    A().sheet('<h3>Alerts on family phones</h3><p class="dim">Loading…</p><button class="btn" id="fpNo">Close</button>'); $('#fpNo').onclick = A().closeSheet;
    if (!acc.tok) return;
    const load = fresh => (fresh ? call('/api/watch/code', { method: 'POST', body: JSON.stringify({ rider: name, fresh: 1 }) }, acc.tok) : Promise.resolve(null)).then(() => call('/api/watch/list', {}, acc.tok)).then(j => {
      if (j._status === 401) throw new Error('signed_out');
      if (!j.code) return call('/api/watch/code', { method: 'POST', body: JSON.stringify({ rider: name }) }, acc.tok).then(c => { if (!c.code) throw new Error(c.error || 'net'); return Object.assign(j, { code: c.code, exp: c.exp }); });
      call('/api/watch/code', { method: 'POST', body: JSON.stringify({ rider: name }) }, acc.tok).catch(() => {});   // keeps the name on the code up to date
      return j;
    }).then(j => {
      const list = j.list || []; r.fam = list.length; A().save();
      const link = location.origin + '/?alerts=' + j.code, msg = 'Get my CrankPulse crash alerts on your phone: open ' + link + ' (on iPhone add it to your Home Screen first, then tap Get alerts with a code) and enter the code ' + j.code + '.';
      A().sheet('<h3>Alerts on family phones</h3><p class="dim">Family members get a notification on their phone if ' + U.esc(name) + ' crashes. Free, no texts. Give them this code; it works for 7 days.</p>' +
        '<div class="fcode" id="fpCode">' + U.esc(j.code) + '</div><div class="row"><button class="btn" id="fpShare">Send the code</button><button class="btn" id="fpNew">New code</button></div>' +
        '<h3 style="margin-top:14px">Phones getting alerts</h3>' + (list.length ? '<div class="list">' + list.map(w => '<div class="item"><span class="l"><b>' + U.esc(w.name) + '</b><small>Since ' + U.esc(new Date(w.at).toLocaleDateString()) + (w.last ? ' · last alert ' + U.esc(new Date(w.last).toLocaleDateString()) : '') + '</small></span><button class="mini" data-fr="' + U.esc(w.id) + '">Remove</button></div>').join('') + '</div>' : '<p class="dim">None yet.</p>') +
        '<p class="dim" style="font-size:13px">Send a test alert from Settings, Safety, to check it reaches them.</p><button class="btn" id="fpNo">Close</button>');
      $('#fpNo').onclick = A().closeSheet;
      $('#fpShare').onclick = () => { if (navigator.share) navigator.share({ title: 'CrankPulse alerts', text: msg }).catch(() => {}); else copy(msg); };
      $('#fpNew').onclick = () => { $('#fpNew').disabled = true; load(true).catch(fail); };
      $$('[data-fr]').forEach(b => { b.onclick = () => { b.disabled = true; call('/api/watch/remove', { method: 'POST', body: JSON.stringify({ id: b.dataset.fr }) }, acc.tok).then(() => load(false)).catch(fail); }; });
    });
    const fail = e => { A().sheet('<h3>Alerts on family phones</h3><p class="dim">' + (e && e.message === 'signed_out' ? 'This rider is signed out. Link the rider\'s account again in Settings, Riders.' : 'This needs a signal. Try again when you are online.') + '</p><button class="btn" id="fpNo">Close</button>'); $('#fpNo').onclick = A().closeSheet; };
    load(false).catch(fail);
  }
  function copy(t) { const done = () => A().toast('Copied. Paste it in a message.'); if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, () => A().toast(t, 8000)); else A().toast(t, 8000); }

  /* a link (/?alerts=CODE) opens the code sheet */
  function fromLink() { try { const q = new URLSearchParams(location.search), c = cleanCode(q.get('alerts')); if (c.length === 6) { history.replaceState(null, '', location.pathname); setTimeout(() => joinSheet(c), 300); return true; } } catch (e) {} return false; }

  CP.family = { mine, joinSheet, manageSheet, signInCard, bindSignIn, riderSheet, fromLink, canPush, state: () => F };
})(typeof window !== 'undefined' ? window : globalThis);
