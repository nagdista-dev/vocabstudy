#!/usr/bin/env node
/* tools/tests/test_celebrate.js — VS.celebrate detection (core/celebrate.js):
   streak thresholds, daily-goal crossing, box-6 / first-learn / perfect
   session lines, the 3-lines-a-day small cap, silent seeding on boot
   and reseed after an import.
   ------------------------------------------------------------------
       node tools/tests/test_celebrate.js        (no dependencies)

   The real store is NOT loaded: VS.store is stubbed BEFORE
   core/celebrate.js is required, with exactly the surface celebrate
   consumes — _state() (mutable fake state), _save(), settings(),
   totals() (→ the mutable FAKE.totals), loaded() → true. state.today
   and FAKE.totals.today are one object and state.streak is kept in
   step with FAKE.totals.streak, mirroring the real store, so whether
   celebrate reads _state() or totals() it sees one coherent learner.
   VS.todayKey() is the real one from core/vs.js; the fake today
   numbers (answered/met) drive goal logic, and onGrade receives
   goalBefore explicitly, so the real date never decides a case —
   only stamps (goalDate/smallDate/box6Date/mediumDate) are compared.

   F8 contract pins (beyond cases 1–8):
   - firstLearn needs noteLearnDone() (queue.learnDone) + started > 0;
     started alone is not enough (case 4, split both ways).
   - boot() seeding stamps goalDate when the goal is already met (9).
   - onUndo(id) recomputes: a queued streakHit/goalHit that the current
     numbers no longer support is cleared (10, 11).
   - Disabled claimSession consumes ALL queued box-6 ids (even a second
     same-day batch) and learnDone; nothing retro-fires on re-enable (12).
   - Under the small cap, firstLearn is admitted before box6 (13).
   - Tier-2 fires once a day (flags.mediumDate); a second tier-2 event
     the same day downgrades to tier 1 (14).
   - notePerfect kind "write" is rejected (15); reseed clears
     learnDone (16).
   - Disabled claimSession silently stamps firstLearn on started > 0
     alone, with no noteLearnDone queued — intended advance mirroring
     boot/reseed seeding; nothing retro-fires on re-enable (17).

   Case 6 pins the contract strictly: 3 small lines a day are admitted;
   a 4th the same day must NOT come back from claimSession. If the
   implementation caps per-claim instead of per-day, this prints a
   clear FAIL on purpose — do not weaken it silently.
   ------------------------------------------------------------------ */
"use strict";
const path = require("path");
const fs = require("fs");

/* Minimal browser globals for core/vs.js at load time (as test_store.js),
   plus matchMedia for the reduced-motion refuse path. */
const stubEl = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, remove() {} });
global.window = {
  addEventListener() {},
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
};
global.matchMedia = global.window.matchMedia;
global.document = {
  addEventListener() {},
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: stubEl,
  body: { classList: { add() {}, remove() {}, toggle() {} }, appendChild() {} },
  head: { appendChild() {} },
  activeElement: null,
};
require(path.join(__dirname, "..", "..", "app", "js", "core", "vs.js"));
global.VS = global.window.VS;   // browsers expose window.VS as the bare global
const VS = global.window.VS;

/* Fake word library: ids double as headwords, as in the real registry. */
VS.byId = {
  achieve: { id: "achieve", word: "achieve" },
  borrow: { id: "borrow", word: "borrow" },
};
VS.words = Object.values(VS.byId);

const TODAY = VS.todayKey();

/* ── Fake VS.store, installed BEFORE celebrate.js is required ────── */
const freshFlags = (over) => Object.assign(
  { v: 1, streak: 0, goalDate: "", smallDate: "", smallCount: 0, firstLearn: false, box6Date: "", mediumDate: "", lastSeen: "" }, over);
const freshToday = (over) => Object.assign(
  { date: TODAY, answered: 0, right: 0, seconds: 0, newWords: 0, met: 0, learned: [] }, over);
function freshTotals(over) {
  const t = {
    words: 20, started: 10, mastered: 2, due: 0, streak: 0,
    today: freshToday(), newToday: 0, learnedToday: [],
  };
  Object.assign(t, over || {});
  if (over && over.today) t.today = freshToday(over.today);
  return t;
}

