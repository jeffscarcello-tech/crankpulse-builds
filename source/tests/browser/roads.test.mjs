// v0.6.1: routes on roads (OpenRouteService through the Worker, answered here by a fake service), loops on roads, the way
// back on roads when off course, and crash alerts on family phones (Web Push, decrypted here the way a phone does).
// Run: node tests/browser/roads.test.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url'; import nodeCrypto from 'node:crypto';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { openPhone, signIn, layoutKit } from './rideKit.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(here, '..', '..', '..', 'dist'), SHOTS = process.env.SHOTS || '/tmp/cp-shots'; fs.mkdirSync(SHOTS, { recursive: true });
let fails = 0, checks = 0; const taps = new Set(); const log = (ok, n, extra) => { checks++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok || !extra ? '' : '\n     ' + extra)); };
const { all3 } = layoutKit(log);

/* ---- push keys for the server, and the fake push service that decrypts what arrives ---- */
const b64u = b => Buffer.from(b).toString('base64url');
const vk = nodeCrypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }), vj = vk.privateKey.export({ format: 'jwk' });
const VPUB = b64u(Buffer.concat([Buffer.from([4]), Buffer.from(vj.x, 'base64url'), Buffer.from(vj.y, 'base64url')]));
function phoneKeys() { const e = nodeCrypto.createECDH('prime256v1'); e.generateKeys(); return { e, auth: nodeCrypto.randomBytes(16) }; }
function decrypt(ph, body) {
  const salt = body.subarray(0, 16), idlen = body[20], asPub = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen), uaPub = ph.e.getPublicKey(), secret = ph.e.computeSecret(asPub);
  const ikm = Buffer.from(nodeCrypto.hkdfSync('sha256', secret, ph.auth, Buffer.concat([Buffer.from('WebPush: info\0'), uaPub, asPub]), 32));
  const cek = Buffer.from(nodeCrypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16)), nonce = Buffer.from(nodeCrypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const d = nodeCrypto.createDecipheriv('aes-128-gcm', cek, nonce); d.setAuthTag(ct.subarray(ct.length - 16)); const pt = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]); return JSON.parse(pt.subarray(0, pt.length - 1).toString());
}
const PH = {}, pushes = [];   // endpoint -> keys of that phone; pushes: what each phone got

/* ---- the fake road service: follows the asked points with a bend in each leg, names the streets ---- */
const ors = { mode: 'ok', calls: [] };
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => {
  u = String(u);
  if (u.startsWith('https://fcm.googleapis.com/')) { const ph = PH[u]; pushes.push({ ep: u, m: ph ? decrypt(ph, Buffer.from(o.body)) : null }); return new Response('', { status: 201 }); }
  if (!u.startsWith('https://api.heigit.org/openrouteservice/')) return realFetch(u, o);
  const q = JSON.parse(o.body); ors.calls.push(q);
  if (ors.mode === 'noroad') return new Response(JSON.stringify({ error: { code: 2010 } }), { status: 404 });
  if (ors.mode === 'busy') return new Response('{}', { status: 429 });
  const C = q.coordinates, coords = [[C[0][0], C[0][1], 240]], steps = [{ type: 11, name: 'Main St', way_points: [0, 0] }];
  if (q.options && q.options.round_trip) {
    const L = q.options.round_trip.length * (ors.over || 1), d = L / 4 / 111320 / Math.cos(C[0][1] * Math.PI / 180), e = L / 4 / 110540; let i = 0;
    for (const [dx, dy] of [[d, 0], [d, e], [0, e], [0, 0]]) { for (let k = 1; k <= 10; k++) { const p = coords[coords.length - 1]; coords.push([p[0] + (C[0][0] + dx - p[0]) / (11 - k), p[1] + (C[0][1] + dy - p[1]) / (11 - k), 240 + (++i % 7)]); } steps.push({ type: 0, name: 'Loop Rd ' + i, way_points: [coords.length - 1, coords.length - 1] }); }
  } else for (let i = 1; i < C.length; i++) {
    const a = C[i - 1], b = C[i], corner = [b[0], a[1]];   // east-west first, then north-south: a bend like a street grid
    for (let k = 1; k <= 6; k++) coords.push([a[0] + (corner[0] - a[0]) * k / 6, a[1], 240]);
    steps.push({ type: (b[1] > a[1]) === (b[0] > a[0]) ? 0 : 1, name: i === 1 ? 'Oak Ave' : 'Elm St ' + i, way_points: [coords.length - 1, coords.length - 1] });
    for (let k = 1; k <= 6; k++) coords.push([b[0], a[1] + (b[1] - a[1]) * k / 6, 240]);
  }
  steps.push({ type: 10, name: '-', way_points: [coords.length - 1, coords.length - 1] });
  return new Response(JSON.stringify({ features: [{ geometry: { coordinates: coords }, properties: { summary: { distance: q.options && q.options.round_trip ? q.options.round_trip.length * (ors.over || 1) : 1000 }, segments: [{ steps }] } }] }), { status: 200 });
};

