// Step 9 gaps from the brief's test list: (A) three riders on three phones competing for a trophy (a race challenge and
// a segment crown that moves twice), and (B) a phone change: sign in on a new phone and everything comes back.
// Run: node tests/browser/step9.test.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { openPhone, openParts, signIn, layoutKit, INIT } from './rideKit.mjs';
import { SCENES } from '../gen.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(here, '..', '..', '..', 'dist'), SHOTS = process.env.SHOTS || '/tmp/cp-shots'; fs.mkdirSync(SHOTS, { recursive: true });
let fails = 0, checks = 0; const taps = new Set(); const log = (ok, n, extra) => { checks++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok || !extra ? '' : '\n     ' + extra)); };
const { all3 } = layoutKit(log);
const site = await startSite(); await installBuild(site.DB, DIST);
const browser = await chromium.launch();
let ipn = 10; const nextIp = () => '10.11.0.' + (ipn++);
const tap = async (page, sel, name) => { await page.tap(sel); taps.add(name || sel); await page.waitForTimeout(80); };
const text = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent : null; }, sel);
const idle = page => page.waitForLoadState('networkidle').then(() => page.waitForTimeout(200));
const NOW = Date.now();
async function phone(email, name, w = 393, h = 852) {
  const st = await signIn(site, email, nextIp());
  await fetch(site.url + '/api/me/profile', { method: 'POST', headers: { Authorization: 'Bearer ' + st.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) }); st.user.name = name;
  const o = await openPhone(browser, site, st, w, h);
  await o.page.goto(site.url + '/', { waitUntil: 'networkidle' }); await o.page.waitForTimeout(150); return Object.assign(o, { st });
}
/* a ride on the recorded road a few hours ago (inside the challenge); slow > 1 is the same road taken slower; n = how far */
let shiftN = 0;
async function rideOut(page, name, slow = 1, n = 300) {
  const fx = SCENES.road().fixes.slice(0, n), t0 = fx[0].t, base = NOW - 5 * 3600000 + (shiftN++) * 600000;
  const at = f => Object.assign({}, f, { t: Math.round(base + (f.t - t0) * slow), spd: f.spd == null ? f.spd : f.spd / slow });   // faster riding: the phone's speed reading goes up too
  await tap(page, '.tab[data-v="ride"]', 'Ride tab'); await page.waitForTimeout(100);
  await page.evaluate(f => { window.__t = f.t; window.__cpNow = () => f.t; window.__feed(f); }, at(fx[0]));
  await tap(page, '#rStart', 'Start');
  await page.evaluate(arr => { arr.forEach(f => { window.__t = f.t; window.__cpNow = () => f.t; window.__feed(f); window.CP.ride.tick(); }); }, fx.slice(1).map(at));
  await tap(page, '#cS', 'Stop'); await page.fill('#rdName', name); await tap(page, '#sSave', 'Save ride'); await page.waitForSelector('#hBack'); await page.waitForTimeout(400);
  for (const s of ['#ntOk', '#ofNo']) if (await page.isVisible(s).catch(() => false)) await tap(page, s, s === '#ntOk' ? 'Great (new trophy)' : 'Keep mine');
  await page.evaluate(() => { window.__cpNow = () => Date.now(); });
}
const sync = page => page.evaluate(() => CP.sync.run());
const teamsTab = async page => { await tap(page, '.tab[data-v="teams"]', 'Teams tab'); await idle(page); };
const sub = async (page, t, name) => { await tap(page, '#tmSeg [data-tt="' + t + '"]', name); await idle(page); };

