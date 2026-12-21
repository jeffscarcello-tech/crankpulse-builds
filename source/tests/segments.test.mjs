// Segments (js/segments.js): cutting a segment out of a ride, finding a segment in a ride, and XP and levels.
import assert from 'node:assert/strict';
import { loadCP } from './cp.mjs';
const CP = loadCP(['util.js', 'geo.js', 'segments.js']); const S = CP.segs;
let pass = 0; const t = (n, f) => { try { f(); pass++; console.log('ok  ', n); } catch (e) { console.log('FAIL', n, '\n   ', String(e.message).split('\n').slice(0, 5).join('\n    ')); process.exitCode = 1; } };

/* a ride along a straight road heading east from (49.9, -97.1), one point a second at a set speed (m/s) */
const M_LON = 1 / (111320 * Math.cos(49.9 * Math.PI / 180));
function road(fromM, toM, v, t0, opts) {
  const o = opts || {}, pts = []; let t = t0 || 0;
  for (let x = fromM; x <= toM; x += v) { pts.push({ t, lat: 49.9 + (o.off || 0) / 111320, lon: -97.1 + x * M_LON }); t += 1000; }
  return pts;
}
const seg = (a, b) => ({ pts: [[49.9, -97.1 + a * M_LON], [49.9, -97.1 + (a + b) / 2 * M_LON], [49.9, -97.1 + b * M_LON]].concat([]), dist: b - a });
const segFull = (a, b) => { const p = []; for (let x = a; x <= b; x += 50) p.push([49.9, -97.1 + x * M_LON]); return { pts: p, dist: b - a }; };

t('cut: a stretch of a ride becomes points every ~20 m, its length and time', () => {
  const r = road(0, 2000, 5), c = S.cut(r, 40, 240);            // 200 s at 5 m/s = 1000 m
  assert.ok(Math.abs(c.dist - 1000) < 5, 'length ' + c.dist); assert.equal(c.t, 200000);
  assert.ok(c.pts.length >= 35 && c.pts.length <= 55, 'points ' + c.pts.length);
  assert.ok(c.pts.every(p => p.length === 2 && String(p[0]).split('.')[1].length <= 6), 'rounded to 6 decimals');
  assert.equal(S.cut(r, 10, 10), null); assert.equal(S.cut(r, 10, 99999), null);
});
t('cut: very long stretches are kept to 500 points', () => { const r = road(0, 60000, 10), c = S.cut(r, 0, r.length - 1); assert.ok(c.pts.length <= 500, c.pts.length); assert.ok(Math.abs(c.dist - 60000) < 200); });
t('match: riding the segment gives its time', () => {
  const r = road(0, 3000, 5), s = segFull(1000, 2000), tm = S.match(s, r);
  assert.ok(Math.abs(tm - 200000) <= 2000, 'time ' + tm);
});
t('match: a few metres off to the side still counts (GPS wander)', () => { const r = road(0, 3000, 5, 0, { off: 12 }); assert.ok(S.match(segFull(1000, 2000), r) > 0); });
t('match: riding it the wrong way does not count', () => { const r = road(0, 3000, 5).map((p, i, a) => Object.assign({}, a[a.length - 1 - i], { t: p.t })); assert.equal(S.match(segFull(1000, 2000), r), null); });
t('match: a ride that never gets there, or stops halfway, does not count', () => {
  assert.equal(S.match(segFull(1000, 2000), road(0, 900, 5)), null);
  assert.equal(S.match(segFull(1000, 2000), road(0, 1600, 5)), null);
  assert.equal(S.match(segFull(1000, 2000), road(0, 3000, 5, 0, { off: 300 })), null, 'a parallel road 300 m away');
});
t('match: start and end on the road but skipping the middle (a shortcut) does not count', () => {
  const r = road(0, 1000, 5).concat(road(2000, 3000, 5, 300000));   // jumps from 1000 m to 2000 m
  // the middle check: segment points at 1/3 and 2/3 are never passed
  assert.equal(S.match(segFull(1000, 2000), r), null);
});
t('match: twice in one ride gives the faster time', () => {
  const lap1 = road(0, 3000, 5), back = road(0, 0, 5, lap1[lap1.length - 1].t + 60000), lap2 = road(0, 3000, 8, back[0].t + 1000);
  const tm = S.match(segFull(1000, 2000), lap1.concat(lap2)); assert.ok(Math.abs(tm - 125000) <= 2000, 'time ' + tm);
});
t('match: no GPS, or a broken segment, gives nothing', () => { assert.equal(S.match(segFull(0, 500), [{ t: 0 }, { t: 1000 }]), null); assert.equal(S.match({ pts: [[1, 1]], dist: 0 }, road(0, 100, 5)), null); assert.equal(S.match(null, road(0, 100, 5)), null); });
t('match: a 3-point segment (start, middle, end) works too', () => { const tm = S.match(seg(500, 1500), road(0, 2000, 4)); assert.ok(Math.abs(tm - 250000) <= 2000, 'time ' + tm); });
t('XP: same sum as the server: 10 a ride, 1 a km, 1 per 10 m up, 20 a workout, 50 an FTP test', () => {
  assert.equal(S.xp([]), 0);
  assert.equal(S.xp([{ dist: 25000, asc: 300 }]), 10 + 25 + 30);
  assert.equal(S.xp([{ dist: 0, asc: 0, workout: 'Sweet spot' }, { dist: 0, workout: 'FTP test', workoutTest: 'ramp' }]), 2 * 10 + 2 * 20 + 50);
});
t('levels: level 2 at 100 XP, 3 at 300, 4 at 600; progress to the next', () => {
  assert.equal(S.level(0).level, 1); assert.equal(S.level(99).level, 1); assert.equal(S.level(100).level, 2); assert.equal(S.level(299).level, 2); assert.equal(S.level(300).level, 3); assert.equal(S.level(600).level, 4);
  const l = S.level(150); assert.equal(l.from, 100); assert.equal(l.to, 300);
  // the server's rule: the largest L with 50*(L-1)*L <= xp
  for (const x of [0, 1, 99, 100, 101, 5000, 12345]) { let L = 1; while (50 * L * (L + 1) <= x) L++; assert.equal(S.level(x).level, L); }
});
console.log(pass + ' passed');
