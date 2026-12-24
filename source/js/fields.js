/* CrankPulse data fields and ride profiles: what a ride screen can show, and the starting pages of each profile. */
(function (root) {
  const CP = root.CP = root.CP || {};
  const U = CP.u, NA = U.NA;
  /* v = the recorder's live values, c = { now, sun } */
  const FIELDS = [
    { id: 'speed', name: 'Speed', unit: 'km/h', get: v => U.speed(v.speed) },
    { id: 'avgSpeed', name: 'Avg speed', unit: 'km/h', get: v => U.speed(v.avgSpeed) },
    { id: 'maxSpeed', name: 'Max speed', unit: 'km/h', get: v => U.speed(v.maxSpeed) },
    { id: 'distance', name: 'Distance', unit: 'km', get: v => U.dist(v.distance) },
    { id: 'rideTime', name: 'Ride time', unit: '', get: v => U.time(v.timer) },
    { id: 'elapsed', name: 'Elapsed time', unit: '', get: v => U.time(v.elapsed) },
    { id: 'clock', name: 'Time of day', unit: '', get: (v, c) => U.clock(c.now) },
    { id: 'elevation', name: 'Elevation', unit: 'm', get: v => v.alt == null ? NA : U.int(v.alt) },
    { id: 'grade', name: 'Grade', unit: '%', get: v => v.alt == null ? NA : v.grade.toFixed(1) },
    { id: 'ascent', name: 'Ascent', unit: 'm', get: v => v.alt == null ? NA : U.int(v.ascent) },
    { id: 'descent', name: 'Descent', unit: 'm', get: v => v.alt == null ? NA : U.int(v.descent) },
    { id: 'calories', name: 'Calories', unit: 'kcal', get: v => U.int(v.calories) },
    { id: 'lapNo', name: 'Lap', unit: '', get: v => String(v.lapNo || 1) },
    { id: 'lapTime', name: 'Lap time', unit: '', get: v => U.time(v.lapTime) },
    { id: 'lapDist', name: 'Lap distance', unit: 'km', get: v => U.dist(v.lapDist) },
    { id: 'lapAvg', name: 'Lap avg speed', unit: 'km/h', get: v => U.speed(v.lapAvgSpeed) },
    { id: 'sunrise', name: 'Sunrise', unit: '', get: (v, c) => c.sun && c.sun.rise ? U.clock(c.sun.rise.getTime()) : NA },
    { id: 'sunset', name: 'Sunset', unit: '', get: (v, c) => c.sun && c.sun.set ? U.clock(c.sun.set.getTime()) : NA },
    { id: 'battery', name: 'Battery', unit: '%', get: (v, c) => c.battery == null ? NA : String(Math.round(c.battery * 100)) },
    { id: 'ebBatt', name: 'E-bike battery', unit: '%', get: () => { const b = CP.ble ? CP.ble.ebikeBatt() : null; return b == null ? NA : String(b); } },
    { id: 'toStart', name: 'Distance to start', unit: 'km', get: (v, c) => c.home && c.home.d != null ? U.dist(c.home.d) : NA },
    { id: 'leaveBy', name: 'Head home by', unit: '', get: (v, c) => c.home && c.home.leave != null ? U.clock(c.home.leave) : NA },
    { id: 'wind', name: 'Wind', unit: 'km/h', get: () => (CP.outside ? CP.outside.windText(CP.ride.state().rec) : NA) },
    { id: 'air', name: 'Air temperature', unit: '°C', get: () => (CP.outside ? CP.outside.airText() : NA) },
    { id: 'nextStop', name: 'Next stop', unit: 'km', get: () => (CP.outside ? CP.outside.nextText() : NA) },
    { id: 'vsBest', name: 'Vs your best', unit: 'min', get: () => (CP.ghost ? CP.ghost.field() : NA) },
    { id: 'radarCars', name: 'Cars behind', unit: '', get: () => (CP.radar ? CP.radar.field.cars() : NA) },
    { id: 'radarNear', name: 'Nearest car', unit: 'm', get: () => (CP.radar ? CP.radar.field.near() : NA) },
    { id: 'radarPassed', name: 'Cars this ride', unit: '', get: () => (CP.radar ? CP.radar.field.passed() : NA) },
    { id: 'temperature', name: 'Temperature', unit: '°C', get: v => v.tmp == null ? NA : String(Math.round(v.tmp)) },
    /* heart rate */
    { id: 'hr', name: 'Heart rate', unit: 'bpm', s: 1, get: v => I(v.hr) },
    { id: 'hrPct', name: 'Heart rate %max', unit: '%', s: 1, get: v => v.hr == null || !v.maxHrSet ? NA : String(Math.round(v.hr / v.maxHrSet * 100)) },
    { id: 'hrZone', name: 'Heart rate zone', unit: '', s: 1, get: v => v.hr == null ? NA : T().hZone(v.hr, v.maxHrSet).toFixed(1) },
    { id: 'avgHr', name: 'Avg heart rate', unit: 'bpm', s: 1, get: v => I(v.avgHr) },
    { id: 'maxHr', name: 'Max heart rate', unit: 'bpm', s: 1, get: v => I(v.maxHr) },
    { id: 'lapHr', name: 'Lap heart rate', unit: 'bpm', s: 1, get: v => I(v.lapHr) },
    /* power */
    { id: 'pwr', name: 'Power', unit: 'W', s: 1, get: v => I(v.pwr) },
    { id: 'p3', name: 'Power 3s', unit: 'W', s: 1, get: v => I(v.p3) },
    { id: 'p10', name: 'Power 10s', unit: 'W', s: 1, get: v => I(v.p10) },
    { id: 'p30', name: 'Power 30s', unit: 'W', s: 1, get: v => I(v.p30) },
    { id: 'avgPwr', name: 'Avg power', unit: 'W', s: 1, get: v => I(v.avgPwr) },
    { id: 'maxPwr', name: 'Max power', unit: 'W', s: 1, get: v => I(v.maxPwr) },
    { id: 'np', name: 'Normalized power', unit: 'W', s: 1, get: v => I(v.np) },
    { id: 'lapPwr', name: 'Lap power', unit: 'W', s: 1, get: v => I(v.lapPwr) },
    { id: 'lapNp', name: 'Lap normalized power', unit: 'W', s: 1, get: v => I(v.lapNp) },
    { id: 'pwrPct', name: 'Power %FTP', unit: '%', s: 1, get: v => v.p3 == null ? NA : String(Math.round(v.p3 / v.ftp * 100)) },
    { id: 'pwrZone', name: 'Power zone', unit: '', s: 1, get: v => v.p3 == null ? NA : T().pZone(v.p3, v.ftp).toFixed(1) },
    { id: 'wkg', name: 'Watts per kg', unit: 'W/kg', s: 1, get: v => v.p3 == null ? NA : (v.p3 / v.weightKg).toFixed(1) },
    { id: 'bal', name: 'Balance L/R', unit: '%', s: 1, get: v => v.bal == null ? NA : Math.round(v.bal) + '/' + (100 - Math.round(v.bal)) },
    { id: 'kj', name: 'Work', unit: 'kJ', s: 1, get: v => I(v.kj) },
    { id: 'tss', name: 'Training stress (TSS)', unit: '', s: 1, get: v => v.tss == null ? NA : String(Math.round(v.tss)) },
    { id: 'if', name: 'Intensity (IF)', unit: '', s: 1, get: v => v.IF == null ? NA : v.IF.toFixed(2) },
    { id: 'stamina', name: 'Stamina', unit: '%', s: 1, get: v => v.stamina == null ? NA : String(Math.round(v.stamina)) },
    { id: 'potential', name: 'Stamina potential', unit: '%', s: 1, get: v => v.potential == null ? NA : String(Math.round(v.potential)) },
    /* cadence */
    { id: 'cad', name: 'Cadence', unit: 'rpm', s: 1, get: v => I(v.cad) },
    { id: 'avgCad', name: 'Avg cadence', unit: 'rpm', s: 1, get: v => I(v.avgCad) },
    { id: 'lapCad', name: 'Lap cadence', unit: 'rpm', s: 1, get: v => I(v.lapCad) },
    { id: 'gear', name: 'Gear', unit: '', s: 1, get: v => (CP.radar ? CP.radar.gearText(v) : NA) },
    { id: 'gearRatio', name: 'Gear ratio', unit: '', s: 1, get: v => (CP.radar ? CP.radar.ratioText(v) : NA) },
    /* workout (shown while a workout runs) */
    { id: 'wkStep', name: 'Workout step', unit: '', get: (v, c) => c.wk && !c.wk.done ? c.wk.step.name : NA },
    { id: 'wkTarget', name: 'Workout target', unit: 'W', get: (v, c) => c.wk && !c.wk.done && c.wk.watts != null ? String(c.wk.watts) : NA },
    { id: 'wkLeft', name: 'Step time left', unit: '', get: (v, c) => c.wk && !c.wk.done ? U.time(c.wk.left * 1000) : NA },
    { id: 'wkNext', name: 'Next step', unit: '', get: (v, c) => c.wk && !c.wk.done && c.wk.next ? c.wk.next.name + (c.wk.nextWatts != null ? ' ' + c.wk.nextWatts + ' W' : '') : NA },
    { id: 'wkRemain', name: 'Workout time left', unit: '', get: (v, c) => c.wk && !c.wk.done ? U.time(c.wk.remaining * 1000) : NA }
  ];
  const I = n => (n == null || !isFinite(n) ? NA : U.int(n)), T = () => CP.train;
  const BY = {}; FIELDS.forEach(f => BY[f.id] = f);
  const fld = (n, f) => ({ t: 'fields', n, f });
  const PROFILES = {
    road: { name: 'Road', sub: 'road', pages: () => [fld(4, ['speed', 'distance', 'rideTime', 'avgSpeed']), { t: 'map' }, fld(6, ['grade', 'ascent', 'elevation', 'maxSpeed', 'clock', 'calories']), { t: 'elev' }, fld(4, ['lapTime', 'lapDist', 'lapAvg', 'lapNo'])] },
    mtb: { name: 'MTB', sub: 'mtb', pages: () => [fld(6, ['speed', 'distance', 'rideTime', 'grade', 'ascent', 'elevation']), { t: 'map' }, { t: 'elev' }, fld(4, ['lapTime', 'lapDist', 'lapAvg', 'lapNo'])] },
    indoor: { name: 'Indoor', sub: 'indoor', gps: false, pages: () => [fld(6, ['p3', 'hr', 'cad', 'speed', 'rideTime', 'distance']), fld(6, ['np', 'avgPwr', 'tss', 'if', 'calories', 'stamina']), fld(4, ['lapTime', 'lapPwr', 'lapHr', 'lapNo'])] },
    race: { name: 'Race', sub: 'race', pages: () => [fld(3, ['speed', 'rideTime', 'distance']), fld(8, ['avgSpeed', 'maxSpeed', 'lapTime', 'lapDist', 'lapAvg', 'grade', 'ascent', 'clock']), { t: 'map' }] }
  };
  CP.fields = { list: FIELDS, by: id => BY[id] || null, sizes: [1, 2, 3, 4, 6, 8, 10] };
  CP.profiles = PROFILES;
  /* with sensors paired, outdoor profiles get a power and heart-rate screen as screen 2 */
  CP.defaultPages = (id, sensors) => { const p = PROFILES[id].pages(); if (sensors && PROFILES[id].gps !== false) p.splice(1, 0, fld(6, ['p3', 'hr', 'cad', 'np', 'hrZone', 'stamina'])); return p; };
  /* a page's cells: pad or trim the field list to the page's size, and drop unknown fields */
  CP.cells = page => { const out = []; for (let i = 0; i < page.n; i++) { const id = page.f && page.f[i]; out.push(BY[id] ? id : 'speed'); } return out; };
})(typeof window !== 'undefined' ? window : globalThis);