const FAKE = {
  settings: { celebrations: true, dailyGoal: 50, effects: true },
  totals: freshTotals(),
  saves: 0,
};
const state = {
  celebrated: freshFlags(),
  streak: { count: 0, last: "" },
  today: FAKE.totals.today,
  settings: FAKE.settings,
};
function syncTotals() {
  state.today = FAKE.totals.today;
  state.streak.count = FAKE.totals.streak;
  state.streak.last = FAKE.totals.streak > 0 ? TODAY : "";
}
syncTotals();

VS.store = {
  _state: () => state,
  _save() { FAKE.saves++; },
  settings: () => FAKE.settings,
  totals: () => FAKE.totals,
  loaded: () => true,
};

/* ── Load the module under test ───────────────────────────────────── */
const CELEBRATE_PATH = path.join(__dirname, "..", "..", "app", "js", "core", "celebrate.js");
if (!fs.existsSync(CELEBRATE_PATH)) {
  console.log("  FAIL  celebrate module missing: assets/js/core/celebrate.js (blocked on E1)");
  console.log("celebrate FAILED: 1/1 (module missing)");
  process.exit(1);
}
require(CELEBRATE_PATH);
const C = VS.celebrate;
if (!C) {
  console.log("  FAIL  celebrate module loaded but VS.celebrate is undefined");
  console.log("celebrate FAILED: 1/1 (no VS.celebrate export)");
  process.exit(1);
}

/* ── Harness (as test_store.js) ───────────────────────────────────── */
let failed = 0, cases = 0;
const fail = (m) => { failed++; console.log("  FAIL  " + m); };
const ok = (name, cond) => { cases++; if (!cond) fail(name); };
const eq = (name, got, want) => {
  cases++;
  if (JSON.stringify(got) !== JSON.stringify(want)) fail(name + ": got " + JSON.stringify(got) + ", expected " + JSON.stringify(want));
};
const runCase = (label, fn) => {
  try { fn(); } catch (e) { cases++; fail(label + " threw: " + ((e && e.message) || e)); }
};
const flags = () => state.celebrated;
const lineOf = (res, kind) => (res && res.lines ? res.lines.find((l) => l.kind === kind) : undefined);
const kindsOf = (res) => (res && res.lines ? res.lines.map((l) => l.kind).sort() : null);

/* Scenario setters: keep totals(), _state().today and _state().streak
   in step, exactly as the real store would after the learner acts. */
const setStreak = (n) => { FAKE.totals.streak = n; syncTotals(); };
const setStarted = (n) => { FAKE.totals.started = n; syncTotals(); };
const setToday = (answered, met) => {
  FAKE.totals.today.answered = answered;
  if (met !== undefined) FAKE.totals.today.met = met;
  syncTotals();
};

/* Empty whatever a previous case queued (in celebrate's own pending
   memory, which the fake state cannot reach), then reseed it clean,
   then install this case's flags/settings/totals wholesale. */
function drain() {
  if (typeof C.claimSession !== "function") return;
  FAKE.settings.celebrations = true;
  for (let i = 0; i < 25; i++) {
    let r;
    try { r = C.claimSession(); } catch (e) { break; }
    if (!r) break;
  }
  /* Belt-and-braces for queue.learnDone: an enabled claim that hits the
     small cap defers (does not consume) learnDone, so also run one
     disabled claim — per contract it consumes learnDone and every queued
     box-6 id. reset() calls this before replacing flags wholesale, and
     reseed() (called next in reset) clears learnDone too when wired. */
  FAKE.settings.celebrations = false;
  try { C.claimSession(); } catch (e) { /* old contract: nothing to consume */ }
  FAKE.settings.celebrations = true;
}
function reset(opts) {
  opts = opts || {};
  drain();
  if (typeof C.reseed === "function") { try { C.reseed(); } catch (e) { /* installed over below */ } }
  state.celebrated = freshFlags(opts.flags);
  FAKE.settings = Object.assign({ celebrations: true, dailyGoal: 50, effects: true }, opts.settings || {});
  state.settings = FAKE.settings;
  FAKE.totals = freshTotals(opts.totals);
  syncTotals();
}

/* ── API shape ────────────────────────────────────────────────────── */
runCase("api shape", () => {
  ["enabled", "boot", "reseed", "onGrade", "onUndo", "notePerfect", "noteLearnDone", "claimHome", "claimSession", "detect"]
    .forEach((name) => ok("celebrate." + name + " is a function", typeof C[name] === "function"));
  eq("celebrate.STREAK thresholds", C.STREAK, [3, 7, 30, 60, 100, 365]);
});

