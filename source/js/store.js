/* CrankPulse storage: finished rides, and the ride in progress (so a crash or a closed app does not lose it), in IndexedDB. */
(function (root) {
  const CP = root.CP = root.CP || {};
  let dbp = null;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((ok, bad) => {
      const rq = indexedDB.open('crankpulse', 1);
      rq.onupgradeneeded = () => { const db = rq.result; db.createObjectStore('rides', { keyPath: 'id' }); db.createObjectStore('meta', { keyPath: 'id' }); db.createObjectStore('active', { keyPath: 'k' }); };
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
  const metaOf = r => ({ id: r.id, name: r.name || '', profile: r.profile, startT: r.startT, endT: r.endT, timer: r.timer, dist: r.dist, avgSpd: r.avgSpd, maxSpd: r.maxSpd, asc: r.asc, desc: r.desc, kcal: r.kcal, laps: (r.laps || []).length, hasGps: (r.points || []).some(p => p.lat != null), sum: r.sum || null, workout: r.workout || null, workoutTest: r.workoutTest || null, indoor: !!r.indoor, who: r.who || 'me', weightKg: r.weightKg || null, sync: r.sync || null });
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
    clearAll() { return tx(['rides', 'meta'], 'readwrite', t => { t.objectStore('rides').clear(); t.objectStore('meta').clear(); }); },
    metaOf
  };
})(typeof window !== 'undefined' ? window : globalThis);
