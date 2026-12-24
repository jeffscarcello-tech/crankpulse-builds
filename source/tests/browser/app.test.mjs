// Browser test: real app + real loader/updater code, iPhone SE/standard/Pro Max (portrait+landscape) and desktop.
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
import { openParts } from './rideKit.mjs';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(here, '..', '..', '..', 'dist'), DIST2 = process.env.DIST2 || '/tmp/cp-dist2', SHOTS = process.env.SHOTS || '/tmp/cp-shots';
fs.mkdirSync(SHOTS, { recursive: true });
const VER = JSON.parse(fs.readFileSync(path.join(here, '..', '..', 'version.json'), 'utf8')), BUILD = VER.build;
let fails = 0, checks = 0; const log = (ok, n, extra) => { checks++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok || !extra ? '' : '\n     ' + extra)); };
const site = await startSite(); await installBuild(site.DB, DIST);
const browser = await chromium.launch();
const VIEWS = [['se-portrait', 375, 667], ['std-portrait', 393, 852], ['max-portrait', 430, 932], ['se-landscape', 667, 375], ['std-landscape', 852, 393], ['max-landscape', 932, 430], ['desktop', 1280, 800]];

async function layout(page, label) {   // nothing off screen, nothing clipped
  const r = await page.evaluate(() => {
    const vw = innerWidth, bad = [];
    document.querySelectorAll('body *').forEach(e => { const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return; const b = e.getBoundingClientRect(); if (!b.width || !b.height) return;
      if (e.closest('#toast') && getComputedStyle(document.querySelector('#toast')).display === 'none') return;
      if (b.right > vw + 1 || b.left < -1) bad.push('off-screen: ' + e.tagName + '.' + e.className + ' "' + (e.textContent || '').slice(0, 24) + '" ' + Math.round(b.left) + '..' + Math.round(b.right));
      if ((e.tagName === 'BUTTON' || e.classList.contains('r') || e.classList.contains('big')) && e.scrollWidth > e.clientWidth + 1 && cs.overflow !== 'visible' && cs.textOverflow !== 'ellipsis' && !e.classList.contains('big')) bad.push('clipped: ' + e.tagName + ' "' + (e.textContent || '').slice(0, 24) + '"'); });
    if (document.scrollingElement.scrollWidth > vw + 1) bad.push('page scrolls sideways ' + document.scrollingElement.scrollWidth + ' > ' + vw);
    return bad.slice(0, 6); });
  log(r.length === 0, label + ': layout fits', r.join(' | '));
}
async function rowsEqual(page, label) {
  const r = await page.evaluate(() => [...document.querySelectorAll('.row')].filter(x => x.offsetParent).map(row => { const b = [...row.children].map(c => c.getBoundingClientRect()); return { w: b.map(x => Math.round(x.width)), h: b.map(x => Math.round(x.height)), top: b.map(x => Math.round(x.top)) }; }));
  const bad = r.filter(x => new Set(x.w).size > 1 || new Set(x.h).size > 1 || new Set(x.top).size > 1);
  log(bad.length === 0, label + ': row buttons equal size and aligned (' + r.length + ' rows)', JSON.stringify(bad)); }
async function centered(page, label) {   // label text is centred inside every .btn
  const r = await page.evaluate(() => [...document.querySelectorAll('.btn')].filter(b => b.offsetParent).map(b => { const rg = document.createRange(); rg.selectNodeContents(b); const t = rg.getBoundingClientRect(), bb = b.getBoundingClientRect(); return Math.abs((t.left + t.right) / 2 - (bb.left + bb.right) / 2); }));
  log(r.every(d => d < 3), label + ': button labels centred (' + r.length + ' buttons)', r.join(',')); }

