// Goals, fitness and trophies logic (js/goals.js): weeks, weekly goals, the big-goal plan and outlook, advice,
// zones, best power, trophy tiers, "new trophy" detection and weekly challenges.
import assert from 'node:assert/strict';
import { loadCP } from './cp.mjs';
const CP = loadCP(['util.js', 'training.js', 'goals.js']); const G = CP.goals, DAY = 86400000;
let pass = 0; const t = (n, f) => { try { f(); pass++; console.log('ok  ', n); } catch (e) { console.log('FAIL', n, '\n   ', String(e.message).split('\n').slice(0, 5).join('\n    ')); process.exitCode = 1; } };
const NOW = new Date(2026, 11, 17, 18, 0).getTime();          // Thursday 17 Dec 2026, local time
const ride = (daysAgo, km, mins, extra) => Object.assign({ startT: NOW - daysAgo * DAY - 3600000, dist: km * 1000, timer: mins * 60000, asc: 0, avgSpd: km * 1000 / (mins * 60) }, extra || {});

t('weeks start on Monday, local time', () => { const w = new Date(G.weekStart(NOW)); assert.equal(w.getDay(), 1); assert.equal(w.getHours(), 0); assert.equal(w.getDate(), 14); assert.equal(new Date(G.weekStart(w.getTime())).getDate(), 14, 'Monday maps to itself'); });
t('this week: distance, time and rides; last week is not counted', () => { const L = [ride(0, 30, 60), ride(2, 20, 50), ride(4, 50, 120)]; const w = G.weekOf(L, NOW); assert.equal(w.n, 2); assert.equal(w.dist, 50000); assert.equal(w.time, 110 * 60000); assert.equal(w.long, 30000); });
t('weekly goals: progress for the goals set, skips empty ones, caps at 100%', () => {
  const L = [ride(0, 30, 60), ride(1, 40, 90)], g = G.weekly(L, { km: 50, h: 0, n: 2 }, NOW);
  assert.equal(g.map(x => x.k).join(), 'km,n'); assert.equal(g[0].have, 70); assert.equal(g[0].pct, 1); assert.equal(g[1].pct, 1);
  assert.equal(G.weekly(L, null, NOW).length, 0); });
t('event fitness needed grows with distance and stays in a sane range', () => { assert.equal(G.eventCtl(50), 38); assert.equal(G.eventCtl(100), 55); assert.ok(G.eventCtl(160) > G.eventCtl(100)); assert.equal(G.eventCtl(5), 30); assert.equal(G.eventCtl(1000), 95); });
t('plan: weeks to the date, every 4th week easier, lighter week, goal week last, fitness rises', () => {
  const goal = { kind: 'event', km: 100, date: NOW + 70 * DAY }, p = G.plan(goal, { now: NOW, ctl: 30 });
  assert.equal(p.weeks.length, 11); assert.equal(p.weeks[10].type, 'goal'); assert.equal(p.weeks[9].type, 'taper'); assert.equal(p.weeks[3].type, 'easy'); assert.equal(p.weeks[7].type, 'easy'); assert.equal(p.weeks[0].type, 'build');
  assert.ok(p.weeks[3].tss < p.weeks[2].tss, 'easy week is lighter'); assert.ok(p.weeks[8].ctl > 40, 'fitness goes up: ' + p.weeks[8].ctl);
  assert.ok(p.weeks.every((w, i) => !i || w.start > p.weeks[i - 1].start)); assert.equal(p.now, p.weeks[0]);
  assert.ok(p.weeks.every(w => w.hours > 0 && w.tss >= 90)); });
