// The first-time welcome (js/firstrun.js): Home Screen steps for each kind of device, then Get started. Who sees it and who never does,
// no permission questions behind it, a team code from an invite, and the way back in Help. Run: node tests/browser/firstrun.test.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { signIn, layoutKit } from './rideKit.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), SHOTS = process.env.SHOTS || '/tmp/cp-shots'; fs.mkdirSync(SHOTS, { recursive: true });
let checks = 0, fails = 0; const log = (ok, n, x) => { checks++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok || !x ? '' : '\n     ' + x)); };
const { layout, centered } = layoutKit(log);
const site = await startSite(); await installBuild(site.DB, path.join(here, '..', '..', '..', 'dist')); const browser = await chromium.launch(); let ip = 1;
const UA = { iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1', android: 'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36', pc: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36' };
async function open(kind, { w = 390, h = 844, home = false, state, theme = 'dark', url = '/', watch } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, userAgent: UA[kind], isMobile: kind !== 'pc', hasTouch: true, deviceScaleFactor: 2, colorScheme: theme === 'light' ? 'light' : 'dark', extraHTTPHeaders: { 'x-test-ip': '10.19.0.' + ip++ } });
  await ctx.addInitScript(([home, state, watch]) => {
    window.__asked = []; const g = { watchPosition() { __asked.push('gps'); return 1; }, getCurrentPosition() { __asked.push('gps'); }, clearWatch() {} };
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: g });
    if (window.Notification) Notification.requestPermission = () => { __asked.push('notifications'); return Promise.resolve('denied'); };
    if (window.DeviceMotionEvent) DeviceMotionEvent.requestPermission = () => { __asked.push('motion'); return Promise.resolve('denied'); };
    if (home) Object.defineProperty(navigator, 'standalone', { get: () => true });
    if (state && !localStorage.getItem('cp_state')) localStorage.setItem('cp_state', state);
    if (watch) localStorage.setItem(watch, JSON.stringify([{ id: 'w1', tok: 't', rider: 'Jo', at: 1 }]));
  }, [home, state ? JSON.stringify(state) : null, watch || null]);
  const page = await ctx.newPage(), errs = []; page.on('pageerror', e => errs.push(String(e))); await page.goto(site.url + url, { waitUntil: 'networkidle' });
  const P = { ctx, page, errs, on: () => page.evaluate(() => document.querySelector('#welcome').classList.contains('on')), title: () => page.evaluate(() => (document.querySelector('#wcTitle') || {}).textContent || ''), text: () => page.textContent('#welcome'), asked: () => page.evaluate(() => __asked.join()), shot: n => page.screenshot({ path: SHOTS + '/first-' + n + '.png' }) };
  P.fits = async n => { await layout(page, n); await centered(page, n); log(await page.evaluate(() => { const w = document.querySelector('#welcome'), r = [...w.querySelectorAll('.btn')].map(b => b.getBoundingClientRect()); w.scrollTop = 9999; const b = w.querySelector('.btn').getBoundingClientRect(); w.scrollTop = 0; return w.scrollWidth <= w.clientWidth && r.every(x => x.height >= 44) && b.bottom <= innerHeight; }), n + ': nothing cut off, the button can be reached and is tall enough'); };
  return P;
}
const theme = t => page => page.evaluate(t => { document.documentElement.dataset.theme = t; }, t);

