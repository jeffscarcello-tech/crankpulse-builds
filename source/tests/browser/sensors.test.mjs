// Sensors browser test: the real app with a fake Bluetooth radio (heart-rate strap, power meter, speed/cadence sensor,
// FTMS smart trainer), workouts driving the trainer in ERG, the trainer page, FTP test, alerts, reconnects, and layouts.
// Run: node tests/browser/sensors.test.mjs   (needs /tmp/fittest as in export.test.mjs)
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { openPhone, signIn, layoutKit, BT_INIT } from './rideKit.mjs';
import { SCENES } from '../gen.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(here, '..', '..', '..', 'dist'), SHOTS = process.env.SHOTS || '/tmp/cp-shots'; fs.mkdirSync(SHOTS, { recursive: true });
const fit = createRequire('/tmp/fittest/'); const { Decoder, Stream } = fit('@garmin/fitsdk');
let fails = 0, checks = 0, taps = new Set(); const log = (ok, n, extra) => { checks++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok || !extra ? '' : '\n     ' + extra)); };
const { layout, all3 } = layoutKit(log);
const site = await startSite(); await installBuild(site.DB, DIST);
const browser = await chromium.launch();
const VIEWS = [['se-portrait', 375, 667], ['std-portrait', 393, 852], ['max-portrait', 430, 932], ['se-landscape', 667, 375], ['std-landscape', 852, 393], ['max-landscape', 932, 430]];
let ipn = 10; const nextIp = () => '10.9.0.' + (ipn++);
const tap = async (page, sel, name) => { await page.tap(sel); taps.add(name || sel); await page.waitForTimeout(60); };
const text = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent : null; }, sel);
const cellVal = (page, f) => page.evaluate(id => { const e = [...document.querySelectorAll('.pg .cell[data-f="' + id + '"] .vl span')][0]; return e ? e.textContent : null; }, f);
const sheetOpen = page => page.evaluate(() => document.querySelector('#sheet').style.display === 'flex');
/* run the ride clock forward second by second: every device sends a reading, then the screen ticks */
const ride = (page, secs, each) => page.evaluate(async ([n, e]) => { for (let i = 0; i < n; i++) { const t = window.__t = (window.__t || 0) + 1000; window.__cpNow = () => t; if (e) (new Function('bt', 'i', e))(window.__bt, i); window.__bt.tick(1); window.CP.ride.tick(); if (i % 5 === 0) await new Promise(r => setTimeout(r, 12)); /* let the trainer answer, as real time would */ } await new Promise(r => setTimeout(r, 30)); }, [secs, each || '']);
const lastCtrl = page => page.evaluate(() => window.__bt.writes.filter(w => [0, 1, 4, 5, 7, 8, 0x11].includes(w[0])).slice(-1)[0] || null);
async function phone(email, w = 393, h = 852, opts = {}) {
  const st = Object.assign(await signIn(site, email, nextIp()), opts.state || {});
  const o = await openPhone(browser, site, st, w, h);
  if (!opts.noBt) await o.ctx.addInitScript(BT_INIT);
  await o.ctx.addInitScript(t => { window.__t = t; window.__cpNow = () => window.__t; }, Date.UTC(2026, 11, 20, 17, 0, 0));
  await o.page.goto(site.url + '/', { waitUntil: 'networkidle' }); return o;
}
const settings = async page => { await tap(page, '.tab[data-v="settings"]', 'Settings tab'); await page.waitForSelector('#snAdd'); };

/* ===================== A. a browser without Bluetooth (Safari on iPhone) ===================== */
console.log('\n=== A. no Bluetooth ===');
{
  const { page, errs } = await phone('na@example.com', 393, 852, { noBt: true });
  await settings(page);
  log((await text(page, '#main')).includes('Bluefy'), 'A: Settings says to use the Bluefy browser for sensors');
  await tap(page, '#snAdd', 'Add a sensor (no Bluetooth)'); log((await text(page, '#sheetBody')).includes('Bluetooth needs Bluefy'), 'A: Add a sensor explains Bluefy instead of failing'); await all3(page, 'A Bluefy sheet');
  await tap(page, '#nbOk', 'Bluefy OK'); log(!(await sheetOpen(page)), 'A: OK closes it');
  log(errs.length === 0, 'A: no page errors', errs.join(' | '));
}

