/* CrankPulse badges and unlocks: one-off badges for moments that matter to kids (first ride, first 10 km, before breakfast ...)
   and fun look items earned with levels and badges. Everything is worked out from the rider's own saved rides, so each rider
   on a phone has their own, and a new phone gets them back with the rides. Ids are permanent: new ones go at the end.
   Unlocks only change looks; every item a rider could choose before stays free. */
(function (root) {
  const CP = root.CP = root.CP || {};
  const U = CP.u, A = () => CP.app;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [].slice.call((r || document).querySelectorAll(s));
  const km = r => (r.dist || 0) / 1000, day = t => { const d = new Date(t); return Math.floor((t - d.getTimezoneOffset() * 60000) / 86400000); };
  /* one: a single ride earns it; all: needs the rides so far */
  const BADGES = [
    { id: 'first', icon: '🚲', name: 'First ride', how: 'Finish your first ride', one: () => true },
    { id: 'k5', icon: '🖐️', name: 'High five', how: 'Ride 5 km in one go', one: r => km(r) >= 5 },
    { id: 'k10', icon: '🔟', name: 'Ten km', how: 'Ride 10 km in one go', one: r => km(r) >= 10 },
    { id: 'k25', icon: '⚡', name: 'Twenty-five', how: 'Ride 25 km in one go', one: r => km(r) >= 25 },
    { id: 'k50', icon: '🏅', name: 'Half century', how: 'Ride 50 km in one go', one: r => km(r) >= 50 },
    { id: 'k100', icon: '💯', name: 'Century', how: 'Ride 100 km in one go', one: r => km(r) >= 100 },
    { id: 'hill', icon: '⛰️', name: 'Hill climber', how: 'Climb 100 m in one ride', one: r => (r.asc || 0) >= 100 },
    { id: 'hour', icon: '⏱️', name: 'Hour of power', how: 'Ride for an hour', one: r => (r.timer || 0) >= 3600000 },
    { id: 'early', icon: '🌅', name: 'Before breakfast', how: 'Start a ride before 8 am', one: r => { const h = new Date(r.startT).getHours(); return h >= 4 && h < 8; } },
    { id: 'speedy', icon: '💨', name: 'Speedy', how: 'Reach 25 km/h', one: r => !r.indoor && (r.maxSpd || 0) * 3.6 >= 25 },
    { id: 'route', icon: '🗺️', name: 'Route finished', how: 'Follow a route to the end', one: r => !!r.routeDone },
    { id: 'trainer', icon: '🏠', name: 'Indoor rider', how: 'Ride on an indoor trainer', one: r => !!r.indoor },
    { id: 'three', icon: '🔥', name: 'Three in a row', how: 'Ride three days in a row', all: L => CP.goals.streakDays(L) >= 3 },
    { id: 'weekend', icon: '🎉', name: 'Weekend rider', how: 'Ride on the Saturday and the Sunday of one weekend', all: L => { const s = new Set(L.map(r => day(r.startT))); return L.some(r => new Date(r.startT).getDay() === 6 && s.has(day(r.startT) + 1)); } }
  ];
  /* what can be unlocked: k is the look key, v the item; lvl a level to reach or badge one to earn */
  const REWARDS = [
    { k: 'acc', v: 'party', name: 'Party hat', lvl: 2 },
    { k: 'bikeFun', v: 'wings', name: 'Bike wings', lvl: 3 },
    { k: 'acc', v: 'crown', name: 'Crown', lvl: 5 },
    { k: 'acc', v: 'wizard', name: 'Wizard hat', lvl: 8 },
    { k: 'bikeFun', v: 'bolts', name: 'Lightning bolts', badge: 'k25' },
    { k: 'acc', v: 'viking', name: 'Viking helmet', badge: 'hill' },
    { k: 'bikeFun', v: 'trophy', name: 'Trophy on the bike', badge: 'k50' }
  ];
  const BY = {}; BADGES.forEach(b => { BY[b.id] = b; });
  /* the badges earned and when (the start of the ride that earned each) */
  function earned(rides) {
    const L = (rides || []).slice().sort((a, b) => a.startT - b.startT), got = {};
    BADGES.forEach(b => {
      if (b.one) { const r = L.find(x => b.one(x)); if (r) got[b.id] = r.startT; return; }
      if (!b.all(L)) return;
      let lo = 1, hi = L.length; while (lo < hi) { const m = (lo + hi) >> 1; if (b.all(L.slice(0, m))) hi = m; else lo = m + 1; }   // the first ride that made it true
      got[b.id] = L[lo - 1].startT;
    });
    return got;
  }
  function status(rides) {
    const xp = CP.segs.xp(rides), lv = CP.segs.level(xp), got = earned(rides);
    const rw = REWARDS.map(r => Object.assign({}, r, { open: r.lvl ? lv.level >= r.lvl : !!got[r.badge], why: r.lvl ? 'Reach level ' + r.lvl : 'Earn the ' + BY[r.badge].name + ' badge (' + BY[r.badge].how.toLowerCase() + ')' }));
    return { xp, lv, got, rw };
  }
  /* for the look maker: which items are still locked, and why */
  function locks(rides) { const s = status(rides), out = {}; s.rw.forEach(r => { if (!r.open) out[r.k + ':' + r.v] = r.why; }); return out; }
  const allLocked = () => { const o = {}; REWARDS.forEach(r => { o[r.k + ':' + r.v] = r.lvl ? 'Reach level ' + r.lvl : 'Earn the ' + BY[r.badge].name + ' badge'; }); return o; };

  /* Progress, Trophies: the badges and what you can unlock */
  function html(rides) {
    const s = status(rides), n = Object.keys(s.got).length;
    const nx = s.rw.filter(r => !r.open && r.lvl).sort((a, b) => a.lvl - b.lvl)[0];
    return '<div class="card"><h2>Badges</h2><p>' + n + ' of ' + BADGES.length + ' earned.' + (nx ? ' Level ' + nx.lvl + ' unlocks the ' + U.esc(nx.name.toLowerCase()) + '.' : '') + '</p><div class="bdg">' +
      BADGES.map(b => { const at = s.got[b.id]; return '<button class="bd' + (at ? ' on' : '') + '" data-bd="' + b.id + '" aria-label="' + U.esc(b.name + (at ? ', earned' : ', not yet: ' + b.how)) + '"><span aria-hidden="true">' + (at ? b.icon : '🔒') + '</span><b>' + U.esc(b.name) + '</b></button>'; }).join('') +
      '</div></div><div class="card"><h2>Unlocks</h2><p class="dim" style="font-size:14px">Fun things for your look. Change it in your profile.</p><div class="list">' +
      s.rw.map(r => '<div class="item"><span class="l"><b>' + (r.open ? '✓ ' : '🔒 ') + U.esc(r.name) + '</b><small>' + (r.open ? 'Unlocked' : U.esc(r.why)) + '</small></span></div>').join('') + '</div></div>';
  }
  function bind(el, rides) {
    const s = status(rides);
    $$('[data-bd]', el).forEach(b => { b.onclick = () => { const d = BY[b.dataset.bd], at = s.got[d.id], rw = REWARDS.filter(r => r.badge === d.id);
      A().sheet('<h3>' + (at ? d.icon + ' ' : '🔒 ') + U.esc(d.name) + '</h3><p>' + U.esc(d.how) + '.</p><p class="dim">' + (at ? 'Earned ' + U.esc(new Date(at).toLocaleDateString()) : 'Not yet. You can do it!') + '</p>' +
        (rw.length ? '<p>Unlocks: <b>' + U.esc(rw.map(r => r.name).join(', ')) + '</b></p>' : '') + '<button class="btn pri" id="bdOk">OK</button>');
      $('#bdOk').onclick = A().closeSheet; }; });
  }
  /* after a ride: new badges, a new level and anything it unlocked, once each (remembered per rider) */
  function fresh(rider, rides) {
    const s = status(rides), seen = rider.badges || (rider.badges = { got: {}, lvl: 0 }), first = !rider.badges.lvl && !Object.keys(seen.got).length && rides.length > 1;
    const nb = BADGES.filter(b => s.got[b.id] && !seen.got[b.id]), up = s.lv.level > (seen.lvl || 1) ? s.lv.level : 0;
    const was = { lvl: seen.lvl || 1, got: Object.assign({}, seen.got) };
    nb.forEach(b => { seen.got[b.id] = s.got[b.id]; }); seen.lvl = Math.max(seen.lvl || 1, s.lv.level);
    if (first || root.__cpNoBadgeCheer) return null;    // a rider from before badges: count what they have without a flood of cheers (tests can turn cheers off)
    const un = s.rw.filter(r => r.open && (r.lvl ? r.lvl > was.lvl : !was.got[r.badge]));
    if (!nb.length && !up) return null;
    return { badges: nb, level: up, unlocked: un };
  }
  function cheerHtml(f) {
    return (f.level ? '<div class="item"><span class="ti big" aria-hidden="true">⭐</span><span class="l"><b>Level ' + f.level + '!</b><small>Keep riding to reach level ' + (f.level + 1) + '</small></span></div>' : '') +
      f.badges.map(b => '<div class="item"><span class="ti big" aria-hidden="true">' + b.icon + '</span><span class="l"><b>' + U.esc(b.name) + '</b><small>' + U.esc(b.how) + '</small></span></div>').join('') +
      (f.unlocked.length ? '<p><b>Unlocked:</b> ' + U.esc(f.unlocked.map(r => r.name).join(', ')) + '. Try it on in your profile.</p>' : '');
  }

  CP.badges = { BADGES, REWARDS, earned, status, locks, allLocked, html, bind, fresh, cheerHtml };
})(typeof window !== 'undefined' ? window : globalThis);
