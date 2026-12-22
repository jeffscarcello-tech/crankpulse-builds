// Ride browser test: the real app with a fake phone GPS replaying generated rides. Run: node tests/browser/ride.test.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { openPhone, signIn } from './rideKit.mjs';
import { loadCP } from '../cp.mjs'; import { SCENES } from '../gen.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(here, '..', '..', '..', 'dist'), SHOTS = process.env.SHOTS || '/tmp/cp-shots'; fs.mkdirSync(SHOTS, { recursive: true });
const fit = createRequire('/tmp/fittest/'); const { Decoder, Stream } = fit('@garmin/fitsdk'); const { DOMParser } = fit('@xmldom/xmldom');
const CP = loadCP();
let fails = 0, checks = 0, taps = new Set(); const log = (ok, n, extra) => { checks++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok || !extra ? '' : '\n     ' + extra)); };
const dec = buf => { const a = Array.from(buf), d = new Decoder(Stream.fromByteArray(a)); return { fit: d.isFIT(), ok: new Decoder(Stream.fromByteArray(a)).checkIntegrity(), ...d.read() }; };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const site = await startSite(); await installBuild(site.DB, DIST);
const browser = await chromium.launch();
const VIEWS = [['se-portrait', 375, 667], ['std-portrait', 393, 852], ['max-portrait', 430, 932], ['se-landscape', 667, 375], ['std-landscape', 852, 393], ['max-landscape', 932, 430], ['desktop', 1280, 800]];
let ipn = 100; const nextIp = () => '10.8.0.' + (ipn++);
const tap = async (page, sel, name) => { await page.tap(sel); taps.add((name || sel)); };

/* the recorder run on the same fixes in plain node: the phone must agree with it */
function truth(scene, opts) { const r = new CP.Recorder(opts || {}); r.fix({ ...scene.fixes[0], t: scene.fixes[0].t - 1000 }); r.start(scene.fixes[0].t - 500); scene.fixes.forEach(f => r.fix(f)); r.stop(scene.tEnd); return r; }
function truthA(scene, pauseAt, resumeAt) { const r = new CP.Recorder({}), f = scene.fixes; r.fix({ ...f[0], t: f[0].t - 1000 }); r.fix(f[0]); r.start(f[0].t); r.fix(f[1]);
  f.slice(2).forEach((x, k) => { const i = k + 2; if (i === pauseAt) r.pause(f[i - 1].t, 'manual'); if (i === resumeAt) r.resume(f[i - 1].t); r.fix(x); }); r.stop(scene.tEnd); return r; }
const feedAll = (page, arr, every = 60) => page.evaluate(([a, e]) => window.__feedAll(a, e), [arr, every]);
const text = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent : null; }, sel);
const cellVal = (page, f) => page.evaluate(id => { const e = document.querySelector('.pg .cell[data-f="' + id + '"] .vl span'); return e ? e.textContent : null; }, f);
async function goPage(page, i) { await tap(page, '#rDots button[data-i="' + i + '"]', 'page dot'); await page.waitForFunction(k => document.querySelector('#rDots button[data-i="' + k + '"]').getAttribute('aria-current') === 'true', i, { timeout: 4000 }).catch(() => {}); await page.waitForFunction(() => !CP.ride.state().swiping, null, { timeout: 2000 }).catch(() => {}); await page.waitForTimeout(100); }

