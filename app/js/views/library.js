/* views/library.js — the home screen and the brain of the app: your words.
   ------------------------------------------------------------------
   Top to bottom: today's plan (views/home.js), one line to add a word
   (core/autofill.js fills in the rest), then every word you're learning.

   Search English, Arabic, definitions, examples, tags and your notes.
   Filter by status, level, type, memory box, when you added it, how common it is, tag, notes, tricky words,
   sound and usage traps; sort nine ways. Then act on
   exactly that list: practise it, print it, export it, reset it, or
   delete it.

   The filters live in the address (#/?status=learning&tag=IELTS),
   via core/filters.js — so a list can be bookmarked, and every activity
   started from here works on the same words (#/pick/quiz?…).
   ------------------------------------------------------------------ */
(function () {
  "use strict";
  const { html, icon } = VS;
  const PAGE = 60;
  const F = VS.filters;

  let f = F.parse("");
  let limit = PAGE;
  let lastLimitQuery = null;   // the query `limit` belongs to: re-entering with the same filters keeps a grown list
  let panelOpen = false;
  let scrollToList = false;   // set by start() on a filtered deep link; consumed once by mount()
  // (No community cooldown const: the row is always on Home — founder ruling.)
  let stepsRO = null;   // watches the one-row practice scroller for overflow
  let stickyObs = null, stickyEl = null;   // the phone sticky CTA (mount): its observer and clone
  const CAPTURE_KEY = "quickCapture";      // the capture box's draft (VS.draft, core/sessions.js)
  const validateCapture = (d) => (d && typeof d.text === "string" && d.text.length <= 200 ? { text: d.text } : false);

  const words = () => F.apply(VS.allWords(), f);
  const query = () => F.query(f);

  /* A list length worth keeping: a whole number of pages between one page
     and 600. Anything else (a stale save, a hand-edited record) is one page. */
  function validLimit(v) {
    if (typeof v !== "number" || !isFinite(v)) return PAGE;
    const clamped = Math.min(600, Math.max(PAGE, v));
    return Math.max(PAGE, Math.floor(clamped / PAGE) * PAGE);
  }
  /* Same filters as the list on screen: keep its length. A new query after
     a reload: the length saved with that exact signature, if sane. Else one
     page, exactly as a fresh visit today. Pure, so it can be pinned in tests. */
  function limitFor(q, lastQ, lastLimit, recLimit) {
    if (q === lastQ) return validLimit(lastLimit);
    return validLimit(recLimit);
  }
  VS._browse = Object.assign(VS._browse || {}, { limitFor, validLimit });
  const pickHref = (mode) => "#/pick/" + mode + (query() ? "?" + query() : "");
  const narrow = () => matchMedia("(max-width: 599px)").matches;

  /* The sticky hero key (≤1023px): a clone of the live hero CTA, shown
     once the real key leaves upward (rootMargin hysteresis so it cannot
     oscillate at the trigger edge). Rebindable — the settings-close strip
     redraw replaces the CTA node, so app.js calls this again to watch the
     live one. If the clone hides while focused, focus rescues to the real
     hero CTA instead of falling to <body>. */
  let utilMq = null, utilHandler = null;   // the phone-order watcher (mount/leave)
  let utilObs = null;   // hides the sticky clone while a utility row is being read
  function bindStickyCta(hostEl) {
    if (stickyObs) { stickyObs.disconnect(); stickyObs = null; }
    if (utilObs) { utilObs.disconnect(); utilObs = null; }
    if (stickyEl) { stickyEl.remove(); stickyEl = null; }
    const heroCta = VS.$(".today-cta");
    if (!heroCta || !window.IntersectionObserver) return;
    stickyEl = document.createElement("a");
    stickyEl.className = "today-cta-sticky";
    stickyEl.href = heroCta.href;
    stickyEl.innerHTML = heroCta.innerHTML;
    (hostEl || heroCta.closest(".page") || document.body).appendChild(stickyEl);
    let heroGone = false;
    const nearSet = new Set();
    const apply = () => {
      const show = heroGone && nearSet.size === 0;
      stickyEl.classList.toggle("is-show", show);
      if (!show && stickyEl.contains(document.activeElement)) heroCta.focus({ preventScroll: true });
    };
    stickyObs = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.target === heroCta) heroGone = !entry.isIntersecting && entry.boundingClientRect.top < 0;
      });
      apply();
    }, { rootMargin: "0px 0px -40px 0px" });
    stickyObs.observe(heroCta);
    // Hide while a utility row (or the list's end zone) is in the sticky
    // zone at the viewport foot: those rows must stay readable/tappable,
    // never covered. Zone height = sticky bottom offset + its height.
    const nearTargets = [...document.querySelectorAll(".reading-row, .community-row, .backup-row, .word-list > .btn")];
    const rows = document.querySelectorAll(".word-list > .word-row");
    if (rows.length) nearTargets.push(rows[rows.length - 1]);
    if (nearTargets.length) {
      utilObs = new IntersectionObserver((entries) => {
        entries.forEach((e) => { if (e.isIntersecting) nearSet.add(e.target); else nearSet.delete(e.target); });
        apply();
      }, { rootMargin: "0px 0px -161px 0px" });
      nearTargets.forEach((t) => utilObs.observe(t));
    }
    apply();
  }

  /* Phone order is DOM order: at ≤1023px the utility rows move after the
     library section (and back before it at ≥1024px), so the tab sequence
     and the visual sequence are the same sequence. Idempotent; focus
     inside a moved row is captured by identity and restored after. */
  function placeUtilities() {
    const lib = VS.$(".lib-section");
    if (!lib || !lib.parentElement) return;
    const parent = lib.parentElement;
    const utils = ["reading-row", "community-row", "backup-row"]
      .map((c) => parent.querySelector(":scope > ." + c)).filter(Boolean);
    if (!utils.length) return;
    const narrowNow = utilMq ? utilMq.matches : matchMedia("(max-width: 1023px)").matches;
    const chained = (seq) => seq.every((u, i) => i === 0 || seq[i - 1].nextElementSibling === u);
    const inPlace = narrowNow
      ? lib.nextElementSibling === utils[0] && chained(utils)
      : chained([...utils, lib]);
    if (inPlace) return;
    const ae = document.activeElement;
    const rescue = ae && utils.some((u) => u === ae || u.contains(ae)) ? ae : null;
    if (narrowNow) utils.forEach((u) => parent.appendChild(u));
    else utils.forEach((u) => lib.before(u));
    if (rescue) rescue.focus({ preventScroll: true });
  }

  /* Status has its own chips; the badge on Filters counts only the
     advanced filters hiding in the sheet. */
  const advanced = () => Object.keys(F.DEFAULTS)
    .filter((k) => !["q", "sort", "status"].includes(k) && f[k] && f[k] !== F.DEFAULTS[k]).length;

  /** Keep the address in step with the filters, without a new history entry. */
  function syncAddress() {
    const q = query();
    VS.replaceAddress("#/" + (q ? "?" + q : ""));
  }

  /* Browse state (decision 9): the scroll place and list length for this
     exact filter signature, so back, a tab return and a refresh land where
     the learner left off. scrollRestore computes its target as the anchor's
     document top PLUS dy, so dy is minus the anchor's viewport top at save:
     restoring puts the same row back at the same height on screen. The
     signature is read from the live filters, so a place saved after an
     in-session filter change lands under the new signature, not the old. */
  let browseScrollHandler = null, browseRestoreBusy = false, browsePendingRestore = false;
  const browseSig = () => {
    try { return VS.sessions && VS.sessions.sigBrowse ? VS.sessions.sigBrowse("library", { query: query() }) : null; }
    catch (e) { return null; }
  };
  const browseRecord = (sig) => {
    try { return sig && VS.sessions && VS.sessions.getBrowse ? VS.sessions.getBrowse(sig) : null; }
    catch (e) { return null; }
  };
  function captureBrowse() {
    if (!VS.sessions || !VS.sessions.scrollSave || browseRestoreBusy) return;
    const sig = browseSig();
    if (!sig) return;
    let anchor = null;
    if (window.scrollY > 0) {
      for (const el of VS.$$(".word-row")) {
        const r = el.getBoundingClientRect();
        if (r && r.bottom > 90 && r.top < window.innerHeight && el.dataset.id) {
          anchor = { sel: "data-id", key: el.dataset.id, dy: -Math.round(r.top) };
          break;
        }
      }
    }
    VS.sessions.scrollSave(sig, { y: window.scrollY, anchor, dy: anchor ? anchor.dy : 0, limit });
  }
  /* Trailing-edge capture (core/sessions.js): the last position is never
     dropped when scrolling stops inside the window. */
  const browseCapture = VS.sessions && VS.sessions.trailingCapture ? VS.sessions.trailingCapture(captureBrowse, 200) : null;
  if (browseCapture && VS.sessions.registerScrollCapture) VS.sessions.registerScrollCapture(browseCapture.flush);
  function browseThrottled() { if (browseCapture) browseCapture.call(); else captureBrowse(); }
  function browseFinder(anchor) {
    if (!anchor || anchor.sel !== "data-id" || anchor.key == null) return null;
    return document.querySelector('.word-row[data-id="' + CSS.escape(String(anchor.key)) + '"]');
  }

  function select(name, label, options) {
    return html`<label class="form-field"><span>${label}</span>
      <select data-filter="${name}">${options.map(([v, l]) => html`<option value="${v}" ${f[name] === v ? VS.raw("selected") : ""}>${l}</option>`)}</select></label>`;
  }
  function toggle(name, label) {
    return html`<label class="check"><input type="checkbox" data-filter="${name}" ${f[name] ? VS.raw("checked") : ""}><span>${label}</span></label>`;
  }

  /* Advanced filters: a sheet, because on a phone a 500px form would push
     the words off the screen. Filters apply to the list underneath while
     it is open; the footer shows how many words match. */
  function panel() {
    const all = VS.allWords();
    const types = [...new Set(all.map((w) => w.type))].sort();
    const levels = [...new Set(all.map((w) => w.level).filter(Boolean))].sort();
    const tags = VS.allTags();
    const n = words().length;
    return html`
      <dialog class="sheet filter-sheet" id="libPanel" aria-labelledby="filtersTitle">
        <div class="sheet-head">
          <h2 id="filtersTitle">Filters</h2>
          <button class="icon-btn" type="button" data-action="lib-panel-close" aria-label="Close filters">${icon("x")}</button>
        </div>
        <div class="sheet-body filter-body">
          <!-- Three steps instead of eleven controls at once: sort, the four everyday
               "show only" choices, then everything else behind one row. -->
          <div class="lib-panel-grid">
            ${select("sort", "Sort", Object.entries(F.SORTS))}
            ${tags.length ? select("tag", "Tag", [["all", "All tags"]].concat(tags.map((t) => [t.tag, "#" + t.tag + " (" + t.count + ")"]), [["none", "No tag"]])) : ""}
          </div>
          <p class="filter-group-title">Show only</p>
          <div class="lib-toggles">
            ${toggle("note", "With my notes")}
            ${toggle("tricky", "Tricky words")}
            ${toggle("trap", "Sound traps")}
            ${toggle("usage", "Usage traps")}
          </div>
          <details class="filter-more" ${["level", "type", "box", "added", "freq"].some((k) => f[k] !== "all") ? VS.raw("open") : ""}>
            <summary>${icon("chevron-right", "icon-sm filter-more-chev")} More filters</summary>
            <div class="lib-panel-grid">
              ${select("box", "Comes back in", [["all", "Any time"]].concat(F.BOXES.map((b, i) => [String(i), i ? b + " (step " + i + " of 6)" : "Not studied yet"])))}
              ${select("added", "Added", Object.entries(F.ADDED))}
              ${select("freq", "How common", [["all", "Any"], ["5", "Top 1,000"], ["4", "Top 3,000"], ["3", "Top 6,000"], ["2", "Top 12,000"], ["1", "Uncommon"], ["0", "Rare"]])}
              ${select("type", "Type", [["all", "All types"]].concat(types.map((t) => [t, t])))}
              ${levels.length ? select("level", "Level", [["all", "All levels"], ["A", "A1–A2"], ["B", "B1–B2"], ["C", "C1–C2"]].concat(levels.map((l) => [l, l]), [["none", "No level"]])) : ""}
            </div>
          </details>
        </div>
        <div class="sheet-foot filter-foot">
          <button class="btn btn-quiet" type="button" data-action="lib-clear" ${F.active(f) || f.q ? "" : VS.raw("disabled")}>Clear all</button>
          <button class="btn btn-primary" type="button" data-action="lib-panel-done">
            Show <span data-filter-count aria-live="polite">${n}</span> <span data-filter-noun>${n === 1 ? "word" : "words"}</span>
          </button>
        </div>
      </dialog>`;
  }

  /* What you can do with the list you're looking at. */
  function actions(list) {
    const n = list.length;
    const started = list.filter((w) => VS.store.status(w.id) !== "new").length;
    // Each way to practise says what it asks of you, so the choice is quick.
    const modes = [["cards", "Cards", "Flip and recall", "cards"], ["quiz", "Quiz", "Pick the answer", "quiz"],
      ["spell", "Spell", "Hear it, type it", "spell"], ["match", "Match", "Pair them up", "match"], ["write", "Use it", "In a sentence", "pen"]]
      .concat(VS.listen && VS.listen.supported ? [["speak", "Speak", "Say it aloud", "mic"]] : [])
      .filter(([m]) => !(m === "match" && n < 2));
    if (!n) return "";
    return html`
      <div class="lib-actions">
        <details class="lib-more">
          <summary class="btn lib-practise" aria-expanded="false">${icon("play", "icon-sm")}Practise ${icon("chevron-right", "icon-sm lib-chev")}</summary>
          <div class="lib-more-menu lib-modes-menu">
            <p class="lib-menu-head">Practise ${n === 1 ? "this word" : "these " + n + " words"}</p>
            <div class="lib-modes">
              ${modes.map(([m, l, hint, ico]) => html`<a class="lib-mode" href="${pickHref(m)}">
                <span class="lib-mode-ico">${icon(ico, "icon-sm")}</span><b>${l}</b><small>${hint}</small></a>`)}
            </div>
          </div>
        </details>
        <details class="lib-more">
          <summary class="btn lib-more-btn" aria-expanded="false" aria-label="More actions for this list">${icon("more", "icon-sm")}<span class="lib-more-label">More actions</span></summary>
          <div class="lib-more-menu">
            <p class="lib-menu-head">${VS.plural(n, "word")}</p>
            <a class="btn btn-quiet" href="#/share${query() ? "?" + query() : ""}">${icon("share", "icon-sm")} Share these words</a>
            <a class="btn btn-quiet" href="#/print/pick${query() ? "?" + query() : ""}">${icon("print", "icon-sm")} Print or PDF</a>
            <button class="btn btn-quiet" type="button" data-action="lib-export">${icon("book", "icon-sm")} Export CSV</button>
            <hr class="lib-menu-sep">
            ${started ? html`<button class="btn btn-quiet" type="button" data-action="lib-reset">${icon("review", "icon-sm")} Reset progress</button>` : ""}
            <button class="btn btn-danger-quiet" type="button" data-action="lib-delete">${icon("x", "icon-sm")} Delete ${VS.plural(n, "word")}</button>
          </div>
        </details>
      </div>`;
  }

  /* The tools are always here (P1): search, status chips, filters and the
     Practise menu render from the first word — even one word is a list
     worth searching, and hiding the tools made a small library a cliff. */

  function results() {
    const list = words();
    const desc = F.describe(f);
    const shown = list.slice(0, limit);
    return html`
      <div class="lib-bar">
        <p class="lib-count"><b>${VS.plural(list.length, "word")}</b>${desc ? html`<span class="lib-desc hint">${desc}</span>` : ""}</p>
        ${actions(list)}
      </div>
      ${list.length
        ? html`<div class="word-list">
            ${shown.map((w) => VS.ui.wordRow(w))}
            ${list.length > shown.length
              ? html`<button class="btn btn-block" type="button" data-action="lib-more">
                  Show ${Math.min(PAGE, list.length - shown.length)} more <span class="hint">· ${list.length - shown.length} left</span></button>`
              : ""}
          </div>`
        : html`<div class="empty"><h2>No words match</h2>
            <p>${VS.allWords().length ? "Try another search or clear the filters." : "Your library is empty."}</p>
            ${VS.allWords().length ? html`<button class="btn" type="button" data-action="lib-clear">Clear filters</button>`
              : html`<a class="btn btn-primary" href="#/add">${icon("plus")} Add words</a>`}</div>`}`;
  }

  /* Status is the everyday filter, so it stays on the page as a single
     scrollable row of chips — not a two-row form. */
  function statusChips(s) {
    const counts = { all: s.total, new: s.new, learning: s.learning, mastered: s.mastered, due: s.due, started: s.started };
    return html`
      <div class="chip-row" role="group" aria-label="Filter by status">
        ${Object.entries(F.STATUS)
          // An empty status is not a choice: hide it (unless it is the one chosen).
          // "Started" (learning + mastered) overlaps the two chips beside it: it lives in Filters.
          .filter(([v]) => v === "all" || (counts[v] && v !== "started") || f.status === v)
          .map(([v, l]) => html`
          <button class="chip" type="button" data-action="lib-status" data-value="${v}" aria-pressed="${f.status === v}">
            ${l}${v === "all" || counts[v] !== counts.all ? html`<span class="chip-n">${counts[v]}</span>` : ""}
          </button>`)}
      </div>`;
  }

  /* Thursday and Friday: the week's report is ready (core/week.js). */
  function weekReady() {
    const start = VS.week.reportDue();
    if (!start) return "";
    const last = start !== VS.week.range().start;
    return html`
      <div class="recall-strip week-ready">
        <a class="recall-strip-main week-ready-main" href="#/progress?start=${start}">
          <span class="week-ready-ico" aria-hidden="true">${icon("trophy")}</span>
          <span class="week-ready-copy"><b>${last ? "Last week's report" : "Your week is ready"}</b>
            <span class="hint">What you did, and one thing for next week.</span></span>
          <span class="week-ready-cta"><span class="week-ready-cta-label">Open your week</span>${icon("arrow-right", "icon-sm")}</span>
        </a>
      </div>`;
  }

  /* Progress lives in this browser: remind once a week to keep a copy.
     Ignore hides the reminder for a week, so it never nags every visit.
     A slim utility row, not a second hero. */
  function backupNudge() {
    const started = VS.store.totals().started;
    if (started < 20) return "";
    const last = VS.store.lastBackup();
    const days = last ? Math.round((new Date(VS.todayKey()) - new Date(last)) / 864e5) : Infinity;
    if (days < 7) return "";
    const ignored = VS.store.backupNudgeIgnored();
    const sinceIgnored = ignored ? Math.round((new Date(VS.todayKey()) - new Date(ignored)) / 864e5) : Infinity;
    if (sinceIgnored < 7) return "";
    return html`
      <div class="backup-row">
        <a class="backup-main" href="#/data">
          <span class="backup-ico">${icon("review", "icon-sm")}</span>
          <span class="backup-copy">
            <b>Back up your words</b>
            <span class="hint">${started} ${started === 1 ? "word" : "words"} · ${last ? days + " days ago" : "never backed up"}</span>
          </span>
          ${icon("arrow-right", "icon-sm backup-arrow")}
        </a>
        <button class="icon-btn backup-dismiss" type="button" data-action="backup-ignore" aria-label="Hide backup reminder for a week">${icon("x", "icon-sm")}</button>
      </div>`;
  }

  /* The community, in plain words: one labelled row, always on Home once
     the library has a word (never on the first-run screen) — every newcomer
     sees it and can join; there is no dismiss and no cooldown. Menu → The
     app → Community is the permanent second door. A quiet utility card, not
     a billboard: paper, neutral tile, one tonal Join. */
  function communityCard() {
    if (VS.store.totals().words < 1) return "";
    return html`
      <aside class="community-row" aria-labelledby="community-title">
        <span class="community-ico">${icon("whatsapp", "icon-sm")}</span>
        <span class="community-copy">
          <b id="community-title">The VOLISH community</b>
          <span class="hint">Updates and app talk on WhatsApp.</span>
        </span>
        <a class="btn btn-tonal community-join" href="${VS.COMMUNITY_URL}" target="_blank" rel="noopener">Join<span class="sr-only"> the VOLISH community on WhatsApp (opens in a new tab)</span>${icon("external", "icon-sm")}</a>
      </aside>`;
  }

  /* Desktop rail: the week at a glance, Quick 5, and the numbers that keep
     a learner going. Hidden on phones, where the hero already carries them. */
  function rail() {
    const week = VS.week.summary();
    const max = Math.max(1, ...week.days.map((d) => (d.row ? d.row.answered : 0)));
    const hist = VS.store.history();
    const answered = hist.reduce((n, r) => n + r.answered, 0);
    const right = hist.reduce((n, r) => n + r.right, 0);
    const t = VS.store.totals();
    const quickN = VS.store.quickWords(10).length;
    const quickReady = quickN >= 2;
    return html`
      <aside class="home-rail" aria-label="Your week and progress">
        <section class="rail-card">
          <div class="rail-head"><h2>This week</h2><a href="#/progress">Open</a></div>
          <ol class="rail-days" aria-label="Answers each day this week">
            ${week.days.map((d) => {
              const n = d.row ? d.row.answered : 0;
              const dayDate = new Date(d.date + "T12:00:00");
              const code = dayDate.toLocaleDateString("en-GB", { weekday: "short" }).slice(0, 2);
              const dayLong = dayDate.toLocaleDateString("en-GB", { weekday: "long" });
              return html`<li class="${d.today ? "is-today" : ""} ${d.future ? "is-future" : ""}" title="${n} answers">
                <span class="rail-bar"><i class="${n ? "" : "is-zero"}"${n ? VS.raw(` style="height:${Math.max(15, Math.round((n / max) * 100))}%"`) : ""}></i></span>
                <small><span aria-hidden="true">${code}</span><span class="sr-only">${dayLong}: ${VS.plural(n, "answer")}${d.today ? ", today" : ""}</span></small>
              </li>`;
            })}
          </ol>
          ${week.answers === 0
            ? html`<p class="rail-note">Study today and your week fills in.</p>`
            : html`<p class="rail-note"><b>${week.answers}</b> answers · <b>${week.studied}</b> ${week.studied === 1 ? "day" : "days"} studied</p>`}
          ${t.words || answered >= 30 ? html`<dl class="rail-stats">
            ${t.words ? html`<div><dt>Mastered</dt><dd class="rail-big">${t.mastered} / ${t.words}</dd></div>` : ""}
            ${answered >= 30 ? html`<div><dt>Accuracy</dt><dd>${VS.accuracyText(right, answered)}</dd></div>` : ""}
          </dl>` : ""}
        </section>
        ${quickReady ? html`
          <a class="rail-quick" href="#/quick">
            <span class="rail-quick-ico">${icon("bolt")}</span>
            <span class="rail-quick-copy"><b>5-minute review</b><small>Your ${VS.plural(quickN, "most important word")}, in five minutes.</small></span>
            ${icon("arrow-right", "icon-sm")}
          </a>` : ""}
      </aside>`;
  }

  /* One quiet capture bar: a word or phrase goes to the wallet, where the
     learner decides when (and how) it becomes a library word. The button
     names the destination — this box looks like the Add page's, but it parks
     the word for later instead of starting its lesson today. */
  function addBox() {
    const kept = walletWaiting();
    return html`
      <form class="quick-add is-compact" data-form="quick-add" data-capture="wallet" autocomplete="off">
        <div class="add-line">
          <span class="field field-xl">
            <input id="quickWord" dir="auto" placeholder="${narrow() ? "Save a word for later" : "Save a word or phrase for later"}"
              aria-label="A word or phrase — English or Arabic — to save to your wallet for later"
              spellcheck="false" autocapitalize="off" enterkeyhint="done"/>
          </span>
          <button class="btn btn-lg" type="submit" aria-label="Save this word in your wallet">${icon("plus", "icon-sm")}<span class="add-label">Save to wallet</span><span class="add-label-short">Save</span></button>
        </div>
        <p class="quick-wallet">
          <span>Save it here for later — English or Arabic. Add it to your words when you're ready.</span>
          ${kept ? html`<a href="#/wallet">${VS.plural(kept, "word")} waiting in your wallet ${icon("arrow-right", "icon-sm")}</a>` : ""}
        </p>
      </form>`;
  }

  /** Words held in the wallet that are not library words yet. */
  function walletWaiting() {
    return VS.store.wallet().filter((e) => !VS.findWord(e.word)).length;
  }

  /* A door to real reading on Today: Articles is one tap away, and
     the next article is named so the door is a place, not a slogan. */
  function readingRow() {
    const list = Array.isArray(window.VS_ARTICLES) ? window.VS_ARTICLES : [];
    if (!list.length) return "";
    const next = list.find((a) => !VS.store.articleIsRead(a.id)) || list[0];
    return html`
      <a class="reading-row" href="#/articles">
        <span class="reading-row-ico">${icon("read", "icon-sm")}</span>
        <span class="reading-row-copy">
          <b>Articles</b>
          <span class="hint">Next: ${next.title}</span>
        </span>
        ${icon("arrow-right", "icon-sm reading-row-go")}
      </a>`;
  }

  function updateFilterButton() {    const btn = VS.$('[data-action="lib-panel"]');
    if (!btn) return;
    btn.setAttribute("aria-expanded", String(panelOpen));
    const pill = VS.$("[data-filter-pill]", btn);
    const n = advanced();
    if (pill) { pill.textContent = n; pill.hidden = !n; }
  }

  function updatePanelCount() {
    const num = VS.$("[data-filter-count]");
    const noun = VS.$("[data-filter-noun]");
    if (num) num.textContent = words().length;
    if (noun) noun.textContent = words().length === 1 ? "word" : "words";
  }

  /* One sentence for the persistent live status (below): the visible
     count is rebuilt per keystroke inside #libResults, so announcements
     ride a node that is never replaced. */
  const countLine = () => {
    const d = F.describe(f);
    return VS.plural(words().length, "word") + (d ? " — " + d : "");
  };

  function refreshResults() {
    const box = VS.$("#libResults");
    if (box) box.innerHTML = String(results());
    const status = VS.$("[data-lib-status]");
    if (status) status.textContent = countLine();
  }

  VS.views.library = {
    title: () => "Library",

    start(p) {
      f = F.parse(p.query);
      // An emptied library shows the recovery card, which has no search
      // box to honour a stale query — drop it from the address instead
      // of letting ?q= ride along forever.
      if (!VS.allWords().length && query()) { f = F.parse(""); syncAddress(); }
      const q = query();
      const rec = browseRecord(browseSig());
      limit = limitFor(q, lastLimitQuery, limit, rec ? rec.limit : null);
      lastLimitQuery = q;
      browsePendingRestore = !!rec;
      panelOpen = false;
      scrollToList = !!p.query;
    },

    render() {
      const s = VS.store.statsFor(VS.allWords());
      const on = advanced();
      if (!s.total) {
        // A library emptied by hand, or a direct visit that skipped setup:
        // one compact way back in, not the old three-act marketing page.
        return html`
          <div class="page home-page view-enter">
            <section class="empty empty-home" aria-labelledby="emptyHomeTitle">
              <span class="empty-home-ico" aria-hidden="true">${icon("cards")}</span>
              <h1 id="emptyHomeTitle">Library</h1>
              <p>Your library is empty. Add your first word, or let VOLISH fill it with five complete cards for your level.</p>
              <div class="row empty-actions">
                <a class="btn btn-primary" href="#/add">${icon("plus")} Add a word</a>
                <button class="btn" type="button" data-action="seed-starters">${icon("sparkles")} Get 5 starter words</button>
              </div>
              <p class="hint">Starter cards are real words — edit or delete them like any other.</p>
            </section>
          </div>`;
      }
      return html`
        <div class="page home-page view-enter">
          <div class="home-grid">
            <div class="home-main">
              ${VS.today.strip(addBox())}
              ${weekReady()}
              ${readingRow()}
              ${communityCard()}
              ${backupNudge()}
              <section class="lib-section" aria-labelledby="libTitle">
                <header class="lib-head">
                  <div class="words-title">
                    <h2 id="libTitle">Your words</h2>
                    <p class="lib-stats"><b>${s.total}</b> words<span aria-hidden="true">·</span><b>${s.learning}</b> learning${s.mastered ? html`<span aria-hidden="true">·</span><b>${s.mastered}</b> mastered` : ""}</p>
                  </div>
                </header>

                <div class="lib-tools">
                  <div class="lib-search-row">
                    <label class="field">
                      ${icon("search", "icon-sm")}
                      <span class="sr-only">Search the library</span>
                      <input dir="auto" type="search" id="libSearch" value="${f.q}" placeholder="${narrow() ? "Search words" : "Search your words"}" autocomplete="off"
                             aria-label="Search English, Arabic, definitions, examples, tags and your notes"/>
                    </label>
                    <button class="btn lib-filter-btn" type="button" data-action="lib-panel" aria-expanded="${panelOpen}" aria-controls="libPanel" aria-label="Filters">
                      ${icon("settings", "icon-sm")}<span class="lib-filter-label">Filters</span><span class="pill" data-filter-pill ${on ? "" : VS.raw("hidden")}>${on}</span>
                    </button>
                  </div>
                  ${statusChips(s)}
                  ${panel()}
                </div>

                  <p class="sr-only" aria-live="polite" data-lib-status>${countLine()}</p>
                  <div id="libResults">${results()}</div>
              </section>
            </div>
            ${rail()}
          </div>
        </div>`;
    },

    mount(root) {
      if (stepsRO) { stepsRO.disconnect(); stepsRO = null; }
      if (stickyObs) { stickyObs.disconnect(); stickyObs = null; }
      if (stickyEl) { stickyEl.remove(); stickyEl = null; }
      if (utilMq && utilHandler) {
        if (utilMq.removeEventListener) utilMq.removeEventListener("change", utilHandler);
        else if (utilMq.removeListener) utilMq.removeListener(utilHandler);
        utilMq = null; utilHandler = null;
      }
      if (browseScrollHandler) { window.removeEventListener("scroll", browseScrollHandler); browseScrollHandler = null; }
      if (browseCapture) browseCapture.reset();
      browseScrollHandler = browseThrottled;
      window.addEventListener("scroll", browseScrollHandler, { passive: true });
      const restoring = browsePendingRestore;
      browsePendingRestore = false;
      // Arriving from a saved or shared filter link (or a tag tap): the list
      // is the destination, not the plan above it — unless this exact list
      // was left part-way down, in which case restore wins over the jump.
      if (scrollToList && !restoring) {
        scrollToList = false;
        const sec = VS.$(".lib-section", root);
        if (sec) requestAnimationFrame(() => sec.scrollIntoView({ behavior: "auto", block: "start" }));
      } else {
        scrollToList = false;
      }
      if (restoring && VS.sessions && VS.sessions.scrollRestore) {
        browseRestoreBusy = true;
        const done = () => { browseRestoreBusy = false; };
        try { Promise.resolve(VS.sessions.scrollRestore(browseSig(), browseFinder)).then(done, done); }
        catch (e) { done(); }
      }
      // Coming back from a word page: land the keyboard on the row that
      // opened it (VS.openWordCard left its id; consumed once, here).
      if (VS._wordReturnFocusId) {
        const rid = VS._wordReturnFocusId;
        VS._wordReturnFocusId = null;
        const rowBtn = VS.$('[data-action="word-open"][data-id="' + CSS.escape(String(rid)) + '"]', root);
        if (rowBtn) rowBtn.focus({ preventScroll: true });
      }
      const search = VS.$("#libSearch", root);
      if (search) {
        search.addEventListener("input", () => { f.q = search.value; limit = PAGE; lastLimitQuery = query(); syncAddress(); refreshResults(); });
        // Searching on a phone: bring the search row and its results up under
        // the app bar. The hero stays for browsing, but it must not sit between
        // the learner and a list that is updating as they type.
        search.addEventListener("focus", () => {
          if (!matchMedia("(max-width: 1023px)").matches) return;
          // Defer past the tap itself: scrolling during touchend delivery
          // moves the field out from under the finger and the tap lands
          // on <main> instead. Scroll only if search still holds focus.
          requestAnimationFrame(() => setTimeout(() => {
            if (document.activeElement !== search) return;
            const tools = VS.$(".lib-tools", root);
            if (!tools || tools.getBoundingClientRect().top < innerHeight * 0.4) return;
            tools.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
          }, 60));
        });
      }
      const add = VS.$("#quickWord", root);
      if (add) {
        VS.ui.watchKeyboard(add, { lookup: "Save" });
        VS.ui.watchDuplicate(add, add.closest(".add-line"), { wallet: true });
        // The highlighter grows under exactly what you type (shared: VS.ui.watchMark).
        VS.ui.watchMark(add);
        add.addEventListener("input", () => VS.spelling.cancel());      // a new word: the old question is gone
        // Draft-kept capture: typed text survives reloads and re-renders,
        // cleared the moment Save succeeds (submit handler below).
        add.addEventListener("input", () => {
          if (!VS.draft) return;
          VS.draft.touch(CAPTURE_KEY);
          if (add.value) VS.draft.set(CAPTURE_KEY, { text: add.value.slice(0, 200) });
          else VS.draft.del(CAPTURE_KEY);
        });
        if (VS.draft) VS.draft.load(CAPTURE_KEY, validateCapture).then((data) => {
          if (data && !add.value && !VS.draft.wasTouched(CAPTURE_KEY)) {
            add.value = data.text;
            add.dispatchEvent(new Event("input", { bubbles: true }));
          }
        });
      }
      const addForm = VS.$("[data-form='quick-add']", root);
      if (addForm) addForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const text = add.value.trim();
        if (!text) { add.focus(); return; }
        // Arabic typed: kept in the wallet as Arabic — its English word is
        // found when the learner makes it a word there (walletCapture).
        const fromArabic = VS.isArabicTyping(text);
        // Pasted a sentence? Let the learner tap the words they mean, and keep
        // the sentence. Arabic is a word (or a phrase), never that route.
        if (!fromArabic && text.split(/\s+/).length >= 5) {
          VS.toast("That looks like a sentence — pick the words you mean on the Add page.");
          VS.capture = { text, context: "", source: "" };
          location.hash = "#/add?tab=text";
          return;
        }
        // Today's box keeps the word in the wallet; the learner decides there
        // when (and how) it becomes a library word.
        const kept = await VS.walletCapture({ word: text, input: add, anchor: add.closest(".add-line") });
        if (!kept.ok) return;
        if (VS.draft) await VS.draft.del(CAPTURE_KEY);   // saved: the draft is spent (awaited — a racing load would resurrect it)
        VS.app.render();
        const again = VS.$("#quickWord");
        if (again) again.focus();
      });

      /* The practice row is one line. When it overflows, fade its edge so a
         half-visible chip reads as "scroll me", and stop fading at the end. */
      const steps = VS.$(".today-steps", root);
      if (steps) {
        const updateSteps = () => {
          const over = steps.scrollWidth > steps.clientWidth + 1;
          steps.classList.toggle("is-overflow", over);
          steps.classList.toggle("is-end", !over || steps.scrollLeft + steps.clientWidth >= steps.scrollWidth - 2);
        };
        updateSteps();
        steps.addEventListener("scroll", updateSteps, { passive: true });
        requestAnimationFrame(updateSteps);
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(updateSteps).catch(() => {});
        if (window.ResizeObserver) {
          stepsRO = new ResizeObserver(updateSteps);
          stepsRO.observe(steps);
        }
      }
      /* The phone sticky key (P1): a clone of the hero CTA that slides in
         once the hero key leaves upward, so the one action stays under
         the thumb on a long list. CSS shows it only at ≤1023px, and
         hides it from the keyboard while it is slid away. */
      bindStickyCta(root);
      placeUtilities();
      utilMq = matchMedia("(max-width: 1023px)");
      utilHandler = () => placeUtilities();
      if (utilMq.addEventListener) utilMq.addEventListener("change", utilHandler);
      else if (utilMq.addListener) utilMq.addListener(utilHandler);
      /* Same affordance for the status chips: the edge fades while there is
         another state off-screen, and clears once you reach "Due". */
      const chips = VS.$(".chip-row", root);
      if (chips) {
        const updateChips = () => {
          const over = chips.scrollWidth > chips.clientWidth + 1;
          chips.classList.toggle("is-overflow", over);
          chips.classList.toggle("is-end", !over || chips.scrollLeft + chips.clientWidth >= chips.scrollWidth - 2);
        };
        const revealChip = () => {
          const current = chips.querySelector('[aria-pressed="true"]');
          if (!current || chips.scrollWidth <= chips.clientWidth + 1) return;
          const box = chips.getBoundingClientRect();
          const item = current.getBoundingClientRect();
          if (item.left < box.left) chips.scrollLeft -= box.left - item.left + 16;
          else if (item.right > box.right) chips.scrollLeft += item.right - box.right + 16;
        };
        updateChips();
        chips.addEventListener("scroll", updateChips, { passive: true });
        requestAnimationFrame(() => { revealChip(); updateChips(); });
      }

      const panel = VS.$("#libPanel", root);
      if (panel) {
        if (panelOpen && !panel.open) panel.showModal();
        else if (!panelOpen && panel.open) panel.close();
        panel.addEventListener("close", () => {
          panelOpen = false;
          const btn = VS.$('[data-action="lib-panel"]', root);
          if (btn) btn.setAttribute("aria-expanded", "false");
          // Opening re-rendered the page and destroyed the invoker node
          // native focus-restore targets: if focus fell to <body>, put it
          // back on the Filters button explicitly.
          if (btn && document.activeElement === document.body) btn.focus({ preventScroll: true });
        });
        // A tap on the dimmed backdrop closes the sheet, like every native one.
        panel.addEventListener("click", (e) => { if (e.target === panel) panel.close(); });
      }
    },

    leave() {
      captureBrowse();
      if (browseCapture) browseCapture.cancel();
      if (browseScrollHandler) { window.removeEventListener("scroll", browseScrollHandler); browseScrollHandler = null; }
      if (stepsRO) { stepsRO.disconnect(); stepsRO = null; }
      if (stickyObs) { stickyObs.disconnect(); stickyObs = null; }
      if (stickyEl) { stickyEl.remove(); stickyEl = null; }
      if (utilMq && utilHandler) {
        if (utilMq.removeEventListener) utilMq.removeEventListener("change", utilHandler);
        else if (utilMq.removeListener) utilMq.removeListener(utilHandler);
        utilMq = null; utilHandler = null;
      }
    },

    actions: {
      "lib-panel"() { panelOpen = true; VS.app.render(); },
      "lib-panel-close"() {
        const p = VS.$("#libPanel");
        if (p && p.open) p.close(); else { panelOpen = false; VS.app.render(); }
      },
      "lib-panel-done"() {
        const p = VS.$("#libPanel");
        if (p && p.open) p.close(); else { panelOpen = false; VS.app.render(); }
      },
      "lib-status"(el) { f.status = el.dataset.value; limit = PAGE; lastLimitQuery = query(); syncAddress(); VS.app.render(); },
      "lib-clear"() { f = F.parse(""); limit = PAGE; lastLimitQuery = query(); panelOpen = false; syncAddress(); VS.app.render(); },
      "lib-more"() {
        // The button node is replaced by the refresh: keep keyboard focus
        // alive — back on the new Show more, or on the first new row's
        // open button when the list just ran out.
        const hadFocus = !!(document.activeElement && document.activeElement.dataset
          && document.activeElement.dataset.action === "lib-more");
        const prevLimit = limit;
        limit += PAGE; refreshResults(); captureBrowse();
        if (!hadFocus) return;
        const row = VS.$$(".word-row")[prevLimit];
        const target = VS.$('[data-action="lib-more"]') || (row && row.querySelector(".word-row-open"));
        if (target) target.focus({ preventScroll: true });
        bindStickyCta();   // the list-end zone moved: re-observe its new edge
      },
      "lib-export"() { VS.exportCSV(words(), query() ? "list" : "library"); },
      "backup-ignore"() {
        VS.store.ignoreBackupNudge();
        VS.toast("Hidden for a week. We'll remind you again next week.");
        VS.app.render();
      },
      "seed-starters"() {
        if (!VS.profileSet()) { location.hash = "#/start"; return; }
        const result = VS.seedStarters(VS.myLevel());
        if (!result || !result.added.length) {
          VS.toast("Your starter words are already in your library.");
          return;
        }
        VS.app.render();
        VS.toast(`${result.added.length} starter words are ready.`);
      },
      "lib-reset": async () => {
        const ids = words().filter((w) => VS.store.status(w.id) !== "new").map((w) => w.id);
        if (!ids.length) return;
        const yes = await VS.confirm({
          title: `Reset progress for ${VS.plural(ids.length, "word")}?`,
          body: "These words will start again as new. Your notes and sentences stay.",
          confirmLabel: "Reset progress",
        });
        if (!yes) return;
        const snap = VS.store.snapshot(ids);
        VS.store.resetWords(ids);
        VS.app.render();
        VS.toast("Progress reset for " + VS.plural(ids.length, "word") + ".", { label: "Undo", run: () => { VS.store.restore(snap); VS.app.render(); } });
      },
      "lib-delete": async () => {
        const ids = words().map((w) => w.id);
        if (!ids.length) return;
        // The whole library, or a big part of it, goes only after a backup file —
        // the same gate as Start over (#/reset). Small deletes keep one confirm + Undo.
        const total = VS.allWords().length;
        const big = ids.length > 20 || (ids.length === total && total >= 10);
        const yes = await VS.confirm({
          title: `Delete ${VS.plural(ids.length, "word")}?`,
          body: big
            ? "This deletes their progress, notes and sentences. We save a backup first, so you can bring them back."
            : "This deletes their progress, notes and sentences.",
          confirmLabel: big ? "Save a backup and delete" : "Delete",
        });
        if (!yes) return;
        if (big) {
          try { await VS.backup.save(); }
          catch (err) { if (!(err && err.name === "AbortError")) VS.toast(VS.backup.errorText(err)); return; }
        }
        const snap = VS.store.snapshot(ids);
        VS.store.deleteUserWords(ids);
        VS.app.render();
        VS.toast(VS.plural(ids.length, "word") + " deleted.", { label: "Undo", run: () => { VS.store.restore(snap); VS.app.render(); } });
      },
    },

    keys(e) {
      if (e.key === "/" && VS.$("#libSearch")) { e.preventDefault(); VS.$("#libSearch").focus(); }
      else if (e.key === "n") { e.preventDefault(); VS.$("#quickWord").focus(); }   // n = new word
    },
  };

  // The settings-close strip redraw (app.js) replaces the hero CTA node:
  // it rebinds the sticky clone through here so the observer watches the
  // live key, not a detached tree.
  VS.views.library._bindSticky = bindStickyCta;

  // A word just filled in by auto-fill: show its details in the list.
  VS.autofill.onFill(() => { if (VS.app.current() === "library") refreshResults(); });

  // Selects and checkboxes in the filter sheet (one listener for the app).
  // While the sheet is open, changing a filter updates the list underneath
  // and the live result count — it must not re-render the page and close it.
  document.addEventListener("change", (e) => {
    const name = e.target.dataset && e.target.dataset.filter;
    if (!name || VS.app.current() !== "library") return;
    f[name] = e.target.type === "checkbox" ? (e.target.checked ? "1" : "") : e.target.value;
    limit = PAGE;
    lastLimitQuery = query();
    syncAddress();
    const panel = VS.$("#libPanel");
    if (panel && panel.open) {
      refreshResults();
      updateFilterButton();
      updatePanelCount();
    } else {
      VS.app.render();
    }
  });

  /* The two menus in the word list ("Practise" / "More") are <details>
     elements: only one may be open, and a tap anywhere else closes it.
     Without this, opening the second leaves the first floating over the list. */
  document.addEventListener("click", (e) => {
    if (VS.app.current() !== "library") return;
    if (e.target.closest(".lib-more-menu")) {
      const menu = e.target.closest(".lib-more");
      if (menu) menu.open = false;
      return;
    }
    const summary = e.target.closest(".lib-more > summary");
    if (summary) {
      const mine = summary.parentElement;
      VS.$$(".lib-more[open]").forEach((d) => { if (d !== mine) d.open = false; });
      return;
    }
    VS.$$(".lib-more[open]").forEach((d) => { d.open = false; });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || VS.app.current() !== "library") return;
    const open = VS.$$(".lib-more[open]");
    if (!open.length) return;
    const summary = open[0].querySelector(":scope > summary");
    open.forEach((d) => { d.open = false; });
    if (summary) summary.focus();   // Escape returns focus to the trigger it opened from
  });

  /* Open the menu upwards when the button is near the bottom of a short
     screen (landscape phones), so it never runs under the tab bar. If even
     that side is too short, cap the menu and let it scroll. */
  document.addEventListener("toggle", (e) => {
    const d = e.target;
    if (!d.matches || !d.matches(".lib-more")) return;
    // aria-expanded tracks every close path (summary click, item click,
    // outside click, Escape) through this one event.
    const summary = d.querySelector(":scope > summary");
    if (summary) summary.setAttribute("aria-expanded", String(d.open));
    if (!d.open) return;
    const menu = d.querySelector(".lib-more-menu");
    if (!menu) return;
    menu.style.maxHeight = "";
    const head = d.getBoundingClientRect();
    const height = menu.getBoundingClientRect().height;
    const bar = document.querySelector(".app-bar");
    const tabs = document.querySelector(".tab-bar");
    const topEdge = bar ? bar.getBoundingClientRect().bottom : 0;
    const tabBox = tabs ? tabs.getBoundingClientRect() : null;
    const bottomEdge = tabBox && tabBox.height > 0 && tabBox.top < innerHeight ? tabBox.top : innerHeight;
    const roomBelow = bottomEdge - head.bottom - 12;
    const roomAbove = head.top - topEdge - 12;
    const up = height > roomBelow && roomAbove > roomBelow;
    d.classList.toggle("is-up", up);
    const room = up ? roomAbove : roomBelow;
    if (height > room) menu.style.maxHeight = Math.max(48, room) + "px";
  }, true);
})();
