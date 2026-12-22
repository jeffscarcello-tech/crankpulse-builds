/* CrankPulse avatars: cartoon riders drawn as SVG. The drawing code is copied from Jeff's Ding Squad app (read only, nothing changed
   there), with a cycling helmet added and jersey, shorts and helmet first. A look is a small object of list positions and names;
   fixLook checks every value against the lists, so a look from another phone can only ever pick from these. No photos. */
(function (root) {
  const CP = root.CP = root.CP || {};
/* ===== AVATARS ===== */
var INK = '#1b0f45';
var SKIN = [['Porcelain','#fde3d0'],['Peach','#f9d1b0'],['Sand','#efbd94'],['Honey','#dba173'],['Caramel','#bf8353'],['Brown','#94603b'],['Deep','#6b4229'],['Espresso','#4a2b1c']];
var HAIRC = [['Black','#1c1a22'],['Dark brown','#3d2418'],['Brown','#6b4226'],['Chestnut','#8a4b2a'],['Auburn','#a2371c'],['Ginger','#d9692b'],['Blonde','#e8c35b'],['Platinum','#f1e7c8'],['Grey','#a9a9b5'],['Pink','#ff6fb1'],['Purple','#9a5cff'],['Blue','#3d8bff'],['Teal','#16c7b5'],['Green','#5cd24a'],['Red','#e5242f']];
var EYEC = [['Brown','#5a3217'],['Dark','#241510'],['Hazel','#8a6a1f'],['Green','#2e9a58'],['Blue','#2d78d6'],['Grey','#6f7f90']];
var TOPC = [['Hot pink','#ff4fa3'],['Electric blue','#2f7bff'],['Lime','#8fe03a'],['Sunny','#ffd23f'],['Orange','#ff8a2b'],['Red','#e5242f'],['Purple','#8c4dff'],['Teal','#19c5b5'],['Black','#26242f'],['White','#f5f3fa'],['Grey','#9aa0b4'],['Navy','#23337a'],['Mint','#9ff2d0'],['Coral','#ff7a70']];
var PANTC = [['Denim','#3f6fc4'],['Dark denim','#26407f'],['Black','#26242f'],['Grey','#8c93a8'],['Khaki','#cbb48a'],['White','#f0eef6'],['Pink','#ff8fc2'],['Olive','#66723a'],['Purple','#6a47c9'],['Red','#d83a45']];
var HAIR_STYLES = [['short','Short'],['spiky','Spiky'],['buzz','Buzz'],['bald','Bald'],['bob','Bob'],['long','Long'],['ponytail','Ponytail'],['bun','Bun'],['curly','Curly'],['braids','Braids'],['quiff','Quiff'],['messy','Messy'],['afro','Afro'],['pigtails','Pigtails'],['spacebuns','Space buns'],['pixie','Pixie'],['fringe','Bangs'],['wavy','Wavy'],['halfup','Half-up'],['sidetail','Side tail'],['mohawk','Mohawk'],['undercut','Undercut'],['sidepart','Side part'],['flattop','Flat top'],['mullet','Mullet'],['dreads','Dreads']];
var BOY_ONLY = ['mohawk','undercut','flattop','mullet','quiff'];
var BODIES = [['girl','Woman or girl'],['boy','Man or boy']];
var BOY_HAIR = ['short','spiky','buzz','bald','curly','quiff','messy','afro','mohawk','undercut','sidepart','flattop','mullet','dreads','pixie','wavy'];
var GLASS_STYLES = [['none','None'],['round','Round'],['square','Square'],['cat','Cat-eye'],['sun','Shades'],['heart','Hearts']];
var ACC_STYLES = [['none','None'],['helmet','Helmet'],['cap','Cap'],['beanie','Beanie'],['headband','Headband'],['bow','Bow'],['phones','Headphones'],['party','Party hat'],['crown','Crown'],['viking','Viking helmet'],['wizard','Wizard hat']];
/* earned with levels and badges (js/badges.js): never picked by Random */
var ACC_REWARD = ['party','crown','viking','wizard'];
var TOP_STYLES = [['jersey','Jersey'],['tee','T-shirt'],['hoodie','Hoodie']];
var BOTTOM_STYLES = [['shorts','Shorts'],['pants','Pants'],['skirt','Skirt']];
var HEIGHTS = [['short','Short',0.9],['average','Average',1],['tall','Tall',1.1]];

function rnd(n) { return Math.floor(Math.random() * n); }
function pick(arr) { return arr[rnd(arr.length)]; }

function defaultLook() {
  return { body: 'girl', skin: 2, hairStyle: 'short', hairColor: 2, eyes: 0, glasses: 'sun', height: 'average', top: 'jersey', topColor: 2, bottom: 'shorts', pants: 2, acc: 'helmet', accColor: 1, freckles: false, num: 7 };
}
function randomLook(body) {
  var boy = (body || (Math.random() < 0.5 ? 'girl' : 'boy')) === 'boy';
  var gh = HAIR_STYLES.filter(function (h) { return BOY_ONLY.indexOf(h[0]) < 0; });
  var hs = boy ? pick(BOY_HAIR) : pick(gh)[0];
  var bots = boy ? [['pants'],['shorts']] : BOTTOM_STYLES;
  var accs = ACC_STYLES.slice(1).filter(function (a) { return ACC_REWARD.indexOf(a[0]) < 0 && !(boy && a[0] === 'bow'); });
  return {
    body: boy ? 'boy' : 'girl',
    skin: rnd(SKIN.length), hairStyle: hs, hairColor: rnd(HAIRC.length), eyes: rnd(EYEC.length),
    glasses: Math.random() < 0.35 ? pick(GLASS_STYLES.slice(1))[0] : 'none', height: pick(HEIGHTS)[0],
    top: pick(TOP_STYLES)[0], topColor: rnd(TOPC.length), bottom: pick(bots)[0], pants: rnd(PANTC.length),
    acc: Math.random() < 0.6 ? 'helmet' : Math.random() < 0.4 ? pick(accs)[0] : 'none', accColor: rnd(TOPC.length), freckles: Math.random() < 0.25, num: 1 + rnd(98),
    bikeType: CP.bikeArt ? pick(CP.bikeArt.TYPES.slice(0, -1))[0] : 'road', bikeColor: CP.bikeArt ? rnd(CP.bikeArt.COLORS.length) : 6,
    bikeAcc: CP.bikeArt && Math.random() < 0.6 ? pick(CP.bikeArt.ACCS.slice(1))[0] : 'none', bikeFun: CP.bikeArt && Math.random() < 0.6 ? pick(CP.bikeArt.FUNS.slice(1).filter(function (f) { return CP.bikeArt.REWARD.indexOf(f[0]) < 0; }))[0] : 'none'
  };
}
function cloneLook(l) { return JSON.parse(JSON.stringify(l)); }
function fixLook(l) {
  var d = defaultLook(), k, out = {};
  l = (l && typeof l === 'object') ? l : {};
  function one(v, arr, def) { for (var i = 0; i < arr.length; i++) { if (arr[i][0] === v) return v; } return def; }
  function idx(v, arr, def) { v = parseInt(v, 10); return isNaN(v) ? def : Math.max(0, Math.min(arr.length - 1, v)); }
  out.body = l.body === 'boy' ? 'boy' : 'girl';
  out.skin = idx(l.skin, SKIN, d.skin); out.hairColor = idx(l.hairColor, HAIRC, d.hairColor); out.eyes = idx(l.eyes, EYEC, d.eyes);
  out.topColor = idx(l.topColor, TOPC, d.topColor); out.accColor = idx(l.accColor, TOPC, d.accColor); out.pants = idx(l.pants, PANTC, d.pants);
  out.hairStyle = one(l.hairStyle, HAIR_STYLES, d.hairStyle); out.glasses = one(l.glasses, GLASS_STYLES, d.glasses); out.height = one(l.height, HEIGHTS, d.height);
  out.top = one(l.top, TOP_STYLES, d.top); out.bottom = one(l.bottom, BOTTOM_STYLES, d.bottom); out.acc = one(l.acc, ACC_STYLES, d.acc);
  out.freckles = l.freckles === true; out.num = Math.max(0, Math.min(99, parseInt(l.num, 10) || 0));
  if (CP.bikeArt) CP.bikeArt.fix(l, out);   /* the bike: type, colour and extras (js/bikeart.js) */
  return out;
}
function heightScale(l) {
  for (var i = 0; i < HEIGHTS.length; i++) { if (HEIGHTS[i][0] === l.height) return HEIGHTS[i][2]; }
  return 1;
}

/* colour helpers */
function hexToRgb(h) { h = h.replace('#', ''); return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)]; }
function rgbToHex(r) { function c(v) { v = Math.max(0, Math.min(255, Math.round(v))); return (v < 16 ? '0' : '') + v.toString(16); } return '#' + c(r[0]) + c(r[1]) + c(r[2]); }
function shade(h, amt) { var r = hexToRgb(h), t = amt < 0 ? 0 : 255, a = Math.abs(amt); return rgbToHex([r[0] + (t - r[0]) * a, r[1] + (t - r[1]) * a, r[2] + (t - r[2]) * a]); }

