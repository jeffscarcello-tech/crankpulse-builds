// v0.12: the new map (OpenFreeMap drawn by MapLibre inside Leaflet), the fallback to the older map, and maps saved for riding
// with no signal, within OpenFreeMap's terms (each download started by the rider, at most 3,000 squares and 50 MB, at most
// 4 requests at a time). OpenFreeMap is a fake (rideKit.fakeOfm) whose map squares are all water, so a saved square that
// draws shows blue. Everything else is the real app, the real service worker and the real server code.
// Run: node tests/browser/v012.test.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { openPhone, signIn, layoutKit } from './rideKit.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(here, '..', '..', '..', 'dist'), SHOTS = process.env.SHOTS || '/tmp/cp-shots'; fs.mkdirSync(SHOTS, { recursive: true });
let fails = 0, checks = 0; const log = (ok, n, extra) => { checks++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok || !extra ? '' : '\n     ' + extra)); };
const { all3 } = layoutKit(log);

const site = await startSite(); await installBuild(site.DB, DIST);
const browser = await chromium.launch();
const VIEWS = [['se-portrait', 375, 667], ['std-portrait', 393, 852], ['max-landscape', 932, 430], ['desktop', 1280, 800]];
let ipn = 10; const nextIp = () => '10.12.0.' + (ipn++);
const tap = async (page, sel) => { await page.tap(sel); await page.waitForTimeout(80); };
const text = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent : null; }, sel);
const views = async (page, label, list) => { for (const v of list || VIEWS) { await page.setViewportSize({ width: v[1], height: v[2] }); await page.waitForTimeout(120); await all3(page, label + ' ' + v[0]); } await page.setViewportSize({ width: 393, height: 852 }); };
async function phone(email, w = 393, h = 852) {
  const st = await signIn(site, email, nextIp());
  const o = await openPhone(browser, site, st, w, h);
  await o.ctx.addInitScript(() => { window.__here = null; navigator.geolocation.getCurrentPosition = (ok, err) => setTimeout(() => window.__here ? ok({ timestamp: Date.now(), coords: { latitude: window.__here[0], longitude: window.__here[1], accuracy: 8 } }) : err({ code: 1 }), 30); });
  await o.page.goto(site.url + '/', { waitUntil: 'networkidle' }); await o.page.waitForTimeout(150);
  return Object.assign(o, { st, ofm: o.ctx.__ofm });
}
/* a route east from (49.9, -97.2), km long */
const K = 111320 * Math.cos(49.9 * Math.PI / 180);
/* a zigzag north and south, legs of 30 km, each leg 1.8 km east of the last: many map squares */
const zigzag = legs => { const o = []; for (let l = 0; l < legs; l++) for (let i = 0; i <= 75; i++) { const f = l % 2 ? 1 - i / 75 : i / 75; o.push([49.8 + f * 0.27, -97.6 + l * 0.025, 240]); } return o; };
const routePts = km => Array.from({ length: Math.round(km * 10) + 1 }, (_, i) => [49.9, -97.2 + (i * 100) / K, 240]);
async function makeRoute(page, name, km) {
  return page.evaluate(async ([n, pts]) => { const r = CP.nav.make(pts, { name: n, src: 'drawn' }); await CP.routes.save(r); return r.id; }, [name, Array.isArray(km) ? km : routePts(km)]);
}
async function openRoute(page, id) { await page.evaluate(i => { const r = CP.routes.state(); r.open = i; CP.app.go('routes'); }, id); await page.waitForSelector('#rvMap.leaflet-container', { timeout: 10000 }); await page.waitForTimeout(200); }
const baseKind = page => page.evaluate(async () => { const m = CP.routes.state().map; if (!m) return null; await m.ready; return m.base(); });
/* the colour in the middle of the route map: blue means a water map square drew */
const midColour = page => page.evaluate(async () => {
  const m = CP.routes.state().map; await m.ready; const lay = m.map._layers && Object.values(m.map._layers).find(l => l.getMaplibreMap); if (!lay) return null;
  const gm = lay.getMaplibreMap(); await new Promise(ok => { if (gm.loaded() && gm.areTilesLoaded()) ok(); else { gm.once('idle', ok); setTimeout(ok, 6000); } });
  await new Promise(ok => setTimeout(ok, 300));
  const c = gm.getCanvas(), g = c.getContext('webgl2') || c.getContext('webgl'); const px = new Uint8Array(4);
  return await new Promise(ok => { gm.once('render', () => { g.readPixels(c.width >> 1, c.height >> 1, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); ok([...px]); }); gm.triggerRepaint(); setTimeout(() => ok(null), 2000); });
});
const isBlue = px => !!px && px[2] > 180 && px[0] < 90;
const cacheKeys = page => page.evaluate(async () => { const c = await caches.open('cp-maps'); return (await c.keys()).map(r => r.url); });