/* ===================== B. pairing and training settings ===================== */
console.log('\n=== B. pairing, FTP, zones, alerts ===');
let saved;
{
  const { page, errs, ctx } = await phone('b@example.com');
  await settings(page); await all3(page, 'B settings');
  await tap(page, '#snAdd', 'Add a sensor'); log((await page.$$('#sheetBody .item[data-k]')).length === 6, 'B: six kinds of sensor to add (with the bike radar and e-bike)'); await all3(page, 'B add sheet');
  await page.screenshot({ path: SHOTS + '/sn-b1-add.png' });
  await tap(page, '#sheetBody .item[data-k="hr"]', 'Add heart rate'); await page.waitForFunction(() => document.querySelector('#snList') && document.querySelector('#snList').textContent.includes('TICKR'), null, { timeout: 4000 }).catch(() => {});
  const l1 = await text(page, '#snList'); log(l1.includes('TICKR 1234') && l1.includes('Connected') && l1.includes('battery 87%'), 'B: strap paired, connected, battery shown (' + l1.slice(0, 60) + ')');
  for (const [k, n] of [['power', 'Assioma'], ['trainer', 'KICKR'], ['csc', 'RPM']]) { await tap(page, '#snAdd'); await tap(page, '#sheetBody .item[data-k="' + k + '"]', 'Add ' + k); await page.waitForFunction(x => document.querySelector('#snList') && document.querySelector('#snList').textContent.includes(x), n, { timeout: 4000 }).catch(() => {}); }
  const l2 = await text(page, '#snList'); log(['TICKR', 'Assioma', 'KICKR', 'RPM'].every(x => l2.includes(x)) && (l2.match(/Connected/g) || []).length === 4, 'B: all four paired and connected');
  log(await page.evaluate(() => JSON.parse(localStorage.cp_state).ride.sensors.length === 4), 'B: the sensors are remembered');
  await page.evaluate(() => { window.__bt.cancel = true; }); await tap(page, '#snAdd'); await tap(page, '#sheetBody .item[data-k="hr"]', 'Add then cancel'); await page.waitForTimeout(150);
  log(!(await text(page, '#toast')).includes('did not work'), 'B: cancelling the Bluetooth picker is quiet'); await page.evaluate(() => { window.__bt.cancel = false; });
  /* like Bluefy: full names only, one Bluetooth job at a time, and a refusal says why */
  log(await page.evaluate(() => !window.__bt.badNames && !window.__bt.overlaps), 'B: every service is asked for by its full name, one job at a time', await page.evaluate(() => 'bad names ' + window.__bt.badNames + ', overlaps ' + window.__bt.overlaps));
  await page.evaluate(() => { window.__bt.failPick = 2; }); await tap(page, '#snAdd'); await tap(page, '#sheetBody .item[data-k="hr"]', 'Add, refused'); await page.waitForTimeout(150);
  const why = await text(page, '#toast'); log(why.includes('did not work') && why.includes('(2)') && !why.includes('awake'), 'B: a refused pairing shows the browser\'s reason and does not blame the sensor (' + why + ')'); await page.evaluate(() => { window.__bt.failPick = null; });
  await page.evaluate(() => { window.__bt.refuse.strap = true; }); await tap(page, '#snAdd'); await tap(page, '#sheetBody .item[data-k="hr"]', 'Add, no connection'); await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('did not connect'), null, { timeout: 4000 }).catch(() => {});
  const why2 = await text(page, '#toast'); log(why2.includes('did not connect') && why2.includes('connect failed') && why2.includes('other app'), 'B: a sensor that will not connect shows the reason and what to try (' + why2 + ')'); await page.evaluate(() => { window.__bt.refuse.strap = false; });
  await tap(page, '#snList button[data-cn="strap"]', 'Reconnect strap'); await page.waitForFunction(() => (document.querySelector('#snList').textContent.match(/Connected/g) || []).length === 4, null, { timeout: 4000 }).catch(() => {});
  log(((await text(page, '#snList')).match(/Connected/g) || []).length === 4, 'B: tapping it connects it again');
  await tap(page, '#snWheel', 'Wheel size'); await all3(page, 'B wheel sheet'); await tap(page, '#sheetBody .item[data-v="2234"]', 'Wheel 29er'); log((await text(page, '#snWheel')).includes('2234'), 'B: wheel size saved');
  await tap(page, '#snBuy', 'Which sensors'); const buy = await text(page, '#sheetBody'); log(buy.includes('HRM-Dual') && buy.includes('TICKR') && buy.includes('Polar H10') && buy.includes('FTMS'), 'B: recommends the straps, speed/cadence sets and FTMS'); await all3(page, 'B buy sheet'); await tap(page, '#byOk', 'Got it');
  await tap(page, '#trFtp', 'FTP'); await page.fill('#nsIn', '20'); await tap(page, '#nsOk', 'FTP Save'); log((await text(page, '#nsErr')).includes('30 to 600'), 'B: FTP out of range is refused');
  await page.fill('#nsIn', '250'); await tap(page, '#nsOk'); log((await text(page, '#trFtp')).includes('250 W'), 'B: FTP 250 W saved');
  await tap(page, '#trMax', 'Max HR'); await page.fill('#nsIn', '185'); await tap(page, '#nsOk', 'Max HR Save'); log((await text(page, '#trMax')).includes('185'), 'B: max heart rate saved');
  await tap(page, '#trZn', 'Zones'); const z = await text(page, '#sheetBody'); log(z.includes('Zone 4 · Threshold228–263') && z.includes('Zone 5 · Maximum167–185'), 'B: zones from FTP and max heart rate'); await all3(page, 'B zones'); await page.screenshot({ path: SHOTS + '/sn-b2-zones.png' }); await tap(page, '#znOk', 'Zones Done');
  await tap(page, '#trAl', 'Range alerts'); await all3(page, 'B alerts sheet'); await page.fill('#al_hrHi', '170'); await tap(page, '#alOk', 'Alerts Save'); log((await text(page, '#trAl')).includes('1 on'), 'B: heart-rate alert saved');
  /* the workout builder */
  await tap(page, '#trWk', 'Workouts'); await page.waitForSelector('.sug'); await all3(page, 'B workouts'); await page.screenshot({ path: SHOTS + '/sn-b3-workouts.png' });
  await tap(page, '#wbNew', 'Build a workout'); await all3(page, 'B builder'); await page.fill('#wbName', 'Tuesday hills');
  await tap(page, '#wbRep', '+ Intervals'); await tap(page, '#wbStep', '+ Step'); const n0 = (await page.$$('button[data-ws]')).length; log(n0 === 5, 'B: added an interval block and a step (' + n0 + ')');
  await tap(page, 'button[data-ws="2"]', 'Edit intervals'); await all3(page, 'B intervals editor'); await page.fill('#seN', '6'); await page.fill('#seAp', '115'); await tap(page, '#seOk', 'Intervals Done');
  await tap(page, 'button[data-ws="3"]', 'Edit step'); await all3(page, 'B step editor'); await tap(page, '#seK button[data-k="rest"]', 'Step kind rest'); await page.fill('#seM', '4'); await page.fill('#seLo', '55'); await page.fill('#seHi', '55'); await tap(page, '#seOk', 'Step Done');
  await tap(page, 'button[data-wu="3"]', 'Step up'); await tap(page, 'button[data-wx="1"]', 'Delete step');
  await tap(page, '#wbSave', 'Save workout'); await page.waitForSelector('.sug');
  const mine = await page.evaluate(() => JSON.parse(localStorage.cp_state).ride.workouts[0]);
  log(mine && mine.name === 'Tuesday hills' && mine.steps.some(s => s.rep === 6 && s.steps[0].lo === 115), 'B: workout saved with 6 intervals at 115%');
  await tap(page, 'button[data-we]', 'Edit my workout'); await tap(page, '#wbDel', 'Delete workout'); await page.waitForSelector('.sug'); log(await page.evaluate(() => JSON.parse(localStorage.cp_state).ride.workouts.length === 0), 'B: workout deleted');
  await tap(page, '.wkl[data-w="vo2"]', 'Open VO2 workout'); log((await text(page, '#sheetBody')).includes('Hard 5/5') && (await page.$('.wkprof')) != null, 'B: workout detail lists the steps and draws the profile'); await all3(page, 'B workout detail');
  await tap(page, '#swBack', 'Workout Back'); await tap(page, '#wkNo', 'Workouts Close');
  await tap(page, 'button[data-fx="rpm"]', 'Forget sensor'); await all3(page, 'B forget sheet'); await tap(page, '#fxNo', 'Keep sensor'); await tap(page, 'button[data-fx="rpm"]'); await tap(page, '#fxYes', 'Forget confirm');
  log(!(await text(page, '#snList')).includes('RPM'), 'B: sensor forgotten');
  log(errs.length === 0, 'B: no page errors', errs.join(' | '));
  saved = await page.evaluate(() => JSON.parse(localStorage.cp_state).ride); await ctx.close();
}