const site = await startSite({ env: { ORS_KEY: 'test-key', VAPID_PUBLIC: VPUB, VAPID_PRIVATE: vj.d } }); await installBuild(site.DB, DIST);
const browser = await chromium.launch();
const VIEWS = [['se-portrait', 375, 667], ['std-portrait', 393, 852], ['max-portrait', 430, 932], ['se-landscape', 667, 375], ['std-landscape', 852, 393], ['max-landscape', 932, 430]];
let ipn = 10; const nextIp = () => '10.9.0.' + (ipn++);
const tap = async (page, sel, name) => { await page.tap(sel); taps.add(name || sel); await page.waitForTimeout(70); };
const text = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent : null; }, sel);
const idle = page => page.waitForLoadState('networkidle').then(() => page.waitForTimeout(150));
const views = async (page, label, only) => { for (const v of (only || VIEWS)) { await page.setViewportSize({ width: v[1], height: v[2] }); await page.waitForTimeout(180); await all3(page, label + ' ' + v[0]); } await page.setViewportSize({ width: 393, height: 852 }); await page.waitForTimeout(60); };
const themes = async (page, label) => { for (const th of ['light', 'night', 'dark']) { await page.evaluate(t => { CP.app.st().theme = t; CP.app.save(); document.documentElement.dataset.theme = t; }, th); await page.waitForTimeout(50); await all3(page, label + ' ' + th); } };
const T0 = Date.UTC(2026, 11, 21, 15, 0, 0);
const speech = t => { window.__t = t; window.__cpNow = () => window.__t; window.__spoken = []; Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel() {}, speak(u) { window.__spoken.push(u.text); } } }); window.SpeechSynthesisUtterance = function (x) { this.text = x; }; };
async function rider(email, name) {
  const st = await signIn(site, email, nextIp());
  await fetch(site.url + '/api/me/profile', { method: 'POST', headers: { Authorization: 'Bearer ' + st.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) }); st.user.name = name;
  const o = await openPhone(browser, site, st, 393, 852); await o.ctx.addInitScript(speech, T0);
  await o.page.goto(site.url + '/', { waitUntil: 'networkidle' }); await o.page.waitForTimeout(150); return Object.assign(o, { st });
}
/* a family phone with no account: push is stubbed to hand out these keys (headless Chromium has no push service) */
async function family(url, o = {}) {
  const ph = phoneKeys(), ep = 'https://fcm.googleapis.com/fcm/send/' + nodeCrypto.randomBytes(6).toString('hex'); PH[ep] = ph;
  const x = await openPhone(browser, site, {}, o.w || 393, o.h || 852, o.extra || {});
  await x.ctx.addInitScript(a => {
    if (a.noPush) { delete window.PushManager; return; }
    window.PushManager = window.PushManager || function () {};
    window.__perm = a.perm || 'granted';
    window.Notification = { permission: 'default', requestPermission: () => Promise.resolve(window.__perm) };
    Object.defineProperty(ServiceWorkerRegistration.prototype, 'pushManager', { configurable: true, get() { return { getSubscription: async () => window.__sub || null, subscribe: async opt => { window.__subKey = Array.from(new Uint8Array(opt.applicationServerKey)); window.__sub = { toJSON: () => ({ endpoint: a.ep, keys: { p256dh: a.k, auth: a.au } }) }; return window.__sub; } }; } });
  }, { ep, k: b64u(ph.e.getPublicKey()), au: b64u(ph.auth), perm: o.perm, noPush: o.noPush });
  await x.page.goto(site.url + (url || '/'), { waitUntil: 'networkidle' }); await x.page.waitForTimeout(400); return Object.assign(x, { ep, ph });
}
const lastPush = ep => pushes.filter(p => p.ep === ep).slice(-1)[0];

