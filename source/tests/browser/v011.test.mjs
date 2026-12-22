// v0.11: weather and wind, stops along the way, easy routes and what the way is like, race your best time,
// keep the group together (two phones), riding area for kids. The outside services (Open-Meteo, Overpass,
// openrouteservice, push) are fakes in this process; everything else is the real app and the real server code.
// Run: node tests/browser/v011.test.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { openPhone, signIn, layoutKit } from './rideKit.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(here, '..', '..', '..', 'dist'), SHOTS = process.env.SHOTS || '/tmp/cp-shots'; fs.mkdirSync(SHOTS, { recursive: true });
let fails = 0, checks = 0; const log = (ok, n, extra) => { checks++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok || !extra ? '' : '\n     ' + extra)); };
const { all3 } = layoutKit(log);
const T0 = Date.UTC(2026, 11, 20, 15, 0, 0);

/* ---- the fake outside services ---- */
const calls = { wx: [], st: [], ors: [] };
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => {
  u = String(u);
  if (u.startsWith('https://api.open-meteo.com/')) {
    calls.wx.push(u); const t0 = T0 / 1000;
    return new Response(JSON.stringify({ current: { time: t0, temperature_2m: 18.4, weather_code: 2, wind_speed_10m: 22, wind_direction_10m: 270, wind_gusts_10m: 34 },
      hourly: { time: Array.from({ length: 12 }, (_, i) => t0 + i * 3600), temperature_2m: [18, 18, 17, 16, 15, 15, 14, 13, 13, 12, 12, 11], precipitation_probability: [5, 70, 80, 20, 0, 0, 0, 0, 0, 0, 0, 0], precipitation: [0, 1.1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0], weather_code: [2, 61, 63, 3, 1, 0, 0, 0, 0, 0, 0, 0], wind_speed_10m: Array(12).fill(20), wind_direction_10m: Array(12).fill(260) } }), { status: 200 });
  }
  if (u.startsWith('https://overpass-api.de/')) {
    calls.st.push(decodeURIComponent(String(o.body).slice(5)));
    /* along the test route (east from 49.9,-97.2): a toilet at ~1 km, water at ~2 km, a playground 40 m off at ~3 km; a café 600 m away (not near) */
    return new Response(JSON.stringify({ elements: [
      { type: 'node', lat: 49.9002, lon: -97.186, tags: { amenity: 'toilets', name: 'Park toilets' } },
      { type: 'node', lat: 49.8999, lon: -97.172, tags: { amenity: 'drinking_water' } },
      { type: 'way', center: { lat: 49.9004, lon: -97.158 }, tags: { leisure: 'playground', name: 'Duck Pond Playground' } },
      { type: 'node', lat: 49.9055, lon: -97.17, tags: { amenity: 'cafe', name: 'Far Café' } }] }), { status: 200 });
  }
  if (u.startsWith('https://api.heigit.org/openrouteservice/')) {
    const q = JSON.parse(o.body); calls.ors.push(q); const C = q.coordinates, coords = [];
    C.forEach((c, i) => { if (!i) { coords.push([c[0], c[1], 240]); return; } const a = C[i - 1]; for (let k = 1; k <= 8; k++) coords.push([a[0] + (c[0] - a[0]) * k / 8, a[1] + (c[1] - a[1]) * k / 8, 240]); });
    return new Response(JSON.stringify({ features: [{ geometry: { coordinates: coords }, properties: { summary: { distance: 1500 }, segments: [{ steps: [{ type: 11, name: 'Path', way_points: [0, 0] }, { type: 10, name: '', way_points: [coords.length - 1, coords.length - 1] }] }],
      extras: { surface: { values: [], summary: [{ value: 3, distance: 1000, amount: 66.7 }, { value: 8, distance: 500, amount: 33.3 }] }, waytypes: { values: [], summary: [{ value: 6, distance: 900, amount: 60 }, { value: 3, distance: 450, amount: 30 }, { value: 2, distance: 150, amount: 10 }] } } } }] }), { status: 200 });
  }
  return realFetch(u, o);
};

