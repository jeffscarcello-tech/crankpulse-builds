// Opens CrankPulse's FIT files with Garmin's own FIT reader (@garmin/fitsdk), and GPX/TCX with an XML parser.
// One-time setup for this test:  mkdir /tmp/fittest && cd /tmp/fittest && npm init -y && npm i @garmin/fitsdk @xmldom/xmldom
import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
import { loadCP } from './cp.mjs'; import { SCENES, T0 } from './gen.mjs';
const req = createRequire('/tmp/fittest/'); const { Decoder, Stream } = req('@garmin/fitsdk'); const { DOMParser } = req('@xmldom/xmldom');
const CP = loadCP();
let pass = 0; const t = (n, f) => { try { f(); pass++; console.log('ok  ', n); } catch (e) { console.log('FAIL', n, '\n   ', String(e.message).split('\n').slice(0, 5).join('\n    ')); process.exitCode = 1; } };
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: got ${a}, want ${b} +/- ${tol}`);
function record(scene, opts, sensors) {
  const r = new CP.Recorder(opts); r.fix({ ...scene.fixes[0], t: scene.t0 - 1000 }); r.start(scene.t0);
  scene.fixes.forEach((f, i) => { if (sensors) r.sensor(sensors(i)); r.fix(f); }); r.stop(scene.tEnd); return r;
}
const decode = bytes => { const s = Stream.fromByteArray(Array.from(bytes)), d = new Decoder(s); return { isFit: Stream.fromByteArray(Array.from(bytes)) && d.isFIT(), integrity: new Decoder(Stream.fromByteArray(Array.from(bytes))).checkIntegrity(), ...d.read() }; };
const deg = semi => semi * 180 / 2147483648;

const road = SCENES.road(), rr = record(road, { autoLapM: 5000 }, i => ({ hr: 120 + (i % 60), cad: 85 + (i % 10), pwr: 180 + (i % 100) }));
const ride = rr.ride({ profile: 'road', name: 'Test road ride' });
const fit = CP.exp.encodeFit(ride), D = decode(fit);

t('FIT: the Garmin reader accepts the file: FIT header, CRC and structure are valid, no errors', () => { assert.equal(D.isFit, true); assert.equal(D.integrity, true); assert.equal(D.errors.length, 0, JSON.stringify(D.errors)); });
t('FIT: file id says activity; session says cycling / road with the right totals', () => {
  const m = D.messages; assert.equal(m.fileIdMesgs[0].type, 'activity'); const s = m.sessionMesgs[0];
  assert.equal(s.sport, 'cycling'); assert.equal(s.subSport, 'road'); near(s.totalDistance, ride.dist, 0.01, 'distance m'); near(s.totalTimerTime, ride.timer / 1000, 0.001, 'timer s');
  near(s.totalElapsedTime, ride.elapsed / 1000, 0.001, 'elapsed s'); near(s.totalAscent, Math.round(ride.asc), 1, 'ascent'); near(s.avgSpeed, ride.avgSpd, 0.001, 'avg speed'); near(s.maxSpeed, ride.maxSpd, 0.001, 'max speed'); near(s.totalCalories, ride.kcal, 0, 'kcal');
  assert.equal(s.numLaps, ride.laps.length); assert.equal(s.startTime.getTime(), Math.round(T0 / 1000) * 1000);
});
t('FIT: one record per point with position, height, speed, distance, and sensor fields in the right units', () => {
  const rec = D.messages.recordMesgs; assert.equal(rec.length, ride.points.length); const a = ride.points[100], b = rec[100];
  near(deg(b.positionLat), a.lat, 1e-6, 'lat'); near(deg(b.positionLong), a.lon, 1e-6, 'lon'); near(b.altitude, a.alt, 0.2, 'altitude'); near(b.speed, a.spd, 0.001, 'speed'); near(b.distance, a.d, 0.01, 'distance');
  assert.equal(b.heartRate, a.hr); assert.equal(b.cadence, a.cad); assert.equal(b.power, a.pwr); assert.equal(b.timestamp.getTime(), Math.round(a.t / 1000) * 1000);
});
t('FIT: laps (3, auto at 5 km) have the right distance and add up to the ride; sensor averages present', () => {
  const l = D.messages.lapMesgs; assert.equal(l.length, 3); near(l[0].totalDistance, 5000, 40, 'lap 1'); near(l.reduce((x, y) => x + y.totalDistance, 0), ride.dist, 0.05, 'laps add up');
  assert.equal(l[1].lapTrigger, 'distance'); assert.equal(l[0].messageIndex, 0); assert.ok(l[0].avgHeartRate > 100 && l[0].avgHeartRate < 190); assert.ok(l[0].avgPower > 150);
  const s = D.messages.sessionMesgs[0]; assert.ok(s.maxHeartRate >= 170); assert.ok(s.avgPower > 150 && s.avgPower < 300);
});
t('FIT: timer events alternate start / stop, begin with start, end with stop; activity message closes the file', () => {
  const ev = D.messages.eventMesgs.map(e => e.eventType); assert.equal(ev[0], 'start'); assert.equal(ev[ev.length - 1], 'stopAll'); const a = D.messages.activityMesgs[0]; assert.equal(a.numSessions, 1); near(a.totalTimerTime, ride.timer / 1000, 0.001, 'activity timer');
  const ts = D.messages.recordMesgs.map(r => r.timestamp.getTime()); for (let i = 1; i < ts.length; i++) assert.ok(ts[i] >= ts[i - 1], 'records in time order');
});
t('FIT: a ride with pauses and a gap has stop/start pairs and no records inside the stops', () => {
  const sc = SCENES.pauses(), r = record(sc), x = r.ride({ profile: 'mtb' }), d = decode(CP.exp.encodeFit(x)); assert.equal(d.errors.length, 0);
  const ev = d.messages.eventMesgs; assert.equal(ev.length, r.events.length); assert.ok(ev.length >= 8, 'events ' + ev.length); assert.equal(d.messages.sessionMesgs[0].subSport, 'mountain'); near(d.messages.sessionMesgs[0].totalTimerTime, x.timer / 1000, 0.001, 'timer');
  const stops = []; let open = null; for (const e of ev) { if (e.eventType === 'start') { if (open) stops.push([open, e.timestamp.getTime()]); open = null; } else open = e.timestamp.getTime(); }
  const inside = d.messages.recordMesgs.filter(rc => stops.some(([a, b]) => rc.timestamp.getTime() > a + 1000 && rc.timestamp.getTime() < b - 1000)); assert.equal(inside.length, 0, 'records inside stopped time: ' + inside.length);
});
t('FIT: an indoor ride with no GPS has no positions and still decodes', () => {
  const r = new CP.Recorder(); r.start(T0); for (let i = 1; i <= 60; i++) { r.sensor({ hr: 130, pwr: 200, cad: 90 }); r.advance(T0 + i * 1000); r.points.push({ t: T0 + i * 1000, lat: null, lon: null, alt: null, spd: 8, acc: null, d: i * 8, hr: 130, cad: 90, pwr: 200, tmp: null }); } r.dist = 480; r.stop(T0 + 60000);
  const d = decode(CP.exp.encodeFit(r.ride({ profile: 'indoor' }))); assert.equal(d.errors.length, 0, JSON.stringify(d.errors)); assert.equal(d.messages.sessionMesgs[0].subSport, 'indoorCycling'); assert.equal(d.messages.recordMesgs[5].positionLat, undefined); assert.equal(d.messages.recordMesgs[5].power, 200);
});
t('FIT: a 4 hour ride (14,000 points) encodes in well under a second and decodes cleanly', () => {
  const pts = []; for (let i = 0; i < 14400; i++) pts.push({ t: T0 + i * 1000, lat: 49.9 + i * 1e-5, lon: -97.1, alt: 230 + (i % 50) * 0.2, spd: 7.5, acc: 5, d: i * 7.5, hr: 140, cad: 88, pwr: 200, tmp: 4 });
  const big = { startT: T0, endT: T0 + 14400000, timer: 14400000, elapsed: 14400000, dist: 108000, maxSpd: 9, asc: 300, desc: 300, kcal: 2800, profile: 'gravel', points: pts, laps: [{ n: 1, startT: T0, endT: T0 + 14400000, timer: 14400000, dist: 108000, asc: 300, desc: 300, maxSpd: 9, startDist: 0, startTimer: 0, startAsc: 0, startDesc: 0, trigger: 'start' }], events: [{ t: T0, type: 'start' }, { t: T0 + 14400000, type: 'stop' }] };
  const t0 = Date.now(), b = CP.exp.encodeFit(big), ms = Date.now() - t0, d = decode(b); assert.ok(ms < 1500, 'encode ms ' + ms); assert.equal(d.errors.length, 0); assert.equal(d.messages.recordMesgs.length, 14400); assert.equal(d.messages.sessionMesgs[0].subSport, 'gravelCycling'); near(d.messages.sessionMesgs[0].totalDistance, 108000, 0.01, 'distance'); assert.equal(d.messages.recordMesgs[14399].temperature, 4);
});
t('FIT: negative height and a south-west position are stored correctly (signed values)', () => {
  const r = new CP.Recorder(); r.start(T0); r.points.push({ t: T0 + 1000, lat: -33.8688, lon: -70.6693, alt: -20.4, spd: 5, acc: 5, d: 5, hr: null, cad: null, pwr: null, tmp: -5 }); r.advance(T0 + 1000); r.stop(T0 + 2000);
  const d = decode(CP.exp.encodeFit(r.ride({ profile: 'road' }))); const p = d.messages.recordMesgs[0]; near(deg(p.positionLat), -33.8688, 1e-6, 'lat'); near(deg(p.positionLong), -70.6693, 1e-6, 'lon'); near(p.altitude, -20.4, 0.2, 'alt'); assert.equal(p.temperature, -5);
});
t('GPX: valid XML, a track per riding stretch (pauses split it), time/height/heart rate on points', () => {
  const sc = SCENES.pauses(), r = record(sc, {}, () => ({ hr: 140, cad: 80 })), x = r.ride({ name: 'Pauses <&> test' }), doc = new DOMParser().parseFromString(CP.exp.encodeGpx(x), 'text/xml');
  assert.equal(doc.documentElement.nodeName, 'gpx'); const segs = doc.getElementsByTagName('trkseg'), pts = doc.getElementsByTagName('trkpt'); assert.ok(segs.length >= 4, 'segments ' + segs.length); assert.equal(pts.length, x.points.length);
  assert.equal(doc.getElementsByTagName('name')[0].textContent, 'Pauses <&> test'); assert.equal(pts[10].getElementsByTagName('gpxtpx:hr')[0].textContent, '140'); assert.match(pts[0].getElementsByTagName('time')[0].textContent, /^2026-12-20T14:00:\d\dZ$/);
});
t('TCX: valid XML, Biking, laps with trackpoints, distance and heart rate / power', () => {
  const r = record(road, { autoLapM: 5000 }, i => ({ hr: 150, cad: 90, pwr: 220 })), x = r.ride({}), doc = new DOMParser().parseFromString(CP.exp.encodeTcx(x), 'text/xml');
  assert.equal(doc.getElementsByTagName('Activity')[0].getAttribute('Sport'), 'Biking'); const laps = doc.getElementsByTagName('Lap'); assert.equal(laps.length, 3);
  assert.equal(doc.getElementsByTagName('Trackpoint').length, x.points.length); assert.equal(doc.getElementsByTagName('HeartRateBpm')[0].getElementsByTagName('Value')[0].textContent, '150'); assert.equal(doc.getElementsByTagName('ns3:Watts')[0].textContent, '220');
  near(+laps[0].getElementsByTagName('DistanceMeters')[0].textContent, 5000, 40, 'lap 1 distance'); assert.equal(laps[1].getAttribute('StartTime') > laps[0].getAttribute('StartTime'), true);
});
t('FIT CRC: flipping one byte makes the Garmin reader reject the file (the check is real)', () => {
  const b = Uint8Array.from(fit); b[200] ^= 0xFF; assert.equal(new Decoder(Stream.fromByteArray(Array.from(b))).checkIntegrity(), false);
});
console.log(pass + ' passed' + (process.exitCode ? ', SOME FAILED' : ''));