t('plan: rise per build week is at most 5 fitness points', () => { const p = G.plan({ kind: 'event', km: 200, date: NOW + 21 * DAY }, { now: NOW, ctl: 10 }); const b = p.weeks.filter(w => w.type === 'build'); assert.ok(b.length >= 1); assert.ok(b[0].ctl - 10 <= 5.5, 'rise ' + (b[0].ctl - 10)); });
t('outlook: event far enough away is on track, a big event next week is a stretch; time guess from recent speed', () => {
  const far = G.outlook({ kind: 'event', km: 60, date: NOW + 84 * DAY }, { now: NOW, ctl: 30, speed: 7.5 }); assert.equal(far.status, 'on'); assert.ok(far.time > 2 * 3600000 && far.time < 2.5 * 3600000, 'time ' + far.time / 3600000);
  const near = G.outlook({ kind: 'event', km: 200, date: NOW + 7 * DAY }, { now: NOW, ctl: 20 }); assert.equal(near.status, 'stretch'); assert.equal(near.time, undefined); });
t('outlook: FTP goal uses about 1% a week, capped at 15%', () => {
  const o = G.outlook({ kind: 'ftp', w: 220, date: NOW + 70 * DAY }, { now: NOW, ctl: 40, ftp: 200, kg: 70 }); assert.equal(o.ftp, 220); assert.equal(o.status, 'on');
  const big = G.outlook({ kind: 'ftp', w: 300, date: NOW + 350 * DAY }, { now: NOW, ctl: 40, ftp: 200, kg: 70 }); assert.equal(big.ftp, 230); assert.equal(big.status, 'stretch');
  const wkg = G.outlook({ kind: 'wkg', wkg: 3, date: NOW + 70 * DAY }, { now: NOW, ctl: 40, ftp: 200, kg: 70 }); assert.equal(wkg.wkg, 3.14); assert.equal(wkg.status, 'on'); });
t('advice: test first without an FTP, rest when very tired, long rides for an event, at most 4 tips', () => {
  const a = G.advice({ kind: 'event', km: 100, date: NOW + 70 * DAY }, { now: NOW, ctl: 30, tsb: -30, ftpAt: 0, week: { load: 0, long: 0 }, dayOfWeek: 3 });
  assert.ok(a[0].includes('Ramp test')); assert.ok(a.some(x => x.includes('very tired'))); assert.ok(a.some(x => x.includes('75 km'))); assert.ok(a.length <= 4);
  const f = G.advice({ kind: 'ftp', w: 400, date: NOW + 28 * DAY }, { now: NOW, ctl: 30, tsb: 0, ftpAt: 1, ftp: 200, week: { load: 999 }, dayOfWeek: 1 }); assert.ok(f.some(x => x.includes('Two hard workouts'))); assert.ok(f.some(x => x.includes('big jump'))); });
t('form words match the coaches\' bands', () => { assert.equal(G.form(10), 'Fresh'); assert.equal(G.form(0), 'Balanced'); assert.equal(G.form(-20), 'Building'); assert.equal(G.form(-40), 'Overreaching'); });
t('best power curve takes the best of each length', () => { const c = G.curve([{ sum: { best: { 5: 600, 60: 300 } } }, { sum: { best: { 5: 550, 60: 320, 1200: 210 } } }, {}]); assert.deepEqual(JSON.stringify(c), JSON.stringify({ 5: 600, 60: 320, 1200: 210 })); });
t('zone seconds: power and heart rate, coasting not counted, none without data', () => {
  const z = G.zoneSecs([0, 100, 150, 200, 260, 400], [100, 150, 180], 200, 190); assert.deepEqual(JSON.stringify(z.pz), JSON.stringify([1, 1, 0, 1, 0, 1, 1])); assert.equal(z.hz.reduce((a, b) => a + b), 3);
  const n = G.zoneSecs([], null, 200, 190); assert.equal(n.pz, null); assert.equal(n.hz, null);
  const tot = G.zonesOver([{ sum: { pz: [1, 2, 0, 0, 0, 0, 0] } }, { sum: { pz: [1, 0, 0, 0, 0, 0, 3] } }, { sum: {} }]); assert.deepEqual(JSON.stringify(tot.pz), JSON.stringify([2, 2, 0, 0, 0, 0, 3])); assert.equal(tot.hz, null); });