/* svg helpers */
function P(d, fill, sw, extra) { return '<path d="' + d + '" fill="' + fill + '" stroke="' + INK + '" stroke-width="' + (sw || 2.4) + '" stroke-linejoin="round" stroke-linecap="round"' + (extra || '') + '/>'; }
function PN(d, fill, extra) { return '<path d="' + d + '" fill="' + fill + '"' + (extra || '') + '/>'; }
function C(cx, cy, r, fill, sw) { return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + fill + '"' + (sw === 0 ? '' : ' stroke="' + INK + '" stroke-width="' + (sw || 2.4) + '"') + '/>'; }
function E(cx, cy, rx, ry, fill, sw) { return '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="' + fill + '"' + (sw === 0 ? '' : ' stroke="' + INK + '" stroke-width="' + (sw || 2.4) + '"') + '/>'; }
function R(x, y, w, h, r, fill, sw) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + r + '" fill="' + fill + '"' + (sw === 0 ? '' : ' stroke="' + INK + '" stroke-width="' + (sw || 2.4) + '"') + '/>'; }
function TL(x1, y1, x2, y2, w, color) {
  return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="' + INK + '" stroke-width="' + (w + 4.8) + '" stroke-linecap="round"/>' +
    '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="' + color + '" stroke-width="' + w + '" stroke-linecap="round"/>';
}
function blob(circles, color) {
  var a = '', b = '', i, c;
  for (i = 0; i < circles.length; i++) {
    c = circles[i];
    a += '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="' + c[2] + '" fill="' + INK + '" stroke="' + INK + '" stroke-width="4.8"/>';
    b += '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="' + c[2] + '" fill="' + color + '"/>';
  }
  return a + b;
}
/* ---- hair ---- */
function hairParts(style, c, view) {
  var hi = shade(c, 0.28), bk = '', fr = '', i;
  var CAP = 'M-35,-148 C-38,-186 -12,-197 6,-194 C28,-191 38,-174 35,-148 C32,-157 27,-163 21,-166 C12,-158 -4,-162 -17,-168 C-27,-164 -32,-156 -35,-148 Z';
  var BASE = 'M-35,-146 C-38,-192 38,-192 35,-146 C33,-140 26,-136 0,-136 C-26,-136 -33,-140 -35,-146 Z';
  var STUB = PN('M-34,-148 C-36,-184 36,-184 34,-148 C28,-160 14,-166 0,-166 C-14,-166 -28,-160 -34,-148 Z', c, ' opacity=".4"');
  var LONGBK = 'M-40,-148 C-48,-200 48,-200 40,-148 L47,-86 C30,-76 -30,-76 -47,-86 Z';
  var WAVYBK = 'M-40,-148 C-48,-200 48,-200 40,-148 C47,-132 43,-122 48,-108 C42,-98 47,-92 41,-82 C33,-90 24,-78 12,-86 C2,-80 -8,-90 -18,-84 C-30,-78 -40,-92 -47,-84 C-44,-100 -50,-112 -44,-124 C-40,-134 -42,-142 -40,-148 Z';
  var PIGL = 'M-33,-166 C-58,-166 -64,-126 -52,-102 C-46,-92 -37,-98 -40,-110 C-45,-126 -41,-144 -31,-154 Z';
  var PIGR = 'M33,-166 C58,-166 64,-126 52,-102 C46,-92 37,-98 40,-110 C45,-126 41,-144 31,-154 Z';
  var TAILL = 'M-26,-168 C-62,-160 -66,-124 -54,-88 C-50,-76 -38,-82 -42,-96 C-48,-118 -42,-140 -24,-152 Z';
  var MOHA = 'M-10,-178 L-13,-208 L-5,-198 L0,-214 L5,-198 L13,-208 L10,-178 Z';
  var TOPM = 'M-26,-166 C-30,-200 20,-208 37,-182 C39,-170 35,-164 31,-160 C16,-168 -4,-166 -26,-166 Z';
  var FLAT = 'M-34,-150 C-36,-176 -34,-190 -30,-196 L30,-196 C34,-190 36,-176 34,-150 C28,-160 14,-166 0,-166 C-14,-166 -28,-160 -34,-150 Z';
  var FLATB = 'M-35,-146 C-37,-176 -34,-190 -30,-196 L30,-196 C34,-190 37,-176 35,-146 C33,-140 26,-136 0,-136 C-26,-136 -33,-140 -35,-146 Z';
  var dr = '', dx;
  if (view === 'front') {
    if (style === 'short') {
      fr = P('M-35,-148 C-38,-186 -12,-197 6,-194 C28,-191 38,-174 35,-148 C32,-157 27,-163 21,-166 C12,-158 -4,-162 -17,-168 C-27,-164 -32,-156 -35,-148 Z', c) + PN('M-18,-184 C-8,-190 6,-189 14,-185', 'none', ' stroke="' + hi + '" stroke-width="3" stroke-linecap="round"');
    } else if (style === 'spiky') {
      fr = P('M-35,-146 L-38,-176 L-27,-170 L-26,-194 L-14,-179 L-8,-202 L3,-182 L13,-201 L18,-179 L30,-193 L29,-171 L39,-176 L35,-146 C31,-156 24,-164 14,-166 L4,-158 L-6,-166 C-18,-163 -29,-158 -35,-146 Z', c);
    } else if (style === 'buzz') {
      fr = P('M-34,-150 C-36,-185 36,-185 34,-150 C28,-162 16,-168 0,-168 C-16,-168 -28,-162 -34,-150 Z', c);
    } else if (style === 'bob') {
      bk = P('M-41,-146 C-48,-198 48,-198 41,-146 L44,-112 C30,-104 -30,-104 -44,-112 Z', c);
      fr = P('M-37,-150 C-41,-196 41,-196 37,-150 C36,-160 34,-166 30,-168 C14,-163 -14,-163 -30,-168 C-34,-166 -36,-160 -37,-150 Z', c) + PN('M-24,-184 C-10,-190 8,-190 22,-184', 'none', ' stroke="' + hi + '" stroke-width="3" stroke-linecap="round"');
    } else if (style === 'long') {
      bk = P('M-40,-148 C-48,-200 48,-200 40,-148 L47,-86 C30,-76 -30,-76 -47,-86 Z', c);
      fr = P('M-36,-148 C-39,-196 39,-196 36,-148 C34,-160 26,-170 4,-172 C-8,-170 -20,-166 -28,-158 C-32,-154 -34,-150 -36,-148 Z', c) +
        P('M-36,-152 C-42,-130 -44,-108 -41,-94 C-36,-92 -31,-96 -31,-104 C-30,-120 -31,-138 -31,-152 Z', c) +
        P('M36,-152 C42,-130 44,-108 41,-94 C36,-92 31,-96 31,-104 C30,-120 31,-138 31,-152 Z', c) +
        PN('M-22,-186 C-10,-192 8,-191 18,-186', 'none', ' stroke="' + hi + '" stroke-width="3" stroke-linecap="round"');
    } else if (style === 'ponytail') {
      bk = P('M18,-178 C50,-184 60,-150 47,-120 C44,-112 36,-115 38,-124 C44,-144 38,-160 22,-164 Z', c) + R(14, -176, 10, 7, 3, '#ff4fa3', 2);
      fr = P('M-35,-148 C-38,-186 -12,-197 6,-194 C28,-191 38,-174 35,-148 C32,-157 27,-163 21,-166 C12,-158 -4,-162 -17,-168 C-27,-164 -32,-156 -35,-148 Z', c);
    } else if (style === 'bun') {
      bk = blob([[0, -197, 15]], c) + R(-11, -186, 22, 7, 3, '#ff4fa3', 2);
      fr = P('M-35,-148 C-38,-186 -12,-197 6,-194 C28,-191 38,-174 35,-148 C32,-157 27,-163 21,-166 C12,-158 -4,-162 -17,-168 C-27,-164 -32,-156 -35,-148 Z', c);
    } else if (style === 'curly') {
      bk = blob([[-34, -168, 16], [-22, -186, 17], [0, -192, 18], [22, -186, 17], [34, -168, 16], [-39, -146, 13], [39, -146, 13], [-38, -126, 11], [38, -126, 11]], c);
      fr = P('M-30,-158 C-30,-178 -10,-182 0,-172 C10,-182 30,-178 30,-158 C22,-165 10,-169 0,-167 C-10,-169 -22,-165 -30,-158 Z', c);
    } else if (style === 'quiff') {
      fr = P('M-35,-148 C-38,-184 -14,-196 8,-196 C30,-198 42,-182 35,-148 C32,-158 28,-164 22,-168 C10,-158 -6,-164 -18,-170 C-28,-164 -32,-156 -35,-148 Z', c) + P('M-18,-184 C-14,-210 26,-210 32,-182 C22,-192 2,-194 -18,-184 Z', c) + PN('M-8,-198 C0,-203 12,-202 20,-197', 'none', ' stroke="' + hi + '" stroke-width="3" stroke-linecap="round"');
    } else if (style === 'messy') {
      fr = blob([[-27, -177, 11], [-11, -189, 12], [7, -191, 12], [24, -182, 11], [34, -164, 8], [-34, -162, 8]], c) + P('M-35,-148 C-37,-178 37,-178 35,-148 C28,-160 16,-166 0,-166 C-16,-166 -28,-160 -35,-148 Z', c);
    } else if (style === 'afro') {
      bk = blob([[-30, -166, 22], [0, -181, 26], [30, -166, 22], [-37, -142, 16], [37, -142, 16], [0, -164, 30]], c);
      fr = P('M-30,-158 C-30,-176 -10,-180 0,-172 C10,-180 30,-176 30,-158 C22,-165 10,-169 0,-167 C-10,-169 -22,-165 -30,-158 Z', c);
    } else if (style === 'pigtails') {
      bk = P(PIGL, c) + P(PIGR, c);
      fr = P(CAP, c) + R(-45, -171, 13, 8, 3, '#ff4fa3', 2) + R(32, -171, 13, 8, 3, '#ff4fa3', 2);
    } else if (style === 'spacebuns') {
      bk = blob([[-25, -181, 13], [25, -181, 13]], c) + R(-35, -172, 20, 7, 3, '#ffd23f', 2) + R(15, -172, 20, 7, 3, '#ffd23f', 2);
      fr = P(CAP, c);
    } else if (style === 'pixie') {
      fr = P('M-36,-146 C-40,-186 -10,-198 12,-194 C32,-190 40,-172 36,-146 C34,-154 30,-160 24,-164 C8,-166 -16,-160 -34,-150 Z', c) + P('M-34,-152 C-24,-148 -10,-152 -2,-163 C-12,-162 -26,-161 -34,-169 Z', c) + PN('M-12,-186 C-2,-192 12,-190 20,-184', 'none', ' stroke="' + hi + '" stroke-width="3" stroke-linecap="round"');
    } else if (style === 'fringe') {
      bk = P(LONGBK, c);
      fr = P('M-37,-148 C-40,-198 40,-198 37,-148 C36,-155 34,-160 33,-164 L-33,-164 C-34,-160 -36,-155 -37,-148 Z', c) +
        P('M-36,-152 C-42,-130 -44,-108 -41,-94 C-36,-92 -31,-96 -31,-104 C-30,-120 -31,-138 -31,-152 Z', c) + P('M36,-152 C42,-130 44,-108 41,-94 C36,-92 31,-96 31,-104 C30,-120 31,-138 31,-152 Z', c) +
        PN('M-20,-177 C-8,-182 8,-181 18,-177', 'none', ' stroke="' + hi + '" stroke-width="3" stroke-linecap="round"');
    } else if (style === 'wavy') {
      bk = P(WAVYBK, c);
      fr = P('M-36,-148 C-39,-196 39,-196 36,-148 C34,-160 22,-172 2,-172 C-14,-172 -28,-164 -36,-148 Z', c) +
        P('M-36,-152 C-44,-136 -42,-124 -46,-112 C-40,-108 -33,-114 -32,-124 C-31,-136 -32,-144 -31,-152 Z', c) + P('M36,-152 C44,-136 42,-124 46,-112 C40,-108 33,-114 32,-124 C31,-136 32,-144 31,-152 Z', c) +
        PN('M-20,-176 C-8,-181 8,-180 18,-176', 'none', ' stroke="' + hi + '" stroke-width="3" stroke-linecap="round"');
    } else if (style === 'halfup') {
      bk = P('M-40,-148 C-46,-196 46,-196 40,-148 L45,-92 C30,-84 -30,-84 -45,-92 Z', c) + blob([[0, -201, 11]], c);
      fr = P(CAP, c) + R(-8, -193, 16, 6, 3, '#ff4fa3', 2);
    } else if (style === 'sidetail') {
      bk = P(TAILL, c);
      fr = P(CAP, c) + R(-35, -173, 14, 8, 3, '#4fd2ff', 2);
    } else if (style === 'mohawk') {
      fr = STUB + P(MOHA, c) + P('M-9,-180 C-8,-170 8,-170 9,-180 L9,-166 C4,-163 -4,-163 -9,-166 Z', c);
    } else if (style === 'undercut') {
      fr = STUB + P(TOPM, c) + PN('M-14,-190 C0,-198 16,-194 26,-186', 'none', ' stroke="' + hi + '" stroke-width="3" stroke-linecap="round"');
    } else if (style === 'sidepart') {
      fr = P('M-35,-148 C-38,-190 -10,-199 8,-197 C30,-195 40,-176 35,-148 C32,-158 28,-164 22,-169 C8,-166 -14,-166 -24,-173 C-30,-164 -33,-156 -35,-148 Z', c) + PN('M-17,-192 C-14,-182 -12,-174 -8,-168', 'none', ' stroke="' + shade(c, -0.3) + '" stroke-width="2.4" stroke-linecap="round"') + PN('M-4,-190 C10,-190 24,-184 30,-174', 'none', ' stroke="' + hi + '" stroke-width="3" stroke-linecap="round"');
    } else if (style === 'flattop') {
      fr = P(FLAT, c) + PN('M-24,-190 H24', 'none', ' stroke="' + hi + '" stroke-width="3" stroke-linecap="round"');
    } else if (style === 'mullet') {
      bk = P('M-35,-150 C-42,-128 -38,-108 -28,-98 L28,-98 C38,-108 42,-128 35,-150 Z', c);
      fr = P(CAP, c) + P('M-36,-150 C-40,-140 -39,-130 -36,-122 L-31,-124 C-31,-134 -32,-142 -31,-150 Z', c) + P('M36,-150 C40,-140 39,-130 36,-122 L31,-124 C31,-134 32,-142 31,-150 Z', c);
    } else if (style === 'dreads') {
      for (dx = -1; dx <= 1; dx += 2) { dr += R(dx * 40 - 5, -162, 10, 62, 5, c, 2.2) + R(dx * 33 - 4.5, -158, 9, 44, 4.5, c, 2.2) + C(dx * 40, -104, 3, '#ffd23f', 1.6); }
      bk = dr;
      fr = P(CAP, c) + PN('M-20,-180 V-168 M-8,-186 V-170 M6,-186 V-170 M18,-180 V-168', 'none', ' stroke="' + INK + '" stroke-width="1.6" opacity=".45"');
    } else if (style === 'braids') {
      var br = '', k, side, yy;
      for (side = -1; side <= 1; side += 2) {
        for (k = 0; k < 6; k++) { yy = -132 + k * 11; br += E(side * (36 + (k % 2 ? 2 : -1)), yy, 8, 7, c, 2.2); }
        br += C(side * 37, -64, 5, '#ff4fa3', 2);
      }
      bk = br;
      fr = P('M-36,-148 C-39,-196 39,-196 36,-148 C34,-160 26,-170 4,-172 C-8,-170 -20,-166 -28,-158 C-32,-154 -34,-150 -36,-148 Z', c);
    }
  } else { /* back view: whole head covered */
    var base = 'M-35,-146 C-38,-192 38,-192 35,-146 C33,-140 26,-136 0,-136 C-26,-136 -33,-140 -35,-146 Z';
    if (style === 'short' || style === 'buzz') { fr = P(base, c); }
    else if (style === 'spiky') { fr = P('M-35,-146 L-38,-176 L-27,-170 L-26,-194 L-14,-179 L-8,-202 L3,-182 L13,-201 L18,-179 L30,-193 L29,-171 L39,-176 L35,-146 C33,-140 26,-136 0,-136 C-26,-136 -33,-140 -35,-146 Z', c); }
    else if (style === 'bob') { fr = P('M-41,-146 C-48,-198 48,-198 41,-146 L44,-114 C30,-106 -30,-106 -44,-114 Z', c); }
    else if (style === 'long') { bk = P('M-41,-148 C-48,-200 48,-200 41,-148 L47,-80 C30,-70 -30,-70 -47,-80 Z', c); fr = PN('M-35,-146 C-38,-192 38,-192 35,-146 C33,-136 26,-128 0,-128 C-26,-128 -33,-136 -35,-146 Z', c); }
    else if (style === 'ponytail') { fr = P(base, c); bk = ''; fr += P('M-9,-182 C-24,-164 -18,-130 -13,-106 C-10,-90 10,-90 13,-106 C18,-130 24,-164 9,-182 Z', c) + R(-8, -180, 16, 7, 3, '#ff4fa3', 2); }
    else if (style === 'bun') { fr = P(base, c) + blob([[0, -194, 15]], c) + R(-11, -184, 22, 7, 3, '#ff4fa3', 2); }
    else if (style === 'curly') { fr = blob([[-34, -166, 16], [-22, -186, 17], [0, -192, 18], [22, -186, 17], [34, -166, 16], [-39, -146, 14], [39, -146, 14], [-34, -130, 14], [34, -130, 14], [0, -146, 28], [-14, -128, 14], [14, -128, 14]], c); }
    else if (style === 'quiff') { fr = P(base, c) + P('M-18,-184 C-14,-210 26,-210 32,-182 C22,-192 2,-194 -18,-184 Z', c); }
    else if (style === 'messy') { fr = blob([[-27, -177, 11], [-11, -189, 12], [7, -191, 12], [24, -182, 11], [34, -164, 8], [-34, -162, 8]], c) + P(base, c); }
    else if (style === 'afro') { fr = blob([[-30, -166, 22], [0, -181, 26], [30, -166, 22], [-37, -142, 16], [37, -142, 16], [0, -146, 34], [0, -164, 30]], c); }
    else if (style === 'pigtails') { fr = P(BASE, c) + P(PIGL, c) + P(PIGR, c) + R(-45, -171, 13, 8, 3, '#ff4fa3', 2) + R(32, -171, 13, 8, 3, '#ff4fa3', 2); }
    else if (style === 'spacebuns') { fr = P(BASE, c) + blob([[-25, -181, 13], [25, -181, 13]], c) + R(-35, -172, 20, 7, 3, '#ffd23f', 2) + R(15, -172, 20, 7, 3, '#ffd23f', 2); }
    else if (style === 'pixie') { fr = P(BASE, c); }
    else if (style === 'fringe') { bk = P('M-41,-148 C-48,-200 48,-200 41,-148 L47,-80 C30,-70 -30,-70 -47,-80 Z', c); fr = PN(BASE, c); }
    else if (style === 'wavy') { bk = P(WAVYBK, c); fr = PN(BASE, c); }
    else if (style === 'halfup') { bk = P('M-41,-148 C-48,-198 48,-198 41,-148 L46,-88 C30,-80 -30,-80 -46,-88 Z', c); fr = PN(BASE, c) + blob([[0, -199, 11]], c) + R(-8, -191, 16, 6, 3, '#ff4fa3', 2); }
    else if (style === 'sidetail') { fr = P(BASE, c) + P(TAILL, c) + R(-35, -173, 14, 8, 3, '#4fd2ff', 2); }
    else if (style === 'mohawk') { fr = P(BASE, shade(c, -0.25)) + P('M-10,-180 L-13,-208 L-5,-198 L0,-214 L5,-198 L13,-208 L10,-180 L9,-138 L-9,-138 Z', c); }
    else if (style === 'undercut') { fr = P(BASE, shade(c, -0.25)) + P(TOPM, c); }
    else if (style === 'sidepart') { fr = P(BASE, c); }
    else if (style === 'flattop') { fr = P(FLATB, c); }
    else if (style === 'mullet') { bk = P('M-31,-148 C-38,-124 -32,-106 -21,-96 L21,-96 C32,-106 38,-124 31,-148 Z', c); fr = PN(BASE, c); }
    else if (style === 'dreads') {
      fr = P(BASE, c);
      for (dx = -30; dx <= 30; dx += 10) { fr += R(dx - 4.5, -152, 9, 56 - Math.abs(dx) * 0.4, 4.5, c, 2.2); }
    }
    else if (style === 'braids') {
      fr = P(base, c);
      var b2 = '', kk, sd, y2;
      for (sd = -1; sd <= 1; sd += 2) { for (kk = 0; kk < 6; kk++) { y2 = -130 + kk * 11; b2 += E(sd * (22 + (kk % 2 ? 2 : -1)), y2, 8, 7, c, 2.2); } b2 += C(sd * 22, -62, 5, '#ff4fa3', 2); }
      fr += b2;
    }
  }
  return { bk: bk, fr: fr };
}