let ipn = 10;
for (const [name, w, h] of VIEWS) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: w < 900, hasTouch: true, acceptDownloads: true, extraHTTPHeaders: { 'x-test-ip': '10.0.0.' + (ipn++) } });
  const page = await ctx.newPage(); openParts(page); const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await page.goto(site.url + '/', { waitUntil: 'networkidle' });
  const L = name;
  /* a new person: the first-time welcome, both cards */
  await layout(page, L + ' welcome 1'); await centered(page, L + ' welcome 1'); await page.tap('#wcHere'); await layout(page, L + ' welcome 2'); await centered(page, L + ' welcome 2'); await page.tap('#wcGo');
  await layout(page, L + ' sign-in'); await rowsEqual(page, L + ' sign-in'); await centered(page, L + ' sign-in');
  await page.screenshot({ path: `${SHOTS}/${L}-1-signin.png` });
  await page.fill('#siEmail', 'Test.' + name + '@example.com'); await page.tap('#siGo');
  await page.waitForSelector('#siCode'); const txt = await page.textContent('#siBox'); const code = (/code is (\d{6})/.exec(txt) || [])[1];
  log(!!code, L + ' got the test-site code on screen');
  await layout(page, L + ' code step'); await page.screenshot({ path: `${SHOTS}/${L}-2-code.png` });
  await page.fill('#siCode', code === '000000' ? '111111' : '000000'); await page.waitForFunction(() => /not right/.test(document.querySelector('#siErr').textContent));
  log(/4 tries left/.test(await page.textContent('#siErr')), L + ' wrong code is refused with tries left');
  await page.fill('#siCode', code); await page.waitForSelector('.tabs');
  log((await page.textContent('.top h1')) === 'CrankPulse', L + ' signed in, home shows');
  await layout(page, L + ' home'); await page.screenshot({ path: `${SHOTS}/${L}-3-home.png` });
  await page.tap('.tab[data-v=settings]'); await layout(page, L + ' settings'); await page.screenshot({ path: `${SHOTS}/${L}-4-settings.png`, fullPage: false });
  log((await page.textContent('#verLine')).includes(BUILD), L + ' version is shown in Settings');
  /* tap every control */
  await page.tap('#sName'); await page.fill('#nmIn', 'Jeff the very long named rider Scarcello'); await layout(page, L + ' name sheet'); await rowsEqual(page, L + ' name sheet'); await centered(page, L + ' name sheet'); await page.screenshot({ path: `${SHOTS}/${L}-5-namesheet.png` });
  await page.tap('#nmNo'); await page.tap('#sName'); await page.fill('#nmIn', 'Jeff the very long named rider Scarcello'); await page.tap('#nmOk'); await page.waitForFunction(() => document.querySelector('#sheet').style.display === 'none');
  log((await page.textContent('#sName .r')).length > 0 && await page.evaluate(() => document.querySelector('#sName .r').scrollWidth <= document.querySelector('#sName .r').clientWidth + 1 || getComputedStyle(document.querySelector('#sName .r')).textOverflow === 'ellipsis'), L + ' long name is saved and fits (ellipsis)');
  for (const t of ['light', 'dark', 'night', 'auto']) { await page.tap(`#themeSeg [data-t=${t}]`); if (t !== 'auto') { await layout(page, L + ' theme ' + t); if (w === 393 || w === 1280) await page.screenshot({ path: `${SHOTS}/${L}-6-${t}.png` }); } const th = await page.evaluate(() => document.documentElement.dataset.theme); log(t === 'auto' ? ['dark', 'light'].includes(th) : th === t, L + ' theme ' + t + ' applies (' + th + ')'); }
  await page.tap('#sUpd'); await page.waitForFunction(() => /latest version/.test(document.querySelector('#updSmall').textContent)); log(true, L + ' Check for updates says latest');
  await page.tap('#sRep'); await page.fill('#rpA', 'It froze\non the map'); await page.fill('#rpB', 'Not freeze'); await layout(page, L + ' report sheet'); await rowsEqual(page, L + ' report sheet'); await centered(page, L + ' report sheet'); await page.screenshot({ path: `${SHOTS}/${L}-7-report.png` });
  const url = await page.evaluate(() => __CP.reportUrl('It froze\non the map', 'Not freeze')); const body = decodeURIComponent(url.split('body=')[1]);
  log(url.startsWith('mailto:support@shotpulse.app?subject=CrankPulse%20problem%20(' + BUILD + ')') && body.includes('1) What happened: It froze / on the map') && body.includes('\r\n') && body.includes('Build: ' + VER.label + ' (' + BUILD + ')') && !/jeff|@example/i.test(body), L + ' report email: address, subject, lines, details, no personal data');
  await page.tap('#rpNo'); await page.tap('#sRep'); await page.tap('#rpGo'); await page.waitForFunction(() => document.querySelector('#sheet').style.display === 'none'); log(true, L + ' Open email closes the box');
  await page.tap('#sBk'); await page.waitForFunction(() => /Last backup/.test(document.querySelector('#bkSmall').textContent)); log(true, L + ' cloud backup done');
  await page.tap('#sRs'); await page.waitForSelector('#rsNo'); await rowsEqual(page, L + ' restore sheet'); await page.tap('#rsNo'); await page.tap('#sRs'); await page.tap('#rsOk'); await page.waitForFunction(() => /Restored/.test(document.querySelector('#toast').textContent)); log(await page.evaluate(() => !!__CP.st().token), L + ' restore keeps you signed in');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.tap('#sFile')]); const fj = JSON.parse(fs.readFileSync(await dl.path(), 'utf8')); log(fj.app === 'crankpulse' && !('token' in fj.state), L + ' backup file saved, has no sign-in token');
  await page.waitForFunction(() => /MB/.test(document.querySelector('#stUsed').textContent)); log(true, L + ' storage line shows');
  await page.evaluate(() => scrollTo(0, 0)); log(await page.evaluate(() => { const b = document.querySelector('#sOut').getBoundingClientRect(), t = document.querySelector('.tabs, nav').getBoundingClientRect(); return b.top >= 0 && (b.bottom <= t.top || t.top < 100); }), L + ' Sign out is in view without scrolling'); await page.tap('#sOut'); await page.waitForSelector('#soNo'); await rowsEqual(page, L + ' sign out sheet'); await page.tap('#soNo'); log(await page.evaluate(() => !!__CP.st().token), L + ' Cancel keeps you signed in'); await page.tap('#sOut'); await page.tap('#soYes'); await page.waitForSelector('#siEmail'); log(true, L + ' sign out returns to sign-in');
  log(errs.length === 0, L + ' no page errors', errs.join(' | '));
  await ctx.close();
}