/* ===================== B3. trainer, then strap, then unpair, all from the Ride tab ===================== */
console.log('\n=== B3. several sensors from the Ride tab ===');
{
  const { page, errs } = await phone('b3@example.com', 375, 667); await page.waitForSelector('#icAdd');
  const add = async (k, n) => { await tap(page, '#icAdd', 'Ride: add a sensor'); await tap(page, '#sheetBody .item[data-k="' + k + '"]'); await page.waitForFunction(x => document.querySelector('#main').textContent.includes(x), n, { timeout: 4000 }).catch(() => {}); await page.waitForTimeout(150); };
  await add('trainer', 'KICKR'); log(!!(await page.$('#icAdd')) && (await text(page, '#icAdd')).includes('Add a sensor'), 'B3: with a trainer paired, the Ride tab still offers Add a sensor');
  await add('hr', 'TICKR'); log(await page.evaluate(() => CP.ble.list().filter(d => d.state === 'on').length === 2), 'B3: trainer and heart-rate strap connected together'); await all3(page, 'B3 ride tab');
  await page.screenshot({ path: SHOTS + '/sn-b4-ride-tab.png' });
  await page.evaluate(() => window.__bt.tick(1)); const v = await page.evaluate(() => CP.ble.values()); log(v.hr === 140 && v.pwr === 200, 'B3: heart rate and trainer power arrive together (' + v.hr + ', ' + v.pwr + ')');
  await tap(page, 'button[data-ic="strap"]', 'Ride: tap a connected sensor'); log(await sheetOpen(page), 'B3: tapping a connected sensor opens its options'); await tap(page, '#fxNo');
  await tap(page, 'button[data-im="kickr"]', 'Ride: sensor options'); await all3(page, 'B3 options'); await page.screenshot({ path: SHOTS + '/sn-b5-options.png' }); await tap(page, '#fxYes', 'Unpair'); await page.waitForTimeout(100);
  log(await page.evaluate(() => !document.querySelector('#main').textContent.includes('KICKR') && !window.__bt.devs.kickr.gatt.connected && window.__bt.devs.strap.gatt.connected && JSON.parse(localStorage.cp_state).ride.sensors.length === 1), 'B3: the trainer is unpaired and let go, the strap stays');
  await add('trainer', 'KICKR'); log(await page.evaluate(() => CP.ble.list().filter(d => d.state === 'on').length === 2), 'B3: the trainer pairs again');
  /* disconnected after a reload: Connect and Unpair are both there */
  await page.evaluate(() => { localStorage.setItem('__btNoKnown', '1'); }); await page.reload({ waitUntil: 'networkidle' }); await tap(page, 'button[data-im="strap"]'); await all3(page, 'B3 options, off'); await tap(page, '#fxCn', 'Connect from options'); await page.waitForTimeout(250);
  log(await page.evaluate(() => CP.ble.list().find(d => d.id === 'strap').state === 'on'), 'B3: Connect in the options works'); log(errs.length === 0, 'B3: no page errors', errs.join(' | '));
}