const site = await startSite(); site.env.ORS_KEY = 'test-ors'; await installBuild(site.DB, DIST);
const browser = await chromium.launch();
const VIEWS = [['se-portrait', 375, 667], ['std-portrait', 393, 852], ['max-landscape', 932, 430], ['desktop', 1280, 800]];
let ipn = 10; const nextIp = () => '10.11.0.' + (ipn++);
const tap = async (page, sel) => { await page.tap(sel); await page.waitForTimeout(80); };
const text = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent : null; }, sel);
const visible = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return !!e && !e.hidden && e.offsetParent !== null; }, sel);
const sheetOpen = page => page.evaluate(() => document.querySelector('#sheet').style.display === 'flex');
const api = (tok, p, body) => realFetch(site.url + p, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json', 'x-test-ip': nextIp() }, body: body ? JSON.stringify(body) : undefined }).then(r => r.json());
async function phone(email, name) {
  const st = await signIn(site, email, nextIp());
  await realFetch(site.url + '/api/me/profile', { method: 'POST', headers: { Authorization: 'Bearer ' + st.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) }); st.user.name = name;
  const o = await openPhone(browser, site, st, 393, 852);
  await o.ctx.addInitScript(t => { window.__t = t; window.__cpNow = () => window.__t; window.__spoken = []; window.__alerts = [];
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel() {}, get speaking() { return false; }, speak(u) { window.__spoken.push(u.text); } } }); window.SpeechSynthesisUtterance = function (t) { this.text = t; };
    window.__here = null; navigator.geolocation.getCurrentPosition = (ok, err) => setTimeout(() => window.__here ? ok({ timestamp: window.__t, coords: { latitude: window.__here[0], longitude: window.__here[1], accuracy: 8 } }) : err({ code: 1 }), 30); }, T0);
  o.page.on('request', r => { if (r.url().endsWith('/api/alert') && r.method() === 'POST') o.page.evaluate(b => window.__alerts.push(JSON.parse(b)), r.postData()).catch(() => {}); });
  await o.page.goto(site.url + '/', { waitUntil: 'networkidle' }); await o.page.waitForTimeout(150); return Object.assign(o, { st });
}
const views = async (page, label, list) => { for (const v of list || VIEWS) { await page.setViewportSize({ width: v[1], height: v[2] }); await page.waitForTimeout(120); await all3(page, label + ' ' + v[0]); } await page.setViewportSize({ width: 393, height: 852 }); await page.waitForTimeout(60); };
const cfg = page => page.evaluate(() => JSON.parse(JSON.stringify(CP.ride.cfg())));
const said = page => page.evaluate(() => window.__spoken.slice());
/* fixes going east from (49.9, -97.2) at v m/s, one a second, from time t0 and distance x0 (m) */
const K = 111320 * Math.cos(49.9 * Math.PI / 180);
const east = (t0, n, v, x0 = 0, lat = 49.9) => Array.from({ length: n }, (_, i) => ({ t: t0 + i * 1000, lat, lon: -97.2 + (x0 + i * v) / K, alt: 240, acc: 5, spd: v }));
const feed = (page, arr, every = 1) => page.evaluate(([a, e]) => { a.forEach((f, i) => { window.__t = f.t; window.__cpNow = () => f.t; window.__feed(f); if (i % e === 0) window.CP.ride.tick(); }); window.CP.ride.tick(); window.__cpNow = () => window.__t; }, [arr, every]);
const toRide = async page => { await page.evaluate(() => CP.app.go('ride')); await page.waitForTimeout(150); };
async function startRide(page, f0) { await page.evaluate(f => { window.__t = f.t - 2000; window.__cpNow = () => window.__t; window.__feed(Object.assign({}, f, { t: f.t - 2000 })); }, f0); await tap(page, '#rStart'); await page.waitForSelector('#rCtl #cS'); }
async function saveRide(page) { await tap(page, '#cS'); await page.waitForSelector('#sSave'); await tap(page, '#sSave'); await page.waitForTimeout(500); }
const gpx = pts => '<?xml version="1.0"?><gpx version="1.1" creator="t"><trk><name>East path</name><trkseg>' + pts.map(p => '<trkpt lat="' + p[0] + '" lon="' + p[1] + '"><ele>240</ele></trkpt>').join('') + '</trkseg></trk></gpx>';
const ROUTE = Array.from({ length: 51 }, (_, i) => [49.9, +(-97.2 + i * 100 / K).toFixed(6)]);   // 5 km east
const gpxPath = path.join(SHOTS, 'v011-east.gpx'); fs.writeFileSync(gpxPath, gpx(ROUTE));