/* ── Case 1: detect crossing / no-crossing ────────────────────────── */
runCase("case1 detect", () => {
  reset({ flags: { firstLearn: true } });
  eq("detect: 6->7 crosses 7", C.detect(6, 7), 7);
  eq("detect: 2->3 crosses 3", C.detect(2, 3), 3);
  eq("detect: 29->30 crosses 30", C.detect(29, 30), 30);
  eq("detect: 3->7 crosses 7 (3 already counted)", C.detect(3, 7), 7);
  eq("detect: 6->29 crosses 7 (highest crossed)", C.detect(6, 29), 7);
  eq("detect: 0->365 crosses 365", C.detect(0, 365), 365);
  ok("detect: 7->7 no crossing", !C.detect(7, 7));
  ok("detect: 8->9 no crossing", !C.detect(8, 9));
  ok("detect: 0->2 no crossing", !C.detect(0, 2));
  ok("detect: 30->30 no crossing", !C.detect(30, 30));
});

/* ── Case 2: boot seeds an upgraded user silently ─────────────────── */
runCase("case2 boot seeding", () => {
  /* Upgraded user: the v1 defaults normalizeSaved() fills in for a
     pre-celebrate save (store.js DEFAULTS.celebrated), with real
     progress already behind them and lastSeen never stamped. */
  reset({
    flags: { v: 1, streak: 0, firstLearn: false, lastSeen: "" },
    totals: { streak: 12, started: 5 },
  });
  ok("enabled() true when celebrations on", C.enabled() === true);
  C.boot();
  eq("boot seeds flags.streak = current streak", flags().streak, 12);
  eq("boot seeds firstLearn when started > 0", flags().firstLearn, true);
  const h = C.claimHome();
  eq("seeded user: claimHome streakHit 0", h && h.streakHit, 0);
  ok("seeded user: claimHome goalJustDone false", !(h && h.goalJustDone));
  eq("seeded user: no retro claimSession line", C.claimSession(), null);

  /* A brand-new learner boots to the same silence, firstLearn unspent. */
  reset({
    flags: { v: 1, streak: 0, firstLearn: false, lastSeen: "" },
    totals: { streak: 0, started: 0 },
  });
  C.boot();
  eq("fresh boot: flags.streak stays 0", flags().streak, 0);
  eq("fresh boot: firstLearn stays false", flags().firstLearn, false);
  const h2 = C.claimHome();
  eq("fresh boot: claimHome streakHit 0", h2 && h2.streakHit, 0);
  eq("fresh boot: claimSession null", C.claimSession(), null);
});

/* ── Case 3: box 5->6 queues a session line; undo takes it back ───── */
runCase("case3 box6 + undo", () => {
  reset({ flags: { firstLearn: true }, totals: { started: 10 } });
  C.onGrade({ id: "achieve", beforeBox: 3, afterBox: 4, goalBefore: 999 });
  eq("box3->4 queues nothing", C.claimSession(), null);

  C.onGrade({ id: "achieve", beforeBox: 5, afterBox: 6, goalBefore: 999 });
  const s = C.claimSession();
  ok("box5->6 claimSession returns a claim", !!s);
  eq("box6 claim tier 1", s && s.tier, 1);
  eq("box6 claim has one line", s && s.lines.length, 1);
  const l = lineOf(s, "box6");
  ok("box6 line present", !!l);
  eq("box6 line count 1", l && l.count, 1);
  eq("box6 line word", l && l.word, "achieve");
  eq("box6 claim stamps smallDate", flags().smallDate, TODAY);
  eq("box6 claim stamps smallCount 1", flags().smallCount, 1);
  eq("box6 claim stamps box6Date", flags().box6Date, TODAY);
  eq("second claimSession null", C.claimSession(), null);

  /* Undo before the claim removes the queued line. */
  reset({ flags: { firstLearn: true }, totals: { started: 10 } });
  C.onGrade({ id: "borrow", beforeBox: 5, afterBox: 6, goalBefore: 999 });
  C.onUndo("borrow");
  eq("onUndo before claim removes box6 line", C.claimSession(), null);
});

/* ── Case 4: firstLearn — tier 2, stamped, not repeated ─────────────
   Split (F8/A): started > 0 alone is NOT enough any more — the
   candidate also requires noteLearnDone() (queue.learnDone). */
