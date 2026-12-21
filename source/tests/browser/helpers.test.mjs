// Ride helpers and bike care (v0.10): spoken updates, battery saver, head-home alert, bike care and tyre pressure.
// Run: node tests/browser/helpers.test.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { openPhone, signIn, layoutKit } from './rideKit.mjs';
import { ride as makeRide } from '../gen.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(here, '..', '..', '..', 'dist'), SHOTS = process.env.SHOTS || '/tmp/cp-shots'; fs.mkdirSync(SHOTS, { recursive: true });
let fails = 0, checks = 0; const log = (ok, n, extra) => { checks++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok || !extra ? '' : '\n     ' + extra)); };
const { all3 } = layoutKit(log);
const site = await startSite(); await installBuild(site.DB, DIST);
const browser = await chromium.launch();
const VIEWS = [['se-portrait', 375, 667], ['std-portrait', 393, 852], ['max-landscape', 932, 430], ['desktop', 1280, 800]];
let ipn = 10; const nextIp = () => '10.7.0.' + (ipn++);
const tap = async (page, sel) => { await page.tap(sel); await page.waitForTimeout(70); };
const text = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent : null; }, sel);
const sheetOpen = page => page.evaluate(() => document.querySelector('#sheet').style.display === 'flex');
const T0 = Date.UTC(2026, 11, 20, 15, 0, 0);
const kmh = x => x / 3.6;
async function phone(email, name, w = 393, h = 852) {
  const st = await signIn(site, email, nextIp());
  if (name) { await fetch(site.url + '/api/me/profile', { method: 'POST', headers: { Authorization: 'Bearer ' + st.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) }); st.user.name = name; }
  const o = await openPhone(browser, site, st, w, h);
  await o.ctx.addInitScript(t => { window.__t = t; window.__cpNow = () => window.__t; window.__spoken = []; window.__busy = false;
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel() {}, get speaking() { return window.__busy; }, speak(u) { window.__spoken.push(u.text); } } }); window.SpeechSynthesisUtterance = function (t) { this.text = t; }; }, T0);
  await o.page.goto(site.url + '/', { waitUntil: 'networkidle' }); await o.page.waitForTimeout(150); return Object.assign(o, { st });
}
const views = async (page, label) => { for (const v of VIEWS) { await page.setViewportSize({ width: v[1], height: v[2] }); await page.waitForTimeout(120); await all3(page, label + ' ' + v[0]); } await page.setViewportSize({ width: 393, height: 852 }); await page.waitForTimeout(60); };
const themes = async (page, label, shot) => { for (const th of ['light', 'night', 'dark']) { await page.evaluate(t => { CP.app.st().theme = t; CP.app.save(); document.documentElement.dataset.theme = t; }, th); await page.waitForTimeout(50); await all3(page, label + ' ' + th); if (shot) await page.screenshot({ path: SHOTS + '/' + shot + '-' + th + '.png' }); } };
const cfg = page => page.evaluate(() => JSON.parse(JSON.stringify(CP.ride.cfg())));
const said = page => page.evaluate(() => window.__spoken.slice());
const feed = (page, arr, every = 1) => page.evaluate(([a, e]) => { a.forEach((f, i) => { window.__t = f.t; window.__cpNow = () => f.t; window.__feed(f); if (i % e === 0) window.CP.ride.tick(); }); window.CP.ride.tick(); window.__cpNow = () => window.__t; }, [arr, every]);
const toSettings = async page => { await tap(page, '.tab[data-v="settings"]'); await page.waitForTimeout(100); };
const toRide = async page => { await tap(page, '.tab[data-v="ride"]'); await page.waitForTimeout(150); };
async function startRide(page, f0) { await page.evaluate(f => { window.__t = f.t - 2000; window.__feed(Object.assign({}, f, { t: f.t - 2000 })); }, f0); await tap(page, '#rStart'); await page.waitForSelector('#rCtl #cS'); }
async function saveRide(page) { await tap(page, '#cS'); await page.waitForSelector('#sSave'); await tap(page, '#sSave'); await page.waitForTimeout(500); }

const J = await phone('jeff@example.com', 'Jeff');
const { page, errs } = J;

