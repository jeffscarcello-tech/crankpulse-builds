// v0.17: the automatic backup, the LiveTrack "link is not right" message, and e-bikes (the fake Bluetooth radio from rideKit).
// Run: node tests/browser/v017.test.mjs   (PART=A,B... runs some parts)
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { signIn, openPhone, layoutKit, BT_INIT } from './rideKit.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), SHOTS = process.env.SHOTS || '/tmp/cp-shots'; fs.mkdirSync(SHOTS, { recursive: true });
let checks = 0, fails = 0; const log = (ok, n, x) => { checks++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok || !x ? '' : '\n     ' + x)); };
const { all3 } = layoutKit(log), site = await startSite(); await installBuild(site.DB, process.env.DIST || path.join(here, '..', '..', '..', 'dist')); const browser = await chromium.launch(); let ip = 1;
const only = (process.env.PART || 'A,B,C,D').split(','), part = async (p, f) => { if (only.includes(p)) try { await f(); } catch (e) { log(false, p + ': ' + String(e && e.message || e).split('\n').slice(0, 3).join(' ')); } };
const phone = async (mail, init) => { const u = await signIn(site, mail, '10.32.0.' + ip++), o = await openPhone(browser, site, u, 393, 852); if (init) await o.ctx.addInitScript(init); o.puts = 0; o.page.on('request', r => { if (r.method() === 'PUT' && /\/api\/me\/backup$/.test(r.url())) o.puts++; }); await o.page.goto(site.url + '/', { waitUntil: 'networkidle' }); o.auto = () => o.page.evaluate(() => CP.app.autoBackup()); o.text = s => o.page.textContent(s); return o; };
const cloud = async mail => { const u = await signIn(site, mail, '10.32.1.' + ip++); return async () => (await fetch(site.url + '/api/me/backup', { headers: { Authorization: 'Bearer ' + u.token } })).json(); };
const put = (page, id) => page.evaluate(async id => { const p = []; for (let i = 0; i < 40; i++) p.push([49.9 + i * 1e-4, -97.2, 240]); await CP.routes.save(CP.nav.make(p, { id, name: 'Route ' + id })); }, id);
const ids = c => (c.data ? c.data.routes.map(r => r.id).sort().join() : 'none');
const wait = async (f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await new Promise(r => setTimeout(r, 400)); } return false; };

