/* CrankPulse training: power and heart-rate zones, the workout library, the workout player, FTP tests,
   training load (fitness, fatigue, form) and the suggested workout of the day. Pure logic, testable without a screen. */
(function (root) {
  const CP = root.CP = root.CP || {};

  /* ---------- zones ---------- */
  const PZ = [[0, 55, 'Recovery'], [56, 75, 'Endurance'], [76, 90, 'Tempo'], [91, 105, 'Threshold'], [106, 120, 'VO2 max'], [121, 150, 'Anaerobic'], [151, 999, 'Sprint']];
  const HZ = [[0, 60, 'Warm-up'], [60, 70, 'Easy'], [70, 80, 'Aerobic'], [80, 90, 'Threshold'], [90, 999, 'Maximum']];
  /* zone number (1-based, with a decimal for where in the zone: 3.4) */
  function pZone(w, ftp) { if (w == null || !ftp) return null; const pc = w / ftp * 100; for (let i = 0; i < PZ.length; i++) { const lo = i ? PZ[i - 1][1] + 0.5 : 0, hi = i < PZ.length - 1 ? PZ[i][1] + 0.5 : 200; if (pc < hi || i === PZ.length - 1) return Math.min(7.9, i + 1 + Math.max(0, Math.min(0.9, (pc - lo) / (hi - lo)))); } return 7; }
  function hZone(h, max) { if (h == null || !max) return null; const pc = h / max * 100; if (pc < 50) return 1; for (let i = 0; i < HZ.length; i++) { const lo = i ? HZ[i][0] : 50, hi = i < HZ.length - 1 ? HZ[i][1] : 100; if (pc < hi || i === HZ.length - 1) return Math.min(5.9, i + 1 + Math.max(0, Math.min(0.9, (pc - lo) / (hi - lo)))); } return 5; }
  const powerZones = ftp => PZ.map((z, i) => ({ n: i + 1, name: z[2], lo: i ? Math.round(ftp * z[0] / 100) : 0, hi: i < PZ.length - 1 ? Math.round(ftp * z[1] / 100) : null }));
  const hrZones = max => HZ.map((z, i) => ({ n: i + 1, name: z[2], lo: Math.round(max * (i ? z[0] : 50) / 100), hi: i < HZ.length - 1 ? Math.round(max * z[1] / 100) : max }));

  /* ---------- workouts ----------
     a step: { name, dur (seconds), kind warm|work|rest|cool, lo, hi (percent of FTP; a ramp goes lo to hi), ramp, free (no target: ride by feel), cad (target cadence) }
     a block { rep: n, steps: [...] } repeats its steps. */
  const st = (name, min, kind, lo, hi, x) => Object.assign({ name, dur: Math.round(min * 60), kind, lo, hi: hi == null ? lo : hi }, x || {});
  const ramp = [st('Warm up', 5, 'warm', 45)];
  for (let i = 0; i < 25; i++) ramp.push(st('Ramp step ' + (i + 1), 1, 'work', 50 + i * 6));
  const LIB = [
    { id: 'ramp', name: 'Ramp FTP test', test: 'ramp', desc: 'About 20 minutes. The power goes up every minute until you cannot keep going. Your FTP is 75% of your best minute.', steps: ramp.concat([st('Cool down', 5, 'cool', 40)]) },
    { id: 'ftp20', name: '20-minute FTP test', test: 'ftp20', desc: 'About 1 hour. Ride 20 minutes as hard as you can hold. Your FTP is 95% of that average.', steps: [st('Warm up', 10, 'warm', 50, 65, { ramp: true }), st('Wake-up effort', 5, 'work', 105), st('Easy', 5, 'rest', 50), st('20-minute test', 20, 'work', 100, 100, { free: true, test: true }), st('Cool down', 10, 'cool', 45)] },
    { id: 'recovery', name: 'Recovery spin', desc: '30 minutes very easy. Helps your legs recover.', steps: [st('Easy spin', 30, 'rest', 50, 50, { cad: 90 })] },
    { id: 'endurance', name: 'Endurance', desc: '60 minutes steady. Builds your base.', steps: [st('Warm up', 10, 'warm', 50, 65, { ramp: true }), st('Steady', 45, 'work', 68), st('Cool down', 5, 'cool', 50)] },
    { id: 'tempo', name: 'Tempo 3 x 10', desc: '55 minutes. Three 10-minute tempo blocks.', steps: [st('Warm up', 10, 'warm', 50, 70, { ramp: true }), { rep: 3, steps: [st('Tempo', 10, 'work', 83), st('Easy', 3, 'rest', 55)] }, st('Cool down', 6, 'cool', 50)] },
    { id: 'sweetspot', name: 'Sweet spot 3 x 12', desc: '65 minutes. Hard but steady; big gains for the time.', steps: [st('Warm up', 10, 'warm', 50, 70, { ramp: true }), { rep: 3, steps: [st('Sweet spot', 12, 'work', 90), st('Easy', 4, 'rest', 55)] }, st('Cool down', 7, 'cool', 50)] },
    { id: 'threshold', name: 'Threshold 2 x 20', desc: '70 minutes at your limit for an hour.', steps: [st('Warm up', 12, 'warm', 50, 75, { ramp: true }), { rep: 2, steps: [st('Threshold', 20, 'work', 97), st('Easy', 5, 'rest', 55)] }, st('Cool down', 8, 'cool', 50)] },
    { id: 'vo2', name: 'VO2 max 5 x 3', desc: '50 minutes. Short, very hard efforts.', steps: [st('Warm up', 12, 'warm', 50, 75, { ramp: true }), { rep: 5, steps: [st('Hard', 3, 'work', 118, 118, { cad: 100 }), st('Easy', 3, 'rest', 50)] }, st('Cool down', 8, 'cool', 50)] },
    { id: 'sprints', name: 'Sprints 8 x 20 s', desc: '40 minutes. Fast legs and power.', steps: [st('Warm up', 12, 'warm', 50, 70, { ramp: true }), { rep: 8, steps: [st('Sprint', 1 / 3, 'work', 180, 180, { free: true }), st('Easy', 2, 'rest', 50)] }, st('Cool down', 9, 'cool', 50)] }
  ];
  const flat = steps => { const out = []; for (const s of steps) { if (s.rep) { for (let i = 0; i < s.rep; i++) flat(s.steps).forEach(x => out.push(Object.assign({}, x, { round: i + 1, rounds: s.rep }))); } else out.push(Object.assign({}, s)); } return out; };
  const total = w => flat(w.steps).reduce((a, s) => a + s.dur, 0);
  /* a rough training stress for a planned workout: sum of (intensity^2 x hours x 100) */
  const plannedTss = w => Math.round(flat(w.steps).reduce((a, s) => { const f = s.free && !s.test ? 0.7 : ((s.lo + s.hi) / 2) / 100; return a + f * f * s.dur / 3600 * 100; }, 0));

  /* ---------- the workout player: given seconds of ride time, where you are ---------- */
  function Player(w, ftp) { this.w = w; this.steps = flat(w.steps); this.ftp = ftp; this.skip = 0; this.ends = []; let t = 0; for (const s of this.steps) { t += s.dur; this.ends.push(t); } this.total = t; this.cut = null; this.done = false; }
  Player.prototype.at = function (sec) {
    sec = Math.max(0, sec + this.skip);
    let i = this.ends.findIndex(e => sec < e); if (i < 0 || this.done) { return { done: true, i: this.steps.length, total: this.total, elapsed: Math.min(sec, this.total) }; }
    const s = this.steps[i], start = this.ends[i] - s.dur, into = sec - start, left = s.dur - into, f = s.dur ? into / s.dur : 0;
    const pct = s.ramp ? s.lo + (s.hi - s.lo) * f : (s.lo + s.hi) / 2, w = n => Math.round(this.ftp * n / 100);
    const nx = this.steps[i + 1] || null;
    return { done: false, i, n: this.steps.length, step: s, into, left, total: this.total, elapsed: sec, remaining: this.total - sec, pct, watts: s.free ? null : w(pct), lo: s.free ? null : w(s.ramp ? pct - 2 : s.lo - 2.5), hi: s.free ? null : w(s.ramp ? pct + 2 : s.hi + 2.5), next: nx, nextWatts: nx && !nx.free ? w(nx.ramp ? nx.lo : (nx.lo + nx.hi) / 2) : null };
  };
  /* jump to the start of the next step */
  Player.prototype.next = function (sec) { const a = this.at(sec); if (a.done) return; this.skip += a.left; };
  /* a ramp test ends when you stop: skip to the cool-down */
  Player.prototype.endTest = function (sec) { const a = this.at(sec); if (a.done) return; const c = this.steps.findIndex((s, k) => k > a.i && s.kind === 'cool'); if (c < 0) { this.done = true; return; } this.skip += (this.ends[c] - this.steps[c].dur) - (sec + this.skip); };

  /* did this ride finish its workout? Most of it ridden (80%); a test counts when there is power to read a result from */
  function finished(w, ride) {
    if (!w) return false; const s = (ride && ride.sum) || {};
    if (w.test) return !!(s.best && (s.best[60] || s.best[1200]));
    return (ride.timer || 0) / 1000 >= total(w) * 0.8;
  }

  /* ---------- FTP from a ride ---------- */
  function ftpFrom(ride, test) {
    const s = ride.sum || {}, b = s.best || {};
    if (test === 'ramp' && b[60]) return { ftp: Math.round(b[60] * 0.75), how: '75% of your best minute (' + b[60] + ' W)' };
    if (b[1200]) return { ftp: Math.round(b[1200] * 0.95), how: '95% of your best 20 minutes (' + b[1200] + ' W)' };
    return null;
  }

  /* ---------- training load: fitness (42-day), fatigue (7-day), form = fitness - fatigue ---------- */
  function rideLoad(r) {
    const s = r.sum || {}; if (s.tss != null) return s.tss;
    if (s.load != null) return s.load;
    return Math.round((r.timer || 0) / 3600000 * 45);       // no power or heart rate: about an easy hour = 45
  }
  function pmc(rides, nowMs) {
    const DAY = 86400000, day = t => Math.floor((t - new Date(t).getTimezoneOffset() * 60000) / DAY), today = day(nowMs), per = {};
    rides.forEach(r => { const d = day(r.startT); per[d] = (per[d] || 0) + rideLoad(r); });
    const first = Math.min.apply(null, Object.keys(per).map(Number).concat([today]));
    let ctl = 0, atl = 0; const series = [];
    for (let d = first; d <= today; d++) { const x = per[d] || 0; ctl += (x - ctl) / 42; atl += (x - atl) / 7; series.push({ d, tss: x, ctl, atl, tsb: ctl - atl }); }
    const last = series[series.length - 1] || { ctl: 0, atl: 0 };
    /* form for today is yesterday's fitness minus yesterday's fatigue, as the coaches count it */
    const prev = series[series.length - 2] || { ctl: 0, atl: 0 };
    return { ctl: last.ctl, atl: last.atl, tsb: prev.ctl - prev.atl, series };
  }
  function suggest(rides, nowMs, ftpSetAt) {
    const L = pmc(rides, nowMs), tsb = L.tsb, by = id => LIB.find(w => w.id === id);
    const yday = rides.filter(r => nowMs - r.startT < 36 * 3600000).reduce((a, r) => a + rideLoad(r), 0);
    let id, why;
    if (!ftpSetAt || nowMs - ftpSetAt > 42 * 86400000) { id = 'ramp'; why = ftpSetAt ? 'Your FTP is more than 6 weeks old. A quick test keeps your zones right.' : 'Do a quick FTP test first so every workout fits you.'; }
    else if (tsb < -25 || yday > 120) { id = 'recovery'; why = 'You are tired from recent rides. An easy spin helps you recover.'; }
    else if (tsb < -10) { id = 'endurance'; why = 'You have been training hard. Steady and easy today.'; }
    else if (tsb < 5) { id = L.ctl > 40 ? 'threshold' : 'sweetspot'; why = 'You are fresh enough for a solid workout.'; }
    else { id = 'vo2'; why = 'You are well rested. A good day to go hard.'; }
    return { w: by(id), why, load: L };
  }

  CP.train = { finished, PZ, HZ, pZone, hZone, powerZones, hrZones, LIB, flat, total, plannedTss, Player, ftpFrom, pmc, rideLoad, suggest };
})(typeof window !== 'undefined' ? window : globalThis);
