#!/usr/bin/env node
/* tools/tests/test_paths.js — VS.paths (core/paths.js):
   roadmap catalog, pure date math, daily task generation, streaks,
   rest/check-in handling, phase progress and progress transforms.
   ------------------------------------------------------------------
       node tools/tests/test_paths.js        (no dependencies)

   Expected values are literals from the spec (study days, finish
   dates, task skills/minutes), not recomputed by the same formulas.
   Weekday facts used below were checked once by hand/script:
   2026-09-06 is a Sunday, 2026-09-07 is a Monday, and 175h at
   45 min/day from 2026-09-07 finishes on 2027-06-05.
------------------------------------------------------------------ */
"use strict";
const path = require("path");
const fs = require("fs");

/* Minimal browser globals for core/vs.js at load time (as test_celebrate.js). */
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
global.VS = global.window.VS;
const VS = global.window.VS;

/* ── Load the module under test ───────────────────────────────────── */
const PATHS_PATH = path.join(__dirname, "..", "..", "app", "js", "core", "paths.js");
if (!fs.existsSync(PATHS_PATH)) {
  console.log("  FAIL  paths module missing: app/js/core/paths.js");
  console.log("paths FAILED: 1/1 (module missing)");
  process.exit(1);
}
require(PATHS_PATH);
const P = VS.paths;
if (!P) {
  console.log("  FAIL  paths module loaded but VS.paths is undefined");
  console.log("paths FAILED: 1/1 (no VS.paths export)");
  process.exit(1);
}

/* ── Harness (as test_celebrate.js) ───────────────────────────────── */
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

/* Independent fixture helpers (not the code under test). */
const pad2 = (n) => String(n).padStart(2, "0");
function utcKey(date) {
  return date.getUTCFullYear() + "-" + pad2(date.getUTCMonth() + 1) + "-" + pad2(date.getUTCDate());
}
function countStudyDays(startKey, finishKey) {
  /* Independent recount with Date.UTC only: non-Sunday days in [start, finish]. */
  const parts = startKey.split("-").map(Number);
  const endParts = finishKey.split("-").map(Number);
  let cur = Date.UTC(parts[0], parts[1] - 1, parts[2]);
  const end = Date.UTC(endParts[0], endParts[1] - 1, endParts[2]);
  let n = 0;
  while (cur <= end) {
    if (new Date(cur).getUTCDay() !== 0) n++;
    cur += 86400000;
  }
  return n;
}
const completeEntry = () => ({ tasksDone: ["vocabulary", "listening", "reading", "speaking"], minutes: 45 });
const handProgress = (days, over) => Object.assign(
  { roadmapId: "a1-a2", startedAt: "2026-09-01", dailyMinutes: 45, days: days || {}, restDaysUsed: 0 }, over);

/* ── API shape ────────────────────────────────────────────────────── */
runCase("api shape", () => {
  ["parseKey", "isValidKey", "epochDay", "keyFromEpoch", "isSunday", "addDaysKey", "todayKey",
   "studyDays", "durationWeeks", "projectedFinishKey", "byId", "forLevel", "newProgress",
   "generateDay", "phaseIndexFor", "dayComplete", "streak", "weekRestLeft",
   "markTaskDone", "markRest", "markCheckin", "withDailyMinutes", "summary"]
    .forEach((name) => ok("paths." + name + " is a function", typeof P[name] === "function"));
  eq("paths.SKILLS literal", P.SKILLS, [
    { id: "listening", label: "Listening" },
    { id: "reading", label: "Reading" },
    { id: "speaking", label: "Speaking" },
    { id: "writing", label: "Writing" },
    { id: "vocabulary", label: "Vocabulary" },
    { id: "grammar", label: "Grammar" },
  ]);
  eq("paths.DAILY_MINUTES literal", P.DAILY_MINUTES, [30, 45, 60]);
});

/* ── Date keys ────────────────────────────────────────────────────── */
runCase("date keys", () => {
  eq("parseKey 2026-09-07", P.parseKey("2026-09-07"), { y: 2026, m: 9, d: 7 });
  eq("parseKey invalid day null", P.parseKey("2026-02-30"), null);
  eq("parseKey unpadded null", P.parseKey("2026-9-7"), null);
  eq("parseKey garbage null", P.parseKey("nope"), null);
  eq("parseKey null null", P.parseKey(null), null);
  ok("isValidKey leap day 2024", P.isValidKey("2024-02-29") === true);
  ok("isValidKey non-leap 2023-02-29 false", P.isValidKey("2023-02-29") === false);
  ok("isValidKey month 13 false", P.isValidKey("2026-13-01") === false);
  ok("isValidKey 2026-09-07 true", P.isValidKey("2026-09-07") === true);
  eq("epochDay 1970-01-01 is 0", P.epochDay("1970-01-01"), 0);
  eq("epochDay 1970-01-02 is 1", P.epochDay("1970-01-02"), 1);
  eq("epochDay 2026-09-07 is 20703", P.epochDay("2026-09-07"), 20703);
  eq("keyFromEpoch 0", P.keyFromEpoch(0), "1970-01-01");
  eq("keyFromEpoch 20703", P.keyFromEpoch(20703), "2026-09-07");
  eq("keyFromEpoch round trip literal", P.keyFromEpoch(P.epochDay("2026-12-31")), "2026-12-31");
  ok("isSunday 2026-09-06 true", P.isSunday("2026-09-06") === true);
  ok("isSunday 2026-09-07 false", P.isSunday("2026-09-07") === false);
  eq("addDaysKey back over Sunday", P.addDaysKey("2026-09-07", -1), "2026-09-06");
  eq("addDaysKey over year", P.addDaysKey("2026-12-31", 1), "2027-01-01");
  eq("addDaysKey leap", P.addDaysKey("2024-02-28", 1), "2024-02-29");
  eq("addDaysKey non-leap", P.addDaysKey("2023-02-28", 1), "2023-03-01");
  eq("addDaysKey invalid null", P.addDaysKey("2026-02-30", 1), null);
  eq("todayKey from a local Date", P.todayKey(new Date(2026, 8, 7, 23, 59)), "2026-09-07");
  eq("todayKey from a local Date Jan", P.todayKey(new Date(2027, 0, 2, 0, 1)), "2027-01-02");
  eq("formatKey 2027-06-05 long en-GB date", P.formatKey("2027-06-05"), "5 June 2027");
  eq("formatKey invalid key is empty", P.formatKey("2027-02-30"), "");
});