runCase("case4 firstLearn", () => {
  reset({ flags: { firstLearn: false }, totals: { started: 0 } });
  /* The first-ever grade (0 -> 1), then the totals the real store
     would show after it: started is now 3 in this scenario's world.
     Deliberately NO noteLearnDone() yet. */
  C.onGrade({ id: "achieve", beforeBox: 0, afterBox: 1, goalBefore: 999 });
  setStarted(3);
  eq("firstLearn gated: no noteLearnDone -> claimSession null", C.claimSession(), null);
  eq("firstLearn gated: not stamped without noteLearnDone", flags().firstLearn, false);
  C.noteLearnDone();
  const s = C.claimSession();
  ok("firstLearn claim returns a claim", !!s);
  eq("firstLearn claim tier 2", s && s.tier, 2);
  eq("firstLearn claim has one line", s && s.lines.length, 1);
  const l = lineOf(s, "firstLearn");
  ok("firstLearn line present", !!l);
  eq("firstLearn line count 0 (no numeric payload)", l && l.count, 0);
  eq("firstLearn stamped", flags().firstLearn, true);
  eq("firstLearn not repeated", C.claimSession(), null);
});

/* ── Case 5: notePerfect gate, tiers, dedupe ──────────────────────── */
runCase("case5 perfect", () => {
  reset({ flags: { firstLearn: true }, totals: { started: 10 } });
  C.notePerfect({ kind: "quiz", count: 7 });
  eq("perfect count 7 ignored (gate >= 8)", C.claimSession(), null);

  C.notePerfect({ kind: "quiz", count: 8 });
  let s = C.claimSession();
  ok("perfect count 8 accepted", !!s);
  eq("perfect count 8 tier 1", s && s.tier, 1);
  let l = lineOf(s, "perfect");
  ok("perfect count 8 line present", !!l);
  eq("perfect line count 8", l && l.count, 8);
  eq("perfect line mode is the activity kind", l && l.mode, "quiz");

  C.notePerfect({ kind: "quiz", count: 20 });
  s = C.claimSession();
  eq("perfect count 20 tier 2", s && s.tier, 2);
  l = lineOf(s, "perfect");
  eq("perfect line count 20", l && l.count, 20);

  /* Same date:kind:count noted twice before the claim → one line. */
  reset({ flags: { firstLearn: true }, totals: { started: 10 } });
  C.notePerfect({ kind: "spell", count: 9 });
  C.notePerfect({ kind: "spell", count: 9 });
  s = C.claimSession();
  eq("duplicate perfect (pre-claim) is one line", s && s.lines.length, 1);
  eq("duplicate perfect line count 9", lineOf(s, "perfect") && lineOf(s, "perfect").count, 9);

  /* …and noted again after the claim → still deduped that day. */
  reset({ flags: { firstLearn: true }, totals: { started: 10 } });
  C.notePerfect({ kind: "recall", count: 12 });
  s = C.claimSession();
  ok("perfect recall/12 first claim fires", !!s && s.lines.length === 1);
  C.notePerfect({ kind: "recall", count: 12 });
  eq("duplicate perfect (post-claim) deduped", C.claimSession(), null);
});

/* ── Case 6: small cap — 3 lines/day admitted, the 4th deferred ─────
   Strict pin: after box6 + firstLearn + perfect are claimed (3 lines,
   smallCount 3), a 4th perfect that day MUST NOT be admitted by a
   further claimSession. A per-claim cap would admit it here and FAIL
   loudly — that is the point; do not relax this to green. */
runCase("case6 small cap", () => {
  reset({ flags: { firstLearn: false, smallDate: "", smallCount: 0 }, totals: { started: 0 } });
  C.onGrade({ id: "achieve", beforeBox: 5, afterBox: 6, goalBefore: 999 });
  C.notePerfect({ kind: "quiz", count: 10 });
  C.onGrade({ id: "borrow", beforeBox: 0, afterBox: 1, goalBefore: 999 });
  setStarted(3);
  C.noteLearnDone();
  const s = C.claimSession();
  ok("cap day: first claim returns a claim", !!s);
  eq("cap day: exactly the 3 admitted kinds", kindsOf(s), ["box6", "firstLearn", "perfect"]);
  eq("cap day: three lines", s && s.lines.length, 3);
  eq("cap day: tier 2 (firstLearn present)", s && s.tier, 2);
  eq("cap day: smallCount 3", flags().smallCount, 3);
  eq("cap day: smallDate stamped", flags().smallDate, TODAY);

  C.notePerfect({ kind: "spell", count: 11 });
  eq("cap day: 4th line deferred (claimSession null)", C.claimSession(), null);
  eq("cap day: smallCount stays 3 after 4th", flags().smallCount, 3);
  eq("cap day: 4th line still not admitted on re-claim", C.claimSession(), null);
});

