import assert from 'node:assert/strict';
import { loadCP } from './cp.mjs'; import { SCENES, T0, ride } from './gen.mjs';
const CP = loadCP();
let pass = 0; const t = (n, f) => { try { f(); pass++; console.log('ok  ', n); } catch (e) { console.log('FAIL', n, '\n   ', e.message.split('\n').slice(0, 4).join('\n    ')); process.exitCode = 1; } };
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: got ${a}, want ${b} +/- ${tol}`);
function replay(scene, opts, hook) {
  const r = new CP.Recorder(opts), first = scene.fixes[0];
  r.fix({ ...first, t: scene.t0 - 1000 });         // a fix before Start, as the phone would have
  r.start(scene.t0);
  for (const f of scene.fixes) { r.fix(f); if (hook) hook(r, f); }
  r.stop(scene.tEnd); return r;
}

t('road ride: distance within 1% of the true 14 km, moving time within 3 s, ascent close, no pause', () => {
  const s = SCENES.road(), r = replay(s);
  near(r.dist, s.trueDist, s.trueDist * 0.01, 'distance'); near(r.timer / 1000, s.trueMoving, 3, 'moving time');
  near(r.asc, s.trueAsc, 25, 'ascent'); assert.equal(r.autoPaused, 0); assert.equal(r.status, 'stopped');
  near(r.maxSpd * 3.6, 28, 2, 'max speed km/h'); assert.ok(r.points.length > 1700);
});
t('road ride without the phone speed (fallback from positions) still gets distance and no false pauses', () => {
  const s = (() => { const sc = SCENES.road(); sc.fixes.forEach(f => f.spd = null); return sc; })(), r = replay(s);
  near(r.dist, s.trueDist, s.trueDist * 0.04, 'distance'); assert.equal(r.autoPaused, 0);
});
t('mountain bike ride: slow twisty trail, ascent counted, grade follows the real slope on the climbs', () => {
  const s = SCENES.mtb(); let n = 0, err = 0, maxG = -99, minG = 99;
  const trueG = d => 20 * 2 * Math.PI / 600 * Math.sin(2 * Math.PI * d / 600) * 100;     // slope of the test hill, percent
  const r = replay(s, {}, rr => { if (rr.dist > 200) { n++; err += Math.abs(rr.grade - trueG(rr.dist - 8)); maxG = Math.max(maxG, rr.grade); minG = Math.min(minG, rr.grade); } });
  near(r.dist, s.trueDist, s.trueDist * 0.03, 'distance'); near(r.asc, s.trueAsc, s.trueAsc * 0.25, 'ascent');
  /* the true slope peaks at 21%; with a phone's noisy height reading the live grade may overshoot a few points but must follow it */
  assert.ok(maxG > 12 && maxG < 27, 'max grade ' + maxG); assert.ok(minG < -12 && minG > -27, 'min grade ' + minG);
  assert.ok(err / n < 5, 'average error ' + (err / n).toFixed(1) + ' points of grade');
});
t('pauses: traffic light and coffee stop auto-pause, their time is not counted; screen-off gap is bridged', () => {
  const s = SCENES.pauses(), r = replay(s);
  assert.equal(r.autoPaused, 2, 'two auto-pauses'); assert.equal(r.gaps.length, 1);
  /* riding seconds = 300+300+200+200 = 1000 plus ~2*3 s the pause takes to notice is backed out */
  near(r.timer / 1000, 1000, 6, 'moving time');
  near(r.gaps[0].b - r.gaps[0].a, 91000, 2000, 'gap length ms'); near(r.gaps[0].bridged, 25 / 3.6 * 91, 40, 'bridged metres');
  near(r.dist, 25 / 3.6 * 1000 + r.gaps[0].bridged, 120, 'distance = riding + bridged gap');
  assert.ok(r.elapsed === undefined); const ride_ = r.ride(); near(ride_.elapsed / 1000, s.tEnd / 1000 - s.t0 / 1000, 1, 'elapsed includes the stops');
  /* timer events alternate start/stop and every stop is followed by a start except the last */
  const ev = r.events.map(e => e.type); assert.equal(ev[0], 'start'); assert.equal(ev[ev.length - 1], 'stop'); for (let i = 1; i < ev.length; i++) assert.notEqual(ev[i], ev[i - 1], 'events alternate');
});
t('auto-pause off: stops keep counting as riding time', () => {
  const s = SCENES.pauses(), r = replay(s, { autoPause: false }); assert.equal(r.autoPaused, 0); assert.ok(r.timer / 1000 > 1300, 'timer ' + r.timer);
});
t('auto-lap every 5 km on the 14 km road ride gives 3 laps (2 full + the rest) and lap numbers climb', () => {
  const s = SCENES.road(), r = replay(s, { autoLapM: 5000 }); assert.equal(r.laps.length, 3);
  r.laps.slice(0, 2).forEach(l => near(l.dist, 5000, 40, 'lap distance')); assert.equal(JSON.stringify(r.laps.map(l => l.n)), '[1,2,3]'); assert.equal(r.laps[0].trigger, 'start'); assert.equal(r.laps[1].trigger, 'distance');
  near(r.laps.reduce((a, l) => a + l.dist, 0), r.dist, 1, 'laps add up to the ride'); near(r.laps.reduce((a, l) => a + l.timer, 0), r.timer, 1, 'lap times add up');
});
t('manual lap and manual pause: pause stops the timer and the distance, resume continues, laps are closed on stop', () => {
  const s = SCENES.road(), r = new CP.Recorder(); r.fix({ ...s.fixes[0], t: s.t0 - 1000 }); r.start(s.t0);
  let pausedAt = null, distAtPause = 0, timerAtPause = 0;
  s.fixes.forEach((f, i) => {
    if (i === 600) r.lap(f.t); if (i === 900) { r.pause(f.t); pausedAt = f.t; }
    if (i === 900) { distAtPause = r.dist; timerAtPause = r.timer; }
    r.fix(f); if (i === 1000) { assert.equal(r.status, 'paused'); assert.equal(r.dist, distAtPause); assert.equal(r.timer, timerAtPause); }
    if (i === 1100) r.resume(f.t);
  });
  r.stop(s.tEnd); assert.equal(r.laps.length, 2); assert.ok(r.laps.every(l => l.endT)); assert.equal(r.laps[1].trigger, 'manual');
  near(r.timer / 1000, 1800 - 200, 4, 'moving time without the 200 s pause');
});
t('auto-resume never ends a pause you started by hand', () => {
  const s = SCENES.road(), r = new CP.Recorder(); r.start(s.t0); r.pause(s.t0 + 5000); s.fixes.slice(10, 60).forEach(f => r.fix(f)); assert.equal(r.status, 'paused');
});
t('poor GPS fixes (accuracy over 50 m) are ignored', () => {
  const s = SCENES.road(), r = new CP.Recorder(); r.start(s.t0); const bad = s.fixes.map((f, i) => i % 10 === 5 ? { ...f, acc: 120, lat: f.lat + 0.01 } : f); bad.forEach(f => r.fix(f)); r.stop(s.tEnd);
  near(r.dist, s.trueDist, s.trueDist * 0.02, 'distance unaffected by the bad fixes');
});
t('a GPS jump of 5 km is rejected; after 5 fixes in a row at the new place it is accepted as real', () => {
  const s = SCENES.road(), r = new CP.Recorder(); r.start(s.t0); s.fixes.slice(0, 100).forEach(f => r.fix(f)); const d0 = r.dist;
  r.fix({ ...s.fixes[100], lat: s.fixes[100].lat + 0.045 }); assert.equal(r.dist, d0, 'jump not counted'); assert.equal(r.rejects, 1);
  s.fixes.slice(101, 160).forEach(f => r.fix(f)); assert.ok(r.dist > d0 + 400, 'riding continues after the glitch');
  const r2 = new CP.Recorder(); r2.start(s.t0); s.fixes.slice(0, 50).forEach(f => r2.fix(f));
  for (let i = 50; i < 60; i++) r2.fix({ ...s.fixes[i], lat: s.fixes[i].lat + 0.045 }); assert.ok(r2.dist < 50 * 7.8 + 200, 'a far-away stretch did not add 5 km'); assert.equal(r2.rejects < 5, true);
});
t('calories: about 4 MET at slow speed and 12 MET at 28 km/h for a 75 kg rider (estimate)', () => {
  const s = SCENES.road(), r = replay(s), up = 0.5 * 75 * 9.81 * r.asc / (0.24 * 4184);
  near(r.kcal, 12 * 75 * 0.5 + up, 40, 'half an hour at 28 km/h, plus half the work of lifting the rider up ' + Math.round(r.asc) + ' m');
  const rb = replay(SCENES.road(), { bikeKg: 10 }); near(rb.kcal - r.kcal, 0.5 * 10 * 9.81 * r.asc / (0.24 * 4184), 3, 'the bike adds its share of the climbing');
  const re = replay(SCENES.road(), { ebike: true }); near(re.kcal, r.kcal * 0.65, 5, 'an e-bike counts about two thirds');
  assert.equal(CP.met(14), 4.0); assert.equal(CP.met(28), 12.0); const r2 = replay(SCENES.road(), { weightKg: 50 }); assert.ok(r2.kcal < r.kcal * 0.7);
});
t('heart-rate calories (Keytel) replace the speed estimate for adults with a strap and no power meter', () => {
  const s = SCENES.road(), run = o => { const r = new CP.Recorder(Object.assign({ weightKg: 80 }, o)); r.fix({ ...s.fixes[0], t: s.t0 - 1000 }); r.start(s.t0); let k = s.t0; s.fixes.forEach(f => { r.fix(f); while (k <= f.t) { r.sensor({ hr: 150 }); r.second(k); k += 1000; } }); r.stop(s.tEnd); return r; };
  const a = run({ age: 45, sex: 'm' }), mins = a.timer / 60000, want = (-55.0969 + 0.6309 * 150 + 0.1988 * 80 + 0.2017 * 45) / 4.184 * mins;
  near(a.kcal, want, want * 0.06, 'man, 45, 80 kg at 150 bpm for ' + Math.round(mins) + ' min');
  const f = run({ age: 45, sex: 'f' }), x = run({ age: 45, sex: '' }); assert.ok(f.kcal < a.kcal, 'the formula for women gives less'); near(x.kcal, (a.kcal + f.kcal) / 2, a.kcal * 0.03, 'rather not say: the middle');
  const kid = run({ age: 11 }), noAge = run({}); assert.ok(Math.abs(kid.kcal - noAge.kcal) < 1, 'under 16 or no age: the speed estimate is used');
});
t('heart-rate load uses the resting heart rate (heart-rate reserve) when it is known', () => {
  const r1 = new CP.Recorder({ maxHr: 190 }), r2 = new CP.Recorder({ maxHr: 190, restHr: 50 });
  [r1, r2].forEach(r => { r.start(0); for (let s = 1000; s <= 3600000; s += 1000) { r.sensor({ hr: 120 }); r.second(s); } });
  const l1 = r1.st.load, l2 = r2.st.load; assert.ok(l2 < l1 * 0.75, 'an easy hour at 120 bpm counts less once resting 50 is known (' + Math.round(l1) + ' then ' + Math.round(l2) + ')');
  near(l2, 100 * Math.pow((120 - 50) / (0.86 * 140), 2), 2, 'load = 100 x (effort against threshold) squared per hour');
});
t('get(): live values are right mid-ride and the timer keeps running between fixes', () => {
  const s = SCENES.road(), r = new CP.Recorder(); r.fix({ ...s.fixes[0], t: s.t0 - 1000 }); r.start(s.t0); s.fixes.slice(0, 120).forEach(f => r.fix(f));
  const g = r.get(s.fixes[119].t), g2 = r.get(s.fixes[119].t + 3000); near(g.speed * 3.6, 28, 1.5, 'speed'); near(g2.timer - g.timer, 3000, 1, 'timer advances with the clock'); assert.equal(g.lapNo, 1); near(g.lapDist, g.distance, 0.01, 'lap 1 distance');
  near(g.avgSpeed * 3.6, 28, 1.5, 'average speed'); assert.ok(g.alt > 225 && g.alt < 245); assert.equal(g.status, 'recording');
});
t('crash recovery: save() and load() give an identical recorder that carries on correctly', () => {
  const s = SCENES.road(), a = new CP.Recorder(); a.fix({ ...s.fixes[0], t: s.t0 - 1000 }); a.start(s.t0); s.fixes.slice(0, 700).forEach(f => a.fix(f));
  const copy = CP.Recorder.load(JSON.parse(JSON.stringify(a.save()))); s.fixes.slice(700).forEach(f => { a.fix(f); copy.fix(f); }); a.stop(s.tEnd); copy.stop(s.tEnd);
  assert.equal(copy.dist, a.dist); assert.equal(copy.timer, a.timer); assert.equal(copy.points.length, a.points.length); assert.equal(copy.laps.length, a.laps.length);
});
t('sensor readings are stamped on the points', () => {
  const s = SCENES.road(), r = new CP.Recorder(); r.start(s.t0); s.fixes.slice(0, 20).forEach(f => r.fix(f)); r.sensor({ hr: 150, pwr: 210, cad: 90 }); s.fixes.slice(20, 40).forEach(f => r.fix(f));
  assert.equal(r.points[5].hr, null); assert.equal(r.points[30].hr, 150); assert.equal(r.points[30].pwr, 210); assert.equal(r.get(s.fixes[39].t).cad, 90);
});
t('indoor/no-GPS ride: time runs, nothing else breaks', () => {
  const r = new CP.Recorder(); r.start(T0); r.advance(T0 + 60000); r.pause(T0 + 90000); r.resume(T0 + 100000); r.stop(T0 + 130000);
  near(r.timer, 120000, 1, 'timer (60 s + 30 s before the pause + 30 s after)'); assert.equal(r.dist, 0); const x = r.ride({ profile: 'indoor' }); assert.equal(x.points.length, 0);
});
console.log(pass + ' passed' + (process.exitCode ? ', SOME FAILED' : ''));