async function layout(page, label) {
  const r = await page.evaluate(() => {
    const vw = innerWidth, vh = innerHeight, bad = [], sheetOpen = document.querySelector('#sheet').style.display === 'flex';
    document.querySelectorAll('body *').forEach(e => {
      const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || e.closest('[hidden]')) return; const b = e.getBoundingClientRect(); if (!b.width || !b.height) return;
      if (e.closest('.leaflet-container') && !e.classList.contains('leaflet-container')) return;
      if (e.classList.contains('trk')) return;   // the strip of ride pages: wider than the screen on purpose
      if (e.closest('#toast') && getComputedStyle(document.querySelector('#toast')).display === 'none') return;
      const pg = e.closest('.pg'); if (pg) { const pb = pg.getBoundingClientRect(); if (Math.min(pb.right, vw) - Math.max(pb.left, 0) < pb.width / 2) return; }
      const inSheet = !!e.closest('#sheet');
      if (b.right > vw + 1 || b.left < -1) bad.push('off-screen: ' + e.tagName + '.' + e.className + ' "' + (e.textContent || '').slice(0, 20) + '" ' + Math.round(b.left) + '..' + Math.round(b.right));
      if (!inSheet && !e.closest('.main') && b.bottom > vh + 1) bad.push('below screen: ' + e.tagName + '.' + e.className);
      if (!inSheet && sheetOpen) return;
      if (e.tagName === 'BUTTON' && e.scrollWidth > e.clientWidth + 1 && cs.overflow !== 'visible' && cs.textOverflow !== 'ellipsis') bad.push('clipped button "' + (e.textContent || '').slice(0, 20) + '"');
    });
    document.querySelectorAll('.cell').forEach(c => { const pb = c.closest('.pg').getBoundingClientRect(); if (Math.min(pb.right, vw) - Math.max(pb.left, 0) < pb.width / 2) return; const s = c.querySelector('.vl span').getBoundingClientRect(), cb = c.getBoundingClientRect(); if (s.width > cb.width - 4 || s.height > cb.height) bad.push('number too big for its box: ' + c.dataset.f + ' ' + c.querySelector('.vl span').textContent + ' ' + Math.round(s.width) + '>' + Math.round(cb.width)); });
    if (document.scrollingElement.scrollWidth > vw + 1) bad.push('page scrolls sideways');
    return bad.slice(0, 6); });
  log(r.length === 0, label + ': layout fits', r.join(' | '));
}
async function rowsEqual(page, label) {
  const r = await page.evaluate(() => [...document.querySelectorAll('.row')].filter(x => x.offsetParent).map(row => { const b = [...row.children].filter(c => c.offsetParent).map(c => c.getBoundingClientRect()); return { w: b.map(x => Math.round(x.width)), h: b.map(x => Math.round(x.height)), top: b.map(x => Math.round(x.top)) }; }));
  const bad = r.filter(x => new Set(x.w).size > 1 || new Set(x.h).size > 1 || new Set(x.top).size > 1); log(bad.length === 0, label + ': buttons in a row are equal and aligned (' + r.length + ' rows)', JSON.stringify(bad)); }
async function centered(page, label) {
  const r = await page.evaluate(() => [...document.querySelectorAll('.btn')].filter(b => b.offsetParent).map(b => { const rg = document.createRange(); rg.selectNodeContents(b); const t = rg.getBoundingClientRect(), bb = b.getBoundingClientRect(); return Math.abs((t.left + t.right) / 2 - (bb.left + bb.right) / 2); }));
  log(r.every(d => d < 3), label + ': button labels centred (' + r.length + ')', r.join(',')); }
const all3 = async (page, label) => { await layout(page, label); await rowsEqual(page, label); await centered(page, label); };

