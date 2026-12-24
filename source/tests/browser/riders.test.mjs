// Riders, linked accounts, cloud ride sync across phones, and the Progress tab (goals, fitness, trophies).
// Run: node tests/browser/riders.test.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { openPhone, signIn, layoutKit } from './rideKit.mjs';
import { SCENES } from '../gen.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(here, '..', '..', '..', 'dist'), SHOTS = process.env.SHOTS || '/tmp/cp-shots'; fs.mkdirSync(SHOTS, { recursive: true });
let fails = 0, checks = 0; const taps = new Set(); const log = (ok, n, extra) => { checks++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok || !extra ? '' : '\n     ' + extra)); };
const { layout, all3 } = layoutKit(log);
const site = await startSite(); await installBuild(site.DB, DIST);
const browser = await chromium.launch();
const VIEWS = [['se-portrait', 375, 667], ['std-portrait', 393, 852], ['max-portrait', 430, 932], ['se-landscape', 667, 375], ['std-landscape', 852, 393], ['max-landscape', 932, 430]];
let ipn = 10; const nextIp = () => '10.8.0.' + (ipn++);
const tap = async (page, sel, name) => { await page.tap(sel); taps.add(name || sel); await page.waitForTimeout(70); };
const text = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent : null; }, sel);
const sheetOpen = page => page.evaluate(() => document.querySelector('#sheet').style.display === 'flex');
const fill = async (page, sel, v) => { await page.fill(sel, String(v)); };
const T0 = Date.UTC(2026, 11, 17, 17, 0, 0);
async function phone(email, w = 393, h = 852, opts = {}) {
  const st = opts.state || await signIn(site, email, nextIp());
  const o = await openPhone(browser, site, st, w, h);
  await o.ctx.addInitScript(t => { window.__t = t; window.__cpNow = () => window.__t; }, opts.t || T0);
  await o.page.goto(site.url + '/', { waitUntil: 'networkidle' }); await o.page.waitForTimeout(150); return Object.assign(o, { st });
}
const sync = page => page.evaluate(() => CP.sync.run());
const chip = page => text(page, '#rChip .nm');
const metas = page => page.evaluate(() => CP.store.listMeta());
const dbRides = async email => { const u = await site.DB.prepare('SELECT id FROM users WHERE email = ?1').bind(email).first(); if (!u) return []; return ((await site.DB.prepare('SELECT id, m FROM rides WHERE uid = ?1').bind(u.id).all()).results || []).map(r => Object.assign({ id: r.id }, JSON.parse(r.m))); };
/* a short outdoor ride from recorded GPS fixes, saved with this name */
async function rideOut(page, name, from = 0, n = 240) {
  const fx = SCENES.road().fixes.slice(from, from + n);
  await tap(page, '.tab[data-v="ride"]', 'Ride tab'); await page.waitForTimeout(100); await page.evaluate(f => { window.__t = f.t; window.__cpNow = () => f.t; window.__feed(f); }, fx[0]);
  await tap(page, '#rStart', 'Start');
  await page.evaluate(arr => { arr.forEach(f => { window.__t = f.t; window.__cpNow = () => f.t; window.__feed(f); window.CP.ride.tick(); }); }, fx.slice(1));
  await tap(page, '#cS', 'Stop'); await page.fill('#rdName', name); await tap(page, '#sSave', 'Save ride'); await page.waitForSelector('#hBack'); await page.waitForTimeout(400);
  if (await page.$('#ntOk')) await tap(page, '#ntOk', 'Great (new trophy)');
  if (await page.$('#ofNo')) await tap(page, '#ofNo', 'Keep mine');
}
async function whoSheet(page) { await tap(page, '#rChip', 'Rider chip'); await page.waitForSelector('#rdAdd'); }
async function addRider(page, name) { await whoSheet(page); await tap(page, '#rdAdd', 'Add a rider'); await fill(page, '#raName', name); await tap(page, '#raOk', 'Add rider'); await page.waitForSelector('#rdAdd'); await switchIn(page, name); }
async function switchIn(page, name) { const id = await page.evaluate(n => CP.riders.list().find(r => CP.riders.name(r) === n).id, name); await tap(page, '.rdp[data-r="' + id + '"]', 'Switch rider'); await page.waitForTimeout(80); }
async function switchTo(page, name) { await whoSheet(page); const id = await page.evaluate(n => CP.riders.list().find(r => CP.riders.name(r) === n).id, name); await tap(page, '.rdp[data-r="' + id + '"]', 'Switch rider'); await page.waitForTimeout(80); }
const riderId = (page, name) => page.evaluate(n => CP.riders.list().find(r => CP.riders.name(r) === n).id, name);

