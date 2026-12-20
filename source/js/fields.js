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
    { id: 'temperature', name: 'Temperature', unit: '°C', get: v => v.tmp == null ? NA : String(Math.round(v.tmp)) }
  ];
  const BY = {}; FIELDS.forEach(f => BY[f.id] = f);
  const fld = (n, f) => ({ t: 'fields', n, f });
  const PROFILES = {
    road: { name: 'Road', sub: 'road', pages: () => [fld(4, ['speed', 'distance', 'rideTime', 'avgSpeed']), { t: 'map' }, fld(6, ['grade', 'ascent', 'elevation', 'maxSpeed', 'clock', 'calories']), { t: 'elev' }, fld(4, ['lapTime', 'lapDist', 'lapAvg', 'lapNo'])] },
    mtb: { name: 'MTB', sub: 'mtb', pages: () => [fld(6, ['speed', 'distance', 'rideTime', 'grade', 'ascent', 'elevation']), { t: 'map' }, { t: 'elev' }, fld(4, ['lapTime', 'lapDist', 'lapAvg', 'lapNo'])] },
    indoor: { name: 'Indoor', sub: 'indoor', gps: false, pages: () => [fld(4, ['rideTime', 'elapsed', 'calories', 'clock']), fld(2, ['lapTime', 'lapNo'])] },
    race: { name: 'Race', sub: 'race', pages: () => [fld(3, ['speed', 'rideTime', 'distance']), fld(8, ['avgSpeed', 'maxSpeed', 'lapTime', 'lapDist', 'lapAvg', 'grade', 'ascent', 'clock']), { t: 'map' }] }
  };
  CP.fields = { list: FIELDS, by: id => BY[id] || null, sizes: [1, 2, 3, 4, 6, 8, 10] };
  CP.profiles = PROFILES;
  CP.defaultPages = id => PROFILES[id].pages();
  /* a page's cells: pad or trim the field list to the page's size, and drop unknown fields */
  CP.cells = page => { const out = []; for (let i = 0; i < page.n; i++) { const id = page.f && page.f[i]; out.push(BY[id] ? id : 'speed'); } return out; };
})(typeof window !== 'undefined' ? window : globalThis);