/* ===================== A. the settings ===================== */
console.log('\n=== A. settings ===');
{
  await toSettings(page);
  for (const [id, v] of [['rsTK', 'Off'], ['rsBS', 'Off'], ['rsHH', 'Off']]) log((await text(page, '#' + id + ' .r')) === v, 'A: ' + id + ' is in Settings, Riding and starts ' + v);
  await views(page, 'A settings');
  /* spoken updates */
  await tap(page, '#rsTK'); await page.waitForSelector('[data-tk="k1"]');
  log((await page.$$('[data-tk]')).length === 7 && (await page.$$('[data-sy]')).length === 6, 'A: 7 choices of how often and 6 things to say');
  await views(page, 'A spoken updates sheet'); await page.screenshot({ path: SHOTS + '/v010-talk.png' });
  await tap(page, '[data-tk="k1"]'); log((await cfg(page)).talk.every === 'k1', 'A: Every 1 km saved');
  log(await page.getAttribute('[data-tk="k1"]', 'aria-pressed') === 'true', 'A: the choice shows as picked');
  await tap(page, '[data-sy="clock"]'); await tap(page, '[data-sy="hr"]');
  let c = await cfg(page); log(c.talk.say.includes('clock') && !c.talk.say.includes('hr'), 'A: what to say: time of day added, heart rate removed: ' + c.talk.say.join(','));
  await tap(page, '#tkTry'); let s = await said(page);
  log(s.length === 1 && s[0].startsWith('12.4 kilometres. 42 minutes. average 18 kilometres an hour') && s[0].includes('the time is') && !s[0].includes('heart'), 'A: Hear one speaks a sample update', s.join(' | '));
  await tap(page, '[data-sy="hr"]'); await tap(page, '[data-sy="clock"]');
  await tap(page, '#tkOk'); log(!(await sheetOpen(page)) && (await text(page, '#rsTK .r')) === 'Every 1 km', 'A: Done closes and the row says Every 1 km');
  /* battery saver */
  await tap(page, '#rsBS'); await page.waitForSelector('#sheetBody .item[data-v="on"]'); log((await page.$$('#sheetBody .item[data-v]')).length === 3, 'A: battery saver has Off, On and Auto');
  await tap(page, '#sheetBody .item[data-v="on"]'); await page.waitForTimeout(80); log((await cfg(page)).saver === 'on' && (await text(page, '#rsBS .r')) === 'On', 'A: battery saver On saved');
  /* head home */
  await tap(page, '#rsHH'); await page.waitForSelector('#hhMin'); await views(page, 'A head home sheet'); await page.screenshot({ path: SHOTS + '/v010-home.png' });
  const by = await page.evaluate(t => { const d = new Date(t + 41 * 60000); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }, T0);
  await page.fill('#hhMin', '10'); await page.fill('#hhBy', by); await tap(page, '#hhSun'); log((await text(page, '#hhSun .r')) === 'On', 'A: Be home before sunset turns on');
  await tap(page, '#hhSun'); await tap(page, '#hhNo'); log(!(await cfg(page)).home.min, 'A: Cancel keeps nothing');
  await tap(page, '#rsHH'); await page.waitForSelector('#hhMin'); await page.fill('#hhMin', '10'); await page.fill('#hhBy', by); await tap(page, '#hhOk');
  c = await cfg(page); log(c.home.min === 10 && c.home.by === by && !c.home.km && !c.home.sun, 'A: head home saved: 10 min, home by ' + by, JSON.stringify(c.home));
  log((await text(page, '#rsHH .r')) === '10 min, by ' + by, 'A: the row sums it up');
  await themes(page, 'A settings');
}

