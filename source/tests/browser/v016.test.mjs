// v0.15: Settings as a menu, adding a kid keeps you as the rider, the welcome card, the planned route at Start,
// a finished workout is cleared, text size, and the top bar and full height on an iPhone. Run: node tests/browser/v016.test.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { openPhone, signIn, layoutKit } from './rideKit.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), SHOTS = process.env.SHOTS || '/tmp/cp-shots';
let checks = 0, fails = 0; const log = (ok, n, x) => { checks++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok || !x ? '' : '\n     ' + x)); };
const { layout } = layoutKit(log);
const only = process.env.PART || 'ABCD';
const site = await startSite(); await installBuild(site.DB, path.join(here, '..', '..', '..', 'dist')); const browser = await chromium.launch();
let ip = 1; const open = async (email, w = 393, h = 852, init) => { const o = await openPhone(browser, site, await signIn(site, email, '10.17.0.' + ip++), w, h); if (init) await o.ctx.addInitScript(init); await o.page.goto(site.url + '/', { waitUntil: 'networkidle' }); await o.page.evaluate(() => CP.sync.run()); await o.page.waitForTimeout(200); return o; };
const text = (p, s) => p.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent : ''; }, s), chip = p => text(p, '#rChip .nm');
const gps = p => p.evaluate(() => { const t = Date.now(); window.__cpNow = () => t; window.__feed({ t, lat: 49.9, lon: -97.2, alt: 240, acc: 5, spd: 0 }); });

