/* CrankPulse goals, fitness and trophies: weekly goals, a big goal with a week-by-week plan, tiered trophies and weekly
   challenges. Pure logic (rides in, numbers out), testable without a screen. A "ride" here is the small summary kept in lists. */
(function (root) {
  const CP = root.CP = root.CP || {};
  const DAY = 86400000;
  const T = () => CP.train;
  const addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };
  const dayNo = t => Math.floor((t - new Date(t).getTimezoneOffset() * 60000) / DAY);
  /* weeks start on Monday, local time */
  function weekStart(t) { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d.getTime(); }
  const load = r => T().rideLoad(r);
  function tally(rides) { return rides.reduce((a, r) => { a.n++; a.dist += r.dist || 0; a.time += r.timer || 0; a.asc += r.asc || 0; a.load += load(r); a.long = Math.max(a.long, r.dist || 0); return a; }, { n: 0, dist: 0, time: 0, asc: 0, load: 0, long: 0 }); }
  function weekOf(rides, t) { const s = weekStart(t), e = addDays(s, 7); return tally(rides.filter(r => r.startT >= s && r.startT < e)); }

  /* ---------- weekly goals: distance, time, rides ---------- */
  const WEEKLY = [['km', 'Distance', 'km'], ['h', 'Time', 'h'], ['n', 'Rides', '']];
  function weekly(rides, goals, now) {
    const w = weekOf(rides, now), have = { km: w.dist / 1000, h: w.time / 3600000, n: w.n };
    return WEEKLY.filter(g => goals && goals[g[0]] > 0).map(g => ({ k: g[0], name: g[1], unit: g[2], have: have[g[0]], want: goals[g[0]], pct: Math.min(1, have[g[0]] / goals[g[0]]) }));
  }

  /* ---------- the big goal ---------- */
  /* kinds: an event (a distance on a date), an FTP in watts, or watts per kilo, each by a date */
  const KINDS = { event: 'Ride an event', ftp: 'Raise my FTP', wkg: 'Reach a W/kg' };
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  /* fitness (CTL) that gets most riders round an event of this length comfortably */
  const eventCtl = km => Math.round(clamp(20 + km * 0.35, 30, 95));
  /* a sensible FTP gain: about 1% a week of structured training, at most 15% in one block */
  const ftpGain = weeks => clamp(weeks * 0.01, 0, 0.15);
  function weeksTo(goal, now) { return Math.max(1, Math.round((weekStart(goal.date) - weekStart(now)) / (7 * DAY)) + 1); }
  function targetCtl(goal, ctx) {
    const n = weeksTo(goal, ctx.now), c = ctx.ctl || 0;
    if (goal.kind === 'event') return Math.max(eventCtl(goal.km || 0), Math.round(c));
    return Math.round(clamp(Math.max(c + Math.min(n * 3, 30), 40), 0, 100));
  }
  /* a week-by-week plan to the date: build weeks raise fitness a few points each, every 4th week is easier,
     then a lighter week before the day and an easy week of the event (or the FTP test) itself */
  function plan(goal, ctx) {
    const now = ctx.now, n = weeksTo(goal, now), target = targetCtl(goal, ctx), out = [];
    const types = []; for (let i = 0; i < n; i++) types.push(i === n - 1 ? 'goal' : i === n - 2 && n > 2 ? 'taper' : (i + 1) % 4 === 0 ? 'easy' : 'build');
    const K = 1 - Math.pow(41 / 42, 7);
    /* the week-by-week numbers for a given rise per build week */
    const run = rise => {
      let ctl = ctx.ctl || 0; const w = [];
      for (let i = 0; i < n; i++) {
        const ty = types[i]; let tss;
        if (ty === 'build') tss = 7 * (ctl + rise / K); else if (ty === 'easy') tss = 7 * ctl * 0.7; else if (ty === 'taper') tss = 7 * ctl * 0.6; else tss = 7 * ctl * 0.45;
        tss = Math.max(ty === 'build' ? 150 : 90, Math.round(tss / 10) * 10);
        ctl += (tss / 7 - ctl) * K;
        w.push({ i, start: addDays(weekStart(now), 7 * i), type: ty, tss, hours: Math.round(tss / 55 * 2) / 2, ctl: Math.round(ctl) });
      }
      return w;
    };
    /* the smallest rise (at most 5 points a week, which is safe) that has the fitness there going into the goal week */
    const into = w => w[Math.max(0, w.length - 2)].ctl;
    let lo = 0, hi = 5;
    if (into(run(hi)) < target) lo = hi; else for (let k = 0; k < 18; k++) { const m = (lo + hi) / 2; if (into(run(m)) >= target) hi = m; else lo = m; }
    out.push(...run(lo === 5 ? 5 : hi));
    return { weeks: out, target, now: out.find(w => now >= w.start && now < addDays(w.start, 7)) || out[0] };
  }
  /* ---------- the sessions for a week of the big-goal plan: key workouts, a long ride and easy rides, ticked from real rides.
     When last week's key sessions were missed, this week drops back a step (easier key workout) instead of piling them on;
     the week's load is already planned from the fitness you have now. */
  const KEY = { event: ['sweetspot', 'tempo', 'threshold'], ftp: ['threshold', 'vo2', 'sweetspot'], wkg: ['threshold', 'vo2', 'sweetspot'] };
  const EASIER = { threshold: 'sweetspot', vo2: 'tempo', sweetspot: 'tempo', tempo: 'endurance' };
  const WNAME = id => { const w = CP.train && CP.train.LIB.find(x => x.id === id); return w ? w.name : id; };
  function longKm(goal, weeks, w, rides, now) {
    const builds = weeks.filter(x => x.type === 'build' || x.type === 'easy'), k = Math.max(0, builds.indexOf(w)), n = Math.max(1, builds.length - 1);
    const past = rides.filter(r => r.startT > w.start - 42 * DAY && r.startT < w.start).reduce((a, r) => Math.max(a, km(r)), 0), start = Math.max(10, Math.min(past || 20, goal.km * 0.5)), top = Math.max(start, goal.km * 0.8);
    let v = start + (top - start) * Math.min(1, k / n); if (w.type === 'easy') v *= 0.7; if (w.type === 'taper') v = Math.min(v, goal.km * 0.4);
    return Math.max(5, Math.round(v / 5) * 5);
  }
  function sessions(goal, p, rides, now, prevP, loose) {
    const w = p.now, kind = goal.kind === 'event' ? 'event' : goal.kind, keys = KEY[kind] || KEY.event, out = [];
    const L = rides.filter(r => r.startT >= w.start && r.startT < addDays(w.start, 7)).map(r => (r.workoutPart ? Object.assign({}, r, { workout: null, workoutTest: null }) : r));   // a workout stopped early is just a ride
    /* last week, as the plan was then (only when the goal was set before last week ended) */
    /* looking back, any workout counts as a key workout done (that week may have been stepped back itself) */
    const missed = prevP ? sessions(goal, prevP, rides, prevP.now.start, null, true).list.filter(s => s.key && !s.done).length : 0;
    const back = missed >= 1 && w.type === 'build';
    const hrs = Math.max(1, w.hours);
    if (w.type === 'build') {
      const a = keys[w.i % 2 ? 1 : 0], b = keys[2];
      out.push({ id: 'k1', key: true, wk: back ? EASIER[a] || a : a }); if (hrs >= 4) out.push({ id: 'k2', key: true, wk: back ? EASIER[b] || b : b });
    } else if (w.type === 'easy') out.push({ id: 'k1', key: true, wk: 'endurance' });
    else if (w.type === 'taper') out.push({ id: 'k1', key: true, wk: kind === 'event' ? 'tempo' : 'vo2' });
    else out.push({ id: 'k1', key: true, wk: kind === 'event' ? 'sprints' : goal.kind === 'event' ? 'sprints' : 'ramp' });
    if (w.type !== 'goal') {
      if (kind === 'event') out.push({ id: 'lr', key: true, long: longKm(goal, p.weeks, w, rides, now) });
      else out.push({ id: 'lr', key: false, longH: Math.min(3, Math.max(1.5, Math.round(hrs * 0.35 * 2) / 2)) });
      out.push({ id: 'ez', key: false, easy: true });
    } else if (kind === 'event') out.push({ id: 'ev', key: true, event: true });
    /* tick from the week's rides: each ride counts for one session */
    const used = new Set();
    const take = f => { const r = L.find(x => !used.has(x.id) && f(x)); if (r) used.add(r.id); return r || null; };
    out.forEach(s => {
      let r = null;
      if (s.wk) r = take(x => x.workout === WNAME(s.wk) || (s.wk === 'ramp' && x.workoutTest)) || take(x => !!EASIER[s.wk] && x.workout === WNAME(EASIER[s.wk])) || (loose ? take(x => !!(x.workout || x.workoutTest)) : null);   // the easier one counts too
      else if (s.long) r = take(x => km(x) >= s.long * 0.9);
      else if (s.longH) r = take(x => (x.timer || 0) >= s.longH * 3600000 * 0.9);
      else if (s.event) r = take(x => km(x) >= goal.km * 0.8);
      s.done = !!r; s.ride = r ? r.id : null;
    });
    out.filter(s => s.easy).forEach(s => { const r = take(x => (x.timer || 0) >= 20 * 60000); s.done = !!r; s.ride = r ? r.id : null; });
    out.forEach(s => {
      s.name = s.wk ? WNAME(s.wk) : s.long ? 'Long ride: ' + s.long + ' km' : s.longH ? 'Long ride: ' + s.longH + ' hours, steady' : s.event ? 'Event day: ' + (goal.name || 'your event') : 'An easy ride, any length';
      s.why = s.wk ? (s.wk === 'endurance' ? 'Easier week: steady riding only' : s.wk === 'sprints' ? 'A short one to wake the legs up' : s.wk === 'ramp' ? 'See how far you have come' : 'The key workout this week') : s.long ? 'Builds up to the event distance' : s.longH ? 'Builds your base' : s.event ? 'Enjoy it!' : 'Rest is training too';
    });
    return { list: out, missed, back, done: out.filter(s => s.done).length };
  }
  /* how it is going: fitness the plan reaches, and the result it points to */
  function outlook(goal, ctx) {
    const p = plan(goal, ctx), n = p.weeks.length, end = p.weeks[Math.max(0, n - 2)], r = { plan: p, weeks: n, target: p.target, reach: end.ctl };   // fitness going into the goal week
    if (goal.kind === 'event') {
      r.ready = end.ctl >= p.target * 0.9;
      const sp = ctx.speed || 0;     // average moving speed of recent longer rides, m/s
      if (sp > 0 && goal.km) r.time = goal.km * 1000 / (sp * (goal.km > 100 ? 0.93 : 0.97)) * 1000;
      r.status = r.ready ? 'on' : end.ctl >= p.target * 0.75 ? 'tight' : 'stretch';
    } else {
      const ftp = ctx.ftp || 0, pred = Math.round(ftp * (1 + ftpGain(n - 1)));
      r.ftp = pred; r.wkg = ctx.kg ? Math.round(pred / ctx.kg * 100) / 100 : null;
      const want = goal.kind === 'ftp' ? goal.w : goal.wkg * (ctx.kg || 0), have = pred;
      r.need = want; r.status = have >= want ? 'on' : have >= want * 0.96 ? 'tight' : 'stretch';
    }
    return r;
  }
  /* "how to get there": a few short, plain tips for this goal and how the rider is doing right now */
  function advice(goal, ctx) {
    const o = outlook(goal, ctx), out = [], wk = o.plan.now, have = ctx.week || { load: 0, long: 0 };
    if (!ctx.ftpAt) out.push('Do the Ramp test first, so every workout and the plan fit you.');
    if ((ctx.tsb || 0) < -25) out.push('You are very tired right now. Take two easy days before the next hard one.');
    if (wk.type === 'easy') out.push('This is an easier week. Ride less and easier so your body can catch up and get stronger.');
    if (wk.type === 'taper') out.push('Lighter week before the big day: keep a few short, sharp efforts and rest more.');
    if (wk.type === 'goal') out.push(goal.kind === 'event' ? 'It is event week! Ride short and easy, sleep well and check your bike.' : 'Test week: rest for two days, then do the Ramp test.');
    if (goal.kind === 'event') {
      const longKm = Math.round((goal.km || 0) * 0.75 / 5) * 5;
      if (wk.type === 'build') out.push('Do one long ride a week. Build it up to about ' + longKm + ' km by two weeks before the event.');
      if ((goal.km || 0) >= 60) out.push('Practise eating on long rides: something every 30 to 45 minutes, and drink before you are thirsty.');
      if (o.status !== 'on') out.push(o.status === 'tight' ? 'You are close. Stick to the weekly load and you should be ready.' : 'This is a stretch for the time left. Ride the event at an easy, steady pace, or pick a later date.');
    } else {
      if (wk.type === 'build') out.push('Two hard workouts a week (Sweet spot, Threshold or VO2 max), and keep the other rides easy.');
      if (goal.kind === 'wkg') out.push('W/kg goes up when your power does. Work on the power and the number follows.');
      if (o.status === 'stretch') out.push('That target is a big jump for the time left. Most riders gain about 1% a week. A later date makes it realistic.');
    }
    if (wk.type === 'build' && have.load < wk.tss * 0.5 && ctx.dayOfWeek >= 4) out.push('You are behind this week. A longer ride at the weekend gets you back on plan.');
    return out.slice(0, 4);
  }
  /* average moving speed of rides of an hour or more in the last 60 days, for the event time guess */
  function recentSpeed(rides, now) { const a = rides.filter(r => !r.indoor && r.timer >= 3600000 && now - r.startT < 60 * DAY && r.avgSpd > 0); if (!a.length) return 0; let d = 0, t = 0; a.forEach(r => { d += r.dist; t += r.timer; }); return t ? d / (t / 1000) : 0; }

  /* ---------- fitness ---------- */
  function form(tsb) { return tsb > 5 ? 'Fresh' : tsb > -10 ? 'Balanced' : tsb > -30 ? 'Building' : 'Overreaching'; }
  /* best power for each length (5 s, 1, 5, 20 min) over the rides given */
  function curve(rides) { const b = {}; rides.forEach(r => { const x = r.sum && r.sum.best; if (x) for (const k of Object.keys(x)) if (x[k] > (b[k] || 0)) b[k] = x[k]; }); return b; }
  /* seconds in each power zone and heart-rate zone of one ride (power every second, heart rate every second) */
  function zoneSecs(pws, hrs, ftp, maxHr) {
    const pz = [0, 0, 0, 0, 0, 0, 0], hz = [0, 0, 0, 0, 0];
    if (pws && pws.length && ftp) pws.forEach(w => { if (w > 0) pz[Math.floor(T().pZone(w, ftp)) - 1]++; });
    if (hrs && hrs.length && maxHr) hrs.forEach(h => { if (h > 0) hz[Math.floor(T().hZone(h, maxHr)) - 1]++; });
    return { pz: pz.some(Boolean) ? pz : null, hz: hz.some(Boolean) ? hz : null };
  }
  function zonesOver(rides) { const pz = [0, 0, 0, 0, 0, 0, 0], hz = [0, 0, 0, 0, 0]; let p = false, h = false; rides.forEach(r => { const s = r.sum || {}; if (s.pz) { p = true; s.pz.forEach((v, i) => { pz[i] += v; }); } if (s.hz) { h = true; s.hz.forEach((v, i) => { hz[i] += v; }); } }); return { pz: p ? pz : null, hz: h ? hz : null }; }

  /* ---------- trophies ---------- */
  const TIERS = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Legend'];
  const km = r => (r.dist || 0) / 1000;
  function streakDays(L) { const d = [...new Set(L.map(r => dayNo(r.startT)))].sort((a, b) => a - b); let best = 0, run = 0; d.forEach((x, i) => { run = i && x === d[i - 1] + 1 ? run + 1 : 1; best = Math.max(best, run); }); return best; }
  function weekRuns(L, min) { const c = {}; L.forEach(r => { const w = Math.round(weekStart(r.startT) / DAY); c[w] = (c[w] || 0) + 1; }); const ws = Object.keys(c).map(Number).filter(w => c[w] >= min).sort((a, b) => a - b); let best = 0, run = 0; ws.forEach((x, i) => { run = i && x - ws[i - 1] <= 7.1 ? run + 1 : 1; best = Math.max(best, run); }); return best; }
  function bigWeek(L) { const c = {}; L.forEach(r => { const w = weekStart(r.startT); c[w] = (c[w] || 0) + km(r); }); return Math.max(0, ...Object.values(c)); }
  const best20wkg = L => Math.max(0, ...L.map(r => (r.sum && r.sum.best && r.sum.best[1200] && r.weightKg ? r.sum.best[1200] / r.weightKg : 0)));
  const hour = t => new Date(t).getHours();
  /* each trophy: what it counts, the six tier targets, and how to show the number */
  const ACH = [
    { id: 'dist', name: 'Distance', how: 'Total distance ridden', icon: '🛣️', tiers: [100, 500, 2000, 5000, 10000, 25000], u: 'km', v: L => L.reduce((a, r) => a + km(r), 0) },
    { id: 'long', name: 'Long ride', how: 'Your longest single ride', icon: '🏁', tiers: [25, 50, 100, 160, 200, 300], u: 'km', v: L => Math.max(0, ...L.map(km)) },
    { id: 'rides', name: 'Rides', how: 'Rides finished', icon: '🚲', tiers: [5, 25, 50, 100, 250, 500], u: '', v: L => L.length },
    { id: 'climb', name: 'Climber', how: 'Total climbing', icon: '⛰️', tiers: [1000, 5000, 20000, 50000, 100000, 250000], u: 'm', v: L => L.reduce((a, r) => a + (r.asc || 0), 0) },
    { id: 'streak', name: 'Day streak', how: 'Days in a row with a ride', icon: '🔥', tiers: [3, 5, 7, 14, 21, 30], u: 'days', v: streakDays },
    { id: 'steady', name: 'Steady', how: 'Weeks in a row with 3 or more rides', icon: '📅', tiers: [2, 4, 8, 12, 26, 52], u: 'weeks', v: L => weekRuns(L, 3) },
    { id: 'week', name: 'Big week', how: 'Most distance in one week', icon: '📈', tiers: [50, 100, 200, 300, 500, 800], u: 'km', v: bigWeek },
    { id: 'wkg', name: 'Power', how: 'Best 20-minute power for your weight', icon: '⚡', tiers: [2, 2.5, 3, 3.5, 4, 4.5], u: 'W/kg', d: 1, v: best20wkg },
    { id: 'work', name: 'Workouts', how: 'Workouts finished', icon: '🎯', tiers: [1, 5, 10, 25, 50, 100], u: '', v: L => L.filter(r => r.workout && !r.workoutPart).length },
    { id: 'tests', name: 'Tested', how: 'FTP tests done', icon: '🧪', tiers: [1, 3, 6, 10, 15, 20], u: '', v: L => L.filter(r => r.workoutTest && !r.workoutPart).length },
    { id: 'indoor', name: 'Trainer', how: 'Hours on the indoor trainer', icon: '🏠', tiers: [1, 5, 10, 25, 50, 100], u: 'h', v: L => L.filter(r => r.indoor).reduce((a, r) => a + (r.timer || 0), 0) / 3600000 },
    { id: 'dawn', name: 'Early bird', how: 'Rides started before 7 am', icon: '🌅', tiers: [1, 5, 10, 25, 50, 100], u: '', v: L => L.filter(r => hour(r.startT) < 7 && hour(r.startT) >= 3).length }
  ];
  function achieve(L) {
    return ACH.map(a => {
      const v = a.v(L) || 0; let tier = 0; while (tier < 6 && v >= a.tiers[tier]) tier++;
      const prev = tier ? a.tiers[tier - 1] : 0, next = tier < 6 ? a.tiers[tier] : null;
      return { id: a.id, name: a.name, how: a.how, icon: a.icon, u: a.u, d: a.d || 0, v, tier, tierName: tier ? TIERS[tier - 1] : null, next, nextName: next == null ? null : TIERS[tier], pct: next == null ? 1 : clamp((v - prev) / (next - prev), 0, 1) };
    });
  }
  /* trophies that went up a tier since the last look: returns them and the new "seen" record */
  function fresh(list, seen) { const s = Object.assign({}, seen || {}), up = []; list.forEach(a => { if (a.tier > (s[a.id] || 0)) { up.push(a); s[a.id] = a.tier; } }); return { up, seen: s }; }

  /* ---------- weekly challenges, set from the last 4 weeks so they are a small step up ---------- */
  const r5 = x => Math.max(5, Math.round(x / 5) * 5);
  function challenges(L, now, every, lvl) {
    const f = x => x * (lvl > 0 ? lvl : 1);   // how big a first challenge is: 1 for most riders, smaller for kids and new riders
    const ws = weekStart(now), past = [1, 2, 3, 4].map(i => weekOf(L, addDays(ws, -7 * i))), avg = k => past.reduce((a, w) => a + w[k], 0) / 4;
    const cur = weekOf(L, now), wn = Math.round(ws / (7 * DAY));
    const all = [
      { id: 'cdist', name: 'Ride ' + r5(Math.max(f(20), avg('dist') / 1000 * 1.1)) + ' km this week', want: r5(Math.max(f(20), avg('dist') / 1000 * 1.1)), have: cur.dist / 1000, u: 'km' },
      { id: 'cn', name: 'Ride ' + Math.max(2, Math.round(avg('n')) + 1) + ' times this week', want: Math.max(2, Math.round(avg('n')) + 1), have: cur.n, u: '' },
      { id: 'clong', name: 'One ride of ' + r5(Math.max(f(20), Math.max(...past.map(w => w.long)) / 1000 * 1.1)) + ' km', want: r5(Math.max(f(20), Math.max(...past.map(w => w.long)) / 1000 * 1.1)), have: cur.long / 1000, u: 'km' },
      { id: 'cclimb', name: 'Climb ' + Math.max(Math.round(f(200) / 50) * 50, Math.round(avg('asc') * 1.1 / 50) * 50) + ' m this week', want: Math.max(Math.round(f(200) / 50) * 50, Math.round(avg('asc') * 1.1 / 50) * 50), have: cur.asc, u: 'm' },
      { id: 'ctime', name: (h => 'Ride ' + h + (h === 1 ? ' hour' : ' hours') + ' this week')(Math.max(Math.max(0.5, Math.round(f(1) * 2) / 2), Math.round(avg('time') / 3600000 * 1.1 * 2) / 2)), want: Math.max(Math.max(0.5, Math.round(f(1) * 2) / 2), Math.round(avg('time') / 3600000 * 1.1 * 2) / 2), have: cur.time / 3600000, u: 'h' }
    ];
    /* three a week, a different mix each week */
    const pick = every ? all : [0, 1, 2, 3, 4].map(i => all[(i + wn) % 5]).slice(0, 3);
    return pick.map(c => Object.assign(c, { pct: clamp(c.have / c.want, 0, 1), done: c.have >= c.want }));
  }

  CP.goals = { DAY, weekStart, addDays, tally, weekOf, WEEKLY, weekly, KINDS, eventCtl, ftpGain, weeksTo, targetCtl, plan, sessions, outlook, advice, recentSpeed, form, curve, zoneSecs, zonesOver, TIERS, ACH, achieve, fresh, challenges, streakDays, weekRuns };
})(typeof window !== 'undefined' ? window : globalThis);