/* ===================== A. the whole ride flow on a standard iPhone ===================== */
console.log('\n=== A. road ride, start to saved ===');
{
  const road = SCENES.road(), T = truthA(SCENES.road(), 330, 360), fx = road.fixes;
  const st = await signIn(site, 'a@example.com', nextIp()); const { page, errs } = await openPhone(browser, site, st, 393, 852);
  await page.goto(site.url + '/', { waitUntil: 'networkidle' });
  log((await text(page, '.tab[aria-current=true]')).includes('Ride'), 'A: opens on the Ride tab');
  log(await page.evaluate(() => window.__geo.n >= 1), 'A: GPS watching starts when the Ride tab is open');
  log((await text(page, '#gpsLine')).includes('Looking for GPS'), 'A: says it is looking for GPS before the first fix');
  await page.evaluate(() => window.__geo.err({ code: 1 })); await page.waitForTimeout(100);
  log((await text(page, '#gpsLine')).includes('Location is off'), 'A: location denied gives a plain message with where to turn it on');
  await all3(page, 'A idle denied'); await page.screenshot({ path: SHOTS + '/ride-a1-denied.png' });
  await tap(page, '#rStart', 'Start'); await page.waitForTimeout(150);
  log((await text(page, '#sheetBody')).includes('No GPS yet'), 'A: starting without GPS asks first'); await all3(page, 'A no-gps sheet');
  await tap(page, '#gsNo', 'Wait (no GPS sheet)'); log(await page.evaluate(() => document.querySelector('#sheet').style.display !== 'flex'), 'A: Wait closes the sheet and no ride started');
  await page.evaluate(f => { window.__cpNow = () => f.t; window.__feed(f); }, fx[0]); await page.waitForTimeout(100);
  log((await text(page, '#gpsLine')).includes('GPS ready'), 'A: GPS ready once a good fix arrives');
  await tap(page, '#pfSeg button[data-p="mtb"]', 'profile MTB'); log(await page.evaluate(() => JSON.parse(localStorage.cp_state).ride.profile === 'mtb'), 'A: choosing MTB is remembered');
  const off0 = await page.evaluate(() => window.__geo.off || 0);
  await tap(page, '#pfSeg button[data-p="indoor"]', 'profile Indoor'); await page.waitForTimeout(100);
  log((await text(page, '#gpsLine')).includes('no GPS needed') && (await page.evaluate(() => window.__geo.off || 0)) > off0, 'A: Indoor stops GPS and says so');
  await tap(page, '#pfSeg button[data-p="race"]', 'profile Race'); await tap(page, '#pfSeg button[data-p="road"]', 'profile Road');
  await page.evaluate(f => { window.__cpNow = () => f.t; window.__feed(f); }, fx[1]); await page.waitForTimeout(100);
  await tap(page, '#rStart', 'Start'); await page.waitForTimeout(250);
  log((await text(page, '#rSt')) === 'RECORDING', 'A: Start begins recording');
  log(await page.evaluate(() => window.__wl === 1 && window.__ac >= 1), 'A: screen kept awake and sound unlocked');
  log((await text(page, '#rCtl')).replace(/\s/g, '') === 'PauseLapBellStop', 'A: controls are Pause, Lap, Bell, Stop');
  await feedAll(page, fx.slice(2, 330)); await page.waitForTimeout(300);
  log(near(parseFloat(await cellVal(page, 'speed')), 28, 1.6), 'A: speed shows about 28 km/h', await cellVal(page, 'speed'));
  await all3(page, 'A ride p1'); await page.screenshot({ path: SHOTS + '/ride-a2-recording.png' });
  /* pause: distance must not move while paused, resume carries on */
  const d1 = await cellVal(page, 'distance'); await tap(page, '#cP', 'Pause'); await page.waitForTimeout(100);
  log((await text(page, '#rSt')) === 'PAUSED' && (await text(page, '#cP')) === 'Resume', 'A: Pause shows PAUSED and the button becomes Resume');
  await feedAll(page, fx.slice(330, 360)); log((await cellVal(page, 'distance')) === d1, 'A: distance does not grow while paused', d1 + ' vs ' + await cellVal(page, 'distance'));
  await tap(page, '#cP', 'Resume'); log((await text(page, '#rSt')) === 'RECORDING', 'A: Resume records again');
  await tap(page, '#cL', 'Lap'); log((await text(page, '#toast')).includes('Lap 2'), 'A: Lap starts lap 2');
  const o0 = await page.evaluate(() => window.__osc || 0); await tap(page, '#cB', 'Bell'); log((await page.evaluate(() => window.__osc || 0)) > o0, 'A: Bell makes a sound');
  await feedAll(page, fx.slice(360, 1000));
  /* every page */
  for (let i = 0; i < 5; i++) { await goPage(page, i); await all3(page, 'A ride screen ' + (i + 1)); }
  await goPage(page, 1); log(await page.evaluate(() => !!document.querySelector('#rMap.leaflet-container') && document.querySelectorAll('#rMap path.cp-trail').length === 1), 'A: map screen shows the route on the map');
  await page.screenshot({ path: SHOTS + '/ride-a3-map.png' });
  await goPage(page, 3); log(await page.evaluate(() => { const c = document.querySelector('.elc'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n > 2000; }), 'A: elevation screen draws a profile');
  await page.screenshot({ path: SHOTS + '/ride-a4-elev.png' }); await goPage(page, 0);
  await feedAll(page, fx.slice(1000));
  const dTxt = await cellVal(page, 'distance'); log(near(parseFloat(dTxt), T.dist / 1000, 0.03), 'A: phone distance matches the recorder (' + dTxt + ' vs ' + (T.dist / 1000).toFixed(2) + ' km)');
  /* stop sheet */
  await tap(page, '#cS', 'Stop'); await page.waitForTimeout(150);
  const sh = await text(page, '#sheetBody'); log(sh.includes('End this ride?') && sh.includes(dTxt), 'A: Stop asks save, keep riding or discard'); await all3(page, 'A stop sheet'); await page.screenshot({ path: SHOTS + '/ride-a5-stop.png' });
  await tap(page, '#sRes', 'Keep riding'); log((await text(page, '#rSt')) === 'RECORDING', 'A: Keep riding goes back to recording');
  await tap(page, '#cS', 'Stop'); await tap(page, '#sDis', 'Discard'); log((await text(page, '#sheetBody')).includes('Discard this ride?'), 'A: Discard asks again'); await tap(page, '#dNo', 'Go back (discard)');
  await page.fill('#rdName', 'Test spin'); await tap(page, '#sSave', 'Save ride'); await page.waitForSelector('#hBack', { timeout: 5000 });
  log((await text(page, '.tab[aria-current=true]')).includes('History') && (await text(page, '.card h2')).includes('Road'), 'A: saving opens the ride in History');
  log(await page.evaluate(() => window.__wlr >= 1), 'A: screen no longer kept awake after the ride');
  const body = await text(page, '#main'); log(body.includes('Test spin') && body.includes(T.dist > 0 ? (T.dist / 1000).toFixed(2) : 'x'), 'A: ride detail shows the name and distance');
  log(body.includes('Laps') && body.includes('Lap 2'), 'A: ride detail lists the laps');
  await page.waitForSelector('#hMap.leaflet-container', { timeout: 6000 }); await page.waitForTimeout(500);
  await all3(page, 'A ride detail'); await page.screenshot({ path: SHOTS + '/ride-a6-detail.png', fullPage: false });
  /* files */
  for (const kind of ['fit', 'gpx', 'tcx']) {
    const [dl] = await Promise.all([page.waitForEvent('download'), tap(page, 'button[data-x="' + kind + '"]', 'Export ' + kind.toUpperCase())]);
    const p = path.join('/tmp', 'cp-dl-' + kind + '.' + kind); await dl.saveAs(p); const buf = fs.readFileSync(p);
    if (kind === 'fit') { const D = dec(buf), { messages, errors } = D, ses = messages.sessionMesgs[0];
      log(D.fit && D.ok && errors.length === 0, 'A: FIT file from the phone passes Garmin\'s reader'); log(near(ses.totalDistance, T.dist, 40) && ses.sport === 'cycling' && messages.lapMesgs.length === 2 && messages.recordMesgs.length > 1000, 'A: FIT has the right distance, sport, 2 laps and records', JSON.stringify({ d: ses.totalDistance, n: messages.recordMesgs.length, laps: messages.lapMesgs.length })); }
    else { const doc = new DOMParser().parseFromString(buf.toString('utf8'), 'text/xml'); const n = doc.getElementsByTagName(kind === 'gpx' ? 'trkpt' : 'Trackpoint').length; log(n > 1000, 'A: ' + kind.toUpperCase() + ' file opens and has ' + n + ' points'); }
  }
  /* rename, list, delete */
  await tap(page, '#hName', 'Rename'); await page.fill('#rnIn', 'Renamed ride'); await tap(page, '#rnOk', 'Rename Save'); await page.waitForTimeout(300);
  log((await text(page, '#main')).includes('Renamed ride'), 'A: rename works');
  await tap(page, '#hBack', 'Back to rides'); await page.waitForSelector('#hist .item[data-id]'); log((await text(page, '#hist')).includes('Renamed ride') && (await text(page, '#hist')).includes('1'), 'A: the ride is in the list'); await all3(page, 'A history list'); await page.screenshot({ path: SHOTS + '/ride-a7-list.png' });
  await tap(page, '#hist .item[data-id]', 'ride in list'); await page.waitForSelector('#hDel');
  await tap(page, '#hDel', 'Delete'); await tap(page, '#dNo', 'Keep it'); await tap(page, '#hDel', 'Delete'); await tap(page, '#dYes', 'Delete confirm'); await page.waitForTimeout(400);
  log((await text(page, '#hist')).includes('No rides yet'), 'A: delete removes the ride');
  log(errs.length === 0, 'A: no page errors', errs.join(' | '));
}

/* ===================== B. app closed mid-ride, then recovered ===================== */
console.log('\n=== B. interrupted ride ===');
{
  const road = SCENES.road(), fx = road.fixes, T = truth(road);
  const st = await signIn(site, 'b@example.com', nextIp()); const { page, errs } = await openPhone(browser, site, st, 393, 852);
  await page.goto(site.url + '/', { waitUntil: 'networkidle' });
  await page.evaluate(f => { window.__cpNow = () => f.t; window.__feed(f); }, fx[0]); await tap(page, '#rStart', 'Start'); await page.waitForTimeout(200);
  await feedAll(page, fx.slice(1, 900), 20); await page.evaluate(() => window.dispatchEvent(new Event('pagehide'))); await page.waitForTimeout(400);
  const dBefore = parseFloat(await cellVal(page, 'distance'));
  await page.reload({ waitUntil: 'networkidle' }); await page.waitForSelector('#rcGo', { timeout: 5000 });
  const card = await text(page, '#main'); log(card.includes('Ride interrupted') && card.includes(dBefore.toFixed(2)), 'B: after a restart the interrupted ride is offered (' + dBefore.toFixed(2) + ' km)'); await all3(page, 'B recover card'); await page.screenshot({ path: SHOTS + '/ride-b1-recover.png' });
  await tap(page, '#rcGo', 'Continue ride'); await page.waitForTimeout(300);
  log((await text(page, '#rSt')) === 'PAUSED' && near(parseFloat(await cellVal(page, 'distance')), dBefore, 0.01), 'B: Continue shows the ride as it was, paused');
  await page.evaluate(f => { window.__cpNow = () => f.t; }, fx[900]); await page.evaluate(() => window.__geo.ok && 0);
  await tap(page, '#cP', 'Resume (recovered)'); await feedAll(page, fx.slice(900), 40);
  const d = parseFloat(await cellVal(page, 'distance')); log(near(d, T.dist / 1000, 0.15), 'B: after resuming, distance carries on correctly (' + d + ' vs ' + (T.dist / 1000).toFixed(2) + ')');
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide'))); await page.reload({ waitUntil: 'networkidle' }); await page.waitForSelector('#rcSave');
  await tap(page, '#rcDis', 'Discard interrupted'); await tap(page, '#dNo', 'Go back (interrupted)'); await tap(page, '#rcDis', 'Discard interrupted'); await tap(page, '#dYes', 'Discard confirm'); await page.waitForTimeout(300);
  log(!(await text(page, '#main')).includes('interrupted'), 'B: discarding the interrupted ride removes the offer');
  log(errs.length === 0, 'B: no page errors', errs.join(' | '));
}

/* ===================== C. pauses and a screen-off gap ===================== */
console.log('\n=== C. stops, auto-pause and screen off ===');
{
  const sc = SCENES.pauses(), fx = sc.fixes, T = truth(sc);
  const st = await signIn(site, 'c@example.com', nextIp()); const { page, errs } = await openPhone(browser, site, st, 393, 852);
  await page.goto(site.url + '/', { waitUntil: 'networkidle' });
  await page.evaluate(f => { window.__cpNow = () => f.t; window.__feed(f); }, fx[0]); await tap(page, '#rStart', 'Start'); await page.waitForTimeout(200);
  await feedAll(page, fx.slice(1, 330)); log((await text(page, '#rSt')) === 'AUTO-PAUSED' && (await text(page, '#cP')) === 'Resume', 'C: stopping at a light shows AUTO-PAUSED');
  await feedAll(page, fx.slice(330, 520)); await page.waitForTimeout(100);
  log((await text(page, '#rSt')) === 'RECORDING', 'C: riding again resumes automatically');
  await feedAll(page, fx.slice(520, 700)); const t0 = fx[699].t; await page.evaluate(([a, b]) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => window.__vis || 'visible' }); window.__vis = 'hidden'; window.__cpNow = () => a; document.dispatchEvent(new Event('visibilitychange')); window.__vis = 'visible'; window.__cpNow = () => b; document.dispatchEvent(new Event('visibilitychange')); }, [t0, t0 + 90000]);
  log((await text(page, '#toast')).includes('screen was off'), 'C: coming back from screen-off says that time is not counted');
  await feedAll(page, fx.slice(700)); const d = parseFloat(await cellVal(page, 'distance')), tm = await cellVal(page, 'rideTime');
  log(near(d, T.dist / 1000, 0.03), 'C: distance with stops and a gap matches the recorder (' + d + ' vs ' + (T.dist / 1000).toFixed(2) + ')');
  const sec = s => s.split(':').reduce((a, x) => a * 60 + +x, 0); log(near(sec(tm), T.timer / 1000, 12), 'C: ride time ' + tm + ' matches the recorder (' + U(T.timer) + ')');
  await tap(page, '#cS', 'Stop'); await tap(page, '#sSave', 'Save ride'); await page.waitForSelector('#hBack');
  const gp = await page.evaluate(() => CP.store.listMeta().then(m => CP.store.getRide(m[0].id)).then(r => ({ gaps: r.gaps.length, ap: r.autoPaused, ev: r.events.length })));
  log(gp.gaps >= 1 && gp.ap >= 2, 'C: saved ride remembers the gap and auto-pauses', JSON.stringify(gp));
  log(errs.length === 0, 'C: no page errors', errs.join(' | '));
}
function U(ms) { return CP.u.time(ms); }