/* ---- update flow, one tab, desktop size ---- */
{
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, extraHTTPHeaders: { 'x-test-ip': '10.1.1.1' } }); const page = await ctx.newPage(); openParts(page); const errs = []; page.on('pageerror', e => errs.push(String(e)));
  await page.goto(site.url + '/', { waitUntil: 'networkidle' }); await page.tap('#wcHere'); await page.tap('#wcGo'); await page.fill('#siEmail', 'upd@example.com'); await page.tap('#siGo'); await page.waitForSelector('#siCode');
  const code = (/code is (\d{6})/.exec(await page.textContent('#siBox')) || [])[1]; await page.fill('#siCode', code); await page.waitForSelector('.tabs');
  await page.waitForFunction(() => navigator.serviceWorker.controller || true); await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForTimeout(500);
  log(await page.evaluate(b => caches.keys().then(k => k.includes('crankpulse-' + b)), BUILD), 'update: service worker cache named for this build');
  /* offline: reload still opens */
  await ctx.setOffline(true); await page.reload(); await page.waitForSelector('.tabs', { timeout: 8000 }).then(() => log(true, 'offline: app opens with no signal'), () => log(false, 'offline: app opens with no signal'));
  await page.tap('.tab[data-v=settings]'); await page.tap('#sUpd'); await page.waitForTimeout(300); log(/needs a connection/.test(await page.textContent('#updSmall')), 'update: no signal -> "needs a connection"');
  await ctx.setOffline(false);
  /* server error */
  await page.route('**/api/health*', r => r.fulfill({ status: 500, body: 'x' })); await page.tap('#sUpd'); await page.waitForFunction(() => /Could not check/.test(document.querySelector('#updSmall').textContent)); log(true, 'update: server error -> "Could not check right now"'); await page.unroute('**/api/health*');
  /* new build goes live on the server (the loader keeps a 15 s copy, so wait for it) */
  await installBuild(site.DB, DIST2); await page.waitForTimeout(16000);
  await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); __CP.quietUpdateCheck(); });
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#banner')).display === 'flex', null, { timeout: 15000 }).then(() => log(true, 'update: banner appears on its own'), () => log(false, 'update: banner appears on its own'));
  log(/cp-test-b/.test(await page.textContent('#bannerTx')), 'update: banner names the new build');
  await page.screenshot({ path: `${SHOTS}/update-banner.png` });
  await layout(page, 'update banner');
  await page.tap('#bannerGo'); await page.waitForFunction(() => __CP.APP.build === 'cp-test-b', null, { timeout: 15000 }).then(() => log(true, 'update: Update now loads the new build'), () => log(false, 'update: Update now loads the new build'));
  await page.waitForFunction(() => /Updated to cp-test-b/.test(document.querySelector('#toast').textContent), null, { timeout: 5000 }).then(() => log(true, 'update: "Updated to cp-test-b" shown'), () => log(false, 'update: "Updated to" shown'));
  await page.waitForFunction(() => caches.keys().then(k => k.length === 1 && k[0] === 'crankpulse-cp-test-b').then(ok => { window.__ck = ok; return ok; }) , null, { timeout: 12000, polling: 500 }).then(() => log(true, 'update: new service worker took over; only the new cache is left'), async () => log(false, 'update: only the new cache is left', JSON.stringify(await page.evaluate(() => caches.keys()))));
  await page.tap('.tab[data-v=settings]'); log((await page.textContent('#verLine')).includes('cp-test-b'), 'update: Settings shows the new version');
  await page.waitForTimeout(3000); await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); }); await page.waitForTimeout(500);
  log(await page.evaluate(() => getComputedStyle(document.querySelector('#banner')).display) === 'none', 'update: no second banner for the same build');
  log(errs.length === 0, 'update: no page errors', errs.join(' | ')); await ctx.close();
}
await browser.close(); await site.close();
console.log(`\n${checks - fails}/${checks} checks passed`); process.exit(fails ? 1 : 0);
