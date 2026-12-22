// v0.13: bike radar (cars behind, from a fake Garmin Varia-style radar) and gears worked out from speed and cadence.
// The radio is the fake Bluetooth in rideKit (BT_INIT); everything else is the real app and the real server code.
// Run: node tests/browser/v013.test.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { openPhone, signIn, layoutKit, BT_INIT } from './rideKit.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(here, '..', '..', '..', 'dist'), SHOTS = process.env.SHOTS || '/tmp/cp-shots'; fs.mkdirSync(SHOTS, { recursive: true });
let fails = 0, checks = 0; const log = (ok, n, extra) => { checks++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok || !extra ? '' : '\n     ' + extra)); };
const { all3 } = layoutKit(log);
const T0 = Date.UTC(2026, 11, 20, 15, 0, 0);
const site = await startSite(); await installBuild(site.DB, DIST);
const browser = await chromium.launch();
const VIEWS = [['se-portrait', 375, 667], ['std-portrait', 393, 852], ['max-portrait', 430, 932], ['std-landscape', 852, 393], ['desktop', 1280, 800]];
let ipn = 10; const nextIp = () => '10.13.0.' + (ipn++);
const tap = async (page, sel) => { await page.tap(sel); await page.waitForTimeout(80); };
const text = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent : null; }, sel);
const sheetOpen = page => page.evaluate(() => document.querySelector('#sheet').style.display === 'flex');
const cellVal = (page, f) => page.evaluate(id => { const e = document.querySelector('.pg .cell[data-f="' + id + '"] .vl span'); return e ? e.textContent : null; }, f);
const K = 111320 * Math.cos(49.9 * Math.PI / 180);
async function phone(email) {
  const st = await signIn(site, email, nextIp());
  const o = await openPhone(browser, site, st, 393, 852);
  await o.ctx.addInitScript(BT_INIT);
  await o.ctx.addInitScript(t => { window.__t = t; window.__cpNow = () => window.__t; window.__spoken = []; window.__x = 0;
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel() {}, get speaking() { return false; }, speak(u) { window.__spoken.push(u.text); } } }); window.SpeechSynthesisUtterance = function (t) { this.text = t; }; }, T0);
  await o.page.goto(site.url + '/', { waitUntil: 'networkidle' }); await o.page.waitForTimeout(150);
  await o.page.evaluate(() => { window.__beeps = []; const b = CP.ride.beep; CP.ride.beep = n => { window.__beeps.push(n); return b(n); }; });
  return o;
}
/* n seconds of riding east at 6 m/s: a GPS fix, every sensor (and the radar) sends, the screen ticks; js runs first each second */
const step = (page, n, js) => page.evaluate(([n, js]) => { for (let i = 0; i < n; i++) { window.__t += 1000; const t = window.__t; window.__cpNow = () => t; if (js) (new Function('bt', 'i', js))(window.__bt, i); window.__x += 6; window.__feed({ t, lat: 49.9, lon: -97.2 + window.__x / 111320 / Math.cos(49.9 * Math.PI / 180), alt: 240, acc: 5, spd: 6 }); window.__bt.tick(1); window.CP.ride.tick(); } }, [n, js || '']);
const strip = page => page.evaluate(() => { const e = document.querySelector('#rRdr'); return e ? { cls: e.className, dots: [...e.querySelectorAll('i')].map(i => ({ top: parseFloat(i.style.top), n: i.classList.contains('n') })), label: e.getAttribute('aria-label') } : null; });
const said = page => page.evaluate(() => window.__spoken.slice());
const beeps = page => page.evaluate(() => window.__beeps.slice());
const settings = async page => { await page.evaluate(() => CP.app.go('settings')); await page.waitForSelector('#snAdd'); };

const J = await phone('radar13@example.com'); const { page, errs } = J;