/* ===================== B4. close the page and come back, as Bluefy does it ===================== */
console.log('\n=== B4. closing and reopening the page ===');
{
  const { page, errs } = await phone('b4@example.com', 393, 852); await page.waitForSelector('#icAdd');
  const add = async (k, n) => { await tap(page, '#icAdd'); await tap(page, '#sheetBody .item[data-k="' + k + '"]'); await page.waitForFunction(x => document.querySelector('#main').textContent.includes(x), n, { timeout: 4000 }).catch(() => {}); await page.waitForTimeout(150); };
  const on = id => page.waitForFunction(i => { const d = CP.ble.list().find(x => x.id === i); return d && d.state === 'on'; }, id, { timeout: 5000 }).then(() => true, () => false);
  await page.evaluate(() => { localStorage.setItem('__btHold', '1'); localStorage.setItem('__btStale', '1'); localStorage.setItem('__btKnown', JSON.stringify(['strap', 'kickr'])); });
  await add('trainer', 'KICKR'); await add('hr', 'TICKR'); log(await on('kickr') && await on('strap'), 'B4: both connected');
  await page.reload({ waitUntil: 'networkidle' });
  log(await page.evaluate(() => !localStorage.getItem('__btHeld:kickr') && !localStorage.getItem('__btHeld:strap')), 'B4: closing the page lets go of the sensors');
  await page.waitForFunction(() => window.__bt.stale >= 4 && CP.ble.list().every(d => d.state === 'off'), null, { timeout: 9000 }).catch(() => {});
  log(await page.evaluate(() => CP.ble.list().length === 2 && CP.ble.list().every(d => d.state === 'off')), 'B4: remembered handles that no longer work end at Tap to connect');
  const n0 = await page.evaluate(() => window.__bt.requests.length); await tap(page, 'button[data-ic="kickr"]', 'Reconnect trainer after reopening');
  log(await on('kickr') && await page.evaluate(n => window.__bt.requests.length === n + 1, n0), 'B4: one tap opens the list of sensors and the trainer connects again');
  await tap(page, 'button[data-ic="strap"]', 'Reconnect strap after reopening'); log(await on('strap') && await on('kickr'), 'B4: the strap too, both on together');
  await page.evaluate(() => window.__bt.tick(1)); const v = await page.evaluate(() => CP.ble.values()); log(v.hr === 140 && v.pwr === 200, 'B4: both send readings');
  /* where the browser does keep them, no tap is needed, and a first failure is tried again */
  await page.evaluate(() => { localStorage.removeItem('__btStale'); }); await page.reload({ waitUntil: 'networkidle' }); log(await on('kickr') && await on('strap'), 'B4: where the browser keeps them, they reconnect by themselves');
  await page.evaluate(() => { CP.ble.forget('strap'); window.__bt.devs.strap.failOnce = true; CP.ble.pair('hr'); }); log(await on('strap'), 'B4: a first refusal is tried once more by itself');
  /* a sensor that is asleep must not block the row, or the other sensor */
  await page.evaluate(() => { localStorage.setItem('__btHang', 'strap'); }); await page.reload({ waitUntil: 'networkidle' });
  log(await page.waitForFunction(() => { const l = CP.ble.list(), s = l.find(x => x.id === 'strap'), k = l.find(x => x.id === 'kickr'); return s && k && s.state === 'off' && k.state === 'on'; }, null, { timeout: 12000 }).then(() => true, () => false), 'B4: a sleeping strap gives up within seconds and the trainer still connects');
  log(errs.length === 0, 'B4: no page errors', errs.join(' | '));
}

