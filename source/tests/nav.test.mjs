// Navigation (js/nav.js): reading GPX, TCX and FIT routes, turns from the shape, following a route (turn calls,
// off course, back on, finish, a road that crosses itself), climbs (ClimbPro) and ways to make routes.
import assert from 'node:assert/strict';
import { loadCP } from './cp.mjs';
const CP = loadCP(['util.js', 'geo.js', 'recorder.js', 'export.js', 'nav.js']); const N = CP.nav;
let pass = 0; const t = (n, f) => { try { f(); pass++; console.log('ok  ', n); } catch (e) { console.log('FAIL', n, '\n   ', String(e.stack || e.message).split('\n').slice(0, 6).join('\n    ')); process.exitCode = 1; } };

/* a grid in metres around (49.9, -97.1): x east, y north */
const LAT0 = 49.9, LON0 = -97.1, KX = 111320 * Math.cos(LAT0 * Math.PI / 180), KY = 110540;
const ll = (x, y) => [LAT0 + y / KY, LON0 + x / KX];
const line = (pts, step = 10) => { const out = []; for (let k = 0; k < pts.length - 1; k++) { const [a, b] = [pts[k], pts[k + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / step)); for (let i = 0; i < n; i++) out.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, a[2] != null ? a[2] + (b[2] - a[2]) * i / n : null]); } const z = pts[pts.length - 1]; out.push([z[0], z[1], z[2]]); return out; };
const toLL = P => P.map(p => ll(p[0], p[1]).concat([p[2] == null ? null : p[2]]));
/* east 1 km, right (south) 1 km, left (east) 1 km */
const ZIG = toLL(line([[0, 0, 200], [1000, 0, 200], [1000, -1000, 200], [2000, -1000, 200]]));
const gpxOf = (P, name, kind = 'trk') => '<?xml version="1.0"?><gpx version="1.1" creator="t" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>Meta</name></metadata><' + kind + '><name>' + name + '</name>' + (kind === 'trk' ? '<trkseg>' : '') + P.map(p => '<' + (kind === 'trk' ? 'trkpt' : 'rtept') + ' lat="' + p[0].toFixed(7) + '" lon="' + p[1].toFixed(7) + '">' + (p[2] != null ? '<ele>' + p[2] + '</ele>' : '') + '</' + (kind === 'trk' ? 'trkpt' : 'rtept') + '>').join('') + (kind === 'trk' ? '</trkseg>' : '') + '</' + kind + '></gpx>';

