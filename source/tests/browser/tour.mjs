// Step 9 every-screen tour: each screen and pop-up at 375, 393 and 430 px wide in portrait and landscape and at 1280 px,
// in the light, dark and night themes, once without and once with an iPhone notch (safe areas). Layout rules checked on each:
// nothing off screen, buttons in a row equal and aligned, labels centred, top bar and tabs clear of the notch.
// Screenshots go to SHOTS/tour (one per screen per theme at 393 px, plus every size in dark) and a contact sheet is made.
// Run: node tests/browser/tour.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { openPhone, signIn, layoutKit, INIT } from './rideKit.mjs';
import { SCENES } from '../gen.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(here, '..', '..', '..', 'dist'), SHOTS = path.join(process.env.SHOTS || '/tmp/cp-shots', 'tour'); fs.rmSync(SHOTS, { recursive: true, force: true }); fs.mkdirSync(SHOTS, { recursive: true });
let fails = 0, checks = 0; const failed = []; const log = (ok, n, extra) => { checks++; if (!ok) { fails++; failed.push(n); console.log('FAIL ' + n + (extra ? '\n     ' + extra : '')); } };
const { all3 } = layoutKit(log);
const VIEWS = [['375p', 375, 667], ['393p', 393, 852], ['430p', 430, 932], ['375l', 667, 375], ['393l', 852, 393], ['430l', 932, 430], ['1280', 1280, 800]];
const THEMES = ['light', 'dark', 'night'];
const site = await startSite(); await installBuild(site.DB, DIST);
const browser = await chromium.launch();
const shots = [];
const setTheme = (page, t) => page.evaluate(t => { CP.app.st().theme = t; CP.app.save(); document.documentElement.dataset.theme = t; }, t);
const notch = (page, on, land) => page.evaluate(([on, land]) => { const s = document.documentElement.style; const v = on ? (land ? ['0px', '21px', '59px', '59px'] : ['59px', '34px', '0px', '0px']) : ['0px', '0px', '0px', '0px'];['--sat', '--sab', '--sal', '--sar'].forEach((k, i) => s.setProperty(k, v[i])); }, [on, land]);
/* with the notch on, the top bar, tabs and any open sheet must keep their content out of the notch and the home bar */
async function safe(page, label, land) {
  const bad = await page.evaluate(land => {
    const out = [], vw = innerWidth, vh = innerHeight, sheet = document.querySelector('#sheet').style.display === 'flex';
    const top = document.querySelector('.top'); if (top && !sheet) { const k = [...top.children].filter(c => c.offsetParent); k.forEach(c => { const b = c.getBoundingClientRect(); if (!land && b.top < 59) out.push('top bar under the notch: ' + c.className); if (land && (b.left < 59 || b.right > vw - 59)) out.push('top bar under the side notch'); }); }
    const tabs = document.querySelector('.tabs'); if (tabs && !sheet) [...tabs.children].forEach(c => { const b = c.getBoundingClientRect(); if (b.bottom > vh - (land ? 21 : 34)) out.push('tab under the home bar: ' + c.textContent); if (land && (b.left < 59 || b.right > vw - 59)) out.push('tab under the side notch'); });
    if (sheet) { const body = document.querySelector('#sheetBody'), last = [...body.querySelectorAll('button,input')].filter(c => c.offsetParent).pop(); if (last) { const box = document.querySelector('#sheetBody'); if (box.scrollHeight <= box.clientHeight + 1) { const b = last.getBoundingClientRect(); if (b.bottom > vh - (land ? 21 : 34)) out.push('sheet button under the home bar'); } } }
    const rs = document.querySelector('.rs'); if (rs) [...rs.querySelectorAll('button')].filter(c => c.offsetParent).forEach(c => { const b = c.getBoundingClientRect(); if (b.bottom > vh - (land ? 21 : 34) || (!land && b.top < 59)) out.push('ride button in the notch or home bar: ' + c.id); });
    return out.slice(0, 4);
  }, land);
  log(!bad.length, label + ': clear of the notch and home bar', bad.join(' | '));
}
let n = 0;
async function check(page, name) {
  n++; const tag = String(n).padStart(2, '0') + '-' + name.replace(/\W+/g, '-').toLowerCase(); let c0 = checks;
  for (const th of THEMES) {
    await setTheme(page, th);
    for (const [vn, w, h] of VIEWS) {
      if (th !== 'dark' && vn !== '393p' && vn !== '393l') continue;           // every size in dark; the two 393 sizes in light and night
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(160);   // the ride screen re-fits its numbers 80 ms after a turn
      const land = w > h && w < 1000;
      await all3(page, name + ' ' + vn + ' ' + th);
      if (w < 1000) { await notch(page, true, land); await page.waitForTimeout(20); await all3(page, name + ' ' + vn + ' ' + th + ' notch'); await safe(page, name + ' ' + vn + ' ' + th, land); await notch(page, false); }
      if ((vn === '393p') || (th === 'dark')) { const f = SHOTS + '/' + tag + '-' + vn + '-' + th + '.png'; await page.screenshot({ path: f }); if (vn === '393p') shots.push({ f, name, th }); }
    }
  }
  await page.setViewportSize({ width: 393, height: 852 }); await setTheme(page, 'dark');
  console.log((checks - c0 === 0 ? '' : '') + 'screen ' + tag + ': ' + (checks - c0) + ' checks');
}
const closeSheet = page => page.evaluate(() => CP.app.closeSheet());
const go = async (page, v) => { await page.evaluate(v => CP.app.go(v), v); await page.waitForLoadState('networkidle'); await page.waitForTimeout(250); };
const tap = async (page, sel) => { await page.tap(sel); await page.waitForTimeout(250); };

