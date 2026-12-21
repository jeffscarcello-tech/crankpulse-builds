// Crash detection (js/safety.js Detector): a hard knock while riding, then lying still for 10 s, is a crash;
// a pothole (knock, then riding on), stopping without a knock, or a knock while standing still are not.
import assert from 'node:assert/strict';
import { loadCP } from './cp.mjs';
const CP = loadCP(['util.js', 'geo.js', 'safety.js']); const D = CP.safety.Detector;
let pass = 0; const t = (n, f) => { try { f(); pass++; console.log('ok  ', n); } catch (e) { console.log('FAIL', n, '\n   ', e.message); process.exitCode = 1; } };
const G = 9.81;
/* ride at v m/s from t0 for s seconds, a speed every 500 ms; returns the first crash seen */
function run(d, steps) { let t = 0, hit = null; for (const st of steps) { if (st.knock) { d.motion(t, st.knock * G, 0, 0); continue; } for (let i = 0; i < st.s * 2; i++) { t += 500; d.speed(t, st.v); const h = d.check(t); if (h && !hit) hit = { t, h }; } } return hit; }
t('a knock at speed then 10 s still is a crash', () => { const h = run(new D(), [{ s: 30, v: 7 }, { knock: 5 }, { s: 15, v: 0 }]); assert.ok(h); assert.ok(h.t >= 30000 + 3000 + 10000 && h.t <= 30000 + 14500, 'at ' + h.t); });
t('not yet after 8 s still', () => { assert.equal(run(new D(), [{ s: 30, v: 7 }, { knock: 5 }, { s: 11, v: 0 }]), null); });
t('a pothole: a knock, then riding on', () => { assert.equal(run(new D(), [{ s: 30, v: 7 }, { knock: 6 }, { s: 3, v: 6 }, { s: 60, v: 7 }]), null); });
t('slowing down for 3 s after the knock is fine (the GPS lags)', () => { assert.ok(run(new D(), [{ s: 30, v: 7 }, { knock: 5 }, { s: 2.5, v: 4 }, { s: 15, v: 0.5 }])); });
t('stopping at a light without a knock is not a crash', () => { assert.equal(run(new D(), [{ s: 30, v: 7 }, { s: 60, v: 0 }]), null); });
t('a knock while standing still (dropping the bike) is not a crash', () => { assert.equal(run(new D(), [{ s: 30, v: 0 }, { knock: 8 }, { s: 30, v: 0 }]), null); });
t('a soft bump (2 g) is not a crash', () => { assert.equal(run(new D(), [{ s: 30, v: 7 }, { knock: 2 }, { s: 30, v: 0 }]), null); });
t('a knock 6 s after slowing below 2.5 m/s is not counted', () => { assert.equal(run(new D(), [{ s: 30, v: 7 }, { s: 6, v: 1 }, { knock: 5 }, { s: 30, v: 0 }]), null); });
t('it fires once, then can fire again for a second crash', () => { const d = new D(); assert.ok(run(d, [{ s: 30, v: 7 }, { knock: 5 }, { s: 15, v: 0 }])); let n = 0, t0 = 100000; for (let i = 0; i < 40; i++) { if (d.check(t0 + i * 500)) n++; } assert.equal(n, 0); assert.ok(run(d, [{ s: 20, v: 7 }, { knock: 5 }, { s: 15, v: 0 }])); });
t('the threshold and times can be changed', () => { const d = new D({ g: 2, stillMs: 5000 }); assert.ok(run(d, [{ s: 30, v: 7 }, { knock: 2.5 }, { s: 9, v: 0 }])); });
console.log(pass + ' passed');

/* the service worker shows the family alert and opens the map when tapped */
{
  const fs = await import('node:fs'), vm = await import('node:vm');
  const src = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8').replaceAll('__BUILD__', 'x');
  const L = {}, shown = [], opened = []; const self = { addEventListener: (k, f) => { L[k] = f; }, registration: { showNotification: (t, o) => { shown.push([t, o]); return Promise.resolve(); } }, clients: { matchAll: async () => [], openWindow: async u => { opened.push(u); } }, skipWaiting() {} };
  vm.runInNewContext(src, { self, caches: {}, location: { origin: 'https://x' }, URL, fetch: () => {}, Promise });
  const ev = (data) => { let p; return { data, waitUntil: x => { p = x; }, get p() { return p; } }; };
  const e1 = ev({ json: () => ({ title: 'Sam may have crashed', body: 'Tap for the location', url: 'https://x/l/l1', tag: 'cp-alert-u', kind: 'crash' }) }); L.push(e1); await e1.p;
  t('service worker: a crash push shows a notification that stays and buzzes', () => { assert.equal(shown[0][0], 'Sam may have crashed'); assert.equal(shown[0][1].requireInteraction, true); assert.ok(shown[0][1].vibrate.length >= 3); assert.equal(shown[0][1].data.url, 'https://x/l/l1'); assert.equal(shown[0][1].renotify, true); });
  const e2 = ev({ json: () => { throw new Error('x'); }, text: () => 'plain' }); L.push(e2); await e2.p;
  t('service worker: a push that is not JSON still shows', () => { assert.equal(shown[1][0], 'CrankPulse alert'); assert.equal(shown[1][1].body, 'plain'); assert.equal(shown[1][1].requireInteraction, false); });
  let closed = 0; const c = { notification: { close: () => closed++, data: { url: 'https://x/l/l1' } }, waitUntil: x => { c.p = x; } }; L.notificationclick(c); await c.p;
  t('service worker: tapping the notification opens the live map', () => { assert.equal(closed, 1); assert.deepEqual(opened, ['https://x/l/l1']); });
  console.log(pass + ' passed');
}
