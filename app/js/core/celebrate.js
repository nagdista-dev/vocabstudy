/* core/celebrate.js — celebrations worth noticing, detected quietly.
   ------------------------------------------------------------------
   Detection only: this module records what just happened (a word
   reaching box 6, a streak threshold, the daily goal, a perfect
   round) and hands it to the screens that render it — Home for
   streak/goal, the session summary for box 6, the first Learn
   session and perfect rounds. It never draws anything itself.

     VS.celebrate.enabled()      → celebrations are not switched off
     VS.celebrate.boot()         → seed flags silently on upgrade
     VS.celebrate.reseed()       → advance flags silently (import/merge)
     VS.celebrate.onGrade(ev)    → collect a grade: { id, beforeBox, afterBox, goalBefore }
     VS.celebrate.onUndo(id)     → drop a pending box-6 word
     VS.celebrate.noteLearnDone() → queue a finished Learn session
     VS.celebrate.notePerfect({ kind, count })
     VS.celebrate.claimHome()    → { goalJustDone, streakHit } (once each)
     VS.celebrate.claimSession() → { tier, lines } for the summary, or null
     VS.celebrate.detect(p, n, list) → highest threshold crossed (pure)

   Flags live in VS.store._state().celebrated and are persisted
   through VS.store._save() — storage is owned by core/store.js.
   Every store access is guarded: the module loads and runs in node
   tests against a stubbed VS.store / VS.byId.
   ------------------------------------------------------------------ */