for (const [kind, w, h] of [['iphone', 390, 844], ['iphone', 360, 640], ['android', 390, 844], ['android', 360, 640], ['pc', 1280, 800]]) {
  const L = kind + ' ' + w, p = await open(kind, { w, h }); const t = await p.text();
  log(await p.title() === 'First, put it on your ' + (kind === 'pc' ? 'phone' : 'Home Screen'), L + ': the Home Screen card comes first');
  log(kind === 'iphone' ? /Share/.test(t) && /•••/.test(t) && !/⋮/.test(t) : kind === 'android' ? /⋮/.test(t) && !/Share/.test(t) : /iPhone:/.test(t) && /Android:/.test(t) && t.includes(new URL(site.url).host), L + ': the steps for this device');
  for (const th of ['light', 'dark', 'night']) { await theme(th)(p.page); await p.fits(L + ' ' + th + ' card 1'); if (w !== 360) await p.shot(kind + '-1-' + th); }
  log(await p.page.evaluate(() => document.querySelector('#app').inert), L + ': the screen behind cannot be used');
  await p.page.reload({ waitUntil: 'networkidle' }); log(/^First/.test(await p.title()), L + ': reloading shows it again');
  await p.page.tap('#wcHere'); log(await p.title() === 'Get started', L + ': then Get started');
  for (const th of ['light', 'dark', 'night']) { await theme(th)(p.page); await p.fits(L + ' ' + th + ' card 2'); if (w !== 360) await p.shot(kind + '-2-' + th); }
  await p.page.reload({ waitUntil: 'networkidle' }); log(/^First/.test(await p.title()), L + ': "Use it here instead" alone does not count as seen'); await p.page.tap('#wcHere');
  log(await p.asked() === '', L + ': no permission is asked for while the card shows');
  await p.page.tap('#wcGo'); log(!(await p.on()) && await p.page.isVisible('#siEmail') && !(await p.page.evaluate(() => document.querySelector('#app').inert)), L + ': Get started goes to sign in');
  await p.page.reload({ waitUntil: 'networkidle' }); log(!(await p.on()), L + ': and the card never comes back'); log(!p.errs.length, L + ': no page errors', p.errs.join(' | ')); await p.ctx.close();
}
{ /* the Home Screen app; the path it describes works; location is asked for after signing in */
  const p = await open('iphone', { home: true }); log(await p.title() === 'Get started', 'Home Screen app: straight to Get started');
  await p.page.tap('#wcGo'); await p.page.fill('#siEmail', 'first@example.com'); await p.page.click('text="Email me a code"'); await p.page.waitForSelector('#siCode'); log(await p.asked() === '', 'signing in: still nothing asked');
  await p.page.fill('#siCode', /code is (\d{6})/.exec(await p.page.textContent('#siBox'))[1]); await p.page.waitForSelector('.tabs'); await p.page.waitForTimeout(300);
  log(await p.asked() === 'gps' && await p.page.isVisible('text="Start ride"'), 'signed in: now location is asked for, and Start ride is there', await p.asked());
  /* the way back */
  await p.page.tap('#tHelp'); await p.page.tap('#hpWel'); log(await p.title() === 'Get started' && /Done/.test(await p.page.textContent('#wcGo')), 'Help: Show the welcome card opens it again');
  await p.page.evaluate(() => { document.documentElement.dataset.text = 'xl'; }); await p.fits('Largest text'); await p.shot('largest'); await p.page.tap('#wcGo'); log(!(await p.on()) && await p.page.isVisible('#hpWel'), 'Help: Done goes back to Help');
  await p.page.evaluate(() => { CP.app.go('ride'); }); await p.page.tap('#rStart');
  const riding = await p.page.evaluate(() => { const a = CP.ride.active; CP.ride.active = () => true; CP.first.show(); CP.ride.active = a; return document.querySelector('#welcome').classList.contains('on'); }); log(!riding, 'it never opens during a ride');
  await p.page.evaluate(() => CP.app.closeSheet()); log(!p.errs.length, 'no page errors', p.errs.join(' | ')); await p.ctx.close();
}
{ /* an invite: the code shows, and typing it in works */
  const p = await open('iphone', { url: '/?join=ABC234' }); log(await p.page.textContent('#wcCode') === 'ABC234' && /Join with a code/.test(await p.text()), 'invite link: the team code shows with where to type it'); await p.fits('invite'); await p.shot('invite');
  await p.page.reload({ waitUntil: 'networkidle' }); log(await p.page.textContent('#wcCode') === 'ABC234', 'invite link: the code is still there after a reload'); await p.ctx.close();
  const own = await signIn(site, 'owner@example.com', '10.19.1.1'), H = { 'content-type': 'application/json', authorization: 'Bearer ' + own.token };
  const tm = await (await fetch(site.url + '/api/teams', { method: 'POST', headers: H, body: JSON.stringify({ name: 'Family' }) })).json(), code = (tm.team || tm).code;
  const q = await open('iphone', { home: true, state: await signIn(site, 'joiner@example.com', '10.19.1.2') }); await q.page.tap('.tab[data-v="teams"]'); await q.page.click('text="Join with a code"'); await q.page.fill('#tjCode', code || ''); await q.page.click('#sheetBody .btn.pri'); await q.page.waitForTimeout(500);
  log(/Family/.test(await q.page.textContent('#main')), 'Teams, Join with a code: the typed code joins the team', JSON.stringify(tm).slice(0, 200)); await q.ctx.close();
}
{ /* who never sees it */
  const old = await signIn(site, 'old@example.com', '10.19.1.3');
  let p = await open('iphone', { state: old }); log(!(await p.on()), 'signed in already: no card'); await p.ctx.close();
  p = await open('iphone', { state: { ...old, token: null, user: null, ownerUid: old.user.id } }); log(!(await p.on()) && await p.page.isVisible('#siEmail'), 'signed out, but used before: no card'); await p.ctx.close();
  const key = /const KEY = '([^']+)'/.exec(fs.readFileSync(path.join(here, '..', '..', 'js', 'family.js'), 'utf8')) || /KEY = '([^']+)'/.exec(fs.readFileSync(path.join(here, '..', '..', 'js', 'family.js'), 'utf8'));
  p = await open('iphone', { watch: key[1] }); log(!(await p.on()), 'gets crash alerts for someone: no card'); await p.ctx.close();
  p = await open('iphone', { url: '/l/l0123456789abcdef' }); log(!(await p.on()), 'LiveTrack link: no card'); await p.ctx.close();
  p = await open('iphone', { url: '/?alerts=ABC234' }); await p.page.waitForTimeout(500); log(!(await p.on()) && await p.page.isVisible('#sheetBody'), 'crash alerts link: its own steps, no card'); await p.ctx.close();
}
{ const p = await open('iphone', { url: '/?strava=ok' }); log(!(await p.on()), 'coming back from Strava: no card'); await p.ctx.close(); }
{ const p = await open('iphone', { w: 844, h: 390 }); await p.fits('sideways'); await p.shot('sideways'); await p.ctx.close(); }
console.log('\n' + (checks - fails) + '/' + checks + ' checks passed' + (fails ? ', ' + fails + ' FAILED' : ''));
await browser.close(); await site.close(); process.exit(fails ? 1 : 0);