/* ===================== A. riders on one phone ===================== */
console.log('\n=== A. riders on one phone ===');
{
  const { page, errs, ctx } = await phone('fam@example.com');
  log((await chip(page)) === 'Me', 'A: the chip shows the signed-in rider (no name yet: Me)');
  await all3(page, 'A ride tab with chip');
  await whoSheet(page); await all3(page, 'A who is riding sheet'); await page.screenshot({ path: SHOTS + '/rd-a1-who.png' });
  await tap(page, '[data-rm="me"]', 'Manage me'); log(!(await page.$('#rmDel')) && !(await page.$('#rmLink')), 'A: you cannot remove or link yourself');
  await tap(page, '#rmName', 'Rename'); await fill(page, '#rnIn', 'Jeff'); await tap(page, '#rnOk', 'Rename Save'); await page.waitForTimeout(200);
  log((await chip(page)) === 'Jeff', 'A: renaming yourself saves your account name');
  const me = await (await fetch(site.url + '/api/me', { headers: { Authorization: 'Bearer ' + (await page.evaluate(() => CP.app.st().token)) } })).json(); log(me.user.name === 'Jeff', 'A: the name is on the server');
  await whoSheet(page); await tap(page, '#rdAdd', 'Add a rider'); await tap(page, '#raOk', 'Add rider (empty)'); log((await text(page, '#raErr')) === 'Enter a name.', 'A: a rider needs a name');
  await fill(page, '#raName', 'jeff'); await tap(page, '#raOk', 'Add rider (same name)'); log((await text(page, '#raErr')).includes('already a rider'), 'A: no two riders with the same name');
  await all3(page, 'A add rider sheet');
  await tap(page, '#raNo', 'Add rider Cancel'); await tap(page, '#rdNo', 'Who Done');
  await addRider(page, 'Sam'); log((await chip(page)) === 'Sam' && !(await sheetOpen(page)), 'A: Sam added, then picked as the rider');
  await addRider(page, 'Alexandra-Catherine Longname'); await all3(page, 'A long rider name in the chip');
  log(await page.evaluate(() => { const c = document.querySelector('#rChip').getBoundingClientRect(); return c.right <= innerWidth && document.querySelector('#rChip .nm').scrollWidth > document.querySelector('#rChip .nm').clientWidth; }), 'A: a long name is cut short with … inside the chip');
  await switchTo(page, 'Sam');
  /* each rider keeps their own FTP and weight */
  await tap(page, '.tab[data-v="settings"]', 'Settings tab'); await tap(page, '#trFtp', 'FTP'); await fill(page, '#nsIn', 150); await tap(page, '#nsOk', 'FTP Save');
  await tap(page, '#rsW', 'Weight'); await fill(page, '#wIn', 45); await tap(page, '#wOk', 'Weight Save');
  log((await text(page, '#trFtp')).includes('150 W'), 'A: Sam FTP 150 W');
  await switchTo(page, 'Jeff'); log((await text(page, '#trFtp')).includes('200 W') && (await text(page, '#rsW')).includes('75 kg'), 'A: Jeff still has 200 W and 75 kg');
  await switchTo(page, 'Sam'); log((await text(page, '#trFtp')).includes('150 W') && (await text(page, '#rsW')).includes('45 kg'), 'A: back to Sam: 150 W and 45 kg');
  log((await text(page, '#sRiders')).includes('3'), 'A: Settings shows 3 riders on this phone');
  await tap(page, '#sRiders', 'Riders on this phone'); log(await page.$('#rdAdd') !== null, 'A: it opens Who is riding'); await tap(page, '#rdNo', 'Who Done');
  /* a ride belongs to whoever is riding */
  await rideOut(page, 'Sam first ride');
  await tap(page, '#hBack', 'Back to rides'); log((await text(page, '#main')).includes('Sam first ride'), 'A: Sam sees the ride');
  log(await page.evaluate(() => CP.store.listMeta().then(m => m[0].who === CP.riders.cur() && m[0].weightKg === 45)), 'A: the ride is Sam\'s, with Sam\'s weight');
  log(await page.evaluate(() => { CP.app.go('ride'); document.querySelector('#rStart').click(); return !CP.riders.switchTo('me'); }), 'A: no rider change during a ride');
  await page.evaluate(() => { CP.ride.state().rec.stop(Date.now()); CP.ride.state().rec.status = 'idle'; CP.app.render(); });
  await switchTo(page, 'Jeff'); await tap(page, '.tab[data-v="history"]', 'History tab'); log((await text(page, '#main')).includes('No rides yet'), 'A: Jeff sees none of Sam\'s rides');
  /* restart keeps the rider */
  await switchTo(page, 'Sam'); await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(150); log((await chip(page)) === 'Sam', 'A: after a restart Sam is still riding');
  await sync(page); const srv = await dbRides('fam@example.com'); log(srv.length === 1 && srv[0].who === (await riderId(page, 'Sam')) && srv[0].whoName === 'Sam', 'A: Sam\'s ride is saved in the family account in the cloud, marked as Sam\'s');
  log((await page.evaluate(() => CP.store.listMeta().then(m => m[0].sync))) === (await page.evaluate(() => CP.app.st().user.id)), 'A: the phone knows it is saved');
  /* remove a rider: their rides go too */
  await whoSheet(page); await tap(page, '[data-rm="' + await riderId(page, 'Sam') + '"]', 'Manage Sam'); await all3(page, 'A manage rider'); await tap(page, '#rmDel', 'Remove from this phone');
  log((await text(page, '#sheetBody')).includes('1 ride,') , 'A: removing says how many rides go with them'); await tap(page, '#rvNo', 'Keep'); await tap(page, '#rmDel', 'Remove from this phone'); await tap(page, '#rvYes', 'Remove confirm'); await page.waitForTimeout(300);
  log((await chip(page)) === 'Jeff' && (await metas(page)).length === 0, 'A: Sam is gone, Jeff is riding, the ride is deleted');
  await sync(page); log((await dbRides('fam@example.com')).length === 0, 'A: and deleted from the cloud');
  log(errs.length === 0, 'A: no page errors', errs.join(' | '));
  await ctx.close();
}

