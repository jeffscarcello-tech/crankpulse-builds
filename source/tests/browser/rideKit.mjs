// Shared helpers for ride browser tests: a fake phone GPS, clock, wake lock and speaker, plus signed-in contexts.
import { createRequire } from 'node:module'; const require = createRequire(import.meta.url); const { chromium } = require('playwright');
export const INIT = () => {
  try { localStorage.setItem('cp_welcome', '1'); } catch (e) {}   // the first-time welcome has its own test (firstrun.test); elsewhere it would cover the sign-in screen
  window.__cpNoBadgeCheer = true;   // badge cheers after a ride are tested in v014; elsewhere they would cover the screen after a first ride
  window.__geo = { ok: null, err: null };
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { watchPosition(ok, err) { window.__geo.ok = ok; window.__geo.err = err; window.__geo.n = (window.__geo.n || 0) + 1; return 7; }, clearWatch() { window.__geo.ok = null; window.__geo.off = (window.__geo.off || 0) + 1; } } });
  window.__feed = f => { if (window.__geo.ok) window.__geo.ok({ timestamp: f.t, coords: { latitude: f.lat, longitude: f.lon, altitude: f.alt == null ? null : f.alt, accuracy: f.acc, speed: f.spd == null ? null : f.spd } }); };
  window.__feedAll = (arr, tickEvery) => { arr.forEach((f, i) => { window.__cpNow = () => f.t; window.__feed(f); if (tickEvery && i % tickEvery === 0 && window.CP.ride.tick) window.CP.ride.tick(); }); const l = arr[arr.length - 1]; window.__cpNow = () => l.t; window.CP.ride.tick(); };
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { window.__wl = (window.__wl || 0) + 1; return { release: async () => { window.__wlr = (window.__wlr || 0) + 1; }, addEventListener() {} }; } } });
  window.AudioContext = class { constructor() { window.__ac = (window.__ac || 0) + 1; this.state = 'running'; this.currentTime = 0; this.destination = {}; } resume() {} createOscillator() { window.__osc = (window.__osc || 0) + 1; return { frequency: {}, connect() {}, start() {}, stop() {} }; } createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; } };
  navigator.vibrate = () => { window.__vib = (window.__vib || 0) + 1; return true; };
};
export async function signIn(site, email, ip) {
  const h = { 'content-type': 'application/json', 'x-test-ip': ip };
  const a = await (await fetch(site.url + '/api/auth/start', { method: 'POST', headers: h, body: JSON.stringify({ email }) })).json();
  const v = await (await fetch(site.url + '/api/auth/verify', { method: 'POST', headers: h, body: JSON.stringify({ email, code: a.devCode, device: 'Test' }) })).json();
  return { v: 1, token: v.token, user: v.user, theme: 'dark' };
}
/* ---- a fake OpenFreeMap (the real one is not reachable from the test machine) ----
   style, map description, symbols, letters, and map squares: each square is a real vector tile that is all water (blue),
   so a test can tell by colour that a square was drawn. ctx.__ofm counts requests, how many ran at once, and can be 'down'. */
const vint = n => { const o = []; n >>>= 0; while (n > 127) { o.push((n & 127) | 128); n >>>= 7; } o.push(n); return o; };
const fld = (no, bytes) => [...vint((no << 3) | 2), ...vint(bytes.length), ...bytes];
const zz = n => (n << 1) ^ (n >> 31);
export function waterTile(pad = 0) {
  const g = [9, zz(-64), zz(-64), 26, zz(4224), 0, 0, zz(4224), zz(-4224), 0, 15];
  const geom = []; g.forEach(v => geom.push(...vint(v)));
  const feat = [...vint((3 << 3) | 0), 3, ...fld(4, geom)];
  const layer = [...vint((15 << 3) | 0), 2, ...fld(1, [...Buffer.from('water')]), ...fld(2, feat), ...vint((5 << 3) | 0), ...vint(4096)];
  const out = Buffer.from(fld(3, layer)); if (!pad) return out;
  return Buffer.concat([out, Buffer.from(vint((9 << 3) | 2)), Buffer.from(vint(pad)), Buffer.alloc(pad, 7)]);
}
export const OFM_STYLE = { version: 8, name: 'test', sources: { openmaptiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
  sprite: 'https://tiles.openfreemap.org/sprites/ofm_f384/ofm', glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#e9e4d6' } }, { id: 'water', type: 'fill', source: 'openmaptiles', 'source-layer': 'water', paint: { 'fill-color': '#1e64ff' } },
    { id: 'label', type: 'symbol', source: 'openmaptiles', 'source-layer': 'place', layout: { 'text-field': '{name}', 'text-font': ['Noto Sans Regular'] } }] };