/* ===================== A. drawing on roads ===================== */
console.log('\n=== A. draw a route on roads ===');
const J = await rider('jeff@example.com', 'Jeff');
{
  const { page, ctx } = J;
  await page.evaluate(() => window.__feed({ t: Date.now(), lat: 49.9, lon: -97.1, alt: 230, acc: 5, spd: 0 })); await page.waitForTimeout(100);
  await tap(page, '#rtPick', 'Route'); await idle(page); await tap(page, '#rtNew', 'Draw'); await page.waitForTimeout(500);
  log((await text(page, '#bdSnapV')) === 'On' && (await text(page, '#bdHow')).includes('follows roads'), 'A: Follow roads is on, and says what it does');
  await views(page, 'A builder empty'); await themes(page, 'A builder empty');
  const box = await page.$eval('#bdMap', e => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; });
  const click = async (fx, fy) => { await page.mouse.click(box[0] + box[2] * fx, box[1] + box[3] * fy); await page.waitForTimeout(250); };
  ors.calls.length = 0; await click(0.2, 0.3); await click(0.7, 0.7); await click(0.3, 0.8); taps.add('Tap map');
  const B = await page.evaluate(() => { const b = CP.routes.state().build; return { pts: b.pts.length, legs: b.legs.map(l => [l.road, l.pts.length, l.wait]) }; });
  log(B.pts === 3 && B.legs.length === 2 && B.legs.every(l => l[0] && l[1] > 10 && !l[2]), 'A: each new leg is asked for on roads and follows them', JSON.stringify(B));
  log(ors.calls.length === 2 && ors.calls.every(q => q.coordinates.length === 2), 'A: one road call per tap (just the new leg)');
  log(await page.evaluate(() => document.querySelector('#bdMap .cp-course').getAttribute('d').split('L').length > 3), 'A: the line on the map has the road corners, not just the 3 tapped points');
  log(!/Finding/.test(await text(page, '#bdKm')) && !(await page.$eval('#bdSave', b => b.disabled)), 'A: distance shown, Save ready: ' + await text(page, '#bdKm'));
  await page.screenshot({ path: SHOTS + '/road-draw.png' });
  await views(page, 'A builder with road'); await themes(page, 'A builder with road');
  await tap(page, '#bdUndo', 'Undo'); log(await page.evaluate(() => CP.routes.state().build.legs.length) === 1, 'A: Undo takes the last leg off too');
  await tap(page, '#bdLoop', 'Back to start'); await page.waitForTimeout(250);
  log(await page.evaluate(() => { const b = CP.routes.state().build; return b.legs.length === 2 && b.legs[1].road; }), 'A: Back to start goes back on roads');
  /* no signal: that leg goes straight, and it says why */
  await ctx.setOffline(true); await click(0.8, 0.2); await ctx.setOffline(false);
  log(await page.evaluate(() => { const l = CP.routes.state().build.legs; return !l[l.length - 1].road && l[l.length - 1].pts.length === 2; }) && (await text(page, '#toast')).includes('No signal'), 'A: no signal: a straight leg, with a message');
  ors.mode = 'noroad'; await click(0.5, 0.5); ors.mode = 'ok';
  log((await text(page, '#toast')).includes('No road near'), 'A: no road near the point: straight there, with a message');
  await tap(page, '#bdUndo', 'Undo'); await tap(page, '#bdUndo', 'Undo');
  /* Follow roads off */
  await tap(page, '#bdSnap', 'Follow roads'); log((await text(page, '#bdSnapV')) === 'Off' && (await text(page, '#bdHow')).includes('straight'), 'A: Follow roads off');
  const n0 = ors.calls.length; await click(0.85, 0.85); log(ors.calls.length === n0 && await page.evaluate(() => { const l = CP.routes.state().build.legs; return !l[l.length - 1].road; }), 'A: off: no road call, straight line');
  await tap(page, '#bdUndo', 'Undo'); await tap(page, '#bdSnap', 'Follow roads'); log((await text(page, '#bdSnapV')) === 'On', 'A: Follow roads on again');
  /* save: the whole route asked once more for the turn prompts with street names */
  const n1 = ors.calls.length;
  await tap(page, '#bdSave', 'Save'); await page.fill('#bdName', 'Road loop'); await tap(page, '#bdOk', 'Save OK'); await page.waitForSelector('#rvUse'); await page.waitForTimeout(200);
  log(ors.calls.length === n1 + 1 && ors.calls[ors.calls.length - 1].coordinates.length === 3, 'A: saving asks for the whole route once (3 points)');
  const r = await page.evaluate(() => CP.routes.get(CP.routes.state().open).then(r => ({ road: r.road, cues: r.cues.map(c => c.type + ':' + c.name) })));
  log(r.road && r.cues.some(c => c.includes('Oak Ave')) && r.cues[r.cues.length - 1].startsWith('finish'), 'A: the saved route has turn prompts with street names: ' + r.cues.join(', '));
  await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(200);
  const r2 = await page.evaluate(() => CP.routes.load().then(a => CP.routes.state().cache = {}).then(() => CP.routes.get(CP.routes.state().list.find(x => x.name === 'Road loop').id)).then(r => r.cues.map(c => c.name).join('|')));
  log(r2.includes('Oak Ave'), 'A: street names are still there after closing the app');
}