/* ---- accessories ---- */
function accParts(kind, col, view) {
  var d = shade(col, -0.22), l = shade(col, 0.3);
  if (kind === 'helmet') {
    /* a road helmet: shell, vents, a small peak and the chin strap */
    return P('M-39,-153 C-43,-214 43,-214 39,-153 C27,-160 -27,-160 -39,-153 Z', col, 2.4) +
      PN('M-22,-196 C-14,-186 -12,-176 -13,-164 M0,-201 V-166 M22,-196 C14,-186 12,-176 13,-164', 'none', ' stroke="' + d + '" stroke-width="5" stroke-linecap="round"') +
      PN('M-30,-185 C-22,-192 22,-192 30,-185', 'none', ' stroke="' + l + '" stroke-width="2.4" stroke-linecap="round" opacity=".8"') +
      (view === 'front' ? P('M-34,-160 C-18,-153 18,-153 34,-160 L32,-155 C16,-149 -16,-149 -32,-155 Z', d, 2) : '') +
      PN('M-35,-154 L-16,-123 M35,-154 L16,-123', 'none', ' stroke="' + INK + '" stroke-width="2.2" stroke-linecap="round"');
  }
  if (kind === 'cap') {
    var dome = P('M-35,-160 C-36,-202 36,-202 35,-160 C20,-165 -20,-165 -35,-160 Z', col) + C(0, -194, 3.2, d, 2);
    if (view === 'front') {
      return dome + P('M-32,-162 C-16,-154 16,-154 32,-162 C31,-156 22,-151 0,-151 C-22,-151 -31,-156 -32,-162 Z', d, 2.2);
    }
    return dome + R(-9, -168, 18, 5, 2, d, 1.8);
  }
  if (kind === 'beanie') {
    return P('M-36,-158 C-42,-212 42,-212 36,-158 Z', col) + R(-38, -166, 76, 13, 6, d, 2.4) + PN('M-24,-165 V-155 M-12,-165 V-155 M0,-165 V-155 M12,-165 V-155 M24,-165 V-155', 'none', ' stroke="' + INK + '" stroke-width="1.4" opacity=".45"') + C(0, -204, 8, l, 2.2);
  }
  if (kind === 'headband') {
    return P('M-35,-164 C-18,-175 18,-175 35,-164 L35,-155 C18,-166 -18,-166 -35,-155 Z', col, 2.2);
  }
  if (kind === 'bow') {
    return '<g transform="translate(-22,-182) rotate(-12)">' + P('M0,0 L-17,-10 L-17,10 Z', col, 2.2) + P('M0,0 L17,-10 L17,10 Z', col, 2.2) + C(0, 0, 4.6, d, 2) + '</g>';
  }
  if (kind === 'party') {
    return P('M-24,-176 L2,-236 L24,-176 Z', col, 2.4) + PN('M-15,-196 L13,-190 M-6,-216 L9,-212', 'none', ' stroke="#ffffff" stroke-width="4" stroke-linecap="round" opacity=".85"') + C(2, -238, 7, '#ffd23f', 2) + PN('M-24,-176 L-30,-150 M24,-176 L30,-150', 'none', ' stroke="' + INK + '" stroke-width="1.6"');
  }
  if (kind === 'crown') {
    return P('M-30,-172 L-33,-210 L-17,-191 L0,-216 L17,-191 L33,-210 L30,-172 Z', '#ffd23f', 2.4) + PN('M-30,-180 L30,-180', 'none', ' stroke="#d9a520" stroke-width="4"') + C(0, -190, 4.5, col, 1.8) + C(-17, -184, 3.2, col, 1.6) + C(17, -184, 3.2, col, 1.6) + C(-33, -212, 3, '#fff', 1.4) + C(0, -218, 3, '#fff', 1.4) + C(33, -212, 3, '#fff', 1.4);
  }
  if (kind === 'viking') {
    return P('M-36,-168 C-52,-170 -62,-192 -56,-222 C-50,-200 -42,-190 -30,-188 Z', '#f5f0e0', 2.2) + P('M36,-168 C52,-170 62,-192 56,-222 C50,-200 42,-190 30,-188 Z', '#f5f0e0', 2.2) +
      P('M-38,-158 C-42,-212 42,-212 38,-158 Z', '#a9b0c2', 2.4) + R(-39, -170, 78, 12, 4, col, 2.2) + PN('M0,-204 V-172', 'none', ' stroke="#7b8296" stroke-width="5" stroke-linecap="round"') + C(-24, -164, 2.4, '#e7eaf2', 0) + C(0, -164, 2.4, '#e7eaf2', 0) + C(24, -164, 2.4, '#e7eaf2', 0);
  }
  if (kind === 'wizard') {
    return E(0, -168, 50, 9, col, 2.4) + P('M-34,-170 C-20,-200 -6,-232 14,-262 C14,-236 22,-200 34,-170 Z', col, 2.4) +
      PN('M-6,-214 l2.6,5.4 5.8,.8 -4.2,4 1,5.8 -5.2,-2.8 -5.2,2.8 1,-5.8 -4.2,-4 5.8,-.8 z M14,-190 l1.8,3.6 4,.6 -2.9,2.8 .7,4 -3.6,-1.9 -3.6,1.9 .7,-4 -2.9,-2.8 4,-.6 z', '#ffd23f') + C(14, -262, 4, '#ffd23f', 1.6);
  }
  if (kind === 'phones') {
    return PN('M-37,-150 C-38,-206 38,-206 37,-150', 'none', ' stroke="' + INK + '" stroke-width="10" stroke-linecap="round"') +
      PN('M-37,-150 C-38,-206 38,-206 37,-150', 'none', ' stroke="' + col + '" stroke-width="5.2" stroke-linecap="round"') +
      E(-37, -148, 7.5, 12, col, 2.4) + E(37, -148, 7.5, 12, col, 2.4) + E(-37, -148, 3, 6, d, 0) + E(37, -148, 3, 6, d, 0);
  }
  return '';
}

