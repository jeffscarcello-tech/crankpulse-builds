// Help & FAQ: opened from Settings and from the ? in the top bar (the part for that tab opens), search, the buttons that
// go to a screen (each must reach an element that exists), Back, no signal, and the layout at every size and theme.
// Run: node tests/browser/help.test.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { openPhone, signIn, layoutKit } from './rideKit.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(here, '..', '..', '..', 'dist'), SHOTS = process.env.SHOTS || '/tmp/cp-shots'; fs.mkdirSync(SHOTS, { recursive: true });
let fails = 0, checks = 0; const taps = new Set(); const log = (ok, n, extra) => { checks++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok || !extra ? '' : '\n     ' + extra)); };
const { all3 } = layoutKit(log);
const VIEWS = [['375p', 375, 667], ['393p', 393, 852], ['430p', 430, 932], ['375l', 667, 375], ['430l', 932, 430], ['1280', 1280, 800]];
const site = await startSite(); await installBuild(site.DB, DIST);
const browser = await chromium.launch();
const tap = async (page, sel, name) => { await page.tap(sel); taps.add(name || sel); await page.waitForTimeout(150); };
const st = await signIn(site, 'jeff@example.com', '10.15.0.1');
const { ctx, page, errs } = await openPhone(browser, site, st, 393, 852);
await page.goto(site.url + '/', { waitUntil: 'networkidle' }); await page.waitForTimeout(300);
const openSec = () => page.evaluate(() => [...document.querySelectorAll('.hsec[open]')].map(s => s.dataset.s));
const onHelp = () => page.evaluate(() => CP.app.tab() === 'help' && !!document.querySelector('#hpQ'));

console.log('\n=== open it ===');
await tap(page, '.tab[data-v="settings"]', 'Settings tab'); await page.$eval('#sHelp', e => e.scrollIntoView());
log(/Help & FAQ/.test(await page.textContent('#sHelp')), 'Settings has Help & FAQ');
await tap(page, '#sHelp', 'Help & FAQ'); log(await onHelp() && (await openSec()).length === 0, 'Help & FAQ opens with every part closed');
const secs = await page.evaluate(() => CP.help.sections()); const nq = secs.reduce((a, s) => a + s.n, 0);
log(secs.length >= 12 && nq >= 50, 'Help has ' + secs.length + ' parts and ' + nq + ' answers');
log(!(await page.$('#tHelp')), 'no ? button on the help page itself');
await all3(page, 'help closed');
await tap(page, '#hpBack', 'Help Back'); log(await page.evaluate(() => CP.app.tab()) === 'settings', 'Back returns to Settings');
/* the ? on each tab opens its own part */
for (const [tab, want] of [['ride', 'ride'], ['history', 'share'], ['progress', 'progress'], ['teams', 'teams'], ['settings', null]]) {
  await tap(page, '.tab[data-v="' + tab + '"]', tab + ' tab'); await page.waitForTimeout(200);
  log(!!(await page.$('#tHelp')), 'the ' + tab + ' tab has a ? button');
  await tap(page, '#tHelp', '? on ' + tab); const o = await openSec();
  log(await onHelp() && (want ? o.length === 1 && o[0] === want : o.length === 0), '? on ' + tab + ' opens ' + (want || 'help with all parts closed') + ' (' + o.join(',') + ')');
  await tap(page, '#hpBack', 'Help Back'); log(await page.evaluate(() => CP.app.tab()) === tab, 'Back returns to the ' + tab + ' tab');
}
await page.evaluate(() => CP.app.go('routes')); await page.waitForTimeout(300); await tap(page, '#tHelp', '? on routes'); log((await openSec()).join() === 'routes', '? on Routes opens Routes and turn prompts');