t('GPX track: points, heights, length, name', () => {
  const r = N.parse(gpxOf(ZIG, 'Zig &amp; zag'));
  assert.equal(r.name, 'Zig & zag'); assert.ok(Math.abs(r.len - 3000) < 15, 'length ' + r.len); assert.equal(r.hasEle, true); assert.equal(r.pts[0][2], 200);
});
t('GPX route points (rtept) and a file with no heights', () => { const r = N.parse(gpxOf(ZIG.map(p => [p[0], p[1], null]), 'R', 'rte')); assert.equal(r.hasEle, false); assert.equal(r.climbs.length, 0); assert.ok(r.len > 2900); });
t('turns from the shape: right then left, then the finish', () => {
  const r = N.parse(gpxOf(ZIG, 'Z')); const ty = r.cues.map(c => c.type).join();
  assert.equal(ty, 'right,left,finish'); assert.ok(Math.abs(r.cues[0].d - 1000) < 30, 'first turn at ' + r.cues[0].d); assert.ok(Math.abs(r.cues[1].d - 2000) < 30);
});
t('turns: slight, sharp and U-turn by the size of the bend; gentle curves are not turns', () => {
  const slight = N.make(toLL(line([[0, 0], [1000, 0], [1700, -400]]))).cues[0].type;           // about 30° → no turn
  const bear = N.make(toLL(line([[0, 0], [1000, 0], [1500, -500]]))).cues[0].type;             // 45°
  const sharp = N.make(toLL(line([[0, 0], [1000, 0], [500, -700]]))).cues[0].type;              // about 125°
  const u = N.make(toLL(line([[0, 0], [1000, 0], [1000, -20], [0, -20]]))).cues.map(c => c.type);
  assert.equal(slight, 'finish'); assert.equal(bear, 'slightright'); assert.equal(sharp, 'sharpright'); assert.equal(u[0], 'uturn', u.join());
  let arc = []; for (let a = 0; a <= 90; a += 2) arc.push([Math.sin(a * Math.PI / 180) * 2000, Math.cos(a * Math.PI / 180) * 2000 - 2000]);
  assert.equal(N.make(toLL(line(arc))).cues.length, 1, 'a long sweeping bend is not a turn');
});
t('TCX course with course points (turn names from the file)', () => {
  const tp = ZIG.filter((_, i) => i % 5 === 0).map(p => '<Trackpoint><Position><LatitudeDegrees>' + p[0] + '</LatitudeDegrees><LongitudeDegrees>' + p[1] + '</LongitudeDegrees></Position><AltitudeMeters>' + p[2] + '</AltitudeMeters></Trackpoint>').join('');
  const [a, b] = [ll(1000, 0), ll(1000, -1000)];
  const x = '<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"><Courses><Course><Name>Tcx run</Name><Track>' + tp + '</Track><CoursePoint><Name>Main</Name><Position><LatitudeDegrees>' + a[0] + '</LatitudeDegrees><LongitudeDegrees>' + a[1] + '</LongitudeDegrees></Position><PointType>Right</PointType><Notes>Onto Main St</Notes></CoursePoint><CoursePoint><Name>Pk</Name><Position><LatitudeDegrees>' + b[0] + '</LatitudeDegrees><LongitudeDegrees>' + b[1] + '</LongitudeDegrees></Position><PointType>Left</PointType></CoursePoint></Course></Courses></TrainingCenterDatabase>';
  const r = N.parse(x); assert.equal(r.name, 'Tcx run'); assert.equal(r.cues.map(c => c.type).join(), 'right,left,finish'); assert.equal(r.cues[0].name, 'Onto Main St'); assert.equal(N.say(r.cues[0]), 'Turn right: Onto Main St');
});
t('FIT activity file (our own export) reads back as a route with heights', () => {
  const t0 = Date.UTC(2026, 5, 1, 12), ride = { id: 'x', startT: t0, endT: t0 + 600000, timer: 600000, elapsed: 600000, dist: 3000, asc: 0, desc: 0, kcal: 1, avgSpd: 5, maxSpd: 6, laps: [], points: ZIG.filter((_, i) => i % 2 === 0).map((p, i) => ({ t: t0 + i * 4000, lat: p[0], lon: p[1], alt: p[2], d: i * 20, spd: 5 })) };
  const r = N.parse(CP.exp.encodeFit(ride), 'ride.fit');
  assert.ok(Math.abs(r.len - 3000) < 20, 'length ' + r.len); assert.ok(Math.abs(r.pts[0][2] - 200) < 1, 'height ' + r.pts[0][2]); assert.equal(r.cues.map(c => c.type).join(), 'right,left,finish');
});
t('FIT course file with course points (as Komoot and Ride with GPS send)', () => {
  // a tiny hand-made FIT: file header, definitions and data for record (20) and course_point (32)
  const B = []; const u8 = v => B.push(v & 255), u16 = v => { u8(v); u8(v >> 8); }, u32 = v => { u16(v & 0xFFFF); u16(v >>> 16); }, s32 = v => u32(v >>> 0);
  const semi = d => Math.round(d * 2147483648 / 180);
  u8(0x40); u8(0); u8(0); u16(20); u8(3); [[0, 4, 0x85], [1, 4, 0x85], [2, 2, 0x84]].forEach(f => f.forEach(u8));
  ZIG.filter((_, i) => i % 3 === 0).forEach(p => { u8(0); s32(semi(p[0])); s32(semi(p[1])); u16(Math.round((p[2] + 500) * 5)); });
  u8(0x41); u8(0); u8(0); u16(32); u8(4); [[2, 4, 0x85], [3, 4, 0x85], [5, 1, 0x00], [6, 16, 0x07]].forEach(f => f.forEach(u8));
  [[ll(1000, 0), 7, 'Right on 2nd'], [ll(1000, -1000), 6, 'Left on Elm']].forEach(([p, ty, nm]) => { u8(1); s32(semi(p[0])); s32(semi(p[1])); u8(ty); for (let i = 0; i < 16; i++) u8(i < nm.length ? nm.charCodeAt(i) : 0); });
  const hdr = [14, 0x20, 0x2E, 0x08, B.length & 255, (B.length >> 8) & 255, (B.length >> 16) & 255, 0, 46, 70, 73, 84, 0, 0], all = new Uint8Array(hdr.concat(B, [0, 0]));
  const r = N.parse(all, 'c.fit'); assert.equal(r.cues.map(c => c.type + ':' + c.name).join(), 'right:Right on 2nd,left:Left on Elm,finish:'); assert.ok(r.hasEle);
});
t('a file that is not a route says so', () => { assert.throws(() => N.parse('hello'), /not a route/); assert.throws(() => N.parse('<gpx></gpx>'), /no route/); });