/* ===================== D. settings, reminders, auto-lap, screen editor ===================== */
console.log('\n=== D. riding settings ===');
{
  const road = SCENES.road(), fx = road.fixes;
  const st = await signIn(site, 'd@example.com', nextIp()); const { page, errs } = await openPhone(browser, site, st, 393, 852);
  await page.goto(site.url + '/', { waitUntil: 'networkidle' }); await tap(page, '.tab[data-v="settings"]', 'Settings tab'); await page.waitForSelector('#rsW');
  await all3(page, 'D settings'); await page.screenshot({ path: SHOTS + '/ride-d1-settings.png', fullPage: false });
  await tap(page, '#rsW', 'Weight'); await page.fill('#wIn', '12'); await tap(page, '#wOk', 'Weight Save'); log((await text(page, '#wErr')).includes('between 30 and 250'), 'D: a silly weight is refused');
  await page.fill('#wIn', '82.5'); await tap(page, '#wOk', 'Weight Save'); log((await text(page, '#rsW')).includes('82.5 kg'), 'D: weight saved');
  await tap(page, '#rsAP', 'Auto-pause'); await tap(page, '#sheetBody .item[data-v="0"]', 'Auto-pause Off'); log((await text(page, '#rsAP')).includes('Off'), 'D: auto-pause can be turned off');
  await tap(page, '#rsAP', 'Auto-pause'); await tap(page, '#sheetBody .item[data-v="1"]', 'Auto-pause On'); await tap(page, '#rsAP', 'Auto-pause'); await tap(page, '#chNo', 'Cancel choose');
  await tap(page, '#rsAL', 'Auto-lap'); await tap(page, '#sheetBody .item[data-v="5"]', 'Auto-lap 5 km'); log((await text(page, '#rsAL')).includes('Every 5 km'), 'D: auto-lap every 5 km');
  await tap(page, '#rsAS', 'Auto-scroll'); await tap(page, '#sheetBody .item[data-v="5"]', 'Auto-scroll 5 s'); log((await text(page, '#rsAS')).includes('Every 5 s'), 'D: auto-scroll set');
  await tap(page, '#rsSD', 'Sounds'); await tap(page, '#sheetBody .item[data-v="0"]', 'Sounds Off'); await tap(page, '#rsSD', 'Sounds'); await tap(page, '#sheetBody .item[data-v="1"]', 'Sounds On');
  await tap(page, '#rsRM', 'Reminders'); await all3(page, 'D reminders sheet'); await page.fill('#rm_dist', '4'); await page.fill('#rm_drink', '10'); await tap(page, '#rmNo', 'Reminders Cancel'); log((await text(page, '#rsRM')).includes('Off'), 'D: Cancel keeps reminders off');
  await tap(page, '#rsRM', 'Reminders'); await page.fill('#rm_dist', '4'); await tap(page, '#rmOk', 'Reminders Save'); log((await text(page, '#rsRM')).includes('1 on'), 'D: reminders saved');
  /* screen editor */
  await tap(page, '#rsPG', 'Ride screens'); await all3(page, 'D screen editor'); await page.screenshot({ path: SHOTS + '/ride-d2-editor.png' });
  for (const p of ['mtb', 'indoor', 'race', 'road']) await tap(page, '#edPf button[data-p="' + p + '"]', 'editor profile ' + p);
  const n0 = await page.evaluate(() => document.querySelectorAll('.edl').length);
  await tap(page, '#edAdd', 'Add screen'); await all3(page, 'D page editor'); await page.screenshot({ path: SHOTS + '/ride-d3-page.png' });
  await tap(page, '#pgN button[data-n="10"]', 'size 10'); log((await page.evaluate(() => document.querySelectorAll('select[data-c]').length)) === 10, 'D: a 10-field screen offers 10 fields');
  await page.selectOption('select[data-c="0"]', 'sunset'); await tap(page, '#pgN button[data-n="3"]', 'size 3'); log((await page.evaluate(() => document.querySelector('select[data-c="0"]').value)) === 'sunset', 'D: chosen field kept when the size changes');
  for (const t of ['map', 'elev', 'fields']) await tap(page, '#pgT button[data-t="' + t + '"]', 'type ' + t);
  await tap(page, '#peOk', 'Page Done'); log((await page.evaluate(() => document.querySelectorAll('.edl').length)) === n0 + 1, 'D: added screen is in the list');
  await tap(page, 'button[data-u="' + n0 + '"]', 'Move up'); await tap(page, 'button[data-d="' + (n0 - 1) + '"]', 'Move down'); await tap(page, 'button[data-x="' + n0 + '"]', 'Delete screen'); log((await page.evaluate(() => document.querySelectorAll('.edl').length)) === n0, 'D: delete screen works');
  await tap(page, '.edl[data-e="0"]', 'Edit screen 1'); await tap(page, '#pgN button[data-n="2"]', 'size 2'); await tap(page, '#peOk', 'Page Done');
  await tap(page, '#edRst', 'Reset screens'); log((await page.evaluate(() => document.querySelectorAll('.edl').length)) === n0 && (await text(page, '.edl[data-e="0"] small')).includes('4 fields'), 'D: Reset brings the default screens back');
  await tap(page, '#edOk', 'Editor Done');
  /* ride with auto-lap 5 km, a 4 km reminder, auto-scroll */
  await tap(page, '.tab[data-v="ride"]', 'Ride tab'); await page.evaluate(f => { window.__cpNow = () => f.t; window.__feed(f); }, fx[0]); await tap(page, '#rStart', 'Start'); await page.waitForTimeout(300);
  const v0 = await page.evaluate(() => window.__vib || 0); await feedAll(page, fx.slice(1, 760), 30);
  log(await page.evaluate(() => !document.querySelector('#rAlert').hidden && document.querySelector('#rAlert').textContent.includes('km done')), 'D: reminder message shows ("' + await text(page, '#rAlert') + '")'); log((await page.evaluate(() => window.__vib || 0)) > v0, 'D: reminder buzzes'); await page.screenshot({ path: SHOTS + '/ride-d4-alert.png' });
  await tap(page, '#rAlert', 'dismiss alert'); log(await page.evaluate(() => document.querySelector('#rAlert').hidden), 'D: tapping the message dismisses it');
  await page.evaluate(() => { document.querySelector('#rPages').dispatchEvent(new Event('pointerdown')); window.CP.ride.state().touchT = 0; }); await page.waitForTimeout(5800);
  log(await page.evaluate(() => window.CP.ride.state().pg) >= 1, 'D: auto-scroll moves to the next screen');
  await feedAll(page, fx.slice(760)); await tap(page, '#cS', 'Stop'); await tap(page, '#sSave', 'Save ride'); await page.waitForSelector('#hBack');
  const laps = await page.evaluate(() => CP.store.listMeta().then(m => CP.store.getRide(m[0].id)).then(r => ({ laps: r.laps.map(l => l.trigger + ':' + (l.dist / 1000).toFixed(1)), w: r.weightKg })));
  log(laps.laps.length === 3 && laps.laps[1].startsWith('distance'), 'D: auto-lap every 5 km gave 3 laps (' + laps.laps.join(', ') + ')'); log(laps.w === 82.5, 'D: the ride used the new weight');
  log(errs.length === 0, 'D: no page errors', errs.join(' | '));
}

