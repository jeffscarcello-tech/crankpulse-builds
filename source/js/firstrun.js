/* CrankPulse first-time welcome: before the first sign-in, how to put the app on the Home Screen, then a short Get started card.
   An iPhone's Home Screen app shares no storage with Safari, so there the second card shows by itself, and an invite's team
   code has to be written down. Never for someone who already uses the app, a LiveTrack viewer or a link back from a crash alerts code or Strava.
   (js/welcome.js is the small Three first steps card on the Ride tab, after signing in.) */
(function (root) {
  'use strict';
  const CP = root.CP, U = CP.u, KEY = 'cp_welcome', $ = s => document.querySelector(s), A = () => CP.app;
  const F = { on: false };
  const ios = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);   // an iPad says it is a Mac
  const android = () => /Android/.test(navigator.userAgent);
  const homeApp = () => { try { return navigator.standalone === true || root.matchMedia('(display-mode: standalone)').matches; } catch (e) { return false; } };
  const seen = () => { try { return !!localStorage.getItem(KEY); } catch (e) { return false; } };
  /* signed in now or before, or getting someone's crash alerts */
  const known = () => { const s = A().st(); return !!(s.token || s.ownerUid || s.riders || CP.family.mine().length); };
  const HOW_IOS = 'tap <b>Share</b> (the square with an arrow). Can’t see it? Tap <b>•••</b> first.', HOW_AND = 'tap the browser menu (<b>⋮</b>)';
  function first() {
    const i = ios(), pc = !i && !android(), code = !A().st().token && A().st().joinCode;
    const steps = pc
      ? '<li>On your phone, open <b class="wc-url">' + U.esc(location.host) + '</b>. On an iPhone, use Safari.</li><li><b>iPhone:</b> ' + HOW_IOS + ' Then tap <b>Add to Home Screen</b>.</li><li><b>Android:</b> ' + HOW_AND + ', then <b>Add to Home screen</b> or <b>Install app</b>.</li>'
      : i ? '<li>T' + HOW_IOS.slice(1) + '</li><li>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>'
        : '<li>T' + HOW_AND.slice(1) + '.</li><li>Tap <b>Add to Home screen</b> or <b>Install app</b>.</li>';
    return ['First, put it on your ' + (pc ? 'phone' : 'Home Screen'),
      '<ol>' + steps + '<li>Open <b>CrankPulse</b> from its new icon' + (pc ? ' on your phone' : '') + '.</li></ol>' +
      (code ? '<p class="wc-note">Your team code is</p><div class="tcode" id="wcCode">' + U.esc(code) + '</div><p class="wc-note">Write it down. After you sign in from the icon, tap <b>Teams</b>, then <b>Join with a code</b>.</p>' : '') +
      '<p class="wc-note">It then opens full screen, like any other app.' + (i ? ' No <b>Add to Home Screen</b>? Open this page in Safari.' : '') + '</p>',
      '<button class="btn" id="wcHere">' + (pc ? 'Use it on this computer' : 'Use it here instead') + '</button>'];
  }
  function second() {
    const inn = !!A().st().token;
    return ['Get started',
      '<ol><li><b>Sign in:</b> type your email, tap <b>Email me a code</b> and enter the 6 digits. There is no password.</li>' +
      '<li><b>Ride:</b> outside, tap <b>Start ride</b>. If the phone asks for your location, allow it. That is how CrankPulse measures your speed and distance.</li>' +
      '<li><b>While you ride:</b> keep CrankPulse open and the screen on. Swipe for more screens.</li>' +
      '<li><b>Finish:</b> tap <b>Stop</b>, then <b>Save ride</b>.</li></ol>' +
      '<p class="wc-note">Used CrankPulse before? Sign in with the same email and your rides come back.</p>' +
      '<p class="wc-note">Got a team code? After you sign in, tap <b>Teams</b>, then <b>Join with a code</b>.</p>',
      '<button class="btn pri" id="wcGo">' + (inn ? 'Done' : 'Get started') + '</button>'];
  }
  const behind = off => ['#app', '#sheet'].forEach(s => { const e = $(s); if (e) e.inert = off; });
  function show(skip) {
    if (CP.ride.active()) return A().toast('Finish your ride first');
    const one = !skip && !homeApp(), p = one ? first() : second(), w = $('#welcome'); F.on = true; behind(true);
    w.innerHTML = '<div class="wc-box"><div class="logo"><img src="/icon.svg?v=' + CP.build + '" alt=""><h1>Crank<b>Pulse</b></h1><p>Your family\'s bike computer.</p></div><div class="card"><h2 class="wc-title" id="wcTitle" tabindex="-1">' + p[0] + '</h2>' + p[1] + '</div>' + p[2] + '<p class="wc-note" style="text-align:center;font-size:13px">Version ' + U.esc(A().version()) + '</p></div>';
    w.classList.add('on'); w.scrollTop = 0; $('#wcTitle').focus({ preventScroll: true });
    if (one) $('#wcHere').onclick = () => show(true); else $('#wcGo').onclick = close;
  }
  /* only closing the second card counts as seen */
  function close() { try { localStorage.setItem(KEY, '1'); } catch (e) {} const w = $('#welcome'); F.on = false; w.classList.remove('on'); w.innerHTML = ''; behind(false); }
  function start(viaLink) { if (!viaLink && !/[?&]strava=/.test(location.search) && !seen() && !known()) show(); }
  CP.first = { start, show: () => show(), on: () => F.on };
})(typeof window !== 'undefined' ? window : globalThis);
