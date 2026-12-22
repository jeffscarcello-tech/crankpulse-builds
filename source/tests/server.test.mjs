import assert from 'node:assert/strict'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { startSite, installBuild, load, makeD1, fakeGithub } from './harness.mjs';
import fs from 'node:fs';
const BUILD = JSON.parse(fs.readFileSync(new URL('../version.json', import.meta.url), 'utf8')).build;
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist');
let pass = 0; const t = async (n, f) => { try { await f(); pass++; console.log('ok  ', n); } catch (e) { console.log('FAIL', n, '\n  ', e.message); process.exitCode = 1; } };
const site = await startSite();
const j = (p, o = {}, ip) => fetch(site.url + p, Object.assign({ headers: Object.assign({ 'Content-Type': 'application/json', 'x-test-ip': ip || '9.9.9.9' }, o.headers || {}) }, o, { headers: undefined })).catch(() => null);
const call = async (p, o = {}, ip) => { const r = await fetch(site.url + p, { method: o.method || 'GET', headers: Object.assign({ 'Content-Type': 'application/json', 'x-test-ip': ip || '9.9.9.9' }, o.headers || {}), body: o.body }); return { s: r.status, h: r.headers, j: await r.json().catch(() => null), r }; };

await t('before install: health not ok, almost-ready page', async () => { const h = await call('/api/health'); assert.equal(h.j.ok, false); const r = await fetch(site.url + '/'); assert.match(await r.text(), /Almost ready/); });
await t('updater installs the build from (fake) GitHub into D1', async () => { await installBuild(site.DB, dist); const g = await site.DB.prepare("SELECT v FROM appmeta WHERE k='ghbuild'").first(); assert.equal(g.v, BUILD); });
await t('health shows build, loader and updater status', async () => { site.env.__x = 1; const h = await call('/api/health'); assert.equal(h.j.ok, true); assert.equal(h.j.build, BUILD); assert.equal(h.j.loader, 'c11'); assert.match(h.j.updater.r, /installed/); });
await t('app, sw, manifest, icons are served; ETag gives 304; no framing', async () => {
  const r = await fetch(site.url + '/'); const html = await r.text(); assert.match(html, new RegExp(BUILD)); assert.equal(r.headers.get('x-frame-options'), 'DENY');
  const r2 = await fetch(site.url + '/', { headers: { 'If-None-Match': r.headers.get('etag') } }); assert.equal(r2.status, 304);
  assert.match(await (await fetch(site.url + '/sw.js')).text(), new RegExp('crankpulse-' + BUILD));
  assert.equal(JSON.parse(await (await fetch(site.url + '/manifest.webmanifest')).text()).name, 'CrankPulse');
  for (const p of ['/icon-192.png', '/icon-512.png', '/apple-touch-icon.png']) { const b = Buffer.from(await (await fetch(site.url + p)).arrayBuffer()); assert.equal(b.subarray(1, 4).toString(), 'PNG', p); }
});
await t('updater ignores a file for another app', async () => { const up = await load('updater.js'); const DB = makeD1(); const rs = fakeGithub({ 'test/build.txt': 'zz-1\n', 'test/app.json': JSON.stringify({ app: 'strokepulse', build: 'zz-1', html: 'x'.repeat(2000), sw: 's', manifest: 'm', icon_svg: 'i', i192: 'a', i512: 'b', apple: 'c' }) }); try { const w = []; await up.scheduled({}, { TEST_DB: DB }, { waitUntil: p => w.push(p) }); await Promise.all(w); } finally { rs(); } const g = await DB.prepare("SELECT v FROM appmeta WHERE k='ghlast'").first(); assert.match(g.v, /wrong_app/); });
await t('updater u2: test and live each install only their own folder', async () => { const up = await load('updater.js'); const T = makeD1(), L = makeD1(); const b = v => JSON.stringify({ app: 'crankpulse', build: v, label: v, html: 'x'.repeat(2000), sw: 's', manifest: 'm', icon_svg: 'i', i192: 'a', i512: 'b', apple: 'c' }); const rs = fakeGithub({ 'test/build.txt': 'tt-1\n', 'test/app.json': b('tt-1'), 'live/build.txt': 'll-1\n', 'live/app.json': b('ll-1') }); try { const w = []; await up.scheduled({}, { TEST_DB: T, LIVE_DB: L }, { waitUntil: p => w.push(p) }); await Promise.all(w); } finally { rs(); } assert.equal((await T.prepare("SELECT v FROM appmeta WHERE k='ghbuild'").first()).v, 'tt-1'); assert.equal((await L.prepare("SELECT v FROM appmeta WHERE k='ghbuild'").first()).v, 'll-1'); assert.match((await L.prepare("SELECT v FROM appmeta WHERE k='ghlast'").first()).v, /"u":"u2"/); });
await t('updater u2: no live folder yet -> live untouched, test still installs', async () => { const up = await load('updater.js'); const T = makeD1(), L = makeD1(); const rs = fakeGithub({ 'test/build.txt': 'tt-2\n', 'test/app.json': JSON.stringify({ app: 'crankpulse', build: 'tt-2', html: 'x'.repeat(2000), sw: 's', manifest: 'm', icon_svg: 'i', i192: 'a', i512: 'b', apple: 'c' }) }); try { const w = []; await up.scheduled({}, { TEST_DB: T, LIVE_DB: L }, { waitUntil: p => w.push(p) }); await Promise.all(w); } finally { rs(); } assert.equal((await T.prepare("SELECT v FROM appmeta WHERE k='ghbuild'").first()).v, 'tt-2'); assert.equal(await L.prepare("SELECT v FROM appmeta WHERE k='ghbuild'").first(), null); assert.match((await L.prepare("SELECT v FROM appmeta WHERE k='ghlast'").first()).v, /nothing_to_install/); });
await t('updater: build.txt and app.json disagree -> refused', async () => { const up = await load('updater.js'); const DB = makeD1(); const rs = fakeGithub({ 'test/build.txt': 'aa-2\n', 'test/app.json': JSON.stringify({ app: 'crankpulse', build: 'bb-3', html: 'x'.repeat(2000), sw: 's', manifest: 'm', icon_svg: 'i', i192: 'a', i512: 'b', apple: 'c' }) }); try { const w = []; await up.scheduled({}, { TEST_DB: DB }, { waitUntil: p => w.push(p) }); await Promise.all(w); } finally { rs(); } assert.match((await DB.prepare("SELECT v FROM appmeta WHERE k='ghlast'").first()).v, /build_name_mismatch/); });
await t('updater: webhook with a bad signature is refused', async () => { const up = await load('updater.js'); const r = await up.fetch(new Request('http://x/hook', { method: 'POST', headers: { 'X-Hub-Signature-256': 'sha256=00', 'X-GitHub-Event': 'push' }, body: '{}' }), { HOOK_SECRET: 'abc', TEST_DB: makeD1() }, { waitUntil() {} }); assert.equal(r.status, 401); });
await t('updater: webhook ping with a correct signature answers pong', async () => { const up = await load('updater.js'); const body = '{"zen":"x"}'; const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('abc'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); const mac = 'sha256=' + [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)))].map(x => x.toString(16).padStart(2, '0')).join(''); const r = await up.fetch(new Request('http://x/hook', { method: 'POST', headers: { 'X-Hub-Signature-256': mac, 'X-GitHub-Event': 'ping' }, body }), { HOOK_SECRET: 'abc', TEST_DB: makeD1() }, { waitUntil() {} }); assert.equal(await r.text(), 'pong'); });

/* ---- sign-in ---- */
let token;
await t('sign-in: bad email refused', async () => { assert.equal((await call('/api/auth/start', { method: 'POST', body: JSON.stringify({ email: 'nope' }) })).s, 400); });
await t('sign-in: start gives a 6-digit test code; wrong code counts tries; right code signs in', async () => {
  const s = await call('/api/auth/start', { method: 'POST', body: JSON.stringify({ email: 'Rider@Example.com' }) }); assert.match(s.j.devCode, /^\d{6}$/);
  const bad = await call('/api/auth/verify', { method: 'POST', body: JSON.stringify({ email: 'rider@example.com', code: s.j.devCode === '000000' ? '111111' : '000000' }) }); assert.equal(bad.j.error, 'wrong_code'); assert.equal(bad.j.triesLeft, 4);
  const ok = await call('/api/auth/verify', { method: 'POST', body: JSON.stringify({ email: 'rider@example.com', code: s.j.devCode, device: 'iPhone' }) }); assert.equal(ok.j.ok, true); assert.match(ok.j.token, /^[a-f0-9]{48}$/); token = ok.j.token; assert.equal(ok.j.user.email, 'rider@example.com');
  const again = await call('/api/auth/verify', { method: 'POST', body: JSON.stringify({ email: 'rider@example.com', code: s.j.devCode }) }); assert.equal(again.j.error, 'code_expired', 'a code works only once');
});
await t('sign-in: after 5 wrong tries even the right code is dead', async () => {
  const s = await call('/api/auth/start', { method: 'POST', body: JSON.stringify({ email: 'try5@example.com' }) }); const wrong = s.j.devCode === '123456' ? '654321' : '123456';
  for (let i = 0; i < 5; i++) await call('/api/auth/verify', { method: 'POST', body: JSON.stringify({ email: 'try5@example.com', code: wrong }) });
  assert.equal((await call('/api/auth/verify', { method: 'POST', body: JSON.stringify({ email: 'try5@example.com', code: s.j.devCode }) })).j.error, 'code_expired'); });
await t('sign-in: no mail set up and no DEV_CODES -> says so, never leaks the code', async () => { const s2 = await startSite({ env: { DEV_CODES: '0' } }); const r = await fetch(s2.url + '/api/auth/start', { method: 'POST', body: JSON.stringify({ email: 'a@b.co' }) }); const b = await r.json(); assert.equal(r.status, 503); assert.equal(b.devCode, undefined); await s2.close(); });
await t('sign-in: with Resend configured the code goes by mail, not on screen', async () => { let sent; const real = globalThis.fetch; globalThis.fetch = async (u, o) => { if (String(u).startsWith('https://api.resend.com')) { sent = JSON.parse(o.body); return new Response('{}', { status: 200 }); } return real(u, o); }; const s2 = await startSite({ env: { DEV_CODES: '0', RESEND_API_KEY: 'k', MAIL_FROM: 'CrankPulse <hi@example.com>' } }); const r = await real(s2.url + '/api/auth/start', { method: 'POST', body: JSON.stringify({ email: 'm@example.com' }) }); const b = await r.json(); globalThis.fetch = real; assert.equal(b.ok, true); assert.equal(b.devCode, undefined); assert.match(sent.subject, /\d{6}/); assert.deepEqual(sent.to, ['m@example.com']); await s2.close(); });
await t('rate limit: 6th code request for one email in an hour is refused', async () => { let last; for (let i = 0; i < 6; i++) last = await call('/api/auth/start', { method: 'POST', body: JSON.stringify({ email: 'flood@example.com' }) }, '5.5.5.' + i); assert.equal(last.s, 429); });
await t('me: needs a token; shows the rider; name is cleaned and saved', async () => {
  assert.equal((await call('/api/me')).s, 401);
  const h = { Authorization: 'Bearer ' + token };
  assert.equal((await call('/api/me', { headers: h })).j.user.email, 'rider@example.com');
  const p = await call('/api/me/profile', { method: 'POST', headers: h, body: JSON.stringify({ name: '  <b>Jeff</b>\n  ' }) }); assert.equal(p.j.name, 'bJeff/b');
  assert.equal((await call('/api/me', { headers: h })).j.user.name, 'bJeff/b'); });
await t('backup: round trip, not-json refused, too big refused, other riders cannot read it', async () => {
  const h = { Authorization: 'Bearer ' + token };
  assert.equal((await call('/api/me/backup', { headers: h })).j.empty, true);
  assert.equal((await call('/api/me/backup', { method: 'PUT', headers: h, body: JSON.stringify({ app: 'crankpulse', n: 1 }) })).j.ok, true);
  assert.equal((await call('/api/me/backup', { headers: h })).j.data.n, 1);
  assert.equal((await call('/api/me/backup', { method: 'PUT', headers: h, body: 'not json' })).s, 400);
  assert.equal((await call('/api/me/backup', { method: 'PUT', headers: h, body: JSON.stringify({ x: 'a'.repeat(1900100) }) })).s, 413);
  const s = await call('/api/auth/start', { method: 'POST', body: JSON.stringify({ email: 'other@example.com' }) }, '7.7.7.7'); const ok = await call('/api/auth/verify', { method: 'POST', body: JSON.stringify({ email: 'other@example.com', code: s.j.devCode }) }, '7.7.7.7');
  assert.equal((await call('/api/me/backup', { headers: { Authorization: 'Bearer ' + ok.j.token } })).j.empty, true); });
