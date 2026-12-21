/* CrankPulse bike care and tyre pressure, in each rider's profile.
   - Bike care: the distance on the rider's main bike (their rides, plus a starting distance they can type), and jobs that come due
     by km or by days: pump the tyres, oil the chain, check brakes, tyres and chain wear, a shop service. Tap Done when a job is done.
     A job that is due shows on the Ride tab before you go.
   - Tyre pressure: a starting point for front and rear from the rider's and the bike's weight, the tyre width, tubes or tubeless,
     and the ground. The fit follows the usual 15% tyre-drop charts, made a little softer for wide tyres, and never goes past
     sensible limits for the width. The numbers printed on the tyre and rim always win. */
(function (root) {
  const CP = root.CP = root.CP || {};
  const U = CP.u, A = () => CP.app;
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const now = () => (root.__cpNow ? root.__cpNow() : Date.now());
  const DAY = 864e5;
  /* [id, job, every km, every days, tip] */
  const JOBS = [['pump', 'Pump up the tyres', 0, 7, 'Tyres lose air every week. Use Tyre pressure below for how much.'],
    ['oil', 'Clean and oil the chain', 300, 0, 'Wipe the chain with a rag, one drop of oil on each link, then wipe off the extra. Sooner after rain.'],
    ['brakes', 'Check the brakes', 800, 60, 'Squeeze each brake: the lever should stop well before the bar. Look at the pads for wear.'],
    ['tyres', 'Check tyres for wear and cuts', 1000, 0, 'Look for cuts, bald spots and bits of glass. Spin each wheel to check it runs straight.'],
    ['bolts', 'Check bolts and wheels are tight', 500, 30, 'Wheels, handlebars, seat and pedals. A loose wheel is dangerous.'],
    ['chain', 'Check chain wear', 3000, 0, 'A worn chain wears out the gears. A bike shop checks it in a minute with a chain tool.'],
    ['service', 'Bike shop service', 5000, 365, 'Once a year or so: gears, brakes, bearings and cables.']];
  const BYJOB = {}; JOBS.forEach(j => BYJOB[j[0]] = j);
  /* tyre widths: [mm, label] */
  const WIDTHS = [[23, '23 mm'], [25, '25 mm'], [28, '28 mm'], [30, '30 mm'], [32, '32 mm'], [35, '35 mm'], [38, '38 mm'], [40, '40 mm'], [45, '45 mm'],
    [47, '1.75 in (47 mm)'], [50, '1.95 to 2.0 in (50 mm)'], [54, '2.1 in (54 mm)'], [57, '2.25 in (57 mm)'], [61, '2.4 in (61 mm)'], [66, '2.6 in (66 mm)'], [76, '3.0 in (76 mm)'], [100, '4.0 in fat (100 mm)']];
  const SURF = [['smooth', 'Smooth road', 1], ['rough', 'Rough road or path', 0.93], ['gravel', 'Gravel', 0.86], ['trail', 'Dirt trail', 0.8]];
  const WIDTH_FOR = { road: 28, gravel: 40, mtb: 61, hybrid: 38, ebike: 50, kids: 47 };
  const C = { km: {}, busy: {} };

  const P = () => CP.profile, prof = () => P().state();
  const rider = () => CP.riders.get(prof().id) || CP.riders.get('me');
  const obj = () => { const r = rider(); return r.id === CP.riders.cur() ? CP.ride.cfg() : r; };
  /* the care record of a rider's settings object, made on first use */
  function care(o) {
    if (!o.care || typeof o.care !== 'object') o.care = { base: 0, start: null, done: {}, every: {} };
    if (!o.care.done) o.care.done = {}; if (!o.care.every) o.care.every = {};
    return o.care;
  }

  /* ---------- the distance on the bike ---------- */
  function ridesKm(id) {
    return CP.riders.rides(id).then(a => a.reduce((s, r) => s + (r.dist > 0 ? r.dist : 0), 0) / 1000).catch(() => 0);
  }
  /* total km for a rider (and cache it). Only reads: saving here would make this phone's copy of the rider look newer than a change made on another phone */
  function refresh(id) {
    if (C.busy[id]) return C.busy[id];
    return (C.busy[id] = ridesKm(id).then(k => {
      C.busy[id] = null; const r = CP.riders.get(id), o = r && (r.id === CP.riders.cur() ? CP.ride.cfg() : r); if (!o) return 0;
      const c = o.care || {}, total = Math.max(0, k + (c.base || 0)); C.km[id] = total;
      return total;
    }));
  }
  const every = (c, j) => (c.every[j[0]] != null ? c.every[j[0]] : j[2]);
  /* how a job stands: km and days since it was last done (or since counting started with the first tap; before that, km from 0 and no days) */
  function status(c, j, total) {
    const d = (c.done || {})[j[0]] || c.start || { km: 0, t: null }, ek = every(c, j), ed = d.t == null ? 0 : j[3];
    const sinceKm = Math.max(0, total - d.km), sinceD = d.t == null ? 0 : Math.max(0, (now() - d.t) / DAY);
    const leftKm = ek > 0 ? ek - sinceKm : Infinity, leftD = ed > 0 ? ed - sinceD : Infinity;
    const due = leftKm <= 0 || leftD <= 0;
    const left = due ? 'Due now' : !ek && !ed ? 'Tap Done when you do it' : leftKm <= leftD * 30 && isFinite(leftKm) ? Math.ceil(leftKm) + ' km to go' : isFinite(leftD) ? Math.ceil(leftD) + (Math.ceil(leftD) === 1 ? ' day' : ' days') + ' to go' : '';
    const rule = [ek > 0 ? 'every ' + U.group(ek) + ' km' : '', j[3] > 0 ? 'every ' + (j[3] === 7 ? 'week' : j[3] === 30 ? 'month' : j[3] === 365 ? 'year' : j[3] + ' days') : ''].filter(Boolean).join(' or ');
    return { due, left, rule, frac: Math.min(1, Math.max(ek > 0 ? sinceKm / ek : 0, ed > 0 ? sinceD / ed : 0)) };
  }
  function dueJobs(o, total) { const c = Object.assign({ every: {}, done: {} }, o.care || {}); return JOBS.filter(j => status(c, j, total).due); }
  /* a tap that changes care: counting by days starts from the first one */
  function touch(o, total) { const c = care(o); if (!c.start) c.start = { km: Math.round(total * 10) / 10, t: now() }; return c; }

  /* ---------- in the profile's Bike card ---------- */
  function items() {
    return '<button class="item" id="pfTyre"><span class="l"><b>Tyre pressure</b><small>A starting point from your weight and tyres</small></span><span class="r">' + U.esc(tyreShort(obj())) + '</span></button>' +
      '<button class="item" id="pfCare"><span class="l"><b>Bike care</b><small id="pfCareS">Chain, brakes and tyres, by distance ridden</small></span><span class="r" id="pfCareR">…</span></button>';
  }
  function bind() {
    const id = rider().id;
    $('#pfTyre').onclick = tyreSheet; $('#pfCare').onclick = careSheet;
    refresh(id).then(total => { const r = $('#pfCareR'), s = $('#pfCareS'); if (!r) return; const due = dueJobs(obj(), total); r.textContent = due.length ? due.length + ' due' : U.group(Math.round(total)) + ' km'; if (due.length) { r.classList.add('due'); s.textContent = due.map(j => j[1]).join(', '); } });
  }
  function careSheet() {
    const id = rider().id, o = obj(), c = Object.assign({ base: 0, start: null, done: {}, every: {} }, o.care || {}), total = C.km[id] != null ? C.km[id] : 0, nm = CP.riders.name(rider());
    const jobs = JOBS.map(j => { const s = status(c, j, total); return '<div class="item cj' + (s.due ? ' due' : '') + '"><span class="l"><b>' + U.esc(j[1]) + '</b><small>' + U.esc(s.rule) + ' · ' + (s.due ? '<span class="bad">Due now</span>' : U.esc(s.left)) + '</small><span class="cbar"><i style="width:' + Math.round(s.frac * 100) + '%"></i></span></span>' +
      '<button class="mini" data-cj="' + j[0] + '" aria-label="How: ' + U.esc(j[1]) + '">?</button><button class="mini" data-ce="' + j[0] + '" aria-label="Change how often: ' + U.esc(j[1]) + '">⚙</button><button class="btn sm' + (s.due ? ' pri' : '') + '" data-cd="' + j[0] + '">Done</button></div>'; }).join('');
    A().sheet('<h3>Bike care</h3><p class="dim">' + U.esc(nm) + '\'s ' + U.esc((P().BIKES.find(b => b[0] === o.bike) || [, 'bike'])[1].toLowerCase()) + ' has done <b>' + U.group(Math.round(total)) + ' km</b> in CrankPulse. Tap Done after each job.</p>' +
      '<div class="list">' + jobs + '</div><p></p><div class="list"><button class="item" id="ccKm"><span class="l"><b>Set the distance on this bike</b><small>If it was ridden before CrankPulse</small></span><span class="r">' + U.group(Math.round(total)) + ' km</span></button>' +
      '<button class="item" id="ccNew"><span class="l"><b>New bike? Start again</b><small>Distance back to 0 and every job fresh</small></span><span class="r">›</span></button></div><p></p><button class="btn pri" id="ccOk">Done</button>');
    $('#ccOk').onclick = () => { A().closeSheet(); A().render(); };
    $$('[data-cd]').forEach(b => { b.onclick = () => { touch(obj(), total).done[b.dataset.cd] = { km: Math.round(total * 10) / 10, t: now() }; CP.riders.stash(); A().save(); A().toast('✓ ' + BYJOB[b.dataset.cd][1]); careSheet(); }; });
    $$('[data-cj]').forEach(b => { b.onclick = () => { const j = BYJOB[b.dataset.cj]; A().sheet('<h3>' + U.esc(j[1]) + '</h3><p>' + U.esc(j[4]) + '</p><button class="btn pri" id="cjOk">Back</button>'); $('#cjOk').onclick = careSheet; }; });
    $$('[data-ce]').forEach(b => { b.onclick = () => { const j = BYJOB[b.dataset.ce]; if (!(j[2] > 0)) { A().toast('This one goes by days'); return; }
      A().sheet('<h3>' + U.esc(j[1]) + '</h3><p class="dim">Every how many km? Leave empty for the usual ' + j[2] + ' km.</p><input class="field" id="ceIn" type="number" inputmode="numeric" min="50" max="50000" value="' + (c.every[j[0]] != null ? c.every[j[0]] : '') + '" placeholder="' + j[2] + '"><div class="err" id="ceErr"></div><div class="row"><button class="btn" id="ceNo">Cancel</button><button class="btn pri" id="ceOk">Save</button></div>');
      $('#ceNo').onclick = careSheet;
      $('#ceOk').onclick = () => { const t = $('#ceIn').value.trim(), cc = touch(obj(), total); if (!t) delete cc.every[j[0]]; else { const n = Math.round(+t); if (!(n >= 50 && n <= 50000)) return ($('#ceErr').textContent = 'Enter 50 to 50,000 km.'); cc.every[j[0]] = n; } CP.riders.stash(); A().save(); careSheet(); }; }; });
    $('#ccKm').onclick = () => {
      A().sheet('<h3>Distance on this bike</h3><p class="dim">The total km, for example from an old bike computer. Your CrankPulse rides are added on top from now.</p><input class="field" id="ckIn" type="number" inputmode="numeric" min="0" max="200000" value="' + Math.round(total) + '"><div class="err" id="ckErr"></div><div class="row"><button class="btn" id="ckNo">Cancel</button><button class="btn pri" id="ckOk">Save</button></div>');
      $('#ckNo').onclick = careSheet;
      $('#ckOk').onclick = () => { const n = Math.round(+$('#ckIn').value); if (!(n >= 0 && n <= 200000)) return ($('#ckErr').textContent = 'Enter 0 to 200,000 km.'); const cc = touch(obj(), total), d = n - total; cc.base = (cc.base || 0) + d;
        Object.keys(cc.done).forEach(k => { cc.done[k].km += d; }); if (cc.start) cc.start.km += d; C.km[id] = n; CP.riders.stash(); A().save(); careSheet(); };
    };
    $('#ccNew').onclick = () => {
      A().sheet('<h3>Start again with a new bike?</h3><p class="dim">The distance goes back to 0 and every job starts fresh. Your rides stay as they are.</p><div class="row"><button class="btn" id="cnNo">Go back</button><button class="btn pri" id="cnYes">Start again</button></div>');
      $('#cnNo').onclick = careSheet;
      $('#cnYes').onclick = () => { const o2 = obj(), cc = care(o2); cc.base = (cc.base || 0) - total; cc.done = {}; cc.start = { km: 0, t: now() }; C.km[id] = 0; CP.riders.stash(); A().save(); careSheet(); };
    };
  }
  /* the Ride tab: a job that is due, under Before you go */
  function idleItem() { return '<div id="careIdle"></div>'; }
  function bindIdle() {
    const id = CP.riders.cur();
    refresh(id).then(total => { const el = $('#careIdle'); if (!el) return; const due = dueJobs(CP.ride.cfg(), total); if (!due.length) { el.innerHTML = ''; return; }
      el.innerHTML = '<button class="item" id="careGo"><span class="l"><b>🔧 Bike care: ' + U.esc(due[0][1]) + '</b><small>' + (due.length > 1 ? 'And ' + (due.length - 1) + ' more. ' : '') + 'Tap to see, or Done when it is done</small></span><span class="r">›</span></button>';
      $('#careGo').onclick = () => { prof().id = id; careSheet(); }; });
  }

  /* ---------- tyre pressure ---------- */
  function tyre(o) {
    const t = o.tyre && typeof o.tyre === 'object' ? o.tyre : {};
    return { w: WIDTHS.some(x => x[0] === t.w) ? t.w : (WIDTH_FOR[o.bike] || 28), tl: !!t.tl, surf: SURF.some(x => x[0] === t.surf) ? t.surf : (o.bike === 'mtb' ? 'trail' : o.bike === 'gravel' ? 'gravel' : 'smooth') };
  }
  /* psi for front and rear */
  function pressure(riderKg, bikeKg, w, tl, surf) {
    const load = Math.max(15, (riderKg || 70) + (bikeKg || 10)), f = (SURF.find(x => x[0] === surf) || SURF[0])[2];
    let rear = 160.8 * load * 0.56 / Math.pow(w, 1.4) * f * (tl ? 0.92 : 1);
    const lo = w >= 90 ? 5 : w >= 50 ? (tl ? 15 : 18) : w >= 35 ? (tl ? 22 : 25) : w >= 30 ? 35 : 45;
    const hi = w <= 25 ? 120 : w <= 32 ? 100 : w <= 45 ? 70 : w <= 66 ? 40 : 30;
    rear = Math.max(lo, Math.min(hi, rear)); const front = Math.max(lo, rear * 0.93);
    return { front: Math.round(front), rear: Math.round(rear) };
  }
  const bar = psi => (Math.round(psi * 0.0689476 * 10) / 10).toFixed(1);
  function forRider(o) { const t = tyre(o); return pressure(o.weight, P().bikeKg(o), t.w, t.tl, t.surf); }
  function tyreShort(o) { const p = forRider(o); return p.front + ' / ' + p.rear + ' psi'; }
  function tyreSheet() {
    const o = obj(), t = tyre(o), p = forRider(o);
    A().sheet('<h3>Tyre pressure</h3><div class="tyr"><div><small>Front</small><b id="tyF">' + p.front + '</b><small>psi · <span id="tyFb">' + bar(p.front) + '</span> bar</small></div><div><small>Rear</small><b id="tyR">' + p.rear + '</b><small>psi · <span id="tyRb">' + bar(p.rear) + '</span> bar</small></div></div>' +
      '<p class="dim" style="font-size:13px">For ' + U.esc(CP.riders.name(rider())) + ' (' + o.weight + ' kg) on a ' + P().bikeKg(o) + ' kg bike. Change these in the profile.</p>' +
      '<label class="dim" for="tyW">Tyre width (printed on the side, like 700x28 or 29x2.4)</label><select class="field" id="tyW">' + WIDTHS.map(x => '<option value="' + x[0] + '"' + (x[0] === t.w ? ' selected' : '') + '>' + x[1] + '</option>').join('') + '</select>' +
      '<p class="dim">Where you ride</p><div class="tx" id="tyS">' + SURF.map(x => '<button data-ts="' + x[0] + '" aria-pressed="' + (x[0] === t.surf) + '">' + x[1] + '</button>').join('') + '</div>' +
      '<p class="dim">Tyres</p><div class="tx" id="tyT"><button data-tt="0" aria-pressed="' + !t.tl + '">With tubes</button><button data-tt="1" aria-pressed="' + t.tl + '">Tubeless</button></div>' +
      '<p class="dim" style="font-size:13px">A starting point only. <b>Never go above the max or below the min printed on your tyre and rim.</b> A little lower is comfier and grips better; a little higher means fewer pinch flats.</p>' +
      '<button class="btn pri" id="tyOk">Done</button>');
    const put = ch => { const oo = obj(); oo.tyre = Object.assign(tyre(oo), ch); CP.riders.stash(); A().save(); const q = forRider(oo); $('#tyF').textContent = q.front; $('#tyR').textContent = q.rear; $('#tyFb').textContent = bar(q.front); $('#tyRb').textContent = bar(q.rear); };
    $('#tyW').onchange = () => put({ w: +$('#tyW').value });
    $$('[data-ts]').forEach(b => { b.onclick = () => { $$('[data-ts]').forEach(x => x.setAttribute('aria-pressed', x === b)); put({ surf: b.dataset.ts }); }; });
    $$('[data-tt]').forEach(b => { b.onclick = () => { $$('[data-tt]').forEach(x => x.setAttribute('aria-pressed', x === b)); put({ tl: b.dataset.tt === '1' }); }; });
    $('#tyOk').onclick = () => { A().closeSheet(); A().render(); };
  }

  CP.care = { items, bind, idleItem, bindIdle, refresh, status, dueJobs, pressure, tyre, careSheet, tyreSheet, JOBS, WIDTHS, SURF, state: () => C };
})(typeof window !== 'undefined' ? window : globalThis);
