/* app.js — boots the app: routing, the app bar, settings and input.
   ------------------------------------------------------------------
   ROUTES (the part after # in the address bar)
     #/start                 first run: choose a country and level, begin with five words
     #/                      home: today's plan, a word to save, and your recent words
     #/library               the library: every word, with search, filters and actions
     #/practice              today's plan: next step, today's modes, scopes to focus on
     #/paths                 guided roadmaps: pick one, follow it a day at a time
     #/paths/<id>            one roadmap: plan, phases, skills and free resources
     #/today                 today's roadmap session (Sunday: the weekly check-in); #/today/quiz stays the activity scope
     #/recall                daily recall: the words due today
     #/quick                 the 5-minute review: the 10 words that matter most, for five minutes
     #/new/cards             learn the next new words from your library
     #/today/quiz            practise the words you first studied today
     #/all/quiz              an activity over the whole library
     #/tricky/quiz           an activity over the words you keep missing
     #/pick/quiz?level=B2    an activity over a filtered list (core/filters.js)
     #/word/write?id=borrow  an activity over one word
                             modes: cards | quiz | spell | match | speak | write
     #/library?tag=IELTS     the library, with filters in the address (#/words and old #/? links land here)
     #/add                   add words: one word, from text, or with AI
     #/backup                Backup & move: backup, restore, export words, QR move (#/data and #/transfer redirect here)
     #/reset                 start over: backup first, then type RESET
     #/more                  More: every place outside the phone tab bar (desktop never lands here)
     #/wallet                words kept from examples, waiting to be learned
     #/votube                Votube: latest videos from the channels you added
     #/votube/channels       every channel you added: search, states, retry or remove
     #/votube/channel/<id>   one channel's videos in Votube
     #/votube/watch/<id>     one video in Votube: nothing plays until you press play
     #/settings              settings: level, sound, look and your data, as a page (not a sheet)
     #/word?id=…             one word's page (#/word/cards?id=… stays the word-scoped activity)
     #/lookup                the word/selection lookup page
     #/progress[?start=…]    your week (Saturday to Friday, ready Thursday) and your charts (#/stats and #/week land here)
     #/print/pick?level=B2   print or save as PDF (also /print/recall, /tricky, /all, /today, /new)
     (anything else)         the in-app 404: Page not found, with a way back

   A VIEW is an object in VS.views with:
     render(params) → markup (required)
     start(params)  → reset its session when the route is entered
     mount(root)    → after the markup is in the page (focus, listeners)
     leave()        → when the route changes (stop timers)
     actions        → handlers for [data-action="name"] clicks
     keys(event)    → keyboard shortcuts while the view is open

   Clicks are handled ONCE here (event delegation): any element with
   data-action="x" calls the current view's actions.x, or a global one.
   ------------------------------------------------------------------ */
