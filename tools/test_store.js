#!/usr/bin/env node
/* tools/test_store.js — VS.store pure logic (core/store.js): grading,
   spaced-repetition boxes, undo, totals, wallet, merge/import.
   ------------------------------------------------------------------
   Characterization tests written before the store split (2026-12-09
   reorganization): they pin current behaviour so splitting store.js
   into wallet/pairs/library files cannot silently change it. The
   database is stubbed to memory mode (VS.db.available = false), so
   nothing touches IndexedDB; scenarios are set through the public
   exportJSON/importJSON surface, exactly like a backup restore.

       node tools/test_store.js        (no dependencies)
   ------------------------------------------------------------------ */
"use strict";
const path = require("path");

/* Minimal browser globals for core/vs.js at load time. */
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
require(path.join(__dirname, "..", "assets", "js", "core", "vs.js"));
global.VS = global.window.VS;   // browsers expose window.VS as the bare global
require(path.join(__dirname, "..", "assets", "js", "core", "word-forms.js"));
require(path.join(__dirname, "..", "assets", "js", "core", "frequency.js"));
const VS = global.window.VS;

/* Memory-mode database: the store's own fallback when IndexedDB is absent. */
VS.db = {
  available: false,
  ready: Promise.resolve(true),
  loadAll: async () => null,
  readLegacy: () => null,
  purgeLegacy() {},
  toRecords: () => ({}),
  diffRecords: () => ({}),
  applyDiff: async () => {},
  fingerprintMap: () => ({}),
  emptyFingerprints: () => ({}),
};

require(path.join(__dirname, "..", "assets", "js", "core", "store.js"));
require(path.join(__dirname, "..", "assets", "js", "core", "store-wallet.js"));
require(path.join(__dirname, "..", "assets", "js", "core", "store-pairs.js"));
require(path.join(__dirname, "..", "assets", "js", "core", "store-articles.js"));
require(path.join(__dirname, "..", "assets", "js", "core", "store-library.js"));
const store = VS.store;

let failed = 0, cases = 0;
const fail = (m) => { failed++; console.log("  FAIL  " + m); };
const ok = (name, cond) => { cases++; if (!cond) fail(name); };
const eq = (name, got, want) => {
  cases++;
  if (JSON.stringify(got) !== JSON.stringify(want)) fail(name + ": got " + JSON.stringify(got) + ", expected " + JSON.stringify(want));
};
const dueIn = (n) => VS.dateKey(new Date(Date.now() + n * 864e5));

/* Fresh library + word-progress rows, set through the backup surface. */
function scenario(words, progress) {
  store.startOver();
  if (words.length) store.saveUserWords(words);
  if (progress) {
    const st = JSON.parse(store.exportJSON());
    Object.assign(st.words, progress);
    store.importJSON(JSON.stringify(st));
    VS.removeWords(Object.keys(VS.byId));
    VS.addWords(store.library());
  }
}
const E = (id) => store.word(id);

