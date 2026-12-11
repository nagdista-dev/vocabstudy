#!/usr/bin/env node
/* tools/tests/test_boot.js — VS.store boot hardening (core/store.js).
   ------------------------------------------------------------------
   store.js boots exactly once per page load, so each scenario runs in
   its own child process (this file re-execs itself with a scenario
   argument; run with no argument to run them all):

     node tools/tests/test_boot.js          all scenarios
     node tools/tests/test_boot.js a        one scenario

   The database is stubbed (available:true, loadAll fixture, applyDiff
   spy) with the real core/db.js record mapping, so the flush diff the
   guard reasons about is the real one. Scenarios:
     a  a throwing wallet normalizer at boot blocks persistence and
        never deletes the database or the legacy blob
     b  a normal load, then an accidental empty state is refused by
        the flush guard until explicitly allowed
     c  startOver still clears the whole library (the flag path)
     d  a surviving legacy blob merges into a database-backed state,
        and the merged write lands before the blob is purged (event
        ordering, no manual flush)
     e  the boot poll: normalizers arriving ~75ms late still load the
        database (fails if the poll is removed)
     f  an identical import spends its destructive permission at once:
        a later accidental empty state is still refused
     g  a failed first write keeps Start over's permission: the retry
        flush succeeds with no manual re-arm
     h  the splash gate (VS.splashWait): pure timing — release on time,
        skip fast or after the fact, and cancel that no skip can undo

       node tools/tests/test_boot.js        (no dependencies)
   ------------------------------------------------------------------ */
"use strict";
const path = require("path");

const scenario = process.argv[2];
if (!scenario) {
  const { spawnSync } = require("child_process");
  const scenarios = ["a", "b", "c", "d", "e", "f", "g", "h"];
  let failed = 0;
  for (const name of scenarios) {
    const run = spawnSync(process.execPath, [__filename, name], { encoding: "utf8" });
    if (run.stdout) process.stdout.write(run.stdout);
    if (run.stderr) process.stderr.write(run.stderr);
    if (run.status) failed++;
  }
  console.log(failed ? `test_boot FAILED (${failed} scenario(s))` : `test_boot OK (${scenarios.length} scenarios)`);
  process.exit(failed ? 1 : 0);
}

/* Minimal browser globals for core/vs.js at load time (as test_store.js). */
global.window = { addEventListener() {} };
global.document = {
  addEventListener() {},
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, remove() {} }),
  body: { classList: { add() {}, remove() {}, toggle() {} }, appendChild() {} },
  head: { appendChild() {} },
  activeElement: null,
};
require(path.join(__dirname, "..", "..", "app", "js", "core", "vs.js"));
global.VS = global.window.VS;
require(path.join(__dirname, "..", "..", "app", "js", "core", "word-forms.js"));
require(path.join(__dirname, "..", "..", "app", "js", "core", "frequency.js"));
const VS = global.window.VS;

/* Real record mapping from core/db.js (pure functions; its own ready
   promise settles false here with no IndexedDB and is overridden). */
require(path.join(__dirname, "..", "..", "app", "js", "core", "db.js"));
const db = VS.db;

let failed = 0, cases = 0;
const fail = (m) => { failed++; console.log("  FAIL  " + m); };
const ok = (name, cond) => { cases++; if (!cond) fail(name); };
const eq = (name, got, want) => {
  cases++;
  if (JSON.stringify(got) !== JSON.stringify(want)) fail(name + ": got " + JSON.stringify(got) + ", expected " + JSON.stringify(want));
};

/* A database fixture: records/state built by the real mapping. */
function fixture(words, progress, settings) {
  const state = {
    settings: Object.assign({ sound: true, theme: "light", themeChosen: true }, settings || {}),
    streak: { last: "2026-12-08", count: 3 },
    library: words,
    words: progress || {},
    notes: {},
    wallet: [],
    walletFolders: [{ id: "general", name: "General" }, { id: "shared", name: "Shared" }],
    pairs: [],
    history: { "2026-12-08": [10, 8, 300, 1, 0] },
    done: {}, best: {}, readArticles: {}, savedArticles: {},
  };
  const records = db.toRecords(state);
  return { state: db.toState(records), records };
}

