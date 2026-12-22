// Audit helper (not a pass/fail test): everything on one morning. A kid with the before-ride check, a ride planned
// today with a route not set, a training session picked, dusk lights. Then the ride is stopped and saved, and every
// pop-up is listed in order. Also contrast of text on the light (sunlight) theme. Run: node tests/browser/audit-morning.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { openPhone, signIn } from './rideKit.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), OUT = path.join(process.env.SHOTS || '/tmp/cp-shots', 'audit'); fs.mkdirSync(OUT, { recursive: true });
const site = await startSite(); await installBuild(site.DB, path.join(here, '..', '..', '..', 'dist')); const browser = await chromium.launch();
const { page, errs } = await openPhone(browser, site, await signIn(site, 'morning@example.com', '10.16.0.1'), 393, 852, { deviceScaleFactor: 2 });
await page.goto(site.url + '/', { waitUntil: 'networkidle' });
const T0 = Date.UTC(2026, 6, 4, 15, 0, 0);
await page.evaluate(t => { window.__t = t; window.__cpNow = () => window.__t; CP.riders.add('Sam', {}); const s = CP.ride.cfg(); s.planned = [{ id: 'p1', team: 't1', title: 'Family loop', at: t + 1800000, route: 'x1', rname: 'River loop' }];
  s.birth = 2016; s.wkId = (CP.train.LIB[0] || {}).id; CP.app.save(); CP.app.go('ride'); window.__feed({ t, lat: 49.9, lon: -97.2, alt: 240, acc: 5, spd: 0 }); }, T0);
await page.waitForTimeout(300);
const sheet = () => page.evaluate(() => document.querySelector('#sheet').style.display === 'flex' ? document.querySelector('#sheetBody').innerText.replace(/\s+/g, ' ').slice(0, 260) : null);
const shot = n => page.screenshot({ path: path.join(OUT, 'morning-' + n + '.png') });
console.log('Ride tab:', (await page.evaluate(() => document.querySelector('#main').innerText.replace(/\s+/g, ' ').slice(0, 500)))); await shot('1-ride');
await page.tap('#rStart'); await page.waitForTimeout(300); console.log('after Start:', await sheet()); await shot('2-start');
for (let i = 0; i < 5; i++) { if (!(await sheet())) break; const b = await page.$('#pcSkip') || await page.$('#pcGo') || await page.$('#gsGo'); if (!b) break; await b.tap(); await page.waitForTimeout(250); console.log('   then:', await sheet()); }
console.log('riding:', await page.evaluate(() => { const R = CP.ride.state(); return { running: !!(R.rec && R.rec.lastFix), workout: !!R.wk, route: !!(CP.guide.state() && CP.guide.state().r) }; }));
await page.evaluate(() => { for (let i = 1; i <= 1500; i++) { window.__t += 1000; window.__feed({ t: window.__t, lat: 49.9, lon: -97.2 + i * 6 / 71700, alt: 240, acc: 5, spd: 6 }); if (i % 5 === 0) CP.ride.tick(); } });
await page.waitForTimeout(200); await shot('3-riding');
await page.tap('#cS'); await page.waitForTimeout(200); await page.tap('#sSave'); await page.waitForTimeout(300);
for (let i = 0; i < 8; i++) { const s = await sheet(); await shot('4-after' + i); console.log('after ride ' + i + ':', s, '| toast:', await page.evaluate(() => { const t = document.querySelector('#toast'); return t && getComputedStyle(t).opacity > 0.1 ? t.textContent : ''; })); if (!s) break; await page.evaluate(() => { const b = [...document.querySelectorAll('#sheetBody button')].filter(b => b.offsetParent && /skip|great|ok|done|not now|close|later/i.test(b.textContent))[0]; b ? b.click() : CP.app.closeSheet(); }); await page.waitForTimeout(900); }
/* contrast on every theme, main screens */
for (const th of ['light', 'dark', 'night']) { const low = {}; for (const v of ['ride', 'history', 'progress', 'settings', 'teams']) { await page.evaluate(([t, v]) => { CP.app.closeSheet(); CP.app.st().theme = t; document.documentElement.dataset.theme = t; CP.app.go(v); }, [th, v]); await page.waitForTimeout(250);
  const r = await page.evaluate(() => { const P = c => (c.match(/[\d.]+/g) || []).map(Number), L = c => { const f = x => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); }, out = [];
    document.querySelectorAll('body *').forEach(e => { if (!e.offsetParent || ![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) return; let b = e, bg; while (b && (bg = P(getComputedStyle(b).backgroundColor), bg.length > 3 && bg[3] < .5)) b = b.parentElement; if (!b) return; const a = L(P(getComputedStyle(e).color)), c = L(bg), k = (Math.max(a, c) + .05) / (Math.min(a, c) + .05); if (k < 4.5) out.push([+k.toFixed(1), e.textContent.trim().slice(0, 24)]); }); return out; });
  r.forEach(x => low[x[1]] = x[0]); } console.log('contrast under 4.5 on ' + th + ':', Object.keys(low).length, JSON.stringify(low).slice(0, 400)); }
console.log('page errors:', errs.length, errs.slice(0, 3)); await browser.close(); process.exit(0);