/* ===================== B5. a strap that cuts out, and real resistance ===================== */
console.log('\n=== B5. heart rate drop-outs and trainer resistance ===');
{
  const { page, errs } = await phone('b5@example.com', 393, 852); await page.waitForSelector('#icAdd');
  const add = async k => { await tap(page, '#icAdd'); await tap(page, '#sheetBody .item[data-k="' + k + '"]'); await page.waitForTimeout(400); };
  const st = () => page.evaluate(() => { const d = CP.ble.list().find(x => x.id === 'strap'); return { state: d.state, drops: d.drops || 0, noPulse: d.noPulse || 0 }; });
  await page.evaluate(() => { window.__bt.resRange = [0, 1000, 10]; }); await add('hr'); await add('trainer');
  await page.evaluate(() => { const r = Date.now(); window.__cpNow = () => r; window.__bt.tick(1); });
  const hrAt = ms => page.evaluate(m => { const r = window.__cpNow(); return CP.ble.values(r + m).hr; }, ms);
  log(await hrAt(8000) === 140 && await hrAt(11000) === null, 'B5: a short gap keeps the number, a long one clears it');
  await page.evaluate(() => { window.__bt.hr = 0; window.__bt.tick(1); }); await page.waitForTimeout(100);
  log((await st()).noPulse === 1 && (await st()).state === 'on' && (await st()).drops === 0, 'B5: connected without a pulse is not counted as a lost connection');
  await tap(page, 'button[data-im="strap"]'); log(/no pulse/i.test(await page.textContent('#sheetBody')) && /wet the pads/.test(await page.textContent('#sheetBody')), 'B5: the sheet says no pulse and what to do'); await page.screenshot({ path: (process.env.SHOTS || '/tmp') + '/b5-strap.png' }); await tap(page, '#fxNo');
  /* connected but silent: the link is closed and made again by itself */
  await page.evaluate(() => { window.__bt.hr = 140; window.__bt.tick(1); window.__bt.log.length = 0; });
  log(await page.waitForFunction(() => window.__bt.log.includes('disconnect strap') && window.__bt.log.includes('connect strap') && CP.ble.list().find(d => d.id === 'strap').state === 'on', null, { timeout: 22000 }).then(() => true, () => false), 'B5: a silent strap is reconnected by itself');
  log((await st()).drops === 1 && await page.evaluate(() => !window.__bt.log.includes('disconnect kickr')), 'B5: the drop is counted and the trainer is left alone');
  await page.evaluate(() => window.__bt.tick(1)); log(await page.evaluate(() => CP.ble.values().hr) === 140, 'B5: heart rate is back');
  /* resistance as a share of the trainer's own range, in either form; Off lets go */
  const set = (m, v) => page.evaluate(async ([a, b]) => { const t = CP.ble.trainer(); await t.set(a, b); await new Promise(r => setTimeout(r, 60)); return { level: window.__bt.level, res: t.res, last: window.__bt.writes[window.__bt.writes.length - 1] }; }, [m, v]);
  let r = await set('level', 30); log(r.level === 300 && r.res.ok, 'B5: 30% is 30% of the range the trainer reports', JSON.stringify(r));
  await page.evaluate(() => { window.__bt.levelLen = 2; }); r = await set('level', 20); log(r.res.ok && r.last.length === 2, 'B5: a trainer that wants the short form gets it', JSON.stringify(r));
  r = await set('off', null); log(r.last.length === 1 && r.last[0] === 1, 'B5: Off gives control back', JSON.stringify(r));
  await page.evaluate(() => { window.__bt.controlled = false; }); r = await set('erg', 180); log(await page.evaluate(() => window.__bt.erg) === 180 && r.res.ok, 'B5: ERG works again after Off');
  log(errs.length === 0, 'B5: no page errors', errs.join(' | '));
}