/* ===================== B. a ride with all three ===================== */
console.log('\n=== B. the ride ===');
/* 25 minutes straight out at 25 km/h: about 10.4 km */
const out = makeRide({ seed: 3, plan: [{ s: 1500, v: kmh(25) }], heading: 80, t0: T0, noise: 1 }).fixes;
{
  await page.evaluate(() => { window.__spoken = []; });
  await toRide(page);
  await startRide(page, out[0]);
  log(await page.evaluate(() => document.documentElement.classList.contains('saver')), 'B: battery saver on: the ride screen goes black (saver class)');
  log(!(await page.$('#rMap')) && !(await page.evaluate(() => CP.ride.state().cells.length === 0)), 'B: no live map page with the saver on, the number screens stay');
  await page.screenshot({ path: SHOTS + '/v010-saver.png' }); await views(page, 'B saver ride screen');
  /* 6 minutes */
  await feed(page, out.slice(0, 360));
  let s = await said(page); const ups = s.filter(x => / kilometres\. \d+ minutes?\. average/.test(x));
  log(ups.length === 1 && s.length === 2 && s[0].startsWith('1 kilometre. '), 'B: about 2.5 km in 6 min: an update at 1 km and 2 km', s.join(' | '));
  log(/^2 kilometres\. 4 minutes\. average 2[3-6] kilometres an hour\.$/.test(s[1]), 'B: an update says distance, time and average speed', s[1]);
  /* the voice is busy (a turn prompt): the update waits, then is said */
  await page.evaluate(() => { window.__busy = true; });
  const before = (await said(page)).length;
  await feed(page, out.slice(360, 436));
  log((await said(page)).length === before, 'B: while a prompt is being said, the update waits');
  await page.evaluate(() => { window.__busy = false; }); await feed(page, out.slice(436, 440));
  log((await said(page)).length === before + 1, 'B: then it is said once the voice is free');
  /* turn around after 10 minutes */
  await feed(page, out.slice(440, 640));
  s = await said(page); log(s.filter(x => x.startsWith('Time to turn around')).length === 1, 'B: at 10 minutes: Time to turn around (once)', s.slice(-3).join(' | '));
  /* more: saver off brings the map back */
  await tap(page, '#rMore'); await page.waitForSelector('#mSaver'); log((await text(page, '#mSaver b')) === 'Turn battery saver off' && !!(await page.$('#mSay')), 'B: ••• has the saver switch and Say an update now');
  await tap(page, '#mSay'); s = await said(page); log(/kilometres/.test(s[s.length - 1]), 'B: Say an update now speaks one');
  await tap(page, '#rMore'); await page.waitForSelector('#mSaver'); await tap(page, '#mSaver'); await page.waitForTimeout(300);
  log(!!(await page.$('#rMap')) && !(await page.evaluate(() => document.documentElement.classList.contains('saver'))), 'B: saver off: the map is back and the screen normal');
  await tap(page, '#rMore'); await page.waitForSelector('#mSaver'); log((await text(page, '#mSaver b')) === 'Turn battery saver on', 'B: and the switch says turn it on'); await tap(page, '#mClose');
  /* head home by: 41 min after the start; riding straight out, the way back takes as long as the way out */
  await feed(page, out.slice(640, 960), 5);
  const h = await page.evaluate(() => CP.helpers.home());
  log(h && h.d > 5000 && Math.abs(h.leave - (h.by - h.need)) < 2 && h.need > 0, 'B: it knows the way back: ' + Math.round(h.d) + ' m, ' + Math.round(h.need / 60000) + ' min', JSON.stringify(h));
  s = await said(page); log(s.some(x => x.startsWith('Head home in about 10 minutes')) && !s.some(x => x.startsWith('Head home now')), 'B: 10 minutes before leaving time: Head home in 10 min', s.slice(-2).join(' | '));
  await feed(page, out.slice(960, 1300), 5);
  s = await said(page); log(s.filter(x => x.startsWith('Head home now')).length === 1, 'B: past leaving time: Head home now (once)', s.slice(-2).join(' | '));
  log(s.filter(x => x.startsWith('Head home in about')).length === 1, 'B: the 10-minute warning came only once');
  /* the fields */
  await page.evaluate(() => { const s = CP.ride.cfg(); s.pages.road = [{ t: 'fields', n: 2, f: ['toStart', 'leaveBy'] }]; });
  await page.evaluate(() => CP.app.render()); await page.waitForTimeout(200); await feed(page, out.slice(1300, 1310));
  const ts = await text(page, '.cell[data-f="toStart"] .vl span'), lb = await text(page, '.cell[data-f="leaveBy"] .vl span');
  log(/^\d+\.\d\d$/.test(ts) && +ts > 7 && /^\d+:\d\d$/.test(lb), 'B: Distance to start and Head home by fields: ' + ts + ' km, ' + lb);
  /* auto saver at 20% */
  await page.evaluate(() => { CP.ride.cfg().saver = 'auto'; CP.ride.state().battery = 0.5; }); await feed(page, out.slice(1310, 1320));
  log(!(await page.evaluate(() => CP.helpers.saving())), 'B: auto: at 50% battery the saver stays off');
  await page.evaluate(() => { CP.ride.state().battery = 0.18; }); await feed(page, out.slice(1320, 1330)); await page.waitForTimeout(200);
  s = await said(page); log(await page.evaluate(() => CP.helpers.saving() && document.documentElement.classList.contains('saver')) && s.includes('Battery low. Battery saver is on.'), 'B: at 18% it turns on by itself and says so');
  await themes(page, 'B saver ride', 'v010-saver');
  await feed(page, out.slice(1330));
  await saveRide(page);
  log(!(await page.evaluate(() => document.documentElement.classList.contains('saver'))), 'B: after the ride the screen is back to normal');
  await page.evaluate(() => { CP.ride.cfg().saver = 'off'; CP.ride.cfg().talk.every = '0'; CP.ride.cfg().home = { min: 0, km: 0, by: '', sun: false }; CP.app.save(); });
}

