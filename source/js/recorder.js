/* CrankPulse recorder: turns GPS fixes (and later sensor samples) into a ride.
   Pure logic, no screen and no clock of its own: every call is given the time, so a ride can be replayed in a test. */
(function (root) {
  const CP = root.CP = root.CP || {};
  const G = CP.geo;
  const DEF = {
    autoPause: true, autoPauseBelow: 1.0, autoResumeAbove: 1.5, autoPauseAfterMs: 3000,   // m/s and ms
    maxAcc: 50,          // ignore fixes worse than this many metres
    maxJump: 40,         // m/s: a faster move between two fixes is a GPS glitch
    gapMs: 10000,        // no fix for this long while recording = the screen was off or the signal dropped
    minPointMs: 1000,    // record at most one point a second
    autoLapM: 0,         // auto-lap every this many metres (0 = off)
    autoLapPos: false,   // auto-lap when you pass the start again
    weightKg: 75,
    indoor: false,       // no GPS: distance comes from the trainer or speed sensor, the timer from the clock
    ftp: 200, maxHr: 190, // for intensity, training stress and stamina
    age: 0, sex: '', restHr: 0, // from the profile: heart-rate calories and heart-rate load
    bikeKg: 0, ebike: false     // climbing calories without a power meter; an e-bike's motor does part of the work
  };
  const BESTS = [5, 60, 300, 1200];  // best average power over these many seconds (sprint, 1 minute, 5 minutes, 20 minutes)
  /* metabolic equivalent of cycling at a given speed (km/h): the standard compendium steps */
  function met(kmh) { return kmh < 5 ? 2.5 : kmh < 16 ? 4.0 : kmh < 19.3 ? 6.8 : kmh < 22.5 ? 8.0 : kmh < 25.7 ? 10.0 : kmh < 32 ? 12.0 : 15.8; }

  /* calories from heart rate (Keytel et al. 2005, kcal a minute) when there is no power meter: needs age and weight, and is for
     adults (16 and up) at a working heart rate (90 and up). Sex not given: the average of the two. */
  function hrKcalMin(hr, kg, age, sex) {
    const m = (-55.0969 + 0.6309 * hr + 0.1988 * kg + 0.2017 * age) / 4.184, f = (-20.4022 + 0.4472 * hr - 0.1263 * kg + 0.074 * age) / 4.184;
    return Math.max(0, sex === 'm' ? m : sex === 'f' ? f : (m + f) / 2);
  }
  const EBIKE = 0.65;
  /* lifting rider and bike up a climb, at about a quarter efficiency; half of it is counted, because the speed-based number already
     holds some of the effort and part of it comes back as free speed on the way down */
  const CLIMB = 0.5;   // riding an e-bike burns about two thirds of the same ride on a normal bike
  function Recorder(opts) { this.o = Object.assign({}, DEF, opts || {}); this.reset(); }
  const P = Recorder.prototype;
  P.reset = function () {
    this.status = 'idle';          // idle, recording, paused (by hand), autopaused, stopped
    this.points = []; this.laps = []; this.events = []; this.gaps = [];
    this.startT = 0; this.endT = 0; this.lastT = 0; this.timer = 0;
    this.dist = 0; this.maxSpd = 0; this.asc = 0; this.desc = 0; this.kcal = 0;
    this.spd = 0; this.last = null; this.pre = null; this.lastFix = null; this.altS = null; this.altRef = null; this.grade = 0;
    this.slowSince = null; this.rejects = 0; this.sensors = {}; this.startPos = null; this.lapSeq = 0; this.autoPaused = 0;
    /* one number a second while recording: power (0 when coasting) and heart rate, for averages, normalized power, bests and analysis later */
    this.secT = null; this.pws = []; this.hrs = [];
    this.st = { pSeen: false, pS: 0, pM: 0, np4: 0, npN: 0, hS: 0, hN: 0, hM: 0, cS: 0, cN: 0, cM: 0, work: 0, best: {}, wbal: null, load: 0 };
  };
  function newLap(r, t, trigger) {
    r.lapSeq++;
    return { n: r.lapSeq, startT: t, endT: null, startTimer: r.timer, startDist: r.dist, startAsc: r.asc, startDesc: r.desc, maxSpd: 0, trigger: trigger || 'manual',
      lat: r.last ? r.last.lat : (r.pre ? r.pre.lat : null), lon: r.last ? r.last.lon : (r.pre ? r.pre.lon : null), timer: 0, dist: 0, asc: 0, desc: 0,
      i0: r.pws ? r.pws.length : 0, i1: null, h0: r.hrs ? r.hrs.length : 0, h1: null, cS: 0, cN: 0, cM: 0 };
  }
  function closeLap(r, lap, t) { lap.endT = t; lap.timer = r.timer - lap.startTimer; lap.dist = r.dist - lap.startDist; lap.asc = r.asc - lap.startAsc; lap.desc = r.desc - lap.startDesc; if (r.last) { lap.elat = r.last.lat; lap.elon = r.last.lon; } lap.i1 = r.pws.length; lap.h1 = r.hrs.length; Object.assign(lap, lapStats(r, lap)); }
  P.curLap = function () { return this.laps[this.laps.length - 1] || null; };
  P.advance = function (t) { if (t <= this.lastT) return; if (this.status === 'recording') this.timer += t - this.lastT; this.lastT = t; };

  P.start = function (t) {
    if (this.status !== 'idle') return;
    this.status = 'recording'; this.startT = t; this.lastT = t; this.secT = t; this.events.push({ t, type: 'start' });
    if (this.pre) { this.startPos = { lat: this.pre.lat, lon: this.pre.lon }; if (isFinite(this.pre.alt)) { this.altS = this.pre.alt; this.altRef = this.pre.alt; } }
    this.laps.push(newLap(this, t, 'start'));
  };
  P.pause = function (t, kind) {
    if (this.status !== 'recording') return;
    if (kind === 'auto') { const back = this.slowSince != null ? Math.max(0, t - this.slowSince) : 0; this.timer = Math.max(0, this.timer - back); t = t - back; this.status = 'autopaused'; this.autoPaused++; while (this.points.length && this.points[this.points.length - 1].t > t) this.points.pop(); }
    else { this.advance(t); this.status = 'paused'; }
    this.events.push({ t, type: 'stop' }); this.slowSince = null;
  };
  P.resume = function (t, kind) {
    if (this.status !== 'paused' && this.status !== 'autopaused') return;
    if (this.status === 'paused' && kind === 'auto') return;      // only you can end a pause you started
    this.lastT = t; this.status = 'recording'; this.events.push({ t, type: 'start' }); this.slowSince = null;
  };
  P.lap = function (t, trigger) {
    if (this.status === 'idle' || this.status === 'stopped') return;
    this.advance(t); closeLap(this, this.curLap(), t); this.laps.push(newLap(this, t, trigger || 'manual'));
  };
  P.stop = function (t) {
    if (this.status === 'idle' || this.status === 'stopped') return;
    this.advance(t); if (this.status === 'recording') this.events.push({ t, type: 'stop' });
    closeLap(this, this.curLap(), t); this.endT = t; this.status = 'stopped';
  };
  /* a sensor reading (hr, cad, pwr, bal = left leg %, spd from a trainer or wheel sensor, tmp) to be stamped on the next points.
     null clears a value (the sensor went quiet or was disconnected). */
  P.sensor = function (s) { for (const k of Object.keys(s)) { if (s[k] == null || !isFinite(s[k])) delete this.sensors[k]; else this.sensors[k] = s[k]; } };

  /* called often (the screen does it twice a second): handles each whole second since the last call */
  P.tick = function (t) {
    if (this.status === 'idle' || this.status === 'stopped' || this.secT == null) return;
    if (t - this.secT > this.o.gapMs) {
      /* the app was asleep (screen locked): indoors that time is not riding time and nothing is known about it */
      if (this.o.indoor && this.status === 'recording') { this.advance(this.secT); this.gaps.push({ a: this.secT, b: t, bridged: 0 }); this.events.push({ t: this.secT, type: 'stop' }, { t, type: 'start' }); this.lastT = t; this.slowSince = null; }
      this.secT = t; return;
    }
    while (t - this.secT >= 1000) { this.secT += 1000; this.second(this.secT); }
  };
  P.second = function (s) {
    const S = this.sensors, st = this.st, o = this.o;
    if (o.indoor && (this.status === 'recording' || this.status === 'autopaused')) {
      const v = S.spd || 0, still = v < 1 && !(S.pwr > 0) && !(S.cad > 0), moving = v >= o.autoResumeAbove || S.pwr > 20 || S.cad > 20;
      if (this.status === 'recording') { this.advance(s); if (o.autoPause && still && (S.spd != null || S.pwr != null || S.cad != null)) { if (this.slowSince == null) this.slowSince = s - 1000; if (s - this.slowSince >= o.autoPauseAfterMs) this.pause(s, 'auto'); } else this.slowSince = null; }
      else if (moving) this.resume(s, 'auto');
    }
    if (this.status !== 'recording') return;
    const lap = this.curLap();
    if (o.indoor) {
      this.spd = S.spd || 0; this.dist += this.spd; if (this.spd > this.maxSpd) this.maxSpd = this.spd; if (lap && this.spd > lap.maxSpd) lap.maxSpd = this.spd;
      if (!st.pSeen && S.pwr == null && !this.hrCal(s)) this.kcal += (this.spd > 0.5 ? met(this.spd * 3.6) : 5.5) * o.weightKg / 3600 * (o.ebike ? EBIKE : 1);
      this.addPoint({ t: s, lat: null, lon: null, acc: null }); this.autoLap({ t: s, lat: null, lon: null });
    }
    if (S.pwr != null || st.pSeen) {
      const p = S.pwr != null ? Math.max(0, Math.round(S.pwr)) : 0, a = this.pws; st.pSeen = true; a.push(p);
      st.pS += p; if (p > st.pM) st.pM = p; st.work += p; this.kcal += p / 1004;      // joules; a rider turns about a quarter of the food energy into power, so 1 kJ of work is about 1 kcal
      if (a.length >= 30) { let m = 0; for (let i = a.length - 30; i < a.length; i++) m += a[i]; m /= 30; st.np4 += m * m * m * m; st.npN++; }
      for (const d of BESTS) if (a.length >= d) { let m = 0; for (let i = a.length - d; i < a.length; i++) m += a[i]; m /= d; if (!(st.best[d] >= m)) st.best[d] = Math.round(m); }
      this.effort(p / o.ftp);
    } else if (S.hr != null) {
      /* no power meter: heart rate against threshold. With a resting rate, threshold is 86% of the way from resting to max
         (the heart-rate reserve), so an easy ride counts as easy; without one, about 90% of max. */
      this.effort(o.restHr > 25 && o.restHr < o.maxHr - 40 ? Math.max(0, S.hr - o.restHr) / (0.86 * (o.maxHr - o.restHr)) : S.hr / (0.9 * o.maxHr));
      if (o.age >= 16 && S.hr >= 90 && o.weightKg > 0) { this.kcal += hrKcalMin(S.hr, o.weightKg, o.age, o.sex) / 60; st.hrCalT = s; }
    }
    if (S.hr != null) { const h = Math.round(S.hr); this.hrs.push(h); st.hS += h; st.hN++; if (h > st.hM) st.hM = h; } else this.hrs.push(0);
    if (S.cad > 0) { const c = S.cad; st.cS += c; st.cN++; if (c > st.cM) st.cM = c; if (lap) { lap.cS += c; lap.cN++; if (c > lap.cM) lap.cM = c; } }
  };
  /* stamina: a short-term tank (the work you can do above threshold; it refills when you ease off) inside a long-term one that
     empties with the ride's training stress. e is effort, 1 = threshold. */
  P.hrCal = function (t) { return this.st.hrCalT != null && t - this.st.hrCalT < 5000; };   // heart-rate calories are counting now
  const TANK = 80;   // threshold-seconds above threshold a rider can do from full (W' of about 20 kJ at 250 W)
  P.effort = function (e) {
    const st = this.st; if (st.wbal == null) st.wbal = TANK;
    if (e > 1) st.wbal = Math.max(0, st.wbal - (e - 1)); else st.wbal += (1 - e) * (TANK - st.wbal) / TANK * 0.35;
    st.load += e * e / 36;   // 1 hour at threshold = 100
  };

  P.fix = function (f) {
    this.lastFix = f;
    if (this.status === 'idle' || this.status === 'stopped') { this.pre = f; return; }
    if (!(f.acc <= this.o.maxAcc)) return;                          // poor fix: ignore it (also catches missing accuracy)
    if (!this.last) { this.last = f; this.seed(f); if (this.status === 'recording') this.addPoint(f); this.advance(f.t); return; }
    const dtMs = f.t - this.last.t; if (dtMs <= 0) return;
    const dt = dtMs / 1000, d = G.dist(this.last.lat, this.last.lon, f.lat, f.lon), v = d / dt;
    if (dtMs > this.o.gapMs && (this.status === 'recording' || this.status === 'autopaused')) {
      /* the screen was off or the signal dropped: that time is not riding time, the move across it is kept if a bike could have made it */
      const bridged = v <= 20 ? d : 0;
      this.gaps.push({ a: this.last.t, b: f.t, bridged });
      if (this.status === 'recording') { this.events.push({ t: this.last.t, type: 'stop' }, { t: f.t, type: 'start' }); this.lastT = f.t; if (bridged) this.dist += bridged; }
      this.last = f; this.spd = 0; this.slowSince = null; this.rejects = 0; this.seed(f); if (this.status === 'recording') this.addPoint(f); return;
    }
    if (dtMs < this.o.minPointMs) return;                           // one point a second is plenty
    if (v > this.o.maxJump) { if (++this.rejects >= 5) { this.last = f; this.rejects = 0; } return; }
    this.rejects = 0;
    /* the phone's own (doppler) speed is the best reading, and distance is that speed added up over time: noise in the positions
       would otherwise add phantom path length, a lot at low speed. Without it, use the move between fixes (jitter inside the error circle counts as no move). */
    const dop = typeof f.spd === 'number' && isFinite(f.spd) && f.spd >= 0;
    const raw = dop ? f.spd : (d < Math.max(2, (f.acc || 0) * 0.5) ? 0 : v), inc = dop ? raw * dt : d;
    this.spd = this.spd * 0.5 + raw * 0.5;
    this.advance(f.t);
    if (this.o.autoPause) {
      if (this.status === 'recording') { if (raw < this.o.autoPauseBelow) { if (this.slowSince == null) this.slowSince = this.last.t; if (f.t - this.slowSince >= this.o.autoPauseAfterMs) this.pause(f.t, 'auto'); } else this.slowSince = null; }
      else if (this.status === 'autopaused' && raw >= this.o.autoResumeAbove) this.resume(f.t, 'auto');
    }
    this.seed(f);
    if (this.status === 'recording') {
      if (raw >= 0.5) { this.dist += inc; if (!this.st.pSeen && !this.hrCal(f.t)) this.kcal += met(this.spd * 3.6) * this.o.weightKg * (dt / 3600) * (this.o.ebike ? EBIKE : 1); }
      if (this.spd > this.maxSpd) this.maxSpd = this.spd;
      const lap = this.curLap(); if (lap && this.spd > lap.maxSpd) lap.maxSpd = this.spd;
      this.climb(f); this.last = f; this.addPoint(f); this.autoLap(f);
    } else { this.last = f; }
  };
  /* altitude: smooth the GPS reading, count ascent only after a 3 m real change (GPS height jitters) */
  P.seed = function (f) { if (isFinite(f.alt)) this.altS = this.altS == null ? f.alt : this.altS + 0.25 * (f.alt - this.altS); };
  P.climb = function (f) {
    if (this.altS == null) return;
    if (this.altRef == null) this.altRef = this.altS;
    const diff = this.altS - this.altRef;
    if (diff >= 3) { this.asc += diff; this.altRef = this.altS; if (this.status === 'recording' && !this.st.pSeen && !this.hrCal(f.t)) this.kcal += CLIMB * (this.o.weightKg + (this.o.bikeKg || 0)) * 9.81 * diff / (0.24 * 4184) * (this.o.ebike ? EBIKE : 1); } else if (diff <= -3) { this.desc -= diff; this.altRef = this.altS; }
    /* grade over the last 30 m of riding, so it answers quickly on a ramp */
    for (let i = this.points.length - 1; i >= 0; i--) { const p = this.points[i]; if (p.alt == null) break; const span = this.dist - p.d; if (span >= 30) { const g = Math.max(-40, Math.min(40, (this.altS - p.alt) / span * 100)); this.grade = this.grade * 0.6 + g * 0.4; break; } }
  };
  P.addPoint = function (f) {
    const s = this.sensors;
    this.points.push({ t: f.t, lat: f.lat, lon: f.lon, alt: this.altS, spd: this.spd, acc: f.acc, d: this.dist, hr: s.hr != null ? Math.round(s.hr) : null, cad: s.cad != null ? Math.round(s.cad) : null, pwr: s.pwr != null ? Math.round(s.pwr) : null, tmp: s.tmp != null ? s.tmp : null, bal: s.bal != null ? Math.round(s.bal) : null });
  };
  P.autoLap = function (f) {
    const lap = this.curLap(); if (!lap) return;
    if (this.o.autoLapM > 0 && this.dist - lap.startDist >= this.o.autoLapM) return this.lap(f.t, 'distance');
    if (this.o.autoLapPos && this.startPos && this.dist - lap.startDist >= 500 && G.dist(f.lat, f.lon, this.startPos.lat, this.startPos.lon) < 30) this.lap(f.t, 'position');
  };

  /* everything the ride screen can show, as of time t (does not change the recording) */
  P.get = function (t) {
    const live = this.status === 'recording', timer = this.timer + (live && t > this.lastT ? t - this.lastT : 0), lap = this.curLap();
    const lapTimer = lap ? (lap.endT ? lap.timer : timer - lap.startTimer) : 0, lapDist = lap ? (lap.endT ? lap.dist : this.dist - lap.startDist) : 0;
    return {
      status: this.status, t, timer, elapsed: this.startT ? (this.status === 'stopped' ? this.endT : t) - this.startT : 0,
      distance: this.dist, speed: live ? this.spd : 0, avgSpeed: timer > 0 ? this.dist / (timer / 1000) : 0, maxSpeed: this.maxSpd,
      alt: this.altS, grade: live ? this.grade : 0, ascent: this.asc, descent: this.desc, calories: this.kcal,
      lapNo: lap ? lap.n : 0, lapTime: lapTimer, lapDist, lapAvgSpeed: lapTimer > 0 ? lapDist / (lapTimer / 1000) : 0, lapMaxSpeed: lap ? lap.maxSpd : 0,
      lat: this.lastFix ? this.lastFix.lat : null, lon: this.lastFix ? this.lastFix.lon : null, acc: this.lastFix ? this.lastFix.acc : null,
      hr: nn(this.sensors.hr), cad: nn(this.sensors.cad), pwr: nn(this.sensors.pwr), tmp: nn(this.sensors.tmp), bal: nn(this.sensors.bal), sensorSpd: nn(this.sensors.spd),
      ...this.power(lap)
    };
  };
  const nn = v => (v != null ? v : null);
  function avgLast(a, n) { if (!a.length) return null; const k = Math.min(n, a.length); let m = 0; for (let i = a.length - k; i < a.length; i++) m += a[i]; return m / k; }
  function npOf(a) { if (a.length < 30) return null; let s4 = 0, n = 0, m = 0; for (let i = 0; i < a.length; i++) { m += a[i]; if (i >= 30) m -= a[i - 30]; if (i >= 29) { const x = m / 30; s4 += x * x * x * x; n++; } } return Math.pow(s4 / n, 0.25); }
  function lapStats(r, lap) {
    const pa = r.pws.slice(lap.i0, lap.i1 == null ? r.pws.length : lap.i1), ha = r.hrs.slice(lap.h0, lap.h1 == null ? r.hrs.length : lap.h1).filter(h => h > 0);
    const sum = a => a.reduce((x, y) => x + y, 0);
    return { pwAvg: pa.length ? sum(pa) / pa.length : null, pwMax: pa.length ? Math.max.apply(null, pa) : null, np: npOf(pa), hrAvg: ha.length ? sum(ha) / ha.length : null, hrMax: ha.length ? Math.max.apply(null, ha) : null, cadAvg: lap.cN ? lap.cS / lap.cN : null, cadMax: lap.cN ? lap.cM : null };
  }
  /* power, heart rate and training numbers for the screen and the saved ride */
  P.power = function (lap) {
    const st = this.st, o = this.o, a = this.pws, has = st.pSeen && a.length > 0, np = st.npN ? Math.pow(st.np4 / st.npN, 0.25) : null, IF = np != null ? np / o.ftp : null, sec = this.timerNow() / 1000;
    const ls = lap ? lapStats(this, lap) : {};
    const pot = Math.max(0, 100 - st.load), tank = st.wbal == null ? 1 : st.wbal / TANK;
    return {
      p3: has ? avgLast(a, 3) : null, p10: has ? avgLast(a, 10) : null, p30: has ? avgLast(a, 30) : null, avgPwr: has ? st.pS / a.length : null, maxPwr: has ? st.pM : null,
      np, IF, tss: np != null ? sec * np * IF / (o.ftp * 3600) * 100 : null, kj: has ? st.work / 1000 : null, best: Object.assign({}, st.best),
      avgHr: st.hN ? st.hS / st.hN : null, maxHr: st.hN ? st.hM : null, avgCad: st.cN ? st.cS / st.cN : null, maxCad: st.cN ? st.cM : null,
      lapPwr: ls.pwAvg != null ? ls.pwAvg : null, lapNp: ls.np != null ? ls.np : null, lapHr: ls.hrAvg != null ? ls.hrAvg : null, lapCad: ls.cadAvg != null ? ls.cadAvg : null,
      load: st.wbal == null ? null : st.load, stamina: st.wbal == null ? null : pot * tank, potential: st.wbal == null ? null : pot, ftp: o.ftp, maxHrSet: o.maxHr, weightKg: o.weightKg
    };
  };
  P.timerNow = function () { return this.timer + (this.status === 'recording' && this.secT > this.lastT ? this.secT - this.lastT : 0); };
  /* the finished ride as plain data, for storing and exporting */
  P.ride = function (extra) {
    const timer = this.timer;
    return Object.assign({
      startT: this.startT, endT: this.endT, timer, elapsed: this.endT - this.startT, dist: this.dist, avgSpd: timer > 0 ? this.dist / (timer / 1000) : 0, maxSpd: this.maxSpd,
      asc: this.asc, desc: this.desc, kcal: Math.round(this.kcal), points: this.points, laps: this.laps, events: this.events, gaps: this.gaps, autoPaused: this.autoPaused,
      pws: this.st.pSeen ? this.pws : [], hrs: this.st.hN ? this.hrs : [], sum: summary(this.power(null)), ftp: this.o.ftp, maxHr: this.o.maxHr, indoor: !!this.o.indoor
    }, extra || {});
  };
  function summary(p) { const r = v => (v == null ? null : Math.round(v * 10) / 10); return { avgPwr: r(p.avgPwr), maxPwr: p.maxPwr, np: r(p.np), IF: p.IF == null ? null : Math.round(p.IF * 1000) / 1000, tss: r(p.tss), kj: r(p.kj), best: p.best, avgHr: r(p.avgHr), maxHr: p.maxHr, avgCad: r(p.avgCad), maxCad: p.maxCad, load: r(p.load) }; }
  /* crash recovery: the whole state as plain data, and back */
  P.save = function () { const o = {}; for (const k of Object.keys(this)) if (k !== 'o') o[k] = this[k]; return o; };
  Recorder.load = function (data, opts) { const r = new Recorder(opts); Object.assign(r, data); return r; };

  CP.Recorder = Recorder; CP.met = met; CP.npOf = npOf;
})(typeof window !== 'undefined' ? window : globalThis);
