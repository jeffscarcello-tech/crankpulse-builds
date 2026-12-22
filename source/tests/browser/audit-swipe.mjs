// Audit helper: how smooth swiping between ride screens is, on a slow phone (CPU 4x), one hour into a ride, with the
// screen updating as it does on a real ride. Real finger swipes (touch events), 10 of them, and the time between drawn
// frames while the finger moves and the page settles. A frame over 25 ms is a visible stutter.
// Run: node tests/browser/audit-swipe.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { openPhone, signIn } from './rideKit.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), DIST = path.join(here, '..', '..', '..', 'dist');
const site = await startSite(); await installBuild(site.DB, DIST); const browser = await chromium.launch();
const st = await signIn(site, 'swipe@example.com', '10.18.0.1');
const { page, ctx, errs } = await openPhone(browser, site, st, 393, 852, { deviceScaleFactor: 1 });
await page.goto(site.url + '/', { waitUntil: 'networkidle' });
await page.evaluate(() => { const t = Date.now(); window.__cpNow = () => t; window.__feed({ t, lat: 49.9, lon: -97.2, alt: 240, acc: 5, spd: 0 }); });
await page.tap('#rStart'); await page.waitForTimeout(600); const sk = await page.$('#pcSkip'); if (sk) await sk.tap();
await page.evaluate(() => { const t0 = Date.now(); for (let i = 1; i <= 3600; i++) { const t = t0 + i * 1000; window.__cpNow = () => t; window.__feed({ t, lat: 49.9 + Math.sin(i / 300) * 0.01, lon: -97.2 + i * 6 / 71700, alt: 240 + Math.sin(i / 100) * 10, acc: 5, spd: 6 }); } });
/* from now on GPS fixes keep coming once a second, in real time, as on a ride */
await page.evaluate(() => { let i = 3600; const t0 = window.__cpNow(); window.__gpsT = setInterval(() => { i++; const t = t0 + (i - 3600) * 1000; window.__cpNow = () => t; window.__feed({ t, lat: 49.9 + Math.sin(i / 300) * 0.01, lon: -97.2 + i * 6 / 71700, alt: 240, acc: 5, spd: 6 }); }, 1000); });
const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
await page.waitForTimeout(1500);
const n = await page.evaluate(() => document.querySelectorAll('#rPages .pg').length);
const frames = [];
for (let k = 0; k < 10; k++) {
  const dir = (k % (2 * (n - 1))) < n - 1 ? -1 : 1;   // across all the screens and back
  await page.evaluate(() => { window.__fr = []; let last = performance.now(); const f = t => { window.__fr.push(t - last); last = t; if (window.__fr.length < 60) requestAnimationFrame(f); }; requestAnimationFrame(f); });
  const y = 400, x0 = dir < 0 ? 300 : 90;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] });
  for (let s = 1; s <= 12; s++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + dir * s * 18, y }] }); await new Promise(r => setTimeout(r, 16)); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(700);
  frames.push(...(await page.evaluate(() => window.__fr.slice(1))));
}
frames.sort((a, b) => a - b);
const pct = p => frames[Math.floor(frames.length * p)].toFixed(0), bad = frames.filter(f => f > 25).length, worst = frames[frames.length - 1].toFixed(0);
const pg = await page.evaluate(() => CP.ride.state().pg);
console.log('screens ' + n + ', frames ' + frames.length + ': typical ' + pct(0.5) + ' ms, 90% under ' + pct(0.9) + ' ms, worst ' + worst + ' ms, stutters (over 25 ms) ' + bad + ' (' + (100 * bad / frames.length).toFixed(0) + '%)   ended on screen ' + pg);
console.log('page errors:', errs.length ? errs.slice(0, 3) : 'none');
await page.evaluate(() => clearInterval(window.__gpsT));
await browser.close(); await site.close();
