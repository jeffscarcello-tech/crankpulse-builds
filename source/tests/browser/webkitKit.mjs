// A small driver for WebKit (the engine Safari uses), through Ubuntu's WebKitGTK: apt-get install webkit2gtk-driver libwebkit2gtk-4.1-0 xvfb.
// It is not an iPhone (no iOS scrolling), but its layout, scroll limits and scroll snapping are WebKit's. Playwright has only Chromium here.
import { spawn } from 'node:child_process'; import http from 'node:http'; import fs from 'node:fs';
import { INIT } from './rideKit.mjs';
const MB = '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', DRV = '/usr/bin/WebKitWebDriver';
export const hasWebkit = () => fs.existsSync(MB) && fs.existsSync(DRV) && fs.existsSync('/usr/bin/Xvfb');
/* the app through a small proxy that adds the fake GPS and the sign-in before the app starts */
async function front(site, state, extra) {
  const pre = '<script>(' + INIT.toString() + ')();if(!localStorage.getItem("cp_state"))localStorage.setItem("cp_state",' + JSON.stringify(JSON.stringify(state)).replace(/</g, '\\u003c') + ');' + (extra || '') + '</script>';
  const s = http.createServer(async (q, r) => {
    const ch = []; for await (const c of q) ch.push(c);
    const a = await fetch(site.url + q.url, { method: q.method, headers: { 'content-type': q.headers['content-type'] || '', authorization: q.headers.authorization || '' }, body: ['GET', 'HEAD'].includes(q.method) ? undefined : Buffer.concat(ch) });
    let b = Buffer.from(await a.arrayBuffer()); const h = Object.fromEntries(a.headers); delete h['content-security-policy']; delete h['content-encoding']; delete h['content-length'];
    if (/text\/html/.test(h['content-type'] || '')) b = Buffer.from(b.toString('utf8').replace('<head>', () => '<head>' + pre));
    r.writeHead(a.status, h); r.end(b);
  });
  await new Promise(ok => s.listen(0, ok)); return { url: 'http://localhost:' + s.address().port, close: () => s.close() };
}
export async function openWebkit(site, state, w, h, extra) {
  const f = await front(site, state, extra), dn = 90 + Math.floor(Math.random() * 400), port = 20000 + Math.floor(Math.random() * 9000);
  const x = spawn('Xvfb', [':' + dn, '-screen', '0', '1400x1100x24'], { stdio: 'ignore' }); await new Promise(r => setTimeout(r, 700));
  const env = { ...process.env, DISPLAY: ':' + dn, GDK_BACKEND: 'x11', WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS: '1', LIBGL_ALWAYS_SOFTWARE: '1', NO_AT_BRIDGE: '1' }; for (const k of ['HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy', 'ALL_PROXY', 'all_proxy']) delete env[k];
  const d = spawn(DRV, ['--port=' + port], { env, stdio: 'ignore' }); await new Promise(r => setTimeout(r, 500));
  const req = (method, p, body) => new Promise((ok, bad) => { const q = http.request({ host: '127.0.0.1', port, path: p, method, headers: { 'content-type': 'application/json' } }, r => { let t = ''; r.on('data', c => t += c); r.on('end', () => { const j = JSON.parse(t || '{}'); if (j.value && j.value.error) bad(new Error(p + ' ' + j.value.error + ': ' + j.value.message)); else ok(j.value); }); }); q.on('error', bad); q.end(body ? JSON.stringify(body) : undefined); });
  const v = await req('POST', '/session', { capabilities: { alwaysMatch: { 'webkitgtk:browserOptions': { binary: MB, args: ['--automation'] } } } }); const S = '/session/' + v.sessionId;
  await req('POST', S + '/window/rect', { x: 0, y: 0, width: w, height: h });
  const P = {
    caps: v.capabilities, url: f.url,
    goto: u => req('POST', S + '/url', { url: u || f.url + '/' }),
    eval: (fn, ...args) => req('POST', S + '/execute/sync', { script: 'return (' + fn.toString() + ').apply(null, arguments)', args }),
    wait: ms => new Promise(r => setTimeout(r, ms)),
    /* one drag: points [[x, y], ...] over ms */
    drag: (pts, ms, type = 'touch') => req('POST', S + '/actions', { actions: [{ type: 'pointer', id: type, parameters: { pointerType: type }, actions: [{ type: 'pointerMove', duration: 0, x: Math.round(pts[0][0]), y: Math.round(pts[0][1]) }, { type: 'pointerDown', button: 0 }, ...pts.slice(1).map(p => ({ type: 'pointerMove', duration: Math.round(ms / (pts.length - 1)), x: Math.round(p[0]), y: Math.round(p[1]) })), { type: 'pointerUp', button: 0 }] }] }),
    shot: async file => fs.writeFileSync(file, Buffer.from(await req('GET', S + '/screenshot'), 'base64')),
    close: async () => { await req('DELETE', S).catch(() => {}); d.kill(); x.kill(); f.close(); }
  };
  return P;
}
