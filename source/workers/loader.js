/* CrankPulse loader Worker. Serves the app from D1 (so app updates never need a Worker deploy),
   email sign-in, cloud backup, health check, manual /admin install (backup path). */

/* ===== Settings (plain constants; Jeff may paste this file in the dashboard) ===== */
const LOADER = 'c12';
const APP_KIND = 'crankpulse';
const CODE_MINUTES = 10;          // sign-in code lifetime
const CODE_TRIES = 5;             // wrong guesses allowed per code
const MAX_DEVICES = 5;            // phones signed in per rider account
const MAX_BACKUP = 1900000;       // bytes of cloud backup per rider
const MAX_RIDE = 1900000;         // bytes of one stored ride
const MAX_RIDES = 5000;           // rides kept per rider account
const MAX_SETTINGS = 200000;      // bytes of synced rider settings
const MAX_TEAMS = 20;             // teams one rider can be in
const MAX_MEMBERS = 50;           // riders in one team
const LIVE_PTS = 4000;            // points kept per live ride (older ones thinned)
const LIVE_DAYS = 3;              // live rides are deleted after this
const MAX_ICE = 5;                // emergency contacts per alert
const MAX_WATCH = 10;             // family phones that get push alerts for one rider account
const WATCH_DAYS = 7;             // an alerts invite code works this long
const ROUTE_MIN = 30, ROUTE_DAY = 300;   // road routes per rider a minute and a day (OpenRouteService free plan: 2,000 a day)
const STRAVA_DAY = 40;            // Strava uploads per rider account a day
const MAX_FIT = 6000000;          // bytes of one FIT file sent to Strava (Strava takes up to 25 MB)
const SALT = 'crankpulse:';
/* Road routes: set ORS_KEY (secret, an OpenRouteService token). Push alerts: VAPID_PUBLIC and VAPID_PRIVATE (secrets,
   base64url P-256 keys) and optionally VAPID_SUBJECT (mailto: or https: address).
   Email: set RESEND_API_KEY (secret) and MAIL_FROM (e.g. "CrankPulse <hello@yourdomain>") for real mail.
   TEST SITE ONLY: DEV_CODES=1 returns the code on screen when no mail is set up. Never set it on the live site. */

let appCache = null, appChecked = 0;
const bytesMemo = new Map();   // pictures decoded once per app version, not on every request
function b64fast(s) { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
function bytesOf(app, k, s) { const key = app.ver + ':' + k; let v = bytesMemo.get(key); if (!v) { if (bytesMemo.size > 40) bytesMemo.clear(); v = b64fast(s); bytesMemo.set(key, v); } return v; }
const enc = s => new TextEncoder().encode(s);
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const sha = async t => hex(await crypto.subtle.digest('SHA-256', enc(SALT + t)));
const rand = n => hex(crypto.getRandomValues(new Uint8Array(n)));
/* strict-origin-when-cross-origin: other sites (the free map tiles) see only which site asks, never the page or a LiveTrack id */
const SEC = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' };
const res = (body, type, extra) => new Response(body, { headers: Object.assign({ 'Content-Type': type, 'Cache-Control': 'no-cache' }, SEC, extra || {}) });
const json = (o, status) => new Response(JSON.stringify(o), { status: status || 200, headers: Object.assign({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, SEC) });
const b64bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const EMAIL_RE = /^[^\s@<>"',;]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/;

async function ensure(db) {
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS appmeta (k TEXT PRIMARY KEY, v TEXT NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS apppart (ver TEXT NOT NULL, i INTEGER NOT NULL, d TEXT NOT NULL, PRIMARY KEY (ver, i))'),
    db.prepare('CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL DEFAULT \'\', created INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS logins (email TEXT PRIMARY KEY, code TEXT NOT NULL, exp INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0)'),
    db.prepare('CREATE TABLE IF NOT EXISTS sessions (th TEXT PRIMARY KEY, uid TEXT NOT NULL, device TEXT NOT NULL DEFAULT \'\', created INTEGER NOT NULL, last INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS backups (uid TEXT PRIMARY KEY, d TEXT NOT NULL, at INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS passkeys (id TEXT PRIMARY KEY, uid TEXT NOT NULL, k TEXT NOT NULL, cnt INTEGER NOT NULL, name TEXT NOT NULL, at INTEGER NOT NULL, last INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS pkch (ch TEXT PRIMARY KEY, kind TEXT NOT NULL, uid TEXT NOT NULL, exp INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS rl (k TEXT PRIMARY KEY, n INTEGER NOT NULL, w INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS rides (uid TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, m TEXT NOT NULL, d TEXT NOT NULL, PRIMARY KEY (uid, id))'),
    db.prepare('CREATE TABLE IF NOT EXISTS usettings (uid TEXT PRIMARY KEY, d TEXT NOT NULL, at INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS teams (id TEXT PRIMARY KEY, name TEXT NOT NULL, code TEXT UNIQUE NOT NULL, owner TEXT NOT NULL, created INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS members (team TEXT NOT NULL, uid TEXT NOT NULL, joined INTEGER NOT NULL, PRIMARY KEY (team, uid))'),
    db.prepare('CREATE TABLE IF NOT EXISTS challenges (id TEXT PRIMARY KEY, team TEXT NOT NULL, name TEXT NOT NULL, metric TEXT NOT NULL, mode TEXT NOT NULL, target REAL, vs TEXT, start INTEGER NOT NULL, fin INTEGER NOT NULL, by TEXT NOT NULL, created INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS segments (id TEXT PRIMARY KEY, team TEXT NOT NULL, name TEXT NOT NULL, by TEXT NOT NULL, pts TEXT NOT NULL, dist REAL NOT NULL, created INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS efforts (seg TEXT NOT NULL, uid TEXT NOT NULL, ride TEXT NOT NULL, t INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (seg, uid, ride))'),
    db.prepare('CREATE TABLE IF NOT EXISTS kudos (owner TEXT NOT NULL, ride TEXT NOT NULL, uid TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (owner, ride, uid))'),
    db.prepare('CREATE TABLE IF NOT EXISTS comments (id TEXT PRIMARY KEY, owner TEXT NOT NULL, ride TEXT NOT NULL, uid TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS live (id TEXT PRIMARY KEY, uid TEXT NOT NULL, name TEXT NOT NULL, c TEXT, team TEXT, pub INTEGER NOT NULL, kh TEXT NOT NULL, started INTEGER NOT NULL, upd INTEGER NOT NULL, ended INTEGER, lat REAL, lon REAL, s TEXT, pts TEXT NOT NULL, gen INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS livemsg (id TEXT PRIMARY KEY, team TEXT NOT NULL, uid TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS watchers (id TEXT PRIMARY KEY, uid TEXT NOT NULL, name TEXT NOT NULL, ep TEXT NOT NULL, k TEXT NOT NULL, a TEXT NOT NULL, th TEXT NOT NULL, at INTEGER NOT NULL, last INTEGER NOT NULL DEFAULT 0)'),
    db.prepare('CREATE TABLE IF NOT EXISTS strava (uid TEXT PRIMARY KEY, aid TEXT NOT NULL, name TEXT NOT NULL, acc TEXT NOT NULL, ref TEXT NOT NULL, exp INTEGER NOT NULL, at INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS stravastate (st TEXT PRIMARY KEY, uid TEXT NOT NULL, exp INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS stravaup (uid TEXT NOT NULL, rid TEXT NOT NULL, upid TEXT, act TEXT, err TEXT, at INTEGER NOT NULL, PRIMARY KEY (uid, rid))'),
    db.prepare('CREATE TABLE IF NOT EXISTS watchcode (uid TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL, rider TEXT NOT NULL, exp INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS places (id TEXT PRIMARY KEY, team TEXT NOT NULL, by TEXT NOT NULL, kind TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, note TEXT NOT NULL, at INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS troutes (id TEXT PRIMARY KEY, team TEXT NOT NULL, by TEXT NOT NULL, name TEXT NOT NULL, pts TEXT NOT NULL, dist REAL NOT NULL, asc REAL NOT NULL, at INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS trides (id TEXT PRIMARY KEY, team TEXT NOT NULL, by TEXT NOT NULL, title TEXT NOT NULL, at INTEGER NOT NULL, route TEXT, note TEXT NOT NULL, created INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS rsvp (ride TEXT NOT NULL, uid TEXT NOT NULL, yes INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (ride, uid))')
  ]);
}
let ensured = false;
async function ready(env) { if (!ensured) { await ensure(env.DB); ensured = true; } }

/* simple fixed-window rate limit: returns true if allowed */
async function allow(env, key, max, windowMs) {
  const now = Date.now();
  const row = await env.DB.prepare('SELECT n, w FROM rl WHERE k = ?1').bind(key).first();
  if (!row || now - row.w > windowMs) { await env.DB.prepare('INSERT OR REPLACE INTO rl (k, n, w) VALUES (?1, 1, ?2)').bind(key, now).run(); return true; }
  if (row.n >= max) return false;
  await env.DB.prepare('UPDATE rl SET n = n + 1 WHERE k = ?1').bind(key).run();
  return true;
}

async function who(request, env) {
  const m = /^Bearer ([a-f0-9]{48})$/.exec(request.headers.get('Authorization') || '');
  if (!m) return null;
  const th = await sha('tok:' + m[1]);
  const r = await env.DB.prepare('SELECT u.id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.uid WHERE s.th = ?1').bind(th).first();
  if (r) env.DB.prepare('UPDATE sessions SET last = ?2 WHERE th = ?1').bind(th, Date.now()).run().catch(() => {});
  return r ? Object.assign({ th }, r) : null;
}

async function sendMail(env, to, code, by, byShort) {
  const subject = by ? 'CrankPulse: ' + byShort + ' wants to add you as a rider' : 'Your CrankPulse code: ' + code;
  const text = by
    ? by + ' wants to add you as a rider on their phone in CrankPulse. Your rides from that phone will be saved to your own CrankPulse account.\n\nIf that is OK, give them this code: ' + code + '\nIt works for ' + CODE_MINUTES + ' minutes. If you do not know them, ignore this email.'
    : 'Your CrankPulse sign-in code is ' + code + '.\nIt works for ' + CODE_MINUTES + ' minutes. If you did not ask for it, ignore this email.';
  return mail(env, to, subject, text);
}
async function mail(env, to, subject, text) {
  const from = env.MAIL_FROM;
  if (env.EMAIL && from) { await env.EMAIL.send({ to, from, subject, text }); return true; }
  if (env.RESEND_API_KEY && from) {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ from, to: [to], subject, text }) });
    if (!r.ok) throw new Error('mail_' + r.status);
    return true;
  }
  return false;
}

/* ===== Passkeys: sign in with Face ID, Touch ID, a fingerprint or Windows Hello =====
   The device keeps the private key. Here: the public key, and a one-time challenge for every sign-in. A passkey only works on this
   exact address (the rp id is the host name), so a new web address needs new passkeys; emailed codes always work. */
