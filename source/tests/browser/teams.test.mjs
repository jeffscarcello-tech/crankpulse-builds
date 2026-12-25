// Teams: create and join by code or link, the feed with kudos and comments, leaderboards, challenges, segments with crowns,
// members (rename, new code, remove, leave), riders without an account, XP and levels. Several phones on one test server.
// Run: node tests/browser/teams.test.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { openPhone, signIn, layoutKit } from './rideKit.mjs';
import { SCENES } from '../gen.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(here, '..', '..', '..', 'dist'), SHOTS = process.env.SHOTS || '/tmp/cp-shots'; fs.mkdirSync(SHOTS, { recursive: true });
let fails = 0, checks = 0; const taps = new Set(); const log = (ok, n, extra) => { checks++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok || !extra ? '' : '\n     ' + extra)); };
const { all3 } = layoutKit(log);
const site = await startSite(); await installBuild(site.DB, DIST);
const browser = await chromium.launch();
const VIEWS = [['se-portrait', 375, 667], ['std-portrait', 393, 852], ['max-portrait', 430, 932], ['se-landscape', 667, 375], ['std-landscape', 852, 393], ['max-landscape', 932, 430]];
let ipn = 10; const nextIp = () => '10.9.0.' + (ipn++);
const tap = async (page, sel, name) => { await page.tap(sel); taps.add(name || sel); await page.waitForTimeout(70); };
const text = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent : null; }, sel);
const sheetOpen = page => page.evaluate(() => document.querySelector('#sheet').style.display === 'flex');
const idle = page => page.waitForLoadState('networkidle').then(() => page.waitForTimeout(150));
const T0 = Date.UTC(2026, 11, 17, 17, 0, 0);
/* the server runs in this process: keep its clock near the phones' pretend date, or a 7-day challenge is over before it starts */
const realNow = Date.now, skew = Date.UTC(2026, 11, 23, 17, 0, 0) - realNow(); Date.now = () => realNow() + skew;
async function phone(email, name, w = 393, h = 852, url = '/') {
  const st = await signIn(site, email, nextIp());
  if (name) await fetch(site.url + '/api/me/profile', { method: 'POST', headers: { Authorization: 'Bearer ' + st.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
  if (name) st.user.name = name;
  const o = await openPhone(browser, site, st, w, h);
  await o.ctx.addInitScript(t => { window.__t = t; window.__cpNow = () => window.__t; }, T0);
  await o.page.goto(site.url + url, { waitUntil: 'networkidle' }); await o.page.waitForTimeout(150); return Object.assign(o, { st });
}
const setNow = (page, t) => page.evaluate(x => { window.__t = x; window.__cpNow = () => window.__t; }, t);
/* a ride on the recorded road; slow > 1 rides it slower (same road, more time) */
async function rideOut(page, name, slow = 1, shift = 0, from = 0, n = 300) {
  const fx = SCENES.road().fixes.slice(from, from + n), t0 = fx[0].t, at = f => Object.assign({}, f, { t: Math.round(t0 + shift + (f.t - t0) * slow) });
  await tap(page, '.tab[data-v="ride"]', 'Ride tab'); await page.waitForTimeout(100); await page.evaluate(f => { window.__t = f.t; window.__cpNow = () => f.t; window.__feed(f); }, at(fx[0]));
  await tap(page, '#rStart', 'Start');
  await page.evaluate(arr => { arr.forEach(f => { window.__t = f.t; window.__cpNow = () => f.t; window.__feed(f); window.CP.ride.tick(); }); }, fx.slice(1).map(at));
  await tap(page, '#cS', 'Stop'); await page.fill('#rdName', name); await tap(page, '#sSave', 'Save ride'); await page.waitForSelector('#hBack'); await page.waitForTimeout(400);
  if (await page.$('#ntOk')) await tap(page, '#ntOk', 'Great (new trophy)');
  if (await page.$('#ofNo')) await tap(page, '#ofNo', 'Keep mine');
}
const sync = page => page.evaluate(() => CP.sync.run());
const teamsTab = async page => { await tap(page, '.tab[data-v="teams"]', 'Teams tab'); await idle(page); };
const sub = async (page, t, name) => { await tap(page, '#tmSeg [data-tt="' + t + '"]', name); await idle(page); };
const views = async (page, label) => { for (const v of VIEWS) { await page.setViewportSize({ width: v[1], height: v[2] }); await page.waitForTimeout(60); await all3(page, label + ' ' + v[0]); } await page.setViewportSize({ width: 393, height: 852 }); };
const themes = async (page, label) => { for (const th of ['light', 'night', 'dark']) { await page.evaluate(t => { CP.app.st().theme = t; CP.app.save(); document.documentElement.dataset.theme = t; }, th); await page.waitForTimeout(50); await all3(page, label + ' theme ' + th); await page.screenshot({ path: SHOTS + '/tm-' + label.replace(/\W+/g, '-') + '-' + th + '.png' }); } };

/* ===================== A. create a team ===================== */
console.log('\n=== A. create a team ===');
const J = await phone('jeff@example.com', 'Jeff');
let code;
{
  const { page } = J;
  log(await page.$('.tab[data-v="teams"]') !== null && (await page.$$('.tab')).length === 5, 'A: five tabs with Teams');
  await views(page, 'A ride tab with 5 tabs');
  await teamsTab(page);
  log((await text(page, '#main')).includes('Ride with family and friends'), 'A: no teams yet: it says what teams are for');
  await views(page, 'A empty teams');
  await tap(page, '#tmNew', 'Create a team'); await tap(page, '#tnNo', 'Create Cancel'); log(!(await sheetOpen(page)), 'A: Cancel closes');
  await tap(page, '#tmNew', 'Create a team'); await tap(page, '#tnOk', 'Create (no name)'); log((await text(page, '#tnErr')) === 'Give it a name.', 'A: a team needs a name');
  await page.fill('#tnName', 'The <b>Scarcellos</b>'); await tap(page, '#tnOk', 'Create'); await page.waitForSelector('#tsCode');
  code = (await text(page, '#tsCode')).trim(); log(/^[A-HJ-NP-Z2-9]{6}$/.test(code), 'A: a 6-letter invite code: ' + code);
  await all3(page, 'A invite sheet');
  await tap(page, '#tsGo', 'Share invite'); await page.waitForTimeout(150); log(/Invite copied|Code: /.test(await text(page, '#toast')), 'A: Share copies the invite where the share sheet is missing');
  await tap(page, '#tsNo', 'Invite Done');
  log((await text(page, '#tmName')) === 'The b Scarcellos /b', 'A: the team page opens; tags are taken out of the name');
  log((await text(page, '.tmh')).includes('code ' + code) && (await text(page, '.tmh')).includes('1 rider'), 'A: the header shows the code and 1 rider');
  await views(page, 'A team page');
  await tap(page, '#tmInv', 'Invite'); log((await text(page, '#tsCode')).trim() === code, 'A: Invite shows the code again'); await tap(page, '#tsNo', 'Invite Done');
  await tap(page, '#tmBack', 'All teams'); log((await text(page, '#main')).includes('you run it'), 'A: the team is in the list');
  await tap(page, '[data-tm]', 'Open team'); await idle(page);
}

/* ===================== B. join by code and by link ===================== */
console.log('\n=== B. join ===');
const S = await phone('sam@example.com', 'Sam', 375, 667);
const P = await phone('pat@example.com', 'Pat', 430, 932);
{
  const { page } = S;
  await teamsTab(page);
  await tap(page, '#tmJoin', 'Join with a code'); await tap(page, '#tjNo', 'Join Cancel');
  await tap(page, '#tmJoin', 'Join with a code'); await page.fill('#tjCode', 'abc'); await tap(page, '#tjOk', 'Join (short code)'); log((await text(page, '#tjErr')).includes('6 letters'), 'B: a short code is caught');
  await page.fill('#tjCode', 'ZZZZZZ'); await tap(page, '#tjOk', 'Join (wrong code)'); await page.waitForTimeout(200); log((await text(page, '#tjErr')).includes('No team has that code'), 'B: a wrong code says so');
  await all3(page, 'B join sheet SE');
  await page.fill('#tjCode', code.toLowerCase()); await tap(page, '#tjOk', 'Join'); await idle(page);
  log((await text(page, '#tmName')) === 'The b Scarcellos /b' && (await text(page, '#toast')).includes('You joined'), 'B: Sam joins with the code in small letters');
  await views(page, 'B Sam team page');
  // the link: pat opens /?join=CODE
  const { page: pp } = P; await pp.goto(site.url + '/?join=' + code, { waitUntil: 'networkidle' }); await pp.waitForTimeout(200);
  log((await pp.inputValue('#tjCode').catch(() => '')) === code && (await pp.evaluate(() => location.search)) === '', 'B: an invite link opens Join with the code filled in (and tidies the address)');
  await tap(pp, '#tjOk', 'Join'); await idle(pp); log((await text(pp, '.tmh')).includes('3 riders'), 'B: Pat is in: 3 riders');
  await tap(pp, '#tmBack', 'All teams'); await tap(pp, '#tmJoin', 'Join with a code'); await pp.fill('#tjCode', code); await tap(pp, '#tjOk', 'Join (again)'); await idle(pp);
  log((await text(pp, '#toast')).includes('already in'), 'B: joining twice just says you are in already');
}

/* ===================== C. rides in the feed, kudos and comments ===================== */
console.log('\n=== C. feed ===');
{
  await rideOut(J.page, 'Morning loop', 1.0); await sync(J.page);
  await setNow(S.page, T0 + 3600000); await rideOut(S.page, 'Sam goes fast', 0.8, 3600000); await sync(S.page);
  await setNow(J.page, T0 + 7200000); await setNow(S.page, T0 + 7200000);
  const { page } = S; await teamsTab(page); await sub(page, 'feed', 'Feed');
  const feed = await text(page, '#tmPane');
  log(feed.includes('Morning loop') && feed.includes('Sam goes fast') && feed.includes('Jeff'), 'C: the feed shows both rides with names');
  log(feed.indexOf('Morning loop') > feed.indexOf('Sam goes fast'), 'C: newest first');
  await views(page, 'C feed');
  const kd = '[data-kd="1"]';
  await tap(page, kd, 'Kudos'); await page.waitForTimeout(250); log((await text(page, kd)).trim() === '👏 1' && (await page.getAttribute(kd, 'aria-pressed')) === 'true', 'C: kudos on Jeff\'s ride');
  await tap(page, kd, 'Kudos (undo)'); await page.waitForTimeout(250); log((await text(page, kd)).trim() === '👏', 'C: tap again takes it back');
  await tap(page, kd, 'Kudos'); await page.waitForTimeout(250);
  await tap(page, '[data-cm="1"]', 'Comments'); log((await text(page, '#sheetBody')).includes('No comments yet'), 'C: no comments yet');
  await tap(page, '#cmGo', 'Send (empty)'); log((await page.$$('[data-cx]')).length === 0, 'C: an empty comment is not sent');
  await page.fill('#cmIn', 'Great ride Dad! <script>x</script>'); await tap(page, '#cmGo', 'Send comment'); await page.waitForTimeout(250);
  log((await text(page, '#sheetBody')).includes('Great ride Dad!') && (await page.$$('[data-cx]')).length === 1, 'C: the comment shows, and you can delete your own');
  await page.fill('#cmIn', 'Second one'); await page.press('#cmIn', 'Enter'); await page.waitForTimeout(250); log((await page.$$('[data-cx]')).length === 2, 'C: Enter sends too');
  await all3(page, 'C comments sheet SE');
  await tap(page, '[data-cx="1"]', 'Delete comment'); await page.waitForTimeout(250); log((await page.$$('[data-cx]')).length === 1, 'C: delete your comment');
  await tap(page, '#cmNo', 'Comments Close'); log((await text(page, '[data-cm="1"]')).trim() === '💬 1' && (await text(page, '#tmPane')).includes('Great ride Dad!'), 'C: the feed shows the comment');
  // Jeff sees it, and can delete a comment on his own ride
  await teamsTab(J.page); await sub(J.page, 'feed', 'Feed');
  log((await text(J.page, '[data-kd="1"]')).trim() === '👏 1' && (await text(J.page, '[data-kd="0"]')).trim() === '👏', 'C: Jeff sees 1 kudos on his ride');
  await tap(J.page, '[data-cm="1"]', 'Comments'); log((await J.page.$$('[data-cx]')).length === 1, 'C: Jeff can delete a comment on his own ride');
  await tap(J.page, '#cmNo', 'Comments Close');
}

/* ===================== D. leaderboard ===================== */
console.log('\n=== D. board ===');
{
  const { page } = J; await sub(page, 'board', 'Board');
  let b = await text(page, '#tmPane'); log(b.includes('Distance') && b.includes('Sam') && b.includes('Pat') && b.includes('🥇'), 'D: this week by distance with a medal');
  const order = await page.$$eval('#tmPane .lbr b', e => e.map(x => x.textContent)); log(order[2] === 'Pat', 'D: Pat (no rides) is last: ' + order.join(','));
  await views(page, 'D board');
  await tap(page, '#bdMetric', 'Rank by'); await all3(page, 'D rank by sheet'); await tap(page, '#sheetBody [data-v="streak"]', 'Rank by streak'); await page.waitForTimeout(100);
  b = await text(page, '#tmPane'); /* the server counts the streak back from the real today, and the test rides have fixed dates: so the number depends on the day the test runs */
  log(b.includes('Streak'), 'D: rank by streak shows the streak column: ' + b.replace(/\s+/g, ' ').slice(0, 160));
  for (const m of ['asc', 'time', 'long', 'dist']) { await tap(page, '#bdMetric', 'Rank by'); await tap(page, '#sheetBody [data-v="' + m + '"]', 'Rank by ' + m); await page.waitForTimeout(60); }
  await tap(page, '#bdP [data-p="month"]', 'This month'); await idle(page); log((await page.getAttribute('#bdP [data-p="month"]', 'aria-pressed')) === 'true' && (await text(page, '#tmPane')).includes('km'), 'D: this month');
  await tap(page, '#bdP [data-p="week"]', 'This week'); await idle(page);
  await themes(page, 'D board');
}

/* ===================== E. challenges ===================== */
console.log('\n=== E. challenges ===');
{
  const { page } = J; await sub(page, 'chal', 'Challenges');
  log((await text(page, '#tmPane')).includes('No challenges yet'), 'E: none yet');
  await tap(page, '#chNew', 'New challenge'); await all3(page, 'E presets'); await tap(page, '#prNo', 'Presets Cancel');
  await tap(page, '#chNew', 'New challenge'); await tap(page, '[data-pr="everest"]', 'Family Everest');
  log((await page.inputValue('#chName')) === 'Family Everest' && (await page.inputValue('#chTgt')) === '8848', 'E: Everest is 8,848 m together');
  await all3(page, 'E challenge sheet'); await tap(page, '#chOk', 'Start challenge'); await idle(page);
  let c = await text(page, '#tmPane'); log(c.includes('Family Everest') && c.includes('Together') && c.includes('of 8,848 m') && c.includes('60 days left'), 'E: the challenge shows with progress');
  await tap(page, '#chNew', 'New challenge'); await tap(page, '[data-pr="month"]', 'Most km this month'); log((await text(page, '#sheetBody')).includes('end of this month'), 'E: month race runs to the month end');
  await tap(page, '#chOk', 'Start challenge'); await idle(page);
  await tap(page, '#chNew', 'New challenge'); await tap(page, '[data-pr="h2h"]', 'Head to head'); await tap(page, '#chVs', 'Against'); await tap(page, '#sheetBody [data-v]:nth-child(1)', 'Pick rival');
  await tap(page, '#chOk', 'Start challenge'); await idle(page);
  await tap(page, '#chNew', 'New challenge'); await tap(page, '[data-pr="custom"]', 'Make your own'); await tap(page, '#chOk', 'Start (no name)'); log((await text(page, '#chErr')) === 'Give it a name.', 'E: a custom one needs a name');
  await tap(page, '#chMode [data-md="team"]', 'Together'); await tap(page, '#chMet [data-mt="time"]', 'Hours'); log((await page.inputValue('#chTgt')) === '50', 'E: together in hours suggests 50 h');
  await tap(page, '#chMet [data-mt="rides"]', 'Rides'); await tap(page, '#chMet [data-mt="dist"]', 'Km'); await page.fill('#chName', 'Weekend 200'); await page.fill('#chTgt', '200'); await page.fill('#chDays', '0');
  await tap(page, '#chOk', 'Start (0 days)'); log((await text(page, '#chErr')).includes('1 to 365'), 'E: days must be 1 to 365');
  await page.fill('#chDays', '3'); await tap(page, '#chMode [data-md="race"]', 'Race'); await tap(page, '#chMet [data-mt="asc"]', 'Climb'); await tap(page, '#chMode [data-md="h2h"]', '1 v 1'); await tap(page, '#chMode [data-md="team"]', 'Together');
  log((await page.inputValue('#chName')) === 'Weekend 200', 'E: the name is kept while changing options'); await tap(page, '#chNo', 'Back'); await tap(page, '#prNo', 'Presets Cancel');
  c = await text(page, '#tmPane'); log(c.includes('Most km this month') && c.includes('Race') && c.includes('Head to head') && c.includes('1 v 1'), 'E: race and 1 v 1 show');
  await views(page, 'E challenges');
  await themes(page, 'E challenges');
  // Sam sees them and the race standings
  await teamsTab(S.page); await sub(S.page, 'chal', 'Challenges'); const sc = await text(S.page, '#tmPane');
  log(sc.includes('Family Everest') && (await S.page.$$('[data-hd]')).length === 0, 'E: Sam sees them but cannot delete Jeff\'s');
  // delete one
  const n0 = (await page.$$('[data-hd]')).length; await tap(page, '[data-hd="0"]', 'Delete challenge'); await tap(page, '#hdNo', 'Keep it'); await tap(page, '[data-hd="0"]', 'Delete challenge'); await tap(page, '#hdYes', 'Delete confirm'); await idle(page);
  log((await page.$$('[data-hd]')).length === n0 - 1, 'E: delete a challenge');
}

/* ===================== F. segments ===================== */
console.log('\n=== F. segments ===');
{
  const { page } = J;
  await tap(page, '.tab[data-v="history"]', 'History tab'); await idle(page); if (!(await page.$('#hSeg'))) await tap(page, '.item[data-id]', 'Open ride'); await page.waitForSelector('#hSeg');
  await tap(page, '#hSeg', 'Make a segment'); await page.waitForSelector('#mkA');
  const n = await page.evaluate(() => +document.querySelector('#mkA').max);
  await page.evaluate(n => { const a = document.querySelector('#mkA'), b = document.querySelector('#mkB'); a.value = Math.round(n * 0.2); a.dispatchEvent(new Event('input')); b.value = Math.round(n * 0.55); b.dispatchEvent(new Event('input')); }, n);
  log(/km · .* on this ride/.test(await text(page, '#mkInfo')), 'F: the sheet shows the length and your time: ' + await text(page, '#mkInfo'));
  await page.waitForFunction(() => /▾/.test(document.querySelector('#mkTeam').textContent));
  await all3(page, 'F make a segment');
  await tap(page, '#mkOk', 'Save segment (no name)'); log((await text(page, '#mkErr')) === 'Give it a name.', 'F: a segment needs a name');
  await page.fill('#mkName', 'Hill by the school'); await tap(page, '#mkTeam', 'Pick team'); await tap(page, '#sheetBody [data-v]', 'Team choice');
  log((await page.inputValue('#mkName')) === 'Hill by the school' && +(await page.inputValue('#mkA')) === Math.round(n * 0.2), 'F: picking a team keeps the name and the sliders');
  await page.evaluate(() => { const b = document.querySelector('#mkB'); b.value = +document.querySelector('#mkA').value + 2; b.dispatchEvent(new Event('input')); });
  await tap(page, '#mkOk', 'Save segment (too short)'); log((await text(page, '#mkErr')).includes('100 m'), 'F: under 100 m is refused');
  await page.evaluate(n => { const b = document.querySelector('#mkB'); b.value = Math.round(n * 0.55); b.dispatchEvent(new Event('input')); }, n);
  await tap(page, '#mkOk', 'Save segment'); await page.waitForTimeout(1500); await page.evaluate(() => CP.teams.scan());
  await teamsTab(page); await sub(page, 'segs', 'Segments');
  let s = await text(page, '#tmPane'); log(s.includes('Hill by the school') && s.includes('👑 Jeff'), 'F: the segment shows with Jeff\'s crown: ' + s.replace(/\s+/g, ' ').slice(0, 160));
  // Sam rode the same road faster: once Sam's phone checks, the crown moves
  await teamsTab(S.page); await sub(S.page, 'segs', 'Segments'); await tap(S.page, '#sgScan', 'Check my rides now'); await S.page.waitForTimeout(1500);
  s = await text(S.page, '#tmPane'); log(s.includes('👑 Sam') && s.includes('Your best'), 'F: Sam was faster and takes the crown: ' + s.replace(/\s+/g, ' ').slice(0, 160));
  await views(S.page, 'F segments');
  await tap(S.page, '[data-sg="0"]', 'Open segment'); await S.page.waitForTimeout(300);
  const board = await text(S.page, '#sgBoard'); log(board.includes('Sam') && board.includes('Jeff') && board.indexOf('Sam') < board.indexOf('Jeff') && !(await S.page.$('#sgDel')), 'F: the board: Sam then Jeff; Sam cannot delete Jeff\'s segment');
  await all3(S.page, 'F segment sheet SE'); await tap(S.page, '#sgOk', 'Segment Done');
  log(await S.page.evaluate(() => CP.teams.scan().then(n => n === 0)), 'F: checking again finds nothing new');
  await themes(S.page, 'F segments');
  // Jeff deletes it
  await sub(page, 'segs', 'Segments'); await tap(page, '[data-sg="0"]', 'Open segment'); await tap(page, '#sgDel', 'Delete segment'); await tap(page, '#sgNo', 'Keep segment'); await page.waitForTimeout(200);
  await tap(page, '#sgDel', 'Delete segment'); await tap(page, '#sgYes', 'Delete segment confirm'); await idle(page);
  log((await text(page, '#tmPane')).includes('No segments yet'), 'F: deleted');
}

/* ===================== G. members ===================== */
console.log('\n=== G. members ===');
{
  const { page } = J;
  await tap(page, '#tmMem', 'Members'); let m = await text(page, '#sheetBody');
  log(m.includes('Jeff (you)') && m.includes('runs the team') && m.includes('Sam') && /Level \d+ · [\d,]+ XP/.test(m), 'G: members with level and XP');
  await all3(page, 'G members sheet');
  await tap(page, '#mbRen', 'Rename team'); await tap(page, '#rnNo', 'Rename Cancel'); await tap(page, '#mbRen', 'Rename team'); await page.fill('#rnTm', ''); await tap(page, '#rnOk', 'Rename (empty)'); log((await text(page, '#rnErr')) === 'Give it a name.', 'G: rename needs a name');
  await page.fill('#rnTm', 'Scarcello Family Riding Club With A Very Long Name'); await tap(page, '#rnOk', 'Rename Save'); await idle(page);
  log((await text(page, '#tmName')).startsWith('Scarcello Family'), 'G: renamed'); await views(page, 'G long team name');
  await tap(page, '#tmMem', 'Members'); await tap(page, '#mbCode', 'New code'); await tap(page, '#ncNo', 'New code Cancel'); await tap(page, '#mbCode', 'New code'); await tap(page, '#ncYes', 'New code confirm'); await page.waitForSelector('#tsCode');
  const code2 = (await text(page, '#tsCode')).trim(); log(code2 !== code && /^[A-Z0-9]{6}$/.test(code2), 'G: a new code'); await tap(page, '#tsNo', 'Invite Done');
  const r = await (await fetch(site.url + '/api/teams/join', { method: 'POST', headers: { Authorization: 'Bearer ' + (await signIn(site, 'late@example.com', nextIp())).token, 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) })).json();
  log(r.error === 'bad_code', 'G: the old code stops working');
  await tap(page, '#tmMem', 'Members'); const pi = await page.evaluate(() => [...document.querySelectorAll('[data-rm]')].find(b => b.getAttribute('aria-label') === 'Remove Pat').dataset.rm);
  await tap(page, '[data-rm="' + pi + '"]', 'Remove member'); await tap(page, '#rmNo', 'Keep member'); await tap(page, '[data-rm="' + pi + '"]', 'Remove member'); await tap(page, '#rmYes', 'Remove member confirm'); await page.waitForTimeout(250);
  m = await text(page, '#sheetBody'); log(!m.includes('Pat'), 'G: Pat removed'); await tap(page, '#mbOk', 'Members Done');
  await teamsTab(P.page); log(!(await text(P.page, '#main')).includes('Scarcello'), 'G: Pat no longer sees the team');
  // Sam: no owner buttons; leaves
  await teamsTab(S.page); await tap(S.page, '#tmMem', 'Members'); log(!(await S.page.$('#mbRen')) && !(await S.page.$('[data-rm]')), 'G: Sam cannot rename or remove');
  await tap(S.page, '#mbLeave', 'Leave team'); await tap(S.page, '#lvNo', 'Stay'); await tap(S.page, '#mbLeave', 'Leave team'); await tap(S.page, '#lvYes', 'Leave confirm'); await idle(S.page);
  log((await text(S.page, '#main')).includes('Create a team'), 'G: Sam left');
  await tap(page, '#tmBack', 'All teams'); await tap(page, '[data-tm]', 'Open team'); await idle(page);
  await tap(page, '#tmMem', 'Members'); await tap(page, '#mbLeave', 'Leave team'); log((await text(page, '#sheetBody')).includes('last rider'), 'G: the last rider is told the team will be deleted');
  await tap(page, '#lvYes', 'Leave confirm'); await idle(page); log((await text(page, '#main')).includes('Ride with family and friends'), 'G: team gone');
}

/* ===================== H. a rider on this phone only; XP on Trophies ===================== */
console.log('\n=== H. phone-only rider and XP ===');
{
  const { page } = J;
  await tap(page, '#rChip', 'Rider chip'); await tap(page, '#rdAdd', 'Add a rider'); await page.fill('#raName', 'Kid'); await tap(page, '#raOk', 'Add rider'); await page.evaluate(() => { const L = CP.riders.list(); document.querySelector('.rdp[data-r="' + L[L.length - 1].id + '"]').click(); }); await page.waitForTimeout(80);
  await teamsTab(page); log((await text(page, '#main')).includes('rides on this phone only') && !!(await page.$('#tmLink')), 'H: a rider without an account is offered linking');
  await views(page, 'H link offer');
  await tap(page, '#tmLink', 'Link account'); log(!!(await page.$('#lkEmail')), 'H: it opens the link sheet'); await tap(page, '#lkNo', 'Link Cancel'); await page.evaluate(() => CP.app.closeSheet());
  await tap(page, '#rChip', 'Rider chip'); await tap(page, '.rdp[data-r="me"]', 'Switch rider'); await page.waitForTimeout(100);
  await tap(page, '.tab[data-v="progress"]', 'Progress tab'); await tap(page, '#pgSeg [data-pt="trophies"]', 'Trophies'); await page.waitForTimeout(200);
  const x = await text(page, '.xpc'), want = await page.evaluate(() => CP.riders.rides('me').then(L => CP.segs.xp(L)));
  const srv = await (await fetch(site.url + '/api/me/xp', { headers: { Authorization: 'Bearer ' + J.st.token } })).json();
  log(x.includes('Level ' + srv.level) && x.includes(want.toLocaleString('en-US') + ' XP') && srv.xp === want, 'H: Trophies shows level ' + srv.level + ' and ' + want + ' XP, the same as the server');
  log((await text(page, '.trg')).includes('🔒'), 'H: locked trophies say how to get them');
  await views(page, 'H trophies with XP'); await themes(page, 'H trophies');
}

/* ===================== I. offline ===================== */
console.log('\n=== I. offline ===');
{
  const { page, ctx } = P;
  await ctx.setOffline(true); await page.evaluate(() => { CP.teams.reset(); CP.app.go('teams'); }); await page.waitForTimeout(300);
  log((await text(page, '#main')).includes('No connection'), 'I: offline says Teams need signal');
  await tap(page, '#tmRetry', 'Try again'); await ctx.setOffline(false); await tap(page, '#tmRetry', 'Try again'); await idle(page);
  log((await text(page, '#main')).includes('Create a team'), 'I: back online it loads');
}
for (const ph of [J, S, P]) log(ph.errs.length === 0, 'no page errors on ' + ph.st.user.email, ph.errs.join(' | '));
await browser.close(); await site.close();
console.log('\n' + (checks - fails) + '/' + checks + ' checks passed; ' + taps.size + ' different buttons tapped: ' + [...taps].join(', '));
if (fails) process.exitCode = 1;
