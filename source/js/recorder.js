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
    weightKg: 75
  };
  /* metabolic equivalent of cycling at a given speed (km/h): the standard compendium steps */
  function met(kmh) { return kmh < 5 ? 2.5 : kmh < 16 ? 4.0 : kmh < 19.3 ? 6.8 : kmh < 22.5 ? 8.0 : kmh < 25.7 ? 10.0 : kmh < 32 ? 12.0 : 15.8; }

  function Recorder(opts) { this.o = Object.assign({}, DEF, opts || {}); this.reset(); }
  const P = Recorder.prototype;
  P.reset = function () {
    this.status = 'idle';          // idle, recording, paused (by hand), autopaused, stopped
    this.points = []; this.laps = []; this.events = []; this.gaps = [];
    this.startT = 0; this.endT = 0; this.lastT = 0; this.timer = 0;
    this.dist = 0; this.maxSpd = 0; this.asc = 0; this.desc = 0; this.kcal = 0;
    this.spd = 0; this.last = null; this.pre = null; this.lastFix = null; this.altS = null; this.altRef = null; this.grade = 0;
    this.slowSince = null; this.rejects = 0; this.sensors = {}; this.startPos = null; this.lapSeq = 0; this.autoPaused = 0;
  };
  function newLap(r, t, trigger) {
    r.lapSeq++;
    return { n: r.lapSeq, startT: t, endT: null, startTimer: r.timer, startDist: r.dist, startAsc: r.asc, startDesc: r.desc, maxSpd: 0, trigger: trigger || 'manual',
      lat: r.last ? r.last.lat : (r.pre ? r.pre.lat : null), lon: r.last ? r.last.lon : (r.pre ? r.pre.lon : null), timer: 0, dist: 0, asc: 0, desc: 0 };
  }
  function closeLap(r, lap, t) { lap.endT = t; lap.timer = r.timer - lap.startTimer; lap.dist = r.dist - lap.startDist; lap.asc = r.asc - lap.startAsc; lap.desc = r.desc - lap.startDesc; if (r.last) { lap.elat = r.last.lat; lap.elon = r.last.lon; } }
  P.curLap = function () { return this.laps[this.laps.length - 1] || null; };
  P.advance = function (t) { if (t <= this.lastT) return; if (this.status === 'recording') this.timer += t - this.lastT; this.lastT = t; };

  P.start = function (t) {
    if (this.status !== 'idle') return;
    this.status = 'recording'; this.startT = t; this.lastT = t; this.events.push({ t, type: 'start' });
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
  /* a sensor reading (heart rate, cadence, power, temperature) to be stamped on the next points */
  P.sensor = function (s) { Object.assign(this.sensors, s); };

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
      if (raw >= 0.5) { this.dist += inc; this.kcal += met(this.spd * 3.6) * this.o.weightKg * (dt / 3600); }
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
    if (diff >= 3) { this.asc += diff; this.altRef = this.altS; } else if (diff <= -3) { this.desc -= diff; this.altRef = this.altS; }
    /* grade over the last 30 m of riding, so it answers quickly on a ramp */
    for (let i = this.points.length - 1; i >= 0; i--) { const p = this.points[i]; if (p.alt == null) break; const span = this.dist - p.d; if (span >= 30) { const g = Math.max(-40, Math.min(40, (this.altS - p.alt) / span * 100)); this.grade = this.grade * 0.6 + g * 0.4; break; } }
  };
  P.addPoint = function (f) {
    const s = this.sensors;
    this.points.push({ t: f.t, lat: f.lat, lon: f.lon, alt: this.altS, spd: this.spd, acc: f.acc, d: this.dist, hr: s.hr != null ? s.hr : null, cad: s.cad != null ? s.cad : null, pwr: s.pwr != null ? s.pwr : null, tmp: s.tmp != null ? s.tmp : null });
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
      hr: this.sensors.hr != null ? this.sensors.hr : null, cad: this.sensors.cad != null ? this.sensors.cad : null, pwr: this.sensors.pwr != null ? this.sensors.pwr : null, tmp: this.sensors.tmp != null ? this.sensors.tmp : null
    };
  };
  /* the finished ride as plain data, for storing and exporting */
  P.ride = function (extra) {
    const timer = this.timer;
    return Object.assign({
      startT: this.startT, endT: this.endT, timer, elapsed: this.endT - this.startT, dist: this.dist, avgSpd: timer > 0 ? this.dist / (timer / 1000) : 0, maxSpd: this.maxSpd,
      asc: this.asc, desc: this.desc, kcal: Math.round(this.kcal), points: this.points, laps: this.laps, events: this.events, gaps: this.gaps, autoPaused: this.autoPaused
    }, extra || {});
  };
  /* crash recovery: the whole state as plain data, and back */
  P.save = function () { const o = {}; for (const k of Object.keys(this)) if (k !== 'o') o[k] = this[k]; return o; };
  Recorder.load = function (data, opts) { const r = new Recorder(opts); Object.assign(r, data); return r; };

  CP.Recorder = Recorder; CP.met = met;
})(typeof window !== 'undefined' ? window : globalThis);