await t('devices: a 6th phone signs in and the oldest of the 5 is signed out', async () => {
  const s0 = await call('/api/auth/start', { method: 'POST', body: JSON.stringify({ email: 'multi@example.com' }) }, '8.8.8.0'); const v0 = await call('/api/auth/verify', { method: 'POST', body: JSON.stringify({ email: 'multi@example.com', code: s0.j.devCode }) }, '8.8.8.0');
  const uid = v0.j.user.id; const hash = async t => { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('crankpulse:' + t)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); };
  const toks = [v0.j.token]; for (let i = 1; i < 5; i++) { const k = (i.toString(16).repeat(48)).slice(0, 48); toks.push(k); await site.DB.prepare('INSERT INTO sessions (th, uid, device, created, last) VALUES (?1, ?2, \'\', ?3, ?3)').bind(await hash('tok:' + k), uid, Date.now() + i * 1000).run(); }
  assert.equal((await call('/api/me', { headers: { Authorization: 'Bearer ' + toks[0] } })).s, 200);
  const s5 = await call('/api/auth/start', { method: 'POST', body: JSON.stringify({ email: 'multi@example.com' }) }, '8.8.8.5'); const v5 = await call('/api/auth/verify', { method: 'POST', body: JSON.stringify({ email: 'multi@example.com', code: s5.j.devCode }) }, '8.8.8.5');
  assert.equal(v5.j.ok, true); const st = await Promise.all(toks.concat(v5.j.token).map(k => call('/api/me', { headers: { Authorization: 'Bearer ' + k } })));
  assert.equal(st.filter(x => x.s === 200).length, 5); assert.equal(st[0].s, 401, 'oldest signed out'); assert.equal(st[5].s, 200); });
/* ---- rides and settings follow the account; linking another rider ---- */
const signIn = async (email, ip) => { const s = await call('/api/auth/start', { method: 'POST', body: JSON.stringify({ email }) }, ip); const v = await call('/api/auth/verify', { method: 'POST', body: JSON.stringify({ email, code: s.j.devCode }) }, ip); return v.j.token; };
await t('rides: put, list, get, replace, delete; other accounts cannot see them', async () => {
  const a = { Authorization: 'Bearer ' + await signIn('ra@example.com', '6.6.6.1') }, b = { Authorization: 'Bearer ' + await signIn('rb@example.com', '6.6.6.2') };
  assert.equal((await call('/api/me/rides')).s, 401);
  assert.deepEqual((await call('/api/me/rides', { headers: a })).j.rides, []);
  assert.equal((await call('/api/me/rides/r1', { method: 'PUT', headers: a, body: JSON.stringify({ m: { id: 'r1', startT: 1000, dist: 5 }, d: 'xyz' }) })).j.ok, true);
  assert.equal((await call('/api/me/rides/r2', { method: 'PUT', headers: a, body: JSON.stringify({ m: { id: 'r2', startT: 2000 }, d: 'abc' }) })).j.ok, true);
  const l = (await call('/api/me/rides', { headers: a })).j.rides; assert.deepEqual(l.map(x => x.id), ['r2', 'r1']); assert.equal(l[1].m.dist, 5);
  assert.equal((await call('/api/me/rides/r1', { headers: a })).j.d, 'xyz');
  await call('/api/me/rides/r1', { method: 'PUT', headers: a, body: JSON.stringify({ m: { id: 'r1', startT: 1000, dist: 6 }, d: 'new' }) });
  assert.equal((await call('/api/me/rides/r1', { headers: a })).j.d, 'new');
  assert.equal((await call('/api/me/rides/r1', { headers: b })).s, 404); assert.deepEqual((await call('/api/me/rides', { headers: b })).j.rides, []);
  assert.equal((await call('/api/me/rides/r1', { method: 'DELETE', headers: b })).j.ok, true); assert.equal((await call('/api/me/rides/r1', { headers: a })).j.d, 'new', 'b cannot delete a ride of a');
  await call('/api/me/rides/r1', { method: 'DELETE', headers: a }); assert.equal((await call('/api/me/rides', { headers: a })).j.rides.length, 1);
  assert.equal((await call('/api/me/rides/bad.id', { method: 'PUT', headers: a, body: '{}' })).s, 404);
  assert.equal((await call('/api/me/rides/r3', { method: 'PUT', headers: a, body: JSON.stringify({ m: { id: 'r3' } }) })).s, 400);
  assert.equal((await call('/api/me/rides/r3', { method: 'PUT', headers: a, body: JSON.stringify({ m: { id: 'r3' }, d: 'x'.repeat(1900500) }) })).s, 413); });
await t('settings: empty, round trip, per account', async () => {
  const a = { Authorization: 'Bearer ' + await signIn('sa@example.com', '6.6.7.1') };
  assert.equal((await call('/api/me/settings', { headers: a })).j.empty, true);
  assert.equal((await call('/api/me/settings', { method: 'PUT', headers: a, body: JSON.stringify({ at: 1234, me: { ftp: 250 } }) })).j.at, 1234);
  const g = (await call('/api/me/settings', { headers: a })).j; assert.equal(g.at, 1234); assert.equal(g.data.me.ftp, 250);
  assert.equal((await call('/api/me/settings', { method: 'PUT', headers: a, body: 'nope' })).s, 400); });
await t('link: needs sign-in, refuses your own email, email says who is asking, code gives the other rider a token', async () => {
  const ta = await signIn('parent@example.com', '6.6.8.1'), a = { Authorization: 'Bearer ' + ta };
  await call('/api/me/profile', { method: 'POST', headers: a, body: JSON.stringify({ name: 'Jeff' }) });
  assert.equal((await call('/api/auth/start', { method: 'POST', body: JSON.stringify({ email: 'kid@example.com', link: 1 }) }, '6.6.8.2')).s, 401);
  assert.equal((await call('/api/auth/start', { method: 'POST', headers: a, body: JSON.stringify({ email: 'parent@example.com', link: 1 }) }, '6.6.8.2')).j.error, 'same_account');
  let sent; const real = globalThis.fetch; const s3 = await startSite({ env: { RESEND_API_KEY: 'k', MAIL_FROM: 'CrankPulse <x@y.app>' } });
  const tp = await (async () => { globalThis.fetch = async (u, o) => { if (String(u).startsWith('https://api.resend.com')) { sent = JSON.parse(o.body); return new Response('{}', { status: 200 }); } return real(u, o); };
    try { const st = await (await fetch(s3.url + '/api/auth/start', { method: 'POST', body: JSON.stringify({ email: 'p2@example.com' }) })).json(); assert.equal(st.ok, true);
      const code = sent.text.match(/\d{6}/)[0]; const v = await (await fetch(s3.url + '/api/auth/verify', { method: 'POST', body: JSON.stringify({ email: 'p2@example.com', code }) })).json();
      await fetch(s3.url + '/api/me/profile', { method: 'POST', headers: { Authorization: 'Bearer ' + v.token }, body: JSON.stringify({ name: 'Jeff' }) });
      const l = await (await fetch(s3.url + '/api/auth/start', { method: 'POST', headers: { Authorization: 'Bearer ' + v.token }, body: JSON.stringify({ email: 'kid2@example.com', link: 1 }) })).json(); assert.equal(l.ok, true);
      assert.match(sent.subject, /Jeff wants to add you as a rider/); assert.match(sent.text, /Jeff \(p2@example\.com\) wants to add you/); assert.deepEqual(sent.to, ['kid2@example.com']);
      const code2 = sent.text.match(/code: (\d{6})/)[1]; const k = await (await fetch(s3.url + '/api/auth/verify', { method: 'POST', body: JSON.stringify({ email: 'kid2@example.com', code: code2, device: 'Linked on Jeff\'s phone' }) })).json();
      assert.equal(k.ok, true); assert.equal(k.user.email, 'kid2@example.com'); return k.token; } finally { globalThis.fetch = real; await s3.close(); } })();
  assert.match(tp, /^[a-f0-9]{48}$/);
  const dev = await call('/api/auth/start', { method: 'POST', headers: a, body: JSON.stringify({ email: 'kid@example.com', link: 1 }) }, '6.6.8.3'); assert.match(dev.j.devCode, /^\d{6}$/); });
/* ---- teams, leaderboards, challenges, feed, segments, XP ---- */
await t('teams: create, join by code, members with name and level, wrong code refused, outsiders shut out', async () => {
  const A = { Authorization: 'Bearer ' + await signIn('ta@example.com', '6.7.1.1') }, B = { Authorization: 'Bearer ' + await signIn('tb@example.com', '6.7.1.2') }, C = { Authorization: 'Bearer ' + await signIn('tc@example.com', '6.7.1.3') };
  await call('/api/me/profile', { method: 'POST', headers: A, body: JSON.stringify({ name: 'Ann' }) }); await call('/api/me/profile', { method: 'POST', headers: B, body: JSON.stringify({ name: 'Ben' }) });
  assert.equal((await call('/api/teams')).s, 401);
  assert.equal((await call('/api/teams', { method: 'POST', headers: A, body: JSON.stringify({ name: '  ' }) })).j.error, 'no_name');
  const mk = (await call('/api/teams', { method: 'POST', headers: A, body: JSON.stringify({ name: 'The <Family>' }) })).j; assert.equal(mk.ok, true); assert.match(mk.team.code, /^[A-Z2-9]{6}$/); assert.equal(mk.team.name, 'The Family');
  globalThis.__T = mk.team; globalThis.__H = { A, B, C };
  assert.equal((await call('/api/teams/join', { method: 'POST', headers: B, body: JSON.stringify({ code: 'ZZZZZZ' }) })).j.error, 'bad_code');
  assert.equal((await call('/api/teams/join', { method: 'POST', headers: B, body: JSON.stringify({ code: mk.team.code.toLowerCase() }) })).j.ok, true, 'codes work in lower case');
  const g = (await call('/api/teams/' + mk.team.id, { headers: B })).j; assert.deepEqual(g.members.map(m => m.name).join(), 'Ann,Ben'); assert.equal(g.team.owner, false); assert.equal(g.members[0].owner, true); assert.equal(g.members[0].level, 1);
  assert.equal(JSON.stringify(g).includes('@example.com'), false, 'no emails shown to teammates');
  assert.equal((await call('/api/teams/' + mk.team.id, { headers: C })).s, 404, 'not a member: not found');
  assert.equal((await call('/api/teams', { headers: B })).j.teams[0].n, 2); });
const put = (H, id, m) => call('/api/me/rides/' + id, { method: 'PUT', headers: H, body: JSON.stringify({ m: Object.assign({ id, who: 'me' }, m), d: 'x' }) });
await t('XP and level come from the rider\'s own rides only', async () => {
  const { A } = globalThis.__H; const now = Date.now();
  await put(A, 'a1', { startT: now - 3600000, dist: 40000, asc: 300, timer: 5400000, workout: 'Sweet spot' });
  await put(A, 'a2', { startT: now - 86400000, dist: 20000, asc: 100, timer: 3600000, workoutTest: 'ramp', workout: 'Ramp test' });
  await put(A, 'a3', { startT: now - 2 * 86400000, dist: 99000, who: 'rKid', timer: 9000000 });
  const x = (await call('/api/me/xp', { headers: A })).j; assert.equal(x.xp, 20 + 60 + 40 + 40 + 50, 'xp ' + x.xp); assert.equal(x.level, 2); assert.equal(x.next, 300);
  await put(A, 'a2', { startT: now - 86400000, dist: 20000, asc: 100, timer: 3600000, workoutTest: 'ramp', workout: 'Ramp test', workoutPart: true }); const y = (await call('/api/me/xp', { headers: A })).j; assert.equal(y.xp, x.xp - 70, 'a workout stopped early earns the ride only');
  await put(A, 'a2', { startT: now - 86400000, dist: 20000, asc: 100, timer: 3600000, workoutTest: 'ramp', workout: 'Ramp test' }); });
await t('leaderboard: totals per member in the window, own rides only, streak in the asker\'s time zone', async () => {
  const { A, B } = globalThis.__H, T = globalThis.__T, now = Date.now();
  await put(B, 'b1', { startT: now - 2 * 3600000, dist: 55000, asc: 50, timer: 7200000 });
  await put(B, 'b2', { startT: now - 20 * 86400000, dist: 10000, timer: 1000 });
  const b = (await call('/api/teams/' + T.id + '/board?from=' + (now - 7 * 86400000) + '&to=' + (now + 3600000) + '&tz=0', { headers: B })).j;
  const ann = b.rows.find(r => r.name === 'Ann'), ben = b.rows.find(r => r.name === 'Ben');
  assert.equal(ann.dist, 60000); assert.equal(ann.rides, 2); assert.equal(ann.long, 40000); assert.equal(ann.asc, 400); assert.equal(ben.dist, 55000); assert.equal(ben.rides, 1);
  assert.ok(ann.streak >= 1 && ann.streak <= 2, 'streak ' + ann.streak); assert.equal(ben.streak, 1); });