(function () {
  "use strict";

  /* vs.js puts the namespace on window.VS; node tests stub a global
     VS. Resolve either, and never reach for VS.store at load time. */
  const VS = (typeof globalThis !== "undefined" && globalThis.VS) ||
    (typeof window !== "undefined" && window.VS) || {};
  try { if (typeof globalThis !== "undefined" && !globalThis.VS) globalThis.VS = VS; } catch (e) { /* frozen global */ }
  try { if (typeof window !== "undefined" && !window.VS) window.VS = VS; } catch (e) { /* frozen window */ }

  const STREAK = [3, 7, 30, 60, 100, 365];
  const PERFECT_KINDS = new Set(["quiz", "recall", "spell", "speak"]);
  const SMALL_CAP = 3;

  /* In-memory only: what happened in this visit, not yet shown. */
  const queue = { box6: new Set(), perfect: null, streakHit: 0, goalHit: false, learnDone: false };
  const seenPerfect = new Set();

  const num = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };

  function store() {
    try { return VS.store || null; } catch (e) { return null; }
  }

  function state() {
    const s = store();
    if (!s || s._state == null) return null;
    try {
      const st = typeof s._state === "function" ? s._state() : s._state;
      return st && typeof st === "object" ? st : null;
    } catch (e) { return null; }
  }

  function save() {
    const s = store();
    if (s && typeof s._save === "function") {
      try { s._save(); } catch (e) { /* a failed save must not break studying */ }
    }
  }

  function settingsSafe() {
    const s = store();
    if (!s || !s.settings) return null;
    try {
      const set = typeof s.settings === "function" ? s.settings() : s.settings;
      return set && typeof set === "object" ? set : null;
    } catch (e) { return null; }
  }

  function totalsSafe() {
    const s = store();
    if (!s || !s.totals) return {};
    try {
      const t = typeof s.totals === "function" ? s.totals() : s.totals;
      return t && typeof t === "object" ? t : {};
    } catch (e) { return {}; }
  }

  function todayStr() {
    try {
      if (typeof VS.todayKey === "function") {
        const v = VS.todayKey();
        if (v) return String(v);
      }
    } catch (e) { /* fall through to the local date */ }
    try {
      if (typeof VS.dateKey === "function") {
        const v = VS.dateKey(new Date());
        if (v) return String(v);
      }
    } catch (e) { /* fall through to the local date */ }
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") +
      "-" + String(d.getDate()).padStart(2, "0");
  }

  function byIdSafe() {
    try { return VS.byId && typeof VS.byId === "object" ? VS.byId : {}; } catch (e) { return {}; }
  }

  /* ── Flags (persisted) ─────────────────────────────────────────── */

  function defaultFlags() {
    return { v: 1, streak: 0, goalDate: "", smallDate: "", smallCount: 0,
             firstLearn: false, box6Date: "", mediumDate: "", lastSeen: "" };
  }

  function fillMissing(f) {
    if (f.streak == null) f.streak = 0;
    if (f.goalDate == null) f.goalDate = "";
    if (f.smallDate == null) f.smallDate = "";
    if (f.smallCount == null || !Number.isFinite(Number(f.smallCount))) f.smallCount = 0;
    if (f.firstLearn == null) f.firstLearn = false;
    if (f.box6Date == null) f.box6Date = "";
    if (f.mediumDate == null) f.mediumDate = "";
    if (f.lastSeen == null) f.lastSeen = "";
  }

  function flagsFrom(st) {
    const f = st && st.celebrated;
    return f && typeof f === "object" && !Array.isArray(f) ? f : null;
  }

  /** The live flags object, created (in state, unsaved) when absent. */
  function flags() {
    const st = state();
    if (!st) return null;
    let f = flagsFrom(st);
    if (!f) {
      f = defaultFlags();
      try { st.celebrated = f; } catch (e) { return null; }
      return f;
    }
    fillMissing(f);
    if (f.v == null) f.v = 1;
    return f;
  }

  /** The flags as they are, without creating anything (read-only paths). */
  function existingFlags() {
    const st = state();
    return st ? flagsFrom(st) : null;
  }

  function clearQueue() {
    queue.box6.clear();
    queue.perfect = null;
    queue.streakHit = 0;
    queue.goalHit = false;
    queue.learnDone = false;
  }

  /* ── Thresholds ────────────────────────────────────────────────── */

  function highestAtOrBelow(n, list) {
    const arr = Array.isArray(list) && list.length ? list : STREAK;
    const at = num(n);
    let best = 0;
    arr.forEach((raw) => {
      const v = Number(raw);
      if (Number.isFinite(v) && v <= at && v > best) best = v;
    });
    return best;
  }

  /** Highest threshold crossed going from prev to now (0 when none). Pure. */
  function detect(prev, now, list) {
    const from = num(prev), to = num(now);
    if (!(to > from)) return 0;
    const arr = Array.isArray(list) && list.length ? list : STREAK;
    let best = 0;
    arr.forEach((raw) => {
      const v = Number(raw);
      if (Number.isFinite(v) && v > from && v <= to && v > best) best = v;
    });
    return best;
  }

  /* ── Live numbers ──────────────────────────────────────────────── */

  /** Streak for claiming: totals() is the live figure (0 once broken);
      the saved streak count is only a fallback when totals has none. */
  function claimStreak() {
    const raw = totalsSafe().streak;
    if (raw != null && Number.isFinite(Number(raw))) return Number(raw);
    const st = state();
    return st && st.streak ? num(st.streak.count) : 0;
  }

  /** Today's answered + met, taken from the saved today row as-is. */
  function stateTodaySum(st) {
    const td = st && st.today && typeof st.today === "object" ? st.today : null;
    return td ? num(td.answered) + num(td.met) : 0;
  }

  /** Today's answered + met for claiming: a saved row dated before
      today is yesterday's count, so it does not count — totals()
      (which zeroes a stale day) is the fallback. A row with no date
      is taken at face value. */
  function claimTodaySum() {
    const day = todayStr();
    const st = state();
    const td = st && st.today && typeof st.today === "object" ? st.today : null;
    if (td && (td.date == null || td.date === "" || td.date === day)) {
      return num(td.answered) + num(td.met);
    }
    const tt = totalsSafe().today;
    if (tt && typeof tt === "object" &&
        (tt.date == null || tt.date === "" || tt.date === day)) {
      return num(tt.answered) + num(tt.met);
    }
    return 0;
  }

  function dailyGoal() {
    const set = settingsSafe();
    return set ? num(set.dailyGoal) : 0;
  }

  function goalReachedToday() {
    const target = dailyGoal();
    return target > 0 && claimTodaySum() >= target;
  }

  function validBox6Ids() {
    const byId = byIdSafe();
    return Array.from(queue.box6).filter((id) => {
      try { if (!byId[id]) return false; } catch (e) { return false; }
      try {
        const s = store();
        if (s && typeof s.word === "function") {
          const entry = s.word(id);
          if (entry && entry.box != null) return num(entry.box) >= 6;
        }
      } catch (e) { /* fall back to existence-only */ }
      return true;
    });
  }

  /* ── On/off ────────────────────────────────────────────────────── */

  function enabled() {
    return !celebrationsOff();
  }

  /** Explicitly switched off (the claimSession gate: a stub with no
      settings at all has not switched anything off). */
  function celebrationsOff() {
    const set = settingsSafe();
    return !!(set && set.celebrations === false);
  }

  /* ── Boot / reseed ─────────────────────────────────────────────── */

  /** Nothing is celebrated for progress made before this module existed:
      on first sight the flags are seeded from the live numbers, quietly. */
  function boot() {
    try {
      const s = store();
      if (!s) return;
      if (typeof s.loaded === "function") {
        let loaded = false;
        try { loaded = !!s.loaded(); } catch (e) { return; }
        if (!loaded) return;               // store still loading: seed nothing yet
      } else if (typeof s.loaded === "boolean" && !s.loaded) {
        return;
      }
      /* A stub without loaded() has no load still in flight;
         the real store always provides it. */
      const st = state();
      if (!st) return;
      const day = todayStr();
      const current = flagsFrom(st);
      if (!current || current.v !== 1 || !current.lastSeen) {
        let live = 0, started = 0;
        try {
          const t = totalsSafe();
          live = num(t.streak);
          started = num(t.started);
        } catch (e) { /* totalsSafe already guards; seeding uses 0 */ }
        const seeded = defaultFlags();
        seeded.streak = live;
        seeded.firstLearn = started > 0;
        if (goalReachedToday()) seeded.goalDate = day;
        seeded.lastSeen = day;
        st.celebrated = seeded;
        save();
        return;
      }
      fillMissing(current);
      current.lastSeen = day;
      save();
    } catch (e) { /* boot must never stop the app opening */ }
  }

  /** After an import/merge/reset: advance the flags past whatever the
      imported state already reached, and drop anything queued. */
  function reseed() {
    try {
      const f = flags();
      if (!f) { clearQueue(); return; }
      const t = totalsSafe();
      f.streak = Math.max(num(f.streak), num(t.streak));
      if (num(t.started) > 0) f.firstLearn = true;
      if (goalReachedToday()) f.goalDate = todayStr();
      f.v = 1;
      clearQueue();
      save();
    } catch (e) { /* never throw into an import */ }
  }

  /* ── Collecting (called from the grade funnel) ─────────────────── */

  /**
   * One grade just happened. ev = { id, beforeBox, afterBox, goalBefore }.
   * Collects only — flags are stamped later by claimHome(), so an undo
   * in between can still take a box-6 word back. O(1), never throws.
   */
  function onGrade(ev) {
    try {
      if (!ev || typeof ev !== "object") return;
      if (ev.afterBox >= 6 && ev.beforeBox < 6 && ev.id != null && ev.id !== "") {
        queue.box6.add(ev.id);
      }
      const st = state();
      /* Streak: the saved streak count is the figure the grade just moved. */
      let curRaw = st && st.streak ? st.streak.count : undefined;
      if (curRaw == null || !Number.isFinite(Number(curRaw))) {
        curRaw = totalsSafe().streak;
      }
      const hit = highestAtOrBelow(curRaw);
      if (hit > 0) {
        const f = existingFlags();
        const stamped = f ? num(f.streak) : 0;
        if (hit > stamped && hit > queue.streakHit) queue.streakHit = hit;
      }
      /* Daily goal: crossed between goalBefore and after this grade. */
      const target = dailyGoal();
      if (target > 0 && ev.goalBefore < target && stateTodaySum(st) >= target) {
        queue.goalHit = true;
      }
    } catch (e) { /* collecting must never break a grade */ }
  }

  function onUndo(id) {
    try {
      queue.box6.delete(id);
      if (queue.streakHit) {
        const st = state();
        const currentStreak = st && st.streak ? num(st.streak.count) : 0;
        if (currentStreak < num(queue.streakHit)) queue.streakHit = 0;
      }
      if (queue.goalHit && !goalReachedToday()) queue.goalHit = false;
    } catch (e) { /* ignore */ }
  }

  /** A Learn session finished in this visit (queued in memory only). */
  function noteLearnDone() {
    try { queue.learnDone = true; } catch (e) { /* ignore */ }
  }

  /** A finished round with no mistakes. firstWins: one perfect round is
      queued at a time, and the same day/kind/count never queues twice. */
  function notePerfect(input) {
    try {
      if (!input || typeof input !== "object") return;
      const kind = input.kind;
      const count = num(input.count);
      if (!PERFECT_KINDS.has(kind) || count < 8) return;
      const key = todayStr() + ":" + kind + ":" + count;
      if (seenPerfect.has(key)) return;
      seenPerfect.add(key);
      if (queue.perfect) return;
      queue.perfect = { kind, count, key };
    } catch (e) { /* ignore */ }
  }

  /* ── Claiming (stamp the flags, once) ──────────────────────────── */

  /** Disabled: stamp silently so nothing fires later when re-enabled. */
  function advanceSilentHome(f) {
    const day = todayStr();
    let changed = false;
    if ((queue.goalHit || goalReachedToday()) && f.goalDate !== day) {
      f.goalDate = day;
      changed = true;
    }
    const candidate = Math.max(highestAtOrBelow(claimStreak()), num(queue.streakHit));
    if (candidate > num(f.streak)) {
      f.streak = candidate;
      changed = true;
    }
    queue.streakHit = 0;
    queue.goalHit = false;
    if (changed) save();
  }

  /**
   * Home: the daily goal (once a day) and streak thresholds (once each).
   * The queued streak hit counts even when totals() lags the grade that
   * crossed it — both figures are taken and the higher wins.
   */
  function claimHome() {
    const empty = { goalJustDone: false, streakHit: 0 };
    try {
      const f = flags();
      if (!f) return empty;
      if (!enabled()) {
        advanceSilentHome(f);
        return empty;
      }
      const day = todayStr();
      let changed = false;
      let goalJustDone = false;
      let streakHit = 0;
      if ((queue.goalHit || goalReachedToday()) && f.goalDate !== day) {
        f.goalDate = day;
        goalJustDone = true;
        changed = true;
      }
      const candidate = Math.max(highestAtOrBelow(claimStreak()), num(queue.streakHit));
      if (candidate > num(f.streak)) {
        f.streak = candidate;
        streakHit = candidate;
        changed = true;
      }
      queue.streakHit = 0;
      queue.goalHit = false;
      if (changed) save();
      return { goalJustDone, streakHit };
    } catch (e) { return empty; }
  }

  /**
   * Session summary: up to SMALL_CAP small lines a day, admitted by
   * priority — first Learn, then box-6 words aggregated, then a
   * perfect round — and displayed box6, firstLearn, perfect.
   * Lines the cap turns away stay queued for a later summary.
   */
  function claimSession() {
    try {
      const f = flags();
      if (!f) return null;
      const day = todayStr();
      const started = num(totalsSafe().started);

      if (celebrationsOff()) {
        let stamped = false;
        const ids = validBox6Ids();
        if (ids.length && f.box6Date !== day) {
          f.box6Date = day;
          stamped = true;
        }
        try { queue.box6.clear(); } catch (e) { /* ignore */ }
        if (!f.firstLearn && started > 0) {
          f.firstLearn = true;
          stamped = true;
        }
        queue.learnDone = false;
        if (queue.perfect) queue.perfect = null;
        if (stamped) save();
        return null;
      }

      let changed = false;
      if (f.smallDate !== day) {
        f.smallDate = day;
        f.smallCount = 0;
        changed = true;
      }

      const candidates = [];
      if (!f.firstLearn && started > 0 && queue.learnDone) {
        candidates.push({ type: "firstLearn", line: { kind: "firstLearn", count: 0, word: "" } });
      }
      const boxIds = validBox6Ids();
      if (boxIds.length && f.box6Date !== day) {
        const only = boxIds.length === 1 ? byIdSafe()[boxIds[0]] : null;
        candidates.push({
          type: "box6",
          ids: boxIds.slice(),
          line: { kind: "box6", count: boxIds.length, word: (only && only.word) || "" },
        });
      }
      if (queue.perfect) {
        candidates.push({
          type: "perfect",
          line: { kind: "perfect", count: queue.perfect.count, mode: queue.perfect.kind },
        });
      }

      const admitted = [];
      let firstLearnAdmitted = false;
      let perfectCount = 0;
      for (const cand of candidates) {
        if (num(f.smallCount) >= SMALL_CAP) break;
        admitted.push(cand);
        f.smallCount = num(f.smallCount) + 1;
        changed = true;
        if (cand.type === "box6") {
          f.box6Date = day;
          cand.ids.forEach((id) => queue.box6.delete(id));
        } else if (cand.type === "firstLearn") {
          f.firstLearn = true;
          queue.learnDone = false;
          firstLearnAdmitted = true;
        } else if (cand.type === "perfect") {
          queue.perfect = null;
          perfectCount = num(cand.line.count);
        }
      }

      const displayOrder = { box6: 0, firstLearn: 1, perfect: 2 };
      admitted.sort((a, b) => displayOrder[a.type] - displayOrder[b.type]);
      const lines = admitted.map((cand) => cand.line);

      let tier = (firstLearnAdmitted || perfectCount >= 20) ? 2 : 1;
      if (lines.length && tier === 2) {
        if ((f.mediumDate || "") === day) {
          tier = 1;
        } else {
          f.mediumDate = day;
          changed = true;
        }
      }
      if (changed) save();
      if (!lines.length) return null;
      return { tier, lines };
    } catch (e) { return null; }
  }

  VS.celebrate = {
    STREAK,
    detect,
    enabled,
    boot,
    reseed,
    onGrade,
    onUndo,
    noteLearnDone,
    notePerfect,
    claimHome,
    claimSession,
  };
})();
