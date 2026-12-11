/* views/library.js — the Library: every word you keep, and what to do with it.
   ------------------------------------------------------------------
   Its own page at #/library (Home is the dashboard, views/home.js).

   Top to bottom: the title and the numbers, one row of status tabs, the
   tools (search below 1024px, Filters, Sort), then the words as a table —
   word · meaning and example · level · type · frequency · status — with a
   footer that says how many are showing and loads more.

   Search English, Arabic, definitions, examples, tags and your notes.
   Filter by status, level, type, memory box, when you added it, how common
   it is, tag, notes, tricky words, sound and usage traps; sort nine ways.
   Then act on exactly that list: practise it, print it, export it, reset
   it, or delete it.

   The filters live in the address (#/library?status=learning&tag=IELTS),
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

  /* Status has its own tabs; the badge on Filters counts only the advanced
     filters hiding in the sheet. */
  const advanced = () => Object.keys(F.DEFAULTS)
    .filter((k) => !["q", "sort", "status"].includes(k) && f[k] && f[k] !== F.DEFAULTS[k]).length;

  /** Keep the address in step with the filters, without a new history entry. */
  function syncAddress() {
    const q = query();
    VS.replaceAddress("#/library" + (q ? "?" + q : ""));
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
      for (const el of VS.$$(".lib-row")) {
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
    return document.querySelector('.lib-row[data-id="' + CSS.escape(String(anchor.key)) + '"]');
  }

  function select(name, label, options) {
    return html`<label class="form-field"><span>${label}</span>
      <select data-filter="${name}">${options.map(([v, l]) => html`<option value="${v}" ${f[name] === v ? VS.raw("selected") : ""}>${l}</option>`)}</select></label>`;
  }
  function toggle(name, label) {
    return html`<label class="check"><input type="checkbox" data-filter="${name}" ${f[name] ? VS.raw("checked") : ""}><span>${label}</span></label>`;
  }

  /* The sort control's display names: the comp's "Recently added" first,
     the rest following the app's own words. */
  const SORT_LABELS = Object.assign({}, F.SORTS, { newest: "Recently added", oldest: "Oldest first" });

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
            ${select("sort", "Sort", Object.entries(SORT_LABELS))}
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

  /* What you can do with the list you're looking at. Practise is the one
     obvious door; everything else (share, print, export, reset, delete)
     lives behind the quiet dots beside it. */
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
        <details class="lib-more lib-practise-more">
          <summary class="btn lib-practise" aria-expanded="false">${icon("play", "icon-sm")}Practise ${icon("chevron-right", "icon-sm lib-chev")}</summary>
          <div class="lib-more-menu lib-modes-menu">
            <p class="lib-menu-head">Practise ${n === 1 ? "this word" : "these " + n + " words"}</p>
            <div class="lib-modes">
              ${modes.map(([m, l, hint, ico]) => html`<a class="lib-mode" href="${pickHref(m)}">
                <span class="lib-mode-ico">${icon(ico, "icon-sm")}</span><b>${l}</b><small>${hint}</small></a>`)}
            </div>
          </div>
        </details>
        <details class="lib-more lib-more-actions">
          <summary class="icon-btn lib-more-btn" aria-expanded="false" aria-label="More actions for this list" title="More actions">${icon("more", "icon-sm")}</summary>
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

  /* The tools are always here (P1): status tabs, search, filters and
     Practise render from the first word. */
  function results() {
    const list = words();
    const desc = F.describe(f);
    const shown = list.slice(0, limit);
    if (!list.length) {
      return html`<div class="empty lib-empty"><h2>No words match</h2>
        <p>${VS.allWords().length ? "Try another search or clear the filters." : "Your library is empty."}</p>
        ${VS.allWords().length ? html`<button class="btn" type="button" data-action="lib-clear">Clear filters</button>`
          : html`<a class="btn btn-primary" href="#/add">${icon("plus")} Add words</a>`}</div>`;
    }
    return html`
      <div class="lib-table">
        <div class="lib-table-head" aria-hidden="true">
          <span>Word</span><span>Meaning and example</span><span>Level</span><span>Type</span><span>Frequency</span><span>Status</span><span></span>
        </div>
        ${shown.map((w) => VS.ui.libraryWordRow(w))}
        <div class="lib-table-foot">
          <p>Showing <b>${shown.length}</b> of <b>${list.length}</b>${desc ? html` <span class="hint">· ${desc}</span>` : ""}</p>
          ${list.length > shown.length
            ? html`<button class="lib-load-more" type="button" data-action="lib-more">Load more<span class="hint"> · ${list.length - shown.length} left</span></button>`
            : ""}
        </div>
      </div>`;
  }

  /* Status is the everyday filter, so it stays on the page as one row of
     tabs — All, New, Learning, Mastered (and Due when anything is due). */
  function statusTabs(s) {
    const counts = { all: s.total, new: s.new, learning: s.learning, mastered: s.mastered, due: s.due };
    const order = ["all", "new", "learning", "mastered", "due"];
    return html`
      <div class="lib-tabs" role="group" aria-label="Filter by status">
        ${order
          .filter((v) => v !== "due" || counts[v] || f.status === "due")
          .map((v) => html`
          <button class="lib-tab" type="button" data-action="lib-status" data-value="${v}" aria-pressed="${f.status === v}">
            <span>${F.STATUS[v]}</span><span class="lib-tab-n">${counts[v]}</span>
          </button>`)}
      </div>`;
  }

  function updateFilterButton() {
    const btn = VS.$('[data-action="lib-panel"]');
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
    const acts = VS.$("#libActions");
    if (acts) acts.innerHTML = String(actions(words()));
    const status = VS.$("[data-lib-status]");
    if (status) status.textContent = countLine();
  }

  VS.views.library = {
    title: () => "Library",

    start(p) {
      f = F.parse(p.query);
      // An emptied library has no list to honour a stale query — drop it
      // from the address instead of letting ?q= ride along forever.
      if (!VS.allWords().length && query()) { f = F.parse(""); syncAddress(); }
      const q = query();
      const rec = browseRecord(browseSig());
      limit = limitFor(q, lastLimitQuery, limit, rec ? rec.limit : null);
      lastLimitQuery = q;
      browsePendingRestore = !!rec;
      panelOpen = false;
    },

    render() {
      const s = VS.store.statsFor(VS.allWords());
      const on = advanced();
      if (!s.total) {
        // A library emptied by hand, or a direct visit that skipped setup:
        // one compact way back in, not a marketing page.
        return html`
          <div class="page lib-page view-enter">
            <header class="lib-page-head">
              <div class="lib-page-title"><h1 id="libTitle">Library</h1><p class="lib-subtitle">Your library is empty</p></div>
              <div class="lib-page-actions"><a class="btn btn-primary lib-add" href="#/add">${icon("plus", "icon-sm")} Add words</a></div>
            </header>
            <section class="empty empty-home" aria-labelledby="emptyHomeTitle">
              <span class="empty-home-ico" aria-hidden="true">${icon("cards")}</span>
              <h2 id="emptyHomeTitle">Start with five words</h2>
              <p>Add your first word, or let VOLISH fill your library with five complete cards for your level.</p>
              <div class="row empty-actions">
                <a class="btn btn-primary" href="#/add">${icon("plus")} Add a word</a>
                <button class="btn" type="button" data-action="seed-starters">${icon("sparkles")} Get 5 starter words</button>
              </div>
              <p class="hint">Starter cards are real words — edit or delete them like any other.</p>
            </section>
          </div>`;
      }
      return html`
        <div class="page lib-page view-enter">
          <header class="lib-page-head">
            <div class="lib-page-title">
              <h1 id="libTitle">Library</h1>
              <p class="lib-subtitle"><b>${s.total}</b> ${s.total === 1 ? "word" : "words"}<span aria-hidden="true"> · </span><b>${s.learning}</b> learning${s.mastered ? html`<span aria-hidden="true"> · </span><b>${s.mastered}</b> mastered` : ""}</p>
            </div>
            <div class="lib-page-actions">
              <div id="libActions">${actions(words())}</div>
              <a class="btn btn-primary lib-add" href="#/add">${icon("plus", "icon-sm")} Add words</a>
            </div>
          </header>

          <section class="lib-section" aria-labelledby="libTitle">
            <div class="lib-controls">
              ${statusTabs(s)}
              <div class="lib-toolbar-end">
                <button class="btn lib-filter-btn" type="button" data-action="lib-panel" aria-expanded="${panelOpen}" aria-controls="libPanel" aria-label="Filters">
                  ${icon("settings", "icon-sm")}<span class="lib-filter-label">Filters</span><span class="pill" data-filter-pill ${on ? "" : VS.raw("hidden")}>${on}</span>
                </button>
                <label class="lib-sort-field"><span>Sort:</span>
                  <select data-filter="sort" aria-label="Sort the list">
                    ${Object.entries(SORT_LABELS).map(([v, l]) => html`<option value="${v}" ${f.sort === v ? VS.raw("selected") : ""}>${l}</option>`)}
                  </select>
                </label>
              </div>
            </div>

            <div class="lib-tools">
              <label class="field lib-search-field">
                ${icon("search", "icon-sm")}
                <span class="sr-only">Search the library</span>
                <input dir="auto" type="search" id="libSearch" value="${f.q}" placeholder="Search your words" autocomplete="off"
                       aria-label="Search English, Arabic, definitions, examples, tags and your notes"/>
              </label>
            </div>
            ${panel()}

            <p class="sr-only" aria-live="polite" data-lib-status>${countLine()}</p>
            <div id="libResults">${results()}</div>
          </section>
        </div>`;
    },

    mount(root) {
      if (browseScrollHandler) { window.removeEventListener("scroll", browseScrollHandler); browseScrollHandler = null; }
      if (browseCapture) browseCapture.reset();
      browseScrollHandler = browseThrottled;
      window.addEventListener("scroll", browseScrollHandler, { passive: true });
      const restoring = browsePendingRestore;
      browsePendingRestore = false;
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
        // alive — back on the new Load more, or on the first new row's
        // open button when the list just ran out.
        const hadFocus = !!(document.activeElement && document.activeElement.dataset
          && document.activeElement.dataset.action === "lib-more");
        const prevLimit = limit;
        limit += PAGE; refreshResults(); captureBrowse();
        if (!hadFocus) return;
        const row = VS.$$(".lib-row")[prevLimit];
        const target = VS.$('[data-action="lib-more"]') || (row && row.querySelector(".lib-row-open"));
        if (target) target.focus({ preventScroll: true });
      },
      "lib-export"() { VS.exportCSV(words(), query() ? "list" : "library"); },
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
      const search = VS.$("#libSearch");
      if (e.key === "/" && search && search.offsetParent !== null) { e.preventDefault(); search.focus(); }
      else if (e.key === "n") { e.preventDefault(); location.hash = "#/add"; }   // n = new word
    },
  };

  // A word just filled in by auto-fill: show its details in the list.
  VS.autofill.onFill(() => { if (VS.app.current() === "library") refreshResults(); });

  // Selects and checkboxes in the filter sheet (one listener for the app).
  // While the sheet is open, changing a filter updates the list underneath
  // and the live result count — it must not re-render the page and close it.
  // The toolbar's Sort is outside the sheet: refresh the list in place so
  // the select keeps focus.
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
      refreshResults();
      updateFilterButton();
    }
  });

  /* The menus in the page ("Practise" / "More") are <details> elements:
     only one may be open, and a tap anywhere else closes it. Without this,
     opening the second leaves the first floating over the list. */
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
