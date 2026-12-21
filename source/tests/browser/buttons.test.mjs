// Step 9 button audit: the buttons no other test tapped, each tapped here once and its result checked.
// (tests/browser/*.test.mjs together now tap every button id in the app; see the audit list in STATUS.md.)
// Run: node tests/browser/buttons.test.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { openPhone, signIn, layoutKit, INIT, BT_INIT } from './rideKit.mjs';
import { SCENES } from '../gen.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(here, '..', '..', '..', 'dist');
let fails = 0, checks = 0; const taps = new Set(); const log = (ok, n, extra) => { checks++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok || !extra ? '' : '\n     ' + extra)); };
const { all3 } = layoutKit(log);
const site = await startSite(); await installBuild(site.DB, DIST);
const browser = await chromium.launch();
const tap = async (page, sel, name) => { await page.tap(sel); taps.add(name || sel); await page.waitForTimeout(150); };
const text = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent : null; }, sel);
const sheet = page => page.evaluate(() => document.querySelector('#sheet').style.display === 'flex' ? document.querySelector('#sheetBody').textContent : '');
const idle = page => page.waitForLoadState('networkidle').then(() => page.waitForTimeout(200));
const go = async (page, v) => { await page.evaluate(v => CP.app.go(v), v); await idle(page); };

/* ---------- sign in on a new phone: Use a different email, then Sign in ---------- */
console.log('\n=== sign in ===');
{
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true }); await ctx.addInitScript(INIT);
  const page = await ctx.newPage(); await page.goto(site.url + '/', { waitUntil: 'networkidle' });
  await page.fill('#siEmail', 'wrong@example.com'); await tap(page, '#siGo', 'Email me a code'); await page.waitForSelector('#siCode');
  await tap(page, '#siBack', 'Use a different email'); log(!!(await page.$('#siEmail')) && !(await page.$('#siCode')), 'Use a different email: back to the email box');
  await page.fill('#siEmail', 'jeff@example.com'); await tap(page, '#siGo', 'Email me a code'); await page.waitForSelector('#siCode');
  const code = (/code is (\d{6})/.exec(await text(page, '#siBox')) || [])[1];
  await page.evaluate(c => { const i = document.querySelector('#siCode'); i.value = c; }, code); await tap(page, '#siVer', 'Sign in'); await page.waitForSelector('.tabs', { timeout: 5000 }).catch(() => {});
  log(!!(await page.$('.tabs')) && await page.evaluate(() => CP.app.st().user.email) === 'jeff@example.com', 'Sign in button: signed in as jeff@example.com');
  await ctx.close();
}