/* ===================== B. linking an account, rides across phones ===================== */
console.log('\n=== B. linked accounts and sync ===');
{
  const p1 = await phone('parent@example.com');
  const page = p1.page;
  await whoSheet(page); await tap(page, '[data-rm="me"]', 'Manage me'); await tap(page, '#rmName', 'Rename'); await fill(page, '#rnIn', 'Pat'); await tap(page, '#rnOk', 'Rename Save'); await page.waitForTimeout(150);
  await addRider(page, 'Kid');
  await tap(page, '.tab[data-v="settings"]', 'Settings tab'); await tap(page, '#trFtp', 'FTP'); await fill(page, '#nsIn', 160); await tap(page, '#nsOk', 'FTP Save');
  await rideOut(page, 'Kid ride before link', 0, 200); await sync(page);
  log((await dbRides('parent@example.com')).length === 1, 'B: before linking, Kid\'s ride is in the parent account');
  /* link Kid to their own account */
  const kid = await riderId(page, 'Kid');
  await whoSheet(page); await tap(page, '[data-rm="' + kid + '"]', 'Manage Kid'); await tap(page, '#rmLink', 'Link to their account'); await all3(page, 'B link email sheet');
  await fill(page, '#lkEmail', 'parent@example.com'); await tap(page, '#lkGo', 'Email a code (own email)'); log((await text(page, '#lkErr')).includes('your own email'), 'B: you cannot link your own email');
  await fill(page, '#lkEmail', 'bad'); await tap(page, '#lkGo', 'Email a code (bad)'); log((await text(page, '#lkErr')).includes('valid email'), 'B: a bad email is caught');
  await fill(page, '#lkEmail', 'kid@example.com'); await tap(page, '#lkGo', 'Email a code'); await page.waitForSelector('#lkCode');
  const shown = await text(page, '#sheetBody'), code = (shown.match(/code is (\d{6})/) || [])[1]; log(!!code && shown.includes('kid@example.com'), 'B: code step; test site shows the code');
  await all3(page, 'B link code sheet');
  await fill(page, '#lkCode', code === '000000' ? '111111' : '000000'); await tap(page, '#lkOk', 'Link (wrong code)'); await page.waitForTimeout(200); log((await text(page, '#lkErr')).includes('not right'), 'B: a wrong code is refused');
  await fill(page, '#lkCode', code); await page.waitForTimeout(700);
  log(await page.evaluate(id => { const r = CP.riders.get(id); return !!(r.link && r.link.email === 'kid@example.com' && r.link.tok); }, kid), 'B: Kid is linked to kid@example.com');
  await page.evaluate(() => CP.sync.run()); await page.waitForTimeout(200); await sync(page);
  const kr = await dbRides('kid@example.com'), pr = await dbRides('parent@example.com');
  log(kr.length === 1 && kr[0].who === 'me' && pr.length === 0, 'B: Kid\'s ride moved to Kid\'s own account (kid ' + kr.length + ', parent ' + pr.length + ')');
  await whoSheet(page); log((await text(page, '#sheetBody')).includes('Linked to kid@example.com'), 'B: Who is riding shows the link'); await tap(page, '#rdNo', 'Who Done');
  /* Kid's own phone */
  const p2 = await phone('kid@example.com'); const k = p2.page;
  await sync(k); await page.waitForTimeout(100);
  const km = await metas(k); log(km.length === 1 && km[0].name === 'Kid ride before link' && km[0].who === 'me', 'B: on Kid\'s own phone the ride is there, as Kid\'s');
  await k.reload({ waitUntil: 'networkidle' }); await k.waitForTimeout(100); await tap(k, '.tab[data-v="settings"]', 'Settings tab'); log((await text(k, '#trFtp')).includes('160 W'), 'B: Kid\'s FTP set on the parent phone (160 W) is on Kid\'s phone');
  log((await text(k, '#syncLine')).includes('saved to the cloud'), 'B: Settings says rides are saved to the cloud');
  await tap(k, '#trFtp', 'FTP'); await fill(k, '#nsIn', 170); await tap(k, '#nsOk', 'FTP Save'); await k.waitForTimeout(50);
  await rideOut(k, 'Kid ride on own phone', 300, 200); await sync(k);
  await sync(page); await sync(page);
  const pm = await metas(page); log(pm.some(m => m.name === 'Kid ride on own phone' && m.who === kid), 'B: the ride from Kid\'s phone shows up on the parent phone under Kid');
  await switchTo(page, 'Kid'); await tap(page, '.tab[data-v="settings"]', 'Settings tab'); log((await text(page, '#trFtp')).includes('170 W'), 'B: and Kid\'s new FTP (170 W) came back too');
  /* a ride deleted on one phone goes from the other */
  await tap(k, '.tab[data-v="history"]', 'History tab'); const del = (await metas(k)).find(m => m.name === 'Kid ride before link').id;
  await tap(k, '.item[data-id="' + del + '"]', 'ride in list'); await tap(k, '#hDel', 'Delete'); await tap(k, '#dYes', 'Delete confirm'); await k.waitForTimeout(300);
  log(!(await dbRides('kid@example.com')).some(r => r.id === del), 'B: deleting on Kid\'s phone deletes it in the cloud');
  await sync(page); log(!(await metas(page)).some(m => m.id === del), 'B: and from the parent phone at the next sync');
  /* parent signs in on a new phone: their riders come back */
  const p3 = await phone('parent@example.com'); await sync(p3.page); await p3.page.waitForTimeout(100);
  const names = await p3.page.evaluate(() => CP.riders.list().map(r => CP.riders.name(r) + ':' + (r.link ? (r.link.lost ? 'lost' : 'on') : 'local')));
  log(names.includes('Kid:lost') && names.some(n => n.startsWith('Pat')), 'B: a new parent phone gets the riders back; Kid needs linking again there (' + names.join(', ') + ')');
  await whoSheet(p3.page); log((await text(p3.page, '#sheetBody')).includes('Link stopped'), 'B: it says the link stopped'); await tap(p3.page, '[data-rm="' + kid + '"]', 'Manage Kid'); log((await text(p3.page, '#rmLink')).includes('Link again'), 'B: Link again is offered');
  await p3.ctx.close();
  /* unlink: new rides stay with the parent account */
  await whoSheet(page); await tap(page, '[data-rm="' + kid + '"]', 'Manage Kid'); await tap(page, '#rmUnlink', 'Unlink their account'); await all3(page, 'B unlink sheet'); await tap(page, '#ulNo', 'Unlink Cancel'); await tap(page, '#rmUnlink', 'Unlink their account'); await tap(page, '#ulYes', 'Unlink confirm');
  log(await page.evaluate(id => !CP.riders.get(id).link, kid), 'B: Kid is unlinked');
  log((await (await fetch(site.url + '/api/me/rides', { headers: { Authorization: 'Bearer ' + (await p2.page.evaluate(() => CP.app.st().token)) } })).json()).rides.length === 1, 'B: Kid\'s own account still has their ride');
  log(p1.errs.length === 0 && p2.errs.length === 0 && p3.errs.length === 0, 'B: no page errors', p1.errs.concat(p2.errs, p3.errs).join(' | '));
  /* a different account signs in on the parent phone: the parent's rides leave this phone */
  await tap(page, '.tab[data-v="settings"]', 'Settings tab'); await tap(page, '#sOut', 'Sign out'); await tap(page, '#soYes', 'Yes, sign out'); await page.waitForSelector('#siEmail', { timeout: 15000 });
  const s = await (await fetch(site.url + '/api/auth/start', { method: 'POST', headers: { 'content-type': 'application/json', 'x-test-ip': '10.8.1.1' }, body: JSON.stringify({ email: 'stranger@example.com' }) })).json();
  await fill(page, '#siEmail', 'stranger@example.com'); await tap(page, '#siGo', 'Email me a code'); await page.waitForSelector('#siCode'); const c2 = (await text(page, '#siBox')).match(/code is (\d{6})/)[1]; await fill(page, '#siCode', c2); await page.waitForTimeout(600);
  log((await metas(page)).length === 0 && (await chip(page)) === 'Me' && (await page.evaluate(() => CP.riders.list().length)) === 1, 'B: another account on this phone starts clean (no rides or riders from the last account)');
  void s; await p1.ctx.close(); await p2.ctx.close();
}

