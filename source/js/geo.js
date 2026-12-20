/* CrankPulse geometry: distance between points, bounds, sunrise and sunset. */
(function (root) {
  const CP = root.CP = root.CP || {};
  const R = 6371008.8, rad = Math.PI / 180;
  const G = CP.geo = {
    /* great-circle distance in metres */
    dist(lat1, lon1, lat2, lon2) {
      const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
      const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
      return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
    },
    /* sunrise and sunset (Date or null) for a date at a place (the SunCalc method) */
    sun(date, lat, lon) {
      const day = 864e5, J1970 = 2440588, J2000 = 2451545, e = rad * 23.4397, J0 = 0.0009, PI2 = Math.PI * 2;
      const toDays = d => d.valueOf() / day - 0.5 + J1970 - J2000;
      const fromJ = j => new Date((j + 0.5 - J1970) * day);
      const lw = rad * -lon, phi = rad * lat, d = toDays(date);
      const n = Math.round(d - J0 - lw / PI2), ds = J0 + (0 + lw) / PI2 + n;
      const M = rad * (357.5291 + 0.98560028 * ds);
      const C = rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
      const L = M + C + rad * 102.9372 + Math.PI;
      const dec = Math.asin(Math.sin(e) * Math.sin(L));
      const noon = J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
      const cosw = (Math.sin(-0.833 * rad) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
      if (!(cosw >= -1 && cosw <= 1)) return { rise: null, set: null };   // polar day or night
      const w = Math.acos(cosw), a = J0 + (w + lw) / PI2 + n, set = J2000 + a + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
      return { rise: fromJ(noon - (set - noon)), set: fromJ(set) };
    },
    bounds(pts) { let a = 90, b = 180, c = -90, d = -180; for (const p of pts) { if (p.lat < a) a = p.lat; if (p.lat > c) c = p.lat; if (p.lon < b) b = p.lon; if (p.lon > d) d = p.lon; } return { s: a, w: b, n: c, e: d }; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