/* ── Study days / weeks / projected finish ────────────────────────── */
runCase("studyDays and durationWeeks", () => {
  eq("studyDays 175h@45 = 234", P.studyDays(175, 45), 234);
  eq("durationWeeks 175h@45 = 39", P.durationWeeks(175, 45), 39);
  eq("studyDays 100h@45 = 134", P.studyDays(100, 45), 134);
  eq("durationWeeks 100h@45 = 22", P.durationWeeks(100, 45), 22);
  eq("studyDays 175h@30 = 350", P.studyDays(175, 30), 350);
  eq("durationWeeks 175h@30 = 58", P.durationWeeks(175, 30), 58);
  eq("studyDays 100h@60 = 100", P.studyDays(100, 60), 100);
  eq("studyDays 0h guard", P.studyDays(0, 45), 0);
  eq("studyDays 0 minutes guard", P.studyDays(100, 0), 0);
  eq("studyDays garbage guard", P.studyDays("x", 45), 0);
  eq("durationWeeks 0 guard", P.durationWeeks(0, 45), 0);
  /* Spec formula round(hours*60/(minutes*6)) — literals verified by hand:
     200*60/(45*6)=44.44→44 (the old double rounding via studyDays gave 45). */
  eq("durationWeeks 200h@45 = 44 (single rounding)", P.durationWeeks(200, 45), 44);
  eq("durationWeeks 250h@45 = 56", P.durationWeeks(250, 45), 56);
  eq("durationWeeks 120h@60 = 20", P.durationWeeks(120, 60), 20);
  /* 90*60/(45*6) = 20 exactly; 15 is the 90h@60 value (900/60). */
  eq("durationWeeks 90h@45 = 20", P.durationWeeks(90, 45), 20);
  eq("durationWeeks 90h@60 = 15", P.durationWeeks(90, 60), 15);
  eq("durationWeeks garbage guard", P.durationWeeks("x", 45), 0);
  eq("durationWeeks zero minutes guard", P.durationWeeks(100, 0), 0);
});

runCase("projectedFinishKey", () => {
  /* 2026-09-07 is a Monday; 234 non-Sunday study days land on 2027-06-05 (Saturday). */
  eq("projectedFinish 175h@45 from 2026-09-07", P.projectedFinishKey("2026-09-07", 175, 45), "2027-06-05");
  ok("projectedFinish 175h@45 is not a Sunday (independent weekday)", new Date(Date.UTC(2027, 5, 5)).getUTCDay() !== 0);
  eq("independent study-day recount 2026-09-07..2027-06-05", countStudyDays("2026-09-07", "2027-06-05"), 234);
  eq("projectedFinish 100h@45 from 2026-09-07", P.projectedFinishKey("2026-09-07", 100, 45), "2027-02-09");
  eq("independent study-day recount for 100h@45", countStudyDays("2026-09-07", "2027-02-09"), 134);
  eq("projectedFinish 100h@60 from 2026-09-07", P.projectedFinishKey("2026-09-07", 100, 60), "2026-12-31");
  eq("projectedFinish invalid start null", P.projectedFinishKey("2026-02-30", 100, 45), null);
  eq("projectedFinish zero hours null", P.projectedFinishKey("2026-09-07", 0, 45), null);
  /* Starting on a Sunday: that day does not count. 1 study day from Sun 2026-09-06 finishes Mon 2026-09-07. */
  eq("projectedFinish Sunday start skips Sunday", P.projectedFinishKey("2026-09-06", 0.75, 45), "2026-09-07");
});

/* ── Catalog lookups ──────────────────────────────────────────────── */
runCase("byId and forLevel", () => {
  eq("byId a1-a2 title", P.byId("a1-a2") && P.byId("a1-a2").title, "Elementary");
  eq("byId ielts kind", P.byId("ielts") && P.byId("ielts").kind, "exam");
  eq("byId unknown null", P.byId("nope"), null);
  eq("byId null null", P.byId(null), null);
  eq("forLevel A1", P.forLevel("A1") && P.forLevel("A1").id, "a1-a2");
  eq("forLevel A2", P.forLevel("A2") && P.forLevel("A2").id, "a2-b1");
  eq("forLevel B1 is the level roadmap, not IELTS/Work", P.forLevel("B1") && P.forLevel("B1").id, "b1-b2");
  eq("forLevel B2", P.forLevel("B2") && P.forLevel("B2").id, "b2-c1");
  eq("forLevel C1", P.forLevel("C1") && P.forLevel("C1").id, "c1-c2");
  eq("forLevel C2 null", P.forLevel("C2"), null);
  eq("forLevel garbage null", P.forLevel("X"), null);
});