/* ===================== C. Progress: goals, fitness, trophies ===================== */
console.log('\n=== C. progress ===');
const DAY = 86400000;
/* 8 weeks of rides with power, heart rate and zones, for one rider */
const seed = () => { const out = []; const t0 = Date.UTC(2026, 11, 17, 17, 0, 0); for (let d = 56; d >= 0; d--) { if (d % 7 === 2 || d % 7 === 5) continue; const km = 20 + (d % 4) * 15, t = t0 - d * DAY - 3 * 3600000; out.push({ id: 'r' + t, name: 'Ride ' + d, who: 'me', profile: 'road', startT: t, endT: t + km * 120000, timer: km * 120000, dist: km * 1000, avgSpd: 8.3, maxSpd: 14, asc: 200 + d * 3, desc: 0, kcal: 500, laps: [], points: [], weightKg: 75, workout: d % 3 === 0 ? 'Sweet spot' : null, sum: { tss: 40 + km, np: 190, avgPwr: 170, best: { 5: 700 - d, 60: 380, 300: 290, 1200: 240 + (d < 20 ? 10 : 0) }, avgHr: 140, maxHr: 175, pz: [300, 1200, 600, 300, 100, 30, 10], hz: [200, 900, 1000, 400, 50] } }); } return out; };
{
  const { page, errs, ctx } = await phone('prog@example.com');
  await tap(page, '.tab[data-v="progress"]', 'Progress tab'); await page.waitForTimeout(150);
  log((await text(page, '#main')).includes('Set weekly goals') && (await text(page, '#main')).includes('Set a goal'), 'C: with no rides, Goals offers weekly goals and a big goal');
  await tap(page, '[data-pt="fitness"]', 'Fitness tab'); await page.waitForTimeout(100); log((await text(page, '#main')).includes('Ride to see your fitness'), 'C: Fitness explains itself with no rides');
  await tap(page, '[data-pt="trophies"]', 'Trophies tab'); await page.waitForTimeout(100); log((await text(page, '#main')).includes('0 of 12 earned'), 'C: Trophies: 0 of 12');
  await page.evaluate(rs => Promise.all(rs.map(r => CP.store.putRide(r))), seed());
  await tap(page, '[data-pt="goals"]', 'Goals tab'); await page.waitForTimeout(150);
  await tap(page, '#wgSet', 'Set weekly goals'); await all3(page, 'C weekly goals sheet'); await fill(page, '#wgKm', 5000); await tap(page, '#wgOk', 'Weekly Save (too big)'); log((await text(page, '#wgErr')).includes('more than a week'), 'C: silly weekly goals are refused');
  await fill(page, '#wgKm', 100); await fill(page, '#wgH', 5); await fill(page, '#wgN', 4); await tap(page, '#wgOk', 'Weekly Save'); await page.waitForTimeout(150);
  const g = await text(page, '#main'); log(g.includes('Distance') && g.includes('of 100 km') && g.includes('of 5 h') && g.includes('of 4'), 'C: weekly goals show progress');
  log(g.includes('Weekly challenges') && (await page.$$('.card:last-child .gl')).length === 3, 'C: three weekly challenges');
  await tap(page, '#bgSet', 'Set a goal'); await all3(page, 'C goal sheet (event)'); await page.screenshot({ path: SHOTS + '/rd-c1-goalsheet.png' });
  await fill(page, '#bgName', 'Prairie Gran Fondo'); await fill(page, '#bgKm', 2000); await tap(page, '#bgOk', 'Save goal (bad km)'); log((await text(page, '#bgErr')).includes('between 5 and 1000'), 'C: event distance is checked');
  await fill(page, '#bgKm', 120); await fill(page, '#bgDate', '2027-03-14'); await tap(page, '#bgOk', 'Save goal'); await page.waitForTimeout(200);
  const b = await text(page, '#main'); log(b.includes('Prairie Gran Fondo, 120 km') && b.includes('Days to go') && b.includes('How to get there') && b.includes('Week by week'), 'C: the big goal shows the plan and advice');
  log((await page.$$('.wkbars .wb')).length >= 12, 'C: week-by-week bars to the date');
  for (const v of VIEWS) { await page.setViewportSize({ width: v[1], height: v[2] }); await page.waitForTimeout(80); await all3(page, 'C goals ' + v[0]); }
  await page.setViewportSize({ width: 393, height: 852 }); await page.screenshot({ path: SHOTS + '/rd-c2-goals.png', fullPage: true });
  await tap(page, '#bgEdit', 'Edit goal'); await tap(page, '#bgKind [data-k="ftp"]', 'Goal kind FTP'); await all3(page, 'C goal sheet (FTP)'); await fill(page, '#bgW', 230); await tap(page, '#bgOk', 'Save goal'); await page.waitForTimeout(150);
  log((await text(page, '#main')).includes('FTP of 230 W') && (await text(page, '#main')).includes('Likely by then'), 'C: an FTP goal shows the likely FTP by then');
  await tap(page, '#bgEdit', 'Edit goal'); await tap(page, '#bgKind [data-k="wkg"]', 'Goal kind W/kg'); await fill(page, '#bgWkg', 3.2); await fill(page, '#bgDate', '2026-01-01'); await tap(page, '#bgOk', 'Save goal (past)'); log((await text(page, '#bgErr')).includes('from today'), 'C: a date in the past is refused');
  await fill(page, '#bgDate', '2027-02-01'); await tap(page, '#bgOk', 'Save goal'); await page.waitForTimeout(150); log((await text(page, '#main')).includes('3.2 W/kg'), 'C: a W/kg goal');
  await tap(page, '#bgDel', 'Remove goal'); await tap(page, '#bdNo', 'Keep goal'); await tap(page, '#bgDel', 'Remove goal'); await tap(page, '#bdYes', 'Remove goal confirm'); await page.waitForTimeout(100); log((await text(page, '#main')).includes('Set a goal'), 'C: removing the goal');
  /* fitness */
  await tap(page, '[data-pt="fitness"]', 'Fitness tab'); await page.waitForTimeout(150);
  const f = await text(page, '#main'); log(f.includes('Fitness') && f.includes('Fatigue') && f.includes('Form') && /Fresh|Balanced|Building|Overreaching/.test(f), 'C: fitness, fatigue, form and a form word');
  log(f.includes('Best power') && f.includes('700 W') && f.includes('3.33 W/kg') && f.includes('Time in zones') && f.includes('Distance per week'), 'C: best power, W/kg, time in zones and weekly distance');
  for (const d of ['30', '365', '90']) { await tap(page, '#fxR [data-d="' + d + '"]', 'Range ' + d); await page.waitForTimeout(120); }
  const bb = await page.evaluate(() => { const r = document.querySelector('#fxC').getBoundingClientRect(); return [r.left + r.width * 0.6, r.top + r.height / 2]; });
  await page.mouse.move(bb[0], bb[1]); await page.waitForTimeout(80); log(/fitness \d+, fatigue \d+/.test(await text(page, '#fxTip')), 'C: pointing at the chart reads that day');
  await page.touchscreen.tap(bb[0] - 40, bb[1]); taps.add('Chart tap'); await page.waitForTimeout(80); log(/fitness \d+/.test(await text(page, '#fxTip')), 'C: tapping the chart reads that day too');
  for (const v of VIEWS) { await page.setViewportSize({ width: v[1], height: v[2] }); await page.waitForTimeout(80); await all3(page, 'C fitness ' + v[0]); }
  await page.setViewportSize({ width: 393, height: 852 }); await page.screenshot({ path: SHOTS + '/rd-c3-fitness.png', fullPage: true });
  /* trophies */
  await tap(page, '[data-pt="trophies"]', 'Trophies tab'); await page.waitForTimeout(150);
  const tr = await text(page, '#main'); log(/(\d+) of 12 earned/.test(tr) && +tr.match(/(\d+) of 12/)[1] >= 8, 'C: trophies earned from 8 weeks of rides (' + tr.match(/(\d+) of 12/)[1] + ')');
  await tap(page, '.tro[data-a="long"]', 'Trophy tile'); log((await text(page, '#sheetBody')).includes('Legend') && (await text(page, '#sheetBody')).includes('300 km'), 'C: a trophy shows all six levels'); await all3(page, 'C trophy sheet'); await tap(page, '#toOk', 'Trophy Done');
  for (const v of VIEWS) { await page.setViewportSize({ width: v[1], height: v[2] }); await page.waitForTimeout(80); await all3(page, 'C trophies ' + v[0]); }
  await page.setViewportSize({ width: 393, height: 852 }); await page.screenshot({ path: SHOTS + '/rd-c4-trophies.png', fullPage: true });
  /* light and night */
  for (const th of ['light', 'night']) { await page.evaluate(t => { CP.app.st().theme = t; CP.app.save(); }, th); await page.reload({ waitUntil: 'networkidle' }); await tap(page, '.tab[data-v="progress"]', 'Progress tab'); await page.waitForTimeout(120);
    for (const tb of ['goals', 'fitness', 'trophies']) { await tap(page, '[data-pt="' + tb + '"]', tb + ' tab'); await page.waitForTimeout(100); await layout(page, 'C ' + th + ' ' + tb); await page.screenshot({ path: SHOTS + '/rd-c5-' + th + '-' + tb + '.png' }); } }
  log((await text(page, '#main')).includes('−') || !(await text(page, '#main')).includes('- '), 'C: form below zero uses a real minus sign');
  log(errs.length === 0, 'C: no page errors', errs.join(' | '));
  await ctx.close();
}
{ /* the new-trophy sheet itself */
  const { page, errs, ctx } = await phone('troph@example.com');
  const fx = SCENES.road().fixes.slice(0, 200);
  await page.evaluate(f => { window.__t = f.t; window.__cpNow = () => f.t; window.__feed(f); }, fx[0]); await tap(page, '#rStart', 'Start');
  await page.evaluate(() => { const r = { id: 'rx', who: 'me', name: 'Long one', profile: 'road', startT: Date.UTC(2026, 10, 1), timer: 7200000, dist: 60000, asc: 100, points: [], laps: [] }; return CP.store.putRide(r); });
  await page.evaluate(arr => { arr.forEach(f => { window.__t = f.t; window.__cpNow = () => f.t; window.__feed(f); window.CP.ride.tick(); }); }, fx.slice(1));
  await tap(page, '#cS', 'Stop'); await tap(page, '#sSave', 'Save ride'); await page.waitForSelector('#hBack'); await page.waitForTimeout(500);
  const s = await text(page, '#sheetBody'); log((await sheetOpen(page)) && s.includes('New trophy') && s.includes('Long ride: Silver') && s.includes('Big week: Bronze'), 'C: saving a ride cheers the trophies that went up');
  await all3(page, 'C new trophy sheet'); await page.screenshot({ path: SHOTS + '/rd-c6-newtrophy.png' }); await tap(page, '#ntOk', 'Great (new trophy)');
  log(await page.evaluate(() => CP.riders.get('me').seen.long === 2), 'C: and marks them as seen');
  log(errs.length === 0, 'C2: no page errors', errs.join(' | '));
  await ctx.close();
}

