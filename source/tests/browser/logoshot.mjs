// Screenshots of the logo in the top bar (tabs) and on the LiveTrack family page. Run: node tests/browser/logoshot.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { startSite, installBuild } from '../harness.mjs'; import { openPhone, signIn } from './rideKit.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), DIST = path.join(here, '..', '..', '..', 'dist'), SHOTS = process.env.SHOTS || '/tmp/cp-shots'; fs.mkdirSync(SHOTS, { recursive: true });
const site = await startSite(); await installBuild(site.DB, DIST);
const browser = await chromium.launch(); let fails = 0;
for (const [w, h] of [[375, 667], [393, 852], [430, 932], [852, 393]]) for (const theme of ['light', 'dark', 'night']) {
  const st = await signIn(site, 'logo' + w + theme + '@x.test', '9.9.' + w % 250 + '.' + theme.length); st.theme = theme;
  const { ctx, page, errs } = await openPhone(browser, site, st, w, h);
  await page.goto(site.url + '/'); await page.waitForSelector('.top .tlogo');
  const r = await page.evaluate(() => { const i = document.querySelector('.top .tlogo'), t = document.querySelector('.top h1'), b = i.getBoundingClientRect(), tb = t.getBoundingClientRect(); return { ok: i.complete && i.naturalWidth > 0, w: b.width, mid: Math.abs((b.top + b.bottom) / 2 - (tb.top + tb.bottom) / 2), right: document.querySelector('.top').getBoundingClientRect().right <= innerWidth + 1 }; });
  const good = r.ok && r.w === 34 && r.mid < 3 && r.right && !errs.length; if (!good) fails++;
  console.log((good ? 'ok   ' : 'FAIL ') + w + 'x' + h + ' ' + theme + ' ' + JSON.stringify(r) + (errs.length ? ' ' + errs : ''));
  if (w === 393) await page.screenshot({ path: SHOTS + '/logo-top-' + theme + '.png', clip: { x: 0, y: 0, width: w, height: 120 } });
  if (w === 852 && theme === 'dark') await page.screenshot({ path: SHOTS + '/logo-top-landscape.png', clip: { x: 0, y: 0, width: w, height: 90 } });
  await ctx.close();
}
console.log(fails ? fails + ' FAILED' : 'all ok'); await browser.close(); site.close && site.close(); process.exit(fails ? 1 : 0);
