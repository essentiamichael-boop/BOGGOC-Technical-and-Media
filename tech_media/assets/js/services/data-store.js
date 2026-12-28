/* The only file that knows where records are kept.
   Screens call Hub.store; they never touch localStorage.
   To move to Supabase later, write an adapter with the same three methods:
     load()                      -> Promise of the whole dataset
     save(data, change)          -> persist; `change` = { op, collection, record }
     clear()                     -> remove stored data                                     */
window.Hub = window.Hub || {};

(function () {
  const KEY = "boggoc-hub-demo-v1";

  const localAdapter = {
    available: true,
    load() {
      let raw = null;
      try { raw = window.localStorage.getItem(KEY); } catch (e) { this.available = false; }
      if (!raw) return Promise.resolve(null);
      try {
        const data = JSON.parse(raw);
        if (!data || data.version !== 1 || !Array.isArray(data.services)) throw new Error("bad shape");
        return Promise.resolve(data);
      } catch (e) {
        return Promise.reject(new Error("The saved demo data could not be read."));
      }
    },
    save(data) {
      try { window.localStorage.setItem(KEY, JSON.stringify(data)); this.available = true; }
      catch (e) { this.available = false; }
    },
    clear() { try { window.localStorage.removeItem(KEY); } catch (e) { this.available = false; } }
  };

  let db = null;
  let remoteMode = false;
  const adapter = localAdapter;

  const nowIso = () => {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
  };
  const newId = (prefix) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const persist = (op, collection, record) => {
    if (remoteMode) throw new Error("This action has not yet been connected to the secure database.");
    adapter.save(db, { op, collection, record });
  };
  const applyRemote = (op, collection, record) => {
    if (!remoteMode) throw new Error("Remote records are not loaded.");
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
    get remote() { return remoteMode; },
    get persistent() { return remoteMode || adapter.available; },
    applyRemote,
    applyRemoteSettings(patch) { if (!remoteMode) throw new Error("Remote records are not loaded."); Object.assign(db.settings, patch); },
    get settings() { return db.settings; },
    all(collection) { return db[collection]; },
    get(collection, id) { return db[collection].find((r) => r.id === id) || null; },
    where(collection, test) { return db[collection].filter(test); },
    insert(collection, prefix, record) {
      if (remoteMode) throw new Error("This operation is not connected to the secure database yet.");
      const saved = Object.assign({ id: newId(prefix) }, record);
      db[collection].push(saved);
      persist("insert", collection, saved);
      return saved;
    },
    update(collection, id, patch) {
      if (remoteMode) throw new Error("This operation is not connected to the secure database yet.");
      const record = this.get(collection, id);
      if (!record) return null;
      Object.assign(record, patch);
      persist("update", collection, record);
      return record;
    },
    remove(collection, id) {
      if (remoteMode) throw new Error("This operation is not connected to the secure database yet.");
      const index = db[collection].findIndex((r) => r.id === id);
      if (index < 0) return;
      const [record] = db[collection].splice(index, 1);
      persist("delete", collection, record);
    },
    saveSettings(patch) { if (remoteMode) throw new Error("Settings editing is not enabled yet."); Object.assign(db.settings, patch); persist("update", "settings", db.settings); },
    getReportNotes(key) { return db.reportNotes[key] || {}; },
    saveReportNotes(key, value) { if (remoteMode) throw new Error("Report note editing is not enabled yet."); db.reportNotes[key] = value; persist("update", "reportNotes", value); },
    log(actorId, action, entityType, entityId, summary) {
      if (remoteMode) return;
      db.activityLog.unshift({ id: newId("log"), actorId, action, entityType, entityId, timestamp: nowIso(), summary });
      db.activityLog.length = Math.min(db.activityLog.length, 200);
      persist("insert", "activityLog", db.activityLog[0]);
    },
    reset() { if (remoteMode) throw new Error("Demo reset is disabled for live accounts."); adapter.clear(); db = Hub.createDemoData(); persist("reset"); },
    now: nowIso,
    today: () => nowIso().slice(0, 10)
  };
})();
