/* core/nav.js — the one list of destinations (VS.NAV).
   ------------------------------------------------------------------
   The sidebar (app.js railMarkup), the phone tab bar and the More page
   (views/more.js) all draw from this list, so a place has exactly one
   label, icon, href rule, count and active rule. Runtime only: counts
   and last-context doors read VS.store / VS.sessions when drawn, never
   at load, so the file may load before the store is ready.

   Shape per item:
     id        stable key (also data-nav-id in the markup)
     label     visible label
     icon      core/icons.js name
     route     base href, or a function resolving it (Community)
     count     null | "due" | "learnReady" | "library" | "wallet" | "articles"
     group     sidebar group: "cta" | "top" | "Study" | "Your words" |
               "Explore" | "pinned" | "external"
     moreGroup group on the phone More page: "Explore" | "You" | "VOLISH"
     external  opens in a new tab
     mobile    "tab" (bottom bar) | "more" (More page) | "none"

   Dynamic hrefs: library/wallet/progress/articles/votube reopen the
   last context the learner stood in (VS.sessions.lastUrl), exactly as
   the old rail tabs and Menu did. Counts hide at zero; the aria label
   always spells the exact count out in words. */
(function () {
  "use strict";

  const lastHref = (view, fallback) => {
    try { return (VS.sessions && VS.sessions.lastUrl(view)) || fallback; } catch (e) { return fallback; }
  };

  VS.NAV = [
    { id: "add", label: "Add words", icon: "plus", route: "#/add", count: null, group: "cta", mobile: "none" },
    { id: "home", label: "Home", icon: "home", route: "#/", count: null, group: "top", mobile: "tab" },
    { id: "recall", label: "Recall", icon: "review", route: "#/recall", count: "due", group: "Study", mobile: "none" },
    { id: "learn", label: "Learn new words", icon: "cards-new", route: "#/new/cards", count: "learnReady", group: "Study", mobile: "none" },
    { id: "practice", label: "Practice", icon: "bolt", route: "#/practice", count: null, group: "Study", mobile: "tab" },
    { id: "paths", label: "Paths", icon: "graduation-cap", route: "#/paths", count: null, group: "Study", moreGroup: "You", mobile: "more" },
    { id: "progress", label: "Progress", icon: "chart", route: "#/progress", count: null, group: "Study", moreGroup: "You", mobile: "more" },
    { id: "library", label: "Library", icon: "book", route: "#/library", count: "library", group: "Your words", mobile: "tab" },
    { id: "wallet", label: "Wallet", icon: "wallet", route: "#/wallet", count: "wallet", group: "Your words", mobile: "tab" },
    { id: "articles", label: "Articles", icon: "read", route: "#/articles", count: "articles", group: "Explore", moreGroup: "Explore", mobile: "more" },
    { id: "votube", label: "Votube", icon: "screen", route: "#/votube", count: null, group: "Explore", moreGroup: "Explore", mobile: "more" },
    { id: "share", label: "Share", icon: "share", route: "#/share", count: null, group: "pinned", moreGroup: "You", mobile: "more" },
    { id: "backup", label: "Backup & move", icon: "download", route: "#/backup", count: null, group: "pinned", moreGroup: "You", mobile: "more" },
    { id: "settings", label: "Settings", icon: "gear", route: "#/settings", count: null, group: "pinned", moreGroup: "You", mobile: "more" },
    { id: "community", label: "Community", icon: "whatsapp", route: () => VS.COMMUNITY_URL, count: null, group: "external", moreGroup: "VOLISH", external: true, mobile: "more" },
    { id: "about", label: "About", icon: "info", route: "about.html", count: null, group: "external", moreGroup: "VOLISH", external: true, mobile: "more" },
  ];

  const byId = (item) => (typeof item === "string" ? VS.NAV.find((n) => n.id === item) : item) || null;

  VS.navItem = (id) => VS.NAV.find((n) => n.id === id) || null;

  /* The href for a place: a last-context door where one was kept, the
     base route otherwise; function routes (Community) resolve live. */
  VS.navHref = (item) => {
    const n = byId(item);
    if (!n) return "#/";
    if (typeof n.route === "function") return n.route();
    switch (n.id) {
      case "library": return lastHref("library", "#/library");
      case "wallet": return lastHref("wallet", "#/wallet");
      case "progress": return lastHref("progress", "#/progress");
      case "articles": return lastHref("articles", "#/articles");
      case "votube": return lastHref("votube", "#/votube");
      default: return n.route;
    }
  };

  /* The exact count behind a pill or a More row (0 hides it). learnReady
     is Home's own formula (views/home.js shortcuts): today's allowance
     left, capped by the unlearned queue. */
  VS.navCount = (item) => {
    const n = byId(item);
    if (!n || !n.count) return 0;
    try {
      switch (n.count) {
        case "due": return VS.store.totals().due || 0;
        case "learnReady":
          return (typeof VS.newLeftToday === "function" && VS.store.newWords)
            ? Math.min(VS.newLeftToday(), VS.store.newWords().length) : 0;
        case "library": return VS.store.totals().words || 0;
        case "wallet": return VS.store.wallet().length;
        case "articles": return (window.VS_ARTICLES || []).length;
        default: return 0;
      }
    } catch (e) { return 0; }
  };

  /* Is this place the screen on show? Read through VS.app (app.js owns
     the router state), the way the old Menu and rail did. Practice
     owns its activities; Recall owns due review (not the quick round,
     which Practice owns); Learn owns the new-words cards. */
  VS.navOn = (item) => {
    const n = byId(item);
    if (!n || !VS.app || !VS.app.current) return false;
    const c = VS.app.current();
    const p = (VS.app.params && VS.app.params()) || {};
    switch (n.id) {
      case "home": return c === "home";
      case "add": return c === "import";
      case "recall": return c === "recall" && p.scope !== "quick";
      case "learn": return c === "cards" && p.scope === "new";
      case "practice":
        return c === "practice" ||
          (c === "recall" && p.scope === "quick") ||
          (["cards", "quiz", "spell", "match", "speak", "write"].includes(c) && !(c === "cards" && p.scope === "new"));
      case "paths": return ["paths", "path", "today"].includes(c);
      case "progress": return c === "progress";
      case "library": return c === "library";
      case "wallet": return c === "wallet";
      case "articles": return c === "articles" || c === "article";
      case "votube": return ["votube", "votubeChannels", "votubeChannel", "votubeWatch"].includes(c);
      case "share": return c === "share" || c === "shared";
      case "backup": return ["backup", "data", "transfer"].includes(c);
      case "settings": return c === "settings";
      default: return false;
    }
  };

  /* The spoken name of a place: the label, the exact count in words
     when there is one, and the new-tab warning for external doors. */
  VS.navAriaLabel = (item) => {
    const n = byId(item);
    if (!n) return "";
    const count = VS.navCount(n);
    let label = n.label;
    if (count > 0) {
      switch (n.count) {
        case "due": label += " — " + count + " due"; break;
        case "learnReady": label += " — " + count + " ready"; break;
        case "library": label += " — " + VS.plural(count, "word"); break;
        case "wallet": label += " — " + VS.plural(count, "word"); break;
        case "articles": label += " — " + VS.plural(count, "article"); break;
        default: break;
      }
    }
    if (n.external) label += " (opens in a new tab)";
    return label;
  };
})();