const applied = [];       // every diff handed to applyDiff, in order
const events = [];        // apply/purge in lifecycle order (scenario d)
let purgeCalls = 0;
/* db.js's own ready promise settles (false, no IndexedDB here) on a
   microtask and would clobber available=true if stubbed synchronously,
   so wait for it to settle before overriding the surface. */
const realReady = db.ready;
async function stubDb(loaded, legacyBlob) {
  await realReady.catch(() => {});
  db.available = true;
  db.ready = Promise.resolve(true);
  db.loadAll = async () => loaded;
  db.readLegacy = () => legacyBlob;
  db.purgeLegacy = () => { purgeCalls++; events.push({ type: "purge" }); };
  db.applyDiff = async (diff) => {
    const copy = JSON.parse(JSON.stringify(diff));
    applied.push(copy);
    events.push({ type: "apply", diff: copy });
  };
}
const appliedDeletes = (store) =>
  applied.flatMap((d) => (d.deletes && d.deletes[store]) || []).sort();
const tick = () => new Promise((r) => setTimeout(r, 10));

function loadStore(split) {
  require(path.join(__dirname, "..", "..", "app", "js", "core", "store.js"));
  if (split === "throwing") {
    /* Present-but-throwing, installed in the same tick the boot poll
       starts, so the poll passes at once and normalizeSaved fails. */
    VS.store._normalizeWallet = () => { throw new Error("wallet boom"); };
    VS.store._normalizePairs = (st) => st;
    VS.store._normalizeVotube = (st) => st;
    return;
  }
  require(path.join(__dirname, "..", "..", "app", "js", "core", "store-wallet.js"));
  require(path.join(__dirname, "..", "..", "app", "js", "core", "store-pairs.js"));
  require(path.join(__dirname, "..", "..", "app", "js", "core", "store-articles.js"));
  require(path.join(__dirname, "..", "..", "app", "js", "core", "store-votube.js"));
  require(path.join(__dirname, "..", "..", "app", "js", "core", "store-library.js"));
}

