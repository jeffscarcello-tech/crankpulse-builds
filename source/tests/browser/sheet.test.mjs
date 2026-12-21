// Pop-up sheets: they scroll on their own (smoothly, by touch, with the page behind staying still) and fit the visible screen,
// and the ✕ in the top corner closes them and keeps what you changed: it presses Save when a box was changed, Done or Close
// otherwise, Keep riding on the Stop sheet, and never Create or Cancel. The crash countdown has no ✕.
// Run: node tests/browser/sheet.test.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { openPhone, signIn, layoutKit } from './rideKit.mjs';
import { SCENES } from '../gen.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(here, '..', '..', '..', 'dist'), SHOTS = process.env.SHOTS || '/tmp/cp-shots'; fs.mkdirSync(SHOTS, { recursive: true });
let fails = 0, checks = 0; const taps = new Set(); const log = (ok, n, extra) => { checks++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok || !extra ? '' : '\n     ' + extra)); };
const { all3 } = layoutKit(log);
const site = await startSite(); await installBuild(site.DB, DIST);
const browser = await chromium.launch();
const tap = async (page, sel, name) => { await page.tap(sel); taps.add(name || sel); await page.waitForTimeout(180); };
const st = await signIn(site, 'jeff@example.com', '10.17.0.1');
const { ctx, page, errs } = await openPhone(browser, site, st, 375, 667);
await page.goto(site.url + '/', { waitUntil: 'networkidle' }); await page.waitForTimeout(300);
const open = () => page.evaluate(() => document.querySelector('#sheet').style.display === 'flex');
const txt = s => page.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent : null; }, s);
const settings = async sel => { await page.evaluate(() => CP.app.go('settings')); await page.waitForTimeout(250); await page.$eval(sel, e => e.scrollIntoView({ block: 'center' })); };

console.log('\n=== ✕ keeps your changes ===');
await settings('#rsW'); await tap(page, '#rsW', 'Your weight');
log(await page.isVisible('#shX'), 'a pop-up has a ✕ in the corner');
const xb = await page.evaluate(() => { const b = document.querySelector('#shX').getBoundingClientRect(), s = document.querySelector('#sheetBox').getBoundingClientRect(); return { w: b.width, h: b.height, right: s.right - b.right, top: b.top - s.top }; });
log(xb.w >= 44 && xb.h >= 44 && xb.right < 16 && xb.top < 16, 'the ✕ is 44 pt and sits in the top right corner', JSON.stringify(xb));
await all3(page, 'weight sheet');
await page.fill('#wIn', '82'); await tap(page, '#shX', '✕ weight (changed)');
log(!(await open()) && /82 kg/.test(await txt('#rsW')), '✕ after changing the weight saves 82 kg and closes', await txt('#rsW'));
await settings('#rsW'); await tap(page, '#rsW', 'Your weight'); await tap(page, '#shX', '✕ weight (unchanged)');
log(!(await open()) && /82 kg/.test(await txt('#rsW')), '✕ with nothing changed just closes');
await settings('#rsW'); await tap(page, '#rsW', 'Your weight'); await page.fill('#wIn', '5'); await tap(page, '#shX', '✕ weight (out of range)');
const wErr = await open(); log(wErr, 'a weight that is not allowed: ✕ keeps the sheet open, as Save does', await txt('#sheetBody'));
if (wErr) await tap(page, '#wNo', 'Weight Cancel');
await settings('#rsAS'); await tap(page, '#rsAS', 'Auto-scroll'); await tap(page, '#shX', '✕ choice list');
log(!(await open()) && /Off/.test(await txt('#rsAS')), 'a list of choices: ✕ closes and changes nothing');
await settings('#rsPG'); await tap(page, '#rsPG', 'Ride screens'); const edDone = await page.$('#edOk');
await tap(page, '#shX', '✕ screen editor'); log(!!edDone && !(await open()), 'a sheet with Done: ✕ presses Done and closes');
/* renaming a rider to nothing: Save refuses, so ✕ shows the same message */
await page.evaluate(() => CP.app.go('ride')); await page.waitForTimeout(200);
await page.evaluate(() => { const r = CP.riders.cur ? CP.riders.cur() : null; CP.app.sheet('<h3>Rename</h3><input class="field" id="tIn" value="Jeff"><div class="err" id="tErr"></div><div class="row"><button class="btn" id="tNo">Cancel</button><button class="btn pri" id="tOk">Save</button></div>'); document.querySelector('#tNo').onclick = CP.app.closeSheet; document.querySelector('#tOk').onclick = () => { const v = document.querySelector('#tIn').value.trim(); if (!v) { document.querySelector('#tErr').textContent = 'Enter a name'; return; } window.__saved = v; CP.app.closeSheet(); }; });
await page.fill('#tIn', ''); await tap(page, '#shX', '✕ empty name');
log(await open() && await txt('#tErr') === 'Enter a name', 'Save says no (empty name): ✕ leaves the sheet open with the message');
await page.fill('#tIn', 'Robin'); await tap(page, '#shX', '✕ name'); log(!(await open()) && await page.evaluate(() => window.__saved) === 'Robin', 'then ✕ saves the new name');
/* Create a team: typing a name and pressing ✕ does not create it */
await page.evaluate(() => CP.app.go('teams')); await page.waitForLoadState('networkidle'); await page.waitForTimeout(250);
await tap(page, '#tmNew', 'Create a team'); await page.fill('#sheetBody input', 'Not this team'); await tap(page, '#shX', '✕ create team');
await page.waitForTimeout(400); log(!(await open()) && !/Not this team/.test(await txt('.main')), '✕ on Create a team closes without making the team');

