/* CrankPulse history: the list of saved rides, and one ride's detail (map, numbers, elevation, laps, file export). */
(function (root) {
  const CP = root.CP = root.CP || {};
  const U = CP.u, A = () => CP.app;
  const $ = (s, r) => (r || document).querySelector(s);
  const H = { id: null, map: null, host: null };
  const pname = p => (CP.profiles[p] ? (p === 'mtb' ? 'MTB' : CP.profiles[p].name) : 'Ride');

  function cleanup() { if (H.map) { H.map.destroy(); H.map = null; } if (CP.year) CP.year.cleanup(); }
  function open(id) { H.id = id; if (!id && CP.year) CP.year.close(); }
  function mount(el) { H.host = el; cleanup(); if (H.id) { CP.year.close(); detail(el); } else if (CP.year.state().on) CP.year.mount(el); else list(el); }

  function list(el) {
    el.innerHTML = '<div class="card"><h2>Your rides</h2><p class="dim" id="hLoad">Loading…</p></div>';
    CP.riders.rides().then(rows => {
      if (!rows.length) { el.innerHTML = '<div class="card"><h2>Your rides</h2><p>No rides yet. Your finished rides show up here.</p></div>'; return; }
      let tot = 0, tt = 0; rows.forEach(r => { tot += r.dist || 0; tt += r.timer || 0; });
      el.innerHTML = '<div class="card"><h2>All rides</h2><div class="stats2"><div class="st"><span class="lb">Rides</span><b class="big">' + rows.length + '</b></div><div class="st"><span class="lb">Distance</span><b class="big">' + U.dist(tot) + ' km</b></div><div class="st"><span class="lb">Time</span><b class="big">' + U.time(tt) + '</b></div></div><button class="btn" id="hYear" style="margin-top:12px">📅 Year in review and map</button></div>' +
        '<div class="card"><h2>Rides</h2><div class="list">' + rows.map(r => '<button class="item" data-id="' + U.esc(r.id) + '"><span class="l"><b>' + U.esc(r.name || pname(r.profile) + ' ride') + '</b><small>' + U.esc(U.dateTime(r.startT)) + ' · ' + U.time(r.timer) + (r.hasGps ? ' · ' + U.speed(r.avgSpd) + ' km/h' : '') + '</small></span><span class="r">' + (r.hasGps || r.dist > 0 ? U.dist(r.dist) + ' km' : U.time(r.timer)) + '</span></button>').join('') + '</div></div>';
      [].forEach.call(el.querySelectorAll('.item[data-id]'), b => { b.onclick = () => { H.id = b.dataset.id; A().render(); }; });
      $('#hYear').onclick = () => { CP.year.open(); A().render(); };
      [].forEach.call(el.querySelectorAll('.big'), e => A().fit(e));
    }).catch(() => { el.innerHTML = '<div class="card"><p>Could not open the ride list.</p></div>'; });
  }

  function statCell(label, val) { return '<div class="st"><span class="lb">' + label + '</span><b class="big">' + val + '</b></div>'; }
  function detail(el) {
    CP.store.getRide(H.id).then(r => {
      if (!r) { H.id = null; return list(el); }
      const gps = (r.points || []).some(p => p.lat != null), laps = r.laps || [], hd = gps || r.dist > 0, sm = r.sum || {}, W = n => (n == null ? U.NA : U.int(n) + ' W'), bpm = n => (n == null ? U.NA : U.int(n) + ' bpm');
      const hasP = sm.np != null || sm.avgPwr != null, hasH = sm.avgHr != null, hasC = sm.avgCad != null;
      el.innerHTML = '<button class="btn" id="hBack" style="margin-bottom:12px">‹ All rides</button>' +
        '<div class="card"><h2>' + U.esc(pname(r.profile)) + ' ride</h2><button class="item" id="hName" style="padding:6px 0;min-height:44px"><span class="l"><b class="big nm" style="font-size:22px;white-space:normal">' + U.esc(r.name || pname(r.profile) + ' ride') + '</b><small>' + U.esc(U.dateTime(r.startT)) + '</small></span><span class="r">Rename</span></button></div>' +
        '<div class="card"><div class="stats2">' + statCell('Distance', hd ? U.dist(r.dist) + ' km' : U.NA) + statCell('Ride time', U.time(r.timer)) + statCell('Avg speed', hd ? U.speed(r.avgSpd) + ' km/h' : U.NA) + statCell('Max speed', hd ? U.speed(r.maxSpd) + ' km/h' : U.NA) +
          statCell('Ascent', gps ? U.int(r.asc) + ' m' : U.NA) + statCell('Descent', gps ? U.int(r.desc) + ' m' : U.NA) + statCell('Calories', U.int(r.kcal)) + statCell('Elapsed', U.time(r.elapsed)) + '</div></div>' +
        (hasP || hasH || hasC ? '<div class="card"><h2>' + (r.workout ? U.esc(r.workout) : 'Effort') + '</h2><div class="stats2">' + (hasP ? statCell('Avg power', W(sm.avgPwr)) + statCell('Normalized', W(sm.np)) + statCell('Max power', W(sm.maxPwr)) + statCell('Work', U.int(sm.kj) + ' kJ') + statCell('TSS', sm.tss == null ? U.NA : U.int(sm.tss)) + statCell('IF', sm.IF == null ? U.NA : sm.IF.toFixed(2)) + statCell('Best 1 min', W(sm.best && sm.best[60])) + statCell('Best 20 min', W(sm.best && sm.best[1200])) : '') +
          (hasH ? statCell('Avg heart rate', bpm(sm.avgHr)) + statCell('Max heart rate', bpm(sm.maxHr)) : '') + (hasC ? statCell('Avg cadence', U.int(sm.avgCad) + ' rpm') + statCell('Max cadence', U.int(sm.maxCad) + ' rpm') : '') + '</div></div>' : '') +
        (gps ? '<div class="card"><h2>Route</h2><div class="hmap" id="hMap"></div><div class="row" style="margin-top:12px"><button class="btn" id="hRide">Ride it again</button><button class="btn" id="hSeg">Make a segment</button></div></div><div class="card"><h2>Elevation</h2><canvas class="elc hel" id="hEl"></canvas></div>' : '') +
        (laps.length > 1 ? '<div class="card"><h2>Laps</h2><div class="list">' + laps.map(l => '<div class="item"><span class="l"><b>Lap ' + l.n + '</b><small>' + U.dist(l.dist) + ' km · ' + U.time(l.timer) + (l.hrAvg != null ? ' · ' + U.int(l.hrAvg) + ' bpm' : '') + '</small></span><span class="r">' + (l.pwAvg != null ? U.int(l.pwAvg) + ' W' : l.timer > 0 ? U.speed(l.dist / (l.timer / 1000)) + ' km/h' : U.NA) + '</span></div>').join('') + '</div></div>' : '') +
        (CP.strava ? CP.strava.rideHtml(r) : '') + '<div class="card"><h2>Send this ride</h2><p class="dim" style="font-size:14px">FIT is what Garmin, Strava and TrainingPeaks read. For TrainingPeaks: tap FIT, save it, then upload it on trainingpeaks.com.</p><div class="row"><button class="btn" data-x="fit">FIT</button><button class="btn" data-x="gpx">GPX</button><button class="btn" data-x="tcx">TCX</button></div></div>' +
        '<button class="btn" id="hShare" style="margin-bottom:12px">🖼️ Share a picture of this ride</button><button class="btn bad" id="hDel">Delete this ride</button>';
      $('#hBack').onclick = () => { H.id = null; A().render(); };
      $('#hName').onclick = () => { A().sheet('<h3>Rename ride</h3><input class="field" id="rnIn" maxlength="60" value="' + U.esc(r.name || '') + '"><div class="row"><button class="btn" id="rnNo">Cancel</button><button class="btn pri" id="rnOk">Save</button></div>'); $('#rnNo').onclick = A().closeSheet; $('#rnOk').onclick = () => { const n = $('#rnIn').value.trim(); if (!n) return; CP.store.renameRide(r.id, n).then(() => { A().closeSheet(); A().render(); }); }; };
      if (CP.strava) CP.strava.bindRide(r);
      if ($('#hSeg')) $('#hSeg').onclick = () => CP.teams.makeSheet(r);
      $('#hShare').onclick = () => CP.share.ride(r);
      if ($('#hRide')) $('#hRide').onclick = () => CP.routes.fromRide(r);
      [].forEach.call(el.querySelectorAll('button[data-x]'), b => { b.onclick = () => exportRide(r, b.dataset.x); });
      $('#hDel').onclick = () => { A().sheet('<h3>Delete this ride?</h3><p class="dim">It is removed from this phone and from the cloud. This cannot be undone.</p><div class="row"><button class="btn" id="dNo">Keep it</button><button class="btn bad" id="dYes">Delete</button></div>'); $('#dNo').onclick = A().closeSheet; $('#dYes').onclick = () => { CP.sync.deleteRide(r).then(() => { A().closeSheet(); H.id = null; A().toast('Ride deleted'); A().render(); }); }; };
      [].forEach.call(el.querySelectorAll('.big'), e => A().fit(e, 12));
      if (gps) {
        CP.elevChart($('#hEl'), r.points, null);
        CP.map.create($('#hMap'), { follow: false }).then(m => { if (!m) return; if (H.host !== el || H.id !== r.id) { m.destroy(); return; } H.map = m; m.setTrack(r.points); m.fit(); }).catch(() => { $('#hMap').innerHTML = '<p class="dim" style="padding:24px;text-align:center">The map needs a connection the first time.</p>'; });
      }
    }).catch(() => { el.innerHTML = '<div class="card"><p>Could not open this ride.</p></div>'; });
  }

  /* hand the file to the share sheet (Files, Strava, mail…), or download it where sharing files is not available */
  function exportRide(r, kind) {
    const E = CP.exp; let data, mime;
    try { if (kind === 'fit') { data = E.encodeFit(r); mime = 'application/octet-stream'; } else if (kind === 'gpx') { data = E.encodeGpx(r); mime = 'application/gpx+xml'; } else { data = E.encodeTcx(r); mime = 'application/vnd.garmin.tcx+xml'; } }
    catch (e) { return A().toast('Could not make the ' + kind.toUpperCase() + ' file'); }
    const name = 'crankpulse-' + U.fileStamp(r.startT) + '.' + kind, blob = new Blob([data], { type: mime });
    const download = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); };
    try {
      const file = new File([blob], name, { type: mime });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file], title: r.name || 'CrankPulse ride' }).catch(e => { if (!e || e.name !== 'AbortError') download(); }); return; }
    } catch (e) {}
    download();
  }

  CP.history = { open, mount, cleanup, exportRide, state: () => H };
})(typeof window !== 'undefined' ? window : globalThis);