/* ── Case 7: claimHome — goal once, streak hit once, disabled stamps ─ */
runCase("case7 claimHome", () => {
  /* Streak: flags already seeded at 6 (boot seeding itself is
     case 2's concern), then the live streak grows to the 7 threshold. */
  reset({
    flags: { streak: 6, firstLearn: true, lastSeen: TODAY },
    totals: { streak: 6, started: 5 },
  });
  eq("streak seeded at 6", flags().streak, 6);
  setStreak(7);
  let h = C.claimHome();
  eq("streak 7 hit fires streakHit 7", h && h.streakHit, 7);
  eq("streak hit stamps flags.streak 7", flags().streak, 7);
  ok("streak hit: goalJustDone false", !(h && h.goalJustDone));
  h = C.claimHome();
  eq("streak 7 not fired twice", h && h.streakHit, 0);
  setStreak(8);
  eq("streak 8 (no new threshold) streakHit 0", C.claimHome().streakHit, 0);

  /* Goal: the crossing grade (goalBefore 49 of 50) + today at goal. */
  reset({
    flags: { goalDate: "", streak: 0, firstLearn: true, lastSeen: "" },
    totals: { started: 5, today: { answered: 50, met: 0 } },
  });
  C.onGrade({ id: "achieve", beforeBox: 2, afterBox: 3, goalBefore: 49 });
  h = C.claimHome();
  ok("goal crossing fires goalJustDone", !!(h && h.goalJustDone));
  eq("goal crossing stamps goalDate", flags().goalDate, TODAY);
  h = C.claimHome();
  ok("goal crossing stamped once (repeat false)", !(h && h.goalJustDone));
  eq("goal grade queues no session line", C.claimSession(), null);

  /* Disabled: returns empty but stamps silently; re-enabling must
     not retro-fire what was stamped while off. */
  reset({
    flags: { goalDate: "", streak: 6, firstLearn: true, lastSeen: TODAY },
    totals: { streak: 7, started: 5, today: { answered: 50, met: 0 } },
    settings: { celebrations: false },
  });
  ok("enabled() false when celebrations off", C.enabled() === false);
  h = C.claimHome();
  ok("disabled claimHome: goalJustDone empty", !(h && h.goalJustDone));
  eq("disabled claimHome: streakHit 0", h && h.streakHit, 0);
  eq("disabled claimHome stamps goalDate silently", flags().goalDate, TODAY);
  eq("disabled claimHome stamps streak silently", flags().streak, 7);
  FAKE.settings.celebrations = true;
  h = C.claimHome();
  ok("re-enabled: no retro goal fire", !(h && h.goalJustDone));
  eq("re-enabled: no retro streak fire", h && h.streakHit, 0);
});

/* ── Case 8: reseed after a fake import — no retro events ─────────── */
runCase("case8 reseed", () => {
  reset({
    flags: { streak: 2, firstLearn: false, goalDate: "", lastSeen: TODAY },
    totals: { streak: 2, started: 1 },
  });
  C.onGrade({ id: "achieve", beforeBox: 5, afterBox: 6, goalBefore: 999 });

  /* The import lands: totals jump past streak and goal thresholds. */
  FAKE.totals.mastered = 25;
  setStarted(40);
  setStreak(30);
  setToday(50, 0);
  C.reseed();

  const h = C.claimHome();
  ok("reseeded: no retro goalJustDone", !(h && h.goalJustDone));
  eq("reseeded: no retro streakHit", h && h.streakHit, 0);
  eq("reseeded: no retro claimSession events", C.claimSession(), null);
  eq("reseeded: flags.streak rebased to 30", flags().streak, 30);
  eq("reseeded: firstLearn stamped (started > 0)", flags().firstLearn, true);
  const h2 = C.claimHome();
  ok("reseeded: second claimHome still quiet", !(h2 && h2.goalJustDone) && (h2 && h2.streakHit) === 0);
});

