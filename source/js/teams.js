/* CrankPulse teams: friends and family by invite code. Each team has a feed of rides (kudos and comments), leaderboards,
   challenges (a total to reach together, a race, or one against one), segments with a crown for the fastest, and members.
   A team belongs to the rider who is riding now: their own account (signed-in account for "me", their linked account otherwise). */
(function (root) {
  const CP = root.CP = root.CP || {};
  const U = CP.u, A = () => CP.app;
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [].slice.call((r || document).querySelectorAll(s));
  const now = () => (root.__cpNow ? root.__cpNow() : Date.now());
  const DAY = 86400000;
  const T = { uid: null, teams: null, id: null, tab: 'feed', period: 'week', metric: 'dist', team: null, feed: null, more: false, segs: null, chal: null, board: null, host: null };
  const st = () => A().st();
  const acc = () => CP.riders.accountFor(CP.riders.cur());
  const call = (p, o) => CP.sync.call(p, o, acc().tok);
  const post = (p, b) => call(p, { method: 'POST', body: JSON.stringify(b || {}) });
  const av = (nm, c, look) => CP.avatar.av(nm, c, look);
  const ago = t => { const s = (now() - t) / 1000; return s < 90 ? 'just now' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : s < 7 * 86400 ? Math.round(s / 86400) + ' d ago' : new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };
  const pbar = (pct, cls) => '<div class="pbar' + (cls ? ' ' + cls : '') + '"><i style="width:' + Math.round(Math.max(0, Math.min(1, pct)) * 100) + '%"></i></div>';
  const ERR = { bad_code: 'No team has that code. Check it and try again.', team_full: 'That team is full (50 riders).', too_many_teams: 'You are in 20 teams already. Leave one first.', slow_down: 'Too many tries. Wait a little.', no_name: 'Give it a name.', bad_challenge: 'Check the name and the dates.', bad_target: 'Enter a goal above zero.', bad_rival: 'Pick who to race.', too_many: 'This team has too many already.', bad_segment: 'Pick at least 100 m of road.', not_owner: 'Only the team owner can do that.', not_yours: 'Only the one who made it (or the team owner) can delete it.', signed_out: 'Sign in again to use teams.' };
  const err = j => (j && ERR[j.error]) || (j && j._status ? 'That did not work. Try again.' : 'No connection. Teams need signal.');

  /* metric values: m, m, ms, count */
  const MET = { dist: ['Distance', v => U.dist(v) + ' km'], asc: ['Climbing', v => U.int(v) + ' m'], time: ['Time', v => U.time(v)], rides: ['Rides', v => U.int(v)], long: ['Longest ride', v => U.dist(v) + ' km'], streak: ['Streak', v => v + (v === 1 ? ' day' : ' days')] };
  const MODES = { team: 'Together', race: 'Race', h2h: '1 v 1' };

  /* ---------- the screen ---------- */
  function html() { return '<div id="tmBody"><div class="card"><p class="dim">Loading…</p></div></div>'; }
  function mount(el) {
    T.host = el; const a = acc(), r = CP.riders.get(CP.riders.cur());
    if (!a.tok || (!a.owner && !a.rider) || (a.owner && CP.riders.cur() !== 'me')) return needLink(el, r);
    if (T.uid !== a.uid) { Object.assign(T, { uid: a.uid, teams: null, id: null, tab: 'feed', team: null, feed: null, segs: null, chal: null, board: null }); }
    if (st().joinCode) { const c = st().joinCode; st().joinCode = null; A().save(); joinSheet(c); }
    if (T.id) return team(el);
    list(el);
  }
  function body() { return T.host && T.host.isConnected ? T.host : null; }
  function needLink(el, r) {
    const nm = CP.riders.name(r), lost = r && r.link && r.link.lost;
    el.innerHTML = '<div class="card"><h2>Teams</h2><p>' + (lost ? U.esc(nm) + '\'s account needs to be linked again before they can use teams.' : 'Teams are for riders with their own account, so their rides, kudos and crowns follow them. ' + U.esc(nm) + ' rides on this phone only.') + '</p><button class="btn pri" id="tmLink">Link ' + U.esc(nm) + '\'s account</button></div>' +
      '<div class="card"><p class="dim">Or change rider with the name at the top.</p></div>';
    $('#tmLink').onclick = () => CP.riders.linkSheet(r);
  }

  /* ---------- your teams ---------- */
  function list(el) {
    const paint = () => {
      if (!body()) return;
      const ts = T.teams || [];
      el.innerHTML = '<div class="card"><h2>Your teams</h2>' + (ts.length ? '<div class="list">' + ts.map(t => '<button class="item" data-tm="' + U.esc(t.id) + '"><span class="av tav">' + U.esc((t.name.trim()[0] || '?').toUpperCase()) + '</span><span class="l"><b>' + U.esc(t.name) + '</b><small>' + t.n + (t.n === 1 ? ' rider' : ' riders') + (t.owner ? ' · you run it' : '') + '</small></span><span class="r">›</span></button>').join('') + '</div>' :
        '<p>Ride with family and friends: see each other\'s rides, give kudos, race on leaderboards and segments, and take on challenges together.</p>') + '</div>' +
        '<div class="row"><button class="btn pri" id="tmNew">Create a team</button><button class="btn" id="tmJoin">Join with a code</button></div>';
      $$('[data-tm]', el).forEach(b => { b.onclick = () => { T.id = b.dataset.tm; T.tab = 'feed'; T.team = T.feed = T.segs = T.chal = T.board = null; team(el); }; });
      $('#tmNew').onclick = newSheet; $('#tmJoin').onclick = () => joinSheet('');
    };
    if (T.teams) paint();
    call('/api/teams').then(j => { if (j.teams) { T.teams = j.teams; paint(); } else if (!T.teams) el.innerHTML = '<div class="card"><p>' + U.esc(err(j)) + '</p><button class="btn" id="tmRetry">Try again</button></div>', $('#tmRetry') && ($('#tmRetry').onclick = () => list(el)); }).catch(() => { if (!T.teams && body()) { el.innerHTML = '<div class="card"><p>No connection. Teams need signal.</p><button class="btn" id="tmRetry">Try again</button></div>'; $('#tmRetry').onclick = () => list(el); } });
  }
  function newSheet() {
    A().sheet('<h3>Create a team</h3><p class="dim">You get a code to share. Anyone with the code can join.</p><input class="field" id="tnName" maxlength="40" placeholder="The Smiths" autocomplete="off"><div class="err" id="tnErr"></div><div class="row"><button class="btn" id="tnNo">Cancel</button><button class="btn pri" id="tnOk">Create</button></div>');
    $('#tnNo').onclick = A().closeSheet;
    $('#tnOk').onclick = () => { const n = $('#tnName').value.trim(), b = $('#tnOk'); if (!n) { $('#tnErr').textContent = ERR.no_name; return; } if (b.disabled) return; b.disabled = true;
      post('/api/teams', { name: n }).then(j => { b.disabled = false; if (!j.ok) { $('#tnErr').textContent = err(j); return; } A().closeSheet(); T.teams = null; T.id = j.team.id; T.tab = 'feed'; T.team = T.feed = T.segs = T.chal = T.board = null; A().render(); shareSheet(j.team); })
        .catch(() => { b.disabled = false; $('#tnErr').textContent = err(); }); };
  }
  function joinSheet(code) {
    A().sheet('<h3>Join a team</h3><p class="dim">Enter the 6-letter code from the person who made the team.</p><input class="field big" id="tjCode" maxlength="6" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="ABC234" value="' + U.esc(code || '') + '" style="text-align:center;letter-spacing:.25em;text-transform:uppercase"><div class="err" id="tjErr"></div><div class="row"><button class="btn" id="tjNo">Cancel</button><button class="btn pri" id="tjOk">Join</button></div>');
    $('#tjNo').onclick = A().closeSheet;
    $('#tjOk').onclick = () => { const c = $('#tjCode').value.trim().toUpperCase(), b = $('#tjOk'); if (!/^[A-Z0-9]{6}$/.test(c)) { $('#tjErr').textContent = 'The code has 6 letters and numbers.'; return; } if (b.disabled) return; b.disabled = true;
      post('/api/teams/join', { code: c }).then(j => { b.disabled = false; if (!j.ok) { $('#tjErr').textContent = err(j); return; } A().closeSheet(); A().toast(j.already ? 'You are already in ' + j.team.name : 'You joined ' + j.team.name); T.teams = null; T.id = j.team.id; T.tab = 'feed'; T.team = T.feed = T.segs = T.chal = T.board = null; if (CP.app) A().go('teams'); scanSoon(1500); })
        .catch(() => { b.disabled = false; $('#tjErr').textContent = err(); }); };
  }
  function inviteText(t) { return 'Join my CrankPulse team "' + t.name + '". Open ' + location.origin + '/?join=' + t.code + ' or go to Teams, tap Join with a code and enter ' + t.code + '.'; }
  function shareSheet(t) {
    A().sheet('<h3>Invite riders to ' + U.esc(t.name) + '</h3><p class="dim">Send them this code. They tap Teams, then Join with a code.</p><div class="tcode" id="tsCode">' + U.esc(t.code) + '</div><div class="row"><button class="btn" id="tsNo">Done</button><button class="btn pri" id="tsGo">Share</button></div>');
    $('#tsNo').onclick = A().closeSheet;
    $('#tsGo').onclick = () => share(t);
  }
  function share(t) {
    const text = inviteText(t), copy = () => { try { navigator.clipboard.writeText(text).then(() => A().toast('Invite copied'), () => A().toast('Code: ' + t.code)); } catch (e) { A().toast('Code: ' + t.code); } };
    try { if (navigator.share) { navigator.share({ title: 'CrankPulse team', text }).catch(e => { if (!e || e.name !== 'AbortError') copy(); }); return; } } catch (e) {}
    copy();
  }

  /* ---------- one team ---------- */
  function team(el) {
    const t = T.team;
    el.innerHTML = '<button class="btn" id="tmBack" style="margin-bottom:12px">‹ All teams</button>' +
      '<div class="card tmh"><div class="tmt"><span class="av tav">' + U.esc(((t && t.name) || '?').trim()[0].toUpperCase()) + '</span><div class="l"><b class="nm" id="tmName">' + U.esc(t ? t.name : 'Team') + '</b><small class="dim">' + (t ? (T.members ? T.members.length + (T.members.length === 1 ? ' rider' : ' riders') + ' · ' : '') + 'code ' + U.esc(t.code) : 'Loading…') + '</small></div></div>' +
      '<div class="row"><button class="btn" id="tmMem">Members</button><button class="btn" id="tmInv">Invite</button></div></div>' +
      '<div id="tmLive"></div>' +
      '<div class="seg sm" id="tmSeg">' + [['feed', 'Feed'], ['plan', 'Plan'], ['board', 'Board'], ['chal', 'Challenges'], ['segs', 'Segments']].map(x => '<button data-tt="' + x[0] + '" aria-pressed="' + (T.tab === x[0]) + '">' + x[1] + '</button>').join('') + '</div><div id="tmPane" style="margin-top:12px"></div>';
    $('#tmBack').onclick = () => { T.id = null; T.team = null; A().render(); };
    $('#tmMem').onclick = membersSheet;
    $('#tmInv').onclick = () => T.team && shareSheet(T.team);
    $$('#tmSeg button').forEach(b => { b.onclick = () => { T.tab = b.dataset.tt; $$('#tmSeg button').forEach(x => x.setAttribute('aria-pressed', x === b)); pane(); }; });
    $$('#tmSeg button').forEach(b => A().fit(b, 11)); A().fit($('#tmName'), 14);
    const id = T.id;
    if (CP.live) CP.live.teamCard($('#tmLive'), id, acc().tok);
    call('/api/teams/' + id).then(j => {
      if (T.id !== id) return;
      if (!j.team) { if (j._status === 404) { T.id = null; T.teams = null; A().toast('You are not in that team any more'); if (body()) A().render(); } else if (!T.team) { const p = $('#tmPane'); if (p) offline(p, () => team(el)); } return; }
      const first = !T.team; T.team = j.team; T.members = j.members; T.me = j.me;
      if (!body()) return; if (first) return team(el);
      const nm = $('#tmName'), sm = nm && nm.parentNode.querySelector('small'); if (nm) { nm.textContent = j.team.name; A().fit(nm, 14); } if (sm) sm.textContent = j.members.length + (j.members.length === 1 ? ' rider' : ' riders') + ' · code ' + j.team.code;
    }).catch(() => { if (!T.team) { const p = $('#tmPane'); if (p) offline(p, () => team(el)); } });
    if (t) pane();
  }
  function pane() {
    const p = $('#tmPane'); if (!p) return;
    if (T.tab === 'feed') feed(p); else if (T.tab === 'plan') CP.tplan.pane(p, T.id); else if (T.tab === 'board') board(p); else if (T.tab === 'chal') challenges(p); else segments(p);
  }
  const offline = (p, again) => { if (!p.isConnected) return; p.innerHTML = '<div class="card"><p>No connection. Teams need signal.</p><button class="btn" id="tpRetry">Try again</button></div>'; $('#tpRetry').onclick = again; };

  /* ---------- feed: the team's rides, newest first, with kudos and comments ---------- */
  function feed(p, more) {
    if (!more && T.feed) paintFeed(p);
    else if (!more) p.innerHTML = '<div class="card"><p class="dim">Loading…</p></div>';
    const before = more && T.feed && T.feed.length ? T.feed[T.feed.length - 1].at : null;
    call('/api/teams/' + T.id + '/feed' + (before ? '?before=' + before : '')).then(j => { if (!j.items) return offline(p, () => feed(p)); T.feed = more ? T.feed.concat(j.items) : j.items; T.more = j.more; if (T.tab === 'feed') paintFeed(p); }).catch(() => { if (!T.feed) offline(p, () => feed(p)); });
  }
  function rideLine(r) { const bits = []; if (r.dist > 0) bits.push(U.dist(r.dist) + ' km'); bits.push(U.time(r.timer)); if (r.asc >= 1) bits.push(U.int(r.asc) + ' m up'); if (r.dist > 0 && !r.indoor) bits.push(U.speed(r.avgSpd) + ' km/h'); return bits.join(' · '); }
  function paintFeed(p) {
    if (!p.isConnected) return;
    const it = T.feed || [];
    p.innerHTML = it.length ? it.map((x, i) => '<div class="card fd"><div class="fdh">' + av(x.name, x.c, x.look) + '<div class="l"><b>' + U.esc(x.name) + '</b><small class="dim">' + U.esc(ago(x.at)) + (x.ride.indoor ? ' · indoors' : '') + '</small></div></div>' +
      '<b class="fdn">' + U.esc(x.ride.name || x.ride.workout || 'Ride') + '</b><p class="fds">' + U.esc(rideLine(x.ride)) + '</p>' +
      (x.comments.length ? '<div class="fdc">' + x.comments.slice(-2).map(c => '<p><b>' + U.esc(c.name) + '</b> ' + U.esc(c.text) + '</p>').join('') + (x.comments.length > 2 ? '<p class="dim">' + (x.comments.length - 2) + ' more</p>' : '') + '</div>' : '') +
      '<div class="row fdb"><button class="btn' + (x.mine ? ' on' : '') + '" data-kd="' + i + '" aria-pressed="' + x.mine + '" aria-label="Kudos">👏 ' + (x.kudos || '') + '</button><button class="btn" data-cm="' + i + '" aria-label="Comments">💬 ' + (x.comments.length || '') + '</button></div></div>').join('') + (T.more ? '<button class="btn" id="fdMore">Show older rides</button>' : '')
      : '<div class="card"><p>No rides yet. Rides from everyone in the team show up here once they are saved to the cloud.</p></div>';
    $$('[data-kd]', p).forEach(b => { b.onclick = () => kudos(T.feed[+b.dataset.kd], b); });
    $$('[data-cm]', p).forEach(b => { b.onclick = () => comments(T.feed[+b.dataset.cm]); });
    const m = $('#fdMore', p); if (m) m.onclick = () => { m.disabled = true; feed(p, true); };
  }
  function kudos(x, b) {
    if (b.disabled) return; b.disabled = true;
    post('/api/teams/kudos', { owner: x.owner, ride: x.id }).then(j => { b.disabled = false; if (!j.ok) return A().toast(err(j)); x.mine = j.mine; x.kudos = j.n; b.textContent = '👏 ' + (j.n || ''); b.classList.toggle('on', j.mine); b.setAttribute('aria-pressed', j.mine); })
      .catch(() => { b.disabled = false; A().toast(err()); });
  }
  function comments(x) {
    A().sheet('<h3>' + U.esc(x.ride.name || 'Ride') + '</h3><p class="dim">' + U.esc(x.name) + ' · ' + U.esc(rideLine(x.ride)) + '</p><div class="list cml">' + (x.comments.length ? x.comments.map((c, i) => '<div class="item">' + av(c.name, c.c, c.look) + '<span class="l"><b>' + U.esc(c.name) + '</b><small class="cmt">' + U.esc(c.text) + '</small></span>' + (c.canDelete ? '<button class="xbtn" data-cx="' + i + '" aria-label="Delete comment">✕</button>' : '') + '</div>').join('') : '<div class="item"><span class="l dim">No comments yet.</span></div>') + '</div>' +
      '<p></p><input class="field" id="cmIn" maxlength="280" placeholder="Say something nice" autocomplete="off"><div class="err" id="cmErr"></div><div class="row"><button class="btn" id="cmNo">Close</button><button class="btn pri" id="cmGo">Send</button></div>');
    $('#cmNo').onclick = () => { A().closeSheet(); const p = $('#tmPane'); if (p && T.tab === 'feed') paintFeed(p); };
    $$('[data-cx]').forEach(b => { b.onclick = () => { const c = x.comments[+b.dataset.cx]; call('/api/teams/comments/' + c.id, { method: 'DELETE' }).then(j => { if (!j.ok) return A().toast(err(j)); x.comments.splice(x.comments.indexOf(c), 1); comments(x); }).catch(() => A().toast(err())); }; });
    $('#cmIn').addEventListener('keydown', e => { if (e.key === 'Enter') $('#cmGo').click(); });
    $('#cmGo').onclick = () => { const t = $('#cmIn').value.trim(), b = $('#cmGo'); if (!t || b.disabled) return; b.disabled = true;
      post('/api/teams/comments', { owner: x.owner, ride: x.id, text: t }).then(j => { b.disabled = false; if (!j.ok) { $('#cmErr').textContent = err(j); return; } j.comment.name = CP.riders.name(CP.riders.get(CP.riders.cur())); j.comment.mine = true; j.comment.canDelete = true; x.comments.push(j.comment); comments(x); })
        .catch(() => { b.disabled = false; $('#cmErr').textContent = err(); }); };
  }

  /* ---------- leaderboard: this week or this month ---------- */
  function range(period) { const d = new Date(now()); if (period === 'month') return [new Date(d.getFullYear(), d.getMonth(), 1).getTime(), new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime()]; const ws = CP.goals.weekStart(now()); return [ws, CP.goals.addDays(ws, 7)]; }
  function board(p) {
    const [from, to] = range(T.period), key = T.period;
    const paint = () => {
      if (!p.isConnected || T.tab !== 'board') return;
      const rows = (T.board && T.board.key === key ? T.board.rows : null), m = T.metric;
      const sorted = rows ? rows.slice().sort((a, b) => (b[m] || 0) - (a[m] || 0) || a.name.localeCompare(b.name)) : null;
      p.innerHTML = '<div class="seg" id="bdP"><button data-p="week" aria-pressed="' + (T.period === 'week') + '">This week</button><button data-p="month" aria-pressed="' + (T.period === 'month') + '">This month</button></div>' +
        '<button class="btn" id="bdMetric" style="margin:10px 0 12px">' + MET[m][0] + ' ▾</button>' +
        '<div class="card"><h2>' + MET[m][0] + (m === 'streak' ? ' (days in a row)' : '') + '</h2>' + (sorted ? '<div class="list">' + sorted.map((r, i) => { const v = r[m] || 0; return '<div class="item lbr' + (r.uid === T.me ? ' me' : '') + '"><span class="rk">' + (v > 0 && i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1) + '</span>' + av(r.name, r.c, r.look) + '<span class="l"><b>' + U.esc(r.name) + '</b><small>Level ' + r.level + ' · ' + r.rides + (r.rides === 1 ? ' ride' : ' rides') + '</small></span><span class="r">' + MET[m][1](v) + '</span></div>'; }).join('') + '</div>' : '<p class="dim">Loading…</p>') + '</div>';
      $$('#bdP button', p).forEach(b => { b.onclick = () => { T.period = b.dataset.p; board(p); }; });
      $('#bdMetric', p).onclick = () => A().choose('Rank by', ['dist', 'asc', 'time', 'long', 'streak'].map(k => [k, MET[k][0]]), T.metric, v => { T.metric = v; paint(); });
    };
    paint();
    call('/api/teams/' + T.id + '/board?from=' + from + '&to=' + to + '&tz=' + new Date(now()).getTimezoneOffset()).then(j => { if (!j.rows) return offline(p, () => board(p)); T.board = { key, rows: j.rows }; paint(); }).catch(() => { if (!T.board || T.board.key !== key) offline(p, () => board(p)); });
  }

  /* ---------- challenges ---------- */
  const fmtM = (m, v) => (m === 'time' ? U.one(v / 3600000) + ' h' : MET[m][1](v));
  function challenges(p) {
    const paint = () => {
      if (!p.isConnected || T.tab !== 'chal') return;
      const cs = T.chal;
      p.innerHTML = '<button class="btn pri" id="chNew" style="margin-bottom:12px">New challenge</button>' + (!cs ? '<div class="card"><p class="dim">Loading…</p></div>' : !cs.length ? '<div class="card"><p>No challenges yet. Try a family Everest: 8,848 m of climbing between you.</p></div>' : cs.map((c, i) => {
        const left = c.fin - now(), started = c.start <= now(), status = c.done ? 'Finished ' + new Date(c.fin).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : !started ? 'Starts ' + new Date(c.start).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : Math.ceil(left / DAY) + (Math.ceil(left / DAY) === 1 ? ' day left' : ' days left');
        const pct = c.mode === 'team' ? c.total / c.target : 0, lead = c.rows[0];
        return '<div class="card ch"><div class="chh"><b class="nm">' + U.esc(c.name) + '</b><span class="chip">' + MODES[c.mode] + '</span></div><small class="dim">' + MET[c.metric][0] + ' · ' + status + '</small>' +
          (c.mode === 'team' ? pbar(pct, pct >= 1 ? 'done' : '') + '<p class="chv"><b>' + fmtM(c.metric, c.total) + '</b> of ' + fmtM(c.metric, c.target) + (pct >= 1 ? ' · done! 🎉' : ' · ' + Math.floor(pct * 100) + '%') + '</p>' :
            (c.done && lead && lead.v > 0 ? '<p class="chv">🏆 <b>' + U.esc(lead.name) + '</b> won</p>' : '')) +
          '<div class="list">' + c.rows.slice(0, c.mode === 'h2h' ? 2 : 10).map((r, k) => '<div class="item lbr' + (r.uid === T.me ? ' me' : '') + '"><span class="rk">' + (k + 1) + '</span>' + av(r.name, r.c, r.look) + '<span class="l"><b>' + U.esc(r.name) + '</b>' + (c.mode === 'team' ? '<small>' + Math.round(c.total > 0 ? r.v / c.total * 100 : 0) + '% of the total</small>' : '') + '</span><span class="r">' + fmtM(c.metric, r.v) + '</span></div>').join('') + '</div>' +
          (c.canDelete ? '<button class="btn sm" data-hd="' + i + '">Delete challenge</button>' : '') + '</div>';
      }).join(''));
      $('#chNew', p).onclick = presetSheet;
      $$('[data-hd]', p).forEach(b => { b.onclick = () => { const c = T.chal[+b.dataset.hd]; A().sheet('<h3>Delete "' + U.esc(c.name) + '"?</h3><p class="dim">It is removed for everyone in the team.</p><div class="row"><button class="btn" id="hdNo">Keep it</button><button class="btn bad" id="hdYes">Delete</button></div>'); $('#hdNo').onclick = A().closeSheet;
        $('#hdYes').onclick = () => call('/api/teams/' + T.id + '/challenges/' + c.id, { method: 'DELETE' }).then(j => { A().closeSheet(); if (!j.ok) return A().toast(err(j)); T.chal = T.chal.filter(x => x !== c); paint(); }).catch(() => A().toast(err())); }; });
    };
    paint();
    call('/api/teams/' + T.id + '/challenges').then(j => { if (!j.challenges) return offline(p, () => challenges(p)); T.chal = j.challenges; paint(); }).catch(() => { if (!T.chal) offline(p, () => challenges(p)); });
  }
  function monthSpan() { const d = new Date(now()); return [new Date(d.getFullYear(), d.getMonth(), 1).getTime(), new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime()]; }
  const PRESETS = [
    { id: 'everest', icon: '🏔️', name: 'Family Everest', how: 'Climb 8,848 m between you', mode: 'team', metric: 'asc', target: 8848, days: 60 },
    { id: 'month', icon: '📅', name: 'Most km this month', how: 'Who rides furthest by the end of the month', mode: 'race', metric: 'dist', month: true },
    { id: 'h2h', icon: '⚔️', name: 'Head to head', how: 'You against one rider for a week', mode: 'h2h', metric: 'dist', days: 7 },
    { id: 'around', icon: '🌍', name: 'Ride to Paris', how: 'Ride 1,000 km together', mode: 'team', metric: 'dist', target: 1000000, days: 90 },
    { id: 'custom', icon: '✏️', name: 'Make your own', how: 'Pick what, how and how long', mode: 'race', metric: 'dist', days: 30 }];
  function presetSheet() {
    A().sheet('<h3>New challenge</h3><div class="list">' + PRESETS.map(x => '<button class="item" data-pr="' + x.id + '"><span class="ti" aria-hidden="true">' + x.icon + '</span><span class="l"><b>' + U.esc(x.name) + '</b><small>' + U.esc(x.how) + '</small></span><span class="r">›</span></button>').join('') + '</div><p></p><button class="btn" id="prNo">Cancel</button>');
    $('#prNo').onclick = A().closeSheet;
    $$('[data-pr]').forEach(b => { b.onclick = () => { const x = PRESETS.find(y => y.id === b.dataset.pr); chalSheet({ name: x.id === 'custom' ? '' : x.name, mode: x.mode, metric: x.metric, target: x.target, days: x.days, month: x.month }); }; });
  }
  /* the target as the rider types it: km, m, hours or rides */
  const UNIT = { dist: ['km', 1000], asc: ['m', 1], time: ['hours', 3600000], rides: ['rides', 1] };
  function chalSheet(c) {
    const ms = (T.members || []).filter(m => m.uid !== T.me);
    if (c.mode === 'h2h' && !ms.length) { A().sheet('<h3>Head to head</h3><p>You need someone to race. Invite a rider to the team first.</p><div class="row"><button class="btn" id="chNo">Back</button><button class="btn pri" id="chInv">Invite</button></div>'); $('#chNo').onclick = presetSheet; $('#chInv').onclick = () => shareSheet(T.team); return; }
    if (c.mode === 'h2h' && !c.vs) c.vs = ms[0].uid;
    const tv = c.target != null ? c.target / UNIT[c.metric][1] : '';
    A().sheet('<h3>New challenge</h3><label class="dim" for="chName">Name</label><input class="field" id="chName" maxlength="50" value="' + U.esc(c.name || '') + '" placeholder="Summer of climbing" autocomplete="off">' +
      '<label class="dim">How</label><div class="seg" id="chMode">' + Object.keys(MODES).map(k => '<button data-md="' + k + '" aria-pressed="' + (c.mode === k) + '">' + MODES[k] + '</button>').join('') + '</div>' +
      '<label class="dim" style="display:block;margin-top:10px">What counts</label><div class="seg" id="chMet">' + [['dist', 'Km'], ['asc', 'Climb'], ['time', 'Hours'], ['rides', 'Rides']].map(k => '<button data-mt="' + k[0] + '" aria-pressed="' + (c.metric === k[0]) + '">' + k[1] + '</button>').join('') + '</div>' +
      (c.mode === 'team' ? '<label class="dim" for="chTgt" style="display:block;margin-top:10px">Goal together (' + UNIT[c.metric][0] + ')</label><input class="field" id="chTgt" inputmode="decimal" value="' + U.esc(tv) + '" placeholder="100">' : '') +
      (c.mode === 'h2h' ? '<label class="dim" style="display:block;margin-top:10px">Against</label><button class="btn" id="chVs">' + U.esc((ms.find(m => m.uid === c.vs) || ms[0]).name) + ' ▾</button>' : '') +
      (c.month ? '<p class="dim" style="margin-top:10px">Runs to the end of this month.</p>' : '<label class="dim" for="chDays" style="display:block;margin-top:10px">How many days</label><input class="field" id="chDays" inputmode="numeric" value="' + (c.days || 30) + '">') +
      '<div class="err" id="chErr"></div><div class="row"><button class="btn" id="chNo">Back</button><button class="btn pri" id="chOk">Start</button></div>');
    const keep = () => { c.name = $('#chName').value; const t = $('#chTgt'); if (t) c.target = parseFloat(t.value.replace(',', '.')) * UNIT[c.metric][1] || null; const d = $('#chDays'); if (d) c.days = parseInt(d.value, 10) || 0; };
    $$('#chMode button').forEach(b => { b.onclick = () => { keep(); c.mode = b.dataset.md; if (c.mode === 'team' && !c.target) c.target = c.metric === 'asc' ? 8848 : c.metric === 'dist' ? 500000 : c.metric === 'time' ? 50 * 3600000 : 30; chalSheet(c); }; });
    $$('#chMet button').forEach(b => { b.onclick = () => { keep(); const old = c.metric; c.metric = b.dataset.mt; if (old !== c.metric) c.target = null; if (c.mode === 'team' && !c.target) c.target = c.metric === 'asc' ? 8848 : c.metric === 'dist' ? 500000 : c.metric === 'time' ? 50 * 3600000 : 30; chalSheet(c); }; });
    const vs = $('#chVs'); if (vs) vs.onclick = () => { keep(); A().choose('Race against', ms.map(m => [m.uid, m.name]), c.vs, v => { c.vs = v; chalSheet(c); }); };
    $('#chNo').onclick = presetSheet;
    $('#chOk').onclick = () => {
      keep(); const e = m => { $('#chErr').textContent = m; };
      const name = c.name.trim(); if (!name) return e('Give it a name.');
      if (c.mode === 'team' && !(c.target > 0)) return e('Enter a goal above zero.');
      let start = now(), fin;
      if (c.month) { [start, fin] = monthSpan(); } else { if (!(c.days >= 1 && c.days <= 365)) return e('Pick 1 to 365 days.'); fin = start + c.days * DAY; }
      const b = $('#chOk'); if (b.disabled) return; b.disabled = true;
      post('/api/teams/' + T.id + '/challenges', { name, mode: c.mode, metric: c.metric, target: c.mode === 'team' ? c.target : null, vs: c.mode === 'h2h' ? c.vs : null, start, fin })
        .then(j => { b.disabled = false; if (!j.ok) return e(err(j)); A().closeSheet(); A().toast('Challenge started'); T.chal = null; T.tab = 'chal'; const p = $('#tmPane'); if (p) { $$('#tmSeg button').forEach(x => x.setAttribute('aria-pressed', x.dataset.tt === 'chal')); challenges(p); } })
        .catch(() => { b.disabled = false; e(err()); });
    };
  }

  /* ---------- segments ---------- */
  function segments(p) {
    const paint = () => {
      if (!p.isConnected || T.tab !== 'segs') return;
      const ss = T.segs;
      p.innerHTML = '<div class="card"><p class="dim" style="margin:0">Make a segment from one of your rides: open it in History and tap Make a segment. Your rides are checked for every segment by themselves.</p></div>' +
        (!ss ? '<div class="card"><p class="dim">Loading…</p></div>' : !ss.length ? '<div class="card"><p>No segments yet. Your local climb or sprint makes a good first one.</p></div>' :
          '<div class="card"><h2>Segments</h2><div class="list">' + ss.map((s, i) => '<button class="item" data-sg="' + i + '">' + shape(s.pts, 'sgi') + '<span class="l"><b>' + U.esc(s.name) + '</b><small>' + U.dist(s.dist) + ' km · ' + (s.crown ? '👑 ' + U.esc(s.crown.name) + ' ' + U.time(s.crown.t) : 'no crown yet') + '</small>' + (s.mine != null ? '<small>Your best ' + U.time(s.mine) + '</small>' : '') + '</span><span class="r">›</span></button>').join('') + '</div></div>') +
        '<button class="btn" id="sgScan">Check my rides now</button>';
      $$('[data-sg]', p).forEach(b => { b.onclick = () => segSheet(T.segs[+b.dataset.sg]); });
      $('#sgScan', p).onclick = () => { const b = $('#sgScan'); b.disabled = true; b.textContent = 'Checking…'; CP.sync.run().then(() => scan(true)).then(n => { A().toast(n ? n + (n === 1 ? ' new time' : ' new times') + ' found' : 'No new times'); T.segs = null; segments(p); }).catch(() => { b.disabled = false; b.textContent = 'Check my rides now'; A().toast(err()); }); };
    };
    paint();
    call('/api/teams/' + T.id + '/segments').then(j => { if (!j.segments) return offline(p, () => segments(p)); T.segs = j.segments; paint(); }).catch(() => { if (!T.segs) offline(p, () => segments(p)); });
  }
  /* the segment's shape, north up, as a small line drawing */
  function shape(pts, cls, hi) {
    const all = (pts || []).concat(hi || []); if (all.length < 2) return '<svg class="' + cls + '" viewBox="0 0 100 100" aria-hidden="true"></svg>';
    let a = 90, b = -90, c = 180, d = -180; all.forEach(q => { a = Math.min(a, q[0]); b = Math.max(b, q[0]); c = Math.min(c, q[1]); d = Math.max(d, q[1]); });
    const k = Math.cos((a + b) / 2 * Math.PI / 180), w = Math.max((d - c) * k, (b - a), 1e-6), sx = q => 8 + ((q[1] - c) * k + (w - (d - c) * k) / 2) / w * 84, sy = q => 92 - ((q[0] - a) + (w - (b - a)) / 2) / w * 84;
    const line = P => P.map((q, i) => (i ? 'L' : 'M') + sx(q).toFixed(1) + ' ' + sy(q).toFixed(1)).join('');
    return '<svg class="' + cls + '" viewBox="0 0 100 100" aria-hidden="true">' + (hi ? '<path d="' + line(pts) + '" class="sgbase"/><path d="' + line(hi) + '" class="sgl"/>' : '<path d="' + line(pts) + '" class="sgl"/>') + '<circle cx="' + sx((hi || pts)[0]).toFixed(1) + '" cy="' + sy((hi || pts)[0]).toFixed(1) + '" r="5" class="sgs"/><circle cx="' + sx((hi || pts)[(hi || pts).length - 1]).toFixed(1) + '" cy="' + sy((hi || pts)[(hi || pts).length - 1]).toFixed(1) + '" r="5" class="sge"/></svg>';
  }
  function segSheet(s) {
    A().sheet('<h3>' + U.esc(s.name) + '</h3><p class="dim">' + U.dist(s.dist) + ' km · green is the start</p>' + shape(s.pts, 'sgbig') + '<div class="list" id="sgBoard"><div class="item"><span class="l dim">Loading…</span></div></div><p></p>' +
      (s.canDelete ? '<div class="row"><button class="btn bad" id="sgDel">Delete</button><button class="btn pri" id="sgOk">Done</button></div>' : '<button class="btn pri" id="sgOk">Done</button>'));
    $('#sgOk').onclick = A().closeSheet;
    const d = $('#sgDel'); if (d) d.onclick = () => { A().sheet('<h3>Delete "' + U.esc(s.name) + '"?</h3><p class="dim">Its times and crown go for everyone in the team.</p><div class="row"><button class="btn" id="sgNo">Keep it</button><button class="btn bad" id="sgYes">Delete</button></div>'); $('#sgNo').onclick = () => segSheet(s);
      $('#sgYes').onclick = () => call('/api/teams/segments/' + s.id, { method: 'DELETE' }).then(j => { A().closeSheet(); if (!j.ok) return A().toast(err(j)); T.segs = (T.segs || []).filter(x => x !== s); const p = $('#tmPane'); if (p) segments(p); }).catch(() => A().toast(err())); };
    call('/api/teams/segments/' + s.id).then(j => { const el = $('#sgBoard'); if (!el) return; if (!j.board) { el.innerHTML = '<div class="item"><span class="l">' + U.esc(err(j)) + '</span></div>'; return; }
      el.innerHTML = j.board.length ? j.board.map((r, i) => '<div class="item lbr' + (r.uid === T.me ? ' me' : '') + '"><span class="rk">' + (i ? i + 1 : '👑') + '</span>' + av(r.name, r.c, r.look) + '<span class="l"><b>' + U.esc(r.name) + '</b><small>' + r.n + (r.n === 1 ? ' time' : ' times') + ' · ' + U.speed(s.dist / (r.t / 1000)) + ' km/h</small></span><span class="r">' + U.time(r.t) + '</span></div>').join('') : '<div class="item"><span class="l dim">No times yet. Ride it to take the crown.</span></div>';
    }).catch(() => { const el = $('#sgBoard'); if (el) el.innerHTML = '<div class="item"><span class="l">No connection.</span></div>'; });
  }

  /* make a segment from part of a saved ride (from the ride's page in History) */
  function makeSheet(ride, prev) {
    const P = (ride.points || []).filter(q => q.lat != null), n = P.length;
    if (n < 3) return A().toast('This ride has no route to cut a segment from');
    const a0 = CP.riders.accountFor(ride.who || 'me');
    if (!a0.tok || (a0.owner && (ride.who || 'me') !== 'me')) return A().toast('Link this rider\'s account to make segments');
    const S = Object.assign({ a: 0, b: n - 1, name: '', team: null, teams: null }, prev || {});
    const all = P.map(q => [q.lat, q.lon]);
    const draw = () => {
      const c = CP.segs.cut(ride.points, S.a, S.b), part = all.slice(S.a, S.b + 1);
      $('#mkShape').innerHTML = shape(all, 'sgbig', part);
      $('#mkInfo').textContent = c ? U.dist(c.dist) + ' km · ' + U.time(c.t) + ' on this ride' : 'Pick a start before the end';
    };
    A().sheet('<h3>Make a segment</h3><p class="dim">Slide to where it starts and ends.</p><div id="mkShape"></div><p class="mki" id="mkInfo"></p>' +
      '<label class="dim" for="mkA">Start</label><input type="range" class="rng" id="mkA" min="0" max="' + (n - 1) + '" value="' + S.a + '"><label class="dim" for="mkB">End</label><input type="range" class="rng" id="mkB" min="0" max="' + (n - 1) + '" value="' + S.b + '">' +
      '<label class="dim" for="mkName">Name</label><input class="field" id="mkName" maxlength="50" placeholder="Hill by the school" autocomplete="off" value="' + U.esc(S.name) + '"><label class="dim">Team</label><button class="btn" id="mkTeam">Loading teams…</button>' +
      '<div class="err" id="mkErr"></div><div class="row"><button class="btn" id="mkNo">Cancel</button><button class="btn pri" id="mkOk">Save</button></div>');
    draw();
    $('#mkA').oninput = e => { S.a = Math.min(+e.target.value, n - 2); if (S.b <= S.a) { S.b = S.a + 1; $('#mkB').value = S.b; } draw(); };
    $('#mkB').oninput = e => { S.b = Math.max(+e.target.value, 1); if (S.a >= S.b) { S.a = S.b - 1; $('#mkA').value = S.a; } draw(); };
    $('#mkNo').onclick = A().closeSheet;
    const tb = $('#mkTeam');
    const showTeam = () => { if (!S.teams.length) { tb.textContent = 'Join or create a team first'; return; } if (!S.teams.some(t => t.id === S.team)) S.team = (S.teams.find(t => t.id === T.id) || S.teams[0]).id; tb.textContent = S.teams.find(t => t.id === S.team).name + ' ▾'; };
    if (S.teams) showTeam(); else CP.sync.call('/api/teams', {}, a0.tok).then(j => { if (!$('#mkTeam')) return; S.teams = j.teams || []; if (!S.teams.length) { tb.textContent = 'Join or create a team first'; return; } S.team = (S.teams.find(t => t.id === T.id) || S.teams[0]).id; tb.textContent = S.teams.find(t => t.id === S.team).name + ' ▾'; }).catch(() => { if ($('#mkTeam')) tb.textContent = 'No connection'; });
    tb.onclick = () => { if (!S.teams || !S.teams.length) { if (S.teams) { A().closeSheet(); A().go('teams'); } return; } S.name = $('#mkName').value;
      A().choose('Which team', S.teams.map(t => [t.id, t.name]), S.team, v => { S.team = v; makeSheet(ride, S); }); };
    $('#mkOk').onclick = () => {
      const e = m => { $('#mkErr').textContent = m; }, nm = $('#mkName').value.trim(), c = CP.segs.cut(ride.points, S.a, S.b);
      if (!c || c.dist < 100) return e('Pick at least 100 m of road.');
      if (c.dist > 100000) return e('Keep it under 100 km.');
      if (!nm) return e('Give it a name.');
      if (!S.team) return e('Pick a team.');
      const b = $('#mkOk'); if (b.disabled) return; b.disabled = true; e('');
      CP.sync.call('/api/teams/' + S.team + '/segments', { method: 'POST', body: JSON.stringify({ name: nm, pts: c.pts, dist: c.dist }) }, a0.tok)
        .then(j => { b.disabled = false; if (!j.ok) return e(err(j)); A().closeSheet(); A().toast('Segment saved. Checking your rides…'); T.segs = null; return CP.sync.run().then(() => scan(true)); })
        .catch(() => { b.disabled = false; e(err()); });
    };
  }

  /* ---------- finding segment times in this phone's rides ----------
     For each account on this phone, every segment of its teams is checked against that account's own rides:
     all of them when the segment is new here, and after that only rides saved to the cloud since the last check. */
  let busy = null, timer = null;
  function scanSoon(ms) { clearTimeout(timer); timer = setTimeout(() => scan(false).catch(() => {}), ms == null ? 2000 : ms); }
  function scan() {
    if (busy) return busy;
    busy = (async () => {
      const s = st(); if (!s.token || !navigator.onLine) return 0;
      s.segScan = s.segScan || {};
      const local = await CP.store.listMeta(), seen = {}, accs = [];
      [{ id: 'me' }].concat(CP.riders.list().filter(r => r.id !== 'me')).forEach(r => { const a = CP.riders.accountFor(r.id); if (a.tok && a.uid && !seen[a.uid] && (a.owner ? r.id === 'me' : true)) { seen[a.uid] = 1; accs.push({ a, who: r.id }); } });
      let found = 0; const keep = {};
      for (const { a, who } of accs) {
        const tl = await CP.sync.call('/api/teams', {}, a.tok); if (!tl.teams) continue;
        const rides = local.filter(m => m.hasGps && m.sync === a.uid && (m.who || 'me') === who);
        for (const t of tl.teams) {
          const sl = await CP.sync.call('/api/teams/' + t.id + '/segments', {}, a.tok); if (!sl.segments) continue;
          for (const sg of sl.segments) {
            const key = a.uid + ':' + sg.id, since = s.segScan[key] || 0, started = Date.now(); keep[key] = since;
            const todo = rides.filter(m => !since || (m.syncAt || 0) > since); if (!todo.length) { if (!since) keep[key] = started; continue; }
            const efforts = [];
            for (const m of todo) { const r = await CP.store.getRide(m.id); const tm = r && CP.segs.match(sg, r.points); if (tm) efforts.push({ ride: m.id, t: tm }); }
            if (efforts.length) { const j = await CP.sync.call('/api/teams/segments/' + sg.id + '/efforts', { method: 'POST', body: JSON.stringify({ efforts }) }, a.tok); if (!j.ok) continue; found += j.saved || 0; }
            keep[key] = started;
          }
        }
      }
      s.segScan = keep; A().save();
      return found;
    })().finally(() => { busy = null; });
    return busy;
  }

  /* ---------- members ---------- */
  function membersSheet() {
    const t = T.team; if (!t) return;
    const ms = T.members || [];
    A().sheet('<h3>' + U.esc(t.name) + '</h3><div class="list">' + ms.map((m, i) => '<div class="item">' + av(m.name, m.c, m.look) + '<span class="l"><b>' + U.esc(m.name) + (m.uid === T.me ? ' (you)' : '') + '</b><small>Level ' + m.level + ' · ' + U.int(m.xp) + ' XP' + (m.owner ? ' · runs the team' : '') + '</small></span>' + (t.owner && m.uid !== T.me ? '<button class="xbtn" data-rm="' + i + '" aria-label="Remove ' + U.esc(m.name) + '">✕</button>' : '') + '</div>').join('') + '</div><p></p>' +
      (t.owner ? '<div class="row"><button class="btn" id="mbRen">Rename</button><button class="btn" id="mbCode">New code</button></div><p></p>' : '') +
      '<div class="row"><button class="btn bad" id="mbLeave">Leave team</button><button class="btn pri" id="mbOk">Done</button></div>');
    $('#mbOk').onclick = A().closeSheet;
    $$('[data-rm]').forEach(b => { b.onclick = () => { const m = ms[+b.dataset.rm]; A().sheet('<h3>Remove ' + U.esc(m.name) + '?</h3><p class="dim">They can join again only with the code. Make a new code to stop that.</p><div class="row"><button class="btn" id="rmNo">Keep</button><button class="btn bad" id="rmYes">Remove</button></div>'); $('#rmNo').onclick = membersSheet;
      $('#rmYes').onclick = () => post('/api/teams/' + t.id + '/remove', { uid: m.uid }).then(j => { if (!j.ok) return A().toast(err(j)); T.members = ms.filter(x => x !== m); membersSheet(); }).catch(() => A().toast(err())); }; });
    const ren = $('#mbRen'); if (ren) ren.onclick = () => { A().sheet('<h3>Rename team</h3><input class="field" id="rnTm" maxlength="40" value="' + U.esc(t.name) + '"><div class="err" id="rnErr"></div><div class="row"><button class="btn" id="rnNo">Cancel</button><button class="btn pri" id="rnOk">Save</button></div>'); $('#rnNo').onclick = membersSheet;
      $('#rnOk').onclick = () => { const v = $('#rnTm').value.trim(); if (!v) { $('#rnErr').textContent = ERR.no_name; return; } post('/api/teams/' + t.id + '/rename', { name: v }).then(j => { if (!j.ok) { $('#rnErr').textContent = err(j); return; } t.name = j.name; T.teams = null; A().closeSheet(); A().render(); }).catch(() => { $('#rnErr').textContent = err(); }); }; };
    const cd = $('#mbCode'); if (cd) cd.onclick = () => { A().sheet('<h3>Make a new code?</h3><p class="dim">The old code stops working. Riders already in the team stay.</p><div class="row"><button class="btn" id="ncNo">Cancel</button><button class="btn pri" id="ncYes">New code</button></div>'); $('#ncNo').onclick = membersSheet;
      $('#ncYes').onclick = () => post('/api/teams/' + t.id + '/code').then(j => { if (!j.ok) return A().toast(err(j)); t.code = j.code; A().render(); shareSheet(t); }).catch(() => A().toast(err())); };
    $('#mbLeave').onclick = () => { const last = ms.length <= 1; A().sheet('<h3>Leave ' + U.esc(t.name) + '?</h3><p class="dim">' + (last ? 'You are the last rider, so the team and its challenges and segments are deleted.' : t.owner ? 'The rider who joined first after you runs the team from now on.' : 'You can join again with the code.') + '</p><div class="row"><button class="btn" id="lvNo">Stay</button><button class="btn bad" id="lvYes">Leave</button></div>'); $('#lvNo').onclick = membersSheet;
      $('#lvYes').onclick = () => post('/api/teams/' + t.id + '/leave').then(j => { if (!j.ok) return A().toast(err(j)); A().closeSheet(); T.id = null; T.team = null; T.teams = null; A().toast('You left ' + t.name); A().render(); }).catch(() => A().toast(err())); };
  }

  CP.teams = { html, mount, makeSheet, scan, scanSoon, shape, state: () => T, reset: () => { T.uid = null; } };
})(typeof window !== 'undefined' ? window : globalThis);