/* ===================== B. loops on roads ===================== */
console.log('\n=== B. a loop on roads ===');
{
  const { page } = J;
  await page.evaluate(() => CP.app.go('ride')); await page.waitForTimeout(200);
  await page.evaluate(() => window.__feed({ t: Date.now(), lat: 49.9, lon: -97.1, alt: 230, acc: 5, spd: 0 })); await page.waitForTimeout(100);
  await page.evaluate(() => { CP.app.go('routes'); }); await idle(page);
  await tap(page, '#rtRound', 'Round trip'); await page.waitForTimeout(150);
  log(!!(await page.$('#rtLoop')) && !!(await page.$('#rtFind')), 'B: Round trip offers a loop on roads and My past rides');
  await views(page, 'B round sheet', VIEWS.slice(0, 4)); await themes(page, 'B round sheet');
  await page.fill('#rtKm', '500'); await tap(page, '#rtLoop', 'Make a loop'); log((await text(page, '#rtErr')).includes('2 to 400'), 'B: distance checked');
  await page.fill('#rtKm', '300'); await tap(page, '#rtLoop', 'Make a loop'); log((await text(page, '#rtErr')).includes('up to 200 km'), 'B: loops on roads up to 200 km');
  ors.mode = 'busy'; await page.fill('#rtKm', '20'); await tap(page, '#rtLoop', 'Make a loop'); await page.waitForTimeout(400); ors.mode = 'ok'; console.log('     rtErr: ' + await text(page, '#rtErr'));
  log(/busy/.test(await text(page, '#rtErr')) && !(await page.$eval('#rtLoop', b => b.disabled)), 'B: road map busy: says so, can try again');
  await tap(page, '#rtLoop', 'Make a loop'); await page.waitForSelector('#rvAgain'); await page.waitForTimeout(250);
  const q = ors.calls[ors.calls.length - 1];
  log(Math.abs(q.options.round_trip.length - 20000) < 1400 && q.coordinates.length === 1, 'B: ends up with a loop of about 20 km from here (' + q.options.round_trip.length + ')');
  const m = await text(page, '#main'); log(m.includes('Loop 20') && m.includes('Round trip'), 'B: the loop opens as a route', m.slice(0, 160));
  await views(page, 'B loop preview'); await page.screenshot({ path: SHOTS + '/road-loop.png' });
  const id1 = await page.evaluate(() => CP.routes.state().open), seed1 = q.options.round_trip.seed;
  await tap(page, '#rvAgain', 'Try another loop'); await page.waitForTimeout(500);
  const id2 = await page.evaluate(() => CP.routes.state().open), seed2 = ors.calls[ors.calls.length - 1].options.round_trip.seed;
  log(id2 !== id1 && seed2 !== seed1 && !(await page.evaluate(i => CP.routes.state().list.some(x => x.id === i), id1)), 'B: Try another loop: a different loop replaces it');
  /* the road service makes loops 80% too long, as the real one does: the rider still gets what they asked for */
  const len = () => page.evaluate(() => CP.routes.state().list.find(x => x.id === CP.routes.state().open).len / 1000);
  ors.over = 1.8; const c0 = ors.calls.length; await tap(page, '#rvAgain', 'Try another loop'); await page.waitForTimeout(700); const L1 = await len();
  log(Math.abs(L1 - 20) < 1.6, 'B: loops 80% too long are corrected: asked 20 km, got ' + L1.toFixed(1) + ' km in ' + (ors.calls.length - c0) + ' tries');
  ors.over = 6; const c1 = ors.calls.length; await tap(page, '#rvAgain', 'Try another loop'); await page.waitForTimeout(700); const L2 = await len(), tm = await text(page, '#toast');
  log(L2 > 23 && /closest loop from here is/.test(tm) && ors.calls.length - c1 === 8, 'B: when no loop fits, it says so after 8 tries: ' + tm);
  log((await text(page, '#main')).includes('Loop ' + L2.toFixed(1)), 'B: the name gives the real length'); ors.over = 1;
  await tap(page, '#rvBack', 'Routes back'); await tap(page, '#rtBack', 'Routes to Ride');
}