await t('challenges: team total, race, head to head; checks; delete by maker or owner only', async () => {
  const { A, B, C } = globalThis.__H, T = globalThis.__T, now = Date.now(), ids = (await call('/api/teams/' + T.id, { headers: A })).j.members, ben = ids.find(m => m.name === 'Ben').uid;
  const mk = o => call('/api/teams/' + T.id + '/challenges', { method: 'POST', headers: A, body: JSON.stringify(Object.assign({ start: now - 7 * 86400000, fin: now + 7 * 86400000 }, o)) });
  assert.equal((await mk({ name: 'Everest', metric: 'asc', mode: 'team', target: 8848 })).j.ok, true);
  assert.equal((await mk({ name: 'Most km', metric: 'dist', mode: 'race' })).j.ok, true);
  assert.equal((await mk({ name: 'Ann v Ben', metric: 'dist', mode: 'h2h', vs: ben })).j.ok, true);
  assert.equal((await mk({ name: 'Bad', metric: 'dist', mode: 'team', target: 0 })).j.error, 'bad_target');
  assert.equal((await mk({ name: 'Bad', metric: 'speed', mode: 'race' })).j.error, 'bad_challenge');
  assert.equal((await mk({ name: 'Bad', metric: 'dist', mode: 'h2h', vs: 'u0000' })).j.error, 'bad_rival');
  const l = (await call('/api/teams/' + T.id + '/challenges', { headers: B })).j.challenges, ev = l.find(c => c.name === 'Everest'), race = l.find(c => c.name === 'Most km'), h = l.find(c => c.name === 'Ann v Ben');
  assert.equal(ev.total, 450); assert.equal(race.rows[0].name, 'Ann'); assert.equal(race.rows[0].v, 60000); assert.equal(h.rows.length, 2); assert.equal(ev.canDelete, false);
  assert.equal((await call('/api/teams/' + T.id + '/challenges/' + ev.id, { method: 'DELETE', headers: B })).s, 403);
  assert.equal((await call('/api/teams/' + T.id + '/challenges', { headers: C })).s, 404);
  assert.equal((await call('/api/teams/' + T.id + '/challenges/' + ev.id, { method: 'DELETE', headers: A })).j.ok, true); });
await t('feed: teammates\' own rides, no GPS; kudos toggles; comments add and delete; strangers refused', async () => {
  const { A, B, C } = globalThis.__H, T = globalThis.__T;
  const f = (await call('/api/teams/' + T.id + '/feed', { headers: B })).j; assert.deepEqual(f.items.map(i => i.id).join(), 'a1,b1,a2,b2'); assert.equal(f.items.some(i => i.id === 'a3'), false, 'a kid\'s ride on Ann\'s account is not Ann\'s');
  const a1 = f.items[0]; assert.equal(a1.name, 'Ann'); assert.equal(a1.ride.dist, 40000); assert.equal(JSON.stringify(a1).includes('points'), false);
  const k = (await call('/api/teams/kudos', { method: 'POST', headers: B, body: JSON.stringify({ owner: a1.owner, ride: 'a1' }) })).j; assert.equal(k.mine, true); assert.equal(k.n, 1);
  assert.equal((await call('/api/teams/kudos', { method: 'POST', headers: B, body: JSON.stringify({ owner: a1.owner, ride: 'a1' }) })).j.n, 0, 'second tap takes it back');
  await call('/api/teams/kudos', { method: 'POST', headers: B, body: JSON.stringify({ owner: a1.owner, ride: 'a1' }) });
  assert.equal((await call('/api/teams/kudos', { method: 'POST', headers: C, body: JSON.stringify({ owner: a1.owner, ride: 'a1' }) })).s, 404, 'not a teammate');
  const c = (await call('/api/teams/comments', { method: 'POST', headers: B, body: JSON.stringify({ owner: a1.owner, ride: 'a1', text: ' Nice <b>ride</b>! ' }) })).j; assert.equal(c.comment.text, 'Nice b ride /b !');
  assert.equal((await call('/api/teams/comments', { method: 'POST', headers: B, body: JSON.stringify({ owner: a1.owner, ride: 'a1', text: '' }) })).j.error, 'empty');
  const f2 = (await call('/api/teams/' + T.id + '/feed', { headers: A })).j.items[0]; assert.equal(f2.kudos, 1); assert.equal(f2.mine, false); assert.equal(f2.comments[0].name, 'Ben'); assert.equal(f2.comments[0].canDelete, true, 'the ride owner can delete comments');
  assert.equal((await call('/api/teams/comments/' + c.comment.id, { method: 'DELETE', headers: C })).s, 404);
  assert.equal((await call('/api/teams/comments/' + c.comment.id, { method: 'DELETE', headers: A })).j.ok, true); });
await t('segments: create, efforts checked (real ride, sane time), crown to the fastest, delete', async () => {
  const { A, B, C } = globalThis.__H, T = globalThis.__T;
  assert.equal((await call('/api/teams/' + T.id + '/segments', { method: 'POST', headers: B, body: JSON.stringify({ name: 'Hill', pts: [[49.8, -97.1]], dist: 900 }) })).j.error, 'bad_segment');
  const s = (await call('/api/teams/' + T.id + '/segments', { method: 'POST', headers: B, body: JSON.stringify({ name: 'Pembina hill', pts: [[49.8, -97.1], [49.805, -97.1]], dist: 556 }) })).j; assert.equal(s.ok, true);
  const ef = (H, e) => call('/api/teams/segments/' + s.id + '/efforts', { method: 'POST', headers: H, body: JSON.stringify({ efforts: e }) });
  assert.equal((await ef(A, [{ ride: 'a1', t: 90000 }, { ride: 'nope', t: 80000 }, { ride: 'a2', t: 5000 }, { ride: 'a3', t: 60000 }])).j.saved, 1, 'only a1 counts (no such ride, too fast, not Ann\'s own)');
  assert.equal((await ef(B, [{ ride: 'b1', t: 75000 }])).j.saved, 1);
  assert.equal((await ef(C, [{ ride: 'b1', t: 75000 }])).s, 404);
  const l = (await call('/api/teams/' + T.id + '/segments', { headers: A })).j.segments[0]; assert.equal(l.crown.name, 'Ben'); assert.equal(l.crown.t, 75000); assert.equal(l.mine, 90000); assert.equal(l.canDelete, true, 'team owner can delete');
  const d = (await call('/api/teams/segments/' + s.id, { headers: A })).j; assert.equal(d.board.map(x => x.name).join(), 'Ben,Ann'); assert.equal(d.segment.pts.length, 2);
  assert.equal((await call('/api/teams/segments/' + s.id, { method: 'DELETE', headers: C })).s, 404);
  assert.equal((await call('/api/teams/segments/' + s.id, { method: 'DELETE', headers: A })).j.ok, true); assert.equal((await call('/api/teams/' + T.id + '/segments', { headers: A })).j.segments.length, 0); });
await t('teams: owner can rename, new code, remove; others cannot; leaving hands the team on; last one out deletes it', async () => {
  const { A, B } = globalThis.__H, T = globalThis.__T;
  assert.equal((await call('/api/teams/' + T.id + '/rename', { method: 'POST', headers: B, body: JSON.stringify({ name: 'X' }) })).s, 403);
  assert.equal((await call('/api/teams/' + T.id + '/rename', { method: 'POST', headers: A, body: JSON.stringify({ name: 'Scarcellos' }) })).j.name, 'Scarcellos');
  const nc = (await call('/api/teams/' + T.id + '/code', { method: 'POST', headers: A })).j.code; assert.notEqual(nc, T.code);
  assert.equal((await call('/api/teams/join', { method: 'POST', headers: B, body: JSON.stringify({ code: T.code }) })).j.error, 'bad_code', 'the old code stops working');
  await call('/api/teams/' + T.id + '/leave', { method: 'POST', headers: A });
  const g = (await call('/api/teams/' + T.id, { headers: B })).j; assert.equal(g.team.owner, true, 'Ben owns it now'); assert.equal(g.members.length, 1);
  await call('/api/teams/' + T.id + '/leave', { method: 'POST', headers: B }); assert.equal((await site.DB.prepare('SELECT COUNT(*) AS n FROM teams WHERE id = ?1').bind(T.id).first()).n, 0); });
await t('logout ends the session', async () => { const h = { Authorization: 'Bearer ' + token }; await call('/api/auth/logout', { method: 'POST', headers: h }); assert.equal((await call('/api/me', { headers: h })).s, 401); });
await t('admin page: wrong password refused; right password with a good file installs; other app refused', async () => {
  const page = await fetch(site.url + '/admin'); assert.equal(page.status, 200); assert.equal(page.headers.get('x-frame-options'), 'DENY');
  const fs = await import('node:fs'); const file = fs.readFileSync(path.join(dist, 'app.json'));
  const post = async (pw, buf) => { const fd = new FormData(); fd.append('pw', pw); fd.append('f', new Blob([buf]), 'app.json'); const r = await fetch(site.url + '/admin', { method: 'POST', body: fd, headers: { 'x-test-ip': '4.4.4.4' } }); return r.text(); };
  assert.equal(await post('nope', file), 'Wrong password'); assert.match(await post('pw', file), new RegExp('Installed ' + BUILD)); assert.match(await post('pw', Buffer.from(JSON.stringify({ app: 'strokepulse', html: 'x', build: 'b' }))), /not a CrankPulse/); });

