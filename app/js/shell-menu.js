/* shell-menu.js — the Menu panel's data: which group, which link, what is
   current. Extracted from app.js in the 2026-12-09 reorganization; the
   panel rendering and open/close behaviour stay in app.js, which calls
   VS.indexGroups() when the Menu opens. The current route is read through
   VS.app.current()/params() (app.js owns the router state).
   Every link also carries `rail` placement: the group key ("study" |
   "practice" | "keep" | "explore" | "progress" | "settings") or false when
   the place lives only in the Menu dialog. The Menu renders from this data;
   the fixed rail's five daily stops are PRIMARY in app.js. */
(function () {
  "use strict";

  /* Last-context doors (decision 10), resolved when the Menu opens: the
     library filters, wallet folder/search, progress week and articles
     shelf the learner last stood in, else the bare place. */
  const lastHref = (view, fallback) => {
    try { return (VS.sessions && VS.sessions.lastUrl(view)) || fallback; } catch (e) { return fallback; }
  };

  function indexOn() {
    const p = VS.app.params();
    return {
      home: VS.app.current() === "home",
      library: VS.app.current() === "library",
      recall: VS.app.current() === "recall" && p.scope !== "quick",
      quick: VS.app.current() === "recall" && p.scope === "quick",
      learn: VS.app.current() === "cards" && p.scope === "new",
      cards: VS.app.current() === "cards" && p.scope !== "new",
      quiz: VS.app.current() === "quiz",
      spell: VS.app.current() === "spell",
      match: VS.app.current() === "match",
      speak: VS.app.current() === "speak",
      write: VS.app.current() === "write",
      add: VS.app.current() === "import",
      settings: VS.app.current() === "settings",
      wallet: VS.app.current() === "wallet",
      pairs: VS.app.current() === "pairs",
      articles: VS.app.current() === "articles" || VS.app.current() === "article",
      votube: ["votube", "votubeChannels", "votubeChannel", "votubeWatch"].includes(VS.app.current()),
      print: VS.app.current() === "print",
      progress: VS.app.current() === "progress",
      share: VS.app.current() === "share",
      shared: VS.app.current() === "shared",
      data: VS.app.current() === "data",
      transfer: VS.app.current() === "transfer",
    };
  }

  function indexGroups() {
    const t = VS.store.totals();
    const kept = VS.store.wallet().length;
    const pairsKept = VS.store.pairs().length;
    const newCount = VS.store.newWords().length;
    const perDay = VS.store.settings().newPerDay || 10;
    const learnCount = Math.min(newCount, perDay);
    const quickN = VS.store.quickWords(10).length;
    const articles = Array.isArray(window.VS_ARTICLES) ? window.VS_ARTICLES.length : 0;
    const votubeN = VS.store.votubeChannels ? VS.store.votubeChannels().length : 0;
    const on = indexOn();
    // Practise today's words once there are some; otherwise the library is
    // still a useful deck. Match needs two words, Speak needs a listening
    // browser with Speak practice on, so the list tells the truth instead
    // of offering a dead end.
    const practiceScope = t.learnedToday.length ? "today" : "all";
    const practiceCount = practiceScope === "today" ? t.learnedToday.length : t.words;
    // Every practice door names its scope in its detail line, so the
    // today/whole-library switch is never silent (Phase 2 data step).
    const scopeNote = practiceScope === "today" ? "today's words" : "whole library";
    const practice = [
      { id: "cards", label: "Cards", detail: `Flip, then recall · ${scopeNote}`, icon: "cards", href: `#/${practiceScope}/cards`, on: on.cards, rail: "practice", keywords: "cards flashcards flip recall practise practice review بطاقات" },
      { id: "quiz", label: "Quiz", detail: `Pick the right answer · ${scopeNote}`, icon: "quiz", href: `#/${practiceScope}/quiz`, on: on.quiz, rail: "practice", keywords: "quiz test multiple choice questions practise practice اختبار" },
      { id: "spell", label: "Spell", detail: `Hear it, then type it · ${scopeNote}`, icon: "spell", href: `#/${practiceScope}/spell`, on: on.spell, rail: "practice", keywords: "spell spelling type hear dictation practise practice تهجئة إملاء" },
      { id: "match", label: "Match", detail: `Pair the words · ${scopeNote}`, icon: "match", href: `#/${practiceScope}/match`, on: on.match, rail: "practice", keywords: "match matching pairs game practise practice مطابقة" },
      { id: "write", label: "Use it", detail: `Write your own sentence · ${scopeNote}`, icon: "pen", href: `#/${practiceScope}/write`, on: on.write, rail: "practice", keywords: "use it write sentence grammar practise practice جملة كتابة" },
      { id: "speak", label: "Speak", detail: `Say it out loud · ${scopeNote}`, icon: "mic", href: `#/${practiceScope}/speak`, on: on.speak, rail: "practice", keywords: "speak speaking pronunciation microphone say aloud practise practice نطق تحدث" },
    ].filter((link) =>
      (link.id !== "match" || practiceCount > 1) &&
      (link.id !== "speak" || VS.todaySteps().includes("speak")));
    return [
      {
        id: "study", title: "Study",
        links: [
          { id: "home", label: "Home", detail: "Today's plan and your recent words", icon: "home", href: "#/", on: on.home, rail: "study", keywords: "home today plan dashboard start الرئيسية اليوم" },
          { id: "library", label: "Library", detail: "Every word you keep", icon: "book", href: lastHref("library", "#/library"), on: on.library, rail: "study", keywords: "library words every word list search filter مكتبة الكلمات" },
          { id: "recall", label: "Recall", detail: t.due ? `${VS.plural(t.due, "word")} due — type the English from its meaning` : "Nothing due — come back tomorrow", railDetail: t.due ? "" : "Nothing due", icon: "review", href: "#/recall", on: on.recall, count: t.due, rail: "study", keywords: "recall review due spaced repetition revision مراجعة تذكر" },
          { id: "learn", label: "Learn new words", detail: newCount ? `${VS.plural(learnCount, "word")} ready today — meet each word, then check yourself.` : t.words ? "Nothing new today" : "Add a word first", railDetail: newCount ? `${learnCount} ready today` : t.words ? "Nothing new today" : "Add a word first", icon: "cards-new", href: "#/new/cards", on: on.learn, rail: "study", keywords: "learn new words cards study flashcard تعلم كلمات جديدة" },
          { id: "quick", label: "5-minute review", detail: quickN ? `Your ${VS.plural(quickN, "most important word")}, in five minutes` : "Words that matter most, in five minutes", railDetail: quickN ? `${quickN} in 5 min` : "", icon: "bolt", href: "#/quick", on: on.quick, rail: "study", keywords: "quick 5 five minute short review bolt مراجعة سريعة" },
          { id: "articles", label: "Articles", detail: articles ? `${articles} articles, by topic` : "Real articles, by topic", icon: "read", href: lastHref("articles", "#/articles"), on: on.articles, rail: "explore", keywords: "articles read reading library texts مقالات قراءة" },
          { id: "votube", label: "Votube", detail: votubeN ? `${votubeN} ${votubeN === 1 ? "channel" : "channels"} · latest videos here` : "Latest videos from your channels", railDetail: votubeN ? VS.plural(votubeN, "channel") : "", icon: "screen", href: lastHref("votube", "#/votube"), on: on.votube, rail: "explore", keywords: "votube youtube videos watch channel subscribe feed فوتيوب يوتيوب فيديو قناة" },
          { id: "progress", label: "Progress", detail: "Your week, charts and memory boxes", icon: "chart", href: lastHref("progress", "#/progress"), on: on.progress, rail: "progress", keywords: "progress charts memory boxes streak statistics week weekly report saturday friday تقدم إحصائيات أسبوع تقرير" },
        ],
      },
      ...(t.words ? [{
        id: "practice", title: "Practice",
        links: practice,
      }] : []),
      {
        id: "library", title: "Keep",
        links: [
          { id: "add", label: "Add words", detail: "Type a word, or bring a list", icon: "plus", href: "#/add", on: on.add, rail: "keep", keywords: "keep add import paste upload file csv tsv excel إضافة كلمات" },
          { id: "wallet", label: "Wallet", detail: kept ? `${VS.plural(kept, "word")} saved for later` : "Words you saved for later", icon: "wallet", href: lastHref("wallet", "#/wallet"), on: on.wallet, count: kept, rail: "keep", keywords: "wallet saved keep examples محفظة" },
          { id: "pairs", label: "Words you mix up", detail: pairsKept ? `${VS.plural(pairsKept, "pair")} saved with the difference` : "The difference, kept where you can find it", icon: "swap", href: "#/pairs", on: on.pairs, count: pairsKept, rail: "keep", keywords: "confusing pairs words you mix up difference compare affect effect فرق كلمتين تلخبط بينهم تشابه مقارنة" },
          { id: "print", label: "Print & PDF", detail: "A worksheet, test or list", icon: "print", href: "#/print/pick", on: on.print, keywords: "print pdf worksheet test list paper طباعة" },
          { id: "share", label: "Share words", detail: "Send a list to a friend", icon: "share", href: "#/share", on: on.share, keywords: "share send link qr csv message friend مشاركة" },
          { id: "shared", label: "Shared with you", detail: "Words a friend sent", icon: "folder", href: "#/shared", on: on.shared, keywords: "shared with you received friend مشاركة" },
        ],
      },
      {
        id: "app", title: "The app",
        links: [
          { id: "settings", label: "Settings", detail: "Level, Arabic, sound, look", icon: "gear", href: "#/settings", on: on.settings, rail: "settings", keywords: "settings preferences options theme night accent level arabic sound look إعدادات" },
          { id: "data", label: "Backup & export", detail: "Keep a copy of everything", icon: "download", href: "#/data", on: on.data, keywords: "backup export restore json csv data نسخ احتياطي تصدير" },
          { id: "transfer", label: "Move to a device", detail: "By QR code, phone to phone", icon: "qr", href: "#/transfer", on: on.transfer, keywords: "transfer move another device qr phone new device نقل جهاز" },
          { id: "share-app", label: "Share the app", detail: "Send VOLISH to a friend", icon: "link", action: "share-app", keywords: "share app invite friend link شارك التطبيق" },
          { id: "community", label: "Community", detail: "Updates and app talk", icon: "whatsapp", href: VS.COMMUNITY_URL, external: true, keywords: "community whatsapp group updates مجتمع واتساب" },
          { id: "about", label: "About", detail: "What it does and why", icon: "info", href: "about.html", external: true, keywords: "about volish vocabstudy why open source nagdista حول عن" },
        ],
      },
    ];
  }

  /* ── The Practice page ────────────────────────────────────────────
     The rail/tab Practice door is a page now (#/practice, rendered by
     views/practice.js). Like indexGroups, this reads the live store
     on every render, so every count is true at the moment the page
     appears. Rendering stays in the view; the numbers and statuses
     live here, once. Only the today's-words grid carries
     status (Up next / Done today / a hint); the Focus rows just name
     their scope and count, and their modes are chosen in the chooser
     (Tricky / Your whole library expand to the mode list). */

  // The five ways to practise a set of words, in today's-plan order.
  // Hints are the Library Practise menu's own lines (library.js),
  // except Use it and Speak, whose lines the chooser copy fixes.
  const PRACTICE_MODES = [
    { id: "quiz", label: "Quiz", icon: "quiz", hint: "Pick the answer" },
    { id: "spell", label: "Spell", icon: "spell", hint: "Hear it, type it" },
    { id: "match", label: "Match", icon: "match", hint: "Pair them up" },
    { id: "write", label: "Use it", icon: "pen", hint: "Write a sentence" },
    { id: "speak", label: "Speak", icon: "mic", hint: "Say it aloud" },
  ];

  /* The modes a scope can actually run: Match needs two words to pair,
     Speak needs a listening browser with Speak practice on — the same
     rules the Menu and the Library Practise menu apply (indexGroups'
     practice filter, library.js's modes), so a tile never promises a
     dead end. */
  function practiceModes(scope, count) {
    const canSpeak = VS.todaySteps().includes("speak");
    return PRACTICE_MODES
      .filter((m) => (m.id !== "match" || count > 1) && (m.id !== "speak" || canSpeak))
      .map((m) => ({ ...m, href: `#/${scope}/${m.id}` }));
  }

  function practiceData() {
    const t = VS.store.totals();
    // Words that can actually be learned today: the smaller of today's
    // allowance left and the unlearned queue (the Menu/home learnCount).
    const learnToday = Math.min(VS.newLeftToday(), VS.store.newWords().length);
    const todayCount = t.learnedToday.length;

    /* Today's tiles, with one honest status each. "Up next" is the
       first unfinished step in Quiz → Spell → Match order (never two,
       whatever a mockup shows); "Done today ✓" only counts once words
       were studied today (home.js's guard, so a stale mark from a
       since-deleted word never claims a step). Match hides below two
       words; Speak hides where Speak is off or cannot be heard. */
    const COMMAND = ["quiz", "spell", "match"];
    // No words studied today yet means no step is up next — the tiles
    // would only open empty activities, so they carry hints alone.
    const upNext = todayCount > 0 ? COMMAND.find((id) =>
      (id !== "match" || todayCount > 1) && !VS.store.doneToday(id)) : null;
    const todayModes = practiceModes("today", todayCount).map((m) => {
      const done = todayCount > 0 && VS.store.doneToday(m.id);
      // The tick never orphans onto its own line at Larger text.
      const status = !done && m.id === upNext ? "Up next" : done ? "Done today ✓" : m.hint;
      // The boolean travels with the tile: never compare the display
      // string (its tick is joined by a non-breaking space).
      return { ...m, status, done };
    });

    /* The one primary action — exactly one, and the chain falls
       through honestly: recall what's due, then learn today's new
       words, then practise today's words, then done. The quiet line
       names whatever follows the primary, in the same breath. */
    let next;
    if (t.due > 0) {
      const after = [];
      if (learnToday > 0) after.push(`learn ${VS.plural(learnToday, "new word")}`);
      if (todayCount > 0) after.push(`practise today's ${VS.plural(todayCount, "word")}`);
      next = {
        kind: "recall", count: t.due, href: "#/recall", label: "Start recall",
        ariaLabel: `Start recall, ${VS.plural(t.due, "word")} due`,
        quiet: after.length ? `Then ${after.join(" and ")}.` : "",
      };
    } else if (learnToday > 0) {
      next = {
        kind: "learn", count: learnToday, href: "#/new/cards", label: "Learn new words",
        ariaLabel: `Learn new words, ${VS.plural(learnToday, "new word")} to learn`,
        quiet: todayCount ? `Then practise today's ${VS.plural(todayCount, "word")}.` : "",
      };
    } else if (todayCount > 0 && todayModes.some((m) => !m.done)) {
      // A step still stands open today; the primary opens the first
      // unfinished one (Spell when Quiz is already done today).
      const open = todayModes.find((m) => !m.done) || todayModes[0];
      next = {
        kind: "today", count: todayCount, href: open.href, label: "Practise today's words",
        ariaLabel: `Practise today's words with ${open.label}, ${VS.plural(todayCount, "word")} studied today`,
        quiet: "",
      };
    } else {
      const soon = VS.store.nextReview();
      next = {
        kind: "done", count: 0, href: null, label: null, ariaLabel: null,
        quiet: soon && VS.ui && VS.ui.whenText
          ? `Next recall: ${VS.plural(soon.count, "word")} ${VS.ui.whenText(soon.date)}.`
          : "",
      };
    }

    const trickyCount = VS.store.trickyWords().length;
    return {
      words: t.words,
      due: t.due,
      learnToday,
      todayCount,
      trickyCount,
      pairsCount: VS.store.pairs().length,
      todayModes,
      next,
      allModes: practiceModes("all", t.words),
      trickyModes: practiceModes("tricky", trickyCount),
    };
  }

  VS.indexGroups = indexGroups;
  VS.practiceData = practiceData;
})();