/* ── generateDay ──────────────────────────────────────────────────── */
runCase("generateDay Sunday", () => {
  const rm = P.byId("a1-a2");
  eq("Sunday 2026-09-06 is sunday with no tasks", P.generateDay(rm, 0, "2026-09-06", 45), { sunday: true, tasks: [] });
});

runCase("generateDay deterministic tasks (literal skills/minutes)", () => {
  const a1 = P.byId("a1-a2");
  /* Mon 2026-09-07: epoch 20703, offset 3, pair [writing,listening];
     lead (phase 0) = listening, so listening -> reading.
     Skills [vocabulary,listening,writing,reading], weights 20/20/10/15 of 65 at 45m. */
  const mon = P.generateDay(a1, 0, "2026-09-07", 45);
  eq("Mon phase0 sunday false", mon.sunday, false);
  eq("Mon phase0 skills", mon.tasks.map((t) => t.skill), ["vocabulary", "listening", "writing", "reading"]);
  /* Floor-then-remainder allocation (mark 7): 5-min floor each, the 25 spare
     minutes split by weights 20/20/10/15 of 65 by largest remainder:
     raw 7.69/7.69/3.85/5.77, floors sum 22, the 3 leftovers go to writing
     (.85), reading (.77) and vocabulary (.69, tied first) → [13,12,9,11]. */
  eq("Mon phase0 minutes", mon.tasks.map((t) => t.minutes), [13, 12, 9, 11]);
  eq("Mon phase0 sum 45", mon.tasks.reduce((s, t) => s + t.minutes, 0), 45);
  ok("Mon phase0 vocabulary first", mon.tasks[0].skill === "vocabulary");
  ok("Mon phase0 vocabulary kind", mon.tasks[0].kind === "vocabulary");
  ok("Mon phase0 other kinds resource", mon.tasks.slice(1).every((t) => t.kind === "resource"));
  ok("Mon phase0 urls always empty", mon.tasks.every((t) => t.url === ""));
  eq("Mon phase0 vocabulary resource", mon.tasks[0].resourceName, "Cambridge Dictionary");
  eq("Mon phase0 labels", mon.tasks.map((t) => t.label), ["Vocabulary", "Listening", "Writing", "Reading"]);
  ok("Mon phase0 ids equal skills", mon.tasks.every((t) => t.id === t.skill));

  /* Same Monday, phase 1 lead = speaking: pair [writing,listening] unchanged. */
  const mon1 = P.generateDay(a1, 1, "2026-09-07", 45);
  eq("Mon phase1 skills (lead speaking)", mon1.tasks.map((t) => t.skill), ["vocabulary", "speaking", "writing", "listening"]);
  /* Weights 20/20/10/20 of 70: 25 spare → raw 7.14/7.14/3.57/7.14, the one
     leftover minute goes to writing (largest fraction) → [12,12,9,12]. */
  eq("Mon phase1 minutes", mon1.tasks.map((t) => t.minutes), [12, 12, 9, 12]);

  /* Tue 2026-09-08: epoch 20704, offset 4, pair [grammar,reading]; lead listening.
     Weights 20/20/15/15 of 70 at 45m round to 13/13/10/10 (46), diff -1 to first largest (vocabulary). */
  const tue = P.generateDay(a1, 0, "2026-09-08", 45);
  eq("Tue phase0 skills", tue.tasks.map((t) => t.skill), ["vocabulary", "listening", "grammar", "reading"]);
  /* Weights 20/20/15/15 of 70: raw 7.14/7.14/5.36/5.36, leftover to grammar
     (first of the tied .36 fractions) → [12,12,11,10]. */
  eq("Tue phase0 minutes", tue.tasks.map((t) => t.minutes), [12, 12, 11, 10]);

  /* Deterministic: same inputs twice give identical output. */
  eq("generateDay deterministic", P.generateDay(a1, 0, "2026-09-07", 45), P.generateDay(a1, 0, "2026-09-07", 45));

  /* IELTS phase 4 (index 3): lead rotates [listening,reading,speaking,writing][epoch%4].
     Mon epoch%4 = 3 -> writing, then listening, reading from the rotation list.
     Weights vocab 5 / writing 20 / listening 25 / reading 25 of 75 at 45m:
     5-min floor each, 25 spare → raw 1.67/6.67/8.33/8.33, floors sum 23,
     the 2 leftovers go to the tied .67 fractions (vocabulary first, then
     writing) → adds 2/7/8/8 → [7,12,13,13]. */
  const ielts = P.byId("ielts");
  const imon = P.generateDay(ielts, 3, "2026-09-07", 45);
  eq("IELTS phase4 Mon skills", imon.tasks.map((t) => t.skill), ["vocabulary", "writing", "listening", "reading"]);
  eq("IELTS phase4 Mon minutes", imon.tasks.map((t) => t.minutes), [7, 12, 13, 13]);
  /* Tue epoch%4 = 0 -> listening, then reading, speaking. */
  const itue = P.generateDay(ielts, 3, "2026-09-08", 45);
  eq("IELTS phase4 Tue lead listening", itue.tasks[1] && itue.tasks[1].skill, "listening");
  ok("IELTS phase4 Tue vocabulary first", itue.tasks[0].skill === "vocabulary");
});