/* ---------- step 7: LiveTrack, group ride, places, alerts ---------- */
await t('LiveTrack: start a public live ride, send points with the key, anyone with the link can watch', async () => {
  const H = { Authorization: 'Bearer ' + await signIn('live1@example.com', '6.8.1.1') };
  assert.equal((await call('/api/live', { method: 'POST', headers: H, body: JSON.stringify({ name: 'Jeff' }) })).j.error, 'nothing_to_share');
  const st = await call('/api/live', { method: 'POST', headers: H, body: JSON.stringify({ name: 'Jeff <b>', c: '#2f9bff', pub: 1 }) });
  assert.equal(st.j.ok, true); assert.match(st.j.id, /^l[a-f0-9]{16}$/); assert.match(st.j.url, /\/l\/l[a-f0-9]{16}$/); const { id, key } = st.j;
  const page = await fetch(site.url + '/l/' + id); assert.equal(page.status, 200); assert.match(await page.text(), /<html/i, 'the link opens the app page');
  assert.equal((await call('/api/live/' + id, { method: 'POST', body: JSON.stringify({ key: 'wrong', pts: [[0, 49.9, -97.1]] }) })).s, 404, 'a wrong key is refused');
  const p1 = await call('/api/live/' + id, { method: 'POST', body: JSON.stringify({ key, pts: [[0, 49.9, -97.1], [10, 49.9001, -97.1], ['x', 1, 1], [20, 99, 0]], s: { dist: 11, timer: 10000, spd: 5.5, hr: 120, st: 'recording' } }) });
  assert.equal(p1.j.n, 2, 'bad points dropped');
  await call('/api/live/' + id, { method: 'POST', body: JSON.stringify({ key, pts: [[10, 49.9001, -97.1], [20, 49.9002, -97.1]] }) });   // one sent twice
  const v = await call('/api/live/' + id); assert.equal(v.j.n, 3); assert.equal(v.j.name, 'Jeff b'); assert.equal(v.j.s.hr, 120); assert.equal(v.j.ended, null); assert.equal(JSON.stringify(v.j).includes('live1@'), false, 'no email shown'); assert.equal(JSON.stringify(v.j).includes(key), false, 'the key is never shown');
  const v2 = await call('/api/live/' + id + '?from=2&gen=' + v.j.gen); assert.equal(v2.j.pts.length, 1, 'only new points'); assert.equal(v2.j.from, 2);
  const e = await call('/api/live/' + id, { method: 'POST', body: JSON.stringify({ key, pts: [], end: 1 }) }); assert.equal(e.j.ok, true);
  assert.ok((await call('/api/live/' + id)).j.ended > 0, 'watchers see the ride has ended');
  assert.equal((await call('/api/live/' + id, { method: 'POST', body: JSON.stringify({ key, pts: [[30, 49.9, -97.1]] }) })).s, 410, 'no more points after the end');
});
await t('LiveTrack: long rides keep at most 4,000 points (older ones thinned, watchers reload)', async () => {
  const H = { Authorization: 'Bearer ' + await signIn('live2@example.com', '6.8.1.2') }, { id, key } = (await call('/api/live', { method: 'POST', headers: H, body: JSON.stringify({ pub: 1 }) })).j;
  for (let k = 0; k < 7; k++) await call('/api/live/' + id, { method: 'POST', body: JSON.stringify({ key, pts: Array.from({ length: 600 }, (_, i) => [k * 600 + i, 49.9 + (k * 600 + i) * 1e-5, -97.1]) }) });
  const v = await call('/api/live/' + id); assert.ok(v.j.n <= 4000 && v.j.n > 3000, 'points ' + v.j.n); assert.equal(v.j.gen, 1); assert.equal(v.j.pts[v.j.pts.length - 1][0], 4199, 'newest kept');
  const w = await call('/api/live/' + id + '?from=10&gen=0'); assert.equal(w.j.from, 0, 'an old watcher gets everything again');
});
await t('group ride: team live rides only for the team, positions and quick messages (sent twice: kept once)', async () => {
  const A = { Authorization: 'Bearer ' + await signIn('ga@example.com', '6.8.2.1') }, B = { Authorization: 'Bearer ' + await signIn('gb@example.com', '6.8.2.2') }, X = { Authorization: 'Bearer ' + await signIn('gx@example.com', '6.8.2.3') };
  const tm = (await call('/api/teams', { method: 'POST', headers: A, body: JSON.stringify({ name: 'Group' }) })).j.team; await call('/api/teams/join', { method: 'POST', headers: B, body: JSON.stringify({ code: tm.code }) });
  assert.equal((await call('/api/live', { method: 'POST', headers: X, body: JSON.stringify({ team: tm.id }) })).s, 404, 'outsiders cannot ride with the team');
  const la = (await call('/api/live', { method: 'POST', headers: A, body: JSON.stringify({ name: 'Ann', team: tm.id }) })).j, lb = (await call('/api/live', { method: 'POST', headers: B, body: JSON.stringify({ name: 'Bo', team: tm.id, pub: 1 }) })).j;
  await call('/api/live/' + la.id, { method: 'POST', body: JSON.stringify({ key: la.key, pts: [[0, 49.9, -97.1]], s: { spd: 6 } }) });
  await call('/api/live/' + lb.id, { method: 'POST', body: JSON.stringify({ key: lb.key, pts: [[0, 49.91, -97.1]] }) });
  assert.equal((await call('/api/live/' + la.id)).s, 404, 'a team-only live ride is not public');
  assert.equal((await call('/api/live/' + la.id, { headers: B })).j.n, 1, 'a teammate can watch it');
  assert.equal((await call('/api/live/' + la.id, { headers: X })).s, 404, 'an outsider cannot');
  const g = await call('/api/teams/' + tm.id + '/live', { headers: B }); assert.deepEqual(g.j.riders.map(r => r.name + ':' + r.me).join(), 'Ann:false,Bo:true'); assert.equal(g.j.riders[0].s.spd, 6);
  assert.equal((await call('/api/teams/' + tm.id + '/live', { headers: X })).s, 404);
  const m1 = { id: 'mabc12345', text: 'Flat tire', name: 'Bo' };
  assert.equal((await call('/api/teams/' + tm.id + '/msg', { method: 'POST', headers: B, body: JSON.stringify(m1) })).j.ok, true);
  await call('/api/teams/' + tm.id + '/msg', { method: 'POST', headers: B, body: JSON.stringify(m1) });
  assert.equal((await call('/api/teams/' + tm.id + '/msg', { method: 'POST', headers: B, body: JSON.stringify({ id: 'bad', text: 'x' }) })).s, 400);
  const g2 = await call('/api/teams/' + tm.id + '/live', { headers: A }); assert.equal(g2.j.msgs.length, 1); assert.equal(g2.j.msgs[0].text, 'Flat tire'); assert.equal(g2.j.msgs[0].me, false);
  assert.equal((await call('/api/teams/' + tm.id + '/live?since=' + g2.j.now, { headers: A })).j.msgs.length, 0, 'since: only new messages');
  // a new live ride ends the old one in the same team
  const la2 = (await call('/api/live', { method: 'POST', headers: A, body: JSON.stringify({ name: 'Ann', team: tm.id }) })).j;
  assert.ok((await call('/api/live/' + la.id, { headers: B })).j.ended > 0); assert.equal((await call('/api/teams/' + tm.id + '/live', { headers: B })).j.riders.length, 1, 'the new one has no position yet');
  await call('/api/live/' + la2.id, { method: 'POST', body: JSON.stringify({ key: la2.key, pts: [[0, 49.9, -97.1]], end: 1 }) });
  assert.equal((await call('/api/teams/' + tm.id + '/live', { headers: B })).j.riders.length, 1, 'ended rides leave the map');
});
await t('places and hazards: the team sees them; only the maker or the owner can delete', async () => {
  const A = { Authorization: 'Bearer ' + await signIn('pa@example.com', '6.8.3.1') }, B = { Authorization: 'Bearer ' + await signIn('pb@example.com', '6.8.3.2') }, C = { Authorization: 'Bearer ' + await signIn('pc@example.com', '6.8.3.3') };
  const tm = (await call('/api/teams', { method: 'POST', headers: A, body: JSON.stringify({ name: 'Places' }) })).j.team; for (const H of [B, C]) await call('/api/teams/join', { method: 'POST', headers: H, body: JSON.stringify({ code: tm.code }) });
  assert.equal((await call('/api/teams/' + tm.id + '/places', { method: 'POST', headers: B, body: JSON.stringify({ kind: 'lava', lat: 1, lon: 1 }) })).s, 400);
  assert.equal((await call('/api/teams/' + tm.id + '/places', { method: 'POST', headers: B, body: JSON.stringify({ kind: 'pothole', lat: 99, lon: 1 }) })).s, 400);
  const p = (await call('/api/teams/' + tm.id + '/places', { method: 'POST', headers: B, body: JSON.stringify({ kind: 'pothole', lat: 49.9, lon: -97.1, note: 'Deep one <i>by</i> the bridge' }) })).j;
  const l = (await call('/api/teams/' + tm.id + '/places', { headers: C })).j.places; assert.equal(l.length, 1); assert.equal(l[0].note, 'Deep one i by /i the bridge'); assert.equal(l[0].byName, 'Rider'); assert.equal(l[0].canDelete, false);
  assert.equal((await call('/api/teams/' + tm.id + '/places/' + p.id, { method: 'DELETE', headers: C })).s, 403);
  assert.equal((await call('/api/teams/' + tm.id + '/places/' + p.id, { method: 'DELETE', headers: A })).j.ok, true, 'the owner can');
});
await t('emergency alert: emails each contact (crash, test, OK), with the location and live link; limited', async () => {
  const H = { Authorization: 'Bearer ' + await signIn('ice@example.com', '6.8.4.1') };
  assert.equal((await call('/api/alert', { method: 'POST', headers: H, body: JSON.stringify({ kind: 'crash', contacts: [] }) })).j.error, 'no_contacts');
  assert.equal((await call('/api/alert', { method: 'POST', body: JSON.stringify({ kind: 'crash', contacts: [{ email: 'a@example.com' }] }) })).s, 401, 'needs sign-in');
  const sent = [], real = globalThis.fetch; site.env.RESEND_API_KEY = 'k'; site.env.MAIL_FROM = 'CrankPulse <x@example.com>';
  globalThis.fetch = async (u, o) => { if (String(u).startsWith('https://api.resend.com')) { sent.push(JSON.parse(o.body)); return new Response('{}', { status: 200 }); } return real(u, o); };
  try {
    const lv = (await call('/api/live', { method: 'POST', headers: H, body: JSON.stringify({ pub: 1 }) })).j;
    const r = await call('/api/alert', { method: 'POST', headers: H, body: JSON.stringify({ kind: 'crash', rider: 'Sam', lat: 49.89512, lon: -97.13841, live: lv.id, contacts: [{ name: 'Mum', email: 'Mum@example.com' }, { name: 'Dup', email: 'mum@example.com' }, { name: 'Bad', email: 'nope' }, { name: 'Dad', email: 'dad@example.com' }] }) });
    assert.equal(r.j.sent, 2, 'two real addresses, the copy and the bad one skipped'); assert.equal(sent.length, 2);
    assert.equal(sent[0].subject, 'CrankPulse: Sam may have crashed'); assert.deepEqual(sent[0].to, ['mum@example.com']);
    assert.match(sent[0].text, /^Hi Mum,/); assert.match(sent[0].text, /maps\.google\.com\/\?q=49\.89512,-97\.13841/); assert.match(sent[0].text, new RegExp('/l/' + lv.id)); assert.match(sent[0].text, /ice@example\.com/);
    await call('/api/alert', { method: 'POST', headers: H, body: JSON.stringify({ kind: 'ok', rider: 'Sam', contacts: [{ email: 'mum@example.com' }] }) }); assert.equal(sent[2].subject, 'CrankPulse: Sam is OK');
    await call('/api/alert', { method: 'POST', headers: H, body: JSON.stringify({ kind: 'test', rider: 'Sam', contacts: [{ email: 'mum@example.com' }] }) }); assert.match(sent[3].text, /only a test/);
    const many = Array.from({ length: 9 }, (_, i) => ({ email: 'c' + i + '@example.com' })); const r2 = await call('/api/alert', { method: 'POST', headers: H, body: JSON.stringify({ kind: 'test', contacts: many }) }); assert.equal(r2.j.sent, 5, 'at most 5 contacts');
    let last; for (let i = 0; i < 4; i++) last = await call('/api/alert', { method: 'POST', headers: H, body: JSON.stringify({ kind: 'test', contacts: [{ email: 'z' + i + '@example.com' }] }) });
    assert.equal(last.j.error, 'slow_down', '6 an hour');
  } finally { globalThis.fetch = real; delete site.env.RESEND_API_KEY; delete site.env.MAIL_FROM; }
});