/* ===================== E. indoor ride with no GPS ===================== */
console.log('\n=== E. indoor ===');
{
  const st = await signIn(site, 'e@example.com', nextIp()); const { page, errs } = await openPhone(browser, site, st, 393, 852);
  await page.goto(site.url + '/', { waitUntil: 'networkidle' }); const T0 = Date.UTC(2026, 11, 20, 18, 0, 0);
  await page.evaluate(t => { window.__cpNow = () => t; }, T0); await tap(page, '#pfSeg button[data-p="indoor"]', 'profile Indoor'); await tap(page, '#rStart', 'Start');
  await page.waitForTimeout(300); log((await text(page, '#rSt')) === 'RECORDING', 'E: indoor ride starts with no GPS and no question');
  await page.evaluate(t0 => { for (let s = 1; s <= 1530; s++) { const t = t0 + s * 1000; window.__cpNow = () => t; window.CP.ride.tick(); } }, T0);   // the screen ticks every second
  log((await cellVal(page, 'rideTime')) === '25:30', 'E: ride time counts on its own (' + await cellVal(page, 'rideTime') + ')');
  await all3(page, 'E indoor ride'); await page.screenshot({ path: SHOTS + '/ride-e1-indoor.png' }); await goPage(page, 1); await all3(page, 'E indoor lap page');
  await tap(page, '#cS', 'Stop'); await tap(page, '#sSave', 'Save ride'); await page.waitForSelector('#hBack'); const b = await text(page, '#main');
  log(b.includes('25:30') && !b.includes('Route') && b.includes('Indoor'), 'E: indoor ride detail has time and no map'); await all3(page, 'E indoor detail');
  const [dl] = await Promise.all([page.waitForEvent('download'), tap(page, 'button[data-x="fit"]', 'Export FIT')]); const p = '/tmp/cp-dl-indoor.fit'; await dl.saveAs(p); const buf = fs.readFileSync(p);
  const r = dec(buf); log(r.fit && r.ok && r.errors.length === 0 && r.messages.sessionMesgs[0].subSport === 'indoorCycling', 'E: indoor FIT is valid and marked indoor cycling');
  log(errs.length === 0, 'E: no page errors', errs.join(' | '));
}