/* ===================== A. pairing a radar ===================== */
console.log('\n=== A. pair the radar ===');
{
  await settings(page);
  log(!(await page.$('#snRadar')), 'A: no radar settings before a radar is paired');
  log((await text(page, '#snAdd')).includes('bike radar'), 'A: Add a sensor mentions the bike radar');
  await tap(page, '#snAdd'); await page.waitForSelector('#sheetBody .item[data-k="radar"]');
  log((await text(page, '#sheetBody .item[data-k="radar"]')).includes('Garmin Varia'), 'A: Bike radar is in the list, with what works');
  await tap(page, '#sheetBody .item[data-k="radar"]'); await page.waitForTimeout(300);
  const req = await page.evaluate(() => window.__bt.requests.slice(-1)[0]);
  log(req === '6a4e3200-667b-11e3-949a-0800200c9a66', 'A: the phone asks for a radar (the Varia radar service): ' + req);
  await settings(page);
  const row = await text(page, '#snList');
  log(/RTL515 0123/.test(row) && /Bike radar/.test(row) && /Connected/.test(row) && /battery 76/.test(row), 'A: the radar is listed, connected, with its battery: ' + row.replace(/\s+/g, ' ').slice(0, 120));
  log(!!(await page.$('#snRadar')), 'A: Bike radar settings appear');
  await tap(page, '#snRadar'); await page.waitForSelector('#rdOk');
  log((await text(page, '#sheetBody')).includes('not how fast'), 'A: the radar sheet says it shows distance, not speed');
  await all3(page, 'A radar sheet');
  await tap(page, '#rdC'); log((await page.evaluate(() => CP.ride.cfg().radar.clear)) === false && (await text(page, '#rdC')).includes('Off'), 'A: the clear tone can be turned off');
  await tap(page, '#rdC'); await tap(page, '#rdV'); log((await page.evaluate(() => CP.ride.cfg().radar.voice)) === false, 'A: the voice can be turned off');
  await tap(page, '#rdV'); await tap(page, '#rdA'); log((await page.evaluate(() => CP.ride.cfg().radar.alert)) === false, 'A: the beep can be turned off');
  await tap(page, '#rdA'); const o = await page.evaluate(() => CP.ride.cfg().radar); log(o.alert && o.voice && o.clear, 'A: and all back on');
  await tap(page, '#rdOk'); log(!(await sheetOpen(page)), 'A: Done closes it');
}