/* ---- glasses ---- */
function glassesMarkup(kind) {
  var ey = -146, s = '';
  if (kind === 'round') {
    s = '<circle cx="-12.5" cy="' + ey + '" r="10.5" fill="#ffffff" fill-opacity=".22" stroke="' + INK + '" stroke-width="2.8"/><circle cx="12.5" cy="' + ey + '" r="10.5" fill="#ffffff" fill-opacity=".22" stroke="' + INK + '" stroke-width="2.8"/><path d="M-2,' + ey + ' Q0,' + (ey - 3) + ' 2,' + ey + ' M-23,' + (ey - 1) + ' L-33,' + (ey - 3) + ' M23,' + (ey - 1) + ' L33,' + (ey - 3) + '" stroke="' + INK + '" stroke-width="2.6" fill="none" stroke-linecap="round"/>';
  } else if (kind === 'square') {
    s = '<rect x="-24" y="' + (ey - 9) + '" width="21" height="18" rx="4.5" fill="#ffffff" fill-opacity=".22" stroke="' + INK + '" stroke-width="2.8"/><rect x="3" y="' + (ey - 9) + '" width="21" height="18" rx="4.5" fill="#ffffff" fill-opacity=".22" stroke="' + INK + '" stroke-width="2.8"/><path d="M-3,' + (ey - 3) + ' H3 M-24,' + (ey - 3) + ' L-33,' + (ey - 4) + ' M24,' + (ey - 3) + ' L33,' + (ey - 4) + '" stroke="' + INK + '" stroke-width="2.6" fill="none" stroke-linecap="round"/>';
  } else if (kind === 'cat') {
    s = '<path d="M-25,' + (ey - 6) + ' L-22,' + (ey - 13) + ' C-14,' + (ey - 12) + ' -6,' + (ey - 11) + ' -2,' + (ey - 6) + ' C-1,' + (ey + 4) + ' -7,' + (ey + 9) + ' -14,' + (ey + 9) + ' C-21,' + (ey + 9) + ' -26,' + (ey + 3) + ' -25,' + (ey - 6) + ' Z" fill="#ffffff" fill-opacity=".22" stroke="#ff2d95" stroke-width="3" stroke-linejoin="round"/>' +
      '<path d="M25,' + (ey - 6) + ' L22,' + (ey - 13) + ' C14,' + (ey - 12) + ' 6,' + (ey - 11) + ' 2,' + (ey - 6) + ' C1,' + (ey + 4) + ' 7,' + (ey + 9) + ' 14,' + (ey + 9) + ' C21,' + (ey + 9) + ' 26,' + (ey + 3) + ' 25,' + (ey - 6) + ' Z" fill="#ffffff" fill-opacity=".22" stroke="#ff2d95" stroke-width="3" stroke-linejoin="round"/>' +
      '<path d="M-2,' + (ey - 5) + ' Q0,' + (ey - 8) + ' 2,' + (ey - 5) + ' M-25,' + (ey - 6) + ' L-33,' + (ey - 7) + ' M25,' + (ey - 6) + ' L33,' + (ey - 7) + '" stroke="#ff2d95" stroke-width="2.6" fill="none" stroke-linecap="round"/>';
  } else if (kind === 'sun') {
    s = '<path d="M-26,' + (ey - 8) + ' H-2 V' + (ey + 2) + ' C-2,' + (ey + 10) + ' -8,' + (ey + 12) + ' -14,' + (ey + 12) + ' C-21,' + (ey + 12) + ' -26,' + (ey + 8) + ' -26,' + (ey + 2) + ' Z" fill="#14122a" stroke="' + INK + '" stroke-width="2.6" stroke-linejoin="round"/>' +
      '<path d="M26,' + (ey - 8) + ' H2 V' + (ey + 2) + ' C2,' + (ey + 10) + ' 8,' + (ey + 12) + ' 14,' + (ey + 12) + ' C21,' + (ey + 12) + ' 26,' + (ey + 8) + ' 26,' + (ey + 2) + ' Z" fill="#14122a" stroke="' + INK + '" stroke-width="2.6" stroke-linejoin="round"/>' +
      '<path d="M-2,' + (ey - 6) + ' H2 M-26,' + (ey - 7) + ' L-34,' + (ey - 8) + ' M26,' + (ey - 7) + ' L34,' + (ey - 8) + '" stroke="' + INK + '" stroke-width="3" fill="none" stroke-linecap="round"/>' +
      '<path d="M-22,' + (ey - 3) + ' L-14,' + (ey - 3) + ' M8,' + (ey - 3) + ' L16,' + (ey - 3) + '" stroke="#ffffff" stroke-opacity=".5" stroke-width="2.4" stroke-linecap="round"/>';
  } else if (kind === 'heart') {
    var h = 'M0,8 C-14,-2 -14,-13 -6,-13 C-2.5,-13 0,-10 0,-8.5 C0,-10 2.5,-13 6,-13 C14,-13 14,-2 0,8 Z';
    s = '<g transform="translate(-13,' + (ey + 0.5) + ') scale(1.12)"><path d="' + h + '" fill="#ff4fa3" fill-opacity=".62" stroke="' + INK + '" stroke-width="2.4" stroke-linejoin="round"/></g><g transform="translate(13,' + (ey + 0.5) + ') scale(1.12)"><path d="' + h + '" fill="#ff4fa3" fill-opacity=".62" stroke="' + INK + '" stroke-width="2.4" stroke-linejoin="round"/></g><path d="M-3,' + (ey - 5) + ' Q0,' + (ey - 8) + ' 3,' + (ey - 5) + '" stroke="' + INK + '" stroke-width="2.4" fill="none"/>';
  }
  return s;
}

