// v0.14: badges and unlocks, year in review with every ride on one map, share pictures, the before-ride check and lights
// reminder, planning a family ride (who is coming, calendar, weather at that time), team routes, and training plan rides.
// Everything is the real app and the real server code; only Open-Meteo is answered here.
// Run: node tests/browser/v014.test.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { openPhone, signIn, layoutKit } from './rideKit.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(here, '..', '..', '..', 'dist'), SHOTS = process.env.SHOTS || '/tmp/cp-shots'; fs.mkdirSync(SHOTS, { recursive: true });
let fails = 0, checks = 0; const log = (ok, n, extra) => { checks++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok || !extra ? '' : '\n     ' + extra)); };
const { all3 } = layoutKit(log);
const DAY = 86400000;

/* ---- Open-Meteo, 16 days of hours ---- */
const wx = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => {
  u = String(u);
  if (u.startsWith('https://api.open-meteo.com/')) {
    wx.push(u); const t0 = Math.floor(Date.now() / 3600000) * 3600, n = /forecast_days=16/.test(u) ? 384 : 12, H = Array.from({ length: n }, (_, i) => t0 + i * 3600);
    return new Response(JSON.stringify({ current: { time: t0, temperature_2m: 5, weather_code: 0, wind_speed_10m: 10, wind_direction_10m: 0, wind_gusts_10m: 15 },
      hourly: { time: H, temperature_2m: H.map(() => 21.4), precipitation_probability: H.map(() => 10), precipitation: H.map(() => 0), weather_code: H.map(() => 1), wind_speed_10m: H.map(() => 14), wind_direction_10m: H.map(() => 270) } }), { status: 200 });
  }
  return realFetch(u, o);
};

const site = await startSite(); await installBuild(site.DB, DIST);
const browser = await chromium.launch();
let ipn = 10; const nextIp = () => '10.14.0.' + (ipn++);
const tap = async (page, sel) => { await page.tap(sel); await page.waitForTimeout(80); };
const text = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent : null; }, sel);
const sheetOpen = page => page.evaluate(() => document.querySelector('#sheet').style.display === 'flex');
const sheet = page => text(page, '#sheetBody');
async function phone(email, t, w = 393, h = 852, extra = {}) {
  const st = await signIn(site, email, nextIp());
  const o = await openPhone(browser, site, st, w, h, extra);
  await o.ctx.addInitScript(t => { window.__cpNoBadgeCheer = false; window.__t = t; window.__cpNow = () => window.__t; window.__spoken = []; window.__x = 0; window.__shared = [];
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel() {}, get speaking() { return false; }, speak(u) { window.__spoken.push(u.text); } } }); window.SpeechSynthesisUtterance = function (t) { this.text = t; };
    navigator.canShare = d => !!(d && d.files); navigator.share = d => { window.__shared.push({ title: d.title, files: (d.files || []).map(f => ({ name: f.name, type: f.type, size: f.size })) }); return Promise.resolve(); };
    const D = Date.now; Date.now = () => window.__t; }, t);
  await o.page.goto(site.url + '/', { waitUntil: 'networkidle' }); await o.page.waitForTimeout(150);
  return o;
}
/* a saved ride: n km east from Winnipeg, with climbing; o adds fields (workout, routeName...) */
const ride = (page, t, km, o) => page.evaluate(([t, km, o]) => {
  const pts = []; const n = Math.max(2, Math.round(km * 5)); for (let i = 0; i <= n; i++) pts.push({ t: t + i * 12000, lat: 49.9 + (o.dy || 0) + Math.sin(i / 7) * 0.002, lon: -97.2 + (o.dx || 0) + i * km / n * 1000 / 111320 / Math.cos(49.9 * Math.PI / 180), alt: 240, spd: 7 });
  const r = Object.assign({ id: 'r' + t, name: 'Ride ' + new Date(t).toDateString(), who: CP.riders.cur(), profile: 'road', startT: t, endT: t + km * 150000, timer: km * 150000, elapsed: km * 150000, dist: km * 1000, avgSpd: 6.7, maxSpd: 8, asc: 0, desc: 0, kcal: 100, points: pts, laps: [], events: [], gaps: [], pws: [], hrs: [], sum: {} }, o);
  delete r.dx; delete r.dy; return CP.store.putRide(r);
}, [t, km, o || {}]);
const stopRide = async page => { await tap(page, '#cS'); await page.waitForSelector('#sDis'); await tap(page, '#sDis'); await page.waitForSelector('#dYes'); await tap(page, '#dYes'); await page.waitForSelector('#rStart'); };
/* n seconds of riding east at 6 m/s (GPS fix, screen tick) */
const step = (page, n) => page.evaluate(n => { for (let i = 0; i < n; i++) { window.__t += 1000; window.__x += 6; window.__feed({ t: window.__t, lat: 49.9, lon: -97.2 + window.__x / 111320 / Math.cos(49.9 * Math.PI / 180), alt: 240, acc: 5, spd: 6 }); window.CP.ride.tick(); } }, n);