if (only.includes('A')) { /* A. welcome, name, a kid */
  const { page, errs, ctx } = await open('new@example.com');
  log(/Three first steps/.test(await text(page, '#welBox')), 'A: a new account sees the welcome card');
  await layout(page, 'A welcome'); await page.screenshot({ path: SHOTS + '/v016-welcome.png' });
  await page.tap('#wlName'); await page.fill('#nmIn', 'Alpha Rizzler Longname'); await page.tap('#nmOk'); await page.waitForTimeout(300);
  log(/Alpha Rizzler Longname/.test(await text(page, '#wlName')) && /✓/.test(await text(page, '#wlName')), 'A: step 1 is ticked with the name');
  const top = await page.evaluate(() => { const h = document.querySelector('.top h1'), c = document.querySelector('#rChip').getBoundingClientRect(); return { cut: h.scrollWidth > h.clientWidth + 1, t: h.textContent, r: c.right, chip: document.querySelector('#rChip .nm').textContent }; });
  log(!top.cut && top.t === 'CrankPulse' && top.r <= 393 && top.chip === 'Alpha', 'A: CrankPulse shows whole beside a long name', JSON.stringify(top));
  await page.screenshot({ path: SHOTS + '/v016-top.png' });
  for (const w of [375, 320]) { await page.setViewportSize({ width: w, height: 700 }); await page.evaluate(() => CP.app.render()); await layout(page, 'A top bar ' + w); log(await page.evaluate(() => { const h = document.querySelector('.top h1'), r = document.createRange(); r.selectNodeContents(h); return r.getBoundingClientRect().right <= document.querySelector('#tHelp').getBoundingClientRect().left; }), 'A: CrankPulse whole at ' + w); }
  await page.setViewportSize({ width: 393, height: 852 }); await page.evaluate(() => CP.app.render());
  await page.tap('#wlFam'); await page.fill('#raName', 'Sam'); await page.fill('#raBirth', '99'); await page.tap('#raOk'); log(/Enter a birth year/.test(await text(page, '#raErr')), 'A: a wrong birth year is refused');
  await layout(page, 'A add rider'); await page.screenshot({ path: SHOTS + '/v016-add.png' });
  await page.fill('#raBirth', String(new Date().getFullYear() - 9)); await page.tap('#raOk'); await page.waitForSelector('#rdAdd');
  log((await page.evaluate(() => CP.riders.cur())) === 'me' && /still riding as/.test(await text(page, '#sheetBody')), 'A: after adding Sam you are still the rider, and it says how to change'); await layout(page, 'A who after add');
  await page.screenshot({ path: SHOTS + '/v016-added.png' });
  const kid = await page.evaluate(() => CP.riders.list()[1].id); log(!(await page.evaluate(() => CP.check.isOn())), 'A: no before-ride check for you');
  await page.tap('.rdp[data-r="' + kid + '"]'); await page.waitForTimeout(100); log((await chip(page)) === 'Sam' && (await page.evaluate(() => CP.check.isOn())), 'A: pick Sam: the before-ride check is on for them');
  /* the check is each rider's own */
  await page.evaluate(() => { CP.check.cfg().on = false; CP.app.save(); CP.riders.add('Mia', { birth: new Date().getFullYear() - 7 }); CP.riders.switchTo(CP.riders.list()[2].id); });
  log(await page.evaluate(() => CP.check.isOn()), 'A: turning it off for Sam leaves it on for Mia'); await page.evaluate(k => CP.riders.switchTo(k), kid); log(!(await page.evaluate(() => CP.check.isOn())), 'A: and it stays off for Sam');
  await page.evaluate(() => { CP.riders.switchTo('me'); CP.app.go('ride'); });
  await gps(page); await page.tap('#wlGo'); await page.waitForSelector('#cS'); log(true, 'A: step 3 starts a ride');
  await page.evaluate(() => { const t0 = window.__cpNow(); for (let i = 1; i <= 60; i++) { const t = t0 + i * 1000; window.__cpNow = () => t; window.__feed({ t, lat: 49.9, lon: -97.2 + i * 6 / 71700, alt: 240, acc: 5, spd: 6 }); CP.ride.tick(); } });
  await page.tap('#cS'); await page.tap('#sSave'); await page.waitForSelector('#hBack'); await page.evaluate(() => { CP.app.closeSheet(); CP.app.go('ride'); }); await page.waitForTimeout(300);
  log((await text(page, '#welBox')) === '', 'A: after the first ride the welcome card is gone');
  log(!errs.length, 'A: no page errors', errs.join(' | ')); await ctx.close();
}
if (only.includes('B')) { /* B. Settings menu */
  const { page, errs, ctx } = await open('menu@example.com'); await page.tap('#wlX'); log((await text(page, '#welBox')) === '', 'B: Hide removes the welcome card');
  await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(200); log((await text(page, '#welBox')) === '', 'B: and it stays hidden');
  await page.tap('.tab[data-v="settings"]'); await page.waitForTimeout(100);
  const h = await page.evaluate(() => { const m = document.querySelector('#main'); return m.scrollHeight / m.clientHeight; }); log(h <= 1.35, 'B: the Settings menu is about one screen (' + h.toFixed(2) + ')'); await layout(page, 'B menu'); await page.screenshot({ path: SHOTS + '/v016-settings.png' });
  const ids = await page.$$eval('[data-sgo]', L => L.map(b => b.dataset.sgo)); log(ids.length === 8, 'B: 8 parts');
  for (const id of ids) { await page.tap('[data-sgo="' + id + '"]'); const r = await page.evaluate(id => { const v = [...document.querySelectorAll('[data-sg]')].filter(e => !e.hidden).map(e => e.dataset.sg); return v.join() === id && document.querySelector('#sgMenu').hidden && document.querySelector('#main').scrollTop === 0; }, id); log(r, 'B: ' + id + ' opens by itself at the top'); await layout(page, 'B part ' + id); await page.tap('[data-sg="' + id + '"] [data-sgb]'); }
  await page.tap('[data-sgo="ride"]'); await page.evaluate(() => { document.querySelector('#main').scrollTop = 200; }); const s0 = await page.evaluate(() => document.querySelector('#main').scrollTop);
  await page.tap('#rsAP'); await page.tap('#sheetBody .item'); await page.waitForTimeout(80); log(await page.evaluate(s => !document.querySelector('[data-sg="ride"]').hidden && Math.abs(document.querySelector('#main').scrollTop - s) < 2, s0), 'B: changing a setting keeps the part and the place');
  await page.tap('.tab[data-v="settings"]'); log(await page.evaluate(() => !document.querySelector('#sgMenu').hidden), 'B: the Settings tab goes back to the menu');
  await page.evaluate(() => CP.help.open('settings')); await page.evaluate(() => { const b = document.querySelector('[data-el="trFtp"]'); b.click(); }); await page.waitForTimeout(200);
  log(await page.evaluate(() => !!document.querySelector('#trFtp').offsetParent), 'B: a Help button opens the part with that setting');
  /* text size: every screen fits at Largest, on the smallest phone too */
  await page.evaluate(() => CP.app.go('ride')); await page.tap('.tab[data-v="settings"]'); const f0 = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('#sName b')).fontSize));
  await page.tap('[data-sgo="look"]'); await page.tap('#textSeg [data-tx="xl"]'); const f1 = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('#sName b')).fontSize)); log(f1 / f0 > 1.25, 'B: Largest makes text 30% bigger (' + f0 + ' to ' + f1 + ')');
  for (const [w, hh] of [[393, 852], [375, 667]]) { await page.setViewportSize({ width: w, height: hh });
    for (const v of ['ride', 'history', 'progress', 'teams', 'routes', 'help', 'profile', 'settings']) { await page.evaluate(v => (v === 'profile' ? CP.profile.open('me', 'settings') : CP.app.go(v)), v); await page.waitForTimeout(150); await layout(page, 'B largest text ' + w + ' ' + v); }
    for (const id of ids) { await page.tap('[data-sgo="' + id + '"]'); await layout(page, 'B largest text ' + w + ' part ' + id); await page.tap('[data-sg="' + id + '"] [data-sgb]'); }
    await page.evaluate(() => CP.riders.addSheet()); await page.waitForTimeout(100); await layout(page, 'B largest text ' + w + ' add rider'); await page.evaluate(() => CP.app.closeSheet()); }
  await page.setViewportSize({ width: 393, height: 852 }); await page.evaluate(() => CP.app.go('ride')); await page.waitForTimeout(100); await page.screenshot({ path: SHOTS + '/v016-largest.png' });
  await page.reload({ waitUntil: 'networkidle' }); log((await page.evaluate(() => document.documentElement.dataset.text)) === 'xl', 'B: the size is kept');
  log(!errs.length, 'B: no page errors', errs.join(' | ')); await ctx.close();
}
if (only.includes('C')) { /* C. the planned route at Start, and a finished workout is cleared */
  const { page, errs, ctx } = await open('plan@example.com'); await gps(page);
  await page.evaluate(async () => { const r = CP.nav.make(Array.from({ length: 40 }, (_, i) => [49.9, -97.2 + i * 0.001, 240]), { name: 'River loop', src: 'team' }); r.id = 'tmx1'; await CP.store.putRoute(r); const s = CP.ride.cfg(), t = window.__cpNow(); s.planned = [{ id: 'p', team: 't', title: 'Family loop', at: t + 1800000, route: 'x1', rname: 'River loop' }]; CP.app.save(); CP.app.render(); });
  await page.tap('#rStart'); await page.waitForSelector('#psYes'); log(/River loop/.test(await text(page, '#sheetBody')), 'C: Start offers the planned route'); await layout(page, 'C planned sheet'); await page.screenshot({ path: SHOTS + '/v016-planned.png' });
  await page.tap('#psYes'); await page.waitForSelector('#cS'); log(await page.evaluate(() => !!(CP.guide.state() && CP.guide.state().r && CP.guide.state().r.name === 'River loop')), 'C: Use the route: the ride follows it');
  await page.tap('#cS'); await page.tap('#sDis'); await page.tap('#dYes'); await page.waitForSelector('#rStart');
  await page.tap('#rStart'); await page.waitForSelector('#cS'); log(true, 'C: with the route set, Start does not ask'); await page.tap('#cS'); await page.tap('#sDis'); await page.tap('#dYes'); await page.waitForSelector('#rStart');
  await page.evaluate(() => { CP.ride.cfg().routeId = ''; CP.app.save(); }); await page.tap('#rStart'); await page.waitForSelector('#psNo'); await page.tap('#psNo'); await page.waitForSelector('#cS'); log(await page.evaluate(() => !(CP.guide.state() && CP.guide.state().r)), 'C: Ride without it starts with no route'); await page.tap('#cS'); await page.tap('#sDis'); await page.tap('#dYes'); await page.waitForSelector('#rStart');
  await page.evaluate(() => { CP.ride.cfg().planned[0].at += 5 * 3600000; const w = { id: 'myw', name: 'Short one', steps: [{ kind: 'work', name: 'Go', dur: 60, lo: 60, hi: 70 }] }; CP.ride.cfg().workouts = [w]; CP.ride.cfg().wkId = 'myw'; CP.app.save(); });
  const go = async secs => { await page.tap('#rStart'); await page.waitForSelector('#cS'); await page.evaluate(n => { const t0 = window.__cpNow(); for (let i = 1; i <= n; i++) { const t = t0 + i * 1000; window.__cpNow = () => t; window.__feed({ t, lat: 49.9, lon: -97.2 + i * 6 / 71700, alt: 240, acc: 5, spd: 6 }); CP.ride.tick(); } }, secs); await page.tap('#cS'); await page.tap('#sSave'); await page.waitForSelector('#hBack'); await page.waitForTimeout(400); await page.evaluate(() => { CP.app.closeSheet(); CP.app.go('ride'); }); };
  await go(20); log((await page.evaluate(() => CP.ride.cfg().wkId)) === 'myw', 'C: a plan hours away does not ask; a workout stopped early stays picked');
  await go(70); log((await page.evaluate(() => CP.ride.cfg().wkId)) === '', 'C: a finished workout is cleared for the next ride');
  log(!errs.length, 'C: no page errors', errs.join(' | ')); await ctx.close();
}
if (only.includes('D')) { /* D. iPhone Home Screen app where iOS reports the page 59 points short */
  const { page, ctx } = await open('iphone@example.com', 393, 793, () => { Object.defineProperty(navigator, 'standalone', { get: () => true }); Object.defineProperty(screen, 'height', { get: () => 852 }); });
  log((await page.evaluate(() => document.querySelector('#app').getBoundingClientRect().height)) === 793, 'D: the app ends where iOS stops drawing (more in iostop.test)');
  await page.setViewportSize({ width: 393, height: 852 }); await page.waitForTimeout(100); log((await page.evaluate(() => document.querySelector('#app').getBoundingClientRect().height)) === 852, 'D: and is right when iOS reports the full height'); await ctx.close();
}
console.log('\n' + (checks - fails) + '/' + checks + ' checks passed' + (fails ? ', ' + fails + ' FAILED' : ''));
await browser.close(); await site.close(); process.exit(fails ? 1 : 0);