const MAX_PASSKEYS = 10, PK_MINUTES = 5;
const pkBytes = s => { if (typeof s !== 'string' || !/^[A-Za-z0-9_-]{1,8000}$/.test(s)) throw new Error('b64'); return b64bytes(s.replace(/-/g, '+').replace(/_/g, '/')); };
const sameBytes = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; };
/* the small part of CBOR that passkeys use; returns [value, next position] */
function cbor(b, o, depth) {
  if (o >= b.length || depth > 6) throw new Error('cbor');
  const major = b[o] >> 5, low = b[o] & 31; let n = low; o++;
  if (low >= 24) { const k = { 24: 1, 25: 2, 26: 4 }[low]; if (!k || o + k > b.length) throw new Error('cbor'); n = 0; for (let i = 0; i < k; i++) n = n * 256 + b[o++]; }
  if (major === 0) return [n, o];
  if (major === 1) return [-1 - n, o];
  if (major === 2 || major === 3) { if (o + n > b.length) throw new Error('cbor'); const v = b.slice(o, o + n); return [major === 2 ? v : new TextDecoder().decode(v), o + n]; }
  if (major === 4) { const a = []; for (let i = 0; i < n; i++) { const r = cbor(b, o, depth + 1); a.push(r[0]); o = r[1]; } return [a, o]; }
  if (major === 5) { const m = new Map(); for (let i = 0; i < n; i++) { const k = cbor(b, o, depth + 1), v = cbor(b, k[1], depth + 1); m.set(k[0], v[0]); o = v[1]; } return [m, o]; }
  if (major === 7 && low < 24) return [null, o];
  throw new Error('cbor');
}
async function pkChallenge(env, kind, uid) {
  const ch = b64u(crypto.getRandomValues(new Uint8Array(32))), now = Date.now();
  await env.DB.prepare('DELETE FROM pkch WHERE exp < ?1').bind(now).run();
  await env.DB.prepare('INSERT INTO pkch (ch, kind, uid, exp) VALUES (?1, ?2, ?3, ?4)').bind(await sha('pk:' + ch), kind, uid, now + PK_MINUTES * 60000).run();
  return ch;
}
/* checks what the browser signed: the right kind, our address, and a challenge we gave out, used once */
async function pkClient(env, url, cdj, type, kind, uid) {
  const c = JSON.parse(new TextDecoder().decode(cdj));
  if (c.type !== type || c.origin !== url.origin || c.crossOrigin === true || typeof c.challenge !== 'string') throw new Error('client');
  const row = await env.DB.prepare('DELETE FROM pkch WHERE ch = ?1 AND kind = ?2 AND uid = ?3 AND exp > ?4 RETURNING ch').bind(await sha('pk:' + c.challenge), kind, uid, Date.now()).first();
  if (!row) throw new Error('challenge');
}
/* the authenticator's part: made for this address, by a person (0x01) who passed the face, finger or passcode check (0x04) */
async function pkAuthData(ad, url) {
  if (ad.length < 37 || !sameBytes(ad.slice(0, 32), new Uint8Array(await crypto.subtle.digest('SHA-256', enc(url.hostname)))) || (ad[32] & 5) !== 5) throw new Error('authdata');
  return { flags: ad[32], count: ((ad[33] << 24) | (ad[34] << 16) | (ad[35] << 8) | ad[36]) >>> 0 };
}
function pkKey(k) {
  if (!(k instanceof Map)) throw new Error('key');
  const by = (v, n) => { if (!(v instanceof Uint8Array) || (n ? v.length !== n : v.length < 256 || v.length > 512)) throw new Error('key'); return b64u(v); };
  if (k.get(1) === 2 && k.get(3) === -7 && k.get(-1) === 1) return { kty: 'EC', crv: 'P-256', x: by(k.get(-2), 32), y: by(k.get(-3), 32) };
  if (k.get(1) === 3 && k.get(3) === -257 && k.get(-2) instanceof Uint8Array && k.get(-2).length <= 4) return { kty: 'RSA', n: by(k.get(-1)), e: b64u(k.get(-2)) };
  throw new Error('key');
}
const pkImport = k => crypto.subtle.importKey('jwk', k, k.kty === 'EC' ? { name: 'ECDSA', namedCurve: 'P-256' } : { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
/* a phone's ECDSA signature is DER (two numbers); the crypto here wants them as 64 plain bytes */
function derToRaw(d) {
  const out = new Uint8Array(64); let o = 2; if (d[0] !== 0x30 || d[1] !== d.length - 2) throw new Error('der');
  for (const at of [32, 64]) { if (d[o] !== 2) throw new Error('der'); const n = d[o + 1]; let v = d.slice(o + 2, o + 2 + n); if (!n || v.length !== n) throw new Error('der'); o += 2 + n; while (v.length > 32 && v[0] === 0) v = v.slice(1); if (v.length > 32) throw new Error('der'); out.set(v, at - v.length); }
  if (o !== d.length) throw new Error('der'); return out;
}
async function pkSignIn(request, env, op, ip) {
  const url = new URL(request.url);
  if (!(await allow(env, 'pk:ip:' + ip, 120, 3600000))) return json({ error: 'slow_down' }, 429);
  if (op === 'pkstart') return json({ ok: true, challenge: await pkChallenge(env, 'get', ''), rpId: url.hostname });
  let b, row, count;
  try {
    b = await request.json(); const cdj = pkBytes(b.cdj), ad = pkBytes(b.ad), sig = pkBytes(b.sig); pkBytes(b.id);
    await pkClient(env, url, cdj, 'webauthn.get', 'get', ''); count = (await pkAuthData(ad, url)).count;
    row = await env.DB.prepare('SELECT p.id, p.k, p.cnt, u.id AS uid, u.email, u.name FROM passkeys p JOIN users u ON u.id = p.uid WHERE p.id = ?1').bind(b.id).first();
    if (!row) return json({ error: 'no_passkey' }, 400);
    if (b.uh && new TextDecoder().decode(pkBytes(b.uh)) !== row.uid) throw new Error('user');
    const k = JSON.parse(row.k), h = new Uint8Array(await crypto.subtle.digest('SHA-256', cdj)), data = new Uint8Array(ad.length + 32); data.set(ad); data.set(h, ad.length);
    const good = await crypto.subtle.verify(k.kty === 'EC' ? { name: 'ECDSA', hash: 'SHA-256' } : 'RSASSA-PKCS1-v1_5', await pkImport(k), k.kty === 'EC' ? derToRaw(sig) : sig, data);
    if (!good || ((count || row.cnt) && count <= row.cnt)) throw new Error('signature');   // a counter that does not grow means a copied key (Apple's stay at 0)
  } catch (e) { return json({ error: 'bad_passkey' }, 400); }
  await env.DB.prepare('UPDATE passkeys SET cnt = ?2, last = ?3 WHERE id = ?1').bind(row.id, count, Date.now()).run();
  return newSession(env, { id: row.uid, email: row.email, name: row.name }, b.device);
}
async function passkeys(request, env, u, op) {
  const url = new URL(request.url), list = async () => (await env.DB.prepare('SELECT id, name, at, last FROM passkeys WHERE uid = ?1 ORDER BY at').bind(u.id).all()).results || [];
  if (op === '' && request.method === 'GET') return json({ list: (await list()).map(p => ({ id: p.id, name: p.name, at: p.at, used: p.last })) });
  if (request.method !== 'POST') return json({ error: 'not_found' }, 404);
  if (!(await allow(env, 'pk:u:' + u.id, 40, 3600000))) return json({ error: 'slow_down' }, 429);
  let b; try { b = await request.json(); } catch (e) { return json({ error: 'bad_request' }, 400); }
  if (op === 'remove') { await env.DB.prepare('DELETE FROM passkeys WHERE id = ?1 AND uid = ?2').bind(String(b.id || ''), u.id).run(); return json({ ok: true }); }
  const have = await list(); if (have.length >= MAX_PASSKEYS && (op === 'start' || op === 'add')) return json({ error: 'too_many' }, 400);
  if (op === 'start') return json({ ok: true, challenge: await pkChallenge(env, 'create', u.id), rpId: url.hostname, uh: b64u(enc(u.id)), email: u.email, have: have.map(p => p.id) });
  if (op === 'add') {
    let id, k, count;
    try {
      const cdj = pkBytes(b.cdj), ao = pkBytes(b.ao); await pkClient(env, url, cdj, 'webauthn.create', 'create', u.id);
      const m = cbor(ao, 0, 0)[0], ad = m instanceof Map && m.get('authData'); if (!(ad instanceof Uint8Array)) throw new Error('attestation');
      const a = await pkAuthData(ad, url); if (!(a.flags & 0x40) || ad.length < 56) throw new Error('no key');
      const n = (ad[53] << 8) | ad[54]; if (!n || n > 1023 || 55 + n >= ad.length) throw new Error('id');
      id = b64u(ad.slice(55, 55 + n)); if (id !== b.id) throw new Error('id'); k = pkKey(cbor(ad, 55 + n, 0)[0]); await pkImport(k); count = a.count;
    } catch (e) { return json({ error: 'bad_passkey' }, 400); }
    const r = await env.DB.prepare('INSERT INTO passkeys (id, uid, k, cnt, name, at, last) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0) ON CONFLICT(id) DO NOTHING RETURNING id').bind(id, u.id, JSON.stringify(k), count, String(b.name || '').replace(/[\u0000-\u001f<>]/g, '').slice(0, 40) || 'Device', Date.now()).first();
    return r ? json({ ok: true }) : json({ error: 'bad_passkey' }, 400);
  }
  return json({ error: 'not_found' }, 404);
}
/* signs a phone in; keeps only the newest MAX_DEVICES phones. passkey: does this account have one (the app offers it when not) */
async function newSession(env, u, device) {
  const token = rand(24), now = Date.now();
  await env.DB.prepare('INSERT INTO sessions (th, uid, device, created, last) VALUES (?1, ?2, ?3, ?4, ?4)').bind(await sha('tok:' + token), u.id, String(device || '').slice(0, 80), now).run();
  await env.DB.prepare('DELETE FROM sessions WHERE uid = ?1 AND th NOT IN (SELECT th FROM sessions WHERE uid = ?1 ORDER BY last DESC LIMIT ?2)').bind(u.id, MAX_DEVICES).run();
  const pk = await env.DB.prepare('SELECT id FROM passkeys WHERE uid = ?1 LIMIT 1').bind(u.id).first();
  return json({ ok: true, token, user: { id: u.id, email: u.email, name: u.name }, passkey: !!pk });
}

async function auth(request, env, op) {
  const ip = request.headers.get('CF-Connecting-IP') || 'x';
  if (op === 'start' && request.method === 'POST') {
    let b; try { b = await request.json(); } catch (e) { return json({ error: 'bad_request' }, 400); }
    const email = String(b.email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return json({ error: 'bad_email' }, 400);
    if (!(await allow(env, 'a:ip:' + ip, 20, 3600000)) || !(await allow(env, 'a:em:' + email, 5, 3600000))) return json({ error: 'slow_down' }, 429);
    /* link mode: a signed-in rider adds someone else's account to their phone; the email says who is asking */
    let by = null, byShort = null;
    if (b.link) { const owner = await who(request, env); if (!owner) return json({ error: 'signed_out' }, 401); if (owner.email === email) return json({ error: 'same_account' }, 400); by = (owner.name ? owner.name + ' (' + owner.email + ')' : owner.email); byShort = owner.name || owner.email; }
    const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
    await env.DB.prepare('INSERT OR REPLACE INTO logins (email, code, exp, tries) VALUES (?1, ?2, ?3, 0)').bind(email, await sha('code:' + email + ':' + code), Date.now() + CODE_MINUTES * 60000).run();
    let sent = false;
    try { sent = await sendMail(env, email, code, by, byShort); } catch (e) { return json({ error: 'mail_failed' }, 502); }
    if (sent) return json({ ok: true });
    if (env.DEV_CODES === '1') return json({ ok: true, devCode: code });   // test site only
    return json({ error: 'email_not_set_up' }, 503);
  }
  if (op === 'verify' && request.method === 'POST') {
    let b; try { b = await request.json(); } catch (e) { return json({ error: 'bad_request' }, 400); }
    const email = String(b.email || '').trim().toLowerCase(), code = String(b.code || '').trim();
    if (!EMAIL_RE.test(email) || !/^\d{6}$/.test(code)) return json({ error: 'bad_code' }, 400);
    if (!(await allow(env, 'v:ip:' + ip, 60, 3600000))) return json({ error: 'slow_down' }, 429);
    const row = await env.DB.prepare('SELECT code, exp, tries FROM logins WHERE email = ?1').bind(email).first();
    if (!row || row.exp < Date.now() || row.tries >= CODE_TRIES) return json({ error: 'code_expired' }, 400);
    if (row.code !== await sha('code:' + email + ':' + code)) {
      await env.DB.prepare('UPDATE logins SET tries = tries + 1 WHERE email = ?1').bind(email).run();
      return json({ error: 'wrong_code', triesLeft: Math.max(0, CODE_TRIES - row.tries - 1) }, 400);
    }
    await env.DB.prepare('DELETE FROM logins WHERE email = ?1').bind(email).run();
    let u = await env.DB.prepare('SELECT id, email, name FROM users WHERE email = ?1').bind(email).first();
    if (!u) { u = { id: 'u' + rand(8), email, name: '' }; await env.DB.prepare('INSERT INTO users (id, email, name, created) VALUES (?1, ?2, \'\', ?3)').bind(u.id, email, Date.now()).run(); }
    return newSession(env, u, b.device);
  }
  if ((op === 'pkstart' || op === 'pkfinish') && request.method === 'POST') return pkSignIn(request, env, op, ip);
  if (op === 'logout' && request.method === 'POST') {
    const me = await who(request, env); if (me) await env.DB.prepare('DELETE FROM sessions WHERE th = ?1').bind(me.th).run();
    return json({ ok: true });
  }
  return json({ error: 'not_found' }, 404);
}

async function me(request, env, op) {
  const u = await who(request, env); if (!u) return json({ error: 'signed_out' }, 401);
  if (op === '' && request.method === 'GET') return json({ user: { id: u.id, email: u.email, name: u.name } });
  if (op === 'passkey' || op.startsWith('passkey/')) return passkeys(request, env, u, op.slice(8));
  if (op === 'xp' && request.method === 'GET') { const p = (await profiles(env, [u.id]))[u.id] || { xp: 0, level: 1 }; return json({ xp: p.xp, level: p.level, next: 50 * p.level * (p.level + 1) }); }
  if (op === 'profile' && request.method === 'POST') {
    let b; try { b = await request.json(); } catch (e) { return json({ error: 'bad_request' }, 400); }
    const name = String(b.name || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40);
    await env.DB.prepare('UPDATE users SET name = ?2 WHERE id = ?1').bind(u.id, name).run();
    return json({ ok: true, name });
  }
  if (op === 'backup') {
    if (request.method === 'PUT') {
      const t = await request.text();
      if (t.length > MAX_BACKUP) return json({ error: 'too_big' }, 413);
      try { JSON.parse(t); } catch (e) { return json({ error: 'not_json' }, 400); }
      if (!(await allow(env, 'bk:' + u.id, 60, 3600000))) return json({ error: 'slow_down' }, 429);
      await env.DB.prepare('INSERT OR REPLACE INTO backups (uid, d, at) VALUES (?1, ?2, ?3)').bind(u.id, t, Date.now()).run();
      return json({ ok: true, bytes: t.length, at: Date.now() });
    }
    if (request.method === 'GET') {
      const r = await env.DB.prepare('SELECT d, at FROM backups WHERE uid = ?1').bind(u.id).first();
      if (!r) return json({ empty: true });
      return json({ at: r.at, data: JSON.parse(r.d) });
    }
  }
  /* rides: each ride is stored once per account, so it follows the rider to any phone */
  if (op === 'rides' && request.method === 'GET') {
    const rows = (await env.DB.prepare('SELECT id, at, m FROM rides WHERE uid = ?1 ORDER BY at DESC LIMIT ?2').bind(u.id, MAX_RIDES).all()).results || [];
    return json({ rides: rows.map(r => ({ id: r.id, at: r.at, m: JSON.parse(r.m) })) });
  }
  const rm = /^rides\/([A-Za-z0-9_-]{1,40})$/.exec(op);
  if (rm) {
    const id = rm[1];
    if (request.method === 'GET') {
      const r = await env.DB.prepare('SELECT at, m, d FROM rides WHERE uid = ?1 AND id = ?2').bind(u.id, id).first();
      return r ? json({ id, at: r.at, m: JSON.parse(r.m), d: r.d }) : json({ error: 'not_found' }, 404);
    }
    if (request.method === 'PUT') {
      const t = await request.text();
      if (t.length > MAX_RIDE + 20000) return json({ error: 'too_big' }, 413);
      let b; try { b = JSON.parse(t); } catch (e) { return json({ error: 'not_json' }, 400); }
      if (!b || typeof b.d !== 'string' || !b.m || typeof b.m !== 'object') return json({ error: 'bad_request' }, 400);
      const m = JSON.stringify(b.m); if (m.length > 20000 || b.d.length > MAX_RIDE) return json({ error: 'too_big' }, 413);
      if (!(await allow(env, 'rd:' + u.id, 600, 3600000))) return json({ error: 'slow_down' }, 429);
      const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM rides WHERE uid = ?1').bind(u.id).first();
      if (n && n.n >= MAX_RIDES) { const have = await env.DB.prepare('SELECT 1 FROM rides WHERE uid = ?1 AND id = ?2').bind(u.id, id).first(); if (!have) return json({ error: 'full' }, 507); }
      const at = Number(b.m.startT) || Date.now();
      await env.DB.prepare('INSERT OR REPLACE INTO rides (uid, id, at, m, d) VALUES (?1, ?2, ?3, ?4, ?5)').bind(u.id, id, at, m, b.d).run();
      return json({ ok: true });
    }
    if (request.method === 'DELETE') {
      await env.DB.prepare('DELETE FROM rides WHERE uid = ?1 AND id = ?2').bind(u.id, id).run();
      return json({ ok: true });
    }
  }
  /* the rider's own settings (FTP, weight, goals, trophies seen), newest copy wins */
  if (op === 'settings') {
    if (request.method === 'GET') {
      const r = await env.DB.prepare('SELECT d, at FROM usettings WHERE uid = ?1').bind(u.id).first();
      return json(r ? { at: r.at, data: JSON.parse(r.d) } : { empty: true });
    }
    if (request.method === 'PUT') {
      const t = await request.text();
      if (t.length > MAX_SETTINGS) return json({ error: 'too_big' }, 413);
      let b; try { b = JSON.parse(t); } catch (e) { return json({ error: 'not_json' }, 400); }
      const at = Number(b && b.at) || Date.now();
      if (!(await allow(env, 'us:' + u.id, 300, 3600000))) return json({ error: 'slow_down' }, 429);
      await env.DB.prepare('INSERT OR REPLACE INTO usettings (uid, d, at) VALUES (?1, ?2, ?3)').bind(u.id, t, at).run();
      return json({ ok: true, at });
    }
  }
  return json({ error: 'not_found' }, 404);
}

/* ---------- teams: friends, family or a club, joined by invite code ---------- */
const CODE_ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () => [...crypto.getRandomValues(new Uint8Array(6))].map(b => CODE_ABC[b % CODE_ABC.length]).join('');
const cleanText = (t, n) => String(t || '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const body = async request => { try { return await request.json(); } catch (e) { return null; } };
const isMember = (env, team, uid) => env.DB.prepare('SELECT 1 AS x FROM members WHERE team = ?1 AND uid = ?2').bind(team, uid).first();
const shareTeam = (env, a, b) => env.DB.prepare('SELECT 1 AS x FROM members m1 JOIN members m2 ON m1.team = m2.team WHERE m1.uid = ?1 AND m2.uid = ?2 LIMIT 1').bind(a, b).first();
/* XP, worked out here from the rider's own rides (never claimed by the phone): 10 a ride, 1 a km, 1 per 10 m climbed,
   20 a finished workout, 50 an FTP test. Each level needs 100 XP more than the last. */
const xpOf = r => Math.round(10 * (r.n || 0) + (r.dist || 0) / 1000 + (r.asc || 0) / 10 + 20 * (r.wk || 0) + 50 * (r.ft || 0));
const levelOf = xp => { let l = 1; while (50 * l * (l + 1) <= xp) l++; return l; };
const OWN = "json_extract(m, '$.who') = 'me'";
/* a rider's cartoon avatar, as the app stores it in their settings: only small numbers, short lower-case names and a yes/no
   are passed on to teammates (the app checks every value against its own lists again before drawing it). No photos. */
const LOOK_N = ['skin', 'hairColor', 'eyes', 'topColor', 'accColor', 'pants', 'num', 'bikeColor'], LOOK_S = ['body', 'hairStyle', 'glasses', 'height', 'top', 'bottom', 'acc', 'bikeType', 'bikeAcc', 'bikeFun'];   // the bike too (c10)
function cleanLook(txt) {
  if (!txt || typeof txt !== 'string' || txt.length > 800) return null;
  let l; try { l = JSON.parse(txt); } catch (e) { return null; }
  if (!l || typeof l !== 'object' || Array.isArray(l)) return null;
  const o = {};
  LOOK_N.forEach(k => { const v = l[k]; if (Number.isInteger(v) && v >= 0 && v <= 99) o[k] = v; });
  LOOK_S.forEach(k => { const v = l[k]; if (typeof v === 'string' && /^[a-z]{1,12}$/.test(v)) o[k] = v; });
  if (l.freckles === true) o.freckles = true;
  return Object.keys(o).length ? o : null;
}
async function profiles(env, uids) {
  if (!uids.length) return {};
  const q = uids.map((_, i) => '?' + (i + 1)).join(',');
  const us = (await env.DB.prepare('SELECT id, name FROM users WHERE id IN (' + q + ')').bind(...uids).all()).results || [];
  const cs = (await env.DB.prepare("SELECT uid, json_extract(d, '$.me.c') AS c, json_extract(d, '$.me.look') AS look FROM usettings WHERE uid IN (" + q + ')').bind(...uids).all()).results || [];
  const xs = (await env.DB.prepare("SELECT uid, COUNT(*) AS n, SUM(json_extract(m, '$.dist')) AS dist, SUM(json_extract(m, '$.asc')) AS asc, SUM(json_extract(m, '$.workout') IS NOT NULL AND json_extract(m, '$.workoutPart') IS NULL) AS wk, SUM(json_extract(m, '$.workoutTest') IS NOT NULL AND json_extract(m, '$.workoutPart') IS NULL) AS ft FROM rides WHERE uid IN (" + q + ') AND ' + OWN + ' GROUP BY uid').bind(...uids).all()).results || [];
  const out = {};
  us.forEach(u => { out[u.id] = { uid: u.id, name: u.name || 'Rider', c: null, xp: 0, level: 1 }; });
  cs.forEach(c => { if (!out[c.uid]) return; if (/^#[0-9a-fA-F]{6}$/.test(c.c || '')) out[c.uid].c = c.c; const lk = cleanLook(c.look); if (lk) out[c.uid].look = lk; });
  xs.forEach(x => { if (out[x.uid]) { out[x.uid].xp = xpOf(x); out[x.uid].level = levelOf(out[x.uid].xp); } });
  return out;
}
const membersOf = async (env, team) => ((await env.DB.prepare('SELECT uid, joined FROM members WHERE team = ?1 ORDER BY joined').bind(team).all()).results || []);
/* each member's totals between two times, from their own rides */
async function totals(env, team, from, to) {
  const rows = (await env.DB.prepare('SELECT r.uid, r.at, r.m FROM rides r JOIN members mb ON mb.uid = r.uid WHERE mb.team = ?1 AND r.at >= ?2 AND r.at < ?3 AND ' + OWN.replace('m,', 'r.m,')).bind(team, from, to).all()).results || [];
  const t = {};
  rows.forEach(r => { const m = JSON.parse(r.m), x = t[r.uid] || (t[r.uid] = { dist: 0, asc: 0, time: 0, rides: 0, long: 0 }); x.dist += m.dist || 0; x.asc += m.asc || 0; x.time += m.timer || 0; x.rides++; x.long = Math.max(x.long, m.dist || 0); });
  return t;
}
/* days in a row with a ride, ending today or yesterday, in the asker's time zone (minutes from getTimezoneOffset) */
async function streaks(env, team, tz, now) {
  const rows = (await env.DB.prepare('SELECT r.uid, r.at FROM rides r JOIN members mb ON mb.uid = r.uid WHERE mb.team = ?1 AND r.at >= ?2 AND ' + OWN.replace('m,', 'r.m,')).bind(team, now - 400 * 86400000).all()).results || [];
  const day = t => Math.floor((t - tz * 60000) / 86400000), today = day(now), by = {};
  rows.forEach(r => { (by[r.uid] = by[r.uid] || new Set()).add(day(r.at)); });
  const out = {};
  for (const u of Object.keys(by)) { const s = by[u]; let d = s.has(today) ? today : today - 1, n = 0; while (s.has(d)) { n++; d--; } out[u] = n; }
  return out;
}
const METRICS = { dist: 'dist', asc: 'asc', time: 'time', rides: 'rides' };
async function teams(request, env, rest) {
  const u = await who(request, env); if (!u) return json({ error: 'signed_out' }, 401);
  const M = request.method, now = Date.now();
  if (rest === '' && M === 'GET') {
    const rows = (await env.DB.prepare('SELECT t.id, t.name, t.code, t.owner, (SELECT COUNT(*) FROM members x WHERE x.team = t.id) AS n FROM teams t JOIN members m ON m.team = t.id WHERE m.uid = ?1 ORDER BY m.joined').bind(u.id).all()).results || [];
    return json({ teams: rows.map(t => ({ id: t.id, name: t.name, code: t.code, owner: t.owner === u.id, n: t.n })), me: u.id });
  }
  if (rest === '' && M === 'POST') {
    const b = await body(request); const name = cleanText(b && b.name, 40); if (!name) return json({ error: 'no_name' }, 400);
    const mine = await env.DB.prepare('SELECT COUNT(*) AS n FROM members WHERE uid = ?1').bind(u.id).first(); if (mine.n >= MAX_TEAMS) return json({ error: 'too_many_teams' }, 400);
    if (!(await allow(env, 'tm:' + u.id, 20, 86400000))) return json({ error: 'slow_down' }, 429);
    const id = 't' + rand(6); let code = newCode(); while (await env.DB.prepare('SELECT 1 AS x FROM teams WHERE code = ?1').bind(code).first()) code = newCode();
    await env.DB.batch([env.DB.prepare('INSERT INTO teams (id, name, code, owner, created) VALUES (?1, ?2, ?3, ?4, ?5)').bind(id, name, code, u.id, now), env.DB.prepare('INSERT INTO members (team, uid, joined) VALUES (?1, ?2, ?3)').bind(id, u.id, now)]);
    return json({ ok: true, team: { id, name, code, owner: true, n: 1 } });
  }
  if (rest === 'join' && M === 'POST') {
    const b = await body(request); const code = String(b && b.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!(await allow(env, 'jn:' + u.id, 20, 3600000))) return json({ error: 'slow_down' }, 429);
    const t = await env.DB.prepare('SELECT id, name, code, owner FROM teams WHERE code = ?1').bind(code).first(); if (!t) return json({ error: 'bad_code' }, 404);
    if (await isMember(env, t.id, u.id)) return json({ ok: true, already: true, team: { id: t.id, name: t.name } });
    const mine = await env.DB.prepare('SELECT COUNT(*) AS n FROM members WHERE uid = ?1').bind(u.id).first(); if (mine.n >= MAX_TEAMS) return json({ error: 'too_many_teams' }, 400);
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM members WHERE team = ?1').bind(t.id).first(); if (n.n >= MAX_MEMBERS) return json({ error: 'team_full' }, 400);
    await env.DB.prepare('INSERT INTO members (team, uid, joined) VALUES (?1, ?2, ?3)').bind(t.id, u.id, now).run();
    return json({ ok: true, team: { id: t.id, name: t.name } });
  }
  /* kudos and comments on a teammate's ride */
  if (rest === 'kudos' && M === 'POST') {
    const b = await body(request) || {}; const owner = String(b.owner || ''), ride = String(b.ride || '');
    if (!(await shareTeam(env, u.id, owner)) || !(await env.DB.prepare('SELECT 1 AS x FROM rides WHERE uid = ?1 AND id = ?2').bind(owner, ride).first())) return json({ error: 'not_found' }, 404);
    const had = await env.DB.prepare('SELECT 1 AS x FROM kudos WHERE owner = ?1 AND ride = ?2 AND uid = ?3').bind(owner, ride, u.id).first();
    if (had) await env.DB.prepare('DELETE FROM kudos WHERE owner = ?1 AND ride = ?2 AND uid = ?3').bind(owner, ride, u.id).run();
    else await env.DB.prepare('INSERT INTO kudos (owner, ride, uid, at) VALUES (?1, ?2, ?3, ?4)').bind(owner, ride, u.id, now).run();
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM kudos WHERE owner = ?1 AND ride = ?2').bind(owner, ride).first();
    return json({ ok: true, mine: !had, n: n.n });
  }
  if (rest === 'comments' && M === 'POST') {
    const b = await body(request) || {}; const owner = String(b.owner || ''), ride = String(b.ride || ''), text = cleanText(b.text, 280);
    if (!text) return json({ error: 'empty' }, 400);
    if (!(await shareTeam(env, u.id, owner)) || !(await env.DB.prepare('SELECT 1 AS x FROM rides WHERE uid = ?1 AND id = ?2').bind(owner, ride).first())) return json({ error: 'not_found' }, 404);
    if (!(await allow(env, 'cm:' + u.id, 100, 3600000))) return json({ error: 'slow_down' }, 429);
    const id = 'c' + rand(6); await env.DB.prepare('INSERT INTO comments (id, owner, ride, uid, text, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)').bind(id, owner, ride, u.id, text, now).run();
    return json({ ok: true, comment: { id, uid: u.id, text, at: now } });
  }
  const cm = /^comments\/(c[a-f0-9]{12})$/.exec(rest);
  if (cm && M === 'DELETE') { const c = await env.DB.prepare('SELECT owner, uid FROM comments WHERE id = ?1').bind(cm[1]).first(); if (!c || (c.uid !== u.id && c.owner !== u.id)) return json({ error: 'not_found' }, 404); await env.DB.prepare('DELETE FROM comments WHERE id = ?1').bind(cm[1]).run(); return json({ ok: true }); }
  /* efforts on a segment, matched on the rider's own phone from their own ride */
  const em = /^segments\/(s[a-f0-9]{12})\/efforts$/.exec(rest);
  if (em && M === 'POST') {
    const sg = await env.DB.prepare('SELECT id, team, dist FROM segments WHERE id = ?1').bind(em[1]).first(); if (!sg || !(await isMember(env, sg.team, u.id))) return json({ error: 'not_found' }, 404);
    const b = await body(request) || {}; const list = Array.isArray(b.efforts) ? b.efforts.slice(0, 200) : [];
    let n = 0;
    for (const e of list) {
      const t = Math.round(Number(e.t)), ride = String(e.ride || '');
      if (!(t >= sg.dist / 30 * 1000 && t <= 12 * 3600000)) continue;          // faster than 108 km/h or longer than 12 h: not a real effort
      const r = await env.DB.prepare('SELECT at FROM rides WHERE uid = ?1 AND id = ?2 AND ' + OWN).bind(u.id, ride).first(); if (!r) continue;
      await env.DB.prepare('INSERT OR REPLACE INTO efforts (seg, uid, ride, t, at) VALUES (?1, ?2, ?3, ?4, ?5)').bind(sg.id, u.id, ride, t, r.at).run(); n++;
    }
    return json({ ok: true, saved: n });
  }
  const sm = /^segments\/(s[a-f0-9]{12})$/.exec(rest);
  if (sm) {
    const sg = await env.DB.prepare('SELECT * FROM segments WHERE id = ?1').bind(sm[1]).first(); if (!sg || !(await isMember(env, sg.team, u.id))) return json({ error: 'not_found' }, 404);
    if (M === 'GET') {
      const best = (await env.DB.prepare('SELECT e.uid, MIN(e.t) AS t, COUNT(*) AS n FROM efforts e JOIN members m ON m.uid = e.uid AND m.team = ?2 WHERE e.seg = ?1 GROUP BY e.uid ORDER BY t').bind(sg.id, sg.team).all()).results || [];
      const pr = await profiles(env, best.map(x => x.uid));
      return json({ segment: { id: sg.id, team: sg.team, name: sg.name, by: sg.by, dist: sg.dist, pts: JSON.parse(sg.pts), created: sg.created }, board: best.map(x => ({ uid: x.uid, name: (pr[x.uid] || {}).name || 'Rider', c: (pr[x.uid] || {}).c, look: (pr[x.uid] || {}).look, t: x.t, n: x.n })) });
    }
    if (M === 'DELETE') {
      const t = await env.DB.prepare('SELECT owner FROM teams WHERE id = ?1').bind(sg.team).first();
      if (sg.by !== u.id && (!t || t.owner !== u.id)) return json({ error: 'not_yours' }, 403);
      await env.DB.batch([env.DB.prepare('DELETE FROM segments WHERE id = ?1').bind(sg.id), env.DB.prepare('DELETE FROM efforts WHERE seg = ?1').bind(sg.id)]);
      return json({ ok: true });
    }
  }
  const tm = /^(t[a-f0-9]{12})(?:\/([a-z]+)(?:\/([a-z0-9]+))?)?$/.exec(rest);
  if (!tm) return json({ error: 'not_found' }, 404);
  const tid = tm[1], sub = tm[2] || '', arg = tm[3] || '';
  const team = await env.DB.prepare('SELECT id, name, code, owner, created FROM teams WHERE id = ?1').bind(tid).first();
  if (!team || !(await isMember(env, tid, u.id))) return json({ error: 'not_found' }, 404);
  const owner = team.owner === u.id, url = new URL(request.url), num = (k, d) => { const v = Number(url.searchParams.get(k)); return isFinite(v) && url.searchParams.has(k) ? v : d; };
  if (sub === '' && M === 'GET') {
    const ms = await membersOf(env, tid), pr = await profiles(env, ms.map(m => m.uid));
    return json({ team: { id: team.id, name: team.name, code: team.code, owner, ownerUid: team.owner }, me: u.id, members: ms.map(m => Object.assign({ joined: m.joined, owner: m.uid === team.owner }, pr[m.uid] || { uid: m.uid, name: 'Rider', xp: 0, level: 1 })) });
  }
  if (sub === 'rename' && M === 'POST') { if (!owner) return json({ error: 'not_owner' }, 403); const b = await body(request); const name = cleanText(b && b.name, 40); if (!name) return json({ error: 'no_name' }, 400); await env.DB.prepare('UPDATE teams SET name = ?2 WHERE id = ?1').bind(tid, name).run(); return json({ ok: true, name }); }
  if (sub === 'code' && M === 'POST') { if (!owner) return json({ error: 'not_owner' }, 403); let code = newCode(); while (await env.DB.prepare('SELECT 1 AS x FROM teams WHERE code = ?1').bind(code).first()) code = newCode(); await env.DB.prepare('UPDATE teams SET code = ?2 WHERE id = ?1').bind(tid, code).run(); return json({ ok: true, code }); }
  if (sub === 'remove' && M === 'POST') {
    const b = await body(request) || {}; const who2 = String(b.uid || '');
    if (!owner || who2 === u.id) return json({ error: 'not_owner' }, 403);
    await env.DB.prepare('DELETE FROM members WHERE team = ?1 AND uid = ?2').bind(tid, who2).run(); return json({ ok: true });
  }
  if (sub === 'leave' && M === 'POST') {
    await env.DB.prepare('DELETE FROM members WHERE team = ?1 AND uid = ?2').bind(tid, u.id).run();
    const left = await membersOf(env, tid);
    if (!left.length) await env.DB.batch(['DELETE FROM teams WHERE id = ?1', 'DELETE FROM challenges WHERE team = ?1', 'DELETE FROM places WHERE team = ?1', 'DELETE FROM livemsg WHERE team = ?1', 'DELETE FROM efforts WHERE seg IN (SELECT id FROM segments WHERE team = ?1)', 'DELETE FROM segments WHERE team = ?1', 'DELETE FROM troutes WHERE team = ?1', 'DELETE FROM rsvp WHERE ride IN (SELECT id FROM trides WHERE team = ?1)', 'DELETE FROM trides WHERE team = ?1'].map(q => env.DB.prepare(q).bind(tid)));
    else if (owner) await env.DB.prepare('UPDATE teams SET owner = ?2 WHERE id = ?1').bind(tid, left[0].uid).run();   // the longest member takes over
    return json({ ok: true });
  }
  /* leaderboard: from and to come from the phone (start of its week or month, in local time) */
  if (sub === 'board' && M === 'GET') {
    const from = num('from', now - 7 * 86400000), to = num('to', now + 86400000), tz = Math.max(-900, Math.min(900, num('tz', 0)));
    const ms = await membersOf(env, tid), pr = await profiles(env, ms.map(m => m.uid)), t = await totals(env, tid, from, to), sk = await streaks(env, tid, tz, now);
    return json({ from, to, rows: ms.map(m => Object.assign({ uid: m.uid, name: (pr[m.uid] || {}).name || 'Rider', c: (pr[m.uid] || {}).c, look: (pr[m.uid] || {}).look, level: (pr[m.uid] || {}).level || 1, streak: sk[m.uid] || 0 }, t[m.uid] || { dist: 0, asc: 0, time: 0, rides: 0, long: 0 })) });
  }
  /* the activity feed: teammates' own rides (summaries only, never the GPS track), kudos and comments */
  if (sub === 'feed' && M === 'GET') {
    const before = num('before', now + 86400000);
    const rows = (await env.DB.prepare('SELECT r.uid, r.id, r.at, r.m FROM rides r JOIN members mb ON mb.uid = r.uid WHERE mb.team = ?1 AND r.at < ?2 AND ' + OWN.replace('m,', 'r.m,') + ' ORDER BY r.at DESC LIMIT 20').bind(tid, before).all()).results || [];
    const pr = await profiles(env, [...new Set(rows.map(r => r.uid))]), items = [];
    for (const r of rows) {
      const m = JSON.parse(r.m);
      const k = (await env.DB.prepare('SELECT uid FROM kudos WHERE owner = ?1 AND ride = ?2').bind(r.uid, r.id).all()).results || [];
      const c = (await env.DB.prepare('SELECT id, uid, text, at FROM comments WHERE owner = ?1 AND ride = ?2 ORDER BY at').bind(r.uid, r.id).all()).results || [];
      items.push({ owner: r.uid, id: r.id, at: r.at, name: (pr[r.uid] || {}).name || 'Rider', c: (pr[r.uid] || {}).c, look: (pr[r.uid] || {}).look, ride: { name: cleanText(m.name, 60), profile: m.profile, dist: m.dist || 0, timer: m.timer || 0, asc: m.asc || 0, avgSpd: m.avgSpd || 0, indoor: !!m.indoor, workout: m.workout ? cleanText(m.workout, 40) : null }, kudos: k.length, mine: k.some(x => x.uid === u.id), comments: c });
    }
    const cu = [...new Set(items.flatMap(i => i.comments.map(c => c.uid)))].filter(x => !pr[x]), pc = Object.assign({}, pr, await profiles(env, cu));
    items.forEach(i => i.comments.forEach(c => { c.name = (pc[c.uid] || {}).name || 'Rider'; c.c = (pc[c.uid] || {}).c || null; c.look = (pc[c.uid] || {}).look || null; c.mine = c.uid === u.id; c.canDelete = c.uid === u.id || i.owner === u.id; }));
    return json({ items, more: rows.length === 20 });
  }
  /* challenges: a team total to reach together, most wins, or two riders head to head */
  if (sub === 'challenges' && M === 'GET') {
    const list = (await env.DB.prepare('SELECT * FROM challenges WHERE team = ?1 AND fin > ?2 ORDER BY fin').bind(tid, now - 14 * 86400000).all()).results || [];
    const ms = await membersOf(env, tid), pr = await profiles(env, ms.map(m => m.uid).concat(list.map(c => c.vs).filter(Boolean)));
    const out = [];
    for (const c of list) {
      const t = await totals(env, tid, c.start, c.fin), who3 = c.mode === 'h2h' ? [c.by, c.vs] : ms.map(m => m.uid);
      const rows = who3.map(id => ({ uid: id, name: (pr[id] || {}).name || 'Rider', c: (pr[id] || {}).c, look: (pr[id] || {}).look, v: (t[id] || { dist: 0, asc: 0, time: 0, rides: 0 })[METRICS[c.metric]] })).sort((a, b) => b.v - a.v);
      out.push({ id: c.id, name: c.name, metric: c.metric, mode: c.mode, target: c.target, start: c.start, fin: c.fin, by: c.by, vs: c.vs, done: c.fin <= now, total: rows.reduce((a, r) => a + r.v, 0), rows, canDelete: c.by === u.id || owner });
    }
    return json({ challenges: out });
  }
  if (sub === 'challenges' && M === 'POST') {
    const b = await body(request) || {}; const name = cleanText(b.name, 50), metric = String(b.metric), mode = String(b.mode), start = Number(b.start), fin = Number(b.fin);
    if (!name || !METRICS[metric] || ['team', 'race', 'h2h'].indexOf(mode) < 0 || !(fin > start) || fin - start > 400 * 86400000 || fin < now) return json({ error: 'bad_challenge' }, 400);
    const target = mode === 'team' ? Number(b.target) : null; if (mode === 'team' && !(target > 0 && target < 1e9)) return json({ error: 'bad_target' }, 400);
    const vs = mode === 'h2h' ? String(b.vs || '') : null; if (mode === 'h2h' && (vs === u.id || !(await isMember(env, tid, vs)))) return json({ error: 'bad_rival' }, 400);
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM challenges WHERE team = ?1 AND fin > ?2').bind(tid, now).first(); if (n.n >= 20) return json({ error: 'too_many' }, 400);
    const id = 'h' + rand(6); await env.DB.prepare('INSERT INTO challenges (id, team, name, metric, mode, target, vs, start, fin, by, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)').bind(id, tid, name, metric, mode, target, vs, start, fin, u.id, now).run();
    return json({ ok: true, id });
  }
  if (sub === 'challenges' && /^h[a-f0-9]{12}$/.test(arg) && M === 'DELETE') {
    const c = await env.DB.prepare('SELECT by FROM challenges WHERE id = ?1 AND team = ?2').bind(arg, tid).first(); if (!c) return json({ error: 'not_found' }, 404);
    if (c.by !== u.id && !owner) return json({ error: 'not_yours' }, 403);
    await env.DB.prepare('DELETE FROM challenges WHERE id = ?1').bind(arg).run(); return json({ ok: true });
  }
  /* group ride: teammates riding now (position in the last 15 minutes) and quick messages from the last hour */
  if (sub === 'live' && M === 'GET') {
    const rows = (await env.DB.prepare('SELECT id, uid, name, c, upd, lat, lon, s FROM live WHERE team = ?1 AND ended IS NULL AND upd > ?2 AND lat IS NOT NULL ORDER BY started').bind(tid, now - 15 * 60000).all()).results || [];
    const since = num('since', now - 3600000), msgs = (await env.DB.prepare('SELECT id, uid, name, text, at FROM livemsg WHERE team = ?1 AND at > ?2 ORDER BY at').bind(tid, Math.max(since, now - 3600000)).all()).results || [];
    const lpr = await profiles(env, [...new Set(rows.map(r => r.uid))]);
    return json({ now, riders: rows.map(r => ({ live: r.id, uid: r.uid, name: r.name, c: r.c, look: (lpr[r.uid] || {}).look || null, upd: r.upd, lat: r.lat, lon: r.lon, s: r.s ? JSON.parse(r.s) : null, me: r.uid === u.id })), msgs: msgs.map(x => Object.assign(x, { me: x.uid === u.id })) });
  }
  if (sub === 'msg' && M === 'POST') {
    const b = await body(request) || {}; const id = String(b.id || ''), text = cleanText(b.text, 60), nm = cleanText(b.name, 40) || u.name || 'Rider';
    if (!/^m[a-z0-9]{8,24}$/.test(id) || !text) return json({ error: 'bad_message' }, 400);
    if (!(await allow(env, 'gm:' + u.id, 120, 3600000))) return json({ error: 'slow_down' }, 429);
    await env.DB.prepare('INSERT OR IGNORE INTO livemsg (id, team, uid, name, text, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)').bind(id, tid, u.id, nm, text, now).run();   // sent twice: kept once
    await env.DB.prepare('DELETE FROM livemsg WHERE at < ?1').bind(now - 86400000).run();
    return json({ ok: true, at: now });
  }
  /* shared places and hazards (pothole, closure, water...) that everyone in the team sees on the map */
  if (sub === 'places' && M === 'GET') { const rows = (await env.DB.prepare('SELECT id, by, kind, lat, lon, note, at FROM places WHERE team = ?1 ORDER BY at DESC').bind(tid).all()).results || []; const pr = await profiles(env, [...new Set(rows.map(r => r.by))]); return json({ places: rows.map(r => Object.assign(r, { byName: (pr[r.by] || {}).name || 'Rider', canDelete: r.by === u.id || owner })) }); }
  if (sub === 'places' && M === 'POST') {
    const b = await body(request) || {}; const kind = String(b.kind || ''), lat = Number(b.lat), lon = Number(b.lon), note = cleanText(b.note, 80);
    if (PLACE_KINDS.indexOf(kind) < 0 || !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180) || !isFinite(lat + lon)) return json({ error: 'bad_place' }, 400);
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM places WHERE team = ?1').bind(tid).first(); if (n.n >= 300) return json({ error: 'too_many' }, 400);
    if (!(await allow(env, 'pl:' + u.id, 60, 3600000))) return json({ error: 'slow_down' }, 429);
    const id = 'p' + rand(6); await env.DB.prepare('INSERT INTO places (id, team, by, kind, lat, lon, note, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)').bind(id, tid, u.id, kind, Math.round(lat * 1e6) / 1e6, Math.round(lon * 1e6) / 1e6, note, now).run();
    return json({ ok: true, id });
  }
  if (sub === 'places' && /^p[a-f0-9]{12}$/.test(arg) && M === 'DELETE') {
    const pl = await env.DB.prepare('SELECT by FROM places WHERE id = ?1 AND team = ?2').bind(arg, tid).first(); if (!pl) return json({ error: 'not_found' }, 404);
    if (pl.by !== u.id && !owner) return json({ error: 'not_yours' }, 403);
    await env.DB.prepare('DELETE FROM places WHERE id = ?1').bind(arg).run(); return json({ ok: true });
  }
  /* team routes: a route one rider sends to the team, so it shows in everyone's Routes list (points [lat, lon, ele]) */
  if (sub === 'routes' && M === 'GET' && !arg) {
    const rows = (await env.DB.prepare('SELECT id, by, name, dist, asc, at FROM troutes WHERE team = ?1 ORDER BY at DESC').bind(tid).all()).results || [];
    const pr = await profiles(env, [...new Set(rows.map(r => r.by))]);
    return json({ routes: rows.map(r => Object.assign(r, { byName: (pr[r.by] || {}).name || 'Rider', mine: r.by === u.id, canDelete: r.by === u.id || owner })) });
  }
  if (sub === 'routes' && /^r[a-f0-9]{12}$/.test(arg) && M === 'GET') {
    const r = await env.DB.prepare('SELECT id, by, name, pts, dist, asc, at FROM troutes WHERE id = ?1 AND team = ?2').bind(arg, tid).first(); if (!r) return json({ error: 'not_found' }, 404);
    return json({ route: Object.assign(r, { pts: JSON.parse(r.pts) }) });
  }
  if (sub === 'routes' && M === 'POST' && !arg) {
    const b = await body(request) || {}; const name = cleanText(b.name, 60), pts = Array.isArray(b.pts) ? b.pts : [], dist = Number(b.dist), asc = Number(b.asc) || 0;
    if (!name) return json({ error: 'no_name' }, 400);
    if (pts.length < 2 || pts.length > 4000 || !pts.every(p => Array.isArray(p) && (p.length === 2 || p.length === 3) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180 && (p[2] == null || Math.abs(p[2]) < 9000)) || !(dist >= 50 && dist <= 1000000) || !(asc >= 0 && asc < 100000)) return json({ error: 'bad_route' }, 400);
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM troutes WHERE team = ?1').bind(tid).first(); if (n.n >= 100) return json({ error: 'too_many' }, 400);
    if (!(await allow(env, 'tr:' + u.id, 40, 86400000))) return json({ error: 'slow_down' }, 429);
    const id = 'r' + rand(6), clean = pts.map(p => p.length === 3 && p[2] != null ? [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6, Math.round(p[2])] : [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6]);
    await env.DB.prepare('INSERT INTO troutes (id, team, by, name, pts, dist, asc, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)').bind(id, tid, u.id, name, JSON.stringify(clean), Math.round(dist), Math.round(asc), now).run();
    return json({ ok: true, id });
  }
  if (sub === 'routes' && /^r[a-f0-9]{12}$/.test(arg) && M === 'DELETE') {
    const r = await env.DB.prepare('SELECT by FROM troutes WHERE id = ?1 AND team = ?2').bind(arg, tid).first(); if (!r) return json({ error: 'not_found' }, 404);
    if (r.by !== u.id && !owner) return json({ error: 'not_yours' }, 403);
    await env.DB.batch([env.DB.prepare('DELETE FROM troutes WHERE id = ?1').bind(arg), env.DB.prepare('UPDATE trides SET route = NULL WHERE route = ?1').bind(arg)]); return json({ ok: true });
  }
  /* planned rides: a day and time, maybe a team route, and who is coming. Kept until a day after the ride */
  if (sub === 'rides' && M === 'GET' && !arg) {
    await env.DB.batch([env.DB.prepare('DELETE FROM rsvp WHERE ride IN (SELECT id FROM trides WHERE team = ?1 AND at < ?2)').bind(tid, now - 86400000), env.DB.prepare('DELETE FROM trides WHERE team = ?1 AND at < ?2').bind(tid, now - 86400000)]);
    const rows = (await env.DB.prepare('SELECT t.id, t.by, t.title, t.at, t.route, t.note, r.name AS rname, r.dist AS rdist FROM trides t LEFT JOIN troutes r ON r.id = t.route WHERE t.team = ?1 ORDER BY t.at').bind(tid).all()).results || [];
    const rs = rows.length ? ((await env.DB.prepare('SELECT ride, uid, yes FROM rsvp WHERE ride IN (SELECT id FROM trides WHERE team = ?1)').bind(tid).all()).results || []) : [];
    const pr = await profiles(env, [...new Set(rows.map(r => r.by).concat(rs.map(x => x.uid)))]), nm = id => (pr[id] || {}).name || 'Rider';
    return json({ rides: rows.map(r => { const mine = rs.filter(x => x.ride === r.id); return { id: r.id, title: r.title, at: r.at, note: r.note, route: r.route ? { id: r.route, name: r.rname, dist: r.rdist } : null, byName: nm(r.by), mine: r.by === u.id, canDelete: r.by === u.id || owner,
      going: mine.filter(x => x.yes).map(x => nm(x.uid)), notGoing: mine.filter(x => !x.yes).map(x => nm(x.uid)), me: (m => (m ? !!m.yes : null))(mine.find(x => x.uid === u.id)) }; }) });
  }
  if (sub === 'rides' && M === 'POST' && !arg) {
    const b = await body(request) || {}; const title = cleanText(b.title, 50), at = Number(b.at), note = cleanText(b.note, 120) || '', route = b.route ? String(b.route) : null;
    if (!title || !(at > now - 3600000 && at < now + 180 * 86400000)) return json({ error: 'bad_ride' }, 400);
    if (route && !(/^r[a-f0-9]{12}$/.test(route) && await env.DB.prepare('SELECT 1 AS x FROM troutes WHERE id = ?1 AND team = ?2').bind(route, tid).first())) return json({ error: 'bad_route' }, 400);
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM trides WHERE team = ?1').bind(tid).first(); if (n.n >= 30) return json({ error: 'too_many' }, 400);
    if (!(await allow(env, 'pr:' + u.id, 30, 86400000))) return json({ error: 'slow_down' }, 429);
    const id = 'g' + rand(6);
    await env.DB.batch([env.DB.prepare('INSERT INTO trides (id, team, by, title, at, route, note, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)').bind(id, tid, u.id, title, Math.round(at), route, note, now), env.DB.prepare('INSERT INTO rsvp (ride, uid, yes, at) VALUES (?1, ?2, 1, ?3)').bind(id, u.id, now)]);
    return json({ ok: true, id });
  }
  if (sub === 'rides' && /^g[a-f0-9]{12}$/.test(arg) && M === 'POST') {
    const b = await body(request) || {}; if (typeof b.yes !== 'boolean') return json({ error: 'bad_answer' }, 400);
    if (!(await env.DB.prepare('SELECT 1 AS x FROM trides WHERE id = ?1 AND team = ?2').bind(arg, tid).first())) return json({ error: 'not_found' }, 404);
    await env.DB.prepare('INSERT INTO rsvp (ride, uid, yes, at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(ride, uid) DO UPDATE SET yes = excluded.yes, at = excluded.at').bind(arg, u.id, b.yes ? 1 : 0, now).run();
    return json({ ok: true });
  }
  if (sub === 'rides' && /^g[a-f0-9]{12}$/.test(arg) && M === 'DELETE') {
    const r = await env.DB.prepare('SELECT by FROM trides WHERE id = ?1 AND team = ?2').bind(arg, tid).first(); if (!r) return json({ error: 'not_found' }, 404);
    if (r.by !== u.id && !owner) return json({ error: 'not_yours' }, 403);
    await env.DB.batch([env.DB.prepare('DELETE FROM rsvp WHERE ride = ?1').bind(arg), env.DB.prepare('DELETE FROM trides WHERE id = ?1').bind(arg)]); return json({ ok: true });
  }
  /* segments: a stretch of road the team races on, with a crown for the fastest */
  if (sub === 'segments' && M === 'GET') {
    const list = (await env.DB.prepare('SELECT id, name, by, pts, dist, created FROM segments WHERE team = ?1 ORDER BY created DESC').bind(tid).all()).results || [];
    const out = [];
    for (const s of list) {
      const best = await env.DB.prepare('SELECT e.uid, MIN(e.t) AS t FROM efforts e JOIN members m ON m.uid = e.uid AND m.team = ?2 WHERE e.seg = ?1 GROUP BY e.uid ORDER BY t LIMIT 1').bind(s.id, tid).first();
      const mine = await env.DB.prepare('SELECT MIN(t) AS t FROM efforts WHERE seg = ?1 AND uid = ?2').bind(s.id, u.id).first();
      const pr = best ? await profiles(env, [best.uid]) : {};
      out.push({ id: s.id, name: s.name, by: s.by, dist: s.dist, pts: JSON.parse(s.pts), created: s.created, crown: best ? { uid: best.uid, name: (pr[best.uid] || {}).name || 'Rider', t: best.t } : null, mine: mine && mine.t != null ? mine.t : null, canDelete: s.by === u.id || owner });
    }
    return json({ segments: out });
  }
  if (sub === 'segments' && M === 'POST') {
    const b = await body(request) || {}; const name = cleanText(b.name, 40), pts = Array.isArray(b.pts) ? b.pts : [], dist = Number(b.dist);
    if (!name) return json({ error: 'no_name' }, 400);
    if (pts.length < 2 || pts.length > 500 || !pts.every(p => Array.isArray(p) && p.length === 2 && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180) || !(dist >= 100 && dist <= 100000)) return json({ error: 'bad_segment' }, 400);
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM segments WHERE team = ?1').bind(tid).first(); if (n.n >= 200) return json({ error: 'too_many' }, 400);
    const id = 's' + rand(6), clean = pts.map(p => [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6]);
    await env.DB.prepare('INSERT INTO segments (id, team, name, by, pts, dist, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)').bind(id, tid, name, u.id, JSON.stringify(clean), Math.round(dist), now).run();
    return json({ ok: true, id });
  }
  return json({ error: 'not_found' }, 404);
}

/* ---------- LiveTrack: a live map of a ride, by a private link, and the group ride position ----------
   The phone starts a live ride and gets a key (kept on the phone only); it sends its newest points with the key.
   A public live ride can be watched by anyone with the link; a team live ride by the team (signed in). */
const PLACE_KINDS = ['hazard', 'pothole', 'closure', 'gravel', 'water', 'cafe', 'toilet', 'shop', 'home', 'other'];
async function live(request, env, rest) {
  const M = request.method, now = Date.now();
  if (rest === '' && M === 'POST') {
    const u = await who(request, env); if (!u) return json({ error: 'signed_out' }, 401);
    const b = await body(request) || {}; const name = cleanText(b.name, 40) || u.name || 'Rider', c = /^#[0-9a-fA-F]{6}$/.test(b.c || '') ? b.c : null, team = b.team ? String(b.team) : null, pub = b.pub ? 1 : 0;
    if (!pub && !team) return json({ error: 'nothing_to_share' }, 400);
    if (team && !(await isMember(env, team, u.id))) return json({ error: 'not_found' }, 404);
    if (!(await allow(env, 'lv:' + u.id, 40, 86400000))) return json({ error: 'slow_down' }, 429);
    await env.DB.prepare('DELETE FROM live WHERE upd < ?1').bind(now - LIVE_DAYS * 86400000).run();
    if (team) await env.DB.prepare('UPDATE live SET ended = ?3 WHERE uid = ?1 AND team = ?2 AND ended IS NULL').bind(u.id, team, now).run();   // one live ride per rider in a team
    const id = 'l' + rand(8), key = rand(16);
    await env.DB.prepare('INSERT INTO live (id, uid, name, c, team, pub, kh, started, upd, pts, gen) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8, ?9, 0)').bind(id, u.id, name, c, team, pub, await sha('live:' + key), now, '[]').run();
    return json({ ok: true, id, key, url: new URL(request.url).origin + '/l/' + id });
  }
  const m = /^(l[a-f0-9]{16})$/.exec(rest); if (!m) return json({ error: 'not_found' }, 404);
  const row = await env.DB.prepare('SELECT * FROM live WHERE id = ?1').bind(m[1]).first();
  if (!row) return json({ error: 'not_found' }, 404);
  if (M === 'POST') {
    const b = await body(request) || {};
    if (!b.key || (await sha('live:' + String(b.key))) !== row.kh) return json({ error: 'not_found' }, 404);
    if (row.ended && !b.again) return json({ error: 'ended' }, 410);
    let pts = JSON.parse(row.pts), gen = row.gen;
    const add = (Array.isArray(b.pts) ? b.pts.slice(0, 600) : []).filter(q => Array.isArray(q) && q.length >= 3 && isFinite(q[0]) && Math.abs(q[1]) <= 90 && Math.abs(q[2]) <= 180).map(q => [Math.round(q[0]), Math.round(q[1] * 1e5) / 1e5, Math.round(q[2] * 1e5) / 1e5]);
    const lastT = pts.length ? pts[pts.length - 1][0] : -1; add.forEach(q => { if (q[0] > lastT || !pts.length) pts.push(q); });   // sent twice: kept once
    pts.sort((x, y) => x[0] - y[0]);
    if (pts.length > LIVE_PTS) { const half = Math.floor(pts.length / 2); pts = pts.slice(0, half).filter((_, i) => i % 2 === 0).concat(pts.slice(half)); gen++; }
    const s = b.s && typeof b.s === 'object' ? JSON.stringify({ dist: +b.s.dist || 0, timer: +b.s.timer || 0, spd: +b.s.spd || 0, hr: b.s.hr == null ? null : +b.s.hr, pwr: b.s.pwr == null ? null : +b.s.pwr, asc: +b.s.asc || 0, st: String(b.s.st || '').slice(0, 12), bat: b.s.bat == null ? null : +b.s.bat }) : row.s;
    const last = pts[pts.length - 1], ended = b.end ? now : null;
    await env.DB.prepare('UPDATE live SET pts = ?2, gen = ?3, upd = ?4, lat = ?5, lon = ?6, s = ?7, ended = ?8 WHERE id = ?1').bind(row.id, JSON.stringify(pts), gen, now, last ? last[1] : row.lat, last ? last[2] : row.lon, s, ended).run();
    return json({ ok: true, n: pts.length, gen });
  }
  if (M === 'GET') {
    if (!row.pub) { const u = await who(request, env); if (!u || !row.team || !(await isMember(env, row.team, u.id))) return json({ error: 'not_found' }, 404); }
    const url = new URL(request.url), from = Math.max(0, Number(url.searchParams.get('from')) || 0), g = url.searchParams.get('gen'), pts = JSON.parse(row.pts);
    const all = g == null || Number(g) !== row.gen;
    return json({ id: row.id, name: row.name, c: row.c, started: row.started, upd: row.upd, ended: row.ended, now, s: row.s ? JSON.parse(row.s) : null, gen: row.gen, n: pts.length, from: all ? 0 : from, pts: all ? pts : pts.slice(from) });
  }
  return json({ error: 'not_found' }, 404);
}

/* ---------- emergency alert: an email to the rider's emergency contacts ----------
   Sent by the phone after a crash countdown runs out (or a test, or "I'm OK" afterwards). Limited so it cannot be used
   to send mail to many people: up to 5 contacts, 6 alerts an hour and 20 a day per account, 6 a day to one address. */
async function alert(request, env) {
  if (request.method !== 'POST') return json({ error: 'not_found' }, 404);
  const u = await who(request, env); if (!u) return json({ error: 'signed_out' }, 401);
  const b = await body(request) || {}; const kind = String(b.kind || ''), rider = cleanText(b.rider, 40) || u.name || 'A CrankPulse rider';
  if (['crash', 'test', 'ok', 'sos', 'area', 'back'].indexOf(kind) < 0) return json({ error: 'bad_alert' }, 400);
  const pushOnly = kind === 'area' || kind === 'back';
  const list = (pushOnly ? [] : Array.isArray(b.contacts) ? b.contacts : []).map(c => ({ name: cleanText(c && c.name, 40), email: String(c && c.email || '').trim().toLowerCase() })).filter(c => EMAIL_RE.test(c.email));
  const to = list.filter((c, i) => list.findIndex(x => x.email === c.email) === i).slice(0, MAX_ICE);   // the first of any copies
  const watchers = (await env.DB.prepare('SELECT id, ep, k, a FROM watchers WHERE uid = ?1').bind(u.id).all()).results || [];
  if (!to.length && !watchers.length) return json({ error: 'no_contacts' }, 400);
  if (pushOnly && !watchers.length) return json({ error: 'no_contacts' }, 400);
  if (pushOnly ? !(await allow(env, 'ar:h:' + u.id, 8, 3600000)) : !(await allow(env, 'al:h:' + u.id, 6, 3600000)) || !(await allow(env, 'al:d:' + u.id, 20, 86400000))) return json({ error: 'slow_down' }, 429);
  const lat = Number(b.lat), lon = Number(b.lon), hasPos = isFinite(lat) && isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0);
  const where = hasPos ? 'Location: https://maps.google.com/?q=' + lat.toFixed(5) + ',' + lon.toFixed(5) + '\n' : 'The phone did not have a location.\n';
  const liveRow = /^l[a-f0-9]{16}$/.test(String(b.live || '')) ? await env.DB.prepare('SELECT id, pub FROM live WHERE id = ?1 AND uid = ?2').bind(b.live, u.id).first() : null;
  const map = liveRow && liveRow.pub ? 'Live map of the ride: ' + new URL(request.url).origin + '/l/' + liveRow.id + '\n' : '';
  const at = new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC', by = (u.name ? u.name + ' (' + u.email + ')' : u.email);
  const T = {
    crash: ['CrankPulse: ' + rider + ' may have crashed', rider + "'s phone felt a hard impact and then no movement at " + at + ', and nobody cancelled the alert.\n\n' + where + map + '\nPlease try to call them now. If you cannot reach them and think they are hurt, call emergency services and give them the location.'],
    sos: ['CrankPulse: ' + rider + ' needs help', rider + ' pressed the emergency button in CrankPulse at ' + at + '.\n\n' + where + map + '\nPlease try to call them now.'],
    ok: ['CrankPulse: ' + rider + ' is OK', rider + ' says they are OK (' + at + '). You can ignore the earlier alert.\n\n' + where],
    test: ['CrankPulse: test alert for ' + rider, 'This is only a test. Nothing has happened.\n\n' + rider + ' added you as an emergency contact in CrankPulse, the bike computer app. If their phone detects a crash and they do not cancel, you get an email like this with their location.\n\n' + where]
  }[kind] || ['', ''];
  const tip = kind === 'test' ? '\n\nSo a real alert is not missed: add this sender to your VIPs (iPhone Mail: tap the sender, Add to VIP, then in the iPhone Settings, Notifications, Mail, turn on sounds for VIP) or, in Gmail, make a filter for this sender with "Never send it to Spam" and "Always mark it as important", and allow Gmail notifications. Even better: ask ' + rider + ' for a CrankPulse alerts code, so alerts pop up on your phone.' : '';
  const foot = tip + '\n\nSent by CrankPulse for the account of ' + by + ', who listed you as an emergency contact. Reply to them, not to this email.';
  const sent = [], failed = [];
  for (const c of to) {
    if (!(await allow(env, 'al:to:' + c.email, 6, 86400000))) { failed.push(c.email); continue; }
    try { if (await mail(env, c.email, T[0], (c.name ? 'Hi ' + c.name + ',\n\n' : '') + T[1] + foot)) sent.push(c.email); else failed.push(c.email); } catch (e) { failed.push(c.email); }
  }
  /* push to the family phones that asked for alerts (they open the live map or the location when tapped) */
  const origin = new URL(request.url).origin;
  const link = liveRow && liveRow.pub && kind !== 'ok' ? origin + '/l/' + liveRow.id : hasPos ? 'https://maps.google.com/?q=' + lat.toFixed(5) + ',' + lon.toFixed(5) : origin + '/';
  const P = { area: [rider + ' left their riding area', 'Tap to see where they are.'], back: [rider + ' is back in their riding area', 'All good.'], crash: [rider + ' may have crashed', 'A hard impact, then no movement. Tap for the location, then call them.'], sos: [rider + ' needs help', 'They pressed the emergency button. Tap for the location, then call them.'], ok: [rider + ' is OK', 'You can ignore the earlier alert.'], test: ['Test alert for ' + rider, 'Only a test. This is how a crash alert from CrankPulse looks.'] }[kind];
  let pushed = 0;
  for (const w of watchers) { if (await pushTo(env, w, { title: P[0], body: P[1], url: link, tag: (pushOnly ? 'cp-area-' : 'cp-alert-') + u.id, kind }, kind === 'test' || pushOnly ? 3600 : 86400)) pushed++; }
  const ok = sent.length + pushed > 0;
  return json({ ok, sent: sent.length, pushed, failed, error: ok ? undefined : 'mail_failed' }, ok ? 200 : 502);
}

/* ---------- Web Push (RFC 8291 message encryption, RFC 8292 VAPID), with the Worker's own crypto ---------- */
const b64u = u8 => btoa(String.fromCharCode(...new Uint8Array(u8))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => { s = String(s || '').replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
async function hkdf(salt, ikm, info, n) { const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']); return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, n * 8)); }
async function encryptPush(uaPub, auth, text) {
  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const ua = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: ua }, as.privateKey, 256));
  const ikm = await hkdf(auth, secret, cat(enc('WebPush: info\0'), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc('Content-Encoding: aes128gcm\0'), 16), nonce = await hkdf(salt, ikm, enc('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, cat(enc(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([65]), asPub, ct);
}
async function vapid(env, endpoint) {
  const pub = unb64u(env.VAPID_PUBLIC);
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', d: env.VAPID_PRIVATE, x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64u(enc(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))), claims = b64u(enc(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: env.VAPID_SUBJECT || 'mailto:support@shotpulse.app' })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc(head + '.' + claims));
  return 'vapid t=' + head + '.' + claims + '.' + b64u(sig) + ', k=' + env.VAPID_PUBLIC;
}
/* only the browsers' own push services, so the Worker cannot be made to post anywhere else */
const PUSH_HOST = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/;
const pushOk = ep => { try { const u = new URL(ep); return u.protocol === 'https:' && PUSH_HOST.test(u.hostname) && ep.length < 1000; } catch (e) { return false; } };
async function pushTo(env, w, msg, ttl) {
  if (!env.VAPID_PUBLIC || !env.VAPID_PRIVATE || !pushOk(w.ep)) return false;
  try {
    const bodyBytes = await encryptPush(unb64u(w.k), unb64u(w.a), JSON.stringify(msg));
    const r = await fetch(w.ep, { method: 'POST', headers: { Authorization: await vapid(env, w.ep), TTL: String(ttl || 86400), Urgency: 'high', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream' }, body: bodyBytes });
    if (r.status === 404 || r.status === 410) { await env.DB.prepare('DELETE FROM watchers WHERE id = ?1').bind(w.id).run(); return false; }   // the phone turned alerts off
    if (r.ok) await env.DB.prepare('UPDATE watchers SET last = ?2 WHERE id = ?1').bind(w.id, Date.now()).run();
    return r.ok;
  } catch (e) { return false; }
}

/* ---------- family alerts: a family phone (no account needed) asks for push alerts with the rider's code ---------- */
async function watch(request, env, sub) {
  const M = request.method, ip = request.headers.get('CF-Connecting-IP') || 'x';
  if (sub === 'key' && M === 'GET') return env.VAPID_PUBLIC && env.VAPID_PRIVATE ? json({ key: env.VAPID_PUBLIC }) : json({ error: 'no_push' }, 503);
  if (sub === 'code' && M === 'POST') {   // the rider makes (or shows again) the code to give family
    const u = await who(request, env); if (!u) return json({ error: 'signed_out' }, 401);
    const b = await body(request) || {}, rider = cleanText(b.rider, 40) || u.name || 'Rider', now = Date.now();
    const old = await env.DB.prepare('SELECT code, exp FROM watchcode WHERE uid = ?1').bind(u.id).first();
    if (old && old.exp > now + 86400000 && !b.fresh) { await env.DB.prepare('UPDATE watchcode SET rider = ?2 WHERE uid = ?1').bind(u.id, rider).run(); return json({ code: old.code, exp: old.exp }); }
    if (!(await allow(env, 'wc:' + u.id, 20, 86400000))) return json({ error: 'slow_down' }, 429);
    for (let i = 0; i < 5; i++) { const code = newCode(); try { await env.DB.prepare('INSERT OR REPLACE INTO watchcode (uid, code, rider, exp) VALUES (?1, ?2, ?3, ?4)').bind(u.id, code, rider, now + WATCH_DAYS * 86400000).run(); return json({ code, exp: now + WATCH_DAYS * 86400000 }); } catch (e) {} }
    return json({ error: 'try_again' }, 500);
  }
  if (sub === 'list' && M === 'GET') {    // the rider sees which phones get the alerts
    const u = await who(request, env); if (!u) return json({ error: 'signed_out' }, 401);
    const rows = (await env.DB.prepare('SELECT id, name, at, last FROM watchers WHERE uid = ?1 ORDER BY at').bind(u.id).all()).results || [];
    const c = await env.DB.prepare('SELECT code, exp FROM watchcode WHERE uid = ?1 AND exp > ?2').bind(u.id, Date.now()).first();
    return json({ list: rows, code: c ? c.code : null, exp: c ? c.exp : null });
  }
  if (sub === 'remove' && M === 'POST') {
    const u = await who(request, env); if (!u) return json({ error: 'signed_out' }, 401);
    const b = await body(request) || {}; await env.DB.prepare('DELETE FROM watchers WHERE id = ?1 AND uid = ?2').bind(String(b.id || ''), u.id).run(); return json({ ok: true });
  }
  const b = await body(request) || {};
  if (sub === 'join' && M === 'POST') {   // a family phone joins with the code (no account)
    if (!(await allow(env, 'wj:' + ip, 12, 3600000))) return json({ error: 'slow_down' }, 429);
    const code = String(b.code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), s = b.sub || {}, keys = s.keys || {};
    const c = /^[A-Z0-9]{6}$/.test(code) ? await env.DB.prepare('SELECT uid, rider, exp FROM watchcode WHERE code = ?1').bind(code).first() : null;
    if (!c || c.exp < Date.now()) return json({ error: 'bad_code' }, 404);
    const ep = String(s.endpoint || ''); let kb, ab; try { kb = unb64u(keys.p256dh); ab = unb64u(keys.auth); } catch (e) {}
    if (!pushOk(ep) || !kb || kb.length !== 65 || kb[0] !== 4 || !ab || ab.length < 16 || ab.length > 32) return json({ error: 'bad_sub' }, 400);
    const name = cleanText(b.name, 40) || 'Family phone';
    const same = await env.DB.prepare('SELECT id FROM watchers WHERE uid = ?1 AND ep = ?2').bind(c.uid, ep).first();
    const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM watchers WHERE uid = ?1').bind(c.uid).first()).n;
    if (!same && n >= MAX_WATCH) return json({ error: 'full' }, 409);
    const id = same ? same.id : 'w' + rand(8), tok = rand(24);
    await env.DB.prepare('INSERT OR REPLACE INTO watchers (id, uid, name, ep, k, a, th, at, last) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 0)').bind(id, c.uid, name, ep, keys.p256dh, keys.auth, await sha('w:' + tok), Date.now()).run();
    return json({ ok: true, id, tok, rider: c.rider });
  }
  const w = /^w[a-f0-9]{16}$/.test(String(b.id || '')) && /^[a-f0-9]{48}$/.test(String(b.tok || '')) ? await env.DB.prepare('SELECT * FROM watchers WHERE id = ?1').bind(b.id).first() : null;
  const mine = w && w.th === await sha('w:' + b.tok);
  if (sub === 'test' && M === 'POST') {   // the family phone checks that alerts arrive
    if (!mine) return json({ error: 'gone' }, 404);
    if (!(await allow(env, 'wt:' + w.id, 6, 3600000))) return json({ error: 'slow_down' }, 429);
    const ok = await pushTo(env, w, { title: 'CrankPulse alerts work', body: 'A crash alert will look like this.', url: new URL(request.url).origin + '/', tag: 'cp-test', kind: 'test' }, 600);
    return ok ? json({ ok: true }) : json({ error: 'push_failed' }, 502);
  }
  if (sub === 'leave' && M === 'POST') { if (mine) await env.DB.prepare('DELETE FROM watchers WHERE id = ?1').bind(w.id).run(); return json({ ok: true }); }
  if (sub === 'check' && M === 'POST') return json({ ok: !!mine });
  return json({ error: 'not_found' }, 404);
}

/* ---------- road routes through OpenRouteService (the key stays on the server) ----------
   pts: the tapped points [[lat, lon], ...] (2 to 60), or one point and round: { m, seed } for a loop of about m metres. */
const LOOP_TRIES = 8, LOOP_OK = 0.07;   // a loop: at most 8 asks of the road service, happy within 7% of the asked length
const ORS_PROFILE = { road: 'cycling-road', mtb: 'cycling-mountain', bike: 'cycling-regular', ebike: 'cycling-electric' };
const ORS_TYPE = { 0: 'left', 1: 'right', 2: 'sharpleft', 3: 'sharpright', 4: 'slightleft', 5: 'slightright', 7: 'roundabout', 9: 'uturn', 12: 'slightleft', 13: 'slightright' };
async function route(request, env) {
  if (request.method !== 'POST') return json({ error: 'not_found' }, 404);
  const u = await who(request, env); if (!u) return json({ error: 'signed_out' }, 401);
  if (!env.ORS_KEY) return json({ error: 'no_routing' }, 503);
  const b = await body(request) || {}, easy = b.easy === true, prof = easy ? 'cycling-regular' : ORS_PROFILE[b.profile] || 'cycling-regular';
  const pts = (Array.isArray(b.pts) ? b.pts : []).map(q => [Number(q && q[0]), Number(q && q[1])]).filter(q => isFinite(q[0]) && isFinite(q[1]) && Math.abs(q[0]) <= 90 && Math.abs(q[1]) <= 180);
  const round = b.round && isFinite(+b.round.m) ? { m: Math.max(2000, Math.min(200000, Math.round(+b.round.m))), seed: Math.max(0, Math.min(999, Math.round(+b.round.seed || 0))) } : null;
  if (round ? pts.length !== 1 : pts.length < 2 || pts.length > 60) return json({ error: 'bad_points' }, 400);
  if (!(await allow(env, 'rt:m:' + u.id, ROUTE_MIN, 60000)) || !(await allow(env, 'rt:d:' + u.id, ROUTE_DAY, 86400000)) || (round && !(await allow(env, 'rt:l:' + u.id, 10, 60000)))) return json({ error: 'slow_down' }, 429);
  const legs = []; if (round) legs.push(pts); else for (let i = 0; i < pts.length - 1; i += 49) legs.push(pts.slice(i, i + 50));   // at most 50 points a call
  const out = { pts: [], cues: [], wp: [], dist: 0, mix: { s: {}, w: {} } };
  for (const leg of legs) {
    const q = { coordinates: leg.map(p => [p[1], p[0]]), elevation: true, instructions: true, units: 'm', language: 'en', radiuses: leg.map(() => round ? -1 : 2000) };
    q.extra_info = ['surface', 'waytype'];
    if (round) q.options = { round_trip: { length: round.m, points: 4, seed: round.seed } };
    if (easy) { q.preference = 'recommended'; q.options = Object.assign(q.options || {}, { avoid_features: ['steps', 'ferries'], profile_params: { weightings: { steepness_difficulty: 0 } } }); }
    const ask = async () => {
      let r, j; try { r = await fetch('https://api.heigit.org/openrouteservice/v2/directions/' + prof + '/geojson', { method: 'POST', headers: { Authorization: env.ORS_KEY, 'Content-Type': 'application/json', Accept: 'application/geo+json' }, body: JSON.stringify(q) }); j = await r.json().catch(() => null); } catch (e) { return { bad: ['routing_down', 502] }; }
      if (r.ok && j && j.features && j.features[0]) return { f: j.features[0] };
      const code = j && j.error && j.error.code; return { bad: r.status === 429 ? ['routing_busy', 503] : code === 2010 || code === 2009 || r.status === 404 ? ['no_road', 422] : ['routing_failed', 422] };
    };
    let got;
    if (!round) got = await ask();
    else {
      /* the road service takes the length as a rough wish (10 km can come back as 20), so measure each loop, correct the
         ask and try again; a shape that will not come right is swapped for another one. The closest loop wins (c11) */
      let best = null, len = round.m * 0.85, seed = round.seed, same = 0, n = 0, over = []; const t0 = Date.now(), pn = round.m < 8000 ? 3 : 4;   // short loops: a simpler shape
      while (n < LOOP_TRIES && (n === 0 || Date.now() - t0 < 9000)) {
        n++; q.options.round_trip = { length: Math.round(len), points: pn, seed };
        const g = await ask();
        if (g.bad) { if (!best) got = g; if (g.bad[0] !== 'routing_failed') break; }
        else {
          const d = (g.f.properties && g.f.properties.summary && g.f.properties.summary.distance) || 0, off = Math.abs(d / round.m - 1);
          if (d > 0 && (!best || off < best.off)) best = { f: g.f, off, seed };
          if (off <= LOOP_OK) break;
          if (d > 0) over.push(d / len);
          if (d > 0) len = Math.max(round.m * 0.3, Math.min(round.m * 1.4, len * round.m / d));
        }
        if (g.bad || ++same >= 2) { seed = (seed + 137) % 1000; same = 0; over.sort((a, b) => a - b); len = round.m * Math.max(0.35, Math.min(1.1, 1 / (over[over.length >> 1] || 1.3))); }   // the next shape starts from how far the others were off
      }
      if (best) { got = best; out.seed = best.seed; out.tries = n; }
      else if (!got) got = { bad: ['routing_failed', 422] };
    }
    if (got.bad) return json({ error: got.bad[0] }, got.bad[1]);
    const f = got.f, c = (f.geometry && f.geometry.coordinates) || [], base = out.pts.length ? out.pts.length - 1 : 0;
    c.forEach((p, i) => { if (i || !out.pts.length) out.pts.push([+p[1].toFixed(6), +p[0].toFixed(6), p[2] == null ? null : Math.round(p[2] * 10) / 10]); });
    ((f.properties && f.properties.segments) || []).forEach((sg, si, all) => {
      (sg.steps || []).forEach(st => {
        const t = ORS_TYPE[st.type], i = base + ((st.way_points || [0])[0] || 0), nm = st.name && st.name !== '-' ? String(st.name).slice(0, 50) : '';
        if (t) out.cues.push({ i, type: t, name: t === 'roundabout' ? (st.exit_number ? 'exit ' + st.exit_number : '') + (nm ? ' onto ' + nm : '') : nm });
        if (st.type === 10 && si < all.length - 1) out.wp.push(base + ((st.way_points || [0])[0] || 0));
      });
    });
    if (out.wp.length || legs.length > 1) out.wp.push(out.pts.length - 1);
    out.dist += (f.properties && f.properties.summary && f.properties.summary.distance) || 0;
    const ex = (f.properties && f.properties.extras) || {};
    [['surface', 's'], ['waytypes', 'w']].forEach(([k, o]) => ((ex[k] && ex[k].summary) || []).forEach(x => { const v = Math.round(Number(x.value)); if (isFinite(v) && v >= 0 && v < 100 && isFinite(+x.distance)) out.mix[o][v] = Math.round((out.mix[o][v] || 0) + +x.distance); }));
  }
  if (out.pts.length < 2) return json({ error: 'no_road' }, 422);
  out.wp = [...new Set(out.wp)].filter(i => i > 0 && i < out.pts.length - 1);
  out.dist = Math.round(out.dist);
  if (!Object.keys(out.mix.s).length && !Object.keys(out.mix.w).length) delete out.mix;
  return json(out);
}

/* ---------- weather (Open-Meteo, free, no key) and stops along the way (OpenStreetMap through Overpass, free) ----------
   Both are asked from here, not from the phone, so answers are cached for everyone (weather 15 minutes per ~1 km square,
   stops a day per box) and the outside services get few calls. Only the rounded place is sent, never who asks. */
const UA = 'CrankPulse/1.0 (+https://crankpulse.shotpulse.app)';
const cacheKey = k => new Request('https://cache.crankpulse.invalid/' + k);
async function cached(key, ttl, make) {
  const c = typeof caches !== 'undefined' ? caches.default : null;
  if (c) { const hit = await c.match(cacheKey(key)).catch(() => null); if (hit) return hit.json(); }
  const v = await make(); if (!v) return null;
  if (c) await c.put(cacheKey(key), new Response(JSON.stringify(v), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=' + ttl } })).catch(() => {});
  return v;
}
async function weather(request, env) {
  if (request.method !== 'GET') return json({ error: 'not_found' }, 404);
  const u = await who(request, env); if (!u) return json({ error: 'signed_out' }, 401);
  const q = new URL(request.url).searchParams, lat = Number(q.get('lat')), lon = Number(q.get('lon'));
  if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || q.get('lat') === null || q.get('lon') === null) return json({ error: 'bad_place' }, 400);
  if (!(await allow(env, 'wx:' + u.id, 60, 3600000))) return json({ error: 'slow_down' }, 429);
  const la = lat.toFixed(2), lo = lon.toFixed(2);
  /* one hour in the next 16 days (a planned ride): ?at= in ms (c10) */
  if (q.get('at') !== null) {
    const at = Number(q.get('at')), nw = Date.now();
    if (!isFinite(at) || at < nw - 3 * 3600000) return json({ error: 'bad_time' }, 400);
    if (at > nw + 15.5 * 86400000) return json({ far: true });
    const f = await cached('wxl/' + la + ',' + lo, 3600, async () => {
      const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + la + '&longitude=' + lo + '&hourly=temperature_2m,precipitation_probability,weather_code,wind_speed_10m,wind_direction_10m&forecast_days=16&timeformat=unixtime&wind_speed_unit=kmh&timezone=GMT';
      let r, j; try { r = await fetch(url, { headers: { 'User-Agent': UA } }); j = await r.json(); } catch (e) { return null; }
      if (!r.ok || !j || !j.hourly || !Array.isArray(j.hourly.time)) return null;
      const h = j.hourly, n = x => (x == null || !isFinite(+x) ? null : +x);
      return { at: Date.now(), hours: h.time.map((t, i) => [t * 1000, n(h.temperature_2m[i]), n((h.precipitation_probability || [])[i]), n((h.weather_code || [])[i]), n((h.wind_speed_10m || [])[i]), n((h.wind_direction_10m || [])[i])]) };
    });
    if (!f) return json({ error: 'weather_busy' }, 503);
    let best = null; f.hours.forEach(x => { if (!best || Math.abs(x[0] - at) < Math.abs(best[0] - at)) best = x; });
    if (!best || Math.abs(best[0] - at) > 2 * 3600000) return json({ far: true });
    return json({ hour: { t: best[0], temp: best[1], pop: best[2], code: best[3], wind: best[4], dir: best[5] } });
  }
  const v = await cached('wx/' + la + ',' + lo, 900, async () => {
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + la + '&longitude=' + lo + '&current=temperature_2m,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m&hourly=temperature_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m,wind_direction_10m&forecast_hours=12&timeformat=unixtime&wind_speed_unit=kmh&timezone=GMT';
    let r, j; try { r = await fetch(url, { headers: { 'User-Agent': UA } }); j = await r.json(); } catch (e) { return null; }
    if (!r.ok || !j || !j.current || !j.hourly || !Array.isArray(j.hourly.time)) return null;
    const c = j.current, h = j.hourly, n = x => (x == null || !isFinite(+x) ? null : +x);
    return { at: Date.now(), now: { t: n(c.time) * 1000, temp: n(c.temperature_2m), code: n(c.weather_code), wind: n(c.wind_speed_10m), dir: n(c.wind_direction_10m), gust: n(c.wind_gusts_10m) },
      hours: h.time.slice(0, 12).map((t, i) => ({ t: t * 1000, temp: n(h.temperature_2m[i]), pop: n((h.precipitation_probability || [])[i]), rain: n((h.precipitation || [])[i]), code: n((h.weather_code || [])[i]), wind: n((h.wind_speed_10m || [])[i]), dir: n((h.wind_direction_10m || [])[i]) })) };
  });
  return v ? json(v) : json({ error: 'weather_busy' }, 503);
}
const STOP_Q = [['toilet', 'node["amenity"="toilets"]'], ['water', 'node["amenity"="drinking_water"]'], ['play', 'nwr["leisure"="playground"]'], ['ice', 'node["amenity"="ice_cream"]'], ['ice', 'node["shop"="ice_cream"]'], ['cafe', 'node["amenity"="cafe"]'], ['shop', 'node["shop"="bicycle"]'], ['fix', 'node["amenity"="bicycle_repair_station"]']];
function stopKind(t) {
  t = t || {};
  if (t.amenity === 'toilets') return 'toilet'; if (t.amenity === 'drinking_water') return 'water'; if (t.leisure === 'playground') return 'play';
  if (t.amenity === 'ice_cream' || t.shop === 'ice_cream') return 'ice'; if (t.amenity === 'cafe') return 'cafe'; if (t.shop === 'bicycle') return 'shop'; if (t.amenity === 'bicycle_repair_station') return 'fix';
  return null;
}
async function stops(request, env) {
  if (request.method !== 'GET') return json({ error: 'not_found' }, 404);
  const u = await who(request, env); if (!u) return json({ error: 'signed_out' }, 401);
  const b = String(new URL(request.url).searchParams.get('b') || '').split(',').map(Number);
  if (b.length !== 4 || b.some(x => !isFinite(x)) || b[0] >= b[2] || b[1] >= b[3] || Math.abs(b[0]) > 90 || Math.abs(b[2]) > 90 || Math.abs(b[1]) > 180 || Math.abs(b[3]) > 180) return json({ error: 'bad_box' }, 400);
  if (b[2] - b[0] > 0.6 || b[3] - b[1] > 0.6) return json({ error: 'too_big' }, 400);
  if (!(await allow(env, 'st:' + u.id, 40, 3600000))) return json({ error: 'slow_down' }, 429);
  const box = b.map(x => (Math.round(x * 1000) / 1000).toFixed(3)).join(',');
  const v = await cached('stops/' + box, 86400, async () => {
    const ql = '[out:json][timeout:20];(' + STOP_Q.map(x => x[1] + '(' + box + ');').join('') + ');out center 600;';
    let r, j; try { r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(ql) }); j = await r.json(); } catch (e) { return null; }
    if (!r.ok || !j || !Array.isArray(j.elements)) return null;
    const out = [];
    j.elements.forEach(e => { const k = stopKind(e.tags), lat = e.lat != null ? e.lat : e.center && e.center.lat, lon = e.lon != null ? e.lon : e.center && e.center.lon; if (!k || !isFinite(lat) || !isFinite(lon)) return; out.push({ k, lat: +(+lat).toFixed(6), lon: +(+lon).toFixed(6), n: cleanText(e.tags && e.tags.name, 50) || undefined }); });
    return { at: Date.now(), stops: out.slice(0, 600) };
  });
  return v ? json(v) : json({ error: 'stops_busy' }, 503);
}

/* ---------- Strava: connect (OAuth), upload a ride's FIT file, upload status, disconnect, and Strava's webhook ---------- */
const SV = 'https://www.strava.com';
const svOn = env => !!(env.STRAVA_ID && env.STRAVA_SECRET);
const svHookToken = async env => (await sha('svhook:' + env.STRAVA_SECRET)).slice(0, 32);
const page = (title, text, href, btn) => res('<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><title>' + title + '</title><body style="font-family:-apple-system,system-ui,sans-serif;text-align:center;padding:60px 22px;background:#0b0d0a;color:#fff"><img src="/icon.svg" alt="" width="80" height="80" style="border-radius:20px"><h2>' + title + '</h2><p style="color:#c9d1bf;max-width:30ch;margin:0 auto 26px">' + text + '</p><a href="' + href + '" style="display:inline-block;background:#d6f53a;color:#0b0d0a;font-weight:800;padding:14px 26px;border-radius:14px;text-decoration:none">' + btn + '</a>', 'text/html; charset=utf-8', { 'X-Frame-Options': 'DENY' });
async function svToken(env, row) {
  if (row.exp > Date.now() / 1000 + 120) return row.acc;
  const r = await fetch(SV + '/oauth/token', { method: 'POST', body: new URLSearchParams({ client_id: env.STRAVA_ID, client_secret: env.STRAVA_SECRET, grant_type: 'refresh_token', refresh_token: row.ref }) });
  const j = await r.json().catch(() => null);
  if (r.status === 400 || r.status === 401) { await env.DB.prepare('DELETE FROM strava WHERE uid = ?1').bind(row.uid).run(); return null; }   // access was taken away on Strava
  if (!r.ok || !j || !j.access_token) throw new Error('strava_busy');
  await env.DB.prepare('UPDATE strava SET acc = ?2, ref = ?3, exp = ?4 WHERE uid = ?1').bind(row.uid, j.access_token, j.refresh_token || row.ref, j.expires_at || 0).run();
  return j.access_token;
}
async function svHookSetup(env, origin) {
  const done = await env.DB.prepare("SELECT v FROM appmeta WHERE k = 'svhook'").first().catch(() => null);
  if (done && done.v === origin) return;
  const r = await fetch(SV + '/api/v3/push_subscriptions', { method: 'POST', body: new URLSearchParams({ client_id: env.STRAVA_ID, client_secret: env.STRAVA_SECRET, callback_url: origin + '/strava/hook', verify_token: await svHookToken(env) }) });
  const t = await r.text().catch(() => '');
  if (r.ok || /already exists/i.test(t)) await env.DB.prepare("INSERT OR REPLACE INTO appmeta (k, v) VALUES ('svhook', ?1)").bind(origin).run();
}
async function svCheck(env, u, row) {   // ask Strava how an upload is doing
  const c = await env.DB.prepare('SELECT * FROM strava WHERE uid = ?1').bind(u.id).first();
  if (!c) return { state: 'reconnect' };
  const tok = await svToken(env, c); if (!tok) return { state: 'reconnect' };
  const r = await fetch(SV + '/api/v3/uploads/' + encodeURIComponent(row.upid), { headers: { Authorization: 'Bearer ' + tok } });
  const j = await r.json().catch(() => null);
  if (r.status === 429) return { state: 'processing' };
  if (!r.ok || !j) return { state: 'processing' };
  return svSave(env, u.id, row.rid, row.upid, j);
}
async function svSave(env, uid, rid, upid, j) {
  const dup = /duplicate of (?:activity )?(?:<a[^>]*>)?(\d+)/i.exec(j.error || '') || /\/activities\/(\d+)/.exec(j.error || '');
  const act = j.activity_id ? String(j.activity_id) : dup ? dup[1] : null, err = !act && j.error ? String(j.error).replace(/<[^>]+>/g, '').slice(0, 200) : null;
  await env.DB.prepare('INSERT OR REPLACE INTO stravaup (uid, rid, upid, act, err, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)').bind(uid, rid, upid, act, err, Date.now()).run();
  return act ? { state: 'done', act, dup: !!dup } : err ? { state: 'error', error: err } : { state: 'processing' };
}
async function strava(request, env, op, ctx) {
  const url = new URL(request.url);
  if (op === 'hook') {   // Strava's webhook: confirm the subscription, and forget riders who removed CrankPulse on Strava
    if (request.method === 'GET') {
      if (!svOn(env) || url.searchParams.get('hub.verify_token') !== await svHookToken(env)) return json({ error: 'bad_token' }, 403);
      return json({ 'hub.challenge': url.searchParams.get('hub.challenge') || '' });
    }
    const b = await body(request) || {};
    if (b.object_type === 'athlete' && b.updates && String(b.updates.authorized) === 'false' && b.owner_id != null && svOn(env)) {
      /* the message is not signed: only forget the rider if Strava now refuses their refresh token */
      const c = await env.DB.prepare('SELECT * FROM strava WHERE aid = ?1').bind(String(b.owner_id)).first();
      if (c) { const t = (async () => { await svToken(env, Object.assign({}, c, { exp: 0 })); })().catch(() => {}); if (ctx && ctx.waitUntil) ctx.waitUntil(t); else await t; }
    }
    return json({ ok: true });
  }
  if (op === 'done') {   // Strava sends the rider back here after Allow or Cancel
    const st = url.searchParams.get('state') || '', code = url.searchParams.get('code') || '', scope = url.searchParams.get('scope') || '';
    const s = /^[a-f0-9]{32}$/.test(st) ? await env.DB.prepare('SELECT uid, exp FROM stravastate WHERE st = ?1').bind(st).first() : null;
    if (s) await env.DB.prepare('DELETE FROM stravastate WHERE st = ?1').bind(st).run();
    if (!s || s.exp < Date.now()) return page('Link expired', 'Go back to CrankPulse and tap Connect with Strava again.', '/?strava=again', 'Back to CrankPulse');
    if (url.searchParams.get('error') || !code) return page('Not connected', 'Strava was not connected. You can try again any time from Settings.', '/?strava=no', 'Back to CrankPulse');
    if (!/activity:write/.test(scope)) return page('One more tick needed', 'Strava needs the box "Upload your activities" ticked so CrankPulse can send your rides. Try again and leave it ticked.', '/?strava=scope', 'Back to CrankPulse');
    if (!svOn(env)) return page('Not set up yet', 'Strava is not set up on this site yet.', '/?strava=no', 'Back to CrankPulse');
    let r, j; try { r = await fetch(SV + '/oauth/token', { method: 'POST', body: new URLSearchParams({ client_id: env.STRAVA_ID, client_secret: env.STRAVA_SECRET, code, grant_type: 'authorization_code' }) }); j = await r.json(); } catch (e) { r = null; }
    if (!r || !r.ok || !j || !j.access_token || !j.athlete) return page('Strava did not answer', 'Strava could not be connected right now. Try again in a minute.', '/?strava=again', 'Back to CrankPulse');
    const a = j.athlete, nm = cleanText([a.firstname, a.lastname].filter(Boolean).join(' ') || a.username || 'Strava athlete', 60);
    await env.DB.prepare('DELETE FROM strava WHERE aid = ?1 AND uid != ?2').bind(String(a.id), s.uid).run();   // one CrankPulse account per Strava athlete
    await env.DB.prepare('INSERT OR REPLACE INTO strava (uid, aid, name, acc, ref, exp, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)').bind(s.uid, String(a.id), nm, j.access_token, j.refresh_token, j.expires_at || 0, Date.now()).run();
    const hook = svHookSetup(env, url.origin).catch(() => {}); if (ctx && ctx.waitUntil) ctx.waitUntil(hook); else await hook;
    return page('Strava is connected', 'Rides from CrankPulse will go to ' + nm + '\u2019s Strava. Go back to CrankPulse.', '/?strava=ok', 'Back to CrankPulse');
  }
  const u = await who(request, env); if (!u) return json({ error: 'signed_out' }, 401);
  if (op === 'status' && request.method === 'GET') {
    const c = await env.DB.prepare('SELECT name, at FROM strava WHERE uid = ?1').bind(u.id).first();
    return json({ on: svOn(env), connected: !!c, name: c ? c.name : null, since: c ? c.at : null });
  }
  if (!svOn(env)) return json({ error: 'no_strava' }, 503);
  if (op === 'start' && request.method === 'POST') {
    if (!(await allow(env, 'sv:st:' + u.id, 20, 3600000))) return json({ error: 'slow_down' }, 429);
    const st = rand(16); await env.DB.prepare('DELETE FROM stravastate WHERE exp < ?1').bind(Date.now()).run();
    await env.DB.prepare('INSERT INTO stravastate (st, uid, exp) VALUES (?1, ?2, ?3)').bind(st, u.id, Date.now() + 15 * 60000).run();
    const q = new URLSearchParams({ client_id: env.STRAVA_ID, response_type: 'code', redirect_uri: url.origin + '/strava/done', approval_prompt: 'auto', scope: 'read,activity:write', state: st });
    return json({ url: SV + '/oauth/authorize?' + q });
  }
  if (op === 'disconnect' && request.method === 'POST') {
    const c = await env.DB.prepare('SELECT * FROM strava WHERE uid = ?1').bind(u.id).first();
    if (c) { try { const tok = await svToken(env, c); if (tok) await fetch(SV + '/oauth/deauthorize', { method: 'POST', body: new URLSearchParams({ access_token: tok }) }); } catch (e) {} }
    await env.DB.prepare('DELETE FROM strava WHERE uid = ?1').bind(u.id).run();
    return json({ ok: true });
  }
  if (op === 'upload' && request.method === 'GET') {
    const rid = url.searchParams.get('rid') || '';
    const row = await env.DB.prepare('SELECT * FROM stravaup WHERE uid = ?1 AND rid = ?2').bind(u.id, rid).first();
    if (!row) return json({ state: 'none' });
    if (row.act) return json({ state: 'done', act: row.act });
    if (row.err) return json({ state: 'error', error: row.err });
    if (!(await allow(env, 'sv:chk:' + u.id, 120, 3600000))) return json({ state: 'processing' });
    try { return json(await svCheck(env, u, row)); } catch (e) { return json({ state: 'processing' }); }
  }
  if (op === 'upload' && request.method === 'POST') {
    const b = await body(request) || {}, rid = cleanText(b.rid, 40);
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(rid) || typeof b.fit !== 'string' || !b.fit) return json({ error: 'bad_ride' }, 400);
    if (b.fit.length > MAX_FIT * 4 / 3 + 8) return json({ error: 'too_big' }, 413);
    const old = await env.DB.prepare('SELECT * FROM stravaup WHERE uid = ?1 AND rid = ?2').bind(u.id, rid).first();
    if (old && old.act) return json({ state: 'done', act: old.act });
    if (old && old.upid && !old.err) { try { return json(await svCheck(env, u, old)); } catch (e) { return json({ state: 'processing' }); } }
    const c = await env.DB.prepare('SELECT * FROM strava WHERE uid = ?1').bind(u.id).first();
    if (!c) return json({ error: 'strava_reconnect' }, 409);
    if (!(await allow(env, 'sv:up:' + u.id, STRAVA_DAY, 86400000))) return json({ error: 'slow_down' }, 429);
    let fit; try { fit = b64bytes(b.fit); } catch (e) { return json({ error: 'bad_ride' }, 400); }
    if (fit.length < 14 || fit[8] !== 0x2e || fit[9] !== 0x46 || fit[10] !== 0x49 || fit[11] !== 0x54) return json({ error: 'bad_ride' }, 400);   // ".FIT" in the file header
    let tok; try { tok = await svToken(env, c); } catch (e) { return json({ error: 'strava_busy' }, 503); }
    if (!tok) return json({ error: 'strava_reconnect' }, 409);
    const f = new FormData();
    f.append('file', new Blob([fit], { type: 'application/octet-stream' }), 'crankpulse-' + rid + '.fit');
    f.append('data_type', 'fit'); f.append('external_id', 'crankpulse-' + u.id.slice(0, 8) + '-' + rid);
    f.append('name', cleanText(b.name, 80) || 'Ride'); if (b.desc) f.append('description', cleanText(b.desc, 400));
    if (b.trainer) f.append('trainer', '1');
    let r, j; try { r = await fetch(SV + '/api/v3/uploads', { method: 'POST', headers: { Authorization: 'Bearer ' + tok }, body: f }); j = await r.json().catch(() => null); } catch (e) { return json({ error: 'strava_busy' }, 503); }
    if (r.status === 401) { await env.DB.prepare('DELETE FROM strava WHERE uid = ?1').bind(u.id).run(); return json({ error: 'strava_reconnect' }, 409); }
    if (r.status === 429 || r.status >= 500) return json({ error: 'strava_busy' }, 503);
    if (!j || (!j.id_str && j.id == null)) return json({ error: (j && j.error) ? 'strava_refused' : 'strava_busy', detail: j && j.error ? String(j.error).replace(/<[^>]+>/g, '').slice(0, 200) : undefined }, 502);
    return json(await svSave(env, u.id, rid, String(j.id_str || j.id), j));
  }
  return json({ error: 'not_found' }, 404);
}

/* ---------- app files from D1 ---------- */
async function loadApp(db) {
  if (appCache && Date.now() - appChecked < 15000) return appCache;
  const m = await db.prepare("SELECT v FROM appmeta WHERE k = 'cur'").first();
  appChecked = Date.now();
  if (!m) return (appCache = null);
  const cur = JSON.parse(m.v);
  if (appCache && appCache.ver === cur.ver) return appCache;
  const rows = (await db.prepare('SELECT d FROM apppart WHERE ver = ?1 ORDER BY i').bind(cur.ver).all()).results || [];
  if (rows.length !== cur.n) return appCache;
  try { const b = JSON.parse(rows.map(r => r.d).join('')); b.ver = cur.ver; appCache = b; } catch (e) {}
  return appCache;
}
const ADMIN_PAGE = `<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><title>CrankPulse admin</title>
<body style="font-family:-apple-system,sans-serif;max-width:480px;margin:30px auto;padding:0 16px">
<h2>CrankPulse: manual install</h2><p>Backup only. Updates normally install by themselves from GitHub.</p>
<form method=post enctype=multipart/form-data><p>Password<br><input name=pw type=password style="width:100%;padding:10px"></p>
<p>app.json file<br><input name=f type=file accept=".json,application/json"></p><p><button style="padding:12px 20px">Install</button></p></form>`;
async function adminInstall(request, env) {
  const ip = request.headers.get('CF-Connecting-IP') || 'x';
  if (!(await allow(env, 'adm:' + ip, 10, 900000))) return res('Too many tries. Wait 15 minutes.', 'text/plain');
  const fd = await request.formData();
  if (!env.ADMIN_PASSWORD || fd.get('pw') !== env.ADMIN_PASSWORD) return res('Wrong password', 'text/plain');
  const f = fd.get('f'); if (!f || typeof f === 'string') return res('No file', 'text/plain');
  const text = await f.text(); let b;
  try { b = JSON.parse(text); } catch (e) { return res('Not a valid app file', 'text/plain'); }
  if (b.app !== APP_KIND || typeof b.html !== 'string' || !b.build) return res('That is not a CrankPulse app file', 'text/plain');
  const db = env.DB, PART = 50000, ver = String(b.build).replace(/[^A-Za-z0-9]/g, '').slice(0, 14) + Date.now().toString(36), n = Math.ceil(text.length / PART);
  for (let i = 0; i < n; i += 8) { const st = []; for (let j = i; j < Math.min(n, i + 8); j++) st.push(db.prepare('INSERT OR REPLACE INTO apppart (ver, i, d) VALUES (?1, ?2, ?3)').bind(ver, j, text.slice(j * PART, (j + 1) * PART))); await db.batch(st); }
  await db.prepare("INSERT OR REPLACE INTO appmeta (k, v) VALUES ('cur', ?1)").bind(JSON.stringify({ ver, n })).run();
  await db.prepare('DELETE FROM apppart WHERE ver != ?1').bind(ver).run();
  appCache = null;
  return res('Installed ' + b.build, 'text/plain');
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url), p = url.pathname;
    await ready(env);
    if (p.startsWith('/api/auth/')) return auth(request, env, p.slice(10));
    if (p === '/api/me' || p.startsWith('/api/me/')) return me(request, env, p.slice(8));
    if (p === '/api/teams' || p.startsWith('/api/teams/')) return teams(request, env, p.slice(11));
    if (p === '/api/live' || p.startsWith('/api/live/')) return live(request, env, p.slice(10));
    if (p === '/api/alert') return alert(request, env);
    if (p.startsWith('/api/watch/')) return watch(request, env, p.slice(11));
    if (p === '/api/route') return route(request, env);
    if (p === '/api/weather') return weather(request, env);
    if (p === '/api/stops') return stops(request, env);
    if (p.startsWith('/api/strava/')) return strava(request, env, p.slice(12), ctx);
    if (p === '/strava/done' || p === '/strava/hook') return strava(request, env, p.slice(8), ctx);
    if (p === '/admin') {
      const h = { 'X-Frame-Options': 'DENY' };
      return request.method === 'POST' ? adminInstall(request, env) : res(ADMIN_PAGE, 'text/html; charset=utf-8', h);
    }
    const app = await loadApp(env.DB);
    if (p === '/api/health') {
      const g = await env.DB.prepare("SELECT v FROM appmeta WHERE k = 'ghlast'").first().catch(() => null);
      return json({ ok: !!app, app: APP_KIND, build: app ? app.build : null, label: app ? app.label : null, loader: LOADER, email: !!((env.RESEND_API_KEY || env.EMAIL) && env.MAIL_FROM), routing: !!env.ORS_KEY, push: !!(env.VAPID_PUBLIC && env.VAPID_PRIVATE), strava: svOn(env), updater: g ? JSON.parse(g.v) : null });
    }
    if (!app) return res('<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><body style="font-family:-apple-system,sans-serif;text-align:center;padding:60px 20px;background:#0b0d0a;color:#fff"><h2>CrankPulse</h2><p>Almost ready. The first version is being installed. Try again in a minute.</p>', 'text/html; charset=utf-8');
    const frame = { 'X-Frame-Options': 'DENY' };
    if (p === '/' || p === '/index.html' || /^\/l\/l[a-f0-9]{16}$/.test(p)) {   // /l/<id> is a LiveTrack link: the app opens as the map viewer
      const etag = '"' + app.ver + '"';
      if (request.headers.get('If-None-Match') === etag) return new Response(null, { status: 304, headers: { ETag: etag, 'Cache-Control': 'no-cache' } });
      return res(app.html, 'text/html; charset=utf-8', Object.assign({ ETag: etag }, frame));
    }
    if (p === '/sw.js') return res(app.sw, 'application/javascript; charset=utf-8', { 'Service-Worker-Allowed': '/' });
    if (p === '/manifest.webmanifest') return res(app.manifest, 'application/manifest+json');
    if (p === '/icon.svg') return res(app.icon_svg, 'image/svg+xml');
    if (p === '/icon-192.png') return res(bytesOf(app, 'i192', app.i192), 'image/png');
    if (p === '/icon-512.png') return res(bytesOf(app, 'i512', app.i512), 'image/png');
    if (p === '/apple-touch-icon.png' || p === '/apple-touch-icon-precomposed.png') return res(bytesOf(app, 'apple', app.apple), 'image/png');
    const f = app.files && app.files[p];
    /* text files (the map code) are sent as they are; the address carries the build, so phones may keep them a day */
    if (f) return res(typeof f.text === 'string' ? f.text : bytesOf(app, p, f.b64), f.type, { 'Cache-Control': 'public, max-age=86400' });
    return new Response('Not found', { status: 404 });
  }
};
