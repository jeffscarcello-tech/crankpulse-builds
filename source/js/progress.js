/* CrankPulse Progress tab: Goals (weekly goals, a big goal with its plan, weekly challenges), Fitness (fitness, fatigue
   and form, best power, time in zones, weekly distance) and Trophies. Everything is for the rider who is riding now. */
(function (root) {
  const CP = root.CP = root.CP || {};
  const U = CP.u, A = () => CP.app, G = () => CP.goals, T = () => CP.train;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [].slice.call((r || document).querySelectorAll(s));
  const now = () => (root.__cpNow ? root.__cpNow() : Date.now());
  const P = { tab: 'goals', range: 90, host: null };
  const me = () => CP.riders.get(CP.riders.cur());
  const prefs = () => CP.riders.prefs(me());
  const pbar = (pct, cls) => '<div class="pbar' + (cls ? ' ' + cls : '') + '"><i style="width:' + Math.round(Math.max(0, Math.min(1, pct)) * 100) + '%"></i></div>';
  const num = (v, d) => (v == null || !isFinite(v) ? U.NA : d ? U.group(v.toFixed(d)) : U.int(v));
  const fmtU = (v, u, d) => num(v, d) + (u ? ' ' + u : '');
  const dateStr = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const short = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

  function html() {
    return '<div class="seg" id="pgSeg">' + [['goals', 'Goals'], ['fitness', 'Fitness'], ['trophies', 'Trophies']].map(t => '<button data-pt="' + t[0] + '" aria-pressed="' + (P.tab === t[0]) + '">' + t[1] + '</button>').join('') + '</div><div id="pgBody" style="margin-top:12px"><div class="card"><p class="dim">Loading…</p></div></div>';
  }
  function mount(el) {
    P.host = el;
    $$('#pgSeg button').forEach(b => { b.onclick = () => { P.tab = b.dataset.pt; $$('#pgSeg button').forEach(x => x.setAttribute('aria-pressed', x === b)); paint(); }; });
    paint();
  }
  function paint() {
    const body = $('#pgBody'); if (!body) return;
    CP.riders.rides().catch(() => []).then(rides => {
      if (!$('#pgBody')) return;
      rides = rides.slice().sort((a, b) => a.startT - b.startT);
      if (P.tab === 'goals') goals(body, rides); else if (P.tab === 'fitness') fitness(body, rides); else trophies(body, rides);
      $$('.big', body).forEach(e => A().fit(e));
    });
  }

  /* ---------- Goals ---------- */
  function goals(el, rides) {
    const r = me(), t = now(), wg = G().weekly(rides, r.weekly, t), ch = G().challenges(rides, t, false, CP.profile ? CP.profile.lvl(CP.riders.prefs(r)) : 1), wk = G().weekOf(rides, t);
    let h = '<div class="card"><h2>This week</h2>';
    if (wg.length) h += wg.map(g => '<div class="gl"><div class="glh"><b>' + g.name + '</b><span>' + fmtU(g.have, g.unit, g.k === 'n' ? 0 : 1) + ' of ' + fmtU(g.want, g.unit, g.k === 'h' && g.want % 1 ? 1 : 0) + (g.pct >= 1 ? ' ✓' : '') + '</span></div>' + pbar(g.pct, g.pct >= 1 ? 'done' : '') + '</div>').join('') + '<p></p><button class="btn" id="wgSet">Change weekly goals</button>';
    else h += '<p>' + U.dist(wk.dist) + ' km, ' + U.time(wk.time) + ', ' + wk.n + ' ride' + (wk.n === 1 ? '' : 's') + ' so far.</p><button class="btn" id="wgSet">Set weekly goals</button>';
    h += '</div>' + bigGoalHtml(r, rides) +
      '<div class="card"><h2>Weekly challenges</h2><p class="dim" style="font-size:13px">New ones every Monday, a small step up from your last 4 weeks.</p>' +
      ch.map(c => '<div class="gl"><div class="glh"><b>' + U.esc(c.name) + '</b><span>' + (c.done ? 'Done ✓' : fmtU(c.have, c.u, c.u === 'km' || c.u === 'h' ? 1 : 0)) + '</span></div>' + pbar(c.pct, c.done ? 'done' : '') + '</div>').join('') + '</div>';
    el.innerHTML = h;
    $('#wgSet').onclick = weeklySheet;
    $$('[data-sw]', el).forEach(b => { b.onclick = () => { CP.ride.cfg().wkId = b.dataset.sw; A().save(); A().toast('Ready: ' + b.closest('.item').querySelector('b').textContent + '. Start your ride.', 3000); A().go('ride'); }; });
    if ($('#bgSet')) $('#bgSet').onclick = () => goalSheet(null);
    if ($('#bgEdit')) $('#bgEdit').onclick = () => goalSheet(r.goal);
    if ($('#bgDel')) $('#bgDel').onclick = () => { A().sheet('<h3>Remove this goal?</h3><p class="dim">The plan goes too. Your rides stay.</p><div class="row"><button class="btn" id="bdNo">Keep it</button><button class="btn bad" id="bdYes">Remove</button></div>'); $('#bdNo').onclick = A().closeSheet; $('#bdYes').onclick = () => { me().goal = null; A().save(); A().closeSheet(); paint(); }; };
  }
  function ctxFor(rides, at) {
    const t = at || now(), L = T().pmc(at ? rides.filter(r => r.startT < at) : rides, t), p = prefs();
    return { now: t, ctl: L.ctl, atl: L.atl, tsb: L.tsb, ftp: p.ftp, ftpAt: p.ftpAt, kg: p.weight, speed: G().recentSpeed(rides, t), week: G().weekOf(rides, t), dayOfWeek: (new Date(t).getDay() + 6) % 7 };
  }
  const STATUS = { on: ['On track', 'ok'], tight: ['Close', 'mid'], stretch: ['A stretch', 'bad'] };
  function goalTitle(g) { return g.kind === 'event' ? (g.name || 'My event') + ', ' + num(g.km) + ' km' : g.kind === 'ftp' ? 'FTP of ' + g.w + ' W' : g.wkg + ' W/kg'; }
  function bigGoalHtml(r, rides) {
    const g = r.goal;
    if (!g) return '<div class="card"><h2>Big goal</h2><p>Aim for an event, a higher FTP or a W/kg by a date. CrankPulse plans each week to get you there.</p><button class="btn pri" id="bgSet">Set a goal</button></div>';
    const ctx = ctxFor(rides), past = g.date < G().weekStart(ctx.now);
    if (past) return '<div class="card"><h2>Big goal</h2><p><b>' + U.esc(goalTitle(g)) + '</b> was on ' + U.esc(dateStr(g.date)) + '. How did it go? Set your next goal.</p><div class="row"><button class="btn bad" id="bgDel">Remove</button><button class="btn pri" id="bgEdit">New date</button></div></div>';
    const o = G().outlook(g, ctx), p = o.plan, w = p.now, s = STATUS[o.status], left = Math.max(0, Math.ceil((g.date - ctx.now) / G().DAY));
    const res = g.kind === 'event' ? [['Days to go', String(left)], ['Fitness now', num(ctx.ctl)], ['Fitness needed', num(o.target)], ['Time guess', o.time ? U.time(o.time) : U.NA]]
      : [['Days to go', String(left)], ['FTP now', num(ctx.ftp) + ' W'], ['Likely by then', num(o.ftp) + ' W'], [g.kind === 'wkg' ? 'Likely W/kg' : 'Target', g.kind === 'wkg' ? num(o.wkg, 2) : g.w + ' W']];
    const maxT = Math.max(...p.weeks.map(x => x.tss), 1), done = wkLoads(rides, p.weeks);
    const lw = G().addDays(G().weekStart(ctx.now), -7), prevP = g.set && g.set < G().weekStart(ctx.now) ? G().plan(g, ctxFor(rides, lw + 3600000)) : null;
    /* the week's rides are set from the fitness at the start of the week, so they do not move while you ride */
    const sesP = G().plan(g, ctxFor(rides, G().weekStart(ctx.now) + 3600000)), ses = G().sessions(g, sesP, rides, ctx.now, prevP), mine = me().id === CP.riders.cur();
    const TY = { build: 'Build', easy: 'Easier', taper: 'Lighter', goal: g.kind === 'event' ? 'Event' : 'Test' };
    return '<div class="card"><h2>Big goal</h2><div class="glh"><b class="big" style="font-size:20px">' + U.esc(goalTitle(g)) + '</b><span class="chip ' + s[1] + '">' + s[0] + '</span></div><p class="dim">' + U.esc(dateStr(g.date)) + ' · ' + o.weeks + ' week' + (o.weeks === 1 ? '' : 's') + ' of plan</p>' +
      '<div class="stats2">' + res.map(x => '<div class="st"><span class="lb">' + x[0] + '</span><b class="big">' + x[1] + '</b></div>').join('') + '</div>' +
      '<p></p><div class="glh"><b>This week: ' + TY[w.type] + '</b><span>' + num(done[w.i]) + ' of ' + num(w.tss) + ' load</span></div>' + pbar(done[w.i] / w.tss, done[w.i] >= w.tss ? 'done' : '') + '<p class="dim" style="font-size:13px">About ' + w.hours + ' hours of riding. Load counts how hard and how long you rode.</p>' +
      '<h2 style="margin-top:14px">This week\'s rides <small class="dim">' + ses.done + ' of ' + ses.list.length + ' done</small></h2>' + (ses.back ? '<p class="dim" id="sesBack" style="font-size:14px">You missed ' + ses.missed + (ses.missed === 1 ? ' key ride' : ' key rides') + ' last week, so this week starts a step easier. No need to catch up.</p>' : '') +
      '<div class="list" id="sesL">' + ses.list.map(x => '<div class="item ses' + (x.done ? ' done' : '') + '" data-ses="' + x.id + '"><span class="ti" aria-hidden="true">' + (x.done ? '✅' : '⬜') + '</span><span class="l"><b>' + U.esc(x.name) + '</b><small>' + U.esc(x.done ? 'Done' : x.why) + '</small></span>' + (x.wk && !x.done && mine ? '<button class="btn" data-sw="' + x.wk + '">Ride it</button>' : '') + '</div>').join('') + '</div>' +
      '<h2 style="margin-top:14px">How to get there</h2><ul class="adv">' + G().advice(g, ctx).map(a => '<li>' + U.esc(a) + '</li>').join('') + '</ul>' +
      '<h2 style="margin-top:14px">Week by week</h2><div class="wkbars" role="img" aria-label="Planned load for each week, with what you have done">' + p.weeks.map(x => '<div class="wb' + (x === w ? ' cur' : '') + '" title="' + U.esc(short(x.start) + ': ' + TY[x.type] + ', ' + x.tss + ' load') + '"><div class="wbp" style="height:' + Math.round(x.tss / maxT * 100) + '%"><i style="height:' + Math.round(Math.min(1, (done[x.i] || 0) / x.tss) * 100) + '%"></i></div><span>' + (x === w ? 'Now' : short(x.start).split(' ')[0]) + '</span></div>').join('') + '</div>' +
      '<p class="dim" style="font-size:13px">Outline: the plan. Filled: what you rode.</p><div class="row"><button class="btn bad" id="bgDel">Remove</button><button class="btn" id="bgEdit">Edit</button></div></div>';
  }
  function wkLoads(rides, weeks) { return weeks.map(w => G().tally(rides.filter(r => r.startT >= w.start && r.startT < G().addDays(w.start, 7))).load); }
  function weeklySheet() {
    const w = me().weekly || {};
    A().sheet('<h3>Weekly goals</h3><p class="dim">Leave a box empty to skip it. Weeks start on Monday.</p>' +
      '<label class="dim" for="wgKm">Distance (km)</label><input class="field" id="wgKm" type="number" inputmode="decimal" min="0" max="3000" value="' + (w.km || '') + '">' +
      '<label class="dim" for="wgH">Time (hours)</label><input class="field" id="wgH" type="number" inputmode="decimal" min="0" max="60" value="' + (w.h || '') + '">' +
      '<label class="dim" for="wgN">Rides</label><input class="field" id="wgN" type="number" inputmode="numeric" min="0" max="21" value="' + (w.n || '') + '"><div class="err" id="wgErr"></div>' +
      '<div class="row"><button class="btn" id="wgNo">Cancel</button><button class="btn pri" id="wgOk">Save</button></div>');
    $('#wgNo').onclick = A().closeSheet;
    $('#wgOk').onclick = () => {
      const v = id => { const x = parseFloat($(id).value); return isFinite(x) && x > 0 ? x : 0; }, o = { km: v('#wgKm'), h: v('#wgH'), n: Math.round(v('#wgN')) };
      if (o.km > 3000 || o.h > 60 || o.n > 21) return ($('#wgErr').textContent = 'That is more than a week can hold. Try smaller numbers.');
      me().weekly = o.km || o.h || o.n ? o : null; A().save(); A().closeSheet(); paint();
    };
  }
  function goalSheet(g) {
    let kind = g ? g.kind : 'event';
    const d0 = g ? new Date(g.date) : new Date(G().addDays(now(), 84)), iso = d => d.getFullYear() + '-' + U.pad(d.getMonth() + 1) + '-' + U.pad(d.getDate());
    const draw = () => {
      A().sheet('<h3>' + (g ? 'Edit goal' : 'Set a goal') + '</h3><div class="seg" id="bgKind">' + Object.keys(G().KINDS).map(k => '<button data-k="' + k + '" aria-pressed="' + (kind === k) + '">' + (k === 'event' ? 'Event' : k === 'ftp' ? 'FTP' : 'W/kg') + '</button>').join('') + '</div><p class="dim">' + U.esc(G().KINDS[kind]) + '</p>' +
        (kind === 'event' ? '<label class="dim" for="bgName">Name</label><input class="field" id="bgName" maxlength="40" placeholder="Gran fondo" value="' + U.esc(g && g.name || '') + '"><label class="dim" for="bgKm">Distance (km)</label><input class="field" id="bgKm" type="number" inputmode="decimal" min="5" max="1000" value="' + (g && g.km || 100) + '">'
          : kind === 'ftp' ? '<label class="dim" for="bgW">Target FTP (W). Yours is ' + prefs().ftp + ' W</label><input class="field" id="bgW" type="number" inputmode="numeric" min="50" max="600" value="' + (g && g.w || Math.round(prefs().ftp * 1.1 / 5) * 5) + '">'
            : '<label class="dim" for="bgWkg">Target W/kg. Yours is ' + (prefs().ftp / prefs().weight).toFixed(2) + '</label><input class="field" id="bgWkg" type="number" inputmode="decimal" step="0.1" min="1" max="7" value="' + (g && g.wkg || (Math.ceil(prefs().ftp / prefs().weight * 10 + 2) / 10).toFixed(1)) + '">') +
        '<label class="dim" for="bgDate">By</label><input class="field" id="bgDate" type="date" value="' + iso(d0) + '"><div class="err" id="bgErr"></div><div class="row"><button class="btn" id="bgNo">Cancel</button><button class="btn pri" id="bgOk">Save goal</button></div>');
      $$('#bgKind button').forEach(b => { b.onclick = () => { kind = b.dataset.k; draw(); }; });
      $('#bgNo').onclick = A().closeSheet;
      $('#bgOk').onclick = () => {
        const err = m => ($('#bgErr').textContent = m), dv = $('#bgDate').value, m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(dv);
        if (!m) return err('Pick a date.');
        const date = new Date(+m[1], +m[2] - 1, +m[3], 12).getTime();
        if (date < now() - G().DAY / 2) return err('Pick a date from today on.');
        if (date > G().addDays(now(), 366)) return err('Pick a date within a year.');
        const o = { kind, date, set: now() };
        if (kind === 'event') { o.name = String($('#bgName').value || '').replace(/[<>]/g, '').trim().slice(0, 40); o.km = parseFloat($('#bgKm').value); if (!(o.km >= 5 && o.km <= 1000)) return err('Enter a distance between 5 and 1000 km.'); }
        else if (kind === 'ftp') { o.w = Math.round(parseFloat($('#bgW').value)); if (!(o.w >= 50 && o.w <= 600)) return err('Enter an FTP between 50 and 600 W.'); }
        else { o.wkg = Math.round(parseFloat($('#bgWkg').value) * 10) / 10; if (!(o.wkg >= 1 && o.wkg <= 7)) return err('Enter a W/kg between 1 and 7.'); }
        me().goal = o; A().save(); A().closeSheet(); P.tab = 'goals'; paint();
      };
    };
    draw();
  }

  /* ---------- Fitness ---------- */
  function fitness(el, rides) {
    const t = now(), L = T().pmc(rides, t), p = prefs();
    if (!rides.length) { el.innerHTML = '<div class="card"><h2>Fitness</h2><p>Ride to see your fitness build up. It counts how much and how hard you ride, over the last six weeks.</p></div>'; return; }
    const d90 = rides.filter(r => t - r.startT < 90 * G().DAY), c90 = G().curve(d90), call = G().curve(rides), z = G().zonesOver(rides.filter(r => t - r.startT < 28 * G().DAY));
    const word = G().form(L.tsb);
    let h = '<div class="card"><h2>Today</h2><div class="stats2 three"><div class="st"><span class="lb"><i class="key k1"></i>Fitness</span><b class="big">' + num(L.ctl) + '</b></div><div class="st"><span class="lb"><i class="key k2"></i>Fatigue</span><b class="big">' + num(L.atl) + '</b></div><div class="st"><span class="lb">Form</span><b class="big">' + (Math.round(L.tsb) > 0 ? '+' : Math.round(L.tsb) < 0 ? '−' : '') + num(Math.abs(L.tsb)) + '</b></div></div>' +
      '<p><b>' + word + '.</b> ' + U.esc(word === 'Fresh' ? 'Rested and ready for a hard ride or an event.' : word === 'Balanced' ? 'A good mix of training and rest.' : word === 'Building' ? 'Training hard. Fitness is going up; plan an easier day soon.' : 'Very tired. Take a few easy days.') + '</p>' +
      '<div class="seg" id="fxR">' + [[30, '30 days'], [90, '90 days'], [365, 'Year']].map(x => '<button data-d="' + x[0] + '" aria-pressed="' + (P.range === x[0]) + '">' + x[1] + '</button>').join('') + '</div>' +
      '<div class="fxw"><div class="fxtip" id="fxTip" aria-live="polite"></div>' + chart(L.series, P.range) + '</div><div class="fxlg"><span><i class="key k1"></i>Fitness</span><span><i class="key k2 dash"></i>Fatigue</span></div></div>';
    const pc = [[5, '5 s'], [60, '1 min'], [300, '5 min'], [1200, '20 min']];
    h += '<div class="card"><h2>Best power</h2>' + (Object.keys(call).length ? '<div class="list zl"><div class="item"><span class="l"><b>Length</b></span><span class="pcv dim">90 days</span><span class="pcv dim">All time</span></div>' + pc.map(x => '<div class="item"><span class="l"><b>' + x[1] + '</b></span><span class="pcv">' + (c90[x[0]] ? c90[x[0]] + ' W' : U.NA) + '</span><span class="pcv">' + (call[x[0]] ? call[x[0]] + ' W' : U.NA) + '</span></div>').join('') + '</div>' + (call[1200] && p.weight ? '<p class="dim" style="margin-top:22px">Best 20 minutes: ' + (call[1200] / p.weight).toFixed(2) + ' W/kg</p>' : '') : '<p class="dim">Ride with a power meter or a smart trainer to see your best power.</p>') + '</div>';
    if (z.pz || z.hz) h += '<div class="card"><h2>Time in zones, last 4 weeks</h2>' + (z.pz ? zoneBars('Power', T().PZ.map(x => x[2]), z.pz) : '') + (z.hz ? zoneBars('Heart rate', T().HZ.map(x => x[2]), z.hz) : '') + '</div>';
    const ws = G().weekStart(t), wks = []; for (let i = 11; i >= 0; i--) { const s = G().addDays(ws, -7 * i); wks.push({ s, km: G().weekOf(rides, s).dist / 1000 }); }
    const mx = Math.max(1, ...wks.map(w => w.km));
    h += '<div class="card"><h2>Distance per week</h2><div class="wkbars" role="img" aria-label="Distance each week for 12 weeks">' + wks.map((w, i) => '<div class="wb' + (i === 11 ? ' cur' : '') + '" title="' + U.esc(short(w.s) + ': ' + w.km.toFixed(1) + ' km') + '"><div class="wbp solid" style="height:' + Math.max(2, Math.round(w.km / mx * 100)) + '%"></div><span>' + (i === 11 ? 'Now' : i % 2 ? '' : short(w.s).split(' ')[0]) + '</span></div>').join('') + '</div><p class="dim" style="font-size:13px">Most: ' + mx.toFixed(1) + ' km. This week: ' + wks[11].km.toFixed(1) + ' km.</p></div>';
    el.innerHTML = h;
    $$('#fxR button').forEach(b => { b.onclick = () => { P.range = +b.dataset.d; paint(); }; });
    hover(L.series, P.range);
  }
  function zoneBars(title, names, secs) {
    const tot = secs.reduce((a, b) => a + b, 0) || 1, mx = Math.max(...secs, 1);
    return '<p class="dim" style="margin:10px 0 4px">' + title + '</p>' + secs.map((s, i) => '<div class="zb"><span class="zn">' + (i + 1) + ' ' + U.esc(names[i]) + '</span><span class="zt"><i style="width:' + Math.round(s / mx * 100) + '%"></i></span><span class="zv">' + Math.round(s / 60) + ' min · ' + Math.round(s / tot * 100) + '%</span></div>').join('');
  }
  /* fitness and fatigue: one axis (both are load per day), fatigue dashed so it never relies on colour */
  const CW = 320, CH = 140, PAD = 4;
  function chartData(series, days) { const s = series.slice(-days); return s; }
  function chart(series, days) {
    const s = chartData(series, days); if (s.length < 2) return '<p class="dim">Ride for a few days to see the chart.</p>';
    const mx = Math.max(10, ...s.map(x => Math.max(x.ctl, x.atl))) * 1.1, X = i => PAD + i / (s.length - 1) * (CW - 2 * PAD), Y = v => CH - PAD - v / mx * (CH - 2 * PAD);
    const path = k => s.map((x, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(x[k]).toFixed(1)).join('');
    const grid = [0.25, 0.5, 0.75].map(f => '<line x1="0" x2="' + CW + '" y1="' + Y(mx * f / 1.1).toFixed(1) + '" y2="' + Y(mx * f / 1.1).toFixed(1) + '" class="fxg"/>').join('');
    return '<svg class="fxc" id="fxC" viewBox="0 0 ' + CW + ' ' + CH + '" preserveAspectRatio="none" role="img" aria-label="Fitness and fatigue over the last ' + days + ' days">' + grid + '<path d="' + path('atl') + '" class="fxl l2" vector-effect="non-scaling-stroke"/><path d="' + path('ctl') + '" class="fxl l1" vector-effect="non-scaling-stroke"/><line id="fxX" class="fxx" x1="0" x2="0" y1="0" y2="' + CH + '" vector-effect="non-scaling-stroke" style="display:none"/></svg><div class="fxax"><span>' + short(dayMs(s[0].d)) + '</span><span>Today</span></div>';
  }
  const dayMs = d => { const t = d * G().DAY; return t + new Date(t).getTimezoneOffset() * 60000; };
  /* touch or point at the chart to read a day */
  function hover(series, days) {
    const svg = $('#fxC'), tip = $('#fxTip'); if (!svg) return; const s = chartData(series, days);
    const show = e => { const b = svg.getBoundingClientRect(), x = ((e.touches ? e.touches[0].clientX : e.clientX) - b.left) / b.width; const i = Math.max(0, Math.min(s.length - 1, Math.round((x * CW - PAD) / (CW - 2 * PAD) * (s.length - 1)))), d = s[i];
      const ln = $('#fxX'); const px = PAD + i / (s.length - 1) * (CW - 2 * PAD); ln.setAttribute('x1', px); ln.setAttribute('x2', px); ln.style.display = '';
      tip.textContent = short(dayMs(d.d)) + ': fitness ' + Math.round(d.ctl) + ', fatigue ' + Math.round(d.atl) + (d.tss ? ', ride load ' + Math.round(d.tss) : ''); };
    svg.addEventListener('pointermove', show); svg.addEventListener('pointerdown', show); svg.addEventListener('touchmove', show, { passive: true });
    svg.addEventListener('pointerleave', e => { if (e.pointerType !== 'mouse') return; $('#fxX').style.display = 'none'; tip.textContent = ''; });
  }

  /* ---------- Trophies ---------- */
  function trophies(el, rides) {
    const list = G().achieve(rides), got = list.filter(a => a.tier).length;
    const xp = CP.segs.xp(rides), lv = CP.segs.level(xp);
    el.innerHTML = '<div class="card xpc"><div class="xph"><span class="lvl" aria-hidden="true">' + lv.level + '</span><div class="l"><b>Level ' + lv.level + '</b><small class="dim">' + U.int(xp) + ' XP · ' + U.int(lv.to - xp) + ' more to level ' + (lv.level + 1) + '</small></div></div>' + pbar((xp - lv.from) / (lv.to - lv.from)) + '<p class="dim" style="font-size:13px;margin:6px 0 0">XP: 10 a ride, 1 a km, 1 per 10 m climbed, 20 a workout, 50 an FTP test.</p></div>' +
      '<div class="card"><h2>Trophies</h2><p>' + got + ' of ' + list.length + ' earned. Each has six levels: ' + G().TIERS.join(', ') + '.</p></div><div class="trg">' +
      list.map(a => '<button class="tro t' + a.tier + '" data-a="' + a.id + '"><span class="ti" aria-hidden="true">' + a.icon + '</span><b>' + U.esc(a.name) + '</b>' + (a.tierName ? '<small>' + a.tierName + '</small>' : '<small class="lk">🔒 ' + U.esc(a.how) + '</small>') + pbar(a.pct) + '<small class="tv">' + (a.next == null ? 'Top level!' : fmtU(a.v, a.u, a.d) + ' / ' + fmtU(a.next, a.u, a.d)) + '</small></button>').join('') + '</div>' + CP.badges.html(rides);
    CP.badges.bind(el, rides);
    $$('.tro', el).forEach(b => { b.onclick = () => { const a = list.find(x => x.id === b.dataset.a), def = G().ACH.find(x => x.id === a.id);
      A().sheet('<h3>' + a.icon + ' ' + U.esc(a.name) + '</h3><p class="dim">' + U.esc(a.how) + ': ' + fmtU(a.v, a.u, a.d) + '</p><div class="list">' + def.tiers.map((v, i) => '<div class="item"><span class="l"><b>' + G().TIERS[i] + '</b></span><span class="r">' + fmtU(v, a.u, a.d) + (a.tier > i ? ' ✓' : '') + '</span></div>').join('') + '</div><p></p><button class="btn pri" id="toOk">Done</button>');
      $('#toOk').onclick = A().closeSheet; }; });
  }
  /* after a ride is saved: any trophy that went up a level gets a cheer (then it is marked as seen) */
  function afterRide(ride) {
    const r = CP.riders.get(ride.who || 'me'); if (!r) return Promise.resolve([]);
    return CP.riders.rides(r.id).then(rides => {
      const f = G().fresh(G().achieve(rides), r.seen), b = CP.badges.fresh(r, rides); r.seen = f.seen; A().save();
      if (!f.up.length && !b) return [];
      A().sheet('<h3>' + (b && b.level ? 'Level up!' : b && !f.up.length ? (b.badges.length > 1 ? 'New badges!' : 'New badge!') : 'New trophy!') + '</h3><div class="list">' + (b ? CP.badges.cheerHtml(b) : '') + f.up.map(a => '<div class="item"><span class="ti big" aria-hidden="true">' + a.icon + '</span><span class="l"><b>' + U.esc(a.name) + ': ' + a.tierName + '</b><small>' + U.esc(a.how) + ': ' + fmtU(a.v, a.u, a.d) + '</small></span></div>').join('') + '</div><p></p><button class="btn pri" id="ntOk">Great</button>');
      $('#ntOk').onclick = A().closeSheet;
      return f.up;
    }).catch(() => []);
  }
  CP.progress = { html, mount, paint, afterRide, state: P };
})(typeof window !== 'undefined' ? window : globalThis);