const PNG1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==', 'base64');
export async function fakeOfm(ctx) {
  const O = ctx.__ofm = { mode: 'up', tiles: 0, seen: [], other: 0, now: 0, most: 0, refs: new Set(), delay: 0, pad: 0 };
  await ctx.route(/^https:\/\/tiles\.openfreemap\.org\//, async r => {
    const u = new URL(r.request().url()); O.refs.add(r.request().headers().referer || '');
    if (O.mode === 'down') return r.abort('internetdisconnected');
    const t = /^\/planet\/[^/]+\/(\d+)\/(\d+)\/(\d+)\.pbf$/.exec(u.pathname);
    if (t) {
      O.tiles++; O.seen.push(t[1] + '/' + t[2] + '/' + t[3]); O.now++; O.most = Math.max(O.most, O.now);
      if (O.delay) await new Promise(ok => setTimeout(ok, O.delay));
      O.now--; return r.fulfill({ status: 200, contentType: 'application/x-protobuf', headers: { 'Access-Control-Allow-Origin': '*' }, body: waterTile(O.pad) }).catch(() => {});
    }
    O.other++;
    const H = { 'Access-Control-Allow-Origin': '*' };
    if (u.pathname === '/styles/liberty') return r.fulfill({ status: 200, contentType: 'application/json', headers: H, body: JSON.stringify(OFM_STYLE) });
    if (u.pathname === '/planet') return r.fulfill({ status: 200, contentType: 'application/json', headers: H, body: JSON.stringify({ tilejson: '3.0.0', tiles: ['https://tiles.openfreemap.org/planet/test1/{z}/{x}/{y}.pbf'], minzoom: 0, maxzoom: 14, attribution: 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap' }) });
    if (u.pathname.startsWith('/sprites/')) return u.pathname.endsWith('.json') ? r.fulfill({ status: 200, contentType: 'application/json', headers: H, body: '{}' }) : r.fulfill({ status: 200, contentType: 'image/png', headers: H, body: PNG1 });
    if (u.pathname.startsWith('/fonts/')) return r.fulfill({ status: 200, contentType: 'application/x-protobuf', headers: H, body: Buffer.alloc(0) });
    return r.fulfill({ status: 404, headers: H, body: '' });
  });
  return O;
}
export function openParts(page) {
  /* Settings is a menu with parts: when a row is in a part that is not open, open it by its own buttons first */
  const reveal = sel => (typeof sel !== 'string' ? null : page.evaluate(s => { let e; try { e = document.querySelector(s); } catch (x) { return; } if (!e) return; const g = e.closest('[data-sg]'), m = document.querySelector('#sgMenu'); if (!m) return;
    if (g ? g.hidden : m.hidden && m.contains(e)) { if (m.hidden) document.querySelector('[data-sg]:not([hidden]) [data-sgb]').click(); if (g) document.querySelector('[data-sgo="' + g.dataset.sg + '"]').click(); } }, sel).catch(() => {}));
  for (const k of ['tap', 'click', 'waitForSelector']) { const f = page[k].bind(page); page[k] = async (sel, o) => { await reveal(sel); return f(sel, o); }; }
}
export async function openPhone(browser, site, state, w, h, extra = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: w < 900, hasTouch: true, acceptDownloads: true, permissions: [], ...extra });
  await ctx.addInitScript(INIT);
  await ctx.addInitScript(s => { if (!localStorage.getItem('cp_state')) localStorage.setItem('cp_state', s); }, JSON.stringify(state));
  // OpenStreetMap tiles are not reachable from the test machine: answer them with a plain tile so the map draws
  await fakeOfm(ctx);
  await ctx.route(/tile\.openstreetmap\.org/, r => r.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==', 'base64') }));
  const page = await ctx.newPage(); const errs = [];
  openParts(page); page.on('pageerror', e => errs.push(String(e) + (process.env.CP_STACK ? ' @ ' + (e.stack || '').split('\n').slice(0, 6).join(' | ') : ''))); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  return { ctx, page, errs };
}

/* layout checks shared by the browser tests: nothing off screen, equal buttons in a row, centred labels */
export function layoutKit(log) {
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
        if (!inSheet && !e.closest('.main,.welcome') && b.bottom > vh + 1) bad.push('below screen: ' + e.tagName + '.' + e.className);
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
    return { layout, rowsEqual, centered, all3 };
}

/* a fake Bluetooth radio with four devices: heart-rate strap, power meter, speed/cadence sensor and an FTMS smart trainer.
   It is as strict as the Bluefy browser on iPhone: every service and reading must be named by its full lowercase 128-bit name
   (a number such as 0x180d fails with a bare 2, not an Error), and only one Bluetooth job may run at a time on each device.
   The test moves the clock and calls __bt.tick() to make every connected device send a reading. */
export const BT_INIT = () => {
  const S = { hr: 0x180d, csc: 0x1816, cp: 0x1818, ftms: 0x1826, batt: 0x180f, radar: '6a4e3200-667b-11e3-949a-0800200c9a66' }, RCARS = '6a4e3203-667b-11e3-949a-0800200c9a66';
  const bt = window.__bt = { requests: [], writes: [], log: [], hr: 140, pwr: 200, cad: 90, wheelRps: 3.5, bal: 49, erg: null, level: null, grade: null, controlled: false, quiet: {}, refuse: {}, answer: true };
  /* full name -> the short number the devices below are keyed by; anything else is refused the way Bluefy refuses it */
  const key = u => { if (typeof u !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(u)) { bt.badNames = (bt.badNames || 0) + 1; throw 2; } const m = /^0000([0-9a-f]{4})-0000-1000-8000-00805f9b34fb$/.exec(u); return m ? parseInt(m[1], 16) : u; };
  const job = async (d, f) => { if (d.busy) { bt.overlaps = (bt.overlaps || 0) + 1; throw 2; } d.busy = true; try { await new Promise(r => setTimeout(r, 1)); return await f(); } finally { d.busy = false; } };
  const view = a => new DataView(new Uint8Array(a).buffer);
  function Chr(dev, uuid) { this.dev = dev; this.uuid = uuid; this.l = []; this.notifying = false; }
  Chr.prototype.addEventListener = function (n, f) { this.l.push(f); };
  Chr.prototype.startNotifications = function () { return job(this.dev, () => { this.notifying = true; return this; }); };
  Chr.prototype.send = function (bytes) { if (!this.notifying || !this.dev.gatt.connected) return; const value = view(bytes); this.l.forEach(f => f({ target: { value } })); };
  Chr.prototype.readValue = function () { return job(this.dev, () => this.value()); };
  Chr.prototype.value = function () {
    if (this.uuid === 0x2a19) return view([this.dev.batt]);
    if (this.uuid === 0x2acc) return view([0x02, 0x40, 0, 0, 0x0c, 0x20, 0, 0]);
    if (this.uuid === 0x2ad8) return view([0, 0, 0xd0, 0x07, 1, 0]);
    if (this.uuid === 0x2ad6 && bt.resRange) { const [a, b, s] = bt.resRange; return view([a & 255, a >> 8, b & 255, b >> 8, s & 255, s >> 8]); }
    throw new Error('not readable');
  };
  Chr.prototype.writeValueWithResponse = function (b) { return job(this.dev, () => this.put(b)); };
  Chr.prototype.put = function (b) {
    const a = Array.from(new Uint8Array(b.buffer || b)); bt.writes.push(a);
    if (this.uuid !== 0x2ad9) return;
    const op = a[0]; let res = 1;
    if (op === 0x00) bt.controlled = true; else if (!bt.controlled) res = 5;
    else if (op === 0x05) bt.erg = a[1] | (a[2] << 8), bt.mode = 'erg'; else if (op === 0x04) { if (bt.levelLen && a.length !== bt.levelLen) res = 3; else bt.level = a[1] | ((a[2] || 0) << 8), bt.mode = 'level'; } else if (op === 0x11) { let g = a[3] | (a[4] << 8); if (g > 32767) g -= 65536; bt.grade = g / 100; bt.mode = 'sim'; }
    if (bt.answer) setTimeout(() => this.send([0x80, op, res]), 5);
  };
  function Dev(id, name, svcs, batt) {
    this.id = id; this.name = name; this.svcs = svcs; this.batt = batt; this.l = []; this.chr = {}; const d = this;
    this.gatt = { connected: false, connect: async () => {
      if ((localStorage.getItem('__btHang') || '').split(',').includes(id)) return new Promise(() => {});                    // asleep: the phone waits for ever
      if (localStorage.getItem('__btStale') && !d.picked) { bt.stale = (bt.stale || 0) + 1; throw 2; }                     // Bluefy: a device remembered from an earlier visit does not connect
      if (d.failOnce) { d.failOnce = false; throw 2; }
      if (localStorage.getItem('__btHold')) localStorage.setItem('__btHeld:' + id, '1');
      if (bt.refuse[id]) throw new Error('connect failed'); d.gatt.connected = true; bt.log.push('connect ' + id); return srv; }, disconnect: () => { d.gatt.connected = false; localStorage.removeItem('__btHeld:' + id); bt.log.push('disconnect ' + id); } };
    const srv = { getPrimaryService: n => job(d, () => { const u = key(n); if (!svcs.includes(u) && (u !== S.batt || svcs.includes('none'))) throw new Error('no service'); return { getCharacteristic: m => job(d, () => { const c = key(m); return d.chr[c] || (d.chr[c] = new Chr(d, c)); }) }; }) };
  }
  Dev.prototype.addEventListener = function (n, f) { this.l.push(f); };
  Dev.prototype.removeEventListener = function (n, f) { this.l = this.l.filter(x => x !== f); };
  Dev.prototype.drop = function () { this.gatt.connected = false; this.l.forEach(f => f({})); };
  bt.devs = { strap: new Dev('strap', 'TICKR 1234', [S.hr], 87), pm: new Dev('pm', 'Assioma 55', [S.cp], 64), rpm: new Dev('rpm', 'RPM Speed', [S.csc], 91), kickr: new Dev('kickr', 'KICKR CORE 9F', [S.ftms, S.cp], 100), varia: new Dev('varia', 'RTL515 0123', [S.radar], 76),
    eb: new Dev('eb', 'Turbo 9', [S.cp, S.csc], 58), ebB: new Dev('ebB', 'City E', [], 58), ebX: new Dev('ebX', 'Closed E', ['none'], 58) };   /* e-bikes: all signals, only the battery, nothing */
  /* the radar: bt.cars = [{ vid, d }] (vid 0x80+); bt.radarRaw = bytes to send instead; nothing sent while bt.quiet.varia */
  bt.cars = []; let seq = 0;
  const pick = svc => ({ 0x180d: 'strap', 0x1818: 'pm', 0x1816: 'rpm', 0x1826: 'kickr', [S.radar]: 'varia' }[svc]);
  /* sensors report the time of the last whole revolution, as real ones do */
  let T = 0; const ev = (rps) => { const n = Math.floor(rps * T + 1e-9), at = rps > 0 ? Math.round(n / rps * 1024) % 65536 : 0; return [n, at]; };
  bt.tick = sec => {
    const D = bt.devs, s = sec || 1; T += s;
    if (D.strap.gatt.connected && !bt.quiet.strap) D.strap.chr[0x2a37] && D.strap.chr[0x2a37].send([0x00, bt.hr]);
    if (D.pm.gatt.connected && !bt.quiet.pm && D.pm.chr[0x2a63]) { const [C, ct] = ev(bt.cad / 60); D.pm.chr[0x2a63].send([0x23, 0x00, bt.pwr & 255, bt.pwr >> 8, bt.bal * 2, C & 255, (C >> 8) & 255, ct & 255, ct >> 8]); }
    if (D.eb.gatt.connected) { const w = bt.ebPwr || bt.pwr, [C, ct] = ev(bt.cad / 60), [W, wt] = ev(bt.wheelRps); if (D.eb.chr[0x2a63]) D.eb.chr[0x2a63].send([0x20, 0x00, w & 255, w >> 8, (C + 500) & 255, ((C + 500) >> 8) & 255, ct & 255, ct >> 8]); if (D.eb.chr[0x2a5b]) D.eb.chr[0x2a5b].send([0x01, W & 255, (W >> 8) & 255, 0, 0, wt & 255, wt >> 8]); }
    if (D.rpm.gatt.connected && !bt.quiet.rpm && D.rpm.chr[0x2a5b]) { const [W, wt] = ev(bt.wheelRps), [C, ct] = ev(bt.cad / 60); D.rpm.chr[0x2a5b].send([0x03, W & 255, (W >> 8) & 255, (W >> 16) & 255, W >>> 24, wt & 255, wt >> 8, C & 255, (C >> 8) & 255, ct & 255, ct >> 8]); }
    if (D.varia.gatt.connected && !bt.quiet.varia && D.varia.chr[RCARS]) { const c = D.varia.chr[RCARS]; if (bt.radarRaw) { c.send(bt.radarRaw); bt.radarRaw = null; } else if (!bt.cars.length) c.send([0x02]); else c.send([seq++ & 255].concat(...bt.cars.map(x => [x.vid, x.d, 0]))); }
    if (D.kickr.gatt.connected && !bt.quiet.kickr && D.kickr.chr[0x2ad2]) {
      const p = bt.mode === 'erg' && bt.erg != null ? bt.erg : bt.pwr, kmh = 30, sp = kmh * 100;
      D.kickr.chr[0x2ad2].send([0x44, 0x00, sp & 255, sp >> 8, (bt.cad * 2) & 255, (bt.cad * 2) >> 8, p & 255, p >> 8]);
    }
  };
  bt.known = JSON.parse(localStorage.getItem('__btKnown') || '[]'); bt.allowKnown = !localStorage.getItem('__btNoKnown');
  Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: {
    requestDevice: async o => { (o.optionalServices || []).forEach(key); const svc = o.acceptAllDevices ? 'all' : key(o.filters[0].services[0]); bt.requests.push(svc); if (bt.failPick) throw bt.failPick; if (bt.cancel) { const e = new Error('cancelled'); e.name = 'NotFoundError'; throw e; } const got = bt.devs[svc === 'all' ? bt.ebike : pick(svc)];
      if (localStorage.getItem('__btHeld:' + got.id) && !got.gatt.connected) { const e = new Error('not in the list: the phone still holds it from the closed page'); e.name = 'NotFoundError'; throw e; }
      got.picked = true; return got; },
    getDevices: async () => (bt.allowKnown ? (bt.known || []).map(id => bt.devs[id]) : [])
  } });
};
