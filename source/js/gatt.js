/* CrankPulse Bluetooth protocols: reads the standard Bluetooth sports sensor messages and writes smart-trainer (FTMS) commands.
   Pure functions on bytes (DataView in, numbers out), so the same code serves the web app (Web Bluetooth in Bluefy)
   and the App Store app later (a native Bluetooth plugin hands over the same bytes). */
(function (root) {
  const CP = root.CP = root.CP || {};
  const UUID = {
    hrSvc: 0x180d, hrMeas: 0x2a37,
    cscSvc: 0x1816, cscMeas: 0x2a5b,
    cpSvc: 0x1818, cpMeas: 0x2a63,
    ftmsSvc: 0x1826, ftmsFeature: 0x2acc, bikeData: 0x2ad2, resRange: 0x2ad6, pwrRange: 0x2ad8, ftmsCtrl: 0x2ad9, ftmsStatus: 0x2ada,
    battSvc: 0x180f, battLevel: 0x2a19,
    /* bike radar (Garmin Varia and radars that copy it: Bryton Gardia, Magene L508); not a Bluetooth standard, read as open-source apps read it */
    radarSvc: '6a4e3200-667b-11e3-949a-0800200c9a66', radarCars: '6a4e3203-667b-11e3-949a-0800200c9a66'
  };
  const dv = v => (v instanceof DataView ? v : new DataView(v.buffer ? v.buffer.slice(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength) : v));

  /* Heart Rate Measurement 0x2A37 */
  function parseHr(v) {
    v = dv(v); const f = v.getUint8(0); let o = 1;
    const out = {}; if (f & 1) { out.hr = v.getUint16(o, true); o += 2; } else { out.hr = v.getUint8(o); o += 1; }
    if ((f & 6) === 4) out.contact = false; else if ((f & 6) === 6) out.contact = true;
    if (f & 8) { out.energy = v.getUint16(o, true); o += 2; }
    if (f & 16) { out.rr = []; while (o + 1 < v.byteLength) { out.rr.push(v.getUint16(o, true) / 1024); o += 2; } }
    return out;
  }
  /* Cycling Speed and Cadence Measurement 0x2A5B: cumulative revolutions and event times */
  function parseCsc(v) {
    v = dv(v); const f = v.getUint8(0); let o = 1; const out = {};
    if (f & 1) { out.wheelRevs = v.getUint32(o, true); out.wheelTime = v.getUint16(o + 4, true); o += 6; }
    if (f & 2) { out.crankRevs = v.getUint16(o, true); out.crankTime = v.getUint16(o + 2, true); o += 4; }
    return out;
  }
  /* Cycling Power Measurement 0x2A63 */
  function parseCp(v) {
    v = dv(v); const f = v.getUint16(0, true); let o = 2; const out = { pwr: v.getInt16(o, true) }; o += 2;
    if (f & 1) { const b = v.getUint8(o) / 2; o += 1; out.balLeft = (f & 2) ? b : 100 - b; }   // reference bit set: the number is the left leg's share
    if (f & 4) o += 2;                                                                       // accumulated torque
    if (f & 16) { out.wheelRevs = v.getUint32(o, true); out.wheelTime = v.getUint16(o + 4, true); out.wheelTimeRes = 2048; o += 6; }
    if (f & 32) { out.crankRevs = v.getUint16(o, true); out.crankTime = v.getUint16(o + 2, true); o += 4; }
    return out;
  }
  /* FTMS Indoor Bike Data 0x2AD2. Note bit 0 is "more data": speed is present when it is 0. */
  function parseBike(v) {
    v = dv(v); const f = v.getUint16(0, true); let o = 2; const out = {};
    if (!(f & 1)) { out.spd = v.getUint16(o, true) / 100 / 3.6; o += 2; }
    if (f & 2) o += 2;
    if (f & 4) { out.cad = v.getUint16(o, true) / 2; o += 2; }
    if (f & 8) o += 2;
    if (f & 16) { out.dist = v.getUint8(o) | (v.getUint8(o + 1) << 8) | (v.getUint8(o + 2) << 16); o += 3; }
    if (f & 32) { out.level = v.getInt16(o, true); o += 2; }
    if (f & 64) { out.pwr = v.getInt16(o, true); o += 2; }
    if (f & 128) o += 2;
    if (f & 256) o += 5;
    if (f & 512) { out.hr = v.getUint8(o); o += 1; }
    return out;
  }
  /* FTMS Feature 0x2ACC: which targets the trainer accepts */
  function parseFeature(v) { v = dv(v); const t = v.byteLength >= 8 ? v.getUint32(4, true) : 0; return { level: !!(t & 4), power: !!(t & 8), sim: !!(t & 8192) }; }
  function parseRange(v) { v = dv(v); return { min: v.getInt16(0, true), max: v.getInt16(2, true), step: v.getUint16(4, true) }; }
  /* Control point indication: 0x80, the command answered, the result (1 = done) */
  function parseCtrl(v) { v = dv(v); return { reply: v.getUint8(0) === 0x80, op: v.getUint8(1), ok: v.getUint8(2) === 1, code: v.getUint8(2) }; }
  const RESULT = { 1: 'done', 2: 'not supported', 3: 'value out of range', 4: 'failed', 5: 'not in control' };

  /* FTMS control point commands */
  const i16 = n => { n = Math.round(n); if (n < 0) n += 65536; return [n & 255, (n >> 8) & 255]; };
  const CMD = {
    control: () => new Uint8Array([0x00]),
    reset: () => new Uint8Array([0x01]),
    level: pct => new Uint8Array([0x04, Math.max(0, Math.min(255, Math.round(pct * 10 / 10)))]),
    /* the same, from the trainer's own range (in tenths, as it reports it): one byte as the standard says, or two when the range does not fit in one */
    levelIn: (pct, r, wide) => { let n = r.min + Math.max(0, Math.min(100, pct)) / 100 * (r.max - r.min); if (r.step > 1) n = r.min + Math.round((n - r.min) / r.step) * r.step; n = Math.round(Math.max(r.min, Math.min(r.max, n))); return new Uint8Array([0x04].concat(wide ? i16(n) : [Math.max(0, Math.min(255, n))])); },
    power: w => new Uint8Array([0x05].concat(i16(Math.max(0, Math.min(2000, w))))),
    start: () => new Uint8Array([0x07]),
    stop: () => new Uint8Array([0x08, 0x01]),
    pause: () => new Uint8Array([0x08, 0x02]),
    /* wind (m/s), grade (%), rolling resistance, wind resistance */
    sim: (grade, wind, crr, cw) => new Uint8Array([0x11].concat(i16((wind || 0) * 1000), i16(Math.max(-40, Math.min(40, grade)) * 100), [Math.round((crr || 0.004) * 10000), Math.round((cw || 0.51) * 100)]))
  };

  /* turns cumulative revolutions into speed and cadence. Times are 1/1024 s (wheel time 1/2048 s on power meters) and wrap at 64 s;
     a sensor repeats the last numbers when nothing turned, so after 3 s with no new revolution the value falls to 0. */
  function Revs() { this.w = null; this.c = null; this.spd = 0; this.cad = 0; this.wAt = 0; this.cAt = 0; }
  Revs.prototype.feed = function (m, now, circ) {
    if (m.wheelRevs != null) {
      const res = m.wheelTimeRes || 1024;
      if (this.w) { const dr = (m.wheelRevs - this.w.r + 4294967296) % 4294967296, dt = ((m.wheelTime - this.w.t + 65536) % 65536) / res;
        if (dt > 0 && dr < 100) { this.spd = dr * circ / dt; this.wAt = now; } else if (now - this.wAt > 3000) this.spd = 0; }
      this.w = { r: m.wheelRevs, t: m.wheelTime };
    }
    if (m.crankRevs != null) {
      if (this.c) { const dr = (m.crankRevs - this.c.r + 65536) % 65536, dt = ((m.crankTime - this.c.t + 65536) % 65536) / 1024;
        if (dt > 0 && dr < 20) { const c = dr * 60 / dt; if (c < 250) { this.cad = c; this.cAt = now; } } else if (now - this.cAt > 3000) this.cad = 0; }
      this.c = { r: m.crankRevs, t: m.crankTime };
    }
    return { spd: m.wheelRevs != null ? this.spd : undefined, cad: m.crankRevs != null ? this.cad : undefined };
  };

  /* Bike radar 6a4e3203, the older radar message every Varia sends (newer ones also send an encrypted one we do not read).
     1 byte: still here. 6 bytes starting 0x06: signal strength (ignored). Else a counter, then 3 bytes a car: id, metres, a flag.
     Only the distance is used: the third byte is called the car's speed in some write-ups, but captures show it is not. */
  function parseRadar(v) {
    v = dv(v); const n = v.byteLength, b = i => v.getUint8(i);
    if (n === 1 && (b(0) & 0x0f) === 2) return { kind: 'beat' };
    if (n === 6 && b(0) === 0x06) return { kind: 'amp' };
    if (n < 4 || (n - 1) % 3) return { kind: 'bad' };
    const by = {};
    for (let o = 1, k = 0; o + 2 < n; o += 3, k++) {
      const vid = b(o), d = b(o + 1), fl = b(o + 2);
      if (vid === 0 || vid < 0x80 || d === 0xff) continue;               // no car / not a car / too far to tell
      if (k === 0 && vid === 0xfd && d === 0 && fl === 0) continue;       // an empty first record
      const key = vid & 0x7f, sib = key ^ 0x40;
      if (by[sib] && Math.abs(by[sib].d - d) <= 2) { if (d < by[sib].d) by[sib].d = d; continue; }   // one car seen under both forms of its id
      if (!by[key] || d < by[key].d) by[key] = { id: key, d };
    }
    return { kind: 'cars', cars: Object.keys(by).map(k => by[k]).sort((a, c) => a.d - c.d) };
  }

  CP.gatt = { UUID, parseRadar, parseHr, parseCsc, parseCp, parseBike, parseFeature, parseRange, parseCtrl, RESULT, CMD, Revs };
})(typeof window !== 'undefined' ? window : globalThis);