/* ===================== C. bike care ===================== */
console.log('\n=== C. bike care ===');
{
  await toSettings(page); await tap(page, '#sProf'); await page.waitForSelector('#pfCare');
  await page.waitForFunction(() => document.querySelector('#pfCareR').textContent !== '…');
  log(/^10 km$/.test(await text(page, '#pfCareR')), 'C: Bike care shows the km from the ride: ' + await text(page, '#pfCareR'));
  await tap(page, '#pfCare'); await page.waitForSelector('[data-cd="oil"]');
  log((await page.$$('.cj')).length === 7 && (await page.$$('.cj.due')).length === 0, 'C: 7 jobs, none due on a new bike');
  log((await text(page, '.cj:has([data-cd="oil"]) small')).includes('every 300 km · 290 km to go'), 'C: oil the chain: every 300 km, 290 to go', await text(page, '.cj:has([data-cd="oil"]) small'));
  await views(page, 'C care sheet'); await page.screenshot({ path: SHOTS + '/v010-care.png' }); await themes(page, 'C care sheet');
  await tap(page, '[data-cj="oil"]'); log((await text(page, '#sheetBody')).includes('one drop of oil on each link'), 'C: ? says how'); await tap(page, '#cjOk');
  /* change how often: 50 km, then rides past it */
  await tap(page, '[data-ce="oil"]'); await page.fill('#ceIn', '10'); await tap(page, '#ceOk'); log((await text(page, '#ceErr')).includes('50 to 50,000'), 'C: a silly interval is refused');
  await page.fill('#ceIn', '50'); await tap(page, '#ceOk'); await page.waitForSelector('[data-cd="oil"]');
  log((await cfg(page)).care.every.oil === 50, 'C: oil every 50 km saved');
  await tap(page, '[data-ce="pump"]'); log((await text(page, '#toast')).includes('goes by days'), 'C: a job by days cannot get a km interval');
  await tap(page, '#ccOk');
  await page.evaluate(() => CP.store.putRide({ id: 'rx1', name: 'Long one', who: 'me', profile: 'road', startT: window.__t + 1000, endT: window.__t + 7200000, timer: 7200000, dist: 52000, points: [], laps: [] }));
  /* 8 days later */
  await page.evaluate(() => { window.__t += 8 * 864e5; });
  await toRide(page); await page.waitForSelector('#careGo');
  log((await text(page, '#careGo b')).startsWith('🔧 Bike care: ') && (await text(page, '#careGo small')).startsWith('And 1 more'), 'C: Ride tab: bike care due (pump the tyres and oil the chain)', await text(page, '#careGo'));
  await views(page, 'C ride tab with care');
  await tap(page, '#careGo'); await page.waitForSelector('[data-cd="pump"]');
  log((await page.$$('.cj.due')).length === 2 && !!(await page.$('.cj.due [data-cd="oil"]')) && !!(await page.$('.cj.due [data-cd="pump"]')), 'C: the two jobs are red and Due now');
  await tap(page, '[data-cd="pump"]'); await tap(page, '[data-cd="oil"]');
  log((await page.$$('.cj.due')).length === 0 && Math.round((await cfg(page)).care.done.oil.km) === 62, 'C: Done clears them (oil done at 62 km)', JSON.stringify((await cfg(page)).care.done));
  await tap(page, '#ccOk'); await toRide(page); await page.waitForTimeout(300);
  log(!(await page.$('#careGo')), 'C: nothing due on the Ride tab now');
  /* set the distance */
  await toSettings(page); await tap(page, '#sProf'); await page.waitForSelector('#pfCare'); await page.waitForFunction(() => document.querySelector('#pfCareR').textContent !== '…');
  log((await text(page, '#pfCareR')) === '62 km', 'C: 62 km on the bike');
  await tap(page, '#pfCare'); await page.waitForSelector('#ccKm'); await tap(page, '#ccKm'); await page.fill('#ckIn', '2500'); await tap(page, '#ckOk'); await page.waitForSelector('#ccKm');
  log((await text(page, '#ccKm .r')) === '2,500 km' && (await page.$$('.cj.due')).length === 0, 'C: set to 2,500 km: no job jumps to due');
  log((await text(page, '.cj:has([data-cd="oil"]) small')).includes('50 km to go'), 'C: the oil job still counts from when it was done');
  await tap(page, '[data-ce="oil"]'); await tap(page, '#ceNo'); await page.waitForSelector('#ccKm');
  await tap(page, '#ccKm'); await page.fill('#ckIn', '9'); await tap(page, '#ckNo'); await page.waitForSelector('#ccKm');
  await tap(page, '#ccNew'); await tap(page, '#cnNo'); await page.waitForSelector('#ccKm');
  log((await text(page, '#ccKm .r')) === '2,500 km', 'C: Cancel and Go back change nothing');
  await tap(page, '#ccNew'); await tap(page, '#cnYes'); await page.waitForSelector('#ccKm');
  log((await text(page, '#ccKm .r')) === '0 km' && Object.keys((await cfg(page)).care.done).length === 0, 'C: new bike: back to 0 km, every job fresh');
  await tap(page, '#ccOk');
}

