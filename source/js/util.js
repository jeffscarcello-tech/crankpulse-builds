/* CrankPulse utilities: number and time formatting shared by every screen. */
(function (root) {
  const CP = root.CP = root.CP || {};
  const pad = n => (n < 10 ? '0' : '') + n;
  const NA = '--';
  const U = CP.u = {
    NA, pad,
    esc: t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    /* thousands separator: 1234.5 -> "1,234.5" */
    group: s => String(s).replace(/\B(?=(\d{3})+(?!\d))/g, ','),
    /* ms -> "m:ss" under an hour, "h:mm:ss" from an hour (hours never wrap at 24) */
    time(ms) { if (ms == null || !isFinite(ms) || ms < 0) return NA; const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h > 0 ? h + ':' + pad(m) + ':' + pad(x) : m + ':' + pad(x); },
    /* m/s -> km/h with one decimal */
    speed(v) { return v == null || !isFinite(v) ? NA : (Math.max(0, v) * 3.6).toFixed(1); },
    /* metres -> km: 2 decimals below 100 km, 1 decimal from 100 km, thousands separated */
    dist(m) { if (m == null || !isFinite(m)) return NA; const k = m / 1000; return U.group(k < 100 ? k.toFixed(2) : k.toFixed(1)); },
    int(n) { return n == null || !isFinite(n) ? NA : U.group(String(Math.round(n))); },
    one(n) { return n == null || !isFinite(n) ? NA : U.group(n.toFixed(1)); },
    clock(ms) { const d = new Date(ms); return d.getHours() + ':' + pad(d.getMinutes()); },
    dateTime(ms) { const d = new Date(ms); return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) + ' ' + U.clock(ms); },
    fileStamp(ms) { const d = new Date(ms); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