/* ---- backpack ---- */
function bagBack(col, view) {
  var d = shade(col, -0.25), l = shade(col, 0.3);
  if (view === 'front') {
    return R(-30, -116, 60, 52, 12, d, 2.4);
  }
  return R(-26, -121, 52, 60, 13, col, 2.6) + R(-17, -90, 34, 22, 7, d, 2.2) + PN('M-17,-79 H17', 'none', ' stroke="' + INK + '" stroke-width="2" stroke-dasharray="3 3"') +
    '<path d="M-9,-121 C-9,-134 9,-134 9,-121" fill="none" stroke="' + INK + '" stroke-width="5.4" stroke-linecap="round"/><path d="M-9,-121 C-9,-134 9,-134 9,-121" fill="none" stroke="' + d + '" stroke-width="2.4" stroke-linecap="round"/>' +
    PN('M-12,-112 H12', 'none', ' stroke="' + l + '" stroke-width="3" stroke-linecap="round"') +
    '<g transform="translate(16 -84)"><line x1="0" y1="0" x2="2" y2="12" stroke="' + INK + '" stroke-width="1.6"/><path d="M2,12 l3,6 l6,1 l-4,4 l1,6 l-6,-3 l-6,3 l1,-6 l-4,-4 l6,-1 Z" transform="scale(.75) translate(-2 6)" fill="#ffd23f" stroke="' + INK + '" stroke-width="2"/></g>';
}
function bagStraps(col) {
  var d = shade(col, -0.25);
  return R(-17, -124, 8, 54, 3, d, 2) + R(9, -124, 8, 54, 3, d, 2);
}

