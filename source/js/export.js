/* CrankPulse export: a ride as a FIT, GPX or TCX file.
   A ride is { startT, endT, timer, elapsed, dist, maxSpd, asc, desc, kcal, profile, points, laps, events, name }.
   Times are milliseconds since 1970; speeds are m/s; distances metres. */
(function (root) {
  const CP = root.CP = root.CP || {};

  /* ---------------- FIT (binary) ---------------- */
  const FIT_EPOCH = 631065600;                       // 1989-12-31 in Unix seconds
  const CRC_T = [0x0000, 0xCC01, 0xD801, 0x1400, 0xF001, 0x3C00, 0x2800, 0xE401, 0xA001, 0x6C00, 0x7800, 0xB401, 0x5000, 0x9C01, 0x8801, 0x4400];
  function crc16(bytes, crc) { crc = crc || 0; for (const b of bytes) { let t = CRC_T[crc & 0xF]; crc = (crc >> 4) & 0x0FFF; crc = crc ^ t ^ CRC_T[b & 0xF]; t = CRC_T[crc & 0xF]; crc = (crc >> 4) & 0x0FFF; crc = crc ^ t ^ CRC_T[(b >> 4) & 0xF]; } return crc; }
  const BT = { enum: 0x00, sint8: 0x01, uint8: 0x02, sint16: 0x83, uint16: 0x84, sint32: 0x85, uint32: 0x86 };
  const SIZE = { enum: 1, sint8: 1, uint8: 1, sint16: 2, uint16: 2, sint32: 4, uint32: 4 };
  const INVALID = { enum: 0xFF, sint8: 0x7F, uint8: 0xFF, sint16: 0x7FFF, uint16: 0xFFFF, sint32: 0x7FFFFFFF, uint32: 0xFFFFFFFF };
  const SUB_SPORT = { road: 7, race: 7, mtb: 8, gravel: 46, indoor: 6 };
  const semi = deg => Math.round(deg * 2147483648 / 180);
  const fts = ms => Math.max(0, Math.round(ms / 1000) - FIT_EPOCH);
  const num = (v, scale, off) => v == null || !isFinite(v) ? null : Math.round((v + (off || 0)) * (scale || 1));

  function Writer() { this.b = []; }
  Writer.prototype.put = function (type, v) {
    const n = SIZE[type]; if (v == null || !isFinite(v)) v = INVALID[type];
    if (type[0] === 's' && v < 0) v += Math.pow(2, 8 * n);
    for (let i = 0; i < n; i++) this.b.push(Math.floor(v / Math.pow(2, 8 * i)) & 0xFF);
  };
  /* a message kind: its global number and its fields as [field number, name, type] */
  function Kind(local, global, fields) { this.local = local; this.global = global; this.fields = fields; }
  function define(w, k) {
    w.b.push(0x40 | k.local, 0, 0, k.global & 0xFF, k.global >> 8, k.fields.length);
    for (const f of k.fields) w.b.push(f[0], SIZE[f[2]], BT[f[2]]);
  }
  function data(w, k, o) { w.b.push(k.local); for (const f of k.fields) w.put(f[2], o[f[1]]); }

  const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  function stats(pts) {
    const hr = pts.filter(p => p.hr != null).map(p => p.hr), cad = pts.filter(p => p.cad != null).map(p => p.cad), pw = pts.filter(p => p.pwr != null).map(p => p.pwr);
    return { hrAvg: mean(hr), hrMax: hr.length ? Math.max.apply(null, hr) : null, cadAvg: mean(cad), cadMax: cad.length ? Math.max.apply(null, cad) : null, pwAvg: mean(pw), pwMax: pw.length ? Math.max.apply(null, pw) : null };
  }

  function encodeFit(ride) {
    const w = new Writer(), pts = ride.points || [], laps = ride.laps || [], events = ride.events || [];
    const hasPos = pts.some(p => p.lat != null), has = k => pts.some(p => p[k] != null);
    const tz = -new Date(ride.startT).getTimezoneOffset() * 60;

    const fileId = new Kind(0, 0, [[0, 'type', 'enum'], [1, 'manufacturer', 'uint16'], [2, 'product', 'uint16'], [3, 'serial', 'uint32'], [4, 'time', 'uint32']]);
    define(w, fileId); data(w, fileId, { type: 4, manufacturer: 255, product: 1, serial: 1, time: fts(ride.startT) });

    const ev = new Kind(1, 21, [[253, 'ts', 'uint32'], [0, 'event', 'enum'], [1, 'type', 'enum']]);
    const rf = [[253, 'ts', 'uint32']];
    if (hasPos) rf.push([0, 'lat', 'sint32'], [1, 'lon', 'sint32']);
    rf.push([5, 'dist', 'uint32'], [2, 'alt', 'uint16'], [6, 'spd', 'uint16']);
    if (has('hr')) rf.push([3, 'hr', 'uint8']);
    if (has('cad')) rf.push([4, 'cad', 'uint8']);
    if (has('pwr')) rf.push([7, 'pwr', 'uint16']);
    if (has('tmp')) rf.push([13, 'tmp', 'sint8']);
    if (has('bal')) rf.push([30, 'bal', 'uint8']);
    const rec = new Kind(2, 20, rf);
    define(w, ev); define(w, rec);

    /* events and points in time order; a start comes before the point at the same moment, a stop after it */
    const items = [];
    for (const e of events) items.push({ t: e.t, o: e.type === 'start' ? 0 : 2, e });
    for (const p of pts) items.push({ t: p.t, o: 1, p });
    items.sort((a, b) => a.t - b.t || a.o - b.o);
    for (const it of items) {
      if (it.e) data(w, ev, { ts: fts(it.t), event: 0, type: it.e.type === 'start' ? 0 : 4 });
      else {
        const p = it.p;
        data(w, rec, { ts: fts(p.t), lat: p.lat == null ? null : semi(p.lat), lon: p.lon == null ? null : semi(p.lon), dist: num(p.d, 100), alt: num(p.alt, 5, 500), spd: num(p.spd, 1000), hr: p.hr, cad: p.cad, pwr: p.pwr, tmp: p.tmp, bal: p.bal == null ? null : (100 - p.bal) | 0x80 });
      }
    }

    const lapK = new Kind(3, 19, [[253, 'ts', 'uint32'], [0, 'event', 'enum'], [1, 'type', 'enum'], [2, 'start', 'uint32'], [3, 'slat', 'sint32'], [4, 'slon', 'sint32'], [5, 'elat', 'sint32'], [6, 'elon', 'sint32'],
      [7, 'elapsed', 'uint32'], [8, 'timer', 'uint32'], [9, 'dist', 'uint32'], [13, 'avgSpd', 'uint16'], [14, 'maxSpd', 'uint16'], [15, 'hrAvg', 'uint8'], [16, 'hrMax', 'uint8'], [17, 'cadAvg', 'uint8'], [18, 'cadMax', 'uint8'],
      [19, 'pwAvg', 'uint16'], [20, 'pwMax', 'uint16'], [21, 'asc', 'uint16'], [22, 'desc', 'uint16'], [24, 'trigger', 'enum'], [25, 'sport', 'enum'], [33, 'np', 'uint16'], [254, 'idx', 'uint16']]);
    define(w, lapK);
    const TRIG = { manual: 0, time: 1, distance: 2, position: 3, start: 0 };
    laps.forEach((l, i) => {
      const end = l.endT || ride.endT, lp = pts.filter(p => p.t >= l.startT && p.t <= end), st = stats(lp), first = lp[0], lastP = lp[lp.length - 1];
      const dist = l.endT ? l.dist : ride.dist - l.startDist, timer = l.endT ? l.timer : ride.timer - l.startTimer;
      data(w, lapK, { ts: fts(end), event: 9, type: 1, start: fts(l.startT), slat: first && first.lat != null ? semi(first.lat) : null, slon: first && first.lat != null ? semi(first.lon) : null, elat: lastP && lastP.lat != null ? semi(lastP.lat) : null, elon: lastP && lastP.lat != null ? semi(lastP.lon) : null,
        elapsed: num((end - l.startT) / 1000, 1000), timer: num(timer / 1000, 1000), dist: num(dist, 100), avgSpd: timer > 0 ? num(dist / (timer / 1000), 1000) : null, maxSpd: num(l.maxSpd, 1000),
        hrAvg: num(st.hrAvg), hrMax: st.hrMax, cadAvg: num(st.cadAvg), cadMax: st.cadMax, pwAvg: num(st.pwAvg), pwMax: st.pwMax,
        asc: num(l.endT ? l.asc : ride.asc - l.startAsc), desc: num(l.endT ? l.desc : ride.desc - l.startDesc), trigger: TRIG[l.trigger] || 0, sport: 2, np: num(l.np), idx: i });
    });

    const st = stats(pts), sess = new Kind(4, 18, [[253, 'ts', 'uint32'], [0, 'event', 'enum'], [1, 'type', 'enum'], [2, 'start', 'uint32'], [3, 'slat', 'sint32'], [4, 'slon', 'sint32'], [5, 'sport', 'enum'], [6, 'sub', 'enum'],
      [7, 'elapsed', 'uint32'], [8, 'timer', 'uint32'], [9, 'dist', 'uint32'], [11, 'kcal', 'uint16'], [14, 'avgSpd', 'uint16'], [15, 'maxSpd', 'uint16'], [16, 'hrAvg', 'uint8'], [17, 'hrMax', 'uint8'], [18, 'cadAvg', 'uint8'], [19, 'cadMax', 'uint8'],
      [20, 'pwAvg', 'uint16'], [21, 'pwMax', 'uint16'], [22, 'asc', 'uint16'], [23, 'desc', 'uint16'], [25, 'firstLap', 'uint16'], [26, 'numLaps', 'uint16'],
      [34, 'np', 'uint16'], [35, 'tss', 'uint16'], [36, 'if', 'uint16'], [45, 'ftp', 'uint16'], [48, 'work', 'uint32'], [254, 'idx', 'uint16']]);
    define(w, sess); const p0 = pts.find(p => p.lat != null), sm = ride.sum || {};
    data(w, sess, { ts: fts(ride.endT), event: 8, type: 1, start: fts(ride.startT), slat: p0 ? semi(p0.lat) : null, slon: p0 ? semi(p0.lon) : null, sport: 2, sub: SUB_SPORT[ride.profile] != null ? SUB_SPORT[ride.profile] : 0,
      elapsed: num((ride.endT - ride.startT) / 1000, 1000), timer: num(ride.timer / 1000, 1000), dist: num(ride.dist, 100), kcal: ride.kcal, avgSpd: ride.timer > 0 ? num(ride.dist / (ride.timer / 1000), 1000) : null, maxSpd: num(ride.maxSpd, 1000),
      hrAvg: num(st.hrAvg), hrMax: st.hrMax, cadAvg: num(st.cadAvg), cadMax: st.cadMax, pwAvg: num(st.pwAvg), pwMax: st.pwMax, asc: num(ride.asc), desc: num(ride.desc), firstLap: 0, numLaps: laps.length, idx: 0,
      np: num(sm.np), tss: num(sm.tss, 10), if: num(sm.IF, 1000), ftp: sm.np != null ? num(ride.ftp) : null, work: sm.kj != null ? num(sm.kj, 1000) : null });

    const act = new Kind(5, 34, [[253, 'ts', 'uint32'], [0, 'timer', 'uint32'], [1, 'sessions', 'uint16'], [2, 'type', 'enum'], [3, 'event', 'enum'], [4, 'evtype', 'enum'], [5, 'local', 'uint32']]);
    define(w, act); data(w, act, { ts: fts(ride.endT), timer: num(ride.timer / 1000, 1000), sessions: 1, type: 0, event: 26, evtype: 1, local: fts(ride.endT) + tz });

    const body = w.b, size = body.length, head = [14, 0x20, 2140 & 0xFF, 2140 >> 8, size & 0xFF, (size >> 8) & 0xFF, (size >> 16) & 0xFF, (size >>> 24) & 0xFF, 0x2E, 0x46, 0x49, 0x54];
    const hc = crc16(head); head.push(hc & 0xFF, hc >> 8);
    const all = head.concat(body), c = crc16(all); all.push(c & 0xFF, c >> 8);
    return new Uint8Array(all);
  }

  /* ---------------- GPX and TCX (text) ---------------- */
  const x = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
  const iso = ms => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z');
  /* the points split where the timer was stopped, so a pause is not drawn as a straight line */
  function segments(ride) {
    const ev = (ride.events || []).slice().sort((a, b) => a.t - b.t), segs = []; let cur = null, open = false, i = 0;
    const pts = (ride.points || []).slice().sort((a, b) => a.t - b.t);
    for (const p of pts) {
      while (i < ev.length && ev[i].t <= p.t) { if (ev[i].type === 'stop') open = false; else { open = true; cur = null; } i++; }
      if (!cur) { cur = []; segs.push(cur); }
      cur.push(p);
    }
    return segs.filter(s => s.length);
  }
  function encodeGpx(ride) {
    const name = ride.name || 'CrankPulse ride';
    let o = '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="CrankPulse" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">\n';
    o += '<metadata><name>' + x(name) + '</name><time>' + iso(ride.startT) + '</time></metadata>\n<trk><name>' + x(name) + '</name><type>cycling</type>\n';
    for (const seg of segments(ride)) {
      o += '<trkseg>\n';
      for (const p of seg) {
        if (p.lat == null) continue;
        o += '<trkpt lat="' + p.lat.toFixed(7) + '" lon="' + p.lon.toFixed(7) + '">' + (p.alt != null ? '<ele>' + p.alt.toFixed(1) + '</ele>' : '') + '<time>' + iso(p.t) + '</time>';
        if (p.hr != null || p.cad != null || p.tmp != null) o += '<extensions><gpxtpx:TrackPointExtension>' + (p.tmp != null ? '<gpxtpx:atemp>' + p.tmp + '</gpxtpx:atemp>' : '') + (p.hr != null ? '<gpxtpx:hr>' + Math.round(p.hr) + '</gpxtpx:hr>' : '') + (p.cad != null ? '<gpxtpx:cad>' + Math.round(p.cad) + '</gpxtpx:cad>' : '') + '</gpxtpx:TrackPointExtension></extensions>';
        o += '</trkpt>\n';
      }
      o += '</trkseg>\n';
    }
    return o + '</trk>\n</gpx>\n';
  }
  function encodeTcx(ride) {
    const pts = ride.points || [], laps = ride.laps && ride.laps.length ? ride.laps : [{ n: 1, startT: ride.startT, endT: ride.endT, timer: ride.timer, dist: ride.dist, maxSpd: ride.maxSpd, startDist: 0, startTimer: 0 }];
    let o = '<?xml version="1.0" encoding="UTF-8"?>\n<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2" xmlns:ns3="http://www.garmin.com/xmlschemas/ActivityExtension/v2">\n<Activities><Activity Sport="Biking"><Id>' + iso(ride.startT) + '</Id>\n';
    laps.forEach((l, i) => {
      const end = l.endT || ride.endT, lp = pts.filter(p => p.t >= l.startT && (p.t < end || (i === laps.length - 1 && p.t <= end)));
      const dist = l.endT ? l.dist : ride.dist - l.startDist, timer = l.endT ? l.timer : ride.timer - l.startTimer;
      o += '<Lap StartTime="' + iso(l.startT) + '"><TotalTimeSeconds>' + (timer / 1000).toFixed(1) + '</TotalTimeSeconds><DistanceMeters>' + dist.toFixed(1) + '</DistanceMeters><MaximumSpeed>' + (l.maxSpd || 0).toFixed(2) + '</MaximumSpeed><Calories>' + (laps.length === 1 ? (ride.kcal || 0) : 0) + '</Calories><Intensity>Active</Intensity><TriggerMethod>' + (l.trigger === 'distance' ? 'Distance' : l.trigger === 'position' ? 'Location' : 'Manual') + '</TriggerMethod>\n<Track>\n';
      for (const p of lp) {
        o += '<Trackpoint><Time>' + iso(p.t) + '</Time>' + (p.lat != null ? '<Position><LatitudeDegrees>' + p.lat.toFixed(7) + '</LatitudeDegrees><LongitudeDegrees>' + p.lon.toFixed(7) + '</LongitudeDegrees></Position>' : '') + (p.alt != null ? '<AltitudeMeters>' + p.alt.toFixed(1) + '</AltitudeMeters>' : '') + '<DistanceMeters>' + (p.d || 0).toFixed(1) + '</DistanceMeters>' + (p.hr != null ? '<HeartRateBpm><Value>' + Math.round(p.hr) + '</Value></HeartRateBpm>' : '') + (p.cad != null ? '<Cadence>' + Math.round(p.cad) + '</Cadence>' : '') + (p.pwr != null ? '<Extensions><ns3:TPX><ns3:Watts>' + Math.round(p.pwr) + '</ns3:Watts></ns3:TPX></Extensions>' : '') + '</Trackpoint>\n';
      }
      o += '</Track></Lap>\n';
    });
    return o + '<Creator xsi:type="Device_t" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><Name>CrankPulse</Name></Creator></Activity></Activities></TrainingCenterDatabase>\n';
  }

  CP.exp = { encodeFit, encodeGpx, encodeTcx, crc16, segments };
})(typeof window !== 'undefined' ? window : globalThis);
