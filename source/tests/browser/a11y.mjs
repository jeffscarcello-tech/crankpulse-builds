// Step 9 iPhone review helper: on the main screens, list tap targets smaller than 44 x 44 points, buttons with no name
// for VoiceOver, and text whose contrast is under 4.5:1, in light, dark and night. Prints a report; exits 1 on any problem.
// Run: node tests/browser/a11y.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { openPhone, signIn } from './rideKit.mjs';
import { SCENES } from '../gen.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), DIST = path.join(here, '..', '..', '..', 'dist');
const site = await startSite(); await installBuild(site.DB, DIST); const browser = await chromium.launch();
const st = await signIn(site, 'jeff@example.com', '10.14.0.1');
const { page } = await openPhone(browser, site, st, 393, 852, { deviceScaleFactor: 1 });
await page.goto(site.url + '/', { waitUntil: 'networkidle' }); await page.waitForTimeout(300);
const found = {};
async function audit(name) {
  for (const th of ['light', 'dark', 'night']) {
    await page.evaluate(t => { CP.app.st().theme = t; document.documentElement.dataset.theme = t; }, th); await page.waitForTimeout(60);
    const r = await page.evaluate(() => {
      const out = [], lum = c => { const m = c.match(/[\d.]+/g).map(Number); const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return [0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]), m[3] == null ? 1 : m[3]]; };
      const bgOf = e => { for (let x = e; x; x = x.parentElement) { const c = getComputedStyle(x).backgroundColor; const m = c.match(/[\d.]+/g); if (m && (m.length < 4 || +m[3] > 0.5)) return c; } return getComputedStyle(document.body).backgroundColor; };
      const sheet = document.querySelector('#sheet').style.display === 'flex';
      const scope = sheet ? document.querySelector('#sheet') : document.querySelector('#app');
      scope.querySelectorAll('button, a, input, [role=button]').forEach(e => {
        if (!e.offsetParent || e.closest('.leaflet-control-attribution')) return; const b = e.getBoundingClientRect();
        const label = (e.getAttribute('aria-label') || e.textContent || e.title || e.placeholder || (e.labels && e.labels[0] && e.labels[0].textContent) || '').trim();
        if (!label && e.tagName !== 'INPUT') out.push('no name: ' + e.tagName + '#' + e.id + '.' + e.className);
        const hit = (x, y) => { const h = document.elementFromPoint(x, y); return h === e || e.contains(h); };
        const hb = e.closest('.dots') ? { w: b.width, h: [...Array(80)].map((_, i) => b.top - 30 + i).filter(y => hit(b.left + b.width / 2, y)).length } : { w: b.width, h: b.height };   // page dots: a taller tap area drawn by ::before
        if ((hb.w < 44 || hb.h < 44) && !e.closest('.leaflet-container .leaflet-control-zoom') && e.type !== 'range') out.push('small: "' + label.slice(0, 18) + '" ' + Math.round(hb.w) + 'x' + Math.round(hb.h) + ' #' + e.id);
      });
      const tw = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT); let n;
      while ((n = tw.nextNode())) { const e = n.parentElement; if (!n.textContent.trim() || !e.offsetParent || e.closest('.leaflet-container')) continue; const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || +cs.opacity < 0.9) continue;
        const [lf] = lum(cs.color), [lb] = lum(bgOf(e)), cr = (Math.max(lf, lb) + 0.05) / (Math.min(lf, lb) + 0.05), big = parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.6 && +cs.fontWeight >= 700);
        if (cr < (big ? 3 : 4.5)) out.push('contrast ' + cr.toFixed(2) + ': "' + n.textContent.trim().slice(0, 24) + '" ' + cs.fontSize); }
      return [...new Set(out)];
    });
    r.forEach(x => { (found[x] = found[x] || new Set()).add(name + '/' + th); });
  }
  await page.evaluate(() => { CP.app.st().theme = 'dark'; document.documentElement.dataset.theme = 'dark'; });
}
const go = async v => { await page.evaluate(v => CP.app.go(v), v); await page.waitForLoadState('networkidle'); await page.waitForTimeout(250); };
await audit('ride'); await go('history'); await audit('history'); await go('progress'); await audit('progress'); await go('teams'); await audit('teams'); await go('routes'); await audit('routes'); await go('settings'); await audit('settings'); await page.evaluate(() => CP.profile.open(CP.riders.cur(), 'settings')); await page.waitForTimeout(250); await audit('profile'); await page.tap('#pfLook'); await page.waitForTimeout(150); await audit('look maker'); await page.evaluate(() => CP.app.closeSheet()); for (const [id, nm] of [['#pfCare', 'bike care'], ['#pfTyre', 'tyre pressure']]) { await page.tap(id); await page.waitForTimeout(200); await audit(nm); await page.evaluate(() => CP.app.closeSheet()); } await go('settings'); await page.evaluate(() => { CP.help.open('ride'); }); await page.waitForTimeout(250); await page.evaluate(() => document.querySelectorAll('.hq').forEach(q => q.open = true)); await audit('help'); await go('settings');
await page.tap('#trFtp'); await audit('FTP sheet'); await page.evaluate(() => CP.app.closeSheet()); for (const [id, nm] of [['#rsTK', 'spoken updates'], ['#rsHH', 'head home'], ['#sfArea', 'riding area'], ['#sfOff', 'maps for no signal'], ['#snGear', 'gears'], ['#rsPC', 'before-ride check']]) { await page.tap(id); await page.waitForTimeout(150); await audit(nm); await page.evaluate(() => CP.app.closeSheet()); }
/* v0.11: the weather sheet and a route page with what the way is like and stops (data put in directly; no outside service here) */
await page.evaluate(() => { const t = Date.now(), W = CP.outside.state().W; W.data = { now: { t, temp: 18, code: 2, wind: 22, dir: 270, gust: 30 }, hours: Array.from({ length: 10 }, (_, i) => ({ t: t + i * 3600000, temp: 18 - i, pop: i * 10, rain: 0, code: i % 4, wind: 20, dir: 260 })) }; W.at = t; CP.outside.sheet(); }); await page.waitForTimeout(200); await audit('weather sheet'); await page.evaluate(() => CP.app.closeSheet());
await page.evaluate(async () => { const P = Array.from({ length: 30 }, (_, i) => [49.9, -97.2 + i * 0.002, 240]); const r = CP.nav.make(P, { name: 'Mix check', src: 'drawn', road: true, easy: true, mix: { s: { 3: 700, 8: 300 }, w: { 6: 600, 3: 300, 1: 100 } } }); await CP.routes.save(r); CP.routes.state().open = r.id; CP.app.go('routes'); }); await page.waitForTimeout(700); await audit('route with mix'); await page.waitForSelector('#ofRoute'); await page.tap('#ofRoute'); await page.waitForTimeout(200); await audit('route map for no signal'); await page.evaluate(() => CP.app.closeSheet());
await page.evaluate(() => { CP.routes.state().open = null; CP.app.go('settings'); }); await page.waitForTimeout(200);
await go('ride'); const fx = SCENES.road().fixes.slice(0, 100); await page.evaluate(f => { window.__feed(f); }, fx[0]); await page.tap('#rStart'); await page.waitForTimeout(300);
await page.evaluate(arr => arr.forEach(f => { window.__cpNow = () => f.t; window.__feed(f); CP.ride.tick(); }), fx.slice(1)); await audit('riding');
await page.evaluate(() => { const m = document.querySelector('#rMap'); if (m) { const p = document.querySelector('#rPages'); p.scrollLeft = m.closest('.pg').offsetLeft; } }); await page.waitForTimeout(400); await audit('riding map');
const keys = Object.keys(found); keys.forEach(k => console.log(k + '   [' + [...found[k]].slice(0, 6).join(', ') + (found[k].size > 6 ? ' +' + (found[k].size - 6) : '') + ']'));
console.log('\n' + keys.length + ' problems');
await browser.close(); await site.close(); process.exit(keys.length ? 1 : 0);