runCase("generateDay properties across catalog", () => {
  const dates = ["2026-09-07", "2026-09-08", "2026-09-09", "2026-09-10", "2026-09-11", "2026-09-12"];
  P.ROADMAPS.forEach((rm) => {
    for (let ph = 0; ph < 4; ph++) {
      dates.forEach((d) => {
        [30, 45, 60].forEach((mins) => {
          const day = P.generateDay(rm, ph, d, mins);
          const skills = day.tasks.map((t) => t.skill);
          const tag = rm.id + " phase" + ph + " " + d + " @" + mins;
          ok(tag + ": 4 tasks", day.tasks.length === 4);
          ok(tag + ": sunday false", day.sunday === false);
          ok(tag + ": vocabulary first", skills[0] === "vocabulary");
          ok(tag + ": distinct skills", new Set(skills).size === 4);
          eq(tag + ": minutes sum", day.tasks.reduce((s, t) => s + t.minutes, 0), mins);
          ok(tag + ": every task >=5 min", day.tasks.every((t) => t.minutes >= 5));
          ok(tag + ": urls empty", day.tasks.every((t) => t.url === ""));
          ok(tag + ": resources present", day.tasks.every((t) => typeof t.resourceName === "string" && t.resourceName.length > 0));
        });
      });
    }
  });
});

/* ── allocateMinutes robustness (via generateDay) ─────────────────── */
runCase("generateDay minute totals stay sane for any positive total", () => {
  const rm = P.byId("b2-c1");
  [1, 19, 20, 30, 45, 60].forEach((total) => {
    const day = P.generateDay(rm, 1, "2026-09-08", total);
    const mins = day.tasks.map((t) => t.minutes);
    eq("total " + total + ": minutes sum to total", mins.reduce((a, b) => a + b, 0), total);
    ok("total " + total + ": no task negative", mins.every((m) => m >= 0));
    if (total >= 20) ok("total " + total + ": every task >= 5 min", mins.every((m) => m >= 5));
    eq("total " + total + ": still 4 tasks, vocabulary first",
      [day.tasks.length, day.tasks[0].skill], [4, "vocabulary"]);
  });
  /* Tiny totals: the even floor (total/4) means nobody is forced to 5.
     At total 1 the single spare minute follows the weights (reading 25 of
     60, the largest fraction) → [0,0,0,1] for [vocabulary, speaking,
     grammar, reading]. */
  eq("total 1 literal minutes", P.generateDay(rm, 1, "2026-09-08", 1).tasks.map((t) => t.minutes), [0, 0, 0, 1]);
  eq("total 20 literal minutes", P.generateDay(rm, 1, "2026-09-08", 20).tasks.map((t) => t.minutes), [5, 5, 5, 5]);
});

/* ── dayComplete / streak ─────────────────────────────────────────── */
runCase("dayComplete", () => {
  ok("dayComplete null false", P.dayComplete(null) === false);
  ok("dayComplete empty false", P.dayComplete({}) === false);
  ok("dayComplete 4 tasks true", P.dayComplete(completeEntry()) === true);
  ok("dayComplete 3 tasks false", P.dayComplete({ tasksDone: ["a", "b", "c"], minutes: 45 }) === false);
  ok("dayComplete rest true", P.dayComplete({ tasksDone: [], minutes: 0, rest: true }) === true);
  ok("dayComplete checkin true", P.dayComplete({ tasksDone: [], minutes: 0, checkin: true }) === true);
});

runCase("streak", () => {
  /* 3 consecutive complete days ending today (third case below uses a Sunday gap before Monday). */
  eq("streak 3 ending today",
    P.streak(handProgress({
      "2026-09-07": completeEntry(), "2026-09-08": completeEntry(), "2026-09-09": completeEntry(),
    }), "2026-09-09"), 3);
  eq("streak stops at a gap",
    P.streak(handProgress({
      "2026-09-08": completeEntry(), "2026-09-09": completeEntry(),
    }), "2026-09-09"), 2);
  eq("streak alive through yesterday when today incomplete",
    P.streak(handProgress({
      "2026-09-07": completeEntry(), "2026-09-08": completeEntry(),
    }), "2026-09-09"), 2);
  eq("streak rest day counts",
    P.streak(handProgress({
      "2026-09-07": completeEntry(), "2026-09-08": completeEntry(),
      "2026-09-09": { tasksDone: [], minutes: 0, rest: true },
    }), "2026-09-09"), 3);
  eq("streak Sunday without check-in breaks",
    P.streak(handProgress({
      "2026-09-05": completeEntry(), "2026-09-07": completeEntry(),
    }), "2026-09-07"), 1);
  eq("streak Sunday with check-in counts",
    P.streak(handProgress({
      "2026-09-04": completeEntry(), "2026-09-05": completeEntry(),
      "2026-09-06": { tasksDone: [], minutes: 0, checkin: true },
      "2026-09-07": completeEntry(),
    }), "2026-09-07"), 4);
  eq("streak null progress 0", P.streak(null, "2026-09-07"), 0);
  eq("streak empty progress 0", P.streak(handProgress({}), "2026-09-07"), 0);
  eq("streak today incomplete before start 0",
    P.streak(handProgress({}, { startedAt: "2026-09-07" }), "2026-09-07"), 0);
  eq("streak first day complete 1",
    P.streak(handProgress({ "2026-09-07": completeEntry() }, { startedAt: "2026-09-07" }), "2026-09-07"), 1);
});

