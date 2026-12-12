/* core/paths.js — guided English roadmaps: a static curriculum catalog
   plus pure progress math.
   ------------------------------------------------------------------
   Why this file exists: roadmaps are static curriculum data (levels,
   phases, skill splits and resources a learner follows from outside
   the app), while progress on a chosen roadmap is a small pure-shaped
   singleton (the persisted state key "pathProgress") owned and
   persisted by core/store.js / core/db.js. This module stores nothing
   and draws nothing: every function takes plain data and returns plain
   data, or a new progress object, so the whole surface runs in node
   tests with no browser globals beyond the VS namespace resolution
   below (the same pattern as core/celebrate.js).

   All dates are local "YYYY-MM-DD" keys. Keys are built and compared
   as calendar days (epoch-day arithmetic via UTC getters/pads only),
   never by round-tripping through a timezone-shifting conversion, so
   a day means the same day everywhere this file runs.

     VS.paths.SKILLS / DAILY_MINUTES / ROADMAPS  → the catalog
     VS.paths.parseKey / isValidKey / epochDay / keyFromEpoch
     VS.paths.isSunday / addDaysKey / todayKey   → date-key math
     VS.paths.formatKey                          → "5 June 2027" display date
     VS.paths.studyDays / durationWeeks / projectedFinishKey
     VS.paths.byId / forLevel                    → catalog lookups
     VS.paths.newProgress                        → a fresh singleton
     VS.paths.generateDay                        → one day's four tasks
     VS.paths.phaseIndexFor / dayComplete / streak / weekRestLeft
     VS.paths.markTaskDone / markRest / markCheckin
     VS.paths.withDailyMinutes / summary
   ------------------------------------------------------------------ */
