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
  /* The accent colours Settings → Look offers (blue is the default);
     a saved accent outside this list falls back to blue on load/restore. */
  const ACCENTS = ["blue", "teal", "sky", "violet", "plum", "rose", "cocoa", "amber", "graphite"];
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
    storageBarHiddenAt: "",                        // date the learner snoozed the storage notice (7 days)
    wallet: [],                                    // words met in an example, kept for later: [{ id, word, sentence, source, added, folder }]
    walletFolders: BUILTIN_FOLDERS.map((f) => ({ ...f })),   // General and Shared are built in; the rest are the learner's
    pairs: [],                                     // two words the learner mixes up, with the AI's comparison (views/pairs.js)
    votube: {
      "channels": [
        {
          "id": "UCHrD4qdeQc1BbpG6EPqDBcA",
          "title": "Z American English",
          "handle": "zamericanenglish",
          "avatar": "https://yt3.googleusercontent.com/NyQ3REFO7rvV-BwxEDcnMxElh5Q-QMIH5EGUU84JVxFPW5pesTq4Ee4bPzW2Lyf25BlwXEE3Fw=s900-c-k-c0x00ffffff-no-rj",
          "lists": [],
          "added": "2026-12-11"
        }
      ],
      "lists": [],
      "videos": {
        "UCHrD4qdeQc1BbpG6EPqDBcA": [
          {
            "id": "JxidWnNdypc",
            "title": "مسلسل حوار الأديان - ديفيد يلاحظ حب سارة لطارق - الحلقة ٥",
            "published": "2026-12-08T14:02:47+00:00",
            "short": false,
            "description": "لمتابعة الدروس بالترتيب وحل اختبار بعد كل حلقة ومزايا اخرى - حمل التطبيق المجاني الخاص بنا\n على اندرويد من هنا: \nhttp://bit.ly/zAmericanEnglish \n على ايفون من هنا\nhttp://bit.ly/zAmerican_iOS \nقم بمتابعتنا على جميع منصات التواصل الاجتماعي من هنا\nhttps://linktr.ee/zamericanenglish1\n\nالمزايا المجانية على التطبيق\n*********************\nمشاهدة كل الدروس مرتبه\nحل اختبارات عقب كل درس\nتحميل الملاحظات وملفات بي دي اف بها ملخصات الدرس\nخانة الكلمات للتمرن على الكلمات الجديدة في الدرس\nقسم المراجعة, لحفظ الكلمات الصعبة عليك والرجوع اليها لاحقا\nغرف الدردشة للتمرن مع باقي الطلبة على اجراء محادثات انجليزية\nـــــــــ\nالمزايا المدفوعة على التطبيق\n*******\nتحميل ومشاهدة الدروس بدون انترنت\nالمدرب الصوتي للتمرين على التلفظ بشكل صحيح\nمدرب التهجئة , لسماع وكتابة الكلمات والتمرين على التهجي\nمدرب الجمل : للتمرن على تكوين وصياغة الجملة بشكل صحيح\n****\nكورس شامل لتعلم اللغة الانجليزية من الصفر,كورس شامل لتعلم الانجليزية من الصفر,كورس شامل لتعلم اللغة الانجليزية,تعلم اللغه الانجليزيه,كورسات تعلم اللغة الانجليزية,شفر"
          },
          {
            "id": "G2Z4N-zYe94",
            "title": "تعلم الكلمات والثقافة مع مسلسل حوار الأديان - ٤ - طارق محاصر من ديفيد وراج؟!",
            "published": "2026-11-30T09:12:16+00:00",
            "short": false,
            "description": "لمتابعة الدروس بالترتيب وحل اختبار بعد كل حلقة ومزايا اخرى - حمل التطبيق المجاني الخاص بنا\n على اندرويد من هنا: \nhttp://bit.ly/zAmericanEnglish \n على ايفون من هنا\nhttp://bit.ly/zAmerican_iOS \nقم بمتابعتنا على جميع منصات التواصل الاجتماعي من هنا\nhttps://linktr.ee/zamericanenglish1\n\nالمزايا المجانية على التطبيق\n*********************\nمشاهدة كل الدروس مرتبه\nحل اختبارات عقب كل درس\nتحميل الملاحظات وملفات بي دي اف بها ملخصات الدرس\nخانة الكلمات للتمرن على الكلمات الجديدة في الدرس\nقسم المراجعة, لحفظ الكلمات الصعبة عليك والرجوع اليها لاحقا\nغرف الدردشة للتمرن مع باقي الطلبة على اجراء محادثات انجليزية\nـــــــــ\nالمزايا المدفوعة على التطبيق\n*******\nتحميل ومشاهدة الدروس بدون انترنت\nالمدرب الصوتي للتمرين على التلفظ بشكل صحيح\nمدرب التهجئة , لسماع وكتابة الكلمات والتمرين على التهجي\nمدرب الجمل : للتمرن على تكوين وصياغة الجملة بشكل صحيح\n****\nكورس شامل لتعلم اللغة الانجليزية من الصفر,كورس شامل لتعلم الانجليزية من الصفر,كورس شامل لتعلم اللغة الانجليزية,تعلم اللغه الانجليزيه,كورسات تعلم اللغة الانجليزية,شفر"
          },
          {
            "id": "6mSfGoY07DA",
            "title": "بيزنس السجون الخاصة في أمريكا | إزاي حبس البشر بقى تجارة بتكسب مليارات في البورصة؟ (شفرة أمريكا ٣)",
            "published": "2026-11-26T10:00:10+00:00",
            "short": false,
            "description": "لمتابعة الدروس بالترتيب وحل اختبار بعد كل حلقة ومزايا اخرى - حمل التطبيق المجاني الخاص بنا\n على اندرويد من هنا: \nhttp://bit.ly/zAmericanEnglish \n على ايفون من هنا\nhttp://bit.ly/zAmerican_iOS \nقم بمتابعتنا على جميع منصات التواصل الاجتماعي من هنا\nhttps://linktr.ee/zamericanenglish1\n\nالمزايا المجانية على التطبيق\n*********************\nمشاهدة كل الدروس مرتبه\nحل اختبارات عقب كل درس\nتحميل الملاحظات وملفات بي دي اف بها ملخصات الدرس\nخانة الكلمات للتمرن على الكلمات الجديدة في الدرس\nقسم المراجعة, لحفظ الكلمات الصعبة عليك والرجوع اليها لاحقا\nغرف الدردشة للتمرن مع باقي الطلبة على اجراء محادثات انجليزية\nـــــــــ\nالمزايا المدفوعة على التطبيق\n*******\nتحميل ومشاهدة الدروس بدون انترنت\nالمدرب الصوتي للتمرين على التلفظ بشكل صحيح\nمدرب التهجئة , لسماع وكتابة الكلمات والتمرين على التهجي\nمدرب الجمل : للتمرن على تكوين وصياغة الجملة بشكل صحيح\n****\nكورس شامل لتعلم اللغة الانجليزية من الصفر,كورس شامل لتعلم الانجليزية من الصفر,كورس شامل لتعلم اللغة الانجليزية,تعلم اللغه الانجليزيه,كورسات تعلم اللغة الانجليزية,شفر"
          },
          {
            "id": "RSbo8dU35Bg",
            "title": "تعلم الكلمات والثقافة مع مسلسل حوار الأديان - ٣ - فخ صلاة الجمعة في مانهاتن",
            "published": "2026-11-22T10:12:41+00:00",
            "short": false,
            "description": "لمتابعة الدروس بالترتيب وحل اختبار بعد كل حلقة ومزايا اخرى - حمل التطبيق المجاني الخاص بنا\n على اندرويد من هنا: \nhttp://bit.ly/zAmericanEnglish \n على ايفون من هنا\nhttp://bit.ly/zAmerican_iOS \nقم بمتابعتنا على جميع منصات التواصل الاجتماعي من هنا\nhttps://linktr.ee/zamericanenglish1\n\nالمزايا المجانية على التطبيق\n*********************\nمشاهدة كل الدروس مرتبه\nحل اختبارات عقب كل درس\nتحميل الملاحظات وملفات بي دي اف بها ملخصات الدرس\nخانة الكلمات للتمرن على الكلمات الجديدة في الدرس\nقسم المراجعة, لحفظ الكلمات الصعبة عليك والرجوع اليها لاحقا\nغرف الدردشة للتمرن مع باقي الطلبة على اجراء محادثات انجليزية\nـــــــــ\nالمزايا المدفوعة على التطبيق\n*******\nتحميل ومشاهدة الدروس بدون انترنت\nالمدرب الصوتي للتمرين على التلفظ بشكل صحيح\nمدرب التهجئة , لسماع وكتابة الكلمات والتمرين على التهجي\nمدرب الجمل : للتمرن على تكوين وصياغة الجملة بشكل صحيح\n****\nكورس شامل لتعلم اللغة الانجليزية من الصفر,كورس شامل لتعلم الانجليزية من الصفر,كورس شامل لتعلم اللغة الانجليزية,تعلم اللغه الانجليزيه,كورسات تعلم اللغة الانجليزية,شفر"
          },
          {
            "id": "gqnb07OYg5g",
            "title": "تعلم الكلمات والثقافة مع مسلسل حوار الأديان - ٢-  سر خبطة نص الليل والهمسة الي كشفت وش ديفيد الحقيقي",
            "published": "2026-11-16T11:02:05+00:00",
            "short": false,
            "description": "لمتابعة الدروس بالترتيب وحل اختبار بعد كل حلقة ومزايا اخرى - حمل التطبيق المجاني الخاص بنا\n على اندرويد من هنا: \nhttp://bit.ly/zAmericanEnglish \n على ايفون من هنا\nhttp://bit.ly/zAmerican_iOS \nقم بمتابعتنا على جميع منصات التواصل الاجتماعي من هنا\nhttps://linktr.ee/zamericanenglish1\n\nالمزايا المجانية على التطبيق\n*********************\nمشاهدة كل الدروس مرتبه\nحل اختبارات عقب كل درس\nتحميل الملاحظات وملفات بي دي اف بها ملخصات الدرس\nخانة الكلمات للتمرن على الكلمات الجديدة في الدرس\nقسم المراجعة, لحفظ الكلمات الصعبة عليك والرجوع اليها لاحقا\nغرف الدردشة للتمرن مع باقي الطلبة على اجراء محادثات انجليزية\nـــــــــ\nالمزايا المدفوعة على التطبيق\n*******\nتحميل ومشاهدة الدروس بدون انترنت\nالمدرب الصوتي للتمرين على التلفظ بشكل صحيح\nمدرب التهجئة , لسماع وكتابة الكلمات والتمرين على التهجي\nمدرب الجمل : للتمرن على تكوين وصياغة الجملة بشكل صحيح\n****\nكورس شامل لتعلم اللغة الانجليزية من الصفر,كورس شامل لتعلم الانجليزية من الصفر,كورس شامل لتعلم اللغة الانجليزية,تعلم اللغه الانجليزيه,كورسات تعلم اللغة الانجليزية,شفر"
          }
        ]
      },
      "fetchedAt": {
        "UCHrD4qdeQc1BbpG6EPqDBcA": 1797010721615
      },
      "watched": {}
    },   // local-YouTube channels, lists and cache (core/store-votube.js)
    readArticles: {},                              // article id → the day it was finished (views/articles.js)
    savedArticles: {},                             // article id → the day it was kept (views/articles.js)
    reminder: "",                                  // "9 PM": the daily calendar reminder the learner added (views/home.js)
    weekSeen: "",                                  // the Saturday of the last weekly report opened (core/week.js)
    milestone: 0,                                  // the highest mastered-words milestone celebrated
    celebrated: { v: 1, streak: 0, goalDate: "", smallDate: "", smallCount: 0, mediumDate: "", firstLearn: false, box6Date: "", lastSeen: "" },
    pathProgress: null,                            // chosen roadmap progress singleton (core/paths.js)
    best: {},                                      // "match" → best time in ms
    settings: { sound: true, rate: 0.9, textScale: 1, roundSize: 20, breakEvery: 50, dailyGoal: 50, effects: true, celebrations: true,
                accent: "blue", voice: "us", recorded: false, recordedChosen: false, autoplay: true, newPerDay: 10, autofill: true, grammarOnline: "ask", theme: "light", speak: false,
                readingSize: "md", readingFace: "serif", readingLead: "normal", readingMarks: true,
                quizTypes: ["meaning", "wordmean", "gap", "listen"], votubeOnline: "ask" },
  };

  const unpack = (p) => (Array.isArray(p) ? p : [p.box || 0, p.due || "", p.right || 0, p.wrong || 0]);

  /* ── Wallet folders ──────────────────────────────────────────────
     A folder is only a name and a stable id. General and Shared are built
     in: quick saves land in General, words sent by a friend in Shared. The
     learner can rename either, make more, and move slips between them. The
     id never changes, so a link keeps working after a rename. */
  function normalizeSaved(saved) {
    /* Fail safe, never default: a caller that gets null keeps the
       database (and any legacy blob) untouched instead of flushing
       session defaults over real words. Missing or throwing split-file
       normalizers are exactly the failure this guards against. */
    if (!VS.store || typeof VS.store._normalizeWallet !== "function" ||
        typeof VS.store._normalizePairs !== "function" ||
        typeof VS.store._normalizeVotube !== "function") return null;
    try {
      const st = Object.assign(JSON.parse(JSON.stringify(DEFAULTS)), saved, {
        settings: Object.assign({}, DEFAULTS.settings, saved && saved.settings),
      });
      st.celebrated = Object.assign({}, DEFAULTS.celebrated, st.celebrated);
      // Roadmap progress is a singleton the Paths screens create; a save
      // without that exact shape has no progress to keep — never invent it.
      if (!st.pathProgress || typeof st.pathProgress !== "object" || Array.isArray(st.pathProgress) ||
          typeof st.pathProgress.roadmapId !== "string" || !st.pathProgress.roadmapId ||
          typeof st.pathProgress.startedAt !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(st.pathProgress.startedAt)) {
        st.pathProgress = null;
      }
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
      VS.store._normalizeWallet(st);
      VS.store._normalizePairs(st);
      VS.store._normalizeVotube(st);
      // The old "this word has more than one meaning" question is gone. Drop
      // its stored flag so an old save never resurrects it; a spelling flag stays.
      if (!Array.isArray(st.library)) st.library = [];
      st.library.forEach((w) => { if (w && w.check && w.check.kind === "meaning") delete w.check; });
      const g = st.settings.dailyGoal;
      if (g && ![20, 50, 100, 200].includes(g)) st.settings.dailyGoal = g < 75 ? 50 : g < 150 ? 100 : g <= 150 ? 100 : 200;
      // The accent list is ACCENTS (Settings → Look): an old save carrying a
      // removed (or unknown) accent falls back to Ink blue, the default.
      if (!ACCENTS.includes(st.settings.accent)) st.settings.accent = "blue";
      return st;
    } catch (e) {
      return null;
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
  let persistDirty = false;
  let persistSeq = 0;                  // monotonic: incremented on every schedulePersist()
  let destructiveSeq = 0;              // sequence from which a whole-library delete is permitted (0 = none, see _allowDestructiveFlush)
  let flushing = null;                 // the in-flight flush promise, if any
  let loadedFlag = false;
  let persistBlocked = false;          // the database could not be read at boot: session only, DB untouched
  const persistErrorListeners = [];
  const persistSuccessListeners = [];

  function notifyPersistError(e) {
    persistErrorListeners.forEach((fn) => { try { fn(e); } catch (ignore) { /* a listener must not break saving */ } });
  }
  function notifyPersistSuccess() {
    persistSuccessListeners.forEach((fn) => { try { fn(); } catch (ignore) { /* a listener must not break saving */ } });
  }

  function schedulePersist() {
    /* Flush now, not after a debounce: a reload inside the old 150 ms
       window lost the last answer. Rapid saves still coalesce through
       the in-flight flush loop below (it re-reads state while dirty). */
    persistSeq++;
    persistDirty = true;
    flushPersist();
  }

  function flushPersist() {
    if (flushing) return flushing;
    flushing = (async () => {
      if (!loadedFlag) return true;   // pre-boot: never write the default state over the database
      if (!VS.db.available || persistBlocked) { persistDirty = false; return true; }
      let ok = true;
      while (persistDirty) {
        persistDirty = false;
        let records, diff, seqAtClone;
        try {
          seqAtClone = persistSeq;
          const snap = JSON.parse(JSON.stringify(state));
          records = VS.db.toRecords(snap);
          diff = VS.db.diffRecords(records, acked);
        } catch (e) {
          ok = false;
          persistDirty = true;         // retry on the next save/flush
          notifyPersistError(e);
          break;
        }
        /* Last line of defence against a bad state emptying the library
           (see normalizeSaved): only an explicit, sequence-tagged
           permission from Start over / delete / import may delete every
           word. The permission covers the next scheduled flush
           iteration and is spent by it — on an empty diff or a
           successful write — but never by a failed write, so a retry
           of the same deliberate delete stays permitted. */
        const eligible = destructiveSeq !== 0 && seqAtClone >= destructiveSeq;
        if (diff.empty) {
          if (eligible) destructiveSeq = 0;
          continue;
        }
        if (!eligible && acked && acked.library && acked.library.size > 0 &&
            records.library.length === 0 && (diff.deletes.library || []).length > 0) {
          ok = false;
          persistDirty = true;         // retry on the next save/flush
          notifyPersistError(new Error("refusing to delete the whole library"));
          break;
        }
        try {
          await VS.db.applyDiff(diff);
          acked = VS.db.fingerprintMap(records);
          if (eligible) destructiveSeq = 0;
        } catch (e) {
          ok = false;
          persistDirty = true;         // retry on the next save/flush (permission kept)
          notifyPersistError(e);
          break;
        }
      }
      if (ok) notifyPersistSuccess();
      return ok;
    })();
    flushing.then(() => { flushing = null; }, () => { flushing = null; });
    return flushing;
  }

  /* Closing the tab must not strand the last answer: flush again on
     hide/unload. Saves already flush immediately (no debounce window
     for a reload to slip through); this is belt and braces, and still
     best effort — a transaction started here may lose the race. */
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
    onPersisted(fn) { persistSuccessListeners.push(fn); },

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
      const beforeBox = before.entry ? before.entry[0] || 0 : 0;
      const goalBefore = (before.today.answered || 0) + (before.today.met || 0);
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
      VS.celebrate?.onGrade?.({ id, beforeBox, afterBox: e.box, goalBefore });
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
      VS.celebrate?.onUndo?.(t.id);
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
      destructiveSeq = persistSeq + 1; // Start over is the deliberate whole-library delete (next scheduled flush)
      save();
      VS.sessions?.purgeAll?.();   // kv sessions/browse/drafts go with the library (decision 16)
      VS.celebrate?.reseed?.();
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

  /* Internal surface for the split store files (core/store-wallet.js,
     store-pairs.js, store-articles.js, store-library.js): the one state
     object, its save queue and the small helpers they share. Screens
     never call these. */
  VS.store._state = () => state;
  VS.store._setState = (v) => { state = v; };
  VS.store._clearUndo = () => { lastUndo = null; };
  VS.store._flush = flushPersist;
  VS.store._allowDestructiveFlush = () => { destructiveSeq = persistSeq + 1; };
  VS.store._DEFAULTS = DEFAULTS;
  VS.store._save = save;
  VS.store._plain = plain;
  VS.store._rawIndex = rawIndex;
  VS.store._rawOf = rawOf;
  VS.store._unpack = unpack;
  VS.store._BUILTIN_FOLDERS = BUILTIN_FOLDERS;
  VS.store._MAX_FOLDERS = MAX_FOLDERS;
  VS.store._ACCENTS = ACCENTS;

  /* ── Boot: the state loads (async) before any screen draws ────
     Priority: the IndexedDB database, then the old localStorage
     blob (migrated on first database boot, and merged on every boot
     while it survives, below), then a fresh start.
     If the database opens but cannot be read — or its saved state
     cannot be normalized — this visit runs in memory and the
     database is left untouched: overwriting it with defaults would
     be the one unforgivable outcome. */
  VS.store.ready = (async () => {
    /* The wallet/pairs normalizers live in split files loaded after
       this one. Database reads are async, so boot can reach the
       normalize step before those files have run; wait briefly for
       them (they normally arrive within a tick or two) rather than
       normalizing blind. After the timeout, proceed regardless —
       normalizeSaved fails safe (null) when they are absent. */
    const normalizersDeadline = Date.now() + 3000;
    while (Date.now() < normalizersDeadline) {
      if (VS.store && typeof VS.store._normalizeWallet === "function" &&
          typeof VS.store._normalizePairs === "function" &&
          typeof VS.store._normalizeVotube === "function") break;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    await VS.db.ready;
    let migratedUnpurged = false;
    let mergedUnpurged = false;
    if (VS.db.available) {
      const loaded = await VS.db.loadAll().catch(() => null);
      if (loaded && loaded.hasData) {
        const normalized = normalizeSaved(loaded.state);
        acked = VS.db.fingerprintMap(loaded.records);
        if (normalized) {
          state = normalized;
        } else {
          // Saved words exist but could not be read safely: keep the
          // fingerprints (for the record) but block every flush, so
          // session defaults can never be written over the database.
          persistBlocked = true;
          notifyPersistError(new Error("saved data could not be read safely"));
        }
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

    /* Loaded from here on: the legacy merge below saves through the
       real flush queue, so the purge chained at the end of boot waits
       for the merged state to actually reach the database. */
    loadedFlag = true;

    /* Legacy merge-always bridge: a blob left by an old-code client can
       hold words the database never saw (once IndexedDB has data the
       blob used to be ignored forever). Merge it into the live state
       on every boot while it exists, and purge it only once the merged
       state is persisted below. A blob that cannot be read or
       normalized is kept untouched for the next attempt. On a first
       database boot the migration above already wrote + purged the
       blob, so readLegacy() is empty here and this step no-ops. */
    try {
      const legacyBlob = typeof VS.db.readLegacy === "function" ? VS.db.readLegacy() : null;
      if (legacyBlob) {
        let legacyState = null;
        try { legacyState = normalizeSaved(JSON.parse(legacyBlob)); } catch (e) { legacyState = null; }
        if (legacyState) {
          if (!state.settings.level && legacyState.settings && legacyState.settings.level) {
            state.settings.level = legacyState.settings.level;
          }
          if (!state.settings.dialect && legacyState.settings && legacyState.settings.dialect) {
            state.settings.dialect = legacyState.settings.dialect;
          }
          const payload = {
            app: "volish",
            words: legacyState.words, library: legacyState.library, notes: legacyState.notes,
            history: legacyState.history, done: legacyState.done, streak: legacyState.streak,
            pairs: legacyState.pairs, wallet: legacyState.wallet, walletFolders: legacyState.walletFolders,
            readArticles: legacyState.readArticles, savedArticles: legacyState.savedArticles,
          };
          try {
            if (typeof VS.store.mergeJSON === "function" &&
                VS.store.mergeJSON(JSON.stringify(payload))) mergedUnpurged = true;
          } catch (e) { /* a failed merge must not break boot; the blob stays */ }
        }
      }
    } catch (e) { /* the legacy bridge must not break boot */ }

    schedulePersist();   // first-visit sentinel + migration/normalization cleanup
    if (migratedUnpurged || mergedUnpurged) {
      flushPersist().then((ok) => {
        // A blocked/memory flush reports true without writing anything:
        // purging then would delete the only copy. Purge only on a real write.
        if (ok && VS.db.available && !persistBlocked) VS.db.purgeLegacy();
      });
    }
    return true;
  })();
})();
