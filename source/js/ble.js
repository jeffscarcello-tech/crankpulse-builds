/* CrankPulse Bluetooth: pairing, reconnecting, reading sensors and driving a smart trainer.
   All radio access goes through one small "transport" (pick a device, connect, listen, read, write).
   Today it is Web Bluetooth (the Bluefy browser on iPhone); the App Store app plugs a native Bluetooth plugin in with the same
   five calls, so nothing else changes. The message formats are in gatt.js. */
(function (root) {
  const CP = root.CP = root.CP || {};
  const G = CP.gatt, U = G.UUID;
  const now = () => (root.__cpNow ? root.__cpNow() : Date.now());
  const KINDS = {
    hr: { name: 'Heart rate', svc: U.hrSvc, help: 'Chest strap or armband' },
    csc: { name: 'Speed / cadence', svc: U.cscSvc, help: 'Wheel or crank sensor' },
    power: { name: 'Power meter', svc: U.cpSvc, help: 'Pedals, crank or hub' },
    trainer: { name: 'Smart trainer', svc: U.ftmsSvc, help: 'Any trainer with Bluetooth FTMS' },
    radar: { name: 'Bike radar', svc: U.radarSvc, help: 'Garmin Varia, or a radar that works with it' },
    /* any e-bike: brands do not say "e-bike" in a standard way, so the list shows every device, and whatever standard signals the bike has are read */
    ebike: { name: 'E-bike', svc: null, help: 'Shows what your e-bike shares: speed, cadence, power, battery' }
  };
  const STALE = 5000, STALE_HR = 10000;   // a reading older than this is dropped (the sensor stopped or went out of range); heart rate changes slowly, so a short gap keeps the last number
  const SILENT_MS = 12000;   // a strap reports about every second; connected but silent this long means the link is dead

  /* ---------- the Web Bluetooth transport ---------- */
  /* Bluefy cannot read short numbers such as 0x180d: it refuses the whole request at once with a bare "2", before its list of devices opens.
     Every browser accepts the full lowercase 128-bit name, so only those ever leave this file. */
  const full = u => (typeof u === 'number' ? '0000' + u.toString(16).padStart(4, '0') + '-0000-1000-8000-00805f9b34fb' : u);
  const CONN_MS = 15000, OP_MS = 8000;   // a Bluetooth job that never answers must not block the ones behind it
  const web = {
    available: () => !!(root.navigator && navigator.bluetooth && navigator.bluetooth.requestDevice),
    request: kind => navigator.bluetooth.requestDevice({ ...(KINDS[kind].svc ? { filters: [{ services: [full(KINDS[kind].svc)] }] } : { acceptAllDevices: true }), optionalServices: [U.battSvc, U.hrSvc, U.cscSvc, U.cpSvc, U.ftmsSvc, U.radarSvc].map(full) }),
    known: () => (navigator.bluetooth && navigator.bluetooth.getDevices ? navigator.bluetooth.getDevices().catch(() => []) : Promise.resolve([])),
    /* let go of a device, so that it can be listed and connected again (a device that is still held does not show in the list) */
    free(dev) { if (dev.__gone) { dev.removeEventListener('gattserverdisconnected', dev.__gone); dev.__gone = null; } try { dev.gatt.disconnect(); } catch (e) {} },
    connect(dev, onGone, ms) {
      if (dev.__gone) dev.removeEventListener('gattserverdisconnected', dev.__gone);
      dev.__gone = onGone; dev.addEventListener('gattserverdisconnected', onGone);
      /* an iPhone waits for ever for a sensor that is asleep, so stop waiting after a while */
      const up = new Promise((res, rej) => { const to = setTimeout(() => rej(new Error('no answer')), ms || CONN_MS); Promise.resolve().then(() => dev.gatt.connect()).then(res, e => rej(new Error(why(e) + ', connecting'))).finally(() => clearTimeout(to)); });
      return up.then(srv => {
        /* one job at a time: phones can fail when several Bluetooth jobs overlap on one device */
        let q = Promise.resolve();
        const job = f => { const p = q.then(() => new Promise((res, rej) => { const to = setTimeout(() => rej(new Error('no answer')), OP_MS); f().then(res, rej).finally(() => clearTimeout(to)); })); q = p.catch(() => {}); return p; };
        const chr = (s, c) => srv.getPrimaryService(full(s)).then(x => x.getCharacteristic(full(c)));
        return {
          has: s => job(() => srv.getPrimaryService(full(s))).then(() => true, () => false),
          notify: (s, c, cb) => job(() => chr(s, c).then(ch => { ch.addEventListener('characteristicvaluechanged', e => cb(e.target.value)); return ch.startNotifications(); })),
          read: (s, c) => job(() => chr(s, c).then(ch => ch.readValue())),
          write: (s, c, bytes) => job(() => chr(s, c).then(ch => (ch.writeValueWithResponse ? ch.writeValueWithResponse(bytes) : ch.writeValue(bytes)))),
          close: () => web.free(dev)
        };
      });
    }
  };

  /* ---------- the sensor manager ---------- */
  const M = { transport: web, devs: {}, vals: {}, at: {}, listeners: [], cfg: () => ({ wheel: 2105, sensors: [] }), save: () => {} };
  /* devs[id] = { id, name, kind, dev, link, state: off|connecting|on|lost, batt, revs, retry, trainer: {...} } */
  const emit = () => M.listeners.forEach(f => { try { f(); } catch (e) {} });
  function put(src, o) { const t = now(); for (const k of Object.keys(o)) if (o[k] != null && isFinite(o[k])) { M.vals[src + '.' + k] = o[k]; M.at[src + '.' + k] = t; } }
  /* the best source for each reading: a power meter beats a trainer for power, a crank sensor beats a trainer for cadence, a strap beats a trainer for heart rate */
  const ORDER = { pwr: ['power', 'ebike', 'trainer'], bal: ['power'], cad: ['power', 'csc', 'ebike', 'trainer'], spd: ['csc', 'ebike', 'trainer', 'power'], hr: ['hr', 'trainer'] };
  function values(t) {
    t = t == null ? now() : t; const out = {};
    for (const k of Object.keys(ORDER)) { out[k] = null; for (const src of ORDER[k]) { const key = src + '.' + k; if (M.vals[key] != null && t - M.at[key] <= (k === 'hr' ? STALE_HR : STALE)) { out[k] = M.vals[key]; break; } } }
    return out;
  }
  function onData(d, kind, v) {
    const t = now();
    if (kind === 'hr') { const m = G.parseHr(v); d.heard = Date.now(); d.retry = 0; const p = m.hr > 0; if (d.pulse !== p) { if (!p && d.pulse) d.noPulse = (d.noPulse || 0) + 1; d.pulse = p; emit(); } if (m.hr > 0) put('hr', { hr: m.hr }); }
    else if (kind === 'csc') { const m = G.parseCsc(v), o = d.revs.feed(m, t, (M.cfg().wheel || 2105) / 1000); put('csc', o); }
    else if (kind === 'power') { const m = G.parseCp(v), o = d.revs.feed(m, t, (M.cfg().wheel || 2105) / 1000); put('power', { pwr: Math.max(0, m.pwr), bal: m.balLeft, cad: o.cad, spd: o.spd }); }
    else if (kind === 'ebCsc') put('ebike', d.revs2.feed(G.parseCsc(v), t, (M.cfg().wheel || 2105) / 1000));
    else if (kind === 'ebCp') { const m = G.parseCp(v), o = d.revs.feed(m, t, (M.cfg().wheel || 2105) / 1000); put('ebike', { pwr: Math.max(0, m.pwr), cad: o.cad, spd: o.spd }); }
    else if (kind === 'bike') { const m = G.parseBike(v); put('trainer', { spd: m.spd, cad: m.cad, pwr: m.pwr != null ? Math.max(0, m.pwr) : null, hr: m.hr > 0 ? m.hr : null }); }
  }

  /* ---------- smart trainer control ---------- */
  function Trainer(d) { this.d = d; this.mode = 'off'; this.target = null; this.feat = { power: true, level: true, sim: true }; this.range = { min: 0, max: 2000 }; this.q = Promise.resolve(); this.wait = null; this.ok = false; this.err = ''; this.sent = {}; this.resRange = null; this.wide = false; this.res = null; }
  Trainer.prototype.cmd = function (bytes) {
    /* one command at a time: write, then wait (up to 3 s) for the trainer's answer to that command */
    const d = this.d, op = bytes[0];
    const run = () => new Promise(res => {
      if (!d.link) return res({ ok: false, code: 0 });
      const to = setTimeout(() => { this.wait = null; res({ ok: false, code: -1 }); }, 3000);
      this.wait = { op, done: r => { clearTimeout(to); this.wait = null; res(r); } };
      d.link.write(U.ftmsSvc, U.ftmsCtrl, bytes).catch(() => { clearTimeout(to); this.wait = null; res({ ok: false, code: -2 }); });
    });
    const p = this.q.then(run); this.q = p.catch(() => {}); return p;
  };
  Trainer.prototype.answer = function (v) { const r = G.parseCtrl(v); if (r.reply && this.wait && this.wait.op === r.op) this.wait.done(r); };
  Trainer.prototype.takeControl = function () { return this.cmd(G.CMD.control()).then(r => { this.ok = r.ok; if (r.ok) return this.cmd(G.CMD.start()); this.err = r.code === -1 ? 'The trainer did not answer' : 'The trainer said no (' + (G.RESULT[r.code] || r.code) + ')'; return r; }).then(() => this.ok); };
  /* send the current target; while a command is still on its way, only the newest target is kept and sent next */
  Trainer.prototype.apply = function () {
    if (this.busy) { this.pend = true; return this.busy; }
    const m = this.mode, v = this.target; if (m === 'off' || v == null) return Promise.resolve();
    const key = m + ':' + (m === 'sim' ? v.toFixed(1) : Math.round(v)); if (this.sent.key === key) return Promise.resolve(); this.sent.key = key;
    const go = () => (m === 'erg' ? this.cmd(G.CMD.power(v)) : m === 'level' ? this.level(v) : this.cmd(G.CMD.sim(v))).then(r => { this.res = { mode: m, ok: r.ok, code: r.code }; if (!r.ok) { this.sent.key = ''; if (r.code === 5) this.ok = false; } return r; });
    const p = (this.ok ? go() : this.takeControl().then(ok => (ok ? go() : null)));
    this.busy = p.then(() => { this.busy = null; if (this.pend) { this.pend = false; return this.apply(); } }, () => { this.busy = null; });
    return this.busy;
  };
  /* resistance in percent of the trainer's own range. Trainers disagree on one byte or two, so when one form is refused the other is tried, and what worked is kept */
  Trainer.prototype.level = function (pct) {
    const r = this.resRange; if (!r || !(r.max > r.min)) return this.cmd(G.CMD.level(pct));
    return this.cmd(G.CMD.levelIn(pct, r, this.wide)).then(a => { if (a.ok || (a.code !== 3 && a.code !== 4)) return a; this.wide = !this.wide; return this.cmd(G.CMD.levelIn(pct, r, this.wide)).then(b => { if (!b.ok) this.wide = !this.wide; return b; }); });
  };
  /* ERG holds a power (watts); level is a resistance 0-100%; sim follows a slope (percent grade) */
  Trainer.prototype.set = function (mode, target) { const ch = mode !== this.mode; this.mode = mode; this.target = target; if (ch) { this.res = null; emit(); }
    /* Off means free: give the control back, or the trainer keeps holding the last setting */
    if (ch && mode === 'off' && this.ok) { this.ok = false; this.sent = {}; return this.cmd(G.CMD.reset()); }
    return this.apply(); };

  /* the browser's own reason in a few words (Bluefy may give a bare number instead of an Error), and whether the person just closed the list */
  const why = e => String((e && (e.message || e.name)) || (e == null || e === '' ? 'no reason given' : e)).slice(0, 80);
  const cancelled = e => !!(e && e.name === 'NotFoundError') || /cancel/i.test(why(e));

  /* ---------- connecting ---------- */
  function attach(d, ms) {
    if (!d.dev) return Promise.resolve(false);
    const dev = d.dev;
    d.state = 'connecting'; emit();
    return M.transport.connect(dev, () => lost(d), ms).then(link => {
      if (d.forgotten) { link.close(); return false; }
      d.link = link; d.revs = new G.Revs(); const k = d.kind, jobs = [];
      if (k === 'hr') jobs.push(link.notify(U.hrSvc, U.hrMeas, v => onData(d, 'hr', v)));
      if (k === 'csc') jobs.push(link.notify(U.cscSvc, U.cscMeas, v => onData(d, 'csc', v)));
      if (k === 'power') jobs.push(link.notify(U.cpSvc, U.cpMeas, v => onData(d, 'power', v)));
      if (k === 'radar') jobs.push(link.notify(U.radarSvc, U.radarCars, v => { if (CP.radar) CP.radar.feed(G.parseRadar(v), now()); }));
      if (k === 'ebike') {
        d.revs2 = new G.Revs(); d.batt = null; const setB = v => { d.batt = v.getUint8(0); };
        const got = [link.notify(U.cpSvc, U.cpMeas, v => onData(d, 'ebCp', v)), link.notify(U.cscSvc, U.cscMeas, v => onData(d, 'ebCsc', v)), link.read(U.battSvc, U.battLevel).then(setB)].map(p => p.then(() => true, () => false));
        link.notify(U.battSvc, U.battLevel, setB).catch(() => {});
        jobs.push(Promise.all(got).then(r => { if (!r.some(Boolean)) { link.close(); d.link = null; const e = new Error('nosignals'); throw e; } }));
        clearInterval(d.bt); d.bt = setInterval(() => { if (d.link !== link) return clearInterval(d.bt); link.read(U.battSvc, U.battLevel).then(setB).catch(() => {}); }, 60000);   /* some bikes only answer when asked */
      }
      if (k === 'trainer') {
        d.trainer = d.trainer || new Trainer(d); const tr = d.trainer; tr.ok = false; tr.sent = {};
        jobs.push(link.notify(U.ftmsSvc, U.bikeData, v => onData(d, 'bike', v)), link.notify(U.ftmsSvc, U.ftmsCtrl, v => tr.answer(v)));
        jobs.push(link.read(U.ftmsSvc, U.ftmsFeature).then(v => { tr.feat = G.parseFeature(v); }).catch(() => {}));
        jobs.push(link.read(U.ftmsSvc, U.pwrRange).then(v => { tr.range = G.parseRange(v); }).catch(() => {}));
        jobs.push(link.read(U.ftmsSvc, U.resRange).then(v => { tr.resRange = G.parseRange(v); tr.wide = tr.resRange.max > 255; }).catch(() => {}));
      }
      if (k !== 'ebike') jobs.push(link.read(U.battSvc, U.battLevel).then(v => { d.batt = v.getUint8(0); }).catch(() => {}));
      return Promise.all(jobs.map((j, i) => (i === 0 ? j : j.catch(() => {})))).then(() => {
        d.state = 'on'; d.heard = Date.now(); if (k !== 'hr') d.retry = 0; emit();
        if (d.trainer && d.trainer.mode !== 'off') d.trainer.apply();
        return true;
      });
    }).catch(e => { d.link = null; if (M.transport.free) M.transport.free(dev); d.state = d.state === 'connecting' ? 'off' : d.state; d.err = why(e); emit(); return false; });
  }
  /* connect, and try once more after a refusal (a sensor the last page still held needs a moment). When both fail the handle is thrown away:
     Bluefy can hand back a device from an earlier visit that never connects, and only a fresh pick from its list works, so the next tap opens the list. */
  function open(d, ms) {
    if (d.trying) return d.trying;
    const p = attach(d, ms).then(ok => {
      if (ok || d.forgotten || d.err === 'nosignals' || d.err === 'no answer') return ok;
      d.state = 'connecting'; emit();
      return new Promise(r => setTimeout(r, 1000)).then(() => (d.forgotten ? false : attach(d, ms)));
    }).then(ok => { d.trying = null; if (!ok) d.dev = null; return ok; });
    d.trying = p; return p;
  }
  function lost(d) {
    d.link = null; if (d.trainer) { d.trainer.ok = false; d.trainer.sent = {}; d.trainer.busy = null; d.trainer.pend = false; }
    if (d.kind === 'radar' && CP.radar) CP.radar.gone();
    if (d.forgotten) return; if (d.state === 'on') { d.drops = (d.drops || 0) + 1; d.lostAt = Date.now(); } d.pulse = null; d.state = 'lost'; emit();
    /* try again by itself: 1 s, 2 s, 4 s, then every 5 s for the first 3 minutes, and after that up to every 30 s */
    clearTimeout(d.rt); const wait = Math.min(Date.now() - (d.lostAt || 0) < 180000 ? 5000 : 30000, 1000 * Math.pow(2, d.retry || 0)); d.retry = (d.retry || 0) + 1;
    d.rt = setTimeout(() => { if (d.state === 'lost' && !d.forgotten) attach(d).then(ok => { if (!ok && !d.forgotten) lost(d); }); }, wait);
  }
  /* a strap can stay "connected" on an iPhone and yet send nothing: close that link and connect again. When the page itself was asleep, start counting afresh. */
  let seen = Date.now();
  function watch() {
    const t = Date.now(), slept = t - seen > 6000; seen = t;
    Object.values(M.devs).forEach(d => { if (d.kind !== 'hr' || d.state !== 'on') return; if (slept) d.heard = t; else if (t - d.heard > SILENT_MS && d.link) { d.link.close(); lost(d); } });
  }
  if (root.document) setInterval(watch, 2000);
  function remember(d) { const c = M.cfg(); c.sensors = (c.sensors || []).filter(s => s.id !== d.id).concat([{ id: d.id, name: d.name, kind: d.kind }]); M.save(); }
  /* the pairing list: pick a device of this kind (needs a tap), connect, remember it */
  function pair(kind) {
    if (!M.transport.available()) return Promise.reject(new Error('nobt'));
    return M.transport.request(kind).then(dev => {
      const id = dev.id || dev.name, d = M.devs[id] || (M.devs[id] = { id, name: dev.name || KINDS[kind].name, kind, state: 'off' });
      d.dev = dev; d.kind = kind; d.name = dev.name || d.name; d.forgotten = false; remember(d); d.err = null; return open(d).then(ok => { const none = !ok && d.err === 'nosignals'; if (none) forget(id); return { ok, d, none }; });
    });
  }
  /* reconnect the remembered sensors without a tap, where the browser allows it */
  function reconnect() {
    const saved = M.cfg().sensors || []; saved.forEach(s => { if (!M.devs[s.id]) M.devs[s.id] = { id: s.id, name: s.name, kind: s.kind, state: 'off' }; });
    if (!M.transport.available()) return Promise.resolve(0);
    /* one after the other, and not for long: a sensor that is asleep must not hold up the rest */
    return M.transport.known().then(async list => { let n = 0; for (const dev of list || []) { const d = M.devs[dev.id]; if (!d || d.state !== 'off' || d.trying || d.picking) continue; d.dev = dev; if (await open(d, 5000)) n++; } return n; }).catch(() => 0);
  }
  /* reconnect one remembered sensor with a tap (when the browser forgets devices between visits) */
  function connect(id) {
    const d = M.devs[id]; if (!d) return Promise.resolve(false);
    if (d.dev) return open(d);
    d.picking = true;
    return M.transport.request(d.kind).finally(() => { d.picking = false; }).then(dev => { if ((dev.id || dev.name) !== id) { const n = M.devs[dev.id] || { id: dev.id, kind: d.kind, state: 'off' }; n.dev = dev; n.name = dev.name || d.name; M.devs[dev.id] = n; forget(id); remember(n); return open(n).then(ok => { d.err = n.err; return ok; }); } d.dev = dev; return open(d); });
  }
  function forget(id) {
    const d = M.devs[id]; if (d) { d.forgotten = true; clearTimeout(d.rt); if (d.link) d.link.close(); d.link = null; delete M.devs[id]; }
    const c = M.cfg(); c.sensors = (c.sensors || []).filter(s => s.id !== id); M.save();
    Object.keys(M.vals).forEach(k => { if (d && k.startsWith(d.kind + '.')) delete M.vals[k]; }); emit();
  }
  /* leaving the page: let go of every sensor, or the phone keeps holding it and it cannot be connected next time */
  function leave() { Object.values(M.devs).forEach(d => { clearTimeout(d.rt); if (!d.dev || d.state === 'off') return; if (d.link) d.link.close(); else if (M.transport.free) M.transport.free(d.dev); d.link = null; d.state = 'off'; if (d.trainer) { d.trainer.ok = false; d.trainer.sent = {}; } }); }
  if (root.addEventListener) { root.addEventListener('pagehide', leave); root.addEventListener('pageshow', e => { if (e.persisted) reconnect(); }); }
  function list() { reconnectList(); return Object.keys(M.devs).map(k => M.devs[k]); }
  function reconnectList() { (M.cfg().sensors || []).forEach(s => { if (!M.devs[s.id]) M.devs[s.id] = { id: s.id, name: s.name, kind: s.kind, state: 'off' }; }); }
  /* the e-bike's battery, only while it is connected */
  const ebikeBatt = () => { const d = Object.values(M.devs).find(x => x.kind === 'ebike' && x.state === 'on' && x.batt != null); return d ? d.batt : null; };
  const trainer = () => { const d = list().find(x => x.kind === 'trainer' && x.state === 'on'); return d ? d.trainer : null; };

  CP.ble = {
    KINDS, why, cancelled, available: () => M.transport.available(), use: t => { M.transport = t; }, setup: (cfg, save) => { M.cfg = cfg; M.save = save; },
    pair, reconnect, connect, forget, list, values, trainer, ebikeBatt, on: f => { M.listeners.push(f); return () => { M.listeners = M.listeners.filter(x => x !== f); }; },
    state: () => M, Trainer
  };
})(typeof window !== 'undefined' ? window : globalThis);
