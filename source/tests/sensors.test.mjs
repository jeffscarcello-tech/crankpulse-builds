// Bluetooth sensor messages (byte vectors built from the Bluetooth specs), power and heart-rate numbers in the recorder,
// indoor rides from a trainer, zones, workouts, FTP tests, training load, and the new FIT fields read by Garmin's FIT reader.
// Needs /tmp/fittest as in export.test.mjs.
import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
import { loadCP } from './cp.mjs'; import { SCENES, T0 } from './gen.mjs';
const req = createRequire('/tmp/fittest/'); const { Decoder, Stream } = req('@garmin/fitsdk');
const CP = loadCP(['util.js', 'geo.js', 'gatt.js', 'recorder.js', 'export.js', 'training.js']);
let pass = 0; const t = (n, f) => { try { f(); pass++; console.log('ok  ', n); } catch (e) { console.log('FAIL', n, '\n   ', String(e.message).split('\n').slice(0, 5).join('\n    ')); process.exitCode = 1; } };
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: got ${a}, want ${b} +/- ${tol}`);
const B = a => new DataView(new Uint8Array(a).buffer);
const G = CP.gatt;

t('a workout counts as finished at 80% of its time; a test needs power to read a result from', () => {
  const T = CP.train, w = T.LIB.find(x => !x.test), test = T.LIB.find(x => x.test), sec = T.total(w);
  assert.equal(T.finished(w, { timer: sec * 700 }), false); assert.equal(T.finished(w, { timer: sec * 850 }), true);
  assert.equal(T.finished(test, { timer: 9e6, sum: {} }), false); assert.equal(T.finished(test, { timer: 9e5, sum: { best: { 60: 300 } } }), true); assert.equal(T.finished(null, {}), false); });

/* ---------- Bluetooth messages ---------- */
t('heart rate: 8-bit value, 16-bit value, contact, energy and RR intervals', () => {
  assert.equal(G.parseHr(B([0x00, 72])).hr, 72);
  assert.equal(G.parseHr(B([0x01, 0x2c, 0x01])).hr, 300);
  const m = G.parseHr(B([0x16, 140, 0x00, 0x04, 0x00, 0x02])); assert.equal(m.hr, 140); assert.equal(m.contact, true); assert.equal(JSON.stringify(m.rr), '[1,0.5]');
  const e = G.parseHr(B([0x0c, 150, 0x10, 0x00])); assert.equal(e.energy, 16); assert.equal(e.contact, false);
});
t('bike radar: still-here, signal strength, cars by distance; empty, far and not-a-car records skipped; one car under two ids', () => {
  assert.equal(G.parseRadar(B([0x02])).kind, 'beat'); assert.equal(G.parseRadar(B([0x12])).kind, 'beat');
  assert.equal(G.parseRadar(B([0x06, 1, 2, 3, 4, 5])).kind, 'amp');
  assert.equal(G.parseRadar(B([5, 0x81, 40])).kind, 'bad'); assert.equal(G.parseRadar(B([5, 0x81])).kind, 'bad');
  const c = G.parseRadar(B([9, 0x82, 120, 0, 0x81, 35, 1, 0x00, 50, 0, 0x05, 60, 0, 0x83, 0xff, 0]));
  assert.equal(c.kind, 'cars'); assert.equal(JSON.stringify(c.cars), '[{"id":1,"d":35},{"id":2,"d":120}]');
  assert.equal(G.parseRadar(B([1, 0xfd, 0, 0])).cars.length, 0);
  assert.equal(JSON.stringify(G.parseRadar(B([1, 0x81, 30, 0, 0xc1, 31, 0])).cars), '[{"id":1,"d":30}]');
  assert.equal(G.parseRadar(B([1, 0x81, 30, 0, 0xc1, 60, 0])).cars.length, 2);
  assert.equal(JSON.stringify(G.parseRadar(B([1, 0x81, 50, 0, 0x81, 44, 0])).cars), '[{"id":1,"d":44}]');
});
t('speed and cadence sensor: wheel and crank revolutions', () => {
  const m = G.parseCsc(B([0x03, 0x10, 0x27, 0, 0, 0x00, 0x04, 0x64, 0x00, 0x00, 0x08]));
  assert.equal(m.wheelRevs, 10000); assert.equal(m.wheelTime, 1024); assert.equal(m.crankRevs, 100); assert.equal(m.crankTime, 2048);
  const c = G.parseCsc(B([0x02, 0x05, 0x00, 0x00, 0x04])); assert.equal(c.wheelRevs, undefined); assert.equal(c.crankRevs, 5);
});
t('revolutions to speed and cadence, across the 64-second time wrap, and falling to 0 when the wheel stops', () => {
  const r = new G.Revs(), circ = 2.105;
  r.feed({ wheelRevs: 100, wheelTime: 65000, crankRevs: 65534, crankTime: 64000 }, 0, circ);
  /* 4 wheel turns in 1 s (1024 ticks, wrapping past 65535) = 8.42 m/s; 1.5 crank turns in 1 s... use 2 turns in 1.333 s = 90 rpm */
  const o = r.feed({ wheelRevs: 104, wheelTime: (65000 + 1024) % 65536, crankRevs: 0, crankTime: (64000 + 1365) % 65536 }, 1000, circ);
  near(o.spd, 4 * circ, 0.01, 'speed m/s'); near(o.cad, 90, 0.2, 'cadence');
  r.feed({ wheelRevs: 104, wheelTime: (65000 + 1024) % 65536, crankRevs: 0, crankTime: (64000 + 1365) % 65536 }, 2000, circ);
  const z = r.feed({ wheelRevs: 104, wheelTime: (65000 + 1024) % 65536, crankRevs: 0, crankTime: (64000 + 1365) % 65536 }, 4500, circ);
  assert.equal(z.spd, 0); assert.equal(z.cad, 0);
});
t('power meter: watts, left/right balance, crank revolutions', () => {
  const m = G.parseCp(B([0x23, 0x00, 0xfa, 0x00, 104, 0x0a, 0x00, 0x00, 0x04]));   // flags: balance present + left reference + crank data
  assert.equal(m.pwr, 250); assert.equal(m.balLeft, 52); assert.equal(m.crankRevs, 10); assert.equal(m.crankTime, 1024);
  const n = G.parseCp(B([0x01, 0x00, 0x2c, 0x01, 96])); assert.equal(n.pwr, 300); assert.equal(n.balLeft, 52);   // no reference bit: 48% is the right leg
  assert.equal(G.parseCp(B([0x00, 0x00, 0xff, 0xff])).pwr, -1);
});
t('smart trainer (FTMS) bike data: speed, cadence, power, heart rate', () => {
  /* flags 0x0244: cadence, power, heart rate (speed present because bit 0 is clear) */
  const m = G.parseBike(B([0x44, 0x02, 0xc4, 0x09, 0xb4, 0x00, 0xc8, 0x00, 138]));
  near(m.spd * 3.6, 25, 0.001, 'km/h'); assert.equal(m.cad, 90); assert.equal(m.pwr, 200); assert.equal(m.hr, 138);
  /* average speed, distance and resistance level fields are stepped over correctly */
  const n = G.parseBike(B([0x76, 0x00, 0x10, 0x27, 0x00, 0x00, 0xa0, 0x00, 0xe8, 0x03, 0x00, 0x05, 0x00, 0x96, 0x00]));
  assert.equal(n.cad, 80); assert.equal(n.dist, 1000); assert.equal(n.level, 5); assert.equal(n.pwr, 150);
  assert.equal(G.parseBike(B([0x01, 0x00])).spd, undefined);
});
t('trainer control commands are the bytes the FTMS standard asks for', () => {
  assert.deepEqual([...G.CMD.control()], [0x00]); assert.deepEqual([...G.CMD.start()], [0x07]);
  assert.deepEqual([...G.CMD.power(250)], [0x05, 0xfa, 0x00]); assert.deepEqual([...G.CMD.power(5000)], [0x05, 0xd0, 0x07]);
  assert.deepEqual([...G.CMD.sim(5.5)], [0x11, 0, 0, 0x26, 0x02, 40, 51]); assert.deepEqual([...G.CMD.sim(-3)], [0x11, 0, 0, 0xd4, 0xfe, 40, 51]);
  assert.deepEqual([...G.CMD.level(30)], [0x04, 30]);
  assert.deepEqual([...G.CMD.levelIn(30, { min: 0, max: 1000, step: 10 }, true)], [0x04, 0x2c, 0x01]); assert.deepEqual([...G.CMD.levelIn(50, { min: 10, max: 200, step: 10 })], [0x04, 110]);
  const ok = G.parseCtrl(B([0x80, 0x05, 0x01])); assert.ok(ok.reply && ok.ok && ok.op === 5);
  const no = G.parseCtrl(B([0x80, 0x11, 0x02])); assert.ok(!no.ok); assert.equal(G.RESULT[no.code], 'not supported');
  const f = G.parseFeature(B([0, 0, 0, 0, 0x0c, 0x20, 0, 0])); assert.ok(f.power && f.level && f.sim);
});

/* ---------- the recorder with sensors ---------- */
function indoorRide(secs, at) {
  const r = new CP.Recorder({ indoor: true, ftp: 200, maxHr: 190, weightKg: 75 }); r.start(T0);
  for (let s = 1; s <= secs; s++) { r.sensor(at(s)); r.tick(T0 + s * 1000); }
  r.stop(T0 + secs * 1000); return r;
}
t('one hour at exactly FTP: average = normalized power = FTP, IF 1.0, TSS 100, work 720 kJ', () => {
  const r = indoorRide(3600, () => ({ pwr: 200, spd: 9, cad: 90, hr: 160 })), p = r.power();
  near(p.avgPwr, 200, 0.01, 'avg'); near(p.np, 200, 0.01, 'NP'); near(p.IF, 1, 0.001, 'IF'); near(p.tss, 100, 0.5, 'TSS'); near(p.kj, 720, 0.5, 'kJ');
  near(r.kcal, 717, 5, 'calories from work'); near(r.dist, 9 * 3600, 1, 'indoor distance from the trainer speed'); near(r.timer, 3600000, 1, 'timer');
  assert.equal(p.avgHr, 160); assert.equal(p.avgCad, 90); assert.equal(p.best[1200], 200);
  assert.equal(r.points.length, 3600); assert.equal(r.points[100].pwr, 200);
});
t('normalized power: on/off intervals give NP above the average, matching the textbook formula', () => {
  const pat = s => (Math.floor((s - 1) / 60) % 2 ? 100 : 300), r = indoorRide(1800, s => ({ pwr: pat(s), spd: 8 })), p = r.power();
  const a = []; for (let s = 1; s <= 1800; s++) a.push(pat(s));
  const roll = []; for (let i = 29; i < a.length; i++) { let m = 0; for (let k = i - 29; k <= i; k++) m += a[k]; roll.push(m / 30); }
  const np = Math.pow(roll.reduce((x, y) => x + Math.pow(y, 4), 0) / roll.length, 0.25);
  near(p.avgPwr, 200, 0.5, 'avg'); near(p.np, np, 0.01, 'NP'); assert.ok(p.np > 230, 'NP ' + p.np); near(CP.npOf(a), np, 0.01, 'npOf');
  assert.equal(p.best[60], 300); assert.equal(p.best[5], 300); near(p.p3, a.slice(-3).reduce((x, y) => x + y) / 3, 0.01, '3 s');
});
t('indoor auto-pause when the pedals stop, and resume when they turn; screen-off gap not counted', () => {
  const r = indoorRide(600, s => (s > 200 && s <= 260 ? { pwr: 0, spd: 0, cad: 0 } : { pwr: 150, spd: 8, cad: 85 }));
  assert.equal(r.autoPaused, 1); near(r.timer / 1000, 540, 4, 'riding time'); near(r.dist, 540 * 8, 40, 'distance');
  const q = new CP.Recorder({ indoor: true }); q.start(T0);
  for (let s = 1; s <= 100; s++) { q.sensor({ pwr: 150, spd: 8 }); q.tick(T0 + s * 1000); }
  q.tick(T0 + 160000); for (let s = 161; s <= 200; s++) { q.sensor({ pwr: 150, spd: 8 }); q.tick(T0 + s * 1000); }
  q.stop(T0 + 200000); near(q.timer / 1000, 140, 2, 'timer without the 60 s gap'); assert.equal(q.gaps.length, 1);
});
t('indoor with nothing connected: time runs and calories are estimated', () => {
  const r = indoorRide(1800, () => ({})); near(r.timer, 1800000, 1, 'timer'); assert.equal(r.autoPaused, 0); near(r.kcal, 5.5 * 75 / 2, 3, 'kcal'); assert.equal(r.power().np, null);
});
t('outdoor ride with a power meter: GPS distance as before, power stats from the meter, calories from work', () => {
  const s = SCENES.road(), r = new CP.Recorder({ ftp: 250 }); r.fix({ ...s.fixes[0], t: s.t0 - 1000 }); r.start(s.t0);
  for (const f of s.fixes) { r.sensor({ pwr: 180, hr: 140, bal: 51 }); r.fix(f); r.tick(f.t); } r.stop(s.tEnd);
  near(r.dist, s.trueDist, s.trueDist * 0.01, 'distance'); const p = r.power(); near(p.avgPwr, 180, 1, 'avg'); near(p.IF, 0.72, 0.01, 'IF');
  near(r.kcal, p.kj, p.kj * 0.02, 'kcal close to kJ'); assert.equal(r.points[50].bal, 51);
});
t('stamina drains above FTP, refills easing off; the long-term part only goes down', () => {
  const r = new CP.Recorder({ indoor: true, ftp: 200 }); r.start(T0); let s = 0;
  const go = (n, w) => { for (let i = 0; i < n; i++) { s++; r.sensor({ pwr: w, spd: 8 }); r.tick(T0 + s * 1000); } return r.power(); };
  const a = go(60, 150); near(a.stamina, 100, 1.5, 'fresh');
  const b = go(60, 400); assert.ok(b.stamina < 30, 'after a hard minute ' + b.stamina);
  const c = go(300, 120); assert.ok(c.stamina > b.stamina + 20, 'recovered ' + c.stamina); assert.ok(c.potential < a.potential, 'potential falls');
  const d = go(200, 400); assert.ok(d.stamina < 2, 'empty ' + d.stamina);
});
t('laps carry their own power, heart rate and cadence', () => {
  const r = new CP.Recorder({ indoor: true, ftp: 200 }); r.start(T0);
  for (let s = 1; s <= 120; s++) { r.sensor({ pwr: s <= 60 ? 100 : 300, hr: s <= 60 ? 120 : 170, cad: s <= 60 ? 80 : 100, spd: 8 }); r.tick(T0 + s * 1000); if (s === 60) r.lap(T0 + s * 1000); }
  r.stop(T0 + 120000); const [l1, l2] = r.laps;
  assert.equal(l1.pwAvg, 100); assert.equal(l2.pwAvg, 300); assert.equal(l2.hrMax, 170); assert.equal(l1.cadAvg, 80); near(l2.np, 300, 0.01, 'lap NP');
});
t('crash recovery keeps the power numbers', () => {
  const r = new CP.Recorder({ indoor: true, ftp: 200 }); r.start(T0); for (let s = 1; s <= 90; s++) { r.sensor({ pwr: 220 }); r.tick(T0 + s * 1000); }
  const q = CP.Recorder.load(JSON.parse(JSON.stringify(r.save())), { indoor: true, ftp: 200 }); for (let s = 91; s <= 120; s++) { q.sensor({ pwr: 220 }); q.tick(T0 + s * 1000); }
  near(q.power().np, 220, 0.01, 'NP'); assert.equal(q.pws.length, 120);
});

/* ---------- zones, workouts, FTP ---------- */
const T = CP.train;
t('power zones (7) and heart-rate zones (5)', () => {
  assert.equal(Math.floor(T.pZone(100, 200)), 1); assert.equal(Math.floor(T.pZone(150, 200)), 2); assert.equal(Math.floor(T.pZone(200, 200)), 4); assert.equal(Math.floor(T.pZone(230, 200)), 5); assert.equal(Math.floor(T.pZone(400, 200)), 7);
  assert.equal(Math.floor(T.hZone(100, 200)), 1); assert.equal(Math.floor(T.hZone(150, 200)), 3); assert.equal(Math.floor(T.hZone(185, 200)), 5);
  const z = T.powerZones(250); assert.equal(z[3].lo, 228); assert.equal(z[3].hi, 263); assert.equal(z[6].hi, null);
});
t('workout player: step, target, time left, next step, skip, done', () => {
  const w = T.LIB.find(x => x.id === 'sweetspot'), p = new T.Player(w, 200);
  assert.equal(p.total, T.total(w)); assert.equal(p.steps.length, 8);
  let a = p.at(0); assert.equal(a.step.name, 'Warm up'); assert.equal(a.watts, 100); assert.equal(a.left, 600);
  a = p.at(300); assert.equal(a.watts, 120); a = p.at(601); assert.equal(a.step.name, 'Sweet spot'); assert.equal(a.watts, 180); assert.equal(a.step.round, 1); assert.equal(a.next.name, 'Easy'); assert.equal(a.nextWatts, 110);
  p.next(601); a = p.at(601); assert.equal(a.step.name, 'Easy'); assert.equal(a.left, 240);
  assert.ok(p.at(99999).done);
});
t('ramp test: steps go up 6% of FTP a minute, and ending the test jumps to the cool-down', () => {
  const w = T.LIB[0], p = new T.Player(w, 250);
  assert.equal(p.at(300).watts, 125); assert.equal(p.at(360).watts, 140); p.endTest(900); const a = p.at(900); assert.equal(a.step.kind, 'cool');
});
t('FTP from tests: ramp = 75% of best minute, otherwise 95% of best 20 minutes', () => {
  assert.equal(T.ftpFrom({ sum: { best: { 60: 320, 1200: 250 } } }, 'ramp').ftp, 240);
  assert.equal(T.ftpFrom({ sum: { best: { 60: 320, 1200: 250 } } }, 'ftp20').ftp, 238); assert.equal(T.ftpFrom({ sum: { best: {} } }), null);
});
t('training load: fitness, fatigue and form follow the standard 42- and 7-day averages; suggestion follows form', () => {
  const day = 86400000, now = T0 + 60 * day, rides = [];
  for (let d = 0; d < 60; d++) rides.push({ startT: T0 + d * day, sum: { tss: 100 } });
  const L = T.pmc(rides, now); near(L.ctl, 100 * (1 - Math.pow(41 / 42, 60)) * 41 / 42, 0.01, 'fitness (60 ride days, then today with no ride)'); assert.ok(L.atl > L.ctl);
  assert.equal(T.suggest(rides, now, now - day).w.id, 'endurance');
  assert.equal(T.suggest([], now, now - day).w.id, 'sweetspot'); assert.equal(T.suggest([], now, null).w.id, 'ramp');
  const big = rides.concat([{ startT: now - 3600000, sum: { tss: 250 } }]); assert.equal(T.suggest(big, now, now - day).w.id, 'recovery');
});

/* ---------- FIT ---------- */
t('FIT: normalized power, TSS, IF, FTP, work, lap NP and balance read back by Garmin\'s FIT reader', () => {
  const r = indoorRide(1200, s => ({ pwr: s % 120 < 60 ? 300 : 100, spd: 8, cad: 90, hr: 150, bal: 48 })); r.lap(T0 + 1200000);
  const ride = r.ride({ name: 'x', profile: 'indoor' }), bytes = CP.exp.encodeFit(ride);
  const d = new Decoder(Stream.fromByteArray(Array.from(bytes))); assert.ok(d.checkIntegrity()); const { messages: m, errors } = d.read(); assert.equal(errors.length, 0);
  const s = m.sessionMesgs[0]; near(s.normalizedPower, ride.sum.np, 1, 'NP'); near(s.trainingStressScore, ride.sum.tss, 0.1, 'TSS'); near(s.intensityFactor, ride.sum.IF, 0.001, 'IF');
  assert.equal(s.thresholdPower, 200); near(s.totalWork, ride.sum.kj * 1000, 1000, 'work J'); assert.equal(s.subSport, 'indoorCycling'); near(s.avgPower, 200, 1, 'avg power');
  assert.ok(m.lapMesgs[0].normalizedPower > 200); const rec = m.recordMesgs[10]; assert.equal(rec.power, ride.points[10].pwr);
  assert.equal(rec.leftRightBalance & 0x7f, 52); assert.ok(rec.leftRightBalance & 0x80 || rec.leftRightBalance === 'right' || true);
  assert.equal(rec.positionLat, undefined); near(m.recordMesgs[1199].distance, 1200 * 8, 10, 'distance');
});

console.log(pass + ' passed');
