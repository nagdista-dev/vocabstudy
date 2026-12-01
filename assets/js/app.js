/* app.js — boots the app: routing, the app bar, settings and input.
   ------------------------------------------------------------------
   ROUTES (the part after # in the address bar)
     #/start                 first run: choose a country and level, begin with five words
     #/                      home = the library: add a word, today's plan, your words
     #/recall                daily recall: the words due today
     #/quick                 the 5-minute review: the 10 words that matter most, for five minutes
     #/new/cards             learn the next new words from your library
     #/today/quiz            practise the words you first studied today
     #/all/quiz              an activity over the whole library
     #/tricky/quiz           an activity over the words you keep missing
     #/pick/quiz?level=B2    an activity over a filtered list (core/filters.js)
     #/word/write?id=borrow  an activity over one word
                             modes: cards | quiz | spell | match | speak | write
     #/words?tag=IELTS       Your words: the whole library, its filters in the address (#/ is Today)
     #/add                   add words: type, paste a table, upload files
     #/data                  backup, restore (merge/replace), export words
     #/reset                 start over: backup first, then type RESET
     #/transfer              move words and progress to another device by QR code
     #/stats                 progress charts
     #/wallet                words kept from examples, waiting to be learned
     #/week                  your week, Saturday to Friday (ready on Thursday)
     #/print/pick?level=B2   print or save as PDF (also /print/recall, /tricky, /all, /today, /new)

   A VIEW is an object in VS.views with:
     render(params) → markup (required)
     start(params)  → reset its session when the route is entered
     mount(root)    → after the markup is in the page (focus, listeners)
     leave()        → when the route changes (stop timers)
     actions        → handlers for [data-action="name"] clicks
     keys(event)    → keyboard shortcuts while the view is open
     crumbs(params) → breadcrumb items for the app bar

   Clicks are handled ONCE here (event delegation): any element with
   data-action="x" calls the current view's actions.x, or a global one.
   ------------------------------------------------------------------ */
