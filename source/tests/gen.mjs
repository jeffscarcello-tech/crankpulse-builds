// Makes believable GPS rides: noise on every fix, hills, stops, a screen-off gap. Deterministic (seeded).
export const T0 = Date.UTC(2026, 11, 20, 14, 0, 0);
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const gauss = r => { let u = 0, v = 0; while (!u) u = r(); v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
/* plan: a list of steps { s: seconds, v: m/s, turn: degrees per second, gap?: true (no fixes) }.
   ele(d) gives the true height at distance d. Returns fixes plus the truth. */
export function ride({ seed = 1, plan, ele = d => 230, lat = 49.8951, lon = -97.1384, heading = 90, accuracy = 5, noise = 2.0, eleNoise = 1.5, withSpeed = true, t0 = T0 }) {
  const r = rng(seed), fixes = []; let t = t0, d = 0, hd = heading * Math.PI / 180, la = lat, lo = lon, trueDist = 0, trueMoving = 0, trueAsc = 0, lastE = ele(0), refE = lastE;
  const grades = [];
  for (const st of plan) {
    for (let i = 0; i < st.s; i++) {
      t += 1000; hd += (st.turn || 0) * Math.PI / 180;
      const v = st.v, step = v * 1;
      const dn = Math.cos(hd) * step, de = Math.sin(hd) * step; la += dn / 111320; lo += de / (111320 * Math.cos(la * Math.PI / 180));
      d += step; trueDist += step; if (v > 1) trueMoving += 1;
      const e = ele(d); if (e - refE >= 3) { trueAsc += e - refE; refE = e; } else if (e - refE <= -3) refE = e;
      grades.push({ d, e });
      if (st.gap) continue;
      const jitter = v < 0.5 ? noise : noise * 0.6;
      fixes.push({ t, lat: la + gauss(r) * jitter / 111320, lon: lo + gauss(r) * jitter / (111320 * Math.cos(la * Math.PI / 180)), alt: e + gauss(r) * eleNoise, acc: accuracy, spd: withSpeed ? Math.max(0, v + (v > 0.5 ? gauss(r) * 0.15 : 0)) : null });
    }
  }
  return { fixes, t0, tEnd: t, trueDist, trueMoving, trueAsc, grades };
}
const kmh = x => x / 3.6;
export const SCENES = {
  /* 30 minutes on the road at 28 km/h round a long loop, rolling hills 25 m high every 4 km */
  road: () => { const plan = []; for (let i = 0; i < 6; i++) plan.push({ s: 295, v: kmh(28) }, { s: 5, v: kmh(28), turn: 18 }); return ride({ seed: 11, plan, ele: d => 230 + 12.5 * (1 - Math.cos(2 * Math.PI * d / 4000)) }); },
  /* 40 minutes of mountain biking at 13 km/h on twisty trail with short steep climbs (up to ~12%) */
  mtb: () => { const plan = []; for (let i = 0; i < 120; i++) plan.push({ s: 20, v: kmh(13), turn: (i % 2 ? 3 : -3) }); return ride({ seed: 22, plan, ele: d => 260 + 20 * (1 - Math.cos(2 * Math.PI * d / 600)), accuracy: 8, noise: 3 }); },
  /* 20 minutes of riding with a 60 s traffic light, a 5 minute coffee stop and a 90 s screen-off gap */
  pauses: () => ride({ seed: 33, plan: [{ s: 300, v: kmh(25) }, { s: 60, v: 0 }, { s: 300, v: kmh(25) }, { s: 300, v: 0 }, { s: 200, v: kmh(25) }, { s: 90, v: kmh(25), gap: true }, { s: 200, v: kmh(25) }], ele: d => 240 + 8 * Math.sin(d / 500) })
};
