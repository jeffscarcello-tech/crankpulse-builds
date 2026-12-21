// Shared helpers for ride browser tests: a fake phone GPS, clock, wake lock and speaker, plus signed-in contexts.
import { createRequire } from 'node:module'; const require = createRequire(import.meta.url); const { chromium } = require('playwright');
export const INIT = () => {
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
export async function openPhone(browser, site, state, w, h, extra = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: w < 900, hasTouch: true, acceptDownloads: true, permissions: [], ...extra });
  await ctx.addInitScript(INIT);
  await ctx.addInitScript(s => { if (!localStorage.getItem('cp_state')) localStorage.setItem('cp_state', s); }, JSON.stringify(state));
  // OpenStreetMap tiles are not reachable from the test machine: answer them with a plain tile so the map draws
  await ctx.route(/tile\.openstreetmap\.org/, r => r.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==', 'base64') }));
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(String(e) + (process.env.CP_STACK ? ' @ ' + (e.stack || '').split('\n').slice(0, 6).join(' | ') : ''))); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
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
    return { layout, rowsEqual, centered, all3 };
}

/* a fake Bluetooth radio with four devices: heart-rate strap, power meter, speed/cadence sensor and an FTMS smart trainer.
   The test moves the clock and calls __bt.tick() to make every connected device send a reading. */
export const BT_INIT = () => {
  const S = { hr: 0x180d, csc: 0x1816, cp: 0x1818, ftms: 0x1826, batt: 0x180f };
  const bt = window.__bt = { requests: [], writes: [], log: [], hr: 140, pwr: 200, cad: 90, wheelRps: 3.5, bal: 49, erg: null, level: null, grade: null, controlled: false, quiet: {}, refuse: {}, answer: true };
  const view = a => new DataView(new Uint8Array(a).buffer);
  function Chr(dev, uuid) { this.dev = dev; this.uuid = uuid; this.l = []; this.notifying = false; }
  Chr.prototype.addEventListener = function (n, f) { this.l.push(f); };
  Chr.prototype.startNotifications = async function () { this.notifying = true; return this; };
  Chr.prototype.send = function (bytes) { if (!this.notifying || !this.dev.gatt.connected) return; const value = view(bytes); this.l.forEach(f => f({ target: { value } })); };
  Chr.prototype.readValue = async function () {
    if (this.uuid === 0x2a19) return view([this.dev.batt]);
    if (this.uuid === 0x2acc) return view([0x02, 0x40, 0, 0, 0x0c, 0x20, 0, 0]);
    if (this.uuid === 0x2ad8) return view([0, 0, 0xd0, 0x07, 1, 0]);
    throw new Error('not readable');
  };
  Chr.prototype.writeValueWithResponse = async function (b) {
    const a = Array.from(new Uint8Array(b.buffer || b)); bt.writes.push(a);
    if (this.uuid !== 0x2ad9) return;
    const op = a[0]; let res = 1;
    if (op === 0x00) bt.controlled = true; else if (!bt.controlled) res = 5;
    else if (op === 0x05) bt.erg = a[1] | (a[2] << 8), bt.mode = 'erg'; else if (op === 0x04) bt.level = a[1], bt.mode = 'level'; else if (op === 0x11) { let g = a[3] | (a[4] << 8); if (g > 32767) g -= 65536; bt.grade = g / 100; bt.mode = 'sim'; }
    if (bt.answer) setTimeout(() => this.send([0x80, op, res]), 5);
  };
  function Dev(id, name, svcs, batt) {
    this.id = id; this.name = name; this.svcs = svcs; this.batt = batt; this.l = []; this.chr = {}; const d = this;
    this.gatt = { connected: false, connect: async () => { if (bt.refuse[id]) throw new Error('connect failed'); d.gatt.connected = true; bt.log.push('connect ' + id); return srv; }, disconnect: () => { d.gatt.connected = false; } };
    const srv = { getPrimaryService: async u => { if (!svcs.includes(u) && u !== S.batt) throw new Error('no service'); return { getCharacteristic: async c => d.chr[c] || (d.chr[c] = new Chr(d, c)) }; } };
  }
  Dev.prototype.addEventListener = function (n, f) { this.l.push(f); };
  Dev.prototype.removeEventListener = function (n, f) { this.l = this.l.filter(x => x !== f); };
  Dev.prototype.drop = function () { this.gatt.connected = false; this.l.forEach(f => f({})); };
  bt.devs = { strap: new Dev('strap', 'TICKR 1234', [S.hr], 87), pm: new Dev('pm', 'Assioma 55', [S.cp], 64), rpm: new Dev('rpm', 'RPM Speed', [S.csc], 91), kickr: new Dev('kickr', 'KICKR CORE 9F', [S.ftms, S.cp], 100) };
  const pick = svc => ({ 0x180d: 'strap', 0x1818: 'pm', 0x1816: 'rpm', 0x1826: 'kickr' }[svc]);
  /* sensors report the time of the last whole revolution, as real ones do */
  let T = 0; const ev = (rps) => { const n = Math.floor(rps * T + 1e-9), at = rps > 0 ? Math.round(n / rps * 1024) % 65536 : 0; return [n, at]; };
  bt.tick = sec => {
    const D = bt.devs, s = sec || 1; T += s;
    if (D.strap.gatt.connected && !bt.quiet.strap) D.strap.chr[0x2a37] && D.strap.chr[0x2a37].send([0x00, bt.hr]);
    if (D.pm.gatt.connected && !bt.quiet.pm && D.pm.chr[0x2a63]) { const [C, ct] = ev(bt.cad / 60); D.pm.chr[0x2a63].send([0x23, 0x00, bt.pwr & 255, bt.pwr >> 8, bt.bal * 2, C & 255, (C >> 8) & 255, ct & 255, ct >> 8]); }
    if (D.rpm.gatt.connected && !bt.quiet.rpm && D.rpm.chr[0x2a5b]) { const [W, wt] = ev(bt.wheelRps), [C, ct] = ev(bt.cad / 60); D.rpm.chr[0x2a5b].send([0x03, W & 255, (W >> 8) & 255, (W >> 16) & 255, W >>> 24, wt & 255, wt >> 8, C & 255, (C >> 8) & 255, ct & 255, ct >> 8]); }
    if (D.kickr.gatt.connected && !bt.quiet.kickr && D.kickr.chr[0x2ad2]) {
      const p = bt.mode === 'erg' && bt.erg != null ? bt.erg : bt.pwr, kmh = 30, sp = kmh * 100;
      D.kickr.chr[0x2ad2].send([0x44, 0x00, sp & 255, sp >> 8, (bt.cad * 2) & 255, (bt.cad * 2) >> 8, p & 255, p >> 8]);
    }
  };
  bt.known = JSON.parse(localStorage.getItem('__btKnown') || '[]'); bt.allowKnown = !localStorage.getItem('__btNoKnown');
  Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: {
    requestDevice: async o => { const svc = o.filters[0].services[0]; bt.requests.push(svc); if (bt.cancel) { const e = new Error('cancelled'); e.name = 'NotFoundError'; throw e; } return bt.devs[pick(svc)]; },
    getDevices: async () => (bt.allowKnown ? (bt.known || []).map(id => bt.devs[id]) : [])
  } });
};
