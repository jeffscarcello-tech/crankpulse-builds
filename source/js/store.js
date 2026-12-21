/* CrankPulse storage: finished rides, and the ride in progress (so a crash or a closed app does not lose it), in IndexedDB. */
(function (root) {
  const CP = root.CP = root.CP || {};
  let dbp = null;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((ok, bad) => {
      const rq = indexedDB.open('crankpulse', 2);
      /* version 2 adds the saved routes */
      rq.onupgradeneeded = () => { const db = rq.result, has = n => db.objectStoreNames.contains(n); if (!has('rides')) db.createObjectStore('rides', { keyPath: 'id' }); if (!has('meta')) db.createObjectStore('meta', { keyPath: 'id' }); if (!has('active')) db.createObjectStore('active', { keyPath: 'k' }); if (!has('routes')) db.createObjectStore('routes', { keyPath: 'id' }); };
      rq.onsuccess = () => ok(rq.result); rq.onerror = () => { dbp = null; bad(rq.error); };
    });
    return dbp;
  }
  function tx(stores, mode, fn) {
    return open().then(db => new Promise((ok, bad) => {
      const t = db.transaction(stores, mode); let out;
      t.oncomplete = () => ok(out); t.onerror = () => bad(t.error); t.onabort = () => bad(t.error || new Error('aborted'));
      out = fn(t);
    })).then(v => (v && v.result !== undefined && typeof v.addEventListener === 'function') ? v.result : v);
  }
  const req = r => new Promise((ok, bad) => { r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); });
  /* the small summary shown in lists (the points stay in 'rides') */
  const metaOf = r => ({ id: r.id, name: r.name || '', profile: r.profile, startT: r.startT, endT: r.endT, timer: r.timer, dist: r.dist, avgSpd: r.avgSpd, maxSpd: r.maxSpd, asc: r.asc, desc: r.desc, kcal: r.kcal, laps: (r.laps || []).length, hasGps: (r.points || []).some(p => p.lat != null), start: (p => (p ? [p.lat, p.lon] : null))((r.points || []).find(p => p.lat != null)), sum: r.sum || null, workout: r.workout || null, workoutTest: r.workoutTest || null, indoor: !!r.indoor, who: r.who || 'me', weightKg: r.weightKg || null, sync: r.sync || null, syncAt: r.syncAt || 0 });
  CP.store = {
    open,
    putRide(r) { return tx(['rides', 'meta'], 'readwrite', t => { t.objectStore('rides').put(r); t.objectStore('meta').put(metaOf(r)); }); },
    getRide(id) { return open().then(db => req(db.transaction('rides').objectStore('rides').get(id))); },
    listMeta() { return open().then(db => req(db.transaction('meta').objectStore('meta').getAll())).then(a => a.sort((x, y) => y.startT - x.startT)); },
    deleteRide(id) { return tx(['rides', 'meta'], 'readwrite', t => { t.objectStore('rides').delete(id); t.objectStore('meta').delete(id); }); },
    renameRide(id, name) { return CP.store.getRide(id).then(r => { if (!r) return; r.name = name; return CP.store.putRide(r); }); },
    putActive(o) { return tx(['active'], 'readwrite', t => { t.objectStore('active').put(Object.assign({ k: 'ride' }, o)); }); },
    getActive() { return open().then(db => req(db.transaction('active').objectStore('active').get('ride'))); },
    clearActive() { return tx(['active'], 'readwrite', t => { t.objectStore('active').delete('ride'); }); },
    putRoute(o) { return tx(['routes'], 'readwrite', t => { t.objectStore('routes').put(o); }); },
    getRoute(id) { return open().then(db => req(db.transaction('routes').objectStore('routes').get(id))); },
    listRoutes() { return open().then(db => req(db.transaction('routes').objectStore('routes').getAll())).then(a => a.sort((x, y) => y.at - x.at)); },
    deleteRoute(id) { return tx(['routes'], 'readwrite', t => { t.objectStore('routes').delete(id); }); },
    clearAll() { return tx(['rides', 'meta', 'routes'], 'readwrite', t => { t.objectStore('rides').clear(); t.objectStore('meta').clear(); t.objectStore('routes').clear(); }); },
    metaOf
  };
})(typeof window !== 'undefined' ? window : globalThis);