/* ===================== C. the way back on roads when off course ===================== */
console.log('\n=== C. reroute on roads ===');
{
  const { page } = J;
  /* a straight 3 km route east, then ride it, go 150 m north off it, come back */
  await page.evaluate(() => { const P = []; for (let i = 0; i <= 150; i++) P.push([49.9, -97.1 + i * 20 / 71650, 230]); const r = CP.nav.make(P, { name: 'East road', src: 'drawn' }); return CP.routes.save(r).then(() => CP.routes.choose(r)); });
  await page.evaluate(() => CP.app.go('ride')); await page.waitForTimeout(200);
  const at = (x, y) => [49.9 + y / 110540, -97.1 + x / 71650];
  const fx = []; let t = T0 + 60000; const add = (x, y) => { const p = at(x, y); fx.push({ t: (t += 1000), lat: p[0], lon: p[1], alt: 230, acc: 5, spd: 7 }); };
  for (let x = 0; x <= 700; x += 7) add(x, 0);
  await page.evaluate(f => window.__feed(f), fx[0]); await tap(page, '#rStart', 'Start'); await page.waitForTimeout(200);
  const feed = arr => page.evaluate(a => { a.forEach(f => { window.__t = f.t; window.__cpNow = () => f.t; window.__feed(f); window.CP.ride.tick(); }); }, arr);
  await feed(fx.slice(1));
  const off = []; for (let i = 1; i <= 14; i++) { const p = at(700 + i * 3, 150); off.push({ t: (t += 1000), lat: p[0], lon: p[1], alt: 230, acc: 5, spd: 3 }); }
  const n0 = ors.calls.length; await feed(off); await page.waitForTimeout(500); await feed([Object.assign({}, off[13], { t: (t += 1000) })]);
  const qq = ors.calls[ors.calls.length - 1];
  log(ors.calls.length === n0 + 1 && qq.coordinates.length === 2 && qq.coordinates[1][0] > qq.coordinates[0][0], 'C: off course: asks once for a way back to the route ahead');
  log(await page.evaluate(() => !!CP.guide.detour()) && !!(await page.$('.cp-detour')), 'C: the way back is drawn on the map (dashed)');
  const w = await text(page, '#nvW'); log((/^Way back: (Turn|Keep|Sharp)/.test(w) || w === 'Rejoin the route') && (await page.getAttribute('#nvTop', 'class')).includes('off'), 'C: the turn page shows the way back: ' + w);
  log((await page.evaluate(() => window.__spoken.join(' | '))).includes('New way back to the route'), 'C: it says there is a new way back');
  await views(page, 'C way back', VIEWS.slice(0, 4)); await page.screenshot({ path: SHOTS + '/road-reroute.png' });
  await feed([Object.assign({}, off[13], { t: (t += 5000) })]); log(ors.calls.length === n0 + 1, 'C: no new request every second');
  const back = []; for (let x = 760; x <= 900; x += 7) { const p = at(x, 0); back.push({ t: (t += 1000), lat: p[0], lon: p[1], alt: 230, acc: 5, spd: 7 }); }
  await feed(back);
  log(!(await page.evaluate(() => CP.guide.detour())) && !(await page.$('.cp-detour')) && (await page.evaluate(() => window.__spoken.join(' | '))).includes('Back on course'), 'C: back on the route: the way back goes away');
  /* road routes not set up on the server: off course still points the way, no errors */
  delete site.env.ORS_KEY; await page.evaluate(() => { CP.routes.road.ok = null; CP.guide.state().detAt = 0; });
  const off2 = []; for (let i = 1; i <= 14; i++) { const p = at(900 + i * 3, -160); off2.push({ t: (t += 1000), lat: p[0], lon: p[1], alt: 230, acc: 5, spd: 3 }); }
  await feed(off2); await page.waitForTimeout(400); await feed([Object.assign({}, off2[13], { t: (t += 1000) })]);
  log((await text(page, '#nvW')).startsWith('Off course: route') && await page.evaluate(() => CP.guide.state().detNo === true), 'C: no road routes: the compass arrow to the route, and no more asking');
  site.env.ORS_KEY = 'test-key';
  await tap(page, '#cS', 'Stop'); await tap(page, '#sDis', 'Discard'); await tap(page, '#dYes', 'Discard yes'); await page.waitForTimeout(300);
}