/* ===================== F. every phone size, every screen type, all themes ===================== */
console.log('\n=== F. layouts ===');
const SIZES = [1, 2, 3, 4, 6, 8, 10]; const road = SCENES.road(), fx = road.fixes;
const allCells = ['speed', 'distance', 'rideTime', 'avgSpeed', 'maxSpeed', 'elapsed', 'clock', 'elevation', 'grade', 'ascent', 'descent', 'calories', 'lapNo', 'lapTime', 'lapDist', 'lapAvg', 'sunrise', 'sunset', 'battery', 'temperature'];
const pages = SIZES.map(n => ({ t: 'fields', n, f: allCells.slice(0, n) })).concat([{ t: 'map' }, { t: 'elev' }]);
for (const [name, w, h] of VIEWS) {
  const st = Object.assign(await signIn(site, 'f-' + name + '@example.com', nextIp()), { ride: { profile: 'road', pages: { road: pages } } });
  const { page, errs } = await openPhone(browser, site, st, w, h); await page.goto(site.url + '/', { waitUntil: 'networkidle' });
  const L = 'F ' + name; await all3(page, L + ' idle'); await page.screenshot({ path: `${SHOTS}/ride-f-${name}-idle.png` });
  await page.evaluate(f => { window.__cpNow = () => f.t; window.__feed(f); }, fx[0]); await tap(page, '#rStart', 'Start'); await page.waitForTimeout(250); await feedAll(page, fx.slice(1, 900), 100);
  await page.evaluate(() => { const r = window.CP.ride.state().rec; r.dist = 12345678; r.timer = (123 * 3600 + 45 * 60 + 6) * 1000; r.kcal = 98765; r.asc = 12345; window.CP.ride.tick(); });
  for (let i = 0; i < pages.length; i++) { await goPage(page, i); await layout(page, L + ' screen ' + (i + 1) + ' (' + (pages[i].t === 'fields' ? pages[i].n + ' fields' : pages[i].t) + ', huge numbers)'); if (i === 3 || i === 7) await page.screenshot({ path: `${SHOTS}/ride-f-${name}-p${i + 1}.png` }); }
  await rowsEqual(page, L + ' ride'); await centered(page, L + ' ride');
  await page.evaluate(() => { const r = window.CP.ride.state().rec; r.dist = 14000; r.timer = 1800000; r.kcal = 400; r.asc = 88; window.CP.ride.tick(); });
  await tap(page, '#cS', 'Stop'); await all3(page, L + ' stop sheet'); await tap(page, '#sSave', 'Save ride'); await page.waitForSelector('#hBack'); await page.waitForTimeout(500);
  await all3(page, L + ' ride detail'); await page.screenshot({ path: `${SHOTS}/ride-f-${name}-detail.png` });
  await tap(page, '#hBack', 'Back to rides'); await page.waitForSelector('#hist .item[data-id]'); await all3(page, L + ' history'); await tap(page, '.tab[data-v="settings"]', 'Settings tab'); await page.waitForSelector('#rsW'); await all3(page, L + ' settings');
  await tap(page, '#rsPG', 'Ride screens'); await all3(page, L + ' screen editor'); await tap(page, '.edl[data-e="0"]', 'Edit screen 1'); await all3(page, L + ' page editor'); await tap(page, '#peOk', 'Page Done'); await tap(page, '#edOk', 'Editor Done');
  log(errs.length === 0, L + ': no page errors', errs.join(' | '));
  if (name === 'std-portrait' || name === 'std-landscape') {
    for (const th of ['light', 'night', 'dark']) {
      await page.evaluate(t => { const s = JSON.parse(localStorage.cp_state); s.theme = t; localStorage.cp_state = JSON.stringify(s); }, th); await page.reload({ waitUntil: 'networkidle' });
      await page.evaluate(f => { window.__cpNow = () => f.t; window.__feed(f); }, fx[0]); await tap(page, '#rStart', 'Start'); await page.waitForTimeout(250); await feedAll(page, fx.slice(1, 400), 100);
      for (const i of [0, 1, 3]) { await goPage(page, i); await layout(page, L + ' ' + th + ' screen ' + (i + 1)); await page.screenshot({ path: `${SHOTS}/ride-f-${name}-${th}-p${i + 1}.png` }); }
      await tap(page, '#cS', 'Stop'); await tap(page, '#sDis', 'Discard'); await tap(page, '#dYes', 'Discard confirm'); await page.waitForTimeout(300);
    }
  }
}
await browser.close(); await site.close();
console.log(`\n${checks - fails}/${checks} checks passed; ${taps.size} different buttons tapped: ${[...taps].join(', ')}`);
process.exit(fails ? 1 : 0);