/* ===================== A. badges, levels and unlocks ===================== */
console.log('\n=== A. badges and unlocks ===');
const T0 = Date.UTC(2026, 11, 16, 15, 0, 0);   // Wednesday 9 am in Winnipeg
const A1 = await phone('badges14@example.com', T0 + 6 * DAY); const pa = A1.page;
{
  const u = await pa.evaluate(() => {
    const B = CP.badges, ids = B.BADGES.map(b => b.id), L = CP.avatar.lists, F = CP.bikeArt.FUNS.map(f => f[0]), A_ = L.ACC_STYLES.map(a => a[0]);
    const rw = B.REWARDS.every(r => (r.k === 'acc' ? A_ : F).indexOf(r.v) >= 0 && (r.lvl || ids.indexOf(r.badge) >= 0));
    let rnd = true; for (let i = 0; i < 400; i++) { const l = CP.avatar.random(); if (L.ACC_REWARD.indexOf(l.acc) >= 0 || CP.bikeArt.REWARD.indexOf(l.bikeFun) >= 0) rnd = false; }
    const sat = new Date(2026, 11, 19, 10).getTime(), sun = new Date(2026, 11, 20, 10).getTime(), mon = new Date(2026, 11, 21, 10).getTime();
    const wk = B.earned([{ startT: sat, dist: 3000 }, { startT: sun, dist: 3000 }]).weekend != null, nwk = B.earned([{ startT: sun, dist: 3000 }, { startT: mon, dist: 3000 }]).weekend == null;
    return { uniq: new Set(ids).size === ids.length, n: ids.length, rw, rnd, wk, nwk };
  }).catch(e => ({ err: String(e) }));
  log(u.uniq && u.n >= 12, 'A: badge ids are unique (' + u.n + ' badges)', JSON.stringify(u));
  log(u.rw, 'A: every unlock is a real look item, opened by a real level or badge');
  log(u.rnd, 'A: Random never picks a locked reward item (400 tries)');
  log(u.wk && u.nwk, 'A: Weekend rider needs a Saturday and the Sunday after it');

  await ride(pa, T0, 5.5, {}); await ride(pa, T0 + DAY, 12, {}); await ride(pa, T0 + 2 * DAY, 26, { asc: 140 });
  await pa.evaluate(() => CP.app.go('progress')); await pa.waitForSelector('#pgSeg');
  await tap(pa, '#pgSeg button[data-pt="trophies"]'); await pa.waitForSelector('.bdg');
  const got = await pa.evaluate(() => [...document.querySelectorAll('.bdg .bd.on')].map(b => b.dataset.bd));
  log(['first', 'k5', 'k10', 'k25', 'hill', 'three'].every(x => got.includes(x)) && !got.includes('k50'), 'A: Trophies shows the badges earned: ' + got.join(','));
  const lockedA = await pa.evaluate(() => document.querySelector('.bdg .bd[data-bd="k50"]').getAttribute('aria-label'));
  log(/not yet: Ride 50 km/.test(lockedA), 'A: a locked badge says how to earn it: ' + lockedA);
  const unl = await pa.evaluate(() => [...document.querySelectorAll('.card')].find(c => /Unlocks/.test(c.textContent)).textContent);
  log(/✓ Lightning bolts/.test(unl) && /✓ Viking helmet/.test(unl) && /🔒 Party hat\s*Reach level 2/.test(unl) && /🔒 Trophy on the bike/.test(unl), 'A: Unlocks: bolts and Viking open, party hat needs level 2, trophy locked: ' + unl.replace(/\s+/g, ' ').slice(0, 200));
  await tap(pa, '.bdg .bd[data-bd="k50"]'); log(/Unlocks: Trophy on the bike/.test(await sheet(pa)), 'A: tapping a badge says what it unlocks');
  await pa.screenshot({ path: SHOTS + '/v014-badges.png' }); await all3(pa, 'A badge sheet'); await tap(pa, '#bdOk');
  await pa.evaluate(() => window.scrollTo(0, document.querySelector('.bdg').getBoundingClientRect().top + scrollY - 80)); await pa.screenshot({ path: SHOTS + '/v014-badges-grid.png' });
  await all3(pa, 'A trophies with badges');

  /* the look maker: locked items have a lock and say how to open them; open ones can be picked */
  await pa.evaluate(() => CP.profile.editLook()); await pa.waitForSelector('#avOpts button[data-k="acc"][data-s="viking"]'); await pa.waitForTimeout(300);
  const lk = await pa.evaluate(() => ({ party: !!document.querySelector('#avOpts button[data-s="party"].lk'), viking: !!document.querySelector('#avOpts button[data-s="viking"].lk'), crown: document.querySelector('#avOpts button[data-s="crown"]').getAttribute('aria-label') }));
  log(lk.party && !lk.viking && /Locked\. Reach level 5/.test(lk.crown), 'A: look maker: party hat and crown locked (says level 5), Viking open', JSON.stringify(lk));
  await tap(pa, '#avOpts button[data-s="party"]'); const toast1 = await text(pa, '#toast');
  log(/🔒 Reach level 2/.test(toast1 || '') && (await pa.evaluate(() => document.querySelector('#avOpts button[data-k="acc"].on').dataset.s)) !== 'party', 'A: tapping a locked item says why and does not pick it: ' + toast1);
  await tap(pa, '#avOpts button[data-s="viking"]'); log((await pa.evaluate(() => document.querySelector('#avOpts button[data-k="acc"].on').dataset.s)) === 'viking', 'A: an unlocked item can be picked');
  await pa.screenshot({ path: SHOTS + '/v014-look-locks.png' });
  await tap(pa, '#avOk'); log((await pa.evaluate(() => CP.ride.cfg().look.acc)) === 'viking', 'A: the Viking helmet is saved');

  /* after a ride: the first look counts what you had, quietly; a new badge then gets a cheer with what it unlocked */
  const first = await pa.evaluate(() => CP.progress.afterRide({ who: 'me' }).then(() => ({ s: document.querySelector('#sheet').style.display === 'flex' ? document.querySelector('#sheetBody').textContent : '', b: CP.riders.get('me').badges })));
  log(first.b && first.b.got.k25 && !/New badge/.test(first.s), 'A: a rider from before badges gets them counted without a flood of cheers');
  await pa.evaluate(() => CP.app.closeSheet());
  await ride(pa, T0 + 3 * DAY, 52, {});
  await pa.evaluate(() => CP.progress.afterRide({ who: 'me' })); await pa.waitForTimeout(200);
  const ch = await sheet(pa);
  log(/Half century/.test(ch) && /Level 2!/.test(ch) && /Unlocked:.*Party hat.*Trophy on the bike|Unlocked:.*Trophy on the bike.*Party hat/.test(ch), 'A: a new badge and level 2: one cheer that says what they unlocked: ' + ch.replace(/\s+/g, ' ').slice(0, 160));
  await pa.screenshot({ path: SHOTS + '/v014-cheer.png' }); await all3(pa, 'A cheer'); await pa.evaluate(() => CP.app.closeSheet());
  await pa.evaluate(() => CP.progress.afterRide({ who: 'me' })); await pa.waitForTimeout(150);
  log(!(await sheetOpen(pa)), 'A: the same badge does not cheer twice');
  /* the Sunday after a Saturday ride */
  await ride(pa, T0 + 4 * DAY, 30, {});
  await pa.evaluate(() => CP.progress.afterRide({ who: 'me' })); await pa.waitForTimeout(150);
  const lv = await sheet(pa); log(/Weekend rider/.test(lv) && !/Level/.test(lv), 'A: a Sunday ride after Saturday: Weekend rider: ' + lv.replace(/\s+/g, ' ').slice(0, 120));
  await pa.evaluate(() => CP.app.closeSheet());
  await pa.evaluate(() => CP.profile.editLook()); await pa.waitForTimeout(400);
  log(!(await pa.$('#avOpts button[data-s="party"].lk')) && !!(await pa.$('#avOpts button[data-s="crown"].lk')), 'A: the party hat is open now; the crown is still locked');
  await pa.evaluate(() => CP.app.closeSheet());
  log((await pa.evaluate(() => CP.avatar.bust(Object.assign(CP.avatar.def(), { acc: 'wizard' }), 48))).length > 500 && (await pa.evaluate(() => CP.bikeArt.svg(Object.assign(CP.avatar.def(), { bikeFun: 'wings' }), 48))).includes('#ffffff'), 'A: the new hats and bike extras draw');
}

