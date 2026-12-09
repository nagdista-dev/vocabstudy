/* core/store.js — the learner's progress and settings, kept in IndexedDB.
   ------------------------------------------------------------------
   One in-memory state, one place that writes it. Screens read and
   change progress only through VS.store. The state above is the
   working copy every screen uses synchronously; core/db.js is the
   storage engine underneath it, and VS.store.flush() is the promise
   that the database now looks like the state (or memory mode, when
   the browser offers no database). Loading is async: nothing draws
   until VS.store.ready resolves — see the boot block at the bottom.

   SPACED REPETITION (a Leitner system)
   Every word sits in a box 0–6. The box decides when you see it again:

       box:      1    2    3    4     5     6
       wait:   1 day 3 d  7 d  14 d  30 d  60 d

   • You get it right (and it was due) → it moves up one box.
   • You forget it                     → back to box 1, due tomorrow.
   • Right answers on a word that is not due yet are counted, but do
     not move it: cramming the same day should not fake long-term memory.

   Status shown to the learner:
       new       never studied             (box 0)
       learning  in boxes 1–3
       mastered  box 4+ (remembered after a one-week gap; now waits two weeks)
   ------------------------------------------------------------------ */
(function () {
  "use strict";

  const WAIT_DAYS = [0, 1, 3, 7, 14, 30, 60];
  const MASTERED_BOX = 4;
  const MAX_FOLDERS = 50;
  const BUILTIN_FOLDERS = Object.freeze([
    { id: "general", name: "General" },
    { id: "shared", name: "Shared" },
  ]);

  const DEFAULTS = {
    words: {},                                     // id → [box, due, right, wrong] (packed, see below)
    streak: { last: "", count: 0 },
    today: { date: "", answered: 0, right: 0, seconds: 0, newWords: 0, met: 0, learned: [] },   // met: new words first met on a card; learned: ids first studied today
    done: {},                                      // "today:quiz" → date last finished
    notes: {},                                     // id → your own note / memory trick
    history: {},                                   // "2026-11-15" → [answered, right, seconds, newWords, mastered]
    library: [],                                   // your words, oldest first — the app ships with none
    lastBackup: "",                                // date of the last full backup download
    backupNudgeIgnored: "",                        // date the learner hid the weekly backup reminder
    communityHiddenAt: "",                         // date the learner hid the community invitation
    wallet: [],                                    // words met in an example, kept for later: [{ id, word, sentence, source, added, folder }]
    walletFolders: BUILTIN_FOLDERS.map((f) => ({ ...f })),   // General and Shared are built in; the rest are the learner's
    pairs: [],                                     // two words the learner mixes up, with the AI's comparison (views/pairs.js)
    readArticles: {},                              // article id → the day it was finished (views/articles.js)
    savedArticles: {},                             // article id → the day it was kept (views/articles.js)
    reminder: "",                                  // "9 PM": the daily calendar reminder the learner added (views/home.js)
    weekSeen: "",                                  // the Saturday of the last weekly report opened (core/week.js)
    milestone: 0,                                  // the highest mastered-words milestone celebrated
    best: {},                                      // "match" → best time in ms
    settings: { sound: true, rate: 0.9, textScale: 1, roundSize: 20, breakEvery: 50, dailyGoal: 50, effects: true,
                accent: "blue", voice: "us", recorded: false, recordedChosen: false, autoplay: true, cardFront: "ar", newPerDay: 10, autofill: true, grammarOnline: "ask", theme: "light", speak: false,
                readingSize: "md", readingFace: "serif", readingLead: "normal", readingMarks: true,
                quizTypes: ["meaning", "arabic", "english", "gap", "listen"] },
  };

  const unpack = (p) => (Array.isArray(p) ? p : [p.box || 0, p.due || "", p.right || 0, p.wrong || 0]);

  /* ── Wallet folders ──────────────────────────────────────────────
     A folder is only a name and a stable id. General and Shared are built
     in: quick saves land in General, words sent by a friend in Shared. The
     learner can rename either, make more, and move slips between them. The
     id never changes, so a link keeps working after a rename. */
  const folderKey = (name) => String(name || "").toLocaleLowerCase();
  const cleanFolderName = (name) => String(name || "").trim().replace(/\s+/g, " ").slice(0, 40);
  const safeFolderId = (id) => (/^[A-Za-z0-9_-]{1,40}$/.test(String(id || "")) ? String(id) : "");

  function newFolderId(folders) {
    let id;
    do { id = "f" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
    while (folders.some((f) => f.id === id));
    return id;
  }

  function uniqueFolderName(name, seen) {
    let base = cleanFolderName(name) || "Folder";
    if (folderKey(base) === "all") base = "Folder";
    let candidate = base;
    let i = 2;
    while (seen.has(folderKey(candidate))) {
      const suffix = ` ${i++}`;
      candidate = (base.slice(0, Math.max(1, 40 - suffix.length)) + suffix).trim();
    }
    return candidate;
  }

  /** Make a saved wallet safe: built-ins first, then valid unique folders,
      then every entry in a folder that exists (or its kind's default). */
  function normalizeWallet(st) {
    if (!Array.isArray(st.wallet)) st.wallet = [];
    if (!Array.isArray(st.walletFolders)) st.walletFolders = [];
    const folders = [];
    const seenIds = new Set();
    const seenNames = new Set();
    const add = (id, name) => {
      if (!id || !name || seenIds.has(id) || seenNames.has(folderKey(name))) return false;
      folders.push({ id, name });
      seenIds.add(id);
      seenNames.add(folderKey(name));
      return true;
    };
    BUILTIN_FOLDERS.forEach((builtin) => {
      const saved = st.walletFolders.find((f) => f && f.id === builtin.id);
      const raw = cleanFolderName(saved && saved.name);
      const name = !raw || folderKey(raw) === "all"
        ? uniqueFolderName(builtin.name, seenNames)
        : uniqueFolderName(raw, seenNames);
      add(builtin.id, name);
    });
    st.walletFolders.forEach((f) => {
      if (!f || f.id === "general" || f.id === "shared") return;
      const id = safeFolderId(f.id);
      const raw = cleanFolderName(f.name);
      if (!id || !raw || folderKey(raw) === "all" || folders.length >= MAX_FOLDERS) return;
      add(id, uniqueFolderName(raw, seenNames));
    });
    st.walletFolders = folders;
    const ids = new Set(folders.map((f) => f.id));
    const fallback = (e) => (e && e.kind === "shared" ? "shared" : "general");
    st.wallet = st.wallet.filter((e) => e && e.word).slice(-300).map((e) => {
      const folder = ids.has(e.folder) ? e.folder : fallback(e);
      return e.folder === folder ? e : Object.assign({}, e, { folder });
    });
    return st;
  }

  /* ── Confusing pairs ─────────────────────────────────────────────
     Two words the learner keeps mixing up, kept with the AI's comparison.
     The pair is content, like a note or a wallet slip: it is not a study
     card, carries no schedule, and survives Reset progress. The id is
     stable because "Ask again" updates the same pair instead of making a
     second copy. The unordered key is what decides "same pair": entering
     effect / affect must not save a twin. */
  const MAX_PAIRS = 200;
  const pairKey = VS.pairKey;   // defined in core/db.js, next to the pairs store it keys
  const pairText = (v, max) => String(v || "").replace(/\s+/g, " ").trim().slice(0, max);
  const pairDate = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : "");

  function newPairId(pairs) {
    let id;
    do { id = "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
    while ((pairs || []).some((p) => p.id === id));
    return id;
  }

  function normalizePairs(st) {
    if (!Array.isArray(st.pairs)) st.pairs = [];
    const seenKeys = new Set();
    const seenIds = new Set();
    st.pairs = st.pairs.slice(-MAX_PAIRS).reduce((out, p) => {
      if (!p || typeof p !== "object") return out;
      const a = pairText(p.a, 60), b = pairText(p.b, 60);
      if (!a || !b || VS.wordKey(a) === VS.wordKey(b)) return out;
      const key = pairKey(a, b);
      if (seenKeys.has(key)) return out;
      const id = typeof p.id === "string" && /^p[A-Za-z0-9_-]{1,48}$/.test(p.id) && !seenIds.has(p.id)
        ? p.id : newPairId(out);
      const pair = {
        id, a, b,
        difference: pairText(p.difference, 500),
        aWhen: pairText(p.aWhen, 400),
        aExample: pairText(p.aExample, 300),
        bWhen: pairText(p.bWhen, 400),
        bExample: pairText(p.bExample, 300),
        trap: pairText(p.trap, 400),
        wrong: pairText(p.wrong, 300),
        right: pairText(p.right, 300),
        memory: pairText(p.memory, 240),
        answer: String(p.answer || "").slice(0, 16000),
        added: pairDate(p.added) || VS.todayKey(),
        ...(pairDate(p.updated) ? { updated: pairDate(p.updated) } : {}),
      };
      // A pair with no comparison is not content: it would open an empty
      // sheet. Backups or hand-edited files cannot plant one.
      if (!["difference", "aWhen", "aExample", "bWhen", "bExample", "trap", "wrong", "right", "memory", "answer"]
        .some((k) => pair[k])) return out;
      out.push(pair);
      seenKeys.add(key);
      seenIds.add(id);
      return out;
    }, []);
    return st;
  }

  /* Any saved state — from IndexedDB, from the one-time legacy
     migration, hand-edited or not — becomes a safe full state here:
     defaults underneath, the old-save cleanups the app once applied
     on load, then the wallet/pair normalizers. Pure: callers decide
     where the result is written. */
  function normalizeSaved(saved) {
    try {
      const st = Object.assign(JSON.parse(JSON.stringify(DEFAULTS)), saved, {
        settings: Object.assign({}, DEFAULTS.settings, saved && saved.settings),
      });
      // Daily goal choices are 20 / 50 / 100 / 200 now: an old 150, 300 or 600 moves to the nearest one.
      // Light for everyone unless they chose Night or Auto themselves: an "auto" saved
      // as the old default (before anyone picked it) goes back to light.
      if (st.settings.theme === "auto" && !st.settings.themeChosen) st.settings.theme = "light";
      // Recorded voice is opt-in now: an old save that still carries the old
      // default goes off once, while a real On/Off choice is kept.
      if (!st.settings.recordedChosen) st.settings.recorded = false;
      // The install nudge no longer stores a snooze: it returns on every visit
      // until the app is installed. Drop the flag old saves still carry.
      delete st.installNudgeDismissed;
      // A removed feature's old toggle: drop it so an existing save or backup
      // doesn't carry a setting nothing reads any more.
      delete st.settings.aiBridge;
      // A wallet entry is a word the learner met and kept; it carries the sentence
      // that made them tap. Old saves have no folder: shared words go to Shared,
      // everything else to General.
      normalizeWallet(st);
      normalizePairs(st);
      // The old "this word has more than one meaning" question is gone. Drop
      // its stored flag so an old save never resurrects it; a spelling flag stays.
      if (!Array.isArray(st.library)) st.library = [];
      st.library.forEach((w) => { if (w && w.check && w.check.kind === "meaning") delete w.check; });
      const g = st.settings.dailyGoal;
      if (g && ![20, 50, 100, 200].includes(g)) st.settings.dailyGoal = g < 75 ? 50 : g < 150 ? 100 : g <= 150 ? 100 : 200;
      return st;
    } catch (e) {
      return JSON.parse(JSON.stringify(DEFAULTS));
    }
  }

  /* The live state starts as defaults and is replaced by the boot
     block at the bottom once VS.store.ready resolves. Screens never
     read it before then (app.js gates the first render); the few
     timers that run at load check VS.store.loaded() first. */
  let state = JSON.parse(JSON.stringify(DEFAULTS));
  const listeners = [];
  let lastUndo = null;     // the last grade, so a mis-tap can be taken back

  /* ── Persistence queue ──────────────────────────────────────────
     save() fires listeners synchronously and schedules this queue;
     the queue clones the state, diffs it against what the database
     last acknowledged (core/db.js), and writes one transaction.
     Rapid answers coalesce: only the latest state lands. A failed
     flush leaves the acknowledged fingerprints untouched, so the
     next save retries the same diff — and tells the app (see
     onPersistError), which says so once instead of failing quietly.
     With no database (VS.db.available false) the queue accepts the
     state for the session and resolves true: memory is the mode,
     announced at boot, not a silent fallback. */
  let acked = null;                    // fingerprints the database last confirmed
  let persistTimer = 0;
  let persistDirty = false;
  let flushing = null;                 // the in-flight flush promise, if any
  let loadedFlag = false;
  let persistBlocked = false;          // the database could not be read at boot: session only, DB untouched
  const persistErrorListeners = [];

  function notifyPersistError(e) {
    persistErrorListeners.forEach((fn) => { try { fn(e); } catch (ignore) { /* a listener must not break saving */ } });
  }

  function schedulePersist() {
    persistDirty = true;
    clearTimeout(persistTimer);
    persistTimer = setTimeout(() => { flushPersist(); }, 150);
  }

  function flushPersist() {
    if (flushing) return flushing;
    flushing = (async () => {
      clearTimeout(persistTimer);
      if (!loadedFlag) return true;   // pre-boot: never write the default state over the database
      if (!VS.db.available || persistBlocked) { persistDirty = false; return true; }
      let ok = true;
      while (persistDirty) {
        persistDirty = false;
        let records, diff;
        try {
          const snap = JSON.parse(JSON.stringify(state));
          records = VS.db.toRecords(snap);
          diff = VS.db.diffRecords(records, acked);
        } catch (e) {
          ok = false;
          persistDirty = true;         // retry on the next save/flush
          notifyPersistError(e);
          break;
        }
        if (diff.empty) continue;
        try {
          await VS.db.applyDiff(diff);
          acked = VS.db.fingerprintMap(records);
        } catch (e) {
          ok = false;
          persistDirty = true;         // retry on the next save/flush
          notifyPersistError(e);
          break;
        }
      }
      return ok;
    })();
    flushing.then(() => { flushing = null; }, () => { flushing = null; });
    return flushing;
  }

  /* Closing the tab must not strand the last answer: flush now
     instead of waiting out the debounce. Best effort only — a
     transaction started here may still lose the race with unload,
     which is why the debounce stays short. */
  window.addEventListener("pagehide", () => { flushPersist(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) flushPersist(); });

  /* A library entry's id: the headword, its sense, and the hidden variant that
     keeps two Arabic meanings of one English word apart (core/vs.js). */
  const rawIndex = (id) => state.library.findIndex((x) => VS.idOf(x) === id);
  const rawOf = (id) => { const i = rawIndex(id); return i < 0 ? null : state.library[i]; };

  /* One compact row per study day: [answers, right, seconds, new words, mastered total].
     Kept for every day you study — the Stats screen draws from it. */
  function logToday() {
    const d = state.today;
    if (!d.date) return;
    const mastered = Object.values(state.words).filter((p) => (Array.isArray(p) ? p[0] : p.box) >= MASTERED_BOX).length;
    state.history[d.date] = [d.answered, d.right, d.seconds || 0, d.newWords || 0, mastered];
  }

  function save() {
    logToday();
    listeners.forEach((fn) => fn());
    schedulePersist();
    return true;
  }

  /* Each word's progress is kept as a small array instead of an object:
     [2, "2026-11-18", 5, 1] is about half the size of
     {"box":2,"due":"2026-11-18","right":5,"wrong":1}. In the database
     the progress store unpacks it to named fields (core/db.js). */
  function entry(id) {
    const p = state.words[id];
    if (!p) return { box: 0, due: "", right: 0, wrong: 0 };
    if (!Array.isArray(p)) return Object.assign({ box: 0, due: "", right: 0, wrong: 0 }, p);  // older saves
    return { box: p[0], due: p[1], right: p[2], wrong: p[3] };
  }
  const put = (id, e) => { state.words[id] = [e.box, e.due, e.right, e.wrong]; };
  const addDays = (n) => VS.dateKey(new Date(Date.now() + n * 864e5));
  const isDue = (e) => e.box > 0 && e.due <= VS.todayKey();

  function freshToday() {
    const today = VS.todayKey();
    if (state.today.date !== today) state.today = { date: today, answered: 0, right: 0, seconds: 0, newWords: 0, met: 0, learned: [] };
    if (!Array.isArray(state.today.learned)) state.today.learned = [];
    return today;
  }

  /** Count today's activity and keep the daily streak. */
  function touchDay(correct) {
    freshToday();
    state.today.answered++;
    if (correct) state.today.right++;
    touchStreak();
  }

  /** Studying today keeps the streak alive. */
  function touchStreak() {
    const today = freshToday();
    if (state.streak.last !== today) {
      state.streak.count = state.streak.last === VS.yesterdayKey() ? state.streak.count + 1 : 1;
      state.streak.last = today;
    }
  }

  function statusOf(e) {
    if (e.box === 0) return "new";
    return e.box >= MASTERED_BOX ? "mastered" : "learning";
  }

  VS.store = {
    onChange(fn) { listeners.push(fn); },

    /* Boot + persistence, for app.js and the few load-time timers:
       ready    resolves once the database (or memory) holds the state
       loaded   true from that moment on — earlier calls see defaults
       flush    resolves true when the database matches this state
       storageMode  "db" | "memory" (no IndexedDB: session only) */
    ready: null,
    loaded: () => loadedFlag,
    storageMode: () => (VS.db.available && !persistBlocked ? "db" : "memory"),
    flush: () => flushPersist(),
    onPersistError(fn) { persistErrorListeners.push(fn); },

    word: entry,
    status: (id) => statusOf(entry(id)),
    isDue: (id) => isDue(entry(id)),

    /**
     * The one function every activity calls after the learner answers.
     * grade: "again" (forgot / wrong) | "good" (right) | "easy" (knew it instantly)
     * opts.meet: the learner is meeting a new word for the first time (Learn
     *   new words). That is not a test: "Still learning" is no mistake, so it
     *   counts as studied — not as a wrong answer, and not in today's accuracy.
     * Returns an undo token for VS.store.undo().
     */
    grade(id, grade, opts) {
      const before = { id, entry: state.words[id] ? state.words[id].slice() : null,
                       today: JSON.parse(JSON.stringify(state.today)), streak: Object.assign({}, state.streak) };
      const e = Object.assign({}, entry(id));
      const meet = !!(opts && opts.meet) && e.box === 0;
      const correct = grade !== "again";
      if (meet) touchStreak(); else touchDay(correct);
      if (e.box === 0) {
        state.today.newWords = (state.today.newWords || 0) + 1;
        if (!state.today.learned.includes(id)) state.today.learned.push(id);
      }
      if (meet) {
        state.today.met = (state.today.met || 0) + 1;     // effort for the daily goal, not a test
        // First contact: box 1, back tomorrow. "Easy" may skip a step.
        e.box = grade === "easy" ? 2 : 1;
        e.due = addDays(WAIT_DAYS[e.box]);
      } else if (!correct) {
        e.wrong++;
        e.box = 1;
        e.due = addDays(1);
      } else {
        e.right++;
        if (e.box === 0 || isDue(e)) {
          e.box = Math.min(6, e.box + (grade === "easy" ? 2 : 1));
          e.due = addDays(WAIT_DAYS[e.box]);
        }
      }
      put(id, e);
      save();
      lastUndo = before;
      return before;
    },

    /** Take back the last answer (a mis-tap on a phone): the word and today's counts go back. */
    undo(token) {
      const t = token || lastUndo;
      if (!t || t !== lastUndo) return false;
      if (t.entry) state.words[t.id] = t.entry; else delete state.words[t.id];
      const seconds = state.today.seconds;          // time studied since then still counts
      state.today = Object.assign(t.today, { seconds: Math.max(seconds || 0, t.today.seconds || 0) });
      state.streak = t.streak;
      lastUndo = null;
      save();
      return true;
    },

    /** Study history, oldest first → [{ date, answered, right, seconds, newWords, mastered }] */
    history: () => Object.keys(state.history).sort().map((date) => {
      const [answered, right, seconds, newWords, mastered] = state.history[date];
      return { date, answered, right, seconds, newWords, mastered };
    }),

    /** How many words sit in each box 0–6: the shape of your memory. */
    boxes() {
      const counts = [0, 0, 0, 0, 0, 0, 0];
      VS.allWords().forEach((w) => counts[entry(w.id).box]++);
      return counts;
    },

    /** Your own note for a word (a memory trick, a sentence about your life…). */
    note: (id) => state.notes[id] || "",
    setNote(id, text) {
      const clean = String(text || "").trim().slice(0, 500);
      if (clean) state.notes[id] = clean; else delete state.notes[id];
      save();
    },

    /** Put a word back to "new" (from the word list). */
    forget(id) { delete state.words[id]; save(); },

    /** Words to recall today, across every day, oldest due first. */
    dueWords(words) {
      return (words || VS.allWords())
        .filter((w) => isDue(entry(w.id)))
        .sort((a, b) => (entry(a.id).due < entry(b.id).due ? -1 : 1));
    },

    /**
     * Quick 5: the ten words that matter most right now, for a five-minute gap
     * in the day. Due words first — longest overdue, weakest memory, most
     * missed — then, if fewer than ten are due, the weakest words you're
     * learning. Words never studied are left for "Learn new words".
     */
    quickWords(n) {
      const size = n || 10;
      const score = (w) => { const e = entry(w.id); return e.box * 3 - e.wrong; };
      const due = this.dueWords().sort((a, b) => (entry(a.id).due < entry(b.id).due ? -1 : entry(a.id).due > entry(b.id).due ? 1 : score(a) - score(b)));
      if (due.length >= size) return due.slice(0, size);
      const rest = VS.allWords().filter((w) => { const e = entry(w.id); return e.box > 0 && e.box < MASTERED_BOX && !isDue(e); })
        .sort((a, b) => score(a) - score(b));
      return due.concat(rest).slice(0, size);
    },

    /** Words you keep missing (3+ wrong, not yet mastered): the most likely to be forgotten. */
    trickyWords: () => VS.allWords().filter((w) => {
      const e = entry(w.id);
      return e.wrong >= 3 && e.wrong > e.right / 2 && e.box < MASTERED_BOX;
    }),

    /** Due counts for today and the next 6 days → [{ date, count }]. Overdue words count as today. */
    forecast() {
      const out = [];
      for (let i = 0; i < 7; i++) out.push({ date: addDays(i), count: 0 });
      VS.allWords().forEach((w) => {
        const e = entry(w.id);
        if (!e.box) return;
        const slot = e.due <= out[0].date ? 0 : out.findIndex((d) => d.date === e.due);
        if (slot >= 0) out[slot].count++;
      });
      return out;
    },

    /** When is the next review after today? → { date, count } or null */
    nextReview() {
      const next = {};
      VS.allWords().forEach((w) => {
        const e = entry(w.id);
        if (e.box > 0 && e.due > VS.todayKey()) next[e.due] = (next[e.due] || 0) + 1;
      });
      const date = Object.keys(next).sort()[0];
      return date ? { date, count: next[date] } : null;
    },

    /** Counts for any list of words: new / learning / mastered / due, and % mastered. */
    statsFor(words) {
      const s = { total: words.length, new: 0, learning: 0, mastered: 0, due: 0 };
      words.forEach((w) => {
        const e = entry(w.id);
        s[statusOf(e)]++;
        if (isDue(e)) s.due++;
      });
      s.started = s.total - s.new;
      s.percent = s.total ? Math.round((s.mastered / s.total) * 100) : 0;
      return s;
    },

    totals() {
      const all = VS.allWords();
      const today = state.today.date === VS.todayKey() ? state.today : { answered: 0, right: 0, seconds: 0, newWords: 0, met: 0 };
      const live = state.streak.last === VS.todayKey() || state.streak.last === VS.yesterdayKey();
      return {
        words: all.length,
        started: all.filter((w) => entry(w.id).box > 0).length,
        mastered: all.filter((w) => entry(w.id).box >= MASTERED_BOX).length,
        due: all.filter((w) => isDue(entry(w.id))).length,
        streak: live ? state.streak.count : 0,
        today,
        // New words met today, even ones later deleted — the daily cap counts them.
        newToday: (today.learned || []).length,
        // Words first studied today that are still in the library (Practise today's words).
        learnedToday: (today.learned || []).filter((id) => VS.byId[id]),
      };
    },

    /** Was this step of today's plan finished today? ("learn", "quiz", "spell", "match", "speak") */
    doneToday: (mode) => state.done["today:" + mode] === VS.todayKey(),

    /** Words never studied, oldest added first: the library is a queue to learn from.
        Words added the same day: the most common first — they pay off soonest. */
    newWords() {
      return VS.allWords()
        .filter((w) => entry(w.id).box === 0)
        .sort((a, b) => (a.added < b.added ? -1 : a.added > b.added ? 1 : VS.frequency.rank(a.word) - VS.frequency.rank(b.word)));
    },

    /** The strength of a word's memory, for "weakest first": wrong answers pull it down. */
    strength(id) {
      const e = entry(id);
      return e.box * 2 - e.wrong + (e.box === 0 ? 100 : 0);   // unstudied words count as strongest (nothing to lose yet)
    },

    /** Active study time, added by core/study-time.js. Saved quietly (no re-render). */
    addStudyTime(seconds) {
      freshToday();
      state.today.seconds = (state.today.seconds || 0) + seconds;
      logToday();
      schedulePersist();
      return state.today.seconds;
    },

    /** Remember that an activity was finished, to suggest the next step. */
    markDone(scope, mode) { state.done[scope + ":" + mode] = VS.todayKey(); save(); },

    best: (key) => state.best[key] || 0,
    setBest(key, ms) {
      if (state.best[key] && ms >= state.best[key]) return false;
      state.best[key] = ms;
      save();
      return true;
    },

    settings: () => state.settings,
    setSetting(name, value) { state.settings[name] = value; save(); },

    /* ── The word wallet ──────────────────────────────────────────
       A word the learner met inside an example and kept for later. It is
       not a library word yet: it has no schedule, no note and no place in
       the ruler. Adding it to the library is a separate, deliberate tap. */
    wallet: () => state.wallet || [],

    /* Folders: built-ins first, then the learner's. */
    walletFolders: () => state.walletFolders || [],
    walletFolder(id) { return (state.walletFolders || []).find((f) => f.id === id) || null; },
    walletFolderName(id) {
      const f = (state.walletFolders || []).find((x) => x.id === id);
      if (f) return f.name;
      return id === "shared" ? "Shared" : "General";
    },

    /** Make a folder. Returns { ok, folder } or { ok: false, error }. */
    walletFolderCreate(name) {
      const clean = cleanFolderName(name);
      if (!clean) return { ok: false, error: "empty" };
      if (folderKey(clean) === "all") return { ok: false, error: "reserved" };
      const folders = state.walletFolders || (state.walletFolders = []);
      if (folders.some((f) => folderKey(f.name) === folderKey(clean))) return { ok: false, error: "duplicate" };
      if (folders.length >= MAX_FOLDERS) return { ok: false, error: "limit" };
      const folder = { id: newFolderId(folders), name: clean };
      folders.push(folder);
      save();
      return { ok: true, folder };
    },

    /** Rename a folder — built-ins too. The id does not change. */
    walletFolderRename(id, name) {
      const folders = state.walletFolders || [];
      const folder = folders.find((f) => f.id === id);
      if (!folder) return { ok: false, error: "missing" };
      const clean = cleanFolderName(name);
      if (!clean) return { ok: false, error: "empty" };
      if (folderKey(clean) === "all") return { ok: false, error: "reserved" };
      if (folders.some((f) => f.id !== id && folderKey(f.name) === folderKey(clean))) {
        return { ok: false, error: "duplicate" };
      }
      folder.name = clean;
      save();
      return { ok: true, folder };
    },

    /** Delete a learner's folder; its words move to General. Built-ins stay. */
    walletFolderDelete(id) {
      if (id === "general" || id === "shared") return { ok: false, error: "builtin" };
      const folders = state.walletFolders || [];
      const i = folders.findIndex((f) => f.id === id);
      if (i < 0) return { ok: false, error: "missing" };
      const [folder] = folders.splice(i, 1);
      let moved = 0;
      (state.wallet || []).forEach((e) => { if (e.folder === id) { e.folder = "general"; moved++; } });
      save();
      return { ok: true, folder, moved };
    },

    /** Move one wallet word; the toast behind it offers Undo. */
    walletSetFolder(entryId, folderId) {
      const e = (state.wallet || []).find((x) => x.id === entryId);
      if (!e) return { ok: false, error: "missing" };
      if (!(state.walletFolders || []).some((f) => f.id === folderId)) return { ok: false, error: "folder" };
      if (e.folder === folderId) return { ok: true, entry: e, unchanged: true };
      const from = e.folder;
      e.folder = folderId;
      save();
      return { ok: true, entry: e, from };
    },

    /**
     * Keep one word from a sentence. `folder` is optional: a shared word
     * defaults to Shared, everything else to General. Returns:
     *   { ok: true, entry }            newly kept
     *   { ok: true, entry, existed }   already in the wallet
     *   { ok: false, inLibrary }       already one of the learner's words
     */
    walletAdd(word, sentence, source, kind, arabic, folder) {
      const text = String(word || "").trim().replace(/\s+/g, " ").slice(0, 80);
      const id = VS.wordKey(text);
      if (!text || !id) return { ok: false };
      const known = VS.findWord(text);
      if (known) return { ok: false, inLibrary: true, id: known.id };
      const list = state.wallet || (state.wallet = []);
      const found = list.find((e) => e.id === id);
      if (found) return { ok: true, entry: found, existed: true };
      const fallback = kind === "shared" ? "shared" : "general";
      const folderId = folder && (state.walletFolders || []).some((f) => f.id === folder) ? folder : fallback;
      // A headline is the source for an article word: long, but it should
      // reach the wallet whole rather than stopping in the middle of a word.
      const from = String(source || "").trim();
      const entry = {
        id, word: text, folder: folderId,
        sentence: String(sentence || "").trim().slice(0, 300),
        source: from.length > 160 ? from.slice(0, 157).trimEnd() + "…" : from,
        added: VS.todayKey(),
      };
      // Where it was met: a definition, a memory hook, a mistake, a friend,
      // or an article in the reading room.
      if (kind === "meaning" || kind === "memory" || kind === "mistake" || kind === "shared" || kind === "article") entry.kind = kind;
      if (arabic) entry.arabic = String(arabic).slice(0, 120);   // the gloss the word card showed, if it had loaded
      list.push(entry);
      if (list.length > 300) list.splice(0, list.length - 300);
      save();
      return { ok: true, entry };
    },

    /** Fill in a kept word's Arabic later (looked up after it was kept). */
    walletSetArabic(id, arabic) {
      const e = (state.wallet || []).find((x) => x.id === id);
      if (!e || !arabic || e.arabic) return;
      e.arabic = String(arabic).slice(0, 120);
      save();
    },

    /** Take one word out; returns it so a toast can put it back. */
    walletRemove(id) {
      const list = state.wallet || [];
      const i = list.findIndex((e) => e.id === id);
      if (i < 0) return null;
      const [gone] = list.splice(i, 1);
      save();
      return gone;
    },

    /** Put kept words back (the Undo behind Remove, Clear and Move). */
    walletRestore(entries) {
      if (!Array.isArray(entries) || !entries.length) return;
      const list = state.wallet || (state.wallet = []);
      const seen = new Set(list.map((e) => e.id));
      const ids = new Set((state.walletFolders || []).map((f) => f.id));
      entries.forEach((e) => {
        if (!e || !e.word || !e.id || seen.has(e.id)) return;
        const fallback = e.kind === "shared" ? "shared" : "general";
        list.push(ids.has(e.folder) ? e : Object.assign({}, e, { folder: fallback }));
        seen.add(e.id);
      });
      save();
    },

    /** Empty the wallet, or one folder; returns what was removed, for Undo. */
    walletClear(folderId) {
      const all = state.wallet || [];
      if (!folderId) {
        if (!all.length) return [];
        state.wallet = [];
        save();
        return all;
      }
      const gone = all.filter((e) => e.folder === folderId);
      if (!gone.length) return [];
      state.wallet = all.filter((e) => e.folder !== folderId);
      save();
      return gone;
    },

    /* ── Confusing pairs ──────────────────────────────────────────
       The two words, the comparison, and the AI's full answer. Save
       again for the same two words (in either order) and the same pair
       is updated: its id, its first day and its place in the list stay. */
    pairs: () => state.pairs || [],
    pairLimit: MAX_PAIRS,

    pair(id) {
      return (state.pairs || []).find((p) => p.id === id) || null;
    },

    pairFind(a, b) {
      const key = pairKey(a, b);
      return (state.pairs || []).find((p) => pairKey(p.a, p.b) === key) || null;
    },

    /** Create or update one pair. Returns { ok, pair, updated }.
        Async: resolves only once the database holds the pair, so a
        full disk still rolls the change back (the old synchronous
        storage check, now an awaited flush). Callers await it. */
    async pairSave(fields) {
      const f = fields || {};
      const a = pairText(f.a, 60), b = pairText(f.b, 60);
      if (!a || !b || VS.wordKey(a) === VS.wordKey(b)) return { ok: false, error: "words" };
      const list = state.pairs || (state.pairs = []);
      const found = this.pairFind(a, b);
      const values = {
        difference: pairText(f.difference, 500),
        aWhen: pairText(f.aWhen, 400),
        aExample: pairText(f.aExample, 300),
        bWhen: pairText(f.bWhen, 400),
        bExample: pairText(f.bExample, 300),
        trap: pairText(f.trap, 400),
        wrong: pairText(f.wrong, 300),
        right: pairText(f.right, 300),
        memory: pairText(f.memory, 240),
        answer: String(f.answer || "").slice(0, 16000),
      };
      if (found) {
        const before = Object.assign({}, found);
        // Reversed words are the same pair: show them in the order just typed.
        // The comparison follows the words as just typed, so the labels
        // "first" and "second" never point at the wrong word.
        const reversed = VS.wordKey(a) === VS.wordKey(found.b) && VS.wordKey(b) === VS.wordKey(found.a);
        // A short "ask again" answer often covers one or two sections. The
        // sections it does not mention keep what was already saved instead of
        // disappearing; only a new answer with no labels at all replaces the
        // comparison, because then the raw answer is what the learner pasted.
        const keys = ["difference", "aWhen", "aExample", "bWhen", "bExample", "trap", "wrong", "right", "memory"];
        const parts = ["aWhen", "aExample", "bWhen", "bExample"];
        let kept = 0;
        if (keys.some((k) => values[k])) {
          keys.forEach((k) => {
            if (values[k]) return;
            const swap = reversed && parts.includes(k);
            const source = swap ? k.replace(/^a/, "@").replace(/^b/, "a").replace(/^@/, "b") : k;
            if (found[source]) {
              values[k] = found[source];
              kept += 1;
            }
          });
        }
        found.a = a;
        found.b = b;
        Object.assign(found, values);
        found.updated = VS.todayKey();
        save();
        if (!(await flushPersist())) {
          Object.keys(found).forEach((k) => { delete found[k]; });
          Object.assign(found, before);
          save();
          return { ok: false, error: "storage" };
        }
        return { ok: true, pair: found, updated: true, kept };
      }
      // A full list never drops an old pair to make room: say so instead.
      if (list.length >= MAX_PAIRS) return { ok: false, error: "full" };
      const pair = Object.assign({ id: newPairId(list), a, b, added: VS.todayKey() }, values);
      list.push(pair);
      save();
      if (!(await flushPersist())) {
        const at = list.findIndex((x) => x.id === pair.id);   // by id, not pop(): a concurrent add stays
        if (at >= 0) list.splice(at, 1);
        save();
        return { ok: false, error: "storage" };
      }
      return { ok: true, pair, updated: false };
    },

    /** Take one pair out; returns it so a toast can put it back.
        Async, like pairSave: resolves to the pair once the removal
        is in the database, or null (change rolled back) when it is not. */
    async pairRemove(id) {
      const list = state.pairs || [];
      const i = list.findIndex((p) => p.id === id);
      if (i < 0) return null;
      const [gone] = list.splice(i, 1);
      save();
      if (!(await flushPersist())) {
        list.splice(i, 0, gone);
        save();
        return null;
      }
      return gone;
    },

    /** Put a removed pair back, unless the same two words are already saved.
        Async: resolves true once the restore is in the database. */
    async pairRestore(pair) {
      if (!pair || !pair.a || !pair.b) return false;
      const list = state.pairs || (state.pairs = []);
      if (this.pairFind(pair.a, pair.b) || list.length >= MAX_PAIRS) return false;
      list.push(Object.assign({}, pair));
      normalizePairs(state);
      save();
      if (!(await flushPersist())) {
        const at = (state.pairs || []).findIndex((x) => x.id === pair.id);   // take back only this restore
        if (at >= 0) state.pairs.splice(at, 1);
        save();
        return false;
      }
      return true;
    },

    notesAll: () => state.notes,
    /* ── Articles ─────────────────────────────────────────────────
       The reading room keeps one small fact per article: the day it was
       finished. It is not a lesson and carries no schedule — it only lets
       the list say "Read" and pick something new to offer. */
    articlesRead: () => state.readArticles || {},
    articleIsRead: (id) => !!(state.readArticles || {})[id],
    articleMarkRead(id) {
      if (!id) return false;
      const seen = state.readArticles || (state.readArticles = {});
      if (seen[id]) return false;
      seen[id] = VS.todayKey();
      save();
      return true;
    },
    /* A bookmark is not a lesson: one id, one day kept, nothing scheduled.
       It travels with the rest of the state in a backup, so saved articles
       survive a restore and a device transfer like every other choice. */
    articlesSaved: () => state.savedArticles || {},
    articleIsSaved: (id) => !!(state.savedArticles || {})[id],
    /** Toggle a bookmark. Returns its new state, or false for a bad id. */
    articleToggleSave(id) {
      if (!id) return false;
      const kept = state.savedArticles || (state.savedArticles = {});
      if (kept[id]) { delete kept[id]; save(); return false; }
      kept[id] = VS.todayKey();
      save();
      return true;
    },
    lastBackup: () => state.lastBackup,
    markBackup() { state.lastBackup = VS.todayKey(); save(); },
    backupNudgeIgnored: () => state.backupNudgeIgnored,
    communityHiddenAt: () => state.communityHiddenAt || "",
    hideCommunity() { state.communityHiddenAt = VS.todayKey(); save(); },
    reminder: () => state.reminder || "",
    setReminder(at) { state.reminder = at; save(); },
    weekSeen: () => state.weekSeen || "",
    setWeekSeen(start) { if (state.weekSeen !== start) { state.weekSeen = start; save(); } },
    milestoneSeen: () => state.milestone || 0,
    setMilestoneSeen(n) { state.milestone = n; save(); },
    ignoreBackupNudge() { state.backupNudgeIgnored = VS.todayKey(); save(); },

    /**
     * Merge a backup into this device: for every word keep the stronger memory
     * (higher box; on a tie the later due date), add up nothing twice, keep both
     * devices' notes and added words, and the longer history row per day.
     */
    mergeJSON(text) {
      let data;
      try { data = JSON.parse(text); } catch (e) { return false; }
      if (!data || data.app !== "vocabstudy" || typeof data.words !== "object") return false;
      // A word with the same meaning may have another id here (an old backup,
      // or its first meaning was deleted). A word whose meaning is new gets the
      // id it will have in this library — possibly a variant — and its progress
      // follows it there instead of landing on another meaning of the word.
      const remap = {};
      const link = (oldId, id) => { if (!(oldId in remap)) remap[oldId] = id; };
      const incoming = [];
      (data.library || []).forEach((w) => {
        if (!w || !w.word) return;
        const oldId = VS.idOf(w);
        const same = VS.findSameWord(w.word, w.sense, w.arabic);
        if (same) { link(oldId, same.id); return; }
        const base = VS.wordKey(w.word, w.sense);
        const ar = VS.arKey(w.arabic);
        const sameIncoming = incoming.find((x) => VS.wordKey(x.word, x.sense) === base && VS.arKey(x.arabic) === ar);
        if (sameIncoming) { link(oldId, sameIncoming.id); return; }
        const twins = VS.words.filter((x) => VS.wordKey(x.word, x.sense) === base).concat(incoming);
        let variant = String(w.variant || "").trim();
        if (twins.length) {
          if (!ar) return;                       // no Arabic: two meanings can't be told apart
          if (!variant) variant = twins.some((x) => !x.variant) ? ar : "";
          let n = 2;
          const want = variant;
          while (variant && twins.some((x) => x.variant === variant)) variant = want + "-" + n++;
        }
        const id = VS.wordId(w.word, w.sense, variant);
        if (VS.byId[id] || incoming.some((x) => x.id === id)) { link(oldId, id); return; }
        incoming.push(Object.assign({}, w, { variant, id }));
        link(oldId, id);
      });
      Object.entries(data.words).forEach(([id, p]) => {
        const target = remap[id] || id;
        const theirs = unpack(p);
        const ours = state.words[target] ? unpack(state.words[target]) : null;
        if (!ours || theirs[0] > ours[0] || (theirs[0] === ours[0] && theirs[1] > ours[1])) {
          state.words[target] = [theirs[0], theirs[1], Math.max(theirs[2], ours ? ours[2] : 0), Math.max(theirs[3], ours ? ours[3] : 0)];
        }
      });
      Object.entries(data.notes || {}).forEach(([id, n]) => {
        const target = remap[id] || id;
        if (!state.notes[target]) state.notes[target] = n;
        else if (state.notes[target] !== n && !state.notes[target].includes(n)) state.notes[target] += " · " + n;
      });
      incoming.forEach((w) => {
        if (VS.byId[w.id]) return;
        state.library.push(w);
        VS.words.push(w);
        VS.byId[w.id] = w;
      });
      Object.entries(data.history || {}).forEach(([day, row]) => {
        const mineRow = state.history[day];
        if (!mineRow || (row[0] || 0) > (mineRow[0] || 0)) state.history[day] = row;
      });
      Object.entries(data.done || {}).forEach(([k, d]) => { if (!state.done[k] || d > state.done[k]) state.done[k] = d; });
      Object.entries(data.best || {}).forEach(([k, ms]) => { if (!state.best[k] || ms < state.best[k]) state.best[k] = ms; });
      Object.entries(data.readArticles || {}).forEach(([id, day]) => {
        if (!state.readArticles[id] || day < state.readArticles[id]) state.readArticles[id] = day;
      });
      if (data.streak && data.streak.last > state.streak.last) state.streak = data.streak;
      // Pairs join by their two words, not by id: the same comparison saved
      // on two devices is one pair, and the local copy is never overwritten.
      const pairIds = new Set((state.pairs || []).map((p) => p.id));
      const pairKeys = new Set((state.pairs || []).map((p) => pairKey(p.a, p.b)));
      (Array.isArray(data.pairs) ? data.pairs : []).forEach((p) => {
        // The cap stops *new* pairs from joining; it never evicts a local one.
        if (state.pairs.length >= MAX_PAIRS) return;
        if (!p || !p.a || !p.b || pairIds.has(p.id) || pairKeys.has(pairKey(p.a, p.b))) return;
        state.pairs.push(Object.assign({}, p));
        pairIds.add(p.id);
        pairKeys.add(pairKey(p.a, p.b));
      });
      normalizePairs(state);
      // Folders first: the same id wins; a new id with the same name joins
      // the local folder; anything else is added. Entries are remapped.
      const folderMap = {};
      const folderById = new Map((state.walletFolders || []).map((f) => [f.id, f]));
      const folderByName = new Map((state.walletFolders || []).map((f) => [folderKey(f.name), f]));
      (Array.isArray(data.walletFolders) ? data.walletFolders : []).forEach((f) => {
        if (!f || !f.id) return;
        const id = safeFolderId(f.id);
        const name = cleanFolderName(f.name);
        if (!id || !name || folderKey(name) === "all") return;
        const local = folderById.get(id) || folderByName.get(folderKey(name));
        if (local) { folderMap[id] = local.id; return; }
        if (state.walletFolders.length >= MAX_FOLDERS) { folderMap[id] = "general"; return; }
        const folder = {
          id,
          name: uniqueFolderName(name, new Set(state.walletFolders.map((x) => folderKey(x.name)))),
        };
        state.walletFolders.push(folder);
        folderById.set(folder.id, folder);
        folderByName.set(folderKey(folder.name), folder);
        folderMap[id] = folder.id;
      });
      // Both devices' wallets, one entry per word; never a word that is now in
      // the library. An unknown folder falls back by kind.
      const wallet = state.wallet || (state.wallet = []);
      const kept = new Set(wallet.map((e) => e.id));
      const localFolderIds = new Set(state.walletFolders.map((f) => f.id));
      (Array.isArray(data.wallet) ? data.wallet : []).forEach((e) => {
        if (!e || !e.word || !e.id || kept.has(e.id) || VS.findWord(e.word)) return;
        const fallback = e.kind === "shared" ? "shared" : "general";
        const mapped = folderMap[e.folder];
        const folder = mapped && localFolderIds.has(mapped) ? mapped
          : localFolderIds.has(e.folder) ? e.folder : fallback;
        wallet.push(e.folder === folder ? e : Object.assign({}, e, { folder }));
        kept.add(e.id);
      });
      normalizeWallet(state);
      save();
      return true;
    },

    /** Everything, as a JSON string — for Backup & export. */
    exportJSON: () => JSON.stringify(Object.assign({ app: "vocabstudy", version: 1, exported: VS.todayKey() }, state)),

    /** Replace progress with a backup. Returns false if the file isn't one. */
    importJSON(text) {
      let data;
      try { data = JSON.parse(text); } catch (e) { return false; }
      if (!data || data.app !== "vocabstudy" || typeof data.words !== "object") return false;
      state = Object.assign(JSON.parse(JSON.stringify(DEFAULTS)), data, {
        settings: Object.assign({}, DEFAULTS.settings, data.settings),
      });
      delete state.app; delete state.version; delete state.exported;
      normalizeWallet(state);
      normalizePairs(state);
      save();
      return true;
    },

    /* ── Your words ────────────────────────────────────────────────
       state.library holds the words you added, as you typed them. They
       join VS.words at start-up (bottom of this file). */
    library: () => state.library,

    /** Add words to your library. Words already there are skipped → { added, skipped } */
    saveUserWords(words) {
      const result = VS.addWords(words);
      result.added.forEach((w) => state.library.push(plain(w)));
      if (result.added.length) save();
      return result;
    },

    /**
     * Change one of your words. If the word, its sense or its Arabic meaning
     * changes, its id changes too — progress and note move to the new id, so
     * nothing is lost. The same English word may stay twice only when its
     * Arabic meaning differs.
     * Returns { id }, { error: "duplicate", word } or { error: "needsArabic", word }.
     * The page reloads after edits (views/shared.js).
     */
    editUserWord(id, changes) {
      const i = rawIndex(id);
      if (i < 0) return { error: "missing" };
      const prev = state.library[i];
      const next = Object.assign({}, prev, changes);
      delete next.check;                 // edited by hand: the learner has checked it
      if ("context" in changes && changes.context !== prev.context) delete next.fromContext;
      if ("mistake" in changes) {
        const mistake = VS.cleanMistake(changes.mistake);
        if (mistake) next.mistake = mistake; else delete next.mistake;
      }
      // One English word, one Arabic meaning. A different Arabic meaning is a
      // second word; no Arabic cannot tell two meanings apart. The sense label
      // names a meaning but never makes the same Arabic a different word.
      const base = VS.wordKey(next.word, next.sense);
      const ar = VS.arKey(next.arabic);
      const sameWord = VS.words.filter((x) => x.id !== id && VS.wordKey(x.word) === VS.wordKey(next.word));
      const same = sameWord.find((x) => VS.arKey(x.arabic) === ar);
      if (same) return { error: "duplicate", word: same };
      if (sameWord.length && !ar) return { error: "needsArabic", word: sameWord[0] };
      // The primary word keeps the base id while its headword stays the same;
      // a word taking over another headword (or already a variant) gets one.
      const twins = sameWord.filter((x) => VS.wordKey(x.word, x.sense) === base);
      const headChanged = VS.wordKey(prev.word, prev.sense) !== base;
      next.variant = twins.length && (prev.variant || headChanged) ? ar : "";
      const newId = VS.wordId(next.word, next.sense, next.variant);
      if (newId !== id && VS.byId[newId]) return { error: "duplicate", word: VS.byId[newId] };
      state.library[i] = next;
      if (newId !== id) {
        if (state.words[id]) { state.words[newId] = state.words[id]; delete state.words[id]; }
        if (state.notes[id]) { state.notes[newId] = state.notes[id]; delete state.notes[id]; }
        const learned = state.today && state.today.learned;
        if (Array.isArray(learned) && learned.includes(id)) {
          state.today.learned = [...new Set(learned.map((x) => (x === id ? newId : x)))];
        }
      }
      save();
      return { id: newId, variant: next.variant || "" };
    },

    /**
     * Give a word a new headword in place — auto-fill uses it to turn
     * "postponed" into "postpone". Progress and note move with it. Returns
     * the new id, or "" when that word cannot take the spelling (a duplicate).
     */
    renameUserWord(id, word) {
      const w = VS.byId[id];
      if (!w) return "";
      const clean = VS.naturalCase(word, w.example);
      const r = this.editUserWord(id, { word: clean });
      if (r.error) return "";
      delete VS.byId[id];
      w.word = clean;
      w.id = r.id;
      const raw = rawOf(r.id);
      w.variant = raw ? raw.variant : "";
      VS.byId[r.id] = w;
      return r.id;
    },

    /**
     * Auto-fill results for one of your words (core/autofill.js). Only empty
     * fields are filled — what you typed is never replaced. `auto` "todo"
     * keeps the word marked for another try (it was added offline).
     */
    fillUserWord(id, fields, auto, opts) {
      const raw = rawOf(id);
      const w = VS.byId[id];
      if (!raw || !w) return;
      // What auto-fill wrote is remembered, so a corrected spelling can be filled again from scratch.
      const filled = new Set(raw.filled || []);
      ["ipa", "definition", "example", "type", "level", "arabic"].forEach((k) => {
        if (fields[k] && !raw[k]) { raw[k] = fields[k]; w[k] = fields[k]; filled.add(k); }
      });
      if (fields.audio && !raw.audio) { raw.audio = fields.audio; w.audio = fields.audio; filled.add("audio"); }
      if (fields.goes && fields.goes.length && !(raw.goes && raw.goes.length)) { raw.goes = fields.goes.slice(); w.goes = fields.goes.slice(); filled.add("goes"); }
      if (fields.synonyms && fields.synonyms.length && !(raw.synonyms && raw.synonyms.length)) {
        raw.synonyms = fields.synonyms.slice(); w.synonyms = fields.synonyms.slice(); filled.add("synonyms");
      }
      if (filled.size) raw.filled = [...filled];
      // "Check the spelling" (core/autofill.js).
      if (fields.check) { raw.check = Object.assign({}, fields.check); w.check = raw.check; }
      // A meaning checked by hand (assets/data/overrides.js) is trusted only
      // when its Arabic is the one shown: Arabic the learner typed keeps no badge.
      if (fields.trusted && raw.arabic === fields.arabic) raw.trusted = w.trusted = true;
      if (fields.fromContext) raw.fromContext = w.fromContext = true;     // the meaning came from "Where you met it"
      // "wednesday" → "Wednesday": only the capital changes, so the id stays.
      if (fields.word && VS.wordKey(fields.word) === VS.wordKey(raw.word) && fields.word !== raw.word) {
        raw.word = fields.word; w.word = fields.word;
      }
      // A word filled while Google was down is "partial"; it is tried again
      // (VS.autofill.resume) up to three times, then left as it is.
      if (opts && opts.partial) { raw.partial = w.partial = true; raw.tries = w.tries = (raw.tries || 0) + 1; }
      else if (!auto) { delete raw.partial; delete w.partial; delete raw.tries; delete w.tries; }
      if (raw.tries > 3) auto = "";
      if (auto) raw.auto = w.auto = auto;
      else { delete raw.auto; delete w.auto; }
      save();
    },

    /**
     * The learner has looked at a misspelled word ("Keep it"): the
     * "Check spelling" line goes away.
     */
    clearCheck(id) {
      const raw = rawOf(id);
      const w = VS.byId[id];
      if (!raw || !raw.check) return;
      delete raw.check;
      if (w) delete w.check;
      save();
    },

    /**
     * "recieve" → "receive": rename the word, forget everything auto-fill
     * wrote for the misspelling (what the learner typed stays), and mark it
     * to be filled again. Returns the new id, or "" if the spelling is taken.
     */
    respellUserWord(id, word) {
      const newId = this.renameUserWord(id, word);
      if (!newId) return "";
      this.clearAutoFields(newId);
      const raw = rawOf(newId);
      const w = VS.byId[newId];
      if (!raw) return "";
      delete raw.check;
      if (w) delete w.check;
      raw.auto = "todo";
      if (w) w.auto = "todo";
      save();
      return newId;
    },

    /**
     * A word filled before its meaning was checked by hand gets the checked one
     * (core/autofill.js migrateChecked): Arabic, definition, example and type
     * change together — only the ones auto-fill wrote; what the learner typed stays.
     */
    upgradeToChecked(id, m, fromContext) {
      const raw = rawOf(id);
      const w = VS.byId[id];
      if (!raw || !m) return false;
      const filled = new Set(raw.filled || []);
      if (!filled.has("arabic")) return false;                          // the learner's own Arabic: leave the word alone
      ["arabic", "definition", "example", "type"].forEach((k) => {
        if (!m[k] || (raw[k] && !filled.has(k))) return;
        raw[k] = m[k]; if (w) w[k] = m[k]; filled.add(k);
      });
      raw.filled = [...filled];
      if (raw.goes) { delete raw.goes; if (w) w.goes = []; }            // collocations of the old meaning
      raw.trusted = true; if (w) w.trusted = true;
      if (fromContext) { raw.fromContext = true; if (w) w.fromContext = true; }
      save();
      return true;
    },

    /**
     * Use another meaning for a word: its Arabic, definition, example, type
     * and similar words replace the old ones together (never mixed), and the
     * word counts as confirmed. The id stays the same.
     */
    applySense(id, m) {
      const raw = rawOf(id);
      const w = VS.byId[id];
      if (!raw || !m) return;
      // "goes" belongs to the old meaning too ("heavy fine" is not "I'm fine"): it goes with it.
      const next = { arabic: m.arabic || "", definition: m.definition || "", example: m.example || "",
                     type: m.type || raw.type || "", synonyms: (m.synonyms || []).slice(0, 3), goes: [] };
      Object.keys(next).forEach((k) => {
        const v = next[k];
        if (v && (!Array.isArray(v) || v.length)) { raw[k] = v; if (w) w[k] = Array.isArray(v) ? v.slice() : v; }
        else { delete raw[k]; if (w) w[k] = Array.isArray(w[k]) ? [] : ""; }
      });
      if (w && !w.type) w.type = /\s/.test(w.word) ? "Phrase" : "Noun";
      raw.confirmed = true; if (w) w.confirmed = true;
      if (m.trusted) { raw.trusted = true; if (w) w.trusted = true; }
      delete raw.check; if (w) delete w.check;
      save();
    },

    /** Forget what auto-fill wrote for a word (what the learner typed stays), so it can be filled afresh. */
    clearAutoFields(id) {
      const raw = rawOf(id);
      const w = VS.byId[id];
      if (!raw) return;
      (raw.filled || []).forEach((k) => {
        delete raw[k];
        if (w) w[k] = Array.isArray(w[k]) ? [] : "";
      });
      if (w && !w.type) w.type = /\s/.test(w.word) ? "Phrase" : "Noun";
      delete raw.filled;
      save();
    },

    /** A sentence the learner wrote with a word ("Use it"): newest first, the last five kept. */
    addSentence(id, text, opts) {
      const raw = rawOf(id);
      const w = VS.byId[id];
      const clean = String(text || "").trim().slice(0, 300);
      if (!raw || !w || !clean) return;
      raw.mine = [clean].concat((raw.mine || []).filter((s) => s !== clean)).slice(0, 5);
      w.mine = raw.mine.slice();
      // Kept against a warning: listed in `unsure`, so Recall never shows it as a cue.
      const unsure = (raw.unsure || []).filter((s) => s !== clean && raw.mine.includes(s));
      if (opts && opts.unsure) unsure.push(clean);
      if (unsure.length) raw.unsure = unsure; else delete raw.unsure;
      w.unsure = (raw.unsure || []).slice();
      save();
    },
    /** A sentence corrected ("Use the fix"): same place, no longer unsure, so Recall may use it. */
    replaceSentence(id, index, text) {
      const raw = rawOf(id);
      const w = VS.byId[id];
      const clean = String(text || "").trim().slice(0, 300);
      if (!raw || !raw.mine || !raw.mine[index] || !clean) return;
      const old = raw.mine[index];
      raw.mine[index] = clean;
      if (raw.unsure) { raw.unsure = raw.unsure.filter((s) => s !== old); if (!raw.unsure.length) delete raw.unsure; }
      if (w) { w.mine = raw.mine.slice(); w.unsure = (raw.unsure || []).slice(); }
      save();
    },
    removeSentence(id, index) {
      const raw = rawOf(id);
      const w = VS.byId[id];
      if (!raw || !w || !raw.mine) return;
      const [gone] = raw.mine.splice(index, 1);
      if (!raw.mine.length) delete raw.mine;
      w.mine = (raw.mine || []).slice();
      if (raw.unsure) {
        raw.unsure = raw.unsure.filter((s) => s !== gone);
        if (!raw.unsure.length) delete raw.unsure;
        w.unsure = (raw.unsure || []).slice();
      }
      save();
    },

    /**
     * Undo for everything that removes or resets (V1.1). `snapshot(ids)` keeps
     * each word as it is now — its library entry, its place in the list, its
     * progress and note; `restore(snap)` puts back exactly that: a deleted
     * word returns where it was, a reset word gets its schedule back, a
     * removed sentence comes back.
     */
    snapshot(ids) {
      return ids.map((id) => {
        const i = rawIndex(id);
        return { id, i, raw: i >= 0 ? JSON.parse(JSON.stringify(state.library[i])) : null,
                 prog: state.words[id] ? state.words[id].slice() : null, note: state.notes[id] };
      }).filter((x) => x.raw);
    },
    restore(snap) {
      snap.slice().sort((a, b) => a.i - b.i).forEach(({ id, i, raw, prog, note }) => {
        // Whatever is there now (edited since, or gone) is replaced by the word as it was, in its old place —
        // in storage and in the list in memory, so both agree.
        const at = rawIndex(id);
        if (at >= 0) state.library.splice(at, 1);
        if (VS.byId[id]) VS.removeWords([id]);
        const pos = Math.min(i, state.library.length);
        state.library.splice(pos, 0, raw);
        const added = VS.addWords([raw]).added[0];
        if (added) {
          VS.words.splice(VS.words.indexOf(added), 1);
          const nextRaw = state.library[pos + 1];
          const before = nextRaw && VS.findWord(nextRaw.word, nextRaw.sense);
          const k = before ? VS.words.indexOf(before) : -1;
          VS.words.splice(k >= 0 ? k : VS.words.length, 0, added);
        }
        if (prog) state.words[id] = prog.slice(); else delete state.words[id];
        if (note) state.notes[id] = note; else delete state.notes[id];
      });
      save();
    },

    /** Delete words from the library, with their progress and notes. */
    deleteUserWords(ids) {
      const gone = new Set(ids.filter((id) => VS.byId[id]));
      if (!gone.size) return 0;
      state.library = state.library.filter((x) => !gone.has(VS.idOf(x)));
      gone.forEach((id) => { delete state.words[id]; delete state.notes[id]; });
      VS.removeWords([...gone]);
      save();
      return gone.size;
    },

    /** Put words back to "new": their recall schedule starts again. */
    resetWords(ids) {
      ids.forEach((id) => delete state.words[id]);
      save();
    },

    resetProgress() {
      // Words you added are content, not progress: they survive a reset.
      // The wallet and its folders are content too — words kept and organized,
      // not answers given.
      state = Object.assign(JSON.parse(JSON.stringify(DEFAULTS)), {
        settings: state.settings,
        library: state.library,
        wallet: state.wallet,
        walletFolders: state.walletFolders,
        pairs: state.pairs,
      });
      lastUndo = null;
      save();
    },

    /**
     * Delete everything this browser holds and return to the first day.
     * Words, notes, answers, history, streak, best times and settings all go;
     * the installed app itself stays. The caller must take a backup first —
     * this is the one action the app cannot undo.
     */
    startOver() {
      const ids = [...new Set([...Object.keys(VS.byId), ...state.library.map(VS.idOf)])];
      state = JSON.parse(JSON.stringify(DEFAULTS));
      lastUndo = null;
      VS.removeWords(ids);
      save();
      return ids.length;
    },

    WAIT_DAYS,
  };

  /** A word as it is stored: only the fields you typed (ids are derived). */
  function plain(w) {
    const out = {};
    ["word", "sense", "variant", "type", "level", "ipa", "definition", "example", "arabic",
     "synonyms", "antonyms", "context", "source", "memory", "mistake",
     "mine", "unsure", "audio", "goes", "tags", "added", "auto", "partial", "tries"].forEach((k) => {
      if (w.given && (k === "type" || k === "level") && !w.given[k]) return;     // a display default, not your choice
      const v = w[k];
      if (v == null || v === "") return;
      if (Array.isArray(v) && !v.length) return;
      if (typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length) return;
      out[k] = v;
    });
    return out;
  }

  /* ── Boot: the state loads (async) before any screen draws ────
     Priority: the IndexedDB database, then the old localStorage
     blob (migrated once, below, then deleted), then a fresh start.
     If the database opens but cannot be read, this visit runs in
     memory and the database is left untouched — overwriting it with
     defaults would be the one unforgivable outcome. */
  VS.store.ready = (async () => {
    await VS.db.ready;
    let migratedUnpurged = false;
    if (VS.db.available) {
      const loaded = await VS.db.loadAll().catch(() => null);
      if (loaded && loaded.hasData) {
        state = normalizeSaved(loaded.state);
        acked = VS.db.fingerprintMap(loaded.records);
      } else if (loaded) {
        acked = VS.db.emptyFingerprints();
        // First database boot. A learner upgrading from the old
        // localStorage app arrives with a blob: write it to the
        // database, and only once that transaction commits delete
        // the blob — a crash between the two steps just migrates
        // again next visit, never loses the words. A corrupt blob
        // is kept untouched (the old loader silently defaulted too).
        const legacy = VS.db.readLegacy();
        let migrated = null;
        if (legacy) {
          try { migrated = normalizeSaved(JSON.parse(legacy)); } catch (e) { migrated = null; }
        }
        if (migrated) {
          state = migrated;
          try {
            const records = VS.db.toRecords(state);
            await VS.db.applyDiff(VS.db.diffRecords(records, acked));
            acked = VS.db.fingerprintMap(records);
            VS.db.purgeLegacy();
          } catch (e) {
            migratedUnpurged = true;   // the queue below retries the write; purge follows its success
            notifyPersistError(e);
          }
        }
      } else {
        persistBlocked = true;
      }
    }

    // Your words join the library before any screen draws.
    VS.addWords(state.library);

    // Progress or notes without a word (a word deleted elsewhere, a merged
    // backup) are dropped on the next save.
    Object.keys(state.words).forEach((id) => { if (!VS.byId[id]) delete state.words[id]; });
    Object.keys(state.notes).forEach((id) => { if (!VS.byId[id]) delete state.notes[id]; });
    delete state.settings.showSample;

    loadedFlag = true;
    schedulePersist();   // first-visit sentinel + migration/normalization cleanup
    if (migratedUnpurged) flushPersist().then((ok) => { if (ok) VS.db.purgeLegacy(); });
    return true;
  })();
})();