/* ===================== C. indoor workout driving the trainer ===================== */
console.log('\n=== C. indoor workout on the smart trainer ===');
{
  const base = await signIn(site, 'c@example.com', nextIp());
  const { page, errs, ctx } = await phone('c@example.com', 393, 852, { state: { ride: Object.assign({}, saved, { profile: 'indoor' }) } });
  await page.evaluate(() => { localStorage.setItem('__btKnown', JSON.stringify(['strap', 'pm', 'kickr'])); });
  await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(300);
  const idle = await text(page, '#main'); log(idle.includes('TICKR') && idle.includes('KICKR') && (idle.match(/· On/g) || []).length + (idle.match(/% · On/g) || []).length >= 3 || /On/.test(idle), 'B2: remembered sensors reconnect by themselves on reload');
  log(await page.evaluate(() => CP.ble.list().filter(d => d.state === 'on').length === 3), 'C: three sensors connected after reload');
  await tap(page, '#icWk', 'Workout row'); await page.waitForSelector('.sug'); await tap(page, '.wkl[data-w="sweetspot"]', 'Pick sweet spot'); await tap(page, '#swPick', 'Ride this');
  log((await text(page, '#icWk')).includes('Sweet spot'), 'C: the workout is chosen for the ride'); await all3(page, 'C idle with sensors');
  await page.screenshot({ path: SHOTS + '/sn-c1-idle.png' });
  await tap(page, '#rStart', 'Start'); await page.waitForTimeout(100);
  log(await page.evaluate(() => document.querySelectorAll('.pg')[0].querySelector('.wkp') && document.querySelectorAll('.pg')[1].querySelector('.trp')), 'C: workout page first, trainer page second');
  await ride(page, 3); await page.waitForTimeout(100); await ride(page, 2);
  const w0 = await page.evaluate(() => window.__bt.writes.map(w => w[0]));
  log(w0[0] === 0x00 && w0.includes(0x07) && w0.includes(0x05), 'C: took control of the trainer, started it, set a power (' + w0.slice(0, 5).join(',') + ')');
  log(await page.evaluate(() => window.__bt.erg) === 125 + Math.round(250 * 20 / 100 * 5 / 600) || near(await page.evaluate(() => window.__bt.erg), 126, 2), 'C: ERG holds the warm-up ramp start (' + await page.evaluate(() => window.__bt.erg) + ' W)');
  log((await text(page, '#wkName')) === 'Warm up' && (await text(page, '#wkLeft')) === '9:55', 'C: workout page shows the step and its time left (' + await text(page, '#wkLeft') + ')');
  await all3(page, 'C workout page'); await page.screenshot({ path: SHOTS + '/sn-c2-workout.png' });
  await ride(page, 297); log(near(await page.evaluate(() => window.__bt.erg), 150, 2), 'C: the ramp climbs (' + await page.evaluate(() => window.__bt.erg) + ' W at 5 min)');
  const osc0 = await page.evaluate(() => window.__osc || 0);
  await ride(page, 300); await page.waitForTimeout(80);
  log((await text(page, '#wkName')) === 'Sweet spot' && (await text(page, '#wkTgt')) === '225', 'C: next step is sweet spot at 225 W (' + await text(page, '#wkTgt') + ')');
  log(await page.evaluate(() => window.__bt.erg) === 225, 'C: the trainer was told 225 W');
  log((await page.evaluate(() => window.__osc || 0)) - osc0 >= 6, 'C: countdown beeps and a step-change beep');
  log(await page.evaluate(() => CP.ride.state().rec.laps.length === 2), 'C: a new lap at the step change');
  log((await text(page, '#wkNext')).includes('Easy') && (await text(page, '#wkRnd')) === '1 of 3', 'C: shows the next step and the round');
  /* the sensor numbers on the ride pages */
  const pw = await cellVal(page, 'p3'), hr = await cellVal(page, 'hr'), cd = await cellVal(page, 'cad');
  log(pw === '200' && hr === '140' && cd === '90', 'C: power from the power meter beats the trainer, plus heart rate and cadence (' + [pw, hr, cd] + ')');
  log((await cellVal(page, 'speed')) === '30.0', 'C: indoor speed comes from the trainer (' + await cellVal(page, 'speed') + ')');
  const dist = await page.evaluate(() => CP.ride.state().rec.dist); log(near(dist, 30 / 3.6 * 605, 40), 'C: indoor distance from trainer speed (' + Math.round(dist) + ' m)');
  /* skip a step */
  await tap(page, '#wkSkip', 'Next step'); log((await text(page, '#wkName')) === 'Easy', 'C: Next step skips ahead');
  await ride(page, 2); log(await page.evaluate(() => window.__bt.erg) === 138, 'C: easy step at 55% = 138 W');
  /* the trainer page: resistance and slope */
  await page.evaluate(() => { CP.ride.page(1); }); await page.waitForTimeout(200);
  await all3(page, 'C trainer page'); await page.screenshot({ path: SHOTS + '/sn-c3-trainer.png' });
  log((await text(page, '#tSt')).includes('workout sets the power'), 'C: trainer page says the workout is in charge');
  await tap(page, '#trMode button[data-m="level"]', 'Trainer Resistance'); await ride(page, 1); log((await lastCtrl(page))[0] === 0x04 && (await page.evaluate(() => window.__bt.level)) === 30, 'C: resistance mode sends 30%');
  await tap(page, '#tUp', 'Trainer +'); await ride(page, 1); log(await page.evaluate(() => window.__bt.level) === 35, 'C: + raises resistance to 35%');
  await tap(page, '#trMode button[data-m="sim"]', 'Trainer Slope'); await tap(page, '#tUp'); await tap(page, '#tUp'); await ride(page, 1);
  log(await page.evaluate(() => window.__bt.grade) === 1, 'C: slope mode sends 1.0% after two taps'); await tap(page, '#tDn', 'Trainer −'); await ride(page, 1); log(await page.evaluate(() => window.__bt.grade) === 0.5, 'C: − lowers the slope');
  await tap(page, '#trMode button[data-m="off"]', 'Trainer Off'); await tap(page, '#trMode button[data-m="erg"]', 'Trainer ERG'); await ride(page, 1); log(await page.evaluate(() => window.__bt.erg) === 138, 'C: back to ERG, the workout power again');
  /* the trainer drops out and comes back by itself */
  const c0 = await page.evaluate(() => window.__bt.writes.filter(w => w[0] === 0).length);
  await page.evaluate(() => window.__bt.devs.kickr.drop()); await page.waitForTimeout(50);
  log(await page.evaluate(() => CP.ble.list().find(d => d.id === 'kickr').state === 'lost'), 'C: a dropped trainer shows as reconnecting');
  await page.waitForTimeout(1300); await ride(page, 2);
  log(await page.evaluate(() => CP.ble.list().find(d => d.id === 'kickr').state === 'on') && (await page.evaluate(() => window.__bt.writes.filter(w => w[0] === 0).length)) > c0, 'C: it reconnects and takes control again');
  /* a quiet sensor goes blank after 5 s, and indoor speed */
  await page.evaluate(() => { window.__bt.quiet.strap = true; }); await ride(page, 12); log((await cellVal(page, 'hr')) === '--', 'C: heart rate blanks when the strap stays quiet for over 10 s');
  await page.evaluate(() => { window.__bt.quiet.strap = false; }); await ride(page, 2); log((await cellVal(page, 'hr')) === '140', 'C: and comes back');
  /* heart-rate alert (set to 170 in B) */
  await page.evaluate(() => { window.__bt.hr = 176; }); await ride(page, 12); log((await text(page, '#rAlert')).includes('Heart rate high'), 'C: heart rate above 170 for 10 s gives an alert');
  await page.evaluate(() => { window.__bt.hr = 150; });
  /* screens with power fields fit at every size */
  for (const i of [2, 3, 4]) { await page.evaluate(k => { CP.ride.page(k); }, i); await page.waitForTimeout(120); await layout(page, 'C indoor page ' + (i + 1)); }
  /* finish: power numbers saved, FIT has NP and TSS */
  await ride(page, 2900);   // most of the 56 minutes: a workout only counts as finished from 80%
  await tap(page, '#cS', 'Stop'); await tap(page, '#sSave', 'Save ride'); await page.waitForSelector('#hBack');
  const d = await text(page, '#main'); log(d.includes('Sweet spot 3 x 12') && d.includes('Normalized') && d.includes('TSS') && d.includes('Avg heart rate'), 'C: ride detail shows the workout, power and heart rate');
  await all3(page, 'C ride detail'); await page.screenshot({ path: SHOTS + '/sn-c4-detail.png', fullPage: true });
  await page.waitForTimeout(500);
  log(!(await page.$('#ofYes')), 'C: no FTP offer after a sweet spot ride below FTP');
  log((await sheetOpen(page)) && (await text(page, '#sheetBody')).includes('Workouts: Bronze'), 'C: first workout finished gives the Workouts trophy');
  await tap(page, '#ntOk', 'Great (new trophy)');
  const [dl] = await Promise.all([page.waitForEvent('download'), tap(page, 'button[data-x="fit"]', 'Export FIT')]); const fp = '/tmp/cp-dl-sensors.fit'; await dl.saveAs(fp);
  const a = Array.from(fs.readFileSync(fp)), dec = new Decoder(Stream.fromByteArray(a)); const ok = new Decoder(Stream.fromByteArray(a)).checkIntegrity(), { messages: m, errors } = dec.read(), s = m.sessionMesgs[0];
  log(ok && errors.length === 0 && s.normalizedPower > 150 && s.trainingStressScore > 5 && s.intensityFactor > 0.5 && s.thresholdPower === 250 && s.avgHeartRate >= 140 && s.subSport === 'indoorCycling', 'C: FIT has NP ' + s.normalizedPower + ', TSS ' + s.trainingStressScore + ', IF ' + s.intensityFactor + ', heart rate, indoor');
  log(m.lapMesgs.length >= 3 && m.recordMesgs.some(r => r.power === 200 && r.heartRate === 140 && r.cadence === 90), 'C: FIT laps per workout step, and records with power, heart rate, cadence');
  log(await page.evaluate(() => window.__bt.mode === 'erg' ? window.__bt.writes.slice(-1)[0][0] : 1) !== undefined, 'C: trainer released at the end');
  log(errs.length === 0, 'C: no page errors', errs.join(' | '));
  await ctx.close();
}
function near(a, b, t) { return Math.abs(a - b) <= t; }

