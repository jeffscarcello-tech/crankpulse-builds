/* CrankPulse before-ride check: a quick tap list (helmet, lights, water, tyres ...) before Start, on by default for kids
   (under 16 in their profile), and a lights reminder: before Start when sunset is near or it is dark, and once during an
   outdoor ride 20 minutes before sunset. Each rider has their own setting. */
(function (root) {
  const CP = root.CP = root.CP || {};
  const U = CP.u, A = () => CP.app, S = () => CP.ride.cfg();
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [].slice.call((r || document).querySelectorAll(s));
  const ITEMS = [['helmet', '⛑️', 'Helmet on and clipped'], ['lights', '💡', 'Lights work'], ['water', '💧', 'Water bottle'], ['tyres', '🛞', 'Tyres pumped up'], ['brakes', '🛑', 'Brakes work'], ['phone', '🔋', 'Phone charged'], ['snack', '🍌', 'A snack']];
  const DEF = ['helmet', 'lights', 'water', 'tyres'];
  const K = { lit: 0 };
  const now = () => Date.now();
  const kid = () => { const a = CP.profile ? CP.profile.age(S()) : 0; return a > 0 && a < 16; };
  function cfg() { const s = S(); if (!s.check || typeof s.check !== 'object') s.check = { on: null, items: DEF.slice() }; if (!Array.isArray(s.check.items)) s.check.items = DEF.slice(); s.check.items = s.check.items.filter(k => ITEMS.some(i => i[0] === k)); return s.check; }
  const isOn = () => { const c = cfg(); return c.on == null ? kid() : !!c.on; };
  /* is it dark, or will the sun set within the hour? (needs a GPS fix) */
  function light(t) {
    const R = CP.ride.state(), f = R.rec && R.rec.lastFix; if (!f || f.lat == null) return null;
    let s; try { s = CP.geo.sun(new Date(t), f.lat, f.lon); } catch (e) { return null; } if (!s || !s.set || !s.rise) return null;
    const set = s.set.getTime(), rise = s.rise.getTime();
    if (t >= set || t < rise) return { dark: true, set };
    return { dark: false, set, soon: set - t <= 3600000 };
  }
  const hm = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  /* before Start: go() runs when every box is ticked, or on Start anyway */
  function before(go, outdoor) {
    if (!isOn()) return go();
    const c = cfg(), L = outdoor ? light(now()) : null, list = ITEMS.filter(i => c.items.indexOf(i[0]) >= 0);
    if (L && (L.dark || L.soon) && list.every(i => i[0] !== 'lights')) list.unshift(ITEMS[1]);
    if (!list.length) return go();
    const tip = L && L.dark ? '🌙 It is dark. Lights on, front and back.' : L && L.soon ? '🌇 Sunset is at ' + hm(L.set) + '. Turn your lights on.' : '';
    A().sheet('<h3>Ready to ride?</h3>' + (tip ? '<p class="warnp" id="pcSun">' + U.esc(tip) + '</p>' : '<p class="dim">Tap each one when it is done.</p>') +
      '<div class="list" id="pcL">' + list.map(i => '<button class="item" data-pc="' + i[0] + '" aria-pressed="false"><span class="ti" aria-hidden="true">' + i[1] + '</span><span class="l"><b>' + U.esc(i[2]) + '</b></span><span class="r pcb" aria-hidden="true"></span></button>').join('') + '</div>' +
      '<div class="row"><button class="btn" id="pcSkip">Start anyway</button><button class="btn pri" id="pcGo" disabled>All done. Start!</button></div>');
    const upd = () => { const all = $$('#pcL [data-pc]').every(b => b.getAttribute('aria-pressed') === 'true'); $('#pcGo').disabled = !all; };
    $$('#pcL [data-pc]').forEach(b => { b.onclick = () => { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); b.querySelector('.pcb').textContent = on ? '✓' : ''; upd(); }; });
    $('#pcSkip').onclick = () => { A().closeSheet(); go(); };
    $('#pcGo').onclick = () => { A().closeSheet(); if (S().sound) CP.ride.beep(1); go(); };
  }
  /* during an outdoor ride: once, 20 minutes before sunset (or at the start when it is already dark) */
  function begin() { K.lit = 0; }
  function tick(t) {
    if (K.lit || cfg().lights === false || t - (K.at || 0) < 30000) return; K.at = t;
    const L = light(t); if (!L) return;
    if (L.dark || L.set - t <= 20 * 60000) { K.lit = t; CP.ride.alert(L.dark ? '💡 Lights on!' : '💡 Sunset at ' + hm(L.set) + '. Lights on!', 3); if (S().sound) CP.ride.beep(2); if (CP.guide) CP.guide.speak(L.dark ? 'It is dark. Turn your lights on.' : 'The sun sets soon. Turn your lights on.', { update: true }); }
  }
  /* Settings, Riding */
  function items() {
    const c = cfg();
    return '<button class="item" id="rsPC"><span class="l"><b>Before-ride check</b><small>Helmet, lights, water, tyres before Start' + (c.on == null ? '. On for kids' : '') + '</small></span><span class="r">' + (isOn() ? c.items.length + ' items' : 'Off') + '</span></button>' +
      '<button class="item" id="rsLT"><span class="l"><b>Lights reminder</b><small>20 minutes before sunset, or when it is dark</small></span><span class="r">' + (c.lights === false ? 'Off' : 'On') + '</span></button>';
  }
  function sheet() {
    const c = cfg(); let on = isOn(); const pick = c.items.slice();
    const paint = () => {
      $('#pcOn').setAttribute('aria-pressed', on); $('#pcOn .r').textContent = on ? 'On' : 'Off';
      $$('#pcI [data-pi]').forEach(b => b.setAttribute('aria-pressed', pick.indexOf(b.dataset.pi) >= 0));
    };
    A().sheet('<h3>Before-ride check</h3><p class="dim">A quick list to tap through before each ride. ' + (kid() ? 'On for this rider because they are under 16.' : 'Kids under 16 have it on to start with.') + '</p>' +
      '<div class="list"><button class="item" id="pcOn" aria-pressed="false"><span class="l"><b>Show it before Start</b></span><span class="r"></span></button></div><p class="dim">What to check</p>' +
      '<div class="tx" id="pcI">' + ITEMS.map(i => '<button data-pi="' + i[0] + '" aria-pressed="false">' + i[1] + ' ' + U.esc(i[2]) + '</button>').join('') + '</div><p></p>' +
      '<div class="row"><button class="btn" id="pcNo">Cancel</button><button class="btn pri" id="pcOk">Save</button></div>');
    paint();
    $('#pcOn').onclick = () => { on = !on; paint(); };
    $$('#pcI [data-pi]').forEach(b => { b.onclick = () => { const i = pick.indexOf(b.dataset.pi); if (i >= 0) pick.splice(i, 1); else pick.push(b.dataset.pi); paint(); }; });
    $('#pcNo').onclick = A().closeSheet;
    $('#pcOk').onclick = () => { c.on = on; c.items = ITEMS.map(i => i[0]).filter(k => pick.indexOf(k) >= 0); A().closeSheet(); A().save(); A().render(); A().toast('Saved'); };
  }
  function bindSettings() {
    if ($('#rsPC')) $('#rsPC').onclick = sheet;
    if ($('#rsLT')) $('#rsLT').onclick = () => A().choose('Lights reminder', [['1', 'On'], ['0', 'Off']], cfg().lights === false ? '0' : '1', v => { cfg().lights = v === '1'; A().save(); A().render(); });
  }
  CP.check = { ITEMS, cfg, isOn, kid, light, before, begin, tick, items, bindSettings, state: () => K };
})(typeof window !== 'undefined' ? window : globalThis);
