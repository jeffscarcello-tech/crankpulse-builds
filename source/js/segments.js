/* CrankPulse segments: cut a segment out of a ride, and find each time a ride rode it (start, through the middle, to the end,
   in that order and about the right length). Pure logic, testable without a screen. Also XP and levels. */
(function (root) {
  const CP = root.CP = root.CP || {};
  const D = (a, b) => CP.geo.dist(a.lat, a.lon, b[0], b[1]);
  const gps = pts => (pts || []).filter(p => p.lat != null && p.lon != null);
  /* along-the-road distance of each point (the recorder's own distance when it has it) */
  function along(P) { const out = []; let d = 0; for (let i = 0; i < P.length; i++) { if (i) d += CP.geo.dist(P[i - 1].lat, P[i - 1].lon, P[i].lat, P[i].lon); out.push(P[i].d != null ? P[i].d : d); } return out; }
  /* the part of a ride from point a to point b, kept to a point every ~20 m (at most 500) */
  function cut(points, a, b) {
    const P = gps(points), A = along(P); if (b <= a || b >= P.length) return null;
    const keep = [[P[a].lat, P[a].lon]]; let last = A[a];
    for (let i = a + 1; i < b; i++) if (A[i] - last >= 20) { keep.push([P[i].lat, P[i].lon]); last = A[i]; }
    keep.push([P[b].lat, P[b].lon]);
    let pts = keep; if (pts.length > 500) { const st = pts.length / 499; pts = []; for (let i = 0; i < 499; i++) pts.push(keep[Math.floor(i * st)]); pts.push(keep[keep.length - 1]); }
    return { pts: pts.map(p => [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6]), dist: Math.round(A[b] - A[a]), t: P[b].t - P[a].t };
  }
  /* the fastest time (ms) a ride took over the segment, or null if it never rode it */
  const NEAR = 25, MID = 40;
  function match(seg, points) {
    const P = gps(points); if (P.length < 2 || !seg || !seg.pts || seg.pts.length < 2) return null;
    const S = seg.pts[0], E = seg.pts[seg.pts.length - 1], mids = [seg.pts[Math.floor(seg.pts.length / 3)], seg.pts[Math.floor(seg.pts.length * 2 / 3)]], A = along(P);
    let best = null;
    for (let i = 0; i < P.length; i++) {
      if (D(P[i], S) >= NEAR) continue;
      let a = i; while (a + 1 < P.length && D(P[a + 1], S) < D(P[a], S)) a++;        // the point closest to the start
      let found = false;
      for (let j = a + 1; j < P.length; j++) {
        const len = A[j] - A[a]; if (len > seg.dist * 1.3 + 60) break;
        if (D(P[j], E) >= NEAR) continue;
        let b = j; while (b + 1 < P.length && D(P[b + 1], E) < D(P[b], E)) b++;     // the point closest to the end
        const L = A[b] - A[a];
        const through = mids.every(m => { for (let k = a; k <= b; k++) if (D(P[k], m) < MID) return true; return false; });
        if (L >= seg.dist * 0.8 - 60 && through) { const t = P[b].t - P[a].t; if (t > 0 && (best == null || t < best)) best = t; i = b; found = true; }
        break;
      }
      if (!found) i = a;
    }
    return best;
  }
  /* XP, the same sum the server makes: 10 a ride, 1 a km, 1 per 10 m climbed, 20 a workout, 50 an FTP test;
     each level needs 100 XP more than the one before (level 2 at 100, 3 at 300, 4 at 600 ...) */
  function xp(rides) { let n = 0, d = 0, a = 0, w = 0, f = 0; (rides || []).forEach(r => { n++; d += r.dist || 0; a += r.asc || 0; if (r.workoutPart) return; if (r.workout) w++; if (r.workoutTest) f++; }); return Math.round(10 * n + d / 1000 + a / 10 + 20 * w + 50 * f); }
  function level(x) { let l = 1; while (50 * l * (l + 1) <= x) l++; return { level: l, from: 50 * l * (l - 1), to: 50 * l * (l + 1), xp: x }; }
  CP.segs = Object.assign(CP.segs || {}, { cut, match, along, xp, level, NEAR });
})(typeof window !== 'undefined' ? window : globalThis);