/* ===================== A. the new map ===================== */
console.log('\n=== A. the map ===');
const J = await phone('jeffscarcello@gmail.com');
{
  const { page } = J;
  await page.evaluate(() => navigator.serviceWorker.ready); await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(300);
  log(await page.evaluate(() => !!navigator.serviceWorker.controller), 'A: the service worker controls the page');
  const RID = await makeRoute(page, 'Short loop', 3); J.short = RID;
  await openRoute(page, RID);
  log(await baseKind(page) === 'vector', 'A: the route map is the new map (OpenFreeMap drawn on the phone)');
  log(await page.$('#rvMap .leaflet-gl-layer canvas') !== null, 'A: drawn by MapLibre inside the Leaflet map (trail and markers stay as they were)');
  log(await page.$('#rvMap .cp-course') !== null, 'A: the route line still draws on top');
  const px = await midColour(page); log(isBlue(px), 'A: map squares draw (water is blue): ' + px);
  log(/OpenFreeMap/.test(await text(page, '#rvMap .leaflet-control-attribution') || ''), 'A: the map credit says OpenFreeMap: ' + (await text(page, '#rvMap .leaflet-control-attribution')));
  log([...J.ofm.refs].every(r => r === site.url + '/'), 'A: OpenFreeMap is told only which site asks (no page address): ' + [...J.ofm.refs].join(' '));
  const ks = await cacheKeys(page); log(ks.some(k => /styles\/liberty$/.test(k)) && ks.some(k => /\/planet$/.test(k)), 'A: the map style and description are kept for no signal');
  log(!ks.some(k => /cp-tiles\.invalid\/t\//.test(k)), 'A: just looking at a map saves no map squares');
  await page.screenshot({ path: SHOTS + '/v012-map.png' });
}

/* ===================== B. the fallbacks ===================== */
console.log('\n=== B. fallbacks ===');
{
  const { page } = J;
  await page.evaluate(() => { CP.ride.cfg().mapSimple = true; CP.app.save(); });
  await openRoute(page, J.short);
  log(await baseKind(page) === 'simple' && await page.$('#rvMap img.leaflet-tile') !== null, 'B: Simple map on: the older picture map');
  await page.evaluate(() => { CP.ride.cfg().mapSimple = false; CP.app.save(); });
  /* a new phone that has never seen the map, with OpenFreeMap not answering: the older map, no errors */
  const N = await phone('kid1@example.com'); N.ofm.mode = 'down';
  const id = await makeRoute(N.page, 'No map yet', 2); await openRoute(N.page, id);
  log(await baseKind(N.page) === 'simple', 'B: OpenFreeMap not answering and nothing saved: the older map');
  log(N.errs.length === 0, 'B: no errors on that phone: ' + N.errs.join(' | '));
  /* no WebGL: the older map */
  const W = await phone('kid2@example.com'); await W.ctx.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, o) { return /webgl/.test(t) ? null : g.call(this, t, o); }; });
  await W.page.reload({ waitUntil: 'networkidle' }); const id2 = await makeRoute(W.page, 'Old phone', 2); await openRoute(W.page, id2);
  log(await baseKind(W.page) === 'simple', 'B: a phone without WebGL: the older map');
  await N.ctx.close(); await W.ctx.close();
}

