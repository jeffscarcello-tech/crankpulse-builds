// v0.7 (step 8): Strava. Connect on the (fake) Strava site and come back, rides sent after Save with the chosen name,
// the per-ride choice, auto-send off, send later from History, no signal then signal, Strava refusing a ride, access taken
// away on Strava, disconnect, Cancel on Strava, a rider without their own account, and the layout of every new screen.
// Run: node tests/browser/strava.test.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { openPhone, signIn, layoutKit } from './rideKit.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(here, '..', '..', '..', 'dist'), SHOTS = process.env.SHOTS || '/tmp/cp-shots'; fs.mkdirSync(SHOTS, { recursive: true });
let fails = 0, checks = 0; const taps = new Set(); const log = (ok, n, extra) => { checks++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok || !extra ? '' : '\n     ' + extra)); };
const { all3 } = layoutKit(log);

/* ---- the fake Strava the server talks to ---- */
const SV = { uploads: [], mode: 'ok', refresh: 'ok', deauth: 0, n: 0, acts: {} };
const real = globalThis.fetch;
const J = (o, st) => new Response(JSON.stringify(o), { status: st || 200, headers: { 'Content-Type': 'application/json' } });
globalThis.fetch = async (u, o = {}) => {
  u = String(u); if (!u.startsWith('https://www.strava.com/')) return real(u, o);
  const p = new URL(u).pathname;
  let f = {}; if (o.body instanceof URLSearchParams) f = Object.fromEntries(o.body); else if (o.body instanceof FormData) { for (const [k, v] of o.body) f[k] = typeof v === 'string' ? v : Buffer.from(await v.arrayBuffer()); }
  if (p === '/oauth/token' && f.grant_type === 'authorization_code') return f.code === 'good' ? J({ access_token: 'A1', refresh_token: 'R1', expires_at: Math.floor(Date.now() / 1000) + 21600, athlete: { id: 777, firstname: 'Jeff', lastname: 'S' } }) : J({}, 400);
  if (p === '/oauth/token') return SV.refresh === 'ok' ? J({ access_token: 'A2', refresh_token: 'R2', expires_at: Math.floor(Date.now() / 1000) + 21600 }) : J({}, 400);
  if (p === '/oauth/deauthorize') { SV.deauth++; return J({}); }
  if (p === '/api/v3/push_subscriptions') return J({ id: 1 }, 201);
  if (p === '/api/v3/uploads' && o.method === 'POST') {
    if (SV.mode === 'revoked') return J({ message: 'Authorization Error' }, 401);
    const id = 100 + (++SV.n); SV.uploads.push(Object.assign({ id, auth: o.headers.Authorization }, f)); SV.acts[id] = SV.mode === 'badfile' ? { error: 'The file is empty.' } : { activity_id: 9000 + id };
    return J({ id, id_str: String(id), status: 'Your activity is still being processed.', error: null, activity_id: null }, 201);
  }
  const m = /^\/api\/v3\/uploads\/(\d+)$/.exec(p); if (m) { const a = SV.acts[m[1]] || {}; return J(Object.assign({ id: +m[1], status: a.error ? 'There was an error processing your activity.' : 'Your activity is ready.' }, a)); }
  return J({}, 404);
};