/* ===================== A. three riders compete ===================== */
console.log('\n=== A. three riders compete for a trophy ===');
const J = await phone('jeff@example.com', 'Jeff'), S = await phone('sam@example.com', 'Sam'), P = await phone('pat@example.com', 'Pat');
await teamsTab(J.page); await tap(J.page, '#tmNew', 'Create a team'); await J.page.fill('#tnName', 'Family'); await tap(J.page, '#tnOk', 'Create'); await J.page.waitForSelector('#tsCode');
const code = (await text(J.page, '#tsCode')).trim(); await J.page.evaluate(() => CP.app.closeSheet());
for (const X of [S, P]) { await teamsTab(X.page); await tap(X.page, '#tmJoin', 'Join with a code'); await X.page.fill('#tjCode', code); await tap(X.page, '#tjOk', 'Join'); await idle(X.page); }
log((await text(P.page, '#tmName')) === 'Family', 'A: Sam and Pat joined Jeff\'s team with the code');
/* a 3-day race on distance */
await sub(J.page, 'chal', 'Challenges'); await tap(J.page, '#chNew', 'New challenge'); await tap(J.page, '[data-pr="custom"]', 'Make your own');
await J.page.fill('#chName', 'Weekend race'); await tap(J.page, '#chMode [data-md="race"]', 'Race'); await tap(J.page, '#chMet [data-mt="dist"]', 'Km'); await J.page.fill('#chDays', '3'); await tap(J.page, '#chOk', 'Start challenge'); await idle(J.page);
await site.DB.prepare('UPDATE challenges SET start = start - 86400000').run();   // it started yesterday, so today's rides count
/* Jeff a short ride, Sam a middle one, Pat the longest */
await rideOut(J.page, 'Jeff short', 1, 120); await rideOut(S.page, 'Sam middle', 1, 220); await rideOut(P.page, 'Pat long', 1, 320);
for (const X of [J, S, P]) await sync(X.page);
const standings = async X => { await teamsTab(X.page); await sub(X.page, 'chal', 'Challenges'); return (await X.page.$$eval('.card.ch .lbr b', bs => bs.map(b => b.textContent))); };
for (const [X, nm] of [[J, 'Jeff'], [S, 'Sam'], [P, 'Pat']]) { const o = await standings(X); log(o.join(',') === 'Pat,Sam,Jeff', 'A: ' + nm + '\'s phone shows the race order Pat, Sam, Jeff (' + o.join(', ') + ')'); }
/* Jeff rides again and goes ahead */
await rideOut(J.page, 'Jeff evening', 1, 320); await sync(J.page);
for (const [X, nm] of [[J, 'Jeff'], [S, 'Sam'], [P, 'Pat']]) { const o = await standings(X); log(o[0] === 'Jeff', 'A: after a second ride Jeff leads on ' + nm + '\'s phone (' + o.join(', ') + ')'); }
/* the race ends: the trophy goes to the leader, on every phone */
await site.DB.prepare('UPDATE challenges SET fin = ?1').bind(Date.now() - 1000).run();
for (const [X, nm] of [[J, 'Jeff'], [S, 'Sam'], [P, 'Pat']]) { await standings(X); const c = await text(X.page, '.card.ch'); log(/🏆\s*Jeff won/.test(c) && /Finished/.test(c), 'A: race over: "🏆 Jeff won" on ' + nm + '\'s phone'); }
await all3(P.page, 'A finished race'); await P.page.screenshot({ path: SHOTS + '/s9-race-won.png' });
/* a segment: the crown goes Jeff, then Sam (faster), then Pat (fastest) */
await tap(J.page, '.tab[data-v="history"]', 'History tab'); await idle(J.page);
const rid = await J.page.evaluate(() => CP.store.listMeta().then(a => a.find(r => r.name === 'Jeff evening').id)); await J.page.evaluate(id => { CP.history.open(id); CP.app.render(); }, rid); await J.page.waitForSelector('#hSeg');
await tap(J.page, '#hSeg', 'Make a segment'); await J.page.waitForSelector('#mkA');
await J.page.evaluate(() => { const n = +document.querySelector('#mkA').max, a = document.querySelector('#mkA'), b = document.querySelector('#mkB'); a.value = Math.round(n * 0.2); a.dispatchEvent(new Event('input')); b.value = Math.round(n * 0.6); b.dispatchEvent(new Event('input')); });
await J.page.fill('#mkName', 'Long drag'); await J.page.waitForFunction(() => /▾/.test(document.querySelector('#mkTeam').textContent)); await tap(J.page, '#mkOk', 'Save segment'); await J.page.waitForTimeout(1200); await J.page.evaluate(() => CP.teams.scan());
const crown = async X => { await teamsTab(X.page); await sub(X.page, 'segs', 'Segments'); const s = await text(X.page, '#tmPane'); return (/👑\s*(\w+)/.exec(s) || [])[1]; };
log(await crown(J) === 'Jeff', 'A: the new segment: Jeff has the crown');
await rideOut(S.page, 'Sam fast', 0.8, 320); await sync(S.page); await S.page.evaluate(() => CP.teams.scan());
log(await crown(J) === 'Sam', 'A: Sam rides it faster: the crown moves to Sam (seen on Jeff\'s phone)');
await rideOut(P.page, 'Pat fastest', 0.6, 320); await sync(P.page); await P.page.evaluate(() => CP.teams.scan());
for (const [X, nm] of [[J, 'Jeff'], [S, 'Sam'], [P, 'Pat']]) log(await crown(X) === 'Pat', 'A: Pat rides it fastest: Pat has the crown on ' + nm + '\'s phone', await text(X.page, '#tmPane')); if (0) log( 'A: Pat rides it fastest: Pat has the crown on ' + nm + '\'s phone');
await tap(S.page, '[data-sg="0"]', 'Open segment'); await S.page.waitForTimeout(300); const bd = await text(S.page, '#sgBoard');
log(bd.indexOf('Pat') < bd.indexOf('Sam') && bd.indexOf('Sam') < bd.indexOf('Jeff'), 'A: segment board order Pat, Sam, Jeff', bd);
await all3(S.page, 'A segment board'); await tap(S.page, '#sgOk', 'Segment Done');
const xp = await Promise.all([J, S, P].map(X => fetch(site.url + '/api/me/xp', { headers: { Authorization: 'Bearer ' + X.st.token } }).then(r => r.json())));
log(xp.every(x => x.xp > 0 && x.level >= 1), 'A: all three earned XP (' + xp.map(x => x.xp).join(', ') + ')');
for (const X of [S, P]) await X.ctx.close();