console.log('\n=== during a ride ===');
await page.evaluate(() => CP.app.go('ride')); await page.waitForTimeout(250);
const fx = SCENES.road().fixes; await page.evaluate(a => { a.forEach(f => { window.__cpNow = () => f.t; window.__feed(f); window.CP.ride.tick(); }); }, fx.slice(0, 1));
await tap(page, '#rStart', 'Start'); await page.evaluate(a => { a.forEach(f => { window.__cpNow = () => f.t; window.__feed(f); window.CP.ride.tick(); }); }, fx.slice(1, 30));
await tap(page, '#cS', 'Stop'); log(await open() && !!(await page.$('#sRes')), 'Stop opens the save sheet');
await tap(page, '#shX', '✕ stop sheet'); log(!(await open()) && !!(await page.$('#cS')), '✕ on the Stop sheet keeps riding (the ride is not saved or ended)');
await page.evaluate(() => CP.safety.countdown('crash')); await page.waitForTimeout(200);
log(await open() && await page.isHidden('#shX'), 'the crash countdown has no ✕: it must be answered');
await tap(page, '#crOk', "I'm OK"); log(!(await open()), "I'm OK still closes it");
await page.evaluate(() => CP.app.sheet('<h3>Plain</h3><p>Text only.</p>')); log(await page.isVisible('#shX'), 'the ✕ comes back on the next sheet');
await tap(page, '#shX', '✕ plain'); log(!(await open()), 'a sheet with no buttons: ✕ closes it');

