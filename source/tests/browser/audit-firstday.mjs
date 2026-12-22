// Audit helper (not a pass/fail test): a new family's first day at phone size.
// Fresh account, parent plus two kids, every main screen measured: how long it scrolls, how many cards and buttons,
// the card headings in order, and what pops up after the first ride. Full-page screenshots go to SHOTS/audit.
// Run: node tests/browser/audit-firstday.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { openPhone, signIn } from './rideKit.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), DIST = path.join(here, '..', '..', '..', 'dist');
const OUT = path.join(process.env.SHOTS || '/tmp/cp-shots', 'audit'); fs.mkdirSync(OUT, { recursive: true });
const site = await startSite(); await installBuild(site.DB, DIST); const browser = await chromium.launch();
const st = await signIn(site, 'newfamily@example.com', '10.15.0.1');
const { page, errs } = await openPhone(browser, site, st, 393, 852, { deviceScaleFactor: 1 });
let taps = 0; const tap = async s => { taps++; await page.tap(s); await page.waitForTimeout(150); };
await page.goto(site.url + '/', { waitUntil: 'networkidle' }); await page.waitForTimeout(300);
const report = [];
async function measure(name) {
  const m = await page.evaluate(() => {
    const sheet = document.querySelector('#sheet').style.display === 'flex';
    const scope = sheet ? document.querySelector('#sheetBody') : document.querySelector('#view') || document.querySelector('#app');
    const vis = e => e.offsetParent !== null;
    const heads = [...scope.querySelectorAll('h2, h3, .ttl, .card > .dim:first-child, .lbl')].filter(vis).map(e => e.textContent.trim().slice(0, 40)).filter(Boolean);
    let scroller = sheet ? document.querySelector('#sheetBody') : null;
    if (!scroller) { scroller = document.scrollingElement; document.querySelectorAll('*').forEach(e => { if (e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > scroller.scrollHeight) scroller = e; }); }
    return { sheet, height: scroller.scrollHeight, screen: scroller.clientHeight || innerHeight, who: CP.riders.name(CP.riders.cur()), cards: scope.querySelectorAll('.card').length,
      buttons: [...scope.querySelectorAll('button, a.btn, .item')].filter(vis).length, heads: [...new Set(heads)].slice(0, 40) };
  });
  m.screens = +(m.height / m.screen).toFixed(1);
  report.push(Object.assign({ name, taps }, m));
  await page.screenshot({ path: path.join(OUT, name.replace(/\W+/g, '-') + '.png'), fullPage: !m.sheet });
  console.log('\n## ' + name + '  (' + m.screens + ' screens tall, rider '+m.who+', ' + m.cards + ' cards, ' + m.buttons + ' things to tap, taps so far ' + taps + ')\n   ' + m.heads.join(' | '));
}
const go = async v => { taps++; await page.evaluate(v => CP.app.go(v), v); await page.waitForTimeout(300); };

await measure('1 first open: Ride tab');
await tap('#rChip'); await measure('2 who is riding');
await tap('#rdAdd'); await page.fill('#raName', 'Sam'); await tap('#raOk'); await page.waitForTimeout(200);
const after = await page.evaluate(() => ({ sheet: document.querySelector('#sheet').style.display === 'flex', body: (document.querySelector('#sheetBody') || {}).textContent }));
console.log('\nafter adding Sam:', after.sheet ? 'a sheet: ' + after.body.slice(0, 160) : 'no sheet'); await measure('3 after adding a kid');
await page.evaluate(() => CP.app.closeSheet());
await page.evaluate(() => CP.riders.add('Mia', {})).catch(() => {});
await go('settings'); await measure('4 Settings');
const rows = await page.evaluate(() => [...document.querySelectorAll('#view .item, #app .item')].filter(e => e.offsetParent).map(e => e.textContent.trim().replace(/\s+/g, ' ').slice(0, 50)));
console.log('   Settings rows (' + rows.length + '):\n   - ' + rows.join('\n   - '));
await go('teams'); await measure('5 Teams (none yet)');
await go('history'); await measure('6 History (empty)');
await go('progress'); await measure('7 Progress (empty)');
await go('ride');
/* first ride as the parent: GPS, Start, 10 minutes, Stop, Save */
await page.evaluate(() => { const t = Date.now(); window.__cpNow = () => t; window.__feed({ t, lat: 49.9, lon: -97.2, alt: 240, acc: 5, spd: 0 }); });
await measure('8 Ride tab with GPS ready');
await tap('#rStart'); await page.waitForTimeout(300);
const pre = await page.evaluate(() => document.querySelector('#sheet').style.display === 'flex' ? document.querySelector('#sheetBody').textContent.slice(0, 120) : null);
if (pre) { console.log('\nbefore start, a sheet: ' + pre); await measure('8b sheet before start'); const go2 = await page.$('#pcSkip') || await page.$('#nsWait'); if (go2) await go2.tap(); }
await page.evaluate(() => { const t0 = Date.now(); for (let i = 1; i <= 600; i++) { const t = t0 + i * 1000; window.__cpNow = () => t; window.__feed({ t, lat: 49.9, lon: -97.2 + i * 6 / 71700, alt: 240, acc: 5, spd: 6 }); if (i % 5 === 0) CP.ride.tick(); } });
await measure('9 riding');
await tap('#cS'); await page.waitForTimeout(200); await measure('10 stop sheet');
const save = await page.$('#sSave'); if (save) await tap('#sSave'); await page.waitForTimeout(500);
const pops = [];
for (let i = 0; i < 6; i++) {
  const s = await page.evaluate(() => document.querySelector('#sheet').style.display === 'flex' ? document.querySelector('#sheetBody').innerText.slice(0, 200).replace(/\s+/g, ' ') : null);
  if (!s) break; pops.push(s); await measure('11 after save, pop-up ' + (i + 1));
  const b = await page.$('#sheetBody .btn.pri') || await page.$('#shX'); if (!b) break; taps++; await b.tap(); await page.waitForTimeout(400);
}
console.log('\npop-ups after the first ride (' + pops.length + '):\n - ' + pops.join('\n - '));
await measure('12 after the first ride');
await go('history'); await measure('13 History with one ride');
await go('progress'); await measure('14 Progress after one ride');
await page.evaluate(() => CP.profile.open(CP.riders.cur(), 'settings')).catch(() => {}); await page.waitForTimeout(300); await measure('15 Profile');
console.log('\npage errors:', errs.length ? errs : 'none');
fs.writeFileSync(path.join(OUT, 'firstday.json'), JSON.stringify(report, null, 1));
await browser.close(); await site.close();
