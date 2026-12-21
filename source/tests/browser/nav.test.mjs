// Step 7: routes (import, draw, round trip, ride again), turn prompts, off course and back, Back to start, ClimbPro,
// the indoor trainer following the route's slope, LiveTrack with a second phone watching, group ride with three phones
// (one going offline), quick messages, hazards, crash detection countdown, cancel and send, emergency contacts.
// Run: node tests/browser/nav.test.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { openPhone, signIn, layoutKit, BT_INIT } from './rideKit.mjs';
import { ride as makeRide } from '../gen.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(here, '..', '..', '..', 'dist'), SHOTS = process.env.SHOTS || '/tmp/cp-shots'; fs.mkdirSync(SHOTS, { recursive: true });
let fails = 0, checks = 0; const taps = new Set(); const log = (ok, n, extra) => { checks++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok || !extra ? '' : '\n     ' + extra)); };
const { all3 } = layoutKit(log);
const site = await startSite(); await installBuild(site.DB, DIST);
const browser = await chromium.launch();
const VIEWS = [['se-portrait', 375, 667], ['std-portrait', 393, 852], ['max-portrait', 430, 932], ['se-landscape', 667, 375], ['std-landscape', 852, 393], ['max-landscape', 932, 430]];
let ipn = 10; const nextIp = () => '10.8.0.' + (ipn++);
const tap = async (page, sel, name) => { await page.tap(sel); taps.add(name || sel); await page.waitForTimeout(70); };
const text = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent : null; }, sel);
const sheetOpen = page => page.evaluate(() => document.querySelector('#sheet').style.display === 'flex');
const idle = page => page.waitForLoadState('networkidle').then(() => page.waitForTimeout(150));
const T0 = Date.UTC(2026, 11, 20, 15, 0, 0);
const views = async (page, label, only) => { for (const v of (only || VIEWS)) { await page.setViewportSize({ width: v[1], height: v[2] }); await page.waitForTimeout(180); await all3(page, label + ' ' + v[0]); } await page.setViewportSize({ width: 393, height: 852 }); await page.waitForTimeout(60); };
const themes = async (page, label) => { for (const th of ['light', 'night', 'dark']) { await page.evaluate(t => { CP.app.st().theme = t; CP.app.save(); document.documentElement.dataset.theme = t; }, th); await page.waitForTimeout(50); await all3(page, label + ' ' + th); } };
async function phone(email, name, w = 393, h = 852, url = '/', extra) {
  const st = await signIn(site, email, nextIp());
  if (name) { await fetch(site.url + '/api/me/profile', { method: 'POST', headers: { Authorization: 'Bearer ' + st.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) }); st.user.name = name; }
  const o = await openPhone(browser, site, st, w, h, extra);
  await o.ctx.addInitScript(t => { window.__t = t; window.__cpNow = () => window.__t; window.__spoken = []; Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel() {}, speak(u) { window.__spoken.push(u.text); } } }); window.SpeechSynthesisUtterance = function (t) { this.text = t; }; }, T0);
  await o.page.goto(site.url + url, { waitUntil: 'networkidle' }); await o.page.waitForTimeout(150); return Object.assign(o, { st });
}
const api = (tok, p, body, method) => fetch(site.url + p, { method: method || (body ? 'POST' : 'GET'), headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(r => r.json());

/* the test route: 840 m east, a right turn, 2.1 km south with a 120 m climb at 6%, a left turn, 1.4 km east */
const ele = d => (d < 1000 ? 230 : d < 3000 ? 230 + (d - 1000) * 0.06 : 350);
const plan = [{ s: 120, v: 7 }, { s: 2, v: 7, turn: 45 }, { s: 300, v: 7 }, { s: 2, v: 7, turn: -45 }, { s: 200, v: 7 }];
const truth = makeRide({ seed: 5, plan, ele, noise: 0, eleNoise: 0 }).fixes;
const gpx = '<?xml version="1.0"?><gpx version="1.1" creator="Komoot"><metadata><name>komoot</name></metadata><trk><name>Hill &amp; Back</name><trkseg>' + truth.map(f => '<trkpt lat="' + f.lat.toFixed(6) + '" lon="' + f.lon.toFixed(6) + '"><ele>' + f.alt.toFixed(1) + '</ele></trkpt>').join('') + '</trkseg></trk></gpx>';
const fixes = makeRide({ seed: 9, plan, ele, noise: 2, t0: T0 + 60000 }).fixes;
const gpxFile = path.join(SHOTS, 'hill.gpx'); fs.writeFileSync(gpxFile, gpx); const badFile = path.join(SHOTS, 'bad.gpx'); fs.writeFileSync(badFile, 'hello');
const feed = (page, arr) => page.evaluate(a => { a.forEach(f => { window.__t = f.t; window.__cpNow = () => f.t; window.__feed(f); window.CP.ride.tick(); }); }, arr);
const said = page => page.evaluate(() => window.__spoken.join(' | '));

/* ===================== A. the Routes screen: import ===================== */
console.log('\n=== A. import a route ===');
const J = await phone('jeff@example.com', 'Jeff');
{
  const { page } = J;
  log((await text(page, '#main')).includes('Before you go') && !!(await page.$('#rtPick')) && !!(await page.$('#shPick')), 'A: the Ride tab has Route and Share this ride');
  await views(page, 'A ride tab');
  await tap(page, '#rtPick', 'Route Choose'); await idle(page);
  log((await text(page, '#main')).includes('No routes yet') && (await page.getAttribute('.tab[data-v="ride"]', 'aria-current')) === 'true', 'A: Routes opens (Ride tab still lit), no routes yet');
  await views(page, 'A empty routes'); await themes(page, 'A empty routes');
  await page.setInputFiles('#rtFile', badFile); await page.waitForTimeout(300); log((await text(page, '#toast')).includes('not a GPX'), 'A: a file that is not a route is refused');
  await page.setInputFiles('#rtFile', gpxFile); await page.waitForSelector('#rvUse'); await page.waitForTimeout(300); taps.add('Import');
  const m = await text(page, '#main');
  log(m.includes('Hill & Back') && m.includes('From a file'), 'A: the route opens with the track name (not the metadata name)');
  log(/4\.\d\d km/.test(m) && /1[01]\d m|12\d m/.test(m), 'A: distance about 4.5 km and about 120 m of climbing', m.slice(0, 200));
  log(m.includes('Climb 1') && m.includes('6.0% avg') || m.includes('Climb 1') && /[56]\.\d% avg/.test(m), 'A: the climb is listed with its average grade');
  log(await page.$$eval('.pfs polygon', a => a.length) > 50 && await page.$$eval('.pfs .gb2', a => a.length) > 5, 'A: the profile is coloured by grade (6-9% orange parts)');
  log(await page.evaluate(() => !!document.querySelector('#rvMap .cp-course')), 'A: the map shows the route line');
  await views(page, 'A route preview'); await themes(page, 'A route preview');
  await page.screenshot({ path: SHOTS + '/nav-preview.png' });
  await tap(page, '#rvName', 'Rename route'); await tap(page, '#rnNo', 'Rename Cancel');
  await tap(page, '#rvName', 'Rename route'); await page.fill('#rnIn', 'Hill loop'); await tap(page, '#rnOk', 'Rename Save'); await page.waitForTimeout(200);
  log((await text(page, '#main')).includes('Hill loop'), 'A: renamed');
  await tap(page, '#rvRev', 'Reverse'); await page.waitForTimeout(300);
  log((await text(page, '#main')).includes('Hill loop (reversed)'), 'A: Reverse saves a reversed copy');
  await tap(page, '#rvDel', 'Delete route'); await tap(page, '#dNo', 'Delete Keep'); await tap(page, '#rvDel', 'Delete route'); await tap(page, '#dYes', 'Delete Yes'); await page.waitForTimeout(300);
  log((await page.$$('[data-rt]')).length === 1, 'A: deleted, one route left');
  await views(page, 'A routes list');
  await tap(page, '[data-rt]', 'Open route'); await page.waitForSelector('#rvUse');
  await tap(page, '#rvUse', 'Ride this route'); await page.waitForTimeout(200);
  log((await text(page, '#rtPick')).includes('Hill loop') && (await text(page, '#rtPick')).includes('turn prompts on'), 'A: the Ride tab shows the route for the next ride');
}

/* ===================== B. drawing a route ===================== */
console.log('\n=== B. draw a route ===');
{
  const { page } = J;
  await tap(page, '#rtPick', 'Route Change'); await idle(page);
  await tap(page, '#rtNew', 'Draw'); await page.waitForTimeout(400);
  log(await page.$eval('#bdSave', b => b.disabled), 'B: Save is off until there are 2 points');
  const box = await page.$eval('#bdMap', e => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; });
  for (const [fx, fy] of [[0.2, 0.3], [0.7, 0.3], [0.7, 0.8], [0.3, 0.8]]) { await page.mouse.click(box[0] + box[2] * fx, box[1] + box[3] * fy); await page.waitForTimeout(80); }
  taps.add('Tap map');
  log((await page.$$('.cpm.bpt')).length === 4 && !(await page.$eval('#bdSave', b => b.disabled)), 'B: 4 taps make 4 points');
  const k1 = await text(page, '#bdKm'); await tap(page, '#bdUndo', 'Undo'); log((await page.$$('.cpm.bpt')).length === 3 && (await text(page, '#bdKm')) !== k1, 'B: Undo takes the last point off');
  await tap(page, '#bdLoop', 'Back to start (draw)'); log((await page.$$('.cpm.bpt')).length === 4, 'B: Back to start closes the loop');
  await views(page, 'B builder'); await themes(page, 'B builder');
  await tap(page, '#bdClr', 'Clear'); log((await page.$$('.cpm.bpt')).length === 0, 'B: Clear');
  for (const [fx, fy] of [[0.2, 0.2], [0.8, 0.2], [0.8, 0.7]]) { await page.mouse.click(box[0] + box[2] * fx, box[1] + box[3] * fy); await page.waitForTimeout(80); }
  await tap(page, '#bdBack', 'Draw back'); log(await sheetOpen(page), 'B: leaving with points asks first'); await tap(page, '#lvNo', 'Keep drawing');
  await tap(page, '#bdSave', 'Save drawn'); await tap(page, '#bdNo', 'Save drawn Cancel'); await tap(page, '#bdSave', 'Save drawn'); await page.fill('#bdName', 'Drawn loop'); await tap(page, '#bdOk', 'Save drawn OK'); await page.waitForSelector('#rvUse');
  const m = await text(page, '#main'); log(m.includes('Drawn loop') && m.includes('Drawn on the map') && m.includes('no heights'), 'B: the drawn route opens; no heights, so no climbs');
  const cues = await page.evaluate(() => CP.routes.get(CP.routes.state().open).then(r => r.cues.map(c => c.type).join(',')));
  log(/right/.test(cues) && cues.endsWith('finish'), 'B: the drawn route has a turn prompt at the corner: ' + cues);
  await tap(page, '#rvBack', 'Routes back'); log((await page.$$('[data-rt]')).length === 2, 'B: two routes now');
  await tap(page, '#rtBack', 'Routes to Ride');
}

/* ===================== C. riding the route: turns, off course, back, ClimbPro, finish ===================== */
console.log('\n=== C. ride the route ===');
{
  const { page } = J;
  await feed(page, [fixes[0]]); await tap(page, '#rStart', 'Start'); await page.waitForTimeout(200);
  log(!!(await page.$('#nvTop')) && !!(await page.$('#clP')), 'C: the ride has a turn page and a climbs page');
  log((await page.$$('.pg')).length >= 4 && await page.evaluate(() => document.querySelector('.pg').contains(document.querySelector('#nvTop'))), 'C: the turn page comes first');
  await feed(page, fixes.slice(1, 60));
  log((await said(page)).includes('Route started'), 'C: it says the route started');
  log((await text(page, '#nvW')).includes('Turn right') && /\d+ m/.test(await text(page, '#nvTo')), 'C: the next turn: Turn right in ' + await text(page, '#nvTo'));
  await views(page, 'C turn page'); await themes(page, 'C turn page');
  await page.screenshot({ path: SHOTS + '/nav-turn.png' });
  await feed(page, fixes.slice(60, 118));
  const s1 = await said(page);
  log(s1.includes('In 500 metres, turn right') || /In \d+ metres, turn right/.test(s1), 'C: 500 m and 150 m calls spoken', s1);
  log(/Turn right now/.test(s1) || (await text(page, '#rAlert')).includes('Turn right'), 'C: the turn call', s1);
  await feed(page, fixes.slice(118, 200));
  /* off course: 12 s about 150 m to the west of the road */
  const last = fixes[199], off = []; for (let i = 1; i <= 14; i++) off.push({ t: last.t + i * 1000, lat: last.lat, lon: last.lon - 150 / 72000 - i * 0.000001, alt: 300, acc: 5, spd: 3 });
  await feed(page, off);
  log((await page.getAttribute('#nvTop', 'class')).includes('off') && (await text(page, '#nvW')).includes('Off course') && (await text(page, '#nvW')).includes('east') && await page.$eval('#nvW', e => e.scrollHeight <= e.clientHeight + 1), 'C: off course: the turn page goes red and points east to the route', await text(page, '#nvW'));
  log((await said(page)).includes('Off course. The route is'), 'C: off course is spoken with the distance and direction');
  await views(page, 'C off course', VIEWS.slice(0, 4));
  await page.screenshot({ path: SHOTS + '/nav-off.png' });
  const back = fixes.slice(200, 230).map((f, i) => Object.assign({}, f, { t: off[off.length - 1].t + (i + 1) * 1000 }));
  await feed(page, back);
  log(!(await page.getAttribute('#nvTop', 'class')).includes('off') && (await said(page)).includes('Back on course'), 'C: back on the road: Back on course');
  /* ClimbPro on the climb */
  const rest = fixes.slice(230).map((f, i) => Object.assign({}, f, { t: back[back.length - 1].t + (i + 1) * 1000 }));
  await feed(page, rest.slice(0, 100));
  await page.evaluate(() => { const p = document.querySelector('#rPages'), i = [...document.querySelectorAll('.pg')].findIndex(x => x.querySelector('#clP')); p.scrollLeft = i * p.clientWidth; }); await page.waitForTimeout(150);
  const ct = await text(page, '#clT'); log(/Climb 1 of 1/.test(ct) && (await text(page, '#clAl')).includes('to the top'), 'C: ClimbPro: on Climb 1 of 1 with the distance to the top (' + await text(page, '#clA') + ' km, ' + await text(page, '#clB') + ' m to climb)', ct);
  log(await page.$$eval('#clSvg polygon', a => a.length) > 10 && !!(await page.$('#clSvg .pfat')), 'C: the climb profile shows where you are');
  await views(page, 'C ClimbPro'); await themes(page, 'C ClimbPro');
  await page.screenshot({ path: SHOTS + '/nav-climb.png' });
  /* the More menu: Back to start */
  await tap(page, '#rMore', 'More'); log((await text(page, '#sheetBody')).includes('Back to start') && (await text(page, '#sheetBody')).includes('Stop following') && (await text(page, '#sheetBody')).includes('Emergency'), 'C: More has Back to start, Stop following, Emergency');
  await views(page, 'C More sheet', VIEWS.slice(0, 4));
  await tap(page, '#mClose', 'More Close');
  await tap(page, '#rMore', 'More'); await tap(page, '#mBack', 'Back to start');
  log((await said(page)).includes('Back to start') && await page.evaluate(() => CP.guide.state().r.name === 'Back to start' && CP.guide.state().r.src === 'back'), 'C: Back to start follows the way you came');
  await page.evaluate(() => { const p = document.querySelector('#rPages'); p.scrollLeft = 0; }); await page.waitForTimeout(100);
  log((await text(page, '#nvName')) === 'Back to start', 'C: the turn page shows Back to start');
  await tap(page, '#rMore', 'More'); await tap(page, '#mStop', 'Stop following'); await tap(page, '#msNo', 'Stop Keep'); await tap(page, '#mStop', 'Stop following'); await tap(page, '#msYes', 'Stop Yes');
  log(!(await page.$('#nvTop')) && await page.evaluate(() => !CP.guide.on()), 'C: stopped: the turn page goes away, the ride goes on');
  await page.evaluate(() => { CP.guide.begin(CP.routes.chosen()); CP.app.render(); });
  await feed(page, rest.slice(100));
  log((await said(page)).includes('finished the route') || (await text(page, '#nvTo')) === 'Done', 'C: the finish is called');
  await tap(page, '#cS', 'Stop'); await page.fill('#rdName', 'Hill ride'); await tap(page, '#sSave', 'Save ride'); await page.waitForSelector('#hBack'); await page.waitForTimeout(400);
  for (const s of ['#ntOk', '#ofNo', '#ofYes']) if (await page.$(s)) await tap(page, s, s);
  await page.evaluate(() => CP.app.closeSheet());
  await tap(page, '#hRide', 'Ride it again'); await page.waitForSelector('#rvUse');
  log((await text(page, '#main')).includes('Hill ride') && (await text(page, '#main')).includes('From a ride') && (await text(page, '#rvUse')).includes('without'), 'C: Ride it again makes a route and sets it for the next ride');
  await tap(page, '#rvUse', 'Ride without this route'); log((await text(page, '#rvUse')) === 'Ride this route', 'C: and it can be turned off');
  await tap(page, '#rvBack', 'Routes back');
  /* round trip from past rides */
  await tap(page, '#rtRound', 'Round trip'); await tap(page, '#rtNo', 'Round trip Cancel');
  await tap(page, '#rtRound', 'Round trip'); await page.fill('#rtKm', '1'); await tap(page, '#rtFind', 'Find rides'); log((await text(page, '#rtErr')).includes('2 to 400'), 'C: round trip checks the distance');
  await page.fill('#rtKm', '50'); await tap(page, '#rtFind', 'Find rides'); await page.waitForTimeout(300);
  log((await text(page, '#sheetBody')).includes('No ride found'), 'C: no 50 km ride starts here'); await tap(page, '#rtNo', 'Close');
  await page.evaluate(f => { CP.ride.state().rec.lastFix = { lat: f.lat, lon: f.lon }; }, fixes[0]);
  await tap(page, '#rtRound', 'Round trip'); await page.fill('#rtKm', '5'); await tap(page, '#rtFind', 'Find rides'); await page.waitForTimeout(300);
  log((await text(page, '#sheetBody')).includes('Hill ride'), 'C: a 5 km round trip finds the Hill ride');
  await views(page, 'C round trip', VIEWS.slice(0, 3));
  await tap(page, '#sheetBody [data-rd]', 'Pick ride'); await page.waitForSelector('#rvUse'); await page.waitForTimeout(200);
  log((await text(page, '#main')).includes('Round trip: Hill ride'), 'C: the round trip opens as a route');
  await tap(page, '#rvBack', 'Routes back'); await tap(page, '#rtBack', 'Routes to Ride');
}

/* ===================== D. indoor: the trainer follows the route's slope ===================== */
console.log('\n=== D. indoor slope ===');
{
  const K = await phone('kid@example.com', 'Kid', 393, 852, '/');
  const { page, ctx } = K;
  await ctx.addInitScript(BT_INIT); await page.reload({ waitUntil: 'networkidle' });
  await page.evaluate(g => { const r = CP.nav.parse(g, 'hill.gpx'); return CP.routes.save(r).then(() => { CP.routes.choose(r); const s = CP.ride.cfg(); s.profile = 'indoor'; s.sensors = [{ id: 'kickr', name: 'KICKR CORE 9F', kind: 'trainer' }]; CP.app.save(); CP.app.render(); }); }, gpx);
  await page.evaluate(() => CP.ble.reconnect && CP.ble.reconnect()); await page.waitForTimeout(400);
  await tap(page, '#rStart', 'Start indoor');
  log(!(await page.$('#nvTop')) && !!(await page.$('#clP')), 'D: indoors there is no turn page, but the climbs page is there');
  const grades = await page.evaluate(() => { const out = []; const st = CP.ride.state(); [500, 1500, 2500, 3500].forEach(x => { CP.guide.state().x = x; out.push(CP.ride.simGrade()); }); return out; });
  log(grades[0] === 0 && grades[1] === 6 && grades[2] === 6 && grades[3] === 0, 'D: the slope for the trainer follows the route: ' + grades.join(', ') + '%');
  log(await page.evaluate(() => CP.ride.cfg().trainer.mode) === 'sim', 'D: the trainer is put in Slope mode');
  await views(page, 'D indoor climbs', VIEWS.slice(0, 2));
  await page.evaluate(() => { document.querySelector('#cS').click(); }); await tap(page, '#sDis', 'Discard'); await tap(page, '#dYes', 'Discard Yes');
  log(K.errs.length === 0, 'D: no page errors', K.errs.join(' | ')); await ctx.close();
}

/* ===================== E. LiveTrack with family watching ===================== */
console.log('\n=== E. LiveTrack ===');
let liveUrl;
{
  const { page, ctx } = J;
  await tap(page, '#shPick', 'Share this ride'); await views(page, 'E share sheet', VIEWS.slice(0, 4));
  await tap(page, '#shPub', 'LiveTrack link'); log((await text(page, '#shPub')).includes('On'), 'E: LiveTrack on');
  await tap(page, '#shOk', 'Share Done'); log((await text(page, '#shPick')).includes('LiveTrack link'), 'E: the Ride tab says LiveTrack is on');
  await page.evaluate(() => CP.routes.choose(null)); await page.evaluate(() => CP.app.render());
  const f2 = fixes.map(f => Object.assign({}, f, { t: f.t + 3 * 3600000 }));
  await feed(page, [f2[0]]); await tap(page, '#rStart', 'Start'); await page.waitForSelector('#lkUrl', { timeout: 5000 });
  liveUrl = await page.inputValue('#lkUrl'); log(/\/l\/l[a-f0-9]{16}$/.test(liveUrl), 'E: starting the ride makes a LiveTrack link: ' + liveUrl.replace(site.url, ''));
  await views(page, 'E link sheet', VIEWS.slice(0, 4));
  await tap(page, '#lkCopy', 'Copy link'); await tap(page, '#lkShare', 'Share link'); await page.evaluate(() => CP.app.closeSheet());
  await feed(page, f2.slice(1, 120)); await page.evaluate(() => CP.live.pump(0)); await page.waitForTimeout(600);
  log((await text(page, '#rLive')).includes('Live'), 'E: the pill says Live');
  /* family opens the link on another phone, not signed in */
  const fam = await browser.newContext({ viewport: { width: 375, height: 667 } }); await fam.route(/tile\.openstreetmap\.org/, r => r.fulfill({ status: 200, contentType: 'image/png', body: Buffer.alloc(0) }));
  const fp = await fam.newPage(); const ferr = []; fp.on('pageerror', e => ferr.push(String(e)));
  await fp.goto(liveUrl, { waitUntil: 'networkidle' }); await fp.waitForTimeout(500);
  const v1 = await text(fp, '.lvw');
  log(v1.includes('Jeff') && v1.includes('Riding now') && /0\.8\d km|0\.7\d km/.test(v1), 'E: the family sees Jeff riding now, about 0.8 km', v1.slice(0, 160));
  log(await fp.evaluate(() => !!document.querySelector('.cp-trail')) && !(await fp.$('#siEmail')), 'E: on a map, with no sign-in');
  for (const v of VIEWS) { await fp.setViewportSize({ width: v[1], height: v[2] }); await fp.waitForTimeout(60); await all3(fp, 'E viewer ' + v[0]); }
  await fp.setViewportSize({ width: 375, height: 667 }); await fp.screenshot({ path: SHOTS + '/nav-viewer.png' });
  /* Jeff loses signal: points wait on the phone */
  await ctx.setOffline(true); await feed(page, f2.slice(120, 240)); await page.evaluate(() => CP.live.pump(0)); await page.waitForTimeout(400); await page.evaluate(() => CP.ride.tick());
  log(/No signal|waiting/.test(await text(page, '#rLive')), 'E: no signal: the pill says ' + await text(page, '#rLive'));
  log(await page.evaluate(() => CP.app.st().live.q.length) > 10, 'E: the points wait on the phone (' + await page.evaluate(() => CP.app.st().live.q.length) + ')');
  await ctx.setOffline(false); await page.waitForTimeout(800); await page.evaluate(() => CP.ride.tick());
  log((await text(page, '#rLive')).includes('Live') && await page.evaluate(() => CP.app.st().live.q.length) === 0, 'E: signal back: everything is sent, Live again');
  await fp.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await fp.reload({ waitUntil: 'networkidle' }); await fp.waitForTimeout(500);
  log(/1\.[5-9]\d km/.test(await text(fp, '.lvw')), 'E: the family map caught up: ' + ((await text(fp, '.lvg')) || '').slice(0, 30));
  await tap(page, '#rMore', 'More'); await tap(page, '#mLink', 'Share the LiveTrack link'); log((await page.inputValue('#lkUrl')) === liveUrl, 'E: More shows the same link'); await tap(page, '#lkNo', 'Link Close');
  await tap(page, '#cS', 'Stop'); await tap(page, '#sDis', 'Discard'); await tap(page, '#dYes', 'Discard Yes'); await page.waitForTimeout(600);
  await fp.reload({ waitUntil: 'networkidle' }); await fp.waitForTimeout(400);
  log((await text(fp, '#lvS')).includes('Ride ended'), 'E: when the ride ends the family page says so');
  await fp.goto(site.url + '/l/l0123456789abcdef', { waitUntil: 'networkidle' }); await fp.waitForTimeout(300); log((await text(fp, '#lvN')).includes('not right'), 'E: a wrong link says so');
  log(ferr.length === 0, 'E: no page errors on the family phone', ferr.join(' | ')); await fam.close();
  await page.evaluate(() => { CP.ride.cfg().share.pub = false; CP.app.save(); });
}

/* ===================== F. group ride: three phones, messages, hazards ===================== */
console.log('\n=== F. group ride ===');
{
  const S = await phone('sam@example.com', 'Sam', 375, 667), P = await phone('pat@example.com', 'Pat', 430, 932);
  const t = (await api(J.st.token, '/api/teams', { name: 'Family' })).team; await api(S.st.token, '/api/teams/join', { code: t.code }); await api(P.st.token, '/api/teams/join', { code: t.code });
  for (const ph of [J, S, P]) {
    const { page } = ph; await page.evaluate(() => CP.app.go('ride'));
    await tap(page, '#shPick', 'Share this ride'); await tap(page, '#shTeam', 'Group ride'); await page.waitForSelector('#sheetBody .item[data-v]');
    await tap(page, '#sheetBody .item[data-v="' + t.id + '"]', 'Pick team'); log((await text(page, '#shTeam')).includes('Family'), 'F: ' + ph.st.user.name + ' rides with Family');
    await tap(page, '#shOk', 'Share Done');
  }
  const base = 6 * 3600000, mk = (dt, k) => fixes.map(f => Object.assign({}, f, { t: f.t + base + dt, lon: f.lon + k * 0.00002 }));
  const fj = mk(0, 0), fs_ = mk(0, 1), fpp = mk(0, -1);
  for (const [ph, f] of [[J, fj], [S, fs_], [P, fpp]]) { await feed(ph.page, [f[0]]); await tap(ph.page, '#rStart', 'Start'); await feed(ph.page, f.slice(1, 40)); }
  for (const ph of [J, S, P]) await ph.page.evaluate(() => CP.live.pump(0)); await J.page.waitForTimeout(500); await J.page.evaluate(() => CP.live.pump(0)); await J.page.waitForTimeout(500);
  /* the map page on Jeff's phone */
  await J.page.evaluate(() => { const p = document.querySelector('#rPages'), i = [...document.querySelectorAll('.pg')].findIndex(x => x.querySelector('#rMap')); p.scrollLeft = i * p.clientWidth; }); await J.page.waitForTimeout(300);
  await J.page.evaluate(() => CP.live.pump(0)); await J.page.waitForTimeout(500);
  const mates = await J.page.$$eval('.cpm.mmate span', a => a.map(x => x.textContent).sort().join(','));
  log(mates === 'Pat,Sam', 'F: Jeff sees Sam and Pat on his map: ' + mates);
  await views(J.page, 'F group map', VIEWS.slice(0, 4));
  await J.page.screenshot({ path: SHOTS + '/nav-group.png' });
  /* Sam sends a quick message */
  await tap(S.page, '#rMore', 'More'); await tap(S.page, '#mMsg', 'Message the group'); await views(S.page, 'F quick messages', VIEWS.slice(0, 4));
  await tap(S.page, '#sheetBody [data-q="Wait up"]', 'Quick message'); await S.page.waitForTimeout(400);
  await J.page.evaluate(() => CP.live.pump(0)); await J.page.waitForTimeout(500);
  log((await text(J.page, '#rAlert')).includes('Sam: Wait up') && (await said(J.page)).includes('Sam says: Wait up'), 'F: Jeff gets "Sam: Wait up" on screen and spoken');
  /* Pat loses signal, sends Regroup and marks a pothole ahead; they wait, then go when the signal is back */
  await P.ctx.setOffline(true);
  await tap(P.page, '#rMore', 'More'); await tap(P.page, '#mMsg', 'Message the group'); await tap(P.page, '#sheetBody [data-q="Regroup"]', 'Quick message');
  const ahead = fj[60];
  await tap(P.page, '#rMore', 'More'); await tap(P.page, '#mMark', 'Mark a hazard here'); await views(P.page, 'F mark hazard', VIEWS.slice(0, 4));
  await tap(P.page, '#mkNo', 'Mark Cancel'); await tap(P.page, '#rMore', 'More'); await tap(P.page, '#mMark', 'Mark a hazard here');
  await P.page.evaluate(a => { CP.ride.state().rec.lastFix = { lat: a.lat, lon: a.lon }; }, ahead);
  await tap(P.page, '#mkK [data-k="closure"]', 'Hazard kind'); await tap(P.page, '#mkK [data-k="pothole"]', 'Hazard kind'); await P.page.fill('#mkNote', 'Deep one'); await tap(P.page, '#mkOk', 'Mark Save');
  await P.page.evaluate(() => CP.live.pump(0)); await P.page.waitForTimeout(400); await P.page.evaluate(() => CP.ride.tick());
  log(/waiting|No signal/.test(await text(P.page, '#rLive')) && await P.page.evaluate(() => CP.app.st().live.mq.length === 1 && CP.app.st().live.pq.length === 1), 'F: offline, Pat\'s message and pothole wait on the phone (' + await text(P.page, '#rLive') + ')');
  await J.page.evaluate(() => CP.live.pump(0)); await J.page.waitForTimeout(400); log(!(await said(J.page)).includes('Regroup'), 'F: Jeff has not got it yet');
  await P.ctx.setOffline(false); await P.page.waitForTimeout(900);
  await P.page.evaluate(() => CP.live.pump(0)); await P.page.waitForTimeout(500); // a second send of the same message
  await J.page.evaluate(() => { CP.live.state().placesAt = 0; return CP.live.loadPlaces(true); }); await J.page.evaluate(() => CP.live.pump(0)); await J.page.waitForTimeout(600);
  const msgs = await api(J.st.token, '/api/teams/' + t.id + '/live');
  log((await said(J.page)).includes('Pat says: Regroup') && msgs.msgs.filter(m => m.text === 'Regroup').length === 1, 'F: back online, Jeff gets Regroup once');
  log(await J.page.$$eval('.cpm.mplace', a => a.length) === 1, 'F: the pothole is on Jeff\'s map');
  await feed(J.page, fj.slice(40, 70));
  log((await said(J.page)).includes('Pothole ahead, Deep one'), 'F: riding up to it, Jeff is warned: Pothole ahead');
  /* Teams tab: riding now, places */
  await tap(S.page, '#cS', 'Stop'); await tap(S.page, '#sDis', 'Discard'); await tap(S.page, '#dYes', 'Discard Yes'); await S.page.waitForTimeout(500);
  await tap(S.page, '.tab[data-v="teams"]', 'Teams tab'); await idle(S.page); await tap(S.page, '[data-tm]', 'Open team'); await idle(S.page); await S.page.waitForTimeout(400);
  const rn = await text(S.page, '#tmLive'); log(rn.includes('Riding now') && rn.includes('Jeff') && rn.includes('Pat') && !rn.includes('You'), 'F: Sam\'s team page shows Jeff and Pat riding now (Sam stopped)', rn);
  await views(S.page, 'F team riding now', VIEWS.slice(0, 4));
  await tap(S.page, '#tmPl', 'Places and hazards'); await S.page.waitForTimeout(300);
  log((await text(S.page, '#sheetBody')).includes('Pothole') && (await text(S.page, '#sheetBody')).includes('Deep one') && !(await S.page.$('#sheetBody [data-pd]')), 'F: Sam sees the pothole by Pat, and cannot delete it');
  await tap(S.page, '#plNo', 'Places Close');
  await tap(S.page, '[data-lw]', 'Watch'); await S.page.waitForLoadState('networkidle'); await S.page.waitForTimeout(500);
  log((await text(S.page, '.lvw')).includes('Riding now'), 'F: Watch opens the live map of a teammate (team only, signed in)');
  await S.page.goto(site.url + '/', { waitUntil: 'networkidle' });
  for (const ph of [J, P]) { await tap(ph.page, '#cS', 'Stop'); await tap(ph.page, '#sDis', 'Discard'); await tap(ph.page, '#dYes', 'Discard Yes'); await ph.page.waitForTimeout(300); }
  await tap(J.page, '.tab[data-v="teams"]', 'Teams tab'); await idle(J.page); await tap(J.page, '[data-tm]', 'Open team'); await idle(J.page); await J.page.waitForTimeout(400);
  await tap(J.page, '#tmPl', 'Places and hazards'); await J.page.waitForTimeout(300);
  await tap(J.page, '#sheetBody [data-pd]', 'Delete place'); await J.page.waitForTimeout(400); log(!(await text(J.page, '#sheetBody')).includes('Deep one'), 'F: Jeff (team owner) deletes the pothole');
  await tap(J.page, '#plNo', 'Places Close');
  for (const ph of [S, P]) log(ph.errs.length === 0, 'F: no page errors on ' + ph.st.user.name, ph.errs.join(' | '));
  await S.ctx.close(); await P.ctx.close();
  await J.page.evaluate(() => { CP.ride.cfg().share = { pub: false, team: '', tname: '' }; CP.app.save(); CP.app.go('ride'); });
}

/* ===================== G. crash detection and emergency contacts ===================== */
console.log('\n=== G. crash detection ===');
{
  const { page, ctx } = J;
  const mails = []; const realFetch = globalThis.fetch; site.env.RESEND_API_KEY = 're_test'; site.env.MAIL_FROM = 'CrankPulse <crankpulse@example.com>';
  globalThis.fetch = async (u, o) => { if (String(u).includes('api.resend.com')) { mails.push(JSON.parse(o.body)); return new Response('{"id":"x"}', { status: 200 }); } return realFetch(u, o); };
  await tap(page, '.tab[data-v="settings"]', 'Settings tab'); await page.waitForTimeout(100);
  log((await text(page, '#main')).includes('Safety and navigation'), 'G: Settings has Safety and navigation');
  await tap(page, '#sfTest', 'Send a test alert'); log(!!(await page.$('#sheetBody [data-e="0"]')), 'G: test alert with no contacts opens the contacts');
  await page.fill('[data-n="0"]', 'Mom'); await page.fill('[data-e="0"]', 'mom@'); await tap(page, '#icOk', 'Contacts Save'); log((await text(page, '#icErr')).includes('Check the email'), 'G: a bad email is caught');
  await page.fill('[data-e="0"]', 'Mom@Example.com'); await page.fill('[data-p="0"]', '+1 204 555 0100'); await tap(page, '#icAdd', 'Add another');
  log((await page.inputValue('[data-n="0"]')) === 'Mom' && !!(await page.$('[data-n="1"]')), 'G: Add another keeps what was typed');
  await page.fill('[data-n="1"]', 'Dad'); await tap(page, '#icOk', 'Contacts Save'); log((await text(page, '#icErr')).includes('email or a phone'), 'G: each contact needs an email or phone');
  await page.fill('[data-e="1"]', 'dad@example.com'); await views(page, 'G contacts sheet', VIEWS.slice(0, 4)); await tap(page, '#icOk', 'Contacts Save'); await page.waitForTimeout(150);
  log((await text(page, '#sfIce')).includes('2'), 'G: 2 emergency contacts');
  log(await page.evaluate(() => JSON.stringify(CP.riders.get('me').ice)) === JSON.stringify([{ name: 'Mom', email: 'mom@example.com', phone: '+1 204 555 0100' }, { name: 'Dad', email: 'dad@example.com', phone: '' }]), 'G: saved with the rider (synced with their settings)');
  await tap(page, '#sfIce', 'Emergency contacts'); await tap(page, '#icNo', 'Contacts Cancel');
  await tap(page, '#sfVo', 'Voice for turns'); log((await text(page, '#sfVo')).includes('Off'), 'G: voice off'); await tap(page, '#sfVo', 'Voice for turns');
  /* like an iPhone: the motion sensor needs a yes first */
  await page.evaluate(() => { window.DeviceMotionEvent = window.DeviceMotionEvent || function () {}; window.DeviceMotionEvent.requestPermission = async () => window.__motion; window.__motion = 'denied'; });
  await tap(page, '#sfCr', 'Crash detection'); await page.waitForTimeout(100); log((await text(page, '#sfCr')).includes('Off') && (await text(page, '#toast')).includes('Motion access was not allowed'), 'G: motion access refused: it stays off and says how to allow it');
  await page.evaluate(() => { window.__motion = 'granted'; });
  await tap(page, '#sfCr', 'Crash detection'); await page.waitForTimeout(100); log((await text(page, '#sfCr')).includes('On'), 'G: crash detection on once motion is allowed');
  await views(page, 'G settings'); await themes(page, 'G settings');
  await tap(page, '#sfTest', 'Send a test alert'); await tap(page, '#tsNo', 'Test Cancel'); await tap(page, '#sfTest', 'Send a test alert'); await tap(page, '#tsGo', 'Send test'); await page.waitForTimeout(600);
  log((await text(page, '#alMsg')).includes('Test email sent to Mom, Dad') && mails.length === 2 && mails[0].subject.includes('test alert for Jeff') && mails[0].text.includes('Hi Mom') && mails[0].text.includes('only a test'), 'G: the test alert email goes to Mom and Dad', JSON.stringify(mails.map(m => m.subject)));
  log(!!(await page.$('a.lk[href^="sms:+12045550100"]')) && !!(await page.$('a.lk[href="tel:+12045550100"]')), 'G: Text and Call buttons for Mom (she has a phone number)');
  await tap(page, '#alNo', 'Alert Close');
  /* the ride: riding at 7 m/s, a hard knock, then lying still */
  await tap(page, '.tab[data-v="ride"]', 'Ride tab');
  const f3 = fixes.map(f => Object.assign({}, f, { t: f.t + 9 * 3600000 }));
  await feed(page, [f3[0]]); await tap(page, '#rStart', 'Start'); await feed(page, f3.slice(1, 30));
  const knock = () => page.evaluate(() => { const e = new Event('devicemotion'); e.accelerationIncludingGravity = { x: 38, y: 12, z: 9.8 }; window.dispatchEvent(e); });
  const still = (from, n) => { const l = f3[from], a = []; for (let i = 1; i <= n; i++) a.push({ t: l.t + i * 1000, lat: l.lat, lon: l.lon, alt: l.alt, acc: 5, spd: 0 }); return a; };
  /* a pothole: knock, but riding on: no alarm */
  await knock(); await feed(page, f3.slice(30, 50)); log(!(await page.$('#crN')), 'G: a knock while riding on is not a crash');
  /* a crash */
  await knock(); await feed(page, still(49, 8)); log(!(await page.$('#crN')), 'G: not yet after 8 s still');
  await feed(page, still(49, 16).slice(8)); log(!!(await page.$('#crN')) && (await text(page, '.crs')).includes('Mom, Dad'), 'G: after the knock and 10 s still: the countdown starts, naming Mom and Dad');
  await views(page, 'G countdown', VIEWS.slice(0, 4)); await themes(page, 'G countdown'); await page.screenshot({ path: SHOTS + '/nav-crash.png' });
  const n0 = +(await text(page, '#crN')); await page.waitForTimeout(2200); const n1 = +(await text(page, '#crN'));
  log(n1 <= n0 - 2 && await page.evaluate(() => window.__osc) > 0 && await page.evaluate(() => window.__vib) > 0, 'G: it counts down (' + n0 + ' → ' + n1 + ') with beeps and buzzing');
  await tap(page, '#crOk', "I'm OK"); log(!(await sheetOpen(page)) && mails.length === 2, "G: I'm OK cancels: no email sent");
  /* a second crash, no signal: Send now waits, then goes */
  const f4 = f3.slice(60, 90).map((f, i) => Object.assign({}, f, { t: f3[49].t + 400000 + i * 1000 })); await feed(page, f4);
  await knock(); const l4 = f4[f4.length - 1], st4 = []; for (let i = 1; i <= 16; i++) st4.push({ t: l4.t + i * 1000, lat: l4.lat, lon: l4.lon, alt: l4.alt, acc: 5, spd: 0 }); await feed(page, st4);
  log(!!(await page.$('#crN')), 'G: a second crash counts down again');
  await ctx.setOffline(true); await tap(page, '#crGo', 'Send now'); await page.waitForTimeout(500);
  log((await text(page, '#alMsg')).includes('No signal') && !!(await page.$('a.lk[href^="sms:"]')), 'G: no signal: it keeps trying, and Text works without data');
  const sms = decodeURIComponent(await page.getAttribute('a.lk[href^="sms:"]', 'href')); log(sms.includes('I may have crashed') && sms.includes('maps.google.com/?q=' + l4.lat.toFixed(5).slice(0, 6)), 'G: the text message has the location');
  await ctx.setOffline(false); await page.waitForTimeout(1200);
  log((await text(page, '#alMsg')).includes('Alert sent to Mom, Dad') && mails.length === 4 && mails[2].subject === 'CrankPulse: Jeff may have crashed' && mails[2].text.includes('maps.google.com/?q='), 'G: signal back: the crash alert is emailed with the location', JSON.stringify(mails.slice(2).map(m => m.subject)));
  await views(page, 'G alert sent', VIEWS.slice(0, 4));
  await tap(page, '#alOk', "I'm OK now"); await page.waitForTimeout(600);
  log(mails.length === 6 && mails[4].subject === 'CrankPulse: Jeff is OK', "G: I'm OK now tells them");
  await tap(page, '#alNo', 'Alert Close');
  /* SOS from the More menu */
  await tap(page, '#rMore', 'More'); await tap(page, '#mSos', 'Emergency'); log((await text(page, '#crN')) === '10' && (await text(page, '.crs')).includes('Send for help'), 'G: Emergency counts down from 10');
  await tap(page, '#crOk', "I'm OK");
  /* crash detection is off indoors and when switched off */
  await tap(page, '#cS', 'Stop'); await tap(page, '#sDis', 'Discard'); await tap(page, '#dYes', 'Discard Yes');
  log(await page.evaluate(() => !CP.safety.state().on), 'G: detection stops when the ride ends');
  globalThis.fetch = realFetch; delete site.env.RESEND_API_KEY; delete site.env.MAIL_FROM;
}

/* ===================== H. the routes stay after a reload; the interrupted ride keeps the route ===================== */
console.log('\n=== H. reload ===');
{
  const { page } = J;
  await page.evaluate(() => CP.routes.state().list.length ? null : null);
  const n = await page.evaluate(() => CP.store.listRoutes().then(a => a.length));
  await page.evaluate(() => CP.store.listRoutes().then(a => { const r = a.find(x => x.name === 'Hill loop'); return CP.routes.get(r.id).then(x => CP.routes.choose(x)); }));
  await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(400);
  log(n >= 4 && (await text(page, '#rtPick')).includes('Hill loop'), 'H: after a reload the ' + n + ' routes and the chosen one are still there');
  const f5 = fixes.map(f => Object.assign({}, f, { t: f.t + 12 * 3600000 }));
  await feed(page, [f5[0]]); await tap(page, '#rStart', 'Start'); await feed(page, f5.slice(1, 50)); await page.evaluate(() => { dispatchEvent(new Event('pagehide')); });
  await page.waitForTimeout(300); await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(500);
  await tap(page, '#rcGo', 'Continue this ride'); await page.waitForTimeout(300);
  log(!!(await page.$('#nvTop')), 'H: continuing an interrupted ride keeps following the route');
  await feed(page, f5.slice(50, 60).map(f => Object.assign({}, f, { t: f.t + 1000 })));
  log((await text(page, '#nvW')).includes('Turn right'), 'H: and the turn prompts carry on');
  await tap(page, '#cS', 'Stop'); await tap(page, '#sDis', 'Discard'); await tap(page, '#dYes', 'Discard Yes');
}

log(J.errs.length === 0, 'no page errors on Jeff\'s phone', J.errs.join(' | '));
await browser.close(); await site.close();
console.log('\n' + (checks - fails) + '/' + checks + ' checks passed; ' + taps.size + ' different buttons tapped: ' + [...taps].join(', '));
if (fails) process.exitCode = 1;
