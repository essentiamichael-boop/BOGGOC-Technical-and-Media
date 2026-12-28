/* Authenticated Supabase-backed store. There is no browser demo-data fallback. */
window.Hub = window.Hub || {};

(function () {
  let db = null;
  let remoteMode = false;

  const nowIso = () => {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
  };
  const unavailable = () => { throw new Error("This operation is not enabled for live accounts."); };

  const applyRemote = (op, collection, record) => {
    if (!remoteMode || !db) throw new Error("Remote records are not loaded.");
    if (op === "insert") {
      db[collection].push(record);
      return record;
    }
    const index = db[collection].findIndex(row => row.id === record.id);
    if (op === "update") {
      if (index < 0) throw new Error("The record is no longer available.");
      db[collection][index] = Object.assign({}, db[collection][index], record);
      return db[collection][index];
    }
    if (op === "delete" && index >= 0) return db[collection].splice(index, 1)[0];
    return null;
  };

  Hub.store = {
    init() {
      if (!Hub.session || !Hub.session.authenticated || !Hub.repository || !Hub.normalizeSnapshot) {
        return Promise.reject(new Error("Sign in with an active BOGGOC Hub account to continue."));
      }
      remoteMode = true;
      return Hub.repository.loadSnapshot().then(snapshot => {
        db = Hub.normalizeSnapshot(snapshot, Hub.session.profile);
      }).catch(error => {
        remoteMode = false;
        db = null;
        throw error;
      });
    },
    clearRemote() { db = null; remoteMode = false; },
    get remote() { return remoteMode; },
    get persistent() { return remoteMode; },
    applyRemote,
    applyRemoteSettings(patch) {
      if (!remoteMode || !db) throw new Error("Remote records are not loaded.");
      Object.assign(db.settings, patch);
    },
    get settings() { return db.settings; },
    all(collection) { return db[collection]; },
    get(collection, id) { return db[collection].find(row => row.id === id) || null; },
    where(collection, test) { return db[collection].filter(test); },
    insert: unavailable,
    update: unavailable,
    remove: unavailable,
    saveSettings: unavailable,
    getReportNotes() { return {}; },
    saveReportNotes: unavailable,
    log() { return null; },
    reset() { throw new Error("Demo reset is disabled for live accounts."); },
    now: nowIso,
    today: () => nowIso().slice(0, 10)
  };
})();