/* ── weekRestLeft ─────────────────────────────────────────────────── */
runCase("weekRestLeft", () => {
  /* Week of Sun 2026-09-13 runs Mon 2026-09-07 .. Sun 2026-09-13. */
  eq("weekRestLeft no rest = 1", P.weekRestLeft(handProgress({}), "2026-09-13"), 1);
  eq("weekRestLeft rest on Monday viewed Sunday = 0",
    P.weekRestLeft(handProgress({ "2026-09-07": { tasksDone: [], minutes: 0, rest: true } }), "2026-09-13"), 0);
  eq("weekRestLeft rest last week viewed Sunday = 1",
    P.weekRestLeft(handProgress({ "2026-09-05": { tasksDone: [], minutes: 0, rest: true } }), "2026-09-13"), 1);
  eq("weekRestLeft rest on the Sunday itself = 0",
    P.weekRestLeft(handProgress({ "2026-09-13": { tasksDone: [], minutes: 0, rest: true } }), "2026-09-13"), 0);
  eq("weekRestLeft viewed Monday: Sunday rest was last week = 1",
    P.weekRestLeft(handProgress({ "2026-09-13": { tasksDone: [], minutes: 0, rest: true } }), "2026-09-14"), 1);
  eq("weekRestLeft null progress = 1", P.weekRestLeft(null, "2026-09-13"), 1);
});

/* ── phaseIndexFor ────────────────────────────────────────────────── */
runCase("phaseIndexFor", () => {
  const rm = P.byId("a1-a2"); /* 100h @60 = 100 study days */
  const build = (n, makeEntry) => {
    const days = {};
    let cur = Date.UTC(2026, 8, 7);
    for (let i = 0; i < n; i++) {
      days[utcKey(new Date(cur))] = makeEntry();
      cur += 86400000;
    }
    return { roadmapId: "a1-a2", startedAt: "2026-09-07", dailyMinutes: 60, days, restDaysUsed: 0 };
  };
  eq("phaseIndexFor 0 done = 0", P.phaseIndexFor(rm, build(0, completeEntry)), 0);
  eq("phaseIndexFor 25 of 100 done = 1", P.phaseIndexFor(rm, build(25, completeEntry)), 1);
  eq("phaseIndexFor 50 of 100 done = 2", P.phaseIndexFor(rm, build(50, completeEntry)), 2);
  eq("phaseIndexFor 100 of 100 done = 3 (clamped)", P.phaseIndexFor(rm, build(100, completeEntry)), 3);
  /* Check-in-only days no longer count toward phase progress (fix round):
     only days with all four tasks done are completed study days. */
  eq("phaseIndexFor check-in-only entries do not count",
    P.phaseIndexFor(rm, build(25, () => ({ tasksDone: [], minutes: 0, checkin: true }))), 0);
  eq("phaseIndexFor rest entries do not advance",
    P.phaseIndexFor(rm, build(25, () => ({ tasksDone: [], minutes: 0, rest: true }))), 0);
  eq("phaseIndexFor null roadmap = 0", P.phaseIndexFor(null, build(25, completeEntry)), 0);
  eq("phaseIndexFor null progress = 0", P.phaseIndexFor(rm, null), 0);
});

/* ── newProgress / transforms ─────────────────────────────────────── */
runCase("newProgress", () => {
  eq("newProgress shape", P.newProgress("a1-a2", 60, "2026-09-07"),
    { roadmapId: "a1-a2", startedAt: "2026-09-07", dailyMinutes: 60, days: {}, restDaysUsed: 0 });
  eq("newProgress bad minutes -> 45", P.newProgress("a1-a2", 99, "2026-09-07").dailyMinutes, 45);
  eq("newProgress missing minutes -> 45", P.newProgress("a1-a2", undefined, "2026-09-07").dailyMinutes, 45);
  eq("newProgress 30 kept", P.newProgress("a1-a2", 30, "2026-09-07").dailyMinutes, 30);
  eq("newProgress 45 kept", P.newProgress("a1-a2", 45, "2026-09-07").dailyMinutes, 45);
});

