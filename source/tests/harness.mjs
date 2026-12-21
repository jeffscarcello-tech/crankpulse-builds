// Test harness: runs the REAL loader.js and updater.js against node:sqlite standing in for D1.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const wdir = path.join(here, '..', 'workers');
export function makeD1() {
  const db = new DatabaseSync(':memory:');
  const stmt = sql => { let args = []; const o = {
    bind(...a) { args = a; return o; },
    first() { try { return Promise.resolve(db.prepare(sql).get(...args) ?? null); } catch (e) { return Promise.reject(e); } },
    all() { try { return Promise.resolve({ results: db.prepare(sql).all(...args) }); } catch (e) { return Promise.reject(e); } },
    run() { try { db.prepare(sql).run(...args); return Promise.resolve({ success: true }); } catch (e) { return Promise.reject(e); } },
    _run() { db.prepare(sql).run(...args); } }; return o; };
  return { prepare: stmt, batch: async list => { for (const s of list) s._run(); return []; }, _db: db };
}
export async function load(name) { const src = fs.readFileSync(path.join(wdir, name), 'utf8'); const tmp = path.join(here, '.tmp-' + name.replace('.js', '') + '-' + Math.random().toString(36).slice(2) + '.mjs'); fs.writeFileSync(tmp, src); const m = await import(tmp); fs.unlinkSync(tmp); return m.default; }
/* fake GitHub for the updater: serves files from a directory map */
export function fakeGithub(files) {
  const real = globalThis.fetch;
  globalThis.fetch = async (u, o) => {
    const s = String(u);
    const m = /^https:\/\/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/[^/]+\/(.+?)\?/.exec(s);
    if (m) { const f = files[m[1]]; return f == null ? new Response('no', { status: 404 }) : new Response(f); }
    return real(u, o);
  };
  return () => { globalThis.fetch = real; };
}
export async function startSite(opts = {}) {
  const loader = await load('loader.js'), DB = makeD1();
  const env = Object.assign({ DB, DEV_CODES: '1', ADMIN_PASSWORD: 'pw' }, opts.env || {});
  const server = http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const r = new Request('http://' + (req.headers.host || 'localhost') + req.url, { method: req.method, headers: Object.assign({ 'CF-Connecting-IP': req.headers['x-test-ip'] || '1.1.1.1' }, req.headers), body: ['GET', 'HEAD'].includes(req.method) ? undefined : body, duplex: 'half' });
    try { const out = await loader.fetch(r, env, { waitUntil() {} }); res.writeHead(out.status, Object.fromEntries(out.headers)); res.end(Buffer.from(await out.arrayBuffer())); }
    catch (e) { res.writeHead(500); res.end(String(e && e.stack || e)); }
  });
  await new Promise(r => server.listen(opts.port || 0, r));
  return { url: 'http://localhost:' + server.address().port, env, DB, close: () => new Promise(r => server.close(r)) };
}
export async function installBuild(DB, dist) {
  const updater = await load('updater.js');
  const files = { 'test/build.txt': fs.readFileSync(path.join(dist, 'build.txt'), 'utf8'), 'test/app.json': fs.readFileSync(path.join(dist, 'app.json'), 'utf8') };
  const restore = fakeGithub(files);
  try { const waits = []; await updater.scheduled({}, { TEST_DB: DB }, { waitUntil: p => waits.push(p) }); await Promise.all(waits); } finally { restore(); }
}