t('streaks: days in a row and weeks in a row with 3 rides', () => {
  assert.equal(G.streakDays([ride(0, 1, 10), ride(1, 1, 10), ride(1, 1, 10), ride(2, 1, 10), ride(5, 1, 10)]), 3);
  const L = []; for (const w of [0, 1, 2, 4]) for (let i = 0; i < 3; i++) L.push(ride(w * 7 + i + (w ? 0 : -0), 1, 10)); assert.ok(G.weekRuns(L, 3) >= 2); assert.equal(G.weekRuns(L, 4), 0); });
t('trophies: tiers, progress to the next tier, top tier', () => {
  const L = [ride(1, 120, 300, { asc: 1500, workout: 'Sweet spot', workoutTest: 'ramp', indoor: false }), ride(3, 10, 30, { indoor: true, timer: 2 * 3600000 })];
  const a = G.achieve(L), by = id => a.find(x => x.id === id);
  assert.equal(a.length, 12); assert.equal(by('long').tier, 3); assert.equal(by('long').tierName, 'Gold'); assert.equal(by('long').next, 160); assert.ok(Math.abs(by('long').pct - 1 / 3) < 1e-9);
  assert.equal(by('dist').tier, 1); assert.equal(by('rides').tier, 0); assert.equal(by('rides').pct, 0.4); assert.equal(by('work').tier, 1); assert.equal(by('tests').tier, 1); assert.equal(by('indoor').tier, 1); assert.equal(by('climb').tier, 1);
  const top = G.achieve([ride(1, 400, 900)]).find(x => x.id === 'long'); assert.equal(top.tier, 6); assert.equal(top.tierName, 'Legend'); assert.equal(top.next, null); assert.equal(top.pct, 1); });
t('a workout stopped early gives no workout or test trophy', () => {
  const a = G.achieve([ride(1, 10, 20, { workout: 'Ramp FTP test', workoutTest: 'ramp', workoutPart: true })]); assert.equal(a.find(x => x.id === 'work').v, 0); assert.equal(a.find(x => x.id === 'tests').v, 0); assert.equal(a.find(x => x.id === 'dist').v, 10); });
t('trophies: W/kg from the best 20 minutes and the weight at the time', () => { const a = G.achieve([ride(1, 30, 60, { sum: { best: { 1200: 210 } }, weightKg: 70 })]).find(x => x.id === 'wkg'); assert.equal(a.v, 3); assert.equal(a.tier, 3); });
t('new trophies: only tiers above what was seen, then marked seen', () => {
  const a = G.achieve([ride(1, 60, 120)]), f = G.fresh(a, {}); assert.equal(f.up.map(x => x.id).sort().join(), 'long,week'); assert.equal(f.seen.long, 2);
  const again = G.fresh(a, f.seen); assert.equal(again.up.length, 0); });
t('weekly challenges: three, a step up from the last 4 weeks, a different mix each week', () => {
  const L = []; for (let w = 1; w <= 4; w++) L.push(ride(w * 7, 40, 90, { asc: 400 }), ride(w * 7 + 1, 40, 90, { asc: 400 }));
  L.push(ride(0, 50, 100, { asc: 300 }));
  const c = G.challenges(L, NOW); assert.equal(c.length, 3); assert.equal(new Set(c.map(x => x.id)).size, 3);
  const all = Object.fromEntries(G.challenges(L, NOW, true).map(x => [x.id, x]));
  assert.equal(all.cdist.want, 90); assert.equal(all.cn.want, 3); assert.equal(all.clong.want, 45); assert.equal(all.clong.done, true); assert.equal(all.cclimb.want, 900); assert.equal(all.ctime.want, 3.5);
  assert.notDeepEqual(G.challenges(L, NOW).map(x => x.id), G.challenges(L, NOW + 7 * DAY).map(x => x.id));
  const empty = G.challenges([], NOW); assert.ok(empty.every(x => x.want > 0 && x.pct === 0)); });
console.log(pass + ' passed' + (process.exitCode ? ', SOME FAILED' : ''));