/* ---------- the sign-in screen (a new phone) ---------- */
{
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true }); await ctx.addInitScript(INIT);
  const page = await ctx.newPage(); await page.goto(site.url + '/', { waitUntil: 'networkidle' });
  await check(page, 'Sign in'); await ctx.close();
}
/* ---------- a signed-in phone with some rides ---------- */
const st = await signIn(site, 'jeff@example.com', '10.12.0.1');
await fetch(site.url + '/api/me/profile', { method: 'POST', headers: { Authorization: 'Bearer ' + st.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Jeff' }) }); st.user.name = 'Jeff';
const { ctx, page, errs } = await openPhone(browser, site, st, 393, 852, { deviceScaleFactor: 1 });
await page.goto(site.url + '/', { waitUntil: 'networkidle' }); await page.waitForTimeout(300);
await check(page, 'Ride (before a ride)');
await tap(page, '#rChip'); await check(page, 'Who is riding'); await closeSheet(page);
/* the ride screen while riding */
const fx = SCENES.road().fixes.slice(0, 400), base = Date.now() - 3 * 3600000, t0 = fx[0].t, at = f => Object.assign({}, f, { t: base + (f.t - t0) });
await page.evaluate(f => { window.__cpNow = () => f.t; window.__feed(f); }, at(fx[0])); await tap(page, '#rStart');
await page.evaluate(arr => { arr.forEach(f => { window.__cpNow = () => f.t; window.__feed(f); window.CP.ride.tick(); }); }, fx.slice(1).map(at));
await check(page, 'Riding');
if (await page.$('#rMore')) { await tap(page, '#rMore'); await check(page, 'Riding: more'); await closeSheet(page); }
await page.evaluate(() => CP.safety.countdown && CP.safety.countdown()); await page.waitForTimeout(300); await check(page, 'Riding: crash countdown'); await tap(page, '#crOk');   // I'm OK
await tap(page, '#cS'); await check(page, 'Stop ride'); await page.fill('#rdName', 'A long ride name that goes on and on along the river'); await tap(page, '#sSave'); await page.waitForSelector('#hBack'); await page.waitForTimeout(400);
for (const s of ['#ntOk', '#ofNo']) if (await page.isVisible(s).catch(() => false)) { if (s === '#ntOk') await check(page, 'New trophy'); await tap(page, s); }
await page.evaluate(() => { window.__cpNow = () => Date.now(); });
await check(page, 'Ride details');
await tap(page, '#hSeg'); await page.waitForTimeout(300); await check(page, 'Make a segment'); await closeSheet(page);
await go(page, 'history'); await page.evaluate(() => { CP.history.open(null); CP.app.render(); }); await page.waitForTimeout(300); await check(page, 'History');
await go(page, 'progress'); await check(page, 'Progress');
if (await page.$('#wgSet')) { await tap(page, '#wgSet'); await check(page, 'Weekly goal'); await closeSheet(page); }
if (await page.$('#bgSet')) { await tap(page, '#bgSet'); await check(page, 'Big goal'); await closeSheet(page); }
await go(page, 'teams'); await check(page, 'Teams (none yet)');
await tap(page, '#tmNew'); await check(page, 'New team'); await page.fill('#tnName', 'The Family'); await tap(page, '#tnOk'); await page.waitForSelector('#tsCode'); await check(page, 'Team invite'); await closeSheet(page);
for (const [t, nm] of [['feed', 'Team feed'], ['board', 'Team board'], ['chal', 'Team challenges'], ['segs', 'Team segments']]) { await tap(page, '#tmSeg [data-tt="' + t + '"]'); await page.waitForLoadState('networkidle'); await check(page, nm); }
await tap(page, '#tmSeg [data-tt="chal"]'); if (await page.$('#chNew')) { await tap(page, '#chNew'); await check(page, 'New challenge'); await closeSheet(page); }
if (await page.$('#tmMem')) { await tap(page, '#tmMem'); await check(page, 'Team members'); await closeSheet(page); }
await go(page, 'routes'); await check(page, 'Routes');
if (await page.$('#rtRound')) { await tap(page, '#rtRound'); await check(page, 'Round trip'); await closeSheet(page); }
await go(page, 'settings'); await check(page, 'Settings');
for (const g of await page.$$eval('[data-sgo]', L => L.map(b => b.dataset.sgo))) { await page.tap('[data-sgo="' + g + '"]'); await check(page, 'Settings: ' + g); await page.tap('[data-sg="' + g + '"] [data-sgb]'); }
await page.evaluate(() => CP.profile.open(CP.riders.cur(), 'settings')); await page.waitForTimeout(250); await check(page, 'Profile');
await tap(page, '#pfLook'); await check(page, 'Look maker'); await closeSheet(page);
for (const [id, nm] of [['#pfCare', 'Bike care'], ['#pfTyre', 'Tyre pressure']]) { await page.$eval(id, e => e.scrollIntoView()); await tap(page, id); await page.waitForTimeout(200); await check(page, nm); await closeSheet(page); }
await go(page, 'settings');
await page.evaluate(() => CP.help.open('settings')); await page.waitForTimeout(250); await check(page, 'Help & FAQ');
await page.evaluate(() => { CP.help.open('ride'); }); await page.waitForTimeout(250); await page.evaluate(() => document.querySelectorAll('.hsec[open] .hq').forEach(q => q.open = true)); await check(page, 'Help & FAQ, Riding open');
await go(page, 'settings');
for (const [id, nm] of [['#sName', 'Your name'], ['#trFtp', 'FTP'], ['#trMax', 'Max heart rate'], ['#trZn', 'Zones'], ['#trAl', 'Ride alerts'], ['#rsTK', 'Spoken updates'], ['#rsBS', 'Battery saver'], ['#rsHH', 'Head home alert'], ['#sfIce', 'Emergency contacts'], ['#sfFam', 'Family alerts'], ['#sRs', 'Restore'], ['#sRep', 'Report a problem']]) {
  if (!(await page.$(id))) { log(false, 'Settings has ' + nm + ' (' + id + ')'); continue; }
  await page.$eval(id, e => e.scrollIntoView()); await tap(page, id); await check(page, nm); await closeSheet(page);
}
await page.evaluate(() => CP.live.shareSheet && CP.live.shareSheet()); await page.waitForTimeout(300); await check(page, 'LiveTrack share');
await closeSheet(page);
log(await page.evaluate(() => getComputedStyle(document.querySelector('#toast')).pointerEvents) === 'none', 'a message on screen never blocks a tap on the button under it');
log(!errs.length, 'no page errors on the tour', errs.slice(0, 3).join(' | '));
/* contact sheet: every screen at 393 px, light | dark | night side by side */
const names = [...new Set(shots.map(s => s.name))];
const html = '<html><body style="margin:0;background:#888;font:14px sans-serif"><table cellspacing=6>' + names.map(nm => '<tr><td style="width:120px;color:#fff;font-weight:700">' + nm + '</td>' + THEMES.map(th => { const s = shots.find(x => x.name === nm && x.th === th); return '<td><img src="file://' + s.f + '" style="width:196px"></td>'; }).join('') + '</tr>').join('') + '</table></body></html>';
fs.writeFileSync(SHOTS + '/contact.html', html);
const cp = await browser.newPage({ viewport: { width: 760, height: 600 } }); await cp.goto('file://' + SHOTS + '/contact.html'); await cp.waitForTimeout(500);
const half = Math.ceil(names.length / 2); const rowH = await cp.evaluate(() => document.querySelector('tr').getBoundingClientRect().height + 6);
await cp.screenshot({ path: SHOTS + '/contact-1.png', clip: { x: 0, y: 0, width: 760, height: Math.round(rowH * half) } });
await cp.setViewportSize({ width: 760, height: Math.round(rowH * names.length) + 20 }); await cp.screenshot({ path: SHOTS + '/contact-2.png', clip: { x: 0, y: Math.round(rowH * half), width: 760, height: Math.round(rowH * (names.length - half)) } });
console.log('\n' + n + ' screens; ' + (checks - fails) + '/' + checks + ' checks passed' + (fails ? '\nfailed: ' + failed.slice(0, 40).join('\n        ') : ''));
await browser.close(); await site.close(); process.exit(fails ? 1 : 0);
