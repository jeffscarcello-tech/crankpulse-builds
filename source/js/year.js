/* CrankPulse year in review: one year (or all time) of the current rider's rides: totals, longest ride, biggest climb,
   favourite route, busiest month, badges earned that year, and every ride on one map ("where I've been"). */
(function (root) {
  const CP = root.CP = root.CP || {};
  const U = CP.u, A = () => CP.app;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [].slice.call((r || document).querySelectorAll(s));
  const Y = { on: false, year: null, map: null, host: null, sum: null };
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  /* the numbers for one year (y = a year number, or 'all') */
  function summary(rides, y) {
    const L = rides.filter(r => y === 'all' || new Date(r.startT).getFullYear() === y);
    const s = { year: y, title: y === 'all' ? 'All my rides' : 'My ' + y + ' on the bike', rides: L.length, dist: 0, time: 0, asc: 0, days: 0, longest: null, climb: null, fav: null, months: new Array(12).fill(0), lines: [], badges: [] };
    const days = new Set(), rn = {};
    L.forEach(r => {
      s.dist += r.dist || 0; s.time += r.timer || 0; s.asc += r.asc || 0; const d = new Date(r.startT); days.add(d.toDateString()); s.months[d.getMonth()] += (r.dist || 0) / 1000;
      if (!s.longest || (r.dist || 0) > s.longest.dist) s.longest = r; if (!s.climb || (r.asc || 0) > (s.climb.asc || 0)) s.climb = r;
      if (r.routeName) rn[r.routeName] = (rn[r.routeName] || 0) + 1;
      if (r.trace) s.lines.push(r.trace);
    });
    s.days = days.size;
    const fav = Object.keys(rn).sort((a, b) => rn[b] - rn[a])[0]; if (fav) s.fav = { name: fav, n: rn[fav] };
    if (s.climb && !(s.climb.asc > 0)) s.climb = null;
    const got = CP.badges.earned(rides); s.badges = CP.badges.BADGES.filter(b => got[b.id] && (y === 'all' || new Date(got[b.id]).getFullYear() === y));
    s.missing = L.filter(r => r.hasGps && !r.trace).map(r => r.id);
    return s;
  }
  function cleanup() { if (Y.map) { Y.map.destroy(); Y.map = null; } }
  function open() { Y.on = true; Y.year = null; }
  function close() { cleanup(); Y.on = false; }
  function mount(el) {
    Y.host = el; cleanup();
    el.innerHTML = '<p class="dim">Loading…</p>';
    CP.riders.rides().then(rides => {
      const ys = [...new Set(rides.map(r => new Date(r.startT).getFullYear()))].sort((a, b) => b - a);
      if (Y.year == null) Y.year = ys[0] || new Date().getFullYear();
      const s = Y.sum = summary(rides, Y.year), mx = Math.max(1, ...s.months);
      const big = (l, v) => '<div class="st"><span class="lb">' + l + '</span><b class="big">' + v + '</b></div>';
      const rideBtn = (id, label, r, val) => r ? '<button class="item" data-yr="' + U.esc(r.id) + '" id="' + id + '"><span class="l"><b>' + label + '</b><small>' + U.esc((r.name || 'Ride') + ' · ' + U.dateTime(r.startT)) + '</small></span><span class="r">' + val + '</span></button>' : '';
      el.innerHTML = '<button class="btn" id="yrBack" style="margin-bottom:12px">‹ All rides</button>' +
        '<div class="seg" id="yrSeg">' + ys.map(y => '<button data-y="' + y + '" aria-pressed="' + (Y.year === y) + '">' + y + '</button>').join('') + '<button data-y="all" aria-pressed="' + (Y.year === 'all') + '">All time</button></div>' +
        '<div class="card"><h2>' + U.esc(s.title) + '</h2>' + (s.rides ? '<div class="stats2">' + big('Rides', s.rides) + big('Distance', U.dist(s.dist) + ' km') + big('Time', U.time(s.time)) + big('Climbing', U.int(s.asc) + ' m') + big('Days riding', s.days) + big('Badges', s.badges.length) + '</div>' : '<p>No rides in ' + U.esc(String(Y.year)) + ' yet.</p>') + '</div>' +
        (s.rides ? '<div class="card"><h2>Best bits</h2><div class="list">' + rideBtn('yrLong', 'Longest ride', s.longest, U.dist(s.longest.dist) + ' km') + rideBtn('yrClimb', 'Biggest climb', s.climb, s.climb ? U.int(s.climb.asc) + ' m' : '') +
          '<div class="item"><span class="l"><b>Favourite route</b><small>' + (s.fav ? U.esc(s.fav.name) : 'Follow a saved route to see your favourite here') + '</small></span><span class="r">' + (s.fav ? s.fav.n + (s.fav.n === 1 ? ' time' : ' times') : '') + '</span></div></div></div>' +
          (Y.year !== 'all' ? '<div class="card"><h2>Month by month</h2><div class="yrm" role="img" aria-label="' + U.esc(s.months.map((v, i) => MON[i] + ' ' + Math.round(v) + ' km').join(', ')) + '">' + s.months.map((v, i) => '<div><i style="height:' + Math.round(v / mx * 100) + '%"></i><span>' + MON[i][0] + '</span></div>').join('') + '</div></div>' : '') +
          (s.badges.length ? '<div class="card"><h2>Badges earned</h2><div class="bdg">' + s.badges.map(b => '<div class="bd on"><span aria-hidden="true">' + b.icon + '</span><b>' + U.esc(b.name) + '</b></div>').join('') + '</div></div>' : '') +
          '<div class="card"><h2>Where I\'ve been</h2><div class="hmap" id="yrMap"></div><p class="dim" id="yrMapN" style="font-size:14px">' + (s.lines.length + s.missing.length) + ' rides with GPS on the map</p></div>' +
          '<button class="btn pri" id="yrShare">Share my ' + (Y.year === 'all' ? 'rides' : U.esc(String(Y.year))) + '</button>' : '');
      $('#yrBack').onclick = () => { close(); A().render(); };
      $$('#yrSeg button').forEach(b => { b.onclick = () => { Y.year = b.dataset.y === 'all' ? 'all' : +b.dataset.y; mount(el); }; });
      $$('[data-yr]', el).forEach(b => { b.onclick = () => { close(); CP.history.open(b.dataset.yr); A().render(); }; });
      $$('.big', el).forEach(e => A().fit(e));
      if (!s.rides) return;
      /* rides saved before outlines were kept: work them out once from the full ride */
      const fill = s.missing.length ? Promise.all(s.missing.slice(0, 400).map(id => CP.store.getRide(id).then(r => { const t = r && CP.store.trace(r.points); if (t) s.lines.push(t); }).catch(() => {}))) : Promise.resolve();
      $('#yrShare').onclick = () => fill.then(() => CP.share.year(s, CP.riders.get(CP.riders.cur())));
      fill.then(() => {
        if (Y.host !== el || Y.sum !== s || !$('#yrMap')) return;
        if (!s.lines.length) { $('#yrMap').innerHTML = '<p class="dim" style="padding:24px;text-align:center">No GPS rides to show.</p>'; return; }
        CP.map.create($('#yrMap'), { follow: false }).then(m => { if (!m) return; if (Y.host !== el || Y.sum !== s) { m.destroy(); return; } Y.map = m; m.setLines(s.lines); m.fitLines(); }).catch(() => { $('#yrMap').innerHTML = '<p class="dim" style="padding:24px;text-align:center">The map needs a connection the first time.</p>'; });
      });
    }).catch(() => { el.innerHTML = '<div class="card"><p>Could not open your rides.</p></div>'; });
  }
  CP.year = { summary, open, close, mount, cleanup, state: () => Y };
})(typeof window !== 'undefined' ? window : globalThis);