/* ===================== B. phone change ===================== */
console.log('\n=== B. a new phone ===');
{
  const { page } = J;
  await tap(page, '.tab[data-v="settings"]', 'Settings tab'); await tap(page, '#trFtp', 'FTP'); await page.fill('#nsIn', '255'); await tap(page, '#nsOk', 'FTP Save');
  await tap(page, '#rChip', 'Rider chip'); await page.waitForSelector('#rdAdd'); await tap(page, '#rdAdd', 'Add a rider'); await page.fill('#raName', 'Kid'); await tap(page, '#raOk', 'Add rider'); await page.evaluate(() => { const L = CP.riders.list(); document.querySelector('.rdp[data-r="' + L[L.length - 1].id + '"]').click(); }); await page.waitForTimeout(80); await page.evaluate(() => CP.app.closeSheet());
  await sync(page); await tap(page, '.tab[data-v="settings"]', 'Settings tab'); await tap(page, '#sBk', 'Back up to the cloud'); await page.waitForTimeout(800);
}
const oldRides = (await J.page.evaluate(() => CP.store.listMeta())).map(r => r.name).sort();
/* a brand-new phone: nothing stored; sign in with the emailed code (shown on screen on the test server) */
const nctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await nctx.addInitScript(INIT); await nctx.route(/tile\.openstreetmap\.org/, r => r.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==', 'base64') }));
const np = await nctx.newPage(); openParts(np); const nerr = []; np.on('pageerror', e => nerr.push(String(e) + ' @ ' + (e.stack || '').split('\n').slice(1, 7).join(' | ')));
await np.goto(site.url + '/', { waitUntil: 'networkidle' });
log(!!(await np.$('#siEmail')), 'B: the new phone opens on the sign-in screen');
await np.fill('#siEmail', 'jeff@example.com'); await tap(np, '#siGo', 'Email me a code'); await np.waitForSelector('#siCode');
const c6 = (/code is (\d{6})/.exec(await np.textContent('#siBox')) || [])[1]; await np.fill('#siCode', c6); await np.waitForSelector('.tabs'); taps.add('Sign in with code');
await np.waitForTimeout(1500); await np.evaluate(() => CP.sync.run()); await np.waitForTimeout(800);
const newRides = (await np.evaluate(() => CP.store.listMeta())).map(r => r.name).sort();
log(newRides.join('|') === oldRides.join('|') && newRides.length >= 2, 'B: all ' + oldRides.length + ' rides are on the new phone (' + newRides.join(', ') + ')');
log(await np.evaluate(() => CP.ride.cfg().ftp) === 255, 'B: FTP 255 came across');
log(await np.evaluate(() => CP.riders.list().some(r => r.name === 'Kid')), 'B: the rider Kid came across');
log(await np.evaluate(() => CP.app.st().user.name) === 'Jeff', 'B: the name Jeff came across');
await tap(np, '.tab[data-v="history"]', 'History tab'); await np.waitForTimeout(400); log(((await text(np, '#main')) || '').includes('Pat') === false && ((await text(np, '#main')) || '').includes('Jeff evening'), 'B: History lists Jeff\'s rides and not other riders\'');
await tap(np, '.item[data-id]', 'ride in list'); await np.waitForSelector('#hBack'); log(!!(await np.$('button[data-x="fit"]')), 'B: a ride opens with its numbers and FIT button');
await teamsTab(np); log(((await text(np, '#main')) || '').includes('Family'), 'B: the team is there too');
await tap(np, '.tab[data-v="settings"]', 'Settings tab'); await tap(np, '#sRs', 'Restore from the cloud'); await np.waitForSelector('#rsNo'); await tap(np, '#rsNo', 'Restore Cancel');
await all3(np, 'B new phone settings');
log(!nerr.length && !J.errs.length && !S.errs.length && !P.errs.length, 'no page errors' + (nerr.concat(J.errs, S.errs, P.errs).length ? ': ' + JSON.stringify({ J: J.errs, S: S.errs, P: P.errs, N: nerr }) : ''));
console.log('\n' + (checks - fails) + '/' + checks + ' checks passed; ' + taps.size + ' different buttons tapped: ' + [...taps].join(', '));
await browser.close(); await site.close(); process.exit(fails ? 1 : 0);