/* ===================== B. year in review, map, share pictures ===================== */
console.log('\n=== B. year in review ===');
{
  await ride(pa, Date.UTC(2025, 6, 3, 15), 18, { routeName: 'Park loop' });
  await ride(pa, T0 - 30 * DAY, 15, { routeName: 'Park loop', routeDone: true, dx: 0.05 });
  await ride(pa, T0 - 20 * DAY, 15, { routeName: 'Park loop', dy: 0.03 });
  await ride(pa, T0 - 10 * DAY, 20, { routeName: 'River trail', dy: -0.03 });
  await pa.evaluate(() => CP.app.go('history')); await pa.waitForSelector('#hYear');
  await tap(pa, '#hYear'); await pa.waitForSelector('#yrSeg');
  const yrs = await pa.evaluate(() => [...document.querySelectorAll('#yrSeg button')].map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')));
  log(yrs.join(',') === '2026*,2025,All time', 'B: years with rides, newest first, and All time: ' + yrs.join(','));
  const card = await pa.evaluate(() => document.querySelector('#hist').textContent.replace(/\s+/g, ' '));
  log(/My 2026 on the bike/.test(card) && /Rides\s*8/.test(card) && /Days riding\s*8/.test(card), 'B: totals for 2026: ' + card.slice(0, 200));
  log(/Longest ride.*52/.test(card) && /Favourite route\s*Park loop\s*2 times/.test(card), 'B: longest ride and favourite route (2 times this year)');
  await pa.waitForFunction(() => CP.year.state().map && CP.year.state().map._lines, null, { timeout: 8000 }).catch(() => {});
  const lines = await pa.evaluate(() => { const m = CP.year.state().map; return m && m._lines ? m._lines.getLatLngs().length : 0; });
  log(lines === 8, 'B: every 2026 GPS ride is on the map: ' + lines);
  const badgesY = await pa.evaluate(() => CP.year.state().sum.badges.map(b => b.id));
  log(badgesY.includes('k50') && badgesY.includes('route'), 'B: badges earned that year: ' + badgesY.join(','));
  await pa.screenshot({ path: SHOTS + '/v014-year.png', fullPage: true }); await all3(pa, 'B year in review');
  await tap(pa, '#yrSeg button[data-y="all"]'); await pa.waitForSelector('#yrShare');
  log(/All my rides/.test(await text(pa, '#hist')) && /Rides\s*9/.test(await text(pa, '#hist')) && (await pa.evaluate(() => CP.year.state().sum.fav.n)) === 3, 'B: All time: 9 rides, Park loop 3 times');
  /* a ride saved before outlines were kept: worked out from the full ride */
  await pa.evaluate(() => new Promise(ok => { const q = indexedDB.open('crankpulse'); q.onsuccess = () => { const db = q.result, t = db.transaction('meta', 'readwrite'), s = t.objectStore('meta'); const g = s.get('r' + Date.UTC(2025, 6, 3, 15)); g.onsuccess = () => { const m = g.result; delete m.trace; s.put(m); }; t.oncomplete = ok; }; }));
  await tap(pa, '#yrSeg button[data-y="2025"]'); await pa.waitForFunction(() => CP.year.state().map && CP.year.state().map._lines, null, { timeout: 8000 }).catch(() => {});
  log((await pa.evaluate(() => { const m = CP.year.state().map; return m && m._lines ? m._lines.getLatLngs().length : 0; })) === 1, 'B: an older ride with no outline still shows on the map');
  log(!(await pa.$('.yrm')) === false, 'B: month by month for a year');
  await tap(pa, '#yrShare'); await pa.waitForSelector('#shImg', { timeout: 8000 });
  const img = await pa.evaluate(() => new Promise(ok => { const i = document.querySelector('#shImg'); const f = () => ok({ w: i.naturalWidth, h: i.naturalHeight, src: i.src.slice(0, 22) }); if (i.complete) f(); else i.onload = f; }));
  log(img.w === 1080 && img.h === 1350 && img.src === 'data:image/png;base64,', 'B: the year picture is 1080 x 1350: ' + JSON.stringify(img));
  await pa.screenshot({ path: SHOTS + '/v014-share-year.png' }); await all3(pa, 'B share sheet');
  await tap(pa, '#shGo'); await pa.waitForTimeout(200);
  const sh = await pa.evaluate(() => window.__shared.slice(-1)[0]);
  log(sh && sh.files[0].type === 'image/png' && sh.files[0].size > 20000 && /crankpulse-my-2025-on-the-bike\.png/.test(sh.files[0].name), 'B: Share sends the picture to the share sheet: ' + JSON.stringify(sh));
  await pa.evaluate(() => CP.app.closeSheet());
  /* one ride's picture, from History */
  await tap(pa, '#yrBack'); await pa.waitForSelector('#hist .item[data-id]');
  await tap(pa, '#hist .item[data-id]'); await pa.waitForSelector('#hShare');
  await tap(pa, '#hShare'); await pa.waitForSelector('#shImg', { timeout: 8000 }); await pa.waitForTimeout(300);
  const im2 = await pa.evaluate(() => { const c = document.createElement('canvas'), i = document.querySelector('#shImg'); c.width = 1080; c.height = 1350; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const px = (x, y) => [...g.getImageData(x, y, 1, 1).data].slice(0, 3); let lime = 0; for (let y = 320; y < 950; y += 6) for (let x = 90; x < 990; x += 6) { const p = px(x, y); if (p[0] > 190 && p[1] > 230 && p[2] < 110) lime++; } return { lime, w: i.naturalWidth }; });
  log(im2.w === 1080 && im2.lime > 30, 'B: the ride picture has the route outline drawn on it (' + im2.lime + ' lime dots)');
  await pa.screenshot({ path: SHOTS + '/v014-share-ride.png' });
  const dl = pa.waitForEvent('download', { timeout: 4000 }).catch(() => null); await tap(pa, '#shSave'); const d = await dl;
  log(d && /\.png$/.test(d.suggestedFilename()), 'B: Save picture downloads a PNG: ' + (d && d.suggestedFilename()));
  await pa.evaluate(() => CP.app.closeSheet());
  const hs = await pa.evaluate(() => [].concat(...CP.help.sections().map(x => x.qs.map(q => q[0]))));
  log(['Badges and unlocks', 'Training plan rides', 'Year in review and where you have been', 'Share a picture of a ride', 'Plan a family ride', 'Team routes', 'Before-ride check', 'Lights reminder'].every(x => hs.includes(x)), 'B: Help has the new pages');
}
log(A1.errs.length === 0, 'no errors on phone A: ' + A1.errs.slice(0, 3).join(' | '));

/* ===================== C. before-ride check and lights ===================== */
console.log('\n=== C. before-ride check ===');
const SUN = Date.UTC(2026, 11, 20, 22, 0, 0);    // 4 pm in Winnipeg, sunset about 4:30
const C1 = await phone('check14@example.com', SUN, 393, 852, { timezoneId: 'America/Winnipeg' }); const pc = C1.page;
{
  await step(pc, 3);
  await pc.evaluate(() => { CP.ride.cfg().birth = 1980; CP.app.save(); CP.app.go('ride'); }); await pc.waitForSelector('#rStart');
  await tap(pc, '#rStart'); await pc.waitForTimeout(200);
  log(!!(await pc.$('#rCtl #cS')), 'C: a grown-up starts straight away (check is off for adults to start with)');
  await stopRide(pc); await pc.waitForTimeout(300);
  await pc.evaluate(() => { CP.ride.cfg().birth = 2016; CP.app.save(); CP.app.go('ride'); }); await pc.waitForSelector('#rStart'); await step(pc, 2);
  await tap(pc, '#rStart'); await pc.waitForSelector('#pcL');
  const s = await sheet(pc), items = await pc.evaluate(() => [...document.querySelectorAll('#pcL [data-pc]')].map(b => b.dataset.pc));
  log(/Ready to ride/.test(s) && items.join(',') === 'helmet,lights,water,tyres', 'C: a 10-year-old gets the check: ' + items.join(','));
  const sunTxt = await pc.evaluate(() => CP.geo.sun(new Date(window.__t), 49.9, -97.2).set.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
  log((await text(pc, '#pcSun')).includes('Sunset is at ' + sunTxt), 'C: sunset is near, so it says when and to turn lights on: ' + await text(pc, '#pcSun'));
  log(await pc.evaluate(() => document.querySelector('#pcGo').disabled), 'C: Start waits until every box is ticked');
  await pc.screenshot({ path: SHOTS + '/v014-check.png' }); await all3(pc, 'C check sheet');
  for (const k of items.slice(0, 3)) await tap(pc, '#pcL [data-pc="' + k + '"]');
  log(await pc.evaluate(() => document.querySelector('#pcGo').disabled), 'C: still waiting with one left');
  await tap(pc, '#pcL [data-pc="tyres"]'); log(!(await pc.evaluate(() => document.querySelector('#pcGo').disabled)), 'C: all ticked: Start is ready');
  await tap(pc, '#pcGo'); await pc.waitForSelector('#rCtl #cS'); log(true, 'C: the ride starts');
  await step(pc, 600); log(!(await pc.evaluate(() => window.__spoken.some(x => /lights on/i.test(x)))), 'C: no lights reminder 20+ minutes before sunset');
  const sunset = await pc.evaluate(() => CP.geo.sun(new Date(window.__t), 49.9, -97.2).set.getTime());
  await step(pc, Math.round((sunset - 20 * 60000 - (await pc.evaluate(() => window.__t))) / 1000) + 40);
  const sp = await pc.evaluate(() => window.__spoken.filter(x => /lights on/i.test(x)));
  log(sp.length === 1 && /sun sets soon/.test(sp[0]) && /Lights on/.test(await text(pc, '#rAlert') || await text(pc, '.alert') || 'Lights on'), 'C: 20 minutes before sunset: "Lights on!" once: ' + sp.join(' | '));
  await step(pc, 300); log((await pc.evaluate(() => window.__spoken.filter(x => /lights on/i.test(x)).length)) === 1, 'C: and only once');
  await stopRide(pc); await pc.waitForTimeout(300);
  /* settings: turn it off for this rider, choose items */
  await pc.evaluate(() => CP.app.go('settings')); await pc.waitForSelector('#rsPC');
  log(/On for kids/.test(await text(pc, '#rsPC')) && /4 items/.test(await text(pc, '#rsPC')), 'C: Settings shows the check: ' + (await text(pc, '#rsPC')).replace(/\s+/g, ' '));
  await tap(pc, '#rsPC'); await pc.waitForSelector('#pcOn'); await tap(pc, '#pcI [data-pi="brakes"]'); await tap(pc, '#pcNo');
  log(!(await pc.evaluate(() => CP.ride.cfg().check.items.includes('brakes'))), 'C: Cancel keeps the list as it was');
  await tap(pc, '#rsPC'); await pc.waitForSelector('#pcOn');
  await tap(pc, '#pcI [data-pi="snack"]'); await tap(pc, '#pcI [data-pi="water"]'); await all3(pc, 'C check settings'); await tap(pc, '#pcOk');
  log((await pc.evaluate(() => CP.ride.cfg().check.items.join(','))) === 'helmet,lights,tyres,snack', 'C: chosen items are saved in list order');
  await tap(pc, '#rsPC'); await tap(pc, '#pcOn'); await tap(pc, '#pcOk');
  log((await pc.evaluate(() => CP.ride.cfg().check.on)) === false && /Off/.test(await text(pc, '#rsPC')), 'C: it can be turned off');
  await tap(pc, '#rsLT'); await pc.waitForSelector('#sheetBody .item[data-v="0"]'); await tap(pc, '#sheetBody .item[data-v="0"]');
  log((await pc.evaluate(() => CP.ride.cfg().check.lights)) === false, 'C: the lights reminder can be turned off');
  /* in the dark */
  await pc.evaluate(() => { CP.ride.cfg().check.on = true; window.__t += 2 * 3600000; CP.app.go('ride'); }); await pc.waitForSelector('#rStart'); await step(pc, 2);
  await tap(pc, '#rStart'); await pc.waitForSelector('#pcL');
  log(/It is dark/.test(await text(pc, '#pcSun')) && !!(await pc.$('#pcL [data-pc="lights"]')), 'C: after dark it says lights on, and lights is on the list');
  await tap(pc, '#pcSkip'); await pc.waitForSelector('#rCtl #cS'); log(true, 'C: Start anyway skips the check');
  await stopRide(pc); await pc.waitForTimeout(200);
}
log(C1.errs.length === 0, 'no errors on phone C: ' + C1.errs.slice(0, 3).join(' | '));

/* ===================== D. plan a family ride, team routes ===================== */
console.log('\n=== D. plan a family ride ===');
const NOW = Date.now();
const P1 = await phone('mum14@example.com', NOW), P2 = await phone('kid14@example.com', NOW, 1280, 800);
const pm = P1.page, pk = P2.page;
{
  const tm = await pm.evaluate(() => CP.sync.call('/api/teams', { method: 'POST', body: JSON.stringify({ name: 'Family' }) }, CP.riders.accountFor('me').tok).then(j => j.team));
  await pk.evaluate(c => CP.sync.call('/api/teams/join', { method: 'POST', body: JSON.stringify({ code: c }) }, CP.riders.accountFor('me').tok), tm.code);
  /* mum sends a route to the team */
  await pm.evaluate(() => { const pts = []; for (let i = 0; i <= 120; i++) pts.push([49.9, -97.2 + i * 0.0006, 240]); const r = CP.nav.make(pts, { name: 'Zoo loop', src: 'drawn' }); return CP.routes.save(r).then(() => { CP.routes.state().open = r.id; CP.app.go('routes'); }); });
  await pm.waitForSelector('#rvTeam'); await tap(pm, '#rvTeam'); await pm.waitForTimeout(600);
  log(/Sent to Family/.test(await text(pm, '#toast')), 'D: Send to team: ' + await text(pm, '#toast'));
  /* the kid sees it in the team's Plan page and saves it */
  await pk.evaluate(id => { CP.app.go('teams'); CP.teams.state().id = id; CP.teams.state().tab = 'plan'; CP.app.render(); }, tm.id); await pk.waitForSelector('#tpNew');
  const trl = await text(pk, '#tmPane'); log(/Team routes/.test(trl) && /Zoo loop/.test(trl) && /from Rider|from mum/i.test(trl) && /Get it/.test(trl), 'D: the kid sees Zoo loop in Team routes: ' + trl.replace(/\s+/g, ' ').slice(0, 200));
  await pk.screenshot({ path: SHOTS + '/v014-plan-empty.png' });
  await tap(pk, '#tmPane [data-tr]'); await pk.waitForSelector('#trGet'); await all3(pk, 'D team route sheet');
  await tap(pk, '#trGet'); await pk.waitForSelector('#rvBack', { timeout: 5000 });
  const kr = await pk.evaluate(() => (CP.routes.state().list || []).map(o => o.id + ':' + o.name + ':' + o.src));
  log(kr.length === 1 && /^tmr[a-f0-9]{12}:Zoo loop:team$/.test(kr[0]), 'D: Save to my Routes puts it in the kid\'s Routes: ' + kr.join(','));
  log(/From your team/.test(await text(pk, '#rtBody, #tmBody, main') || await pk.evaluate(() => document.body.textContent)), 'D: the route says it came from the team');
  /* mum plans a ride with that route, tomorrow at 10 */
  await pm.evaluate(id => { CP.app.go('teams'); CP.teams.state().id = id; CP.teams.state().team = null; CP.teams.state().tab = 'plan'; CP.app.render(); }, tm.id); await pm.waitForSelector('#tpNew');
  await tap(pm, '#tpNew'); await pm.waitForSelector('#tpNo'); await tap(pm, '#tpNo'); log(!(await sheetOpen(pm)), 'D: Plan a ride can be cancelled');
  await tap(pm, '#tpNew'); await pm.waitForSelector('#tpT');
  await pm.fill('#tpT', 'Zoo ride'); await pm.fill('#tpN', 'Bring a snack');
  await tap(pm, '#tpR'); await pm.waitForSelector('#sheetBody .item[data-v^="r"]'); await tap(pm, '#sheetBody .item[data-v^="r"]'); await pm.waitForSelector('#tpT');
  log((await text(pm, '#tpRn')) === 'Zoo loop' && (await pm.inputValue('#tpT')) === 'Zoo ride' && (await pm.inputValue('#tpN')) === 'Bring a snack', 'D: picking the route keeps what was typed');
  await all3(pm, 'D plan sheet');
  await pm.fill('#tpT', ''); await tap(pm, '#tpOk'); log(/Say what/.test(await text(pm, '#tpErr')), 'D: a ride needs a name');
  await pm.fill('#tpT', 'Zoo ride'); await tap(pm, '#tpOk'); await pm.waitForTimeout(700);
  log(/Ride planned/.test(await text(pm, '#toast')) && /Zoo ride/.test(await text(pm, '#tmPane')) && /Zoo loop \(/.test(await text(pm, '#tmPane [data-pr]')) && /Going/.test(await text(pm, '#tmPane [data-pr]')), 'D: planned; mum is going: ' + (await text(pm, '#tmPane [data-pr]')).replace(/\s+/g, ' '));
  const planAt = await pm.evaluate(() => CP.ride.cfg().planned[0].at);
  const want = new Date(NOW + DAY); want.setHours(10, 0, 0, 0);
  log(planAt === want.getTime(), 'D: at tomorrow 10:00 on the phone\'s clock');
  /* the kid answers */
  await pk.evaluate(() => CP.app.go('teams')); await pk.waitForSelector('#tmPane [data-pr]');
  log(/Answer/.test(await text(pk, '#tmPane [data-pr]')), 'D: the kid sees the planned ride, not answered yet');
  await tap(pk, '#tmPane [data-pr]'); await pk.waitForSelector('#tpAns');
  await pk.waitForFunction(() => !/loading/.test(document.querySelector('#tpWx').textContent), null, { timeout: 6000 }).catch(() => {});
  const w = await text(pk, '#tpWx'); log(/21°/.test(w) && /10% rain/.test(w) && /wind 14 km\/h from the west/.test(w), 'D: weather at that time where the route starts: ' + w);
  log(wx.some(u => /forecast_days=16/.test(u) && /latitude=49\.90/.test(u)), 'D: the weather was asked for the route\'s start');
  await pk.screenshot({ path: SHOTS + '/v014-ride-sheet.png' }); await all3(pk, 'D planned ride sheet');
  await tap(pk, '#tpAns button[data-yes="0"]'); await pk.waitForTimeout(500);
  await tap(pk, '#tpAns button[data-yes="1"]'); await pk.waitForTimeout(700);
  log(/See you there/.test(await text(pk, '#toast')), 'D: I\'m going: ' + await text(pk, '#toast'));
  const kp = await pk.evaluate(() => CP.ride.cfg().planned); log(kp.length === 1 && kp[0].title === 'Zoo ride' && /^r/.test(kp[0].route), 'D: the kid\'s phone keeps the ride for the day');
  await tap(pk, '#tpRt'); await pk.waitForTimeout(400); log(/is set for your next ride/.test(await text(pk, '#toast')) && (await pk.evaluate(() => CP.ride.cfg().routeId)).startsWith('tmr'), 'D: Ride this route (from the planned ride) sets it');
  await pk.evaluate(() => { CP.routes.choose(null); CP.app.render(); }); await tap(pk, '#tmPane [data-pr]'); await pk.waitForSelector('#tpAns');
  /* calendar */
  await pk.evaluate(() => { navigator.canShare = () => false; });
  const dl = pk.waitForEvent('download', { timeout: 4000 }).catch(() => null); await tap(pk, '#tpCal'); const d = await dl;
  const ics = d ? fs.readFileSync(await d.path(), 'utf8') : '';
  const z = new Date(planAt).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  log(/BEGIN:VEVENT/.test(ics) && ics.includes('DTSTART:' + z) && /TRIGGER:-PT1H/.test(ics) && /SUMMARY:🚲 Zoo ride/.test(ics) && /Route: Zoo loop/.test(ics) && /\r\n/.test(ics), 'D: Add to my calendar: a calendar file with an alarm an hour before (' + (d && d.suggestedFilename()) + ')');
  await pk.evaluate(() => CP.app.closeSheet());
  /* mum sees who is coming */
  await pm.evaluate(() => CP.app.go('teams')); await pm.waitForTimeout(800);
  log(/✓ .*,/.test(await text(pm, '#tmPane [data-pr]')), 'D: mum sees two going: ' + (await text(pm, '#tmPane [data-pr]')).replace(/\s+/g, ' '));
  await pm.screenshot({ path: SHOTS + '/v014-plan.png' });
  /* on the day: the Ride tab shows it, and the route is one tap */
  await pk.evaluate(t => { window.__t = t; CP.app.go('ride'); }, planAt - 2 * 3600000); await pk.waitForSelector('.plb');
  log(/Today: Zoo ride at 10:00/.test(await text(pk, '.plb')) && /Zoo loop/.test(await text(pk, '.plb')), 'D: the Ride tab on the day: ' + (await text(pk, '.plb')).replace(/\s+/g, ' '));
  await pk.screenshot({ path: SHOTS + '/v014-banner.png' }); await all3(pk, 'D ride tab banner');
  await tap(pk, '#plRt'); await pk.waitForTimeout(400);
  log((await pk.evaluate(() => CP.ride.cfg().routeId)).startsWith('tmr') && /Route is set/.test(await text(pk, '.plb')), 'D: Use the route sets it for the ride');
  await pk.evaluate(t => { window.__t = t; CP.app.go('ride'); }, planAt + DAY); await pk.waitForSelector('#rStart');
  log(!(await pk.$('.plb')), 'D: the next day the banner is gone');
  /* only the planner or owner deletes; deleting a team route leaves copies */
  await pk.evaluate(() => CP.app.go('teams')); await pk.waitForSelector('#tmPane [data-pr]'); await tap(pk, '#tmPane [data-pr]'); await pk.waitForSelector('#tpAns');
  log(!(await pk.$('#tpDel')), 'D: the kid cannot delete mum\'s planned ride'); await pk.evaluate(() => CP.app.closeSheet());
  await tap(pk, '#tmPane [data-tr]'); await pk.waitForSelector('#trOk'); log(!(await pk.$('#trDel')), 'D: nor mum\'s team route');
  await pk.evaluate(() => { CP.routes.choose(null); }); await tap(pk, '#trUse'); await pk.waitForTimeout(400); log((await pk.evaluate(() => CP.ride.cfg().routeId)).startsWith('tmr') && !(await sheetOpen(pk)), 'D: Ride this route (team route) sets it for the next ride');
  await tap(pm, '#tmPane [data-tr]'); await pm.waitForSelector('#trDel'); await tap(pm, '#trDel'); await pm.waitForTimeout(700);
  log(!/Zoo loop/.test(await text(pm, '#tmPane .card:last-child')), 'D: mum removes the route from the team');
  log(/Zoo ride/.test(await text(pm, '#tmPane')) && !/Zoo loop \(/.test(await text(pm, '#tmPane')), 'D: the planned ride stays, without the route');
  await pk.evaluate(() => CP.routes.load()); log((await pk.evaluate(() => CP.routes.state().list.length)) === 1, 'D: the kid keeps the copy they saved');
  await tap(pm, '#tmPane [data-pr]'); await pm.waitForSelector('#tpDel'); await tap(pm, '#tpDel'); await pm.waitForTimeout(700);
  log(/Nothing planned/.test(await text(pm, '#tmPane')), 'D: mum deletes the planned ride');
  /* weather too far ahead */
  const far = await pm.evaluate(t => CP.sync.call('/api/weather?lat=49.9&lon=-97.2&at=' + (t + 20 * 86400000), {}, CP.riders.accountFor('me').tok), NOW);
  log(far.far === true, 'D: weather for a ride 20 days away: ready later');
}
log(P1.errs.length === 0 && P2.errs.length === 0, 'no errors on the family phones: ' + P1.errs.concat(P2.errs).slice(0, 3).join(' | '));

/* ===================== E. training plan rides ===================== */
console.log('\n=== E. training plan ===');
{
  const W0 = Date.UTC(2026, 11, 21, 15);    // Monday 9 am
  const E1 = await phone('plan14@example.com', W0 + 2 * DAY); const pe = E1.page;
  await pe.evaluate(([t, D]) => { const r = CP.riders.get(CP.riders.cur()); r.goal = { kind: 'event', name: 'Fondo', km: 100, date: t + 56 * D, set: t - 20 * D }; CP.ride.cfg().ftp = 220; CP.app.save(); }, [W0, DAY]);
  for (let i = 0; i < 6; i++) await ride(pe, W0 - (30 - i * 2) * DAY, 30, {});
  await pe.evaluate(() => CP.app.go('progress')); await pe.waitForSelector('#sesL');
  const s1 = await pe.evaluate(() => [...document.querySelectorAll('#sesL .item')].map(e => e.textContent.replace(/\s+/g, ' ')));
  log(s1.length >= 3 && /Long ride: \d+ km/.test(s1.join('|')) && /easy ride/.test(s1.join('|')), 'E: this week has key workouts, a long ride and an easy ride: ' + s1.join(' | '));
  log(!!(await pe.$('#sesBack')) && /missed/.test(await text(pe, '#sesBack')), 'E: nothing ridden last week: this week starts a step easier: ' + await text(pe, '#sesBack'));
  const k1 = await pe.evaluate(() => document.querySelector('#sesL [data-sw]').dataset.sw);
  log(k1 === 'tempo' || k1 === 'endurance' || k1 === 'sweetspot', 'E: the key workout this week (stepped back): ' + k1);
  await pe.screenshot({ path: SHOTS + '/v014-plan-week.png', fullPage: true }); await all3(pe, 'E plan week');
  await tap(pe, '#sesL [data-sw]'); await pe.waitForSelector('#rStart');
  log((await pe.evaluate(() => CP.ride.cfg().wkId)) === k1, 'E: Ride it sets the workout for the next ride');
  /* do it, and the long ride */
  const nm = await pe.evaluate(id => CP.train.LIB.find(w => w.id === id).name, k1);
  await ride(pe, W0 + 3600000, 25, { workout: nm });
  await pe.evaluate(() => CP.app.go('progress')); await pe.waitForSelector('#sesL');
  const lkm = await pe.evaluate(() => +(/Long ride: (\d+) km/.exec(document.querySelector('#sesL').textContent) || [0, 0])[1]);
  await ride(pe, W0 + DAY + 3600000, lkm, {});
  await pe.evaluate(() => CP.app.go('ride')); await pe.evaluate(() => CP.app.go('progress')); await pe.waitForSelector('#sesL');
  const done = await pe.evaluate(() => [...document.querySelectorAll('#sesL .item')].map(e => e.dataset.ses + (e.classList.contains('done') ? '✓' : '')));
  log(done.includes('k1✓') && done.includes('lr✓') && !done.includes('ez✓'), 'E: the workout and the long ride are ticked from real rides; one ride counts once: ' + done.join(','));
  await ride(pe, W0 + 2 * DAY + 3600000, 8, {});
  await pe.evaluate(() => { CP.app.go('ride'); CP.app.go('progress'); }); await pe.waitForSelector('#sesL');
  log((await pe.evaluate(() => document.querySelector('#sesL [data-ses="ez"]').classList.contains('done'))), 'E: an easy ride ticks the easy ride');
  /* next week, with every key ride done this week: no step back */
  const left = await pe.evaluate(() => [...document.querySelectorAll('#sesL [data-sw]')].map(b => b.dataset.sw));
  for (let i = 0; i < left.length; i++) await ride(pe, W0 + (3 + i) * DAY + 3600000, 20, { workout: await pe.evaluate(id => CP.train.LIB.find(w => w.id === id).name, left[i]) });
  await pe.evaluate(() => { CP.app.go('ride'); CP.app.go('progress'); }); await pe.waitForSelector('#sesL');
  const nk = await pe.evaluate(() => [...document.querySelectorAll('#sesL .item')].filter(e => !e.classList.contains('done')).length);
  log(nk === 0, 'E: every ride of the week done: ' + nk + ' left');
  await pe.evaluate(t => { window.__t = t; CP.app.go('ride'); CP.app.go('progress'); }, W0 + 7 * DAY + 3600000); await pe.waitForSelector('#sesL');
  log(!(await pe.$('#sesBack')), 'E: a week with the key rides done: next week does not step back');
  log((await pe.evaluate(() => [...document.querySelectorAll('#sesL .item')].filter(e => e.classList.contains('done')).length)) === 0, 'E: the new week starts with nothing ticked');
  const unit = await pe.evaluate(() => { const G = CP.goals, g = { kind: 'ftp', w: 260, date: Date.now() + 60 * G.DAY, set: 0 }, p = G.plan(g, { now: Date.now(), ctl: 40, atl: 40, tsb: 0, ftp: 220, kg: 70, speed: 7, week: G.weekOf([], Date.now()), dayOfWeek: 0 }); const s = G.sessions(g, p, [], Date.now(), null); return s.list.map(x => x.wk || x.id).join(','); });
  log(/threshold|vo2/.test(unit) && /lr/.test(unit), 'E: an FTP goal gets threshold or VO2 work and a long steady ride: ' + unit);
  log(E1.errs.length === 0, 'no errors on phone E: ' + E1.errs.slice(0, 3).join(' | '));
}

console.log('\n' + (checks - fails) + '/' + checks + ' checks passed');
await browser.close(); await site.close?.(); process.exit(fails ? 1 : 0);