/* ---------- family push alerts and road routes (loader c5) ---------- */
import nodeCrypto from 'node:crypto';
const b64u = b => Buffer.from(b).toString('base64url');
/* a family phone's push keys, and the decryption a browser does (written from RFC 8291 here, separately from the Worker's code) */
function phoneKeys() { const e = nodeCrypto.createECDH('prime256v1'); e.generateKeys(); return { e, auth: nodeCrypto.randomBytes(16) }; }
function decrypt(ph, body) {
  const salt = body.subarray(0, 16), rs = body.readUInt32BE(16), idlen = body[20], asPub = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen);
  const uaPub = ph.e.getPublicKey(), secret = ph.e.computeSecret(asPub);
  const ikm = Buffer.from(nodeCrypto.hkdfSync('sha256', secret, ph.auth, Buffer.concat([Buffer.from('WebPush: info\0'), uaPub, asPub]), 32));
  const cek = Buffer.from(nodeCrypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16)), nonce = Buffer.from(nodeCrypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const d = nodeCrypto.createDecipheriv('aes-128-gcm', cek, nonce); d.setAuthTag(ct.subarray(ct.length - 16)); const pt = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  assert.equal(rs, 4096); assert.equal(pt[pt.length - 1], 2, 'last record delimiter'); return JSON.parse(pt.subarray(0, pt.length - 1).toString());
}
const vk = nodeCrypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }), vjwk = vk.privateKey.export({ format: 'jwk' });
const VPUB = b64u(Buffer.concat([Buffer.from([4]), Buffer.from(vjwk.x, 'base64url'), Buffer.from(vjwk.y, 'base64url')]));
function checkVapid(auth, ep) {
  const m = /^vapid t=([^,]+), k=(.+)$/.exec(auth); assert.ok(m, 'vapid header'); assert.equal(m[2], VPUB);
  const [h, c, sig] = m[1].split('.'); const claims = JSON.parse(Buffer.from(c, 'base64url')); assert.equal(claims.aud, new URL(ep).origin); assert.ok(claims.exp > Date.now() / 1000 && claims.exp < Date.now() / 1000 + 86400); assert.match(claims.sub, /^(mailto:|https:)/);
  assert.ok(nodeCrypto.verify('sha256', Buffer.from(h + '.' + c), { key: vk.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')), 'VAPID signature checks out');
}
await t('family alerts: code, a phone joins, test push decrypts; alert pushes to it (even with no email contact); 410 removes it; limits', async () => {
  const pushes = [], real = globalThis.fetch; let status = 201;
  globalThis.fetch = async (u, o) => { if (String(u).startsWith('https://fcm.googleapis.com/') || String(u).includes('.push.apple.com/')) { pushes.push({ u: String(u), o }); return new Response('', { status }); } return real(u, o); };
  try {
    assert.equal((await call('/api/watch/key')).s, 503, 'no keys set: says so');
    site.env.VAPID_PUBLIC = VPUB; site.env.VAPID_PRIVATE = vjwk.d;
    assert.equal((await call('/api/watch/key')).j.key, VPUB);
    assert.equal((await call('/api/watch/code', { method: 'POST', body: '{}' })).s, 401);
    const tk = await signIn('watch1@example.com', '6.9.1.1'), H = { Authorization: 'Bearer ' + tk };
    const c1 = await call('/api/watch/code', { method: 'POST', headers: H, body: JSON.stringify({ rider: 'Sam <x>' }) }); assert.match(c1.j.code, /^[A-HJ-NP-Z2-9]{6}$/);
    assert.equal((await call('/api/watch/code', { method: 'POST', headers: H, body: JSON.stringify({ rider: 'Sam' }) })).j.code, c1.j.code, 'the same code again');
    const ph = phoneKeys(), sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc123', keys: { p256dh: b64u(ph.e.getPublicKey()), auth: b64u(ph.auth) } };
    assert.equal((await call('/api/watch/join', { method: 'POST', body: JSON.stringify({ code: 'ZZZZZZ', name: 'Mum', sub }) }, '6.9.1.2')).j.error, 'bad_code');
    assert.equal((await call('/api/watch/join', { method: 'POST', body: JSON.stringify({ code: c1.j.code, name: 'Mum', sub: Object.assign({}, sub, { endpoint: 'https://evil.example.com/x' }) }) }, '6.9.1.2')).j.error, 'bad_sub', 'only real push services');
    assert.equal((await call('/api/watch/join', { method: 'POST', body: JSON.stringify({ code: c1.j.code, name: 'Mum', sub: { endpoint: sub.endpoint, keys: { p256dh: 'AAAA', auth: sub.keys.auth } } }) }, '6.9.1.2')).j.error, 'bad_sub', 'bad key');
    const jn = await call('/api/watch/join', { method: 'POST', body: JSON.stringify({ code: c1.j.code.toLowerCase(), name: '<b>Mum</b>', sub }) }, '6.9.1.2'); assert.equal(jn.j.ok, true); assert.equal(jn.j.rider, 'Sam', 'the newest rider name');
    const again = await call('/api/watch/join', { method: 'POST', body: JSON.stringify({ code: c1.j.code, name: 'Mum', sub }) }, '6.9.1.2'); assert.equal(again.j.id, jn.j.id, 'the same phone joins once');
    const W = { id: again.j.id, tok: again.j.tok };
    assert.equal((await call('/api/watch/check', { method: 'POST', body: JSON.stringify(W) })).j.ok, true);
    assert.equal((await call('/api/watch/test', { method: 'POST', body: JSON.stringify({ id: W.id, tok: jn.j.tok }) })).s, 404, 'the old token stopped working');
    const ts = await call('/api/watch/test', { method: 'POST', body: JSON.stringify(W) }); assert.equal(ts.j.ok, true);
    const p0 = pushes.pop(); assert.equal(p0.u, sub.endpoint); assert.equal(p0.o.headers['Content-Encoding'], 'aes128gcm'); checkVapid(p0.o.headers.Authorization, sub.endpoint);
    assert.equal(decrypt(ph, Buffer.from(p0.o.body)).title, 'CrankPulse alerts work');
    const ls = await call('/api/watch/list', { headers: H }); assert.equal(ls.j.list.length, 1); assert.equal(ls.j.list[0].name, 'Mum'); assert.ok(ls.j.list[0].last > 0); assert.equal(ls.j.code, c1.j.code); assert.equal(JSON.stringify(ls.j).includes('fcm.googleapis'), false, 'the rider never sees the push address');
    const lv = (await call('/api/live', { method: 'POST', headers: H, body: JSON.stringify({ name: 'Sam', pub: 1 }) })).j;
    const al = await call('/api/alert', { method: 'POST', headers: H, body: JSON.stringify({ kind: 'crash', rider: 'Sam', lat: 49.8951, lon: -97.1384, live: lv.id, contacts: [] }) });
    assert.equal(al.j.ok, true, 'push only, no email contact'); assert.equal(al.j.pushed, 1); assert.equal(al.j.sent, 0);
    const m = decrypt(ph, Buffer.from(pushes.pop().o.body)); assert.equal(m.title, 'Sam may have crashed'); assert.match(m.url, new RegExp('/l/' + lv.id + '$')); assert.equal(m.kind, 'crash');
    const ok = await call('/api/alert', { method: 'POST', headers: H, body: JSON.stringify({ kind: 'ok', rider: 'Sam', lat: 49.8951, lon: -97.1384, contacts: [] }) }); assert.equal(decrypt(ph, Buffer.from(pushes.pop().o.body)).title, 'Sam is OK'); assert.equal(ok.j.pushed, 1);
    const ph2 = phoneKeys(), sub2 = { endpoint: 'https://web.push.apple.com/QWxpY2U', keys: { p256dh: b64u(ph2.e.getPublicKey()), auth: b64u(ph2.auth) } };
    const j2 = await call('/api/watch/join', { method: 'POST', body: JSON.stringify({ code: c1.j.code, name: 'Dad', sub: sub2 }) }, '6.9.1.3'); assert.equal(j2.j.ok, true);
    await call('/api/watch/remove', { method: 'POST', headers: H, body: JSON.stringify({ id: j2.j.id }) }); assert.equal((await call('/api/watch/list', { headers: H })).j.list.length, 1, 'the rider removed Dad\'s phone');
    status = 410; const gone = await call('/api/watch/test', { method: 'POST', body: JSON.stringify(W) }); assert.equal(gone.s, 502); assert.equal((await call('/api/watch/list', { headers: H })).j.list.length, 0, 'a phone that turned alerts off is dropped');
    status = 201;
    const other = { Authorization: 'Bearer ' + await signIn('watch2@example.com', '6.9.1.4') }; const c2 = (await call('/api/watch/code', { method: 'POST', headers: other, body: '{}' })).j.code;
    for (let i = 0; i < 10; i++) { const p = phoneKeys(); const r = await call('/api/watch/join', { method: 'POST', body: JSON.stringify({ code: c2, name: 'P' + i, sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/n' + i, keys: { p256dh: b64u(p.e.getPublicKey()), auth: b64u(p.auth) } } }) }, '6.9.2.' + i); assert.equal(r.j.ok, true); }
    const p11 = phoneKeys(); assert.equal((await call('/api/watch/join', { method: 'POST', body: JSON.stringify({ code: c2, name: 'P11', sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/n11', keys: { p256dh: b64u(p11.e.getPublicKey()), auth: b64u(p11.auth) } } }) }, '6.9.3.1')).j.error, 'full', '10 phones per rider');
    let last; for (let i = 0; i < 13; i++) last = await call('/api/watch/join', { method: 'POST', body: JSON.stringify({ code: 'AAAAAA' }) }, '6.9.4.4'); assert.equal(last.s, 429, 'guessing codes is slowed down');
    await call('/api/watch/leave', { method: 'POST', body: JSON.stringify(W) });
    const fresh = await call('/api/watch/code', { method: 'POST', headers: H, body: JSON.stringify({ fresh: 1 }) }); assert.notEqual(fresh.j.code, c1.j.code, 'a new code'); assert.equal((await call('/api/watch/join', { method: 'POST', body: JSON.stringify({ code: c1.j.code, name: 'x', sub }) }, '6.9.5.1')).j.error, 'bad_code', 'the old code stopped working');
    assert.equal((await call('/api/health')).j.push, true);
  } finally { globalThis.fetch = real; delete site.env.VAPID_PUBLIC; delete site.env.VAPID_PRIVATE; }
});
await t('test alert email has the tip for VIP / Important so the alert makes a sound', async () => {
  const H = { Authorization: 'Bearer ' + await signIn('tip@example.com', '6.9.6.1') };
  const sent = [], real = globalThis.fetch; site.env.RESEND_API_KEY = 'k'; site.env.MAIL_FROM = 'CrankPulse <x@example.com>';
  globalThis.fetch = async (u, o) => { if (String(u).startsWith('https://api.resend.com')) { sent.push(JSON.parse(o.body)); return new Response('{}', { status: 200 }); } return real(u, o); };
  try {
    await call('/api/alert', { method: 'POST', headers: H, body: JSON.stringify({ kind: 'test', rider: 'Sam', contacts: [{ email: 'mum@example.com' }] }) }); assert.match(sent[0].text, /VIP/); assert.match(sent[0].text, /important/);
    await call('/api/alert', { method: 'POST', headers: H, body: JSON.stringify({ kind: 'crash', rider: 'Sam', contacts: [{ email: 'mum@example.com' }] }) }); assert.doesNotMatch(sent[1].text, /VIP/, 'a real alert stays short');
  } finally { globalThis.fetch = real; delete site.env.RESEND_API_KEY; delete site.env.MAIL_FROM; }
});
await t('road routes: key stays on the server; points, round trip, many points in parts; errors and limits', async () => {
  const H = { Authorization: 'Bearer ' + await signIn('route@example.com', '6.9.7.1') };
  assert.equal((await call('/api/route', { method: 'POST', headers: H, body: JSON.stringify({ pts: [[49.9, -97.1], [49.91, -97.1]] }) })).j.error, 'no_routing');
  site.env.ORS_KEY = 'secret-ors';
  const seen = [], real = globalThis.fetch; let mode = 'ok', loopD = l => l, busyAfter = 0;
  globalThis.fetch = async (u, o) => {
    if (!String(u).startsWith('https://api.heigit.org/openrouteservice/')) return real(u, o);
    const q = JSON.parse(o.body); if (busyAfter && seen.length >= busyAfter) return new Response('{}', { status: 429 }); seen.push({ u: String(u), q, key: o.headers.Authorization });
    if (mode === 'noroad') return new Response(JSON.stringify({ error: { code: 2010, message: 'Could not find routable point' } }), { status: 404 });
    if (mode === 'busy') return new Response('{}', { status: 429 });
    const C = q.coordinates, coords = []; C.forEach((c, i) => { if (i) for (let k = 1; k <= 3; k++) coords.push([C[i - 1][0] + (c[0] - C[i - 1][0]) * k / 3, C[i - 1][1] + (c[1] - C[i - 1][1]) * k / 3, 230 + k]); else coords.push([c[0], c[1], 230]); });
    if (q.options) { coords.push([C[0][0] + 0.01, C[0][1], 231], [C[0][0] + 0.01, C[0][1] + 0.01, 240], [C[0][0], C[0][1], 230]); }
    const segs = (q.options ? [0] : C.slice(1)).map((_, si) => ({ steps: [{ type: 11, name: 'Main St', way_points: [si * 3, si * 3] }, { type: 1, name: 'Oak Ave', way_points: [si * 3 + 1, si * 3 + 1] }, { type: 7, exit_number: 2, name: '-', way_points: [si * 3 + 2, si * 3 + 2] }, { type: 10, name: '-', way_points: [si * 3 + 3, si * 3 + 3] }] }));
    return new Response(JSON.stringify({ features: [{ geometry: { coordinates: coords }, properties: { summary: { distance: q.options && q.options.round_trip ? loopD(q.options.round_trip.length, q.options.round_trip.seed) : 1234.5 }, segments: segs } }] }), { status: 200 });
  };
  try {
    assert.equal((await call('/api/route', { method: 'POST', body: '{}' })).s, 401, 'only for signed-in riders');
    assert.equal((await call('/api/route', { method: 'POST', headers: H, body: JSON.stringify({ pts: [[49.9, -97.1]] }) })).j.error, 'bad_points');
    const r = await call('/api/route', { method: 'POST', headers: H, body: JSON.stringify({ pts: [[49.9, -97.1], [49.91, -97.1], [49.91, -97.09]], profile: 'road' }) });
    assert.equal(r.s, 200); assert.match(seen[0].u, /cycling-road\/geojson$/); assert.equal(seen[0].key, 'secret-ors'); assert.deepEqual(seen[0].q.coordinates[0], [-97.1, 49.9], 'lon, lat for the service');
    assert.equal(JSON.stringify(r.j).includes('secret-ors'), false, 'the key is never sent to the phone');
    assert.deepEqual(r.j.pts[0], [49.9, -97.1, 230], 'lat, lon, height back'); assert.equal(r.j.pts.length, 7); assert.equal(r.j.dist, 1235);
    assert.deepEqual(r.j.cues.map(c => c.type), ['right', 'roundabout', 'right', 'roundabout']); assert.equal(r.j.cues[0].name, 'Oak Ave'); assert.equal(r.j.cues[1].name, 'exit 2');
    assert.deepEqual(r.j.wp, [3], 'the tapped point in the middle');
    const rt = await call('/api/route', { method: 'POST', headers: H, body: JSON.stringify({ pts: [[49.9, -97.1]], round: { m: 25000, seed: 3 }, profile: 'mtb' }) });
    assert.equal(rt.s, 200); const q = seen[seen.length - 1]; assert.match(q.u, /cycling-mountain/); assert.deepEqual(q.q.options.round_trip, { length: 25000, points: 4, seed: 3 });
    /* loops come out about as long as asked, though the road service overshoots (c11) */
    const loop = async (m, seed) => { seen.length = 0; const x = await call('/api/route', { method: 'POST', headers: H, body: JSON.stringify({ pts: [[49.9, -97.1]], round: { m, seed } }) }); return x; };
    loopD = l => l * 1.9; let L = await loop(10000, 7); assert.ok(Math.abs(L.j.dist - 10000) <= 700, 'twice too long is corrected: ' + L.j.dist); assert.equal(seen.length, 2); assert.equal(L.j.seed, 7);
    loopD = (l, sd) => sd === 7 ? 19000 : l * 1.3; L = await loop(10000, 7); assert.ok(Math.abs(L.j.dist - 10000) <= 700, 'a shape that stays too long is swapped: ' + L.j.dist); assert.equal(L.j.seed, 144, 'and says which one it used');
    let k = 0; const ds = [18000, 13000, 16000, 12500, 17000, 15000, 14000, 19000]; loopD = () => ds[k++]; L = await loop(10000, 7); assert.equal(L.j.dist, 12500, 'nothing fits: the closest one'); assert.equal(seen.length, 8, 'never more than 8 asks');
    loopD = () => 14000; busyAfter = 2; L = await loop(10000, 7); assert.equal(L.s, 200, 'busy part way: the best so far'); assert.equal(L.j.dist, 14000); busyAfter = 0; loopD = l => l;
    const many = Array.from({ length: 60 }, (_, i) => [49.9 + i * 0.001, -97.1]); seen.length = 0;
    const mr = await call('/api/route', { method: 'POST', headers: H, body: JSON.stringify({ pts: many }) }); assert.equal(mr.s, 200); assert.equal(seen.length, 2, 'two calls of at most 50 points'); assert.ok(seen.every(x => x.q.coordinates.length <= 50)); assert.equal(mr.j.pts.length, 1 + 59 * 3, 'joined without a repeated point');
    assert.equal((await call('/api/route', { method: 'POST', headers: H, body: JSON.stringify({ pts: Array.from({ length: 61 }, () => [49.9, -97.1]) }) })).j.error, 'bad_points');
    mode = 'noroad'; assert.equal((await call('/api/route', { method: 'POST', headers: H, body: JSON.stringify({ pts: [[0.1, -150], [0.2, -150]] }) })).j.error, 'no_road');
    mode = 'busy'; assert.equal((await call('/api/route', { method: 'POST', headers: H, body: JSON.stringify({ pts: [[49.9, -97.1], [49.91, -97.1]] }) })).j.error, 'routing_busy');
    mode = 'ok'; let last; for (let i = 0; i < 31; i++) last = await call('/api/route', { method: 'POST', headers: H, body: JSON.stringify({ pts: [[49.9, -97.1], [49.91, -97.1]] }) }); assert.equal(last.j.error, 'slow_down', '30 a minute');
    assert.equal((await call('/api/health')).j.routing, true);
  } finally { globalThis.fetch = real; delete site.env.ORS_KEY; }
});
/* ---------- Strava (loader c6) ---------- */
await t('strava: connect, upload a FIT file, status, refresh, duplicate, busy, webhook, disconnect; secret stays on the server', async () => {
  const H = { Authorization: 'Bearer ' + await signIn('strava@example.com', '6.9.8.1') };
  assert.equal((await call('/api/strava/status', { headers: H })).j.on, false);
  assert.equal((await call('/api/strava/start', { method: 'POST', headers: H, body: '{}' })).j.error, 'no_strava');
  site.env.STRAVA_ID = '4242'; site.env.STRAVA_SECRET = 'sv-secret-xyz';
  const seen = [], real = globalThis.fetch; let mode = 'ok', refresh = 'ok', n = 0;
  const form = async o => { const b = o.body; if (b instanceof URLSearchParams) return Object.fromEntries(b); if (b instanceof FormData) { const r = {}; for (const [k, v] of b) r[k] = typeof v === 'string' ? v : Buffer.from(await v.arrayBuffer()); return r; } return Object.fromEntries(new URLSearchParams(String(b))); };
  const J = (o, st) => new Response(JSON.stringify(o), { status: st || 200, headers: { 'Content-Type': 'application/json' } });
  globalThis.fetch = async (u, o = {}) => {
    u = String(u); if (!u.startsWith('https://www.strava.com/')) return real(u, o);
    const f = await form(o), path = new URL(u).pathname; seen.push({ path, f, auth: o.headers && o.headers.Authorization, method: o.method || 'GET' });
    if (path === '/oauth/token' && f.grant_type === 'authorization_code') return f.code === 'good' && f.client_secret === 'sv-secret-xyz' ? J({ access_token: 'A1', refresh_token: 'R1', expires_at: Math.floor(Date.now() / 1000) + 21600, athlete: { id: f.ath ? +f.ath : 777, firstname: 'Jeff', lastname: 'S' } }) : J({ message: 'Bad Request' }, 400);
    if (path === '/oauth/token' && f.grant_type === 'refresh_token') return refresh === 'ok' ? J({ access_token: 'A' + (++n + 1), refresh_token: 'R2', expires_at: Math.floor(Date.now() / 1000) + 21600 }) : J({ message: 'Bad Request' }, 400);
    if (path === '/oauth/deauthorize') return J({ access_token: f.access_token });
    if (path === '/api/v3/push_subscriptions') return J({ id: 9 }, 201);
    if (path === '/api/v3/uploads' && o.method === 'POST') { if (mode === 'busy') return J({ message: 'Rate Limit Exceeded' }, 429); if (mode === 'dup') return J({ id: 56, id_str: '56', status: 'There was an error processing your activity.', error: 'crankpulse-x.fit duplicate of activity 999', activity_id: null }); return J({ id: 55, id_str: '55', status: 'Your activity is still being processed.', error: null, activity_id: null }, 201); }
    if (path === '/api/v3/uploads/55') return J({ id: 55, status: 'Your activity is ready.', error: null, activity_id: 12345 });
    return J({ message: 'Not Found' }, 404);
  };
  try {
    const st0 = await call('/api/strava/status', { headers: H }); assert.equal(st0.j.on, true); assert.equal(st0.j.connected, false);
    const s1 = await call('/api/strava/start', { method: 'POST', headers: H, body: '{}' }); const au = new URL(s1.j.url);
    assert.equal(au.origin + au.pathname, 'https://www.strava.com/oauth/authorize'); assert.equal(au.searchParams.get('client_id'), '4242'); assert.match(au.searchParams.get('scope'), /activity:write/);
    assert.match(au.searchParams.get('redirect_uri'), /\/strava\/done$/); const state = au.searchParams.get('state'); assert.match(state, /^[a-f0-9]{32}$/);
    assert.doesNotMatch(JSON.stringify(s1.j) + JSON.stringify(st0.j), /sv-secret/);
    const page = async q => (await fetch(site.url + '/strava/done?' + q)).text();
    assert.match(await page('state=' + 'a'.repeat(32) + '&code=good&scope=read,activity:write'), /Link expired/);
    const st2 = (await call('/api/strava/start', { method: 'POST', headers: H, body: '{}' })).j.url.match(/state=([a-f0-9]+)/)[1];
    assert.match(await page('state=' + st2 + '&error=access_denied'), /Not connected/);
    assert.match(await page('state=' + st2 + '&code=good&scope=read,activity:write'), /Link expired/, 'a state works once');
    const st3 = (await call('/api/strava/start', { method: 'POST', headers: H, body: '{}' })).j.url.match(/state=([a-f0-9]+)/)[1];
    assert.match(await page('state=' + st3 + '&code=good&scope=read'), /One more tick/);
    const okPage = await page('state=' + state + '&code=good&scope=read,activity:write');
    assert.match(okPage, /Strava is connected/); assert.match(okPage, /\/\?strava=ok/); assert.match(okPage, /Jeff S/); assert.doesNotMatch(okPage, /A1|R1|sv-secret/);
    const tokCall = seen.find(x => x.path === '/oauth/token'); assert.equal(tokCall.f.client_id, '4242'); assert.equal(tokCall.f.code, 'good');
    await new Promise(r => setTimeout(r, 50));
    const sub = seen.find(x => x.path === '/api/v3/push_subscriptions'); assert.ok(sub, 'webhook subscribed'); assert.match(sub.f.callback_url, /\/strava\/hook$/);
    const hk = await call('/strava/hook?hub.mode=subscribe&hub.verify_token=' + sub.f.verify_token + '&hub.challenge=abc123'); assert.equal(hk.j['hub.challenge'], 'abc123');
    assert.equal((await call('/strava/hook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=abc')).s, 403);
    const st4 = await call('/api/strava/status', { headers: H }); assert.equal(st4.j.connected, true); assert.equal(st4.j.name, 'Jeff S'); assert.doesNotMatch(JSON.stringify(st4.j), /A1|R1/);
    /* upload */
    const fit = Buffer.alloc(40); fit[0] = 14; fit.write('.FIT', 8); const F = fit.toString('base64');
    assert.equal((await call('/api/strava/upload', { method: 'POST', headers: H, body: JSON.stringify({ rid: 'r1', name: 'x', fit: Buffer.from('not a fit file at all').toString('base64') }) })).j.error, 'bad_ride');
    assert.equal((await call('/api/strava/upload', { method: 'POST', headers: H, body: JSON.stringify({ rid: '../x', name: 'x', fit: F }) })).j.error, 'bad_ride');
    const u1 = await call('/api/strava/upload', { method: 'POST', headers: H, body: JSON.stringify({ rid: 'r1700000000000', name: 'Morning <b>Road</b> ride', trainer: true, fit: F }) });
    assert.equal(u1.j.state, 'processing');
    const up = seen.filter(x => x.path === '/api/v3/uploads'); assert.equal(up.length, 1); assert.equal(up[0].auth, 'Bearer A1'); assert.equal(up[0].f.data_type, 'fit'); assert.equal(up[0].f.trainer, '1');
    assert.equal(up[0].f.name, 'Morning b Road /b ride', 'no HTML in the title');
    assert.match(up[0].f.external_id, /^crankpulse-[a-z0-9]{8}-r1700000000000$/); assert.ok(Buffer.isBuffer(up[0].f.file) && up[0].f.file.equals(fit), 'the exact FIT bytes reach Strava');
    const c1 = await call('/api/strava/upload?rid=r1700000000000', { headers: H }); assert.equal(c1.j.state, 'done'); assert.equal(c1.j.act, '12345');
    const again = await call('/api/strava/upload', { method: 'POST', headers: H, body: JSON.stringify({ rid: 'r1700000000000', name: 'x', fit: F }) });
    assert.equal(again.j.act, '12345'); assert.equal(seen.filter(x => x.path === '/api/v3/uploads').length, 1, 'the same ride is never uploaded twice');
    assert.equal((await call('/api/strava/upload?rid=nope', { headers: H })).j.state, 'none');
    /* old token: refreshed first */
    await site.DB.prepare('UPDATE strava SET exp = 0').run();
    const u2 = await call('/api/strava/upload', { method: 'POST', headers: H, body: JSON.stringify({ rid: 'r2', name: 'Two', fit: F }) }); assert.equal(u2.j.state, 'processing');
    assert.equal(seen.filter(x => x.path === '/api/v3/uploads').pop().auth, 'Bearer A2'); assert.equal(seen.filter(x => x.f.grant_type === 'refresh_token').length, 1);
    /* duplicate on Strava already: counts as sent */
    mode = 'dup'; const u3 = await call('/api/strava/upload', { method: 'POST', headers: H, body: JSON.stringify({ rid: 'r3', name: 'Three', fit: F }) }); assert.equal(u3.j.state, 'done'); assert.equal(u3.j.act, '999');
    mode = 'busy'; const u4 = await call('/api/strava/upload', { method: 'POST', headers: H, body: JSON.stringify({ rid: 'r4', name: 'Four', fit: F }) }); assert.equal(u4.s, 503); assert.equal(u4.j.error, 'strava_busy');
    mode = 'ok';
    /* webhook: an unsigned "deauthorized" message is checked with Strava first */
    const hookPost = () => fetch(site.url + '/strava/hook', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ object_type: 'athlete', aspect_type: 'update', owner_id: 777, subscription_id: 9, updates: { authorized: 'false' } }) });
    assert.equal((await hookPost()).status, 200); await new Promise(r => setTimeout(r, 50));
    assert.equal((await call('/api/strava/status', { headers: H })).j.connected, true, 'Strava still accepts the token: kept');
    refresh = 'revoked'; await hookPost(); await new Promise(r => setTimeout(r, 50));
    assert.equal((await call('/api/strava/status', { headers: H })).j.connected, false, 'Strava refused the token: forgotten');
    assert.equal((await call('/api/strava/upload', { method: 'POST', headers: H, body: JSON.stringify({ rid: 'r5', name: 'Five', fit: F }) })).j.error, 'strava_reconnect');
    refresh = 'ok';
    /* connect again, then disconnect: Strava is told */
    const st5 = (await call('/api/strava/start', { method: 'POST', headers: H, body: '{}' })).j.url.match(/state=([a-f0-9]+)/)[1];
    assert.match(await page('state=' + st5 + '&code=good&scope=read,activity:write'), /Strava is connected/);
    /* the same Strava athlete connected from another CrankPulse account moves there */
    const H2 = { Authorization: 'Bearer ' + await signIn('strava2@example.com', '6.9.8.2') };
    const st6 = (await call('/api/strava/start', { method: 'POST', headers: H2, body: '{}' })).j.url.match(/state=([a-f0-9]+)/)[1];
    assert.match(await page('state=' + st6 + '&code=good&scope=read,activity:write'), /Strava is connected/);
    assert.equal((await call('/api/strava/status', { headers: H })).j.connected, false); assert.equal((await call('/api/strava/status', { headers: H2 })).j.connected, true);
    const d = await call('/api/strava/disconnect', { method: 'POST', headers: H2, body: '{}' }); assert.equal(d.j.ok, true);
    assert.ok(seen.some(x => x.path === '/oauth/deauthorize')); assert.equal((await call('/api/strava/status', { headers: H2 })).j.connected, false);
    assert.equal((await call('/api/strava/status')).s, 401);
    assert.equal((await call('/api/health')).j.strava, true);
  } finally { globalThis.fetch = real; delete site.env.STRAVA_ID; delete site.env.STRAVA_SECRET; }
});
await t('admin: 10 tries from one address then locked out; another address is fine', async () => {
  const post = async ip => { const fd = new FormData(); fd.append('pw', 'bad'); const r = await fetch(site.url + '/admin', { method: 'POST', body: fd, headers: { 'x-test-ip': ip } }); return r.text(); };
  let last; for (let i = 0; i < 11; i++) last = await post('3.3.3.3'); assert.match(last, /Too many/); assert.equal(await post('3.3.3.4'), 'Wrong password'); });
/* ---------- loader c9: the map code sent as text (no decoding), pictures decoded once, referrer policy ---------- */
/* ---------- loader c10: team routes and planned family rides ---------- */
await t('team routes (c10): send a route to the team, everyone lists and opens it, checks, only yours or owner deletes, outsiders shut out', async () => {
  const A = { Authorization: 'Bearer ' + await signIn('ra@example.com', '6.9.1.1') }, B = { Authorization: 'Bearer ' + await signIn('rb@example.com', '6.9.1.2') }, C = { Authorization: 'Bearer ' + await signIn('rc@example.com', '6.9.1.3') };
  await call('/api/me/profile', { method: 'POST', headers: A, body: JSON.stringify({ name: 'Ann' }) }); await call('/api/me/profile', { method: 'POST', headers: B, body: JSON.stringify({ name: 'Ben' }) });
  const tm = (await call('/api/teams', { method: 'POST', headers: A, body: JSON.stringify({ name: 'Fam' }) })).j.team; await call('/api/teams/join', { method: 'POST', headers: B, body: JSON.stringify({ code: tm.code }) });
  const P = Array.from({ length: 30 }, (_, i) => [49.9, -97.2 + i * 0.001234567, 240 + i]), base = '/api/teams/' + tm.id + '/routes';
  const post = (h, b) => call(base, { method: 'POST', headers: h, body: JSON.stringify(b) });
  assert.equal((await post(B, { name: '', pts: P, dist: 2600 })).j.error, 'no_name');
  assert.equal((await post(B, { name: 'X', pts: [[1, 2]], dist: 2600 })).j.error, 'bad_route');
  assert.equal((await post(B, { name: 'X', pts: [[91, 2], [1, 2]], dist: 2600 })).j.error, 'bad_route');
  assert.equal((await post(B, { name: 'X', pts: Array.from({ length: 4001 }, () => [1, 2]), dist: 2600 })).j.error, 'bad_route');
  assert.equal((await post(C, { name: 'X', pts: P, dist: 2600 })).s, 404, 'not a member');
  const r = (await post(B, { name: 'Park <loop>', pts: P, dist: 2600.4, asc: 30 })).j; assert.equal(r.ok, true); assert.match(r.id, /^r[a-f0-9]{12}$/);
  const l = (await call(base, { headers: A })).j.routes; assert.equal(l.length, 1); assert.equal(l[0].name, 'Park loop'); assert.equal(l[0].byName, 'Ben'); assert.equal(l[0].dist, 2600); assert.equal(l[0].mine, false); assert.equal(l[0].canDelete, true, 'owner may delete'); assert.equal(l[0].pts, undefined, 'the list has no points');
  const one = (await call(base + '/' + r.id, { headers: A })).j.route; assert.equal(one.pts.length, 30); assert.deepEqual(one.pts[1], [49.9, -97.198765, 241]);
  assert.equal((await call(base + '/' + r.id, { headers: C })).s, 404);
  const r2 = (await post(A, { name: 'Ann route', pts: P.map(p => [p[0], p[1]]), dist: 2600 })).j;
  assert.equal((await call(base + '/' + r2.id, { method: 'DELETE', headers: B })).j.error, 'not_yours');
  assert.equal((await call(base + '/' + r.id, { method: 'DELETE', headers: A })).j.ok, true, 'owner deletes a member route');
  assert.equal((await call(base, { headers: B })).j.routes.length, 1);
});
await t('teammates see your bike too (c10): bike type, colour and extras pass; bad values do not', async () => {
  const A = { Authorization: 'Bearer ' + await signIn('la@example.com', '6.9.3.1') }, B = { Authorization: 'Bearer ' + await signIn('lb@example.com', '6.9.3.2') };
  const tm = (await call('/api/teams', { method: 'POST', headers: A, body: JSON.stringify({ name: 'Fam' }) })).j.team; await call('/api/teams/join', { method: 'POST', headers: B, body: JSON.stringify({ code: tm.code }) });
  const look = { body: 'girl', acc: 'crown', bikeType: 'bmx', bikeColor: 12, bikeAcc: 'bell', bikeFun: 'trophy', evil: '<x>' };
  await call('/api/me/settings', { method: 'PUT', headers: A, body: JSON.stringify({ at: Date.now(), me: { look: JSON.stringify(look) } }) });
  const ms = (await call('/api/teams/' + tm.id, { headers: B })).j.members, a = ms.find(m => m.owner).look;
  assert.equal(a.bikeType, 'bmx'); assert.equal(a.bikeColor, 12); assert.equal(a.bikeAcc, 'bell'); assert.equal(a.bikeFun, 'trophy'); assert.equal(a.acc, 'crown'); assert.equal(a.evil, undefined);
  await call('/api/me/settings', { method: 'PUT', headers: A, body: JSON.stringify({ at: Date.now(), me: { look: JSON.stringify({ bikeType: 'BMX<script>', bikeColor: 500 }) } }) });
  const b = (await call('/api/teams/' + tm.id, { headers: B })).j.members.find(m => m.owner).look; assert.ok(!b || (b.bikeType === undefined && b.bikeColor === undefined), 'bad values dropped');
});
await t('planned rides (c10): plan with a team route, everyone sees it, yes/no answers, route deleted keeps the ride, past rides tidy away', async () => {
  const A = { Authorization: 'Bearer ' + await signIn('pa@example.com', '6.9.2.1') }, B = { Authorization: 'Bearer ' + await signIn('pb@example.com', '6.9.2.2') }, C = { Authorization: 'Bearer ' + await signIn('pc@example.com', '6.9.2.3') };
  await call('/api/me/profile', { method: 'POST', headers: A, body: JSON.stringify({ name: 'Ann' }) }); await call('/api/me/profile', { method: 'POST', headers: B, body: JSON.stringify({ name: 'Ben' }) });
  const tm = (await call('/api/teams', { method: 'POST', headers: A, body: JSON.stringify({ name: 'Fam' }) })).j.team; await call('/api/teams/join', { method: 'POST', headers: B, body: JSON.stringify({ code: tm.code }) });
  const base = '/api/teams/' + tm.id + '/rides', P = [[49.9, -97.2], [49.9, -97.19]];
  const rt = (await call('/api/teams/' + tm.id + '/routes', { method: 'POST', headers: A, body: JSON.stringify({ name: 'Loop', pts: P, dist: 720 }) })).j.id;
  const post = (h, b) => call(base, { method: 'POST', headers: h, body: JSON.stringify(b) }), soon = Date.now() + 2 * 86400000;
  assert.equal((await post(A, { title: '', at: soon })).j.error, 'bad_ride');
  assert.equal((await post(A, { title: 'X', at: Date.now() - 7200000 })).j.error, 'bad_ride', 'not in the past');
  assert.equal((await post(A, { title: 'X', at: Date.now() + 200 * 86400000 })).j.error, 'bad_ride', 'not more than 180 days ahead');
  assert.equal((await post(A, { title: 'X', at: soon, route: 'r000000000000' })).j.error, 'bad_route');
  assert.equal((await post(C, { title: 'X', at: soon })).s, 404);
  const g = (await post(A, { title: 'Saturday <ride>', at: soon, route: rt, note: 'Bring snacks' })).j; assert.equal(g.ok, true);
  const later = (await post(B, { title: 'Later', at: soon + 86400000 })).j;
  let l = (await call(base, { headers: B })).j.rides; assert.equal(l.length, 2); assert.equal(l[0].title, 'Saturday ride'); assert.equal(l[0].route.name, 'Loop'); assert.equal(l[0].route.dist, 720); assert.equal(l[0].note, 'Bring snacks');
  assert.deepEqual(l[0].going, ['Ann'], 'the planner is going'); assert.equal(l[0].me, null); assert.equal(l[0].byName, 'Ann'); assert.equal(l[0].canDelete, false);
  assert.equal((await call(base + '/' + g.id, { method: 'POST', headers: B, body: JSON.stringify({ yes: 'y' }) })).j.error, 'bad_answer');
  assert.equal((await call(base + '/' + g.id, { method: 'POST', headers: B, body: JSON.stringify({ yes: false }) })).j.ok, true);
  l = (await call(base, { headers: A })).j.rides; assert.deepEqual(l[0].notGoing, ['Ben']);
  await call(base + '/' + g.id, { method: 'POST', headers: B, body: JSON.stringify({ yes: true }) });
  l = (await call(base, { headers: B })).j.rides; assert.deepEqual(l[0].going.sort(), ['Ann', 'Ben']); assert.equal(l[0].me, true, 'my answer is true or false'); assert.equal(l[0].notGoing.length, 0, 'changing the answer replaces it');
  await call('/api/teams/' + tm.id + '/routes/' + rt, { method: 'DELETE', headers: A });
  l = (await call(base, { headers: B })).j.rides; assert.equal(l[0].route, null, 'the route went, the ride stays');
  assert.equal((await call(base + '/' + g.id, { method: 'DELETE', headers: B })).j.error, 'not_yours');
  assert.equal((await call(base + '/' + later.id, { method: 'DELETE', headers: A })).j.ok, true, 'the team owner may cancel any');
  await site.DB.prepare('UPDATE trides SET at = ?1 WHERE id = ?2').bind(Date.now() - 2 * 86400000, g.id).run();
  assert.equal((await call(base, { headers: A })).j.rides.length, 0, 'a ride over a day ago is tidied away');
  assert.equal((await site.DB.prepare('SELECT COUNT(*) AS n FROM rsvp WHERE ride = ?1').bind(g.id).first()).n, 0, 'with its answers');
});

await t('map files (c9): sent as text with a day of caching; icons still right; other sites see only the site', async () => {
  const a = JSON.parse(fs.readFileSync(path.join(dist, 'app.json'), 'utf8'));
  for (const [p, type, start] of [['/maplibre-gl.mjs', 'text/javascript', '/**\n* MapLibre GL JS'], ['/maplibre-gl-worker.mjs', 'text/javascript', '/**\n* MapLibre GL JS'], ['/maplibre-gl.css', 'text/css', ''], ['/leaflet-maplibre-gl.js', 'application/javascript', ''], ['/leaflet.js', 'application/javascript', ''], ['/map-licenses.txt', 'text/plain', 'Map code used by CrankPulse']]) {
    const r = await fetch(site.url + p + '?v=' + BUILD); const body = await r.text();
    assert.equal(r.status, 200, p); assert.ok(r.headers.get('content-type').startsWith(type), p + ' ' + r.headers.get('content-type'));
    assert.equal(body, a.files[p].text, p + ' is the file as built'); assert.ok(body.startsWith(start), p);
    assert.match(r.headers.get('cache-control'), /max-age=86400/, p);
  }
  assert.ok(!/sourceMappingURL/.test(a.files['/maplibre-gl.mjs'].text), 'no source map links');
  for (let k = 0; k < 2; k++) for (const p of ['/icon-192.png', '/apple-touch-icon.png']) { const b = Buffer.from(await (await fetch(site.url + p)).arrayBuffer()); assert.equal(b.subarray(1, 4).toString(), 'PNG', p); }
  const h = await fetch(site.url + '/api/health'); assert.equal(h.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  const pg = await fetch(site.url + '/'); assert.equal(pg.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.equal((await fetch(site.url + '/nothing-here.js')).status, 404);
});

/* ---------- loader c8: weather, stops, easy routes with what the way is made of, riding-area alerts ---------- */
const fakeCache = () => { const m = new Map(); return { default: { match: async r => (m.has(r.url) ? new Response(m.get(r.url)) : undefined), put: async (r, res) => { m.set(r.url, await res.text()); } }, m }; };
await t('weather (c8): signed in only, rounded place sent, answer shaped and cached; bad place and busy', async () => {
  const H = { Authorization: 'Bearer ' + await signIn('wx@example.com', '6.9.8.1') }, real = globalThis.fetch, seen = [], C = fakeCache(); let mode = 'ok';
  globalThis.caches = C;
  globalThis.fetch = async (u, o) => {
    if (!String(u).startsWith('https://api.open-meteo.com/')) return real(u, o);
    seen.push({ u: String(u), ua: o && o.headers && o.headers['User-Agent'] });
    if (mode === 'busy') return new Response('{}', { status: 502 });
    const t0 = 1797890400; return new Response(JSON.stringify({ current: { time: t0, temperature_2m: 18.4, weather_code: 3, wind_speed_10m: 22.1, wind_direction_10m: 270, wind_gusts_10m: 35 }, hourly: { time: Array.from({ length: 12 }, (_, i) => t0 + i * 3600), temperature_2m: Array(12).fill(18), precipitation_probability: [0, 10, 70, 80, 20, 0, 0, 0, 0, 0, 0, 0], precipitation: [0, 0, 1.2, 2, 0, 0, 0, 0, 0, 0, 0, 0], weather_code: Array(12).fill(61), wind_speed_10m: Array(12).fill(20), wind_direction_10m: Array(12).fill(260) } }), { status: 200 });
  };
  try {
    assert.equal((await call('/api/weather?lat=49.9&lon=-97.1')).s, 401, 'only for signed-in riders');
    assert.equal((await call('/api/weather?lat=abc&lon=-97.1', { headers: H })).j.error, 'bad_place');
    assert.equal((await call('/api/weather?lat=91&lon=-97.1', { headers: H })).j.error, 'bad_place');
    const w = await call('/api/weather?lat=49.89512&lon=-97.13845', { headers: H });
    assert.equal(w.s, 200); assert.match(seen[0].u, /latitude=49\.90&longitude=-97\.14/, 'only a rounded place (about 1 km) is sent'); assert.match(seen[0].ua, /^CrankPulse\//);
    assert.equal(w.j.now.temp, 18.4); assert.equal(w.j.now.dir, 270); assert.equal(w.j.now.gust, 35); assert.equal(w.j.now.t, 1797890400000, 'times in ms');
    assert.equal(w.j.hours.length, 12); assert.equal(w.j.hours[2].pop, 70); assert.equal(w.j.hours[2].rain, 1.2);
    await call('/api/weather?lat=49.8961&lon=-97.1352', { headers: H }); assert.equal(seen.length, 1, 'the same square again comes from the cache');
    mode = 'busy'; const b = await call('/api/weather?lat=40.1&lon=-80.1', { headers: H }); assert.equal(b.s, 503); assert.equal(b.j.error, 'weather_busy');
  } finally { globalThis.fetch = real; delete globalThis.caches; }
});
await t('stops (c8): box checks, Overpass query, kinds and names cleaned, cached', async () => {
  const H = { Authorization: 'Bearer ' + await signIn('stops@example.com', '6.9.8.2') }, real = globalThis.fetch, seen = [], C = fakeCache();
  globalThis.caches = C;
  globalThis.fetch = async (u, o) => {
    if (!String(u).startsWith('https://overpass-api.de/')) return real(u, o);
    seen.push({ q: decodeURIComponent(String(o.body).slice(5)), ua: o.headers['User-Agent'] });
    return new Response(JSON.stringify({ elements: [
      { type: 'node', lat: 49.9, lon: -97.1, tags: { amenity: 'toilets' } },
      { type: 'node', lat: 49.901, lon: -97.101, tags: { amenity: 'drinking_water' } },
      { type: 'way', center: { lat: 49.902, lon: -97.102 }, tags: { leisure: 'playground', name: 'Happy <b>Park</b>' } },
      { type: 'node', lat: 49.903, lon: -97.103, tags: { shop: 'ice_cream', name: 'Scoops' } },
      { type: 'node', lat: 49.904, lon: -97.104, tags: { amenity: 'cafe' } },
      { type: 'node', lat: 49.905, lon: -97.105, tags: { shop: 'bicycle', name: 'Bike Shop' } },
      { type: 'node', lat: 49.906, lon: -97.106, tags: { amenity: 'bicycle_repair_station' } },
      { type: 'node', lat: 49.907, lon: -97.107, tags: { amenity: 'bench' } },
      { type: 'way', tags: { leisure: 'playground' } }] }), { status: 200 });
  };
  try {
    assert.equal((await call('/api/stops?b=49.8,-97.2,49.95,-97')).s, 401);
    assert.equal((await call('/api/stops?b=49.8,-97.2,49.7,-97', { headers: H })).j.error, 'bad_box', 'south above north');
    assert.equal((await call('/api/stops?b=49,-98,50,-97', { headers: H })).j.error, 'too_big');
    const r = await call('/api/stops?b=49.8,-97.2,49.95,-97', { headers: H }); assert.equal(r.s, 200);
    assert.match(seen[0].q, /node\["amenity"="toilets"\]\(49\.800,-97\.200,49\.950,-97\.000\);/); assert.match(seen[0].q, /nwr\["leisure"="playground"\]/); assert.match(seen[0].ua, /^CrankPulse\//);
    assert.deepEqual(r.j.stops.map(x => x.k), ['toilet', 'water', 'play', 'ice', 'cafe', 'shop', 'fix'], 'each kind, and nothing else');
    assert.equal(r.j.stops[2].lat, 49.902, 'a playground area uses its middle'); assert.equal(r.j.stops[2].n.includes('<'), false, 'names are cleaned');
    await call('/api/stops?b=49.8,-97.2,49.95,-97', { headers: H }); assert.equal(seen.length, 1, 'the same box comes from the cache');
  } finally { globalThis.fetch = real; delete globalThis.caches; }
});
await t('easy routes (c8): recommended, flat and no steps asked; surface and way type added up over the parts', async () => {
  const H = { Authorization: 'Bearer ' + await signIn('easy@example.com', '6.9.8.3') }, real = globalThis.fetch, seen = [];
  site.env.ORS_KEY = 'secret-ors';
  globalThis.fetch = async (u, o) => {
    if (!String(u).startsWith('https://api.heigit.org/openrouteservice/')) return real(u, o);
    const q = JSON.parse(o.body); seen.push({ u: String(u), q });
    const C = q.coordinates, coords = C.map((c, i) => [c[0], c[1], 230 + i]); if (C.length === 1) coords.push([C[0][0] + 0.01, C[0][1], 231], [C[0][0], C[0][1], 230]);
    return new Response(JSON.stringify({ features: [{ geometry: { coordinates: coords }, properties: { summary: { distance: C.length === 1 ? q.options.round_trip.length / 0.85 : 1000 }, segments: [{ steps: [] }],
      extras: { surface: { values: [], summary: [{ value: 3, distance: 700, amount: 70 }, { value: 10, distance: 300, amount: 30 }] }, waytypes: { values: [], summary: [{ value: 6, distance: 600, amount: 60 }, { value: 3, distance: 300, amount: 30 }, { value: 1, distance: 100, amount: 10 }] } } } }] }), { status: 200 });
  };
  try {
    const e = await call('/api/route', { method: 'POST', headers: H, body: JSON.stringify({ pts: [[49.9, -97.1], [49.91, -97.1]], profile: 'road', easy: true }) });
    assert.equal(e.s, 200, JSON.stringify(e.j)); const q = seen[0];
    assert.match(q.u, /cycling-regular\/geojson$/, 'an easy route is a normal bike route even for a road bike'); assert.equal(q.q.preference, 'recommended');
    assert.deepEqual(q.q.extra_info, ['surface', 'waytype']); assert.equal(q.q.options.profile_params.weightings.steepness_difficulty, 0); assert.deepEqual(q.q.options.avoid_features, ['steps', 'ferries']);
    assert.deepEqual(e.j.mix, { s: { 3: 700, 10: 300 }, w: { 6: 600, 3: 300, 1: 100 } });
    const n = await call('/api/route', { method: 'POST', headers: H, body: JSON.stringify({ pts: [[49.9, -97.1], [49.91, -97.1]], profile: 'road' }) });
    assert.match(seen[1].u, /cycling-road/); assert.equal(seen[1].q.preference, undefined, 'not easy: as before'); assert.deepEqual(seen[1].q.extra_info, ['surface', 'waytype']); assert.ok(n.j.mix, 'every road route says what it is made of');
    const lp = await call('/api/route', { method: 'POST', headers: H, body: JSON.stringify({ pts: [[49.9, -97.1]], round: { m: 5000, seed: 1 }, easy: true }) });
    assert.equal(lp.s, 200); assert.deepEqual(seen[2].q.options.round_trip, { length: 4250, points: 3, seed: 1 }, 'an easy loop keeps the loop'); assert.equal(seen[2].q.options.profile_params.weightings.steepness_difficulty, 0);
    const many = Array.from({ length: 60 }, (_, i) => [49.9 + i * 0.001, -97.1]);
    const m = await call('/api/route', { method: 'POST', headers: H, body: JSON.stringify({ pts: many, easy: true }) }); assert.equal(m.j.mix.s[3], 1400, 'two parts add up');
  } finally { globalThis.fetch = real; delete site.env.ORS_KEY; }
});
await t('riding area alerts (c8): family phones only, never email; needs a family phone; own limit', async () => {
  const pushes = [], sent = [], real = globalThis.fetch, H = { Authorization: 'Bearer ' + await signIn('area@example.com', '6.9.8.4') };
  site.env.VAPID_PUBLIC = VPUB; site.env.VAPID_PRIVATE = vjwk.d; site.env.RESEND_API_KEY = 'k'; site.env.MAIL_FROM = 'CrankPulse <x@example.com>';
  globalThis.fetch = async (u, o) => { if (String(u).startsWith('https://fcm.googleapis.com/')) { pushes.push(o); return new Response('', { status: 201 }); } if (String(u).startsWith('https://api.resend.com')) { sent.push(o); return new Response('{}', { status: 200 }); } return real(u, o); };
  try {
    assert.equal((await call('/api/alert', { method: 'POST', headers: H, body: JSON.stringify({ kind: 'area', rider: 'Mia', lat: 49.9, lon: -97.1, contacts: [{ email: 'mum@example.com' }] }) })).j.error, 'no_contacts', 'no family phone: nothing (an email contact is not used)');
    assert.equal(sent.length, 0);
    const c = (await call('/api/watch/code', { method: 'POST', headers: H, body: JSON.stringify({ rider: 'Mia' }) })).j.code, ph = phoneKeys();
    assert.equal((await call('/api/watch/join', { method: 'POST', body: JSON.stringify({ code: c, name: 'Dad', sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/area1', keys: { p256dh: b64u(ph.e.getPublicKey()), auth: b64u(ph.auth) } } }) }, '6.9.8.5')).j.ok, true);
    const a = await call('/api/alert', { method: 'POST', headers: H, body: JSON.stringify({ kind: 'area', rider: 'Mia', lat: 49.9, lon: -97.1, contacts: [{ email: 'mum@example.com' }] }) });
    assert.equal(a.j.ok, true); assert.equal(a.j.pushed, 1); assert.equal(a.j.sent, 0); assert.equal(sent.length, 0, 'no email for the riding area');
    const m = decrypt(ph, Buffer.from(pushes.pop().body)); assert.equal(m.title, 'Mia left their riding area'); assert.match(m.url, /maps\.google\.com\/\?q=49\.90000,-97\.10000/); assert.equal(m.kind, 'area'); assert.match(m.tag, /^cp-area-/);
    const b = await call('/api/alert', { method: 'POST', headers: H, body: JSON.stringify({ kind: 'back', rider: 'Mia', lat: 49.9, lon: -97.1 }) }); assert.equal(b.j.ok, true);
    assert.equal(decrypt(ph, Buffer.from(pushes.pop().body)).title, 'Mia is back in their riding area');
    let last; for (let i = 0; i < 8; i++) last = await call('/api/alert', { method: 'POST', headers: H, body: JSON.stringify({ kind: 'area', rider: 'Mia' }) }); assert.equal(last.j.error, 'slow_down', '8 an hour');
    const crash = await call('/api/alert', { method: 'POST', headers: H, body: JSON.stringify({ kind: 'crash', rider: 'Mia', contacts: [{ email: 'mum@example.com' }] }) }); assert.equal(crash.j.ok, true, 'area alerts do not use up the crash alerts');
    assert.equal(sent.length, 1, 'a crash still emails');
  } finally { globalThis.fetch = real; delete site.env.VAPID_PUBLIC; delete site.env.VAPID_PRIVATE; delete site.env.RESEND_API_KEY; delete site.env.MAIL_FROM; }
});
await site.close();
console.log(pass + ' passed' + (process.exitCode ? ', SOME FAILED' : ''));