const J = await phone('jeff11@example.com', 'Jeff');
const { page, errs } = J;

/* ===================== A. weather before and during the ride ===================== */
console.log('\n=== A. weather and wind ===');
let RID;
{
  await toRide(page);
  await page.evaluate(f => { window.__feed(f); }, { t: T0, lat: 49.9, lon: -97.2, alt: 240, acc: 5, spd: 0 }); await page.waitForTimeout(600);
  log(await visible(page, '#wxGo'), 'A: the Ride tab shows the weather once there is a location');
  const wl = await text(page, '#wxGo');
  log(/18° · wind 22 km\/h from the west/.test(wl), 'A: temperature and wind: ' + wl);
  log(/Rain likely at 16:00 \(70%\)/.test(wl), 'A: rain in the next hours, with the chance: ' + wl);
  log(calls.wx.length === 1 && /latitude=49\.90&longitude=-97\.20/.test(calls.wx[0]), 'A: one call, only a rounded place: ' + calls.wx[0]);
  await tap(page, '#wxGo'); await page.waitForSelector('#wxOk');
  const rows = await page.$$eval('.wxl .item', a => a.map(x => x.textContent));
  log(rows.length === 10 && rows[1].includes('70%') && rows[0].includes('18°'), 'A: the weather sheet lists the hours: ' + rows.slice(0, 2).join(' | '));
  log((await text(page, '#sheetBody')).includes('Open-Meteo.com (CC BY 4.0)'), 'A: says where the weather comes from (their licence asks for it)');
  await views(page, 'A weather sheet'); await page.screenshot({ path: SHOTS + '/v011-weather.png' });
  await tap(page, '#wxOk'); log(!(await sheetOpen(page)), 'A: Done closes it');
  await page.evaluate(() => { const s = CP.ride.cfg(); s.pages.road = [{ t: 'fields', n: 4, f: ['wind', 'air', 'nextStop', 'vsBest'] }]; s.profile = 'road'; CP.app.save(); }); await toRide(page);
  await startRide(page, east(T0 + 2000, 1, 6)[0]);
  await feed(page, east(T0 + 2000, 120, 6), 5);
  const wind = await text(page, '.cell[data-f="wind"] .vl span'), air = await text(page, '.cell[data-f="air"] .vl span');
  log(wind === 'Tail 22', 'A: riding east with a west wind: Tail 22: ' + wind);
  log(air === '18', 'A: air temperature 18: ' + air);
  log((await text(page, '.cell[data-f="vsBest"] .vl span')) === '–' || (await text(page, '.cell[data-f="vsBest"] .vl span')) === '—' || (await text(page, '.cell[data-f="vsBest"] .vl span')).length <= 2, 'A: no route: Vs your best is blank');
  /* rain within 45 minutes: at 16:00 (70%), so at 15:20 the warning comes */
  await feed(page, east(T0 + 20 * 60000, 30, 6, 720), 3);
  const al = await page.evaluate(() => [...document.querySelectorAll('#rAlert')].map(e => e.textContent).join('') + ' ' + (window.__lastAlert || ''));
  const sp = await said(page);
  log(sp.some(s => /Rain is likely in about 40 minutes/.test(s)), 'A: a rain warning is spoken 40 minutes ahead: ' + sp.filter(s => /Rain/.test(s)).join(' | '));
  await feed(page, east(T0 + 30 * 60000, 20, 6, 900), 3);
  log((await said(page)).filter(s => /Rain/.test(s)).length === 1, 'A: and only once a ride');
  log(calls.wx.length <= 2, 'A: the weather is not asked again and again: ' + calls.wx.length + ' calls');
  log(calls.st.length >= 1 && /\(49\.880,-97\.230,49\.920,-97\.170\)/.test(calls.st[0]), 'A: riding free, the stops around you are asked once for a box: ' + (calls.st[0] || '').slice(0, 90));
  await page.evaluate(() => { window.CP.ride.state().pg = 0; });
  await saveRide(page);
}

