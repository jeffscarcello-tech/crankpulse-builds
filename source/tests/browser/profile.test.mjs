// Profile and look (v0.8): every field on the profile page, the worked-out numbers (max heart rate, FTP guess, bike weight),
// the look maker (cartoon avatar, no photos), avatars in the rider chip, Who is riding, teams (feed, board, members) and the group-ride map,
// smaller weekly challenges for a kid, and the server cleaning a look it is sent.
// Run: node tests/browser/profile.test.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { openPhone, signIn, layoutKit } from './rideKit.mjs';
import { SCENES, ride as makeRide } from '../gen.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(here, '..', '..', '..', 'dist'), SHOTS = process.env.SHOTS || '/tmp/cp-shots'; fs.mkdirSync(SHOTS, { recursive: true });
let fails = 0, checks = 0; const log = (ok, n, extra) => { checks++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok || !extra ? '' : '\n     ' + extra)); };
const { all3 } = layoutKit(log);
const site = await startSite(); await installBuild(site.DB, DIST);
const browser = await chromium.launch();
const VIEWS = [['se-portrait', 375, 667], ['std-portrait', 393, 852], ['max-portrait', 430, 932], ['se-landscape', 667, 375], ['max-landscape', 932, 430], ['desktop', 1280, 800]];
let ipn = 10; const nextIp = () => '10.9.0.' + (ipn++);
const tap = async (page, sel) => { await page.tap(sel); await page.waitForTimeout(70); };
const text = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent : null; }, sel);
const sheetOpen = page => page.evaluate(() => document.querySelector('#sheet').style.display === 'flex');
const idle = page => page.waitForTimeout(300);
const T0 = Date.UTC(2026, 11, 17, 17, 0, 0);
const api = (tok, p, body, method) => fetch(site.url + p, { method: method || (body ? 'POST' : 'GET'), headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(r => r.json());
async function phone(email, name, w = 393, h = 852) {
  const st = await signIn(site, email, nextIp());
  if (name) { await api(st.token, '/api/me/profile', { name }); st.user.name = name; }
  const o = await openPhone(browser, site, st, w, h);
  await o.ctx.addInitScript(t => { window.__t = t; window.__cpNow = () => window.__t; }, T0);
  await o.page.goto(site.url + '/', { waitUntil: 'networkidle' }); await o.page.waitForTimeout(150); return Object.assign(o, { st });
}
const views = async (page, label) => { for (const v of VIEWS) { await page.setViewportSize({ width: v[1], height: v[2] }); await page.waitForTimeout(60); await all3(page, label + ' ' + v[0]); } await page.setViewportSize({ width: 393, height: 852 }); };
const themes = async (page, label, shot) => { for (const th of ['light', 'night', 'dark']) { await page.evaluate(t => { CP.app.st().theme = t; CP.app.save(); document.documentElement.dataset.theme = t; }, th); await page.waitForTimeout(50); await all3(page, label + ' theme ' + th); if (shot) await page.screenshot({ path: SHOTS + '/' + shot + '-' + th + '.png' }); } };
const cfg = page => page.evaluate(() => JSON.parse(JSON.stringify(CP.ride.cfg())));
const row = (page, id) => text(page, '#' + id + ' .r');
async function num(page, id, v) { await tap(page, '#' + id); await page.waitForSelector('#pfIn'); await page.fill('#pfIn', String(v)); await tap(page, '#pfOk'); await page.waitForTimeout(80); }
async function pick(page, id, v) { await tap(page, id); await page.waitForSelector('#sheetBody .item[data-v="' + v + '"]'); await tap(page, '#sheetBody .item[data-v="' + v + '"]'); await page.waitForTimeout(80); }
const toSettings = async page => { await tap(page, '.tab[data-v="settings"]'); await page.waitForTimeout(100); };

/* ===================== A. the profile page ===================== */
console.log('\n=== A. profile page ===');
const J = await phone('jeff@example.com', 'Jeff');
{
  const { page, errs } = J;
  await toSettings(page);
  log(await page.$('#sProf .av') !== null, 'A: Settings has Profile and look with the rider badge');
  await tap(page, '#sProf'); await page.waitForSelector('#pfBack');
  log((await text(page, '#pfNm')) === 'Jeff', 'A: the profile shows the name');
  log((await text(page, '#pfLook')) === 'Make my look' && await page.$('#pfAv .av.big') !== null, 'A: no look yet: a big letter and Make my look');
  for (const id of ['pfBirth', 'pfSex', 'pfExp', 'pfRest', 'pfBike']) log((await row(page, id)) === 'Add', 'A: ' + id + ' starts empty (Add)');
  await views(page, 'A profile empty');
  /* birth year: sets max heart rate */
  await tap(page, '#pfBirth'); await page.fill('#pfIn', '1850'); await tap(page, '#pfOk'); log((await text(page, '#pfErr')).includes('Enter a number from'), 'A: a wrong birth year is caught');
  await tap(page, '#pfNo'); log(!(await sheetOpen(page)), 'A: Cancel closes');
  await num(page, 'pfBirth', 1980);
  let c = await cfg(page); log(c.birth === 1980 && c.maxHr === 176, 'A: born 1980 (age 46): max heart rate 208 - 0.7 x 46 = 176: ' + c.maxHr);
  log((await row(page, 'pfBirth')) === '1980 (46)' && (await row(page, 'pfMax')) === '176 bpm', 'A: the page shows age and max heart rate');
  log((await text(page, '#pfMax small')).includes('Worked out from your age'), 'A: it says max heart rate is worked out');
  await num(page, 'pfMax', 188); c = await cfg(page); log(c.maxHr === 188 && c.maxHrAt > 0, 'A: max heart rate set by hand');
  await num(page, 'pfBirth', 1990); c = await cfg(page); log(c.maxHr === 188, 'A: a hand-set max heart rate stays when the age changes');
  await tap(page, '#pfMax'); log((await page.inputValue('#pfIn')) === '188', 'A: the box shows the hand-set number'); await page.fill('#pfIn', ''); await tap(page, '#pfOk'); await page.waitForTimeout(80);
  c = await cfg(page); log(c.maxHrAt === 0 && c.maxHr === 183, 'A: clearing it works it out from age again (36: 183): ' + c.maxHr);
  /* gender, weight, experience: the FTP guess */
  log((await text(page, '#pfSex b')) === 'Gender' && !(await text(page, '#main, .main')).match(/\bSex\b/), 'A: the page says Gender, not Sex');
  await pick(page, '#pfSex', 'm'); c = await cfg(page); log(c.sex === 'm' && (await row(page, 'pfSex')) === 'Man or boy', 'A: gender saved');
  await tap(page, '#pfW'); await page.fill('#pfIn', '5'); await tap(page, '#pfOk'); log((await text(page, '#pfErr')).includes('15 to 250 kg'), 'A: a wrong weight is caught'); await page.fill('#pfIn', ''); await tap(page, '#pfOk'); log((await text(page, '#pfErr')).includes('15 to 250'), 'A: weight cannot be empty'); await tap(page, '#pfNo');
  await num(page, 'pfW', 80);
  await pick(page, '#pfExp', 'fit'); c = await cfg(page); log(c.exp === 'fit' && c.ftp === 240, 'A: Ride often at 80 kg: FTP guess 3.0 x 80 = 240 W: ' + c.ftp);
  log((await row(page, 'pfFtp')) === '240 W · 3 W/kg' && (await text(page, '#pfFtp small')).includes('A guess'), 'A: the page says the FTP is a guess, with W/kg');
  await num(page, 'pfW', 70); c = await cfg(page); log(c.ftp === 210, 'A: the guess follows the weight (70 kg: 210 W)');
  await num(page, 'pfFtp', 255); c = await cfg(page); log(c.ftp === 255 && c.ftpAt > 0, 'A: FTP set by hand');
  await pick(page, '#pfExp', 'race'); c = await cfg(page); log(c.ftp === 255, 'A: a hand-set FTP stays when experience changes');
  await tap(page, '#pfFtp'); await page.fill('#pfIn', ''); await tap(page, '#pfOk'); await page.waitForTimeout(80); c = await cfg(page); log(c.ftpAt === 0 && c.ftp === 265, 'A: clearing FTP goes back to the guess (3.8 x 70 = 266 -> 265): ' + c.ftp);
  /* resting heart rate */
  await tap(page, '#pfRest'); await page.fill('#pfIn', '20'); await tap(page, '#pfOk'); log((await text(page, '#pfErr')).includes('30 to 110 bpm'), 'A: a wrong resting rate is caught'); await tap(page, '#pfNo');
  await num(page, 'pfRest', 52); c = await cfg(page); log(c.restHr === 52 && (await row(page, 'pfRest')) === '52 bpm', 'A: resting heart rate saved');
  await tap(page, '#pfRest'); await page.fill('#pfIn', ''); await tap(page, '#pfOk'); await page.waitForTimeout(80); c = await cfg(page); log(c.restHr === 0, 'A: resting heart rate can be cleared');
  await num(page, 'pfRest', 52);
  /* bike */
  log((await row(page, 'pfBkg')) === '10 kg', 'A: no bike yet: a usual 10 kg');
  await pick(page, '#pfBike', 'ebike'); c = await cfg(page); log(c.bike === 'ebike' && (await row(page, 'pfBkg')) === '23 kg', 'A: e-bike: a usual 23 kg');
  await pick(page, '#pfBike', 'road'); log((await row(page, 'pfBkg')) === '9 kg', 'A: road bike: 9 kg');
  await num(page, 'pfBkg', 8); c = await cfg(page); log(c.bikeKg === 8 && (await row(page, 'pfBkg')) === '8 kg', 'A: bike weight set by hand');
  await tap(page, '#pfBkg'); await page.fill('#pfIn', '99'); await tap(page, '#pfOk'); log((await text(page, '#pfErr')).includes('3 to 40 kg'), 'A: a wrong bike weight is caught'); await page.fill('#pfIn', ''); await tap(page, '#pfOk'); await page.waitForTimeout(80);
  c = await cfg(page); log(c.bikeKg === 0 && (await row(page, 'pfBkg')) === '9 kg', 'A: clearing the bike weight uses the usual one');
  await num(page, 'pfBkg', 8);
  /* name */
  await tap(page, '#pfName'); await page.waitForSelector('#rnIn'); await page.fill('#rnIn', 'Jeff S'); await tap(page, '#rnOk'); await page.waitForTimeout(250);
  log((await text(page, '#pfNm')) === 'Jeff S' && (await text(page, '#pfName .r')) === 'Jeff S', 'A: rename from the profile');
  log(!!(await page.$('#pfBack')), 'A: renaming stays on the profile');
  /* the ride settings get the numbers */
  const o = await page.evaluate(() => { const c = CP.ride.cfg(); return { a: CP.profile.age(c), k: CP.profile.bikeKg(c), l: CP.profile.lvl(c) }; });
  log(o.a === 36 && o.k === 8 && o.l === 2, 'A: age 36, bike 8 kg, challenge size 2 for a racer');
  await views(page, 'A profile filled'); await themes(page, 'A profile', 'pf-a');
  await page.screenshot({ path: SHOTS + '/pf-a-full.png', fullPage: true });
  /* survives a reload */
  await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(150); c = await cfg(page);
  log(c.birth === 1990 && c.weight === 70 && c.exp === 'race' && c.restHr === 52 && c.bike === 'road' && c.bikeKg === 8 && c.sex === 'm', 'A: everything is kept after a reload');
  await toSettings(page); await tap(page, '#sProf'); await page.waitForSelector('#pfBack'); await tap(page, '#pfBack'); log(!!(await page.$('#sProf')), 'A: Back goes to Settings');
  log(errs.length === 0, 'A: no page errors', errs.join(' | '));
}

/* ===================== B. the look maker ===================== */
console.log('\n=== B. look maker ===');
{
  const { page, errs } = J;
  await tap(page, '#sProf'); await page.waitForSelector('#pfLook');
  await tap(page, '#pfLook'); await page.waitForSelector('#avOpts');
  log(await page.$('#avPv svg') !== null, 'B: the look maker shows a preview');
  const def = await page.evaluate(() => CP.avatar.def()); log(def.acc === 'helmet' && def.top === 'jersey', 'B: the starting look wears a helmet and a jersey');
  const keys = await page.$$eval('#avOpts button[data-k]', a => [...new Set(a.map(b => b.dataset.k))].sort().join(','));
  log(['body', 'skin', 'hairStyle', 'hairColor', 'eyes', 'glasses', 'acc', 'accColor', 'top', 'topColor', 'bottom', 'pants', 'height', 'freckles'].every(k => keys.split(',').includes(k)), 'B: every part has buttons: ' + keys);
  const small = await page.$$eval('#avOpts button', a => a.filter(b => { const r = b.getBoundingClientRect(); return r.width && (r.width < 43.5 || r.height < 43.5); }).length);
  log(small === 0, 'B: every option is at least 44 px (' + small + ' too small)');
  await views(page, 'B look maker'); await themes(page, 'B look maker', 'pf-b');
  /* tap one of each kind; the preview follows */
  const pv0 = await page.innerHTML('#avPv');
  const tries = [['skin', '[data-v="3"]'], ['hairStyle', '[data-s="long"]'], ['hairColor', '[data-v="2"]'], ['eyes', '[data-v="1"]'], ['glasses', '[data-s="none"]'], ['acc', '[data-s="cap"]'], ['accColor', '[data-v="4"]'], ['top', '[data-s="hoodie"]'], ['topColor', '[data-v="5"]'], ['bottom', '[data-s="pants"]'], ['pants', '[data-v="2"]'], ['height', '[data-s="tall"]'], ['freckles', '[data-s="yes"]'], ['body', '[data-s="boy"]']];
  const L = await page.evaluate(() => ({ h: CP.avatar.lists.HAIR_STYLES.map(x => x[0]), a: CP.avatar.lists.ACC_STYLES.map(x => x[0]), t: CP.avatar.lists.TOP_STYLES.map(x => x[0]), b: CP.avatar.lists.BOTTOM_STYLES.map(x => x[0]), ht: CP.avatar.lists.HEIGHTS.map(x => x[0]) }));
  let tapped = 0;
  for (const [k, s] of tries) {
    let sel = '#avOpts button[data-k="' + k + '"]' + s;
    if (!(await page.$(sel))) sel = '#avOpts button[data-k="' + k + '"]:not(.on)';
    if (!(await page.$(sel))) { log(false, 'B: no button for ' + k); continue; }
    await page.tap(sel); await page.waitForTimeout(50); tapped++;
    const on = await page.$('#avOpts button.on[data-k="' + k + '"]'); if (!on) log(false, 'B: ' + k + ' shows which one is picked');
  }
  const ed = await page.evaluate(() => CP.profile.state().ed.look);
  log(tapped === tries.length && ed.freckles === true && ed.body === 'boy', 'B: every kind of option can be picked (' + tapped + ')');
  log((await page.innerHTML('#avPv')) !== pv0, 'B: the preview changes');
  log(L.a[0] === 'none' && L.a.includes('helmet'), 'B: Helmet is an extra');
  /* Cancel keeps the old (none) */
  await tap(page, '#avNo'); let c = await cfg(page); log(!c.look, 'B: Cancel does not save the look');
  /* Random then Save */
  await tap(page, '#pfLook'); await page.waitForSelector('#avRnd');
  const looks = new Set(); for (let i = 0; i < 4; i++) { await tap(page, '#avRnd'); looks.add(JSON.stringify(await page.evaluate(() => CP.profile.state().ed.look))); }
  log(looks.size >= 3, 'B: Random makes different looks (' + looks.size + ' of 4)');
  await page.tap('#avOpts button[data-k="acc"][data-s="helmet"]'); await page.waitForTimeout(50);
  const want = await page.evaluate(() => CP.profile.state().ed.look);
  await tap(page, '#avOk'); await page.waitForTimeout(120); c = await cfg(page);
  log(c.look && c.look.acc === 'helmet' && JSON.stringify(c.look) === JSON.stringify(want), 'B: Save keeps the look');
  log(await page.$('#pfAv svg') !== null && (await text(page, '#pfLook')) === 'Change my look', 'B: the profile shows the full avatar and Change my look');
  await views(page, 'B profile with look'); await page.screenshot({ path: SHOTS + '/pf-b-profile.png' });
  /* the bike: type, colour, a useful extra and a fun one */
  log(await page.$('#pfAv svg.withbike') !== null, 'B: the profile shows the rider with their bike');
  await tap(page, '#pfLook'); await page.waitForSelector('#avOpts');
  const BL = await page.evaluate(() => ({ t: CP.bikeArt.TYPES.map(x => x[0]), c: CP.bikeArt.COLORS.length, a: CP.bikeArt.ACCS.map(x => x[0]), f: CP.bikeArt.FUNS.map(x => x[0]) }));
  log(BL.t.length === 10 && BL.c === 14 && BL.a.length === 8 && BL.f.length === 16, 'B: 10 bike types, 14 colours, 7 extras and 15 fun things (plus None)');
  log((await page.$$('#avOpts .th.bk button[data-k="bikeType"]')).length === 10 && (await page.$$('#avOpts button[data-k="bikeColor"]')).length === 14, 'B: the look maker shows every bike type and colour');
  let bad = [];
  const pv = () => page.evaluate(() => { const h = document.querySelector('#avPv').innerHTML; return { bike: h.includes('withbike'), bad: /NaN|undefined/.test(h) }; });
  for (const t of BL.t) { await page.tap('#avOpts button[data-k="bikeType"][data-s="' + t + '"]'); await page.waitForTimeout(30); const v = await pv(), ed = await page.evaluate(() => CP.profile.state().ed.look.bikeType); if (ed !== t || v.bad || v.bike !== (t !== 'none')) bad.push(t); }
  log(bad.length === 0, 'B: every bike type draws (No bike shows just the rider)', bad.join(','));
  log(!(await page.$('#avOpts button[data-k="bikeColor"]')) && !(await page.$('#avOpts button[data-k="bikeFun"]')), 'B: No bike hides the colour and extras');
  await page.tap('#avOpts button[data-k="bikeType"][data-s="mtb"]'); await page.waitForTimeout(40);
  bad = [];
  for (let i = 0; i < BL.c; i++) { await page.tap('#avOpts button[data-k="bikeColor"][data-v="' + i + '"]'); await page.waitForTimeout(25); if ((await page.evaluate(() => CP.profile.state().ed.look.bikeColor)) !== i || (await pv()).bad) bad.push(i); }
  log(bad.length === 0, 'B: every bike colour can be picked', bad.join(','));
  log(await page.evaluate(() => document.querySelector('#avOpts button[data-k="bikeColor"][data-v="13"]').style.background.includes('gradient')), 'B: the Rainbow button shows a rainbow');
  bad = [];
  const RW = await page.evaluate(() => CP.bikeArt.REWARD);
  log(RW.length === 3 && (await page.$$('#avOpts button.lk[data-k="bikeFun"]')).length === 3, 'B: the 3 earned fun things are locked for a new rider');
  for (const [k, arr] of [['bikeAcc', BL.a], ['bikeFun', BL.f.filter(v => RW.indexOf(v) < 0)]]) for (const v of arr) { await page.tap('#avOpts button[data-k="' + k + '"][data-s="' + v + '"]'); await page.waitForTimeout(25); if ((await page.evaluate(k => CP.profile.state().ed.look[k], k)) !== v || (await pv()).bad || !(await page.$('#avOpts button.on[data-k="' + k + '"][data-s="' + v + '"]'))) bad.push(v); }
  log(bad.length === 0, 'B: every extra and fun thing can be picked and shows which is on', bad.join(','));
  const small2 = await page.$$eval('#avOpts .th.bk button', a => a.filter(b => { const r = b.getBoundingClientRect(); return r.width < 43.5 || r.height < 43.5; }).length); log(small2 === 0, 'B: bike buttons are at least 44 px');
  await page.tap('#avOpts button[data-k="bikeAcc"][data-s="basket"]'); await page.tap('#avOpts button[data-k="bikeFun"][data-s="pup"]'); await page.tap('#avOpts button[data-k="bikeColor"][data-v="13"]'); await page.waitForTimeout(40);
  await views(page, 'B look maker bike'); await page.evaluate(() => { const b = document.querySelector('#sheetBody'); b.scrollTop = b.scrollHeight; }); await page.waitForTimeout(60); await page.screenshot({ path: SHOTS + '/pf-b-bike.png' });
  await tap(page, '#avOk'); await page.waitForTimeout(120); c = await cfg(page);
  log(c.look.bikeType === 'mtb' && c.look.bikeColor === 13 && c.look.bikeAcc === 'basket' && c.look.bikeFun === 'pup', 'B: Save keeps the bike: ' + [c.look.bikeType, c.look.bikeColor, c.look.bikeAcc, c.look.bikeFun].join(' '));
  await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(150); c = await cfg(page); log(c.look.bikeFun === 'pup', 'B: the bike is kept after a reload');
  await toSettings(page); await tap(page, '#sProf'); await page.waitForSelector('#pfLook'); await all3(page, 'B profile with bike'); await page.screenshot({ path: SHOTS + '/pf-b-withbike.png' });
  log(await page.evaluate(() => { const l = CP.avatar.fix({ bikeType: '<x>', bikeColor: 99, bikeAcc: 'Zap!', bikeFun: 'eyes' }); return l.bikeType === 'road' && l.bikeColor === 13 && l.bikeAcc === 'none' && l.bikeFun === 'eyes'; }), 'B: a bad bike from another phone falls back to safe choices');
  /* the ✕ saves */
  await tap(page, '#pfLook'); await page.waitForSelector('#avOpts'); await page.tap('#avOpts button[data-k="glasses"][data-s="sun"]').catch(() => page.tap('#avOpts button[data-k="glasses"]:not(.on)')); await page.waitForTimeout(50);
  const w2 = await page.evaluate(() => CP.profile.state().ed.look);
  await tap(page, '#shX'); await page.waitForTimeout(120); c = await cfg(page);
  log(!(await sheetOpen(page)) && JSON.stringify(c.look) === JSON.stringify(w2), 'B: the ✕ closes and saves the change');
  /* the look scrolls with the preview staying in sight */
  await tap(page, '#pfLook'); await page.waitForSelector('#avOpts');
  await page.evaluate(() => { const b = document.querySelector('#sheetBody'); b.scrollTop = b.scrollHeight; }); await page.waitForTimeout(80);
  const pvTop = await page.evaluate(() => { const p = document.querySelector('#avPv').getBoundingClientRect(), b = document.querySelector('#sheetBody').getBoundingClientRect(); return p.bottom > b.top && p.top >= b.top - 1; });
  log(pvTop, 'B: the preview stays in sight while you scroll the options');
  const ok = await page.evaluate(() => { const r = document.querySelector('#avOk').getBoundingClientRect(); return r.bottom <= innerHeight + 1; }); log(ok, 'B: Save can be reached');
  await tap(page, '#avNo');
  /* avatar in the chip and Who is riding */
  await tap(page, '.tab[data-v="ride"]'); await page.waitForTimeout(100);
  log(await page.$('#rChip .av.fc svg') !== null, 'B: the rider chip shows the face');
  await tap(page, '#rChip'); await page.waitForSelector('#rdAdd'); log(await page.$('#sheetBody .av.fc svg') !== null, 'B: Who is riding shows the face'); await all3(page, 'B who is riding with face'); await tap(page, '#rdNo');
  await toSettings(page); log(await page.$('#sProf .av.fc svg') !== null, 'B: Settings shows the face');
  /* Just my letter */
  await tap(page, '#sProf'); await page.waitForSelector('#pfLook'); await tap(page, '#pfLook'); await page.waitForSelector('#avNone'); await tap(page, '#avNone'); await page.waitForTimeout(120);
  c = await cfg(page); log(c.look === null && await page.$('#pfAv .av.big') !== null, 'B: Just my letter goes back to the letter');
  await tap(page, '#pfLook'); await page.waitForSelector('#avOk'); await tap(page, '#avOk'); await page.waitForTimeout(120);
  log(errs.length === 0, 'B: no page errors', errs.join(' | '));
}

/* ===================== C. another rider on the phone ===================== */
console.log('\n=== C. another rider ===');
{
  const { page, errs } = J;
  await tap(page, '.tab[data-v="ride"]'); await page.waitForTimeout(80);
  await tap(page, '#rChip'); await tap(page, '#rdAdd'); await page.fill('#raName', 'Kid'); await tap(page, '#raOk'); await page.evaluate(() => CP.app.closeSheet()); await page.waitForTimeout(100);
  const kid = await page.evaluate(() => CP.riders.list().find(r => r.name === 'Kid').id);
  await page.evaluate(() => CP.riders.switchTo('me')); await page.waitForTimeout(80);
  const jeffLook = (await cfg(page)).look;
  await tap(page, '#rChip'); await page.waitForSelector('[data-rm="' + kid + '"]'); await tap(page, '[data-rm="' + kid + '"]'); await page.waitForSelector('#rmProf');
  await tap(page, '#rmProf'); await page.waitForSelector('#pfBack');
  log((await text(page, '#pfNm')) === 'Kid', 'C: Profile and look from Manage opens the other rider');
  await num(page, 'pfBirth', 2017); await num(page, 'pfW', 30); await pick(page, '#pfExp', 'fit'); await pick(page, '#pfBike', 'kids');
  await tap(page, '#pfLook'); await page.waitForSelector('#avRnd');
  log((await page.evaluate(() => CP.profile.state().ed.look.bikeType)) === 'kids', 'C: a new look starts with the main bike from the profile (Kids bike)'); await tap(page, '#avRnd'); await tap(page, '#avOk'); await page.waitForTimeout(120);
  const r = await page.evaluate(id => JSON.parse(JSON.stringify(CP.riders.get(id))), kid), c = await cfg(page);
  log(r.birth === 2017 && r.weight === 30 && r.exp === 'fit' && !!r.look, 'C: the kid keeps their own details and look');
  log(r.maxHr === 202, 'C: age 9: max heart rate 202: ' + r.maxHr);
  log(r.ftp === 60, 'C: a 9-year-old: FTP guess capped at 2 W/kg (60 W): ' + r.ftp);
  log(JSON.stringify(c.look) === JSON.stringify(jeffLook) && c.birth === 1990, "C: Jeff's own profile is not changed");
  await tap(page, '#pfBack'); await page.waitForTimeout(100);
  await page.evaluate(() => CP.app.go('ride')); await page.waitForTimeout(80);
  await tap(page, '#rChip'); await page.waitForSelector('.rdp[data-r="' + kid + '"]');
  log(await page.$('.rdp[data-r="' + kid + '"] .av.fc svg') !== null, 'C: Who is riding shows the kid\'s face');
  await tap(page, '.rdp[data-r="' + kid + '"]'); await page.waitForTimeout(120);
  log(await page.$('#rChip .av.fc svg') !== null && (await cfg(page)).birth === 2017, 'C: switching to the kid brings their details');
  /* smaller challenges */
  const ch = await page.evaluate(() => { const p = CP.riders.prefs(CP.riders.get(CP.riders.cur())), l = CP.profile.lvl(p); return { l, kid: CP.goals.challenges([], Date.now(), true, l).map(x => x.want), big: CP.goals.challenges([], Date.now(), true, 1).map(x => x.want) }; });
  log(ch.l === 0.4, 'C: a 9-year-old gets challenge size 0.4: ' + ch.l);
  log(ch.kid[0] < ch.big[0] && ch.kid[2] < ch.big[2] && ch.kid[3] < ch.big[3], 'C: kid challenges start smaller: ' + ch.kid.join('/') + ' vs ' + ch.big.join('/'));
  await tap(page, '.tab[data-v="progress"]'); await page.waitForTimeout(250);
  const pt = await text(page, '.main'); const kidNames = await page.evaluate(l => CP.goals.challenges([], window.__cpNow(), false, l).map(x => x.name), ch.l);
  log(kidNames.every(n => pt.includes(n)), 'C: the Progress tab shows the smaller challenges: ' + kidNames.join(' | '));
  await page.evaluate(() => CP.riders.switchTo('me')); await page.waitForTimeout(80);
  log(errs.length === 0, 'C: no page errors', errs.join(' | '));
}

/* ===================== D. teams see the look ===================== */
console.log('\n=== D. teams ===');
const S = await phone('sam@example.com', 'Sam', 375, 667);
{
  await J.page.evaluate(() => CP.sync.run()); await J.page.waitForTimeout(400);
  const st = await api(J.st.token, '/api/me/settings');
  log(st.data && st.data.me && st.data.me.look && st.data.me.look.acc, 'D: the look is saved in the account');
  log(st.data.me.birth === 1990 && st.data.me.restHr === 52, 'D: the details are saved in the account (only for Jeff)');
  const t = (await api(J.st.token, '/api/teams', { name: 'Family' })).team; await api(S.st.token, '/api/teams/join', { code: t.code });
  const tm = await api(S.st.token, '/api/teams/' + t.id);
  const jm = tm.members.find(m => m.name === 'Jeff S');
  log(jm && jm.look && jm.look.acc === st.data.me.look.acc, 'D: teammates get the look');
  log(jm && jm.birth === undefined && jm.weight === undefined && jm.restHr === undefined && jm.sex === undefined, 'D: teammates do not get age, weight, sex or heart rate');
  const sm = tm.members.find(m => m.name === 'Sam'); log(sm && !sm.look, 'D: no look: none is sent');
  /* a ride by Jeff, seen in Sam's feed */
  const fx = SCENES.road().fixes.slice(0, 200), { page } = J;
  await tap(page, '.tab[data-v="ride"]'); await page.evaluate(f => { window.__t = f.t; window.__cpNow = () => f.t; window.__feed(f); }, fx[0]); await tap(page, '#rStart');
  await page.evaluate(arr => { arr.forEach(f => { window.__t = f.t; window.__cpNow = () => f.t; window.__feed(f); window.CP.ride.tick(); }); }, fx.slice(1));
  await tap(page, '#cS'); await page.fill('#rdName', 'Helmet ride'); await tap(page, '#sSave'); await page.waitForSelector('#hBack'); await page.waitForTimeout(400);
  if (await page.$('#ntOk')) await tap(page, '#ntOk'); if (await page.$('#ofNo')) await tap(page, '#ofNo');
  await page.evaluate(() => CP.sync.run()); await page.waitForTimeout(500);
  const sp = S.page; await sp.evaluate(t => { window.__t = t; }, fx[fx.length - 1].t + 60000);
  await sp.reload({ waitUntil: 'networkidle' }); await sp.evaluate(t => { window.__t = t; }, fx[fx.length - 1].t + 60000); await tap(sp, '.tab[data-v="teams"]'); await idle(sp); await tap(sp, '[data-tm="' + t.id + '"]'); await idle(sp); await tap(sp, '#tmSeg [data-tt="feed"]'); await idle(sp);
  log((await text(sp, '#tmPane')).includes('Helmet ride') && await sp.$('#tmPane .av.fc svg') !== null, "D: Sam's feed shows Jeff's ride with his face");
  await tap(sp, '[data-cm]'); await sp.waitForSelector('#cmIn'); await sp.fill('#cmIn', 'Nice helmet'); await tap(sp, '#cmGo'); await idle(sp); log(await sp.$('#sheetBody .av') !== null, 'D: your comment shows your badge'); await tap(sp, '#cmNo');
  await tap(page, '.tab[data-v="teams"]'); await idle(page); if (await page.$('[data-tm="' + t.id + '"]')) { await tap(page, '[data-tm="' + t.id + '"]'); await idle(page); } await tap(page, '#tmSeg [data-tt="feed"]'); await idle(page);
  if (await page.$('[data-cm]')) { await tap(page, '[data-cm]'); await idle(page); log((await text(page, '#sheetBody')).includes('Nice helmet') && await page.$('#sheetBody .av') !== null, 'D: comments show who wrote them with their badge'); await all3(page, 'D comments'); await tap(page, '#cmNo'); }
  await tap(sp, '#tmSeg [data-tt="board"]'); await idle(sp); log(await sp.$('#tmPane .av.fc svg') !== null, "D: the board shows Jeff's face");
  await all3(sp, 'D board with faces'); await sp.screenshot({ path: SHOTS + '/pf-d-board.png' });
  await tap(sp, '#tmSeg [data-tt="chal"]'); await idle(sp); await all3(sp, 'D challenges');
  await tap(sp, '#tmMem'); await sp.waitForSelector('#mbOk'); log(await sp.$('#sheetBody .av.fc svg') !== null, 'D: Members shows the face'); await all3(sp, 'D members'); await tap(sp, '#mbOk');
  /* the server cleans what it is sent */
  const bad = Object.assign({}, st.data, { at: Date.now() + 1, me: Object.assign({}, st.data.me, { at: Date.now() + 1, look: { body: '<script>', skin: 999, hairStyle: 'x"onload', acc: 'helmet', top: 'jersey', extra: 'nope', topColor: 2 } }) });
  await api(J.st.token, '/api/me/settings', bad, 'PUT');
  const tm2 = await api(S.st.token, '/api/teams/' + t.id), lk = (tm2.members.find(m => m.name === 'Jeff S') || {}).look || {};
  log(lk.body === undefined && lk.skin === undefined && lk.hairStyle === undefined && lk.extra === undefined && lk.acc === 'helmet' && lk.topColor === 2, 'D: the server drops bad look parts: ' + JSON.stringify(lk));
  const safe = await sp.evaluate(l => CP.avatar.full(l, 80), { body: '<script>', skin: 999, hairStyle: 'x"onload' });
  log(!safe.includes('<script') && !safe.includes('onload') && !safe.includes('NaN') && !safe.includes('undefined'), 'D: the app draws a bad look safely');
  log(J.errs.length === 0 && S.errs.length === 0, 'D: no page errors', J.errs.concat(S.errs).join(' | '));
  /* put Jeff's good look back */
  await api(J.st.token, '/api/me/settings', Object.assign({}, st.data, { at: Date.now() + 2, me: Object.assign({}, st.data.me, { at: Date.now() + 2 }) }), 'PUT');
  D_TEAM = t;
}

/* ===================== E. group ride map ===================== */
console.log('\n=== E. group ride ===');
var D_TEAM;
{
  const ele = () => 230, plan = [{ s: 120, v: 7 }];
  const fixes = makeRide({ seed: 9, plan, ele, noise: 2, t0: T0 + 7 * 3600000 }).fixes;
  const feed = (page, arr) => page.evaluate(a => { a.forEach(f => { window.__t = f.t; window.__cpNow = () => f.t; window.__feed(f); window.CP.ride.tick(); }); }, arr);
  for (const ph of [J, S]) {
    const { page } = ph; await page.evaluate(() => CP.app.go('ride')); await page.waitForTimeout(100);
    await tap(page, '#shPick'); await tap(page, '#shTeam'); await page.waitForSelector('#sheetBody .item[data-v]');
    await tap(page, '#sheetBody .item[data-v="' + D_TEAM.id + '"]'); await tap(page, '#shOk');
  }
  const fj = fixes, fs_ = fixes.map(f => Object.assign({}, f, { lon: f.lon + 0.00003 }));
  for (const [ph, f] of [[J, fj], [S, fs_]]) { await feed(ph.page, [f[0]]); await tap(ph.page, '#rStart'); await feed(ph.page, f.slice(1, 40)); }
  for (const ph of [J, S]) await ph.page.evaluate(() => CP.live.pump(0)); await S.page.waitForTimeout(500);
  await S.page.evaluate(() => { const p = document.querySelector('#rPages'), i = [...document.querySelectorAll('.pg')].findIndex(x => x.querySelector('#rMap')); p.scrollLeft = i * p.clientWidth; }); await S.page.waitForTimeout(300);
  await S.page.evaluate(() => CP.live.pump(0)); await S.page.waitForTimeout(500);
  log(await S.page.$('.cpm.mmate i.fc svg') !== null, "E: Sam's map shows Jeff with his face");
  await all3(S.page, 'E group map with face'); await S.page.screenshot({ path: SHOTS + '/pf-e-map.png' });
  for (const ph of [J, S]) { await tap(ph.page, '#cS'); if (await ph.page.$('#sDel')) { await tap(ph.page, '#sDel'); if (await ph.page.$('#dlYes')) await tap(ph.page, '#dlYes'); } }
  log(J.errs.length === 0 && S.errs.length === 0, 'E: no page errors', J.errs.concat(S.errs).join(' | '));
}

/* ===================== F. desktop ===================== */
console.log('\n=== F. desktop ===');
{
  const D = await phone('desk@example.com', 'Desk', 1280, 800), { page } = D;
  await toSettings(page); await tap(page, '#sProf'); await page.waitForSelector('#pfBack'); await all3(page, 'F desktop profile');
  await tap(page, '#pfLook'); await page.waitForSelector('#avOpts'); await all3(page, 'F desktop look maker'); await page.screenshot({ path: SHOTS + '/pf-f-desk.png' }); await tap(page, '#avOk'); await page.waitForTimeout(100);
  log(!!(await cfg(page)).look, 'F: desktop: the look saves');
  log(D.errs.length === 0, 'F: no page errors', D.errs.join(' | '));
}

await browser.close(); await site.close?.();
console.log('\n' + (checks - fails) + '/' + checks + ' checks passed' + (fails ? ', ' + fails + ' FAILED' : ''));
process.exit(fails ? 1 : 0);
