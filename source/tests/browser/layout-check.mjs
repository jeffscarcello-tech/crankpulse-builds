/* Layout checker for any phone web app (Playwright, Chromium). No app code inside: give it a page and a list of screens.
     import { tour } from './layout-check.mjs';
     await tour({ browser, open: async size => page, screens: [{ name: 'Home', go: async page => {} }], themes: ['light', 'dark'], setTheme: async (page, t) => {}, dialog: '#sheet', out: '/tmp/shots' });
   Finds: things off the side, words cut off or running out of their button, buttons that overlap, buttons under something else, uneven button
   rows, labels off centre, things under the notch or home bar, small tap targets, buttons with no name, weak contrast. */
import fs from 'node:fs'; import path from 'node:path';

export const SIZES = [['small', 320, 568], ['375', 375, 667], ['393', 393, 852], ['430', 430, 932], ['393 sideways', 852, 393], ['computer', 1280, 800]];

/* runs inside the page. o: { dialog, ignore, rowsIgnore, pages, insets: {t,b,l,r} } ; returns [{ kind, what }] */
export function inPage(o) {
  const out = [], vw = document.documentElement.clientWidth, vh = innerHeight, seen = new Set(), CTL = 'button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab]';
  const add = (kind, what) => { const k = kind + what; if (!seen.has(k)) { seen.add(k); out.push({ kind, what }); } };
  const words = e => (e.getAttribute && e.getAttribute('aria-label') || e.textContent || e.placeholder || e.value || '').trim().replace(/\s+/g, ' ').slice(0, 34);
  const nm = e => '"' + words(e) + '" (' + e.tagName.toLowerCase() + (e.id ? '#' + e.id : typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/)[0] : '') + ')';
  /* swiped screens lie side by side: only the one mostly in view counts */
  const away = new Map(), parked = e => { const g = o.pages && e.closest(o.pages); if (!g) return false; if (!away.has(g)) { const b = g.getBoundingClientRect(); away.set(g, Math.min(b.right, vw) - Math.max(b.left, 0) < b.width / 2); } return away.get(g); };
  const skip = e => (o.ignore && e.closest(o.ignore)) || parked(e);
  const shown = e => { if (e.checkVisibility && !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false; const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
  const fixedOf = e => { for (let x = e; x && x !== document.documentElement; x = x.parentElement) { const p = getComputedStyle(x).position; if (p === 'fixed' || p === 'sticky') return x; } return null; };
  /* inside something you can scroll (that is not the page): its content may lie outside on purpose */
  const scroller = (e, axis) => { for (let x = e.parentElement; x && x !== document.body && x !== document.documentElement; x = x.parentElement) { const c = getComputedStyle(x), v = axis === 'x' ? c.overflowX : c.overflowY; if ((v === 'auto' || v === 'scroll') && (axis === 'x' ? x.scrollWidth > x.clientWidth + 1 : x.scrollHeight > x.clientHeight + 1)) return x; } return null; };
  const open = o.dialog ? [...document.querySelectorAll(o.dialog)].filter(shown).pop() : null, scope = open || document.body;
  const inside = [...scope.querySelectorAll('*')].filter(e => !skip(e) && shown(e)), ctls = inside.filter(e => e.matches(CTL));

  /* 1. off the side */
  if (document.scrollingElement.scrollWidth > vw + 1) add('sideways', 'the page scrolls sideways (' + document.scrollingElement.scrollWidth + ' of ' + vw + ')');
  inside.forEach(e => { const b = e.getBoundingClientRect(); if ((b.right > vw + 1 || b.left < -1) && !e.closest('svg svg, svg *') && !scroller(e, 'x') && (words(e) || e.matches(CTL + ',img,svg'))) { if (![...e.children].some(c => c.getBoundingClientRect().right > vw + 1 || c.getBoundingClientRect().left < -1)) add('off the side', nm(e) + ' ' + Math.round(b.left) + ' to ' + Math.round(b.right)); } });

  /* 2. words cut off, or running out of their button */
  const texts = [], tw = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT); let n;
  while ((n = tw.nextNode())) {
    const e = n.parentElement; if (!n.textContent.trim() || skip(e) || !shown(e) || e.closest('svg,script,style,select,textarea')) continue;
    const r = document.createRange(); r.selectNodeContents(n); const rects = [...r.getClientRects()].filter(x => x.width > 1 && x.height > 1); if (!rects.length) continue;
    const L = Math.min(...rects.map(x => x.left)), R = Math.max(...rects.map(x => x.right)), T = Math.min(...rects.map(x => x.top)), B = Math.max(...rects.map(x => x.bottom)), one = rects[0].height; texts.push({ e, n, rects });
    const btn = e.closest('button,.btn,[role=button]'); let dots = false; for (let x = e; x && x !== btn; x = x.parentElement) if (getComputedStyle(x).textOverflow === 'ellipsis') dots = true; if (btn && !dots) { const b = btn.getBoundingClientRect(); if (L < b.left - 1 || R > b.right + 1 || T < b.top - one * .25 || B > b.bottom + one * .25) add('words out of button', nm(btn)); }
    for (let x = e; x && x !== document.body; x = x.parentElement) {
      const c = getComputedStyle(x), b = x.getBoundingClientRect(), cutX = /hidden|clip/.test(c.overflowX), cutY = /hidden|clip/.test(c.overflowY);
      if (c.textOverflow === 'ellipsis' || (c.webkitLineClamp && c.webkitLineClamp !== 'none')) { if (cutX && x.scrollWidth > x.clientWidth + 1 && x.matches('button,h1,h2,h3,[role=button]')) add('shortened', nm(x) + ' ends in dots'); break; }
      if (cutX && (R > b.right + 1.5 || L < b.left - 1.5)) { add('words cut off', '"' + n.textContent.trim().slice(0, 40) + '" in ' + nm(x).slice(-30)); break; }
      if (cutY && (B > b.bottom + one * .25 || T < b.top - one * .25)) { add('words cut off', '"' + n.textContent.trim().slice(0, 40) + '" (top or bottom)'); break; }
      if (/auto|scroll/.test(c.overflowX + c.overflowY)) break;
      if (c.position === 'fixed') break;
    }
  }
  ctls.filter(e => /^(INPUT|SELECT)$/.test(e.tagName) && !/range|checkbox|radio|color|file/.test(e.type)).forEach(e => { if (e.tagName === 'INPUT' && e.scrollWidth > e.clientWidth + 2 && document.activeElement !== e) add('words cut off', 'in the box ' + nm(e)); });

  /* 3. overlapping buttons and overlapping words (only things in the same layer; nested ones are fine) */
  const hitBox = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2, layer = new Map(); const lay = e => { if (!layer.has(e)) layer.set(e, fixedOf(e)); return layer.get(e); };
  /* what is really visible of a box: cut to the boxes around it that hide or scroll */
  const seenBox = (e, b) => { let from = e; if (!b) { b = e.getBoundingClientRect(); from = e.parentElement; } let l = b.left, t = b.top, r = b.right, m = b.bottom; for (let x = from; x && x !== document.body; x = x.parentElement) { const c = getComputedStyle(x); if (/hidden|clip|auto|scroll/.test(c.overflowX + c.overflowY)) { const q = x.getBoundingClientRect(); l = Math.max(l, q.left); t = Math.max(t, q.top); r = Math.min(r, q.right); m = Math.min(m, q.bottom); } } return { left: l, top: t, right: r, bottom: m, height: m - t, width: r - l }; };
  const boxes = ctls.map(e => [e, seenBox(e)]);
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) { const [a, p] = boxes[i], [b, q] = boxes[j]; if (a.contains(b) || b.contains(a) || !hitBox(p, q) || lay(a) !== lay(b)) continue; if ((a.labels && [...a.labels].some(l => l.contains(b))) || (b.labels && [...b.labels].some(l => l.contains(a)))) continue; add('overlap', nm(a) + ' and ' + nm(b)); }
  /* letters fill only the middle of their box; big digits have a lot of empty space above and below */
  const ink = p => ({ left: p.left, right: p.right, top: p.top + p.height * .2, bottom: p.bottom - p.height * .2, height: p.height * .6 });
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) { const a = texts[i], b = texts[j]; if (a.e === b.e || a.e.contains(b.e) || b.e.contains(a.e) || lay(a.e) !== lay(b.e)) continue; if (a.rects.map(ink).some(p => b.rects.map(ink).some(q => Math.min(p.right, q.right) - Math.max(p.left, q.left) > 3 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > Math.min(p.height, q.height) * .35)) && !scroller(a.e, 'y') && !scroller(b.e, 'y')) add('overlap', 'words "' + a.n.textContent.trim().slice(0, 24) + '" and "' + b.n.textContent.trim().slice(0, 24) + '"'); }

  /* 4. rows of buttons: same size, same line. 5. labels in the middle */
  new Set(ctls.map(e => e.parentElement)).forEach(p => { const c = getComputedStyle(p); if (!/flex|grid/.test(c.display) || (o.rowsIgnore && p.closest(o.rowsIgnore)) || /auto|scroll/.test(c.overflowX)) return; const k = [...p.children].filter(shown); if (k.length < 2 || !k.every(x => x.matches('button,.btn,input,select'))) return;
    const lines = {}; k.forEach(x => { const b = x.getBoundingClientRect(), y = Math.round((b.top + b.height / 2) / 8); (lines[y] = lines[y] || []).push(b); }); /* a small icon button next to a wide one is a list row, not a row of buttons */ Object.values(lines).forEach(l => { if (l.length < 2 || l.some(b => b.width <= 60 && b.height <= 60)) return; const d = f => Math.max(...l.map(f)) - Math.min(...l.map(f)); if ((c.flexWrap !== 'wrap' && d(b => b.width) > 1.5) || d(b => b.height) > 1.5)   /* chips that wrap may differ in width */
      add('uneven row', k.map(words).join(' | ').slice(0, 70) + ': ' + l.map(b => Math.round(b.width) + 'x' + Math.round(b.height)).join(', ')); }); });
  ctls.filter(e => e.matches('button,.btn')).forEach(e => { const c = getComputedStyle(e); if (c.textAlign !== 'center' || (/flex/.test(c.display) && !/center/.test(c.justifyContent)) || !e.textContent.trim()) return; const r = document.createRange(); r.selectNodeContents(e); const t = r.getBoundingClientRect(), b = e.getBoundingClientRect(), d = (t.left + t.right) / 2 - (b.left + b.right) / 2; if (Math.abs(d) > 3) add('off centre', nm(e) + ' by ' + Math.round(d)); });

  /* 6. size, name, contrast */
  ctls.forEach(e => { const b = e.getBoundingClientRect(), lab = e.closest('label'), q = lab ? lab.getBoundingClientRect() : b; if (!(words(e) || e.title || (e.labels && e.labels.length))) add('no name', nm(e)); if ((e.tagName === 'A' && getComputedStyle(e).display === 'inline') || e.type === 'range') return; const mx = b.left + b.width / 2, my = b.top + b.height / 2, run = (dx, dy) => { let k = 1; for (const g of [1, -1]) for (let d = 1; d < 40; d++) { const h = document.elementFromPoint(mx + dx * d * g, my + dy * d * g); if (!h || (h !== e && !e.contains(h))) break; k++; } return k; };   // a tap area may be drawn bigger than the button
    const wide = Math.max(b.width, q.width) >= 43.5 || run(1, 0) >= 43, tall = Math.max(b.height, q.height) >= 43.5 || run(0, 1) >= 43; if (!wide || !tall) add('small to tap', nm(e) + ' ' + Math.round(b.width) + 'x' + Math.round(b.height)); });
  const rgb = c => { const m = /^rgba?\(([^)]+)\)$/.exec(c); return m ? m[1].split(/[ ,/]+/).map(Number) : null; }, lum = m => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(m[0]) + .7152 * f(m[1]) + .0722 * f(m[2]); };
  texts.forEach(({ e, n }) => { if (e.closest(':disabled,[aria-disabled=true]')) return; const c = getComputedStyle(e), f = rgb(c.color); let g = null; for (let x = e; x; x = x.parentElement) { const s = getComputedStyle(x); if (s.backgroundImage !== 'none' || +s.opacity < .95) return; const m = rgb(s.backgroundColor); if (!m) return; if (m.length < 4 || m[3] > .95) { g = m; break; } if (m[3] > .05) return; } g = g || [255, 255, 255]; if (!f || (f.length > 3 && f[3] < .95)) return;
    const a = lum(f), b = lum(g), k = (Math.max(a, b) + .05) / (Math.min(a, b) + .05), s = parseFloat(c.fontSize), big = s >= 24 || (s >= 18.6 && +c.fontWeight >= 700); if (k < (big ? 3 : 4.5)) add('hard to read', '"' + n.textContent.trim().slice(0, 30) + '" contrast ' + k.toFixed(2)); });

  /* 7. notch, home bar, side notch: fixed things, and the top of the page before scrolling */
  const I = o.insets; if (I) { const test = (e, b) => { const f = lay(e); if (scroller(e, 'y')) return; if (b.bottom <= 0 || b.top >= vh || b.width <= 1 || b.height <= 1) return; if ((f || scrollY < 1) && b.top < I.t - 1) add('under the notch', nm(e)); if (f && b.bottom > vh - I.b + 1) add('under the home bar', nm(e)); if (b.left < I.l - 1 || b.right > vw - I.r + 1) add('under the side notch', nm(e)); }; ctls.forEach(e => { test(e, seenBox(e)); }); texts.forEach(t => t.rects.forEach(b => test(t.e, seenBox(t.e, b)))); }

  /* 8. covered: bring each button to the middle, then see what is really there. Messages that let taps through still count: they hide the words */
  const st = document.createElement('style'); st.textContent = '*{pointer-events:auto!important;scroll-behavior:auto!important;scroll-snap-type:none!important}'; const at = [scrollX, scrollY], moved = []; document.head.append(st);
  ctls.forEach(e => { if (e.disabled) return; const box = scroller(e, 'y') || scroller(e, 'x'); if (box && !moved.some(m => m[0] === box)) moved.push([box, box.scrollTop, box.scrollLeft]); const b0 = e.getBoundingClientRect(); if (!fixedOf(e) || box) { if (b0.top < 90 || b0.bottom > vh - 120 || box) e.scrollIntoView({ block: 'center', inline: 'nearest' }); }
    const b = e.getBoundingClientRect(); for (const fx of [.5, .15, .85]) { const x = b.left + b.width * fx, y = b.top + b.height / 2; if (x < 0 || x >= vw || y < 0 || y >= vh) { if (fx === .5 && (y < 0 || y >= vh)) { add('cannot be reached', nm(e)); break; } continue; } const h = document.elementFromPoint(x, y); if (!h || h === e || e.contains(h) || h.contains(e) || (e.labels && [...e.labels].some(l => l.contains(h)))) continue; if (skip(h)) continue; add('covered', nm(e) + ' by ' + nm(h)); break; } });
  moved.forEach(([x, t, l]) => { x.scrollTop = t; x.scrollLeft = l; }); scrollTo(at[0], at[1]); st.remove();
  return out;
}

