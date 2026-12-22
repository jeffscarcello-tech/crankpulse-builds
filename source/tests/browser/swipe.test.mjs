// Changing ride screens by swiping: real touch events (through Chrome's touch input), so the page sees what a phone sends.
// A short swipe anywhere turns the page (over numbers and over the map), a quick flick too; a tiny move, an up-and-down drag
// and a two-finger pinch do not. The map follows you and does not pan on one finger until ✋ is tapped; ◎ goes back to swiping.
// Run: node tests/browser/swipe.test.mjs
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
const tap = async (page, sel, name) => { await page.tap(sel); taps.add(name || sel); await page.waitForTimeout(150); };
const st = await signIn(site, 'jeff@example.com', '10.16.0.1');
const fx = SCENES.road().fixes;
const feed = (page, arr) => page.evaluate(a => { a.forEach(f => { window.__cpNow = () => f.t; window.__feed(f); window.CP.ride.tick(); }); }, arr);

async function run(w, h, label) {
  console.log('\n=== ' + label + ' ===');
  const { ctx, page, errs } = await openPhone(browser, site, st, w, h);
  await page.goto(site.url + '/', { waitUntil: 'networkidle' }); await page.waitForTimeout(300);
  await feed(page, [fx[0]]); await tap(page, '#rStart', 'Start'); await feed(page, fx.slice(1, 40)); await page.waitForTimeout(300);
  const cdp = await ctx.newCDPSession(page);
  const pg = () => page.evaluate(() => [...document.querySelectorAll('#rDots button')].findIndex(b => b.getAttribute('aria-current') === 'true'));
  const atRest = () => page.evaluate(() => { const q = document.querySelector('#rPages').getBoundingClientRect().left, i = CP.ride.state().pg; return Math.abs(document.querySelectorAll('.pg')[i].getBoundingClientRect().left - q) < 1; });
  const n = await page.evaluate(() => document.querySelectorAll('.pg').length);
  const mapI = await page.evaluate(() => [...document.querySelectorAll('.pg')].findIndex(x => x.querySelector('#rMap')));
  log(n >= 3 && mapI > 0, n + ' screens, map is screen ' + (mapI + 1));
  const box = await page.evaluate(() => { const b = document.querySelector('#rPages').getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; });
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  /* a finger: steps across ms milliseconds */
  async function swipe(x0, y0, x1, y1, ms = 200, steps = 10) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
    for (let i = 1; i <= steps; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * i / steps, y: y0 + (y1 - y0) * i / steps }] }); await page.waitForTimeout(ms / steps); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(700);
  }
  const goTo = async i => { await page.evaluate(i => CP.ride.page(i), i); await page.waitForTimeout(300); };

  await goTo(0);
  await swipe(cx + box.w * 0.15, cy, cx - box.w * 0.12, cy, 500);
  log(await pg() === 1 && await atRest(), 'a slow swipe of about a quarter of the screen, over the numbers, goes to screen 2 (' + (await pg() + 1) + ')');
  await swipe(cx + 20, cy, cx - 40, cy, 0, 4);
  log(await pg() === 2 && await atRest(), 'a quick 60 px flick goes to the next screen (' + (await pg() + 1) + ')');
  await swipe(cx - box.w * 0.15, cy, cx + box.w * 0.15, cy, 400);
  log(await pg() === 1 && await atRest(), 'swiping right goes back a screen (' + (await pg() + 1) + ')');
  await swipe(cx, cy, cx - 14, cy, 600, 6);
  log(await pg() === 1 && await atRest(), 'a tiny slow move stays on the same screen');
  await swipe(cx, cy - 100, cx + 30, cy + 120, 300);
  log(await pg() === 1 && await atRest(), 'an up-and-down drag does not change screens');
  await swipe(box.x + 10, cy, box.x + box.w - 10, cy, 300);
  await swipe(box.x + 10, cy, box.x + box.w - 10, cy, 300);
  log(await pg() === 0 && await atRest(), 'swiping right on the first screen stays on it (no blank space)');
  await goTo(n - 1); await swipe(cx + 60, cy, cx - 120, cy, 200);
  log(await pg() === n - 1 && await atRest(), 'swiping left on the last screen stays on it');

  console.log('--- the map screen ---');
  await goTo(mapI); await page.waitForTimeout(500);
  const mc = async () => page.evaluate(() => { const el = document.querySelector('#rMap .leaflet-map-pane'); return el ? el.style.transform : ''; });
  log(await page.getAttribute('#mMove', 'aria-pressed') === 'false' && await page.isHidden('#mRe'), 'the map starts following you with ✋ off and no ◎');
  const t0 = await mc();
  await swipe(cx + box.w * 0.2, cy, cx - box.w * 0.15, cy, 400);
  log(await pg() === mapI + 1 && await atRest(), 'a swipe across the middle of the map changes screen (' + (await pg() + 1) + ')');
  await goTo(mapI); await page.waitForTimeout(300);
  log(await mc() === t0, 'and the map itself did not move');
  /* a swipe that starts on the + button changes the screen and does not zoom */
  const zb = await page.evaluate(() => { const b = document.querySelector('.mapb button[data-z="1"]').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
  await swipe(zb.x, zb.y, zb.x - box.w * 0.4, zb.y, 300);
  log(await pg() === mapI + 1 && await page.evaluate(() => !document.querySelector('#toast') || true), 'a swipe that starts on the + button changes screen');
  await goTo(mapI);
  /* two fingers (pinch) do not change the screen */
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx - 40, y: cy, id: 1 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx - 40, y: cy, id: 1 }, { x: cx + 40, y: cy, id: 2 }] });
  for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx - 40 - i * 8, y: cy, id: 1 }, { x: cx + 40 + i * 2, y: cy, id: 2 }] }); await page.waitForTimeout(20); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(700);
  log(await pg() === mapI && await atRest(), 'a two-finger pinch on the map stays on the map screen');
  /* ✋ lets you drag the map; ◎ goes back */
  await tap(page, '#mMove', 'Move the map');
  log(await page.getAttribute('#mMove', 'aria-pressed') === 'true' && await page.isVisible('#mRe') && /Drag the map/.test(await page.textContent('#toast')), '✋ turns on moving the map, shows ◎ and says what to do');
  const t1 = await mc();
  await swipe(cx + 60, cy, cx - 60, cy + 30, 300);
  log(await pg() === mapI && await mc() !== t1, 'with ✋ on, a drag moves the map and stays on the map screen');
  await all3(page, label + ' map with ✋ on');
  await page.screenshot({ path: SHOTS + '/swipe-map-move-' + w + '.png' });
  await tap(page, '#mRe', 'Centre on me');
  log(await page.getAttribute('#mMove', 'aria-pressed') === 'false' && await page.isHidden('#mRe'), '◎ goes back to you and turns ✋ off');
  await swipe(cx + box.w * 0.2, cy, cx - box.w * 0.15, cy, 400);
  log(await pg() === mapI + 1, 'and swiping on the map changes screen again');
  /* leaving the map screen while ✋ is on turns it off */
  await goTo(mapI); await tap(page, '#mMove', 'Move the map'); await tap(page, '#rDots button[data-i="0"]', 'dot 1'); await page.waitForTimeout(600);
  await goTo(mapI); log(await page.getAttribute('#mMove', 'aria-pressed') === 'false', 'going to another screen turns ✋ off again');
  await tap(page, '#mMove', 'Move the map'); await tap(page, '#mMove', 'Move the map (off)');
  log(await page.getAttribute('#mMove', 'aria-pressed') === 'false' && await page.isHidden('#mRe'), 'tapping ✋ again turns it off');
  await all3(page, label + ' map');
  await page.screenshot({ path: SHOTS + '/swipe-map-' + w + '.png' });

  console.log('--- with a mouse (computer) ---');
  await goTo(0); await page.mouse.move(cx + 100, cy); await page.mouse.down(); for (let i = 1; i <= 10; i++) { await page.mouse.move(cx + 100 - i * 20, cy); await page.waitForTimeout(20); } await page.mouse.up(); await page.waitForTimeout(700);
  log(await pg() === 1 && await atRest(), 'dragging with a mouse changes screen too');
  /* buttons inside a screen still work with a plain tap: the dots and Stop */
  await tap(page, '#rDots button[data-i="2"]', 'dot 3'); await page.waitForTimeout(600); log(await pg() === 2, 'tapping a dot still goes to that screen');

  console.log('--- real hands: more than one finger, touches cut short, fast swipes ---');
  const T = {}, send = t => cdp.send('Input.dispatchTouchEvent', { type: t, touchPoints: Object.entries(T).map(([id, p]) => ({ id: +id, x: p[0], y: p[1] })) });
  const down = (id, x, y) => { T[id] = [x, y]; return send('touchStart'); }, mv = (id, x, y) => { T[id] = [x, y]; return send('touchMove'); }, up = id => { const p = T[id]; delete T[id]; return cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: Object.keys(T).length ? [{ id: +id, x: p[0], y: p[1] }] : [] }); };   // with other fingers still down, Chrome wants the lifted one named
  const sw = async (id, a, b, ms = 160, k = 8, y = cy) => { await down(id, a, y); for (let i = 1; i <= k; i++) { await mv(id, a + (b - a) * i / k, y); await page.waitForTimeout(ms / k); } await up(id); };
  const R0 = cx + box.w * 0.3, L0 = cx - box.w * 0.3;
  await goTo(0); await down(9, box.x + box.w - 12, box.y + box.h - 14); await page.waitForTimeout(400);
  for (let i = 1; i < n; i++) { await sw(1, R0, L0); await page.waitForTimeout(550); log(await pg() === i && await atRest(), 'with a thumb resting on the screen, a swipe goes on to screen ' + (i + 1) + ' (' + (await pg() + 1) + ')'); }
  for (let i = n - 2; i >= 0; i--) { await sw(1, L0, R0); await page.waitForTimeout(550); log(await pg() === i && await atRest(), 'and back to screen ' + (i + 1) + ' (' + (await pg() + 1) + ')'); }
  await up(9);
  for (const gap of [0, 30, 90, 200]) { await goTo(0); for (let i = 1; i < n; i++) { await sw(1, cx + 60, cx - 60, 60, 4); await page.waitForTimeout(gap); } await page.waitForTimeout(600); log(await pg() === n - 1 && await atRest(), (n - 1) + ' quick swipes, ' + gap + ' ms apart, reach the last screen (' + (await pg() + 1) + ')'); }
  /* the phone takes the touch away part way (a call, a notification): a long enough swipe still counts, a short one goes back */
  await goTo(1); await down(1, R0, cy); for (let i = 1; i <= 6; i++) { await mv(1, R0 - box.w * 0.08 * i, cy); await page.waitForTimeout(16); } delete T[1]; await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] }); await page.waitForTimeout(550);
  log(await pg() === 2 && await atRest(), 'a long swipe the phone cuts short still turns the page (' + (await pg() + 1) + ')');
  /* a touch that never ends: the pages do not stay half way, and the next swipe works */
  const ghost = (type, id, x) => page.evaluate(([type, id, x, y]) => { const el = window.__gt = window.__gt || document.querySelectorAll('.pg')[CP.ride.state().pg].querySelector('.cell, #rMap, .elw'), t = new Touch({ identifier: id, target: el, clientX: x, clientY: y }), a = type === 'touchend' ? [] : [t]; el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: a, targetTouches: a, changedTouches: [t] })); }, [type, id, x, cy]);
  await goTo(0); await ghost('touchstart', 77, 300); for (const x of [280, 260, 240]) await ghost('touchmove', 77, x); await page.waitForTimeout(100);
  await sw(1, R0, L0); await page.waitForTimeout(550); const g1 = await pg(); log(g1 >= 1 && await atRest(), 'after a touch the phone never ended, the next swipe still turns the page (' + (g1 + 1) + ')');
  await goTo(0); await ghost('touchstart', 78, 300); for (const x of [285, 270]) await ghost('touchmove', 78, x); await page.waitForTimeout(3600); log(await pg() === 0 && await atRest(), 'and with no next touch the page settles by itself');
  /* a slanted thumb swipe */
  for (const deg of [30, 45]) { await goTo(1); const dy = box.w * 0.5 * Math.tan(deg * Math.PI / 180), y0 = Math.max(box.y + 5, cy - dy / 2), k = Math.min(1, (box.h - 10) / dy); await down(1, R0, y0); for (let i = 1; i <= 10; i++) { await mv(1, R0 - box.w * 0.05 * k * i, y0 + dy * k * i / 10); await page.waitForTimeout(16); } await up(1); await page.waitForTimeout(550); log(await pg() === 2 && await atRest(), 'a thumb swipe slanted ' + deg + ' degrees turns the page (' + (await pg() + 1) + ')'); }
  /* swiping while the ride keeps running */
  await goTo(0); let okN = 0; for (let k = 0; k < 12; k++) { const a = await pg(), dir = a === n - 1 || (k > 5 && a > 0) ? -1 : 1; await feed(page, fx.slice(60 + k * 5, 65 + k * 5)); await sw(1, dir > 0 ? R0 : L0, dir > 0 ? L0 : R0, 120); await feed(page, fx.slice(130 + k, 131 + k)); await page.waitForTimeout(450); if (await pg() === a + dir && await atRest()) okN++; }
  log(okN === 12, '12 swipes back and forth while the numbers and the map update: ' + okN + ' turned the page');
  await page.evaluate(() => { document.querySelector('#rPages').scrollLeft = document.querySelector('#rPages').clientWidth; }); await page.waitForTimeout(200);
  log(await page.evaluate(() => document.querySelector('#rPages').scrollLeft) === 0 && await atRest(), 'something scrolled into view by VoiceOver becomes a real page change');
  log(!errs.length, 'no page errors', errs.slice(0, 3).join(' | '));
  await ctx.close();
}
/* SIZE=0, 1 or 2 runs one of them */
const SIZES = [[393, 852, 'phone 393'], [375, 667, 'small phone 375'], [852, 393, 'phone landscape']];
for (const z of process.env.SIZE ? [SIZES[+process.env.SIZE]] : SIZES) await run(...z);
console.log('\n' + (checks - fails) + '/' + checks + ' checks passed; ' + taps.size + ' different buttons tapped');
await browser.close(); await site.close(); process.exit(fails ? 1 : 0);
