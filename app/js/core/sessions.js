/* core/sessions.js — never lose your place: sessions, browse state, drafts.
   ------------------------------------------------------------------
   Why: a learner who refreshes mid-round, navigates away and back, or
   closes and reopens the app should land on the same word, round, half-
   typed form and scroll place. Graded answers already survive
   (VS.store.grade); everything around them is held here, in the kv
   store through VS.db (core/db.js) — never exported in backups. load()
   preloads practiceSessions, browseState and lastRoute once, awaited
   in app.js before the first go(), so views read synchronously in
   start() and no first render shows the wrong card. Records hold ids
   and scalars only, never whole word objects: a copied word goes
   stale, bloats every write, and rebuilds cards from a snapshot
   instead of VS.byId — views rebuild words from ids. This helper
   checks only the envelope ({ v: 1, at, ttl? }); each view validates
   deeply (ids exist, index sane) before restoring. Writes debounce
   (150 ms; drafts 300 ms), chain single-flight so an older map can
   never overwrite a newer one, and flush on pagehide. VS.draft.load
   deletes a draft its envelope or validator rejects; input handlers
   call VS.draft.touch(key) so a late draft never overwrites typing. */
(function () {
  "use strict";
  const ACTIVITY_KEY = "practiceSessions", BROWSE_KEY = "browseState", LAST_KEY = "lastRoute";
  const ACTIVITY_VIEWS = ["cards", "quiz", "spell", "match", "speak", "write"];
  const LAST_URL_VIEWS = ["library", "wallet", "progress", "articles", "votube"];
  /* Routes that must never be recorded as "where to reopen": share
     payloads live in their hashes, and start/reset/backup (the old
     data/transfer doors), more, settings, the word page and lookup
     are one-way doors a cold launch must never restore into. */
  const NO_ROUTE_VIEWS = ["share", "shared", "image", "start", "reset", "data", "transfer", "backup", "more", "settings", "word", "lookup"];
  const DAY = 864e5;
  /* Every kv key a form draft can own (exact keys and prefixes alike):
     purgeAll() removes them all, so Start over leaves no draft behind. */
  const DRAFT_PREFIXES = ["pairDraft", "importAiDraft", "importTextDraft", "importTypeDraft",
                          "wordEditDraft:", "wordAiDraft:", "shareSendDraft", "sharedReceiveDraft", "printOpts", "quickCapture"];
  const isPlain = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const clone = (v) => {
    if (v === undefined) return undefined;
    try { return JSON.parse(JSON.stringify(v)); } catch (e) { return v; }
  };
  const finiteAt = (rec) => typeof rec.at === "number" && isFinite(rec.at);
  /* kv access, swallowed like core/db.js's own helpers: a session or
     draft may be lost; the screen must not be. */
  async function kvGetSafe(key) {
    try { if (VS.db && typeof VS.db.kvGet === "function") return await VS.db.kvGet(key); } catch (e) { /* null */ }
    return null;
  }
  function kvSetSafe(key, value) {
    try { if (VS.db && typeof VS.db.kvSet === "function") return Promise.resolve(VS.db.kvSet(key, value)).catch(() => {}); } catch (e) { /* lost */ }
    return Promise.resolve();
  }
  function kvDelSafe(key) {
    try { if (VS.db && typeof VS.db.kvDel === "function") return Promise.resolve(VS.db.kvDel(key)).catch(() => {}); } catch (e) { /* gone */ }
    return Promise.resolve();
  }
  function kvDelPrefixSafe(prefix) {
    try { if (VS.db && typeof VS.db.kvDelPrefix === "function") return Promise.resolve(VS.db.kvDelPrefix(prefix)).catch(() => {}); } catch (e) { /* fallback */ }
    return prefix.endsWith(":") ? Promise.resolve() : kvDelSafe(prefix);
  }
  /* Boot-only guard: a preload read that never answers must not hang
     the boot (VS.draft.load deliberately has no such race). */
  function withTimeout(p, ms, fallback) {
    return new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => { if (!settled) { settled = true; resolve(fallback); } }, ms);
      Promise.resolve(p).then(
        (v) => { if (!settled) { settled = true; clearTimeout(timer); resolve(v); } },
        () => { if (!settled) { settled = true; clearTimeout(timer); resolve(fallback); } });
    });
  }
  /* In-memory maps + the single-flight write chain: writes run one at
     a time in order, snapshot taken when a write executes (latest map). */
  let loaded = false;
  /* Purge generation (T11): activity views stamp each live session
     object with _gen = generation() at creation (fresh deal or kv
     restore) and refuse to live-resume one stamped before the last
     purge. The kv snapshot a purge deletes cannot resurrect, but the
     live object in a view closure survives a purge within the page
     (Settings "Reset progress" does not reload) — without this it
     would resume and re-grade into the reset progress. Monotonic per
     page load; a reload resets it to 0, which is safe because live
     sessions do not survive a reload anyway. _gen is never persisted
     (views' record builders list fields explicitly, like _sig/_at). */
  let sessionGeneration = 0;
  let activityMap = {}, browseObj = { scroll: {}, lastUrl: {} }, lastRouteObj = null;
  let writeChain = Promise.resolve();
  const storeTimers = {}, storeDirty = {};
  const STORE_GETTERS = { [ACTIVITY_KEY]: () => activityMap, [BROWSE_KEY]: () => browseObj, [LAST_KEY]: () => lastRouteObj };
  function chainWrite(fn) {
    const run = writeChain.then(fn, fn);
    writeChain = run.then(() => undefined, () => undefined);
    return writeChain;
  }
  function cancelStore(key) {
    if (storeTimers[key]) { clearTimeout(storeTimers[key]); storeTimers[key] = null; }
    storeDirty[key] = false;
  }
  function scheduleStore(key, delay) {
    storeDirty[key] = true;
    if (storeTimers[key]) clearTimeout(storeTimers[key]);
    storeTimers[key] = setTimeout(() => { storeTimers[key] = null; flushStore(key); }, delay);
  }
  function flushStore(key) {
    if (storeTimers[key]) { clearTimeout(storeTimers[key]); storeTimers[key] = null; }
    if (!storeDirty[key] || !STORE_GETTERS[key]) return Promise.resolve();
    storeDirty[key] = false;
    const get = STORE_GETTERS[key];
    return chainWrite(() => kvSetSafe(key, clone(get())));
  }
  /* Envelope sanity only: v known, at real and not in the future, own
     ttl (ms) not passed. Deep checks are each view's job; reads here
     never delete, and never hand back the stored object itself. */
  const saneRecord = (rec) => isPlain(rec) && rec.v === 1 && finiteAt(rec) && rec.at <= Date.now() &&
    !(typeof rec.ttl === "number" && isFinite(rec.ttl) && Date.now() - rec.at > rec.ttl);
  const saneLast = (rec) => isPlain(rec) && typeof rec.hash === "string" && rec.hash.charAt(0) === "#" &&
    finiteAt(rec) && (rec.v === undefined || rec.v === 1);
  function qParam(query, name) {
    try { const v = new URLSearchParams(String(query || "").replace(/^\?/, "")).get(name); return v === null ? "" : v; }
    catch (e) { return ""; }
  }
  function paramValue(params, name) {
    if (params && params[name] !== undefined && params[name] !== null) return String(params[name]);
    return qParam(params && params.query, name);
  }
  function canonicalPick(query) {
    try { if (VS.filters) return VS.filters.query(VS.filters.parse(query || "")); } catch (e) { /* raw */ }
    return String(query || "");
  }
  function sigActivity(view, params) {
    const p = isPlain(params) ? params : {};
    if (view === "recall") return "recall|" + (p.scope || "") + "|";
    if (!ACTIVITY_VIEWS.includes(view)) return null;
    const scope = p.scope || "";
    let canonical = "";
    if (scope === "word") canonical = "id=" + (qParam(p.query, "id") || (p.id != null ? String(p.id) : ""));
    else if (scope === "pick") canonical = canonicalPick(p.query || "");
    return view + "|" + scope + "|" + canonical;
  }
  function sigBrowse(view, params) {
    const p = isPlain(params) ? params : {};
    if (view === "library") return "library|" + canonicalPick(p.query || "");
    if (view === "wallet") return "wallet|" + (paramValue(p, "folder") || "all") + "|" + paramValue(p, "q");
    if (view === "articles") return "articles|" + (paramValue(p, "cat") || "all");
    if (view === "article") return "article|" + (p.id != null ? String(p.id) : paramValue(p, "id"));
    if (view === "votube") return "votube|" + (paramValue(p, "list") || "all");
    if (view === "votubeChannel") return "votubeChannel|" + (p.id != null ? String(p.id) : paramValue(p, "id"));
    if (view === "votubeChannels") return "votubeChannels|";
    if (view === "progress") return "progress|" + paramValue(p, "start");
    if (view === "pairs" && p.mode === "list") return "pairs|";
    return null;
  }
  /* Boot preload: parallel reads (each raced at 2000 ms so a wedged
     database cannot hang the boot), corrupt shapes become empty maps. */
  async function load() {
    try {
      [ACTIVITY_KEY, BROWSE_KEY, LAST_KEY].forEach(cancelStore);
      const [act, browse, last] = await Promise.all([
        withTimeout(kvGetSafe(ACTIVITY_KEY), 2000, null),
        withTimeout(kvGetSafe(BROWSE_KEY), 2000, null),
        withTimeout(kvGetSafe(LAST_KEY), 2000, null),
      ]);
      activityMap = isPlain(act) ? clone(act) : {};
      browseObj = { scroll: {}, lastUrl: {} };
      if (isPlain(browse)) {
        browseObj = clone(browse);
        if (!isPlain(browseObj.scroll)) browseObj.scroll = {};
        if (!isPlain(browseObj.lastUrl)) browseObj.lastUrl = {};
      }
      lastRouteObj = saneLast(last) ? clone(last) : null;
    } catch (e) { activityMap = {}; browseObj = { scroll: {}, lastUrl: {} }; lastRouteObj = null; }
    loaded = true;
  }
  /* Activity snapshots. Records are cloned in and out: the caller's
     object and the stored map must never alias each other. */
  function getActivity(sig) {
    if (typeof sig !== "string" || !sig) return null;
    const rec = activityMap[sig];
    return saneRecord(rec) ? clone(rec) : null;
  }
  const hasActivity = (sig) => !!getActivity(sig);
  function setActivity(sig, rec, opts) {
    if (typeof sig !== "string" || !sig || !isPlain(rec)) return Promise.resolve();
    rec.v = 1; rec.at = Date.now(); activityMap[sig] = clone(rec);
    if (opts && opts.now) { storeDirty[ACTIVITY_KEY] = true; return flushStore(ACTIVITY_KEY); }
    scheduleStore(ACTIVITY_KEY, 150);
    return Promise.resolve();
  }
  function delActivity(sig) {
    if (typeof sig !== "string" || !sig) return Promise.resolve();
    delete activityMap[sig];
    storeDirty[ACTIVITY_KEY] = true;
    return flushStore(ACTIVITY_KEY);   // a delete flushes now, not after a debounce
  }
  /* Browse state: scroll places and last canonical URLs per view. */
  function ensureBrowse() {
    if (!isPlain(browseObj.scroll)) browseObj.scroll = {};
    if (!isPlain(browseObj.lastUrl)) browseObj.lastUrl = {};
  }
  function getBrowse(sig) {
    if (typeof sig !== "string" || !sig) return null;
    ensureBrowse();
    const rec = browseObj.scroll[sig];
    return saneRecord(rec) ? clone(rec) : null;
  }
  function setBrowse(sig, rec, opts) {
    if (typeof sig !== "string" || !sig || !isPlain(rec)) return Promise.resolve();
    ensureBrowse();
    rec.v = 1; rec.at = Date.now(); browseObj.scroll[sig] = clone(rec);
    if (opts && opts.now) { storeDirty[BROWSE_KEY] = true; return flushStore(BROWSE_KEY); }
    scheduleStore(BROWSE_KEY, 150);
    return Promise.resolve();
  }
  /* Merge a scroll place into any record already there (a list limit,
     say), stamping y/anchor/dy/at plus a 30-day ttl (decision 6's browse
     cap — saneRecord refuses a record past its own ttl, so a place nobody
     returns to expires instead of living in kv forever; records saved
     before the ttl stamp simply never expire until their next save). The
     anchor is opaque here — the saving view's own { sel, key, dy }
     convention, handed back to that view's finder by scrollRestore. */
  function scrollSave(sig, rec) {
    if (typeof sig !== "string" || !sig || !isPlain(rec)) return Promise.resolve();
    ensureBrowse();
    const existing = isPlain(browseObj.scroll[sig]) ? browseObj.scroll[sig] : {};
    browseObj.scroll[sig] = clone(Object.assign({}, existing, rec, { v: 1, at: Date.now(), ttl: 30 * DAY }));
    scheduleStore(BROWSE_KEY, 150);
    return Promise.resolve();
  }
  const raf = (cb) => (typeof requestAnimationFrame === "function" ? requestAnimationFrame(cb) : setTimeout(cb, 0));
  const clampTop = (y) => {
    let max = 0;
    try { max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight); } catch (e) { /* 0 */ }
    return Math.min(Math.max(y, 0), max);
  };
  /* Anchor first (pixels drift as fonts settle: apply now and again
     after document.fonts.ready), clamped pixels as fallback. */
  function scrollRestore(sig, finder) {
    try {
      const rec = getBrowse(sig);
      if (!rec || typeof window === "undefined" || typeof document === "undefined") return Promise.resolve();
      const apply = () => {
        try {
          let target = null, el = null;
          if (rec.anchor && typeof finder === "function") { try { el = finder(rec.anchor); } catch (e) { el = null; } }
          if (el && typeof el.getBoundingClientRect === "function") {
            const dy = isPlain(rec.anchor) && typeof rec.anchor.dy === "number" ? rec.anchor.dy
              : typeof rec.dy === "number" ? rec.dy : 0;
            target = el.getBoundingClientRect().top + window.scrollY + dy;
          } else if (typeof rec.y === "number") target = rec.y;
          if (target !== null && isFinite(target)) window.scrollTo({ top: clampTop(target) });
        } catch (e) { /* a missed restore leaves the page at the top */ }
      };
      return new Promise((resolve) => {
        raf(() => {
          apply();
          let fonts = null; try { fonts = document.fonts && document.fonts.ready; } catch (e) { fonts = null; }
          /* fonts.ready raced against 1500ms: a font load that never
             settles must not leave the restore (and every view's
             capture-busy guard waiting on it) pending forever. The
             second apply still runs exactly once, on whichever settles
             first. */
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            raf(() => { apply(); resolve(); });
          };
          const timer = setTimeout(finish, 1500);
          Promise.resolve(fonts).then(finish, finish);
        });
      });
    } catch (e) { return Promise.resolve(); }
  }
  /* Trailing-edge throttle for scroll capture. A leading-edge-only
     throttle drops the final position when scrolling stops inside the
     window — the refresh-scroll jump, where a reload restores a stale
     place instead of the top the learner actually stopped at. Leading
     calls run at once; calls inside the window schedule exactly one
     trailing call at window expiry, and fn reads live state when it
     fires, so the last position (top included) is always captured.
     cancel() drops a pending trailing call — a view on its way out must
     never save the next view's scroll under its own signature — flush()
     runs it now (pagehide, below), reset() also forgets the window so a
     fresh mount captures leading again. */
  function trailingCapture(fn, wait) {
    if (typeof fn !== "function") return { call: () => {}, cancel: () => {}, flush: () => {}, reset: () => {}, pending: () => false };
    const waitMs = typeof wait === "number" && isFinite(wait) && wait > 0 ? wait : 200;
    let timer = null, lastCall = 0;
    const fire = () => { timer = null; lastCall = Date.now(); fn(); };
    const call = () => {
      if (timer) return;
      const now = Date.now();
      if (now - lastCall >= waitMs) { lastCall = now; fn(); return; }
      timer = setTimeout(fire, waitMs - (now - lastCall));
    };
    const cancel = () => { if (timer) { clearTimeout(timer); timer = null; } };
    const flush = () => { if (timer) { clearTimeout(timer); fire(); } };
    const reset = () => { cancel(); lastCall = 0; };
    return { call, cancel, flush, reset, pending: () => !!timer };
  }
  /* Pagehide capturers: run synchronously BEFORE flushPending, so a
     trailing capture still pending when the page goes away lands in the
     in-memory map the flush then persists. Views register their
     throttle's flush once; the single pagehide listener below owns the
     ordering (per-view pagehide handlers would run after the flush). */
  const captureHooks = [];
  function registerScrollCapture(fn) { if (typeof fn === "function") captureHooks.push(fn); }
  function lastUrl(view) {
    if (!LAST_URL_VIEWS.includes(view)) return null;
    ensureBrowse();
    let v = browseObj.lastUrl[view];
    if (typeof v !== "string" || !v) return null;
    // Library moved from #/ to #/library: a stored old address (or a
    // #/words bookmark) must reopen the list, not the new Home.
    if (view === "library" && /^#\/(?:words(?:[/?]|$)|(?:\?|$))/.test(v)) {
      v = "#/library" + (v.startsWith("#/?" ) ? v.slice(2) : v.replace(/^#\/words\/?/, ""));
    }
    return v;
  }
  /* The route record: lastRoute always (except the NO_ROUTE_VIEWS —
     share payloads and one-way doors are never persisted as a place
     to reopen), lastUrl for the tab views. */
  function noteRoute(hash, view) {
    try {
      if (typeof hash !== "string" || hash.charAt(0) !== "#") return;
      const v = typeof view === "string" ? view : "";
      if (NO_ROUTE_VIEWS.includes(v)) return;
      // #/word (the word page) never records; #/word/cards… is an
      // activity over one word and still records, so "word" here is
      // matched bare, not followed by a mode.
      if (/^#\/(shared?|image|start|reset|data|transfer|backup|more|settings|lookup)(\?|\/|$)|^#\/word\/?(\?|$)/.test(hash)) return;
      lastRouteObj = { hash, view: v, at: Date.now() };
      scheduleStore(LAST_KEY, 150);
      if (LAST_URL_VIEWS.includes(v)) {
        ensureBrowse();
        browseObj.lastUrl[v] = hash;
        scheduleStore(BROWSE_KEY, 150);
      }
    } catch (e) { /* recording a route must never break navigation */ }
  }
  const lastRouteHash = () => (saneLast(lastRouteObj) ? lastRouteObj.hash : null);
  /* Freshness: daily = same calendar day, week/browse = age caps,
     a future stamp is a lying clock, never fresh. */
  function dateKeyOf(ts) {
    const d = new Date(ts);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function freshEnough(rec, kind) {
    if (!isPlain(rec) || !finiteAt(rec)) return false;
    const now = Date.now();
    if (rec.at > now) return false;
    if (kind === "daily") {
      try {
        const rk = typeof VS.dateKey === "function" ? VS.dateKey(new Date(rec.at)) : dateKeyOf(rec.at);
        const today = typeof VS.todayKey === "function" ? VS.todayKey() : dateKeyOf(now);
        return rk === today;
      } catch (e) { return false; }
    }
    if (kind === "week") return now - rec.at <= 7 * DAY;
    if (kind === "browse") return now - rec.at <= 30 * DAY;
    return false;
  }
  /* Purge (decision 16): sessions only, or everything session-shaped
     including every draft key. Pending writes are cancelled, not
     flushed — a purge a debounce resurrects is no purge. Both purges
     return a promise resolving when every chained delete has landed,
     so a caller about to reload can await it (F3). Screens that keep
     draft state outside VS.draft (views/pairs.js) register onPurge
     hooks, run synchronously first in purgeAll, before any cancel
     or delete, so their live caches cannot rewrite what was purged. */
  let draftPending = {}, draftTimers = {}, draftTouched = {};
  const purgeHooks = [];
  function onPurge(fn) { if (typeof fn === "function") purgeHooks.push(fn); }
  function purgeSessionsOnly() {
    sessionGeneration++;   // pre-purge live sessions must not live-resume (see above)
    cancelStore(ACTIVITY_KEY);
    activityMap = {};
    return chainWrite(() => kvDelSafe(ACTIVITY_KEY));
  }
  function purgeAll() {
    purgeHooks.forEach((fn) => { try { fn(); } catch (e) { /* a hook must not break the purge */ } });
    purgeSessionsOnly();   // cancels practiceSessions writes, chains its delete first
    [BROWSE_KEY, LAST_KEY].forEach(cancelStore);
    browseObj = { scroll: {}, lastUrl: {} };
    lastRouteObj = null;
    Object.keys(draftTimers).forEach((k) => { if (draftTimers[k]) clearTimeout(draftTimers[k]); });
    draftTimers = {}; draftPending = {}; draftTouched = {};
    // Chained after purgeSessionsOnly's delete: awaiting this promise
    // means every delete above has completed.
    return chainWrite(async () => {
      await kvDelSafe(BROWSE_KEY);
      await kvDelSafe(LAST_KEY);
      for (const prefix of DRAFT_PREFIXES) await kvDelPrefixSafe(prefix);
    });
  }
  /* Form drafts: the pairs pattern, generalised. */
  function flushDraft(key) {
    if (draftTimers[key]) { clearTimeout(draftTimers[key]); draftTimers[key] = null; }
    if (!Object.prototype.hasOwnProperty.call(draftPending, key)) return Promise.resolve();
    const env = { v: 1, at: Date.now(), data: clone(draftPending[key]) };
    delete draftPending[key];
    return chainWrite(() => kvSetSafe(key, env));
  }
  function flushDrafts(key) {
    if (typeof key === "string" && key) return flushDraft(key);
    return Promise.all(Object.keys(draftPending).map((k) => flushDraft(k)));
  }
  function draftSet(key, data) {
    if (typeof key !== "string" || !key) return;
    draftPending[key] = clone(data);
    if (draftTimers[key]) clearTimeout(draftTimers[key]);
    draftTimers[key] = setTimeout(() => { draftTimers[key] = null; flushDraft(key); }, 300);
  }
  function draftDel(key) {
    if (typeof key !== "string" || !key) return Promise.resolve();
    if (draftTimers[key]) { clearTimeout(draftTimers[key]); draftTimers[key] = null; }
    delete draftPending[key];
    delete draftTouched[key];
    return chainWrite(() => kvDelSafe(key));
  }
  /* The touched epoch starts when load begins (synchronously, before
     the first await): typing after that wins over the late draft —
     load then resolves null but leaves the stored draft alone (the
     caller's next set() overwrites it; deleting it would only race
     that set). Drafts expire after 7 days, future stamps included.
     validate(data, at) may sanitize or reject with false/null. */
  async function draftLoad(key, validate) {
    if (typeof key === "string") delete draftTouched[key];
    const invalid = async () => { try { await chainWrite(() => kvDelSafe(key)); } catch (e) { /* gone */ } return null; };
    try {
      const env = await kvGetSafe(key);
      if (draftTouched[key]) return null;
      if (!isPlain(env) || env.v !== 1 || !finiteAt(env) || !("data" in env)) return invalid();
      const nowAt = Date.now();
      if (env.at > nowAt || nowAt - env.at > 6048e5) return invalid();
      let data = env.data;
      if (typeof validate === "function") {
        try { data = validate(data, env.at); } catch (e) { return invalid(); }
      }
      if (data === false || data === null || data === undefined) return invalid();
      return data;
    } catch (e) { return null; }
  }
  /* Peek: read + validate a draft without the touched gate, so a caller
     can populate its cache from storage even when a load() meant for
     applying to the screen was discarded by typing. Invalid data is
     deleted, exactly as load does. Multi-slot drafts (the With-AI
     wizard) merge their pre-landing saves over what peek returns. */
  async function draftPeek(key, validate) {
    const invalid = async () => { try { await chainWrite(() => kvDelSafe(key)); } catch (e) { /* gone */ } return null; };
    try {
      const env = await kvGetSafe(key);
      if (!isPlain(env) || env.v !== 1 || !finiteAt(env) || !("data" in env)) return invalid();
      const nowAt = Date.now();
      if (env.at > nowAt || nowAt - env.at > 6048e5) return invalid();
      let data = env.data;
      if (typeof validate === "function") {
        try { data = validate(data, env.at); } catch (e) { return invalid(); }
      }
      if (data === false || data === null || data === undefined) return invalid();
      return data;
    } catch (e) { return null; }
  }
  /* Flush everything pending on the way out. */
  function flushPending() {
    try { flushDrafts(); } catch (e) { /* best effort */ }
    [ACTIVITY_KEY, BROWSE_KEY, LAST_KEY].forEach((k) => { try { flushStore(k); } catch (e) { /* best effort */ } });
  }
  /* Captures first, then the flush: a trailing scroll capture pending at
     pagehide saves synchronously into the map flushPending persists. */
  function flushOnLeave() {
    captureHooks.forEach((fn) => { try { fn(); } catch (e) { /* best effort */ } });
    flushPending();
  }
  if (typeof window !== "undefined" && window && typeof window.addEventListener === "function") window.addEventListener("pagehide", flushOnLeave);
  if (typeof document !== "undefined" && document && typeof document.addEventListener === "function") {
    document.addEventListener("visibilitychange", () => { try { if (document.visibilityState === "hidden") flushOnLeave(); } catch (e) { /* best effort */ } });
  }
  VS.sessions = {
    DRAFT_PREFIXES,
    load, sigActivity, sigBrowse,
    hasActivity, getActivity, setActivity, delActivity,
    getBrowse, setBrowse,
    lastUrl, noteRoute, lastRouteHash,
    scrollSave, scrollRestore, trailingCapture, registerScrollCapture,
    freshEnough, purgeSessionsOnly, purgeAll, onPurge,
    generation: () => sessionGeneration,
  };
  VS.draft = {
    load: draftLoad, peek: draftPeek, set: draftSet, flush: flushDrafts, del: draftDel,
    touch: (key) => { if (typeof key === "string" && key) draftTouched[key] = true; },
    wasTouched: (key) => !!draftTouched[key],
    resetTouch: (key) => { delete draftTouched[key]; },
  };
})();
