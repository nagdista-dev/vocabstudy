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
   the list can say "Read" without turning reading into a lesson.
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

  const all = () => (Array.isArray(window.VS_ARTICLES) ? window.VS_ARTICLES : []);
  const info = () => window.VS_ARTICLES_META || {};
  const find = (id) => all().find((a) => String(a.id) === String(id)) || null;

  /* Reading settings live in the same place as every other preference, so
     they follow the learner from one article to the next. The values are
     small and known: anything unexpected falls back to the default rather
     than letting an old save break the page. */
  const READ_DEFAULTS = { size: "md", face: "sans", lead: "normal", marks: true };
  const READ_SETTING = { size: "readingSize", face: "readingFace", lead: "readingLead", marks: "readingMarks" };

  function readPrefs() {
    const s = VS.store.settings();
    return {
      size: ["sm", "md", "lg", "xl"].includes(s.readingSize) ? s.readingSize : READ_DEFAULTS.size,
      face: s.readingFace === "serif" ? "serif" : READ_DEFAULTS.face,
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
      <dialog class="sheet reading-prefs" id="readingPrefs" aria-labelledby="readingPrefsTitle">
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

  function topics() {
    const counts = {};
    all().forEach((a) => { counts[a.category] = (counts[a.category] || 0) + 1; });
    return ORDER.filter((key) => counts[key]).map((key) => {
      const one = all().find((a) => a.category === key);
      return { key, label: one.categoryName, count: counts[key] };
    });
  }

  /** The section plate: one ink drawing per topic, drawn once and reused.
      Photographs are not ours to republish, and a made-up illustration is
      more honest than a stock photo standing in for the article. The marks
      are decorative, so they are hidden from assistive technology. */
  const ART = {
    world: `<circle cx="114" cy="41" r="23"/><ellipse cx="114" cy="41" rx="23" ry="9"/>
      <ellipse cx="114" cy="41" rx="10" ry="23"/><path d="M91 41h46M99 28h30M99 54h30"/>
      <circle cx="64" cy="24" r="2"/><circle cx="76" cy="58" r="1.5"/>`,
    politics: `<path d="M76 64h72M80 60h64"/><path d="M86 34v26M99 34v26M112 34v26M125 34v26M138 34v26"/>
      <path d="M82 34h60L112 19 82 34Z"/><path d="M112 19v-7M112 12l9 3-9 3"/>
      <path d="M76 64v-4M148 64v-4"/>`,
    business: `<path d="M82 18v46h62"/><path d="M88 58h9v-9h10v-9h10v-8h10V22h9"/>
      <circle cx="97" cy="49" r="1.6"/><circle cx="107" cy="40" r="1.6"/><circle cx="117" cy="32" r="1.6"/>
      <circle cx="127" cy="22" r="1.6"/><path d="M82 24h6M82 34h6M82 44h6"/>`,
    technology: `<rect x="98" y="28" width="44" height="32" rx="5"/><rect x="108" y="38" width="24" height="12" rx="2"/>
      <path d="M98 36h-9M98 44h-9M98 52h-9M142 36h9M142 44h9M142 52h9M106 28v-8M114 28v-8M122 28v-8M130 28v-8M106 60v8M114 60v8M122 60v8M130 60v8"/>
      <circle cx="85" cy="44" r="2"/><circle cx="155" cy="44" r="2"/>`,
    health: `<rect x="88" y="20" width="52" height="38" rx="7"/>
      <path d="M94 40h10l4-10 7 20 5-10h14"/><path d="M104 58v6M124 58v6M98 64h32"/>
      <path d="M70 32v8M66 36h8"/>`,
    environment: `<path d="M88 64c-1-22 16-39 48-41 2 32-15 49-39 47-6-.4-9-2.6-9-6Z"/>
      <path d="M92 60c10-15 22-25 39-32"/><path d="M106 49l3 9M117 41l3 9M128 35l2 8"/>
      <path d="M68 62c6-13 14-21 26-25"/>`,
    education: `<path d="M80 56c12-6 22-6 32 0 10-6 20-6 32 0V27c-12-6-22-6-32 0-10-6-20-6-32 0Z"/>
      <path d="M112 27v29"/><path d="M88 34c6-2 12-2 18 0M88 42c6-2 12-2 18 0M118 34c6-2 12-2 18 0M118 42c6-2 12-2 18 0"/>`,
    arts: `<rect x="88" y="22" width="52" height="38" rx="2"/><circle cx="102" cy="34" r="4"/>
      <path d="M90 58l14-16 9 9 8-10 17 17"/><path d="M72 26h6M72 42h6M72 58h6"/>`,
    ethics: `<path d="M112 18l-7 13h14Z"/><path d="M112 31v29M100 64h24"/>
      <path d="M84 31h56"/><path d="M84 31v12M140 31v12"/>
      <path d="M74 43a10 9 0 0 0 20 0M130 43a10 9 0 0 0 20 0"/>`,
  };

  function cover(a, no) {
    return html`
      <span class="article-cover" aria-hidden="true">
        ${no ? html`<span class="article-cover-no">${no}</span>` : ""}
        <svg class="article-cover-art" viewBox="0 0 160 80" fill="none" stroke="currentColor"
          stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><g
          transform="translate(104 40) scale(1.35) translate(-112 -40)">${VS.raw(ART[a.category] || ART.world)}</g></svg>
      </span>`;
  }

  function meta(a, extra) {
    return html`
      <span class="article-meta">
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

  function card(a, kept) {
    return html`
      <article class="article-card">
        <a class="article-cover-link" href="#/articles/${a.id}" tabindex="-1" aria-hidden="true">${cover(a)}</a>
        <div class="article-card-body">
          <span class="article-kicker">${a.categoryName}</span>
          <h2 class="article-card-title"><span class="tap-line" data-sentence="" data-source="${a.title}" data-kind="article">${VS.ui.tapWords(a.title, { tab: false, all: true })}</span></h2>
          <p class="article-card-deck"><span class="tap-line" data-sentence="${a.summary}" data-source="${a.title}" data-kind="article">${VS.ui.tapWords(a.summary, { tab: false, all: true })}</span></p>
          ${meta(a, html`${readMark(a)}${keptMark(a, kept)}`)}
          <a class="article-open" href="#/articles/${a.id}" aria-label="Open article: ${a.title}">Open article ${icon("arrow-right", "icon-sm")}</a>
        </div>
      </article>`;
  }

  function feature(a, kept) {
    return html`
      <article class="article-feature">
        <a class="article-cover-link" href="#/articles/${a.id}" tabindex="-1" aria-hidden="true">${cover(a, "01")}</a>
        <div class="article-feature-body">
          <span class="article-kicker">Latest · ${a.categoryName}</span>
          <h2 class="article-feature-title"><span class="tap-line" data-sentence="" data-source="${a.title}" data-kind="article">${VS.ui.tapWords(a.title, { tab: false, all: true })}</span></h2>
          <p class="article-feature-deck"><span class="tap-line" data-sentence="${a.summary}" data-source="${a.title}" data-kind="article">${VS.ui.tapWords(a.summary, { tab: false, all: true })}</span></p>
          ${meta(a, html`${readMark(a)}${keptMark(a, kept)}`)}
          <a class="article-open" href="#/articles/${a.id}" aria-label="Open the article: ${a.title}">Open the article ${icon("arrow-right", "icon-sm")}</a>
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
        <h2>The reading room is empty</h2>
        <p>Articles arrive with the site build. If you are offline, the last copy still works once it has been downloaded.</p>
        <a class="btn" href="#/">${icon("home", "icon-sm")} Back to Today</a>
      </div>`;
  }

  VS.views.articles = {
    title: () => "Articles",
    crumbs: () => [{ label: "Articles" }],

    start(params) {
      const wanted = new URLSearchParams(params.query || "").get("cat") || "all";
      topic = wanted === "all" || all().some((a) => a.category === wanted) ? wanted : "all";
      shown = PAGE;
    },

    render() {
      const list = all();
      if (!list.length) return html`<div class="page articles-page view-enter">${empty()}</div>`;

      const kept = keptMap();
      const counts = topics();
      const filtered = topic === "all" ? list : list.filter((a) => a.category === topic);
      // The newest unread piece is the one invitation: read something new,
      // not the same headline again. With a topic chosen, the grid speaks.
      const latest = topic === "all"
        ? filtered.find((a) => !VS.store.articleIsRead(a.id)) || filtered[0]
        : null;
      const rest = latest ? filtered.filter((a) => a !== latest) : filtered;
      const m = info();

      return html`
        <div class="page articles-page view-enter">
          <header class="page-head articles-head">
            <div>
              <h1>Articles</h1>
              <p class="hint">Pick a topic, then tap any word in a headline or summary for its Arabic.</p>
            </div>
            ${m.fetched ? html`<p class="articles-updated">Updated ${day(m.fetched)}</p>` : ""}
          </header>

          <div class="chip-row articles-chips" role="group" aria-label="Filter articles by topic">
            <button class="chip" type="button" data-action="article-topic" data-value="all" aria-pressed="${topic === "all"}">
              All<span class="chip-n">${list.length}</span>
            </button>
            ${counts.map((c) => html`
              <button class="chip" type="button" data-action="article-topic" data-value="${c.key}" aria-pressed="${topic === c.key}">
                ${c.label}<span class="chip-n">${c.count}</span>
              </button>`)}
          </div>

          ${latest ? feature(latest, kept) : ""}

          <div class="articles-bar">
            <p class="articles-count"><b>${VS.plural(rest.length, "article")}</b>${topic === "all" ? html`<span class="hint"> · newest first</span>` : html`<span class="hint"> · ${counts.find((c) => c.key === topic).label}</span>`}</p>
          </div>

          ${rest.length
            ? html`<div class="article-grid">${rest.slice(0, shown).map((a) => card(a, kept))}</div>`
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
      if (chips && chips.scrollWidth > chips.clientWidth) chips.classList.add("is-overflow");
    },

    actions: {
      "article-topic"(el) {
        topic = el.dataset.value || "all";
        shown = PAGE;
        const q = topic === "all" ? "" : "?cat=" + encodeURIComponent(topic);
        history.replaceState(null, "", "#/articles" + q);
        VS.app.render();
      },
      "article-more"() {
        shown += PAGE;
        VS.app.render();
      },
    },
  };

  /* ── The reader ─────────────────────────────────────────────────
     The page is deliberately plain: one column, generous leading, the
     article's own headings. Every paragraph carries the sentence the word
     was met in, so a kept word arrives in the wallet with its context. */
  function paragraph(b, a) {
    if (b.t === "h2") return html`<h2 class="reading-h2"><span class="tap-line" data-sentence="${b.text}" data-source="${a.title}" data-kind="article">${VS.ui.tapWords(b.text, { all: true })}</span></h2>`;
    if (b.t === "h3") return html`<h3 class="reading-h3"><span class="tap-line" data-sentence="${b.text}" data-source="${a.title}" data-kind="article">${VS.ui.tapWords(b.text, { all: true })}</span></h3>`;
    if (b.t === "blockquote") {
      return html`<blockquote class="reading-quote" data-sentence="${b.text}" data-source="${a.title}" data-kind="article">${VS.ui.tapWords(b.text, { all: true })}</blockquote>`;
    }
    return html`<p class="reading-p" data-sentence="${b.text}" data-source="${a.title}" data-kind="article">${VS.ui.tapWords(b.text, { all: true })}</p>`;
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
      return [{ label: "Articles", href: "#/articles" }, { label: short }];
    },

    render(p) {
      const a = find(p.id);
      if (!a) {
        return html`
          <div class="page articles-page view-enter">
            <div class="empty">
              <h1>Article not found</h1>
              <p>This link may be from an older build, or the article has left the reading list.</p>
              <a class="btn btn-primary" href="#/articles">${icon("arrow-left", "icon-sm")} All articles</a>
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
              <a class="reading-back" href="#/articles">${icon("arrow-left", "icon-sm")} All articles</a>
              <button class="reading-aa" type="button" data-action="reading-prefs-open" aria-haspopup="dialog" aria-controls="readingPrefs" title="Reading settings">
                <span class="reading-aa-mark" aria-hidden="true">Aa</span>
                <span class="reading-aa-label">Text</span>
              </button>
            </div>
            <header class="reading-head">
              <p class="reading-kicker">${a.categoryName}</p>
              <h1 class="reading-title"><span class="tap-line" data-sentence="" data-source="${a.title}" data-kind="article">${VS.ui.tapWords(a.title, { all: true })}</span></h1>
              <p class="reading-deck"><span class="tap-line" data-sentence="${a.summary}" data-source="${a.title}" data-kind="article">${VS.ui.tapWords(a.summary, { all: true })}</span></p>
              ${byline(a)}
              <p class="reading-source">${a.source} · ${day(a.published)} · ${a.minutes} min read${read ? html` · <span class="reading-read">Read</span>` : ""} ${a.level ? VS.ui.levelBadge({ level: a.level }) : ""}</p>
              <p class="reading-hint">${icon("translate", "icon-sm")} Tap any word for its Arabic. One more tap keeps it in your wallet.</p>
            </header>
            <div class="reading-body">${a.body.map((b) => paragraph(b, a))}</div>
          </article>

          <footer class="reading-foot">
            ${credit(a)}

            <section class="reading-end" aria-labelledby="readingEndTitle">
              <p class="reading-end-kicker">${read ? "Finished" : "End of article"}</p>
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
      let done = VS.store.articleIsRead(a.id);
      let live = true;
      const opened = performance.now();
      const tick = () => {
        if (!live) return;
        const doc = document.documentElement;
        const max = doc.scrollHeight - window.innerHeight;
        const ratio = max > 20 ? Math.min(1, Math.max(0, window.scrollY / max)) : 1;
        const percent = Math.round(ratio * 100);
        if (fill) fill.style.width = percent + "%";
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
      if (prefs) prefs.addEventListener("click", (e) => { if (e.target === prefs) prefs.close(); });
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
      "reading-mark"(el) {
        if (!VS.store.articleMarkRead(el.dataset.id)) return;
        el.outerHTML = String(html`<span class="badge is-known">${icon("check", "icon-sm")} Read</span>`);
      },
      "reading-prefs-open"() {
        const d = document.getElementById("readingPrefs");
        if (d && !d.open) d.showModal();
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
