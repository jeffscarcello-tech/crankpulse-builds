/* CrankPulse group gaps: nobody falls behind on a group ride.
   On a group ride every phone already gets the teammates' positions every 10 s. Here each phone works out who is ahead and
   who is behind (along the way you are riding, or along the route when you follow one) and how far:
   - a line under the top bar: "Dad 120 m ahead · Mia 40 m behind";
   - an alert (beep, message, voice) when a rider drops more than the set gap behind you, so you can wait;
   - on the phone that has dropped back: "The group is 250 m ahead".
   Positions older than 90 s are left out. The gap is set in Share this ride, Group ride (off, 100 m to 1 km; 200 m to start). */
(function (root) {
  const CP = root.CP = root.CP || {};
  const U = CP.u, A = () => CP.app, S = () => CP.ride.cfg();
  const $ = (s, r) => (r || document).querySelector(s);
  const now = () => (root.__cpNow ? root.__cpNow() : Date.now());
  const GAPS = [['0', 'Off'], ['100', '100 m'], ['200', '200 m'], ['300', '300 m'], ['500', '500 m'], ['1000', '1 km']];
  const K = { list: [], warned: {}, behindSince: {}, meSince: 0, meWarned: 0, hd: null };
  const gap = () => { const s = S(); if (s.packGap == null) s.packGap = 200; return +s.packGap || 0; };
  const rad = Math.PI / 180;
  /* metres east and north of a from b */
  const en = (a, b) => [(a.lon - b.lon) * 111320 * Math.cos(b.lat * rad), (a.lat - b.lat) * 111320];
  /* which way am I going: from my points over the last ~60 m */
  function heading(rec) {
    const p = rec.points; if (p.length < 2) return K.hd; const last = p[p.length - 1];
    for (let i = p.length - 2; i >= 0 && i >= p.length - 60; i--) { if (last.d - p[i].d >= 40) { const v = en(last, p[i]), n = Math.hypot(v[0], v[1]); if (n > 20) K.hd = [v[0] / n, v[1] / n]; break; } }
    return K.hd;
  }
  /* each fresh teammate: how far ahead (+) or behind (-) of me */
  function work() {
    const L = CP.live && CP.live.state(), v = A().st().live, R = CP.ride.state(), rec = R.rec, me = rec && rec.lastFix;
    if (!L || !v || v.ended || !v.team || !me) return [];
    const srvNow = (v.since || 0) + 5000, G = CP.guide && CP.guide.state(), hd = heading(rec);
    return (L.mates || []).filter(m => m.lat != null && (!v.since || srvNow - (m.upd || 0) < 90000)).map(m => {
      const d = CP.geo.dist(me.lat, me.lon, m.lat, m.lon); let ahead = null;
      if (G && G.r && G.f && !G.temp && G.f.started && !G.f.off) { const n = G.f.nearest([m.lat, m.lon], Math.max(0, (G.f.i || 0) - 600), Math.min(G.r.pts.length, (G.f.i || 0) + 600)); if (n && n.m < 80) ahead = n.x - G.x; }
      if (ahead == null && hd) { const w = en(m, me); ahead = (w[0] * hd[0] + w[1] * hd[1]) >= 0 ? d : -d; }
      if (ahead == null) ahead = d;
      return { name: m.name || 'Rider', uid: m.uid, d, ahead };
    }).sort((a, b) => b.ahead - a.ahead);
  }
  const say = (msg, words) => { CP.ride.alert(msg, 2); if (CP.guide) CP.guide.speak(words, { update: true }); };
  const dm = m => (m < 1000 ? Math.round(m / 10) * 10 + ' m' : (Math.round(m / 100) / 10) + ' km');
  const spoken = m => (m < 1000 ? Math.round(m / 10) * 10 + ' metres' : (Math.round(m / 100) / 10) + ' kilometres');
  function tick(v, t) {
    const el = $('#rGrp'); K.list = work();
    if (el) { if (!K.list.length) el.hidden = true; else { el.hidden = false; const txt = '👥 ' + K.list.slice(0, 3).map(m => m.name + ' ' + (Math.abs(m.ahead) < 30 ? 'with you' : dm(Math.abs(m.ahead)) + (m.ahead > 0 ? ' ahead' : ' behind'))).join(' · ') + (K.list.length > 3 ? ' +' + (K.list.length - 3) : ''); if (el.textContent !== txt) el.textContent = txt; } }
    const g = gap(); if (!g || v.status !== 'recording' || !K.list.length) { K.meSince = 0; return; }
    /* someone has dropped back */
    K.list.forEach(m => {
      if (-m.ahead > g) { if (!K.behindSince[m.uid]) K.behindSince[m.uid] = t; if (t - K.behindSince[m.uid] >= 20000 && t - (K.warned[m.uid] || 0) >= 180000) { K.warned[m.uid] = t; say('⏳ ' + m.name + ' is ' + dm(-m.ahead) + ' behind. Wait up?', m.name + ' is ' + spoken(-m.ahead) + ' behind. Maybe wait.'); } }
      else if (-m.ahead < g * 0.6) K.behindSince[m.uid] = 0;
    });
    /* I have dropped back from everyone */
    const lead = K.list[0];
    if (lead.ahead > g && K.list.every(m => m.ahead > g)) { if (!K.meSince) K.meSince = t; if (t - K.meSince >= 20000 && t - K.meWarned >= 180000) { K.meWarned = t; say('👥 The group is ' + dm(lead.ahead) + ' ahead', 'The group is ' + spoken(lead.ahead) + ' ahead.'); } }
    else if (lead.ahead < g * 0.6) K.meSince = 0;
  }
  function begin() { Object.assign(K, { list: [], warned: {}, behindSince: {}, meSince: 0, meWarned: 0, hd: null }); }
  /* in the Group ride part of Share this ride */
  function item() { return '<button class="item" id="shGap"><span class="l"><b>Keep the group together</b><small>Warn me when a rider drops back this far</small></span><span class="r">' + U.esc((GAPS.find(x => +x[0] === gap()) || GAPS[0])[1]) + '</span></button>'; }
  function bind(back) { const b = $('#shGap'); if (b) b.onclick = () => A().choose('Keep the group together', GAPS, String(gap()), x => { S().packGap = +x; A().save(); back(); }); }
  CP.pack = { tick, begin, item, bind, work, state: () => K, GAPS };
})(typeof window !== 'undefined' ? window : globalThis);
