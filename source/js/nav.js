/* CrankPulse navigation logic (no screen): read routes from GPX, TCX and FIT files, work out the turns, follow a rider
   along a route (where they are on it, the next turn, off course and back on), and find the climbs (ClimbPro). */
(function (root) {
  const CP = root.CP = root.CP || {};
  const R2D = 180 / Math.PI, D2R = Math.PI / 180;
  const dist = (a, b) => CP.geo.dist(a[0], a[1], b[0], b[1]);
  function bearing(a, b) { const y = Math.sin((b[1] - a[1]) * D2R) * Math.cos(b[0] * D2R), x = Math.cos(a[0] * D2R) * Math.sin(b[0] * D2R) - Math.sin(a[0] * D2R) * Math.cos(b[0] * D2R) * Math.cos((b[1] - a[1]) * D2R); return (Math.atan2(y, x) * R2D + 360) % 360; }
  const turnOf = (a, b) => ((b - a + 540) % 360) - 180;          // -180..180, plus is to the right

  /* ---------- reading route files ---------- */
  const num = s => { const v = parseFloat(s); return isFinite(v) ? v : null; };
  const unxml = s => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim();
  const tagText = (xml, tag) => { const m = new RegExp('<(?:\\w+:)?' + tag + '\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?' + tag + '>', 'i').exec(xml); return m ? unxml(m[1]) : ''; };
  function gpx(xml) {
    const pts = [], cues = [];
    const re = /<(?:\w+:)?(trkpt|rtept)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?\1>)/gi; let m, kind = null;
    while ((m = re.exec(xml))) {
      if (kind && m[1].toLowerCase() !== kind) continue;          // a file with both: take the first kind found
      kind = m[1].toLowerCase();
      const lat = num((/lat\s*=\s*["']([^"']+)/i.exec(m[2]) || [])[1]), lon = num((/lon\s*=\s*["']([^"']+)/i.exec(m[2]) || [])[1]);
      if (lat == null || lon == null || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
      pts.push([lat, lon, m[3] ? num(tagText(m[3], 'ele')) : null]);
    }
    const wre = /<(?:\w+:)?wpt\b([^>]*?)>([\s\S]*?)<\/(?:\w+:)?wpt>/gi;
    while ((m = wre.exec(xml))) { const lat = num((/lat\s*=\s*["']([^"']+)/i.exec(m[1]) || [])[1]), lon = num((/lon\s*=\s*["']([^"']+)/i.exec(m[1]) || [])[1]); if (lat != null && lon != null) cues.push({ lat, lon, name: tagText(m[2], 'name').slice(0, 60), type: cueType(tagText(m[2], 'type') || tagText(m[2], 'sym')) }); }
    const bare = xml.replace(/<(?:\w+:)?(trkpt|rtept|wpt)\b[\s\S]*?<\/(?:\w+:)?\1>/gi, ''), inner = /<(?:\w+:)?(trk|rte)\b[^>]*>([\s\S]*)/i.exec(bare);
    return { name: (inner && tagText(inner[2], 'name')) || tagText(bare, 'name'), pts, cues };
  }
  function tcx(xml) {
    const pts = [], cues = []; let m;
    const re = /<(?:\w+:)?Trackpoint\b[^>]*>([\s\S]*?)<\/(?:\w+:)?Trackpoint>/gi;
    while ((m = re.exec(xml))) { const lat = num(tagText(m[1], 'LatitudeDegrees')), lon = num(tagText(m[1], 'LongitudeDegrees')); if (lat != null && lon != null) pts.push([lat, lon, num(tagText(m[1], 'AltitudeMeters'))]); }
    const cre = /<(?:\w+:)?CoursePoint\b[^>]*>([\s\S]*?)<\/(?:\w+:)?CoursePoint>/gi;
    while ((m = cre.exec(xml))) { const lat = num(tagText(m[1], 'LatitudeDegrees')), lon = num(tagText(m[1], 'LongitudeDegrees')); if (lat != null && lon != null) cues.push({ lat, lon, name: (tagText(m[1], 'Notes') || tagText(m[1], 'Name')).slice(0, 60), type: cueType(tagText(m[1], 'PointType')) }); }
    return { name: tagText(xml, 'Name') || tagText(xml, 'Id'), pts, cues };
  }
  /* words used for turn types by GPX, TCX and FIT files, into ours */
  function cueType(s) {
    s = String(s || '').toLowerCase().replace(/[\s_-]+/g, ' ');
    if (/u ?turn/.test(s)) return 'uturn';
    if (/sharp left/.test(s)) return 'sharpleft'; if (/sharp right/.test(s)) return 'sharpright';
    if (/slight left|bear left|keep left|left fork/.test(s)) return 'slightleft'; if (/slight right|bear right|keep right|right fork/.test(s)) return 'slightright';
    if (/left/.test(s)) return 'left'; if (/right/.test(s)) return 'right';
    if (/straight|middle fork|continue/.test(s)) return 'straight';
    if (/summit|category|hors/.test(s)) return 'summit'; if (/water/.test(s)) return 'water'; if (/food/.test(s)) return 'food'; if (/danger/.test(s)) return 'danger';
    return 'info';
  }
  const FIT_CP = { 0: 'info', 1: 'summit', 2: 'info', 3: 'water', 4: 'food', 5: 'danger', 6: 'left', 7: 'right', 8: 'straight', 9: 'info', 10: 'summit', 11: 'summit', 12: 'summit', 13: 'summit', 14: 'summit', 15: 'info', 16: 'slightleft', 17: 'slightright', 18: 'straight', 19: 'slightleft', 20: 'sharpleft', 21: 'slightright', 22: 'sharpright', 23: 'uturn' };
  /* FIT: records (positions and heights) and course points (turns), from activity or course files */
  function fit(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const hs = b[0]; if (hs < 12 || String.fromCharCode(b[8], b[9], b[10], b[11]) !== '.FIT') throw new Error('not a FIT file');
    const end = Math.min(b.length - 2, hs + dv.getUint32(4, true)), defs = {}, pts = [], cues = []; let p = hs, name = '';
    const semi = v => (v === 0x7FFFFFFF ? null : v * (180 / 2147483648));
    while (p < end) {
      const h = b[p++];
      if (h & 0x80) { const d = defs[(h >> 5) & 3]; if (!d) throw new Error('bad FIT'); p = rec(d, p); continue; }
      const local = h & 15;
      if (h & 0x40) {
        const little = b[p + 1] === 0, glob = little ? dv.getUint16(p + 2, true) : dv.getUint16(p + 2, false), n = b[p + 4]; p += 5;
        const fields = []; for (let i = 0; i < n; i++, p += 3) fields.push([b[p], b[p + 1], b[p + 2]]);
        let dev = 0; if (h & 0x20) { const nd = b[p++]; for (let i = 0; i < nd; i++, p += 3) dev += b[p + 1]; }
        defs[local] = { little, glob, fields, dev }; continue;
      }
      const d = defs[local]; if (!d) throw new Error('bad FIT'); p = rec(d, p);
    }
    function val(f, at, little) {
      const [, size, bt] = f, t = bt & 31;
      if (t === 7) { let s = ''; for (let i = 0; i < size && b[at + i]; i++) s += String.fromCharCode(b[at + i]); try { return decodeURIComponent(escape(s)); } catch (e) { return s; } }
      if (size === 1) return t === 1 ? dv.getInt8(at) : b[at];
      if (size === 2) return t === 3 ? dv.getInt16(at, little) : dv.getUint16(at, little);
      if (size === 4) return t === 5 ? dv.getInt32(at, little) : t === 8 ? dv.getFloat32(at, little) : dv.getUint32(at, little);
      return null;
    }
    function rec(d, at) {
      const o = {}; let q = at; for (const f of d.fields) { o[f[0]] = val(f, q, d.little); q += f[1]; } q += d.dev;
      if (d.glob === 20) { const lat = semi(o[0]), lon = semi(o[1]); if (lat != null && lon != null && o[0] !== undefined) { const alt = o[78] != null && o[78] !== 0xFFFFFFFF ? o[78] / 5 - 500 : o[2] != null && o[2] !== 0xFFFF ? o[2] / 5 - 500 : null; pts.push([lat, lon, alt]); } }
      else if (d.glob === 32) { const lat = semi(o[2]), lon = semi(o[3]); if (lat != null && lon != null && o[2] !== undefined) cues.push({ lat, lon, name: String(o[6] || '').slice(0, 60), type: FIT_CP[o[5]] || 'info' }); }
      else if (d.glob === 31 && typeof o[5] === 'string') name = o[5];
      return q;
    }
    return { name, pts, cues };
  }
  /* any route file, by its contents: FIT (binary), GPX or TCX */
  function parse(data, fileName) {
    let raw;
    if (typeof data !== 'string') { const u8 = data instanceof Uint8Array ? data : new Uint8Array(data); if (u8.length > 12 && String.fromCharCode(u8[8], u8[9], u8[10], u8[11]) === '.FIT') raw = fit(u8); else data = new TextDecoder().decode(u8); }
    if (!raw) { if (/<\s*(\w+:)?TrainingCenterDatabase/i.test(data)) raw = tcx(data); else if (/<\s*(\w+:)?gpx\b/i.test(data)) raw = gpx(data); else throw new Error('not a route file'); }
    if (raw.pts.length < 2) throw new Error('no route in this file');
    return make(raw.pts, { name: raw.name || String(fileName || '').replace(/\.[^.]+$/, '') || 'Route', cues: raw.cues, src: 'file' });
  }

  /* ---------- a route ready to ride ---------- */
  /* pts: [lat, lon, ele|null]. Keeps a point every 5 m or more (at most 6000), works out distances, turns and climbs. */
  function make(pts, o) {
    o = o || {};
    let P = [];
    for (const q of pts) { const x = [+(+q[0]).toFixed(6), +(+q[1]).toFixed(6), q[2] == null || !isFinite(q[2]) ? null : Math.round(q[2] * 10) / 10]; if (!P.length || dist(P[P.length - 1], x) >= 5) P.push(x); }
    if (pts.length > 1 && P.length === 1) P.push([+pts[pts.length - 1][0], +pts[pts.length - 1][1], null]);
    if (P.length > 6000) { const st = (P.length - 1) / 5999, Q = []; for (let i = 0; i < 5999; i++) Q.push(P[Math.round(i * st)]); Q.push(P[P.length - 1]); P = Q; }
    const d = [0]; for (let i = 1; i < P.length; i++) d.push(d[i - 1] + dist(P[i - 1], P[i]));
    const hasEle = P.filter(q => q[2] != null).length >= P.length * 0.8;
    if (hasEle) { let last = null; P.forEach(q => { if (q[2] == null) q[2] = last; else last = q[2]; }); const first = P.find(q => q[2] != null); P.forEach(q => { if (q[2] == null) q[2] = first[2]; }); }
    else P.forEach(q => { q[2] = null; });
    const r = { road: !!o.road, easy: !!o.easy || undefined, mix: o.mix && typeof o.mix === 'object' ? o.mix : undefined, seed: o.seed == null ? undefined : o.seed, id: o.id || 'rt' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36), name: String(o.name || 'Route').slice(0, 60), src: o.src || 'file', pts: P, d, len: d[d.length - 1], hasEle, at: o.at || Date.now() };
    r.cues = (o.cues && o.cues.length ? snapCues(r, o.cues) : turns(r));
    r.asc = 0; if (hasEle) { const s = sample(r, 25); for (let i = 1; i < s.length; i++) if (s[i].e > s[i - 1].e) r.asc += s[i].e - s[i - 1].e; r.asc = Math.round(r.asc); }
    r.climbs = hasEle ? climbs(r) : [];
    return r;
  }
  const kindOf = w => { const a = Math.abs(w); return a > 155 ? 'uturn' : (a > 120 ? 'sharp' : a < 60 ? 'slight' : '') + (w < 0 ? 'left' : 'right'); };
  /* turns from the shape of the line: the bend over 25 m either side of a point */
  function turns(r) {
    const P = r.pts, d = r.d, out = []; if (P.length < 3) return [{ i: P.length - 1, d: r.len, type: 'finish', name: '' }];
    let j0 = 0, j1 = 0; const ang = [];
    for (let i = 0; i < P.length; i++) {
      while (d[i] - d[j0] > 25 && j0 < i) j0++; while (j1 < P.length - 1 && d[j1] - d[i] < 25) j1++;
      const a = j0 < i ? j0 : Math.max(0, i - 1), c = j1 > i ? j1 : Math.min(P.length - 1, i + 1);
      ang.push(a === i || c === i || dist(P[a], P[i]) < 4 || dist(P[i], P[c]) < 4 ? 0 : turnOf(bearing(P[a], P[i]), bearing(P[i], P[c])));
    }
    for (let i = 1; i < P.length - 1; i++) {
      const v = ang[i]; if (Math.abs(v) < 40) continue;
      let best = i; for (let k = i + 1; k < P.length - 1 && d[k] - d[i] < 30; k++) if (Math.abs(ang[k]) > Math.abs(ang[best])) best = k;   // the sharpest point of this bend
      let w = ang[best]; const last = out[out.length - 1];
      if (last && d[best] - last.d < 45) { if (Math.sign(last.w) === Math.sign(w)) { last.w += w; last.type = kindOf(last.w); } i = best; continue; }   // two bends close together on the same side: one bigger turn
      out.push({ i: best, d: d[best], w, type: kindOf(w), name: '' });
      i = best; while (i + 1 < P.length - 1 && d[i + 1] - d[best] < 30) i++;
    }
    out.push({ i: P.length - 1, d: r.len, type: 'finish', name: '' });
    return out;
  }
  /* turns from the file: put each on the nearest point of the route, in order along it */
  function snapCues(r, cues) {
    const out = []; let from = 0;
    for (const c of cues) {
      let bi = -1, bd = 1e9; for (let i = from; i < r.pts.length; i++) { const x = dist(r.pts[i], [c.lat, c.lon]); if (x < bd) { bd = x; bi = i; } if (bd < 15 && x > 300) break; }
      if (bi < 0 || bd > 80) continue; from = bi; out.push({ i: bi, d: r.d[bi], type: c.type, name: c.name || '' });
    }
    if (!out.length || out[out.length - 1].type !== 'finish') out.push({ i: r.pts.length - 1, d: r.len, type: 'finish', name: '' });
    return out;
  }
  /* the route every `step` metres: { d, e, lat, lon } */
  function sample(r, step) {
    const out = []; let i = 0;
    for (let x = 0; x <= r.len + 1e-6; x += step) { while (i < r.d.length - 2 && r.d[i + 1] < x) i++; const s = r.d[i + 1] - r.d[i] || 1, f = Math.max(0, Math.min(1, (x - r.d[i]) / s)), a = r.pts[i], b = r.pts[i + 1] || a; out.push({ d: x, e: a[2] == null ? null : a[2] + (b[2] - a[2]) * f, lat: a[0] + (b[0] - a[0]) * f, lon: a[1] + (b[1] - a[1]) * f }); }
    if (out.length && out[out.length - 1].d < r.len) { const a = r.pts[r.pts.length - 1]; out.push({ d: r.len, e: a[2], lat: a[0], lon: a[1] }); }
    return out;
  }
  /* height and grade at a distance along the route */
  function eleAt(r, x) { if (!r.hasEle) return null; let lo = 0, hi = r.d.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (r.d[m] <= x) lo = m; else hi = m; } const s = r.d[hi] - r.d[lo] || 1, f = Math.max(0, Math.min(1, (x - r.d[lo]) / s)); return r.pts[lo][2] + (r.pts[hi][2] - r.pts[lo][2]) * f; }
  function gradeAt(r, x) { if (!r.hasEle) return null; const a = Math.max(0, x - 50), b = Math.min(r.len, x + 50); return b - a < 10 ? 0 : (eleAt(r, b) - eleAt(r, a)) / (b - a) * 100; }

  /* ---------- climbs (like ClimbPro) ----------
     The height every 25 m, smoothed; rises that dip less than 10 m are one climb. A climb counts when it is 500 m or more,
     3% or steeper on average, and long times steep is 1,500 or more (Garmin's rule of thumb). */
  const GRADES = [3, 6, 9, 12];
  const band = g => (g < GRADES[0] ? 0 : g < GRADES[1] ? 1 : g < GRADES[2] ? 2 : g < GRADES[3] ? 3 : 4);
  function climbs(r) {
    const s = sample(r, 25); if (s.length < 5) return [];
    const e = s.map((x, i) => { let a = 0, n = 0; for (let k = Math.max(0, i - 2); k <= Math.min(s.length - 1, i + 2); k++) { a += s[k].e; n++; } return a / n; });
    const out = []; let i = 0;
    while (i < e.length - 1) {
      let lo = i; while (lo < e.length - 1 && e[lo + 1] <= e[lo]) lo++;                 // the bottom
      let hi = lo, top = lo;
      for (let k = lo + 1; k < e.length; k++) { if (e[k] > e[top]) top = k; if (e[top] - e[k] >= 10) break; hi = k; }
      const len = s[top].d - s[lo].d, gain = e[top] - e[lo];
      if (len >= 500 && gain / len * 100 >= 3 && gain * 100 >= 1500) out.push(climb(s, e, lo, top));
      i = Math.max(top, lo + 1);
    }
    return out;
  }
  function climb(s, e, a, b) {
    const len = s[b].d - s[a].d, gain = e[b] - e[a], n = Math.max(1, Math.min(40, Math.round(len / (len > 4000 ? 250 : 100)))), seg = [];
    let maxG = 0;
    for (let k = 0; k < n; k++) { const x0 = s[a].d + len * k / n, x1 = s[a].d + len * (k + 1) / n, i0 = a + Math.round((x0 - s[a].d) / 25), i1 = Math.min(b, a + Math.round((x1 - s[a].d) / 25)), g = i1 > i0 ? (e[i1] - e[i0]) / (s[i1].d - s[i0].d) * 100 : 0; maxG = Math.max(maxG, g); seg.push({ d0: x0, d1: x1, g: Math.round(g * 10) / 10, b: band(g) }); }
    return { start: Math.round(s[a].d), end: Math.round(s[b].d), len: Math.round(len), gain: Math.round(gain), grade: Math.round(gain / len * 1000) / 10, max: Math.round(maxG * 10) / 10, e0: Math.round(e[a]), e1: Math.round(e[b]), seg, cat: catOf(gain * 100) };
  }
  /* a rough category by the same score (length in m times grade in %), as cycling sites use: 4 (easiest) to 1, then HC */
  const catOf = sc => (sc >= 64000 ? 'HC' : sc >= 48000 ? '1' : sc >= 32000 ? '2' : sc >= 16000 ? '3' : sc >= 8000 ? '4' : '');

  /* ---------- following a route ----------
     update(fix) answers where the rider is on the route and what to say. It searches near the last place first, so a road
     that crosses itself does not make the rider jump ahead, and looks at the whole route only when off course. */
  const OFF_M = 50, OFF_S = 8000, BACK_M = 25, CALLS = [500, 150, 30];
  function Follower(r, o) {
    o = o || {};
    this.r = r; this.i = 0; this.along = 0; this.off = false; this.offSince = null; this.said = {}; this.done = false; this.started = false; this.lastFix = null; this.rejoin = null;
    this.offM = o.offM || OFF_M; this.offS = o.offS || OFF_S;
  }
  /* the nearest place on the route between point indexes a and b: { i, f, x (distance along), m (metres away) } */
  Follower.prototype.nearest = function (q, a, b) {
    const P = this.r.pts, d = this.r.d; let best = null;
    const k = Math.cos(q[0] * D2R) * 111320, ky = 110540;
    for (let i = Math.max(0, a); i < Math.min(P.length - 1, b); i++) {
      const ax = (P[i][1] - q[1]) * k, ay = (P[i][0] - q[0]) * ky, bx = (P[i + 1][1] - q[1]) * k, by = (P[i + 1][0] - q[0]) * ky, dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
      const f = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0, px = ax + dx * f, py = ay + dy * f, m = Math.sqrt(px * px + py * py);
      if (!best || m < best.m) best = { i, f, x: d[i] + (d[i + 1] - d[i]) * f, m };
    }
    return best || { i: 0, f: 0, x: 0, m: dist(P[0], q) };
  };
  Follower.prototype.update = function (fix) {
    const r = this.r, q = [fix.lat, fix.lon], t = fix.t, ev = [];
    if (this.done) return this.state(ev);
    let n;
    if (!this.started) { n = this.nearest(q, 0, r.pts.length); if (n.m <= this.offM) { this.started = true; ev.push({ k: 'start' }); } }
    else {
      const d = r.d; let a = this.i, b = this.i; while (a > 0 && d[this.i] - d[a] < 150) a--; while (b < r.pts.length - 1 && d[b] - d[this.i] < 600) b++;
      n = this.nearest(q, a, b + 1);
      if (n.m > this.offM) { const g = this.nearest(q, 0, r.pts.length); if (g.m < n.m - 20 && g.m <= this.offM) n = g; }   // picked up the route somewhere else (a shortcut)
    }
    this.lastFix = q;
    if (this.started) {
      if (n.m > this.offM) {
        if (this.offSince == null) this.offSince = t;
        if (!this.off && t - this.offSince >= this.offS) { this.off = true; ev.push({ k: 'off', m: Math.round(n.m) }); }
      } else {
        this.offSince = null;
        if (this.off && n.m <= BACK_M) { this.off = false; ev.push({ k: 'back' }); }
        if (!this.off) { if (n.x >= this.along - 30 || n.x < this.along - 400) { this.i = n.i; this.along = n.x; } }
      }
      if (!this.off) {
        const c = this.next();
        if (c) { const to = c.d - this.along; for (const m of CALLS) { const key = c.i + ':' + m; if (to <= m && to > (m === 30 ? -15 : m * 0.4) && !this.said[key]) { this.said[key] = 1; CALLS.forEach(x => { if (x > m) this.said[c.i + ':' + x] = 1; }); ev.push({ k: c.type === 'finish' ? 'nearEnd' : 'turn', at: m, cue: c, to: Math.max(0, Math.round(to)) }); break; } } }
        if (r.len - this.along < 30 && n.m <= this.offM) { this.done = true; ev.push({ k: 'finish' }); }
      }
    }
    this.rejoin = this.off || !this.started ? this.toRoute(q) : null;
    this.m = n.m;
    return this.state(ev);
  };
  /* the next turn ahead (or the finish) */
  Follower.prototype.next = function () { return this.r.cues.find(c => c.d > this.along + 5) || null; };
  /* the way back to the route: straight to the nearest point ahead (no road map on the phone) */
  Follower.prototype.toRoute = function (q) {
    const a = this.started ? Math.max(0, this.i - 5) : 0, n = this.nearest(q, a, this.r.pts.length), P = this.r.pts[n.i + 1] ? [this.r.pts[n.i][0] + (this.r.pts[n.i + 1][0] - this.r.pts[n.i][0]) * n.f, this.r.pts[n.i][1] + (this.r.pts[n.i + 1][1] - this.r.pts[n.i][1]) * n.f] : this.r.pts[n.i];
    return { m: Math.round(n.m), brg: Math.round(bearing(q, P)), lat: P[0], lon: P[1], x: n.x };
  };
  Follower.prototype.state = function (ev) {
    const c = this.next(), r = this.r;
    return { started: this.started, off: this.off, along: this.along, toEnd: Math.max(0, r.len - this.along), done: this.done, next: c ? { type: c.type, name: c.name, to: Math.max(0, c.d - this.along) } : null, rejoin: this.rejoin, away: this.m, ev, climb: climbAt(r, this.along), grade: gradeAt(r, this.along) };
  };
  /* the climb the rider is on (with what is left), or the next one ahead */
  function climbAt(r, x) {
    for (const c of r.climbs || []) {
      if (x >= c.start && x <= c.end) { const e = eleAt(r, x); return { on: true, c, left: c.end - x, gainLeft: Math.max(0, Math.round(c.e1 - e)), into: x - c.start }; }
      if (c.start > x) return { on: false, c, to: c.start - x };
    }
    return null;
  }

  /* ---------- making routes ---------- */
  /* from a saved ride (to ride it again), or the way back to the start (the ride so far, backwards) */
  function fromRide(ride, name, back) { let P = (ride.points || []).filter(p => p.lat != null).map(p => [p.lat, p.lon, p.alt == null ? null : p.alt]); if (back) P = P.reverse(); return P.length < 2 ? null : make(P, { name: name || ride.name || 'Ride', src: back ? 'back' : 'ride' }); }
  /* past rides that start near here and are about the asked distance (a round trip without a road map) */
  function roundTrips(metas, here, km) { return metas.filter(m => m.hasGps && m.start && Math.abs(m.dist / 1000 - km) <= Math.max(3, km * 0.25) && dist(m.start, here) < 3000).sort((a, b) => Math.abs(a.dist / 1000 - km) - Math.abs(b.dist / 1000 - km)); }
  /* the words for a turn */
  const WORDS = { left: 'Turn left', right: 'Turn right', slightleft: 'Keep left', slightright: 'Keep right', sharpleft: 'Sharp left', sharpright: 'Sharp right', uturn: 'Make a U-turn', straight: 'Go straight', roundabout: 'Roundabout', finish: 'Finish', summit: 'Top of the climb', water: 'Water', food: 'Food', danger: 'Danger', info: 'Note' };
  const ARROW = { left: '⬅', right: '➡', slightleft: '↖', slightright: '↗', sharpleft: '↙', sharpright: '↘', uturn: '↩', straight: '⬆', roundabout: '⟳', finish: '🏁', summit: '⛰', water: '💧', food: '🍴', danger: '⚠', info: 'ℹ' };
  const say = c => (WORDS[c.type] || 'Note') + (c.name && !/^(left|right|straight)$/i.test(c.name) ? ': ' + c.name : '');
  /* small copy for storing: the points and the file's turns (the rest is worked out again) */
  const pack = r => ({ id: r.id, name: r.name, src: r.src, at: r.at, road: r.road || undefined, easy: r.easy || undefined, mix: r.mix || undefined, seed: r.seed, pts: r.pts, cues: r.src === 'file' || r.road ? r.cues.filter(c => c.type !== 'finish').map(c => ({ lat: r.pts[c.i][0], lon: r.pts[c.i][1], type: c.type, name: c.name })) : null });
  const unpack = o => make(o.pts, { id: o.id, name: o.name, src: o.src, at: o.at, cues: o.cues, road: o.road, seed: o.seed, easy: o.easy, mix: o.mix });
  /* a road route from the server (OpenRouteService) into points and turn prompts for make(). The service gives the turns
     with street names; at a point the rider tapped it starts again, so the turn there is worked out from the shape. */
  function road(j) {
    const P = (j && j.pts || []).filter(q => q && isFinite(q[0]) && isFinite(q[1])); if (P.length < 2) return null;
    const cues = (j.cues || []).filter(c => P[c.i]).map(c => ({ i: c.i, lat: P[c.i][0], lon: P[c.i][1], type: c.type, name: c.name || '' }));
    (j.wp || []).forEach(i => {
      if (!P[i] || cues.some(c => Math.abs(c.i - i) <= 2)) return;
      let a = i, b = i; while (a > 0 && dist(P[a], P[i]) < 25) a--; while (b < P.length - 1 && dist(P[b], P[i]) < 25) b++;
      if (a === i || b === i) return; const w = turnOf(bearing(P[a], P[i]), bearing(P[i], P[b]));
      if (Math.abs(w) >= 40) cues.push({ i, lat: P[i][0], lon: P[i][1], type: kindOf(w), name: '' });
    });
    cues.sort((x, y) => x.i - y.i);
    return { pts: P, cues: cues.map(c => ({ lat: c.lat, lon: c.lon, type: c.type, name: c.name })), dist: j.dist, mix: j.mix && typeof j.mix === 'object' ? j.mix : undefined };
  }
  /* compass word for a bearing */
  const compass = b => ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(((b % 360) + 360) % 360 / 45) % 8];

  CP.nav = { parse, gpx, tcx, fit, make, turns, sample, eleAt, gradeAt, climbs, band, GRADES, Follower, climbAt, fromRide, roundTrips, WORDS, ARROW, say, pack, unpack, road, bearing, turnOf, compass, cueType };
})(typeof window !== 'undefined' ? window : globalThis);
