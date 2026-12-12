/* views/articles.js — Articles, and one article at a time.
   ------------------------------------------------------------------
   Real articles, not graded readers. The app does not write them: it
   collects them from The Conversation (CC BY-ND 4.0) at build time, with
   the author, the publication and a link back. The words are kept exactly
   as published; only photographs are left out, because their licences are
   separate.

   Two screens share one file:

     #/articles?cat=science   every article, filtered by topic
     #/articles/<id>          the reader: tap any word for its meaning,
                              keep it in the wallet, and one tap adds it
                              to the words you study

   Reading progress is one small fact per article (store.articleMarkRead):
   the list can say "Read" without turning reading into a lesson. A bookmark
   is a second, separate fact (store.articleToggleSave): "Saved" is a shelf
   the learner built themselves, not a topic the site decided for them.

   The index is a printed contents page, not a dashboard: folios, rules and
   type. The reader is one sheet of paper with its tools pinned above it.
   ------------------------------------------------------------------ */
(function () {
  "use strict";
  const { html, icon } = VS;

  const ORDER = ["world", "politics", "business", "technology", "health", "environment", "education", "arts", "ethics"];
  let topic = "all";
  let onScroll = null;
  let mountedTimer = null;
  let onPrint = null, onAfterPrint = null;
  let chipScroll = null;
  let chipRO = null;
  /* The index is a place, not a fresh page every time. Remember where the
     learner was when they opened an article, so Back puts them there. */
  let listScroll = 0, restoreScroll = 0;
  let returningFromArticle = false;
  /* Browse state (decision 9): scroll places per shelf / per article.
     dy is minus the anchor's viewport top at save, because scrollRestore
     adds dy to the anchor's document top. */
  let listBrowseScroll = null, listRestoreBusy = false, listPendingRestore = false;
  let readerId = "", readerPendingRestore = false, readerRestoreBusy = false;
  /* The lead is an invitation, not a live ranking. Pin it for the visit so
     finishing it does not reshuffle the list under the learner's thumb. */
  let leadId = null;
  let prefScroll = null;
  let prevHash = location.hash;

  window.addEventListener("hashchange", () => {
    const wasArticle = /^#\/articles\//.test(prevHash);
    const isList = /^#\/articles(?:$|\?)/.test(location.hash);
    if (wasArticle && isList) returningFromArticle = true;
    prevHash = location.hash;
  });

  const all = () => (Array.isArray(window.VS_ARTICLES) ? window.VS_ARTICLES : []);
  const info = () => window.VS_ARTICLES_META || {};
  const find = (id) => all().find((a) => String(a.id) === String(id)) || null;

  /* The article list (403 KB) loads after the first screen, like the
     frequency list — it is no longer an eager <script>. It stays in the
     offline precache, so a returning learner gets it from the cache. */
  let dataPromise = null;
  let dataFailed = false;
  let deferredRender = null;
  const articlesReady = () => Array.isArray(window.VS_ARTICLES);
  function ensureData() {
    if (articlesReady()) return Promise.resolve(true);
    if (dataFailed) return Promise.resolve(false);
    if (!dataPromise) {
      dataPromise = VS.loadScript("assets/data/articles.js", "VS_ARTICLES")
        .then(() => { dataPromise = null; return true; })
        .catch(() => { dataPromise = null; dataFailed = true; return false; })
        .then((ok) => {
          // The sidebar's Articles pill reads the shelf size: redraw the
          // bars now it has landed, instead of at the next navigation.
          if (ok && VS.app && VS.app.bar) VS.app.bar();
          const here = VS.app && VS.app.current && VS.app.current();
          const onReading = here === "articles" || here === "article";
          const busy = (VS.app && VS.app.current && VS.app.current() === "word") || (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
          if (!busy && (onReading || (ok && here === "library"))) VS.app.render();
          else if (busy && (onReading || (ok && here === "library")) && !deferredRender) {
            deferredRender = () => {
              const nowHere = VS.app && VS.app.current && VS.app.current();
              const nowBusy = (VS.app && VS.app.current && VS.app.current() === "word") || (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
              if (!nowBusy && (nowHere === "articles" || nowHere === "article" || nowHere === "library")) {
                document.removeEventListener("focusout", deferredRender);
                deferredRender = null;
                VS.app.render();
              }
            };
            document.addEventListener("focusout", deferredRender);
          }
          return ok;
        });
    }
    return dataPromise;
  }
  VS.loadArticles = ensureData;
  VS.actions = VS.actions || {};
  VS.actions["article-retry"] = () => { dataFailed = false; VS.app.render(); };
  function dataLoading() {
    ensureData();
    return html`<div class="page articles-page view-enter"><p class="page" role="status">Loading articles…</p></div>`;
  }
  function dataFailedPage() {
    return html`<div class="page articles-page view-enter"><div class="empty articles-empty"><h2>Articles couldn't load</h2><p>Articles need one connection to download. Check yours and try again.</p><button class="btn btn-primary" type="button" data-action="article-retry">Try again</button></div></div>`;
  }

  /* Reading settings live in the same place as every other preference, so
     they follow the learner from one article to the next. The values are
     small and known: anything unexpected falls back to the default rather
     than letting an old save break the page. */
  const READ_DEFAULTS = { size: "md", face: "serif", lead: "normal", marks: true };
  const READ_SETTING = { size: "readingSize", face: "readingFace", lead: "readingLead", marks: "readingMarks" };

  function readPrefs() {
    const s = VS.store.settings();
    return {
      size: ["sm", "md", "lg", "xl"].includes(s.readingSize) ? s.readingSize : READ_DEFAULTS.size,
      face: s.readingFace === "serif" || s.readingFace === "sans" ? s.readingFace : READ_DEFAULTS.face,
      lead: ["snug", "normal", "airy"].includes(s.readingLead) ? s.readingLead : READ_DEFAULTS.lead,
      marks: s.readingMarks !== false,
    };
  }

  function readAttrs(p) {
    return `data-read-size="${p.size}" data-read-face="${p.face}" data-read-lead="${p.lead}" data-read-marks="${p.marks ? "on" : "off"}"`;
  }

  function syncReadPrefs(p) {
    const dialog = document.getElementById("readingPrefs");
    if (!dialog) return;
    dialog.querySelectorAll("[data-pref]").forEach((b) => {
      const on = b.dataset.pref === "marks" ? (p.marks ? b.dataset.value === "on" : b.dataset.value === "off")
        : p[b.dataset.pref] === b.dataset.value;
      b.setAttribute("aria-pressed", String(on));
    });
  }

  function prefGroup(title, pref, options, p) {
    return html`
      <div class="reading-pref">
        <p class="reading-pref-title" id="readPref-${pref}">${title}</p>
        <div class="seg" role="group" aria-labelledby="readPref-${pref}">
          ${options.map(([value, label]) => {
            const on = pref === "marks" ? (p.marks ? value === "on" : value === "off") : p[pref] === value;
            return html`<button type="button" data-action="reading-pref" data-pref="${pref}"
              data-value="${value}" aria-pressed="${on}">${label}</button>`;
          })}
        </div>
      </div>`;
  }

  function byline(a) {
    const people = String(a.author || "").split(";").map((s) => s.trim()).filter(Boolean);
    const names = people.map((p) => p.split(",")[0].trim()).filter(Boolean);
    /* The top byline is a signpost. A long affiliation belongs in the
       colophon, not in three lines between the deck and the article. */
    if (people.length < 3) {
      const line = names.length > 1
        ? names.slice(0, -1).join(", ") + " and " + names[names.length - 1]
        : (names[0] || a.author);
      return html`<div class="reading-byline">By ${line}</div>`;
    }
    const first = names[0];
    /* A paper with five authors would push the first paragraph below the
       fold. The short line names the first author; the rest are one tap
       away, and the full credit is repeated at the end. */
    return html`
      <div class="reading-byline">
        <details>
          <summary>By ${first} and ${people.length - 1} others</summary>
          <span>By ${a.author}</span>
        </details>
      </div>`;
  }

  function readingPrefs(p) {
    return html`
      <dialog class="sheet reading-prefs" id="readingPrefs" closedby="any" aria-labelledby="readingPrefsTitle">
        <div class="sheet-head">
          <h2 id="readingPrefsTitle">Reading settings</h2>
          <button class="icon-btn" type="button" data-action="reading-prefs-close" aria-label="Close reading settings">${icon("x")}</button>
        </div>
        <div class="sheet-body reading-prefs-body">
          <div class="reading-preview" aria-hidden="true">
            <p class="reading-preview-kicker">Your page</p>
            <p class="reading-preview-text">On a <span class="tap-word">quiet</span> morning, the whole street smelled of bread.</p>
          </div>
          ${prefGroup("Text size", "size", [["sm", "Small"], ["md", "Normal"], ["lg", "Large"], ["xl", "Huge"]], p)}
          ${prefGroup("Typeface", "face", [["sans", "Sans"], ["serif", "Serif"]], p)}
          ${prefGroup("Line spacing", "lead", [["snug", "Snug"], ["normal", "Normal"], ["airy", "Airy"]], p)}
          ${prefGroup("Word marks", "marks", [["on", "Show"], ["off", "Hide"]], p)}
          <p class="reading-pref-note">Word marks are the faint line under a word. Hide them for a cleaner page; every word still opens when tapped.</p>
          <button class="link-btn reading-pref-reset" type="button" data-action="reading-prefs-reset">Reset to default</button>
        </div>
        <div class="sheet-foot">
          <button class="btn btn-primary" type="button" data-action="reading-prefs-close">Done</button>
        </div>
      </dialog>`;
  }

  function day(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  }

  /** The first name only: a card is a signpost, not the article's byline. */
  const author = (a) => String(a.author || "").split(",")[0].trim();

  /** The folio is a figure, not a badge: stable for the build, so filtering
      never renumbers the room. */
  function folio(a) {
    const n = all().findIndex((x) => String(x.id) === String(a.id)) + 1;
    return String(n).padStart(2, "0");
  }

  /** How many words this learner kept from each article, wallet and library.
      The wallet keeps the headline whole; match on the title's opening
      words so a long byline or a curly quote cannot break the count. */
  function keptMap() {
    const sources = VS.store.wallet().map((e) => String(e.source || ""))
      .concat(VS.allWords().map((w) => String(w.source || "")))
      .filter(Boolean)
      .map((s) => s.toLowerCase().replace(/\s+/g, " "));
    const map = {};
    all().forEach((a) => {
      const head = String(a.title || "").toLowerCase().replace(/\s+/g, " ").slice(0, 48);
      map[a.id] = head ? sources.filter((s) => s.startsWith(head)).length : 0;
    });
    return map;
  }

  /** The saved shelf is the learner's own list: ids they kept, oldest first.
      An id from an older build that no longer ships is simply skipped, so a
      stale bookmark can never leave an empty card in the grid. */
  function savedList() {
    const saved = VS.store.articlesSaved();
    return all().filter((a) => saved[a.id]);
  }

  function saveButton(a, where) {
    const on = VS.store.articleIsSaved(a.id);
    const label = on ? "Remove from saved" : "Save for later";
    return html`
      <button class="article-save" type="button" data-action="article-save" data-id="${a.id}"
        aria-pressed="${on}" aria-label="${label}: ${a.title}" title="${label}"
        data-where="${where || "card"}">${icon("bookmark", "icon-sm")}<span class="article-save-text">${on ? "Saved" : "Save"}</span></button>`;
  }

  /** Update every control for one article without redrawing the page: the
      reader keeps their scroll place and their keyboard focus. */
  function reflectSave(id, on) {
    const a = find(id);
    const label = on ? "Remove from saved" : "Save for later";
    document.querySelectorAll('[data-action="article-save"]').forEach((b) => {
      if (String(b.dataset.id) !== String(id)) return;
      b.setAttribute("aria-pressed", String(on));
      b.setAttribute("aria-label", label + ": " + (a ? a.title : "article"));
      b.title = label;
      const text = b.querySelector(".article-save-text");
      if (text) text.textContent = on ? "Saved" : "Save";
    });
  }

  function topics() {
    const counts = {};
    all().forEach((a) => { counts[a.category] = (counts[a.category] || 0) + 1; });
    return ORDER.filter((key) => counts[key]).map((key) => {
      const one = all().find((a) => a.category === key);
      return { key, label: one.categoryName };
    });
  }

  /* Every door into the reader carries the shelf it was opened from
     (decision 11), so Back — and a refresh mid-article — keeps it. "All"
     stays bare, the listHref convention. */
  function articleHref(a) {
    return "#/articles/" + a.id + (topic === "all" ? "" : "?cat=" + encodeURIComponent(topic));
  }
  VS._browse = Object.assign(VS._browse || {}, { articleHref });

  const browseRecord = (sig) => {
    try { return sig && VS.sessions && VS.sessions.getBrowse ? VS.sessions.getBrowse(sig) : null; }
    catch (e) { return null; }
  };

  /* A card's article id, read from its own link (feature link included):
     the href is the one place the id already stands on the card element. */
  function articleIdOf(el) {
    const link = el && el.querySelector('a[href^="#/articles/"]');
    if (!link) return "";
    const m = String(link.getAttribute("href") || "").match(/^#\/articles\/([^?]+)/);
    if (!m) return "";
    try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
  }
  const listSig = () => {
    try { return VS.sessions && VS.sessions.sigBrowse ? VS.sessions.sigBrowse("articles", { cat: topic }) : null; }
    catch (e) { return null; }
  };
  function captureList() {
    if (!VS.sessions || !VS.sessions.scrollSave || listRestoreBusy) return;
    const sig = listSig();
    if (!sig) return;
    let anchor = null;
    if (window.scrollY > 0) {
      for (const el of VS.$$(".article-card, .article-feature")) {
        const r = el.getBoundingClientRect();
        if (!r || r.bottom <= 90 || r.top >= window.innerHeight) continue;
        const id = articleIdOf(el);
        if (!id) continue;
        anchor = { sel: "article", key: id, dy: -Math.round(r.top) };
        break;
      }
    }
    VS.sessions.scrollSave(sig, { y: window.scrollY, anchor, dy: anchor ? anchor.dy : 0 });
  }
  const listCapture = VS.sessions && VS.sessions.trailingCapture ? VS.sessions.trailingCapture(captureList, 200) : null;
  if (listCapture && VS.sessions.registerScrollCapture) VS.sessions.registerScrollCapture(listCapture.flush);
  function listThrottled() { if (listCapture) listCapture.call(); else captureList(); }
  function listFinder(anchor) {
    if (!anchor || anchor.sel !== "article" || anchor.key == null) return null;
    const key = String(anchor.key);
    return VS.$$(".article-card, .article-feature").find((el) => articleIdOf(el) === key) || null;
  }

  function meta(a) {
    return html`
      <p class="article-meta">
        <span class="article-byline">By ${author(a)}</span>
        <span class="article-meta-item">${day(a.published)}</span>
        <span class="article-meta-item">${a.minutes} min read</span>
        ${a.level ? VS.ui.levelBadge({ level: a.level }) : ""}
      </p>`;
  }

  /* An entry is a line in a contents page: folio, topic, headline, deck,
     then the facts. The title is the one link and its invisible overlay
     makes the whole entry open; Save sits above that overlay. */
  function card(a) {
    const read = VS.store.articleIsRead(a.id);
    return html`
      <article class="article-card">
        <span class="article-folio" aria-hidden="true">${folio(a)}</span>
        <div class="article-card-main">
          <p class="article-kicker">
            <span class="article-topic">${a.categoryName}</span>
            ${read ? html`<span class="article-read">${icon("check", "icon-sm")} Read</span>` : ""}
          </p>
          <h2 class="article-card-title">
            <a class="article-card-link" href="${articleHref(a)}">${a.title}</a>
          </h2>
          <p class="article-card-deck">${a.summary}</p>
          ${meta(a)}
          <footer class="article-card-foot">
            <span class="article-card-cue" aria-hidden="true">Read article ${icon("arrow-right", "icon-sm")}</span>
            ${saveButton(a)}
          </footer>
        </div>
      </article>`;
  }

  /* One lead story, set entirely in type: no picture, no margin diagram,
     no empty column. The single filled action is the way in; the bookmark
     stays a quiet, secondary control beside it. */
  function feature(a) {
    const read = VS.store.articleIsRead(a.id);
    return html`
      <article class="article-feature">
        <p class="article-feature-kicker">
          <span>Start here</span>
          ${read ? html`<span class="article-feature-state">Read</span>` : ""}
        </p>
        <div class="article-feature-body">
          <div class="article-feature-copy">
            <h2 class="article-feature-title">${a.title}</h2>
            <p class="article-feature-deck">${a.summary}</p>
          </div>
          <div class="article-feature-side">
            <span class="article-feature-folio" aria-hidden="true">${folio(a)}</span>
            <div class="article-feature-facts">
              ${meta(a)}
              <footer class="article-feature-foot">
                <a class="btn btn-primary article-feature-open" href="${articleHref(a)}" aria-label="Start reading: ${a.title}">
                  Start reading ${icon("arrow-right", "icon-sm")}
                </a>
                ${saveButton(a, "feature")}
              </footer>
            </div>
          </div>
        </div>
      </article>`;
  }

  function sourceLine() {
    const m = info();
    return html`
      <p class="articles-source">
        ${icon("read", "icon-sm")}
        <span>Real articles from <a href="${m.sourceUrl || "https://theconversation.com/us"}" target="_blank" rel="noopener">${m.source || "The Conversation"}</a>,
        republished under <a href="${m.licenseUrl || "https://creativecommons.org/licenses/by-nd/4.0/"}" target="_blank" rel="noopener">${m.license || "CC BY-ND 4.0"}</a>.
        The words are not changed.</span>
      </p>`;
  }

  function empty() {
    return html`
      <div class="empty articles-empty">
        <h2>Articles are empty</h2>
        <p>Articles arrive with the site build. If you are offline, the last copy still works once it has been downloaded.</p>
        <a class="btn" href="#/library">${icon("home", "icon-sm")} Back to Library</a>
      </div>`;
  }

  function savedEmpty() {
    return html`
      <div class="empty articles-empty articles-saved-empty">
        <span class="articles-saved-mark" aria-hidden="true">${icon("bookmark")}</span>
        <h2>No saved articles yet</h2>
        <p>Use Save on any article you want to come back to. It stays here, on this device — even offline.</p>
        <button class="btn btn-primary" type="button" data-action="article-topic" data-value="all">Browse all articles</button>
      </div>`;
  }

  /* One toggle, used by the index and by the reader: the two views have
     separate action maps, but a bookmark must behave identically in both. */
  function saveAction(el) {
    const a = find(el.dataset.id);
    if (!a) return;
    const on = VS.store.articleToggleSave(a.id);
    reflectSave(a.id, on);
    VS.toast(on ? "Saved to your shelf." : "Removed from saved.", {
      label: "Undo",
      run() {
        VS.store.articleToggleSave(a.id);
        reflectSave(a.id, !on);
        VS.app.render();
      },
    });
    // On the shelf an unsave is also a removal from the list on screen.
    if (topic === "saved" && !on) {
      VS.app.render();
      // The card that was just unsaved is gone; without a new stop, focus
      // falls to <body> and a keyboard user loses the shelf entirely.
      const chip = VS.$(".chip-saved");
      if (chip) chip.focus({ preventScroll: true });
    }
  }

  VS.views.articles = {
    title: () => "Articles",

    start(params) {
      const wanted = new URLSearchParams(params.query || "").get("cat") || "all";
      const nextTopic = wanted === "saved" || wanted === "all" || !articlesReady() || all().some((a) => a.category === wanted) ? wanted : "all";
      if (nextTopic !== topic) leadId = null;
      topic = nextTopic;
      listPendingRestore = !!browseRecord(listSig());
      restoreScroll = returningFromArticle ? listScroll : 0;
      returningFromArticle = false;
    },

    render() {
      if (!articlesReady()) return dataFailed ? dataFailedPage() : dataLoading();
      if (topic !== "saved" && topic !== "all" && !all().some((a) => a.category === topic)) { topic = "all"; leadId = null; }
      const list = all();
      if (!list.length) return html`<div class="page articles-page view-enter">${empty()}</div>`;

      const counts = topics();
      const saved = savedList();
      const filtered = topic === "saved" ? saved : topic === "all" ? list : list.filter((a) => a.category === topic);
      const label = topic === "saved" ? "" : (counts.find((c) => c.key === topic) || { label: "" }).label;
      // The newest unread piece is the one invitation: read something new,
      // not the same headline again. A chosen topic or the saved shelf
      // speaks for itself, so neither gets a lead story.
      let lead = null;
      if (topic === "all" && filtered.length) {
        if (!leadId || !filtered.some((a) => a.id === leadId)) {
          const pick = filtered.find((a) => !VS.store.articleIsRead(a.id)) || filtered[0];
          leadId = pick ? pick.id : null;
        }
        lead = filtered.find((a) => a.id === leadId) || null;
      } else {
        leadId = null;
      }
      const rest = lead ? filtered.filter((a) => a !== lead) : filtered;
      const count = filtered.length;
      const countLine = topic === "saved"
        ? `${count} saved ${count === 1 ? "article" : "articles"}`
        : `${count} ${count === 1 ? "article" : "articles"}${label ? " · " + label : ""}`;

      return html`
        <div class="page articles-page view-enter">
          <header class="articles-masthead">
            <h1>Articles</h1>
            <p class="articles-deck">Real articles, word for word. Read at your pace, and keep the words you meet.</p>
          </header>

          <div class="chip-row articles-chips" role="group" aria-label="Filter articles">
            <button class="chip" type="button" data-action="article-topic" data-value="all" aria-pressed="${topic === "all"}">All</button>
            <button class="chip chip-saved" type="button" data-action="article-topic" data-value="saved" aria-pressed="${topic === "saved"}">
              ${icon("bookmark", "icon-sm")} Saved
            </button>
            ${counts.map((c) => html`
              <button class="chip" type="button" data-action="article-topic" data-value="${c.key}" aria-pressed="${topic === c.key}">
                ${c.label}
              </button>`)}
          </div>

          ${lead ? feature(lead) : ""}

          ${rest.length || lead ? html`
            <div class="articles-bar">
              <p class="articles-count"><b>${countLine}</b></p>
            </div>` : ""}

          ${rest.length
            ? html`<div class="article-list">${rest.map((a) => card(a))}</div>`
            : topic === "saved" ? savedEmpty()
              : (lead ? "" : html`<p class="articles-none">No articles in this topic yet. Choose another one.</p>`)}

          ${sourceLine()}
        </div>`;
    },

    mount() {
      const chips = VS.$(".articles-chips");
      if (!chips) return;
      if (listBrowseScroll) { window.removeEventListener("scroll", listBrowseScroll); listBrowseScroll = null; }
      if (listCapture) listCapture.reset();
      listBrowseScroll = listThrottled;
      window.addEventListener("scroll", listBrowseScroll, { passive: true });
      // The strip inherits .chip-row's edge fade from components.css. That fade
      // is only honest while something is actually off-screen, so follow the
      // scroll and the width instead of setting it once and forgetting it.
      const update = () => {
        const over = chips.scrollWidth > chips.clientWidth + 1;
        chips.classList.toggle("is-overflow", over);
        chips.classList.toggle("is-end", !over || chips.scrollLeft + chips.clientWidth >= chips.scrollWidth - 2);
      };
      chipScroll = update;
      update();
      chips.addEventListener("scroll", update, { passive: true });
      if (window.ResizeObserver) {
        chipRO = new ResizeObserver(update);
        chipRO.observe(chips);
      }
      // A saved or topic filter may sit past the fold. Bring the chosen one
      // back into view so the filled chip is never hidden behind the fade.
      const active = chips.querySelector('[aria-pressed="true"]');
      if (active && chips.scrollWidth > chips.clientWidth + 1) {
        const box = chips.getBoundingClientRect(), item = active.getBoundingClientRect();
        if (item.left < box.left || item.right > box.right) {
          chips.scrollLeft += item.left - box.left - 16;
          update();
        }
      }
      /* A saved place for this exact shelf wins (anchor first, pixels as
         its fallback, decided at save time); the in-memory pixel place
         below remains the fallback when there is no saved record — most
         importantly back from the reader before any record existed. */
      const restoring = listPendingRestore;
      listPendingRestore = false;
      if (restoring && VS.sessions && VS.sessions.scrollRestore) {
        listRestoreBusy = true;
        const done = () => { listRestoreBusy = false; };
        try { Promise.resolve(VS.sessions.scrollRestore(listSig(), listFinder)).then(done, done); }
        catch (e) { done(); }
        restoreScroll = 0;
      } else if (restoreScroll) {
        const to = restoreScroll;
        restoreScroll = 0;
        // go() scrolls every new screen to the top; come back after it, once
        // the cards and the display face have reached their final height.
        const put = () => {
          const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
          window.scrollTo(0, Math.min(to, max));
        };
        requestAnimationFrame(() => {
          put();
          if (document.fonts && document.fonts.ready) {
            document.fonts.ready.then(() => requestAnimationFrame(put));
          }
        });
      }
    },

    leave() {
      captureList();
      if (listCapture) listCapture.cancel();
      listScroll = window.scrollY;
      if (listBrowseScroll) { window.removeEventListener("scroll", listBrowseScroll); listBrowseScroll = null; }
      if (chipScroll) {
        const chips = VS.$(".articles-chips");
        if (chips) chips.removeEventListener("scroll", chipScroll);
        chipScroll = null;
      }
      if (chipRO) {
        chipRO.disconnect();
        chipRO = null;
      }
    },

    actions: {
      "article-topic"(el) {
        topic = el.dataset.value || "all";
        leadId = null;
        const q = topic === "all" ? "" : "?cat=" + encodeURIComponent(topic);
        VS.replaceAddress("#/articles" + q);
        VS.app.render();
        // A new shelf starts at its top; scrollY alone would leave the reader
        // stranded in the middle of a shorter list.
        window.scrollTo(0, 0);
      },
      "article-save": saveAction,
    },
  };

  /* ── The reader ─────────────────────────────────────────────────
     The page is deliberately plain: one column, generous leading, the
     article's own headings. Every paragraph carries the sentence the word
     was met in, so a kept word arrives in the wallet with its context.
     Word buttons are not in the tab order here: a novel-length article
     should not be a thousand tab stops. They still open on tap and click. */
  function paragraph(b, a, first) {
    if (b.t === "h2") return html`<h2 class="reading-h2"><span class="tap-line" data-sentence="${b.text}" data-source="${a.title}" data-kind="article">${VS.ui.tapWords(b.text, { all: true, tab: false, punctuation: true })}</span></h2>`;
    if (b.t === "h3") return html`<h3 class="reading-h3"><span class="tap-line" data-sentence="${b.text}" data-source="${a.title}" data-kind="article">${VS.ui.tapWords(b.text, { all: true, tab: false, punctuation: true })}</span></h3>`;
    if (b.t === "blockquote") {
      return html`<blockquote class="reading-quote" data-sentence="${b.text}" data-source="${a.title}" data-kind="article">${VS.ui.tapWords(b.text, { all: true, tab: false, punctuation: true })}</blockquote>`;
    }
    return html`<p class="reading-p${first ? " reading-open" : ""}" data-sentence="${b.text}" data-source="${a.title}" data-kind="article">${VS.ui.tapWords(b.text, { all: true, tab: false, punctuation: true })}</p>`;
  }

  /** Back keeps the shelf the learner came from: All, Saved, or a topic. */
  function listHref() {
    return "#/articles" + (topic === "all" ? "" : "?cat=" + encodeURIComponent(topic));
  }

  /* The reader's place (decisions 9 + 11): the block at the top of the
     screen, by its index among the body's block children, plus its viewport
     offset — so a different text size on return reflows around the same
     paragraph instead of landing at the same pixels. Captured from the
     existing progress tick, throttled, rather than a second listener. */
  const readerSig = () => {
    try { return VS.sessions && VS.sessions.sigBrowse ? VS.sessions.sigBrowse("article", { id: readerId }) : null; }
    catch (e) { return null; }
  };
  function captureReader() {
    if (!VS.sessions || !VS.sessions.scrollSave || readerRestoreBusy || !readerId) return;
    const sig = readerSig();
    if (!sig) return;
    let anchor = null;
    const body = window.scrollY > 0 ? VS.$(".reading-body") : null;
    if (body) {
      const kids = body.children;
      for (let i = 0; i < kids.length; i++) {
        const r = kids[i].getBoundingClientRect();
        if (r && r.bottom > 90 && r.top < window.innerHeight) {
          anchor = { sel: "index", key: i, dy: -Math.round(r.top) };
          break;
        }
      }
    }
    VS.sessions.scrollSave(sig, { y: window.scrollY, anchor, dy: anchor ? anchor.dy : 0 });
  }
  const readerCapture = VS.sessions && VS.sessions.trailingCapture ? VS.sessions.trailingCapture(captureReader, 200) : null;
  if (readerCapture && VS.sessions.registerScrollCapture) VS.sessions.registerScrollCapture(readerCapture.flush);
  function readerFinder(anchor) {
    if (!anchor || anchor.sel !== "index" || anchor.key == null) return null;
    const idx = Math.floor(Number(anchor.key));
    if (!isFinite(idx)) return null;
    const body = VS.$(".reading-body");
    if (!body) return null;
    return idx >= 0 && idx < body.children.length ? body.children[idx] : null;
  }

  /** The next unread piece, preferring the same topic. If the room is
      finished, offer the newest article instead of a dead end. */
  function nextIn(a) {
    const list = all().filter((x) => x.id !== a.id);
    return list.find((x) => x.category === a.category && !VS.store.articleIsRead(x.id))
      || list.find((x) => !VS.store.articleIsRead(x.id))
      || list[0] || null;
  }

  function credit(a) {
    const m = info();
    return html`
      <details class="reading-credit">
        <summary>Source and licence</summary>
        <p><b>${a.title}</b> by ${a.author} is republished from
          <a href="${a.url}" target="_blank" rel="noopener">${a.source}</a> under
          <a href="${m.licenseUrl || "https://creativecommons.org/licenses/by-nd/4.0/"}" target="_blank" rel="noopener">${a.license}</a>.
          Read the <a href="${a.url}" target="_blank" rel="noopener">original article</a> at ${a.source}.</p>
        <p>Photographs are not included. The text is unchanged.</p>
      </details>`;
  }

  VS.views.article = {
    title: (p) => (find(p.id) || {}).title || "Article",

    /* The shelf travels with the link (decision 11): ?cat= from the list,
       the next-article door or a bookmark, validated exactly as the list
       validates it. No cat (an old bare bookmark) is All, as a refresh of
       a bare link has always meant. */
    start(p) {
      readerId = p && p.id != null ? String(p.id) : "";
      const wanted = new URLSearchParams((p && p.query) || "").get("cat") || "all";
      topic = wanted === "saved" || wanted === "all" || !articlesReady() || all().some((a) => a.category === wanted) ? wanted : "all";
      if (readerCapture) readerCapture.reset();
      readerPendingRestore = !!browseRecord(readerSig());
    },

    render(p) {
      if (!articlesReady()) return dataFailed ? dataFailedPage() : dataLoading();
      const a = find(p.id);
      if (!a) {
        return html`
          <div class="page articles-page view-enter">
            <div class="empty">
              <h1>Article not found</h1>
              <p>This link may be from an older build, or the article has left the reading list.</p>
              <a class="btn btn-primary" href="${listHref()}">${icon("arrow-left", "icon-sm")} All articles</a>
            </div>
          </div>`;
      }
      const read = VS.store.articleIsRead(a.id);
      const kept = keptMap()[a.id] || 0;
      const next = nextIn(a);
      const prefs = readPrefs();
      return html`
        <div class="reading view-enter" ${VS.raw(readAttrs(prefs))}>
          <div class="reading-toolbar">
            <a class="reading-back" href="${listHref()}">${icon("arrow-left", "icon-sm")} Articles</a>
            <div class="reading-tools-right">
              ${saveButton(a, "reader")}
              <button class="reading-aa" type="button" data-action="reading-prefs-open" aria-label="Reading settings" aria-haspopup="dialog" aria-controls="readingPrefs" title="Reading settings">
                <span class="reading-aa-mark" aria-hidden="true">Aa</span>
                <span class="reading-aa-label">Text</span>
              </button>
            </div>
            <div class="reading-progress" role="progressbar" aria-label="Reading progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div>
          </div>

          <article class="reading-sheet">
            <header class="reading-head">
              <p class="reading-kicker">
                <span class="reading-folio" aria-hidden="true">${folio(a)}</span>
                <span>${a.categoryName}</span>
                <span class="reading-kicker-item">${day(a.published)}</span>
                <span class="reading-kicker-item">${a.minutes} min read</span>
                ${a.level ? VS.ui.levelBadge({ level: a.level }) : ""}
              </p>
              <h1 class="reading-title">${a.title}</h1>
              <p class="reading-deck">${a.summary}</p>
              ${byline(a)}
              <p class="reading-hint">${icon("translate", "icon-sm")} Tap any word for its meaning; keep the ones you want.</p>
            </header>
            <div class="reading-body">${a.body.map((b, i) => paragraph(b, a, i === 0))}</div>
            <div class="reading-colophon">${credit(a)}</div>
          </article>

          <footer class="reading-foot">
            <section class="reading-end" aria-labelledby="readingEndTitle">
              <h2 id="readingEndTitle">${read ? "Finished. Keep what you want to remember." : "Keep what you want to remember."}</h2>
              <p class="hint">${kept
                ? `${VS.plural(kept, "word")} from this article ${kept === 1 ? "is" : "are"} waiting in your wallet. Add one when you are ready to study it.`
                : "Tap a word while you read, and it waits in your wallet with the sentence you met it in."}</p>
              <div class="reading-actions">
                <a class="btn btn-tonal" href="#/wallet">${icon("wallet", "icon-sm")} Open your wallet${kept ? ` (${kept})` : ""}</a>
                ${saveButton(a, "end")}
                ${read ? "" : html`<button class="link-btn reading-mark" type="button" data-action="reading-mark" data-id="${a.id}">Mark as read</button>`}
              </div>
            </section>

            ${next ? html`
              <a class="reading-next" href="${articleHref(next)}">
                <span class="reading-next-kicker">Read next</span>
                <span class="reading-next-title">${next.title}</span>
                <span class="reading-next-meta">${next.categoryName} · ${next.minutes} min${next.level ? ` · ${next.level}` : ""}</span>
                ${icon("arrow-right", "icon-sm")}
              </a>` : ""}
          </footer>
          ${readingPrefs(prefs)}
        </div>`;
    },

    mount(root, p) {
      const a = find(p.id);
      if (!a) return;
      readerId = String(p.id);
      const bar = root.querySelector(".reading-progress");
      const fill = bar ? bar.querySelector("i") : null;
      // On browsers with scroll-driven animation the CSS line does the
      // drawing; this listener still measures progress for "Read" and the
      // accessible value. Others get the same line from the JS fallback.
      const nativeScroll = !!(window.CSS && CSS.supports && CSS.supports("animation-timeline", "scroll()")
        && !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
      let done = VS.store.articleIsRead(a.id);
      let live = true, scrolled = false;
      const opened = performance.now();
      const tick = () => {
        if (!live) return;
        if (window.scrollY > 8) scrolled = true;
        const doc = document.documentElement;
        const max = doc.scrollHeight - window.innerHeight;
        // A page shorter than the viewport has no distance to measure. It
        // should not announce 100% (or mark itself read) just for being open.
        const ratio = max > 20 ? Math.min(1, Math.max(0, window.scrollY / max)) : (scrolled ? 1 : 0);
        const percent = Math.round(ratio * 100);
        if (fill && !nativeScroll) fill.style.transform = "scaleX(" + ratio + ")";
        if (bar) {
          bar.setAttribute("aria-valuenow", String(percent));
          bar.setAttribute("aria-valuetext", percent + "% read");
        }
        // The reading place, saved as the learner moves (throttled here,
        // in the one scroll handler the reader already keeps). Suppressed
        // while a restore is in flight, so it cannot overwrite the place
        // it is restoring to with the top of the page.
        if (readerCapture) readerCapture.call(); else captureReader();
        // "Read" means the end was reached, not that the page opened. A short
        // article is still given a few seconds before it counts.
        if (!done && ratio >= 0.82 && performance.now() - opened > 6000) {
          done = true;
          VS.store.articleMarkRead(a.id);
        }
      };
      onScroll = tick;
      window.addEventListener("scroll", tick, { passive: true });
      window.addEventListener("resize", tick);
      mountedTimer = window.setTimeout(tick, 6600);
      /* The saved place comes back now, before the first tick below: the
         tick's own capture stays suppressed (readerRestoreBusy) until the
         restore has landed, so it cannot save the top over the place. */
      if (readerPendingRestore) {
        readerPendingRestore = false;
        if (VS.sessions && VS.sessions.scrollRestore) {
          readerRestoreBusy = true;
          const done = () => { readerRestoreBusy = false; };
          try { Promise.resolve(VS.sessions.scrollRestore(readerSig(), readerFinder)).then(done, done); }
          catch (e) { done(); }
        }
      }
      tick();

      // A printed copy must carry its attribution: the source line lives
      // inside a closed disclosure on screen, so open it for the printer
      // and put it back the way the reader left it afterwards.
      const credit = root.querySelector(".reading-credit");
      let creditWasOpen = false;
      onPrint = () => {
        if (!credit) return;
        creditWasOpen = credit.open;
        credit.open = true;
      };
      onAfterPrint = () => { if (credit) credit.open = creditWasOpen; };
      window.addEventListener("beforeprint", onPrint);
      window.addEventListener("afterprint", onAfterPrint);

      const prefs = root.querySelector("#readingPrefs");
      if (prefs && !prefs.dataset.bound) {
        prefs.dataset.bound = "true";
        // closedby="any" is not in Safari yet; measure the press, so a
        // tap on the dim area still closes the sheet.
        const outside = (e) => {
          const r = prefs.getBoundingClientRect();
          return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        };
        let pressedOutside = false;
        if (!("closedBy" in HTMLDialogElement.prototype)) {
          prefs.addEventListener("pointerdown", (e) => { pressedOutside = outside(e); });
          prefs.addEventListener("pointerup", (e) => {
            if (pressedOutside && outside(e)) prefs.close();
            pressedOutside = false;
          });
        }
        prefs.addEventListener("click", (e) => { if (e.target === prefs) prefs.close(); });
        // Changing a setting reflows the article behind the sheet. Put the
        // learner back on the line they were reading when it closes.
        prefs.addEventListener("close", () => {
          if (prefScroll !== null) {
            const to = prefScroll;
            prefScroll = null;
            window.scrollTo(0, to);
          }
        });
      }
    },

    leave() {
      captureReader();
      if (readerCapture) readerCapture.cancel();
      if (onScroll) {
        window.removeEventListener("scroll", onScroll);
        window.removeEventListener("resize", onScroll);
        onScroll = null;
      }
      if (onPrint) {
        window.removeEventListener("beforeprint", onPrint);
        window.removeEventListener("afterprint", onAfterPrint);
        onPrint = null;
        onAfterPrint = null;
      }
      if (mountedTimer) {
        window.clearTimeout(mountedTimer);
        mountedTimer = null;
      }
    },

    actions: {
      "article-save": saveAction,
      "reading-mark"(el) {
        if (!VS.store.articleMarkRead(el.dataset.id)) return;
        el.outerHTML = String(html`<span class="badge is-known">${icon("check", "icon-sm")} Read</span>`);
      },
      "reading-prefs-open"() {
        const d = document.getElementById("readingPrefs");
        if (d && !d.open) {
          prefScroll = window.scrollY;
          d.showModal();
        }
      },
      "reading-prefs-close"() {
        const d = document.getElementById("readingPrefs");
        if (d && d.open) d.close();
      },
      "reading-pref"(el) {
        const pref = el.dataset.pref, value = el.dataset.value;
        const key = READ_SETTING[pref];
        if (!key) return;
        const stored = pref === "marks" ? value === "on" : value;
        VS.store.setSetting(key, stored);
        const p = readPrefs();
        const root = document.querySelector(".reading");
        if (root) {
          if (pref === "size") root.dataset.readSize = p.size;
          if (pref === "face") root.dataset.readFace = p.face;
          if (pref === "lead") root.dataset.readLead = p.lead;
          if (pref === "marks") root.dataset.readMarks = p.marks ? "on" : "off";
        }
        syncReadPrefs(p);
        window.dispatchEvent(new Event("scroll"));
      },
      "reading-prefs-reset"() {
        Object.entries(READ_SETTING).forEach(([pref, key]) => VS.store.setSetting(key, READ_DEFAULTS[pref]));
        const p = readPrefs();
        const root = document.querySelector(".reading");
        if (root) {
          root.dataset.readSize = p.size;
          root.dataset.readFace = p.face;
          root.dataset.readLead = p.lead;
          root.dataset.readMarks = p.marks ? "on" : "off";
        }
        syncReadPrefs(p);
        window.dispatchEvent(new Event("scroll"));
      },
    },
  };
})();
