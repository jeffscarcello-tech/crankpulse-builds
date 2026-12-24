// Builds dist/app.json + dist/build.txt for the CrankPulse auto-updater.  Run: node source/build.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url)), out = process.env.CP_OUT || path.join(here, '..', 'dist');
fs.mkdirSync(out, { recursive: true });
const v = JSON.parse(fs.readFileSync(path.join(here, 'version.json'), 'utf8'));
const build = process.env.CP_BUILD || v.build, label = process.env.CP_LABEL || v.label;   // overrides are for tests only
if (!/^[A-Za-z0-9._-]{3,40}$/.test(build)) throw new Error('bad build name');
if (/['"]/.test(label)) throw new Error('no quotes in label');
const sub = t => t.replaceAll('__BUILD__', build).replaceAll('__LABEL__', label);
const read = f => fs.readFileSync(path.join(here, f), 'utf8');
const MODULES = ['util', 'geo', 'gatt', 'recorder', 'export', 'training', 'store', 'fields', 'ble', 'map', 'coach', 'ride', 'history', 'share', 'year', 'goals', 'badges', 'riders', 'welcome', 'firstrun', 'progress', 'segments', 'teams', 'teamplan', 'nav', 'routes', 'guide', 'live', 'safety', 'helpers', 'precheck', 'pack', 'area', 'ghost', 'outside','offmap','radar', 'family', 'passkey', 'strava', 'help', 'bikeart', 'avatar', 'profile', 'care', 'app'];
/* text size (Settings, Look): sizes up to 26px grow with --ts, which is 1 unless Large or Largest is chosen */
const grow = t => t.replace(/font-size:(\d+(?:\.\d+)?)px/g, (m, n) => (+n <= 26 ? 'font-size:calc(' + n + 'px*var(--ts,1))' : m));
const js = grow(MODULES.map(m => read('js/' + m + '.js')).join('\n'));
if (/<\/script/i.test(js)) throw new Error('script end tag inside js');
const html = sub(grow(read('index.html')).replace('/*__JS__*/', () => js)), sw = sub(read('sw.js')), svg = read('icon.svg');
if (/__BUILD__|__LABEL__/.test(html + sw)) throw new Error('placeholder left');
const browser = await chromium.launch();
async function png(size, square) {
  const s = square ? svg.replace(/ rx="112"/, '') : svg;
  const pg = await browser.newPage({ viewport: { width: size, height: size } });
  await pg.setContent(`<body style="margin:0;background:transparent"><div style="width:${size}px;height:${size}px">${s.replace('<svg ', `<svg width="${size}" height="${size}" `)}</div>`);
  const b = await pg.screenshot({ omitBackground: !square, clip: { x: 0, y: 0, width: size, height: size } });
  await pg.close(); return b.toString('base64');
}
const manifest = JSON.stringify({ name: 'CrankPulse', short_name: 'CrankPulse', start_url: '/', scope: '/', display: 'standalone', background_color: '#0b0d0a', theme_color: '#0b0d0a',
  icons: [{ src: `/icon-192.png?v=${build}`, sizes: '192x192', type: 'image/png' }, { src: `/icon-512.png?v=${build}`, sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] });
const app = { app: 'crankpulse', build, label, html, sw, manifest, icon_svg: svg, i192: await png(192), i512: await png(512, true), apple: await png(180, true),
  files: Object.fromEntries([['/leaflet.js', 'leaflet.js', 'application/javascript'], ['/leaflet.css', 'leaflet.css', 'text/css'],
    /* the map that can be saved for offline: MapLibre (draws OpenFreeMap's free map) inside Leaflet; loaded only when a map is shown */
    ['/maplibre-gl.mjs', 'maplibre-gl.mjs', 'text/javascript'], ['/maplibre-gl-worker.mjs', 'maplibre-gl-worker.mjs', 'text/javascript'], ['/maplibre-gl.css', 'maplibre-gl.css', 'text/css'],
    ['/leaflet-maplibre-gl.js', 'leaflet-maplibre-gl.js', 'application/javascript'], ['/map-licenses.txt', 'map-licenses.txt', 'text/plain']]
    .map(([k, f, t]) => [k, { type: t + '; charset=utf-8', text: fs.readFileSync(path.join(here, 'vendor', f), 'utf8') }])) };
await browser.close();
/* plain ASCII only (other characters as \uXXXX): the updater stores the file in 50,000-character parts, and an emoji cut
   in half at a part boundary would make its read-back check fail and the install be refused */
const asciiJson = JSON.stringify(app).replace(/[\u007f-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
if (JSON.stringify(JSON.parse(asciiJson)) !== JSON.stringify(app)) throw new Error('app.json escape check failed');
fs.writeFileSync(path.join(out, 'app.json'), asciiJson);
fs.writeFileSync(path.join(out, 'build.txt'), build + '\n');
console.log('built', build, label, JSON.stringify(app).length, 'bytes');