(function () {
  "use strict";

  /* vs.js puts the namespace on window.VS; node tests stub a global
     VS. Resolve either, and never reach for stored state at load time. */
  const VS = (typeof globalThis !== "undefined" && globalThis.VS) ||
    (typeof window !== "undefined" && window.VS) || {};
  try { if (typeof globalThis !== "undefined" && !globalThis.VS) globalThis.VS = VS; } catch (e) { /* frozen global */ }
  try { if (typeof window !== "undefined" && !window.VS) window.VS = VS; } catch (e) { /* frozen window */ }

  const SKILLS = [
    { id: "listening", label: "Listening" },
    { id: "reading", label: "Reading" },
    { id: "speaking", label: "Speaking" },
    { id: "writing", label: "Writing" },
    { id: "vocabulary", label: "Vocabulary" },
    { id: "grammar", label: "Grammar" },
  ];
  const SKILL_LABEL = {};
  SKILLS.forEach((s) => { SKILL_LABEL[s.id] = s.label; });

  const DAILY_MINUTES = [30, 45, 60];

  /* Resource urls stay "" on purpose: links are a founder TODO, and an
     invented URL would send learners somewhere nobody has checked. */
  const ROADMAPS = [
    {
      id: "a1-a2",
      title: "Elementary",
      badge: "A1 → A2",
      kind: "level",
      fromLevel: "A1",
      estimatedHours: 100,
      promise: "Speak, understand, and read about your daily life in clear American English — from your first sentences to real conversations.",
      outcomes: [
        "Write short messages and notes about your daily life.",
        "Write a short paragraph about people, places, and past events.",
        "Hold a simple conversation without switching languages.",
      ],
      skillSplit: { listening: 20, reading: 15, speaking: 20, writing: 10, vocabulary: 20, grammar: 15 },
      phases: [
        { name: "Sounds & First Sentences", leadSkill: "listening", pct: [0, 25], focus: "Build the sounds Arabic speakers find hardest (P/B, V/F, short and long vowels) and simple present-tense sentences about you, your family, and your daily routine." },
        { name: "Everyday Life", leadSkill: "speaking", pct: [25, 50], focus: "Handle shopping, time, dates, prices, and directions with short questions and polite requests." },
        { name: "People, Places & Past Events", leadSkill: "reading", pct: [50, 75], focus: "Talk and read about past events and simple stories using past forms and common connectors." },
        { name: "Confident A2", leadSkill: "writing", pct: [75, 100], focus: "Write messages, notes, and short paragraphs, and hold a simple conversation without switching languages." },
      ],
      resources: {
        listening: [
          { name: "VOA Learning English", note: "slow-speed leveled lessons", url: "" },
          { name: "StorylineOnline", note: "picture books read aloud, clear American speech", url: "" },
        ],
        reading: [
          { name: "ESL Fast", note: "short beginner stories", url: "" },
          { name: "USA Learns", note: "beginner daily-life reading", url: "" },
        ],
        speaking: [
          { name: "USA Learns", note: "listen-and-repeat dialogues", url: "" },
          { name: "Forvo", note: "check American pronunciation before speaking", url: "" },
        ],
        writing: [
          { name: "ESL Fast", note: "model essays to adapt", url: "" },
          { name: "Tatoeba", note: "model sentences to make your own", url: "" },
        ],
        vocabulary: [
          { name: "Cambridge Dictionary", note: "American pronunciation setting", url: "" },
          { name: "VOA Learning English", note: "leveled vocabulary lessons", url: "" },
        ],
        grammar: [
          { name: "USA Learns", note: "beginner grammar in daily-life context", url: "" },
          { name: "VOA Learning English", note: "beginner grammar series", url: "" },
        ],
      },
    },
    {
      id: "a2-b1",
      title: "Intermediate",
      badge: "A2 → B1",
      kind: "level",
      fromLevel: "A2",
      estimatedHours: 175,
      promise: "Handle travel, work, and daily life on your own, and explain things, opinions, and plans clearly.",
      outcomes: [
        "Write a short opinion about a familiar topic.",
        "Handle unprepared travel and work situations on your own.",
        "Repair a misunderstanding and keep speaking.",
      ],
      skillSplit: { listening: 20, reading: 20, speaking: 20, writing: 15, vocabulary: 15, grammar: 10 },
      phases: [
        { name: "Travel & Daily Problems", leadSkill: "listening", pct: [0, 25], focus: "Transport, hotels, health, and asking for help; present, past, and future forms for plans, experiences, and problems." },
        { name: "Stories & Opinions", leadSkill: "speaking", pct: [25, 50], focus: "Narrate past events, give reasons, compare, and suggest — and follow the main points of radio and TV programmes." },
        { name: "Work & Study Texts", leadSkill: "reading", pct: [50, 75], focus: "Emails, articles, and instructions; conditionals and passives for factual language, and connectors for clearer speech and writing." },
        { name: "Independent B1", leadSkill: "writing", pct: [75, 100], focus: "Short opinion writing, unprepared travel and work situations, and self-repair strategies; first regular exposure to British and international listening." },
      ],
      resources: {
        listening: [
          { name: "VOA Learning English", note: "intermediate lessons", url: "" },
          { name: "Randall's ESL Cyber Listening Lab", note: "leveled listening quizzes and dialogues", url: "" },
        ],
        reading: [
          { name: "ESL Fast", note: "intermediate essays", url: "" },
          { name: "VOA Learning English", note: "graded articles", url: "" },
        ],
        speaking: [
          { name: "USA Learns", note: "dialogue practice", url: "" },
          { name: "Forvo", note: "American pronunciation check", url: "" },
        ],
        writing: [
          { name: "Tatoeba", note: "model sentences to make your own", url: "" },
          { name: "ESL Fast", note: "essay models to adapt", url: "" },
        ],
        vocabulary: [
          { name: "Cambridge Dictionary", note: "American audio", url: "" },
          { name: "VOA Learning English", note: "word and topic lessons", url: "" },
        ],
        grammar: [
          { name: "USA Learns", note: "grammar in context", url: "" },
          { name: "VOA Learning English", note: "leveled grammar sections", url: "" },
        ],
      },
    },
    {
      id: "b1-b2",
      title: "Upper-intermediate",
      badge: "B1 → B2",
      kind: "level",
      fromLevel: "B1",
      estimatedHours: 175,
      promise: "Discuss familiar and new topics fluently, follow fast speech, and write clear, detailed English for work and study.",
      outcomes: [
        "Follow fast speech and news in context.",
        "Write clear emails and short essays.",
        "Hold a 10-minute conversation without translating first.",
      ],
      skillSplit: { listening: 20, reading: 20, speaking: 20, writing: 20, vocabulary: 10, grammar: 10 },
      phases: [
        { name: "Faster, Varied Speech", leadSkill: "listening", pct: [0, 25], focus: "Interviews, presentations, and films across American and British accents; note-taking and separating opinion from fact." },
        { name: "Argument & Discussion", leadSkill: "speaking", pct: [25, 50], focus: "Agreeing, hedging, and interrupting politely; hypothesising; pronunciation aimed at stress and clear intonation." },
        { name: "Complex Texts", leadSkill: "reading", pct: [50, 75], focus: "News and academic or work articles with implied meaning; paraphrase, collocation, and word families." },
        { name: "Detailed Writing", leadSkill: "writing", pct: [75, 100], focus: "Essays, reports, and emails with precise register; editing your own work for accuracy and flow." },
      ],
      resources: {
        listening: [
          { name: "BBC Learning English", note: "leveled listening, including News Review", url: "" },
          { name: "TED Talks", note: "authentic talks with free transcripts", url: "" },
        ],
        reading: [
          { name: "British Council LearnEnglish", note: "upper-intermediate reading", url: "" },
          { name: "BBC Learning English", note: "graded news stories", url: "" },
        ],
        speaking: [
          { name: "Forvo", note: "American, British, or Australian recordings", url: "" },
          { name: "YouGlish", note: "real spoken clips for a word or phrase", url: "" },
        ],
        writing: [
          { name: "Tatoeba", note: "collocations and model sentences", url: "" },
          { name: "British Council LearnEnglish", note: "writing section", url: "" },
        ],
        vocabulary: [
          { name: "Cambridge Dictionary", note: "collocations, American and British audio", url: "" },
          { name: "TED Talks transcripts", note: "harvest topic vocabulary", url: "" },
        ],
        grammar: [
          { name: "British Council LearnEnglish", note: "B1-B2 reference and exercises", url: "" },
          { name: "BBC Learning English", note: "grammar series", url: "" },
        ],
      },
    },
    {
      id: "b2-c1",
      title: "Advanced",
      badge: "B2 → C1",
      kind: "level",
      fromLevel: "B2",
      estimatedHours: 200,
      promise: "Express nuance and professional judgement in English, and follow academic and workplace discussion without strain.",
      outcomes: [
        "Follow long articles, lectures, and meetings in English.",
        "Present ideas and negotiate at work with precision.",
        "Write reports and essays with control of register and style.",
      ],
      skillSplit: { listening: 20, reading: 25, speaking: 20, writing: 20, vocabulary: 10, grammar: 5 },
      phases: [
        { name: "Advanced Comprehension", leadSkill: "reading", pct: [0, 25], focus: "Long-form articles, lectures, and meetings; implicit meaning, stance, and discourse markers." },
        { name: "Professional Discussion", leadSkill: "speaking", pct: [25, 50], focus: "Presentations, negotiation, and academic debate; hedging, precision, humour, and repair when misunderstood." },
        { name: "Academic & Professional Genres", leadSkill: "writing", pct: [50, 75], focus: "Reports, proposals, and essays; cohesion and register from formal to informal; editing for C1 accuracy." },
        { name: "Independent Mastery", leadSkill: "listening", pct: [75, 100], focus: "Specialist and fast authentic speech across British, American, and Australian accents; synthesise sources and respond." },
      ],
      resources: {
        listening: [
          { name: "TED Talks", note: "specialist topics", url: "" },
          { name: "BBC Learning English", note: "News Review and advanced listening", url: "" },
        ],
        reading: [
          { name: "BBC Learning English", note: "advanced features and news stories", url: "" },
          { name: "British Council LearnEnglish", note: "advanced reading texts", url: "" },
        ],
        speaking: [
          { name: "YouGlish", note: "intonation and word stress in real clips", url: "" },
          { name: "Forvo", note: "word-stress and pronunciation models", url: "" },
        ],
        writing: [
          { name: "Tatoeba", note: "advanced sentence and collocation patterns", url: "" },
          { name: "British Council LearnEnglish", note: "essay and report writing guidance", url: "" },
        ],
        vocabulary: [
          { name: "Cambridge Dictionary", note: "advanced collocations and idioms", url: "" },
          { name: "TED Talks transcripts", note: "topic vocabulary", url: "" },
        ],
        grammar: [
          { name: "British Council LearnEnglish", note: "advanced reference", url: "" },
          { name: "BBC Learning English", note: "advanced grammar", url: "" },
        ],
      },
    },
    {
      id: "c1-c2",
      title: "Proficient",
      badge: "C1 → C2",
      kind: "level",
      fromLevel: "C1",
      estimatedHours: 250,
      promise: "Understand virtually everything you hear or read, and express yourself spontaneously with native-like precision — idiom, register, and all.",
      outcomes: [
        "Understand films, lectures, and debate across accents in real time.",
        "Argue, tell stories, and negotiate with idiomatic precision.",
        "Write essays and professional texts ready to publish.",
      ],
      skillSplit: { listening: 15, reading: 30, speaking: 20, writing: 25, vocabulary: 5, grammar: 5 },
      phases: [
        { name: "Wide & Deep Reading", leadSkill: "reading", pct: [0, 25], focus: "Literary and specialist texts: complex syntax, irony, and implied cultural references." },
        { name: "Authentic Listening Mastery", leadSkill: "listening", pct: [25, 50], focus: "Lectures, panel debates, and films across accents and registers; catching nuance, attitude, and humour in real time." },
        { name: "Spontaneous Precision", leadSkill: "speaking", pct: [50, 75], focus: "Debate, storytelling, and negotiation with idiomatic collocation, fine intonation, and full register control." },
        { name: "Publishable Writing", leadSkill: "writing", pct: [75, 100], focus: "Nuanced essays and professional or academic texts; concision, style, and editing like a native editor." },
      ],
      resources: {
        listening: [
          { name: "TED Talks", note: "specialist talks", url: "" },
          { name: "BBC Learning English", note: "documentary and news-review listening", url: "" },
        ],
        reading: [
          { name: "BBC Learning English", note: "features and essays", url: "" },
          { name: "British Council LearnEnglish", note: "advanced long texts", url: "" },
        ],
        speaking: [
          { name: "YouGlish", note: "idiom and intonation in real speech", url: "" },
          { name: "Forvo", note: "fine pronunciation models", url: "" },
        ],
        writing: [
          { name: "Tatoeba", note: "nuanced sentence patterns", url: "" },
          { name: "British Council LearnEnglish", note: "advanced writing guides", url: "" },
        ],
        vocabulary: [
          { name: "Cambridge Dictionary", note: "idiom and collocation nuance", url: "" },
          { name: "YouGlish", note: "idioms as actually spoken", url: "" },
        ],
        grammar: [
          { name: "British Council LearnEnglish", note: "advanced reference", url: "" },
          { name: "BBC Learning English", note: "advanced grammar", url: "" },
        ],
      },
    },
    {
      id: "ielts",
      title: "IELTS Boost",
      badge: "B1+ → Band 6.0-7.5",
      kind: "exam",
      fromLevel: "B1",
      estimatedHours: 120,
      promise: "Learn every task format, then practise under real exam timing until your band-descriptor weaknesses are fixed.",
      outcomes: [
        "Pick Academic or General Training on day one and keep it.",
        "Know every task format and its timing.",
        "Practise under real exam timing every week.",
      ],
      skillSplit: { listening: 25, reading: 25, speaking: 20, writing: 20, vocabulary: 5, grammar: 5 },
      phases: [
        { name: "Format & Baseline", leadSkill: "listening", pct: [0, 25], focus: "Fix Academic or General Training, learn all four test formats and the band descriptors, and take baseline timed section tests." },
        { name: "Task Skills", leadSkill: "writing", pct: [25, 50], focus: "Listening Parts 1-4, Reading question types, Writing Task 1 and Task 2, and Speaking Parts 1-3 including the long turn." },
        { name: "Band Strategy", leadSkill: "speaking", pct: [50, 75], focus: "Raise the descriptors where marks are actually lost: paraphrasing, collocation, grammar range, coherence, and fluency — with an error log from every timed drill." },
        { name: "Timed Simulation", leadSkill: "reading", pct: [75, 100], focus: "Weekly full timed mocks under exam conditions, timed review of every section, and a final-week plan." },
      ],
      resources: {
        listening: [
          { name: "Official IELTS sample questions", note: "free real-format samples, Parts 1-4", url: "" },
          { name: "BBC Learning English", note: "listening at authentic speed", url: "" },
        ],
        reading: [
          { name: "Official IELTS sample questions", note: "module-matched passages", url: "" },
          { name: "IELTS Liz", note: "question-type strategies", url: "" },
        ],
        speaking: [
          { name: "IELTS Liz", note: "Part 1, 2, and 3 frameworks and sample answers", url: "" },
          { name: "IELTS Buddy", note: "model answers and band explanations", url: "" },
        ],
        writing: [
          { name: "IELTS Liz", note: "Task 1 and Task 2 structure", url: "" },
          { name: "IELTS Buddy", note: "band-scored model answers", url: "" },
        ],
        vocabulary: [
          { name: "IELTS Liz", note: "topic vocabulary and paraphrasing", url: "" },
          { name: "Cambridge Dictionary", note: "academic collocations", url: "" },
        ],
        grammar: [
          { name: "IELTS Liz", note: "sentence range and common-error correction", url: "" },
          { name: "British Council LearnEnglish", note: "grammar-range exercises", url: "" },
        ],
      },
    },
    {
      id: "work",
      title: "Work English",
      badge: "B1 → B2 · Work",
      kind: "work",
      fromLevel: "B1",
      estimatedHours: 90,
      promise: "Run meetings, write clear professional emails, and interview confidently in English.",
      outcomes: [
        "Introduce yourself and your work clearly.",
        "Run a meeting and write a clear professional email.",
        "Answer interview questions with STAR stories.",
      ],
      skillSplit: { listening: 20, reading: 15, speaking: 30, writing: 20, vocabulary: 10, grammar: 5 },
      phases: [
        { name: "Workplace Foundations", leadSkill: "speaking", pct: [0, 25], focus: "Introduce yourself and your work, small talk, polite requests, and email basics: subject lines, greetings, clear requests, and sign-offs." },
        { name: "Meetings & Calls", leadSkill: "listening", pct: [25, 50], focus: "Status updates, opinions, agreeing and disagreeing politely, clarifying, and action points; following fast calls and taking notes." },
        { name: "Professional Writing", leadSkill: "writing", pct: [50, 75], focus: "Concise emails, reports, and messages; tone from direct to diplomatic, requests and refusals, and summarising decisions." },
        { name: "Interviews & Presentations", leadSkill: "speaking", pct: [75, 100], focus: "STAR interview answers, presentation structure and questions, negotiation basics, and handling unexpected questions." },
      ],
      resources: {
        listening: [
          { name: "TED Talks", note: "business talks as presentation models", url: "" },
          { name: "BBC Learning English", note: "workplace discussion listening", url: "" },
        ],
        reading: [
          { name: "British Council LearnEnglish", note: "work-related texts and emails", url: "" },
          { name: "BBC Learning English", note: "business news stories", url: "" },
        ],
        speaking: [
          { name: "TED Talks", note: "hook, signposting, and questions", url: "" },
          { name: "Forvo", note: "pronunciation of work terminology and names", url: "" },
        ],
        writing: [
          { name: "British Council LearnEnglish", note: "email and writing guidance", url: "" },
          { name: "Tatoeba", note: "professional patterns in full sentences", url: "" },
        ],
        vocabulary: [
          { name: "Cambridge Dictionary", note: "business collocations", url: "" },
          { name: "Tatoeba", note: "work phrases in full sentences", url: "" },
        ],
        grammar: [
          { name: "British Council LearnEnglish", note: "politeness and modals for requests", url: "" },
          { name: "BBC Learning English", note: "grammar for clarity", url: "" },
        ],
      },
    },
  ];

  /* ── Small helpers ─────────────────────────────────────────────── */

  const isLeapYear = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const positiveMod = (n, m) => ((n % m) + m) % m;
  const pad = (v, len) => String(v).padStart(len, "0");

  function validDailyMinutes(v) {
    const n = Number(v);
    return DAILY_MINUTES.includes(n) ? n : 45;
  }

  function cloneProgress(progress) {
    if (!progress || typeof progress !== "object" || Array.isArray(progress)) return null;
    try { return JSON.parse(JSON.stringify(progress)); } catch (e) { return null; }
  }

  function roadmapHours(roadmap) {
    if (!roadmap) return 0;
    return roadmap.estimatedHours !== undefined ? roadmap.estimatedHours : roadmap.hours;
  }

  function ensureDays(progress) {
    if (!progress.days || typeof progress.days !== "object" || Array.isArray(progress.days)) {
      progress.days = {};
    }
    return progress.days;
  }

  /* ── Date keys (local YYYY-MM-DD; no timezone-shifting conversions) ── */

  function parseKey(key) {
    if (typeof key !== "string") return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
    if (!m) return null;
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    if (mo < 1 || mo > 12) return null;
    const dim = mo === 2 && isLeapYear(y) ? 29 : DAYS_IN_MONTH[mo - 1];
    if (d < 1 || d > dim) return null;
    return { y: y, m: mo, d: d };
  }

  function isValidKey(key) {
    return parseKey(key) !== null;
  }

  function epochDay(key) {
    const p = parseKey(key);
    if (!p) return NaN;
    return Math.round(Date.UTC(p.y, p.m - 1, p.d) / 86400000);
  }

  function keyFromEpoch(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return null;
    const dt = new Date(Math.round(v) * 86400000);
    return pad(dt.getUTCFullYear(), 4) + "-" + pad(dt.getUTCMonth() + 1, 2) + "-" + pad(dt.getUTCDate(), 2);
  }

  /* 1970-01-01 (epoch 0) was a Thursday (UTC weekday 4). */
  function weekdayFromEpoch(epoch) {
    return positiveMod(epoch + 4, 7);
  }

  function isSunday(key) {
    const e = epochDay(key);
    if (!Number.isFinite(e)) return false;
    return weekdayFromEpoch(e) === 0;
  }

  function addDaysKey(key, n) {
    const e = epochDay(key);
    const step = Number(n);
    if (!Number.isFinite(e) || !Number.isFinite(step)) return null;
    return keyFromEpoch(e + Math.trunc(step));
  }

  function todayKey(date) {
    const d = date === undefined ? new Date() : date;
    if (!(d instanceof Date) || !Number.isFinite(d.getTime())) return null;
    return pad(d.getFullYear(), 4) + "-" + pad(d.getMonth() + 1, 2) + "-" + pad(d.getDate(), 2);
  }

  /* Display form of a key ("2027-06-05" → "5 June 2027"): built from
     the parsed parts through a local Date, so the day never shifts
     with the timezone. Invalid keys display as "" — callers omit the
     date rather than show a wrong one. */
  function formatKey(key) {
    const p = parseKey(key);
    if (!p) return "";
    try {
      return new Date(p.y, p.m - 1, p.d).toLocaleDateString("en-GB", {
        day: "numeric", month: "long", year: "numeric",
      });
    } catch (e) { return ""; }
  }

  /* ── Study-day arithmetic ──────────────────────────────────────── */

  function studyDays(hours, dailyMinutes) {
    const h = Number(hours), m = Number(dailyMinutes);
    if (!Number.isFinite(h) || !Number.isFinite(m) || h <= 0 || m <= 0) return 0;
    return Math.ceil((h * 60) / m);
  }

  function durationWeeks(hours, dailyMinutes) {
    const h = Number(hours), m = Number(dailyMinutes);
    if (!Number.isFinite(h) || !Number.isFinite(m) || h <= 0 || m <= 0) return 0;
    /* One rounding, straight from the spec formula: hours*60/(minutes*6)
       (six study days a week). Routing through studyDays first rounded
       twice — 200h@45 came out as 45 weeks instead of 44. */
    return Math.round((h * 60) / (m * 6));
  }

  function projectedFinishKey(startKey, hours, dailyMinutes) {
    const need = studyDays(hours, dailyMinutes);
    let epoch = epochDay(startKey);
    if (!Number.isFinite(epoch) || need <= 0) return null;
    let counted = 0;
    for (let i = 0; i < 4000; i++) {
      if (weekdayFromEpoch(epoch) !== 0) {
        counted++;
        if (counted === need) return keyFromEpoch(epoch);
      }
      epoch++;
    }
    return null;
  }

  /* ── Catalog lookups ───────────────────────────────────────────── */

  function byId(id) {
    if (typeof id !== "string") return null;
    for (let i = 0; i < ROADMAPS.length; i++) {
      if (ROADMAPS[i].id === id) return ROADMAPS[i];
    }
    return null;
  }

  function forLevel(level) {
    if (typeof level !== "string") return null;
    for (let i = 0; i < ROADMAPS.length; i++) {
      const r = ROADMAPS[i];
      if (r.fromLevel === level && r.kind === "level") return r;
    }
    return null;
  }

  /* ── Progress singleton ────────────────────────────────────────── */

  function newProgress(roadmapId, dailyMinutes, startKey) {
    return {
      roadmapId: roadmapId,
      startedAt: startKey,
      dailyMinutes: validDailyMinutes(dailyMinutes),
      days: {},
      restDaysUsed: 0,
    };
  }

  function dayComplete(entry) {
    return !!(entry && (entry.rest === true || entry.checkin === true ||
      (Array.isArray(entry.tasksDone) && entry.tasksDone.length >= 4)));
  }

  function phaseIndexFor(roadmap, progress) {
    if (!roadmap || !progress || typeof progress !== "object") return 0;
    const total = studyDays(roadmapHours(roadmap), progress.dailyMinutes);
    if (!total) return 0;
    const days = progress.days && typeof progress.days === "object" ? progress.days : {};
    let completed = 0;
    /* Only days with all four tasks done count as completed study days:
       rest days and Sunday check-ins keep the streak alive but do not
       advance the phase. (They counted here before the fix round, which
       let a check-in-only stretch jump a phase.) */
    Object.keys(days).forEach((k) => {
      const entry = days[k];
      if (entry && Array.isArray(entry.tasksDone) && entry.tasksDone.length >= 4) completed++;
    });
    const ratio = completed / total;
    return Math.min(3, Math.floor(ratio * 4));
  }

  /* ── Daily generation ──────────────────────────────────────────── */

  const ROTATION_ORDER = ["listening", "reading", "speaking", "writing", "grammar"];
  const ROTATION_PAIRS = [
    ["listening", "speaking"],
    ["reading", "writing"],
    ["speaking", "grammar"],
    ["writing", "listening"],
    ["grammar", "reading"],
  ];
  const IELTS_ROTATION = ["listening", "reading", "speaking", "writing"];

  function cyclicNextSkill(current, used) {
    const start = ROTATION_ORDER.indexOf(current);
    for (let step = 1; step <= ROTATION_ORDER.length; step++) {
      const cand = ROTATION_ORDER[positiveMod(start + step, ROTATION_ORDER.length)];
      if (!used.has(cand)) return cand;
    }
    return null;
  }

  function firstUnusedSkill(used) {
    for (let i = 0; i < ROTATION_ORDER.length; i++) {
      if (!used.has(ROTATION_ORDER[i])) return ROTATION_ORDER[i];
    }
    return null;
  }

  /* Minutes per task: a floor first (5 minutes when the day totals at
     least 20, else an even split of the total), then the spare minutes
     shared out by skill weight with largest-remainder rounding (ties
     to the first task). Every task stays at or above the floor, none
     goes negative, and the parts always sum to the total — for any
     positive total, however small. (The old round-then-fix algorithm
     could drive a task negative on tiny totals, e.g. total 1.) */
  function allocateMinutes(skills, roadmap, target) {
    const weights = skills.map((s) => {
      const w = Number(roadmap.skillSplit && roadmap.skillSplit[s]);
      return Number.isFinite(w) && w > 0 ? w : 1;
    });
    const sumW = weights.reduce((a, b) => a + b, 0) || 1;
    const n = skills.length;
    const total = Math.max(0, Math.round(Number(target) || 0));
    const floorMin = total >= 20 ? 5 : Math.floor(total / n);
    const minutes = weights.map(() => floorMin);
    const spare = total - floorMin * n;
    if (spare > 0) {
      const raw = weights.map((w) => (spare * w) / sumW);
      const adds = raw.map((r) => Math.floor(r));
      let leftover = spare - adds.reduce((a, b) => a + b, 0);
      const order = adds.map((_, i) => i).sort((x, y) => {
        const fx = raw[x] - adds[x], fy = raw[y] - adds[y];
        return fy !== fx ? fy - fx : x - y;
      });
      for (let k = 0; k < order.length && leftover > 0; k++) { adds[order[k]]++; leftover--; }
      for (let i = 0; i < n; i++) minutes[i] += adds[i];
    }
    return minutes;
  }

  function skillsForDay(roadmap, phaseIndex, epoch) {
    const phases = roadmap.phases || [];
    const phase = phases[Math.min(Math.max(phaseIndex, 0), phases.length - 1)] || {};
    let lead = phase.leadSkill;
    if (!ROTATION_ORDER.includes(lead)) lead = "listening";

    /* IELTS final phase: the lead rotates daily instead of following
       the pair rotation, and the next two rotation skills follow it. */
    if (roadmap.id === "ielts" && phaseIndex === 3) {
      lead = IELTS_ROTATION[positiveMod(epoch, 4)];
      const li = IELTS_ROTATION.indexOf(lead);
      return ["vocabulary", lead,
        IELTS_ROTATION[positiveMod(li + 1, 4)],
        IELTS_ROTATION[positiveMod(li + 2, 4)]];
    }

    const used = new Set(["vocabulary", lead]);
    const rot = [];
    const pair = ROTATION_PAIRS[positiveMod(epoch, 5)] || [];
    pair.forEach((entry) => {
      let v = entry;
      if (v === lead) {
        v = cyclicNextSkill(lead, used);
        if (!v || used.has(v)) v = firstUnusedSkill(used);
      }
      if (v) {
        rot.push(v);
        used.add(v);
      }
    });
    const seen = new Set();
    const deduped = [];
    rot.forEach((s) => {
      if (!seen.has(s)) { seen.add(s); deduped.push(s); }
    });

    let skills = ["vocabulary", lead].concat(deduped);
    skills = skills.filter((s, i) => skills.indexOf(s) === i).slice(0, 4);

    if (skills.length < 4) {
      const start = ROTATION_ORDER.indexOf(lead);
      for (let step = 1; step <= ROTATION_ORDER.length && skills.length < 4; step++) {
        const cand = ROTATION_ORDER[positiveMod(start + step, ROTATION_ORDER.length)];
        if (!skills.includes(cand)) skills.push(cand);
      }
      for (let i = 0; i < ROTATION_ORDER.length && skills.length < 4; i++) {
        if (!skills.includes(ROTATION_ORDER[i])) skills.push(ROTATION_ORDER[i]);
      }
    }
    return skills;
  }

  function generateDay(roadmap, phaseIndex, dateKey, dailyMinutes) {
    if (isSunday(dateKey)) return { sunday: true, tasks: [] };
    if (!roadmap || !Array.isArray(roadmap.phases) || !roadmap.phases.length) {
      return { sunday: false, tasks: [] };
    }
    const epoch = epochDay(dateKey);
    if (!Number.isFinite(epoch)) return { sunday: false, tasks: [] };

    let ph = Math.trunc(Number(phaseIndex));
    if (!Number.isFinite(ph)) ph = 0;
    ph = Math.min(Math.max(ph, 0), roadmap.phases.length - 1);

    const asked = Number(dailyMinutes);
    const target = Number.isFinite(asked) && asked > 0 ? Math.round(asked) : 45;

    const skills = skillsForDay(roadmap, ph, epoch);
    const minutes = allocateMinutes(skills, roadmap, target);

    const tasks = skills.map((skill, i) => {
      const list = roadmap.resources && Array.isArray(roadmap.resources[skill]) ? roadmap.resources[skill] : [];
      const res = list[0] || {};
      return {
        id: skill,
        skill: skill,
        label: SKILL_LABEL[skill] || skill,
        minutes: minutes[i],
        resourceName: res.name || "",
        resourceNote: res.note || "",
        url: "",
        kind: skill === "vocabulary" ? "vocabulary" : "resource",
      };
    });
    return { sunday: false, tasks: tasks };
  }

  /* ── Streak and weekly rest ────────────────────────────────────── */

  function streak(progress, today) {
    if (!progress || typeof progress !== "object") return 0;
    if (!isValidKey(today)) return 0;
    const days = progress.days && typeof progress.days === "object" ? progress.days : {};
    const hasStart = isValidKey(progress.startedAt);
    let cursor = today;
    if (!dayComplete(days[cursor])) {
      cursor = addDaysKey(cursor, -1);
      if (!cursor) return 0;
      if (hasStart && cursor < progress.startedAt) return 0;
    }
    let count = 0;
    while (count < 3660 && cursor && isValidKey(cursor)) {
      if (hasStart && cursor < progress.startedAt) break;
      if (!dayComplete(days[cursor])) break;
      count++;
      cursor = addDaysKey(cursor, -1);
    }
    return count;
  }

  function weekRestLeft(progress, dateKey) {
    if (!isValidKey(dateKey) || !progress || typeof progress !== "object") return 1;
    const epoch = epochDay(dateKey);
    const offset = positiveMod(weekdayFromEpoch(epoch) + 6, 7);
    const monday = epoch - offset;
    const days = progress.days && typeof progress.days === "object" ? progress.days : {};
    let count = 0;
    for (let i = 0; i < 7; i++) {
      const entry = days[keyFromEpoch(monday + i)];
      if (entry && entry.rest === true) count++;
    }
    return Math.max(0, 1 - count);
  }

  /* ── Progress transforms (always new objects, never mutate input) ── */

  function markTaskDone(progress, dateKey, taskId, dailyMinutesForEntry) {
    const next = cloneProgress(progress);
    if (!next || typeof dateKey !== "string" || !dateKey) return next;
    /* Only real skill ids may be recorded: four bogus marks must not be
       able to complete a day. */
    if (!taskId || !SKILL_LABEL[taskId]) return next;
    const days = ensureDays(next);
    let entry = days[dateKey];
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      entry = { tasksDone: [], minutes: 0 };
    }
    if (!Array.isArray(entry.tasksDone)) entry.tasksDone = [];
    if (entry.minutes === undefined || !Number.isFinite(Number(entry.minutes))) entry.minutes = 0;
    if (taskId && !entry.tasksDone.includes(taskId)) entry.tasksDone.push(taskId);
    /* Minutes are credited only once the day's four tasks are all done. */
    if (entry.tasksDone.length >= 4) {
      const explicit = Number(dailyMinutesForEntry);
      entry.minutes = Number.isFinite(explicit) && explicit > 0
        ? Math.round(explicit)
        : validDailyMinutes(next.dailyMinutes);
    }
    days[dateKey] = entry;
    return next;
  }

  function markRest(progress, dateKey) {
    const next = cloneProgress(progress);
    if (!next || typeof dateKey !== "string" || !dateKey) return next;
    const days = ensureDays(next);
    /* Idempotent: resting an already-rested day, or a day that is already
       complete, changes nothing — no double-counted rest day and no
       overwrite of finished tasks. */
    const existing = days[dateKey];
    if (existing && (existing.rest === true || dayComplete(existing))) return next;
    days[dateKey] = { tasksDone: [], minutes: 0, rest: true };
    const used = Number(next.restDaysUsed);
    next.restDaysUsed = (Number.isFinite(used) && used > 0 ? used : 0) + 1;
    return next;
  }

  function markCheckin(progress, dateKey) {
    const next = cloneProgress(progress);
    if (!next || typeof dateKey !== "string" || !dateKey) return next;
    const days = ensureDays(next);
    let entry = days[dateKey];
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      entry = { tasksDone: [], minutes: 0 };
    }
    if (!Array.isArray(entry.tasksDone)) entry.tasksDone = [];
    if (entry.minutes === undefined) entry.minutes = 0;
    entry.checkin = true;
    days[dateKey] = entry;
    return next;
  }

  function withDailyMinutes(progress, mins) {
    const next = cloneProgress(progress);
    if (!next) return null;
    next.dailyMinutes = validDailyMinutes(mins);
    return next;
  }

  /* ── Summary ───────────────────────────────────────────────────── */

  function summary(progress, today) {
    const hasProgress = !!(progress && typeof progress === "object");
    const roadmap = hasProgress ? byId(progress.roadmapId) : null;
    const totalDays = roadmap ? studyDays(roadmapHours(roadmap), progress.dailyMinutes) : 0;

    let dayNumber = 0;
    let weekNumber = 0;
    if (hasProgress && isValidKey(progress.startedAt) && isValidKey(today)) {
      const startEpoch = epochDay(progress.startedAt);
      const todayEpoch = epochDay(today);
      /* Weeks run Monday–Sunday, counted from the Monday of the start
         week (not seven days from the start date itself). */
      const mondayOf = (epoch) => epoch - positiveMod(weekdayFromEpoch(epoch) + 6, 7);
      weekNumber = Math.max(1, Math.floor((mondayOf(todayEpoch) - mondayOf(startEpoch)) / 7) + 1);
      if (totalDays > 0) {
        if (todayEpoch < startEpoch) {
          dayNumber = 1;
        } else {
          let counted = 0;
          for (let e = startEpoch + 1; e <= todayEpoch; e++) {
            if (weekdayFromEpoch(e) !== 0) counted++;
            if (counted + 1 >= totalDays) break;
          }
          dayNumber = Math.min(totalDays, counted + 1);
        }
      }
    }

    const days = hasProgress && progress.days && typeof progress.days === "object" ? progress.days : {};
    let doneDays = 0;
    Object.keys(days).forEach((k) => { if (dayComplete(days[k])) doneDays++; });

    return {
      streak: hasProgress ? streak(progress, today) : 0,
      dayNumber: dayNumber,
      totalDays: totalDays,
      phaseIndex: roadmap && hasProgress ? phaseIndexFor(roadmap, progress) : 0,
      weekNumber: weekNumber,
      restLeft: weekRestLeft(progress, today),
      finishKey: roadmap && hasProgress && isValidKey(progress.startedAt)
        ? projectedFinishKey(progress.startedAt, roadmapHours(roadmap), progress.dailyMinutes)
        : null,
      doneDays: doneDays,
    };
  }

  VS.paths = {
    SKILLS: SKILLS,
    DAILY_MINUTES: DAILY_MINUTES,
    ROADMAPS: ROADMAPS,
    parseKey: parseKey,
    isValidKey: isValidKey,
    epochDay: epochDay,
    keyFromEpoch: keyFromEpoch,
    isSunday: isSunday,
    addDaysKey: addDaysKey,
    todayKey: todayKey,
    formatKey: formatKey,
    studyDays: studyDays,
    durationWeeks: durationWeeks,
    projectedFinishKey: projectedFinishKey,
    byId: byId,
    forLevel: forLevel,
    newProgress: newProgress,
    generateDay: generateDay,
    phaseIndexFor: phaseIndexFor,
    dayComplete: dayComplete,
    streak: streak,
    weekRestLeft: weekRestLeft,
    markTaskDone: markTaskDone,
    markRest: markRest,
    markCheckin: markCheckin,
    withDailyMinutes: withDailyMinutes,
    summary: summary,
  };
})();