/* ===================== B. routes: easy routes, what the way is like, stops along it ===================== */
console.log('\n=== B. routes ===');
{
  await page.evaluate(() => CP.app.go('routes')); await page.waitForSelector('#rtEasy');
  log((await text(page, '#rtEasy .r')) === 'Off', 'B: Easy routes starts Off');
  await tap(page, '#rtEasy'); log((await cfg(page)).easyRoutes === true && (await text(page, '#rtEasy .r')) === 'On', 'B: Easy routes turns On and is saved');
  await views(page, 'B routes list', VIEWS.slice(0, 2));
  /* a drawn road route: the server is asked for an easy route and says what it is made of */
  await page.evaluate(async () => { const R = CP.routes; const j = await R.roadCall({ pts: [[49.9, -97.2], [49.9, -97.19]] }); const x = CP.nav.road(j); const r = CP.nav.make(x.pts, { name: 'Easy path', src: 'drawn', cues: x.cues, road: true, mix: x.mix, easy: true }); await R.save(r); R.state().open = r.id; CP.app.go('routes'); });
  const q = calls.ors[calls.ors.length - 1];
  log(q.preference === 'recommended' && q.options.profile_params.weightings.steepness_difficulty === 0 && q.extra_info.join() === 'surface,waytype', 'B: an easy route asks for bike paths, flat, and the surface');
  await page.waitForSelector('#rvMix');
  const mx = await text(page, '#rvMix');
  log(/60% on bike paths and paths · 0% on main roads|60% on bike paths and paths · no main roads/.test(mx) && /67% smooth/.test(mx), 'B: what the way is like: ' + mx.slice(0, 120));
  log(/Bike paths 60%/.test(mx) && /Streets 30%/.test(mx) && /Asphalt 67%/.test(mx) && /Compacted gravel 33%/.test(mx), 'B: by type of way and surface');
  log(/Made as an easy route/.test(mx), 'B: says it was made as an easy route');
  await views(page, 'B route with mix'); await page.evaluate(() => document.querySelector('#rvMix').scrollIntoView()); await page.waitForTimeout(150); await page.screenshot({ path: SHOTS + '/v011-mix.png' });
  await page.evaluate(() => { const r = CP.routes.state(); r.open = null; CP.app.go('routes'); });
  /* an imported route: stops along it */
  await page.waitForSelector('#rtFile', { state: 'attached' }); await page.setInputFiles('#rtFile', gpxPath); await page.waitForSelector('#rvUse'); await page.waitForTimeout(400);
  RID = await page.evaluate(() => CP.routes.state().open);
  await page.waitForSelector('[data-sk]', { timeout: 8000 });
  const kinds = await page.$$eval('[data-sk]', a => a.map(b => b.textContent.trim()));
  log(kinds.length === 7, 'B: 7 kinds of stop: ' + kinds.join(' / '));
  log(kinds[0].endsWith('Toilets 1') && kinds[1].endsWith('Drinking water 1') && kinds[2].endsWith('Playgrounds 1') && kinds[4].endsWith('Cafés 0'), 'B: counts within 150 m of the route (the far café is left out)');
  log(await page.evaluate(() => document.querySelectorAll('.cpm.mstop').length) === 3, 'B: 3 stops on the route map');
  log(!(await page.$('#rvMix')), 'B: an imported route has no surface card (no data)');
  await tap(page, '[data-sk="toilet"]');
  log(!(await cfg(page)).stopKinds.includes('toilet') && await page.getAttribute('[data-sk="toilet"]', 'aria-pressed') === 'false', 'B: tapping a kind hides it (saved)');
  log(await page.evaluate(() => document.querySelectorAll('.cpm.mstop').length) === 2, 'B: and takes it off the map');
  await tap(page, '[data-sk="toilet"]'); log((await cfg(page)).stopKinds.includes('toilet'), 'B: tap again shows it');
  log((await text(page, '#rvBest')) === '', 'B: never ridden: no best time yet');
  await views(page, 'B route with stops'); await page.evaluate(() => document.querySelector('#rvStops').scrollIntoView()); await page.waitForTimeout(150); await page.screenshot({ path: SHOTS + '/v011-stops.png' });
  await tap(page, '#rvUse'); await page.waitForTimeout(200);
}

