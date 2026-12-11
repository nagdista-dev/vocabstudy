/* core/db.js — the learner's database: IndexedDB, and nothing else.
   ------------------------------------------------------------------
   The app used to keep every word and every setting in one
   localStorage blob (core/store.js before this file existed). That
   blob capped out near 5 MB, rewrote the whole library on every
   answer, and could not be queried. This file is the replacement:
   one IndexedDB database with one object store per kind of record.

       store          keyPath   record
       kv             "key"     { key, value }            small values owned by a screen (pair draft, sessions, form drafts)
       meta           "key"     { key, value }            settings, streak, today, done, best, articles…
       library        "_id"     the learner's word fields + { _id, seq }
       progress       "id"      { id, box, due, right, wrong }
       notes          "id"      { id, text }
       wallet         "id"      { id, word, sentence, …, seq }
       walletFolders  "id"      { id, name, seq }
       pairs          "id"      { id, a, b, …, seq, pairKey }
       history        "date"    { date, answered, right, seconds, newWords, mastered }

   core/store.js still owns the live state in memory — every screen
   reads and mutates it synchronously, as always — and VS.db is only
   the storage engine underneath: state → records (toRecords),
   records → state (toState), and a fingerprint diff so a flush
   writes only what changed, in one transaction.

   When IndexedDB is unavailable (a file:// page in a browser that
   refuses it an origin, a hard private mode), VS.db.available is
   false and the app runs for the session in memory. It never falls
   back to web storage: there is exactly one place data lives.

   The blob bridge at the bottom is not a backend. It serves
   learners whose words still sit in the old localStorage blob: on
   the first IndexedDB boot the blob is written here, verified by a
   committed transaction, and then deleted; after that, store.js
   still merges a surviving blob on every boot (an old-code client
   may have written words the database never saw) and purges it only
   once that merge is persisted. A blob that cannot be read is kept.

   The database itself was renamed "vocabstudy" → "volish" at the
   rebrand. That rename is a copy-migration, never a bare rename:
   on open, an empty target is filled from the legacy database and
   verified by per-store counts and record fingerprints (re-checked
   against the legacy database immediately before deletion); a
   non-empty target is never overwritten, and a failed migration
   falls back to the legacy database only while the target is
   still completely empty.                                        */
