/* CrankPulse welcome card: three first steps on the Ride tab for a new account (your name, your family, your first ride).
   It goes away by itself after the first ride, or with Hide. It waits for the first sync, so someone signing in on a new
   phone with rides in their account never sees it. */
(function (root) {
  'use strict';
  const CP = root.CP, U = CP.u, $ = s => document.querySelector(s), A = () => CP.app, st = () => A().st();
  const W = { n: null };
  const show = () => { const s = st(); return s.wel !== 'done' && !!s.lastSync && W.n === 0; };
  function inner() {
    if (!show()) return '';
    const nm = (st().user || {}).name, fam = CP.riders.list().length - 1;
    const row = (id, ok, t, s, r) => '<button class="item' + (ok ? ' ok' : '') + '" id="' + id + '"><span class="l"><b>' + t + '</b><small>' + s + '</small></span><span class="r">' + r + '</span></button>';
    return '<div class="card wels"><div class="welh"><h2>Welcome! Three first steps</h2><button class="mini" style="width:auto;padding:0 14px" id="wlX">Hide</button></div><div class="list" style="margin-top:8px">' +
      row('wlName', !!nm, '1. Your name', nm ? U.esc(nm) : 'So your family knows who is riding', nm ? '✓' : 'Add') +
      row('wlFam', fam > 0, '2. Your family', fam > 0 ? fam + (fam === 1 ? ' rider' : ' riders') + ' added' : 'Kids can share this phone, each with their own rides', fam > 0 ? '✓' : 'Add') +
      row('wlGo', false, '3. Your first ride', 'Go outside and tap Start ride. It earns your first badge', 'Start') + '</div></div>';
  }
  const html = () => '<div id="welBox">' + inner() + '</div>';
  function wire() {
    if (!$('#wlX')) return;
    $('#wlX').onclick = () => { st().wel = 'done'; A().save(); paint(); };
    $('#wlName').onclick = () => A().nameSheet();
    $('#wlFam').onclick = () => (CP.riders.list().length > 1 ? CP.riders.whoSheet() : CP.riders.addSheet());
    $('#wlGo').onclick = () => { const b = $('#rStart'); if (b) b.click(); };
  }
  function paint() { const b = $('#welBox'); if (b) { b.innerHTML = inner(); wire(); } }
  /* count the rides on this phone, for every rider */
  function check() {
    const s = st(); if (!s.token || s.wel === 'done') return Promise.resolve();
    return CP.store.listMeta().then(a => { W.n = a.length; if (W.n) { s.wel = 'done'; A().save(); } paint(); }).catch(() => {});
  }
  function bind() { wire(); check(); }
  CP.welcome = { html, bind, check, state: () => W };
})(typeof window !== 'undefined' ? window : globalThis);