const site = await startSite(); await installBuild(site.DB, DIST);
const browser = await chromium.launch();
const VIEWS = [['se-portrait', 375, 667], ['std-portrait', 393, 852], ['max-portrait', 430, 932], ['se-landscape', 667, 375], ['std-landscape', 852, 393], ['max-landscape', 932, 430]];
const tap = async (page, sel, name) => { await page.tap(sel); taps.add(name || sel); await page.waitForTimeout(80); };
const text = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent : null; }, sel);
const views = async (page, label) => { for (const v of VIEWS) { await page.setViewportSize({ width: v[1], height: v[2] }); await page.waitForTimeout(150); await all3(page, label + ' ' + v[0]); } await page.setViewportSize({ width: 393, height: 852 }); await page.waitForTimeout(60); };
const themes = async (page, label) => { for (const th of ['light', 'night', 'dark']) { await page.evaluate(t => { CP.app.st().theme = t; CP.app.save(); document.documentElement.dataset.theme = t; }, th); await page.waitForTimeout(50); await all3(page, label + ' ' + th); } };
const T0 = Date.UTC(2026, 11, 21, 15, 0, 0);
const feed = (page, arr) => page.evaluate(a => { a.forEach(f => { window.__t = f.t; window.__cpNow = () => f.t; window.__feed(f); window.CP.ride.tick(); }); }, arr);
const until = async (page, fn, arg, ms = 15000) => { try { await page.waitForFunction(fn, arg, { timeout: ms }); return true; } catch (e) { return false; } };
const settings = async page => { if (await page.isVisible('#ntOk').catch(() => false)) await tap(page, '#ntOk', 'Great (new trophy)'); await tap(page, '.tab[data-v="settings"]', 'Settings tab'); await page.waitForTimeout(250); };
let rideN = 0;
async function ride(page, name, send) {   // a short outdoor ride, then Stop and Save
  const t0 = T0 + (rideN++) * 7200000, fx = []; for (let i = 0; i < 90; i++) fx.push({ t: t0 + i * 1000, lat: 49.9 + i * 0.00006, lon: -97.1, alt: 230, acc: 5, spd: 6.5 });
  await tap(page, '.tab[data-v="ride"]', 'Ride tab'); await feed(page, [fx[0]]); await tap(page, '#rStart', 'Start'); await page.waitForTimeout(150); await feed(page, fx.slice(1));
  await tap(page, '#cS', 'Stop'); await page.fill('#rdName', name);
  const had = await page.$('#svSend');
  if (had && send != null && (await page.getAttribute('#svSend', 'aria-pressed') === 'true') !== send) await tap(page, '#svSend', 'Send to Strava toggle');
  await tap(page, '#sSave', 'Save ride'); await page.waitForSelector('#hBack'); await page.waitForTimeout(400);
  if (await page.isVisible('#ntOk').catch(() => false)) await tap(page, '#ntOk', 'Great (new trophy)');
  return !!had;
}