/* ===================== C. race your best ===================== */
console.log('\n=== C. race your best ===');
{
  /* first ride of the route at 5 m/s: 1000 s */
  const T1 = T0 + 2 * 3600000;
  await toRide(page); await startRide(page, east(T1, 1, 5)[0]);
  await feed(page, east(T1, 300, 5), 10);
  const ns = await text(page, '.cell[data-f="nextStop"] .vl span');
  log(/^💧 0\.[45]/.test(ns), 'C: Next stop after 1.5 km: the water ~0.5 km on: ' + ns);
  await feed(page, east(T1 + 300000, 720, 5, 1500), 20);
  log((await said(page)).some(s => /finished the route/.test(s)), 'C: the first ride finishes the route');
  log((await text(page, '.cell[data-f="vsBest"] .vl span')).length <= 2, 'C: first time on the route: nothing to race');
  await saveRide(page);
  await page.evaluate(id => { const r = CP.routes.state(); r.open = id; CP.app.go('routes'); }, RID); await page.waitForTimeout(800);
  const best = await text(page, '#rvBest');
  log(/Your best: 16:[34]\d/.test(best), 'C: the route page shows the best time now: ' + best);
  await tap(page, '#rvUse').catch(() => {}); await page.waitForTimeout(200);
  if ((await cfg(page)).routeId !== RID) { await page.evaluate(id => CP.routes.get(id).then(r => CP.routes.choose(r)), RID); }
  /* second ride at 6 m/s: ahead of the best */
  const T2 = T0 + 4 * 3600000;
  await page.evaluate(() => { window.__spoken.length = 0; const s = CP.ride.cfg(); s.talk = { every: 'k1', say: ['dist'] }; CP.app.save(); });
  await toRide(page); await startRide(page, east(T2, 1, 6)[0]);
  await feed(page, east(T2, 300, 6), 10);
  const vb = await text(page, '.cell[data-f="vsBest"] .vl span'), gh = await text(page, '#rGh');
  log(/^-(0:5\d|1:[01]\d)$/.test(vb), 'C: 1.8 km in at 6 m/s against 5 m/s: about a minute ahead of the best: ' + vb);
  log(/ahead of your best/.test(gh) && await page.evaluate(() => document.querySelector('#rGh').className.includes('ok')), 'C: the line at the bottom says so, in green: ' + gh);
  log((await said(page)).some(s => /ahead of your best/.test(s)), 'C: the spoken update adds it: ' + (await said(page)).filter(s => /best/.test(s)).slice(0, 1).join(''));
  await page.screenshot({ path: SHOTS + '/v011-ghost.png' });
  await views(page, 'C ride with the race line', VIEWS.slice(0, 3));
  await feed(page, east(T2 + 300000, 560, 6, 1800), 20);
  log((await said(page)).some(s => /New best on this route/.test(s)), 'C: finishing faster: New best');
  await saveRide(page);
  await page.evaluate(id => { const r = CP.routes.state(); r.open = id; CP.app.go('routes'); }, RID); await page.waitForTimeout(800);
  log(/Your best: 13:5\d.*\(2 rides\)/.test(await text(page, '#rvBest')), 'C: the new best and 2 rides: ' + (await text(page, '#rvBest')));
  /* a third ride, slower: behind */
  const T3 = T0 + 6 * 3600000;
  await page.evaluate(id => CP.routes.get(id).then(r => CP.routes.choose(r)), RID);
  await toRide(page); await startRide(page, east(T3, 1, 4)[0]); await feed(page, east(T3, 400, 4), 10);
  log(/^\+2:[0-2]\d$/.test(await text(page, '.cell[data-f="vsBest"] .vl span')) && /behind your best/.test(await text(page, '#rGh')), 'C: slower: behind the best: ' + (await text(page, '#rGh')));
  await tap(page, '#cS'); await page.waitForSelector('#sSave'); await page.evaluate(() => { const b = document.querySelector('#sDis'); if (b) b.click(); }); await page.waitForTimeout(300);
  await page.evaluate(() => { if (document.querySelector('#dYes')) document.querySelector('#dYes').click(); }); await page.waitForTimeout(300);
  await page.evaluate(() => CP.routes.choose(null));
}

