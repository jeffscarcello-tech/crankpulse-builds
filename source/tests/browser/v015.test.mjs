// v0.15: fixes from the whole-app check-up.
// A. keep your place in Settings (and other pages) after a pop-up closes or a setting changes
// Run: node tests/browser/v015.test.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { openPhone, signIn } from './rideKit.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), DIST = path.join(here, '..', '..', '..', 'dist');
let fails = 0, checks = 0; const log = (ok, n, extra) => { checks++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok || !extra ? '' : '\n     ' + extra)); };
const site = await startSite(); await installBuild(site.DB, DIST); const browser = await chromium.launch();
let ipn = 10; const nextIp = () => '10.15.1.' + (ipn++);
const tap = async (page, sel) => { await page.tap(sel); await page.waitForTimeout(120); };
const top = page => page.evaluate(() => Math.round(document.querySelector('#main').scrollTop));
const scrollTo = (page, sel) => page.evaluate(s => { const e = document.querySelector(s), m = document.querySelector('#main'); m.scrollTop = Math.min(e.offsetTop - 200, m.scrollHeight - m.clientHeight - 60); return Math.round(m.scrollTop); }, sel);

console.log('\n=== A. keep your place ===');
{
  const st = await signIn(site, 'place15@example.com', nextIp());
  const { page, errs } = await openPhone(browser, site, st, 375, 667);
  await page.goto(site.url + '/', { waitUntil: 'networkidle' });
  await tap(page, '.tab[data-v="settings"]');
  await tap(page, '[data-sgo="ride"]'); let y = await scrollTo(page, '#rsPC');
  log(y > 100, 'A: Settings scrolled well down (' + y + ' px)');
  await tap(page, '#rsPC'); await page.waitForSelector('#pcNo'); await tap(page, '#pcNo'); await page.waitForTimeout(150);
  let y2 = await top(page); log(Math.abs(y2 - y) < 4, 'A: Cancel on a setting goes back to the same place (' + y + ' then ' + y2 + ')');
  await tap(page, '#rsPC'); await page.waitForSelector('#pcOk'); await tap(page, '#pcOk'); await page.waitForTimeout(150);
  y2 = await top(page); log(Math.abs(y2 - y) < 4, 'A: saving a setting goes back to the same place (' + y2 + ')');
  await tap(page, '#rsPC'); await page.waitForSelector('#pcOn'); await page.evaluate(() => CP.app.closeSheet()); await page.waitForTimeout(150);
  y2 = await top(page); log(Math.abs(y2 - y) < 4, 'A: closing with ✕ goes back to the same place (' + y2 + ')');
  y = await scrollTo(page, '#rsLT');
  await tap(page, '#rsLT'); await page.waitForSelector('#sheetBody .item[data-v]'); await page.tap('#sheetBody .item[data-v]:not(.on)'); await page.waitForTimeout(200);
  y2 = await top(page); log(Math.abs(y2 - y) < 4, 'A: picking a choice goes back to the same place (' + y + ' then ' + y2 + ')');
  await tap(page, '.tab[data-v="history"]'); await tap(page, '.tab[data-v="settings"]');
  log((await top(page)) === 0, 'A: coming back to Settings from another tab starts at the top');
  log(errs.length === 0, 'A: no page errors', errs.join(' | '));
}
console.log('\n=== B. battery: the ride map draws only while it shows ===');
{
  const st = await signIn(site, 'batt15@example.com', nextIp());
  const { page, ctx, errs } = await openPhone(browser, site, st, 393, 852);
  await page.goto(site.url + '/', { waitUntil: 'networkidle' });
  await page.evaluate(() => { const t = Date.now(); window.__cpNow = () => t; window.__feed({ t, lat: 49.9, lon: -97.2, alt: 240, acc: 5, spd: 0 }); });
  await tap(page, '#rStart'); await page.waitForTimeout(600); const sk = await page.$('#pcSkip'); if (sk) await sk.tap();
  await page.waitForFunction(() => window.CP && document.querySelector('#rMap .leaflet-container, #rMap canvas'), null, { timeout: 15000 }).catch(() => {});
  const feed = n => page.evaluate(n => { const t0 = window.__cpNow(); for (let i = 1; i <= n; i++) { const t = t0 + i * 1000; window.__cpNow = () => t; window.__x = (window.__x || 0) + 6; window.__feed({ t, lat: 49.9, lon: -97.2 + window.__x / 71700, alt: 240, acc: 5, spd: 6 }); if (i % 2 === 0) CP.ride.tick(); } }, n);
  const pathLen = () => page.evaluate(() => { const p = document.querySelector('#rMap path.leaflet-interactive'); return p ? (p.getAttribute('d') || '').split(/[ML]/).length - 1 : -1; });
  await page.evaluate(() => { const m = document.querySelector('#rMap'); window.__mapPg = [...document.querySelector('#rPages').children].indexOf(m.closest('.pg')); });
  const mapPg = await page.evaluate(() => window.__mapPg);
  log(mapPg > 0, 'B: the map is on its own ride screen (' + mapPg + ')');
  /* count what the ride screen asks the map to draw */
  await page.evaluate(() => { const m = CP.ride.state().map; window.__d = { add: 0, set: 0, pos: 0, n: 0 }; const a = m.addPoint, st = m.setTrack, sp = m.setPos;
    m.addPoint = function () { window.__d.add++; return a.apply(this, arguments); }; m.setTrack = function (p) { window.__d.set++; window.__d.n = p.length; return st.apply(this, arguments); }; m.setPos = function () { window.__d.pos++; return sp.apply(this, arguments); };
    window.__el = 0; const ec = CP.elevChart; CP.elevChart = function () { window.__el++; return ec.apply(this, arguments); }; });
  const D = () => page.evaluate(() => Object.assign({}, window.__d, { el: window.__el }));
  await feed(120); const d0 = await D();
  log(d0.add === 0 && d0.set === 0 && d0.pos === 0, 'B: while the numbers show, the map is not redrawn on each GPS fix (' + JSON.stringify(d0) + ')');
  log(d0.el === 0, 'B: nor the climb chart (' + d0.el + ')');
  await page.evaluate(pg => { const p = document.querySelector('#rPages'); p.scrollLeft = pg * p.clientWidth; p.dispatchEvent(new Event('scroll')); }, mapPg); await page.waitForTimeout(300);
  const d1 = await D(); const pts = await page.evaluate(() => CP.ride.state().rec.points.length);
  log(d1.set === 1 && d1.n === pts && d1.pos === 1, 'B: swiping to the map draws the whole track once, then where you are (' + JSON.stringify(d1) + ', ' + pts + ' points)');
  await page.evaluate(() => CP.ride.alert('Car behind', 1)); await page.waitForTimeout(150);
  log(await page.evaluate(() => { const e = document.querySelector('#rAlert'), b = e.getBoundingClientRect(); return [0.1, 0.5, 0.9].every(k => { const h = document.elementsFromPoint(b.left + b.width / 2, b.top + b.height * k)[0]; return h === e; }); }), 'B: an alert shows in front of the map');
  await feed(10); const d2 = await D();
  log(d2.add >= 8 && d2.set === 1 && d2.pos >= 10, 'B: on the map screen each new point is added (' + JSON.stringify(d2) + ')');
  await page.evaluate(() => { const p = document.querySelector('#rPages'); p.scrollLeft = 0; p.dispatchEvent(new Event('scroll')); }); await page.waitForTimeout(300);
  await feed(60); const d3 = await D();
  log(d3.add === d2.add && d3.pos === d2.pos, 'B: back on the numbers, the map is left alone again');
  const elPg = await page.evaluate(() => { const e = document.querySelector('.elc'); return e ? [...document.querySelector('#rPages').children].indexOf(e.closest('.pg')) : -1; });
  if (elPg >= 0) { await page.evaluate(pg => { const p = document.querySelector('#rPages'); p.scrollLeft = pg * p.clientWidth; p.dispatchEvent(new Event('scroll')); }, elPg); await page.waitForTimeout(200); await feed(4); const d4 = await D(); log(d4.el >= 1, 'B: swiping to the climb chart draws it straight away (' + d4.el + ')'); }
  else log(false, 'B: the climb chart screen is there');
  /* the climb chart: only drawn while its screen shows */
  log(errs.length === 0, 'B: no page errors', errs.join(' | '));
  await ctx.close();
}

