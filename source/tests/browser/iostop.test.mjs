// iPhone Home Screen app: the top bar must not be blurred by iOS, and the tabs must not be cut off.
// The top: iOS (WebKit) looks 4 px down in the middle of the screen, walks up to the first fixed or sticky box and takes its colour for the
// status bar only if that box is about the full width, more than 10 px tall and solid; otherwise it blurs the top of the page.
// The rule: https://github.com/rexdotsh/ios-pwa-top-blur. The blur itself shows only on a real iPhone.
// Run: node tests/browser/iostop.test.mjs   (PART=A..F for some parts; DIST=<folder> to check another build; OLD=<folder with app.json> for the update check)
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { signIn, openPhone, openParts, layoutKit } from './rideKit.mjs'; import { SCENES } from '../gen.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), DIST = process.env.DIST || path.join(here, '..', '..', '..', 'dist'), SHOTS = process.env.SHOTS || '/tmp/cp-shots'; fs.mkdirSync(SHOTS, { recursive: true });
let checks = 0, fails = 0; const log = (ok, n, x) => { checks++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok || !x ? '' : '\n     ' + x)); };
const { layout } = layoutKit(log), only = process.env.PART || 'ABCDEF';
const site = await startSite(); await installBuild(site.DB, DIST); const browser = await chromium.launch(); let ip = 1;

/* what iOS would find at the top. WebKit ignores pointer-events here, so the test does too */
const topRule = page => page.evaluate(() => {
  const s = document.createElement('style'); s.textContent = '*{pointer-events:auto!important}'; document.head.append(s); let e = document.elementFromPoint(innerWidth / 2, 4); s.remove();
  const nm = e => (e ? e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.className && e.className.baseVal === undefined ? '.' + String(e.className).replace(/ /g, '.') : '') : 'nothing'), hit = nm(e); let glass = false;
  for (; e && e.nodeType === 1; e = e.parentElement) { const c = getComputedStyle(e); if ((c.backdropFilter || 'none') !== 'none' || (c.webkitBackdropFilter || 'none') !== 'none') glass = true; if (c.position === 'fixed' || c.position === 'sticky') break; }
  if (!e || e.nodeType !== 1) return 'no fixed or sticky box (found ' + hit + ')';
  const c = getComputedStyle(e), b = e.getBoundingClientRect(), a = /rgba\(.*, ([\d.]+)\)/.exec(c.backgroundColor), bad = [];
  if (b.width < innerWidth * .9) bad.push('only ' + Math.round(b.width) + ' of ' + innerWidth + ' wide'); if (b.height <= 10) bad.push('only ' + b.height + ' tall'); if (b.height > innerHeight * 1.05) bad.push('taller than the page');
  if (a && +a[1] < 1) bad.push('no solid background'); if (glass) bad.push('has a backdrop-filter'); if (+c.opacity < 1 || c.visibility !== 'visible') bad.push('see-through');
  return bad.length ? nm(e) + ' ' + bad.join(', ') : ''; });
