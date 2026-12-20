/* CrankPulse loader Worker. Serves the app from D1 (so app updates never need a Worker deploy),
   email sign-in, cloud backup, health check, manual /admin install (backup path). */

/* ===== Settings (plain constants; Jeff may paste this file in the dashboard) ===== */
const LOADER = 'c2';
const APP_KIND = 'crankpulse';
const CODE_MINUTES = 10;          // sign-in code lifetime
const CODE_TRIES = 5;             // wrong guesses allowed per code
const MAX_DEVICES = 5;            // phones signed in per rider account
const MAX_BACKUP = 1900000;       // bytes of cloud backup per rider
const MAX_RIDE = 1900000;         // bytes of one stored ride
const MAX_RIDES = 5000;           // rides kept per rider account
const MAX_SETTINGS = 200000;      // bytes of synced rider settings
const SALT = 'crankpulse:';
/* Email: set RESEND_API_KEY (secret) and MAIL_FROM (e.g. "CrankPulse <hello@yourdomain>") for real mail.
   TEST SITE ONLY: DEV_CODES=1 returns the code on screen when no mail is set up. Never set it on the live site. */

let appCache = null, appChecked = 0;
const enc = s => new TextEncoder().encode(s);
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const sha = async t => hex(await crypto.subtle.digest('SHA-256', enc(SALT + t)));
const rand = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const SEC = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' };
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
    db.prepare('CREATE TABLE IF NOT EXISTS rl (k TEXT PRIMARY KEY, n INTEGER NOT NULL, w INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS rides (uid TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, m TEXT NOT NULL, d TEXT NOT NULL, PRIMARY KEY (uid, id))'),
    db.prepare('CREATE TABLE IF NOT EXISTS usettings (uid TEXT PRIMARY KEY, d TEXT NOT NULL, at INTEGER NOT NULL)')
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
  const from = env.MAIL_FROM;
  const subject = by ? 'CrankPulse: ' + byShort + ' wants to add you as a rider' : 'Your CrankPulse code: ' + code;
  const text = by
    ? by + ' wants to add you as a rider on their phone in CrankPulse. Your rides from that phone will be saved to your own CrankPulse account.\n\nIf that is OK, give them this code: ' + code + '\nIt works for ' + CODE_MINUTES + ' minutes. If you do not know them, ignore this email.'
    : 'Your CrankPulse sign-in code is ' + code + '.\nIt works for ' + CODE_MINUTES + ' minutes. If you did not ask for it, ignore this email.';
  if (env.EMAIL && from) { await env.EMAIL.send({ to, from, subject, text }); return true; }
  if (env.RESEND_API_KEY && from) {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ from, to: [to], subject, text }) });
    if (!r.ok) throw new Error('mail_' + r.status);
    return true;
  }
  return false;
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
    const token = rand(24), now = Date.now();
    await env.DB.prepare('INSERT INTO sessions (th, uid, device, created, last) VALUES (?1, ?2, ?3, ?4, ?4)').bind(await sha('tok:' + token), u.id, String(b.device || '').slice(0, 80), now).run();
    /* keep only the newest MAX_DEVICES phones */
    await env.DB.prepare('DELETE FROM sessions WHERE uid = ?1 AND th NOT IN (SELECT th FROM sessions WHERE uid = ?1 ORDER BY last DESC LIMIT ?2)').bind(u.id, MAX_DEVICES).run();
    return json({ ok: true, token, user: { id: u.id, email: u.email, name: u.name } });
  }
  if (op === 'logout' && request.method === 'POST') {
    const me = await who(request, env); if (me) await env.DB.prepare('DELETE FROM sessions WHERE th = ?1').bind(me.th).run();
    return json({ ok: true });
  }
  return json({ error: 'not_found' }, 404);
}

async function me(request, env, op) {
  const u = await who(request, env); if (!u) return json({ error: 'signed_out' }, 401);
  if (op === '' && request.method === 'GET') return json({ user: { id: u.id, email: u.email, name: u.name } });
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
  async fetch(request, env) {
    const url = new URL(request.url), p = url.pathname;
    await ready(env);
    if (p.startsWith('/api/auth/')) return auth(request, env, p.slice(10));
    if (p === '/api/me' || p.startsWith('/api/me/')) return me(request, env, p.slice(8));
    if (p === '/admin') {
      const h = { 'X-Frame-Options': 'DENY' };
      return request.method === 'POST' ? adminInstall(request, env) : res(ADMIN_PAGE, 'text/html; charset=utf-8', h);
    }
    const app = await loadApp(env.DB);
    if (p === '/api/health') {
      const g = await env.DB.prepare("SELECT v FROM appmeta WHERE k = 'ghlast'").first().catch(() => null);
      return json({ ok: !!app, app: APP_KIND, build: app ? app.build : null, label: app ? app.label : null, loader: LOADER, email: !!((env.RESEND_API_KEY || env.EMAIL) && env.MAIL_FROM), updater: g ? JSON.parse(g.v) : null });
    }
    if (!app) return res('<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><body style="font-family:-apple-system,sans-serif;text-align:center;padding:60px 20px;background:#0b0d0a;color:#fff"><h2>CrankPulse</h2><p>Almost ready. The first version is being installed. Try again in a minute.</p>', 'text/html; charset=utf-8');
    const frame = { 'X-Frame-Options': 'DENY' };
    if (p === '/' || p === '/index.html') {
      const etag = '"' + app.ver + '"';
      if (request.headers.get('If-None-Match') === etag) return new Response(null, { status: 304, headers: { ETag: etag, 'Cache-Control': 'no-cache' } });
      return res(app.html, 'text/html; charset=utf-8', Object.assign({ ETag: etag }, frame));
    }
    if (p === '/sw.js') return res(app.sw, 'application/javascript; charset=utf-8', { 'Service-Worker-Allowed': '/' });
    if (p === '/manifest.webmanifest') return res(app.manifest, 'application/manifest+json');
    if (p === '/icon.svg') return res(app.icon_svg, 'image/svg+xml');
    if (p === '/icon-192.png') return res(b64bytes(app.i192), 'image/png');
    if (p === '/icon-512.png') return res(b64bytes(app.i512), 'image/png');
    if (p === '/apple-touch-icon.png' || p === '/apple-touch-icon-precomposed.png') return res(b64bytes(app.apple), 'image/png');
    const f = app.files && app.files[p];
    if (f) return res(b64bytes(f.b64), f.type);
    return new Response('Not found', { status: 404 });
  }
};
