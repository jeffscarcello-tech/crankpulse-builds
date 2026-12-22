// Audit helper (not a pass/fail test): how fast the app opens on a slow phone and how hard it works during a ride.
// Chrome's slow-phone settings: CPU 4x slower, and a slow 4G line (1.6 Mbit/s, 150 ms). Prints numbers only.
// Run: node tests/browser/audit-speed.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { openPhone, signIn } from './rideKit.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), DIST = path.join(here, '..', '..', '..', 'dist');
const site = await startSite(); await installBuild(site.DB, DIST); const browser = await chromium.launch();
const st = await signIn(site, 'speed@example.com', '10.16.0.1');
const { page, ctx } = await openPhone(browser, site, st, 393, 852, { deviceScaleFactor: 1 });
const cdp = await ctx.newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
await cdp.send('Network.enable');
await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
const reqs = []; page.on('requestfinished', async r => { const s = await r.sizes().catch(() => null); reqs.push([r.url().replace(site.url, ''), s ? s.responseBodySize : 0]); });
const t0 = Date.now();
await page.goto(site.url + '/?nosw=1', { waitUntil: 'domcontentloaded' });
const tDom = Date.now() - t0;
await page.waitForSelector('#rStart'); const tStart = Date.now() - t0;
await page.waitForLoadState('networkidle'); const tIdle = Date.now() - t0;
const perf = await page.evaluate(() => { const n = performance.getEntriesByType('navigation')[0]; const lt = performance.getEntriesByType('longtask') || []; return { resp: Math.round(n.responseEnd), domInt: Math.round(n.domInteractive), load: Math.round(n.loadEventEnd), heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null }; });
console.log('FIRST OPEN (slow 4G, CPU 4x, nothing cached)');
console.log('  page arrived ' + perf.resp + ' ms, page ready ' + tDom + ' ms, Start button on screen ' + tStart + ' ms, all done ' + tIdle + ' ms, memory ' + perf.heap + ' MB');
console.log('  downloads at open:'); reqs.forEach(r => console.log('   ' + r[0].slice(0, 60) + '  ' + r[1]));
/* second open from the service worker cache */
await cdp.send('Network.setCacheDisabled', { cacheDisabled: false });
await page.goto(site.url + '/', { waitUntil: 'networkidle' }); await page.waitForTimeout(1500);
const t1 = Date.now(); await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForSelector('#rStart'); console.log('REOPEN (cached): Start button ' + (Date.now() - t1) + ' ms');
/* a ride: 2 hours of fixes, one a second, screen ticks, timed in the page */
await page.evaluate(() => { const t = Date.now(); window.__cpNow = () => t; window.__feed({ t, lat: 49.9, lon: -97.2, alt: 240, acc: 5, spd: 0 }); });
await page.tap('#rStart'); await page.waitForTimeout(500);
const sk = await page.$('#pcSkip'); if (sk) await sk.tap();
const r = await page.evaluate(async () => {
  const t0 = Date.now(), out = []; let x = 0;
  for (let blk = 0; blk < 8; blk++) {          // 8 blocks of 15 minutes = 2 hours
    const a = performance.now();
    for (let i = 0; i < 900; i++) { const t = t0 + (blk * 900 + i) * 1000; x += 6; window.__cpNow = () => t; window.__feed({ t, lat: 49.9 + Math.sin(x / 3000) * 0.01, lon: -97.2 + x / 71700, alt: 240 + Math.sin(x / 500) * 20, acc: 5, spd: 6 }); CP.ride.tick(); }
    out.push(+((performance.now() - a) / 900).toFixed(2)); await new Promise(r => setTimeout(r, 30));
  }
  return { perSecond: out, heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null, pts: (CP.ride.state && CP.ride.state().rec && CP.ride.state().rec.pts || []).length };
});
const prof = await page.evaluate(() => { const t0 = Date.now() + 7300000; let x = 0, f = 0, k = 0;
  for (let i = 0; i < 300; i++) { const t = t0 + i * 1000; x += 6; window.__cpNow = () => t; const a = performance.now(); window.__feed({ t, lat: 49.9, lon: -97.1 + x / 71700, alt: 240, acc: 5, spd: 6 }); const b = performance.now(); CP.ride.tick(); k += performance.now() - b; f += b - a; }
  return { feed: (f / 300).toFixed(2), tick: (k / 300).toFixed(2) }; });
console.log('after 2 h: GPS fix handling ' + prof.feed + ' ms, screen update ' + prof.tick + ' ms');
await cdp.send('Profiler.enable'); await cdp.send('Profiler.start');
await page.evaluate(() => { const t0 = Date.now() + 7700000; let x = 0; for (let i = 0; i < 300; i++) { const t = t0 + i * 1000; x += 6; window.__cpNow = () => t; window.__feed({ t, lat: 49.9, lon: -97.1 + x / 71700, alt: 240, acc: 5, spd: 6 }); CP.ride.tick(); } });
const { profile } = await cdp.send('Profiler.stop'); const self = {}; const dt = profile.timeDeltas; const byId = {}; profile.nodes.forEach(n => byId[n.id] = n);
profile.samples.forEach((id, i) => { const n = byId[id]; const k = n.callFrame.functionName + ' ' + n.callFrame.url.replace(/.*\//, '') + ':' + n.callFrame.lineNumber; self[k] = (self[k] || 0) + (dt[i] || 0); });
console.log('busiest functions (self time, ms):'); Object.entries(self).sort((a, b) => b[1] - a[1]).slice(0, 14).forEach(([k, v]) => console.log('   ' + (v / 1000).toFixed(1) + '  ' + k));
console.log('RIDING (CPU 4x): ms of work per second of riding, each 15 min block: ' + r.perSecond.join(', ') + '   memory after 2 h: ' + r.heap + ' MB');
await browser.close(); await site.close();