const setInsets = async (page, t, b, l = 0, r = 0) => { page.__cdp = page.__cdp || await page.context().newCDPSession(page); await page.__cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: t, topMax: t, bottom: b, bottomMax: b, left: l, leftMax: l, right: r, rightMax: r } }); };
const iphone = () => { Object.defineProperty(navigator, 'standalone', { get: () => window.__home !== false }); Object.defineProperty(screen, 'height', { get: () => 852 }); };
const fire = page => page.evaluate(() => { dispatchEvent(new Event('resize')); }).then(() => page.waitForTimeout(60));
const theme = (page, t) => page.evaluate(t => { document.documentElement.dataset.theme = t; }, t);
const SIZES = [[375, 667], [393, 852], [430, 932], [852, 393], [1280, 800]];
async function sweep(page, name) {
  const bad = [];
  for (const [w, h] of SIZES) { await page.setViewportSize({ width: w, height: h }); const land = w === 852; await setInsets(page, land || w === 1280 ? 0 : 59, land ? 21 : 34, land ? 59 : 0, land ? 59 : 0); await page.waitForTimeout(60);
    for (const t of ['light', 'dark', 'night']) { await theme(page, t); const r = await topRule(page); if (r) bad.push(w + ' ' + t + ': ' + r); }
    const g = await page.evaluate(() => { const t = document.querySelector('#app .top'), a = document.querySelector('#app').getBoundingClientRect(), cs = getComputedStyle(document.querySelector('#app')), out = [];
      if (t) { const b = t.getBoundingClientRect(), k = [...t.children].filter(c => c.offsetParent).map(c => c.getBoundingClientRect()), L = a.left + parseFloat(cs.paddingLeft) + 16, R = a.right - parseFloat(cs.paddingRight) - 16;
        if (Math.abs(b.left) > 1 || Math.abs(b.right - innerWidth) > 1) out.push('bar ' + Math.round(b.left) + '..' + Math.round(b.right)); if (Math.abs(k[0].left - L) > 1 || Math.abs(k[k.length - 1].right - R) > 1) out.push('contents moved: ' + Math.round(k[0].left) + '..' + Math.round(k[k.length - 1].right) + ', want ' + L + '..' + R); }
      else { const e = document.querySelector('#edge'); if (!e) out.push('no edge'); else { const y = e.getBoundingClientRect().bottom; const f = document.querySelector('#app .rs,#app .lvw,#app .main'); [...f.children].filter(c => c.offsetParent).forEach(c => { if (c.getBoundingClientRect().top < y - .5) out.push(c.className + ' under the edge strip'); }); } }
      if (document.scrollingElement.scrollWidth > innerWidth) out.push('scrolls sideways'); return out; });
    if (g.length) bad.push(w + ': ' + g.join(', ')); }
  log(!bad.length, 'top: ' + name + ' at 5 sizes in 3 themes', bad.slice(0, 5).join(' | ')); await page.setViewportSize({ width: 393, height: 852 }); await setInsets(page, 59, 34); await theme(page, 'dark'); await page.waitForTimeout(60);
}
const go = async (page, v) => { await page.evaluate(v => CP.app.go(v), v); await page.waitForTimeout(150); };
const open = async (mail, w, h, init) => { const o = await openPhone(browser, site, await signIn(site, mail, '10.21.0.' + ip++), w, h); await o.ctx.addInitScript(iphone); if (init) await o.ctx.addInitScript(init); await setInsets(o.page, 59, 34); await o.page.goto(site.url + '/', { waitUntil: 'networkidle' }); return o; };
const fx = SCENES.road().fixes.slice(0, 60), feed = (page, a) => page.evaluate(a => a.forEach(f => { window.__cpNow = () => f.t; window.__feed(f); CP.ride.tick(); }), a);
const ride = async page => { await feed(page, fx.slice(0, 1)); await page.tap('#rStart'); await page.waitForSelector('#cS'); await feed(page, fx.slice(1)); };