/* ===================== D. keep the group together (two phones) ===================== */
console.log('\n=== D. keep the group together ===');
const M = await phone('mia11@example.com', 'Mia');
{
  const t = (await api(J.st.token, '/api/teams', { name: 'Family' })).team; await api(M.st.token, '/api/teams/join', { code: t.code });
  for (const ph of [J, M]) {
    const p = ph.page; await toRide(p);
    await tap(p, '#shPick'); log(!(await p.$('#shGap')), 'D: ' + ph.st.user.name + ': no group gap before Group ride is on');
    await tap(p, '#shTeam'); await p.waitForSelector('#sheetBody .item[data-v]'); await tap(p, '#sheetBody .item[data-v="' + t.id + '"]'); await p.waitForSelector('#shGap');
    log((await text(p, '#shGap .r')) === '200 m', 'D: ' + ph.st.user.name + ': Keep the group together, 200 m to start');
  }
  await tap(J.page, '#shGap'); await J.page.waitForSelector('#sheetBody .item[data-v="300"]');
  log((await J.page.$$('#sheetBody .item[data-v]')).length === 6, 'D: off and 5 distances');
  await tap(J.page, '#sheetBody .item[data-v="300"]'); await J.page.waitForSelector('#shGap');
  log((await cfg(J.page)).packGap === 300 && (await text(J.page, '#shGap .r')) === '300 m', 'D: 300 m chosen, saved, back in the share sheet');
  await views(J.page, 'D share sheet', VIEWS.slice(0, 2)); await J.page.screenshot({ path: SHOTS + '/v011-share.png' });
  for (const ph of [J, M]) await tap(ph.page, '#shOk');
  /* both ride east; Mia starts 400 m behind Jeff */
  const T4 = T0 + 8 * 3600000;
  await startRide(J.page, east(T4, 1, 5, 400)[0]); await startRide(M.page, east(T4, 1, 5, 0)[0]);
  await feed(J.page, east(T4, 30, 5, 400), 5); await feed(M.page, east(T4, 30, 5, 0), 5);
  for (const ph of [M, J, M, J]) { await ph.page.evaluate(() => CP.live.pump(0)); await ph.page.waitForTimeout(400); }
  await feed(J.page, east(T4 + 30000, 2, 5, 550), 1); await feed(M.page, east(T4 + 30000, 2, 5, 150), 1);
  const jl = await text(J.page, '#rGrp'), ml = await text(M.page, '#rGrp');
  log(/Mia [34]\d0 m behind/.test(jl), 'D: Jeff sees Mia behind: ' + jl);
  log(/Jeff [34]\d0 m ahead/.test(ml), 'D: Mia sees Jeff ahead: ' + ml);
  await J.page.screenshot({ path: SHOTS + '/v011-group.png' });
  /* 25 s more with the same gap: Jeff is told to wait (gap 300), Mia that the group is ahead (gap 200) */
  await feed(J.page, east(T4 + 32000, 26, 5, 560), 2); await feed(M.page, east(T4 + 32000, 26, 5, 160), 2);
  const js = await said(J.page), ms = await said(M.page);
  log(js.some(s => /Mia is [3-5]\d0 metres behind\. Maybe wait\./.test(s)), 'D: Jeff hears that Mia is behind: ' + js.filter(s => /Mia/.test(s)).join(' | '));
  log(ms.some(s => /The group is [2-4]\d0 metres ahead\./.test(s)), 'D: Mia hears the group is ahead: ' + ms.filter(s => /group/.test(s)).join(' | '));
  await feed(J.page, east(T4 + 58000, 30, 5, 690), 2);
  log((await said(J.page)).filter(s => /Mia is/.test(s)).length === 1, 'D: not again within 3 minutes');
  /* Mia catches up: the line says "with you" */
  /* Mia sprints (13.5 m/s) and catches up while Jeff rides on */
  await feed(M.page, east(T4 + 58000, 46, 13.5, 290), 3); await feed(J.page, east(T4 + 88000, 16, 5, 840), 3);
  for (const ph of [M, J, M, J]) { await ph.page.evaluate(() => CP.live.pump(0)); await ph.page.waitForTimeout(400); }
  await feed(J.page, east(T4 + 104000, 1, 5, 920), 1);
  log(/Mia (with you|[1-7]0 m behind)/.test(await text(J.page, '#rGrp')), 'D: caught up (within one 5 s position): ' + (await text(J.page, '#rGrp')));
  for (const ph of [J, M]) { await tap(ph.page, '#cS'); await ph.page.waitForSelector('#sSave'); await tap(ph.page, '#sSave'); await ph.page.waitForTimeout(400); }
  log(!(await visible(J.page, '#rGrp')), 'D: after the ride the line is gone');
}