(function () {
  "use strict";
  const { html, icon } = VS;

  const MODES = ["cards", "quiz", "spell", "match", "speak", "write"];
  const SCOPES = ["new", "today", "all", "tricky", "pick", "word"];
  const PRINT_SCOPES = ["recall", "tricky", "all", "today", "new", "pick"];

  /* Clean addresses: the app lives at its folder ("/" or "/volish/"), never
     at ".../index.html". Arriving on index.html quietly rewrites the address,
     keeping the screen (#/…) and any shared text (?share-…). */
  VS.cleanPath = () => location.pathname.replace(/index\.html$/, "");
  if (/index\.html$/.test(location.pathname)) VS.replaceAddress(VS.cleanPath() + location.search + location.hash);
  VS.homeHref = "#/";

  /* ── Routing ──────────────────────────────────────────────────── */
  function parse(hash) {
    const [path, query = ""] = hash.replace(/^#\/?/, "").split("?");
    const parts = path.split("/").filter(Boolean);
    if (parts[0] === "start") return { view: "start" };
    // Two places with one door each: Home is the dashboard (#/), Library is
    // the whole list (#/library). The old single-page library keeps working:
    // #/words and a bare #/?filters are the Library, rewritten in go().
    if (!parts.length) return query ? { view: "library", query } : { view: "home", query };
    if (parts[0] === "library" || parts[0] === "words") return { view: "library", query };
    if (parts[0] === "add") return { view: "import", query };
    if (parts[0] === "backup") return { view: "backup", query };
    if (parts[0] === "more") return { view: "more", query };
    if (parts[0] === "data") return { view: "data" };
    if (parts[0] === "reset") return { view: "reset" };
    if (parts[0] === "transfer") return { view: "transfer" };
    if (parts[0] === "settings") return { view: "settings", query };
    if (parts[0] === "progress" || parts[0] === "stats" || parts[0] === "week") return { view: "progress", query };
    if (parts[0] === "wallet") return { view: "wallet", query };
    // Paths (#/paths, one roadmap at #/paths/<id>) and Today (#/today, the
    // active roadmap's day). The bare-today guard keeps #/today/quiz on
    // the SCOPES/MODES rule below.
    if (parts[0] === "paths") {
      return parts[1] ? { view: "path", id: parts[1], query } : { view: "paths", query };
    }
    if (parts[0] === "today" && !parts[1]) return { view: "today", query };
    // Confusing pairs: the list, a new comparison, or one saved pair.
    if (parts[0] === "pairs") {
      if (parts[1] === "new") return { view: "pairs", mode: "new", query };
      return parts[1]
        ? { view: "pairs", mode: "one", id: parts[1], query }
        : { view: "pairs", mode: "list", query };
    }
    // Articles, and one article inside it (#/articles/<id>).
    if (parts[0] === "articles") {
      return parts[1]
        ? { view: "article", id: parts[1], query }
        : { view: "articles", query };
    }
    // Votube: the feed, every channel (#/votube/channels), one channel
    // (#/votube/channel/<UC id>) or one video (#/votube/watch/<video id>).
    if (parts[0] === "votube") {
      if (parts[1] === "channels") return { view: "votubeChannels", query };
      if (parts[1] === "channel" && parts[2]) return { view: "votubeChannel", id: parts[2], query };
      if (parts[1] === "watch" && parts[2]) return { view: "votubeWatch", id: parts[2], query };
      return { view: "votube", query };
    }
    if (parts[0] === "share") return { view: "share", query };          // Share with: send words (docs/SHARE.md)
    if (parts[0] === "shared") return { view: "shared", query };        // …and open words a friend sent
    if (parts[0] === "image") return { view: "image", query };          // the card studio for one word
    // An optional last part picks the layout: #/print/pick/test?level=B2
    if (parts[0] === "print" && PRINT_SCOPES.includes(parts[1])) return { view: "print", scope: parts[1], layout: parts[2], query };
    if (parts[0] === "practice") return { view: "practice" };
    if (parts[0] === "recall") return { view: "recall", scope: "recall" };
    if (parts[0] === "quick") return { view: "recall", scope: "quick" };
    // One word's page (#/word) and the lookup page. #/word/cards?id=… is
    // still the word-scoped activity below, so the word page takes only
    // the bare form — this check must stay before the SCOPES/MODES rule.
    if (parts[0] === "word" && !parts[1]) return { view: "word", query };
    if (parts[0] === "lookup") return { view: "lookup", query };
    if (SCOPES.includes(parts[0]) && MODES.includes(parts[1])) return { view: parts[1], scope: parts[0], query };
    // An unknown address is a page of its own, not a silent trip home: the
    // learner who followed a broken link should see that, with a way back.
    return { view: "notfound", path: parts.join("/"), query };
  }

  /* The in-app 404 (unknown #/… addresses never reach the server, so
     404.html cannot answer them). Registered here, with the router that
     calls it: one quiet state, the address shown as typed (escaped by
     html``), and the next step follows the learner — a first run starts,
     everyone else returns to their library. */
  VS.views = VS.views || {};
  VS.views.notfound = {
    title: () => "Page not found",
    render(params) {
      const raw = String((params && params.path) || "");
      const path = raw.length > 80 ? raw.slice(0, 80) + "…" : raw;
      const first = firstRun();
      return html`<div class="page view-enter"><div class="empty system-state">
        <p class="system-code" aria-hidden="true"><span class="mark">404</span></p>
        <h1>Page not found</h1>
        <p><span class="system-path">#/${path}</span> isn't a place in VOLISH. The link may have a typo, or the page moved.</p>
        <p>Your words are safe on this device — nothing was lost.</p>
        <div class="empty-actions">
          ${first
            ? html`<a class="btn btn-primary" href="#/start">Start with five words</a>`
            : html`<a class="btn btn-primary" href="#/">Go home</a>`}
          <a class="btn btn-tonal" href="#/add">Add a word</a>
          <a class="btn btn-quiet" href="#/articles">Articles</a>
        </div>
      </div></div>`;
    },
  };

  /* Lazy screens: heavy views that most visits never open. Their script
     (and stylesheet) loads on first entry — from the offline precache, so
     it is instant there — and the old screen stays up meanwhile. */
  const LAZY = {
    image: [["assets/js/views/word-image-measure.js", "assets/js/views/word-image-draw.js", "assets/js/views/word-image.js"], "assets/css/views/word-image.css"],
    print: ["assets/js/views/print.js", "assets/css/views/print.css"],
    pairs: ["assets/js/views/pairs.js", "assets/css/views/pairs.css"],
    share: ["assets/js/views/share.js", "assets/css/views/share.css"],
    shared: ["assets/js/views/share.js", "assets/css/views/share.css"],   // received lists register with the share screen
    transfer: ["assets/js/views/transfer.js", null],
  };
  let navToken = 0;
  /* Primary places (tab/rail switches): between two of these the router
     skips the View Transition — capturing the old page first leaves the
     tap unanswered for ~50–150ms on a phone (measured click→visible
     168ms with VT vs 41ms without, 830 words, 4× CPU throttle), which
     reads as "the page takes time to open". The plain fade carries a
     tab switch; drill-downs (to a word, back to a list) keep the
     crossfade, where continuity is what the learner tracks. */
  const TAB_VIEWS = ["home", "library", "practice", "paths", "today", "wallet", "progress", "more"];
  let firstNavigation = true;   // cold load only: focus starts at the document top (DECIDE-01)
  /* Hash history for View Transition direction: returning to the previous
     entry is "backward", anything else is "forward". Only pushed to in
     go(), after the address rewrites, so the entry is the final hash. */
  const navStack = [];
  const vtTypes = !!(window.CSS && CSS.supports && CSS.supports("selector(:active-view-transition-type(forward))"));
  /* In-place address rewrites (library/wallet/article filters call
     VS.replaceAddress without go()) must move the stack top with them, or
     the next Back is misread as forward. Hooked from core/vs.js. */
  VS.onAddressReplace = (url) => {
    const s = String(url || ""), i = s.indexOf("#");
    if (navStack.length && i >= 0) navStack[navStack.length - 1] = s.slice(i);
    if (i >= 0 && VS.sessions) {
      try {
        const h = s.slice(i), p = parse(h);
        VS.sessions.noteRoute(h, p && p.view);
      } catch (e) { /* recording the place must never break the rewrite */ }
    }
  };
  function navDir() {
    const h = location.hash;
    if (navStack.length > 1 && navStack[navStack.length - 2] === h && navStack[navStack.length - 1] !== h) {
      navStack.pop();
      return "backward";
    }
    if (navStack[navStack.length - 1] !== h) {
      navStack.push(h);
      if (navStack.length > 50) navStack.shift();
    }
    return "forward";
  }
  function loadLazyView(name) {
    const [src, css] = LAZY[name];
    const chain = (Array.isArray(src) ? src : [src]).reduce((p, s) => p.then(() => VS.loadView(s)), Promise.resolve());
    return (css ? VS.loadStyle(css) : Promise.resolve()).then(() => chain);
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
    const token = ++navToken;
    let params = parse(location.hash);
    if (["home", "library", "practice", "settings", "word", "lookup", "more", "paths", "path", "today"].includes(params.view) && firstRun()) {
      // replace, not push: the empty Home is not a place to go back to.
      VS.replaceAddress("#/start");
      params = parse("#/start");
    }
    // The word page's opener-focus token survives only the trip back to a
    // list that can consume it (library/pairs, or on to the word page itself
    // via lookup); anywhere else it would fire stale on a later mount.
    if (!["home", "library", "pairs", "word", "lookup"].includes(params.view)) VS._wordReturnFocusId = null;
    // The old single-page library keeps its bookmarks: #/words and #/?filters
    // land on #/library with the same filters in the address.
    if (params.view === "library" && /^(?:#\/words(?:[/?]|$)|#\/\?)/.test(location.hash)) {
      VS.replaceAddress("#/library" + (params.query ? "?" + params.query : ""));
      params = parse(location.hash);
    }
    // The merged Backup & move page keeps its old doors: #/data lands on
    // #/backup and #/transfer on its QR section, rewritten in place like
    // the library alias above. More is a phone page only: on a wide
    // screen there is no More page (the sidebar holds its places), so
    // the address goes home instead of drawing it.
    if (params.view === "data") {
      VS.replaceAddress("#/backup");
      params = parse(location.hash);
    } else if (params.view === "transfer") {
      VS.replaceAddress("#/backup?section=move");
      params = parse(location.hash);
    }
    if (params.view === "more" && mqDesktop.matches) {
      VS.replaceAddress("#/");
      params = parse(location.hash);
    }
    if (LAZY[params.view] && !VS.views[params.view]) {
      loadLazyView(params.view).then(() => {
        if (token !== navToken || parse(location.hash).view !== params.view) return;
        if (!VS.views[params.view]) throw new Error("view did not register: " + params.view);
        go();
      }).catch(() => {
        if (token !== navToken) return;
        viewRoot.innerHTML = String(html`<div class="page view-enter"><div class="empty system-state"><h1>Couldn't load this screen</h1><p>Check your connection and try again. Your words are safe on this device.</p><div class="empty-actions"><button class="btn btn-primary" type="button" data-action="reload">Reload</button><a class="btn btn-tonal" href="#/">Go home</a></div></div></div>`);
      });
      return;
    }
    const view = VS.views[params.view] || VS.views.notfound;
    const prevName = current && current.name;
    if (current && current.view.leave) current.view.leave();
    VS.speech.stop();
    current = { name: params.view, view, params };
    if (VS.sessions) VS.sessions.noteRoute(location.hash, params.view);
    if (view.start) view.start(params);
    /* The pressed tab lights now, in the hashchange task, before any
       View Transition captures its snapshots: the old snapshot then
       already carries the new current tab, so during the crossfade the
       bar is correct and still instead of fading between places.
       render() calls renderBar() again after the swap (signatures make
       the rebuild a no-op then; mode is recomputed against the new
       DOM). Bar only — the view itself still swaps in enterRender. */
    renderBar();
    /* View Transition for the entering render only (never VS.app.render()):
       scroll-to-top and focus run inside the update callback, so the old
       snapshot is taken at the old scroll place (no jump-to-top flash) and
       render() still removes .splashing and runs mount/focus restore. The
       callback runs about a frame later: until then the old DOM is shown
       while current already names the new view, and a render that throws
       rejects updateCallbackDone — handled below with one fallback render.
       Skipped under reduced motion, during the splash (body.splashing is
       still on at the first go() after the exit — that exit already
       animates), on the start/article/print/not-found screens, and while
       a dialog or pop is up, and on a switch between primary places
       (TAB_VIEWS above — the tap must answer in the same frame; the
       plain .view-enter fade carries those). A filtered library takes
       the transition too: its filters re-render in place
       (replaceAddress + VS.app.render()), never through go(), so
       entering one is an ordinary navigation. */
    const dir = navDir();
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tabSwitch = TAB_VIEWS.includes(params.view) && prevName !== null && TAB_VIEWS.includes(prevName);
    const useVT = !!document.startViewTransition && !reducedMotion && !tabSwitch &&
      !document.body.classList.contains("splashing") &&
      params.view !== "start" && params.view !== "article" && params.view !== "print" && params.view !== "notfound" &&
      !document.querySelector("dialog[open], .confetti, .added-pop.is-on") &&
      token === navToken;
    /* Browse lists restore a saved scroll place in mount()
       (sessions.scrollRestore applies on rAF, then again once fonts
       settle). That rAF cannot land before the new snapshot is
       captured — measured in headed Chrome: rAF callbacks registered
       inside a VT update callback do not fire while the update is
       pending, so awaiting frames there deadlocks into the VT
       timeout. Instead the saved place is applied synchronously
       below, right after the render and still inside the update, so
       the snapshot is taken at the restored place; mount's own
       anchor-based restore then refines it underneath the crossfade
       (a few pixels at most when fonts or rows above changed). */
    const settleRestore = !!(useVT && VS.sessions && VS.sessions.sigBrowse && VS.sessions.getBrowse);
    const enterRender = () => {
      window.scrollTo({ top: 0 });
      // Cold load starts at the document top (first Tab = the skip link);
      // later in-app navigations land on #view so screen readers start
      // at the new screen — unless the view focuses something in mount().
      if (firstNavigation) firstNavigation = false;
      else viewRoot.focus({ preventScroll: true });
      render();
    };
    if (useVT) {
      entering = false;   // .view-enter is stripped; the VT pseudos animate instead
      try {
        let rendered = false;
        const update = () => {
          enterRender();
          rendered = true;
          if (settleRestore) {
            try {
              const sig = VS.sessions.sigBrowse(params.view, params);
              const rec = sig ? VS.sessions.getBrowse(sig) : null;
              if (rec && typeof rec.y === "number" && isFinite(rec.y) && rec.y > 0) {
                const maxTop = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
                window.scrollTo({ top: Math.min(rec.y, maxTop) });
              }
            } catch (e) { /* settling the snapshot must never break the render */ }
          }
        };
        const vt = vtTypes ? document.startViewTransition({ update, types: [dir] }) : document.startViewTransition(update);
        /* A skipped transition (rapid navigation starts a new one) rejects
           ready/updateCallbackDone/finished alike — swallow all three, but
           a callback that never rendered (it threw) gets one fallback. */
        if (vt) {
          if (vt.ready) vt.ready.catch(() => {});
          if (vt.finished) vt.finished.catch(() => {});
          if (vt.updateCallbackDone) vt.updateCallbackDone.catch(() => {
            if (!rendered && token === navToken) { entering = true; enterRender(); }
          });
        }
      } catch (e) {
        entering = true;
        enterRender();
      }
    } else {
      entering = true;
      enterRender();
    }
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
    // Nav links carry a stable data-nav-id (bar and tabs alike): the twin
    // after a rebuild is found by that id, whatever its counts changed to.
    if (el.dataset && el.dataset.navId) return '[data-nav-id="' + CSS.escape(el.dataset.navId) + '"]';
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

  /* The shell carries one sr-only h1 for no-JS/SEO first paint. The first
     successful render only: if that view brings its own h1, the shell one
     goes (one exposed h1 per view); a view without one keeps it. Rechecked
     on every render while it survives — a cold load can land on a no-h1
     view first, and later h1-bearing pages must not end up with two. */
  function render() {
    const { view, params } = current;
    const focused = focusKey(viewRoot);
    document.body.classList.remove("splashing");
    viewRoot.innerHTML = String(view.render(params));
    const shellTitle = document.getElementById("shellTitle");
    if (shellTitle && viewRoot.querySelector("h1")) shellTitle.remove();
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
      (title && title !== "VOLISH" ? title + " · VOLISH" : "VOLISH — vocabulary with spaced recall");
    if (view.mount) view.mount(viewRoot, params);
    restoreFocus(focused, viewRoot);
    VS.installNudgeSync();
  }

  /* Redraw the settings page in place: same scroll position (clamped to
     the new height), same focus. Settings is a page now, so a redraw is
     a plain re-render of the current view — the page scrolls with the
     window, not inside a sheet. */
  function redrawSettings() {
    const top = window.scrollY;
    const focused = focusKey(viewRoot);
    render();
    const maxTop = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    window.scrollTo({ top: Math.min(top, maxTop) });
    restoreFocus(focused, viewRoot);
  }

  /* The card studio's door, eager so the word card can offer it before
     the studio script has ever loaded; the studio file replaces this
     with its own identical handler once loaded. */
  VS.openWordImage = (id) => {
    const from = location.hash;
    loadLazyView("image").then(() => {
      if (location.hash === from) location.hash = "#/image?id=" + encodeURIComponent(id);
    }).catch(() => {});
  };

  /* Back, the way a page with no sheet to close goes back: when the
     learner arrived in-app (navStack holds an earlier place beside the
     current one), the browser's Back returns there; a cold deep link
     has only its own entry, so Back falls back instead of leaving. */
  VS.backOr = (fallback) => {
    if (navStack.length > 1) history.back();
    else location.hash = fallback || "#/";
  };

  VS.app = {
    render,
    applySettings,
    params: () => current.params,
    current: () => current && current.name,
    bar: () => renderBar(),                  // the bar alone (the wallet count after a word is kept)
    redrawSettings,                           // the settings page, redrawn in place by shell-settings.js status changes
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
    whatsapp: "https://wa.me/201143044699?text=" + encodeURIComponent("Hi! About VOLISH: "),
    email: "mailto:nagdista@gmail.com?subject=" + encodeURIComponent("VOLISH feedback") + "&body=" + encodeURIComponent("Hi!\n\n"),
    buttons: (cls) => html`
      <a class="btn ${cls || ""}" href="${VS.feedback.whatsapp}" target="_blank" rel="noopener">${icon("chat", "icon-sm")}<span>WhatsApp</span></a>
      <a class="btn ${cls || ""}" href="${VS.feedback.email}">${icon("mail", "icon-sm")}<span>Email</span></a>`,
  };

  /* ── Navigation ──────────────────────────────────────────────────
     One list (core/nav.js VS.NAV) drawn the same way everywhere: the
     labelled sidebar from 600px (Add-words outline button, Home, the
     Study / Your words / Explore groups, then Share / Backup & move /
     Settings pinned at the foot with Community and About under them)
     and the phone's bottom tabs (Home, Library, Practice, Wallet,
     More). More is a real link to the #/more page, never a panel.
     Activities hide the bars so nothing distracts. Tab and rail hrefs
     are last-context doors (VS.navHref). */
  const lastHref = (view, fallback) => {
    try { return (VS.sessions && VS.sessions.lastUrl(view)) || fallback; } catch (e) { return fallback; }
  };
  const ACTIVITIES = ["cards", "quiz", "spell", "match", "recall", "speak", "write", "quick"];
  // Screens with no bottom-tab stop of their own: the More tab carries
  // aria-current for them, so the learner is never on a page the bar
  // does not name.
  const MORE_ON = ["more", "articles", "article", "votube", "votubeChannels", "votubeChannel",
    "votubeWatch", "progress", "share", "shared", "backup", "data", "transfer", "settings", "pairs", "import",
    "paths", "path", "today"];

  /* A count pill: the exact number, capped only where the rail always
     capped it (Library, Wallet). Yellow keeps one meaning — due-and-
     recall — so only the Recall pill wears --mark. */
  function navPill(item, count) {
    if (!count) return "";
    const shown = (item.count === "library" || item.count === "wallet") && count > 99 ? "99+" : count;
    return html`<span class="count${item.count === "due" ? " is-due" : ""}" aria-hidden="true">${shown}</span>`;
  }

  function railLinkMarkup(item, ownCurrent) {
    const on = ownCurrent && VS.navOn(item);
    const inner = html`<span class="rail-ico" aria-hidden="true">${icon(item.icon)}</span><span class="rail-label">${item.label}</span>${navPill(item, VS.navCount(item))}`;
    return html`<a class="rail-link" data-nav-id="${item.id}" href="${VS.navHref(item)}" ${on ? VS.raw('aria-current="page"') : ""} aria-label="${VS.navAriaLabel(item)}">${inner}</a>`;
  }

  function railGroupMarkup(title, items, ownCurrent) {
    const gid = "rail-g-" + title.toLowerCase().replace(/\s+/g, "-");
    return html`<div class="rail-group" role="group" aria-labelledby="${gid}"><p class="rail-group-title" id="${gid}">${title}</p>${items.map((i) => railLinkMarkup(i, ownCurrent))}</div>`;
  }

  /* The sidebar: the Add-words outline button and Home, then the three
     learning groups in a scroll area; the pinned foot (Share, Backup
     & move, Settings, then the two external text links) never scrolls
     away. */
  function railMarkup(ownCurrent) {
    const add = VS.navItem("add");
    const addOn = ownCurrent && VS.navOn(add);
    const byGroup = (g) => VS.NAV.filter((n) => n.group === g);
    const ext = byGroup("external").map((item) =>
      html`<a class="rail-ext-link" data-nav-id="${item.id}" href="${VS.navHref(item)}" target="_blank" rel="noopener">${icon(item.icon, "icon-sm")}<span>${item.label}</span><span class="sr-only"> (opens in a new tab)</span></a>`);
    return html`
      <div class="rail-scroll">
        <a class="rail-add" data-nav-id="add" href="${VS.navHref(add)}" ${addOn ? VS.raw('aria-current="page"') : ""} aria-label="${VS.navAriaLabel(add)}"><span class="rail-ico" aria-hidden="true">${icon(add.icon)}</span><span class="rail-label">${add.label}</span></a>
        <div class="rail-group">${railLinkMarkup(VS.navItem("home"), ownCurrent)}</div>
        ${railGroupMarkup("Study", byGroup("Study"), ownCurrent)}
        ${railGroupMarkup("Your words", byGroup("Your words"), ownCurrent)}
        ${railGroupMarkup("Explore", byGroup("Explore"), ownCurrent)}
      </div>
      <div class="rail-foot">
        ${byGroup("pinned").map((i) => railLinkMarkup(i, ownCurrent))}
        <div class="rail-ext">${ext}</div>
      </div>`;
  }

  function tabMarkup(ownCurrent) {
    // Five stops on a phone, in this order: Home, Library, Practice,
    // Wallet, More. More is a real link to the #/more page.
    const on = ownCurrent && MORE_ON.includes(current.name);
    return html`${["home", "library", "practice", "wallet"].map((id) => {
        const item = VS.navItem(id);
        const isOn = ownCurrent && VS.navOn(item);
        const inner = html`<span class="tab-ico" aria-hidden="true">${icon(item.icon)}${navPill(item, VS.navCount(item))}</span><span class="tab-label">${item.label}</span>`;
        return html`<a class="tab-link" data-nav-id="${item.id}" href="${VS.navHref(item)}" ${isOn ? VS.raw('aria-current="page"') : ""} aria-label="${VS.navAriaLabel(item)}">${inner}</a>`;
      })}
      <a class="tab-link" data-nav-id="more" href="#/more" ${on ? VS.raw('aria-current="page"') : ""} aria-label="More">
        <span class="tab-ico" aria-hidden="true">${icon("grid")}</span><span class="tab-label">More</span>
      </a>`;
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
  let lastTabId = null, lastTabSig = null, lastRailSig = null, lastKept = null;
  /* Band state: phones (<600) keep the bottom tabs; tablets (600–1023) get
     the icon rail; from 1024 the rail carries its labels and the search
     field joins the bar. Ownership follows the width live. */
  const mqDesktop = window.matchMedia("(min-width: 600px)");
  const mqWide = window.matchMedia("(min-width: 1024px)");
  const navBand = () => (mqWide.matches ? "wide" : mqDesktop.matches ? "desktop" : "narrow");

  function renderBar() {
    const due = VS.store.totals().due;
    const kept = VS.store.wallet().length;
    appBadge(due);
    // An activity hides the bars so nothing distracts — but only while there is
    // something to do. Its empty state and its results show them again, so no
    // screen is a dead end ("Nothing to recall right now" had no way home).
    const resting = viewRoot.querySelector(".activity > .empty, .activity > .summary");
    document.body.dataset.mode = current.name === "start" ? "start"
      : current.name === "article" || current.name === "votubeWatch" ? "read"
      : ACTIVITIES.includes(current.name) && !resting ? "activity" : "browse";
    const tabBar = VS.$("#tabBar"), railNav = VS.$("#railNav");
    // Current-place ownership: phone tabs (<600, browse only) · rail
    // (≥600, every mode except start). Only the owner renders
    // aria-current; the hidden copy renders without it.
    const modeNow = document.body.dataset.mode;
    const railBand = mqDesktop.matches;
    const tabOwn = !railBand && modeNow === "browse";
    const railOwn = railBand && modeNow !== "start";
    // Focus survival: a rebuild replaces the focused link itself, so focus
    // would fall to <body> and a keyboard user loses their place in the nav.
    const tabFocusKey = tabBar ? focusKey(tabBar) : null;
    const railFocusKey = railNav ? focusKey(railNav) : null;
    const words = VS.store.totals().words;
    const navSig = [current.name, current.params.scope || "", due, kept, words, modeNow,
      (window.VS_ARTICLES || []).length, VS.navCount("learn"),
      lastHref("library", ""), lastHref("wallet", ""), lastHref("progress", "")].join("|");
    if (tabBar) {
      if (navSig !== lastTabSig) {
        tabBar.innerHTML = String(tabMarkup(tabOwn));
        const active = tabBar.querySelector('[aria-current="page"]');
        const activeId = active ? active.dataset.navId : null;
        if (activeId && activeId !== lastTabId) active.classList.add("is-arriving");
        lastTabId = activeId;
        if (lastKept !== null && kept !== lastKept) {
          const badge = tabBar.querySelector('.tab-link[data-nav-id="wallet"] .count');
          if (badge) badge.classList.add("is-fresh");
        }
        lastTabSig = navSig;
      }
      restoreFocus(tabFocusKey, tabBar);
      lastKept = kept;
    }
    if (railNav) {
      // The rail's own signature: route, badges and last-context doors.
      const t = VS.store.totals();
      const railSig = [current.name, current.params.scope || "", due, kept, t.words,
        (window.VS_ARTICLES || []).length, VS.navCount("learn"),
        lastHref("library", ""), lastHref("wallet", ""), lastHref("progress", ""),
        lastHref("articles", ""), lastHref("votube", ""),
        navBand(), modeNow].join("|");
      if (railSig !== lastRailSig) {
        railNav.innerHTML = String(railMarkup(railOwn));
        lastRailSig = railSig;
      }
      restoreFocus(railFocusKey, railNav);
    }
    // The country control beside the wordmark, from 600px: a phone bar
    // keeps the brand and the avatar only (the avatar opens the same
    // sheet). It shows the learner's own Arabic the way setup asked for
    // it, and opens the profile sheet like the profile chip, so changing
    // country is always one tap away where it stands.
    const countryBtn = VS.$("#barCountry");
    if (countryBtn) {
      const d = VS.myDialect();
      countryBtn.hidden = !d;
      if (d) {
        const info = VS.countryInfo ? VS.countryInfo(d[0]) : null;
        // English name only, never the Arabic label (d[2]): the control sits
        // in the bar, outside the two Arabic homes, so its fallback is the
        // country code — the same construction as start.js countryOf.
        const name = info ? info.name : d[0].toUpperCase();
        const dialect = info ? info.dialect : d[1].replace(/\s*\(.*$/, "");
        if (countryBtn.dataset.value !== d[0]) {
          countryBtn.dataset.value = d[0];
          const iso = info ? info.iso : d[0].slice(0, 2).toUpperCase();
          // Flag at its native ratio beside the full name; the ISO rides
          // only in the narrow-bar collapse (CSS). Flag and ISO are
          // aria-hidden, so the full name carries the spoken label and
          // voice control finds it. Without flagChip the name still
          // reads cleanly on its own.
          countryBtn.innerHTML = String(html`${VS.flagChip ? VS.raw(VS.flagChip(d[0], "bar-country-flag")) : ""}<span class="bar-country-iso" aria-hidden="true">${iso}</span><span class="bar-country-name" ${VS.isArabicTyping(name) ? VS.raw('lang="ar" dir="rtl"') : ""}>${name}</span>${icon("chevron-down")}`);
          const label = d[0] === "msa" ? `Arabic: ${iso} ${name} — ${dialect}` : `Country: ${iso} ${name} — ${dialect}`;
          countryBtn.setAttribute("aria-label", `${label}. Change`);
          countryBtn.title = `${label} · Change`;
        }
      }
    }
    // The streak is a quiet reward in the bar, never a debt: it appears
    // once there is a streak to show.
    const streakBtn = VS.$("#barStreak");
    if (streakBtn) {
      const streak = VS.store.totals().streak || 0;
      streakBtn.hidden = !streak;
      if (streak) {
        fill("barStreakIco", icon("flame", "icon-sm"));
        fill("barStreakText", html`${VS.plural(streak, "day")} streak`);
        streakBtn.setAttribute("aria-label", `${streak}-day streak — open your progress`);
      }
    }
    // The avatar carries the learner's level, not a name they never gave:
    // a real fact in the same circle, and the door to the profile sheet.
    const avatar = VS.$("#barAvatar");
    if (avatar) {
      const lv = VS.myLevel();
      avatar.textContent = lv || "A";
      avatar.setAttribute("aria-label", lv ? `Your profile — level ${lv}` : "Your profile");
    }
    // Desktop search mirrors the Library's query, but never edits a field
    // the learner is currently typing in.
    const barSearch = VS.$("#barSearch");
    if (barSearch && document.activeElement !== barSearch) {
      const q = current.name === "library" ? (new URLSearchParams(current.params.query || "").get("q") || "") : "";
      if (barSearch.value !== q) barSearch.value = q;
    }
  }

  /* ── Band crossings ──────────────────────────────────────────────
     Resizing across 600 swaps the bottom tabs for the rail: invalidate
     every signature, re-render, and if focus sat in the nav that is about
     to hide, move it to #view in the same operation (never strand a
     keyboard user in a display:none subtree). */
  /* Where focus last sat in a nav (focusin tracker): Chromium drops focus
     to <body> the moment a resize hides the focused subtree — potentially
     before this handler runs — so the live activeElement alone cannot be
     trusted to say whether focus was in the nav that is about to hide. */
  let lastNavFocus = null;
  document.addEventListener("focusin", (e) => {
    const box = e.target && e.target.closest && e.target.closest("#railNav, #tabBar");
    lastNavFocus = box ? box.id : null;
  });
  function onBandChange() {
    if (!current) return;
    // More is a phone page: widening past 600px sends it home (the
    // sidebar holds its places there), in the same operation.
    if (current.name === "more" && mqDesktop.matches) {
      VS.replaceAddress("#/");
      go();
      return;
    }
    const ae = document.activeElement;
    const hides = (boxId) => !!boxId && (
      (mqDesktop.matches && boxId === "tabBar") ||
      (!mqDesktop.matches && boxId === "railNav"));
    const liveBox = ae && ae.closest && ae.closest("#railNav, #tabBar");
    const focusHides = hides(liveBox && liveBox.id) || hides(lastNavFocus);
    lastTabSig = lastRailSig = null;
    renderBar();
    if (focusHides && (!ae || ae === document.body || hides(liveBox && liveBox.id))) {
      viewRoot.focus({ preventScroll: true });
    }
  }
  [mqDesktop, mqWide].forEach((mq) => {
    if (mq.addEventListener) mq.addEventListener("change", onBandChange);
  });

  /* ── Settings ─────────────────────────────────────────────────── */
  /* Night (V6): Light, Night, or Auto — Auto follows the device and
     changes with it (sunset on a phone set to automatic). The splash covers
     first paint while the state loads (see management/decisions.md D-009). */
  const darkQuery = window.matchMedia ? matchMedia("(prefers-color-scheme: dark)") : null;
  const nightNow = (theme) => theme === "night" || (theme === "auto" && !!(darkQuery && darkQuery.matches));
  function applyTheme() {
    const night = nightNow(VS.store.settings().theme || "light");
    document.documentElement.dataset.theme = night ? "night" : "light";
    const chrome = night ? "#0a0c11" : "#f3f5f9";
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => { m.content = chrome; });
  }
  if (darkQuery && darkQuery.addEventListener) darkQuery.addEventListener("change", applyTheme);

  function applySettings() {
    const st = VS.store.settings();
    /* Mirror for the pre-paint script in <head> (and the static pages):
       the setting lives in IndexedDB, too late for the first paint. */
    if (VS.db && VS.db.mirrorTheme) VS.db.mirrorTheme(st.theme || "light", st.accent || "blue");
    document.documentElement.style.setProperty("--text-scale", st.textScale);
    document.documentElement.dataset.accent = st.accent || "blue";
    applyTheme();
  }


  /* ── Global actions (available on every screen) ─────────────────
     VS.actions is one registry: components loaded earlier (the word
     browser, the print view) add their actions to it too. */
  const GLOBAL = (VS.actions = VS.actions || {});
  Object.assign(GLOBAL, {
    speak(el) { VS.speech.say(el.dataset.say, el); },
    "word-image"(el) { VS.openWordImage(el.dataset.id); },
    "share-app"() { VS.openAppShare(); },
    async reload() { await VS.store.flush(); location.reload(); },
    // Shim kept under its old name: every caller that opened the sheet
    // now navigates to the settings page. Its cold fallback is More on
    // a phone (settings lives there) and Home on a wide screen.
    "open-settings"() {
      if (location.hash !== "#/settings") location.hash = "#/settings";
    },
    "close-settings"() { VS.backOr(mqDesktop.matches ? "#/" : "#/more"); },
    setting(el) {
      const raw = el.dataset.value;
      const value = raw === "true" ? true : raw === "false" ? false : isNaN(raw) ? raw : Number(raw);
      VS.store.setSetting(el.dataset.name, value);
      if (el.dataset.name === "theme") VS.store.setSetting("themeChosen", true);    // their choice: never reset to light
      if (el.dataset.name === "recorded") VS.store.setSetting("recordedChosen", true);   // keep an explicit On or Off
      applySettings();
      // No speaking-speed preview line any more: on the settings page it
      // fired on every tap (the sheet's one-shot demo became a loop).
      redrawSettings();
    },
    "reset-progress": async () => {
      const yes = await VS.confirm({
        title: "Reset progress?",
        body: "Your words and settings stay. The recall schedule, streak and scores will be cleared. This cannot be undone.",
        confirmLabel: "Reset progress",
      });
      if (!yes) return;
      VS.store.resetProgress();
      VS.toast("Progress reset. Your words are safe.");
      redrawSettings();   // in place: keeps scroll + the Reset button's focus twin
    },
  });

  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-action]");
    if (!el) return;
    const name = el.dataset.action;
    const viewActions = current && current.view.actions;   // null until the first screen (still loading)
    const handler = (viewActions && viewActions[name]) || GLOBAL[name];
    if (!handler) return;
    // A speak button inside a link or a row button must not also follow/open it.
    if (name === "speak") e.preventDefault();
    handler.call(viewActions && viewActions[name] ? viewActions : GLOBAL, el, e);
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

  // …and silently while typing (debounced): a refresh or a closed tab
  // right after writing must not lose the note. The change handler above
  // still commits on blur and says so; pagehide flushes what the debounce
  // has not reached yet. Either way the word must still exist.
  // Residual window, honestly: a note typed <500ms before an immediate
  // tab close/reload can still be lost, because IndexedDB writes cannot
  // complete during unload (the same accepted caveat as core/store.js's
  // pagehide flush) — the visibilitychange flush below covers the common
  // background/app-switch case while the page is still alive, landing the
  // write well before any close that follows it.
  const notePending = {};
  function flushNote(id) {
    const pending = notePending[id];
    if (!pending) return;
    clearTimeout(pending.timer);
    delete notePending[id];
    if (VS.byId && VS.byId[id]) VS.store.setNote(id, pending.value);
  }
  document.addEventListener("input", (e) => {
    const t = e.target;
    const id = t && t.dataset && t.dataset.note;
    if (!id) return;
    const pending = notePending[id] || (notePending[id] = { value: "", timer: null });
    pending.value = t.value;
    clearTimeout(pending.timer);
    pending.timer = setTimeout(() => flushNote(id), 500);
  });
  window.addEventListener("pagehide", () => {
    Object.keys(notePending).forEach(flushNote);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") Object.keys(notePending).forEach(flushNote);
  });

  document.addEventListener("keydown", (e) => {
    // An open dialog owns the keyboard while it is up.
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (tag === "BUTTON" && (e.key === "Enter" || e.key === " ")) return;   // let the focused button act
    if (current && current.view.keys) current.view.keys(e);
  });

  /* ── Shared to the app ──────────────────────────────────────────
     Share → VOLISH on a phone (manifest share_target), or the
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
        VS.toast(kept.existed ? `“${text}” is already saved in your wallet.` : `“${text}” saved to your wallet.`);
        VS.replaceAddress(VS.cleanPath() + "#/wallet?folder=" + encodeURIComponent(folder));
        return;
      }
      if (kept.inLibrary) {
        VS.toast(`“${text}” is already in your words.`);
        VS.replaceAddress(VS.cleanPath() + "#/");
        return;
      }
    }
    VS.capture = { text, context, source: source.slice(0, 80) };
    VS.replaceAddress(VS.cleanPath() + "#/add?from=share");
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
  const brandMarkup = html`${VS.brandMark}<span class="brand-text"><span class="brand-name">VOLISH</span></span>`;
  ["brandLink", "railBrand"].forEach((id) => {
    const el = VS.$("#" + id);
    if (!el) return;
    if (el.tagName === "A") { el.innerHTML = String(brandMarkup); el.href = VS.homeHref; }
    else el.innerHTML = String(html`<a class="brand rail-brand-link" href="${VS.homeHref}" aria-label="VOLISH — home">${brandMarkup}</a>`);
  });
  const brandLink = VS.$("#brandLink");
  if (brandLink) brandLink.setAttribute("aria-label", "VOLISH — home");
  fill("barSearchIco", icon("search", "icon-sm"));
  // The bar's search is the desktop door into the Library: Enter (or the
  // slash key from anywhere) lands on that filtered list, never on a new
  // screen of its own. The Library's own field serves tablet and phone.
  const barSearchForm = VS.$("#barSearchForm");
  if (barSearchForm) barSearchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const input = VS.$("#barSearch");
    const q = input ? input.value.trim() : "";
    const hash = "#/library" + (q ? "?q=" + encodeURIComponent(q) : "");
    if (location.hash === hash) VS.app.render();
    else location.hash = hash;
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
    const box = VS.$("#barSearch");
    if (!box || box.offsetParent === null) return;   // phone/tablet: the page's own field
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
    e.preventDefault();
    box.focus();
    box.select();
  });
  // A database that refuses a write says so once, not on every answer:
  // the words still live in this session, and a backup keeps them for good.
  // State machine: persist error -> sticky "persist" card. A successful
  // flush (VS.store.onPersisted) dismisses it as "recovered" and clears any
  // cooldown. A manual Dismiss ("dismissed") sets a 10-minute memory-only
  // cooldown during which errors stay silent. Following the Backup & move
  // link dismisses as "action": navigation is not recovery, sets no cooldown.
  // The 60s throttle is the floor in every case.
  let persistToastAt = 0;
  let persistCooldownUntil = 0;
  let persistDismiss = null;
  VS.store.onPersisted(() => {
    persistCooldownUntil = 0;
    if (persistDismiss) { const dismiss = persistDismiss; persistDismiss = null; dismiss("recovered"); }
  });
  VS.store.onPersistError(() => {
    const now = Date.now();
    if (now < persistCooldownUntil) return;
    if (now - persistToastAt < 60000) return;
    if (persistDismiss) return;
    persistToastAt = now;
    const dismiss = VS.notify({
      kind: "error", sticky: true, id: "persist",
      title: "Words not saved",
      body: "Your words are here now. Close the app and they are gone.",
      action: { label: "Open Backup & move", href: "#/backup" },
      onDismiss: (reason) => {
        if (persistDismiss === dismiss) persistDismiss = null;
        if (reason === "dismissed") persistCooldownUntil = Date.now() + 10 * 60 * 1000;
        if (reason === "recovered") persistCooldownUntil = 0;
      },
    });
    persistDismiss = dismiss;
  });
  /* The learner's state loads from IndexedDB (core/store.js): the first
     screen, the settings look, offline fills and a shared-to-the-app
     word all wait for VS.store.ready. A hash change during the load is
     not lost — go() re-reads the address when it runs. */
  /* Boot (page.html): the inline VS_BOOT controller owns the splash film,
     the honest stage line and its release; app.js reports only real stages
     and renders the first screen. The overlay is opaque and the app under
     it is inert until release, so the reveal always uncovers a laid-out
     screen — never a blank frame. The splash never fakes progress: it
     holds while the store loads, and its hard deadline hands over to the
     app's own loading state (#appLoading in page.html) instead of trapping
     the learner on the splash. */
  const boot = window.VS_BOOT;
  const bootStage = (name) => { if (boot) boot.stage(name); };
  const bootRelease = () => (boot ? boot.release() : Promise.resolve("released"));

  VS.store.ready.then(async () => {
    bootStage("words");
    applySettings();
    if (VS.sessions) await VS.sessions.load();   // awaited before the first go(), splash or not (decision 2)
    bootStage("plan");
    if (VS.celebrate) VS.celebrate.boot();   // celebration flags: seed silently for existing learners
    VS.store.onChange(() => current && renderBar());
    VS.autofill.resume();                          // words added offline get filled now
    VS.autofill.review();                          // words saved before the spelling check: typos get flagged
    VS.autofill.migrateChecked();                  // words filled before their meaning was checked by hand get it now
    // Ask the browser to keep this site's data for good (Safari otherwise may clear
    // a site that hasn't been opened for a week). Installed apps are usually granted it.
    if (navigator.storage && navigator.storage.persist) navigator.storage.persisted().then((on) => on || navigator.storage.persist()).catch(() => {});
    /* A share-target landing ("#/…?share-text=…" leaves the hash bare)
       is explicit, not a cold launch: snapshot it before readShare()
       consumes the query, and never let the cold restore override it. */
    const hadShare = ["share-text", "share-title", "share-url"].some((k) => new URLSearchParams(location.search).has(k));
    readShare();
    /* Cold launch on a bare address: reopen where the learner left off —
       a browsable place, or an activity that still has its snapshot.
       Explicit hashes and share targets (readShare above) always win. */
    try {
      const bare = location.hash === "" || location.hash === "#";
      if (bare && !hadShare && !firstRun() && VS.sessions) {
        const cand = VS.sessions.lastRouteHash();
        if (cand) {
          const p = parse(cand);
          let take = ["library", "wallet", "articles", "article", "votube", "progress"].includes(p.view) ||
            (p.view === "pairs" && p.mode === "list");
          if (!take) {
            const sig = VS.sessions.sigActivity(p.view, p);
            take = !!(sig && VS.sessions.hasActivity(sig));
          }
          if (take) VS.replaceAddress(cand);
        }
      }
    } catch (e) { /* a failed restore just lands on the library, as before */ }
    /* Storage notices persist until dismissed (a 2-second toast is too
       easy to miss when the warning is "words won't be saved"). Memory
       mode wins over the separate-copy notice; at most one bar shows. */
    const memoryMode = VS.store.storageMode() === "memory";
    const host = location.hostname || "";
    const nonCanonical = !memoryMode && host !== "volish.nagdista.com" &&
      (location.protocol === "file:" || host === "localhost" || host === "127.0.0.1" || host.endsWith(".github.io"));
    const barHiddenAt = VS.store.storageBarHiddenAt ? VS.store.storageBarHiddenAt() : "";
    const barHiddenMs = barHiddenAt ? new Date(barHiddenAt + "T00:00:00").getTime() : 0;
    const barSnoozed = !!barHiddenMs && !isNaN(barHiddenMs) && (Date.now() - barHiddenMs) < 7 * 864e5;
    if ((memoryMode || nonCanonical) && !barSnoozed) {
      const bar = document.createElement("div");
      bar.className = "update-bar storage-bar";
      bar.setAttribute("role", "status");
      bar.innerHTML = String(memoryMode
        ? html`<span>This browser couldn't open its database, so words won't be saved after you close this tab. Use Backup & move to keep a copy.</span>`
        : html`<span>This copy keeps its own separate library. Open <a href="https://volish.nagdista.com">https://volish.nagdista.com</a> for your main library.</span>`);
      const dismiss = document.createElement("button");
      dismiss.type = "button";
      dismiss.className = "btn btn-primary";
      dismiss.textContent = "Dismiss";
      dismiss.addEventListener("click", () => { if (VS.store.hideStorageBar) VS.store.hideStorageBar(); bar.remove(); });
      bar.appendChild(dismiss);
      document.body.appendChild(bar);
    }
    /* The first screen renders while the splash is still up: the reveal
       uncovers a laid-out screen, never a blank frame. The listener goes on
       before go() so a hash change during boot still wins — go() re-reads
       the address when it runs. body.splashing is still on here, so this
       first go() skips View Transitions and takes the plain render path. */
    window.addEventListener("hashchange", go);
    go();
    /* Only after the reveal, with the first screen in place, load the
       optional heavy data: the 113 KB frequency list, then the 403 KB
       Articles list. Neither blocks the screen the learner is on, and
       neither competes with the exit film on a low-end phone. */
    bootRelease().then(() => {
      setTimeout(() => VS.frequency.load().then(() => {
        const busy = document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
        if (current && current.name === "library" && VS.frequency.ready && !busy) render();
      }), 0);
      setTimeout(() => { if (VS.loadArticles) VS.loadArticles(); }, 0);
    });
  }).catch((bootErr) => {
    if (window.console) console.error("VOLISH boot failed:", bootErr);
    /* A boot that throws must not strand the learner on the splash: the
       same system state as everywhere else, with a plain reload (no store
       flush — the store is exactly what just failed). The error renders
       under the overlay, then the overlay fades out. */
    document.body.classList.remove("splashing");
    viewRoot.innerHTML = String(html`<div class="page view-enter"><div class="empty system-state">
      <h1>Couldn't load your words</h1>
      <p>Something went wrong opening your library on this device. Your saved words were not changed.</p>
      <div class="empty-actions"><button class="btn btn-primary" type="button" id="bootRetry">Reload VOLISH</button></div>
    </div></div>`);
    if (boot) boot.fail();
    else {
      const overlay = document.getElementById("bootSplash");
      if (overlay) overlay.hidden = true;
    }
    const retry = VS.$("#bootRetry");
    if (retry) retry.addEventListener("click", () => location.reload());
  });
  // The first run is a screen, not a modal: go() sends a visitor with no
  // profile, words or wallet to #/start, where the first five are prepared.
})();