runCase("markTaskDone immutability and minutes", () => {
  const base = { roadmapId: "a1-a2", startedAt: "2026-09-07", dailyMinutes: 45, days: {}, restDaysUsed: 0 };
  const p1 = P.markTaskDone(base, "2026-09-07", "vocabulary");
  eq("markTaskDone input unchanged (days still empty)", base.days, {});
  ok("markTaskDone returns a new object", p1 !== base);
  eq("markTaskDone one task", p1.days["2026-09-07"].tasksDone, ["vocabulary"]);
  eq("markTaskDone minutes 0 before 4 tasks", p1.days["2026-09-07"].minutes, 0);

  const p1dup = P.markTaskDone(p1, "2026-09-07", "vocabulary");
  eq("markTaskDone duplicate is a union (no dup)", p1dup.days["2026-09-07"].tasksDone, ["vocabulary"]);
  eq("markTaskDone duplicate minutes still 0", p1dup.days["2026-09-07"].minutes, 0);

  const p3 = P.markTaskDone(P.markTaskDone(p1dup, "2026-09-07", "listening"), "2026-09-07", "reading");
  eq("markTaskDone three tasks minutes 0", p3.days["2026-09-07"].minutes, 0);
  eq("markTaskDone earlier object unchanged", p1.days["2026-09-07"].tasksDone, ["vocabulary"]);

  const p4 = P.markTaskDone(p3, "2026-09-07", "speaking");
  eq("markTaskDone four tasks", p4.days["2026-09-07"].tasksDone, ["vocabulary", "listening", "reading", "speaking"]);
  eq("markTaskDone minutes set at 4 (= progress dailyMinutes)", p4.days["2026-09-07"].minutes, 45);
  eq("markTaskDone p3 still 0 minutes", p3.days["2026-09-07"].minutes, 0);

  const p4b = P.markTaskDone(p3, "2026-09-07", "speaking", 60);
  eq("markTaskDone minutes uses explicit dailyMinutesForEntry at 4", p4b.days["2026-09-07"].minutes, 60);

  /* Unknown task ids are ignored (fix round): four bogus marks must not
     complete a day. Only real skill ids from SKILLS may be recorded. */
  let px = base;
  ["x", "y", "z", "w"].forEach((id) => { px = P.markTaskDone(px, "2026-09-07", id); });
  eq("markTaskDone unknown ids ignored", px.days["2026-09-07"] ? px.days["2026-09-07"].tasksDone : [], []);
  ok("markTaskDone unknown ids leave day incomplete", P.dayComplete(px.days["2026-09-07"]) === false);
});

runCase("markRest / markCheckin / withDailyMinutes", () => {
  const base = { roadmapId: "a1-a2", startedAt: "2026-09-07", dailyMinutes: 45, days: {}, restDaysUsed: 0 };
  const r = P.markRest(base, "2026-09-07");
  ok("markRest returns a new object", r !== base);
  eq("markRest entry shape", r.days["2026-09-07"], { tasksDone: [], minutes: 0, rest: true });
  eq("markRest restDaysUsed +1", r.restDaysUsed, 1);
  eq("markRest input unchanged", base, { roadmapId: "a1-a2", startedAt: "2026-09-07", dailyMinutes: 45, days: {}, restDaysUsed: 0 });
  const r2 = P.markRest(r, "2026-09-08");
  eq("markRest restDaysUsed accumulates", r2.restDaysUsed, 2);

  /* Idempotence (fix round): resting an already-rested day, or a day that
     is already complete, changes nothing — no double-count, no overwrite. */
  const rAgain = P.markRest(r, "2026-09-07");
  eq("markRest same day twice: restDaysUsed stays 1", rAgain.restDaysUsed, 1);
  eq("markRest same day twice: entry unchanged", rAgain.days["2026-09-07"], { tasksDone: [], minutes: 0, rest: true });
  const doneBase = P.markTaskDone(P.markTaskDone(P.markTaskDone(P.markTaskDone(base, "2026-09-07", "vocabulary"), "2026-09-07", "listening"), "2026-09-07", "reading"), "2026-09-07", "speaking");
  const rOnDone = P.markRest(doneBase, "2026-09-07");
  eq("markRest on complete day: tasks kept", rOnDone.days["2026-09-07"].tasksDone, ["vocabulary", "listening", "reading", "speaking"]);
  ok("markRest on complete day: no rest flag written", rOnDone.days["2026-09-07"].rest !== true);
  eq("markRest on complete day: restDaysUsed stays 0", rOnDone.restDaysUsed, 0);

  const withTask = P.markTaskDone(base, "2026-09-06", "vocabulary");
  const c = P.markCheckin(withTask, "2026-09-06");
  eq("markCheckin keeps tasksDone", c.days["2026-09-06"].tasksDone, ["vocabulary"]);
  eq("markCheckin sets checkin", c.days["2026-09-06"].checkin, true);
  eq("markCheckin keeps minutes as-is (0)", c.days["2026-09-06"].minutes, 0);
  ok("markCheckin returns a new object", c !== withTask);
  ok("markCheckin input entry has no checkin", !withTask.days["2026-09-06"].checkin);

  const c2 = P.markCheckin(base, "2026-09-06");
  eq("markCheckin fresh entry", c2.days["2026-09-06"], { tasksDone: [], minutes: 0, checkin: true });

  const w = P.withDailyMinutes(base, 60);
  eq("withDailyMinutes 60", w.dailyMinutes, 60);
  ok("withDailyMinutes returns a new object", w !== base);
  eq("withDailyMinutes input unchanged", base.dailyMinutes, 45);
  eq("withDailyMinutes invalid -> 45", P.withDailyMinutes(base, 99).dailyMinutes, 45);
  eq("withDailyMinutes 30 kept", P.withDailyMinutes(base, 30).dailyMinutes, 30);
});