const st = await signIn(site, 'sam@example.com', '10.13.0.1');
await fetch(site.url + '/api/me/profile', { method: 'POST', headers: { Authorization: 'Bearer ' + st.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Sam' }) }); st.user.name = 'Sam';
const { ctx, page, errs } = await openPhone(browser, site, st, 393, 852);
await ctx.addInitScript(BT_INIT);
await page.goto(site.url + '/', { waitUntil: 'networkidle' }); await page.waitForTimeout(300);

/* ---------- settings sheets: Cancel leaves the value alone ---------- */
console.log('\n=== settings Cancel buttons ===');
await go(page, 'settings');
const ftp0 = await page.evaluate(() => CP.ride.cfg().ftp);
await tap(page, '#trFtp', 'FTP'); await page.fill('#nsIn', '333'); await tap(page, '#nsNo', 'FTP Cancel');
log(!(await sheet(page)) && await page.evaluate(() => CP.ride.cfg().ftp) === ftp0, 'FTP Cancel: sheet closes, FTP stays ' + ftp0);
const w0 = await page.evaluate(() => CP.ride.cfg().weight);
await page.$eval('#rsW', e => e.scrollIntoView()); await tap(page, '#rsW', 'Your weight'); await page.fill('#wIn', '99'); await tap(page, '#wNo', 'Weight Cancel');
log(!(await sheet(page)) && await page.evaluate(() => CP.ride.cfg().weight) === w0, 'Weight Cancel: sheet closes, weight stays ' + w0);
await page.$eval('#snAdd', e => e.scrollIntoView()); await tap(page, '#snAdd', 'Add a sensor'); log((await sheet(page)).length > 0, 'Add a sensor opens the list');
await tap(page, '#adNo', 'Add sensor Cancel'); log(!(await sheet(page)), 'Add sensor Cancel closes it');
/* workouts: builder, step editor Cancel, builder Cancel, No workout */
await page.$eval('#trWk', e => e.scrollIntoView()); await tap(page, '#trWk', 'Workouts');
await page.evaluate(() => CP.coach.pickWorkout(() => CP.app.render())); await page.waitForTimeout(200);
await tap(page, '#wbNew', 'New workout'); const cnt = () => page.evaluate(() => document.querySelectorAll('#sheetBody [data-ws]').length); const nSteps = await cnt();
await tap(page, '#wbStep', '+ Step'); log(await cnt() === nSteps + 1, '+ Step adds a step (' + nSteps + ' → ' + (await cnt()) + ')');
const step0 = await text(page, '#sheetBody [data-ws="0"]');
await tap(page, '#sheetBody [data-ws="0"]', 'Edit a step'); log(!!(await page.$('#seNo')), 'tapping a step opens the step editor');
await page.fill('#seM', '42'); await tap(page, '#seNo', 'Step Cancel'); log(!!(await page.$('#wbNo')) && await text(page, '#sheetBody [data-ws="0"]') === step0, 'Step Cancel: back in the builder, the step is unchanged');
await tap(page, '#wbNo', 'Builder Cancel'); log(!!(await page.$('#wkNone')), 'Builder Cancel: back to the workout list');
await page.evaluate(() => { CP.ride.cfg().wkId = 'ftp20'; CP.app.save(); });
await tap(page, '#wkNone', 'No workout'); log(await page.evaluate(() => CP.ride.cfg().wkId) === '' && !(await sheet(page)), 'No workout: the workout is cleared');

/* ---------- start without GPS: Start anyway ---------- */
console.log('\n=== ride ===');
await go(page, 'ride'); await tap(page, '#rStart', 'Start (no GPS)'); log(/No GPS yet/.test(await sheet(page)), 'Start with no GPS asks first');
await tap(page, '#gsGo', 'Start anyway'); log(await page.evaluate(() => CP.ride.active()), 'Start anyway: the ride starts');
/* emergency with no contacts: Close */
await tap(page, '#rMore', 'More'); await tap(page, '#mSos', 'Emergency: send for help'); log(/No emergency contacts/i.test(await sheet(page)) || /emergency contacts/i.test(await sheet(page)), 'Emergency with no contacts says to add them');
await tap(page, '#sxNo', 'Emergency Close'); log(!(await sheet(page)), 'Close closes it');
/* the map: drag it, then Centre on me */
const fx = SCENES.road().fixes.slice(0, 120), base = Date.now() - 3600000, t0 = fx[0].t;
await page.evaluate(arr => { arr.forEach(f => { window.__cpNow = () => f.t; window.__feed(f); window.CP.ride.tick(); }); }, fx.map(f => Object.assign({}, f, { t: base + (f.t - t0) })));
const onMap = await page.evaluate(() => { const m = document.querySelector('#rMap'); if (!m) return false; const pg = m.closest('.pg'), pgs = document.querySelector('#rPages'); pgs.scrollLeft = pg.offsetLeft; pgs.dispatchEvent(new Event('scroll')); return true; });
await page.waitForTimeout(600);
if (onMap) {
  const b = await page.$eval('#rMap', e => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await tap(page, '#mMove', 'Move the map');   // one-finger dragging of the map is off until ✋ is tapped (swipes turn the page)
  await page.mouse.move(b.x, b.y); await page.mouse.down(); await page.mouse.move(b.x + 60, b.y + 40, { steps: 6 }); await page.mouse.move(b.x + 120, b.y + 80, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(300);
  log(await page.evaluate(() => !document.querySelector('#mRe').hidden), 'after ✋, dragging the map shows Centre on me');
  await tap(page, '#mRe', 'Centre on me'); log(await page.evaluate(() => document.querySelector('#mRe').hidden), 'Centre on me: the map follows again and the button hides');
} else log(false, 'the ride screen has a map page');
await tap(page, '#cS', 'Stop'); await tap(page, '#sDis', 'Discard').catch(() => {}); if (await page.$('#dYes')) await tap(page, '#dYes', 'Discard yes');
await page.waitForTimeout(300); for (const s of ['#ntOk', '#ofNo']) if (await page.isVisible(s).catch(() => false)) await tap(page, s);
log(!(await page.evaluate(() => CP.ride.active())), 'the test ride is ended');

/* ---------- routes: Import and Draw a loop ---------- */
console.log('\n=== routes ===');
await go(page, 'routes');
const gpx = '<?xml version="1.0"?><gpx version="1.1" creator="t"><trk><name>River loop</name><trkseg>' + SCENES.road().fixes.slice(0, 200).filter((f, i) => i % 5 === 0).map(f => '<trkpt lat="' + f.lat + '" lon="' + f.lon + '"></trkpt>').join('') + '</trkseg></trk></gpx>';
const [fc] = await Promise.all([page.waitForEvent('filechooser'), tap(page, '#rtImp', 'Import')]);
await fc.setFiles({ name: 'river.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(gpx) }); await page.waitForTimeout(800);
log(((await text(page, '#main')) || '').includes('River loop'), 'Import: the GPX file shows up as a route');
if (await page.$('#rvBack')) await tap(page, '#rvBack', 'Route back');
await tap(page, '#rtRound', 'Round trip'); await page.waitForTimeout(200);
if (!(await page.$('#rtDraw'))) { await tap(page, '#rtFind', 'My past rides'); await page.waitForTimeout(500); }
if (await page.$('#rtDraw')) { await tap(page, '#rtDraw', 'Draw a loop'); log(!(await sheet(page)) && !!(await page.$('#bdBack')), 'Draw a loop: the route drawing screen opens'); await tap(page, '#bdBack', 'Drawing back'); if (await page.$('#lvYes')) await tap(page, '#lvYes'); }
else log(false, 'Round trip with no past rides offers Draw a loop', await sheet(page));

/* ---------- share sheet: group ride with no team, then Back; group ride and quick messages ---------- */
console.log('\n=== group ride ===');
await go(page, 'ride'); await page.evaluate(() => CP.live.shareSheet()); await page.waitForTimeout(200);
await tap(page, '#shTeam', 'Group ride'); await page.waitForSelector('#tgNo'); log(/Teams tab first/.test(await sheet(page)), 'Group ride with no team: says to join a team first');
await tap(page, '#tgNo', 'Group ride Back'); log(!!(await page.$('#shOk')), 'Back returns to the share sheet');
await page.evaluate(() => CP.app.closeSheet());
/* teams with no signal: Try again */
await go(page, 'teams'); await tap(page, '#tmNew', 'Create a team'); await page.fill('#tnName', 'Buttons'); await tap(page, '#tnOk', 'Create'); await page.waitForSelector('#tsCode'); await page.evaluate(() => CP.app.closeSheet());
await ctx.setOffline(true);
await tap(page, '#tmSeg [data-tt="board"]', 'Board'); await page.waitForTimeout(600);
const offTxt = await text(page, '#tmPane'); log(/No connection|signal/i.test(offTxt || ''), 'Board with no signal says so', offTxt);
await ctx.setOffline(false);
if (await page.$('#tpRetry')) { await tap(page, '#tpRetry', 'Try again'); await idle(page); log(!(await page.$('#tpRetry')), 'Try again: the board loads once back online'); }
else log(false, 'a Try again button is shown with no signal');
/* head to head with nobody to race: Invite */
await tap(page, '#tmSeg [data-tt="chal"]', 'Challenges'); await idle(page); await tap(page, '#chNew', 'New challenge'); await tap(page, '[data-pr="h2h"]', 'Head to head');
if (await page.$('#chInv')) { await tap(page, '#chInv', 'Invite'); log(!!(await page.$('#tsCode')), 'Head to head with nobody to race: Invite shows the team code'); await page.evaluate(() => CP.app.closeSheet()); }
else log(false, 'Head to head with nobody else offers Invite', await sheet(page));
/* group ride on: quick messages Close */
await go(page, 'ride'); await page.evaluate(() => CP.live.shareSheet()); await tap(page, '#shTeam', 'Group ride'); await page.waitForSelector('#sheetBody .item[data-v]:not([data-v=""])');
await tap(page, '#sheetBody .item[data-v]:not([data-v=""])', 'Pick team'); await page.waitForSelector('#shOk'); await tap(page, '#shOk', 'Share Done');
await page.evaluate(f => { window.__cpNow = () => Date.now(); window.__feed(Object.assign({}, f, { t: Date.now() })); }, fx[0]); await tap(page, '#rStart', 'Start'); await page.waitForTimeout(800);
await tap(page, '#rMore', 'More');
if (await page.$('#mMsg')) { await tap(page, '#mMsg', 'Message the group'); await all3(page, 'quick messages'); await tap(page, '#qNo', 'Messages Close'); log(!(await sheet(page)), 'Quick messages Close closes them'); }
else log(false, 'a group ride offers Message the group', await sheet(page));
await page.evaluate(() => CP.app.closeSheet()); await tap(page, '#cS', 'Stop'); if (await page.$('#sDis')) { await tap(page, '#sDis', 'Discard'); if (await page.$('#dYes')) await tap(page, '#dYes'); }
await page.waitForTimeout(300); for (const s of ['#ntOk', '#ofNo']) if (await page.isVisible(s).catch(() => false)) await tap(page, s);

/* ---------- team feed: Show older rides ---------- */
console.log('\n=== feed paging ===');
{
  const ride = { id: 'r' + Date.now(), name: 'Feed ride', startT: Date.now() - 86400000 };
  await go(page, 'ride');
  const f2 = SCENES.road().fixes.slice(0, 60), b2 = Date.now() - 2 * 86400000, s2 = f2[0].t;
  await page.evaluate(f => { window.__cpNow = () => f.t; window.__feed(f); }, Object.assign({}, f2[0], { t: b2 })); await tap(page, '#rStart', 'Start');
  await page.evaluate(arr => { arr.forEach(f => { window.__cpNow = () => f.t; window.__feed(f); window.CP.ride.tick(); }); }, f2.slice(1).map(f => Object.assign({}, f, { t: b2 + (f.t - s2) })));
  await tap(page, '#cS', 'Stop'); await tap(page, '#sSave', 'Save ride'); await page.waitForSelector('#hBack'); await page.waitForTimeout(300);
  for (const s of ['#ntOk', '#ofNo']) if (await page.isVisible(s).catch(() => false)) await tap(page, s);
  await page.evaluate(() => { window.__cpNow = () => Date.now(); }); await page.evaluate(() => CP.sync.run());
  const db = site.DB._db, row = db.prepare('SELECT * FROM rides WHERE uid = ?').get(st.user.id);
  for (let i = 1; i <= 24; i++) db.prepare('INSERT INTO rides (uid, id, at, m, d) VALUES (?, ?, ?, ?, ?)').run(row.uid, row.id + 'x' + i, row.at - i * 3600000, row.m, row.d);
  log(db.prepare('SELECT COUNT(*) AS n FROM rides WHERE uid = ?').get(st.user.id).n === 25, 'the team has 25 rides on the server');
  await go(page, 'teams'); await tap(page, '#tmSeg [data-tt="feed"]', 'Feed'); await idle(page);
  const n1 = await page.evaluate(() => document.querySelectorAll('#tmPane [data-kd]').length);
  if (await page.$('#fdMore')) { await page.$eval('#fdMore', e => e.scrollIntoView()); await tap(page, '#fdMore', 'Show older rides'); await idle(page); const n2 = await page.evaluate(() => document.querySelectorAll('#tmPane [data-kd]').length); log(n1 === 20 && n2 === 25 && !(await page.$('#fdMore')), 'Show older rides: 20, then all 25 and the button goes (' + n1 + ' → ' + n2 + ')'); }
  else log(false, 'a feed of 25 rides has Show older rides (' + n1 + ' shown)');
}
log(!errs.length, 'no page errors', errs.slice(0, 3).join(' | '));
console.log('\n' + (checks - fails) + '/' + checks + ' checks passed; ' + taps.size + ' different buttons tapped: ' + [...taps].join(', '));
await browser.close(); await site.close(); process.exit(fails ? 1 : 0);
