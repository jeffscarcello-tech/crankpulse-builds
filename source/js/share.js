/* CrankPulse share pictures: a finished ride (or a year) as a picture to send or post, with the route outline, the numbers
   and the rider's cartoon. Made on the phone; nothing is uploaded. No map tiles are used, so there is no map copyright
   on the picture, and the outline has no street names on it. */
(function (root) {
  const CP = root.CP = root.CP || {};
  const U = CP.u, A = () => CP.app;
  const $ = (s, r) => (r || document).querySelector(s);
  const W = 1080, H = 1350;
  const S = { url: null, blob: null, name: '' };

  /* the rider's cartoon as an image (or null when they use their letter) */
  function avatarImg(look) {
    if (!look || !CP.bikeArt) return Promise.resolve(null);
    let s = CP.bikeArt.scene(look, 360); if (!/xmlns=/.test(s)) s = s.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    return new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s); });
  }
  /* outlines [[lat,lon]...] drawn to fit a box, north up */
  function drawLines(g, lines, x, y, w, h, col, lw) {
    const all = [].concat(...lines); if (all.length < 2) return false;
    const la = all.map(p => p[0]), lo = all.map(p => p[1]), mid = (Math.min(...la) + Math.max(...la)) / 2, k = Math.cos(mid * Math.PI / 180);
    const x0 = Math.min(...lo) * k, x1 = Math.max(...lo) * k, y0 = Math.min(...la), y1 = Math.max(...la);
    const sc = Math.min(w / Math.max(x1 - x0, 1e-6), h / Math.max(y1 - y0, 1e-6)), ox = x + (w - (x1 - x0) * sc) / 2, oy = y + (h - (y1 - y0) * sc) / 2;
    g.lineJoin = 'round'; g.lineCap = 'round';
    [[lw + 10, 'rgba(0,0,0,.45)'], [lw, col]].forEach(st => { g.strokeStyle = st[1]; g.lineWidth = st[0]; lines.forEach(l => { if (l.length < 2) return; g.beginPath(); l.forEach((p, i) => { const px = ox + (p[1] * k - x0) * sc, py = oy + (y1 - p[0]) * sc; if (i) g.lineTo(px, py); else g.moveTo(px, py); }); g.stroke(); }); });
    if (lines.length === 1) { const l = lines[0], pt = p => [ox + (p[1] * k - x0) * sc, oy + (y1 - p[0]) * sc]; [[l[0], '#8fe03a'], [l[l.length - 1], '#ff4fa3']].forEach(e => { const q = pt(e[0]); g.fillStyle = e[1]; g.strokeStyle = '#fff'; g.lineWidth = 6; g.beginPath(); g.arc(q[0], q[1], 16, 0, 7); g.fill(); g.stroke(); }); }
    return true;
  }
  function base(title, sub) {
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#1b1530'); bg.addColorStop(1, '#0b2a3a'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.fillStyle = '#d7ff3a'; g.font = '800 44px system-ui,-apple-system,Segoe UI,Roboto,sans-serif'; g.textBaseline = 'alphabetic'; g.fillText('CrankPulse', 64, 104);
    g.fillStyle = '#fff'; g.font = '800 64px system-ui,-apple-system,Segoe UI,Roboto,sans-serif'; fitText(g, title, 64, 200, W - 128, 64);
    g.fillStyle = '#b9c0d6'; g.font = '500 38px system-ui,-apple-system,Segoe UI,Roboto,sans-serif'; g.fillText(sub, 64, 256);
    return { c, g };
  }
  function fitText(g, t, x, y, max, px) { let s = px; while (s > 28 && g.measureText(t).width > max) { s -= 4; g.font = g.font.replace(/\d+px/, s + 'px'); } let o = t; while (g.measureText(o).width > max && o.length > 4) o = o.slice(0, -2); g.fillText(o === t ? t : o + '…', x, y); }
  function stats(g, list, y) {
    const n = list.length, cw = (W - 128) / n;
    list.forEach((s, i) => { const x = 64 + i * cw; g.fillStyle = '#fff'; g.font = '800 72px system-ui,-apple-system,Segoe UI,Roboto,sans-serif'; fitText(g, s[1], x, y, cw - 16, 72); g.fillStyle = '#b9c0d6'; g.font = '600 32px system-ui,-apple-system,Segoe UI,Roboto,sans-serif'; g.fillText(s[0], x, y + 48); });
  }
  const done = c => new Promise(res => { if (c.toBlob) c.toBlob(b => res(b), 'image/png'); else res(null); });

  /* a ride: m is the ride (full or its summary) */
  function rideCard(m, look) {
    return avatarImg(look).then(im => {
      const k = base(m.name || 'My ride', new Date(m.startT).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })), g = k.g;
      const tr = m.trace || (m.points ? CP.store.trace(m.points) : null);
      const ok = tr && drawLines(g, [tr], 90, 310, W - 180, 640, '#d7ff3a', 14);
      if (!ok) { g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(64, 310, W - 128, 640); g.fillStyle = '#b9c0d6'; g.font = '600 40px system-ui,sans-serif'; g.textAlign = 'center'; g.fillText(m.indoor ? 'Indoor ride' : 'No GPS on this ride', W / 2, 640); g.textAlign = 'left'; }
      if (im) g.drawImage(im, W - 64 - 300, 980, 300, 300);
      stats(g, [['km', U.dist(m.dist)], ['time', U.time(m.timer)], ['m climbed', U.int(m.asc || 0)]].slice(0, im ? 2 : 3), 1110);
      if (im) { g.fillStyle = '#fff'; g.font = '800 72px system-ui,sans-serif'; g.fillText(U.int(m.asc || 0), 64, 1260); g.fillStyle = '#b9c0d6'; g.font = '600 32px system-ui,sans-serif'; g.fillText('m climbed', 64, 1300); }
      return done(k.c).then(b => ({ blob: b, url: k.c.toDataURL('image/png'), name: 'crankpulse-' + U.fileStamp(m.startT) + '.png' }));
    });
  }
  /* a year (or all time): totals and every ride on one outline */
  function yearCard(y, look) {
    return avatarImg(look).then(im => {
      const k = base(y.title, y.rides + (y.rides === 1 ? ' ride' : ' rides') + ' · ' + y.days + (y.days === 1 ? ' day' : ' days') + ' on the bike'), g = k.g;
      const ok = drawLines(g, y.lines, 90, 310, W - 180, 640, '#ff4fa3', 7);
      if (!ok) { g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(64, 310, W - 128, 640); }
      if (im) g.drawImage(im, W - 64 - 300, 980, 300, 300);
      stats(g, [['km', U.int(y.dist / 1000)], ['hours', U.int(y.time / 3600000)], ['m climbed', U.int(y.asc)]].slice(0, im ? 2 : 3), 1110);
      if (im) { g.fillStyle = '#fff'; g.font = '800 72px system-ui,sans-serif'; g.fillText(U.int(y.asc), 64, 1260); g.fillStyle = '#b9c0d6'; g.font = '600 32px system-ui,sans-serif'; g.fillText('m climbed', 64, 1300); }
      return done(k.c).then(b => ({ blob: b, url: k.c.toDataURL('image/png'), name: 'crankpulse-' + String(y.title).toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.png' }));
    });
  }
  /* the picture in a pop-up, with Share (the phone's share sheet) and Save */
  function show(p, title) {
    S.blob = p.blob; S.url = p.url; S.name = p.name;
    A().sheet('<h3>Share picture</h3><img class="shimg" id="shImg" alt="' + U.esc(title) + '" src="' + p.url + '"><p class="dim" style="font-size:14px">Made on this phone. It shows the shape of the route but no street names.</p>' +
      '<div class="row"><button class="btn" id="shSave">Save picture</button><button class="btn pri" id="shGo">Share</button></div>');
    const file = () => { try { return new File([S.blob], S.name, { type: 'image/png' }); } catch (e) { return null; } };
    const save = () => { const a = document.createElement('a'); a.href = S.url; a.download = S.name; document.body.appendChild(a); a.click(); setTimeout(() => a.remove(), 2000); A().toast('Picture saved'); };
    $('#shSave').onclick = save;
    $('#shGo').onclick = () => { const f = S.blob && file(); if (f && navigator.canShare && navigator.canShare({ files: [f] })) navigator.share({ files: [f], title }).catch(e => { if (!e || e.name !== 'AbortError') save(); }); else save(); };
  }
  function ride(m, rider) { A().toast('Making the picture…'); return rideCard(m, CP.riders.lookOf(rider || CP.riders.get(m.who || 'me'))).then(p => show(p, m.name || 'My ride')).catch(() => A().toast('Could not make the picture')); }
  function year(y, rider) { return yearCard(y, CP.riders.lookOf(rider)).then(p => show(p, y.title)).catch(() => A().toast('Could not make the picture')); }

  CP.share = { rideCard, yearCard, ride, year, state: () => S };
})(typeof window !== 'undefined' ? window : globalThis);