/* ===================== D. tyre pressure ===================== */
console.log('\n=== D. tyre pressure ===');
{
  await page.evaluate(() => { const s = CP.ride.cfg(); s.weight = 75; s.bike = 'road'; s.bikeKg = 0; CP.app.save(); CP.app.render(); }); await page.waitForSelector('#pfTyre');
  log((await text(page, '#pfTyre .r')) === '66 / 71 psi', 'D: 75 kg on a road bike (9 kg), 28 mm: 66 / 71 psi', await text(page, '#pfTyre .r'));
  await tap(page, '#pfTyre'); await page.waitForSelector('#tyW');
  log((await text(page, '#tyFb')) === '4.6' && (await text(page, '#tyRb')) === '4.9', 'D: and in bar: 4.6 / 4.9');
  await views(page, 'D tyre sheet'); await page.screenshot({ path: SHOTS + '/v010-tyre.png' }); await themes(page, 'D tyre sheet');
  await page.selectOption('#tyW', '25'); await page.waitForTimeout(60); log((await text(page, '#tyF')) === '78' && (await text(page, '#tyR')) === '83', 'D: 25 mm: higher, 78 / 83');
  await tap(page, '[data-tt="1"]'); log((await text(page, '#tyR')) === '77', 'D: tubeless: a little lower (77 rear)');
  await tap(page, '[data-ts="gravel"]'); log(+(await text(page, '#tyR')) < 70, 'D: gravel: lower again (' + await text(page, '#tyR') + ')');
  let c = await cfg(page); log(c.tyre.w === 25 && c.tyre.tl === true && c.tyre.surf === 'gravel', 'D: the choices are kept for the rider');
  await tap(page, '#tyOk'); log(!(await sheetOpen(page)), 'D: Done closes');
  /* a mountain bike and a kid */
  const mtb = await page.evaluate(() => CP.care.pressure(75, 13, 61, true, 'trail')), kid = await page.evaluate(() => CP.care.pressure(28, 9, 47, false, 'smooth')), fat = await page.evaluate(() => CP.care.pressure(85, 16, 100, true, 'trail'));
  log(mtb.rear >= 18 && mtb.rear <= 26 && mtb.front < mtb.rear, 'D: mountain bike 2.4 in tubeless on trails: ' + mtb.front + ' / ' + mtb.rear + ' psi');
  log(kid.front === 25 && kid.rear === 25, 'D: a 28 kg kid on 1.75 in tyres: never below the sensible minimum (25 psi)', JSON.stringify(kid));
  log(fat.rear >= 5 && fat.rear <= 12, 'D: fat bike: ' + fat.front + ' / ' + fat.rear + ' psi');
  log(await page.evaluate(() => CP.care.pressure(120, 10, 23, false, 'smooth').rear) <= 120, 'D: never above the most for the width');
}

/* ===================== E. help ===================== */
console.log('\n=== E. help ===');
{
  const h = await page.evaluate(() => document.documentElement.innerHTML);
  for (const q of ['Spoken updates', 'Battery saver', 'Head home alert', 'Bike care', 'Tyre pressure']) log(h.includes("'" + q + "'") || h.includes(q), 'E: Help & FAQ has ' + q);
}
log(errs.length === 0, 'no page errors', errs.join('\n'));
await browser.close(); await site.close?.();
console.log('\n' + (checks - fails) + '/' + checks + ' checks passed'); process.exit(fails ? 1 : 0);