/* a real notch: Chromium fills env(safe-area-inset-*) itself, so the app's own CSS is what gets tested */
const NOTCH = { t: 59, b: 34, l: 0, r: 0 }, SIDE = { t: 0, b: 21, l: 59, r: 59 };
async function insets(page, i) { page.__lc = page.__lc || await page.context().newCDPSession(page); await page.__lc.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: i.t, topMax: i.t, bottom: i.b, bottomMax: i.b, left: i.l, leftMax: i.l, right: i.r, rightMax: i.r } }); }

export async function checkPage(page, o = {}) { return page.evaluate(inPage, { dialog: o.dialog, ignore: o.ignore, rowsIgnore: o.rowsIgnore, pages: o.pages, insets: o.insets || null }); }

/* every screen, every size, every theme. allow: [/regex/] for findings that are right on purpose (write down why) */
export async function tour({ browser, open, screens, sizes = SIZES, themes = ['light', 'dark'], setTheme, dialog = 'dialog[open],[aria-modal=true],[role=dialog]', ignore, rowsIgnore, pages, allow = [], out, notch = true, settle = 150, log = console.log }) {
  const found = new Map(), shots = []; let looks = 0, errors = [];
  if (out) fs.mkdirSync(out, { recursive: true });
  const page = await open(sizes[0]); page.on('pageerror', e => errors.push(String(e)));
  for (const s of screens) {
    await page.setViewportSize({ width: 393, height: 852 }); await s.go(page); await page.waitForTimeout(settle);
    for (const t of themes) { if (setTheme) await setTheme(page, t); else await page.emulateMedia({ colorScheme: t });
      for (const [name, w, h] of sizes) {
        await page.setViewportSize({ width: w, height: h }); await insets(page, { t: 0, b: 0, l: 0, r: 0 }); await page.waitForTimeout(settle); const phone = w < 1000, i = w > h ? SIDE : NOTCH;
        const runs = [[null, '']]; if (notch && phone && w !== 320 && w !== 375) runs.push([i, ' with notch']);   // the small iPhones have none
        for (const [ins, tag] of runs) { if (ins) { await insets(page, ins); await page.waitForTimeout(settle); } looks++;
          for (const f of await checkPage(page, { dialog, ignore, rowsIgnore, pages, insets: ins })) { const line = f.kind + ': ' + f.what; if (allow.some(r => r.test(line))) continue; const k = s.name + ' | ' + line.replace(/\d+(\.\d+)?/g, '#'); if (!found.has(k)) found.set(k, { screen: s.name, line, where: [] }); found.get(k).where.push(name + ' ' + t + tag); }
          if (out && (ins || !phone || w <= 375)) { const f = path.join(out, (s.name + '-' + name + '-' + t).replace(/\W+/g, '-') + '.png'); await page.screenshot({ path: f }); shots.push({ f, s: s.name, t, name, w, h }); } }
        await insets(page, { t: 0, b: 0, l: 0, r: 0 });
      } }
  }
  if (out) await sheets(browser, shots, out);
  const list = [...found.values()]; list.forEach(f => log('FAIL ' + f.screen + ': ' + f.line + '   [' + f.where.slice(0, 3).join(', ') + (f.where.length > 3 ? ' +' + (f.where.length - 3) : '') + ']')); errors.forEach(e => log('FAIL page error: ' + e));
  log(screens.length + ' screens, ' + looks + ' looks, ' + (list.length + errors.length) + ' problems'); return { list, errors, looks, shots };
}
/* one picture per size and theme with all screens side by side, for looking at by eye */
async function sheets(browser, shots, out) {
  const groups = {}; shots.forEach(s => { (groups[s.name + ' ' + s.t] = groups[s.name + ' ' + s.t] || []).push(s); });
  for (const [g, all] of Object.entries(groups)) for (let i = 0; i * 8 < all.length; i++) { const part = all.slice(i * 8, i * 8 + 8), p = await browser.newPage({ viewport: { width: 1640, height: 900 } });
    await p.setContent('<body style="margin:0;background:#a3a;font:700 16px sans-serif;color:#fff;display:flex;flex-wrap:wrap;gap:10px;padding:10px">' + part.map(s => '<div style="width:' + (s.w > s.h ? 795 : 390) + 'px">' + s.s.replace(/</g, '') + '<br><img style="width:100%" src="data:image/png;base64,' + fs.readFileSync(s.f).toString('base64') + '"></div>').join('')); await p.screenshot({ path: path.join(out, 'sheet-' + g.replace(/\W+/g, '-') + '-' + (i + 1) + '.png'), fullPage: true }); await p.close(); }
}