/* ── summary ──────────────────────────────────────────────────────── */
runCase("summary", () => {
  const prog = {
    roadmapId: "a1-a2", startedAt: "2026-09-07", dailyMinutes: 60,
    days: {
      "2026-09-07": completeEntry(),
      "2026-09-08": completeEntry(),
      "2026-09-09": { tasksDone: [], minutes: 0, rest: true },
    },
    restDaysUsed: 1,
  };
  /* a1-a2 100h @60 = 100 study days; finish from Mon 2026-09-07 is 2026-12-31. */
  eq("summary at Mon 2026-09-14 (whole object, spec order)", P.summary(prog, "2026-09-14"), {
    streak: 0,          /* Mon 14 missing, Sun 13 has no check-in */
    dayNumber: 7,       /* 1 + non-Sundays in (07,14]: 08,09,10,11,12,14 */
    totalDays: 100,
    phaseIndex: 0,      /* 2 task-complete days of 100 */
    weekNumber: 2,      /* floor(7/7)+1 */
    restLeft: 1,        /* rest on 09 was last Mon-Sun week */
    finishKey: "2026-12-31",
    doneDays: 3,        /* 07, 08 complete + 09 rest */
  });
  eq("summary dayNumber on Sun 2026-09-13", P.summary(prog, "2026-09-13").dayNumber, 6);
  eq("summary weekNumber on Sun 2026-09-13", P.summary(prog, "2026-09-13").weekNumber, 1);
  eq("summary dayNumber on start day", P.summary(prog, "2026-09-07").dayNumber, 1);
  eq("summary dayNumber before start is 1", P.summary(prog, "2026-09-01").dayNumber, 1);
  eq("summary totalDays", P.summary(prog, "2026-09-09").totalDays, 100);
  eq("summary finishKey", P.summary(prog, "2026-09-09").finishKey, "2026-12-31");

  const nullSum = P.summary(null, "2026-09-07");
  eq("summary null streak 0", nullSum.streak, 0);
  eq("summary null totalDays 0", nullSum.totalDays, 0);
  eq("summary null finishKey null", nullSum.finishKey, null);
  eq("summary null doneDays 0", nullSum.doneDays, 0);

  const unknown = P.summary({ roadmapId: "nope", startedAt: "2026-09-07", dailyMinutes: 45, days: {}, restDaysUsed: 0 }, "2026-09-07");
  eq("summary unknown roadmap totalDays 0", unknown.totalDays, 0);
  eq("summary unknown roadmap finishKey null", unknown.finishKey, null);
});

/* ── summary weekNumber: Monday-based weeks (fix round) ──────────── */
runCase("summary weekNumber counts Mon–Sun weeks from the start week", () => {
  /* Started Wednesday 2026-09-09: its week is Mon 07 – Sun 13, so the
     Sunday still belongs to week 1 and Monday 14 opens week 2 (the old
     start-date +7 basis called 13 and 14 both week 1 on some paths and
     flipped mid-week on others). */
  const prog = { roadmapId: "a1-a2", startedAt: "2026-09-09", dailyMinutes: 45, days: {}, restDaysUsed: 0 };
  eq("weekNumber on starting Wednesday", P.summary(prog, "2026-09-09").weekNumber, 1);
  eq("weekNumber on Sunday of start week", P.summary(prog, "2026-09-13").weekNumber, 1);
  eq("weekNumber on Monday of next week", P.summary(prog, "2026-09-14").weekNumber, 2);
  eq("weekNumber on Sunday of next week", P.summary(prog, "2026-09-20").weekNumber, 2);
  eq("weekNumber two Mondays on", P.summary(prog, "2026-09-21").weekNumber, 3);
});