/* ---- main builder ---- */
function charMarkup(look, view, o) {
  o = o || {};
  var front = view === 'front';
  var skin = SKIN[look.skin][1], skinD = shade(skin, -0.14), hair = HAIRC[look.hairColor][1], eyec = EYEC[look.eyes][1];
  var top = TOPC[look.topColor][1], topD = shade(top, -0.2), topL = shade(top, 0.35), pants = PANTC[look.pants][1], pantsD = shade(pants, -0.18);
  var acc = TOPC[look.accColor][1];
  var bagCol = o.bagColor || '#ff4fa3';
  var s = '', i, side;
  var boy = look.body === 'boy';
  var browC = (look.hairStyle === 'bald' || look.hairColor === 7 || look.hairColor === 8) ? '#4a3426' : hair;

  s += '<ellipse class="shadow" cx="0" cy="2" rx="34" ry="7" fill="#1b0f45" opacity=".22"/>';

  /* legs */
  function leg(sd) {
    var isBoot = o.bootSide && ((sd < 0 && o.bootSide === 'L') || (sd > 0 && o.bootSide === 'R'));
    var x = sd * 11, g = '';
    if (isBoot) {
      g += R(x - 8, -66, 16, 24, 5, pants, 2.4);
      g += P('M' + (x - 12) + ',-54 L' + (x + 12) + ',-54 L' + (x + 14) + ',-15 C' + (x + 22) + ',-13 ' + (x + 24) + ',-2 ' + (x + 19) + ',0 L' + (x - 19) + ',0 C' + (x - 24) + ',-2 ' + (x - 22) + ',-13 ' + (x - 14) + ',-15 Z', '#3a3f52', 2.4);
      g += R(x - 13, -46, 26, 6, 2, '#d9deee', 1.8) + R(x - 13, -34, 26, 6, 2, '#d9deee', 1.8) + R(x - 14, -22, 28, 6, 2, '#b6ff3b', 1.8);
      g += PN('M' + (x - 19) + ',-3 H' + (x + 19), 'none', ' stroke="#1b0f45" stroke-width="3" stroke-linecap="round" opacity=".6"');
    } else {
      if (look.bottom === 'pants') { g += R(x - 8.5, -66, 17, 56, 5, pants, 2.4); }
      else { g += R(x - 6, -50, 12, 42, 4, skin, 2.2); g += R(x - 7, -16, 14, 9, 3, '#ffffff', 1.8); if (look.bottom === 'shorts') { g += R(x - 9.5, -66, 19, 26, 5, pants, 2.4); } }
      g += P('M' + (x - 12) + ',-10 C' + (x - 12) + ',-12 ' + (x + 9) + ',-12 ' + (x + 12) + ',-8 C' + (x + 15) + ',-6 ' + (x + 14) + ',0 ' + (x + 12) + ',0 L' + (x - 12) + ',0 C' + (x - 14) + ',0 ' + (x - 14) + ',-6 ' + (x - 12) + ',-10 Z', '#ffffff', 2.4);
      g += R(x - 13, -4, 26, 4, 2, top, 1.6);
    }
    return g;
  }
  s += '<g class="legL">' + leg(-1) + '</g><g class="legR">' + leg(1) + '</g>';

  /* body group */
  s += '<g class="bob">';
  var hp = hairParts(look.hairStyle, hair, view);
  var ap = look.acc !== 'none' ? accParts(look.acc, acc, view) : '';
  var wearBag = o.bag === 'wear';

  /* hood behind */
  if (look.top === 'hoodie') { s += E(0, -124, 20, 12, topD, 2.4); }
  /* back hair (front view) */
  if (front && hp.bk) s += hp.bk;
  if (wearBag && front) s += bagBack(bagCol, 'front');

  /* hip piece / skirt */
  if (look.bottom === 'pants' || look.bottom === 'shorts') { s += R(-26, -70, 52, 22, 8, pants, 2.4); }
  else { s += P('M-25,-72 L25,-72 L33,-36 C20,-30 -20,-30 -33,-36 Z', pants, 2.4); }

  /* neck */
  s += R(-8, -130, 16, 14, 4, skinD, 2);

  /* torso */
  var tw = (look.top === 'hoodie' ? 29 : 26) + (boy ? 3 : 0);
  s += R(-tw, -124, tw * 2, 64, 15, top, 2.6);
  if (look.top === 'tee') {
    if (front) s += P('M-9,-124 C-6,-114 6,-114 9,-124', skin, 2);
  } else if (look.top === 'hoodie') {
    if (front) {
      s += P('M-15,-122 C-8,-109 8,-109 15,-122', topD, 2) + R(-17, -92, 34, 22, 8, topD, 2.2) + PN('M-6,-110 V-96 M6,-110 V-96', 'none', ' stroke="#f5f3fa" stroke-width="2.2" stroke-linecap="round"');
    } else { s += P('M-17,-122 C-10,-108 10,-108 17,-122', topD, 2); }
  } else if (look.top === 'jersey') {
    s += PN('M-26,-92 H26', 'none', ' stroke="#ffffff" stroke-width="5"') + PN('M-26,-82 H26', 'none', ' stroke="#ffffff" stroke-width="2.4"');
    if (front) s += P('M-10,-124 L0,-111 L10,-124', skin, 2);
    else s += '<text x="0" y="-97" text-anchor="middle" font-family="Erica One, Impact, sans-serif" font-size="25" fill="#ffffff" stroke="' + INK + '" stroke-width="1.6" paint-order="stroke">' + (look.num || 7) + '</text>';
  }
  if (wearBag && front) s += bagStraps(bagCol);

  /* long hair in back view over torso */
  if (!front && hp.bk) s += hp.bk;
  if (wearBag && !front) s += bagBack(bagCol, 'back');

  /* arms */
  function armGroup(sd, withCrutch) {
    var px = sd * ((withCrutch ? 25 : 29) + (boy ? 3 : 0)), py = withCrutch ? -112 : -114;
    var cls = sd < 0 ? (withCrutch ? 'cL' : 'armL') : (withCrutch ? 'cR' : 'armR');
    var g = '<g class="' + cls + '" data-px="' + px + '" data-py="' + py + '" transform="translate(' + px + ' ' + py + ')">';
    var long = look.top === 'hoodie';
    if (withCrutch) {
      var hx = sd * 5, hy = 32;
      /* crutch shaft */
      g += TL(0, 4, sd * 16, 112, 4.6, '#dfe5f3');
      g += R(sd * 16 - 3.5, 108, 7, 5, 2, '#1b0f45', 0);
      /* arm */
      g += TL(0, 0, sd * 2, 14, 12.5, top);
      g += TL(sd * 2, 12, hx, hy - 2, long ? 10.5 : 8.2, long ? top : skin);
      g += C(hx, hy, 6.2, skin, 2.2);
      /* handle grip */
      g += R(hx - 8, hy - 3, 16, 5.5, 2.5, '#35e0e8', 1.8);
      /* cuff */
      g += '<g transform="translate(' + (sd * 1) + ',-6) rotate(' + (sd * -8) + ')">' + R(-9, -4, 18, 9, 4, '#35e0e8', 2.2) + '</g>';
    } else {
      g += TL(0, 0, sd * 0.5, 15, 12.5, top);
      g += TL(sd * 0.5, 13, sd * 1.5, 34, long ? 10.5 : 8.2, long ? top : skin);
      g += C(sd * 1.6, 38, 6.2, skin, 2.2);
    }
    return g + '</g>';
  }
  s += armGroup(-1, !!o.crutch);
  s += armGroup(1, !!o.crutch);

  /* head */
  s += '<g class="head">';
  s += C(-33.5, -148, 6.5, skin, 2.2) + C(33.5, -148, 6.5, skin, 2.2);
  s += E(0, -150, 33, 31, skin, 2.6);
  if (front) {
    /* freckles & blush */
    if (!boy) { s += E(-21, -137, 6, 3.6, '#ff7aa8', 0).replace('/>', ' opacity=".38"/>') + E(21, -137, 6, 3.6, '#ff7aa8', 0).replace('/>', ' opacity=".38"/>'); }
    if (look.freckles) { s += '<g fill="' + shade(skin, -0.32) + '"><circle cx="-24" cy="-140" r="1.3"/><circle cx="-19" cy="-142" r="1.3"/><circle cx="-16" cy="-138" r="1.3"/><circle cx="24" cy="-140" r="1.3"/><circle cx="19" cy="-142" r="1.3"/><circle cx="16" cy="-138" r="1.3"/><circle cx="-21" cy="-135" r="1.2"/><circle cx="21" cy="-135" r="1.2"/></g>'; }
    /* eyes */
    s += '<g class="eyes">';
    for (side = -1; side <= 1; side += 2) {
      s += E(side * 12.5, -146, 6.6, 7.8, '#ffffff', 2) + C(side * 12.5, -145, 4.6, eyec, 0) + C(side * 12.5, -145, 2.3, '#14102a', 0) + C(side * 12.5 + 1.6, -147.4, 1.5, '#ffffff', 0);
    }
    s += '</g>';
    /* brows */
    s += PN('M-20,-158 Q-12,-162 -5,-158', 'none', ' stroke="' + browC + '" stroke-width="' + (boy ? 4.4 : 3) + '" stroke-linecap="round"') + PN('M20,-158 Q12,-162 5,-158', 'none', ' stroke="' + browC + '" stroke-width="' + (boy ? 4.4 : 3) + '" stroke-linecap="round"');
    /* nose + mouth */
    s += PN('M-2,-139 Q0,-136 2,-139', 'none', ' stroke="' + shade(skin, -0.38) + '" stroke-width="2" stroke-linecap="round"');
    s += '<g class="mouthA">' + PN('M-9,-130 Q0,-121 9,-130', 'none', ' stroke="' + INK + '" stroke-width="2.6" stroke-linecap="round"') + '</g>';
    s += '<g class="mouthB" style="display:none">' + P('M-8,-131 Q0,-118 8,-131 Z', '#7a1f3d', 2.2) + PN('M-5,-128 Q0,-125 5,-128 L4,-130 L-4,-130 Z', '#ffffff') + '</g>';
    s += hp.fr;
    s += glassesMarkup(look.glasses);
    s += ap;
  } else {
    s += hp.fr;
    s += ap;
  }
  s += '</g>'; /* head */
  s += '</g>'; /* bob */
  return s;
}

