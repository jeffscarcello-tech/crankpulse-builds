/* CrankPulse bike art: the rider's own cartoon bike, drawn from side on next to their look. No photos.
   A look carries bikeType, bikeColor (list position), bikeAcc (a useful extra) and bikeFun (a fun extra); fix() checks each
   against the lists below, so a look from another phone can only ever pick from these. */
(function (root) {
  const CP = root.CP = root.CP || {};
  const TYPES = [['road', 'Road'], ['gravel', 'Gravel'], ['mtb', 'Mountain'], ['fat', 'Fat bike'], ['bmx', 'BMX'], ['cruiser', 'Cruiser'], ['kids', 'Kids bike'], ['ebike', 'E-bike'], ['chopper', 'Chopper'], ['none', 'No bike']];
  const COLORS = [['Red', '#e5242f'], ['Orange', '#ff8a2b'], ['Sunny', '#ffd23f'], ['Lime', '#8fe03a'], ['Mint', '#7fe8c0'], ['Teal', '#19c5b5'], ['Electric blue', '#2f7bff'], ['Purple', '#8c4dff'], ['Hot pink', '#ff4fa3'], ['Black', '#2b2933'], ['White', '#f5f3f0'], ['Chrome', '#c3c9d2'], ['Gold', '#d9a520'], ['Rainbow', 'rainbow']];
  const RAIN = ['#e5242f', '#ff8a2b', '#ffd23f', '#8fe03a', '#2f7bff', '#8c4dff'];
  const ACCS = [['none', 'None'], ['bottle', 'Water bottle'], ['light', 'Front light'], ['bell', 'Bell'], ['basket', 'Basket'], ['rack', 'Rack and bag'], ['fenders', 'Mudguards'], ['mirror', 'Mirror']];
  const FUNS = [['none', 'None'], ['streamers', 'Streamers'], ['flag', 'Tall flag'], ['flames', 'Flames'], ['stars', 'Stars'], ['beads', 'Spoke beads'], ['pup', 'Puppy in basket'], ['kitty', 'Kitty in basket'], ['unicorn', 'Unicorn horn'], ['rocket', 'Rocket'], ['eyes', 'Googly eyes'], ['fairy', 'Fairy lights'], ['horn', 'Clown horn'], ['wings', 'Wings'], ['bolts', 'Lightning bolts'], ['trophy', 'Trophy']];
  /* earned with levels and badges (js/badges.js): never picked by Random */
  const REWARD = ['wings', 'bolts', 'trophy'];
  /* the rider's main bike from the profile gives the first bike in a new look */
  const FROM_PROFILE = { road: 'road', gravel: 'gravel', mtb: 'mtb', hybrid: 'cruiser', ebike: 'ebike', kids: 'kids' };
  const one = (v, arr, d) => (arr.some(x => x[0] === v) ? v : d);
  function fix(l, base) {
    l = l && typeof l === 'object' ? l : {}; base = base || {};
    const c = parseInt(l.bikeColor, 10);
    return Object.assign(base, { bikeType: one(l.bikeType, TYPES, 'road'), bikeColor: isNaN(c) ? 6 : Math.max(0, Math.min(COLORS.length - 1, c)), bikeAcc: one(l.bikeAcc, ACCS, 'none'), bikeFun: one(l.bikeFun, FUNS, 'none') });
  }
  const f1 = n => Math.round(n * 10) / 10;
  const P = (x, y) => f1(x) + ' ' + f1(y);
  const OUT = '#1d1b22';

  /* shape of each kind: wheel radius, wheelbase, tyre width, bars, frame */
  function geo(t) {
    const g = { R: 30, W: 100, tw: 3.2, bar: 'drop', frame: 'diamond', Rf: 0 };
    if (t === 'gravel') Object.assign(g, { tw: 4.6, bar: 'flare' });
    if (t === 'mtb') Object.assign(g, { tw: 6, bar: 'flat', frame: 'slope', W: 102 });
    if (t === 'fat') Object.assign(g, { R: 31, tw: 10, bar: 'flat', frame: 'slope', W: 106 });
    if (t === 'bmx') Object.assign(g, { R: 20, W: 72, tw: 5, bar: 'riser', frame: 'bmx' });
    if (t === 'cruiser') Object.assign(g, { tw: 6, bar: 'swept', frame: 'curve', W: 104 });
    if (t === 'kids') Object.assign(g, { R: 18, W: 62, tw: 4.4, bar: 'riser', frame: 'kid' });
    if (t === 'ebike') Object.assign(g, { tw: 5, bar: 'swept', frame: 'slope', W: 104 });
    if (t === 'chopper') Object.assign(g, { R: 27, Rf: 24, W: 134, tw: 6, bar: 'ape', frame: 'chopper' });
    if (!g.Rf) g.Rf = g.R;
    return g;
  }

  /* the bike alone, rear hub at x=0, ground at y=0, facing right */
  function bikeMarkup(look) {
    const L = fix(look), t = L.bikeType; if (t === 'none') return '';
    const g = geo(t), s = g.R / 30, R = g.R, Rf = g.Rf, W = g.W, tw = g.tw;
    const col = COLORS[L.bikeColor][1], rain = col === 'rainbow', C = i => (rain ? RAIN[i % RAIN.length] : col);
    const dark = col === '#2b2933', tubeW = (t === 'fat' || t === 'ebike' ? 5.2 : t === 'kids' ? 4 : 4.4) * Math.max(0.8, s);
    const RH = [0, -R], FH = [W, -Rf];
    let BB = [0.42 * W, -R + 5 * s], SC = [0.33 * W, -R - 44 * s], HT = [0.79 * W, -R - 42 * s], HB = [0.84 * W, -R - 24 * s];
    if (g.frame === 'slope') { SC = [0.35 * W, -R - 36 * s]; HT = [0.78 * W, -R - 44 * s]; HB = [0.83 * W, -R - 24 * s]; }
    if (g.frame === 'bmx') { BB = [0.45 * W, -R + 3]; SC = [0.36 * W, -R - 26]; HT = [0.76 * W, -R - 36]; HB = [0.8 * W, -R - 22]; }
    if (g.frame === 'kid') { BB = [0.44 * W, -R + 2]; SC = [0.34 * W, -R - 28]; HT = [0.76 * W, -R - 32]; HB = [0.8 * W, -R - 20]; }
    if (g.frame === 'curve') { SC = [0.3 * W, -R - 40 * s]; HT = [0.74 * W, -R - 46 * s]; HB = [0.79 * W, -R - 28 * s]; }
    if (g.frame === 'chopper') { BB = [0.3 * W, -R + 4]; SC = [0.22 * W, -R - 30]; HT = [0.6 * W, -R - 46]; HB = [0.63 * W, -R - 32]; }
    const out = [];
    const tube = (d, i, w) => { out.push('<path d="' + d + '" fill="none" stroke="' + OUT + '" stroke-width="' + f1((w || tubeW) + 2.2) + '" stroke-linecap="round" stroke-linejoin="round"/>'); out.push('<path d="' + d + '" fill="none" stroke="' + C(i) + '" stroke-width="' + f1(w || tubeW) + '" stroke-linecap="round" stroke-linejoin="round"/>'); };
    const line = (a, b) => 'M' + P(a[0], a[1]) + ' L' + P(b[0], b[1]);
    const quad = (a, c, b) => 'M' + P(a[0], a[1]) + ' Q' + P(c[0], c[1]) + ' ' + P(b[0], b[1]);

    /* wheels */
    function wheel(x, r, back) {
      const y = -r, sp = [];
      for (let i = 0; i < (t === 'bmx' || t === 'kids' ? 6 : 10); i++) { const a = i * Math.PI / (t === 'bmx' || t === 'kids' ? 3 : 5); sp.push('M' + P(x, y) + ' L' + P(x + Math.cos(a) * (r - tw), y + Math.sin(a) * (r - tw))); }
      let w = '<g class="wh">';
      if (L.bikeAcc === 'fenders' || t === 'cruiser') w += '<path d="M' + P(x + (back ? -r - 3 : -r * 0.2), y + (back ? 2 : -r - 2)) + ' A' + P(r + 4, r + 4) + ' 0 0 1 ' + P(x + (back ? r * 0.3 : r + 3), y + (back ? -r - 2 : 3)) + '" fill="none" stroke="' + (t === 'cruiser' ? C(4) : '#3a3842') + '" stroke-width="3" stroke-linecap="round"/>';
      w += '<path d="' + sp.join(' ') + '" stroke="#c9ced6" stroke-width="0.8"/>';
      if (L.bikeFun === 'beads') for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 + 0.3, rr = r * 0.55; w += '<circle cx="' + f1(x + Math.cos(a) * rr) + '" cy="' + f1(y + Math.sin(a) * rr) + '" r="2.6" fill="' + RAIN[i % 6] + '"/>'; }
      w += '<circle cx="' + f1(x) + '" cy="' + f1(y) + '" r="' + f1(r - tw / 2) + '" fill="none" stroke="#24222a" stroke-width="' + f1(tw) + '"/>';
      if (t === 'mtb' || t === 'fat') w += '<circle cx="' + f1(x) + '" cy="' + f1(y) + '" r="' + f1(r) + '" fill="none" stroke="#24222a" stroke-width="2.2" stroke-dasharray="2 2.6"/>';
      if (t === 'cruiser' || t === 'chopper') w += '<circle cx="' + f1(x) + '" cy="' + f1(y) + '" r="' + f1(r - tw + 1.5) + '" fill="none" stroke="#f5f3f0" stroke-width="1.6"/>';
      if (t === 'gravel') w += '<circle cx="' + f1(x) + '" cy="' + f1(y) + '" r="' + f1(r - tw + 1.2) + '" fill="none" stroke="#c8a26b" stroke-width="1.4"/>';
      w += '<circle cx="' + f1(x) + '" cy="' + f1(y) + '" r="' + f1(r - tw - 0.6) + '" fill="none" stroke="' + (rain ? '#c9ced6' : t === 'bmx' ? C(1) : '#8d939c') + '" stroke-width="1.5"/>';
      w += '<circle cx="' + f1(x) + '" cy="' + f1(y) + '" r="' + (back && t === 'ebike' ? 5.5 : 2.6) + '" fill="#4a4852" stroke="' + OUT + '" stroke-width="1"/>';
      return w + '</g>';
    }
    if (L.bikeFun === 'flag') { const fx = RH[0] - 6, top = -R - 120 * Math.max(0.8, s); out.push('<path d="M' + P(fx, -R) + ' L' + P(fx, top) + '" stroke="#4a4852" stroke-width="1.6"/><path d="M' + P(fx, top) + ' l22 6 l-22 8 z" fill="#ff8a2b" stroke="' + OUT + '" stroke-width="1"/>'); }
    out.push(wheel(RH[0], R, true), wheel(FH[0], Rf, false));
    if (t === 'kids') out.push('<path d="M' + P(-2, -R + 2) + ' L' + P(-8, -9) + '" stroke="#8d939c" stroke-width="2"/><circle cx="-8" cy="-7" r="7" fill="#f5f3f0" stroke="#24222a" stroke-width="3"/>');
    /* chain */
    out.push('<path d="M' + P(RH[0], RH[1] - 3.5) + ' L' + P(BB[0], BB[1] - 7 * s) + ' M' + P(RH[0], RH[1] + 3.5) + ' L' + P(BB[0], BB[1] + 7 * s) + '" stroke="#5a5862" stroke-width="1.4"/>');
    /* rack behind the seat */
    if (L.bikeAcc === 'rack') { const ry = -R - 26 * s; out.push('<path d="M' + P(RH[0], RH[1]) + ' L' + P(-4, ry) + ' M' + P(-12, ry) + ' L' + P(SC[0] - 4, ry) + ' M' + P(SC[0] - 4, ry) + ' L' + P(SC[0], SC[1] + 8) + '" stroke="#4a4852" stroke-width="2" stroke-linecap="round" fill="none"/><rect x="' + f1(-14) + '" y="' + f1(ry - 2) + '" width="' + f1(18) + '" height="' + f1(20 * s + 6) + '" rx="3" fill="#2f7bff" stroke="' + OUT + '" stroke-width="1.2"/><path d="M' + P(-14, ry + 6) + ' h18" stroke="#ffd23f" stroke-width="1.6"/>'); }
    if (L.bikeFun === 'rocket') { const rx = SC[0] - 18, ry = SC[1] + 6; out.push('<g transform="translate(' + P(rx, ry) + ') scale(1.5) translate(' + P(-rx, -ry) + ')">' + '<path d="M' + P(rx - 8, ry + 4) + ' l-12 -4 l12 -4 z" fill="#ffd23f"/><path d="M' + P(rx - 8, ry + 2) + ' l-7 -2 l7 -2 z" fill="#ff8a2b"/><rect x="' + f1(rx - 8) + '" y="' + f1(ry - 4) + '" width="18" height="8" rx="4" fill="#c3c9d2" stroke="' + OUT + '" stroke-width="1.2"/><path d="M' + P(rx + 10, ry - 4) + ' q6 4 0 8 z" fill="#e5242f" stroke="' + OUT + '" stroke-width="1"/><path d="M' + P(rx + 4, ry + 4) + ' L' + P(SC[0], SC[1] + 8) + '" stroke="#4a4852" stroke-width="1.6"/></g>'); }
    /* frame */
    if (g.frame === 'curve') {
      tube(quad(SC, [(SC[0] + HT[0]) / 2, SC[1] + 22 * s], HT), 0); tube(quad(BB, [(BB[0] + HB[0]) / 2 + 4, BB[1] - 4], HB), 1);
    } else if (g.frame === 'chopper') {
      tube(quad(SC, [(SC[0] + HT[0]) / 2, SC[1] + 8], HT), 0); tube(line(BB, HB), 1);
    } else { tube(line(SC, HT), 0); tube(line(BB, HB), 1); }
    tube(line(BB, [SC[0] - 1, SC[1] + 2]), 2); tube(line(RH, BB), 3, tubeW * 0.8); tube(line(RH, [SC[0], SC[1] + 3]), 4, tubeW * 0.75); tube(line(HB, HT), 5, tubeW * 1.15);
    /* fork */
    const fork = t === 'mtb' || t === 'fat' ? (tube(line(HB, [HB[0] + (FH[0] - HB[0]) * 0.45, HB[1] + (FH[1] - HB[1]) * 0.45]), 5, tubeW * 1.5), line([HB[0] + (FH[0] - HB[0]) * 0.4, HB[1] + (FH[1] - HB[1]) * 0.4], FH)) : t === 'chopper' ? line(HB, FH) : quad(HB, [FH[0] - 2, (HB[1] + FH[1]) / 2], FH);
    out.push('<path d="' + fork + '" fill="none" stroke="' + OUT + '" stroke-width="' + f1(tubeW * 0.8 + 2) + '" stroke-linecap="round"/><path d="' + fork + '" fill="none" stroke="' + (t === 'mtb' || t === 'fat' ? '#2b2933' : C(5)) + '" stroke-width="' + f1(tubeW * 0.8) + '" stroke-linecap="round"/>');
    /* decals */
    if (L.bikeFun === 'wings') { const x = SC[0] - 4, y = SC[1] + 8; out.push('<g transform="translate(' + P(x, y) + ') scale(1.5)"><path d="M0 0 C-10 -4 -22 -14 -26 -28 C-20 -26 -16 -24 -14 -22 C-18 -28 -19 -33 -18 -38 C-12 -32 -8 -26 -6 -22 C-7 -28 -6 -33 -3 -37 C0 -28 2 -18 0 0 Z" fill="#ffffff" stroke="' + OUT + '" stroke-width="0.9" stroke-linejoin="round"/><path d="M-4 -6 C-10 -10 -15 -15 -18 -21 M-3 -12 C-6 -17 -8 -22 -9 -27" fill="none" stroke="#b9c3d6" stroke-width="0.8"/></g>'); }
    if (L.bikeFun === 'bolts') { const m = [(BB[0] + HB[0]) / 2, (BB[1] + HB[1]) / 2], a = Math.atan2(HB[1] - BB[1], HB[0] - BB[0]) * 180 / Math.PI; out.push('<g transform="translate(' + P(m[0], m[1]) + ') rotate(' + f1(a) + ') scale(1.7)"><path d="M-13 -2 L-5 -2 L-8 3 L2 -1 L-1 -1 L4 -5 L-6 -3 Z M5 -2 L11 -2 L9 2 L15 -1 Z" fill="#ffd23f" stroke="#1d1b22" stroke-width="0.8" stroke-linejoin="round"/></g>'); }
    if (L.bikeFun === 'trophy') { const x = RH[0] + 6, y = -R - 14 * Math.max(0.8, s); out.push('<g transform="translate(' + P(x, y) + ') scale(' + f1(1.3 * Math.max(0.8, s)) + ')"><path d="M-3 -1 L3 -1 L4 2 L-4 2 Z" fill="#b8860b" stroke="' + OUT + '" stroke-width="0.8"/><path d="M-1 -1 L-1 -5 L1 -5 L1 -1 Z" fill="#d9a520" stroke="' + OUT + '" stroke-width="0.7"/><path d="M-6 -15 L6 -15 C6 -9 3 -5 0 -5 C-3 -5 -6 -9 -6 -15 Z" fill="#ffd23f" stroke="' + OUT + '" stroke-width="0.9"/><path d="M-6 -13 C-10 -13 -10 -8 -5 -8 M6 -13 C10 -13 10 -8 5 -8" fill="none" stroke="#d9a520" stroke-width="1.2"/><path d="M-1 -10 l1 -2 1 2 -2 -1.2 h2 z" fill="#fff"/></g>'); }
    if (L.bikeFun === 'flames') { const m = [(BB[0] + HB[0]) / 2, (BB[1] + HB[1]) / 2], a = Math.atan2(HB[1] - BB[1], HB[0] - BB[0]) * 180 / Math.PI; out.push('<g transform="translate(' + P(m[0], m[1]) + ') rotate(' + f1(a) + ') scale(1.8)"><path d="M-12 0 q4 -3 6 -1 q2 -4 6 -2 q3 -4 7 -1 q2 -2 5 1 q-4 3 -8 1 q-3 3 -7 1 q-3 3 -9 1 z" fill="#ff8a2b" stroke="#e5242f" stroke-width="0.8"/></g>'); }
    if (L.bikeFun === 'stars') [[0.35, 0], [0.62, 1], [0.5, 0]].forEach((p, i) => { const a = p[1] ? SC : BB, b = p[1] ? HT : HB, x = a[0] + (b[0] - a[0]) * p[0], y = a[1] + (b[1] - a[1]) * p[0]; out.push('<path transform="translate(' + P(x, y) + ') scale(' + (i === 2 ? 1.5 : 1.9) + ')" d="M0 -3.4 L1 -1 L3.4 -1 L1.5 0.6 L2.2 3 L0 1.6 L-2.2 3 L-1.5 0.6 L-3.4 -1 L-1 -1 z" fill="#ffd23f" stroke="' + OUT + '" stroke-width="0.5"/>'); });
    if (L.bikeFun === 'fairy') { const pts = [SC, HT, HB, BB, SC]; for (let i = 0; i < 4; i++) for (let k = 1; k < 4; k++) { const a = pts[i], b = pts[i + 1], x = a[0] + (b[0] - a[0]) * k / 4, y = a[1] + (b[1] - a[1]) * k / 4; out.push('<circle cx="' + f1(x) + '" cy="' + f1(y - 2.6) + '" r="2.6" fill="' + ['#ffd23f', '#ff4fa3', '#7fe8c0', '#ffffff'][(i * 3 + k) % 4] + '" stroke="#fff8" stroke-width="1.2"/>'); } }
    if (t === 'ebike') { const a = [BB[0] + (HB[0] - BB[0]) * 0.22, BB[1] + (HB[1] - BB[1]) * 0.22], ang = Math.atan2(HB[1] - BB[1], HB[0] - BB[0]) * 180 / Math.PI; out.push('<g transform="translate(' + P(a[0], a[1]) + ') rotate(' + f1(ang) + ')"><rect x="0" y="-5" width="26" height="10" rx="3" fill="#2b2933" stroke="' + OUT + '" stroke-width="1"/><path d="M5 0 h4 M7 -2 v4" stroke="#8fe03a" stroke-width="1.4"/><rect x="14" y="-1.5" width="9" height="3" rx="1.5" fill="#8fe03a"/></g>'); }
    if (L.bikeAcc === 'bottle' && t !== 'ebike') { const a = [BB[0] + (HB[0] - BB[0]) * 0.3, BB[1] + (HB[1] - BB[1]) * 0.3], ang = Math.atan2(HB[1] - BB[1], HB[0] - BB[0]) * 180 / Math.PI; out.push('<g transform="translate(' + P(a[0], a[1]) + ') rotate(' + f1(ang) + ')"><rect x="0" y="-8.5" width="18" height="8" rx="3" fill="#19c5b5" stroke="' + OUT + '" stroke-width="1"/><rect x="18" y="-6.5" width="3" height="4" fill="#2b2933"/></g>'); }
    if (L.bikeFun === 'eyes') { const x = (HT[0] + HB[0]) / 2 + 3, y = (HT[1] + HB[1]) / 2; out.push('<g transform="translate(' + P(x, y) + ') scale(1.7) translate(' + P(-x, -y) + ')">' + '<circle cx="' + f1(x) + '" cy="' + f1(y - 3) + '" r="3.6" fill="#fff" stroke="' + OUT + '" stroke-width="0.9"/><circle cx="' + f1(x + 1.2) + '" cy="' + f1(y - 2) + '" r="1.6" fill="' + OUT + '"/><circle cx="' + f1(x + 5) + '" cy="' + f1(y + 3) + '" r="3" fill="#fff" stroke="' + OUT + '" stroke-width="0.9"/><circle cx="' + f1(x + 6) + '" cy="' + f1(y + 4) + '" r="1.3" fill="' + OUT + '"/></g>'); }
    /* crank and pedal */
    out.push('<circle cx="' + f1(BB[0]) + '" cy="' + f1(BB[1]) + '" r="' + f1(7 * Math.max(0.75, s)) + '" fill="#9aa0a8" stroke="' + OUT + '" stroke-width="1.2"/><path d="M' + P(BB[0], BB[1]) + ' L' + P(BB[0] + 7 * s, BB[1] + 8 * s) + '" stroke="#3a3842" stroke-width="2.4" stroke-linecap="round"/><rect x="' + f1(BB[0] + 7 * s - 4) + '" y="' + f1(BB[1] + 8 * s - 1) + '" width="8" height="2.6" rx="1" fill="#24222a"/>');
    /* seat post and saddle */
    const SP = t === 'bmx' || t === 'kids' ? [SC[0] - 1.5, SC[1] - 5] : t === 'chopper' ? [SC[0] - 1, SC[1] - 4] : [SC[0] - 3 * s, SC[1] - 10 * s];
    out.push('<path d="M' + P(SC[0], SC[1]) + ' L' + P(SP[0], SP[1]) + '" stroke="#5a5862" stroke-width="2.6"/>');
    out.push(t === 'cruiser' || t === 'chopper' ? '<path d="M' + P(SP[0] - 9, SP[1] - 1) + ' q0 -5 9 -5 q8 0 10 3 q-1 4 -9 4 z" fill="#5b3a26" stroke="' + OUT + '" stroke-width="1.1"/><path d="M' + P(SP[0] - 5, SP[1] + 1) + ' q2 3 0 5 M' + P(SP[0] + 2, SP[1] + 1) + ' q2 3 0 5" fill="none" stroke="#5a5862" stroke-width="1.2"/>'
      : '<path d="M' + P(SP[0] - 9, SP[1] - 1) + ' q4 -4 11 -3 q5 0 8 2 q-1 2.5 -6 2.5 q-6 0 -13 -1.5 z" fill="#24222a" stroke="' + OUT + '" stroke-width="1"/>');
    /* stem and bars */
    const ST = g.bar === 'riser' ? [HT[0] + 2, HT[1] - 12 * Math.max(0.8, s)] : g.bar === 'ape' ? [HT[0] + 4, HT[1] - 6] : [HT[0] + 6 * s, HT[1] - 5 * s];
    out.push('<path d="M' + P(HT[0], HT[1]) + ' L' + P(ST[0], ST[1]) + '" stroke="#5a5862" stroke-width="2.8" stroke-linecap="round"/>');
    let bar, grip;
    if (g.bar === 'drop' || g.bar === 'flare') { bar = 'M' + P(ST[0], ST[1]) + ' h5 q7 0 7 7 v' + (g.bar === 'flare' ? 4 : 3) + ' q0 6 -6 6'; grip = null; }
    else if (g.bar === 'flat') { bar = 'M' + P(ST[0] - 4, ST[1] + 1) + ' L' + P(ST[0] + 10, ST[1] - 1); grip = [ST[0] + 7, ST[1] - 0.6]; }
    else if (g.bar === 'riser') { bar = 'M' + P(ST[0] - 4, ST[1]) + ' q2 -7 8 -8 l4 0'; grip = [ST[0] + 7, ST[1] - 8]; }
    else if (g.bar === 'swept') { bar = 'M' + P(ST[0], ST[1]) + ' q6 -6 0 -9 q-5 -2 -13 0'; grip = [ST[0] - 10, ST[1] - 9]; }
    else { bar = 'M' + P(ST[0], ST[1]) + ' q5 -20 -4 -30 l-8 0'; grip = [ST[0] - 9, ST[1] - 30]; }
    out.push('<path d="' + bar + '" fill="none" stroke="' + OUT + '" stroke-width="4.4" stroke-linecap="round"/><path d="' + bar + '" fill="none" stroke="' + (g.bar === 'drop' || g.bar === 'flare' ? '#f5f3f0' : '#8d939c') + '" stroke-width="2.4" stroke-linecap="round"/>');
    const end = grip || [ST[0] + 6, ST[1] + 16];
    if (grip) out.push('<circle cx="' + f1(grip[0]) + '" cy="' + f1(grip[1]) + '" r="2.6" fill="#24222a"/>');
    /* bar extras */
    if (L.bikeFun === 'streamers') ['#ff4fa3', '#ffd23f', '#2f7bff', '#8fe03a'].forEach((c, i) => out.push('<path d="M' + P(end[0], end[1]) + ' q' + (6 + i) + ' ' + (6 + i * 2) + ' ' + (3 + i * 2) + ' ' + (16 + i * 2) + '" fill="none" stroke="' + c + '" stroke-width="2.6" stroke-linecap="round"/>'));
    if (L.bikeAcc === 'bell') out.push('<g transform="translate(' + P(ST[0], ST[1]) + ') scale(1.6) translate(' + P(-ST[0], -ST[1]) + ')">' + '<path d="M' + P(ST[0] - 1, ST[1] - 1) + ' q0 -6 4 -6 q4 0 4 6 z" fill="#ffd23f" stroke="' + OUT + '" stroke-width="1"/></g>');
    if (L.bikeAcc === 'mirror') out.push('<path d="M' + P(end[0], end[1]) + ' l-2 -9" stroke="#3a3842" stroke-width="1.4"/><ellipse cx="' + f1(end[0] - 2.5) + '" cy="' + f1(end[1] - 12) + '" rx="3.2" ry="4" fill="#bfe4ff" stroke="' + OUT + '" stroke-width="1.2"/>');
    if (L.bikeFun === 'horn') out.push('<g transform="translate(' + P(ST[0], ST[1]) + ') scale(1.6) translate(' + P(-ST[0], -ST[1]) + ')">' + '<path d="M' + P(ST[0] + 2, ST[1] - 2) + ' l8 -3 l2 6 l-8 1 z" fill="#ffd23f" stroke="' + OUT + '" stroke-width="1"/><circle cx="' + f1(ST[0] - 1) + '" cy="' + f1(ST[1] - 2) + '" r="3.8" fill="#e5242f" stroke="' + OUT + '" stroke-width="1"/></g>');
    if (L.bikeFun === 'unicorn') out.push('<g transform="translate(' + P(ST[0], ST[1]) + ') scale(1.6) translate(' + P(-ST[0], -ST[1]) + ')">' + '<path d="M' + P(ST[0] + 1, ST[1] - 2) + ' l3 -16 l4 15 z" fill="#ffe7f4" stroke="' + OUT + '" stroke-width="1"/><path d="M' + P(ST[0] + 2, ST[1] - 6) + ' l5 -1 M' + P(ST[0] + 2.8, ST[1] - 10) + ' l3.4 -0.8" stroke="#ff4fa3" stroke-width="1.2"/></g>');
    if (L.bikeAcc === 'light') out.push('<path d="M' + P(HT[0] + 7, HT[1] + 4) + ' l40 -10 l0 26 z" fill="#ffe98a" opacity="0.6"/><rect x="' + f1(HT[0] + 1) + '" y="' + f1(HT[1] + 1) + '" width="9" height="8" rx="2.5" fill="#2b2933" stroke="' + OUT + '" stroke-width="1"/><circle cx="' + f1(HT[0] + 7.5) + '" cy="' + f1(HT[1] + 4) + '" r="2" fill="#fff6c0"/>');
    /* basket on the front (and who rides in it) */
    if (L.bikeAcc === 'basket' || L.bikeFun === 'pup' || L.bikeFun === 'kitty') {
      const bx = HT[0] + 2, by = HT[1] + 2;
      if (L.bikeFun === 'pup') out.push('<g transform="translate(' + P(bx + 9, by - 6) + ')"><ellipse cx="0" cy="0" rx="7" ry="6.2" fill="#c8894a" stroke="' + OUT + '" stroke-width="1"/><ellipse cx="-6" cy="1" rx="2.6" ry="5" fill="#7a4e2a" stroke="' + OUT + '" stroke-width="0.8"/><ellipse cx="6" cy="1" rx="2.6" ry="5" fill="#7a4e2a" stroke="' + OUT + '" stroke-width="0.8"/><circle cx="-2.4" cy="-1" r="1.1" fill="' + OUT + '"/><circle cx="2.4" cy="-1" r="1.1" fill="' + OUT + '"/><ellipse cx="0" cy="2.4" rx="1.8" ry="1.3" fill="' + OUT + '"/><path d="M0 3.6 q0 2.6 1.4 2.8" fill="none" stroke="#ff4fa3" stroke-width="1.4"/></g>');
      if (L.bikeFun === 'kitty') out.push('<g transform="translate(' + P(bx + 9, by - 6) + ')"><path d="M-6 -2 l1 -7 l4 4 M6 -2 l-1 -7 l-4 4" fill="#9aa0a8" stroke="' + OUT + '" stroke-width="0.9"/><ellipse cx="0" cy="0" rx="7" ry="6" fill="#9aa0a8" stroke="' + OUT + '" stroke-width="1"/><circle cx="-2.4" cy="-0.6" r="1.1" fill="#3a7d2a"/><circle cx="2.4" cy="-0.6" r="1.1" fill="#3a7d2a"/><path d="M-1 2 l1 1 l1 -1 z" fill="#ff4fa3"/><path d="M-3 2.6 l-5 -0.6 M3 2.6 l5 -0.6" stroke="' + OUT + '" stroke-width="0.5"/></g>');
      out.push('<path d="M' + P(bx, by - 2) + ' h20 l-2 13 h-16 z" fill="#c8894a" stroke="' + OUT + '" stroke-width="1.2"/><path d="M' + P(bx + 1, by + 3) + ' h18 M' + P(bx + 1.6, by + 7) + ' h17 M' + P(bx + 7, by - 2) + ' v13 M' + P(bx + 13, by - 2) + ' v13" stroke="#8d5a2b" stroke-width="0.9"/>');
    }
    return out.join('');
  }
  /* the size of the drawing, so callers can place it */
  function box(look) { const L = fix(look); if (L.bikeType === 'none') return null; const g = geo(L.bikeType), R = g.R; return { x0: -R - 10, x1: g.W + g.Rf + 12, y0: -R - (L.bikeFun === 'flag' ? 130 : g.bar === 'ape' ? 86 : 72) * Math.max(0.8, R / 30), y1: 2 }; }
  /* a small picture of the bike alone (the look maker's buttons) */
  function svg(look, px) {
    const b = box(look); px = px || 48;
    if (!b) return '<svg width="' + px + '" height="' + px + '" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="14" fill="none" stroke="#9aa0a8" stroke-width="3"/><path d="M14 34 L34 14" stroke="#9aa0a8" stroke-width="3"/></svg>';
    const w = b.x1 - b.x0, h = b.y1 - b.y0, sz = Math.max(w, h), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    return '<svg class="bkart" width="' + px + '" height="' + px + '" viewBox="' + f1(cx - sz / 2 - 4) + ' ' + f1(cy - sz / 2 - 4) + ' ' + f1(sz + 8) + ' ' + f1(sz + 8) + '" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' + bikeMarkup(look) + '</svg>';
  }
  /* the rider standing next to their bike (the profile and the look maker) */
  const SCALE = 1.25, AT = 34;
  function scene(look, px) {
    const b = box(look), who = CP.avatar.inner(look);
    if (!b) return CP.avatar.full(look, px);
    const x0 = -64, x1 = Math.max(64, AT + b.x1 * SCALE), y0 = -224, y1 = 10, w = x1 - x0, h = y1 - y0, H = px || 160;
    return '<svg class="fullchar withbike" width="' + Math.round(H * w / h) + '" height="' + H + '" viewBox="' + x0 + ' ' + y0 + ' ' + f1(w) + ' ' + h + '" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<ellipse cx="' + f1((x0 + x1) / 2 + 10) + '" cy="4" rx="' + f1(w / 2 - 6) + '" ry="5" fill="#0002"/>' +
      '<g transform="translate(' + AT + ' 2) scale(' + SCALE + ')">' + bikeMarkup(look) + '</g>' + who + '</svg>';
  }
  CP.bikeArt = { TYPES, COLORS, RAIN, ACCS, FUNS, REWARD, FROM_PROFILE, fix, markup: bikeMarkup, svg, scene };
})(typeof window !== 'undefined' ? window : globalThis);
