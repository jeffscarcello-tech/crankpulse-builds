/* CrankPulse race your past self: on a route you have ridden before, how far ahead or behind your best time you are.
   - Your past rides that start near the route's start, are about as long, and pass close to the route all along, count as rides of it.
     The fastest (by moving time) is your best.
   - During the ride, "Vs your best" says -0:42 (ahead) or +1:05 (behind) at the same point along the route. The line under the
     top bar shows it too, the spoken updates add it, and finishing faster says "New best!".
   - It needs a route to follow, so the points along the way line up. A route made from one of your rides works too. */
(function (root) {
  const CP = root.CP = root.CP || {};
  const U = CP.u, A = () => CP.app;
  const $ = (s, r) => (r || document).querySelector(s);
  const D = { r: null, best: null, busy: null, cache: {}, done: false, last: null };
  const near = (a, b) => CP.geo.dist(a[0], a[1], b[0], b[1]);
  const pmss = ms => { const s = Math.round(Math.abs(ms) / 1000), m = Math.floor(s / 60), x = s % 60; return m + ':' + String(x).padStart(2, '0'); };
  /* does this ride follow the route? sample 24 points of the route; each needs a ride point within 70 m */
  function follows(ride, r) {
    const P = (ride.points || []).filter(p => p.lat != null); if (P.length < 10) return false;
    const step = Math.max(1, Math.floor(P.length / 1500)), Q = []; for (let i = 0; i < P.length; i += step) Q.push([P[i].lat, P[i].lon]);
    for (let k = 0; k <= 23; k++) { const q = r.pts[Math.round(k / 23 * (r.pts.length - 1))]; if (!Q.some(p => near(p, q) < 70)) return false; }
    return true;
  }
  /* [along the route (m), moving time (ms)] at each point of a past ride */
  function profile(ride, r) {
    const P = (ride.points || []).filter(p => p.lat != null && p.d != null); if (P.length < 2) return null;
    /* distance ridden from the start stands for the distance along the route; the time stops where the route ends */
    const out = [[0, 0]]; let mv = 0;
    for (let i = 1; i < P.length; i++) {
      const dt = P[i].t - P[i - 1].t, dd = P[i].d - P[i - 1].d, x = P[i].d - P[0].d; if (dt > 0 && dt <= 30000 && dd / (dt / 1000) > 0.8) mv += dt;
      if (x >= r.len) { const a = out[out.length - 1], f = x > a[0] ? (r.len - a[0]) / (x - a[0]) : 1; out.push([r.len, a[1] + (mv - a[1]) * f]); return out; }
      out.push([x, mv]);
    }
    return P[P.length - 1].d - P[0].d >= r.len * 0.95 ? out : null;   // a ride that stopped well short of the end does not count
  }
  /* find the best past ride of route r (for rider who); cached per route */
  function find(r, who) {
    if (!r || !r.pts || r.pts.length < 2) return Promise.resolve(null);
    const s0 = r.pts[0]; let key;
    return CP.riders.rides(who).then(metas => {
      key = r.id + '|' + who + '|' + metas.length + '|' + metas.map(m => m.id).sort().join(',').slice(-80); if (D.cache[key] !== undefined) return { hit: D.cache[key] };
      const c = metas.filter(m => m.hasGps && m.start && near(m.start, s0) < 200 && Math.abs(m.dist - r.len) < r.len * 0.15 + 200).slice(0, 12);
      return Promise.all(c.map(m => CP.store.getRide(m.id).catch(() => null)));
    }).then(rides => {
      if (rides && rides.hit !== undefined) return rides.hit;
      let best = null;
      (rides || []).forEach(x => { if (!x || !follows(x, r)) return; const pr = profile(x, r); if (!pr) return; const tm = pr[pr.length - 1][1]; if (!best || tm < best.timer) best = { id: x.id, name: x.name, at: x.startT, timer: tm, pr, n: 0 }; });
      if (best) best.n = (rides || []).filter(x => x && follows(x, r)).length;
      D.cache[key] = best; return best;
    }).catch(() => null);
  }
  /* best moving time at a point along the route */
  function at(pr, x) {
    let lo = 0, hi = pr.length - 1; if (x <= 0) return 0; if (x >= pr[hi][0]) return pr[hi][1];
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pr[m][0] < x) lo = m; else hi = m; }
    const a = pr[lo], b = pr[hi], f = b[0] > a[0] ? (x - a[0]) / (b[0] - a[0]) : 0; return a[1] + (b[1] - a[1]) * f;
  }

  /* ---------- the ride ---------- */
  function begin(r, who) { D.r = r || null; D.best = null; D.done = false; D.last = null; if (r) D.busy = find(r, who).then(b => { if (D.r === r) D.best = b; return b; }); }
  function end() { D.r = null; D.best = null; D.last = null; }
  /* ms behind (+) or ahead (-) of your best, or null */
  function delta(v) {
    const G = CP.guide && CP.guide.state(); if (!D.best || !G || !G.r || G.r !== D.r || !G.f || !G.f.started || G.x < 100) return null;
    return v.timer - at(D.best.pr, G.x);
  }
  function tick(v) {
    const d = delta(v); D.last = d;
    const el = $('#rGh'); if (el) { if (d == null) el.hidden = true; else { el.hidden = false; const t = (d <= 0 ? '🏁 ' + pmss(d) + ' ahead of your best' : '🏁 ' + pmss(d) + ' behind your best'); if (el.textContent !== t) { el.textContent = t; el.className = 'rgh ' + (d <= 0 ? 'ok' : 'bad'); } } }
    const G = CP.guide && CP.guide.state();
    if (D.best && G && G.done && !D.done && G.r === D.r) {
      D.done = true; const gain = D.best.timer - v.timer;
      if (gain > 0) { CP.ride.alert('🏆 New best on this route, ' + pmss(gain) + ' faster!', 3); if (CP.guide) CP.guide.speak('New best on this route! ' + words(-gain).replace(' ahead of your best', ' faster') + '.', { update: true }); }
      else { CP.ride.alert('Finished ' + pmss(-gain) + ' off your best', 2); }
    }
  }
  function words(d) { if (d == null) return ''; const s = Math.round(Math.abs(d) / 1000), m = Math.floor(s / 60), x = s % 60, t = (m ? m + (m === 1 ? ' minute ' : ' minutes ') : '') + (x || !m ? x + (x === 1 ? ' second' : ' seconds') : ''); return t.trim() + (d <= 0 ? ' ahead of your best' : ' behind your best'); }
  const spoken = () => (D.last == null ? '' : words(D.last));
  const field = () => (D.last == null ? U.NA : (D.last <= 0 ? '-' : '+') + pmss(D.last));
  /* for the route page: "Your best: 42:10 (3 rides)" */
  function line(r, who, el) { find(r, who).then(b => { const e = typeof el === 'string' ? $(el) : el; if (!e) return; if (!b) { e.textContent = ''; return; } e.textContent = '🏁 Your best: ' + U.time(b.timer) + ' on ' + new Date(b.at).toLocaleDateString() + (b.n > 1 ? ' (' + b.n + ' rides)' : '') + '. Race it on your next ride.'; }); }
  CP.ghost = { begin, end, tick, delta, find, at, profile, follows, spoken, field, line, state: () => D, forget: () => { D.cache = {}; } };
})(typeof window !== 'undefined' ? window : globalThis);