/* ── Catalog data sanity ──────────────────────────────────────────── */
runCase("roadmap catalog data", () => {
  eq("7 roadmaps", P.ROADMAPS.length, 7);
  eq("roadmap ids in order", P.ROADMAPS.map((r) => r.id),
    ["a1-a2", "a2-b1", "b1-b2", "b2-c1", "c1-c2", "ielts", "work"]);

  const meta = {};
  P.ROADMAPS.forEach((r) => { meta[r.id] = { title: r.title, badge: r.badge, kind: r.kind, fromLevel: r.fromLevel, estimatedHours: r.estimatedHours }; });
  eq("roadmap meta literals", meta, {
    "a1-a2": { title: "Elementary", badge: "A1 → A2", kind: "level", fromLevel: "A1", estimatedHours: 100 },
    "a2-b1": { title: "Intermediate", badge: "A2 → B1", kind: "level", fromLevel: "A2", estimatedHours: 175 },
    "b1-b2": { title: "Upper-intermediate", badge: "B1 → B2", kind: "level", fromLevel: "B1", estimatedHours: 175 },
    "b2-c1": { title: "Advanced", badge: "B2 → C1", kind: "level", fromLevel: "B2", estimatedHours: 200 },
    "c1-c2": { title: "Proficient", badge: "C1 → C2", kind: "level", fromLevel: "C1", estimatedHours: 250 },
    "ielts": { title: "IELTS Boost", badge: "B1+ → Band 6.0-7.5", kind: "exam", fromLevel: "B1", estimatedHours: 120 },
    "work": { title: "Work English", badge: "B1 → B2 · Work", kind: "work", fromLevel: "B1", estimatedHours: 90 },
  });

  const splits = {};
  P.ROADMAPS.forEach((r) => { splits[r.id] = r.skillSplit; });
  eq("skillSplit literals", splits, {
    "a1-a2": { listening: 20, reading: 15, speaking: 20, writing: 10, vocabulary: 20, grammar: 15 },
    "a2-b1": { listening: 20, reading: 20, speaking: 20, writing: 15, vocabulary: 15, grammar: 10 },
    "b1-b2": { listening: 20, reading: 20, speaking: 20, writing: 20, vocabulary: 10, grammar: 10 },
    "b2-c1": { listening: 20, reading: 25, speaking: 20, writing: 20, vocabulary: 10, grammar: 5 },
    "c1-c2": { listening: 15, reading: 30, speaking: 20, writing: 25, vocabulary: 5, grammar: 5 },
    "ielts": { listening: 25, reading: 25, speaking: 20, writing: 20, vocabulary: 5, grammar: 5 },
    "work": { listening: 20, reading: 15, speaking: 30, writing: 20, vocabulary: 10, grammar: 5 },
  });

  const skillIds = ["listening", "reading", "speaking", "writing", "vocabulary", "grammar"];
  P.ROADMAPS.forEach((r) => {
    const tag = r.id;
    ok(tag + ": unique id present", typeof r.id === "string" && r.id.length > 0);
    eq(tag + ": split sums 100", skillIds.reduce((s, k) => s + r.skillSplit[k], 0), 100);
    eq(tag + ": 4 phases", r.phases.length, 4);
    eq(tag + ": phase pct quarters", r.phases.map((p) => p.pct), [[0, 25], [25, 50], [50, 75], [75, 100]]);
    ok(tag + ": phase leadSkills valid", r.phases.every((p) => skillIds.includes(p.leadSkill)));
    ok(tag + ": phase names/focus present", r.phases.every((p) => p.name && p.focus));
    eq(tag + ": 3 outcomes", r.outcomes.length, 3);
    ok(tag + ": outcomes non-empty strings", r.outcomes.every((o) => typeof o === "string" && o.length > 0));
    ok(tag + ": promise non-empty", typeof r.promise === "string" && r.promise.length > 0);
    skillIds.forEach((sk) => {
      const list = r.resources[sk];
      ok(tag + "/" + sk + ": exactly 2 resources", Array.isArray(list) && list.length === 2);
      ok(tag + "/" + sk + ": urls always empty", list.every((x) => x.url === ""));
      ok(tag + "/" + sk + ": name/note present", list.every((x) => x.name && x.note));
    });
  });

  eq("unique roadmap ids", new Set(P.ROADMAPS.map((r) => r.id)).size, 7);

  /* Spot-checked resource names (transcribed catalog). */
  eq("a1-a2 listening resources", P.byId("a1-a2").resources.listening.map((x) => x.name),
    ["VOA Learning English", "StorylineOnline"]);
  eq("a2-b1 listening resources", P.byId("a2-b1").resources.listening.map((x) => x.name),
    ["VOA Learning English", "Randall's ESL Cyber Listening Lab"]);
  eq("b1-b2 listening resources", P.byId("b1-b2").resources.listening.map((x) => x.name),
    ["BBC Learning English", "TED Talks"]);
  eq("ielts speaking resources", P.byId("ielts").resources.speaking.map((x) => x.name),
    ["IELTS Liz", "IELTS Buddy"]);
  eq("work vocabulary resources", P.byId("work").resources.vocabulary.map((x) => x.name),
    ["Cambridge Dictionary", "Tatoeba"]);

  /* A1-A2 is American-only: no BBC anywhere in its resources. */
  ok("a1-a2 resources contain no BBC",
    JSON.stringify(P.byId("a1-a2").resources).indexOf("BBC") === -1);

  /* Promises transcribed from the spec. */
  eq("a1-a2 promise", P.byId("a1-a2").promise,
    "Speak, understand, and read about your daily life in clear American English — from your first sentences to real conversations.");
  eq("b1-b2 promise", P.byId("b1-b2").promise,
    "Discuss familiar and new topics fluently, follow fast speech, and write clear, detailed English for work and study.");
  eq("b1-b2 outcomes", P.byId("b1-b2").outcomes, [
    "Follow fast speech and news in context.",
    "Write clear emails and short essays.",
    "Hold a 10-minute conversation without translating first.",
  ]);
  eq("ielts outcomes", P.byId("ielts").outcomes, [
    "Pick Academic or General Training on day one and keep it.",
    "Know every task format and its timing.",
    "Practise under real exam timing every week.",
  ]);
  eq("work outcomes", P.byId("work").outcomes, [
    "Introduce yourself and your work clearly.",
    "Run a meeting and write a clear professional email.",
    "Answer interview questions with STAR stories.",
  ]);

  /* Phase leads transcribed from the spec. */
  eq("a1-a2 phase leads", P.byId("a1-a2").phases.map((p) => p.leadSkill),
    ["listening", "speaking", "reading", "writing"]);
  eq("b2-c1 phase leads", P.byId("b2-c1").phases.map((p) => p.leadSkill),
    ["reading", "speaking", "writing", "listening"]);
  eq("c1-c2 phase leads", P.byId("c1-c2").phases.map((p) => p.leadSkill),
    ["reading", "listening", "speaking", "writing"]);
  eq("ielts phase leads", P.byId("ielts").phases.map((p) => p.leadSkill),
    ["listening", "writing", "speaking", "reading"]);
  eq("work phase leads", P.byId("work").phases.map((p) => p.leadSkill),
    ["speaking", "listening", "writing", "speaking"]);

  /* No Arabic script in the catalog. */
  ok("no Arabic script in ROADMAPS", !/[\u0600-\u06FF]/.test(JSON.stringify(P.ROADMAPS)));

  /* paths.js itself: no web-storage/database touches. */
  const src = fs.readFileSync(PATHS_PATH, "utf8");
  ok("paths.js has no localStorage string", src.indexOf("localStorage") === -1);
  ok("paths.js has no sessionStorage string", src.indexOf("sessionStorage") === -1);
  ok("paths.js has no indexedDB string", src.indexOf("indexedDB") === -1);
});

console.log(failed ? `paths FAILED: ${failed}/${cases}` : `paths OK (${cases} checks)`);
process.exit(failed ? 1 : 0);
