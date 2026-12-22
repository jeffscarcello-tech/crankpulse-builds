/* CrankPulse riders: several riders on one phone ("Who is riding?"), each with their own FTP, weight, goals and trophies.
   A rider can stay on this phone only, or be linked to their own CrankPulse account so their rides follow them.
   Also the cloud sync: every ride is stored in its rider's account (the signed-in account for riders on this phone only). */
(function (root) {
  const CP = root.CP = root.CP || {};
  const U = CP.u, A = () => CP.app;
  const $ = (s, r) => (r || document).querySelector(s);
  const now = () => (root.__cpNow ? root.__cpNow() : Date.now());
  const PCOL = ['#2f9bff', '#ff9f1c', '#2ed47a', '#e879f9', '#ffd400', '#ff6b6b', '#22d3ee', '#a78bfa'];
  /* settings that belong to a rider: the ride screen keeps the current rider's copy in its settings */
  const PERSONAL = ['weight', 'ftp', 'ftpAt', 'maxHr', 'maxHrAt', 'alerts', 'wkId', 'look', 'birth', 'sex', 'restHr', 'exp', 'bike', 'bikeKg', 'care', 'tyre', 'area', 'check'];
  const SYNCED = PERSONAL.filter(k => k !== 'check').concat(['c', 'goal', 'weekly', 'seen', 'ice']);
  const clone = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
  const st = () => A().st();

  function init() {
    const s = st();
    if (!Array.isArray(s.riders) || !s.riders.length) { const c = CP.ride.cfg(), me = { id: 'me', c: PCOL[0] }; PERSONAL.forEach(k => { me[k] = clone(c[k]); }); s.riders = [me]; }
    if (!s.riders.some(r => r.id === 'me')) s.riders.unshift({ id: 'me', c: PCOL[0] });
    s.riders.forEach(r => { if (!r.c) r.c = PCOL[s.riders.indexOf(r) % PCOL.length]; });
    if (!s.riders.some(r => r.id === s.rider)) s.rider = 'me';
    if (!Array.isArray(s.dels)) s.dels = [];
  }
  const list = () => st().riders || [];
  const cur = () => st().rider || 'me';
  const get = id => list().find(r => r.id === id) || null;
  const name = r => (!r ? 'Rider' : r.id === 'me' ? ((st().user || {}).name || 'Me') : (r.name || 'Rider'));
  const initial = r => (name(r).trim()[0] || '?').toUpperCase();
  /* the settings to use for any rider: the live ride settings for the current one */
  const prefs = r => (r && r.id === cur() ? CP.ride.cfg() : r);
  /* keys added later count only once they are set, so an update of the app does not make every phone's copy look newer */
  const LATER = ['care', 'tyre', 'area'];
  const hashOf = r => JSON.stringify(SYNCED.filter(k => LATER.indexOf(k) < 0).map(k => r[k] === undefined ? null : r[k]).concat([r.id === 'me' ? '' : r.name || '', r.link ? r.link.email : '']).concat(LATER.filter(k => r[k] != null).map(k => [k, r[k]])));
  const clock = () => Date.now();   // real time for 'which copy is newest' across phones
  /* copy the current rider's settings from the ride settings into the rider (called before every save);
     a change gets a new time, so the newest copy wins when two phones disagree */
  function stash() {
    const s = st(); if (!s.riders) return; const r = get(cur()); if (!r) return; const c = CP.ride.cfg(); if (CP.profile) CP.profile.derive(c);
    PERSONAL.forEach(k => { r[k] = clone(c[k]); });
    s.riders.forEach(x => { const h = hashOf(x); if (x._h !== h) { if (x._h !== undefined) { x.at = clock(); sync.dirty = true; } x._h = h; } });
    if (sync.dirty) sync.soon(3000);
  }
  /* put a rider's settings into the ride settings (when switching to them) */
  function load(r) { const c = CP.ride.cfg(), d = CP.ride.defaults(); PERSONAL.forEach(k => { c[k] = clone(r[k] !== undefined && r[k] !== null ? r[k] : d[k]); }); }
  function switchTo(id) {
    if (CP.ride.active()) { A().toast('Finish the ride before you change rider'); return false; }
    const r = get(id); if (!r) return false;
    stash(); st().rider = id; load(r); A().save(); return true;
  }
  function add(nm, extra) {
    const s = st(), used = s.riders.map(r => r.c), c = PCOL.find(x => used.indexOf(x) < 0) || PCOL[s.riders.length % PCOL.length], d = CP.ride.defaults();
    const r = Object.assign({ id: 'r' + clock().toString(36) + Math.floor(Math.random() * 1296).toString(36), name: nm, c, at: clock() }, extra || {});
    PERSONAL.forEach(k => { if (r[k] === undefined) r[k] = clone(d[k]); });
    s.riders.push(r); r._h = hashOf(r); return r;
  }
  /* ---------- the rides of the current rider ---------- */
  function rides(id) { const w = id || cur(); return CP.store.listMeta().then(a => a.filter(r => (r.who || 'me') === w)); }

  /* ---------- the chip at the top and the "Who is riding?" sheet ---------- */
  const lookOf = r => (!r ? null : r.id === cur() ? CP.ride.cfg().look : r.look);
  function chipHtml() { const r = get(cur()); return '<button class="rchip" id="rChip" aria-label="Rider: ' + U.esc(name(r)) + '. Change rider">' + CP.avatar.av(name(r), r ? r.c : PCOL[0], lookOf(r)) + '<span class="nm">' + U.esc(name(r)) + '</span></button>'; }
  function bindChip() { const b = $('#rChip'); if (!b) return; b.onclick = () => whoSheet(); const n = b.querySelector('.nm'); if (n && n.scrollWidth > n.clientWidth + 1) n.textContent = n.textContent.trim().split(/\s+/)[0]; }   /* a long name shows the first name */
  function avatar(r) { return CP.avatar.av(name(r), r.c, lookOf(r)); }
  function line(r) { return r.id === 'me' ? 'Signed in as ' + ((st().user || {}).email || '') : r.link ? (r.link.lost ? 'Link stopped. Tap ⋯ to link again' : 'Linked to ' + r.link.email) : 'On this phone only'; }
  function whoSheet(fresh) {
    if (CP.ride.active()) return A().toast('Finish the ride before you change rider');
    A().sheet('<h3>Who is riding?</h3><p class="dim">' + (get(fresh) ? 'You are still riding as <b>' + U.esc(name(get(cur()))) + '</b>. Tap ' + U.esc(name(get(fresh))) + ' when it is their turn.' : 'Each rider has their own rides, FTP, goals and trophies.') + '</p><div class="list rdl">' +
      list().map(r => '<div class="item rdi"><button class="rdp" data-r="' + U.esc(r.id) + '">' + avatar(r) + '<span class="l"><b>' + U.esc(name(r)) + '</b><small>' + U.esc(line(r)) + '</small></span><span class="r">' + (r.id === cur() ? '✓' : '') + '</span></button><button class="mini" data-rm="' + U.esc(r.id) + '" aria-label="Manage ' + U.esc(name(r)) + '">⋯</button></div>').join('') +
      '</div><p></p><button class="btn pri" id="rdAdd">Add a rider</button><p></p><button class="btn" id="rdNo">Done</button>');
    $('#rdNo').onclick = A().closeSheet; $('#rdAdd').onclick = addSheet;
    [].forEach.call(document.querySelectorAll('#sheetBody .rdp'), b => { b.onclick = () => { if (switchTo(b.dataset.r)) { A().closeSheet(); A().render(); A().toast(name(get(b.dataset.r)) + ' is riding'); } }; });
    [].forEach.call(document.querySelectorAll('#sheetBody [data-rm]'), b => { b.onclick = () => manage(b.dataset.rm); });
  }
  function addSheet() {
    A().sheet('<h3>Add a rider</h3><p class="dim">Their rides, FTP, goals and trophies are kept apart from yours.</p><label class="dim" for="raName">Name</label><input class="field" id="raName" maxlength="30" autocomplete="off" placeholder="Name"><label class="dim" for="raBirth">Birth year (if they are a kid)</label><input class="field" id="raBirth" type="number" inputmode="numeric" placeholder="Like 2016"><p class="dim" style="font-size:13px;margin-top:-4px">Under 16 turns on the helmet and lights check before each ride, and sets their heart rate zones. Never shown to anyone.</p><div class="err" id="raErr"></div>' +
      '<div class="row"><button class="btn" id="raNo">Cancel</button><button class="btn pri" id="raOk">Add rider</button></div><p></p><button class="btn" id="raLink">They have their own account</button>');
    $('#raNo').onclick = () => whoSheet();
    $('#raOk').onclick = () => { const n = clean($('#raName').value); if (!n) return ($('#raErr').textContent = 'Enter a name.'); if (list().some(r => name(r).toLowerCase() === n.toLowerCase())) return ($('#raErr').textContent = 'There is already a rider called ' + n + '.'); const y = $('#raBirth').value.trim(), b = Math.round(+y), Y = new Date(now()).getFullYear(); if (y && !(b >= Y - 100 && b <= Y - 2)) return ($('#raErr').textContent = 'Enter a birth year from ' + (Y - 100) + ' to ' + (Y - 2) + ', or leave it empty.');
      const r = add(n, y ? { birth: b } : null); A().save(); A().render(); whoSheet(r.id); A().toast(n + ' added', 3000); };   /* you stay the rider: the list opens so you can pick who rides now */
    $('#raLink').onclick = () => linkSheet(null);
    setTimeout(() => { const i = $('#raName'); if (i) i.focus(); }, 50);
  }
  const clean = t => String(t || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 30);
  function manage(id) {
    const r = get(id); if (!r) return;
    const me = r.id === 'me';
    A().sheet('<h3>' + avatar(r) + ' ' + U.esc(name(r)) + '</h3><p class="dim">' + U.esc(line(r)) + '</p><div class="list">' +
      '<button class="item" id="rmProf"><span class="l"><b>Profile and look</b><small>Avatar, age, heart rate, bike</small></span></button>' +
      '<button class="item" id="rmName"><span class="l"><b>Rename</b></span></button>' +
      (me ? '' : r.link && !r.link.lost ? '<button class="item" id="rmUnlink"><span class="l"><b>Unlink their account</b><small>New rides stay on this phone</small></span></button>' : '<button class="item" id="rmLink"><span class="l"><b>' + (r.link ? 'Link again' : 'Link to their account') + '</b><small>Their rides follow them to their own phone</small></span></button>') +
      (me ? '' : '<button class="item" id="rmDel"><span class="l"><b style="color:var(--bad)">Remove from this phone</b></span></button>') +
      '</div><p></p><button class="btn" id="rmBack">Back</button>');
    $('#rmBack').onclick = () => whoSheet();
    $('#rmName').onclick = () => renameSheet(r);
    $('#rmProf').onclick = () => { A().closeSheet(); CP.profile.open(r.id, A().tab() === 'profile' ? 'settings' : A().tab()); };
    if ($('#rmLink')) $('#rmLink').onclick = () => linkSheet(r);
    if ($('#rmUnlink')) $('#rmUnlink').onclick = () => {
      A().sheet('<h3>Unlink ' + U.esc(name(r)) + '?</h3><p class="dim">Their rides stay safe in their own account. New rides on this phone are saved to your account instead.</p><div class="row"><button class="btn" id="ulNo">Cancel</button><button class="btn bad" id="ulYes">Unlink</button></div>');
      $('#ulNo').onclick = () => manage(id); $('#ulYes').onclick = () => { const tok = r.link.tok; r.link = null; A().save(); call('/api/auth/logout', { method: 'POST' }, tok).catch(() => {}); A().closeSheet(); A().toast(name(r) + ' unlinked'); sync.soon(500); };
    };
    if ($('#rmDel')) $('#rmDel').onclick = () => rides(r.id).then(rs => {
      const linked = r.link && !r.link.lost;
      A().sheet('<h3>Remove ' + U.esc(name(r)) + '?</h3><p class="dim">' + (linked ? 'They are removed from this phone. Their rides stay safe in their own account. To add them back, link their account again.' : 'Their ' + rs.length + ' ride' + (rs.length === 1 ? '' : 's') + ', goals and trophies are deleted from this phone and the cloud. This cannot be undone.') + '</p><div class="row"><button class="btn" id="rvNo">Keep</button><button class="btn bad" id="rvYes">Remove</button></div>');
      $('#rvNo').onclick = () => manage(id);
      $('#rvYes').onclick = () => {
        const s = st(); s.riders = s.riders.filter(x => x.id !== r.id); if (s.rider === r.id) { s.rider = 'me'; load(get('me')); }
        s.gone = (s.gone || []).concat([r.id]).slice(-50);
        if (linked) call('/api/auth/logout', { method: 'POST' }, r.link.tok).catch(() => {});
        Promise.all(rs.map(x => linked ? CP.store.deleteRide(x.id) : deleteRide(x, true))).catch(() => {}).then(() => { A().save(); A().closeSheet(); A().render(); A().toast(name(r) + ' removed'); sync.soon(500); });
      };
    });
  }
  function renameSheet(r, back) {
    A().sheet('<h3>Rename</h3><input class="field" id="rnIn" maxlength="30" value="' + U.esc(name(r)) + '"><div class="err" id="rnErr"></div><div class="row"><button class="btn" id="rnNo">Cancel</button><button class="btn pri" id="rnOk">Save</button></div>');
    $('#rnNo').onclick = back || (() => manage(r.id));
    $('#rnOk').onclick = () => {
      const n = clean($('#rnIn').value); if (!n) return ($('#rnErr').textContent = 'Enter a name.');
      if (r.id === 'me') { call('/api/me/profile', { method: 'POST', body: JSON.stringify({ name: n }) }, st().token).then(j => { if (!j.ok) return ($('#rnErr').textContent = 'Could not save the name.'); st().user.name = j.name; A().save(); A().closeSheet(); A().render(); }).catch(() => ($('#rnErr').textContent = 'Renaming you needs a connection.')); return; }
      r.name = n; A().save(); A().closeSheet(); A().render();
    };
  }
  /* link a rider to their own account: we email them a code, they tell it to whoever holds this phone */
  function linkSheet(r, typed) {
    let email = '';
    A().sheet('<h3>Link ' + (r ? U.esc(name(r)) + '\'s' : 'their') + ' account</h3><p class="dim">Their rides from this phone are saved to their own CrankPulse account, so they see them on their phone too. We email them a code to say yes.</p><label class="dim" for="lkEmail">Their email</label><input class="field" id="lkEmail" type="email" inputmode="email" autocapitalize="off" autocomplete="off" placeholder="name@example.com" value="' + U.esc(typed || (r && r.link ? r.link.email : '')) + '"><div class="err" id="lkErr"></div><div class="row"><button class="btn" id="lkNo">Cancel</button><button class="btn pri" id="lkGo">Email a code</button></div>');
    const msg = m => { const e = $('#lkErr'); if (e) e.textContent = m || ''; };
    $('#lkNo').onclick = () => (r ? manage(r.id) : addSheet());
    $('#lkGo').onclick = () => {
      email = $('#lkEmail').value.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return msg('Enter a valid email address.');
      if (email === ((st().user || {}).email || '')) return msg('That is your own email. Add their email instead.');
      if (list().some(x => x !== r && x.link && x.link.email === email)) return msg('That account is already on this phone.');
      const b = $('#lkGo'); b.disabled = true; msg('');
      call('/api/auth/start', { method: 'POST', body: JSON.stringify({ email, link: 1 }) }, st().token).then(j => {
        b.disabled = false;
        if (j.ok) return codeStep(j.devCode);
        msg(j.error === 'same_account' ? 'That is your own email. Add their email instead.' : j.error === 'slow_down' ? 'Too many tries. Wait a little and try again.' : j.error === 'mail_failed' ? 'The email could not be sent. Try again.' : 'Could not send the code.');
      }).catch(() => { b.disabled = false; msg('Linking needs a connection.'); });
    };
    function codeStep(dev) {
      A().sheet('<h3>Enter their code</h3><p class="dim">We emailed a 6-digit code to ' + U.esc(email) + '. Ask them for it. It works for 10 minutes.</p>' + (dev ? '<p style="color:var(--acc);font-weight:800">Test site: the code is ' + U.esc(dev) + '</p>' : '') +
        '<input class="field big" id="lkCode" inputmode="numeric" autocomplete="off" maxlength="6" placeholder="123456" style="text-align:center;letter-spacing:.3em"><div class="err" id="lkErr"></div><div class="row"><button class="btn" id="lkBack">Back</button><button class="btn pri" id="lkOk">Link</button></div>');
      $('#lkBack').onclick = () => linkSheet(r, email); $('#lkOk').onclick = verify;
      $('#lkCode').addEventListener('input', function () { if (this.value.length === 6) verify(); });
    }
    function verify() {
      const code = $('#lkCode').value.trim(); if (!/^\d{6}$/.test(code)) return msg('Enter the 6 digits.');
      const b = $('#lkOk'); if (b.disabled) return; b.disabled = true; msg('');
      call('/api/auth/verify', { method: 'POST', body: JSON.stringify({ email, code, device: 'Linked on ' + name(get('me')) + '\'s phone' }) }).then(j => {
        b.disabled = false;
        if (!j.ok) return msg(j.error === 'wrong_code' ? 'That code is not right. ' + j.triesLeft + ' tries left.' : 'That code has expired. Go back and send a new one.');
        if (list().some(x => x !== r && x.link && x.link.uid === j.user.id)) { call('/api/auth/logout', { method: 'POST' }, j.token).catch(() => {}); return msg('That account is already on this phone.'); }
        const who = r || add(clean(j.user.name) || email.split('@')[0]);
        if (r && r.link && r.link.tok && r.link.tok !== j.token) call('/api/auth/logout', { method: 'POST' }, r.link.tok).catch(() => {});
        who.link = { email, uid: j.user.id, tok: j.token };
        who._fresh = true;    // their account's settings win on the first sync
        if (!r) switchTo(who.id);
        A().save(); A().closeSheet(); A().render(); A().toast(name(who) + ' is linked');
        sync.run();
      }).catch(() => { b.disabled = false; msg('No connection.'); });
    }
    setTimeout(() => { const i = $('#lkEmail'); if (i) i.focus(); }, 50);
  }

  /* ---------- cloud sync ---------- */
  function call(path, opt, tok) {
    opt = opt || {}; const h = { 'Content-Type': 'application/json' }; if (tok) h.Authorization = 'Bearer ' + tok;
    return fetch(path, { method: opt.method || 'GET', headers: h, body: opt.body, cache: 'no-store' }).then(r => r.json().catch(() => ({})).then(j => { j._status = r.status; return j; }));
  }
  /* which account a rider's rides live in: their own when linked, otherwise the signed-in account */
  function accountFor(who) { const r = get(who || 'me'); return r && r.link && r.link.tok && !r.link.lost ? { tok: r.link.tok, uid: r.link.uid, rider: r } : { tok: st().token, uid: (st().user || {}).id, owner: true }; }
  function accounts() { const out = [accountFor('me')]; list().forEach(r => { if (r.link && r.link.tok && !r.link.lost) out.push(accountFor(r.id)); }); return out.filter(a => a.tok && a.uid); }
  /* rides travel packed (gzip) where the browser can, plain JSON otherwise */
  function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); return btoa(s); }
  function pack(o) {
    const t = JSON.stringify(o);
    if (typeof CompressionStream === 'undefined') return Promise.resolve({ d: t, z: 0 });
    return new Response(new Blob([t]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer().then(b => ({ d: b64(new Uint8Array(b)), z: 1 })).catch(() => ({ d: t, z: 0 }));
  }
  function unpack(d, z) {
    if (!z) return Promise.resolve(JSON.parse(d));
    const u8 = Uint8Array.from(atob(d), c => c.charCodeAt(0));
    return new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).text().then(JSON.parse);
  }
  const sync = { busy: false, again: false, t: null, dirty: false, last: null, state: 'idle', err: null };
  sync.soon = ms => { clearTimeout(sync.t); sync.t = setTimeout(() => sync.run(), ms == null ? 1500 : ms); };
  sync.run = function () {
    const s = st(); if (!s.token || !navigator.onLine) return Promise.resolve(false);
    if (sync.busy) { sync.again = true; return sync.busy; }
    sync.state = 'syncing';
    sync.busy = (async () => {
      let ok = true;
      for (const acc of accounts()) { try { await syncAccount(acc); } catch (e) { ok = false; sync.err = String(e && e.message || e); } }
      sync.dirty = false; sync.last = now(); sync.state = ok ? 'ok' : 'error'; if (ok) { s.lastSync = sync.last; sync.err = null; sync.retry = 0; }
      else { sync.retry = Math.min((sync.retry || 15000) * 2, 300000); sync.soon(sync.retry); }   /* no signal or a server problem: try again by itself (30 s, 1, 2, 4 then every 5 minutes) */
      A().save(); paintLine(); if (CP.teams) CP.teams.scanSoon(400); if (CP.welcome) CP.welcome.check();
      return ok;
    })().finally(() => { sync.busy = false; if (sync.again) { sync.again = false; sync.soon(200); } });
    return sync.busy;
  };
  async function syncAccount(acc) {
    const s = st();
    /* rides deleted while offline */
    for (const d of s.dels.filter(x => x.uid === acc.uid)) { const j = await call('/api/me/rides/' + encodeURIComponent(d.id), { method: 'DELETE' }, acc.tok); if (j.ok || j._status === 404) s.dels = s.dels.filter(x => x !== d); }
    const L = await call('/api/me/rides', {}, acc.tok);
    if (L._status === 401) { if (acc.rider) { acc.rider.link.lost = true; A().save(); } return; }
    if (!L.rides) throw new Error('list ' + L._status);
    const server = {}; L.rides.forEach(x => { server[x.id] = x; });
    const local = await CP.store.listMeta(), mine = local.filter(m => accountFor(m.who).uid === acc.uid), have = {};
    local.forEach(m => { have[m.id] = m; });
    for (const m of mine) {
      if (server[m.id]) { if (m.sync !== acc.uid) await mark(m.id, acc.uid); continue; }
      if (m.sync === acc.uid) { await CP.store.deleteRide(m.id); continue; }   // deleted on another phone
      const r = await CP.store.getRide(m.id); if (!r) continue;
      const body = Object.assign({}, r); delete body.sync; delete body.syncAt;
      const meta = CP.store.metaOf(body); delete meta.sync; delete meta.syncAt; meta.who = acc.owner ? (r.who || 'me') : 'me'; meta.whoName = acc.owner ? name(get(r.who || 'me')) : '';
      body.who = meta.who;
      const pk = await pack(body), j = await call('/api/me/rides/' + encodeURIComponent(m.id), { method: 'PUT', body: JSON.stringify({ m: meta, d: pk.d }) }, acc.tok);
      if (j.ok) await mark(m.id, acc.uid); else if (j._status === 401) return;
    }
    /* rides from the account that this phone does not have yet (a few at a time) */
    let n = 0;
    for (const x of L.rides) {
      if (s.dels.some(d => d.id === x.id)) continue;
      const who = acc.owner ? (x.m.who || 'me') : acc.rider.id, del = () => call('/api/me/rides/' + encodeURIComponent(x.id), { method: 'DELETE' }, acc.tok);
      if (acc.owner && who !== 'me') {
        if ((s.gone || []).indexOf(who) >= 0) { await del(); continue; }          // that rider was removed
        const g = get(who);
        /* moved to their own account: gone from this one once it is safely there (until then the phone keeps its copy) */
        if (g && g.link && !g.link.lost && have[x.id]) { if (have[x.id].sync === g.link.uid) await del(); continue; }
        if (!g && !have[x.id]) { const r = add(clean(x.m.whoName) || 'Rider'); r.id = who; r._h = hashOf(r); }
      }
      if (have[x.id]) continue;
      if (++n > 40) { sync.again = true; break; }
      const g = await call('/api/me/rides/' + encodeURIComponent(x.id), {}, acc.tok); if (typeof g.d !== 'string') continue;
      let r; try { r = await unpack(g.d, g.d[0] === '{' ? 0 : 1); } catch (e) { continue; }
      r.who = who; r.sync = acc.uid; r.syncAt = clock(); await CP.store.putRide(r);
    }
    await settings(acc);
  }
  function mark(id, uid) { return CP.store.getRide(id).then(r => { if (r && r.sync !== uid) { r.sync = uid; r.syncAt = clock(); return CP.store.putRide(r); } }); }
  const pick = r => { const o = {}; SYNCED.forEach(k => { if (r[k] !== undefined) o[k] = clone(r[k]); }); return o; };
  function take(r, o) { SYNCED.forEach(k => { if (o[k] !== undefined) r[k] = clone(o[k]); }); if (r.id === cur()) load(r); r._h = hashOf(r); }
  /* settings: the newest copy of each rider wins */
  async function settings(acc) {
    stash();
    const g = await call('/api/me/settings', {}, acc.tok); if (g._status !== 200) return;
    const data = g.data || {}, s = st(); let put = false;
    const me = acc.owner ? get('me') : acc.rider, theirs = data.me;
    const fresh = !!me._fresh; delete me._fresh;
    if (theirs && (fresh || (theirs.at || 0) > (me.at || 0))) { take(me, theirs); me.at = theirs.at; } else if (!theirs || (me.at || 0) > (theirs.at || 0)) put = true;
    if (acc.owner) {
      const byId = {}; (data.riders || []).forEach(x => { byId[x.id] = x; });
      for (const x of data.riders || []) {
        if ((s.gone || []).indexOf(x.id) >= 0) { put = true; continue; }
        const r = get(x.id);
        if (!r) { const n = add(clean(x.name) || 'Rider'); n.id = x.id; take(n, x); n.at = x.at; if (x.link) n.link = { email: x.link.email, uid: x.link.uid, lost: true }; continue; }
        if (!r.link && (x.at || 0) > (r.at || 0)) { take(r, x); if (x.name) r.name = clean(x.name); r.at = x.at; }
        else if ((r.at || 0) > (x.at || 0)) put = true;
      }
      if (s.riders.some(r => r.id !== 'me' && !byId[r.id])) put = true;
    }
    if (!put) return;
    const out = Object.assign({}, data, { at: clock(), me: Object.assign(pick(me), { at: me.at || clock() }) });
    if (acc.owner) out.riders = s.riders.filter(r => r.id !== 'me').map(r => Object.assign(pick(r), { id: r.id, name: r.name, at: r.at || 0, link: r.link ? { email: r.link.email, uid: r.link.uid } : null }));
    await call('/api/me/settings', { method: 'PUT', body: JSON.stringify(out) }, acc.tok);
  }
  /* delete a ride here and in its account (later, if offline) */
  function deleteRide(m, always) {
    const acc = accountFor(m.who || 'me'), s = st();
    return CP.store.deleteRide(m.id).then(() => {
      if (!m.sync && !always) return;
      if (!acc.tok) return;
      return call('/api/me/rides/' + encodeURIComponent(m.id), { method: 'DELETE' }, acc.tok).then(j => { if (!j.ok) throw new Error(); }).catch(() => { s.dels.push({ id: m.id, uid: acc.uid }); A().save(); });
    });
  }
  function lineText() { const s = st(); return sync.state === 'syncing' ? 'Saving rides to the cloud…' : !navigator.onLine ? 'Offline. Rides are saved to the cloud when you are back online' : sync.state === 'error' ? 'Could not reach the cloud. It tries again by itself' : s.lastSync ? 'Rides saved to the cloud ' + U.dateTime(s.lastSync) : 'Rides are saved to the cloud by themselves'; }
  function paintLine() { const e = $('#syncLine'); if (e) e.textContent = lineText(); }

  CP.riders = { PCOL, PERSONAL, lookOf, rename: renameSheet, init, list, cur, get, name, prefs, stash, switchTo, add, rides, chipHtml, bindChip, whoSheet, addSheet, manage, linkSheet, accountFor, lineText };
  CP.sync = { run: () => sync.run(), soon: ms => sync.soon(ms), deleteRide, state: () => sync, pack, unpack, call };
})(typeof window !== 'undefined' ? window : globalThis);