/* ===================== D. every other button in the rider sheets ===================== */
console.log('\n=== D. the rest of the buttons ===');
{
  const { page, errs, ctx } = await phone('btn@example.com', 375, 667);
  await whoSheet(page); await tap(page, '#rdAdd', 'Add a rider'); await tap(page, '#raLink', 'They have their own account'); log(!!(await page.$('#lkEmail')), 'D: Add a rider offers linking an existing account');
  await all3(page, 'D link from add (SE)'); await tap(page, '#lkNo', 'Link Cancel'); log(!!(await page.$('#raName')), 'D: Cancel goes back to Add a rider');
  await tap(page, '#raLink', 'They have their own account'); await fill(page, '#lkEmail', 'newkid@example.com'); await tap(page, '#lkGo', 'Email a code'); await page.waitForSelector('#lkCode');
  await tap(page, '#lkBack', 'Link Back'); log((await page.inputValue('#lkEmail')) === 'newkid@example.com', 'D: Back goes to the email step and keeps the email');
  await tap(page, '#lkGo', 'Email a code'); await page.waitForSelector('#lkCode'); const c = (await text(page, '#sheetBody')).match(/code is (\d{6})/)[1];
  await fill(page, '#lkCode', c); await page.waitForTimeout(800);
  log((await chip(page)) === 'newkid' && (await page.evaluate(() => CP.riders.list().find(r => r.link && r.link.email === 'newkid@example.com') ? 1 : 0)) === 1, 'D: linking a new account adds them as a rider and makes them the rider');
  await whoSheet(page); const id = await riderId(page, 'newkid'); await tap(page, '[data-rm="' + id + '"]', 'Manage rider'); await tap(page, '#rmName', 'Rename'); await tap(page, '#rnNo', 'Rename Cancel'); await tap(page, '#rmBack', 'Manage Back'); log(!!(await page.$('#rdAdd')), 'D: Back goes to Who is riding');
  await tap(page, '[data-rm="' + id + '"]', 'Manage rider'); await tap(page, '#rmName', 'Rename'); await fill(page, '#rnIn', ''); await tap(page, '#rnOk', 'Rename Save (empty)'); log((await text(page, '#rnErr')) === 'Enter a name.', 'D: rename needs a name');
  await fill(page, '#rnIn', 'Robin'); await tap(page, '#rnOk', 'Rename Save'); log((await chip(page)) === 'Robin', 'D: rename a rider');
  await whoSheet(page); await tap(page, '[data-rm="' + id + '"]', 'Manage rider'); await tap(page, '#rmDel', 'Remove from this phone'); log((await text(page, '#sheetBody')).includes('stay safe in their own account'), 'D: removing a linked rider says their rides stay in their account');
  await tap(page, '#rvYes', 'Remove confirm'); await page.waitForTimeout(300); log((await chip(page)) === 'Me', 'D: removed');
  await tap(page, '.tab[data-v="progress"]', 'Progress tab'); await page.waitForTimeout(100); await tap(page, '#wgSet', 'Set weekly goals'); await tap(page, '#wgNo', 'Weekly Cancel'); await tap(page, '#bgSet', 'Set a goal'); await tap(page, '#bgNo', 'Goal Cancel'); log(!(await sheetOpen(page)), 'D: Cancel closes the goal sheets');
  for (const v of VIEWS.slice(3)) { await page.setViewportSize({ width: v[1], height: v[2] }); await tap(page, '#rChip', 'Rider chip'); await page.waitForTimeout(80); await all3(page, 'D who sheet ' + v[0]); await tap(page, '#rdNo', 'Who Done'); }
  log(errs.length === 0, 'D: no page errors', errs.join(' | '));
  await ctx.close();
}

await browser.close(); await site.close();
console.log('\n' + (checks - fails) + '/' + checks + ' checks passed; ' + taps.size + ' different buttons tapped: ' + [...taps].join(', '));
if (fails) process.exitCode = 1;
