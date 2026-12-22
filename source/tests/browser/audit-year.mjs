// Audit helper (not a pass/fail test): a year of riding on one phone (300 rides of about an hour), on a slow phone (CPU 4x).
// How long each screen takes to open, and how long saving one more ride takes. Also the cloud sync with the signal lost
// while saving, then back. Prints numbers and any page errors.
// Run: node tests/browser/audit-year.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { openPhone, signIn } from './rideKit.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), DIST = path.join(here, '..', '..', '..', 'dist');
const site = await startSite(); await installBuild(site.DB, DIST); const browser = await chromium.launch();
const st = await signIn(site, 'year@example.com', '10.17.0.1');
const { page, ctx, errs } = await openPhone(browser, site, st, 393, 852, { deviceScaleFactor: 1 });
await page.goto(site.url + '/', { waitUntil: 'networkidle' });
const N = +(process.env.RIDES || 300);
const made = await page.evaluate(async N => {
  const t0 = Date.UTC(2026, 0, 3, 15), a = performance.now();
  for (let k = 0; k < N; k++) {
    const t = t0 + Math.floor(k * 354 / N) * 86400000 + (k % 3) * 3600000, km = 8 + (k * 7) % 45, n = Math.round(km * 1000 / 7 / 3), pts = [];
    const la = 49.9 + ((k * 13) % 20 - 10) * 0.01, lo = -97.2 + ((k * 7) % 20 - 10) * 0.01;
    for (let i = 0; i <= n; i++) pts.push({ t: t + i * 3000, lat: la + Math.sin(i / 40) * 0.01, lon: lo + i * 21 / 71700, alt: 240 + Math.sin(i / 30) * 15, spd: 7, hr: 130 + (i % 20) });
    await CP.store.putRide({ id: 'r' + t, name: 'Ride ' + k, who: CP.riders.cur(), profile: 'road', startT: t, endT: t + n * 3000, timer: n * 3000, elapsed: n * 3000, dist: km * 1000, avgSpd: 7, maxSpd: 11, asc: km * 4, desc: km * 4, kcal: km * 30, points: pts, laps: [], events: [], gaps: [], pws: [], hrs: [], sum: {} });
  }
  return { ms: Math.round(performance.now() - a), pts: N };
}, N);
console.log('made ' + N + ' rides in ' + made.ms + ' ms');
const est = await page.evaluate(async () => { const e = await navigator.storage.estimate(); return Math.round(e.usage / 1e6); });
console.log('storage used on the phone: ' + est + ' MB');
await page.reload({ waitUntil: 'networkidle' });
const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
async function time(name, fn, sel) {
  const a = Date.now(); await fn(); if (sel) await page.waitForSelector(sel, { timeout: 60000 }); await page.waitForTimeout(50);
  const ms = Date.now() - a - 50; console.log('  ' + name.padEnd(36) + ms + ' ms' + (ms > 1000 ? '   <-- slow' : ''));
}
console.log('SLOW PHONE, ' + N + ' rides:');
await time('open the app', () => page.reload({ waitUntil: 'domcontentloaded' }), '#rStart');
await time('History tab', () => page.tap('.tab[data-v="history"]'), '#hist .item, #hist [data-id]');
await time('open the newest ride', () => page.tap('#hist .item'), '.elc, #hEl');
await time('back to all rides', () => page.evaluate(() => { CP.history.open(null); CP.app.render(); }), '#hist .item');
await time('Year in review', () => page.tap('#hYear'), '#yrSeg');
await time('Year: All time', () => page.tap('#yrSeg button:last-child'), '#yrSeg');
await time('Progress tab (goals)', () => page.tap('.tab[data-v="progress"]'), '#pgSeg');
await time('Progress: Fitness', () => page.tap('#pgSeg button[data-pt="fitness"]'), '#pgSeg');
await time('Progress: Trophies', () => page.tap('#pgSeg button[data-pt="trophies"]'), '.bdg');
await time('Settings tab', () => page.tap('.tab[data-v="settings"]'), '#rsPC');
await time('Ride tab', () => page.tap('.tab[data-v="ride"]'), '#rStart');
/* one more ride, saved with no signal, then the signal comes back */
await page.evaluate(() => { const t = Date.now(); window.__cpNow = () => t; window.__feed({ t, lat: 49.9, lon: -97.2, alt: 240, acc: 5, spd: 0 }); });
await page.tap('#rStart'); await page.waitForTimeout(300); const sk = await page.$('#pcSkip'); if (sk) await sk.tap();
await page.evaluate(() => { const t0 = Date.now(); for (let i = 1; i <= 1200; i++) { const t = t0 + i * 1000; window.__cpNow = () => t; window.__feed({ t, lat: 49.9, lon: -97.2 + i * 6 / 71700, alt: 240, acc: 5, spd: 6 }); if (i % 10 === 0) CP.ride.tick(); } });
await ctx.setOffline(true);
await page.tap('#cS'); await page.waitForSelector('#sSave');
await time('save a ride (no signal)', () => page.tap('#sSave'), '.elc, #hEl');
const q1 = await page.evaluate(() => (CP.sync && CP.sync.state ? CP.sync.state() : null));
await ctx.setOffline(false); await page.evaluate(() => window.dispatchEvent(new Event('online'))); let prev = -1;
for (let k = 0; k < 40; k++) { await page.waitForTimeout(5000); const c = await (await fetch(site.url + '/api/me/rides', { headers: { Authorization: 'Bearer ' + st.token } })).json().catch(() => ({})); const n = (c.rides || []).length; const ss = await page.evaluate(() => { const s = CP.sync.state(); return s.state + ' ' + (s.err || ''); }); console.log('  +' + (k + 1) * 5 + ' s: ' + n + ' in the cloud, sync ' + ss); if (n === prev && n >= 301) break; prev = n; }
const cloud = await (await fetch(site.url + '/api/me/rides', { headers: { Authorization: 'Bearer ' + st.token } })).json().catch(() => ({}));
const n = (cloud.rides || cloud.list || []).length;
console.log('  after the signal came back, rides in the cloud: ' + n + ' (expected ' + (N + 1) + ')   sync state while offline: ' + JSON.stringify(q1).slice(0, 120));
console.log('page errors:', errs.length ? errs.slice(0, 5) : 'none');
await browser.close(); await site.close();
