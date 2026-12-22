/* CrankPulse team plans: plan a family ride (a day, a time, maybe a team route), say who is coming, add it to the phone's
   calendar for a reminder, see the weather for that time, and share routes with the team so they are in everyone's Routes.
   Everything here needs a connection; a planned ride you are going to is kept on the phone for the Ride tab on the day. */
(function (root) {
  const CP = root.CP = root.CP || {};
  const U = CP.u, A = () => CP.app, S = () => CP.ride.cfg();
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [].slice.call((r || document).querySelectorAll(s));
  const now = () => (root.__cpNow ? root.__cpNow() : Date.now());
  const P = { rides: null, routes: null, tid: null, wx: {} };
  const acc = () => CP.riders.accountFor(CP.riders.cur());
  const call = (p, o) => CP.sync.call(p, o, acc().tok);
  const send = (p, m, b) => call(p, { method: m, body: b ? JSON.stringify(b) : undefined });
  const km = m => U.dist(m) + ' km';
  const when = t => new Date(t).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) + ' · ' + U.clock(t);
  const ERR = { bad_ride: 'Pick a day and time in the next 6 months.', bad_route: 'That route is not in the team any more.', too_many: 'The team has too many of these. Delete some first.', slow_down: 'Too many in a short time. Try again tomorrow.', no_name: 'Give it a name.', bad_route_pts: 'That route cannot be shared.', not_yours: 'Only the one who added it, or the team owner, can delete it.' };
  const err = j => (j && ERR[j.error]) || (j && j._status ? 'That did not work. Try again.' : 'No connection. Teams need signal.');

  /* ---------- the Plan pane of a team ---------- */
  function pane(p, tid) {
    P.tid = tid;
    if (P.rides && P.rides.tid === tid) paint(p); else p.innerHTML = '<div class="card"><p class="dim">Loading…</p></div>';
    Promise.all([call('/api/teams/' + tid + '/rides'), call('/api/teams/' + tid + '/routes')]).then(([a, b]) => {
      if (P.tid !== tid) return;
      if (!a.rides || !b.routes) { if (!P.rides) offline(p, () => pane(p, tid)); return; }
      P.rides = a.rides; P.rides.tid = tid; P.routes = b.routes; keep(tid, a.rides);
      if (p.isConnected) paint(p);
    }).catch(() => { if (!P.rides) offline(p, () => pane(p, tid)); });
  }
  const offline = (p, again) => { if (!p.isConnected) return; p.innerHTML = '<div class="card"><p>No connection. Teams need signal.</p><button class="btn" id="tpRetry">Try again</button></div>'; $('#tpRetry').onclick = again; };
  function paint(p) {
    const rs = P.rides || [], rt = P.routes || [];
    p.innerHTML = '<div class="card"><h2>Planned rides</h2>' + (rs.length ? '<div class="list">' + rs.map(r => '<button class="item" data-pr="' + r.id + '"><span class="l"><b class="nm">' + U.esc(r.title) + '</b><small>' + U.esc(when(r.at)) + (r.route ? ' · ' + U.esc(r.route.name) + ' (' + km(r.route.dist) + ')' : '') + '</small><small>' + (r.going.length ? '✓ ' + U.esc(r.going.join(', ')) : 'Nobody yet') + '</small></span><span class="r">' + (r.me === true ? 'Going' : r.me === false ? 'Not going' : 'Answer') + '</span></button>').join('') + '</div>' : '<p class="dim">Nothing planned yet. Plan a ride and everyone in the team can say if they are coming.</p>') +
      '<button class="btn pri" id="tpNew" style="margin-top:12px">Plan a ride</button></div>' +
      '<div class="card"><h2>Team routes</h2>' + (rt.length ? '<div class="list">' + rt.map(r => '<button class="item" data-tr="' + r.id + '"><span class="l"><b class="nm">' + U.esc(r.name) + '</b><small>' + km(r.dist) + (r.asc ? ' · ' + U.int(r.asc) + ' m up' : '') + ' · from ' + U.esc(r.mine ? 'you' : r.byName) + '</small></span><span class="r">' + (have(r.id) ? 'Saved' : 'Get it') + '</span></button>').join('') + '</div>' : '<p class="dim">No team routes yet.</p>') +
      '<p class="dim" style="font-size:14px">To share one of your routes: Ride, Route, open a route, then Send to team.</p></div>';
    $('#tpNew').onclick = () => planSheet();
    $$('[data-pr]', p).forEach(b => { b.onclick = () => rideSheet(rs.find(x => x.id === b.dataset.pr)); });
    $$('[data-tr]', p).forEach(b => { b.onclick = () => routeSheet(rt.find(x => x.id === b.dataset.tr)); });
    $$('.nm', p).forEach(e => A().fit(e, 12));
  }
  const repaint = () => { const p = $('#tmPane'); if (p && P.tid) pane(p, P.tid); };

  /* planned rides you are going to, kept on this phone for the Ride tab */
  function keep(tid, rides) {
    const s = S(), old = (s.planned || []).filter(x => x.team !== tid && x.at > now() - 6 * 3600000);
    s.planned = old.concat(rides.filter(r => r.me === true).map(r => ({ id: r.id, team: tid, title: r.title, at: r.at, route: r.route ? r.route.id : null, rname: r.route ? r.route.name : null }))).sort((a, b) => a.at - b.at).slice(0, 20);
    A().save();
  }

  function planSheet(pre) {
    const d = new Date(now() + 86400000); d.setHours(10, 0, 0, 0);
    const pad = n => String(n).padStart(2, '0'), ds = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    let route = pre ? pre.route : null; const rt = P.routes || [];
    A().sheet('<h3>Plan a ride</h3><label class="dim" for="tpT">What</label><input class="field" id="tpT" maxlength="50" placeholder="Family ride to the park">' +
      '<div class="tpdt"><div><label class="dim" for="tpD">Day</label><input class="field" id="tpD" type="date" value="' + ds + '"></div><div><label class="dim" for="tpH">Time</label><input class="field" id="tpH" type="time" value="10:00"></div></div>' +
      '<div class="list"><button class="item" id="tpR"><span class="l"><b>Route</b><small>A team route, or none</small></span><span class="r" id="tpRn">None</span></button></div>' +
      '<label class="dim" for="tpN">Note (optional)</label><input class="field" id="tpN" maxlength="120" placeholder="Meet at the front door. Bring a snack">' +
      '<p class="err" id="tpErr"></p><div class="row"><button class="btn" id="tpNo">Cancel</button><button class="btn pri" id="tpOk">Plan it</button></div>');
    $('#tpNo').onclick = A().closeSheet;
    $('#tpR').onclick = () => {
      if (!rt.length) { $('#tpErr').textContent = 'No team routes yet. Send one from your Routes first.'; return; }
      const keepV = { t: $('#tpT').value, d: $('#tpD').value, h: $('#tpH').value, n: $('#tpN').value };
      A().choose('Route', [['', 'No route']].concat(rt.map(r => [r.id, r.name + ' · ' + km(r.dist)])), route || '', v => planSheet(Object.assign(keepV, { route: v || null })));
    };
    $('#tpOk').onclick = () => submit(route);
    if (pre) { $('#tpT').value = pre.t; $('#tpD').value = pre.d; $('#tpH').value = pre.h; $('#tpN').value = pre.n; const x = rt.find(y => y.id === route); $('#tpRn').textContent = x ? x.name : 'None'; }
    function submit(r) {
      const title = $('#tpT').value.trim(), dv = $('#tpD').value, hv = $('#tpH').value, note = $('#tpN').value.trim();
      if (!title) return ($('#tpErr').textContent = 'Say what the ride is.');
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dv), h = /^(\d{1,2}):(\d{2})$/.exec(hv);
      if (!m || !h) return ($('#tpErr').textContent = 'Pick a day and a time.');
      const at = new Date(+m[1], +m[2] - 1, +m[3], +h[1], +h[2]).getTime();
      if (!(at > now() - 3600000)) return ($('#tpErr').textContent = 'That time has passed.');
      $('#tpOk').disabled = true;
      send('/api/teams/' + P.tid + '/rides', 'POST', { title, at, route: r, note }).then(j => {
        if (!j.ok) { $('#tpOk').disabled = false; $('#tpErr').textContent = err(j); return; }
        A().closeSheet(); A().toast('Ride planned. Everyone in the team can see it.'); if (r) fetchRoute(r).catch(() => {}); repaint();
      }).catch(() => { const b = $('#tpOk'); if (b) b.disabled = false; $('#tpErr').textContent = err(null); });
    }
  }
  function rideSheet(r) {
    if (!r) return;
    A().sheet('<h3>' + U.esc(r.title) + '</h3><p><b>' + U.esc(when(r.at)) + '</b></p>' + (r.note ? '<p>' + U.esc(r.note) + '</p>' : '') +
      (r.route ? '<p class="dim">Route: ' + U.esc(r.route.name) + ' · ' + km(r.route.dist) + '</p>' : '') +
      '<p class="dim">Planned by ' + U.esc(r.mine ? 'you' : r.byName) + '. Going: ' + (r.going.length ? U.esc(r.going.join(', ')) : 'nobody yet') + (r.notGoing.length ? '. Not going: ' + U.esc(r.notGoing.join(', ')) : '') + '.</p>' +
      '<div class="tx" id="tpAns"><button data-yes="1" aria-pressed="' + (r.me === true) + '">✓ I\'m going</button><button data-yes="0" aria-pressed="' + (r.me === false) + '">Can\'t go</button></div>' +
      '<div class="wxp" id="tpWx"><p class="dim">Weather: loading…</p></div>' +
      '<div class="list"><button class="item" id="tpCal"><span class="l"><b>Add to my calendar</b><small>With a reminder an hour before</small></span></button>' +
      (r.route ? '<button class="item" id="tpRt"><span class="l"><b>Ride this route</b><small>Saves it in your Routes and sets it for your next ride</small></span></button>' : '') + '</div>' +
      '<div class="row">' + (r.canDelete ? '<button class="btn bad" id="tpDel">Delete</button>' : '') + '<button class="btn pri" id="tpOk">Done</button></div>');
    $('#tpOk').onclick = A().closeSheet;
    $$('#tpAns button').forEach(b => { b.onclick = () => { const yes = b.dataset.yes === '1'; $$('#tpAns button').forEach(x => x.setAttribute('aria-pressed', x === b)); send('/api/teams/' + P.tid + '/rides/' + r.id, 'POST', { yes }).then(j => { if (!j.ok) return A().toast(err(j)); r.me = yes; A().toast(yes ? 'See you there!' : 'OK, maybe next time'); if (yes && r.route) fetchRoute(r.route.id).catch(() => {}); repaint(); }).catch(() => A().toast(err(null))); }; });
    $('#tpCal').onclick = () => calendar(r);
    if ($('#tpRt')) $('#tpRt').onclick = () => fetchRoute(r.route.id).then(x => { CP.routes.choose(x); A().closeSheet(); A().toast('Ready: ' + x.name + ' is set for your next ride', 3500); }).catch(() => A().toast('Could not get the route. Check your signal.'));
    if ($('#tpDel')) $('#tpDel').onclick = () => send('/api/teams/' + P.tid + '/rides/' + r.id, 'DELETE').then(j => { if (!j.ok) return A().toast(err(j)); A().closeSheet(); A().toast('Planned ride deleted'); repaint(); }).catch(() => A().toast(err(null)));
    weather(r).then(t => { const e = $('#tpWx'); if (e) e.innerHTML = t; });
  }
  /* the weather where the ride starts (the route's start, or where you are now) at that time */
  function weather(r) {
    const k = r.id + ':' + r.at; if (P.wx[k]) return Promise.resolve(P.wx[k]);
    const at = r.route ? CP.routes.get(localId(r.route.id)).then(x => (x ? x.pts[0] : call('/api/teams/' + P.tid + '/routes/' + r.route.id).then(j => (j.route ? j.route.pts[0] : null)))).catch(() => null) : Promise.resolve(null);
    return at.then(pt => pt || here()).then(pt => {
      if (!pt) return '<p class="dim">Weather: turn on location to see it.</p>';
      return call('/api/weather?lat=' + (+pt[0]).toFixed(3) + '&lon=' + (+pt[1]).toFixed(3) + '&at=' + Math.round(r.at)).then(j => {
        if (j.far) return '<p class="dim">Weather: the forecast is ready about two weeks before.</p>';
        if (!j.hour) return '<p class="dim">Weather: not available right now.</p>';
        const h = j.hour, O = CP.outside, t = '<p><span aria-hidden="true">' + O.ICON(h.code) + '</span> <b>' + Math.round(h.temp) + '°</b>' + (h.pop != null ? ' · ' + h.pop + '% rain' : '') + (h.wind != null ? ' · wind ' + Math.round(h.wind) + ' km/h from the ' + O.from(h.dir) : '') + '</p>';
        P.wx[k] = t; return t;
      });
    }).catch(() => '<p class="dim">Weather: no connection.</p>');
  }
  function here() {
    const s = CP.ride.state(), f = s.rec && s.rec.lastFix; if (f && f.lat != null) return Promise.resolve([f.lat, f.lon]);
    return new Promise(ok => { if (!navigator.geolocation || typeof navigator.geolocation.getCurrentPosition !== 'function') return ok(null); navigator.geolocation.getCurrentPosition(p => ok([p.coords.latitude, p.coords.longitude]), () => ok(null), { timeout: 10000, maximumAge: 600000 }); });
  }
  /* a calendar file the phone opens in its calendar, with an alarm an hour before */
  function ics(r) {
    const z = t => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''), esc = s => String(s || '').replace(/[\\;,]/g, m => '\\' + m).replace(/\r?\n/g, '\\n');
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CrankPulse//Team ride//EN', 'BEGIN:VEVENT', 'UID:' + r.id + '@crankpulse', 'DTSTAMP:' + z(now()), 'DTSTART:' + z(r.at), 'DTEND:' + z(r.at + 2 * 3600000),
      'SUMMARY:' + esc('🚲 ' + r.title), 'DESCRIPTION:' + esc((r.route ? 'Route: ' + r.route.name + '. ' : '') + (r.note || '') + ' Open CrankPulse to ride.'), 'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(r.title + ' in an hour'), 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n') + '\r\n';
  }
  function calendar(r) {
    const name = 'crankpulse-ride-' + U.fileStamp(r.at) + '.ics', blob = new Blob([ics(r)], { type: 'text/calendar' });
    const dl = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); A().toast('Open the file to add it to your calendar', 3500); };
    try { const f = new File([blob], name, { type: 'text/calendar' }); if (navigator.canShare && navigator.canShare({ files: [f] })) { navigator.share({ files: [f], title: r.title }).catch(e => { if (!e || e.name !== 'AbortError') dl(); }); return; } } catch (e) {}
    dl();
  }

  /* ---------- team routes ---------- */
  const localId = id => 'tm' + id;
  const have = id => (CP.routes.state().list || []).some(o => o.id === localId(id));
  /* a team route into this phone's Routes (kept, so it is ready without signal on the day) */
  function fetchRoute(id) {
    return CP.routes.get(localId(id)).then(x => x || call('/api/teams/' + P.tid + '/routes/' + id).then(j => {
      if (!j.route) throw new Error('gone');
      const r = CP.nav.make(j.route.pts, { id: localId(id), name: j.route.name, src: 'team' });
      return CP.routes.save(r);
    }));
  }
  function routeSheet(r) {
    if (!r) return;
    A().sheet('<h3>' + U.esc(r.name) + '</h3><p class="dim">' + km(r.dist) + (r.asc ? ' · ' + U.int(r.asc) + ' m up' : '') + ' · shared by ' + U.esc(r.mine ? 'you' : r.byName) + '</p>' +
      '<div class="list"><button class="item" id="trGet"><span class="l"><b>' + (have(r.id) ? 'Open in my Routes' : 'Save to my Routes') + '</b><small>Keeps it on this phone, ready without signal</small></span></button><button class="item" id="trUse"><span class="l"><b>Ride this route</b><small>Sets it for your next ride</small></span></button></div>' +
      '<div class="row">' + (r.canDelete ? '<button class="btn bad" id="trDel">Remove from team</button>' : '') + '<button class="btn pri" id="trOk">Done</button></div>');
    $('#trOk').onclick = A().closeSheet;
    $('#trGet').onclick = () => fetchRoute(r.id).then(x => { A().closeSheet(); CP.routes.state().open = x.id; CP.routes.state().build = null; A().go('routes'); }).catch(() => A().toast('Could not get the route. Check your signal.'));
    $('#trUse').onclick = () => fetchRoute(r.id).then(x => { CP.routes.choose(x); A().closeSheet(); A().toast('Ready: ' + x.name + ' is set for your next ride', 3500); repaint(); }).catch(() => A().toast('Could not get the route. Check your signal.'));
    if ($('#trDel')) $('#trDel').onclick = () => send('/api/teams/' + P.tid + '/routes/' + r.id, 'DELETE').then(j => { if (!j.ok) return A().toast(err(j)); A().closeSheet(); A().toast('Removed from the team. Copies people saved stay on their phones.', 3500); repaint(); }).catch(() => A().toast(err(null)));
  }
  /* Routes, a route: send it to one of your teams */
  function sendSheet(route) {
    const T = CP.teams.state(), go = teams => {
      if (!teams.length) return A().toast('Join or make a team first (Teams tab)');
      const one = t => {
        let pts = route.pts; if (pts.length > 4000) { const st = (pts.length - 1) / 3999, q = []; for (let i = 0; i < 3999; i++) q.push(pts[Math.round(i * st)]); q.push(pts[pts.length - 1]); pts = q; }
        A().toast('Sending…');
        send('/api/teams/' + t.id + '/routes', 'POST', { name: route.name, pts: pts.map(p => (p[2] == null ? [p[0], p[1]] : [p[0], p[1], p[2]])), dist: Math.round(route.len), asc: Math.round(route.asc || 0) })
          .then(j => { if (!j.ok) return A().toast(err(j)); A().toast('Sent to ' + t.name + '. It is in their Team routes.', 3500); if (P.tid === t.id) P.rides = null; }).catch(() => A().toast(err(null)));
      };
      if (teams.length === 1) return one(teams[0]);
      A().choose('Send to which team?', teams.map(t => [t.id, t.name]), '', v => one(teams.find(t => t.id === v)));
    };
    if (!acc().tok) return A().toast('Sign in first to share with a team (Settings, Account)');
    if (T.teams) return go(T.teams);
    call('/api/teams').then(j => { if (!j.teams) return A().toast(err(j)); T.teams = j.teams; go(j.teams); }).catch(() => A().toast(err(null)));
  }

  /* ---------- the Ride tab on the day ---------- */
  function today() { const t = now(), d = new Date(t).toDateString(); return (S().planned || []).find(x => new Date(x.at).toDateString() === d && x.at > t - 2 * 3600000) || null; }
  function banner() {
    const x = today(); if (!x) return '';
    return '<div class="card plb"><b>📅 Today: ' + U.esc(x.title) + ' at ' + U.esc(U.clock(x.at)) + '</b>' + (x.rname ? '<small>Route: ' + U.esc(x.rname) + '</small><button class="btn" id="plRt">' + (S().routeId === localId(x.route) ? '✓ Route is set' : 'Use the route') + '</button>' : '') + '</div>';
  }
  function bindBanner() {
    const b = $('#plRt'), x = today(); if (!b || !x) return;
    b.onclick = () => { useRoute(x).then(r => { A().toast('Ready: ' + r.name, 2500); A().render(); }).catch(() => A().toast('Could not get the route. Check your signal.')); };
  }
  const useRoute = x => { P.tid = x.team; return CP.routes.get(localId(x.route)).then(r => r || fetchRoute(x.route)).then(r => { CP.routes.choose(r); return r; }); };
  /* at Start, within 2 hours of a planned ride whose route is not set: offer it */
  function beforeStart(go) {
    const x = today(); if (!x || !x.route || S().routeId === localId(x.route) || Math.abs(x.at - now()) > 2 * 3600000) return go();
    A().sheet('<h3>Ride the planned route?</h3><p><b>' + U.esc(x.title) + '</b> at ' + U.esc(U.clock(x.at)) + ' has a route: <b>' + U.esc(x.rname || 'Team route') + '</b>.</p><div class="err" id="psErr"></div><button class="btn pri" id="psYes">Use the route</button><p></p><button class="btn" id="psNo">' + (S().routeId ? 'Keep the route I chose' : 'Ride without it') + '</button>');
    $('#psNo').onclick = () => { A().closeSheet(); go(); };
    $('#psYes').onclick = () => { const b = $('#psYes'); b.disabled = true; useRoute(x).then(() => { A().closeSheet(); go(); }).catch(() => { if ($('#psErr')) $('#psErr').textContent = 'Could not get the route. Check your signal, or ride without it.'; b.disabled = false; }); };
  }
  CP.tplan = { pane, ics, fetchRoute, sendSheet, banner, bindBanner, beforeStart, today, state: () => P };
})(typeof window !== 'undefined' ? window : globalThis);
