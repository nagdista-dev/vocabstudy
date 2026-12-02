/* views/articles.js — the reading room, and one article at a time.
   ------------------------------------------------------------------
   Real articles, not graded readers. The app does not write them: it
   collects them from The Conversation (CC BY-ND 4.0) at build time, with
   the author, the publication and a link back. The words are kept exactly
   as published; only photographs are left out, because their licences are
   separate.

   Two screens share one file:

     #/articles?cat=science   every article, filtered by topic
     #/articles/<id>          the reader: tap any word for its Arabic,
                              keep it in the wallet, and one tap adds it
                              to the words you study

   Reading progress is one small fact per article (store.articleMarkRead):
   the list can say "Read" without turning reading into a lesson. A bookmark
   is a second, separate fact (store.articleToggleSave): "Saved" is a shelf
   the learner built themselves, not a topic the site decided for them.
   ------------------------------------------------------------------ */
(function () {
  "use strict";
  const { html, icon } = VS;

  const PAGE = 12;
  const ORDER = ["world", "politics", "business", "technology", "health", "environment", "education", "arts", "ethics"];
  let topic = "all";
  let shown = PAGE;
  let onScroll = null;
  let mountedTimer = null;
  let chipScroll = null;
  let chipRO = null;
  /* The index is a place, not a fresh page every time. Remember where the
     learner was when they opened an article, so Back puts them there. */
  let listScroll = 0, listShown = PAGE, restoreScroll = 0;
  let returningFromArticle = false;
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
    if (people.length < 3) return html`<div class="reading-byline">By ${a.author}</div>`;
    const first = people[0].split(",")[0].trim();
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
          <p class="reading-pref-note">Word marks are the faint dots under a word. Hide them for a cleaner page; every word still opens when tapped.</p>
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
    const chip = document.querySelector(".chip-saved .chip-n");
    if (chip) chip.textContent = String(savedList().length);
  }

  function topics() {
    const counts = {};
    all().forEach((a) => { counts[a.category] = (counts[a.category] || 0) + 1; });
    return ORDER.filter((key) => counts[key]).map((key) => {
      const one = all().find((a) => a.category === key);
      return { key, label: one.categoryName, count: counts[key] };
    });
  }

  function meta(a, extra) {
    return html`
      <span class="article-meta">
        <span class="article-topic">${a.categoryName}</span>
        <span class="article-dot" aria-hidden="true">·</span>
        <span class="article-byline">By ${author(a)}</span>
        <span class="article-dot" aria-hidden="true">·</span>
        <span>${day(a.published)}</span>
        <span class="article-dot" aria-hidden="true">·</span>
        <span>${a.minutes} min</span>
        ${a.level ? VS.ui.levelBadge({ level: a.level }) : ""}
        ${extra || ""}
      </span>`;
  }

  function readMark(a) {
    return VS.store.articleIsRead(a.id)
      ? html`<span class="article-read">${icon("check", "icon-sm")} Read</span>` : "";
  }

  function keptMark(a, kept) {
    const n = kept[a.id] || 0;
    return n ? html`<span class="article-kept">${icon("wallet", "icon-sm")} ${n} kept</span>` : "";
  }

  /* An index card is a sign, not a poster: the headline leads, the deck
     says why it matters, and the rest is small print. The topic sits with
     the byline instead of shouting above the title, and every card has
     exactly two actions — read it, or keep it for later. */
  function card(a, kept) {
    return html`
      <article class="article-card">
        <h2 class="article-card-title"><span class="tap-line" data-sentence="${a.title}" data-source="${a.title}" data-kind="article">${VS.ui.tapWords(a.title, { tab: false, all: true })}</span></h2>
        <p class="article-card-deck"><span class="tap-line" data-sentence="${a.summary}" data-source="${a.title}" data-kind="article">${VS.ui.tapWords(a.summary, { tab: false, all: true })}</span></p>
        <footer class="article-card-foot">
          <a class="article-open" href="#/articles/${a.id}" aria-label="Open article: ${a.title}">Read article ${icon("arrow-right", "icon-sm")}</a>
          ${saveButton(a)}
        </footer>
        ${meta(a, html`${readMark(a)}${keptMark(a, kept)}`)}
      </article>`;
  }

  /* One lead story, set entirely in type: no picture, no margin diagram,
     no empty column. The single filled action is the way in; the bookmark
     stays a quiet, secondary control beside it. */
  function feature(a, kept) {
    return html`
      <article class="article-feature">
        <h2 class="article-feature-title"><span class="tap-line" data-sentence="${a.title}" data-source="${a.title}" data-kind="article">${VS.ui.tapWords(a.title, { tab: false, all: true })}</span></h2>
        <p class="article-feature-deck"><span class="tap-line" data-sentence="${a.summary}" data-source="${a.title}" data-kind="article">${VS.ui.tapWords(a.summary, { tab: false, all: true })}</span></p>
        <footer class="article-feature-foot">
          <a class="article-open article-open-lead" href="#/articles/${a.id}" aria-label="Open the article: ${a.title}">Read the article ${icon("arrow-right", "icon-sm")}</a>
          ${saveButton(a, "feature")}
        </footer>
        ${meta(a, html`${readMark(a)}${keptMark(a, kept)}`)}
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
        <h2>The reading room is empty</h2>
        <p>Articles arrive with the site build. If you are offline, the last copy still works once it has been downloaded.</p>
        <a class="btn" href="#/">${icon("home", "icon-sm")} Back to Today</a>
      </div>`;
  }

  function savedEmpty() {
    return html`
      <div class="empty articles-empty saved-empty">
        <span class="saved-empty-mark" aria-hidden="true">${icon("bookmark")}</span>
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
    VS.toast(on ? "Saved. Find it under Saved above." : "Removed from saved.", {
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
    crumbs: () => [{ label: "Articles" }],

    start(params) {
      const wanted = new URLSearchParams(params.query || "").get("cat") || "all";
      topic = wanted === "saved" || wanted === "all" || all().some((a) => a.category === wanted) ? wanted : "all";
      shown = returningFromArticle ? listShown : PAGE;
      restoreScroll = returningFromArticle ? listScroll : 0;
      returningFromArticle = false;
    },

    render() {
      const list = all();
      if (!list.length) return html`<div class="page articles-page view-enter">${empty()}</div>`;

      const kept = keptMap();
      const counts = topics();
      const saved = savedList();
      const filtered = topic === "saved" ? saved : topic === "all" ? list : list.filter((a) => a.category === topic);
      // The newest unread piece is the one invitation: read something new,
      // not the same headline again. A chosen topic or the saved shelf
      // speaks for itself, so neither gets a lead story.
      const latest = topic === "all"
        ? filtered.find((a) => !VS.store.articleIsRead(a.id)) || filtered[0]
        : null;
      const rest = latest ? filtered.filter((a) => a !== latest) : filtered;
      const m = info();
      const label = topic === "all" ? "articles"
        : topic === "saved" ? "" : (counts.find((c) => c.key === topic) || { label: topic }).label.toLowerCase();

      return html`
        <div class="page articles-page view-enter">
          <header class="page-head articles-head">
            <div>
              <h1>Articles</h1>
              <p class="hint">Pick a topic, tap any word for its Arabic — and save the ones you want to return to.</p>
            </div>
            ${m.fetched ? html`<p class="articles-updated">Updated ${day(m.fetched)}</p>` : ""}
          </header>

          <div class="chip-row articles-chips" role="group" aria-label="Filter articles">
            <button class="chip" type="button" data-action="article-topic" data-value="all" aria-pressed="${topic === "all"}">
              All<span class="chip-n">${list.length}</span>
            </button>
            <button class="chip chip-saved" type="button" data-action="article-topic" data-value="saved" aria-pressed="${topic === "saved"}">
              ${icon("bookmark", "icon-sm")} Saved<span class="chip-n">${saved.length}</span>
            </button>
            ${counts.length ? html`<span class="articles-chips-sep" aria-hidden="true"></span>` : ""}
            ${counts.map((c) => html`
              <button class="chip" type="button" data-action="article-topic" data-value="${c.key}" aria-pressed="${topic === c.key}">
                ${c.label}<span class="chip-n">${c.count}</span>
              </button>`)}
          </div>

          ${latest ? feature(latest, kept) : ""}

          <div class="articles-bar">
            <p class="articles-count"><b>${VS.plural(rest.length, topic === "saved" ? "saved article" : "article")}</b>${topic === "saved" ? html`<span class="hint"> · on this device</span>` : html`<span class="hint"> · ${label}${topic === "all" ? ", newest first" : ""}</span>`}</p>
          </div>

          ${rest.length
            ? html`<div class="article-grid">${rest.slice(0, shown).map((a) => card(a, kept))}</div>`
            : topic === "saved" ? savedEmpty()
              : html`<p class="articles-none">No articles in this topic yet. Choose another one.</p>`}
          ${rest.length > shown
            ? html`<button class="btn btn-block articles-more" type="button" data-action="article-more">
                Show ${Math.min(PAGE, rest.length - shown)} more <span class="hint">· ${rest.length - shown} left</span>
              </button>`
            : ""}

          ${sourceLine()}
        </div>`;
    },

    mount() {
      const chips = VS.$(".articles-chips");
      if (!chips) return;
      // The strip inherits .chip-row's edge fade from library.css. That fade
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
      if (restoreScroll) {
        const to = restoreScroll;
        restoreScroll = 0;
        // go() scrolls every new screen to the top; come back after it,
        // once the cards have been laid out at their final height.
        requestAnimationFrame(() => window.scrollTo(0, to));
      }
    },

    leave() {
      listScroll = window.scrollY;
      listShown = shown;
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
        shown = PAGE;
        const q = topic === "all" ? "" : "?cat=" + encodeURIComponent(topic);
        history.replaceState(null, "", "#/articles" + q);
        VS.app.render();
        // A new shelf starts at its top; scrollY alone would leave the reader
        // stranded in the middle of a shorter list.
        window.scrollTo(0, 0);
      },
      "article-more"() {
        shown += PAGE;
        VS.app.render();
      },
      "article-save": saveAction,
    },
  };

  /* ── The reader ─────────────────────────────────────────────────
     The page is deliberately plain: one column, generous leading, the
     article's own headings. Every paragraph carries the sentence the word
     was met in, so a kept word arrives in the wallet with its context. */
  function paragraph(b, a, first) {
    if (b.t === "h2") return html`<h2 class="reading-h2"><span class="tap-line" data-sentence="${b.text}" data-source="${a.title}" data-kind="article">${VS.ui.tapWords(b.text, { all: true })}</span></h2>`;
    if (b.t === "h3") return html`<h3 class="reading-h3"><span class="tap-line" data-sentence="${b.text}" data-source="${a.title}" data-kind="article">${VS.ui.tapWords(b.text, { all: true })}</span></h3>`;
    if (b.t === "blockquote") {
      return html`<blockquote class="reading-quote" data-sentence="${b.text}" data-source="${a.title}" data-kind="article">${VS.ui.tapWords(b.text, { all: true })}</blockquote>`;
    }
    let words = String(VS.ui.tapWords(b.text, { all: true }));
    // The opening word stays a normal, tappable word — it just wears the
    // initial. Styling ::first-letter cannot reach it: the first inline
    // child is a button, not a text node.
    if (first) words = words.replace('class="tap-word"', 'class="tap-word tap-word-initial"');
    return html`<p class="reading-p${first ? " reading-open" : ""}" data-sentence="${b.text}" data-source="${a.title}" data-kind="article">${VS.raw(words)}</p>`;
  }

  /** Back keeps the shelf the learner came from: All, Saved, or a topic. */
  function listHref() {
    return "#/articles" + (topic === "all" ? "" : "?cat=" + encodeURIComponent(topic));
  }

  function nextIn(a) {
    const list = all().filter((x) => x.id !== a.id);
    return list.find((x) => x.category === a.category) || list[0] || null;
  }

  function credit(a) {
    const m = info();
    return html`
      <div class="reading-credit">
        <p><b>${a.title}</b> by ${a.author} is republished from
          <a href="${a.url}" target="_blank" rel="noopener">${a.source}</a> under
          <a href="${m.licenseUrl || "https://creativecommons.org/licenses/by-nd/4.0/"}" target="_blank" rel="noopener">${a.license}</a>.
          Read the <a href="${a.url}" target="_blank" rel="noopener">original article</a> at ${a.source}.</p>
        <p class="hint">Photographs are not included. The text is unchanged.</p>
      </div>`;
  }

  VS.views.article = {
    title: (p) => (find(p.id) || {}).title || "Article",
    crumbs: (p) => {
      const a = find(p.id);
      const short = a && a.title.length > 46 ? a.title.slice(0, 44).trim() + "…" : (a ? a.title : "Article");
      return [{ label: "Articles", href: listHref() }, { label: short }];
    },

    render(p) {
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
          <div class="reading-progress" role="progressbar" aria-label="Reading progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div>
          <article class="reading-sheet">
            <div class="reading-tools">
              <a class="reading-back" href="${listHref()}">${icon("arrow-left", "icon-sm")} All articles</a>
              <div class="reading-tools-right">
                ${saveButton(a, "reader")}
                <button class="reading-aa" type="button" data-action="reading-prefs-open" aria-label="Reading settings" aria-haspopup="dialog" aria-controls="readingPrefs" title="Reading settings">
                  <span class="reading-aa-mark" aria-hidden="true">Aa</span>
                  <span class="reading-aa-label">Text</span>
                </button>
              </div>
            </div>
            <header class="reading-head">
              <h1 class="reading-title"><span class="tap-line" data-sentence="${a.title}" data-source="${a.title}" data-kind="article">${VS.ui.tapWords(a.title, { all: true })}</span></h1>
              <p class="reading-deck"><span class="tap-line" data-sentence="${a.summary}" data-source="${a.title}" data-kind="article">${VS.ui.tapWords(a.summary, { all: true })}</span></p>
              ${byline(a)}
              <p class="reading-source">
                <span>${a.categoryName} · ${a.source} · ${day(a.published)}</span>
                ${read ? html`· <span class="reading-read">Read</span>` : ""}
                · <span class="reading-time">${a.minutes} min read ${a.level ? VS.ui.levelBadge({ level: a.level }) : ""}</span>
              </p>
              <p class="reading-hint">${icon("translate", "icon-sm")} Tap any word for its Arabic. One more tap keeps it in your wallet.</p>
            </header>
            <div class="reading-body">${a.body.map((b, i) => paragraph(b, a, i === 0))}</div>
          </article>

          <footer class="reading-foot">
            ${credit(a)}

            <section class="reading-end" aria-labelledby="readingEndTitle">
              <h2 id="readingEndTitle">${read ? "You have read this one." : "Keep what you want to remember."}</h2>
              <p class="hint">${kept
                ? `${VS.plural(kept, "word")} from this article ${kept === 1 ? "is" : "are"} waiting in your wallet. Add one when you are ready to study it.`
                : "Tap a word while you read, and it waits in your wallet with the sentence you met it in."}</p>
              <div class="reading-actions">
                ${read
                  ? html`<span class="badge is-known">${icon("check", "icon-sm")} Read</span>`
                  : html`<button class="btn btn-tonal" type="button" data-action="reading-mark" data-id="${a.id}">${icon("check", "icon-sm")} Mark as read</button>`}
                <a class="btn" href="#/wallet">${icon("wallet", "icon-sm")} Open your wallet</a>
              </div>
            </section>

            ${next ? html`
              <a class="reading-next" href="#/articles/${next.id}">
                <span class="reading-next-kicker">Next in ${next.categoryName}</span>
                <span class="reading-next-title">${next.title}</span>
                ${icon("arrow-right", "icon-sm")}
              </a>` : ""}
          </footer>
          ${readingPrefs(prefs)}
        </div>`;
    },

    mount(root, p) {
      const a = find(p.id);
      if (!a) return;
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
        if (bar) bar.setAttribute("aria-valuenow", String(percent));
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
      tick();

      const prefs = root.querySelector("#readingPrefs");
      if (prefs && !prefs.dataset.bound) {
        prefs.dataset.bound = "true";
        // closedby="any" is not in Safari yet; measure the press like the
        // Menu does, so a tap on the dim area still closes the sheet.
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
      if (onScroll) {
        window.removeEventListener("scroll", onScroll);
        window.removeEventListener("resize", onScroll);
        onScroll = null;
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