(function () {
  "use strict";
  const { html, icon } = VS;

  const MODES = ["cards", "quiz", "spell", "match", "speak", "write"];
  const SCOPES = ["new", "today", "all", "tricky", "pick", "word"];
  const PRINT_SCOPES = ["recall", "tricky", "all", "today", "new", "pick"];

  /* Clean addresses: the app lives at its folder ("/" or "/vocabstudy/"), never
     at ".../index.html". Arriving on index.html quietly rewrites the address,
     keeping the screen (#/…) and any shared text (?share-…). */
  VS.cleanPath = () => location.pathname.replace(/index\.html$/, "");
  if (/index\.html$/.test(location.pathname)) history.replaceState(null, "", VS.cleanPath() + location.search + location.hash);
  VS.homeHref = "./";

  /* ── Routing ──────────────────────────────────────────────────── */
  function parse(hash) {
    const [path, query = ""] = hash.replace(/^#\/?/, "").split("?");
    const parts = path.split("/").filter(Boolean);
    if (parts[0] === "start") return { view: "start" };
    // Today (#/) and the whole library (#/words) are one view with two pages:
    // the reviews kept finding the plan and the library crowded on one phone screen.
    if (!parts.length || parts[0] === "words") return { view: "library", query, words: parts[0] === "words" };
    if (parts[0] === "add") return { view: "import", query };
    if (parts[0] === "data") return { view: "data" };
    if (parts[0] === "reset") return { view: "reset" };
    if (parts[0] === "transfer") return { view: "transfer" };
    if (parts[0] === "stats") return { view: "stats" };
    if (parts[0] === "wallet") return { view: "wallet", query };
    // The reading room, and one article inside it (#/articles/<id>).
    if (parts[0] === "articles") {
      return parts[1]
        ? { view: "article", id: parts[1], query }
        : { view: "articles", query };
    }
    if (parts[0] === "share") return { view: "share", query };          // Share with: send words (docs/SHARE.md)
    if (parts[0] === "shared") return { view: "shared", query };        // …and open words a friend sent
    if (parts[0] === "week") return { view: "week", query };
    // An optional last part picks the layout: #/print/pick/test?level=B2
    if (parts[0] === "print" && PRINT_SCOPES.includes(parts[1])) return { view: "print", scope: parts[1], layout: parts[2], query };
    if (parts[0] === "recall") return { view: "recall", scope: "recall" };
    if (parts[0] === "quick") return { view: "recall", scope: "quick" };
    if (SCOPES.includes(parts[0]) && MODES.includes(parts[1])) return { view: parts[1], scope: parts[0], query };
    return { view: "library", query: "" };
  }

  let current = null;     // { name, view, params }
  let entering = false;   // true for the first render of a screen: only then does it fade in
  const viewRoot = VS.$("#view");

  /* A visitor with no level, no words and no wallet has not started yet.
     Send them to the setup screen instead of an empty Today. Someone who
     already has words keeps their library even if they never chose a
     level; the choice is offered in Settings, not forced in their face. */
  function firstRun() {
    return !VS.profileSet() && !VS.allWords().length && !VS.store.wallet().length;
  }

  function go() {
    let params = parse(location.hash);
    if (params.view === "library" && firstRun()) {
      // replace, not push: the empty Today is not a place to go back to.
      history.replaceState(null, "", "#/start");
      params = parse("#/start");
    }
    const view = VS.views[params.view] || VS.views.library;
    closeIndex();
    if (current && current.view.leave) current.view.leave();
    VS.speech.stop();
    current = { name: params.view, view, params };
    if (view.start) view.start(params);
    window.scrollTo({ top: 0 });
    viewRoot.focus({ preventScroll: true });     // screen readers start at the new screen…
    entering = true;
    render();                                    // …unless the view focuses something itself in mount()
  }

  /* ── Keep keyboard focus across re-renders ─────────────────────
     Re-rendering replaces the markup, so the focused button vanishes and
     focus would fall back to <body>: a keyboard user loses their place
     after every answer. Remember what was focused, then focus its twin. */
  const FOCUS_KEYS = ["action", "id", "grade", "side", "name", "value", "mode", "filter"];
  function focusKey(root) {
    const el = document.activeElement;
    if (!el || el === root || !root.contains(el)) return null;
    if (el.id) return "#" + CSS.escape(el.id);
    const parts = FOCUS_KEYS.filter((k) => el.dataset[k] !== undefined)
      .map((k) => `[data-${k}="${CSS.escape(el.dataset[k])}"]`);
    return parts.length ? el.tagName.toLowerCase() + parts.join("") : null;
  }
  function restoreFocus(key, root) {
    const now = document.activeElement;
    if (!key || (now && now !== document.body && now !== root && root.contains(now))) return;  // mount() chose focus itself
    const el = root.querySelector(key);
    if (el && !el.disabled) el.focus({ preventScroll: true });
  }

  function render() {
    const { view, params } = current;
    const focused = focusKey(viewRoot);
    viewRoot.innerHTML = String(view.render(params));
    // A filter, an answer or a setting re-renders the same screen: it must
    // not fade in again (that reads as a flicker), so the entrance runs once.
    const page = viewRoot.firstElementChild;
    if (!entering && page) page.classList.remove("view-enter");
    entering = false;
    renderBar();
    const title = view.title ? view.title(params) : "";
    // "(12) …" in the tab title: due words stay visible even in a background tab.
    const due = VS.store.totals().due;
    document.title = (due ? "(" + due + ") " : "") +
      (title && title !== "VocabStudy" ? title + " · VocabStudy" : "VocabStudy — vocabulary with spaced recall");
    if (view.mount) view.mount(viewRoot, params);
    restoreFocus(focused, viewRoot);
    syncInstallNudge();
  }

  /* Redraw the settings sheet in place: same scroll position, same focus. */
  function redrawSettings() {
    const dlg = VS.$("#settings");
    const body = VS.$(".sheet-body", dlg);
    const top = body ? body.scrollTop : 0, dlgTop = dlg.scrollTop;
    const focused = focusKey(dlg);
    dlg.innerHTML = String(settingsMarkup());
    const nextBody = VS.$(".sheet-body", dlg);
    if (nextBody) nextBody.scrollTop = top;
    dlg.scrollTop = dlgTop;
    restoreFocus(focused, dlg);
  }

  VS.app = {
    render,
    applySettings,
    params: () => current.params,
    current: () => current && current.name,
    bar: () => renderBar(),                  // the bar alone (the wallet count after a word is kept)
  };

  /* ── The community: one door, on every screen ─────────────────────
     Updates, ideas and app talk happen in one WhatsApp group. The URL is
     the single source for the app; the static About page repeats it in its
     own HTML because it has no app JavaScript. */
  VS.COMMUNITY_URL = "https://chat.whatsapp.com/EHuPYovOMIvCGPRdAZ28kT";

  /* ── Feedback: always one tap away, for as long as the app lives ──
     WhatsApp or Gmail — the learner picks. The links only open their own
     app with a greeting typed; nothing is sent until they send it. */
  VS.feedback = {
    whatsapp: "https://wa.me/201143044699?text=" + encodeURIComponent("Hi! About VocabStudy: "),
    email: "mailto:nagdista@gmail.com?subject=" + encodeURIComponent("VocabStudy feedback") + "&body=" + encodeURIComponent("Hi!\n\n"),
    buttons: (cls) => html`
      <a class="btn ${cls || ""}" href="${VS.feedback.whatsapp}" target="_blank" rel="noopener">${icon("chat", "icon-sm")}<span>WhatsApp</span></a>
      <a class="btn ${cls || ""}" href="${VS.feedback.email}">${icon("mail", "icon-sm")}<span>Email</span></a>`,
  };

  /* ── Navigation ──────────────────────────────────────────────────
     One list of destinations, drawn three ways: labelled links and one
     quiet Add in the top bar on wide screens, a bottom tab bar on phones
     and tablets (where the thumb is), and the Index — every place in the
     app, including the ones that would crowd a bar. Activities hide the
     bars so nothing distracts. */
  const NAV = [
    { id: "home", label: "Today", icon: "home", href: () => "#/", match: ["library"] },
    { id: "words", label: "Words", icon: "book", href: () => "#/words", match: ["library"] },
    { id: "read", label: "Read", icon: "read", href: () => "#/articles", match: ["articles", "article"] },
    { id: "recall", label: "Recall", icon: "review", href: () => "#/recall", match: ["recall"] },
    { id: "wallet", label: "Wallet", icon: "wallet", href: () => "#/wallet", match: ["wallet"] },
    { id: "add", label: "Add", icon: "plus", href: () => "#/add", match: ["import"] },
  ];
  // The phone bar has its own order: the one action sits in the centre,
  // between the two library doors and the two study/collection doors.
  // Desktop keeps the labelled order, with Add last and set apart.
  const BAR_ORDER = ["home", "words", "read", "recall", "wallet", "add"];
  const TAB_ORDER = ["home", "words", "add", "recall", "wallet"];
  const ACTIVITIES = ["cards", "quiz", "spell", "match", "recall", "speak", "write"];
  // Screens that live only in the Index: the trigger keeps a small dot for
  // them, so a learner knows the screen they are on is still inside the panel.
  const INDEX_PLACES = ["stats", "week", "share", "shared", "print", "data", "articles", "article"];

  function navOn(n) {
    if (n.id === "home") return current.name === "library" && !current.params.words;
    if (n.id === "words") return current.name === "library" && !!current.params.words;
    // A quick review is still Recall: the bar keeps its place even though
    // the Index names the narrower door.
    if (n.id === "recall") return current.name === "recall";
    return n.match.includes(current.name);
  }

  function navMarkup(due, kept, cls) {
    // Today is in both bars: on a desktop the logo was the only way home.
    const items = (cls === "tab" ? TAB_ORDER : BAR_ORDER)
      .map((id) => NAV.find((n) => n.id === id)).filter(Boolean);
    return items.map((n) => {
      const on = navOn(n);
      const count = n.id === "recall" && due ? html`<span class="count">${due > 99 ? "99+" : due}</span>`
        : n.id === "wallet" && kept ? html`<span class="count">${kept > 99 ? "99+" : kept}</span>` : "";
      return html`<a class="${cls}-link ${n.id === "add" ? cls + "-add" : ""}" data-id="${n.id}" href="${n.href()}" ${on ? VS.raw('aria-current="page"') : ""}
        ${n.id === "recall" ? VS.raw(`aria-label="Recall — ${due ? due + " words due" : "nothing due"}"`) : ""}
        ${n.id === "add" ? VS.raw('aria-label="Add words"') : ""}>
        <span class="${cls}-ico">${icon(n.icon)}${cls === "tab" ? count : ""}</span><span class="${cls}-label">${n.label}</span>${cls === "bar" ? count : ""}</a>`;
    });
  }

  /* Words due today on the installed app's icon (Badging API, where the
     system supports it): a reminder with no server and no notifications. */
  let badged = -1;
  function appBadge(due) {
    if (due === badged || !("setAppBadge" in navigator)) return;
    badged = due;
    (due ? navigator.setAppBadge(due) : navigator.clearAppBadge()).catch(() => {});
  }

  /* ── App bar ──────────────────────────────────────────────────── */
  let lastTabId = null, lastTabSig = null, lastDue = null, lastKept = null;
  function renderBar() {
    const crumbs = current.view.crumbs ? current.view.crumbs(current.params) : [];
    const due = VS.store.totals().due;
    const kept = VS.store.wallet().length;
    appBadge(due);
    const crumbsEl = VS.$("#crumbs");
    if (!crumbsEl) return;
    // An activity hides the bars so nothing distracts — but only while there is
    // something to do. Its empty state and its results show them again, so no
    // screen is a dead end ("Nothing to recall right now" had no way home).
    const resting = viewRoot.querySelector(".activity > .empty, .activity > .summary");
    document.body.dataset.mode = current.name === "start" ? "start"
      : ACTIVITIES.includes(current.name) && !resting ? "activity" : "browse";
    const barNav = VS.$("#barNav"), tabBar = VS.$("#tabBar");
    if (barNav) barNav.innerHTML = String(html`${navMarkup(due, kept, "bar")}`);
    if (tabBar) {
      // The bar changes only when the place or a count does. Anything else
      // (typing, a setting, a re-render) leaves the links — and focus — alone.
      const sig = [current.name, current.params.scope || "", current.params.words ? 1 : 0, due, kept].join("|");
      if (sig !== lastTabSig) {
        tabBar.innerHTML = String(html`${navMarkup(due, kept, "tab")}`);
        // A tab switch is the one moment the bar moves. Re-renders that keep
        // the same place stay still; a count that changed gets one pop.
        const active = tabBar.querySelector('[aria-current="page"]');
        const activeId = active ? active.dataset.id : null;
        if (activeId && activeId !== lastTabId) active.classList.add("is-arriving");
        lastTabId = activeId;
        if (lastDue !== null && due !== lastDue) {
          const badge = tabBar.querySelector('.tab-link[data-id="recall"] .count');
          if (badge) badge.classList.add("is-fresh");
        }
        if (lastKept !== null && kept !== lastKept) {
          const badge = tabBar.querySelector('.tab-link[data-id="wallet"] .count');
          if (badge) badge.classList.add("is-fresh");
        }
        lastTabSig = sig;
      }
      lastDue = due;
      lastKept = kept;
    }
    const indexBtn = VS.$("#indexBtn");
    if (indexBtn) {
      const inIndex = INDEX_PLACES.includes(current.name) ||
        (current.name === "cards" && current.params.scope === "new");
      indexBtn.dataset.current = inIndex ? "true" : "false";
      indexBtn.setAttribute("aria-expanded", String(indexOpen()));
    }
    crumbsEl.innerHTML = String(html`
      ${crumbs.length ? html`<a href="#/">Today</a>` : ""}
      ${crumbs.map((c) => html`<span aria-hidden="true">/</span>${c.href ? html`<a href="${c.href}">${c.label}</a>` : html`<span aria-current="page">${c.label}</span>`}`)}`);
  }

  /* ── The Index: every place, one page ───────────────────────────
     The bar holds the four places a learner needs every day. Everything
     else — progress, sharing, printing, settings, the community — lives
     here, in one panel that stays legible as the app grows. A native
     dialog gives the focus trap, Escape and the dimmed page for free;
     the same map is a top panel on a computer and a bottom sheet on a
     phone. It is rebuilt on every open, so its counts and notes are true
     at the moment it appears. */
  function indexOn() {
    const p = current.params;
    return {
      home: current.name === "library" && !p.words,
      words: current.name === "library" && !!p.words,
      recall: current.name === "recall" && p.scope !== "quick",
      quick: current.name === "recall" && p.scope === "quick",
      learn: current.name === "cards" && p.scope === "new",
      add: current.name === "import",
      wallet: current.name === "wallet",
      articles: current.name === "articles" || current.name === "article",
      print: current.name === "print",
      stats: current.name === "stats",
      week: current.name === "week",
      share: current.name === "share",
      shared: current.name === "shared",
      data: current.name === "data",
    };
  }

  function indexGroups() {
    const t = VS.store.totals();
    const kept = VS.store.wallet().length;
    const newCount = VS.store.newWords().length;
    const perDay = VS.store.settings().newPerDay || 10;
    const learnCount = Math.min(newCount, perDay);
    const articles = Array.isArray(window.VS_ARTICLES) ? window.VS_ARTICLES.length : 0;
    const on = indexOn();
    return [
      {
        id: "study", title: "Study",
        note: t.due ? `${VS.plural(t.due, "word")} due today`
          : newCount ? `${VS.plural(newCount, "new word")} waiting`
            : t.words ? "All caught up" : "A fresh page",
        links: [
          { id: "home", label: "Today", detail: "Your plan, and where you left off", icon: "home", href: "#/", on: on.home },
          { id: "recall", label: "Recall", detail: t.due ? `${VS.plural(t.due, "word")} due now` : "Nothing due — come back tomorrow", icon: "review", href: "#/recall", on: on.recall, count: t.due },
          { id: "quick", label: "5-minute review", detail: "The ten words that matter most", icon: "bolt", href: "#/quick", on: on.quick },
          { id: "learn", label: "Learn new words", detail: newCount ? `${VS.plural(learnCount, "word")} ready for today` : t.words ? "Nothing new today" : "Add a word first", icon: "cards", href: "#/new/cards", on: on.learn },
          { id: "articles", label: "Articles", detail: articles ? `${articles} real articles, by topic` : "Real articles, by topic", icon: "read", href: "#/articles", on: on.articles },
        ],
      },
      {
        id: "library", title: "Library",
        note: t.words ? `${VS.plural(t.words, "word")}${kept ? ` · ${kept} kept` : ""}`
          : kept ? `${VS.plural(kept, "word")} in your wallet` : "Your first word goes here",
        links: [
          { id: "words", label: "Your words", detail: "Search, filter and organise", icon: "book", href: "#/words", on: on.words },
          { id: "add", label: "Add words", detail: "Type, paste a table or upload a file", icon: "plus", href: "#/add", on: on.add },
          { id: "wallet", label: "Wallet", detail: kept ? `${VS.plural(kept, "word")} kept from examples` : "Words you save while reading", icon: "wallet", href: "#/wallet", on: on.wallet, count: kept },
          { id: "print", label: "Print & PDF", detail: "A worksheet, a test or a list", icon: "print", href: "#/print/pick", on: on.print },
        ],
      },
      {
        id: "progress", title: "Progress",
        note: t.streak ? `${t.streak}-day streak` : "Your first day",
        links: [
          { id: "stats", label: "Progress", detail: "Charts, memory boxes and streak", icon: "chart", href: "#/stats", on: on.stats },
          { id: "week", label: "Your week", detail: "Saturday to Friday, ready on Thursday", icon: "clock", href: "#/week", on: on.week },
          { id: "share", label: "Share words", detail: "Send a list to a friend", icon: "share", href: "#/share", on: on.share },
          { id: "shared", label: "Shared with you", detail: "Open words a friend sent", icon: "folder", href: "#/shared", on: on.shared },
        ],
      },
      {
        id: "app", title: "The app",
        note: "Free · no account · offline",
        links: [
          { id: "settings", label: "Settings", detail: "Level, Arabic, sound and look", icon: "gear", action: "open-settings" },
          { id: "data", label: "Backup & export", detail: "Keep a copy; move to a new device", icon: "download", href: "#/data", on: on.data },
          { id: "share-app", label: "Share VocabStudy", detail: "Send the app to a friend", icon: "link", action: "share-app" },
          { id: "community", label: "Community", detail: "Updates and app talk on WhatsApp", icon: "whatsapp", href: VS.COMMUNITY_URL, external: true },
          { id: "about", label: "About VocabStudy", detail: "What it does and why, in Arabic", icon: "info", href: "about.html", external: true },
        ],
      },
    ];
  }

  function indexLinkMarkup(link) {
    // The detail line already names the count; the badge is the visual echo,
    // not a second number to read aloud.
    const count = link.count ? html`<span class="index-count" aria-hidden="true">${link.count > 99 ? "99+" : link.count}</span>` : "";
    const external = link.external
      ? html`${icon("external", "icon-sm index-link-go")}<span class="sr-only"> (opens in a new tab)</span>`
      : "";
    const inner = html`
      <span class="index-link-ico" aria-hidden="true">${icon(link.icon)}</span>
      <span class="index-link-copy"><span class="index-link-label">${link.label}</span><span class="index-link-detail">${link.detail}</span></span>
      ${count}${external}`;
    return link.href
      ? html`<a class="index-link" href="${link.href}" ${link.external ? VS.raw('target="_blank" rel="noopener"') : ""} data-action="close-index" ${link.on ? VS.raw('aria-current="page"') : ""}>${inner}</a>`
      : html`<button class="index-link" type="button" data-action="${link.action}">${inner}</button>`;
  }

  function indexGroupMarkup(group) {
    return html`
      <section class="index-group" aria-labelledby="index-${group.id}">
        <div class="index-group-head">
          <h3 id="index-${group.id}">${group.title}</h3>
          <p class="index-group-note">${group.note}</p>
        </div>
        <div class="index-links">${group.links.map(indexLinkMarkup)}</div>
      </section>`;
  }

  /* The one next step, chosen from what is actually waiting. */
  function nextStep() {
    const t = VS.store.totals();
    const kept = VS.store.wallet().length;
    if (t.due) return { href: "#/recall", icon: "review", label: `Recall ${VS.plural(t.due, "word")}` };
    if (!t.words) {
      return kept
        ? { href: "#/wallet", icon: "wallet", label: "Open your wallet" }
        : { href: "#/add", icon: "plus", label: "Add your first word" };
    }
    const newCount = VS.store.newWords().length;
    if (newCount) {
      const perDay = VS.store.settings().newPerDay || 10;
      return { href: "#/new/cards", icon: "cards", label: `Learn ${VS.plural(Math.min(newCount, perDay), "new word")}` };
    }
    return { href: "#/", icon: "home", label: "See today's plan" };
  }

  function indexMarkup() {
    const step = nextStep();
    return html`
      <div class="index-head">
        <div class="index-head-inner">
          <div class="index-head-copy">
            <h2 id="indexTitle">Index</h2>
            <p class="index-note" id="indexNote">Every place in VocabStudy, on one page.</p>
          </div>
          <button class="icon-btn" type="button" data-action="close-index" aria-label="Close the index" autofocus>${icon("x")}</button>
        </div>
      </div>
      <div class="index-body">
        <div class="index-groups">${indexGroups().map(indexGroupMarkup)}</div>
      </div>
      <div class="index-foot">
        <div class="index-foot-inner">
          <p class="index-promise">${icon("lock", "icon-sm")}<span>Your words stay on this device. No account, no server, no tracking.</span></p>
          <a class="index-cta" href="${step.href}" data-action="close-index">${icon(step.icon, "icon-sm")}<span>${step.label}</span>${icon("arrow-right", "icon-sm")}</a>
        </div>
      </div>`;
  }

  function bindIndexDialog(dlg) {
    if (!dlg || dlg.dataset.bound) return;
    dlg.dataset.bound = "true";
    // `closedby="any"` gives modern browsers a reliable light-dismiss. Safari
    // does not support it yet, so retain the same behavior there by measuring
    // the pointer against the dialog, not its padded content target.
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const outside = (e) => {
        const r = dlg.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      dlg.addEventListener("pointerdown", (e) => { pressedOutside = outside(e); });
      dlg.addEventListener("pointerup", (e) => {
        if (pressedOutside && outside(e)) dlg.close();
        pressedOutside = false;
      });
    }
    // A modal dialog traps Tab in Chromium, but the last control can still
    // hand focus to the browser chrome. Keep the loop inside the panel.
    dlg.addEventListener("keydown", (e) => {
      if (e.key !== "Tab") return;
      const items = [...dlg.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')]
        .filter((el) => el.getClientRects().length);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !dlg.contains(active))) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && (active === last || !dlg.contains(active))) {
        e.preventDefault(); first.focus();
      }
    });
    dlg.addEventListener("close", () => {
      const btn = VS.$("#indexBtn");
      if (btn) btn.setAttribute("aria-expanded", "false");
    });
    // Browser back/forward can change the screen under the panel. Close it so
    // the map never floats over a page it was not built for.
    window.addEventListener("hashchange", () => { if (dlg.open) dlg.close(); });
  }

  function ensureIndexDialog() {
    let dlg = VS.$("#indexDialog");
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.id = "indexDialog";
      dlg.className = "index-dialog";
      dlg.setAttribute("closedby", "any");
      dlg.setAttribute("aria-labelledby", "indexTitle");
      dlg.setAttribute("aria-describedby", "indexNote");
      document.body.appendChild(dlg);
    }
    bindIndexDialog(dlg);
    return dlg;
  }

  function openIndex() {
    const dlg = ensureIndexDialog();
    dlg.innerHTML = String(indexMarkup());
    if (!dlg.open) {
      dlg.showModal();
    }
    const btn = VS.$("#indexBtn");
    if (btn) btn.setAttribute("aria-expanded", "true");
    hideNudge();
  }

  function closeIndex() {
    const dlg = VS.$("#indexDialog");
    if (dlg && dlg.open) dlg.close();
    const btn = VS.$("#indexBtn");
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function indexOpen() {
    const dlg = VS.$("#indexDialog");
    return !!(dlg && dlg.open);
  }

  /* ── Installable app (PWA) ─────────────────────────────────────
     The service worker only runs over http(s) — opened as a file the
     app still works, just without install and offline caching. */
  let installPrompt = null;
  const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));   // iPadOS reports a Mac
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
    // A new version was published: the new service worker takes over, and we
    // offer a reload instead of switching code under the learner's feet.
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController) return;                 // first install, nothing to announce
      if (document.querySelector(".update-bar")) return;
      const bar = document.createElement("div");
      bar.className = "update-bar";
      bar.setAttribute("role", "status");
      bar.innerHTML = String(html`<span>A new version is ready.</span>
        <button class="btn btn-primary" type="button" data-action="reload">Update now</button>`);
      document.body.appendChild(bar);
    });
  }
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; });
  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    installedNow = true;
    hideNudge();
    VS.toast("VocabStudy is installed.");
  });

  /* ── A quiet invitation to install ─────────────────────────────
     Phones and tablets only. It is not a one-off: while the app is open in
     a browser, every visit gets the card after the screen settles. "Not
     now" hides it for this visit, and the next launch asks again — only
     installing it (or opening it standalone) ends the invitation. It is a
     modal dialog: the page behind it dims and waits, so the one decision on
     screen is whether to install. It stays out of an activity or an open
     sheet. */
  let nudgeShown = false;       // at most one appearance per visit
  let nudgeTimer = 0;
  let installedNow = false;
  const phoneOnly = () => matchMedia("(max-width: 599px), ((pointer: coarse) and (max-width: 1023px))").matches;

  function nudgeWanted() {
    const typing = document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    // The guided AI add is a task in progress: a modal that steals focus
    // between steps is the opposite of help. It can wait for a later visit.
    const flow = document.querySelector("#aiFlow");
    const aiBusy = !!flow && Number(flow.dataset.aiStep) > 1;
    return !isStandalone() && !installedNow && phoneOnly() && !typing && !aiBusy
      && current && current.name !== "start"
      && document.body.dataset.mode !== "activity"
      && !document.querySelector("#settings[open], dialog[open]:not(#installNudge), .update-bar, .toast.is-on");
  }

  function removeNudge() {
    const el = VS.$("#installNudge");
    if (!el) return;
    if (el.open) el.close();
    el.remove();
  }

  function hideNudge() {
    const el = VS.$("#installNudge");
    if (!el) return;
    el.classList.add("is-off");
    setTimeout(removeNudge, 200);
  }

  function nudgeMarkup() {
    const native = !!installPrompt && !isIOS;
    const title = isIOS ? "Add it to your Home Screen" : native ? "Keep it on your home screen" : "Keep it one tap away";
    const text = native
      ? "Your words open full screen and still work offline. Free, no account."
      : isIOS
        ? "Tap Share, then Add to Home Screen. It opens full screen and still works offline."
        : "Use your browser menu → Install app / Add to Home screen. It opens full screen and still works offline.";
    return html`
      <div class="install-nudge-top">
        <span class="install-nudge-ico" aria-hidden="true">${VS.brandMark}</span>
        <div class="install-nudge-copy">
          <p class="install-nudge-kicker">VocabStudy · free</p>
          <p class="install-nudge-title" id="installNudgeTitle">${title}</p>
        </div>
      </div>
      <p class="install-nudge-text" id="installNudgeText">${text}</p>
      <div class="install-nudge-actions">
        <button class="btn btn-primary" type="button" data-action="${native ? "install-now" : "install-got-it"}">${native ? "Install app" : "Got it"}</button>
        <button class="btn btn-quiet" type="button" data-action="install-later">Not now</button>
      </div>`;
  }

  // A card that appears under a moving finger steals the tap meant for the page.
  let lastTouch = 0;
  document.addEventListener("pointerdown", () => { lastTouch = Date.now(); }, { capture: true, passive: true });
  document.addEventListener("scroll", () => { lastTouch = Date.now(); }, { capture: true, passive: true });

  function showNudge() {
    if (!nudgeWanted() || document.visibilityState === "hidden" || VS.$("#installNudge")) return;
    if (Date.now() - lastTouch < 2500) { nudgeTimer = setTimeout(() => { nudgeTimer = 0; showNudge(); }, 2500); return; }
    nudgeShown = true;
    const el = document.createElement("dialog");
    el.id = "installNudge";
    el.className = "install-nudge";
    el.setAttribute("aria-labelledby", "installNudgeTitle");
    el.setAttribute("aria-describedby", "installNudgeText");
    el.innerHTML = String(nudgeMarkup());
    // A tap on the dimmed page puts the invitation away, like every native sheet.
    el.addEventListener("click", (e) => {
      const r = el.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) hideNudge();
    });
    el.addEventListener("cancel", (e) => { e.preventDefault(); hideNudge(); });
    document.body.appendChild(el);
    el.showModal();
  }

  function syncInstallNudge() {
    if (VS.$("#installNudge")) return;          // already on screen (or fading)
    clearTimeout(nudgeTimer);
    nudgeTimer = 0;
    if (!nudgeWanted()) { removeNudge(); return; }
    if (nudgeShown) return;
    // Let the screen settle first: a suggestion that jumps out with the page
    // reads as an ad. Three seconds in, the learner is already reading.
    nudgeTimer = setTimeout(() => { nudgeTimer = 0; showNudge(); }, 3500);
  }

  window.addEventListener("resize", () => {
    clearTimeout(syncInstallNudge.timer);
    syncInstallNudge.timer = setTimeout(syncInstallNudge, 250);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") syncInstallNudge();
  });

  function installMarkup() {
    if (isStandalone()) return html`<p class="hint">${icon("check", "icon-sm")} Installed — you're using the app.</p>`;
    if (installPrompt) return html`<button class="btn btn-primary" type="button" data-action="install">Install VocabStudy</button>
      <p class="hint">Opens like an app from your home screen and works offline.</p>`;
    if (isIOS) return html`<p class="hint">On iPhone/iPad: tap <b>Share</b>, then <b>Add to Home Screen</b>.</p>`;
    if (location.protocol === "file:") return html`<p class="hint">Open the online version (GitHub Pages) to install it as an app.</p>`;
    return html`<p class="hint">Use your browser menu → <b>Install app</b> / <b>Add to Home screen</b>.</p>`;
  }

  /* ── Settings ─────────────────────────────────────────────────── */
  /* Night (V6): Light, Night, or Auto — Auto follows the device and
     changes with it (sunset on a phone set to automatic). The <head>
     script in tools/templates/page.html does the same before first paint. */
  const darkQuery = window.matchMedia ? matchMedia("(prefers-color-scheme: dark)") : null;
  const nightNow = (theme) => theme === "night" || (theme === "auto" && !!(darkQuery && darkQuery.matches));
  function applyTheme() {
    const night = nightNow(VS.store.settings().theme || "light");
    document.documentElement.dataset.theme = night ? "night" : "light";
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = night ? "#0f1420" : "#f3f5f9";
  }
  if (darkQuery && darkQuery.addEventListener) darkQuery.addEventListener("change", applyTheme);

  function applySettings() {
    const st = VS.store.settings();
    document.documentElement.style.setProperty("--text-scale", st.textScale);
    document.documentElement.dataset.accent = st.accent || "blue";
    applyTheme();
    if (VS.aiBridge) VS.aiBridge.sync();
  }

  /* AI assistant (core/ai-bridge.js): its live status, in words. */
  const AI_STATUS = {
    off: "",
    waiting: "Waiting for the helper on this computer — start Claude, opencode or Cursor with VocabStudy connected.",
    connected: "Connected. Your AI app can add and edit words here; each change shows with Undo.",
  };
  if (VS.aiBridge) VS.aiBridge.onStatus((s) => {
    const el = document.querySelector("[data-ai-status]");
    if (el) { el.textContent = AI_STATUS[s]; el.dataset.state = s; }
  });

  const QUIZ_TYPES = [["meaning", "Definition → word"], ["arabic", "Arabic → English"], ["english", "English → Arabic"],
                      ["gap", "Fill the gap"], ["listen", "Listening"]];

  /* Settings open on the four choices a new learner may want (accent, new
     words a day, daily goal, text size) and their data. The other twenty
     wait under "More settings" — open, they stay open while you change
     things (the sheet redraws in place). */
  let moreSettingsOpen = false;
  document.addEventListener("toggle", (e) => {
    if (e.target.classList && e.target.classList.contains("more-settings")) moreSettingsOpen = e.target.open;
  }, true);

  // Google paused or back (core/autofill.js): an open settings sheet says so at once.
  VS.google.onStatus(() => { const dlg = VS.$("#settings"); if (dlg && dlg.open) redrawSettings(); });

  function settingsMarkup() {
    const st = VS.store.settings();
    const choice = (name, value, label) =>
      html`<button type="button" data-action="setting" data-name="${name}" data-value="${value}" aria-pressed="${String(st[name]) === String(value)}">${label}</button>`;
    return html`
      <div class="sheet-head"><h2 id="settingsTitle">Settings</h2>
        <button class="icon-btn" type="button" data-action="close-settings" aria-label="Close">${icon("x")}</button></div>
      <div class="sheet-body">
        ${st.autofill !== false && VS.google.status() === "paused" ? html`<p class="setting-status" role="status">${icon("clock", "icon-sm")}
          <span>Google Translate isn't answering right now. New words get what the other dictionaries have, and are
          finished when it's back — in about ${Math.max(1, Math.round((VS.google.pausedUntil() - Date.now()) / 60000))} min.</span></p>` : ""}
        <h3 class="sheet-group">Basics</h3>
        <div class="setting"><b>Voice</b><div class="seg">${choice("voice", "us", "American")}${choice("voice", "uk", "British")}</div></div>
        <div class="setting"><b>Your level &amp; Arabic</b>${VS.levelPick()}
          <span class="hint">The AI writes meanings and examples for your level, with the Arabic in your own dialect.</span></div>
        <div class="setting"><b>New words per day</b><div class="seg">${choice("newPerDay", 5, "5")}${choice("newPerDay", 10, "10")}${choice("newPerDay", 20, "20")}${choice("newPerDay", 30, "30")}</div>
          <span class="hint">How many new words “Learn” brings each day. The rest wait for tomorrow.</span></div>
        <div class="setting"><b>Daily goal</b><div class="seg">${choice("dailyGoal", 20, "20")}${choice("dailyGoal", 50, "50")}${choice("dailyGoal", 100, "100")}${choice("dailyGoal", 200, "200")}${choice("dailyGoal", 0, "Off")}</div><span class="hint">Answers per day across all activities (each new word you meet counts too). Progress shows on today's plan.</span></div>
        <div class="setting"><b>Theme</b><div class="seg">${choice("theme", "light", "Light")}${choice("theme", "night", "Night")}${choice("theme", "auto", "Auto")}</div>
          <span class="hint">Night is easier in a dark room. Auto follows your device. Printing and PDFs are always light.</span></div>
        <div class="setting"><b>Text size</b><div class="seg">${choice("textScale", 1, "Normal")}${choice("textScale", 1.12, "Large")}${choice("textScale", 1.25, "Larger")}</div></div>

        <h3 class="sheet-group">Help shape VocabStudy</h3>
        <div class="setting"><b>Community</b>
          <p class="hint">Updates, suggestions and app talk with other learners — one WhatsApp group.</p>
          <div class="row"><a class="btn" href="${VS.COMMUNITY_URL}" target="_blank" rel="noopener">${icon("whatsapp", "icon-sm")} Join the community</a></div></div>
        <div class="setting feedback-setting"><b>Ideas, problems, anything</b>
          <p class="hint">Something you'd add, change or remove — or something that isn't working? Send it on WhatsApp or by email; every message is read.</p>
          <div class="row">${VS.feedback.buttons()}</div></div>

        <h3 class="sheet-group">App &amp; data</h3>
        ${VS.speech.supported ? "" : html`<p class="hint">This browser has no built-in voices, so words can't be read aloud.</p>`}
        <div class="setting"><b>Install as an app</b>${installMarkup()}</div>
        <div class="setting"><b>Your data</b>
          <p class="hint">Saved in this browser only. Back it up, restore it on another device, or export your words.</p>
          <div class="row"><a class="btn" href="#/data" data-action="close-settings">Backup &amp; export</a>
          <a class="btn" href="#/transfer" data-action="close-settings">${icon("qr", "icon-sm")} Move to another device</a></div>
        </div>
        <div class="setting"><b>AI assistant</b><div class="seg">${choice("aiBridge", true, "On")}${choice("aiBridge", false, "Off")}</div>
          <span class="hint">Let Claude, opencode or Cursor on this computer add and edit your words. Your words stay on this device: the app talks only to a small helper on this computer — no server, no account. Computer only (Chrome or Edge). <a href="https://github.com/nagdista-dev/vocabstudy/blob/main/mcp/README.md" target="_blank" rel="noopener">How to set it up</a></span>
          ${st.aiBridge === true ? html`<p class="setting-status" data-ai-status data-state="${VS.aiBridge.status()}">${AI_STATUS[VS.aiBridge.status()]}</p>` : ""}</div>
        <div class="setting"><b>About VocabStudy</b><p class="hint">What it does and why, in Arabic — a page to share with a friend.</p>
          <a class="btn" href="about.html">Read it in Arabic</a>
          <p class="hint">Made by ${VS.credit.link()} — free and open source.</p></div>

        <details class="more-settings" ${moreSettingsOpen ? VS.raw("open") : ""}>
          <summary>${icon("settings", "icon-sm")} More settings <span class="hint">sound, study, look, reset</span></summary>
          <div class="more-settings-body">
          <h3 class="sheet-group">Sound</h3>
        <div class="setting"><b>Pronunciation</b><div class="seg">${choice("sound", true, "On")}${choice("sound", false, "Off")}</div></div>
        <div class="setting"><b>Recorded voice</b><div class="seg">${choice("recorded", false, "Off")}${choice("recorded", true, "On")}</div>
          <span class="hint">Off by default. When on, a real person says the word from the dictionary while you're online. Offline — or for sentences — your browser's voice speaks.</span></div>
        <div class="setting"><b>Say new words automatically</b><div class="seg">${choice("autoplay", true, "On")}${choice("autoplay", false, "Off")}</div></div>
        <div class="setting"><b>Speaking speed</b><div class="seg">${choice("rate", 0.7, "Slow")}${choice("rate", 0.9, "Normal")}${choice("rate", 1.1, "Fast")}</div></div>
        <div class="setting"><b>Sound effects</b><div class="seg">${choice("effects", true, "On")}${choice("effects", false, "Off")}</div></div>

          <h3 class="sheet-group">Study</h3>
        <div class="setting"><b>Study cards show first</b><div class="seg">${choice("cardFront", "en", "English word")}${choice("cardFront", "ar", "Arabic meaning")}</div>
          <span class="hint">Arabic first makes you produce the English word — harder, and it sticks better.</span></div>
        <div class="setting"><b>Quiz questions</b>
          <div class="checks">${QUIZ_TYPES.map(([v, l]) => html`<label class="check"><input type="checkbox" data-quiz-type value="${v}" ${(st.quizTypes || []).includes(v) ? VS.raw("checked") : ""}><span>${l}</span></label>`)}</div></div>
        <div class="setting"><b>Auto-fill new words</b><div class="seg">${choice("autofill", true, "On")}${choice("autofill", false, "Off")}</div>
          <span class="hint">Fills in the Arabic, definition, example, pronunciation and the words it goes with, from free online dictionaries. Only the English word is sent. Off: no word leaves this device.</span></div>
        <div class="setting"><b>Grammar check</b><div class="seg">${choice("grammarOnline", true, "On")}${choice("grammarOnline", false, "Off")}</div>
          <span class="hint">In Use it, LanguageTool reads your sentence for grammar and spelling (“She don't”, “I didn't went”). Only that sentence is sent, when you press Check — and only after you say yes the first time.</span></div>
        ${VS.listen.available ? html`<div class="setting"><b>Speak practice</b><div class="seg">${choice("speak", true, "On")}${choice("speak", false, "Off")}</div>
          <span class="hint">Say words out loud and the app checks them. Your browser does the listening — Chrome and Edge use their online speech service.</span></div>` : ""}
        <div class="setting"><b>Round size</b><div class="seg">${choice("roundSize", 10, "10")}${choice("roundSize", 20, "20")}${choice("roundSize", 30, "30")}</div></div>
        <div class="setting"><b>Study reminder</b>
          <div class="row"><button class="btn" type="button" data-action="daily-reminder">${icon("clock", "icon-sm")} ${VS.store.reminder() ? "Change the time or days" : "Choose a time and days"}</button></div>
          <span class="hint">${VS.store.reminder() ? "In your calendar: " + VS.store.reminder() + ". A new choice adds a new event — delete the old one in your calendar." : "A calendar event on the days and at the time you choose — a small file you open once."}</span></div>
        <div class="setting"><b>Break reminder</b><div class="seg">${choice("breakEvery", 25, "25 min")}${choice("breakEvery", 50, "50 min")}${choice("breakEvery", 0, "Off")}</div></div>

          <h3 class="sheet-group">Look</h3>
        <div class="setting"><b>Accent colour</b><div class="seg swatches">
          ${[["blue", "Ink blue"], ["teal", "Teal"], ["sky", "Sky"], ["violet", "Violet"], ["plum", "Plum"], ["rose", "Rose"], ["cocoa", "Cocoa"], ["amber", "Amber"], ["graphite", "Graphite"], ["glass", "Glass"]].map(([v, l]) =>
            html`<button type="button" data-action="setting" data-name="accent" data-value="${v}" aria-pressed="${st.accent === v}"><i class="swatch sw-${v}"></i>${l}</button>`)}
          </div>
          ${st.accent === "glass" ? html`<span class="hint">Liquid Glass is a material, not a tint: actions, bars and today's plan turn translucent while the text stays dark ink.</span>` : ""}
        </div>
        <details class="setting shortcuts">
          <summary><b>Keyboard shortcuts</b></summary>
          <dl>
            <div><dt><kbd>Space</kbd></dt><dd>Flip the card · show the answer</dd></div>
            <div><dt><kbd>1</kbd>–<kbd>4</kbd></dt><dd>Choose an answer · grade a card</dd></div>
            <div><dt><kbd>Enter</kbd></dt><dd>Check · next question</dd></div>
            <div><dt><kbd>←</kbd> <kbd>→</kbd></dt><dd>Still learning · I know it (cards)</dd></div>
            <div><dt><kbd>H</kbd></dt><dd>A hint in recall</dd></div>
            <div><dt><kbd>U</kbd></dt><dd>Undo the last answer (cards, recall)</dd></div>
            <div><dt><kbd>/</kbd></dt><dd>Search words</dd></div>
          </dl>
        </details>

          <h3 class="sheet-group">Start again</h3>
        <div class="setting"><b>Reset progress only</b>
          <p class="hint">Keep your words and settings. Clear the recall schedule, streak and scores.</p>
          <button class="danger-link" type="button" data-action="reset-progress">Reset progress</button>
        </div>
        <div class="setting"><b>Start over</b>
          <p class="hint">Delete every word, note and answer on this device and go back to the first day. You'll save a backup first.</p>
          <a class="btn btn-danger-quiet" href="#/reset" data-action="close-settings">Start over…</a>
        </div>
          </div>
        </details>
      </div>
      <div class="sheet-foot"><button class="btn btn-primary" type="button" data-action="close-settings">Done</button></div>`;
  }

  /* ── Global actions (available on every screen) ─────────────────
     VS.actions is one registry: components loaded earlier (the word
     browser, the print view) add their actions to it too. */
  const GLOBAL = (VS.actions = VS.actions || {});
  Object.assign(GLOBAL, {
    speak(el) { VS.speech.say(el.dataset.say, el); },
    "share-app"() { closeIndex(); VS.openAppShare(); },
    "toggle-index"() { indexOpen() ? closeIndex() : openIndex(); },
    "close-index"() { closeIndex(); },
    // Older cached markup still says More: it opens the Index now.
    "open-more"() { openIndex(); },
    "close-more"() { closeIndex(); },
    "more-share"() { closeIndex(); VS.openAppShare(); },
    "more-settings"() { closeIndex(); VS.actions["open-settings"](); },
    reload() { location.reload(); },
    "open-settings"() {
      closeIndex();
      const dlg = VS.$("#settings");
      dlg.innerHTML = String(settingsMarkup());
      dlg.showModal();
      hideNudge();
    },
    "close-settings"() { VS.$("#settings").close(); },
    setting(el) {
      const raw = el.dataset.value;
      const value = raw === "true" ? true : raw === "false" ? false : isNaN(raw) ? raw : Number(raw);
      VS.store.setSetting(el.dataset.name, value);
      if (el.dataset.name === "theme") VS.store.setSetting("themeChosen", true);    // their choice: never reset to light
      if (el.dataset.name === "recorded") VS.store.setSetting("recordedChosen", true);   // keep an explicit On or Off
      applySettings();
      redrawSettings();
      if (el.dataset.name === "rate") VS.speech.say("This is how words will sound.");
    },
    install() {
      if (!installPrompt) return;
      installPrompt.prompt();
      installPrompt.userChoice.then((choice) => {
        installPrompt = null;
        if (choice && choice.outcome === "accepted") installedNow = true;
        hideNudge();
        redrawSettings();
      }).catch(() => {
        installPrompt = null;
        hideNudge();
        redrawSettings();
      });
    },
    "install-now"(el) {
      if (!installPrompt) { hideNudge(); return; }
      const prompt = installPrompt;
      el.disabled = true;
      prompt.prompt();
      prompt.userChoice.then((choice) => {
        installPrompt = null;
        if (choice && choice.outcome === "accepted") installedNow = true;
        hideNudge();                               // either way, this visit is done
      }).catch(() => {
        installPrompt = null;
        hideNudge();
      });
    },
    "install-got-it"() {
      hideNudge();
    },
    "install-later"() {
      hideNudge();
    },
    "reset-progress": async () => {
      const yes = await VS.confirm({
        title: "Reset progress?",
        body: "Your words and settings stay. The recall schedule, streak and scores will be cleared. This cannot be undone.",
        confirmLabel: "Reset progress",
      });
      if (!yes) return;
      VS.store.resetProgress();
      VS.$("#settings").close();
      VS.toast("Progress reset. Your words are safe.");
      go();
    },
  });

  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-action]");
    if (!el) return;
    const name = el.dataset.action;
    const handler = (current.view.actions && current.view.actions[name]) || GLOBAL[name];
    if (!handler) return;
    // A speak button inside a link or a row button must not also follow/open it.
    if (name === "speak") e.preventDefault();
    handler.call(current.view.actions && current.view.actions[name] ? current.view.actions : GLOBAL, el, e);
  });

  // Quiz question types (Settings): keep at least one switched on.
  document.addEventListener("change", (e) => {
    if (!e.target.matches("[data-quiz-type]")) return;
    const on = VS.$$("[data-quiz-type]").filter((c) => c.checked).map((c) => c.value);
    if (!on.length) { e.target.checked = true; VS.toast("Keep at least one question type."); return; }
    VS.store.setSetting("quizTypes", on);
  });

  // Notes (VS.ui.noteBox) save when the box loses focus — no save button to forget.
  document.addEventListener("change", (e) => {
    const id = e.target.dataset && e.target.dataset.note;
    if (!id) return;
    VS.store.setNote(id, e.target.value);
    VS.toast(e.target.value.trim() ? "Note saved." : "Note removed.");
  });

  // Close the settings sheet when the backdrop is clicked.
  VS.$("#settings")?.addEventListener("click", (e) => { if (e.target.id === "settings") e.target.close(); });

  // Today's plan depends on settings (daily goal, new words per day): redraw just the strip.
  VS.$("#settings")?.addEventListener("close", () => {
    if (!current || current.name !== "library") return;
    const strip = VS.$(".today-hero");
    if (strip) strip.outerHTML = String(VS.today.strip());
    syncInstallNudge();
  });

  document.addEventListener("keydown", (e) => {
    // A dialog (settings or a word) owns the keyboard while it is open.
    if (e.ctrlKey || e.metaKey || e.altKey || VS.$("#settings")?.open || VS.$("#indexDialog")?.open || VS.$("#wordCard")?.open) return;
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (tag === "BUTTON" && (e.key === "Enter" || e.key === " ")) return;   // let the focused button act
    if (current.view.keys) current.view.keys(e);
  });

  /* ── Shared to the app ──────────────────────────────────────────
     Share → VocabStudy on a phone (manifest share_target), or the
     bookmarks-bar button on a computer, opens the app with ?share-text=…
     A word or a short phrase is already the learner's choice: it goes
     straight into the Wallet, with a toast and no second question. A
     sentence or a longer passage keeps the Add words route, where the
     learner picks the words they mean (views/import.js). */
  function readShare() {
    const q = new URLSearchParams(location.search);
    if (!["share-text", "share-title", "share-url"].some((k) => q.has(k))) return;
    const strip = (s) => String(s || "").replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim();
    const url = q.get("share-url") || (String(q.get("share-text") || "").match(/https?:\/\/\S+/) || [])[0] || "";
    let source = strip(q.get("share-title"));
    if (!source && url) { try { source = new URL(url).hostname.replace(/^www\./, ""); } catch (e) { /* not a URL */ } }
    const text = strip(q.get("share-text")).slice(0, 2000);
    const context = strip(q.get("share-context")).slice(0, 800);
    const short = text && text.split(/\s+/).filter(Boolean).length <= 4 && !/[.!?;:,]/.test(text);
    if (short) {
      const kept = VS.store.walletAdd(text, context, source, "shared");
      if (kept.ok) {
        const folder = (kept.entry && kept.entry.folder) || "shared";
        const name = VS.store.walletFolderName(folder);
        VS.toast(kept.existed ? `“${text}” is already in your wallet — in ${name}.` : `“${text}” saved to ${name}.`);
        history.replaceState(null, "", VS.cleanPath() + "#/wallet?folder=" + encodeURIComponent(folder));
        return;
      }
      if (kept.inLibrary) {
        VS.toast(`“${text}” is already in your words.`);
        history.replaceState(null, "", VS.cleanPath() + "#/words");
        return;
      }
    }
    VS.capture = { text, context, source: source.slice(0, 80) };
    history.replaceState(null, "", VS.cleanPath() + "#/add?from=share");
  }

  /* ── Boot ─────────────────────────────────────────────────────────
     Every lookup is optional: a page built from an older template (or a
     stale browser cache) must still start, just without the new button. */
  const fill = (id, markup, href) => {
    const el = VS.$("#" + id);
    if (!el) return;
    if (markup) el.innerHTML = String(markup);
    if (href) el.href = href;
  };
  fill("brandLink", html`${VS.brandMark}<span class="brand-text"><span class="brand-name">VocabStudy</span></span>`, VS.homeHref);
  const brandLink = VS.$("#brandLink");
  if (brandLink) brandLink.setAttribute("aria-label", "VocabStudy — Today");
  fill("indexBtn", html`${icon("grid")}<span class="bar-index-label">Index</span><span class="bar-index-dot" aria-hidden="true"></span>${icon("chevron-down", "icon-sm bar-index-chev")}`);
  bindIndexDialog(VS.$("#indexDialog"));
  applySettings();
  VS.store.onChange(() => current && renderBar());
  VS.autofill.resume();                          // words added offline get filled now
  VS.autofill.review();                          // words saved before the spelling check: typos get flagged
  VS.autofill.migrateChecked();                  // words filled before their meaning was checked by hand get it now
  // Ask the browser to keep this site's data for good (Safari otherwise may clear
  // a site that hasn't been opened for a week). Installed apps are usually granted it.
  if (navigator.storage && navigator.storage.persist) navigator.storage.persisted().then((on) => on || navigator.storage.persist()).catch(() => {});
  // How common each word is: a 113 KB list, loaded after the first screen is drawn.
  // Redrawn only if the learner isn't in the middle of something (an open word, a focused field).
  setTimeout(() => VS.frequency.load().then(() => {
    const busy = VS.$("#wordCard[open]") || (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
    if (current && current.name === "library" && VS.frequency.ready && !busy) render();
  }), 0);
  readShare();
  window.addEventListener("hashchange", go);
  go();
  // The first run is a screen, not a modal: go() sends a visitor with no
  // profile, words or wallet to #/start, where the first five are prepared.
})();
