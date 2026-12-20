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
await t('health shows build, loader and updater status', async () => { site.env.__x = 1; const h = await call('/api/health'); assert.equal(h.j.ok, true); assert.equal(h.j.build, BUILD); assert.equal(h.j.loader, 'c2'); assert.match(h.j.updater.r, /installed/); });
await t('app, sw, manifest, icons are served; ETag gives 304; no framing', async () => {
  const r = await fetch(site.url + '/'); const html = await r.text(); assert.match(html, new RegExp(BUILD)); assert.equal(r.headers.get('x-frame-options'), 'DENY');
  const r2 = await fetch(site.url + '/', { headers: { 'If-None-Match': r.headers.get('etag') } }); assert.equal(r2.status, 304);
  assert.match(await (await fetch(site.url + '/sw.js')).text(), new RegExp('crankpulse-' + BUILD));
  assert.equal(JSON.parse(await (await fetch(site.url + '/manifest.webmanifest')).text()).name, 'CrankPulse');
  for (const p of ['/icon-192.png', '/icon-512.png', '/apple-touch-icon.png']) { const b = Buffer.from(await (await fetch(site.url + p)).arrayBuffer()); assert.equal(b.subarray(1, 4).toString(), 'PNG', p); }
});
await t('updater ignores a file for another app', async () => { const up = await load('updater.js'); const DB = makeD1(); const rs = fakeGithub({ 'test/build.txt': 'zz-1\n', 'test/app.json': JSON.stringify({ app: 'strokepulse', build: 'zz-1', html: 'x'.repeat(2000), sw: 's', manifest: 'm', icon_svg: 'i', i192: 'a', i512: 'b', apple: 'c' }) }); try { const w = []; await up.scheduled({}, { TEST_DB: DB }, { waitUntil: p => w.push(p) }); await Promise.all(w); } finally { rs(); } const g = await DB.prepare("SELECT v FROM appmeta WHERE k='ghlast'").first(); assert.match(g.v, /wrong_app/); });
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
await t('logout ends the session', async () => { const h = { Authorization: 'Bearer ' + token }; await call('/api/auth/logout', { method: 'POST', headers: h }); assert.equal((await call('/api/me', { headers: h })).s, 401); });
await t('admin page: wrong password refused; right password with a good file installs; other app refused', async () => {
  const page = await fetch(site.url + '/admin'); assert.equal(page.status, 200); assert.equal(page.headers.get('x-frame-options'), 'DENY');
  const fs = await import('node:fs'); const file = fs.readFileSync(path.join(dist, 'app.json'));
  const post = async (pw, buf) => { const fd = new FormData(); fd.append('pw', pw); fd.append('f', new Blob([buf]), 'app.json'); const r = await fetch(site.url + '/admin', { method: 'POST', body: fd, headers: { 'x-test-ip': '4.4.4.4' } }); return r.text(); };
  assert.equal(await post('nope', file), 'Wrong password'); assert.match(await post('pw', file), new RegExp('Installed ' + BUILD)); assert.match(await post('pw', Buffer.from(JSON.stringify({ app: 'strokepulse', html: 'x', build: 'b' }))), /not a CrankPulse/); });
await t('admin: 10 tries from one address then locked out; another address is fine', async () => {
  const post = async ip => { const fd = new FormData(); fd.append('pw', 'bad'); const r = await fetch(site.url + '/admin', { method: 'POST', body: fd, headers: { 'x-test-ip': ip } }); return r.text(); };
  let last; for (let i = 0; i < 11; i++) last = await post('3.3.3.3'); assert.match(last, /Too many/); assert.equal(await post('3.3.3.4'), 'Wrong password'); });
await site.close();
console.log(pass + ' passed' + (process.exitCode ? ', SOME FAILED' : ''));