const st = await signIn(site, 'jeff@example.com', '10.9.0.1');
await fetch(site.url + '/api/me/profile', { method: 'POST', headers: { Authorization: 'Bearer ' + st.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Jeff' }) }); st.user.name = 'Jeff';
const { ctx, page, errs } = await openPhone(browser, site, st, 393, 852);
await ctx.addInitScript(t => { window.__t = t; window.__cpNow = () => window.__t; }, T0);
/* the Strava site: Allow (or Cancel) sends the phone back to CrankPulse */
let stravaAnswer = 'allow'; const authSeen = [];
await ctx.route(/^https:\/\/www\.strava\.com\/oauth\/authorize/, r => {
  const q = new URL(r.request().url()).searchParams; authSeen.push(Object.fromEntries(q));
  const back = q.get('redirect_uri') + '?state=' + q.get('state') + (stravaAnswer === 'allow' ? '&code=good&scope=read,activity:write' : stravaAnswer === 'noscope' ? '&code=good&scope=read' : '&error=access_denied');
  return r.fulfill({ status: 302, headers: { Location: back } });
});
await ctx.route(/^https:\/\/www\.strava\.com\/activities\//, r => r.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Strava activity</h1>' }));

/* ===================== A. Strava not set up on the site ===================== */
console.log('\n=== A. not set up ===');
await page.goto(site.url + '/', { waitUntil: 'networkidle' }); await settings(page);
await until(page, () => /Send to Strava by file/.test(document.querySelector('#svCard').textContent));
log(/Send to Strava by file/.test(await text(page, '#svCard')) && /strava\.com\/upload\/select/.test(await text(page, '#svCard')), 'A: without Strava keys on the server the card says how to send a ride by file');
await views(page, 'A file card'); await themes(page, 'A file card');
await page.evaluate(() => document.querySelector('#svCard').scrollIntoView()); await page.screenshot({ path: SHOTS + '/strava-file.png' });
log(/trainingpeaks\.com/.test(await text(page, '#svCard')), 'A: the card says how to get a ride into TrainingPeaks');

/* ===================== B. connect ===================== */
console.log('\n=== B. connect ===');
site.env.STRAVA_ID = '4242'; site.env.STRAVA_SECRET = 'sv-secret';
await page.reload({ waitUntil: 'networkidle' }); await settings(page);
log(await until(page, () => !!document.querySelector('#svCon') && /Connect with Strava/.test(document.querySelector('#svCon').textContent)), 'B: the card offers Connect with Strava');
await views(page, 'B settings card'); await themes(page, 'B settings card');
await page.evaluate(() => document.querySelector('#svCard').scrollIntoView()); await page.screenshot({ path: SHOTS + '/strava-connect.png' });
stravaAnswer = 'deny'; await tap(page, '#svCon', 'Connect with Strava'); await page.waitForTimeout(2500);
await page.waitForURL(/\/strava\/done/); log(/Not connected/.test(await page.textContent('body')), 'B: Cancel on Strava: a "Not connected" page');
await page.click('a'); await page.waitForLoadState('networkidle'); taps.add('Back to CrankPulse');
log(await until(page, () => /Strava was not connected/.test(document.querySelector('#toast').textContent)), 'B: back in the app: "Strava was not connected"');
log(!/strava=/.test(page.url()), 'B: the address is cleaned up');
await settings(page); stravaAnswer = 'noscope'; await tap(page, '#svCon', 'Connect with Strava (no upload tick)');
await page.waitForURL(/\/strava\/done/); log(/Upload your activities/.test(await page.textContent('body')), 'B: upload box not ticked: the page says to leave it ticked');
await page.click('a'); await page.waitForTimeout(600);
await settings(page); stravaAnswer = 'allow'; await tap(page, '#svCon', 'Connect with Strava (allow)');
await page.waitForURL(/\/strava\/done/);
const done = await page.textContent('body'); log(/Strava is connected/.test(done) && /Jeff S/.test(done), 'B: Allow on Strava: "Strava is connected" for Jeff S');
await page.setViewportSize({ width: 375, height: 667 }); const pg = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, a: document.querySelector('a').getBoundingClientRect().right }));
log(pg.w <= 375 && pg.a <= 375, 'B: the back page fits a 375 px phone'); await page.screenshot({ path: SHOTS + '/strava-done.png' }); await page.setViewportSize({ width: 393, height: 852 });
log(authSeen.every(q => q.client_id === '4242' && /activity:write/.test(q.scope)) && !authSeen.some(q => JSON.stringify(q).includes('sv-secret')), 'B: Strava is asked with the app id and upload permission; the secret is never sent to the phone');
await page.click('a'); await page.waitForTimeout(400);
log(await until(page, () => /Strava is connected/.test(document.querySelector('#toast').textContent)), 'B: back in the app: "Strava is connected"');
await settings(page);
log(await until(page, () => /Connected as Jeff S/.test(document.querySelector('#svCard').textContent)), 'B: Settings: Connected as Jeff S');
log(/On/.test(await text(page, '#svAuto')), 'B: Send rides automatically is On');
await views(page, 'B connected card'); await themes(page, 'B connected card');
await page.evaluate(() => document.querySelector('#svCard').scrollIntoView()); await page.screenshot({ path: SHOTS + '/strava-connected.png' });

/* ===================== C. rides go to Strava ===================== */
console.log('\n=== C. send rides ===');
{
  const t0 = T0, fx = []; for (let i = 0; i < 90; i++) fx.push({ t: t0 + i * 1000, lat: 49.9 + i * 0.00006, lon: -97.1, alt: 230, acc: 5, spd: 6.5 });
  await tap(page, '.tab[data-v="ride"]', 'Ride tab'); await feed(page, [fx[0]]); await tap(page, '#rStart', 'Start'); await page.waitForTimeout(150); await feed(page, fx.slice(1));
  await tap(page, '#cS', 'Stop');
  log(!!(await page.$('#svSend')) && (await page.getAttribute('#svSend', 'aria-pressed')) === 'true', 'C: the save sheet has Send to Strava, set to Yes');
  await views(page, 'C save sheet'); await themes(page, 'C save sheet'); await page.screenshot({ path: SHOTS + '/strava-save.png' });
  await tap(page, '#svSend', 'Send to Strava toggle'); log((await text(page, '#svSendV')) === 'No', 'C: tap: No');
  await tap(page, '#svSend', 'Send to Strava toggle'); log((await text(page, '#svSendV')) === 'Yes', 'C: tap again: Yes');
  await page.fill('#rdName', 'Forks loop'); await tap(page, '#sSave', 'Save ride'); await page.waitForSelector('#hBack'); rideN = 1;
}
log(await until(page, () => /On Strava/.test((document.querySelector('#svLine') || {}).textContent || ''), null, 20000), 'C: History: "On Strava" once Strava has made the activity');
log(SV.uploads.length === 1 && SV.uploads[0].name === 'Forks loop' && SV.uploads[0].data_type === 'fit', 'C: Strava got the FIT file with the name typed when saving');
log(SV.uploads[0] && SV.uploads[0].file.subarray(8, 12).toString() === '.FIT' && SV.uploads[0].file.length > 500, 'C: the file is a real FIT file (' + (SV.uploads[0] ? SV.uploads[0].file.length : 0) + ' bytes)');
log(SV.uploads[0] && !SV.uploads[0].trainer, 'C: an outdoor ride is not marked as a trainer ride');
const href = await page.getAttribute('#svView', 'href'); log(href === 'https://www.strava.com/activities/' + (9000 + 101), 'C: View on Strava links to the activity (' + href + ')');
await views(page, 'C history on Strava'); await themes(page, 'C history on Strava');
await page.evaluate(() => document.querySelector('#svRide').scrollIntoView()); await page.screenshot({ path: SHOTS + '/strava-history.png' });
const [pop] = await Promise.all([ctx.waitForEvent('page'), page.tap('#svView')]); taps.add('View on Strava'); await pop.waitForLoadState(); log(/Strava activity/.test(await pop.textContent('body')), 'C: View on Strava opens the activity'); await pop.close();
await page.reload({ waitUntil: 'networkidle' }); await tap(page, '.tab[data-v="history"]', 'History tab'); await page.waitForTimeout(300); await tap(page, '.item[data-id]', 'ride in list'); await page.waitForTimeout(300);
log(/On Strava/.test(await text(page, '#svLine') || ''), 'C: after a reload the ride still shows On Strava');

/* not sent: choose No, then send it later from History */
await ride(page, 'Kept on the phone', false);
await page.waitForTimeout(800); log(SV.uploads.length === 1, 'C: No on the save sheet: nothing sent');
log(/Not sent to Strava/.test(await text(page, '#svLine') || ''), 'C: History: "Not sent to Strava" with a Send button');
await tap(page, '#svSendR', 'Send to Strava (History)');
log(await until(page, () => /On Strava/.test((document.querySelector('#svLine') || {}).textContent || ''), null, 20000) && SV.uploads.length === 2 && SV.uploads[1].name === 'Kept on the phone', 'C: Send to Strava from History: sent and On Strava');

/* auto off: the save sheet starts at No */
await settings(page); await tap(page, '#svAuto', 'Send automatically'); log(/Off/.test(await text(page, '#svAuto')), 'C: Send rides automatically: Off');
await tap(page, '.tab[data-v="ride"]', 'Ride tab');
await ride(page, 'Auto off ride', null);
await page.waitForTimeout(500); log(SV.uploads.length === 2, 'C: auto off: nothing sent');
await settings(page); await tap(page, '#svAuto', 'Send automatically'); log(/On/.test(await text(page, '#svAuto')), 'C: Send rides automatically: On again');

/* ===================== D. no signal ===================== */
console.log('\n=== D. no signal ===');
await ctx.setOffline(true);
await ride(page, 'Ride in the bush', true);
log(await until(page, () => /Waiting for signal/.test((document.querySelector('#svLine') || {}).textContent || '')), 'D: no signal: "Waiting for signal to send to Strava"');
await settings(page); log(/Waiting to send/.test(await text(page, '#svCard')) && /1 ride/.test(await text(page, '#svQ') || ''), 'D: Settings: Waiting to send, 1 ride');
await views(page, 'D waiting');
await ctx.setOffline(false); await page.evaluate(() => window.dispatchEvent(new Event('online')));
const gotIt = await (async () => { for (let i = 0; i < 60; i++) { if (SV.uploads.some(u => u.name === 'Ride in the bush')) return true; await page.waitForTimeout(250); } return false; })();
log(gotIt, 'D: signal back: the waiting ride goes to Strava by itself');
await page.waitForTimeout(500); await settings(page); log(!/Waiting to send/.test(await text(page, '#svCard')), 'D: nothing waiting any more');

/* ===================== E. Strava refuses a ride, then access is taken away ===================== */
console.log('\n=== E. problems ===');
SV.mode = 'badfile'; await ride(page, 'Bad file ride', true);
log(await until(page, () => /Strava said: The file is empty/.test((document.querySelector('#svLine') || {}).textContent || ''), null, 20000), 'E: Strava refuses the file: "Strava said: The file is empty." with Try again');
SV.mode = 'ok'; await tap(page, '#svSendR', 'Try again');
log(await until(page, () => /On Strava/.test((document.querySelector('#svLine') || {}).textContent || ''), null, 20000) && SV.uploads.filter(u => u.name === 'Bad file ride').length === 2, 'E: Try again sends it once more; this time it is On Strava');
SV.mode = 'revoked'; SV.refresh = 'revoked'; await ride(page, 'After revoke', true);
log(await until(page, () => /connecting again/.test((document.querySelector('#svLine') || {}).textContent || ''), null, 15000), 'E: access taken away on Strava: "Strava needs connecting again"');
await settings(page); log(await until(page, () => /Connect with Strava/.test(document.querySelector('#svCard').textContent)), 'E: Settings offers Connect with Strava again');
SV.mode = 'ok'; SV.refresh = 'ok';
await tap(page, '#svCon', 'Connect with Strava (again)'); await page.waitForURL(/\/strava\/done/); await page.click('a'); await page.waitForTimeout(500); await settings(page);
log(await until(page, () => /Connected as Jeff S/.test(document.querySelector('#svCard').textContent)), 'E: connected again');

/* ===================== F. disconnect ===================== */
console.log('\n=== F. disconnect ===');
await tap(page, '#svCon', 'Disconnect'); log(/Disconnect Strava\?/.test(await text(page, '#sheet')), 'F: Disconnect asks first');
await views(page, 'F disconnect sheet');
await tap(page, '#svdNo', 'Keep it'); log(/Connected as/.test(await text(page, '#svCard')), 'F: Keep it: still connected');
await tap(page, '#svCon', 'Disconnect'); await tap(page, '#svdYes', 'Disconnect confirm');
log(await until(page, () => /Connect with Strava/.test(document.querySelector('#svCard').textContent)) && SV.deauth === 1, 'F: Disconnect: Strava is told, and the card offers Connect again');
await ride(page, 'After disconnect', null); log(!(await page.$('#svRide')) || !/Send to Strava/.test(await text(page, '#svRide')), 'F: disconnected: no Strava choice on the ride');

/* ===================== G. a rider without their own account ===================== */
console.log('\n=== G. other rider ===');
await page.evaluate(() => { CP.riders.add ? CP.riders.add('Kid') : null; });
const kid = await page.evaluate(() => { const r = CP.riders.list().find(x => x.id !== 'me'); if (r) CP.riders.switchTo(r.id); CP.app.closeSheet(); return r && r.id; }); await page.waitForTimeout(200);
await settings(page);
log(!!kid && /needs their own account first/.test(await text(page, '#svCard')), 'G: a rider without their own account is told to link one first');
await views(page, 'G kid card');
await page.evaluate(() => { CP.riders.switchTo('me'); CP.app.closeSheet(); });

log(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
console.log('\n' + (checks - fails) + '/' + checks + ' checks passed; ' + taps.size + ' different buttons tapped: ' + [...taps].join(', '));
await browser.close(); globalThis.fetch = real; await site.close(); process.exit(fails ? 1 : 0);