/* Head-and-shoulders portrait svg */
function bustSVG(look, px, o) {
  o = o || {};
  var sz = px || 64;
  return '<svg class="bust" width="' + sz + '" height="' + sz + '" viewBox="-56 -214 112 112" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' + charMarkup(look, 'front', { bagColor: o.bagColor }) + '</svg>';
}
function fullSVG(look, px, o) {
  o = o || {};
  var h = px || 200, w = Math.round(h * 0.78);
  return '<svg class="fullchar" width="' + w + '" height="' + h + '" viewBox="-62 -222 124 232" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' + charMarkup(look, 'front', o) + '</svg>';
}

  CP.avatar = {
    bust: function (look, px) { return bustSVG(fixLook(look), px || 64); },
    full: function (look, px) { return fullSVG(fixLook(look), px || 160, {}); },
    /* the drawing without its svg box, for the rider-and-bike picture */
    inner: function (look) { return charMarkup(fixLook(look), 'front', {}); },
    /* a round badge: the cartoon head when there is a look, else the first letter on the rider's colour */
    av: function (name, c, look, cls) { var col = /^#[0-9a-fA-F]{6}$/.test(c || '') ? c : '#9aa58e', ch = (String(name || '?').trim()[0] || '?').toUpperCase().replace(/[&<>"']/g, '');
      return '<span class="av' + (look ? ' fc' : '') + (cls ? ' ' + cls : '') + '" style="background:' + col + '">' + (look ? bustSVG(fixLook(look), 64) : ch) + '</span>'; },
    fix: fixLook, random: function (body) { return fixLook(randomLook(body)); }, def: function () { return fixLook(defaultLook()); },
    lists: { ACC_REWARD: ACC_REWARD, SKIN: SKIN, HAIRC: HAIRC, EYEC: EYEC, TOPC: TOPC, PANTC: PANTC, HAIR_STYLES: HAIR_STYLES, BOY_ONLY: BOY_ONLY, BODIES: BODIES, GLASS_STYLES: GLASS_STYLES, ACC_STYLES: ACC_STYLES, TOP_STYLES: TOP_STYLES, BOTTOM_STYLES: BOTTOM_STYLES, HEIGHTS: HEIGHTS }
  };
})(typeof window !== 'undefined' ? window : globalThis);
