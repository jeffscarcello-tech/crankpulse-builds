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
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  return { ctx, page, errs };
}
