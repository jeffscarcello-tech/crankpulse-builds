/* CrankPulse profile: each rider's look (a cartoon avatar, no photos) and the details that make the numbers right:
   birth year, gender, weight, experience, resting and max heart rate, FTP, and their bike.
   - Max heart rate is worked out from age (208 - 0.7 x age) until it is set by hand or a ride goes higher.
   - FTP is a guess from experience and weight until it is set by hand or an FTP test sets it.
   - Calories without a power meter come from heart rate (age, weight and gender), or from speed and climbing (rider plus bike weight);
     an e-bike counts about two thirds. Training load without power uses the heart-rate reserve when the resting rate is known.
   - Weekly challenges for kids and new riders start smaller.
   Teammates only ever see the name and the look. */
(function (root) {
  const CP = root.CP = root.CP || {};
  const U = CP.u, A = () => CP.app;
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const now = () => (root.__cpNow ? root.__cpNow() : Date.now());
  /* [id, name, words, FTP guess in W per kg, how big the weekly challenges start] */
  const EXP = [['new', 'New to riding', 'Just starting, or a few rides a month', 1.8, 0.6], ['regular', 'Ride now and then', 'Most weeks, mostly easy', 2.4, 1],
    ['fit', 'Ride often', 'Several rides a week, some of them hard', 3.0, 1.5], ['race', 'Race or train hard', 'Structured training or racing', 3.8, 2]];
  const BIKES = [['road', 'Road bike', 9], ['gravel', 'Gravel or cyclocross bike', 10], ['mtb', 'Mountain bike', 13], ['hybrid', 'Hybrid or city bike', 14], ['ebike', 'E-bike', 23], ['kids', 'Kids bike', 9]];
  const SEX = [['f', 'Woman or girl'], ['m', 'Man or boy'], ['x', 'Rather not say']];
  const P = { id: 'me', from: 'settings', ed: null };

  const yearNow = () => new Date(now()).getFullYear();
  const age = s => (s && s.birth > 1900 && s.birth <= yearNow() ? yearNow() - s.birth : 0);
  const bikeKg = s => (s && s.bikeKg > 0 ? s.bikeKg : ((BIKES.find(b => b[0] === (s && s.bike)) || [])[2] || 10));
  const estMax = a => Math.max(150, Math.min(215, Math.round(208 - 0.7 * a)));
  function estFtp(s) {
    const e = EXP.find(x => x[0] === s.exp); if (!e || !(s.weight > 0)) return 0;
    const a = age(s); let w = e[3]; if (a && a < 14) w = Math.min(w, 2.0); if (a >= 60) w *= 0.85;
    return Math.max(30, Math.round(s.weight * w / 5) * 5);
  }
  function lvl(s) {
    const e = EXP.find(x => x[0] === (s && s.exp)); let l = e ? e[4] : 1; const a = age(s);
    if (a && a < 10) l = Math.min(l, 0.4); else if (a && a < 13) l = Math.min(l, 0.6); else if (a && a < 16) l = Math.min(l, 0.8);
    return l;
  }
  const maxAuto = s => !s.maxHrAt && age(s) >= 5;
  const ftpAuto = s => !s.ftpAt && !!estFtp(s);
  /* fill in what is worked out (called before every save) */
  function derive(s) { if (!s) return s; if (maxAuto(s)) s.maxHr = estMax(age(s)); if (ftpAuto(s)) s.ftp = estFtp(s); return s; }

  /* the rider being shown: the riding one keeps its details in the ride settings */
  const rider = () => CP.riders.get(P.id) || CP.riders.get('me');
  const obj = () => { const r = rider(); return r.id === CP.riders.cur() ? CP.ride.cfg() : r; };
  const lookOf = r => (r ? (r.id === CP.riders.cur() ? CP.ride.cfg().look : r.look) : null);
  function saved(msg) { const o = obj(); derive(o); CP.riders.stash(); A().save(); A().render(); if (msg) A().toast(msg); }

  /* ---------- the page ---------- */
  const item = (id, title, small, val) => '<button class="item" id="' + id + '"><span class="l"><b>' + title + '</b>' + (small ? '<small>' + small + '</small>' : '') + '</span><span class="r">' + val + '</span></button>';
  const nm = (arr, v) => (arr.find(x => x[0] === v) || [])[1];
  function html() {
    const r = rider(), s = obj(), lk = lookOf(r), a = age(s), name = CP.riders.name(r), add = '<span class="dim">Add</span>';
    return '<div class="card pfh"><div class="pfav" id="pfAv">' + (lk ? CP.bikeArt.scene(lk, 150) : CP.avatar.av(name, r.c, null, 'big')) + '</div>' +
      '<div class="pfn"><h2 id="pfNm">' + U.esc(name) + '</h2><small class="dim">' + U.esc(CP.riders.lineText(r)) + '</small>' +
      '<button class="btn pri" id="pfLook">' + (lk ? 'Change my look' : 'Make my look') + '</button></div></div>' +
      '<div class="card"><h2>About you</h2><div class="list">' +
      item('pfName', 'Name', 'Shown to friends and on leaderboards', U.esc(name)) +
      item('pfBirth', 'Birth year', 'For heart rate, calories and goals that suit your age', s.birth ? s.birth + ' (' + a + ')' : add) +
      item('pfSex', 'Gender', 'Makes heart-rate calories more accurate', s.sex ? U.esc(nm(SEX, s.sex)) : add) +
      item('pfW', 'Weight', 'For calories and watts per kg', s.weight + ' kg') +
      item('pfExp', 'Riding experience', 'For a first FTP guess and the size of weekly challenges', s.exp ? U.esc(nm(EXP, s.exp)) : add) +
      '</div></div>' +
      '<div class="card"><h2>Heart rate</h2><div class="list">' +
      item('pfRest', 'Resting heart rate', 'Measure it in the morning before you get up', s.restHr ? s.restHr + ' bpm' : add) +
      item('pfMax', 'Max heart rate', maxAuto(s) ? 'Worked out from your age. Set it if you know it' : 'Set by you or from a ride', s.maxHr + ' bpm') +
      '</div></div>' +
      '<div class="card"><h2>Power</h2><div class="list">' +
      item('pfFtp', 'FTP', ftpAuto(s) ? 'A guess from your experience and weight. An FTP test gives the real number' : s.ftpAt ? 'Set ' + U.esc(new Date(s.ftpAt).toLocaleDateString()) : 'The power you can hold for an hour', s.ftp + ' W' + (s.weight > 0 ? ' · ' + (Math.round(s.ftp / s.weight * 10) / 10) + ' W/kg' : '')) +
      '</div></div>' +
      '<div class="card"><h2>Bike</h2><div class="list">' +
      item('pfBike', 'Main bike', 'An e-bike counts fewer calories, as the motor helps', s.bike ? U.esc(nm(BIKES, s.bike)) : add) +
      item('pfBkg', 'Bike weight', s.bikeKg > 0 ? 'For climbing calories' : 'A usual weight for this bike, for climbing calories', bikeKg(s) + ' kg') +
      (CP.care ? CP.care.items() : '') +
      '</div></div>' +
      '<div class="card"><h2>How CrankPulse uses this</h2><ul class="pful">' +
      '<li><b>Calories:</b> from a power meter when you have one. Otherwise from heart rate (with your age, weight and gender), or from speed and climbing (you plus your bike).</li>' +
      '<li><b>Fitness:</b> rides with a heart-rate strap and no power meter count by how hard your heart worked, from resting to max.</li>' +
      '<li><b>Zones:</b> heart-rate zones come from your max heart rate, power zones from your FTP.</li>' +
      '<li><b>Goals:</b> weekly challenges for kids and new riders start smaller.</li>' +
      '<li><b>Private:</b> teammates see only your name and your look. Your age, weight, gender and heart rate stay in your account.</li></ul></div>' +
      '<button class="btn" id="pfBack">Back</button>';
  }
  function numSheet(title, help, val, lo, hi, unit, clearable, cb) {
    A().sheet('<h3>' + title + '</h3><p class="dim">' + help + '</p><input class="field" id="pfIn" type="number" inputmode="numeric" min="' + lo + '" max="' + hi + '" value="' + (val || '') + '" placeholder="' + (clearable ? 'Leave empty to skip' : '') + '">' +
      '<div class="err" id="pfErr"></div><div class="row"><button class="btn" id="pfNo">Cancel</button><button class="btn pri" id="pfOk">Save</button></div>');
    $('#pfNo').onclick = A().closeSheet;
    $('#pfOk').onclick = () => {
      const t = $('#pfIn').value.trim(); if (!t && clearable) { A().closeSheet(); return cb(0); }
      const n = Math.round(Number(t)); if (!(n >= lo && n <= hi)) return ($('#pfErr').textContent = 'Enter a number from ' + lo + ' to ' + hi + (unit ? ' ' + unit : '') + '.');
      A().closeSheet(); cb(n);
    };
    setTimeout(() => { const i = $('#pfIn'); if (i) i.focus(); }, 50);
  }
  function mount() {
    const s = obj(), r = rider();
    $('#pfBack').onclick = () => A().go(P.from || 'settings');
    $('#pfLook').onclick = () => editLook();
    $('#pfName').onclick = () => CP.riders.rename(r, () => { A().closeSheet(); });
    $('#pfBirth').onclick = () => numSheet('Birth year', 'Only the year. It sets your max heart rate until you set it yourself, and it is never shown to anyone.', s.birth, yearNow() - 100, yearNow() - 2, '', true, n => { obj().birth = n; saved(); });
    $('#pfSex').onclick = () => A().choose('Gender', SEX, s.sex, v => { obj().sex = v; saved(); });
    $('#pfW').onclick = () => numSheet('Weight', 'Your weight in kg, for calories and watts per kg.', s.weight, 15, 250, 'kg', false, n => { obj().weight = n; saved(); });
    $('#pfExp').onclick = () => A().choose('Riding experience', EXP.map(e => [e[0], e[1] + ' · ' + e[2]]), s.exp, v => { obj().exp = v; saved(); });
    $('#pfRest').onclick = () => numSheet('Resting heart rate', 'Lie still for a minute in the morning before you get up, then count your pulse for a minute, or read it from your heart-rate strap or watch.', s.restHr, 30, 110, 'bpm', true, n => { obj().restHr = n; saved(); });
    $('#pfMax').onclick = () => numSheet('Max heart rate', 'The highest heart rate you reach going all out. Leave it empty to work it out from your age again.', maxAuto(s) ? '' : s.maxHr, 100, 230, 'bpm', true, n => { const o = obj(); if (n) { o.maxHr = n; o.maxHrAt = now(); } else o.maxHrAt = 0; saved(); });
    $('#pfFtp').onclick = () => numSheet('FTP', 'About the most power you can hold for an hour. Leave it empty to use the guess from your experience and weight. An FTP test (Ride, Indoor, Workout) gives the real number.', ftpAuto(s) ? '' : s.ftp, 30, 600, 'W', true, n => { const o = obj(); if (n) { o.ftp = n; o.ftpAt = now(); } else o.ftpAt = 0; saved(); });
    $('#pfBike').onclick = () => A().choose('Main bike', BIKES.map(b => [b[0], b[1]]), s.bike, v => { obj().bike = v; saved(); });
    if (CP.care) CP.care.bind();
    $('#pfBkg').onclick = () => numSheet('Bike weight', 'In kg. Leave it empty to use a usual weight for your kind of bike.', s.bikeKg || '', 3, 40, 'kg', true, n => { obj().bikeKg = n; saved(); });
  }
  function open(id, from) { P.id = id || CP.riders.cur(); P.from = from || 'settings'; A().go('profile'); }

  /* ---------- the look maker (copied in spirit from Ding Squad's editor) ---------- */
  function editLook() {
    const r = rider(), had = lookOf(r), l0 = Object.assign({}, had || CP.avatar.def());
    /* a look made before bikes, or a new one, starts with the rider's main bike from the profile */
    if (!had || !had.bikeType) l0.bikeType = CP.bikeArt.FROM_PROFILE[obj().bike] || 'road';
    P.ed = { look: CP.avatar.fix(l0), locks: CP.badges.allLocked() };
    paint(true);
    /* fun items earned with levels and badges: open the ones this rider has earned */
    CP.riders.rides(r.id).then(rs => { if (!P.ed) return; P.ed.locks = CP.badges.locks(rs); if ($('#avOpts')) paint(); }).catch(() => {});
  }
  function paint(first) {
    const L = CP.avatar.lists, l = P.ed.look, mod = (k, v) => Object.assign({}, l, { [k]: v }), lk = P.ed.locks || {};
    const lock = (k, v) => lk[k + ':' + v] ? ' lk" data-lock="' + U.esc(lk[k + ':' + v]) + '" aria-label="' + U.esc('Locked. ' + lk[k + ':' + v]) : '';
    const sw = (k, arr) => '<div class="sw">' + arr.map((c, i) => '<button class="' + (l[k] === i ? 'on' : '') + '" style="background:' + (c[1] === 'rainbow' ? 'linear-gradient(135deg,' + CP.bikeArt.RAIN.join(',') + ')' : c[1]) + '" data-k="' + k + '" data-v="' + i + '" aria-label="' + U.esc(c[0]) + '"></button>').join('') + '</div>';
    const th = (k, arr) => '<div class="th">' + arr.map(c => '<button class="' + (l[k] === c[0] ? 'on' : '') + lock(k, c[0]) + '" data-k="' + k + '" data-s="' + c[0] + '">' + CP.avatar.bust(k === 'hairStyle' ? Object.assign(mod(k, c[0]), { acc: 'none' }) : mod(k, c[0]), 48) + '<span>' + U.esc(c[1]) + '</span></button>').join('') + '</div>';
    const bk = (k, arr) => '<div class="th bk">' + arr.map(c => '<button class="' + (l[k] === c[0] ? 'on' : '') + lock(k, c[0]) + '" data-k="' + k + '" data-s="' + c[0] + '">' + CP.bikeArt.svg(Object.assign(mod(k, c[0]), k === 'bikeAcc' ? { bikeFun: 'none' } : k === 'bikeFun' ? { bikeAcc: 'none' } : k === 'bikeType' ? { bikeAcc: 'none', bikeFun: 'none' } : {}), 68) + '<span>' + U.esc(c[1]) + '</span></button>').join('') + '</div>';
    const B = CP.bikeArt, hasBike = l.bikeType !== 'none';
    const tx = (k, arr) => '<div class="tx">' + arr.map(c => '<button class="' + (l[k] === c[0] ? 'on' : '') + '" data-k="' + k + '" data-s="' + c[0] + '">' + U.esc(c[1]) + '</button>').join('') + '</div>';
    const hair = l.body === 'boy' ? L.HAIR_STYLES : L.HAIR_STYLES.filter(h => L.BOY_ONLY.indexOf(h[0]) < 0);
    const opts = '<label class="avl">Body</label>' + tx('body', L.BODIES) +
      '<label class="avl">Skin</label>' + sw('skin', L.SKIN) +
      '<label class="avl">Hair</label>' + th('hairStyle', hair) + sw('hairColor', L.HAIRC) +
      '<label class="avl">Eyes</label>' + sw('eyes', L.EYEC) +
      '<label class="avl">Glasses</label>' + th('glasses', L.GLASS_STYLES) +
      '<label class="avl">Helmet and extras</label>' + th('acc', L.ACC_STYLES) + (l.acc !== 'none' ? sw('accColor', L.TOPC) : '') +
      '<label class="avl">Top</label>' + tx('top', L.TOP_STYLES) + sw('topColor', L.TOPC) +
      '<label class="avl">Bottoms</label>' + tx('bottom', L.BOTTOM_STYLES) + sw('pants', L.PANTC) +
      '<label class="avl">Height</label>' + tx('height', L.HEIGHTS) +
      '<label class="avl">Freckles</label><div class="tx"><button class="' + (l.freckles ? '' : 'on') + '" data-k="freckles" data-s="no">No</button><button class="' + (l.freckles ? 'on' : '') + '" data-k="freckles" data-s="yes">Yes</button></div>' +
      '<label class="avl">Bike</label>' + bk('bikeType', B.TYPES) +
      (hasBike ? '<label class="avl">Bike colour</label>' + sw('bikeColor', B.COLORS) + '<label class="avl">Bike extras</label>' + bk('bikeAcc', B.ACCS) + '<label class="avl">Fun stuff</label>' + bk('bikeFun', B.FUNS) : '');
    if (first) {
      A().sheet('<h3>Your look</h3><div class="avpv" id="avPv"></div><div class="row"><button class="btn" id="avRnd">🎲 Random</button><button class="btn" id="avNone">Just my letter</button></div><div id="avOpts"></div><p></p>' +
        '<div class="row"><button class="btn" id="avNo">Cancel</button><button class="btn pri" id="avOk">Save</button></div>');
      $('#avNo').onclick = A().closeSheet;
      $('#avRnd').onclick = () => { P.ed.look = CP.avatar.random(); paint(); };
      $('#avNone').onclick = () => { obj().look = null; A().closeSheet(); saved('Your letter is back'); };
      $('#avOk').onclick = () => { const lk = P.ed.locks || {}, l = Object.assign({}, P.ed.look); ['acc', 'bikeFun'].forEach(k => { if (lk[k + ':' + l[k]]) l[k] = 'none'; }); obj().look = CP.avatar.fix(l); A().closeSheet(); saved('Look saved'); };
    }
    $('#avPv').innerHTML = CP.bikeArt.scene(l, 130);
    $('#avOpts').innerHTML = opts;
    $$('#avOpts button[data-k]').forEach(b => { b.onclick = () => { if (b.dataset.lock) { A().toast('🔒 ' + b.dataset.lock); return; } const k = b.dataset.k; P.ed.look = CP.avatar.fix(Object.assign({}, P.ed.look, { [k]: k === 'freckles' ? b.dataset.s === 'yes' : b.dataset.v != null ? +b.dataset.v : b.dataset.s })); paint(); }; });
  }

  CP.profile = { html, mount, open, derive, age, bikeKg, lvl, estFtp, estMax, maxAuto, ftpAuto, lookOf, editLook, state: () => P, EXP, BIKES, SEX };
})(typeof window !== 'undefined' ? window : globalThis);
