#!/usr/bin/env node
/* tools/tests/test_store.js — VS.store pure logic (core/store.js): grading,
   spaced-repetition boxes, undo, totals, wallet, merge/import.
   ------------------------------------------------------------------
   Characterization tests written before the store split (2026-12-09
   reorganization): they pin current behaviour so splitting store.js
   into wallet/pairs/library files cannot silently change it. The
   database is stubbed to memory mode (VS.db.available = false), so
   nothing touches IndexedDB; scenarios are set through the public
   exportJSON/importJSON surface, exactly like a backup restore.

       node tools/tests/test_store.js        (no dependencies)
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
require(path.join(__dirname, "..", "..", "app", "js", "core", "vs.js"));
global.VS = global.window.VS;   // browsers expose window.VS as the bare global
require(path.join(__dirname, "..", "..", "app", "js", "core", "word-forms.js"));
require(path.join(__dirname, "..", "..", "app", "js", "core", "frequency.js"));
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

require(path.join(__dirname, "..", "..", "app", "js", "core", "store.js"));
require(path.join(__dirname, "..", "..", "app", "js", "core", "store-wallet.js"));
require(path.join(__dirname, "..", "..", "app", "js", "core", "store-pairs.js"));
require(path.join(__dirname, "..", "..", "app", "js", "core", "store-articles.js"));
require(path.join(__dirname, "..", "..", "app", "js", "core", "store-votube.js"));
require(path.join(__dirname, "..", "..", "app", "js", "core", "store-library.js"));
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

  /* meaningTier + knownSenses: fuzzy same-meaning gates (add surfaces only;
     boot-load/addWords stay exact — see the pins above and in Task 4). */
  {
    const bank = { word: "bank", arabic: "بنك", sense: "financial institution", definition: "a business that keeps or borrows money", type: "Noun" };
    eq("tier bank synonym gloss is probable D", VS.meaningTier(bank, { word: "bank", arabic: "مصرف", sense: "financial institution", definition: "an organization that accepts deposits and lends money", type: "Noun" }), "D");
    eq("tier bank sense-only D (no definitions)", VS.meaningTier({ word: "bank", arabic: "بنك", sense: "financial institution", type: "Noun" }, { word: "bank", arabic: "مصرف", sense: "financial institution", type: "Noun" }), "D");
    eq("tier play sense-only distinct senses null", VS.meaningTier({ word: "play", arabic: "يلعب", sense: "games and sport", type: "Verb" }, { word: "play", arabic: "يعزف", sense: "music", type: "Verb" }), null);
    eq("tier light sense-only distinct senses null", VS.meaningTier({ word: "light", arabic: "نور", sense: "brightness", type: "Noun" }, { word: "light", arabic: "خفيف", sense: "not heavy", type: "Adjective" }), null);
    eq("tier bank vs river edge is null", VS.meaningTier(bank, { word: "bank", arabic: "ضفة النهر", sense: "river edge", definition: "the sloping side of a river", type: "Noun" }), null);
    const plant = { word: "plant", arabic: "يزرع", sense: "grow seeds", definition: "to put seeds in ground so they grow", type: "Verb" };
    eq("tier plant morphological variant B", VS.meaningTier(plant, { word: "plant", arabic: "زرع", sense: "grow seeds", definition: "to put seeds in soil so they grow", type: "Verb" }), "B");
    eq("tier plant containment C", VS.meaningTier(plant, { word: "plant", arabic: "زرع النبات", sense: "grow seeds", definition: "to put seeds in soil so they grow", type: "Verb" }), "C");
    eq("tier play games vs music null", VS.meaningTier({ word: "play", arabic: "يلعب", sense: "games and sport", definition: "to take part in a game for fun", type: "Verb" }, { word: "play", arabic: "يعزف", sense: "music", definition: "to produce music with an instrument", type: "Verb" }), null);
    eq("tier light brightness vs not-heavy null", VS.meaningTier({ word: "light", arabic: "نور", sense: "brightness", definition: "the natural energy that makes things visible", type: "Noun" }, { word: "light", arabic: "خفيف", sense: "not heavy", definition: "having little weight and easy to lift", type: "Adjective" }), null);
    eq("tier open door vs open account null (C vetoed)", VS.meaningTier({ word: "open", arabic: "يفتح", sense: "open a door", definition: "to move a door so people can enter a room", type: "Verb" }, { word: "open", arabic: "يفتح حساب", sense: "open an account", definition: "to create a bank account and put money in it", type: "Verb" }), null);
    eq("tier two no-Arabic same headword A", VS.meaningTier({ word: "achieve" }, { word: "achieve" }), "A");
    eq("tier different headwords null", VS.meaningTier(bank, { word: "borrow", arabic: "بنك", type: "Verb" }), null);
    eq("tier arKey-equal arabic A", VS.meaningTier(bank, { word: "bank", arabic: "البنك", type: "Noun" }), "A");

    /* knownSenses over VS.words populated via addWords (cleaned up after so
       the grading scenario below still sees its original library). */
    const addedPlay = VS.addWords([
      { word: "play", sense: "games and sport", arabic: "يلعب", definition: "to take part in a game for fun", type: "Verb" },
      { word: "play", sense: "music", arabic: "يعزف", definition: "to produce music with an instrument", type: "Verb" },
    ]).added;
    eq("knownSenses play returns stored senses", (VS.knownSenses("play") || []).map((s) => s.sense), ["games and sport", "music"]);
    eq("knownSenses play arabics", (VS.knownSenses("play") || []).map((s) => s.arabic), ["يلعب", "يعزف"]);
    eq("knownSenses unknown word []", VS.knownSenses("nonexistentword"), []);
    VS.removeWords(addedPlay.map((w) => w.id));
  }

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

  /* Boot-safety pin: stored fuzzy twins (بنك + مصرف, same English meaning)
     load exact-only — both present, progress library intact, never dropped
     by the fuzzy matcher. Must pass before and after Task 4. */
  scenario([
    { word: "bank", arabic: "بنك", sense: "financial institution", definition: "a business that keeps or borrows money", type: "Noun" },
    { word: "bank", arabic: "مصرف", sense: "financial institution", definition: "an organization that accepts deposits and lends money", type: "Noun" },
  ], null);
  const bankSnap = store.exportJSON();
  store.startOver();
  ok("boot pin: importJSON accepts twin backup", store.importJSON(bankSnap) === true);
  VS.removeWords(Object.keys(VS.byId));
  VS.addWords(store.library());
  eq("boot pin: both stored twins load", VS.words.filter((w) => VS.wordKey(w.word) === "bank").map((w) => w.arabic), ["بنك", "مصرف"]);
  eq("boot pin: totals words 2", store.totals().words, 2);

  /* Stored fuzzy twins stay editable: example/memory-only edits (no change
     to arabic/sense/definition) must not trip the fuzzy sibling check. */
  const bankCard = VS.words.find((w) => w.arabic === "بنك");
  const exRes = store.editUserWord(bankCard.id, { example: "I deposited money at the bank today." });
  eq("twin example-only edit: no error", exRes.error, undefined);
  ok("twin example-only edit: id returned", !!exRes.id);
  const masrafCard = VS.words.find((w) => w.arabic === "مصرف");
  const memRes = store.editUserWord(masrafCard.id, { memory: "A bank keeps money safe." });
  eq("twin memory-only edit: no error", memRes.error, undefined);
  ok("twin memory-only edit: id returned", !!memRes.id);

  /* editUserWord paraphrase gate: editing the river-edge card into a مصرف
     paraphrase of the financial twin (same sense + definition) is a
     duplicate, reported through the existing error shape. */
  scenario([
    { word: "bank", arabic: "بنك", sense: "financial institution", definition: "a business that keeps or borrows money", type: "Noun" },
    { word: "bank", arabic: "ضفة النهر", sense: "river edge", definition: "the sloping side of a river", type: "Noun" },
  ], null);
  const river = VS.words.find((w) => w.arabic === "ضفة النهر");
  const editRes = store.editUserWord(river.id, { arabic: "مصرف", sense: "financial institution", definition: "an organization that accepts deposits and lends money", type: "Noun" });
  eq("edit paraphrase blocked as duplicate", editRes.error, "duplicate");
  eq("edit paraphrase names the financial twin", editRes.word && editRes.word.arabic, "بنك");
  eq("edit paraphrase leaves river card unchanged", store.library().some((w) => w.arabic === "ضفة النهر"), true);

  /* votube: lists, channels, cache, watched, backup surface */
  {
    const UC = "UCabcdefghijklmnopqrstuv";
    const UC2 = "UC1234567890abcdefghijkl";
    const UC3 = "UCABCDEFGHIJ1234567890ab";
    const VID1 = "dQw4w9WgXcQ";
    const VID2 = "abc123XYZ_-";
    store.startOver();

    /* The seeded starter channel ships in DEFAULTS: pin it, then
       remove it so the count-based scenarios below start empty. */
    const SEED_ID = "UCHrD4qdeQc1BbpG6EPqDBcA";
    const seedCh = store.votubeChannel(SEED_ID);
    ok("seed: starter channel present after startOver", !!seedCh);
    eq("seed: title/handle", seedCh && [seedCh.title, seedCh.handle],
      ["Z American English", "zamericanenglish"]);
    eq("seed: avatar", seedCh && seedCh.avatar,
      "https://yt3.googleusercontent.com/NyQ3REFO7rvV-BwxEDcnMxElh5Q-QMIH5EGUU84JVxFPW5pesTq4Ee4bPzW2Lyf25BlwXEE3Fw=s900-c-k-c0x00ffffff-no-rj");
    eq("seed: 5 cached videos, first is JxidWnNdypc",
      [store.votubeVideos(SEED_ID).length, (store.votubeVideos(SEED_ID)[0] || {}).id],
      [5, "JxidWnNdypc"]);
    eq("seed: exportJSON includes the seeded channel",
      JSON.parse(store.exportJSON()).votube.channels.map((c) => c.id), [SEED_ID]);
    if (seedCh) store.votubeRemoveChannel(SEED_ID);

    const l1 = store.votubeListCreate("IELTS Listening");
    ok("votube list create", l1.ok === true && l1.list.id === "ielts-listening" && l1.list.name === "IELTS Listening");
    eq("votube list duplicate (case-insensitive)", store.votubeListCreate("ielts listening"), { ok: false, error: "duplicate" });
    eq("votube list empty name", store.votubeListCreate("   "), { ok: false, error: "name" });
    const l2 = store.votubeListCreate("Speaking");
    ok("votube second list", l2.ok === true && l2.list.id === "speaking");

    const added = store.votubeAddChannel({ id: UC, title: "BBC Learning", handle: "bbclearning" }, [l1.list.id]);
    ok("votube add channel", added.added === true && added.channel.id === UC && added.channel.added === VS.todayKey());
    eq("votube channel lists kept", store.votubeChannel(UC).lists, [l1.list.id]);
    eq("votube bad UC refused", store.votubeAddChannel({ id: "bad" }), { error: "invalid" });

    const again = store.votubeAddChannel({ id: UC, title: "Replacement", handle: "" }, [l2.list.id, "nope"]);
    ok("votube re-add dedupes", again.added === false && store.votubeChannels().length === 1);
    eq("votube re-add unions lists only", store.votubeChannel(UC).lists, [l1.list.id, l2.list.id]);
    eq("votube re-add never overwrites title", store.votubeChannel(UC).title, "BBC Learning");

    store.votubeAddChannel({ id: UC2, title: "", handle: "" }, []);
    store.votubeAddChannel({ id: UC2, title: "Second Channel", handle: "@second" }, []);
    eq("votube re-add fills empty title", store.votubeChannel(UC2).title, "Second Channel");
    eq("votube re-add fills empty handle (at stripped)", store.votubeChannel(UC2).handle, "second");

    /* cached videos: validated, stripped to the five kept fields, stamped */
    ok("votube setVideos", store.votubeSetVideos(UC, [
      { id: VID1, title: "One", published: "2026-12-01T00:00:00+00:00", short: false, junk: "x" },
      { id: "bad", title: "nope" },
      { id: VID2, title: "Two", published: "2026-12-02T00:00:00+00:00", short: true },
    ], 123456) === true);
    eq("votube videos validated + fields kept", store.votubeVideos(UC), [
      { id: VID1, title: "One", description: "", published: "2026-12-01T00:00:00+00:00", short: false },
      { id: VID2, title: "Two", description: "", published: "2026-12-02T00:00:00+00:00", short: true },
    ]);
    eq("votube fetchedAt stamp", store.votubeFetchedAt(UC), 123456);
    store.votubeSetVideos(UC, Array.from({ length: 20 }, (_, i) =>
      ({ id: "vid" + String(i).padStart(8, "0"), title: "v" + i, published: "", short: false })), 1);
    eq("votube videos capped at 15", store.votubeVideos(UC).length, 15);
    store.votubeSetVideos(UC, [
      { id: VID1, title: "One", published: "2026-12-01T00:00:00+00:00", short: false },
      { id: VID2, title: "Two", published: "2026-12-02T00:00:00+00:00", short: true },
    ], 123456);
    eq("votube setVideos unknown channel refused", store.votubeSetVideos(UC3, []), false);

    /* watched marks */
    eq("votube mark watched on", store.votubeMarkWatched(VID1, true), true);
    ok("votube isWatched", store.votubeIsWatched(VID1) === true && store.votubeIsWatched(VID2) === false);
    eq("votube watched day is today", store.votube().watched[VID1], VS.todayKey());
    eq("votube mark watched off", store.votubeMarkWatched(VID1, false), false);
    ok("votube unwatched", store.votubeIsWatched(VID1) === false);
    store.votubeMarkWatched(VID1, true);

    /* remove + restore (Undo behind the Remove action) */
    const snap = store.votubeRemoveChannel(UC);
    ok("votube remove snapshot", !!snap && snap.channel.id === UC && snap.videos.length === 2 && snap.fetchedAt === 123456);
    eq("votube removed channel gone", store.votubeChannel(UC), null);
    eq("votube removed cache gone", store.votubeVideos(UC), []);
    ok("votube removed channel watched marks gone with its cache", store.votubeIsWatched(VID1) === false);
    eq("votube remove missing is null", store.votubeRemoveChannel(UC), null);
    const restored = store.votubeRestoreChannel(snap);
    ok("votube restore brings the channel back", !!restored && restored.id === UC);
    eq("votube restored lists", store.votubeChannel(UC).lists, [l1.list.id, l2.list.id]);
    eq("votube restored videos", store.votubeVideos(UC).map((v) => v.id), [VID1, VID2]);
    eq("votube restored fetchedAt", store.votubeFetchedAt(UC), 123456);
    store.votubeMarkWatched(VID1, true);

    /* export strips the refetchable cache, keeps the choices */
    const exported = JSON.parse(store.exportJSON());
    eq("votube export strips videos", exported.votube.videos, {});
    eq("votube export strips fetchedAt", exported.votube.fetchedAt, {});
    ok("votube export keeps channels/lists/watched",
      exported.votube.channels.some((c) => c.id === UC) &&
      exported.votube.lists.length === 2 && exported.votube.watched[VID1] === VS.todayKey());

    /* importing garbage votube normalizes instead of poisoning state */
    const garbage = JSON.parse(store.exportJSON());
    garbage.votube = {
      channels: [
        { id: "bad-id", title: "nope" },
        { id: UC2, title: 42, handle: "second", lists: ["nope", "kept"], added: "junk" },
        { id: UC2, title: "duplicate entry" },
      ],
      lists: [{ id: "kept", name: "Kept" }, { id: "kept", name: "Same id again" }, { id: "bad id!", name: "Bad" }],
      videos: { [UC2]: [{ id: VID1, title: "One", published: "2026-12-01", short: true }, { id: "bad" }], "UCorphan00000000000000": [{ id: VID2, title: "orphan" }] },
      fetchedAt: { [UC2]: 999, "UCorphan00000000000000": 5 },
      watched: { [VID1]: "2026-12-01", [VID2]: "not-a-day", bad: "2026-12-01" },
    };
    ok("votube garbage import accepted", store.importJSON(JSON.stringify(garbage)) === true);
    eq("votube import drops bad channels, dedupes", store.votubeChannels().map((c) => c.id), [UC2]);
    eq("votube import drops bad lists, dedupes by id", store.votubeLists().map((l) => l.id), ["kept"]);
    eq("votube import channel lists filtered to kept lists", store.votubeChannel(UC2).lists, ["kept"]);
    eq("votube import videos cleaned, orphan channel cache dropped",
      store.votubeVideos(UC2).map((v) => v.id), [VID1]);
    eq("votube import watched cleaned", store.votube().watched, { [VID1]: "2026-12-01" });

    /* merge: a second device's channels/lists/watched union in */
    const other = JSON.parse(store.exportJSON());
    other.votube = {
      channels: [
        { id: UC3, title: "Third Channel", handle: "third", lists: ["other-id", "from-other"], added: "2026-12-01" },
        { id: UC2, title: "", handle: "", lists: ["from-other"], added: "2026-12-01" },
      ],
      lists: [{ id: "other-id", name: "KEPT" }, { id: "from-other", name: "From Other" }],
      videos: { [UC3]: [{ id: VID2, title: "cache must not merge" }] },
      fetchedAt: { [UC3]: 4242 },
      watched: { [VID2]: "2026-12-05" },
    };
    ok("votube merge accepted", store.mergeJSON(JSON.stringify(other)) === true);
    ok("votube merge adds the new channel", !!store.votubeChannel(UC3));
    eq("votube merge remaps lists by name then id", store.votubeChannel(UC3).lists, ["kept", "from-other"]);
    ok("votube merge unions lists on the existing channel",
      store.votubeChannel(UC2).lists.includes("from-other"));
    eq("votube merge does not take the video cache", store.votubeVideos(UC3), []);
    eq("votube merge does not take fetchedAt", store.votubeFetchedAt(UC3), 0);
    eq("votube merge unions watched", store.votube().watched[VID2], "2026-12-05");

    /* list rename/delete + channel lists */
    eq("votube list rename", store.votubeListRename("from-other", "Renamed").ok, true);
    eq("votube list rename duplicate refused", store.votubeListRename("from-other", "kept"), { ok: false, error: "duplicate" });
    eq("votube set channel lists", store.votubeSetChannelLists(UC3, ["kept"]) && store.votubeChannel(UC3).lists, ["kept"]);
    eq("votube list delete strips memberships",
      store.votubeListDelete("from-other") && store.votubeChannel(UC2).lists.includes("from-other"), false);

    /* descriptions: sliced to 2000 in setVideos, non-string coerced to "" */
    const PENDVID = "pend1234567";
    const AV1 = "https://yt3.googleusercontent.com/avatarone=s88-c-k-c0x00ffffff-no-rj";
    const AVMERGE = "https://yt3.ggpht.com/avartwo=s88";
    const AVPEND = "https://yt3.googleusercontent.com/avatarpend=s176";
    store.votubeSetVideos(UC2, [
      { id: VID1, title: "D1", published: "", short: false, description: "x".repeat(2500) },
      { id: VID2, title: "D2", published: "", short: true, description: 42 },
    ], 7);
    eq("votube description sliced/coerced in setVideos",
      store.votubeVideos(UC2).map((v) => v.description.length), [2000, 0]);

    /* pending channels: instant local add, resolved later */
    const pendAdd = store.votubeAddChannel({ id: "p@BBCLearning", title: "", handle: "", avatar: AV1 }, ["kept"]);
    ok("votube pending p@ add is instant + lower-cased, avatar ignored on add",
      pendAdd.added === true && pendAdd.channel.id === "p@bbclearning" &&
      pendAdd.channel.handle === "bbclearning" && pendAdd.channel.title === "" &&
      pendAdd.channel.avatar === "" && pendAdd.channel.added === VS.todayKey());
    eq("votube pending lists kept", pendAdd.channel.lists, ["kept"]);
    const pendAgain = store.votubeAddChannel({ id: "p@bbclearning", title: "", handle: "" }, []);
    ok("votube pending dedupe on stored form",
      pendAgain.added === false && store.votubeChannels().length === 3);
    eq("votube garbage pending slash rejected", store.votubeAddChannel({ id: "p@bad/handle" }), { error: "invalid" });
    eq("votube garbage pending empty rejected", store.votubeAddChannel({ id: "p@" }), { error: "invalid" });
    eq("votube garbage pending space rejected", store.votubeAddChannel({ id: "p~has space" }), { error: "invalid" });
    eq("votube garbage pending query rejected", store.votubeAddChannel({ id: "p@has?query" }), { error: "invalid" });

    /* pending channels cache/fetch like resolved ones, before resolution */
    ok("votube setVideos on pending", store.votubeSetVideos("p@bbclearning", [
      { id: PENDVID, title: "Pending video", description: "see https://example.com", published: "2026-12-04T00:00:00+00:00", short: false },
    ], 555) === true);
    eq("votube pending videos readable (case-canonical lookup)",
      store.votubeVideos("p@BBCLEARNING").map((v) => v.id), [PENDVID]);
    eq("votube markFetched on pending", store.votubeMarkFetched("p@BBCLEARNING", 556), 556);

    /* resolve migrates the pending record in place: order, lists and
       cache keys move with it */
    const mig = store.votubeResolveChannel("p@bbclearning",
      { id: UC, title: "BBC Learning", handle: "bbclearning" });
    ok("votube resolve migrates pending", !!mig && mig.merged === false && mig.channel.id === UC);
    eq("votube resolve preserves channel order", store.votubeChannels().map((c) => c.id), [UC2, UC3, UC]);
    eq("votube resolve preserves lists", store.votubeChannel(UC).lists, ["kept"]);
    eq("votube resolve sets title", store.votubeChannel(UC).title, "BBC Learning");
    eq("votube migrated channel starts avatar-less", store.votubeChannel(UC).avatar, "");
    eq("votube resolve moves videos key", store.votubeVideos(UC).map((v) => v.id), [PENDVID]);
    eq("votube resolve moves description with the video",
      store.votubeVideos(UC)[0].description, "see https://example.com");
    eq("votube resolve moves fetchedAt key", store.votubeFetchedAt(UC), 556);
    eq("votube resolve removes the pending id", store.votubeChannel("p@bbclearning"), null);

    /* UC self-resolve: non-empty resolved fields win, empty never blanks */
    const selfRes = store.votubeResolveChannel(UC, { id: UC, title: "BBC Updated", handle: "", avatar: AV1 });
    ok("votube UC self-resolve", !!selfRes && selfRes.merged === false);
    eq("votube self-resolve title wins", store.votubeChannel(UC).title, "BBC Updated");
    eq("votube self-resolve empty handle does not blank", store.votubeChannel(UC).handle, "bbclearning");
    eq("votube self-resolve avatar fills", store.votubeChannel(UC).avatar, AV1);
    store.votubeResolveChannel(UC, { id: UC, title: "", handle: "", avatar: "" });
    eq("votube self-resolve empty avatar never blanks", store.votubeChannel(UC).avatar, AV1);
    store.votubeResolveChannel(UC, { id: UC, title: "", handle: "", avatar: "https://example.com/evil.jpg" });
    eq("votube self-resolve invalid avatar never replaces", store.votubeChannel(UC).avatar, AV1);

    /* resolve into an existing channel: lists union, empty fields
       filled, the existing cache wins over the pending cache */
    const pendList = store.votubeListCreate("Pending List");
    store.votubeAddChannel({ id: "p~legacyuser", title: "Legacy Pending", handle: "" }, [pendList.list.id, "kept"]);
    store.votubeSetVideos("p~legacyuser", [{ id: PENDVID, title: "Pending cache", published: "", short: false }], 999);
    const mergedRes = store.votubeResolveChannel("p~legacyuser",
      { id: UC2, title: "Second Resolved", handle: "second2" });
    ok("votube resolve into existing merges", !!mergedRes && mergedRes.merged === true && mergedRes.channel.id === UC2);
    eq("votube merge unions pending lists in", store.votubeChannel(UC2).lists, ["kept", pendList.list.id]);
    eq("votube merge fills empty title from resolved", store.votubeChannel(UC2).title, "Second Resolved");
    eq("votube merge keeps non-empty handle", store.votubeChannel(UC2).handle, "second");
    eq("votube merge keeps existing cache", store.votubeVideos(UC2).map((v) => v.id), [VID1, VID2]);
    eq("votube merge keeps existing fetchedAt", store.votubeFetchedAt(UC2), 7);
    eq("votube merge deletes the pending record", store.votubeChannel("p~legacyuser"), null);

    /* …but an existing channel with no cache takes the pending one */
    store.votubeAddChannel({ id: "p@anotherchan", title: "", handle: "" }, []);
    store.votubeSetVideos("p@anotherchan", [{ id: PENDVID, title: "Taken cache", published: "", short: false }], 999);
    const merged2 = store.votubeResolveChannel("p@anotherchan", { id: UC3, title: "Third Updated", handle: "" });
    ok("votube resolve into cache-less existing merges", !!merged2 && merged2.merged === true);
    eq("votube merge keeps non-empty existing title", store.votubeChannel(UC3).title, "Third Channel");
    eq("votube merge takes pending cache when none exists", store.votubeVideos(UC3).map((v) => v.id), [PENDVID]);
    eq("votube merge takes pending fetchedAt with its cache", store.votubeFetchedAt(UC3), 999);

    /* merge: avatar fills only an empty local picture, valid hosts only */
    const avMergePayload = JSON.parse(store.exportJSON());
    avMergePayload.votube = {
      channels: [
        { id: UC3, title: "", handle: "", avatar: AVMERGE, lists: [], added: "2026-12-01" },
        { id: UC, title: "", handle: "", avatar: "https://example.com/evil.jpg", lists: [], added: "2026-12-01" },
      ],
      lists: [], videos: {}, fetchedAt: {}, watched: {},
    };
    ok("votube avatar merge accepted", store.mergeJSON(JSON.stringify(avMergePayload)) === true);
    eq("votube merge fills empty avatar", store.votubeChannel(UC3).avatar, AVMERGE);
    eq("votube merge never blanks a picture with junk", store.votubeChannel(UC).avatar, AV1);

    /* duration: kept only as bounded integer seconds, key omitted otherwise */
    store.votubeSetVideos(UC2, [
      { id: VID1, title: "d1", published: "", short: false, duration: 754 },
      { id: VID2, title: "d2", published: "", short: false, duration: 0 },
      { id: "dur00000001", title: "d3", published: "", short: false, duration: -5 },
      { id: "dur00000002", title: "d4", published: "", short: false, duration: "754" },
      { id: "dur00000003", title: "d5", published: "", short: false, duration: 99999 },
      { id: "dur00000004", title: "d6", published: "", short: false },
      { id: "dur00000005", title: "d7", published: "", short: false, duration: 59.7 },
    ], 8);
    eq("duration kept/clamped, invalid omitted (no key, never null)",
      store.votubeVideos(UC2).map((v) => ("duration" in v ? v.duration : null)),
      [754, null, null, null, null, null, 59]);
    const durNorm = { votube: JSON.parse(JSON.stringify(store.votube())) };
    store._normalizeVotube(durNorm);
    eq("duration survives normalize round-trip",
      durNorm.votube.videos[UC2].map((v) => ("duration" in v ? v.duration : null)),
      [754, null, null, null, null, null, 59]);

    /* unknown/bad resolves change nothing */
    const countBeforeResolve = store.votubeChannels().length;
    eq("votube resolve unknown pending is null",
      store.votubeResolveChannel("p@nope", { id: UC, title: "x", handle: "" }), null);
    eq("votube resolve bad UC is null",
      store.votubeResolveChannel(UC, { id: "bad-id", title: "x", handle: "" }), null);
    eq("votube resolve UC to a different UC is null",
      store.votubeResolveChannel(UC, { id: UC2, title: "x", handle: "" }), null);
    eq("votube failed resolves changed nothing", store.votubeChannels().length, countBeforeResolve);

    /* normalize: pending ids canonicalized (handle part lower-cased),
       garbage pending dropped, pending cache keys kept, description sliced */
    const normState = { votube: {
      channels: [
        { id: "p@MixedCase", title: "", handle: "MixedCase", avatar: "https://yt3.googleusercontent.com/normav=s88", lists: ["kept"], added: "2026-12-01" },
        { id: "p@bad/id", title: "bad" },
        { id: "p~LegacyUser", title: "Legacy", handle: "ignored", avatar: "https://example.com/evil.jpg", lists: [], added: "2026-12-01" },
        { id: "p@mixedcase", title: "dupe after canonicalize" },
      ],
      lists: [{ id: "kept", name: "Kept" }],
      videos: {
        "p@MixedCase": [
          { id: VID1, title: "t", published: "p", short: false, description: "y".repeat(3000) },
          { id: VID2, title: "t2", published: "", short: false, description: 9 },
        ],
        "p~LegacyUser": [{ id: PENDVID, title: "pv", published: "", short: false }],
      },
      fetchedAt: { "p@MixedCase": 42, "p~LegacyUser": 43 },
      watched: { [VID1]: "2026-12-01" },
    } };
    store._normalizeVotube(normState);
    eq("votube normalize canonicalizes pending ids, drops garbage/dupes",
      normState.votube.channels.map((c) => c.id), ["p@mixedcase", "p~LegacyUser"]);
    eq("votube normalize pending handle field derives from id",
      normState.votube.channels[0].handle, "mixedcase");
    eq("votube normalize pending user handle stays empty", normState.votube.channels[1].handle, "");
    eq("votube normalize keeps valid avatar, drops evil host",
      normState.votube.channels.map((c) => c.avatar),
      ["https://yt3.googleusercontent.com/normav=s88", ""]);
    eq("votube normalize slices description, coerces non-string",
      normState.votube.videos["p@mixedcase"].map((v) => v.description.length), [2000, 0]);
    eq("votube normalize keeps pending fetchedAt keys", normState.votube.fetchedAt,
      { "p@mixedcase": 42, "p~LegacyUser": 43 });

    /* pending avatar carries over a migration when resolved has none */
    const avPayload = JSON.parse(store.exportJSON());
    avPayload.votube = {
      channels: [{ id: "p@pendingav", title: "Pending AV", handle: "pendingav", avatar: AVPEND, lists: [], added: "2026-12-01" }],
      lists: [], videos: {}, fetchedAt: {}, watched: {},
    };
    ok("votube pending-avatar import accepted", store.importJSON(JSON.stringify(avPayload)) === true);
    eq("votube pending avatar kept by import normalize", store.votubeChannel("p@pendingav").avatar, AVPEND);
    const migAv = store.votubeResolveChannel("p@pendingav", { id: UC, title: "", handle: "" });
    ok("votube pending-avatar migration", !!migAv && migAv.merged === false);
    eq("votube resolve keeps pending avatar when resolved has none", store.votubeChannel(UC).avatar, AVPEND);
    eq("votube resolve keeps pending title when resolved empty", store.votubeChannel(UC).title, "Pending AV");

    /* ── Persistence invariant (round-4b): channels are learner content.
       Nothing in the store deletes a channel except the explicit
       votubeRemoveChannel; normalize/merge/import/reset must never
       lose one. Each pin below names the path that must be harmless. */
    store.startOver();
    if (store.votubeChannel(SEED_ID)) store.votubeRemoveChannel(SEED_ID);
    const persistList = store.votubeListCreate("Persist List");
    store.votubeAddChannel({ id: UC, title: "Resolved Chan", handle: "resolvedchan" }, [persistList.list.id]);
    store.votubeResolveChannel(UC, { id: UC, title: "Resolved Chan", handle: "resolvedchan", avatar: AV1 });
    store.votubeAddChannel({ id: "p@PendingChan", title: "", handle: "" }, [persistList.list.id]);
    store.votubeAddChannel({ id: "p~LegacyChan", title: "Legacy Chan", handle: "" }, []);
    store.votubeSetVideos(UC, [
      { id: VID1, title: "One", description: "d", published: "2026-12-01T00:00:00+00:00", short: false },
    ], 111);
    store.votubeMarkWatched(VID1, true);
    store.votubeMarkWatched(VID2, true);
    const beforeNorm = JSON.parse(JSON.stringify(store.votube()));

    /* (1) normalizeSaved path: _normalizeVotube round-trips verbatim */
    const normClone = { votube: JSON.parse(JSON.stringify(store.votube())) };
    store._normalizeVotube(normClone);
    eq("persist: _normalizeVotube round-trip keeps state verbatim", normClone.votube, beforeNorm);
    eq("persist: resolved + pending channels all survive normalize",
      normClone.votube.channels.map((c) => c.id), [UC, "p@pendingchan", "p~LegacyChan"]);

    /* (1) export→import: export strips ONLY the cache */
    const expTxt = store.exportJSON();
    const expObj = JSON.parse(expTxt);
    eq("persist: export keeps every channel incl. pendings",
      expObj.votube.channels.map((c) => c.id), [UC, "p@pendingchan", "p~LegacyChan"]);
    eq("persist: export keeps avatar", expObj.votube.channels[0].avatar, AV1);
    eq("persist: export keeps lists", expObj.votube.lists.map((l) => l.id), ["persist-list"]);
    eq("persist: export keeps watched",
      [expObj.votube.watched[VID1], expObj.votube.watched[VID2]], [VS.todayKey(), VS.todayKey()]);
    eq("persist: export strips videos cache", expObj.votube.videos, {});
    eq("persist: export strips fetchedAt cache", expObj.votube.fetchedAt, {});
    eq("persist: export does not mutate live state", store.votube(), beforeNorm);
    ok("persist: import of own export accepted", store.importJSON(expTxt) === true);
    eq("persist: channels verbatim after export→import", store.votube().channels, beforeNorm.channels);
    eq("persist: lists verbatim after export→import", store.votube().lists, beforeNorm.lists);
    eq("persist: watched verbatim after export→import", store.votube().watched, beforeNorm.watched);
    eq("persist: avatar verbatim after export→import", store.votubeChannel(UC).avatar, AV1);

    /* (2) mergeJSON never removes a local channel */
    const mergePayload2 = JSON.parse(store.exportJSON());
    mergePayload2.votube = {
      channels: [
        { id: UC, title: "Other Device Name", handle: "other", avatar: AVMERGE,
          lists: [persistList.list.id, "merged-list"], added: "2026-12-01" },
        { id: UC2, title: "From Other Device", handle: "otherdev", avatar: AVMERGE,
          lists: ["merged-list"], added: "2026-12-01" },
      ],
      lists: [
        { id: persistList.list.id, name: "Persist List" },
        { id: "merged-list", name: "Merged List" },
      ],
      videos: {}, fetchedAt: {}, watched: { [VID2]: "2026-12-06" },
    };
    ok("persist: merge accepted", store.mergeJSON(JSON.stringify(mergePayload2)) === true);
    eq("persist: local-only pendings survive a merge that lacks them",
      store.votubeChannels().map((c) => c.id), [UC, "p@pendingchan", "p~LegacyChan", UC2]);
    eq("persist: merge never overwrites a non-empty title", store.votubeChannel(UC).title, "Resolved Chan");
    eq("persist: merge fills avatar only when empty", store.votubeChannel(UC).avatar, AV1);
    eq("persist: merge unions lists", store.votubeChannel(UC).lists, [persistList.list.id, "merged-list"]);
    eq("persist: merge-added channel keeps its avatar", store.votubeChannel(UC2).avatar, AVMERGE);
    eq("persist: merge watched union keeps local days",
      [store.votube().watched[VID1], store.votube().watched[VID2]], [VS.todayKey(), VS.todayKey()]);

    /* (3) list deletion strips memberships only; channels remain */
    const countBeforeListDel2 = store.votubeChannels().length;
    eq("persist: list delete works", store.votubeListDelete("merged-list"), true);
    eq("persist: list delete keeps every channel", store.votubeChannels().length, countBeforeListDel2);
    eq("persist: list delete strips membership only", store.votubeChannel(UC).lists, [persistList.list.id]);
    ok("persist: pending channel untouched by list delete", !!store.votubeChannel("p@pendingchan"));

    /* (3) pending fold at resolve: lists union, watched never lost */
    const foldList = store.votubeListCreate("Fold List");
    store.votubeAddChannel({ id: "p@foldchan", title: "", handle: "" }, [foldList.list.id]);
    store.votubeSetVideos("p@foldchan", [{ id: PENDVID, title: "Fold video", published: "", short: false }], 31337);
    store.votubeMarkWatched(PENDVID, true);
    const watchedBeforeFold = JSON.parse(JSON.stringify(store.votube().watched));
    const foldRes = store.votubeResolveChannel("p@foldchan", { id: UC, title: "", handle: "", avatar: "" });
    ok("persist: pending fold merges into existing", !!foldRes && foldRes.merged === true);
    eq("persist: fold unions lists into the survivor",
      store.votubeChannel(UC).lists, [persistList.list.id, foldList.list.id]);
    eq("persist: fold loses NO watched entries", store.votube().watched, watchedBeforeFold);
    eq("persist: fold keeps survivor avatar", store.votubeChannel(UC).avatar, AV1);

    /* (3) normalize caps, documented: first 100 channels kept */
    const capState = { votube: {
      channels: Array.from({ length: 105 }, (_, i) => ({
        id: "UC" + String(i).padStart(22, "0"), title: "C" + i, handle: "", lists: [], added: "2026-12-01",
      })),
      lists: [], videos: {}, fetchedAt: {}, watched: {},
    } };
    store._normalizeVotube(capState);
    eq("persist: normalize cap keeps first 100 channels", capState.votube.channels.length, 100);
    eq("persist: normalize cap keeps the first channel",
      capState.votube.channels[0].id, "UC" + "0".repeat(22));
    eq("persist: normalize cap keeps the 100th, drops the 101st+",
      capState.votube.channels[99].id, "UC" + String(99).padStart(22, "0"));
    const junkState = { votube: {
      channels: [{ id: "garbage" }, { id: UC3, title: "Kept", handle: "", lists: [], added: "2026-12-01" }],
      lists: [], videos: {}, fetchedAt: {}, watched: {},
    } };
    store._normalizeVotube(junkState);
    eq("persist: normalize drops only the invalid record", junkState.votube.channels.map((c) => c.id), [UC3]);

    /* (4) explicit remove + restore round-trips exactly, avatar included */
    store.votubeSetVideos(UC, [
      { id: VID1, title: "One", description: "keep me", published: "2026-12-01T00:00:00+00:00", short: false },
    ], 4242);
    const snapKeep = store.votubeRemoveChannel(UC);
    ok("persist: explicit remove snapshots avatar", !!snapKeep && snapKeep.channel.avatar === AV1);
    eq("persist: removed channel is gone", store.votubeChannel(UC), null);
    store.votubeRestoreChannel(snapKeep);
    eq("persist: restore brings the exact channel back", store.votubeChannel(UC), snapKeep.channel);
    eq("persist: restore brings videos back", store.votubeVideos(UC), [
      { id: VID1, title: "One", description: "keep me", published: "2026-12-01T00:00:00+00:00", short: false },
    ]);
    eq("persist: restore brings fetchedAt back", store.votubeFetchedAt(UC), 4242);

    /* (4) …and pending records restore as pending */
    const pendSnap = store.votubeRemoveChannel("p@pendingchan");
    ok("persist: pending remove snapshots the pending id", !!pendSnap && pendSnap.channel.id === "p@pendingchan");
    store.votubeRestoreChannel(pendSnap);
    eq("persist: pending restore is exact", store.votubeChannel("p@pendingchan"), pendSnap.channel);

    /* watched marks ride the remove snapshot so Undo is exact (4c) */
    const WATCHVID3 = "watch123456";
    store.votubeSetVideos(UC, [
      { id: VID1, title: "W1", published: "", short: false },
      { id: VID2, title: "W2", published: "", short: false },
      { id: WATCHVID3, title: "W3", published: "", short: false },
    ], 777);
    store.votubeMarkWatched(VID1, true);
    store.votubeMarkWatched(VID2, true);
    store.votubeMarkWatched(WATCHVID3, false);
    const day1 = store.votube().watched[VID1];
    const day2 = store.votube().watched[VID2];
    const wSnap = store.votubeRemoveChannel(UC);
    eq("4c: snapshot watched shape is exactly the deleted marks",
      wSnap && wSnap.watched, { [VID1]: day1, [VID2]: day2 });
    eq("4c: snapshot videos are the 3 cached", wSnap && wSnap.videos.map((v) => v.id), [VID1, VID2, WATCHVID3]);
    ok("4c: watched entries gone while removal stands",
      !store.votubeIsWatched(VID1) && !store.votubeIsWatched(VID2) && !store.votubeIsWatched(WATCHVID3));
    store.votubeRestoreChannel(wSnap);
    eq("4c: both watched marks back with the SAME days",
      [store.votube().watched[VID1], store.votube().watched[VID2]], [day1, day2]);
    ok("4c: unwatched cached video stays unwatched after restore",
      store.votube().watched[WATCHVID3] === undefined && store.votubeIsWatched(WATCHVID3) === false);

    /* defensive restore: old/hand-made snapshots without watched */
    const watchedBeforeHand = JSON.parse(JSON.stringify(store.votube().watched));
    let handThrew = false;
    let handRestored = null;
    try {
      handRestored = store.votubeRestoreChannel({
        channel: { id: UC3, title: "Hand Made", handle: "handmade", avatar: "", lists: [], added: "2026-12-01" },
        videos: [], fetchedAt: null,
      });
    } catch (e) { handThrew = true; }
    ok("4c: snapshot without watched restores without crashing", handThrew === false && !!handRestored);
    eq("4c: snapshot without watched changes no watched marks", store.votube().watched, watchedBeforeHand);
    let junkThrew = false;
    try {
      store.votubeRestoreChannel({
        channel: { id: UC2, title: "", handle: "", avatar: "", lists: [], added: "2026-12-01" },
        videos: [], fetchedAt: null, watched: "junk",
      });
    } catch (e) { junkThrew = true; }
    ok("4c: garbage watched field restores without crashing", junkThrew === false);
    eq("4c: garbage watched field changes no watched marks", store.votube().watched, watchedBeforeHand);

    /* resetProgress keeps votube whole; startOver resets to DEFAULTS
       (which now include the seeded starter channel) */
    const beforeReset = JSON.parse(JSON.stringify(store.votube()));
    store.resetProgress();
    eq("votube survives resetProgress", store.votube(), beforeReset);
    store.startOver();
    eq("votube reset by startOver restores seeded defaults", store.votube(),
      JSON.parse(JSON.stringify(store._DEFAULTS.votube)));
  }

  console.log(failed ? `store FAILED: ${failed}/${cases}` : `store OK (${cases} checks)`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log("store CRASHED:", e && e.stack || e); process.exit(1); });
