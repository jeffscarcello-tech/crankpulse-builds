// The ride screens in WebKit, the engine Safari uses (see webkitKit.mjs). WebKitGTK has no finger input, so this drags with a mouse:
// it checks WebKit's layout, transforms and transitions. Skipped when WebKit is not installed. Run: node tests/browser/webkit.test.mjs
import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { startSite, installBuild } from '../harness.mjs'; import { signIn } from './rideKit.mjs'; import { openWebkit, hasWebkit } from './webkitKit.mjs'; import { SCENES } from '../gen.mjs';
if (!hasWebkit()) { console.log('0/0 checks passed (WebKit is not installed: skipped)'); process.exit(0); }
let checks = 0, fails = 0; const log = (ok, n) => { checks++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n); };
const site = await startSite(); await installBuild(site.DB, process.env.DIST || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'dist')); const fx = SCENES.road().fixes;
const p = await openWebkit(site, await signIn(site, 'wk@example.com', '10.18.0.1'), 500, 900, 'window.__errs=[];addEventListener("error",e=>__errs.push(String(e.message)));');
try {
  await p.goto(); await p.wait(1200); const feed = a => p.eval(a => { a.forEach(f => { window.__cpNow = () => f.t; window.__feed(f); CP.ride.tick(); }); }, a);
  await feed([fx[0]]); await p.eval(() => { document.querySelector('#rStart').click(); }); await p.wait(300); await feed(fx.slice(1, 60)); await p.wait(500);
  const at = () => p.eval(() => { const q = document.querySelector('#rPages').getBoundingClientRect().left; return [...document.querySelectorAll('.pg')].findIndex(x => Math.abs(x.getBoundingClientRect().left - q) < 1.5); });
  const w = await p.eval(() => innerWidth), n = await p.eval(() => document.querySelectorAll('.pg').length);
  const swipe = async (f, ms = 180) => { const x0 = f < 0 ? w - 14 : 14, pts = []; for (let i = 0; i <= 10; i++) pts.push([x0 + w * f * i / 10, 400]); await p.drag(pts, ms); await p.wait(500); };
  for (const f of [0.3, 0.85]) {
    for (let i = 1; i < n; i++) { await swipe(-f); const a = await at(); log(a === i, 'WebKit: a swipe of ' + f * 100 + '% goes on to screen ' + (i + 1) + ' (' + (a + 1) + ')'); await feed(fx.slice(60 + i, 62 + i)); }
    await swipe(-f); log(await at() === n - 1, 'WebKit: the last screen stays');
    for (let i = n - 2; i >= 0; i--) { await swipe(f); const a = await at(); log(a === i, 'WebKit: and back to screen ' + (i + 1) + ' (' + (a + 1) + ')'); }
    await swipe(f); log(await at() === 0, 'WebKit: the first screen stays');
  }
  for (const i of [3, 0, n - 1, 1]) { await p.eval(i => { document.querySelectorAll('#rDots button')[i].click(); }, i); await p.wait(550); log(await at() === i, 'WebKit: dot ' + (i + 1) + ' goes to its screen'); }
  log((await p.eval(() => __errs)).length === 0, 'WebKit: no page errors ' + (await p.eval(() => __errs)).join(' | ').slice(0, 300));
} catch (e) { log(false, 'WebKit run stopped: ' + e.message); }
console.log('\n' + (checks - fails) + '/' + checks + ' checks passed' + (fails ? ', ' + fails + ' FAILED' : ''));
await p.close(); await site.close(); process.exit(fails ? 1 : 0);
