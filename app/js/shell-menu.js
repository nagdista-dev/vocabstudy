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

  VS.indexGroups = indexGroups;
})();