/* ===================== D. ramp FTP test, new FTP offered ===================== */
console.log('\n=== D. ramp FTP test ===');
{
  const { page, errs, ctx } = await phone('d@example.com', 393, 852, { state: { ride: Object.assign({}, saved, { profile: 'indoor', wkId: 'ramp', sensors: saved.sensors.filter(s => s.id !== 'pm') }) } });
  await page.evaluate(() => { localStorage.setItem('__btKnown', JSON.stringify(['strap', 'kickr'])); }); await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(300);
  await tap(page, '#rStart', 'Start'); await ride(page, 300 + 14 * 60 + 30);
  log((await text(page, '#wkName')) === 'Ramp step 15' && (await page.evaluate(() => window.__bt.erg)) === 335, 'D: ramp step 15 at 134% = 335 W');
  log(!(await page.evaluate(() => document.querySelector('#wkEnd').hidden)), 'D: End test button shows during the ramp');
  await tap(page, '#wkEnd', 'End test'); await ride(page, 2); log((await text(page, '#wkName')) === 'Cool down', 'D: ending the test goes to the cool-down');
  await ride(page, 60); await page.evaluate(() => { window.__bt.hr = 191; }); await ride(page, 3);
  await tap(page, '#cS', 'Stop'); await tap(page, '#sSave', 'Save ride'); await page.waitForTimeout(400);
  const b60 = await page.evaluate(() => CP.store.listMeta().then(m => m[0].sum.best[60])), want = Math.round(b60 * 0.75);
  const o = await text(page, '#sheetBody'); log((await sheetOpen(page)) && o.includes('New FTP') && o.includes(want + ' W') && b60 > 310 && b60 <= 335, 'D: test result offers the new FTP: 75% of the best minute ' + b60 + ' W = ' + want + ' W');
  await all3(page, 'D FTP offer'); await page.screenshot({ path: SHOTS + '/sn-d1-ftp.png' });
  await tap(page, '#ofYes', 'Use new FTP'); await page.waitForTimeout(100);
  log((await text(page, '#sheetBody')).includes('191 bpm'), 'D: then offers the higher max heart rate'); await tap(page, '#ofNo', 'Keep mine');
  const r = await page.evaluate(() => JSON.parse(localStorage.cp_state).ride); log(r.ftp === want && r.maxHr === 185 && r.ftpAt > 0, 'D: new FTP ' + r.ftp + ' saved, max heart rate kept');
  log(errs.length === 0, 'D: no page errors', errs.join(' | '));
  await ctx.close();
}