/* ride along a list of [x, y] at v m/s, a fix a second */
function ride(F, path, v, t0 = 0) { const P = line(path, v), evs = []; let st; P.forEach((p, i) => { const q = ll(p[0], p[1]); st = F.update({ lat: q[0], lon: q[1], t: t0 + i * 1000 }); st.ev.forEach(e => evs.push(Object.assign({ x: Math.round(p[0]), y: Math.round(p[1]), i }, e))); }); return { st, evs, n: P.length }; }
t('following: start, turn calls at 500, 150 and 30 m, then the finish', () => {
  const r = N.parse(gpxOf(ZIG, 'Z')), F = new N.Follower(r), { st, evs } = ride(F, [[0, 0], [1000, 0], [1000, -1000], [2000, -1000]], 6);
  const turns = evs.filter(e => e.k === 'turn');
  assert.equal(evs[0].k, 'start');
  assert.deepEqual(turns.map(e => e.cue.type + '@' + e.at).join(), 'right@500,right@150,right@30,left@500,left@150,left@30');
  assert.ok(turns[0].to <= 500 && turns[0].to > 480, 'first call at ' + turns[0].to);
  assert.ok(evs.some(e => e.k === 'nearEnd'), 'says the finish is near'); assert.equal(evs[evs.length - 1].k, 'finish'); assert.equal(st.done, true);
  assert.ok(!evs.some(e => e.k === 'off'), 'never off course');
});
t('following: off course after 8 s more than 50 m away, then back on', () => {
  const r = N.parse(gpxOf(ZIG, 'Z')), F = new N.Follower(r);
  ride(F, [[0, 0], [500, 0]], 6);
  const a = ride(F, [[500, 0], [500, 200], [500, 210]], 3, 100000);             // turns off north up a side road
  const off = a.evs.find(e => e.k === 'off'); assert.ok(off, 'off course'); assert.ok(off.y > 60, 'not before 50 m and 8 s: at ' + off.y + ' m');
  assert.equal(a.st.off, true); assert.ok(a.st.rejoin.m > 150 && a.st.rejoin.m < 220, 'way back ' + a.st.rejoin.m); assert.equal(N.compass(a.st.rejoin.brg), 'south');
  const b = ride(F, [[500, 210], [500, 0], [800, 0]], 6, 200000); assert.ok(b.evs.some(e => e.k === 'back'), 'back on course'); assert.equal(b.st.off, false); assert.ok(Math.abs(b.st.along - 800) < 20, 'along ' + b.st.along);
  const c = new N.Follower(r); ride(c, [[0, 0], [300, 0], [300, 40], [310, 40]], 6); assert.equal(c.off, false, 'a short wobble (under 50 m) is fine');
});
t('following: a road that crosses itself does not jump ahead', () => {
  // a figure-8: east 1 km, then a loop that crosses the first leg at x=500
  const r = N.make(toLL(line([[0, 0], [1000, 0], [1000, 400], [500, 400], [500, -400], [0, -400]])));
  const F = new N.Follower(r), a = ride(F, [[0, 0], [600, 0]], 6);
  assert.ok(Math.abs(a.st.along - 600) < 20, 'along ' + a.st.along + ' (not 2,300 where the route crosses back)');
});
t('following: starting away from the route shows the way to it', () => {
  const r = N.parse(gpxOf(ZIG, 'Z')), F = new N.Follower(r), q = ll(-300, 0), st = F.update({ lat: q[0], lon: q[1], t: 0 });
  assert.equal(st.started, false); assert.ok(Math.abs(st.rejoin.m - 300) < 5); assert.equal(N.compass(st.rejoin.brg), 'east');
});
/* a profile: x in m and height */
const hills = segs => { const P = []; let x = 0, e = 200; P.push([0, 0, e]); for (const [len, g] of segs) { x += len; e += len * g / 100; P.push([x, 0, e]); } return N.make(toLL(line(P, 10))); };
t('climbs: 2 km at 5% is found with length, gain, grade and colour bands', () => {
  const r = hills([[3000, 0], [2000, 5], [1000, -4], [2000, 0]]);
  assert.equal(r.climbs.length, 1); const c = r.climbs[0];
  assert.ok(Math.abs(c.start - 3000) < 80 && Math.abs(c.len - 2000) < 150, 'start ' + c.start + ' len ' + c.len);
  assert.ok(Math.abs(c.gain - 100) < 8, 'gain ' + c.gain); assert.ok(Math.abs(c.grade - 5) < 0.6, 'grade ' + c.grade);
  assert.ok(c.seg.length >= 19 && c.seg.length <= 22, 'segments ' + c.seg.length); assert.ok(c.seg.slice(2, -2).every(s => s.b === 1), 'middle is 3-6%'); assert.equal(c.cat, '4');
  assert.equal(r.asc >= 95 && r.asc <= 110, true, 'ascent ' + r.asc);
});
t('climbs: small bumps and gentle drags are not climbs; a dip under 10 m keeps one climb', () => {
  assert.equal(hills([[1000, 0], [300, 6], [1000, 0]]).climbs.length, 0, '300 m is too short');
  assert.equal(hills([[1000, 0], [3000, 2], [1000, 0]]).climbs.length, 0, '2% is too gentle');
  const r = hills([[500, 0], [1000, 6], [100, -5], [1000, 6], [500, 0]]); assert.equal(r.climbs.length, 1, 'one climb across a 5 m dip'); assert.ok(r.climbs[0].gain > 110);
  const two = hills([[500, 0], [1000, 6], [600, -5], [1000, 6], [500, 0]]); assert.equal(two.climbs.length, 2, 'a 30 m drop splits them');
});
t('climb grades in bands: green under 3%, then 3-6, 6-9, 9-12, 12% and up', () => { assert.deepEqual([0, 2.9, 3, 5.9, 6, 9, 12, 20].map(N.band).join(), '0,0,1,1,2,3,4,4'); });
t('ClimbPro on the ride: the next climb ahead, then distance and height left on it', () => {
  const r = hills([[1000, 0], [1000, 8], [1000, 0]]), F = new N.Follower(r);
  let st = ride(F, [[0, 0], [500, 0]], 6).st; assert.equal(st.climb.on, false); assert.ok(Math.abs(st.climb.to - 500) < 80, 'to ' + st.climb.to);
  st = ride(F, [[500, 0], [1500, 0]], 6, 100000).st; assert.equal(st.climb.on, true); assert.ok(Math.abs(st.climb.left - 500) < 80, 'left ' + st.climb.left); assert.ok(Math.abs(st.climb.gainLeft - 40) < 8, 'gain left ' + st.climb.gainLeft);
  assert.ok(Math.abs(st.grade - 8) < 1, 'grade now ' + st.grade);
});
t('heights along the route for the trainer slope', () => { const r = hills([[1000, 0], [1000, 4]]); assert.ok(Math.abs(N.eleAt(r, 1500) - 220) < 1); assert.ok(Math.abs(N.gradeAt(r, 1500) - 4) < 0.3); assert.ok(Math.abs(N.gradeAt(r, 400)) < 0.3); });
t('a past ride as a route, and back to start (the ride backwards)', () => {
  const pts = ZIG.map((p, i) => ({ t: i * 1000, lat: p[0], lon: p[1], alt: p[2] }));
  const a = N.fromRide({ points: pts, name: 'Loop' }), b = N.fromRide({ points: pts }, 'Back to start', true);
  assert.equal(a.name, 'Loop'); assert.equal(b.src, 'back'); assert.deepEqual(b.pts[0].slice(0, 2), a.pts[a.pts.length - 1].slice(0, 2)); assert.equal(b.cues.map(c => c.type).join(), 'right,left,finish');
  assert.equal(N.fromRide({ points: [{ t: 0 }] }), null);
});
t('round trips: past rides that start near here, about the asked length', () => {
  const here = ll(0, 0), m = [{ id: 'a', hasGps: true, start: ll(200, 0), dist: 31000 }, { id: 'b', hasGps: true, start: ll(9000, 0), dist: 30000 }, { id: 'c', hasGps: true, start: ll(0, 100), dist: 50000 }, { id: 'd', hasGps: true, start: ll(0, 0), dist: 28000 }, { id: 'e', hasGps: false, start: null, dist: 30000 }];
  assert.equal(N.roundTrips(m, here, 30).map(x => x.id).join(), 'a,d');
});
t('storing a route keeps it small and makes the same route again', () => {
  const r = N.parse(gpxOf(ZIG, 'Z')), o = JSON.parse(JSON.stringify(N.pack(r))), r2 = N.unpack(o);
  assert.equal(r2.id, r.id); assert.equal(r2.len, r.len); assert.equal(r2.cues.map(c => c.type).join(), r.cues.map(c => c.type).join()); assert.equal(o.d, undefined);
});
t('road routes: street names kept, the turn at a tapped point worked out, cues survive saving, roundabout words', () => {
  const P = ZIG.filter((_, i) => i % 2 === 0), mid = P.findIndex(p => Math.abs(p[1] - ll(1000, 0)[1]) < 1e-7 && Math.abs(p[0] - ll(1000, 0)[0]) < 1e-6);
  assert.ok(mid > 0); const end = P.length - 1, last = P.findIndex(p => Math.abs(p[0] - ll(1000, -1000)[0]) < 1e-6 && Math.abs(p[1] - ll(1000, -1000)[1]) < 1e-6);
  const j = { pts: P, cues: [{ i: last, type: 'left', name: 'Oak Ave' }, { i: 9999, type: 'left', name: 'gone' }], wp: [mid], dist: 3000 };
  const x = N.road(j); assert.equal(x.cues.length, 2); assert.equal(x.cues[0].type, 'right', 'the tapped corner turns right'); assert.equal(x.cues[1].name, 'Oak Ave');
  const r = N.make(x.pts, { name: 'Road', src: 'drawn', cues: x.cues, road: true }); assert.equal(r.cues.map(c => c.type).join(), 'right,left,finish');
  const r2 = N.unpack(JSON.parse(JSON.stringify(N.pack(r)))); assert.equal(r2.road, true); assert.equal(r2.cues.map(c => c.name).join(), ',Oak Ave,', 'street names kept after saving');
  const st = N.road({ pts: toLL(line([[0, 0], [500, 0], [1000, 0]])), wp: [50], cues: [] }); assert.equal(st.cues.length, 0, 'no turn at a tapped point on a straight road');
  assert.equal(N.say({ type: 'roundabout', name: 'exit 2 onto Main St' }), 'Roundabout: exit 2 onto Main St'); assert.equal(N.road({ pts: [] }), null);
});
t('long files are kept to 6,000 points', () => { const P = toLL(line([[0, 0], [100000, 0]], 5)); const r = N.make(P); assert.ok(r.pts.length <= 6000, r.pts.length); assert.ok(Math.abs(r.len - 100000) < 300); });
console.log(pass + ' passed');