/* ===================== B. riding with the radar ===================== */
console.log('\n=== B. cars behind ===');
{
  await page.evaluate(() => { const s = CP.ride.cfg(); s.pages.road = [{ t: 'fields', n: 4, f: ['speed', 'radarCars', 'radarNear', 'radarPassed'] }, { t: 'map' }]; s.profile = 'road'; CP.app.save(); CP.app.go('ride'); });
  await page.waitForTimeout(150);
  await page.evaluate(() => { window.__bt.quiet.varia = true; window.__feed({ t: window.__t, lat: 49.9, lon: -97.2, alt: 240, acc: 5, spd: 0 }); });
  await tap(page, '#rStart'); await page.waitForSelector('#rCtl #cS');
  let s = await strip(page);
  log(!!s, 'B: the ride screen has the radar strip');
  await step(page, 4); s = await strip(page);
  log(/quiet/.test(s.cls) && s.label === 'Radar: no signal', 'B: a silent radar shows grey (never "clear"): ' + s.cls);
  log(await cellVal(page, 'radarCars') === '—' || (await cellVal(page, 'radarCars')).length <= 2, 'B: Cars behind shows no number with no signal: ' + await cellVal(page, 'radarCars'));
  await page.evaluate(() => { window.__bt.quiet.varia = false; });
  await step(page, 2); s = await strip(page);
  log(/clear/.test(s.cls) && s.dots.length === 0, 'B: radar talking, no cars: green and empty: ' + s.cls);
  log(await cellVal(page, 'radarCars') === '0', 'B: Cars behind 0');
  log((await beeps(page)).length === 0 && !(await said(page)).some(x => /Car/.test(x)), 'B: no alert yet');
  /* a car appears at 120 m and comes closer */
  await step(page, 1, "bt.cars = [{ vid: 0x81, d: 120 }]"); s = await strip(page);
  log(/cars/.test(s.cls) && !/near/.test(s.cls) && s.dots.length === 1 && Math.abs(s.dots[0].top - 80) < 1, 'B: a car at 120 m: orange, one square 80% down the strip: ' + JSON.stringify(s));
  log((await beeps(page)).includes(2) && (await said(page)).includes('Car behind'), 'B: a beep and "Car behind": ' + (await said(page)).join('|'));
  log(await cellVal(page, 'radarCars') === '1' && await cellVal(page, 'radarNear') === '120', 'B: fields: 1 car, nearest 120 m');
  const b1 = (await beeps(page)).length, s1 = (await said(page)).length;
  await step(page, 6, "bt.cars = [{ vid: 0x81, d: 120 - (i + 1) * 15 }]"); s = await strip(page);
  log(/near/.test(s.cls) && s.dots[0].n && await cellVal(page, 'radarNear') === '30', 'B: at 30 m the strip turns red: ' + s.cls + ' ' + await cellVal(page, 'radarNear'));
  log((await beeps(page)).length === b1 && (await said(page)).length === s1, 'B: the same car does not alert again');
  log(s.label === 'Radar: 1 car, nearest 30 m', 'B: VoiceOver reads the strip: ' + s.label);
  await page.screenshot({ path: SHOTS + '/v013-radar.png' });
  for (const v of VIEWS) { await page.setViewportSize({ width: v[1], height: v[2] }); await page.waitForTimeout(150); await all3(page, 'B ride screen with radar ' + v[0]); const r = await page.evaluate(() => { const a = document.querySelector('#rRdr').getBoundingClientRect(), p = document.querySelector('#rPages').getBoundingClientRect(); return { a: a.left, p: p.right, h: a.height }; }); log(r.a >= r.p - 1 && r.h > 100, 'B: strip beside the numbers, not over them, ' + v[0] + ': ' + JSON.stringify(r)); }
  await page.setViewportSize({ width: 393, height: 852 }); await page.waitForTimeout(100);
  /* a second car */
  await step(page, 1, "bt.cars = [{ vid: 0x81, d: 25 }, { vid: 0x82, d: 110 }]"); s = await strip(page);
  log(s.dots.length === 2 && (await said(page)).slice(-1)[0] === '2 cars behind', 'B: a second car: two squares, "2 cars behind"');
  log(await cellVal(page, 'radarCars') === '2', 'B: Cars behind 2');
  /* the same car under the other form of its id (bit 6) is still one car */
  await step(page, 1, "bt.cars = [{ vid: 0xC1, d: 22 }, { vid: 0x82, d: 100 }]");
  log(await cellVal(page, 'radarCars') === '2' && await cellVal(page, 'radarPassed') === '2', 'B: the radar renaming a car (bit 6) does not count it twice: ' + await cellVal(page, 'radarPassed'));
  /* both pass: the radar names no cars, 2 s later the road is clear: one tone */
  const b2 = (await beeps(page)).length;
  await step(page, 1, "bt.cars = []"); log(await cellVal(page, 'radarCars') === '2', 'B: just after they stop being named they are still shown (2 s)');
  await step(page, 3); s = await strip(page);
  log(/clear/.test(s.cls) && (await beeps(page)).slice(b2).join() === '1', 'B: then clear: green and one tone: ' + (await beeps(page)).slice(b2).join());
  log(await cellVal(page, 'radarPassed') === '2', 'B: Cars this ride 2');
  /* bad and other messages do nothing; a far ("0xFF") car is not a car */
  await step(page, 2, "bt.radarRaw = i ? [0x06, 1, 2, 3, 4, 5] : [7, 0x83, 0xff, 0]");
  log(await cellVal(page, 'radarCars') === '0', 'B: signal-strength messages and far-away records are not cars');
  /* sounds off: no beep, no voice */
  await page.evaluate(() => { CP.ride.cfg().sound = false; }); const b3 = (await beeps(page)).length, s3 = (await said(page)).length;
  await step(page, 1, "bt.cars = [{ vid: 0x90, d: 90 }]");
  log((await beeps(page)).length === b3 && (await said(page)).length === s3, 'B: with sounds off the radar is quiet (strip only)');
  await page.evaluate(() => { CP.ride.cfg().sound = true; });
  await step(page, 3, "bt.cars = []");
  /* the radar drops out */
  await page.evaluate(() => window.__bt.devs.varia.drop()); await step(page, 1); s = await strip(page);
  const lostCls = s.cls; await page.waitForTimeout(1600);
  log(/off/.test(lostCls) && s.label === 'Radar: no signal', 'B: radar lost: grey stripes: ' + s.cls);
  await step(page, 3); s = await strip(page);
  log(/clear/.test(s.cls), 'B: it reconnects by itself and shows clear again: ' + s.cls);
  await tap(page, '#cS'); await page.waitForSelector('#sSave'); await tap(page, '#sSave'); await page.waitForTimeout(500);
}