/* ===================== D. family phones get crash alerts ===================== */
console.log('\n=== D. family alerts ===');
let code;
{
  const { page } = J;
  await page.evaluate(() => CP.app.go('settings')); await page.waitForTimeout(250);
  log((await text(page, '#sfFp')).includes('Alerts on family phones') && (await text(page, '#sfFp')).includes('Set up') && !!(await page.$('#sfFam')), 'D: Settings, Safety: Alerts on family phones, and Get alerts for someone else');
  await views(page, 'D settings safety', VIEWS.slice(0, 3));
  await tap(page, '#sfFp', 'Alerts on family phones'); await page.waitForSelector('#fpCode'); code = (await text(page, '#fpCode')).trim();
  log(/^[A-HJ-NP-Z2-9]{6}$/.test(code) && (await text(page, '#sheetBody')).includes('None yet'), 'D: the rider gets a 6-letter code: ' + code);
  await views(page, 'D rider code sheet'); await themes(page, 'D rider code sheet');
  await tap(page, '#fpShare', 'Send the code'); await page.waitForTimeout(150); log(/Copied|alerts=/.test(await text(page, '#toast')), 'D: Send the code (no share sheet here: copied)');
  await tap(page, '#fpNo', 'Close');
}
const M = await family('/');
{
  const { page } = M;
  log((await text(page, '#faCard')).includes('No account needed'), 'D: a signed-out phone has Family alerts on the first screen');
  await views(page, 'D sign-in with family card'); await themes(page, 'D sign-in with family card');
  await tap(page, '#faGo', 'Get alerts with a code'); log(!!(await page.$('#faIn')), 'D: the code sheet opens');
  await views(page, 'D join sheet'); await themes(page, 'D join sheet');
  await tap(page, '#faOn', 'Turn on alerts'); log((await text(page, '#faErr')).includes('6 letters'), 'D: the code is checked');
  await page.fill('#faIn', code.toLowerCase()); await tap(page, '#faOn', 'Turn on alerts'); log((await text(page, '#faErr')).includes('your name'), 'D: a name is needed');
  await page.fill('#faIn', 'ZZZZZZ'); await page.fill('#faNm', 'Mum'); await tap(page, '#faOn', 'Turn on alerts'); await page.waitForTimeout(400);
  log((await text(page, '#faErr')).includes('not right'), 'D: a wrong code is refused');
  await page.fill('#faIn', code.toLowerCase()); await tap(page, '#faOn', 'Turn on alerts'); await page.waitForSelector('#faT'); await page.waitForTimeout(150);
  log((await text(page, '#sheetBody')).includes('Alerts are on') && (await text(page, '#sheetBody')).includes('Jeff'), 'D: alerts are on for Jeff');
  log(await page.evaluate(k => JSON.stringify(window.__subKey) === JSON.stringify(Array.from(Uint8Array.from(atob(k.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - k.length % 4) % 4)), c => c.charCodeAt(0)))), VPUB), 'D: the phone subscribed with the server\'s key');
  await views(page, 'D alerts on');
  await tap(page, '#faT', 'Test (family)'); await page.waitForTimeout(400);
  const p = lastPush(M.ep); log(p && p.m && p.m.title === 'CrankPulse alerts work' && (await text(page, '#faMsg')).includes('on its way'), 'D: Test: a push arrives on this phone and decrypts');
  await tap(page, '#faNo', 'Done'); await page.waitForTimeout(150);
  log((await text(page, '#faCard')).includes('crash alerts for Jeff'), 'D: the first screen says this phone gets alerts for Jeff');
  await page.screenshot({ path: SHOTS + '/family-card.png' });
}
/* a second phone by link, then removed by the rider */
const D2 = await family('/?alerts=' + code);
{
  const { page } = D2;
  log((await page.inputValue('#faIn').catch(() => '')) === code, 'D: the link fills in the code');
  await page.fill('#faNm', 'Dad'); await tap(page, '#faOn', 'Turn on alerts'); await page.waitForSelector('#faT');
  log((await text(page, '#sheetBody')).includes('Alerts are on'), 'D: second phone on by link');
}
/* an iPhone in Safari (not the Home Screen app): how to get there, with the code to type */
const IP = await family('/?alerts=' + code, { noPush: true, extra: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1' } });
{
  const { page } = IP;
  const b = await text(page, '#sheetBody'); log(b.includes('Add to Home Screen') && (await text(page, '#faCode')) === code, 'D: iPhone Safari: steps to the Home Screen app, with the code to type');
  await views(page, 'D iPhone steps'); await themes(page, 'D iPhone steps'); await page.screenshot({ path: SHOTS + '/family-iphone.png' });
  await tap(page, '#faNo', 'Close steps');
}
const DN = await family('/?alerts=' + code, { perm: 'denied' });
{
  const { page } = DN; await page.fill('#faNm', 'Gran'); await tap(page, '#faOn', 'Turn on alerts'); await page.waitForTimeout(300);
  log((await text(page, '#faErr')).includes('blocked') && !(await page.$eval('#faOn', b => b.disabled)), 'D: notifications blocked: says where to allow them');
}
{
  const { page } = J;
  await tap(page, '#sfFp', 'Alerts on family phones'); await page.waitForSelector('#fpCode'); await page.waitForTimeout(100);
  const b = await text(page, '#sheetBody'); log(b.includes('Mum') && b.includes('Dad') && !b.includes('Gran'), 'D: the rider sees Mum\'s and Dad\'s phones');
  await views(page, 'D rider list');
  const dadId = await page.evaluate(() => [...document.querySelectorAll('[data-fr]')].find(x => x.closest('.item').textContent.includes('Dad')).dataset.fr);
  await tap(page, '[data-fr="' + dadId + '"]', 'Remove phone'); await page.waitForTimeout(400);
  log(!(await text(page, '#sheetBody')).includes('Dad'), 'D: Dad\'s phone removed');
  const c1 = (await text(page, '#fpCode')).trim(); await tap(page, '#fpNew', 'New code'); await page.waitForTimeout(400);
  const c2 = (await text(page, '#fpCode')).trim(); log(c2 !== c1 && /^[A-Z2-9]{6}$/.test(c2), 'D: New code');
  await tap(page, '#fpNo', 'Close'); await page.evaluate(() => CP.app.render()); await page.waitForTimeout(150);
  log((await text(page, '#sfFp')).includes('1'), 'D: Settings shows 1 family phone');
  /* a test alert with no email contacts: family phone only */
  await tap(page, '#sfTest', 'Send a test alert'); log((await text(page, '#sheetBody')).includes('test notification goes to 1 family phone'), 'D: the test alert goes to the family phone');
  await tap(page, '#tsGo', 'Send test'); await page.waitForTimeout(500);
  log(lastPush(M.ep).m.title === 'Test alert for Jeff' && (await text(page, '#alMsg')).includes('1 family phone'), 'D: Mum\'s phone got "Test alert for Jeff"');
  log(!pushes.some(p => p.ep === D2.ep && p.m && /Test alert/.test(p.m.title)), 'D: the removed phone got nothing');
  await tap(page, '#alNo', 'Close');
  /* the emergency button during a ride */
  await page.evaluate(() => CP.app.go('ride')); await page.waitForTimeout(150);
  await page.evaluate(f => window.__feed(f), { t: T0 + 900000, lat: 49.9, lon: -97.09, alt: 230, acc: 5, spd: 0 }); await tap(page, '#rStart', 'Start'); await page.waitForTimeout(200);
  await tap(page, '#rMore', 'More'); log((await text(page, '#mSos')).includes('1 family phone'), 'D: the emergency button says who gets it');
  await tap(page, '#mSos', 'Emergency'); log((await text(page, '.crs')).includes('1 family phone'), 'D: the countdown names the family phone');
  await tap(page, '#crGo', 'Send now'); await page.waitForTimeout(600);
  const s = lastPush(M.ep).m; log(s.title === 'Jeff needs help' && /maps\.google\.com\/\?q=49\.9/.test(s.url) && s.kind === 'sos', 'D: Mum\'s phone: "Jeff needs help", tap opens the location');
  log((await text(page, '#alMsg')).includes('Alert sent to 1 family phone'), 'D: the rider sees it was sent');
  await views(page, 'D alert sent', VIEWS.slice(0, 3));
  await tap(page, '#alOk', 'I\'m OK now'); await page.waitForTimeout(600); log(lastPush(M.ep).m.title === 'Jeff is OK', 'D: I\'m OK reaches Mum\'s phone too');
  await tap(page, '#alNo', 'Close'); await tap(page, '#cS', 'Stop'); await tap(page, '#sDis', 'Discard'); await tap(page, '#dYes', 'Discard yes');
}
{
  /* Mum stops the alerts; Get alerts for someone else on a signed-in phone */
  const { page } = M;
  await tap(page, '#faGo', 'Manage alerts'); log((await text(page, '#sheetBody')).includes('Jeff'), 'D: Manage lists Jeff');
  await views(page, 'D manage');
  await tap(page, '[data-ft]', 'Test (manage)'); await page.waitForTimeout(400); log((await text(page, '#faMsg')).includes('on its way'), 'D: Test from Manage');
  await tap(page, '[data-fs]', 'Stop alerts'); await tap(page, '#fsNo', 'Keep alerts'); await tap(page, '[data-fs]', 'Stop alerts'); await tap(page, '#fsYes', 'Stop yes'); await page.waitForTimeout(300);
  log((await text(page, '#sheetBody')).includes('no alerts yet'), 'D: stopped on this phone');
  const l = await fetch(site.url + '/api/watch/list', { headers: { Authorization: 'Bearer ' + J.st.token } }).then(r => r.json()); log(l.list.length === 0, 'D: and gone from the rider\'s list');
  await tap(page, '#faNo', 'Close');
  await J.page.evaluate(() => CP.app.go('settings')); await J.page.waitForTimeout(200); await tap(J.page, '#sfFam', 'Get alerts for someone else'); log(!!(await J.page.$('#faAdd')), 'D: a signed-in phone can get alerts for someone else too'); await tap(J.page, '#faNo', 'Close');
}

/* ---- errors on every phone ---- */
for (const [n, x] of [['rider', J], ['Mum', M], ['Dad', D2], ['iPhone', IP], ['Gran', DN]]) log(!x.errs.length, 'no page errors on ' + n + "'s phone", x.errs.join(' | '));
console.log('\nButtons tapped: ' + taps.size);
await browser.close(); await site.close(); globalThis.fetch = realFetch;
console.log('\n' + (checks - fails) + '/' + checks + ' passed' + (fails ? ', ' + fails + ' FAILED' : ''));
process.exitCode = fails ? 1 : 0;