console.log('\n=== reading and search ===');
await tap(page, '.hsec[data-s="sensors"] > summary', 'open a part'); log((await openSec()).includes('sensors'), 'tapping a part opens it');
await tap(page, '.hsec[data-s="sensors"] .hq:nth-child(2) > summary', 'open a question'); log(/Bluefy/.test(await page.textContent('.hsec[data-s="sensors"] .hq:nth-child(2) .ha')) && await page.$eval('.hsec[data-s="sensors"] .hq:nth-child(2)', d => d.open), 'a question opens to its answer (Bluefy)');
await all3(page, 'help reading'); await page.screenshot({ path: SHOTS + '/help-reading.png' });
await page.fill('#hpQ', 'crash'); await page.waitForTimeout(200);
const hits = await page.evaluate(() => [...document.querySelectorAll('.hq')].filter(d => !d.hidden).map(d => d.querySelector('summary').textContent));
log(hits.length >= 1 && hits.length < 10 && hits.includes('Crash detection') && await page.evaluate(() => [...document.querySelectorAll('.hq')].filter(d => !d.hidden).every(d => d.open)), 'search "crash" shows only matching answers, opened (' + hits.join(' | ') + ')');
await page.fill('#hpQ', 'ftp ramp'); await page.waitForTimeout(150); log((await page.evaluate(() => [...document.querySelectorAll('.hq')].filter(d => !d.hidden).map(d => d.querySelector('summary').textContent))).includes('FTP tests'), 'two words: "ftp ramp" finds FTP tests');
await page.fill('#hpQ', 'zzqx'); await page.waitForTimeout(150); log(await page.isVisible('#hpNone') && await page.evaluate(() => [...document.querySelectorAll('.hsec')].every(s => s.hidden)), 'no match says so');
await all3(page, 'help no match');
await page.fill('#hpQ', ''); await page.waitForTimeout(150); log(!(await page.isVisible('#hpNone')) && await page.evaluate(() => [...document.querySelectorAll('.hq')].every(d => !d.hidden)), 'clearing the search shows everything again');
await page.fill('#hpQ', 'bluefy'); await page.waitForTimeout(150);
await tap(page, '#hpBack', 'Help Back'); log(await page.evaluate(() => CP.app.tab()) === 'routes', 'Back returns to Routes'); await tap(page, '.tab[data-v="settings"]', 'Settings tab'); await page.$eval('#sHelp', e => e.scrollIntoView()); await tap(page, '#sHelp', 'Help & FAQ'); log(await page.inputValue('#hpQ') === '', 'opening help again starts with an empty search');

console.log('\n=== buttons that go to a screen ===');
const gos = await page.evaluate(() => [...document.querySelectorAll('[data-go]')].map(b => ({ go: b.dataset.go, el: b.dataset.el || '', q: b.closest('.hq').dataset.k })));
log(gos.length >= 15, gos.length + ' answers have a button to the screen they talk about');
for (const g of gos) {
  await page.evaluate(() => { CP.help.state().q = ''; }); await page.evaluate(() => CP.help.open('settings')); await page.waitForTimeout(150);
  await page.evaluate(k => { const d = document.querySelector('.hq[data-k="' + k + '"]'); d.closest('.hsec').open = true; d.open = true; d.scrollIntoView(); }, g.q);
  await tap(page, '.hq[data-k="' + g.q + '"] [data-go]', 'go: ' + g.go + (g.el ? '#' + g.el : '')); await page.waitForTimeout(300);
  const r = await page.evaluate(([go, el]) => ({ tab: CP.app.tab(), el: el ? !!document.getElementById(el) : true, flash: el ? !!document.querySelector('#' + el + '.flash') : true }), [g.go, g.el]);
  log(r.tab === g.go && r.el && r.flash, 'answer ' + g.q + ': goes to ' + g.go + (g.el ? ' and shows ' + g.el : ''), JSON.stringify(r));
}

console.log('\n=== no signal, every size and theme ===');
await ctx.setOffline(true); await page.evaluate(() => CP.help.open('teams')); await page.waitForTimeout(200);
log(await onHelp() && (await openSec()).join() === 'teams' && (await page.textContent('.hsec[data-s="teams"]')).includes('6-letter code'), 'help works with no signal');
await ctx.setOffline(false);
await page.evaluate(() => { document.querySelectorAll('.hsec').forEach(s => s.open = true); document.querySelectorAll('.hq').forEach(q => q.open = true); });
for (const th of ['light', 'dark', 'night']) {
  await page.evaluate(t => { CP.app.st().theme = t; document.documentElement.dataset.theme = t; }, th);
  for (const [n, w, h] of VIEWS) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(80); await all3(page, 'help all open ' + n + ' ' + th); }
  await page.setViewportSize({ width: 393, height: 852 }); await page.screenshot({ path: SHOTS + '/help-' + th + '.png', fullPage: false });
}
/* the top bar still fits with the ? button on the smallest phone, with a long rider name */
await page.evaluate(() => { CP.app.st().theme = 'dark'; document.documentElement.dataset.theme = 'dark'; CP.app.st().user.name = 'Alexandria-Christina'; CP.app.go('ride'); });
for (const [n, w, h] of VIEWS.slice(0, 4)) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(80); await all3(page, 'top bar with ? and a long name ' + n); }
log(!errs.length, 'no page errors', errs.slice(0, 3).join(' | '));
console.log('\n' + (checks - fails) + '/' + checks + ' checks passed; ' + taps.size + ' different buttons tapped');
await browser.close(); await site.close(); process.exit(fails ? 1 : 0);