/* ===================== C. gears ===================== */
console.log('\n=== C. gears ===');
{
  await settings(page);
  log((await text(page, '#snGear')).includes('Off'), 'C: Gears are off to start');
  await tap(page, '#snGear'); await page.waitForSelector('#gpNo');
  await all3(page, 'C gear sheet');
  await tap(page, '#sheetBody [data-gp="road"]'); await page.waitForTimeout(200);
  const g = await page.evaluate(() => CP.ride.cfg().gears);
  log(g.front.join() === '50,34' && g.rear.length === 11, 'C: Road 2×11 sets 50/34 and 11 cogs');
  log((await text(page, '#snGear')).includes('Road 2×11'), 'C: Settings shows it');
  await tap(page, '#snGear'); await tap(page, '#gpOwn'); await page.waitForSelector('#gpSave');
  await page.fill('#gpF', '52, 36, 30, 22'); await tap(page, '#gpSave');
  log((await text(page, '#gpErr')).includes('1 to 3 chainrings'), 'C: more than 3 chainrings is refused');
  await page.fill('#gpF', ''); await tap(page, '#gpSave'); log((await text(page, '#gpErr')).includes('chainrings'), 'C: none is refused');
  await page.fill('#gpF', '36,52'); await page.fill('#gpR', '28 11 12 13 14 15 16 17 19 21 23 25'); await tap(page, '#gpBack'); log(!!(await page.$('#gpOwn')), 'C: Back goes to the list');
  await tap(page, '#gpOwn'); await page.fill('#gpF', '36,52'); await page.fill('#gpR', '28 11 12 13 14 15 16 17 19 21 23 25'); await tap(page, '#gpSave');
  const g2 = await page.evaluate(() => CP.ride.cfg().gears);
  log(g2.preset === 'own' && g2.front.join() === '52,36' && g2.rear[0] === 11 && g2.rear.slice(-1)[0] === 28, 'C: my own gears are saved in order: ' + g2.front.join('/') + ' ' + g2.rear.join(','));
  await tap(page, '#snGear'); log((await text(page, '#gpOwn')).includes('52/36'), 'C: the list shows my own gears'); await tap(page, '#gpOff');
  log((await page.evaluate(() => CP.ride.cfg().gears)) === null, 'C: Do not show gears turns them off');
  await tap(page, '#snGear'); await tap(page, '#sheetBody [data-gp="road"]'); await page.waitForTimeout(150);
  /* pair the speed/cadence sensor and ride: 90 rpm, wheel turning 50/17 times as fast */
  await tap(page, '#snAdd'); await page.waitForSelector('#sheetBody .item[data-k="csc"]'); await tap(page, '#sheetBody .item[data-k="csc"]'); await page.waitForTimeout(300);
  await page.evaluate(() => { const s = CP.ride.cfg(); s.pages.road = [{ t: 'fields', n: 4, f: ['speed', 'cad', 'gear', 'gearRatio'] }]; CP.app.save(); CP.app.go('ride'); });
  await page.waitForTimeout(150); await tap(page, '#rStart'); await page.waitForSelector('#rCtl #cS');
  const go = async (cad, f, c, n = 4) => { await step(page, n, 'bt.cad = ' + cad + '; bt.wheelRps = ' + (cad / 60 * f / c) + ';'); return [await cellVal(page, 'gear'), await cellVal(page, 'gearRatio')]; };
  let r = await go(90, 50, 17); log(r[0] === '50×17' && r[1] === '2.94', 'C: 90 rpm in 50×17: shows 50×17 and ratio 2.94: ' + r.join(' '));
  r = await go(85, 34, 25); log(r[0] === '34×25', 'C: shifting to 34×25: ' + r.join(' '));
  r = await go(95, 34, 13); log(r[0] === '34×13', 'C: 34×13 (almost the same as 50×19) stays on the small ring: ' + r.join(' '));
  r = await go(95, 50, 19); log(r[0] === '34×13', 'C: the near-identical 50×19 is still read as 34×13 (no flicker between rings): ' + r.join(' '));
  r = await go(90, 50, 11); log(r[0] === '50×11', 'C: a clearly big-ring gear moves to the big ring: ' + r.join(' '));
  r = await go(90, 50, 12.5); log(r[0] === '--', 'C: between two gears (mid-shift) shows a dash, not a wrong gear: ' + r.join(' '));
  r = await go(0, 50, 17); log(r[0] === '--', 'C: coasting (no pedalling) shows a dash: ' + r.join(' '));
  await page.evaluate(() => { CP.ride.cfg().gears = { preset: 'mtb', front: [32], rear: [10, 12, 14, 16, 18, 21, 24, 28, 33, 39, 45, 51] }; });
  r = await go(80, 32, 21); log(r[0] === '21', 'C: one chainring: just the cog, 21: ' + r.join(' '));
  await page.screenshot({ path: SHOTS + '/v013-gears.png' });
  await all3(page, 'C ride screen with gears');
  await tap(page, '#cS'); await page.waitForSelector('#sSave'); await tap(page, '#sDiscard').catch(() => {}); await page.waitForTimeout(300);
}

/* ===================== D. help ===================== */
console.log('\n=== D. help ===');
{
  const hs = await page.evaluate(() => [].concat(...CP.help.sections().map(x => x.qs.map(q => q[0]))));
  log(hs.includes('Bike radar') && hs.includes('Gears') && hs.includes('E-bikes'), 'D: Help has Bike radar, Gears and E-bikes: ' + hs.filter(x => /radar|Gear|E-bike/.test(x)).join(', '));
}
log(errs.length === 0, 'no errors on the phone: ' + errs.slice(0, 3).join(' | '));
console.log('\n' + (checks - fails) + '/' + checks + ' checks passed');
await browser.close(); await site.close?.(); process.exit(fails ? 1 : 0);