console.log('\n=== scrolling ===');
const cdp = await ctx.newCDPSession(page);
const long = '<h3>A long list</h3><div class="list">' + Array.from({ length: 30 }, (_, i) => '<button class="item" data-k="' + i + '"><span class="l"><b>Choice ' + (i + 1) + '</b><small>More words under it</small></span></button>').join('') + '</div><p></p><button class="btn" id="lgDone">Done</button>';
await page.evaluate(() => CP.app.go('settings')); await page.waitForTimeout(250); await page.evaluate(() => { const m = document.querySelector('.main'); if (m) m.scrollTop = 120; });
await page.evaluate(h => { CP.app.sheet(h); document.querySelector('#lgDone').onclick = CP.app.closeSheet; }, long); await page.waitForTimeout(200);
const g = await page.evaluate(() => { const b = document.querySelector('#sheetBody'), box = document.querySelector('#sheetBox').getBoundingClientRect(); return { sh: b.scrollHeight, ch: b.clientHeight, top: box.top, bottom: box.bottom, vh: innerHeight }; });
log(g.sh > g.ch + 200 && g.top >= 0 && g.bottom <= g.vh + 1, 'a long sheet fits on screen and scrolls inside', JSON.stringify(g));
const bx = await page.evaluate(() => { const r = document.querySelector('#sheetBody').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * 0.7 }; });
const behind0 = await page.evaluate(() => (document.querySelector('.main') || document.scrollingElement).scrollTop);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: bx.x, y: bx.y }] });
for (let i = 1; i <= 10; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: bx.x, y: bx.y - i * 30 }] }); await page.waitForTimeout(16); }
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(700);
const s1 = await page.evaluate(() => document.querySelector('#sheetBody').scrollTop);
log(s1 > 150, 'a finger drag up scrolls the sheet (' + Math.round(s1) + ' px)');
log(await page.evaluate(() => (document.querySelector('.main') || document.scrollingElement).scrollTop) === behind0, 'the screen behind the sheet does not move');
const xr = await page.evaluate(() => { const b = document.querySelector('#shX').getBoundingClientRect(), s = document.querySelector('#sheetBox').getBoundingClientRect(); return b.top - s.top; });
log(xr < 16 && await page.isVisible('#shX'), 'the ✕ stays in the corner while the sheet scrolls');
await page.screenshot({ path: SHOTS + '/sheet-scrolled.png' });
/* drag a lot further than the end: the sheet stops at its end and nothing behind moves */
for (let k = 0; k < 3; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: bx.x, y: bx.y }] }); for (let i = 1; i <= 10; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: bx.x, y: bx.y - i * 40 }] }); await page.waitForTimeout(10); } await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(300); }
const end = await page.evaluate(() => { const b = document.querySelector('#sheetBody'); return b.scrollHeight - b.clientHeight - b.scrollTop; });
log(end < 2 && await page.isVisible('#lgDone'), 'scrolled to the end: the Done button is reachable', 'left ' + end);
log(await page.evaluate(() => (document.querySelector('.main') || document.scrollingElement).scrollTop) === behind0, 'still nothing behind moved');
await all3(page, 'long sheet at the end');
await tap(page, '#shX', '✕ long'); log(!(await open()), '✕ closes the long sheet');
await page.evaluate(h => CP.app.sheet(h), long); log(await page.evaluate(() => document.querySelector('#sheetBody').scrollTop) === 0, 'the next sheet starts at the top');
await tap(page, '#shX', '✕ long again');
/* small landscape phone and a computer */
for (const [w, h] of [[667, 375], [1280, 800]]) {
  await page.setViewportSize({ width: w, height: h }); await page.evaluate(hh => CP.app.sheet(hh), long); await page.waitForTimeout(200);
  const q = await page.evaluate(() => { const b = document.querySelector('#sheetBox').getBoundingClientRect(), x = document.querySelector('#shX').getBoundingClientRect(); return { top: b.top, bottom: b.bottom, vh: innerHeight, xin: x.right <= b.right && x.left >= b.left }; });
  log(q.top >= 0 && q.bottom <= q.vh + 1 && q.xin, w + 'x' + h + ': the sheet fits and the ✕ is inside it', JSON.stringify(q)); await all3(page, 'long sheet ' + w);
  await page.screenshot({ path: SHOTS + '/sheet-' + w + '.png' }); await tap(page, '#shX', '✕ ' + w);
}
log(!errs.length, 'no page errors', errs.slice(0, 3).join(' | '));
console.log('\n' + (checks - fails) + '/' + checks + ' checks passed; ' + taps.size + ' different buttons tapped');
await browser.close(); await site.close(); process.exit(fails ? 1 : 0);