if (only.includes('A')) { /* A. every screen */
  const { page, ctx, errs } = await open('top@example.com', 393, 852);
  log(await page.evaluate(() => document.querySelector('meta[name=apple-mobile-web-app-status-bar-style]').content) === 'default', 'the status bar style is default'); log(/viewport-fit=cover/.test(await page.evaluate(() => document.querySelector('meta[name=viewport]').content)), 'viewport-fit=cover stays');
  for (const v of ['ride', 'history', 'progress', 'teams', 'routes', 'help', 'settings']) { await go(page, v); await sweep(page, v); await page.screenshot({ path: SHOTS + '/top-' + v + '.png' }); }
  for (const id of await page.$$eval('[data-sgo]', L => L.map(b => b.dataset.sgo))) { await page.tap('[data-sgo="' + id + '"]'); await sweep(page, 'settings ' + id); await page.tap('[data-sg="' + id + '"] [data-sgb]'); }
  await page.evaluate(() => CP.profile.open('me', 'settings')); await page.waitForTimeout(150); await sweep(page, 'profile');
  await go(page, 'help'); await page.evaluate(() => { document.querySelector('#main').scrollTop = 200; }); await sweep(page, 'help, scrolled');
  await go(page, 'routes'); await page.tap('#rtNew'); await page.waitForTimeout(400); await sweep(page, 'drawing a route on the map'); await page.screenshot({ path: SHOTS + '/top-draw.png' });
  await page.evaluate(async () => { const r = CP.nav.make(Array.from({ length: 40 }, (_, i) => [49.9, -97.2 + i * 0.001, 240]), { name: 'River loop', src: 'draw' }); r.id = 'x1'; await CP.store.putRoute(r); }); await page.click('text="‹ Routes"'); await page.waitForTimeout(200); await go(page, 'ride'); await go(page, 'routes'); const it = await page.$('#main [data-rt]'); if (it) { await it.tap(); await page.waitForTimeout(400); await sweep(page, 'a route on its map'); } else log(false, 'the saved route can be opened');
  await go(page, 'ride'); await ride(page); const n = await page.evaluate(() => document.querySelectorAll('.pg').length);
  for (let i = 0; i < n; i++) { await page.evaluate(i => CP.ride.page(i), i); await page.waitForTimeout(450); await sweep(page, 'riding, screen ' + (i + 1)); await page.screenshot({ path: SHOTS + '/top-ride' + (i + 1) + '.png' }); }
  await page.tap('#cS'); await page.tap('#sSave'); await page.waitForSelector('#hBack'); await page.waitForTimeout(300); await page.evaluate(() => CP.app.closeSheet()); await sweep(page, 'ride details with its map');
  log(!errs.length, 'top: no page errors', errs.join(' | ')); await ctx.close();
  const s = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true }); await s.addInitScript(iphone); const q = await s.newPage(); await setInsets(q, 59, 34); await q.goto(site.url + '/', { waitUntil: 'networkidle' });
  if (await q.$('#wcGo')) { log(!(await topRule(q)), 'top: the welcome card', await topRule(q)); await q.tap('#wcGo'); } await sweep(q, 'sign in'); await q.screenshot({ path: SHOTS + '/top-signin.png' });
  await q.goto(site.url + '/l/l0123456789abcdef', { waitUntil: 'networkidle' }); await q.waitForTimeout(500); await sweep(q, 'LiveTrack'); await q.screenshot({ path: SHOTS + '/top-live.png' }); await s.close();
}
const box = (page, s) => page.evaluate(s => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().toJSON() : null; }, s);
if (only.includes('B')) { /* B. an old icon, where iOS reports the page 59 points short: nothing below 793 is drawn */
  const { page, ctx, errs } = await open('short@example.com', 393, 793); await fire(page);
  for (const v of ['ride', 'history', 'progress', 'teams', 'settings']) { await go(page, v); const b = await page.evaluate(() => { const r = [...document.querySelectorAll('.tabs,.tab,.tab svg')].map(e => e.getBoundingClientRect().bottom); document.querySelectorAll('.tab').forEach(t => { const g = document.createRange(); g.selectNodeContents(t); r.push(g.getBoundingClientRect().bottom); }); return Math.max(...r); }); log(b <= 793, 'bottom: ' + v + ': the tabs and their words end inside 793 (' + b + ')'); await layout(page, 'bottom: ' + v); }
  await page.screenshot({ path: SHOTS + '/short-settings.png' });
  const look = () => page.evaluate(() => { const c = s => getComputedStyle(document.querySelector(s)), p = document.createElement('i'); p.style.color = 'var(--card)'; document.body.append(p); const card = getComputedStyle(p).color; p.remove(); return { on: document.documentElement.classList.contains('short'), strip: c('html').backgroundColor === card && c('body').backgroundColor === card, pad: c('.tabs').paddingBottom }; });
  let r = await look(); log(r.on && r.strip && r.pad === '6px', 'bottom: the strip iOS leaves is the colour of the tabs', JSON.stringify(r));
  await page.tap('#sName'); const sh = await box(page, '#sheetBox'); log(sh.bottom <= 793, 'bottom: a pop-up ends inside 793 (' + sh.bottom + ')'); await page.evaluate(() => CP.app.closeSheet());
  await page.setViewportSize({ width: 393, height: 852 }); await fire(page); r = await look(); log(!r.on && r.pad === '40px' && (await box(page, '#app')).height === 852, 'bottom: full height reported: normal again', JSON.stringify(r));
  await page.setViewportSize({ width: 393, height: 793 }); await setInsets(page, 0, 34); await fire(page); r = await look(); log(!r.on && r.pad === '40px' && (await box(page, '#app')).height === 793, 'bottom: a new icon (no top inset) is not touched', JSON.stringify(r));
  await setInsets(page, 59, 34); await page.evaluate(() => { window.__home = false; }); await fire(page); log(!(await look()).on, 'bottom: Safari is not touched'); await page.evaluate(() => { window.__home = true; });
  await go(page, 'ride'); await ride(page); const c = await box(page, '#rCtl'); log(await page.evaluate(() => { const a = document.querySelector('#rAlert'); a.hidden = false; const ok = a.getBoundingClientRect().top >= document.querySelector('#rMore').getBoundingClientRect().bottom - 8; a.hidden = true; return ok; }), 'ride: an alert leaves the ••• button free'); log(c.bottom <= 793, 'bottom: the ride buttons end inside 793 (' + c.bottom + ')'); log(!errs.length, 'bottom: no page errors', errs.join(' | ')); await ctx.close();
}
if (only.includes('C')) { /* C. the quick 1 px scroll that makes iOS look at the bar: when, when not, and nothing moves */
  const { page, ctx, errs } = await open('nudge@example.com', 393, 793, () => { window.__n = []; window.__moved = []; const f = window.scrollTo; window.scrollTo = function (x, y) { __n.push(y); const r = f.apply(window, arguments); if (y) { __n.push('at' + scrollY); __moved.push(document.querySelector('#app').getBoundingClientRect().top); } return r; }; });
  const clear = async () => { await page.waitForTimeout(650); await page.evaluate(() => { __n = []; }); }, got = async (ms = 650) => { await page.waitForTimeout(ms); return page.evaluate(() => __n.join()); }, after = async f => { await clear(); await page.evaluate(f); return got(); }, TWICE = '1,at1,0,1,at1,0';
  const shown = () => { dispatchEvent(new Event('pageshow')); }, back = () => { document.dispatchEvent(new Event('visibilitychange')); };
  log(/^1,at1,0/.test(await got(300)), 'nudge: when the app opens', await got(0)); let g = await after(shown); log(g === TWICE, 'nudge: twice after pageshow', g); g = await after(back); log(g === TWICE, 'nudge: coming back on screen', g);
  await page.tap('.tab[data-v="settings"]'); await clear(); await page.tap('#themeSeg [data-t="light"]'); g = await got(); log(g === TWICE, 'nudge: when the look changes', g);
  log(await page.evaluate(() => scrollY === 0 && !document.documentElement.style.height && __moved.length > 0 && __moved.every(y => y === 0)), 'nudge: the page is put back and the app never moved');
  await page.tap('#sName'); await page.waitForTimeout(100); await page.focus('#nmIn'); g = await after(shown); log(g === '', 'nudge: not while typing', g); await page.evaluate(() => { document.activeElement.blur(); CP.app.closeSheet(); });
  await clear(); const cdp = page.__cdp; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: 400 }] }); await page.evaluate(shown); g = await got(); log(g === '', 'nudge: not with a finger down', g); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(400); await page.evaluate(() => CP.app.closeSheet()); g = await after(shown); log(g === TWICE, 'nudge: again once the finger is up', g);
  await page.setViewportSize({ width: 852, height: 393 }); g = await after(shown); log(g === '', 'nudge: not sideways', g); await page.setViewportSize({ width: 393, height: 793 }); await page.evaluate(() => { __home = false; }); g = await after(shown); log(g === '', 'nudge: not in Safari', g); await page.evaluate(() => { __home = true; });
  /* a ride: the other bar takes over, and a swipe is left alone */
  await go(page, 'ride'); await feed(page, fx.slice(0, 1)); await clear(); await page.tap('#rStart'); await page.waitForSelector('#cS'); g = await got(); log(g === TWICE, 'nudge: when a ride starts and the top bar goes', g); await feed(page, fx.slice(1)); await clear();
  g = await page.evaluate(async () => { CP.ride.state().swiping = true; dispatchEvent(new Event('pageshow')); await new Promise(r => setTimeout(r, 600)); CP.ride.state().swiping = false; return __n.join(); }); log(g === '', 'nudge: not while a ride screen glides', g);
  const T = async (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts }), n = await page.evaluate(() => document.querySelectorAll('.pg').length), pg = () => page.evaluate(() => { const q = document.querySelector('#rPages').getBoundingClientRect().left; return [...document.querySelectorAll('.pg')].findIndex(x => Math.abs(x.getBoundingClientRect().left - q) < 1.5); });
  for (let i = 1; i < n; i++) { await page.evaluate(shown); await T('touchStart', [{ x: 350, y: 400 }]); for (let k = 1; k <= 8; k++) { await T('touchMove', [{ x: 350 - k * 28, y: 400 }]); await page.waitForTimeout(12); } await T('touchEnd', []); await page.waitForTimeout(550); const a = await pg(); log(a === i, 'swiping: on to screen ' + (i + 1) + ' while the app has just come back (' + (a + 1) + ')'); }
  log(!errs.length, 'nudge: no page errors', errs.join(' | ')); await ctx.close();
}
if (only.includes('D')) { /* D. the card that says how to replace an old icon, and what removing it really loses */
  const { page, ctx, errs } = await open('icon@example.com', 393, 793), vis = () => page.evaluate(() => { const e = document.querySelector('#oldIcon'); return !!(e && e.offsetParent); });
  await go(page, 'settings'); await fire(page); log(await vis(), 'old icon: Settings shows how to replace it');
  if (await vis()) {
    const t = await page.textContent('#oldIcon'); log(/can erase/.test(t) && t.indexOf('Back up to the cloud') > 0 && t.indexOf('Back up to the cloud') < t.indexOf('remove it') && t.indexOf('remove it') < t.indexOf('Restore from the cloud'), 'old icon: back up comes before removing it, and restore after'); { const i = ['/index.html', 'wait 10 seconds, then reload', 'Version ' + JSON.parse(fs.readFileSync(path.join(DIST, 'app.json'), 'utf8')).label, 'Only then', 'remove it', 'Add to Home Screen'].map(x => t.indexOf(x)); log(i.every((x, k) => x > 0 && (!k || x > i[k - 1])), 'old icon: the newest page in Safari is checked before removing and adding', i.join()); } log(/routes/i.test(t) && /no signal/i.test(t) && /crash alerts/i.test(t), 'old icon: says routes, saved maps and alerts are not in the backup');
    for (const th of ['light', 'dark', 'night']) { await theme(page, th); await layout(page, 'old icon ' + th); } await page.evaluate(() => { document.documentElement.dataset.text = 'xl'; }); await layout(page, 'old icon, Largest text'); await page.evaluate(() => { document.documentElement.dataset.text = ''; }); await theme(page, 'dark'); await page.screenshot({ path: SHOTS + '/oldicon.png' });
    await page.tap('#oiData'); log(await page.isVisible('#sBk') && await page.isVisible('#syncLine'), 'old icon: the button opens Your data');
  }
  /* back up here, then a new icon: nothing on the phone, sign in, restore */
  await page.evaluate(async () => { const s = CP.app.st(); CP.riders.add('Mia', { birth: 2016 }); s.theme = 'light'; CP.app.save(); await CP.store.putRide({ id: 'r1', who: 'me', start: Date.now() - 9e6, name: 'Loop', dist: 9000, timer: 1500, pts: [], points: [], laps: [] }).catch(() => {}); const r = CP.nav.make(Array.from({ length: 40 }, (_, i) => [49.9, -97.2 + i * 0.001, 240]), { name: 'River loop', src: 'draw' }); r.id = 'x1'; await CP.store.putRoute(r); await CP.sync.run(); });
  await page.tap('#sBk'); await page.waitForFunction(() => /Last backup/.test(document.querySelector('#bkSmall').textContent)); log(/Rides saved to the cloud/.test(await page.textContent('#syncLine')), 'old icon: Ride sync says the rides are saved', await page.textContent('#syncLine'));
  await page.setViewportSize({ width: 393, height: 793 }); await setInsets(page, 0, 34); await go(page, 'settings'); await fire(page); log(!(await vis()), 'new icon: no card'); await setInsets(page, 0, 21, 59, 59); await page.setViewportSize({ width: 852, height: 393 }); await fire(page); log(!(await vis()), 'sideways: no card');
  await page.setViewportSize({ width: 393, height: 793 }); await setInsets(page, 59, 34); await page.evaluate(() => { __home = false; }); await fire(page); log(!(await vis()), 'Safari: no card'); log(!errs.length, 'old icon: no page errors', errs.join(' | ')); await ctx.close();
  const c2 = await browser.newContext({ viewport: { width: 393, height: 793 }, isMobile: true, hasTouch: true, extraHTTPHeaders: { 'x-test-ip': '10.21.3.1' } }); await c2.addInitScript(iphone); const q = await c2.newPage(); openParts(q); await setInsets(q, 0, 34); await q.goto(site.url + '/', { waitUntil: 'networkidle' }); if (await q.$('#wcGo')) await q.tap('#wcGo');
  await q.fill('#siEmail', 'icon@example.com'); await q.tap('#siGo'); await q.waitForSelector('#siCode'); await q.fill('#siCode', /code is (\d{6})/.exec(await q.textContent('#siBox'))[1]); await q.waitForSelector('.tabs'); await q.waitForTimeout(2500);
  await q.tap('.tab[data-v="settings"]'); await q.tap('#sRs'); await q.waitForSelector('#rsOk'); await q.tap('#rsOk'); await q.waitForTimeout(500);
  const r = await q.evaluate(async () => ({ riders: CP.riders.list().map(CP.riders.name).join(), theme: CP.app.st().theme, rides: (await CP.store.listMeta()).length, routes: (await CP.store.listRoutes()).length })); log(/Mia/.test(r.riders) && r.theme === 'light' && r.rides === 1, 'new icon: sign in and restore bring back riders, settings and rides', JSON.stringify(r)); log(r.routes === 0, 'new icon: saved routes do not come back (the card must keep saying so)', JSON.stringify(r)); await c2.close();
}
if (only.includes('E') && process.env.OLD) { /* E. updating from the build people have now, on an old icon */
  await installBuild(site.DB, process.env.OLD); await new Promise(r => setTimeout(r, 16000)); const { page, ctx, errs } = await open('upd2@example.com', 393, 793); const b0 = await page.evaluate(() => __CP.APP.build); await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForTimeout(500);
  await installBuild(site.DB, DIST); await page.waitForTimeout(16000); await page.tap('.tab[data-v="settings"]'); await page.tap('#sUpd'); await page.waitForFunction(b => window.__CP && __CP.APP.build !== b, b0, { timeout: 20000 }); await page.waitForSelector('.tabs'); await page.waitForTimeout(700);
  const r = await page.evaluate(() => ({ b: __CP.APP.build, bottom: document.querySelector('.tabs').getBoundingClientRect().bottom, wel: !!document.querySelector('#welcome.on'), short: document.documentElement.classList.contains('short'), ah: document.documentElement.style.getPropertyValue('--ah') })); log(r.bottom <= 793 && !r.wel && r.short && !r.ah, 'update from ' + b0 + ' to ' + r.b + ': the tabs end inside 793, still signed in, no welcome card', JSON.stringify(r)); const t = await topRule(page); log(!t, 'update: the top bar is right', t);
  await go(page, 'settings'); log(await page.isVisible('#oldIcon'), 'update: Settings shows the card for the old icon'); log(!errs.length, 'update: no page errors', errs.join(' | ')); await ctx.close();
}
if (only.includes('F')) { /* F. adding the icon again from Safari: iOS reads the status bar setting from the page Safari has, which can be a saved copy */
  const tmp = fs.mkdtempSync('/tmp/cp-iostop-'), J = JSON.parse(fs.readFileSync(path.join(DIST, 'app.json'), 'utf8')), RULE = /^.*u\.pathname === '\/index\.html'.*\n/m;
  const make = (name, f) => { const d = path.join(tmp, name), j = f(JSON.parse(JSON.stringify(J).replaceAll(J.build, name))); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'app.json'), JSON.stringify(j).replace(/[\u007f-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))); fs.writeFileSync(path.join(d, 'build.txt'), name + '\n'); return d; };
  /* the old build: see-through status bar, and a service worker that answers /index.html from its copy (or the real one, with OLD) */
  const old = process.env.OLD || make('cp-test-old', j => { j.html = j.html.replace('status-bar-style" content="default"', 'status-bar-style" content="black-translucent"'); j.sw = j.sw.replace(RULE, ''); return j; }), next = make('cp-test-next', j => j);
  const run = async (n, start, second) => {   // start: the address opened at first; second: the one opened after the update
    await installBuild(site.DB, old); await new Promise(r => setTimeout(r, 16000)); const ctx = await browser.newContext({ viewport: { width: 393, height: 793 }, isMobile: true, hasTouch: true }), page = await ctx.newPage();
    const see = async r => ({ bar: await page.evaluate(() => document.querySelector('meta[name=apple-mobile-web-app-status-bar-style]').content), build: await page.evaluate(() => __CP.APP.build), saved: r.fromServiceWorker(), text: await page.evaluate(() => (document.querySelector('#welcome.on') || document.querySelector('#app')).innerText) }), show = o => JSON.stringify({ bar: o.bar, build: o.build, saved: o.saved });
    let o = await see(await page.goto(site.url + start)); await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForTimeout(800); const was = o.build; o = await see(await page.reload()); log(o.bar === 'black-translucent' && (o.saved || start !== '/'), n + ' 1. the old build: see-through', show(o));
    await installBuild(site.DB, DIST); await page.waitForTimeout(16000); o = await see(await page.goto(site.url + second)); log(o.bar === 'black-translucent' && o.saved && o.build === was, n + ' 2. new build out, site opened: still the saved copy, see-through (an icon added now would be wrong)', show(o));
    await page.waitForTimeout(10000); o = await see(await page.reload()); log(o.bar === 'default' && o.build === J.build, n + ' 3. after 10 seconds and a reload: the new setting', show(o)); log(o.text.includes('Version ' + J.label + ' (' + J.build + ')'), n + ' 3. and the page shows the new version', o.text.slice(0, 300)); await page.screenshot({ path: SHOTS + '/readd.png' });
    o = await see(await page.goto(site.url + '/index.html')); log(!o.saved && o.bar === 'default', n + ' 4. /index.html comes from the server', show(o)); o = await see(await page.goto(site.url + '/')); log(o.saved && o.bar === 'default', n + ' 4. the normal address still opens from the phone (for no signal)', show(o));
    await installBuild(site.DB, next); await page.waitForTimeout(16000); o = await see(await page.goto(site.url + '/index.html')); log(!o.saved && o.build === 'cp-test-next', n + ' 5. from now on /index.html is new at once', show(o));
    await ctx.setOffline(true); await page.goto(site.url + '/'); log(await page.evaluate(() => !!document.querySelector('#app .logo, #welcome.on')), n + ' 6. no signal: the app still opens'); await ctx.close(); };
  await run('icon again:', '/', '/index.html');
}
console.log('\n' + (checks - fails) + '/' + checks + ' checks passed' + (fails ? ', ' + fails + ' FAILED' : ''));
await browser.close(); await site.close(); process.exit(fails ? 1 : 0);