await part('A', async () => { /* one phone: it backs itself up, only when something changed */
  const a = await phone('a17@example.com'), get = await cloud('a17@example.com'); await put(a.page, 'r1');
  log(await wait(async () => ids(await get()) === 'r1', 25000), 'A: a new route is backed up by itself, with nothing tapped', ids(await get()));
  await a.page.waitForTimeout(500); const n = a.puts; await a.page.reload({ waitUntil: 'networkidle' }); await a.auto(); await a.page.reload({ waitUntil: 'networkidle' }); await a.page.waitForTimeout(3000); await a.auto(); log(a.puts === n, 'A: opening the app again sends nothing when nothing changed', a.puts + ' puts, was ' + n);
  await a.page.evaluate(() => { CP.ride.cfg().ftp = 251; CP.app.save(); }); await a.auto(); log((await get()).data.state.ride.ftp === 251, 'A: a changed setting is backed up');
  await put(a.page, 'r2'); await a.auto(); await a.page.evaluate(() => CP.routes.del('r1')); await a.auto(); log(ids(await get()) === 'r2', 'A: a deleted route leaves the backup too', ids(await get()));
  await a.page.evaluate(() => CP.app.go('settings')); await a.page.waitForSelector('#sBk'); const row = await a.text('#sBk'); log(/by itself/.test(row) && /Last backup/.test(row) && /1 route/.test(row), 'A: the row says it happens by itself, when, and how many routes', row);
  log(await a.page.evaluate(() => document.querySelector('#toast').style.display !== 'block'), 'A: no message pops up for it');
  await a.ctx.setOffline(true); await a.page.evaluate(() => { CP.ride.cfg().ftp = 252; CP.app.save(); }); await a.auto(); await a.ctx.setOffline(false); log(await wait(async () => (await get()).data.state.ride.ftp === 252, 25000), 'A: changed with no signal: saved when the signal is back');
  await a.page.evaluate(() => { CP.app.go('ride'); CP.ride.cfg().ftp = 253; CP.app.save(); const real = CP.ride.active; CP.ride.active = () => true; window.__real = real; }); await a.auto(); log((await get()).data.state.ride.ftp === 252, 'A: nothing is sent during a ride'); await a.page.evaluate(() => { CP.ride.active = window.__real; }); await a.auto(); log((await get()).data.state.ride.ftp === 253, 'A: it follows after the ride');
  log(!a.errs.length, 'A: no page errors', a.errs.join(' | ')); await a.ctx.close();
});
await part('B', async () => { /* a new icon must never replace the good backup by itself */
  const a = await phone('b17@example.com'), get = await cloud('b17@example.com'); await a.page.evaluate(() => { CP.ride.cfg().ftp = 260; CP.app.save(); }); await put(a.page, 'r1'); await put(a.page, 'r2'); await a.auto(); const good = await get();
  const b = await phone('b17@example.com'); await b.page.evaluate(() => { CP.ride.cfg().ftp = 111; CP.app.save(); }); await put(b.page, 'new'); await b.auto(); await b.page.waitForTimeout(9000); const now = await get(); log(now.at === good.at && ids(now) === 'r1,r2', 'B: a new icon leaves the old backup alone, even after changes', ids(now));
  await b.page.evaluate(() => CP.app.go('settings')); await b.page.waitForSelector('#sBk'); log(/Restore it first/.test(await b.text('#sBk')), 'B: and the row says to restore first', await b.text('#sBk')); await all3(b.page, 'B row'); await b.page.screenshot({ path: SHOTS + '/ab-wait.png' });
  await b.page.tap('#sRs'); await b.page.waitForSelector('#rsOk'); await b.page.tap('#rsOk'); await b.page.waitForFunction(() => /Restored/.test(document.querySelector('#toast').textContent)); await b.auto(); const c = await get(); log(ids(c) === 'new,r1,r2' && c.data.state.ride.ftp === 260, 'B: after Restore it carries on by itself, with everything', ids(c) + ' ' + c.data.state.ride.ftp);
  /* two phones in use: neither loses the other's routes */
  await put(a.page, 'r3'); await a.auto(); log(ids(await get()) === 'new,r1,r2,r3', 'B: the first phone adds its route and keeps the other phone\'s', ids(await get()));
  await a.page.evaluate(() => { CP.ride.cfg().ftp = 261; CP.app.save(); }); await a.auto(); log(ids(await get()) === 'new,r1,r2,r3', 'B: and still has them the next time', ids(await get()));
  await a.page.evaluate(() => CP.app.go('settings')); await a.page.waitForSelector('#sBk'); await a.page.tap('#sBk'); await a.page.waitForFunction(() => /Backed up/.test(document.querySelector('#toast').textContent)); log(ids(await get()) === 'new,r1,r2,r3', 'B: tapping Back up keeps them too', ids(await get()));
  await a.page.evaluate(() => CP.routes.del('r2')); await a.auto(); log(ids(await get()) === 'new,r1,r3', 'B: deleted here: gone', ids(await get())); await put(a.page, 'r2'); await a.auto(); log(ids(await get()) === 'new,r1,r2,r3', 'B: saved again: back', ids(await get()));
  log(!a.errs.length && !b.errs.length, 'B: no page errors', a.errs.concat(b.errs).join(' | ')); await a.ctx.close(); await b.ctx.close();
  /* another person signs in on the same phone */
  const m1 = await phone('m1@example.com'); await put(m1.page, 'm'); await m1.auto(); const g2 = await cloud('m2@example.com'), o2 = await phone('m2@example.com'); await put(o2.page, 'theirs'); await o2.auto(); await o2.ctx.close(); await m1.page.waitForTimeout(1200); await m1.auto();
  const t2 = await signIn(site, 'm2@example.com', '10.32.2.9'); await m1.page.evaluate(t => __CP.signedIn({ token: t.token, user: t.user }), t2); await m1.page.evaluate(() => { CP.ride.cfg().ftp = 99; CP.app.save(); }); await m1.auto(); log(ids(await g2()) === 'theirs', 'B: someone else signing in on this phone does not replace their own backup', ids(await g2())); log(await m1.page.evaluate(async () => (await CP.store.listRoutes()).length) === 0, 'B: and the first person\'s routes are off the phone'); await m1.ctx.close();
});
await part('C', async () => { /* LiveTrack: the message for a link that is not right */
  for (const [w, h] of [[320, 568], [375, 667], [393, 852], [852, 393], [1280, 800]]) for (const theme of ['dark', 'light']) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, serviceWorkers: 'block' }), p = await ctx.newPage(); await p.goto(site.url + '/l/l0123456789abcdef'); await p.waitForFunction(() => /not right/.test(document.querySelector('#lvN').textContent));
    const r = await p.evaluate(() => { const e = document.querySelector('#lvN'), g = document.createRange(); g.selectNodeContents(e); const t = g.getBoundingClientRect(), b = e.getBoundingClientRect(), s = document.querySelector('#lvS').getBoundingClientRect(); return { ok: e.scrollWidth <= e.clientWidth + 1 && t.right <= innerWidth && t.left >= 0 && t.bottom <= s.top + 1, t: t.right, b: b.right, side: document.documentElement.scrollWidth <= innerWidth }; });
    log(r.ok && r.side && !(await p.isVisible('#lvMap')), 'C: ' + w + 'x' + h + ' ' + theme + ': the whole message can be read, with no empty map', JSON.stringify(r)); if (theme === 'dark') await p.screenshot({ path: SHOTS + '/lv-' + w + '.png' }); await ctx.close();
  }
});
await part('D', async () => { /* e-bikes: whatever standard signals the bike sends */
  const a = await phone('e17@example.com', BT_INIT), { page } = a, sens = async () => { await page.evaluate(() => CP.app.go('settings')); await page.waitForSelector('#snAdd'); }, pair = async id => { await page.evaluate(id => { window.__bt.ebike = id; }, id); await sens(); await page.tap('#snAdd'); await page.waitForSelector('#sheetBody .item[data-k="ebike"]'); await page.tap('#sheetBody .item[data-k="ebike"]'); await page.waitForTimeout(400); };
  const tick = n => page.evaluate(n => { for (let i = 0; i < n; i++) window.__bt.tick(1); }, n), vals = () => page.evaluate(() => CP.ble.values()), batt = () => page.evaluate(() => CP.fields.list.find(f => f.id === 'ebBatt').get({}, {}));
  log(await batt() === '–' || await batt() === '--' || /^\D+$/.test(await batt()), 'D: no e-bike: the battery field is a dash', await batt());
  await pair('eb'); log((await page.evaluate(() => window.__bt.requests.slice(-1)[0])) === 'all', 'D: the phone lists every Bluetooth device, as e-bikes do not say what they are'); await tick(4); const v = await vals(); log(Math.round(v.pwr) === 200 && Math.abs(v.cad - 90) < 3 && v.spd > 5, 'D: power, cadence and speed come from the e-bike', JSON.stringify(v)); log(await batt() === '58', 'D: and its battery', await batt());
  await page.evaluate(() => window.__bt.devs.eb.chr[0x2a19].send([57])); log(await batt() === '57', 'D: the battery follows'); await sens(); const row = await a.text('#snList'); log(/Turbo 9/.test(row) && /E-bike/.test(row) && /battery 57/.test(row), 'D: it is in the sensor list', row.slice(0, 160)); await all3(page, 'D sensors');
  await page.evaluate(() => { window.__bt.devs.eb.drop(); }); log(/^\D+$/.test(await batt()), 'D: bike off: the battery is a dash, not an old number', await batt());
  await page.evaluate(() => { CP.ble.forget('eb'); }); await pair('ebB'); log(await batt() === '58', 'D: an e-bike that shares only its battery works', await batt()); await page.evaluate(() => { CP.ble.forget('ebB'); });
  await pair('ebX'); log(/own app/.test(await a.text('#sheetBody')) && !(await page.evaluate(() => CP.ble.list().length)), 'D: an e-bike that shares nothing: it says so and is not kept', await a.text('#sheetBody')); await all3(page, 'D nothing shared'); await page.screenshot({ path: SHOTS + '/eb-none.png' }); await page.tap('#ebOk');
  await pair('eb'); await page.evaluate(() => { window.__bt.pwr = 200; }); await sens(); await page.tap('#snAdd'); await page.tap('#sheetBody .item[data-k="power"]'); await page.waitForTimeout(300); await page.evaluate(() => { window.__bt.ebPwr = 90; }); await tick(3); log(Math.round((await vals()).pwr) === 200, 'D: a real power meter wins over the e-bike');
  log(!a.errs.length, 'D: no page errors', a.errs.join(' | ')); await a.ctx.close();
});
console.log('\n' + (checks - fails) + '/' + checks + ' checks passed' + (fails ? ', ' + fails + ' FAILED' : ''));
await browser.close(); await site.close(); process.exit(fails ? 1 : 0);