/* ── Case 9: boot seeding stamps goalDate when goal already met ──── */
runCase("case9 boot goal seeding", () => {
  reset({
    flags: { v: 1, streak: 0, firstLearn: false, lastSeen: "" },
    totals: { streak: 0, started: 5, today: { answered: 50, met: 0 } },
  });
  C.boot();
  eq("boot goal seeded: goalDate stamped today", flags().goalDate, TODAY);
  const h = C.claimHome();
  ok("boot goal seeded: claimHome goalJustDone false", !(h && h.goalJustDone));
  eq("boot goal seeded: claimHome streakHit 0", h && h.streakHit, 0);
});

/* ── Case 10: onUndo recomputes a queued streakHit ────────────────── */
runCase("case10 undo streak", () => {
  reset({
    flags: { streak: 6, firstLearn: true, lastSeen: TODAY },
    totals: { streak: 7, started: 5 },
  });
  /* Grade at streak 7 queues streakHit 7 (flags seeded at 6). */
  C.onGrade({ id: "achieve", beforeBox: 2, afterBox: 3, goalBefore: 999 });
  setStreak(6);
  C.onUndo("achieve");
  const h = C.claimHome();
  eq("undo streak: claimHome streakHit 0 after drop to 6", h && h.streakHit, 0);
  eq("undo streak: flags.streak stays 6", flags().streak, 6);
});

/* ── Case 11: onUndo recomputes a queued goalHit ──────────────────── */
runCase("case11 undo goal", () => {
  reset({
    flags: { goalDate: "", streak: 0, firstLearn: true, lastSeen: "" },
    totals: { started: 5, today: { answered: 50, met: 0 } },
  });
  /* Crossing grade queues goalHit; then answered drops below target. */
  C.onGrade({ id: "achieve", beforeBox: 2, afterBox: 3, goalBefore: 49 });
  setToday(49, 0);
  C.onUndo("achieve");
  const h = C.claimHome();
  ok("undo goal: claimHome goalJustDone false", !(h && h.goalJustDone));
  eq("undo goal: goalDate not stamped", flags().goalDate, "");
});

/* ── Case 12: disabled claimSession consumes everything queued ────── */
runCase("case12 disabled claimSession", () => {
  /* Box-6: batch 1 claimed enabled (stamps box6Date); batch 2 queued
     the same day; a disabled claim must consume batch 2 too (m1). */
  reset({ flags: { firstLearn: true }, totals: { started: 10 } });
  C.onGrade({ id: "achieve", beforeBox: 5, afterBox: 6, goalBefore: 999 });
  const s1 = C.claimSession();
  ok("disabled box6 setup: batch1 box6 line claimed", !!lineOf(s1, "box6"));
  eq("disabled box6 setup: box6Date stamped", flags().box6Date, TODAY);
  C.onGrade({ id: "borrow", beforeBox: 5, afterBox: 6, goalBefore: 999 });
  FAKE.settings.celebrations = false;
  eq("disabled claimSession (box6 batch2) null", C.claimSession(), null);
  FAKE.settings.celebrations = true;
  eq("disabled-consumed box6: re-enabled claimSession null", C.claimSession(), null);
  /* Stronger drain proof: un-gate the date so a leaked queued id WOULD
     fire here if the disabled claim had not consumed it. */
  flags().box6Date = "";
  eq("disabled-consumed box6: queue drained (date un-gated)", C.claimSession(), null);

  /* LearnDone: queued, then a disabled claim consumes it, so nothing
     retro-fires when celebrations are switched back on. */
  reset({ flags: { firstLearn: false }, totals: { started: 3 } });
  C.noteLearnDone();
  FAKE.settings.celebrations = false;
  eq("disabled claimSession (learnDone) null", C.claimSession(), null);
  FAKE.settings.celebrations = true;
  eq("disabled-consumed learnDone: re-enabled claimSession null", C.claimSession(), null);
});

/* ── Case 13: cap priority — firstLearn admitted before box6 ──────── */
runCase("case13 cap priority", () => {
  reset({
    flags: { firstLearn: false, smallDate: TODAY, smallCount: 2 },
    totals: { started: 0 },
  });
  setStarted(1);
  C.noteLearnDone();
  C.onGrade({ id: "achieve", beforeBox: 5, afterBox: 6, goalBefore: 999 });
  const s = C.claimSession();
  ok("cap priority: claim returns a claim", !!s);
  eq("cap priority: tier 2 (firstLearn admitted)", s && s.tier, 2);
  eq("cap priority: exactly one line admitted", s && s.lines.length, 1);
  eq("cap priority: admitted line is firstLearn", kindsOf(s), ["firstLearn"]);
  ok("cap priority: no box6 line admitted", !lineOf(s, "box6"));
  eq("cap priority: firstLearn stamped", flags().firstLearn, true);
  eq("cap priority: smallCount 3", flags().smallCount, 3);
  eq("cap priority: box6 deferred (box6Date unstamped)", flags().box6Date, "");
  eq("cap priority: deferred box6 still blocked by cap", C.claimSession(), null);
});