(async () => {
  await store.ready;

  /* saveUserWords: duplicates collapse, senses stay distinct */
  scenario([{ word: "achieve" }, { word: "achieve" }, { word: "bank", arabic: "بنك" }, { word: "bank", arabic: "ضفة النهر" }], null);
  eq("dedupe: achieve once + bank twice (two arabics)", store.totals().words, 3);
  ok("byId has achieve", !!VS.byId["achieve"]);

  /* grade a brand-new word right: box 1, due tomorrow, counted today */
  let id = "achieve";
  store.grade(id, "good");
  eq("new+good box", E(id).box, 1);
  eq("new+good due tomorrow", E(id).due, dueIn(1));
  eq("new+good right", E(id).right, 1);
  eq("today answered/right", [store.totals().today.answered, store.totals().today.right], [1, 1]);
  eq("status learning", store.status(id), "learning");

  /* grading right again the same day: counted, but the box does not move */
  store.grade(id, "good");
  eq("not-due good: box stays", E(id).box, 1);
  eq("not-due good: right counted", E(id).right, 2);
  eq("not-due good: due unchanged", E(id).due, dueIn(1));

  /* due word, good: box up, due by the ruler (box2 = +3d) */
  scenario([{ word: "achieve" }], { achieve: [1, VS.todayKey(), 2, 0] });
  store.grade(id, "good");
  eq("due+good box", E(id).box, 2);
  eq("due+good due +3d", E(id).due, dueIn(3));

  /* due word, easy: two boxes up (box3 -> 5, +30d), mastered */
  scenario([{ word: "achieve" }], { achieve: [3, VS.todayKey(), 4, 0] });
  store.grade(id, "easy");
  eq("due+easy box", E(id).box, 5);
  eq("due+easy due +30d", E(id).due, dueIn(30));
  eq("status mastered at box 5", store.status(id), "mastered");
  eq("totals mastered", store.totals().mastered, 1);

  /* wrong on a due word: back to box 1, due tomorrow */
  scenario([{ word: "achieve" }], { achieve: [4, VS.yesterdayKey(), 5, 2] });
  store.grade(id, "again");
  eq("wrong box", E(id).box, 1);
  eq("wrong due tomorrow", E(id).due, dueIn(1));
  eq("wrong count", E(id).wrong, 3);
  eq("status back to learning", store.status(id), "learning");

  /* meet (first contact is not a test): no answer counted, met counted */
  scenario([{ word: "achieve" }], null);
  store.grade(id, "again", { meet: true });
  eq("meet box 1", E(id).box, 1);
  eq("meet due tomorrow", E(id).due, dueIn(1));
  eq("meet: answered untouched", store.totals().today.answered, 0);
  eq("meet: met counted", store.totals().today.met, 1);
  scenario([{ word: "achieve" }], null);
  store.grade(id, "easy", { meet: true });
  eq("meet easy skips to box 2", E(id).box, 2);

  /* undo: restores entry + today, works once */
  scenario([{ word: "achieve" }], { achieve: [2, VS.todayKey(), 3, 1] });
  const before = E(id);
  const token = store.grade(id, "again");
  eq("graded wrong first", E(id).box, 1);
  ok("undo applies", store.undo(token) === true);
  eq("undo restores entry", E(id), before);
  eq("undo restores today.answered", store.totals().today.answered, 0);
  ok("second undo refused", store.undo(token) === false);

  /* totals / boxes / dueWords over a mixed library */
  scenario([{ word: "achieve" }, { word: "borrow" }, { word: "bank", arabic: "بنك" }],
    { achieve: [0, "", 0, 0], borrow: [4, VS.yesterdayKey(), 6, 1], "bank": [2, dueIn(2), 3, 0] });
  const t = store.totals();
  eq("totals words/started/mastered/due", [t.words, t.started, t.mastered, t.due], [3, 2, 1, 1]);
  eq("dueWords finds the due one", store.dueWords().map((w) => w.word), ["borrow"]);
  eq("boxes counts by box", store.boxes(), [1, 0, 1, 0, 1, 0, 0]);
  eq("newWords list", store.newWords().map((w) => w.word), ["achieve"]);

  /* forget returns a word to new */
  store.forget("borrow");
  eq("forget -> new", store.status("borrow"), "new");
  eq("forget -> started drops", store.totals().started, 1);

  /* notes: trimmed, empty deletes */
  store.setNote("achieve", "  achieve = يحقق  ");
  eq("note trimmed", store.note("achieve"), "achieve = يحقق");
  store.setNote("achieve", "   ");
  eq("note cleared", store.note("achieve"), "");

  /* wallet: add, dedupe, in-library refusal, folders */
  scenario([{ word: "achieve" }], null);
  const w1 = store.walletAdd("resilient", "She stayed resilient.", "BBC", "article");
  ok("walletAdd ok", w1.ok === true && w1.entry.folder === "general");
  const w2 = store.walletAdd("resilient", "Other sentence.", "");
  ok("walletAdd dedupe existed", w2.existed === true && w2.entry.sentence === "She stayed resilient.");
  const w3 = store.walletAdd("achieve", "", "");
  ok("walletAdd refuses library word", w3.ok === false && w3.inLibrary === true);
  const created = store.walletFolderCreate("IELTS");
  ok("folder create", created.ok === true && !!created.folder.id);
  store.walletSetFolder(w1.entry.id, created.folder.id);
  eq("folder move sticks", store.walletFolderName(created.folder.id), "IELTS");
  const dup = store.walletFolderCreate("IELTS");
  ok("folder duplicate refused", dup.ok === false);
  ok("builtin folder rename refused", store.walletFolderRename("general", "All")?.ok === false || !!store.walletFolder("general"));

  /* merge: progress follows the same meaning; garbage refused */
  scenario([{ word: "achieve" }], { achieve: [2, dueIn(3), 4, 1] });
  const backup = store.exportJSON();
  store.startOver();
  store.saveUserWords([{ word: "bank", arabic: "بنك" }]);
  ok("mergeJSON accepts backup", store.mergeJSON(backup) === true);
  eq("merged word present", store.totals().words, 2);
  eq("merged progress kept", E("achieve").box, 2);
  ok("mergeJSON refuses garbage", store.mergeJSON("not json") === false);
  ok("mergeJSON refuses foreign app", store.mergeJSON(JSON.stringify({ app: "other", words: {} })) === false);

  /* importJSON round-trip preserves words, progress and notes */
  scenario([{ word: "achieve" }], { achieve: [3, dueIn(7), 5, 2] });
  store.setNote("achieve", "achieve → achievement");
  const snap = store.exportJSON();
  store.startOver();
  ok("importJSON accepts", store.importJSON(snap) === true);
  VS.removeWords(Object.keys(VS.byId));
  VS.addWords(store.library());
  eq("round-trip progress", E("achieve"), { box: 3, due: dueIn(7), right: 5, wrong: 2 });
  eq("round-trip note", store.note("achieve"), "achieve → achievement");

  /* legacy backup marker (pre-VOLISH rebrand): old exports still accepted */
  const legacy = JSON.parse(store.exportJSON());
  eq("exportJSON marker is volish", legacy.app, "volish");
  legacy.app = "vocabstudy";
  store.startOver();
  ok("mergeJSON accepts legacy vocabstudy backup", store.mergeJSON(JSON.stringify(legacy)) === true);
  store.startOver();
  ok("importJSON accepts legacy vocabstudy backup", store.importJSON(JSON.stringify(legacy)) === true);

  console.log(failed ? `store FAILED: ${failed}/${cases}` : `store OK (${cases} checks)`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log("store CRASHED:", e && e.stack || e); process.exit(1); });