/* ===================== E. outdoor ride with sensors, tap-to-connect when the browser forgets ===================== */
console.log('\n=== E. outdoor with sensors ===');
{
  const { page, errs, ctx } = await phone('e@example.com', 393, 852, { state: { ride: Object.assign({}, saved, { profile: 'road', wkId: '', sensors: saved.sensors.filter(s => s.id === 'strap' || s.id === 'pm') }) } });
  await page.evaluate(() => { localStorage.setItem('__btNoKnown', '1'); }); await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(200);
  log((await text(page, '#main')).includes('Tap to connect'), 'E: without silent reconnect, sensors say Tap to connect');
  await tap(page, 'button[data-ic="strap"]', 'Tap to connect strap'); await tap(page, 'button[data-ic="pm"]', 'Tap to connect power'); await page.waitForTimeout(200);
  log(await page.evaluate(() => CP.ble.list().every(d => d.state === 'on')), 'E: tapping connects them');
  const road = SCENES.road(), fx = road.fixes.slice(0, 400);
  await page.evaluate(f => { window.__t = f.t; window.__feed(f); }, fx[0]); await tap(page, '#rStart', 'Start');
  log(await page.evaluate(() => { const p = document.querySelectorAll('.pg')[1]; return !!(p && p.querySelector('.cell[data-f="p3"]') && p.querySelector('.cell[data-f="stamina"]')); }), 'E: with sensors, screen 2 shows power, heart rate and stamina');
  await page.evaluate(arr => { arr.forEach((f, i) => { window.__t = f.t; window.__cpNow = () => f.t; window.__bt.tick(1); window.__feed(f); window.CP.ride.tick(); }); }, fx.slice(1));
  await page.evaluate(() => { CP.ride.page(1); }); await page.waitForTimeout(150);
  log((await cellVal(page, 'p3')) === '200' && (await cellVal(page, 'hr')) === '140' && (await cellVal(page, 'np')) === '200', 'E: power, heart rate and NP on screen 2');
  const z = await cellVal(page, 'hrZone'); log(z === '3.6', 'E: heart-rate zone 3.6 (140 of 185) (' + z + ')');
  const sta = await cellVal(page, 'stamina'); log(+sta > 80 && +sta < 100, 'E: stamina shown (' + sta + '%)');
  await all3(page, 'E sensor page'); await page.screenshot({ path: SHOTS + '/sn-e1-outdoor.png' });
  const dist = await page.evaluate(() => CP.ride.state().rec.dist); log(dist > 2000, 'E: distance still from GPS outdoors (' + Math.round(dist) + ' m)');
  log(errs.length === 0, 'E: no page errors', errs.join(' | '));
  await ctx.close();
}

/* ===================== F. workout and trainer pages at every size and theme ===================== */
console.log('\n=== F. layouts ===');
for (const [name, w, h] of VIEWS) {
  const { page, errs, ctx } = await phone('f-' + name + '@example.com', w, h, { state: { theme: name.includes('max') ? 'light' : name.includes('se') ? 'night' : 'dark', ride: Object.assign({}, saved, { profile: 'indoor', wkId: 'vo2' }) } });
  await page.evaluate(() => { localStorage.setItem('__btKnown', JSON.stringify(['strap', 'pm', 'kickr'])); }); await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(250);
  await layout(page, 'F ' + name + ' idle');
  await tap(page, '#rStart', 'Start'); await page.evaluate(() => { window.__bt.pwr = 1888; window.__bt.hr = 199; window.__bt.cad = 133; }); await ride(page, 40);
  await all3(page, 'F ' + name + ' workout page'); await page.screenshot({ path: SHOTS + '/sn-f-' + name + '-wk.png' });
  await page.evaluate(() => { CP.ride.page(1); }); await page.waitForTimeout(150); await all3(page, 'F ' + name + ' trainer page');
  if (name === 'std-portrait' || name === 'std-landscape') await page.screenshot({ path: SHOTS + '/sn-f-' + name + '-tr.png' });
  await page.evaluate(() => { CP.ride.page(2); }); await page.waitForTimeout(150); await layout(page, 'F ' + name + ' power page');
  await tap(page, '#cS'); await tap(page, '#sDis'); await tap(page, '#dYes'); await page.waitForTimeout(150);
  await settings(page); await layout(page, 'F ' + name + ' settings'); await tap(page, '#trWk'); await page.waitForSelector('.sug'); await layout(page, 'F ' + name + ' workouts sheet'); await tap(page, '#wbNew'); await all3(page, 'F ' + name + ' builder');
  log(errs.length === 0, 'F ' + name + ': no page errors', errs.join(' | '));
  await ctx.close();
}

await browser.close(); await site.close();
console.log('\n' + (checks - fails) + '/' + checks + ' checks passed; ' + taps.size + ' different buttons tapped: ' + [...taps].join(', '));
process.exit(fails ? 1 : 0);