(async () => {
  if (scenario === "a") {
    const loaded = fixture(
      [{ word: "achieve", arabic: "يحقق", added: "2026-12-01" }, { word: "borrow", arabic: "يستعير", added: "2026-12-02" }],
      { achieve: [2, "2026-12-11", 3, 1] }, {});
    loaded.hasData = true;
    const legacy = JSON.stringify({
      library: [{ word: "legacyword", arabic: "كلمة قديمة", added: "2026-11-01" }],
      words: { legacyword: [1, "2026-12-10", 1, 0] },
      settings: { level: "B2", dialect: "eg" },
    });
    await stubDb(loaded, legacy);
    loadStore("throwing");
    await VS.store.ready;
    eq("a: flush reports the blocked session", await VS.store.flush(), true);
    eq("a: database was available (memory is the blocked path)", db.available, true);
    eq("a: storageMode is memory (blocked)", VS.store.storageMode(), "memory");
    eq("a: purgeLegacy never called", purgeCalls, 0);
    eq("a: applyDiff never asked to delete", appliedDeletes("library"), []);
    eq("a: applyDiff never called at all", applied.length, 0);
    eq("a: session state stayed default-empty", VS.store._state().library, []);
  } else if (scenario === "b") {
    const loaded = fixture(
      [{ word: "achieve", arabic: "يحقق", added: "2026-12-01" }, { word: "borrow", arabic: "يستعير", added: "2026-12-02" }],
      { achieve: [2, "2026-12-11", 3, 1], borrow: [1, "2026-12-10", 1, 0] },
      { level: "B1", dialect: "eg" });
    loaded.hasData = true;
    await stubDb(loaded, null);
    loadStore("real");
    let persistErrors = 0;
    VS.store.onPersistError(() => { persistErrors++; });
    await VS.store.ready;
    await VS.store.flush();
    eq("b: storageMode is db", VS.store.storageMode(), "db");
    eq("b: library loaded from the database", VS.store.library().map((w) => w.word), ["achieve", "borrow"]);
    applied.length = 0;
    /* The accident: an empty state overwriting a real library. */
    VS.store._setState(JSON.parse(JSON.stringify(VS.store._DEFAULTS)));
    VS.store._save();
    eq("b: empty-state flush is refused", await VS.store.flush(), false);
    eq("b: no library deletes were applied", appliedDeletes("library"), []);
    ok("b: the refusal was reported", persistErrors > 0);
    VS.store._allowDestructiveFlush();
    VS.store._save();   // permission tags the NEXT scheduled flush; flush() alone does not advance the sequence
    eq("b: allowed flush succeeds", await VS.store.flush(), true);
    eq("b: deletes applied once allowed", appliedDeletes("library"), ["achieve", "borrow"]);
  } else if (scenario === "c") {
    const loaded = fixture(
      [{ word: "achieve", arabic: "يحقق", added: "2026-12-01" }, { word: "borrow", arabic: "يستعير", added: "2026-12-02" }],
      { achieve: [2, "2026-12-11", 3, 1] }, {});
    loaded.hasData = true;
    await stubDb(loaded, null);
    loadStore("real");
    await VS.store.ready;
    await VS.store.flush();
    applied.length = 0;
    VS.store.startOver();
    eq("c: startOver flush succeeds", await VS.store.flush(), true);
    eq("c: startOver deleted the whole library", appliedDeletes("library"), ["achieve", "borrow"]);
    eq("c: library is empty after startOver", VS.store.library(), []);
  } else if (scenario === "d") {
    const loaded = fixture(
      [{ word: "achieve", arabic: "يحقق", added: "2026-12-01" }],
      { achieve: [2, "2026-12-11", 3, 1] }, {});
    loaded.hasData = true;
    const legacy = JSON.stringify({
      library: [{ word: "borrow", arabic: "يستعير", added: "2026-12-02" }],
      words: { borrow: [2, "2026-12-12", 3, 1] },
      notes: {}, history: {}, done: {}, streak: { last: "2026-12-07", count: 2 },
      pairs: [], wallet: [],
      walletFolders: [{ id: "general", name: "General" }, { id: "shared", name: "Shared" }],
      readArticles: {}, savedArticles: {},
      settings: { level: "B2", dialect: "eg" },
    });
    await stubDb(loaded, legacy);
    loadStore("real");
    await VS.store.ready;
    /* No manual flush: wait (bounded) for boot's own flush chain to
       settle, then judge purely by event order — the merged write
       must land before the one and only purge. */
    for (let i = 0; i < 50 && purgeCalls === 0; i++) await tick();
    eq("d: legacy word merged into the library", VS.store.library().map((w) => w.word), ["achieve", "borrow"]);
    eq("d: level copied from the legacy blob", VS.store.settings().level, "B2");
    eq("d: dialect copied from the legacy blob", VS.store.settings().dialect, "eg");
    eq("d: purge count is exactly one", purgeCalls, 1);
    const purgeAt = events.findIndex((e) => e.type === "purge");
    const borrowPutAt = events.findIndex((e) => e.type === "apply" &&
      ((e.diff.puts && e.diff.puts.library) || []).some((r) => r._id === "borrow" || r.word === "borrow"));
    ok("d: a put carrying the legacy word precedes the purge", borrowPutAt >= 0 && purgeAt >= 0 && borrowPutAt < purgeAt);
    eq("d: merge deleted no library rows", appliedDeletes("library"), []);
  } else if (scenario === "e") {
    const loaded = fixture(
      [{ word: "achieve", arabic: "يحقق", added: "2026-12-01" }, { word: "borrow", arabic: "يستعير", added: "2026-12-02" }],
      { achieve: [2, "2026-12-11", 3, 1] }, {});
    loaded.hasData = true;
    await stubDb(loaded, null);
    loadStore("real");
    /* The split normalizers "arrive late": gone before boot's first
       poll tick, restored ~75ms later (the poll ticks every ~25ms).
       Without the poll, normalizeSaved would fail safe to null and the
       database words would never load. */
    const realWallet = VS.store._normalizeWallet, realPairs = VS.store._normalizePairs,
      realVotube = VS.store._normalizeVotube;
    delete VS.store._normalizeWallet;
    delete VS.store._normalizePairs;
    delete VS.store._normalizeVotube;
    setTimeout(() => {
      VS.store._normalizeWallet = realWallet;
      VS.store._normalizePairs = realPairs;
      VS.store._normalizeVotube = realVotube;
    }, 75);
    await VS.store.ready;
    await VS.store.flush();
    eq("e: storageMode is db after the late normalizers", VS.store.storageMode(), "db");
    eq("e: database words loaded once normalizers arrived", VS.store.library().map((w) => w.word), ["achieve", "borrow"]);
  } else if (scenario === "f") {
    const loaded = fixture(
      [{ word: "achieve", arabic: "يحقق", added: "2026-12-01" }, { word: "borrow", arabic: "يستعير", added: "2026-12-02" }],
      { achieve: [2, "2026-12-11", 3, 1], borrow: [1, "2026-12-10", 1, 0] },
      { level: "B1", dialect: "eg" });
    loaded.hasData = true;
    await stubDb(loaded, null);
    loadStore("real");
    await VS.store.ready;
    await VS.store.flush();
    applied.length = 0;
    /* Importing the identical state arms the destructive permission,
       but its flush changes nothing (or writes only identical rows):
       the permission must be spent there, not linger for the accident. */
    eq("f: identical import accepted", VS.store.importJSON(VS.store.exportJSON()), true);
    await VS.store.flush();   // let the import's own flush settle
    applied.length = 0;
    VS.store._setState(JSON.parse(JSON.stringify(VS.store._DEFAULTS)));
    VS.store._save();
    eq("f: accidental empty flush is refused after identical import", await VS.store.flush(), false);
    eq("f: no library deletes were applied", appliedDeletes("library"), []);
  } else if (scenario === "g") {
    const loaded = fixture(
      [{ word: "achieve", arabic: "يحقق", added: "2026-12-01" }, { word: "borrow", arabic: "يستعير", added: "2026-12-02" }],
      { achieve: [2, "2026-12-11", 3, 1] }, {});
    loaded.hasData = true;
    await stubDb(loaded, null);
    loadStore("real");
    await VS.store.ready;
    await VS.store.flush();
    applied.length = 0;
    /* First write after Start over fails: the permission must survive
       for the retry instead of being spent on the failed attempt. */
    let failOnce = true;
    const healthyApply = db.applyDiff;
    db.applyDiff = async (diff) => {
      if (failOnce) { failOnce = false; throw new Error("disk full"); }
      return healthyApply(diff);
    };
    VS.store.startOver();
    eq("g: first flush reports the failed write", await VS.store.flush(), false);
    eq("g: failed write applied no deletes", appliedDeletes("library"), []);
    eq("g: healthy retry succeeds with no re-arm", await VS.store.flush(), true);
    eq("g: retry applied the whole-library deletes", appliedDeletes("library"), ["achieve", "borrow"]);
    eq("g: library is empty after the retry", VS.store.library(), []);
  } else if (scenario === "h") {
    /* The splash gate (core/vs.js): pure timing, short durations and
       generous tolerances. A skipped or cancelled gate clears its timer,
       so no 5000ms timer is left alive for process.exit to cut. */
    let start = Date.now();
    eq("h: gate(60) releases on time", await VS.splashWait(60).promise, "released");
    ok("h: gate(60) did not release before ~40ms", Date.now() - start >= 40);
    const skipped = VS.splashWait(5000);
    start = Date.now();
    skipped.skip();
    eq("h: skip() releases a long gate at once", await skipped.promise, "released");
    ok("h: skip() resolved in under 100ms", Date.now() - start < 100);
    const elapsed = VS.splashWait(60);
    await new Promise((r) => setTimeout(r, 100));
    elapsed.skip();
    eq("h: skip() after the duration elapsed still releases", await elapsed.promise, "released");
    const cancelled = VS.splashWait(5000);
    cancelled.cancel();
    eq("h: cancel() resolves cancelled", await cancelled.promise, "cancelled");
    cancelled.skip();
    eq("h: skip() after cancel() changes nothing", await cancelled.promise, "cancelled");
  } else {
    console.log("  FAIL  unknown scenario " + scenario);
    process.exit(1);
  }
  console.log(failed ? `test_boot ${scenario} FAILED: ${failed}/${cases}` : `test_boot ${scenario} OK (${cases} checks)`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log("test_boot " + scenario + " CRASHED:", (e && e.stack) || e); process.exit(1); });