/* ── Case 14: tier-2 once a day (mediumDate), then downgrade ────────
   Kinds: case 5 already consumed quiz:20 today and seenPerfect dedupe
   persists for the process (reset must not clear a per-day dedupe), so
   speak:20 -> spell:20 exercises the same two perfect-20 tier-2 events
   with fresh dedupe keys. */
runCase("case14 medium cap", () => {
  reset({ flags: { firstLearn: true }, totals: { started: 10 } });
  C.notePerfect({ kind: "speak", count: 20 });
  let s = C.claimSession();
  eq("medium cap: first perfect-20 tier 2", s && s.tier, 2);
  eq("medium cap: first line count 20", lineOf(s, "perfect") && lineOf(s, "perfect").count, 20);
  eq("medium cap: mediumDate stamped", flags().mediumDate, TODAY);

  C.notePerfect({ kind: "spell", count: 20 });
  s = C.claimSession();
  ok("medium cap: second perfect-20 still admitted", !!s);
  eq("medium cap: second tier-2 downgrades to tier 1", s && s.tier, 1);
  eq("medium cap: second line count 20", lineOf(s, "perfect") && lineOf(s, "perfect").count, 20);
  eq("medium cap: second line mode spell", lineOf(s, "perfect") && lineOf(s, "perfect").mode, "spell");
  eq("medium cap: mediumDate still today", flags().mediumDate, TODAY);
});

/* ── Case 15: notePerfect kind "write" is rejected ────────────────── */
runCase("case15 write kind rejected", () => {
  reset({ flags: { firstLearn: true }, totals: { started: 10 } });
  C.notePerfect({ kind: "write", count: 20 });
  eq("write perfect rejected: claimSession null", C.claimSession(), null);
  eq("write perfect rejected: mediumDate unstamped", flags().mediumDate, "");
});

/* ── Case 16: reseed clears learnDone ─────────────────────────────── */
runCase("case16 reseed clears learnDone", () => {
  reset({ flags: { firstLearn: false }, totals: { started: 0 } });
  C.noteLearnDone();
  C.reseed();
  eq("reseed learnDone: firstLearn unstamped at started 0", flags().firstLearn, false);
  setStarted(3);
  eq("reseed learnDone: cleared (started alone insufficient)", C.claimSession(), null);
  C.noteLearnDone();
  const s = C.claimSession();
  ok("reseed learnDone: fresh noteLearnDone re-arms firstLearn", !!lineOf(s, "firstLearn"));
});

/* ── Case 17: disabled claim silently stamps firstLearn ─────────────
   Pin (lead ruling): the disabled claimSession branch stamps
   firstLearn on started > 0 alone — no noteLearnDone queued — mirroring
   boot/reseed seeding for already-started learners. That silent advance
   is INTENDED; enabled claiming still requires noteLearnDone (case 4),
   and nothing retro-fires once celebrations are switched back on. */
runCase("case17 disabled silent firstLearn stamp", () => {
  reset({
    flags: { firstLearn: false },
    totals: { started: 4 },
    settings: { celebrations: false },
  });
  /* Deliberately NO noteLearnDone() call: reset()/drain() left
     queue.learnDone false, so started alone drives the disabled stamp. */
  eq("disabled silent-advance: claimSession null", C.claimSession(), null);
  eq("disabled silent-advance: firstLearn stamped on started>0 alone", flags().firstLearn, true);
  FAKE.settings.celebrations = true;
  const s = C.claimSession();
  eq("disabled silent-advance: re-enabled claimSession null", s, null);
  ok("disabled silent-advance: re-enabled has no firstLearn line", !lineOf(s, "firstLearn"));
  eq("disabled silent-advance: second claim null (started alone still insufficient without noteLearnDone)", C.claimSession(), null);
});

console.log(failed ? `celebrate FAILED: ${failed}/${cases}` : `celebrate OK (${cases} checks)`);
process.exit(failed ? 1 : 0);