/* ===================== E. riding area (on Mia's phone) ===================== */
console.log('\n=== E. riding area ===');
{
  const p = M.page;
  await p.evaluate(() => CP.app.go('settings')); await p.waitForSelector('#sfArea');
  log((await text(p, '#sfArea .r')) === 'Off', 'E: Riding area is in Settings and starts Off');
  await tap(p, '#sfArea'); await p.waitForSelector('#arHere');
  await tap(p, '#arOn'); log((await text(p, '#arErr')).includes('Use where I am now'), 'E: cannot turn on without a middle');
  await tap(p, '#arFam'); log((await text(p, '#toast')).includes('Alerts on family phones'), 'E: Tell family phones needs family alerts first');
  await p.evaluate(t => { window.__t = t; }, T0 + 10 * 3600000);
  await tap(p, '#arHere'); await p.waitForTimeout(200); log((await text(p, '#arErr')).includes('Location is off'), 'E: location refused: says how to turn it on');
  await p.evaluate(() => { window.__here = [49.9, -97.2]; }); await tap(p, '#arHere'); await p.waitForTimeout(300);
  let a = (await cfg(p)).area;
  log(a && a.lat === 49.9 && a.lon === -97.2 && a.on === true && a.r === 1000, 'E: Use where I am now sets the middle and turns it on (1 km): ' + JSON.stringify(a));
  await tap(p, '[data-ar="500"]'); a = (await cfg(p)).area; log(a.r === 500 && await p.getAttribute('[data-ar="500"]', 'aria-pressed') === 'true', 'E: 500 m chosen');
  await views(p, 'E riding area sheet'); await p.screenshot({ path: SHOTS + '/v011-area.png' });
  await tap(p, '#arOk'); log((await text(p, '#sfArea .r')) === '500 m', 'E: Settings shows 500 m');
  /* pretend the family phone is set up, so the alert is sent too */
  await p.evaluate(() => { const r = CP.riders.get(CP.riders.cur()); r.fam = 1; const s = CP.ride.cfg(); s.area.fam = true; CP.app.save(); });
  const T5 = T0 + 10 * 3600000 + 60000;
  await toRide(p); await startRide(p, east(T5, 1, 5)[0]);
  await feed(p, east(T5, 100, 5), 2);   // 500 m: still inside (500 + 25)
  log(!(await said(p)).some(s => /left your riding area/.test(s)), 'E: inside the circle: nothing');
  await feed(p, east(T5 + 100000, 10, 5, 500), 2);   // 525..570 m: out, but under 15 s
  log(!(await said(p)).some(s => /left your riding area/.test(s)), 'E: just out for under 15 s: nothing yet');
  await feed(p, east(T5 + 110000, 12, 5, 550), 2);
  log((await said(p)).filter(s => /You have left your riding area/.test(s)).length === 1, 'E: out for 15 s: the phone says to head back');
  await p.waitForTimeout(600);
  let al = await p.evaluate(() => window.__alerts.slice());
  log(al.length === 1 && al[0].kind === 'area' && al[0].rider === 'Mia' && al[0].contacts.length === 0 && Math.abs(al[0].lat - 49.9) < 0.001, 'E: the family phones are told (no email contacts sent): ' + JSON.stringify(al[0] || {}));
  /* back: ride west into the circle */
  const west = (t0, n, v, x0) => Array.from({ length: n }, (_, i) => ({ t: t0 + i * 1000, lat: 49.9, lon: -97.2 + (x0 - i * v) / K, alt: 240, acc: 5, spd: v }));
  await feed(p, west(T5 + 130000, 40, 5, 600), 2);
  log((await said(p)).some(s => /Back in your riding area/.test(s)), 'E: back inside for 10 s: Back in your riding area');
  await p.waitForTimeout(600); al = await p.evaluate(() => window.__alerts.slice());
  log(al.length === 2 && al[1].kind === 'back', 'E: and the family phones hear it is all good');
  for (let k = 0; k < 4; k++) { const t = T5 + 200000 + k * 120000; await feed(p, east(t, 40, 5, 450), 2); await feed(p, west(t + 40000, 50, 5, 650), 2); }
  await p.waitForTimeout(800); al = await p.evaluate(() => window.__alerts.filter(x => x.kind === 'area'));
  log(al.length === 3, 'E: at most 3 notifications a ride: ' + al.length);
  await tap(p, '#cS'); await p.waitForSelector('#sSave'); await tap(p, '#sSave'); await p.waitForTimeout(300);
  /* the area is per rider: it syncs to Mia's account, not to Jeff */
  log(!(await cfg(J.page)).area, 'E: Jeff has no riding area (it is Mia\'s)');
}

/* ===================== F. help ===================== */
console.log('\n=== F. help ===');
{
  const qs = await page.evaluate(() => CP.help.sections().flatMap(x => x.qs.map(q => q[0])));
  for (const w of ['Weather and wind', 'Race your best time', 'Easy routes for kids', 'Toilets, water and playgrounds on the way', 'Keep the group together', 'Riding area for kids']) log(qs.includes(w), 'F: help has ' + w);
  log(!qs.some(q => q == null), 'F: no empty help entries');
  await page.evaluate(() => CP.help.open('ride')); await page.waitForTimeout(300); await views(page, 'F help', VIEWS.slice(0, 2));
}
log(errs.length === 0 && M.errs.length === 0, 'no page errors', errs.concat(M.errs).join(' | '));
await browser.close(); await site.close?.();
console.log('\n' + (checks - fails) + '/' + checks + ' checks passed');
process.exit(fails ? 1 : 0);