/* ===================== C. save a route's map ===================== */
console.log('\n=== C. a route map for no signal ===');
const waitSaved = (page, ms = 60000) => page.waitForFunction(() => !CP.offmap.busy(), null, { timeout: ms });
{
  const { page, ofm } = J;
  await openRoute(page, J.short);
  const line = await text(page, '#ofRoute');
  log(/Save this map for no signal/.test(line) && /map squares, one download/.test(line), 'C: the route page offers to save its map: ' + line);
  const parts = await page.evaluate(id => CP.routes.get(id).then(r => CP.offmap.routeParts(r.pts).map(p => p.length)), J.short);
  log(parts.length === 1 && parts[0] > 15 && parts[0] <= 3000, 'C: a 3 km route is one download of ' + parts[0] + ' squares');
  await tap(page, '#ofRoute'); await page.waitForSelector('[data-ofp="1"]');
  await all3(page, 'C route map sheet');
  ofm.tiles = 0; ofm.seen = []; ofm.most = 0; ofm.delay = 15; ofm.refs.clear();
  await tap(page, '[data-ofp="1"]'); await page.waitForSelector('#ofProg');
  await page.waitForTimeout(150); await all3(page, 'C saving sheet');
  await page.screenshot({ path: SHOTS + '/v012-saving.png' });
  await waitSaved(page);
  const uniq = new Set(ofm.seen);
  log(ofm.most <= 4 && ofm.most >= 2, 'C: at most 4 map squares are asked for at a time (most at once: ' + ofm.most + ')');
  log(uniq.size === ofm.seen.length, 'C: no square is asked for twice');
  log(ofm.seen.length <= parts[0] && ofm.seen.length >= parts[0] - 8, 'C: ' + ofm.seen.length + ' of ' + parts[0] + ' squares fetched (any already saved are not fetched again)');
  log(ofm.seen.every(k => +k.split('/')[0] <= 14), 'C: zoom 0 to 14 only (closer zooms use the zoom 14 squares)');
  log([...ofm.refs].every(r => r === site.url + '/'), 'C: each request says which site asks (their terms for web apps)');
  const L = await page.evaluate(() => CP.offmap.list());
  log(L.length === 1 && L[0].rid === J.short && L[0].n === parts[0] && L[0].bytes > 0, 'C: the saved map is listed: ' + JSON.stringify(L[0]).slice(0, 160));
  const ks = await cacheKeys(page);
  log(ks.filter(k => /cp-tiles\.invalid\/t\//.test(k)).length === parts[0], 'C: every square of the route is kept (' + parts[0] + ')');
  log(ks.some(k => /sprites\/ofm_f384\/ofm\.json$/.test(k)) && ks.some(k => /sprites\/ofm_f384\/ofm@2x\.png$/.test(k)), 'C: the map symbols are kept');
  log(ks.some(k => /fonts\/Noto%20Sans%20Regular\/0-255\.pbf$/.test(k)), 'C: the map letters are kept');
  log(/✅ Map saved for no signal/.test(await text(page, '#ofRoute')) && /1 of 1 part saved/.test(await text(page, '#ofRoute')), 'C: the route page says the map is saved: ' + await text(page, '#ofRoute'));
}

/* ===================== D. with no signal ===================== */
console.log('\n=== D. no signal ===');
{
  const { page, ofm } = J;
  ofm.mode = 'down'; ofm.tiles = 0;
  await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(400);
  await openRoute(page, J.short);
  log(await baseKind(page) === 'vector', 'D: with no signal the new map still opens (style from the saved copy)');
  const px = await midColour(page); log(isBlue(px), 'D: the saved squares draw with no signal (blue water): ' + px);
  /* a place with nothing saved: blank but no errors */
  const id = await makeRoute(page, 'Far away', 2);
  await page.evaluate(async i => { const r = await CP.routes.get(i); r.pts = r.pts.map(p => [p[0] + 1, p[1] + 1, p[2]]); await CP.routes.save(r); }, id);
  await openRoute(page, id); await page.waitForTimeout(800);
  log(await baseKind(page) === 'vector' && J.errs.length === 0, 'D: where nothing is saved the map is blank, with no errors: ' + J.errs.join(' | '));
  await page.evaluate(i => CP.routes.del(i), id);
  ofm.mode = 'up';
  log(await page.evaluate(() => CP.offmap.list().length) === 1, 'D: saved maps stay after the app reloads');
}

/* the whole phone offline, app reloaded: the app, the map code, the style and the squares all come from what is saved */
{
  const { page, ctx } = J;
  const lib = await page.evaluate(async () => { const c = await caches.open('cp-lib-6.23.1'); return (await c.keys()).map(r => new URL(r.url).pathname); });
  log(lib.length === 4 && lib.includes('/maplibre-gl.mjs') && lib.includes('/maplibre-gl-worker.mjs'), 'D: the map code is kept by its version, across app updates: ' + lib.join(', '));
  const head = fs.readFileSync(path.join(here, '..', '..', 'vendor', 'maplibre-gl.mjs'), 'utf8').slice(0, 200);
  log(/v6\.23\.1\//.test(head), 'D: the kept version matches the MapLibre file');
  await ctx.setOffline(true);
  await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(500);
  await openRoute(page, J.short);
  log(await baseKind(page) === 'vector', 'D: phone fully offline, app reopened: the new map opens');
  const px = await midColour(page); log(isBlue(px), 'D: and the saved squares draw: ' + px);
  await ctx.setOffline(false); await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(300);
}

/* closing a map in the middle of a zoom (leaving the screen while it animates) must not throw */
{
  const { page, errs } = J; const e0 = errs.length;
  for (let k = 0; k < 6; k++) {
    await page.evaluate(async k => { const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:300px;height:300px'; document.body.appendChild(el);
      const m = await CP.map.create(el, {}); const b = await m.ready; m.map.setView([49.9, -97.2], 13); await new Promise(r => setTimeout(r, 150));
      /* the zoom animation's end arrives, and the screen is left before the next frame (what the tour once hit) */
      if (k < 3 && b.layer._transitionEnd) b.layer._transitionEnd({}); else m.map.setZoom(k % 2 ? 11 : 15, { animate: true });
      await new Promise(r => setTimeout(r, k < 3 ? 0 : k * 40)); m.destroy(); el.remove(); }, k);
    await page.waitForTimeout(400);
  }
  log(errs.length === e0, 'D: closing a map in the middle of a zoom gives no error: ' + errs.slice(e0).join(' | '));
}

/* ===================== E. a long route: parts ===================== */
console.log('\n=== E. a long route ===');
{
  const { page, ofm } = J;
  const LID = await makeRoute(page, 'Long ride', zigzag(140)); J.long = LID;
  const parts = await page.evaluate(id => CP.routes.get(id).then(r => CP.offmap.routeParts(r.pts).map(p => p.length)), LID);
  log(parts.length >= 2 && parts.every(n => n <= 3000), 'E: a 4,200 km zigzag is ' + parts.length + ' downloads, each at most 3,000 squares: ' + parts.join(', '));
  /* every zoom 14 square along the route is in some part */
  const cover = await page.evaluate(id => CP.routes.get(id).then(r => { const P = CP.offmap.routeParts(r.pts); const all = new Set(); P.forEach(p => p.forEach(t => all.add(t.join('/')))); const z = 14, n = 1 << z; const miss = r.pts.filter(p => { const x = Math.floor((p[1] + 180) / 360 * n), la = p[0] * Math.PI / 180, y = Math.floor((1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2 * n); return !all.has(z + '/' + x + '/' + y); }); return miss.length; }), LID);
  log(cover === 0, 'E: every point of the route is covered by a saved square at zoom 14');
  await openRoute(page, LID);
  log(new RegExp('A long route: ' + parts.length + ' downloads').test(await text(page, '#ofRoute')), 'E: the route page says it needs ' + parts.length + ' downloads');
  await tap(page, '#ofRoute'); await page.waitForSelector('[data-ofp="2"]');
  log((await page.$$('[data-ofp]')).length === parts.length, 'E: one button per part, each started by the rider');
  await all3(page, 'E parts sheet');
  ofm.delay = 0; ofm.tiles = 0;
  await tap(page, '[data-ofp="1"]'); await waitSaved(page, 120000); await page.waitForTimeout(200);
  log(ofm.tiles <= 3000, 'E: part 1 asked for ' + ofm.tiles + ' squares (at most 3,000)');
  log(await page.evaluate(() => !!document.querySelector('[data-ofp="2"]')), 'E: after part 1 the sheet is back, part 2 not started by itself');
  log(/Saved/.test(await text(page, '[data-ofp="1"]')) && /Save$/.test((await text(page, '[data-ofp="2"]')).trim()), 'E: part 1 saved, part 2 still to do');
  await tap(page, '#ofRNo'); await page.waitForTimeout(150);
  log(new RegExp('1 of ' + parts.length + ' parts saved').test(await text(page, '#ofRoute')), 'E: the route page: 1 of ' + parts.length + ' parts saved');
}

/* ===================== F. the area around me, sizes, Stop, 50 MB ===================== */
console.log('\n=== F. around me ===');
{
  const { page, ofm } = J;
  await page.evaluate(() => CP.app.go('settings')); await page.waitForSelector('#sfOff');
  log(/2 saved/.test(await text(page, '#sfOff')), 'F: Settings shows how many maps are saved: ' + await text(page, '#sfOff'));
  await tap(page, '#sfOff'); await page.waitForSelector('#ofHere');
  await all3(page, 'F maps sheet'); await views(page, 'F maps sheet', VIEWS.slice(0, 2)); await page.screenshot({ path: SHOTS + '/v012-settings.png' });
  log((await page.$$('[data-ofd]')).length === 2, 'F: both saved maps are listed with a delete button');
  const sizes = await page.evaluate(() => [2000, 5000, 10000, 20000].map(m => CP.offmap.areaTiles(49.9, -97.2, m).length));
  log(sizes.every(n => n <= 3000), 'F: every size fits one download here: ' + sizes.join(', '));
  log(await page.evaluate(() => CP.offmap.areaTiles(70, 20, 20000).length) > 3000, 'F: 20 km far north is too many squares');
  /* too big: refused before anything is asked for */
  await page.evaluate(() => { window.__here = [70, 20]; }); await tap(page, '[data-ofa="20000"]'); ofm.tiles = 0;
  await tap(page, '#ofHere'); await page.waitForTimeout(300);
  log(/Too big for one download/.test(await text(page, '#ofErr')) && ofm.tiles === 0, 'F: too big is refused before asking for anything: ' + await text(page, '#ofErr'));
  /* Stop part way: nothing kept */
  await page.evaluate(() => { window.__here = [51.5, -99]; }); await tap(page, '[data-ofa="5000"]');
  ofm.delay = 400; ofm.tiles = 0; const before = (await cacheKeys(page)).length;
  await tap(page, '#ofHere'); await page.waitForFunction(() => document.querySelector('#ofProg') && /of/.test(document.querySelector('#ofProg').textContent), null, { timeout: 10000 }).catch(async e => { console.log('DEBUG', await text(page, '#sheetBody'), '|', await text(page, '#toast'), J.errs); throw e; });
  await page.waitForTimeout(400); await tap(page, '#ofStop'); await waitSaved(page);
  log(await page.evaluate(() => CP.offmap.list().length) === 2, 'F: Stop: the part-done map is not listed');
  log(/Stopped/.test(await text(page, '#toast')), 'F: says it stopped: ' + await text(page, '#toast'));
  /* a real save of 2 km around me */
  ofm.delay = 0; await page.waitForSelector('#ofHere'); await page.evaluate(() => { window.__here = [49.95, -97.3]; }); await tap(page, '[data-ofa="2000"]'); await tap(page, '#ofHere'); await waitSaved(page); await page.waitForTimeout(200);
  const L = await page.evaluate(() => CP.offmap.list()); const a = L.find(m => m.kind === 'area');
  log(a && a.r === 2000 && /Around 49\.950, -97\.300 \(2 km\)/.test(a.name), 'F: the area is saved and named: ' + (a && a.name));
  log((await page.$$('[data-ofd]')).length === 3, 'F: the list shows it');
  /* 50 MB: big squares stop the download at the limit and keep what fits */
  ofm.pad = 220000; await page.evaluate(() => { window.__here = [50.3, -96.6]; }); await tap(page, '[data-ofa="10000"]');
  const n10 = await page.evaluate(() => CP.offmap.areaTiles(50.3, -96.6, 10000).length);
  await tap(page, '#ofHere'); await waitSaved(page, 180000); await page.waitForTimeout(200); ofm.pad = 0;
  const big = (await page.evaluate(() => CP.offmap.list())).find(m => m.lat === 50.3);
  log(big && big.full === true && big.bytes <= 50 * 1048576 && big.bytes > 45 * 1048576 && big.n < n10, 'F: stopped at 50 MB (' + (big && (big.bytes / 1048576).toFixed(1)) + ' MB, ' + (big && big.n) + ' of ' + n10 + ' squares) and says so');
  log(/stopped at 50 MB/.test(await text(page, '#sheetBody')), 'F: the list says it stopped at 50 MB');
  /* delete: only squares no other saved map uses */
  const keysBefore = (await cacheKeys(page)).filter(k => /\/t\//.test(k)).length;
  await page.evaluate(id => document.querySelector('[data-ofd="' + id + '"]').click(), big.id); await page.waitForTimeout(800);
  const keysAfter = (await cacheKeys(page)).filter(k => /\/t\//.test(k)).length;
  log(keysAfter < keysBefore && (await page.evaluate(() => CP.offmap.list().length)) === 3, 'F: delete removes that map (' + keysBefore + ' to ' + keysAfter + ' squares)');
  const shared = await page.evaluate(async () => { const c = await caches.open('cp-maps'); const L = CP.offmap.list(); let miss = 0; for (const m of L) { const ks = await (await c.match('https://cp-tiles.invalid/a/' + m.id)).json(); for (const k of ks) if (!(await c.match(k))) miss++; } return miss; });
  log(shared === 0, 'F: the other saved maps keep all their squares (shared low-zoom squares too)');
  await tap(page, '#ofSimple'); log((await page.evaluate(() => CP.ride.cfg().mapSimple)) === true && /On/.test(await text(page, '#ofSimple')), 'F: Simple map can be turned on here');
  await tap(page, '#ofSimple'); await tap(page, '#ofOk');
}

/* ===================== G. route delete of its saved map, help ===================== */
console.log('\n=== G. delete and help ===');
{
  const { page } = J;
  await openRoute(page, J.long); await tap(page, '#ofRoute'); await page.waitForSelector('#ofRDel');
  await tap(page, '#ofRDel'); await page.waitForFunction(id => !CP.offmap.list().some(m => m.rid === id), J.long, { timeout: 30000 }).catch(() => {});
  log(!(await page.evaluate(id => CP.offmap.list().some(m => m.rid === id), J.long)), 'G: Delete the saved map on the route');
  await tap(page, '#ofRNo');
  const H = await page.evaluate(() => JSON.stringify(CP.help.sections()));
  log(/Maps for no signal/.test(H) && /3,000 map squares/.test(H) && /Simple map/.test(H), 'G: help explains maps for no signal and Simple map');
}

console.log('\n' + (checks - fails) + '/' + checks + ' checks passed');
log(J.errs.length === 0, 'no errors on the main phone: ' + J.errs.join(' | '));
await browser.close(); process.exit(fails ? 1 : 0);