console.log('\n=== C. ride sync tries again by itself, and messages stay clear of pop-ups ===');
{
  const st = await signIn(site, 'sync15@example.com', nextIp());
  const { page, ctx, errs } = await openPhone(browser, site, st, 393, 852);
  await page.goto(site.url + '/', { waitUntil: 'networkidle' }); await page.waitForTimeout(2500);
  await page.evaluate(() => CP.store.putRide({ id: 'r1797000000000', name: 'Dead zone ride', who: CP.riders.cur(), profile: 'road', startT: 1797000000000, endT: 1797000600000, timer: 600000, elapsed: 600000, dist: 3000, avgSpd: 5, maxSpd: 7, asc: 0, desc: 0, kcal: 50, points: [{ t: 1797000000000, lat: 49.9, lon: -97.2 }, { t: 1797000600000, lat: 49.9, lon: -97.18 }], laps: [], events: [], gaps: [], pws: [], hrs: [], sum: {} }));
  await page.route('**/api/me/rides**', r => r.abort());      // the server cannot be reached, but the phone thinks it is online
  await page.evaluate(() => CP.sync.run().catch(() => {})); await page.waitForTimeout(300);
  const s1 = await page.evaluate(() => ({ st: CP.sync.state().state, r: CP.sync.state().retry }));
  log(s1.st === 'error' && s1.r === 30000, 'B: a failed sync plans another try in 30 s (' + JSON.stringify(s1) + ')');
  await page.unroute('**/api/me/rides**');
  await page.evaluate(() => { const S = CP.sync.state(); clearTimeout(S.t); S.soon(100); }); await page.waitForTimeout(2500);   // the planned try, brought forward
  const cloud = await (await fetch(site.url + '/api/me/rides', { headers: { Authorization: 'Bearer ' + st.token } })).json();
  const s2 = await page.evaluate(() => ({ st: CP.sync.state().state, err: CP.sync.state().err, r: CP.sync.state().retry }));
  log((cloud.rides || []).some(r => r.id === 'r1797000000000') && s2.st === 'ok' && !s2.err && !s2.r, 'B: the next try sends the ride, and the error is cleared', JSON.stringify(s2));
  await page.evaluate(() => { CP.app.sheet('<h3>Test</h3><p>Words in the pop-up</p><button class="btn pri">OK</button>'); CP.app.toast('Saved'); });
  const pos = await page.evaluate(() => { const t = document.querySelector('#toast').getBoundingClientRect(), b = document.querySelector('#sheetBody').getBoundingClientRect(); return { t: t.bottom, b: b.top }; });
  log(pos.t < pos.b, 'C: with a pop-up open, a message shows above it, not on its words (' + Math.round(pos.t) + ' < ' + Math.round(pos.b) + ')');
  await page.evaluate(() => { CP.app.closeSheet(); CP.app.toast('Saved'); });
  const pos2 = await page.evaluate(() => document.querySelector('#toast').getBoundingClientRect().top);
  log(pos2 > 500, 'C: with no pop-up, a message shows at the bottom as before');
  log(errs.length === 0, 'C: no page errors', errs.join(' | '));
  await ctx.close();
}
/* ===================== D. a workout stopped early earns no workout trophy ===================== */
{
  const st = await signIn(site, 'early@example.com', '10.15.9.4'), { page, errs, ctx } = await openPhone(browser, site, st, 393, 852);
  await page.goto(site.url + '/', { waitUntil: 'networkidle' });
  await page.evaluate(() => { const t = Date.now(); window.__cpNow = () => t; CP.ride.cfg().wkId = CP.train.LIB.find(w => w.test).id; CP.app.save(); window.__feed({ t, lat: 49.9, lon: -97.2, alt: 240, acc: 5, spd: 0 }); });
  await page.tap('#rStart'); await page.waitForSelector('#cS');
  await page.evaluate(() => { const t0 = window.__cpNow(); for (let i = 1; i <= 300; i++) { const t = t0 + i * 1000; window.__cpNow = () => t; window.__feed({ t, lat: 49.9, lon: -97.2 + i * 6 / 71700, alt: 240, acc: 5, spd: 6 }); if (i % 5 === 0) CP.ride.tick(); } });
  await page.tap('#cS'); await page.tap('#sSave'); await page.waitForSelector('#hBack'); await page.waitForTimeout(700);
  const r = await page.evaluate(async () => { const m = (await CP.store.listMeta())[0], a = CP.goals.achieve([m]); return { part: m.workoutPart, name: m.workout, work: a.find(x => x.id === 'work').v, tests: a.find(x => x.id === 'tests').v, sheet: document.querySelector('#sheet').style.display === 'flex' ? document.querySelector('#sheetBody').textContent : '' }; });
  log(r.part === true && !!r.name && r.work === 0 && r.tests === 0 && !/Workouts|Tested/.test(r.sheet), 'D: a test stopped after 5 minutes with no power: saved with its name, no trophy', JSON.stringify(r));
  log(errs.length === 0, 'D: no page errors', errs.join(' | ')); await ctx.close();
}
console.log('\n' + (checks - fails) + '/' + checks + ' checks passed' + (fails ? ', ' + fails + ' FAILED' : ''));
await browser.close(); await site.close(); process.exit(fails ? 1 : 0);