(function () {
  "use strict";

  /* "volish" is the database name now; "vocabstudy" was the pre-rebrand
     name. Renaming bare would orphan every learner's data, so the legacy
     database is copy-migrated into an empty target on first open (see
     migrateLegacyIfNeeded below) and only then deleted. */
  const DB_NAME = "volish";
  const LEGACY_DB_NAME = "vocabstudy";
  const DB_VERSION = 1;

  /* Store → { keyPath, indexes: { name: [fields, unique] } } */
  const SCHEMA = {
    kv: { keyPath: "key" },
    meta: { keyPath: "key" },
    library: { keyPath: "_id", indexes: [["bySeq", "seq"], ["byAdded", "added"]] },
    progress: { keyPath: "id", indexes: [["byDue", "due"], ["byBox", "box"]] },
    notes: { keyPath: "id" },
    wallet: { keyPath: "id", indexes: [["byFolder", "folder"], ["bySeq", "seq"]] },
    walletFolders: { keyPath: "id", indexes: [["bySeq", "seq"]] },
    pairs: { keyPath: "id", indexes: [["byPairKey", "pairKey"], ["bySeq", "seq"]] },
    history: { keyPath: "date" },
  };
  const STORES = Object.keys(SCHEMA);

  /* The singletons live in meta under their state names. */
  const META_KEYS = [
    "settings", "streak", "today", "done", "best",
    "readArticles", "savedArticles", "votube",
    "lastBackup", "backupNudgeIgnored", "communityHiddenAt", "storageBarHiddenAt",
    "reminder", "weekSeen", "milestone", "celebrated",
  ];

  /* The unordered identity of a pair (effect/affect = affect/effect).
     core/store.js compares pairs through this one key. */
  VS.pairKey = (a, b) => [VS.wordKey(a), VS.wordKey(b)].sort().join(" | ");

  /* ── Records ⇄ state ────────────────────────────────────────────
     Pure functions of the state shape store.js uses. `seq` is the
     array position: IDB cursor order is by key, so the learner's
     own order (oldest word first, wallet newest last, …) is stored
     explicitly, never derived from the key. */

  /* Mirrors store.js unpack(): older saves kept progress as an object.
     Null-safe: a hand-made backup can carry anything here. */
  const unpackProgress = (p) => {
    if (Array.isArray(p)) return p;
    const o = p || {};
    return [o.box || 0, o.due || "", o.right || 0, o.wrong || 0];
  };

  function toRecords(s) {
    const library = (s.library || []).map((w, i) => {
      const rec = Object.assign({}, w, { _id: VS.idOf(w), seq: i });
      delete rec.id;   // the derived id lives in _id; a stored copy would only go stale
      return rec;
    });
    return {
      meta: META_KEYS.filter((k) => s[k] !== undefined).map((k) => ({ key: k, value: s[k] })),
      library,
      progress: Object.entries(s.words || {}).map(([id, p]) => {
        const e = unpackProgress(p);
        return { id, box: e[0], due: e[1], right: e[2], wrong: e[3] };
      }),
      notes: Object.entries(s.notes || {}).map(([id, text]) => ({ id, text })),
      wallet: (s.wallet || []).map((e, i) => Object.assign({}, e, { seq: i })),
      walletFolders: (s.walletFolders || []).map((f, i) => Object.assign({}, f, { seq: i })),
      pairs: (s.pairs || []).map((p, i) => Object.assign({}, p, { seq: i, pairKey: VS.pairKey(p.a, p.b) })),
      history: Object.entries(s.history || {}).map(([date, r]) => ({
        date, answered: r[0], right: r[1], seconds: r[2], newWords: r[3], mastered: r[4],
      })),
    };
  }

  const bySeq = (a, b) => a.seq - b.seq;

  /* Records → the partial state store.js merges over its defaults.
     Only keys actually stored come back; anything missing keeps its
     default there. */
  function toState(records) {
    const out = {};
    (records.meta || []).forEach((r) => { out[r.key] = r.value; });
    out.library = (records.library || []).slice().sort(bySeq).map((r) => {
      const w = Object.assign({}, r);
      delete w._id; delete w.seq;
      return w;
    });
    out.words = {};
    (records.progress || []).forEach((r) => { out.words[r.id] = [r.box, r.due, r.right, r.wrong]; });
    out.notes = {};
    (records.notes || []).forEach((r) => { out.notes[r.id] = r.text; });
    out.wallet = (records.wallet || []).slice().sort(bySeq).map((r) => {
      const e = Object.assign({}, r);
      delete e.seq;
      return e;
    });
    out.walletFolders = (records.walletFolders || []).slice().sort(bySeq).map((r) => {
      const f = Object.assign({}, r);
      delete f.seq;
      return f;
    });
    out.pairs = (records.pairs || []).slice().sort(bySeq).map((r) => {
      const p = Object.assign({}, r);
      delete p.seq; delete p.pairKey;
      return p;
    });
    out.history = {};
    (records.history || []).forEach((r) => {
      out.history[r.date] = [r.answered, r.right, r.seconds, r.newWords, r.mastered];
    });
    return out;
  }

  /* ── Fingerprints and the diff ──────────────────────────────────
     A flush compares record fingerprints with what the database
     last acknowledged, so answering one card writes one progress
     row (plus today/history), not the whole library. The stringify
     sorts keys: a record rebuilt with its fields in another order
     is still the same record. */

  function stableStringify(v) {
    if (v === null || typeof v !== "object") return JSON.stringify(v);
    if (Array.isArray(v)) return "[" + v.map(stableStringify).join(",") + "]";
    return "{" + Object.keys(v).sort()
      .filter((k) => v[k] !== undefined)
      .map((k) => JSON.stringify(k) + ":" + stableStringify(v[k])).join(",") + "}";
  }

  const recordKey = (store, r) =>
    store === "library" ? r._id
    : store === "meta" || store === "kv" ? r.key
    : store === "history" ? r.date
    : r.id;

  /* The stores the state diff owns. `kv` is deliberately absent: it is
     screen-owned small values (the pairs draft), written through
     kvSet/kvDel, never derived from state — if the diff included it,
     every kv row the database acknowledged at boot would look deleted
     at the first flush (toRecords never emits kv rows). */
  const DIFF_STORES = STORES.filter((name) => name !== "kv");

  /* store → Map(key → fingerprint). `null` values are skipped so a
     missing store in a hand-built fixture behaves like an empty one. */
  function fingerprintMap(records) {
    const out = {};
    DIFF_STORES.forEach((name) => {
      const map = new Map();
      (records[name] || []).forEach((r) => map.set(recordKey(name, r), stableStringify(r)));
      out[name] = map;
    });
    return out;
  }

  const emptyFingerprints = () => fingerprintMap({});

  /* What must change to make the database look like `records`?
     → { puts: {store: [record]}, deletes: {store: [key]}, empty } */
  function diffRecords(records, acked) {
    const base = acked || emptyFingerprints();
    const puts = {}, deletes = {};
    let empty = true;
    DIFF_STORES.forEach((name) => {
      const seen = new Set();
      (records[name] || []).forEach((r) => {
        const key = recordKey(name, r);
        seen.add(key);
        if (base[name].get(key) !== stableStringify(r)) {
          (puts[name] = puts[name] || []).push(r);
          empty = false;
        }
      });
      base[name].forEach((_, key) => {
        if (!seen.has(key)) {
          (deletes[name] = deletes[name] || []).push(key);
          empty = false;
        }
      });
    });
    return { puts, deletes, empty };
  }

  /* ── The engine ───────────────────────────────────────────────── */

  let dbPromise = null;

  const request = (req) => new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  const txDone = (tx) => new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("the database transaction was aborted"));
  });

  /* Open one database by name, creating the schema on first creation.
     An existing database at this version keeps its stores untouched. */
  function openNamed(name) {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") { reject(new Error("IndexedDB is not available")); return; }
      let req;
      try { req = indexedDB.open(name, DB_VERSION); }
      catch (e) { reject(e); return; }
      req.onupgradeneeded = () => {
        const db = req.result;
        STORES.forEach((storeName) => {
          if (db.objectStoreNames.contains(storeName)) return;
          const store = db.createObjectStore(storeName, { keyPath: SCHEMA[storeName].keyPath });
          (SCHEMA[storeName].indexes || []).forEach(([indexName, fields]) => {
            store.createIndex(indexName, fields);
          });
        });
      };
      req.onsuccess = () => {
        const db = req.result;
        // Another tab asked to upgrade or delete: close so we never block it.
        try {
          db.onversionchange = () => { try { db.close(); } catch (e) { /* already closed */ } };
        } catch (e) { /* a handle that refuses handlers still works */ }
        resolve(db);
      };
      req.onerror = () => reject(req.error || new Error("could not open the database"));
      req.onblocked = () => reject(new Error("the database is blocked by another tab"));
    });
  }

  async function readAllStores(dbHandle) {
    const tx = dbHandle.transaction(STORES, "readonly");
    const done = txDone(tx);
    const rowsPromise = Promise.all(STORES.map((storeName) =>
      request(tx.objectStore(storeName).getAll()).then((rows) => [storeName, rows])))
      .then((pairs) => Object.fromEntries(pairs));
    rowsPromise.catch(() => {});   // the transaction's verdict above is the authority
    await done;
    return rowsPromise;
  }

  /* Per-store row counts, plus the settings sentinel loadAll keys on. */
  function storeCounts(records) {
    const counts = {};
    STORES.forEach((storeName) => { counts[storeName] = (records[storeName] || []).length; });
    counts.hasSentinel = (records.meta || []).some((r) => r.key === "settings");
    return counts;
  }

  /* Row counts only (store.count(), no getAll): the cheap emptiness
     probe the migration keys on, in one readonly transaction. */
  async function countStores(dbHandle) {
    const tx = dbHandle.transaction(STORES, "readonly");
    const done = txDone(tx);
    const countsPromise = Promise.all(STORES.map((storeName) =>
      request(tx.objectStore(storeName).count()).then((n) => [storeName, n])))
      .then((pairs) => Object.fromEntries(pairs));
    countsPromise.catch(() => {});   // the transaction's verdict above is the authority
    await done;
    return countsPromise;
  }

  const anyRows = (counts) => STORES.some((storeName) => counts[storeName] > 0);

  /* Two fingerprint maps name the same records? (Sizes equal and every
     key's fingerprint equal, per diff store.) */
  function fingerprintsEqual(a, b) {
    return DIFF_STORES.every((storeName) => {
      const ma = a[storeName], mb = b[storeName];
      if (!ma || !mb || ma.size !== mb.size) return false;
      let same = true;
      ma.forEach((value, key) => { if (mb.get(key) !== value) same = false; });
      return same;
    });
  }

  /* Copy-migration "vocabstudy" → "volish". The contract:
     • probe the target FIRST, counts only: a non-empty target is
       returned as-is and the legacy database is not even opened;
     • copy ONLY into a completely empty target (no meta rows, no
       library rows, nothing in any store), and ONLY when the legacy
       database holds at least one row;
     • write every legacy row in one readwrite transaction across
       all stores, then verify per-store counts AND record
       fingerprints against the legacy snapshot;
     • re-read the legacy database immediately before deleting it,
       and delete only if its fingerprints still match that verified
       snapshot (a legacy still being written by an old-code tab is
       left alone); a blocked delete is ignored — the verified copy
       is already the home of record;
     • any failure throws with the legacy database intact; openDB
       then re-counts the target and keeps it whenever it holds rows. */
  async function migrateLegacyIfNeeded(targetDb) {
    let legacyDb = null;
    try {
      if (anyRows(await countStores(targetDb))) return targetDb;
      // Target is empty: does a legacy database exist? Ask the browser
      // where it can; elsewhere open by name (an empty database created
      // that way has zero rows everywhere and is treated as absent).
      if (indexedDB.databases) {
        let listed = null;
        try { listed = await indexedDB.databases(); } catch (e) { listed = null; }
        if (listed && !listed.some((d) => d && d.name === LEGACY_DB_NAME)) return targetDb;
      }
      legacyDb = await openNamed(LEGACY_DB_NAME);
      const legacyRecords = await readAllStores(legacyDb);
      const legacyCounts = storeCounts(legacyRecords);
      if (!anyRows(legacyCounts)) {
        try { legacyDb.close(); } catch (e) { /* already closed */ }
        return targetDb;
      }
      const legacyFingerprints = fingerprintMap(legacyRecords);
      const tx = targetDb.transaction(STORES, "readwrite");
      const done = txDone(tx);
      STORES.forEach((storeName) => {
        const store = tx.objectStore(storeName);
        (legacyRecords[storeName] || []).forEach((row) => store.put(row));
      });
      await done;
      const targetRecords = await readAllStores(targetDb);
      const verifyCounts = storeCounts(targetRecords);
      if (!STORES.every((storeName) => verifyCounts[storeName] === legacyCounts[storeName]) ||
          !fingerprintsEqual(fingerprintMap(targetRecords), legacyFingerprints)) {
        throw new Error("legacy database migration did not copy every row");
      }
      // The legacy database may have moved while we copied (an old-code
      // tab still writing it): delete it only if it is still exactly
      // the snapshot we verified against.
      const legacyAgain = await readAllStores(legacyDb);
      if (!fingerprintsEqual(fingerprintMap(legacyAgain), legacyFingerprints)) {
        try { legacyDb.close(); } catch (e) { /* already closed */ }
        return targetDb;
      }
      try { legacyDb.close(); } catch (e) { /* already closed */ }
      legacyDb = null;
      // Best effort, deliberately not awaited: a tab holding the legacy
      // database blocks the deletion, and waiting would hang the boot.
      try {
        const del = indexedDB.deleteDatabase(LEGACY_DB_NAME);
        if (del) { del.onsuccess = () => {}; del.onerror = () => {}; del.onblocked = () => {}; }
      } catch (e) { /* best effort */ }
      return targetDb;
    } catch (e) {
      if (legacyDb) { try { legacyDb.close(); } catch (ignore) { /* already closed */ } }
      throw e;
    }
  }

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = (async () => {
      if (typeof indexedDB === "undefined") throw new Error("IndexedDB is not available");
      const targetDb = await openNamed(DB_NAME);
      try {
        return await migrateLegacyIfNeeded(targetDb);
      } catch (e) {
        // Migration failed with the legacy database intact. Keep the
        // target whenever it holds rows (even a verified copy whose
        // delete/verify step failed); run on the legacy database only
        // while the target is still completely empty. A non-empty
        // target is never closed to fall back.
        let targetCounts = null;
        try { targetCounts = await countStores(targetDb); } catch (ignore) { targetCounts = null; }
        if (targetCounts && anyRows(targetCounts)) return targetDb;
        try { targetDb.close(); } catch (ignore) { /* already closed */ }
        return openNamed(LEGACY_DB_NAME);
      }
    })();
    return dbPromise;
  }

  async function withDb(mode, stores, run) {
    const db = await openDB();
    const tx = db.transaction(stores, mode);
    const done = txDone(tx);
    const out = run(tx);
    if (out && out.catch) out.catch(() => {});   // the transaction's verdict is the authority
    await done;
    return out;
  }

  /* One read of every store. `hasData` is the sentinel that separates
     "never opened" from "opened and empty": first boot writes
     meta/settings, and its presence is how the migration bridge
     knows the database is already the home of record. */
  async function loadAll() {
    if (!VS.db.available) return null;
    const records = await withDb("readonly", STORES, (tx) =>
      Promise.all(STORES.map((name) => request(tx.objectStore(name).getAll())
        .then((rows) => [name, rows]))).then((pairs) => Object.fromEntries(pairs)));
    const hasData = (records.meta || []).some((r) => r.key === "settings") || (records.library || []).length > 0;
    return { state: toState(records), records, hasData };
  }

  /* Apply a diff in one transaction, or not at all. */
  async function applyDiff(diff) {
    if (!VS.db.available) return;
    const touched = STORES.filter((name) =>
      (diff.puts[name] && diff.puts[name].length) || (diff.deletes[name] && diff.deletes[name].length));
    if (!touched.length) return;
    await withDb("readwrite", touched, (tx) => {
      touched.forEach((name) => {
        const store = tx.objectStore(name);
        (diff.puts[name] || []).forEach((r) => store.put(r));
        (diff.deletes[name] || []).forEach((key) => store.delete(key));
      });
    });
  }

  /* The generic small-value store (kv), for screens that keep a
     draft outside the learner's state (views/pairs.js). Failures are
     swallowed: a draft is allowed to be lost, the form is not. */
  async function kvGet(key) {
    if (!VS.db.available) return null;
    try {
      const row = await withDb("readonly", ["kv"], (tx) => request(tx.objectStore("kv").get(key)));
      return row ? row.value : null;
    } catch (e) { return null; }
  }
  async function kvSet(key, value) {
    if (!VS.db.available) return;
    try {
      await withDb("readwrite", ["kv"], (tx) => { tx.objectStore("kv").put({ key, value }); });
    } catch (e) { /* a draft may be lost; see above */ }
  }
  async function kvDel(key) {
    if (!VS.db.available) return;
    try {
      await withDb("readwrite", ["kv"], (tx) => { tx.objectStore("kv").delete(key); });
    } catch (e) { /* nothing to clean up */ }
  }
  /* Delete every kv row whose key starts with prefix (per-word drafts
     like "wordEditDraft:<id>" have no single key to delete). Keys are
     collected in one readonly pass, then deleted in one write pass —
     same swallow-errors contract as kvDel. */
  async function kvDelPrefix(prefix) {
    if (!VS.db.available) return;
    if (typeof prefix !== "string" || !prefix) return;
    try {
      const keys = await withDb("readonly", ["kv"], (tx) => request(tx.objectStore("kv").getAllKeys()));
      const hits = (keys || []).filter((k) => typeof k === "string" && k.startsWith(prefix));
      if (!hits.length) return;
      await withDb("readwrite", ["kv"], (tx) => {
        const store = tx.objectStore("kv");
        hits.forEach((k) => store.delete(k));
      });
    } catch (e) { /* nothing to clean up */ }
  }

  /* Probe writability once: some private modes open the database
     happily and refuse the first write. */
  async function probe() {
    await withDb("readwrite", ["kv"], (tx) => { tx.objectStore("kv").put({ key: "__probe__", value: 1 }); });
    await withDb("readwrite", ["kv"], (tx) => { tx.objectStore("kv").delete("__probe__"); });
  }

  VS.db = {
    available: false,
    /* Resolves true when the database is open and writable, false
       when the app will run this session in memory only. */
    ready: (async () => {
      try {
        await openDB();
        await probe();
        VS.db.available = true;
        return true;
      } catch (e) {
        VS.db.available = false;
        return false;
      }
    })(),
    loadAll, applyDiff, kvGet, kvSet, kvDel, kvDelPrefix,
    toRecords, toState, fingerprintMap, emptyFingerprints, diffRecords,
    META_KEYS, STORES, DIFF_STORES, DB_NAME, LEGACY_DB_NAME,
  };

  /* ── The legacy blob bridge ─────────────────────────────────────
     The pre-IndexedDB app kept everything under this key. On the
     first database boot it is written to IndexedDB by store.js and
     removed only after that write commits; on later boots a
     surviving blob (written by an old-code client) is merged by
     store.js and removed only after the merge is persisted. With
     the theme and motto mirrors below these are the only web-storage
     touches in the shipped app; check.py permits them nowhere else. */
  const LEGACY_KEY = "vocabstudy";
  VS.db.readLegacy = () => {
    try { return localStorage.getItem(LEGACY_KEY); } catch (e) { return null; }
  };
  VS.db.purgeLegacy = () => {
    try { localStorage.removeItem(LEGACY_KEY); } catch (e) { /* retry next boot */ }
  };
  /* The theme mirror: two small keys the <head> paint script reads
     before IndexedDB can answer, so a night page never flashes white.
     Not app data — a first-paint hint only, rewritten on every
     applySettings(); the setting itself stays in IndexedDB. */
  VS.db.mirrorTheme = (theme, accent) => {
    try { localStorage.setItem("volish-theme", theme); } catch (e) { /* private mode */ }
    try { localStorage.setItem("volish-accent", accent); } catch (e) { /* private mode */ }
  };
  /* The motto mirror: the index the splash inline script (page.html)
     chose for this open, written by app.js at boot so the next open
     picks a different line. A hint only, like the theme mirror. */
  VS.db.mirrorMotto = (idx) => {
    try { localStorage.setItem("volish-motto", String(idx)); } catch (e) { /* private mode */ }
  };
})();
