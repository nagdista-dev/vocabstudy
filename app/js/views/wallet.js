/* views/wallet.js — words saved for later, filed in folders.
   ------------------------------------------------------------------
   A learner's pocket of slips, not a second library. Words arrive three
   ways: typed into the pocket ("save it for later" — English or Arabic,
   Arabic kept exactly as written), kept from a word card while reading
   with the sentence that made them tap, or sent by a friend. Nothing here
   is studied or scheduled until the learner chooses one of two doors on a
   slip: Make with AI (Add → With AI for English, Add → From Arabic for an
   Arabic slip, the sentence and the Arabic carried into the prompt) or Add
   now (the library, or the Add form when Auto-fill is off). The word leaves
   when it is added.

   Folders are a filing cabinet, not a second wallet: General is where quick
   saves land, Shared is where a friend's words land, and the learner can
   make more (a film, a book, work) and move slips between them. A word still
   exists once in the whole wallet. The chosen folder lives in the address
   (#/wallet?folder=film), so it survives a refresh and can be linked.

   The page has its own shape — a pocket on the desk and the slips it holds —
   but it is built from the app's parts and tokens. Colour only where it
   means something: the accent on actions, the highlighter on the word
   inside its sentence (the learner's memory).

   The wallet is content, not progress (core/store.js): it and its folders
   survive Reset progress, travel in the backup, and merge by word. Removing
   one is a loss, so it carries an Undo; clearing a folder asks first and
   touches only that folder. */
(function () {
  "use strict";
  const { html, icon } = VS;

  const st = {
    q: "",                 // the search box
    sentence: false,       // whether "where you met it" is open
    folder: "all",         // "all" or a folder id
    draft: "",             // the pocket's typed word, kept across folder switches
    draftSentence: "",     // …and its optional sentence
    createName: "",        // the New folder field in the sheet
    createError: "",
    rename: "",            // the folder id being renamed in the sheet
    renameName: "",
    renameError: "",
    moveId: "",            // the slip being moved
    moveIds: [],           // every slip the move sheet holds (one or many)
    sort: "new",           // in-memory slip order: newest | oldest | A–Z
    qf: "all",             // in-memory quick filter: all | en | ar | sentence | meaning
    destOverride: "",      // the pocket's chosen "Saving to" folder ("" = current folder)
    selIds: new Set(),     // slips ticked for a bulk action
  };

  const folders = () => VS.store.walletFolders();
  const folderName = (id) => VS.store.walletFolderName(id);
  const folderHref = (id) => "#/wallet" + (id && id !== "all" ? "?folder=" + encodeURIComponent(id) : "");

  /* The search in the address (decision 12): #/wallet?folder=…&q=…, capped
     at 120 characters. "All" stays implicit, exactly as folderHref writes
     it, and an empty search is left out — so a folder chip link (which
     carries no q) clears the search by arriving, as it always cleared it
     in the module. Pure, so the URL shape can be pinned in tests. */
  function walletQUrl(folder, q) {
    const parts = [];
    if (folder && folder !== "all") parts.push("folder=" + encodeURIComponent(folder));
    const term = String(q || "").slice(0, 120);
    if (term) parts.push("q=" + encodeURIComponent(term));
    return "#/wallet" + (parts.length ? "?" + parts.join("&") : "");
  }
  function parseWalletQ(query) {
    let folder = "all", q = "";
    try {
      const sp = new URLSearchParams(String(query || "").replace(/^\?/, ""));
      folder = sp.get("folder") || "all";
      q = (sp.get("q") || "").slice(0, 120);
    } catch (e) { /* an unreadable query is no folder and no search */ }
    return { folder, q };
  }
  VS._browse = Object.assign(VS._browse || {}, { walletQUrl, parseWalletQ });
  let walletQTimer = null;
  /* The search last WRITTEN to the address (typed searches land there only
     when the 300ms debounce fires). The browse signature keys on this, not
     on the live st.q: a place captured inside the debounce window must land
     under the signature return navigation (URL / tab lastUrl, which never
     saw the unlanded search) will compute — keyed on st.q it would orphan
     the record. Kept in sync at every wallet URL write below. */
  let qInUrl = "";
  let browseScrollHandler = null, browseRestoreBusy = false, browsePendingRestore = false, browsePendingSig = null;
  const validFolder = (id) => id === "all" || !!VS.store.walletFolder(id);
  const destId = () => (st.folder === "all" ? "general" : st.folder);
  /* The pocket's destination: the learner's explicit pick wins over the
     folder on screen, across folder switches; a pick whose folder has gone
     falls back silently to destId(). */
  const effectiveDest = () =>
    st.destOverride && st.destOverride !== "all" && VS.store.walletFolder(st.destOverride)
      ? st.destOverride : destId();
  const effectiveDestName = () => folderName(effectiveDest());
  const arNameAttrs = (t) => (VS.isArabicTyping(t) ? VS.raw('lang="ar" dir="rtl"') : "");
  let folderRO = null;            // watches the chip row for the edge fade
  let walletKeyHandler = null;    // "/" and Esc-in-search, removed on leave
  let walletRootEl = null;        // the mount root holding walletChange, removed on leave

  /* Clear the search now, not after the debounce: the timer dies, the module
     and URL searches empty together, and the address is rewritten at once. */
  function syncClearSearch() {
    if (walletQTimer) { clearTimeout(walletQTimer); walletQTimer = null; }
    st.q = "";
    qInUrl = "";
    VS.replaceAddress(VS.cleanPath() + walletQUrl(st.folder, ""));
  }

  /* Delegated change for the native controls (sort, pocket destination,
     slip checkboxes): update state, re-render, put focus back where it was. */
  function walletChange(e) {
    const t = e.target;
    if (!t || !t.closest) return;
    const cb = t.closest(".wallet-select");
    if (cb) {
      const id = cb.dataset.id;
      if (cb.checked) st.selIds.add(id); else st.selIds.delete(id);
      VS.app.render();
      const again = document.querySelector(`.wallet-select[data-id="${CSS.escape(id)}"]`);
      if (again) again.focus({ preventScroll: true });
      return;
    }
    if (t.closest("[data-wallet-sort]")) {
      st.sort = t.value;
      VS.app.render();
      const again = document.querySelector("[data-wallet-sort]");
      if (again) again.focus({ preventScroll: true });
      return;
    }
    if (t.closest("[data-wallet-dest]")) {
      st.destOverride = t.value;
      VS.app.render();
      const again = document.querySelector("[data-wallet-dest]");
      if (again) again.focus({ preventScroll: true });
    }
  }

  /* Quick filters, classified over the folder list on screen. */
  const QF_DEFS = [
    ["all", "All"], ["en", "English"], ["ar", "Arabic"],
    ["sentence", "With sentence"], ["meaning", "With meaning"],
  ];
  function qfMatch(e, key) {
    const arabic = VS.isArabicTyping(e.word);
    if (key === "en") return !arabic;
    if (key === "ar") return arabic;
    if (key === "sentence") return !!String(e.sentence || "").trim();
    if (key === "meaning") return !arabic && !!e.definition;
    return true;
  }
  function qfCounts(list) {
    const counts = {};
    QF_DEFS.forEach(([key]) => {
      counts[key] = list.filter((e) => qfMatch(e, key)).length;
    });
    return counts;
  }
  /* The slips on screen: folder list, then quick filter, then sort. The
     folder list is newest first; oldest reverses it, A–Z orders by the word
     itself (Arabic words by their own text). */
  function computeViewList(list) {
    const view = list.filter((e) => qfMatch(e, st.qf));
    if (st.sort === "old") return view.slice().reverse();
    if (st.sort === "az") {
      return view.slice().sort((a, b) =>
        String(a.word || "").localeCompare(String(b.word || ""), undefined, { sensitivity: "base" }));
    }
    return view;
  }
  function selectedEntries() {
    return snapshot().all.filter((e) => st.selIds.has(e.id));
  }

  /** The kept sentence with the kept word highlighted, the way a teacher
      would underline it. Falls back to the plain sentence when the form
      in the sentence is too different to find. */
  function sentence(e) {
    const hit = VS.findIn({ word: e.word }, e.sentence, true);
    if (!hit) return html`${e.sentence}`;
    return html`${hit.before}<mark class="mark">${hit.answer}</mark>${hit.after}`;
  }

  /** Put a looked-up English meaning on a slip that is already on screen. */
  function paintDefinition(id, definition) {
    if (!definition) return;
    const slip = document.querySelector(`.wallet-slip[data-id="${CSS.escape(id)}"]`);
    if (!slip) return;
    const chip = slip.querySelector(".wallet-status-chip");
    if (chip) chip.remove();
    const had = slip.querySelector(".wallet-def");
    if (had) { had.textContent = definition; return; }
    const head = slip.querySelector(".wallet-slip-head");
    if (head) head.insertAdjacentHTML("afterend", String(html`
      <div class="wallet-meaning">
        <p class="wallet-def-label">Meaning</p>
        <p class="wallet-def">${definition}</p>
      </div>`));
  }

  /**
   * Keep a word — the one door used by the wallet's pocket and Today's
   * compact add box. Arabic is not a lookup: it is a slip in its own right,
   * saved exactly as the learner wrote it. The English comes later, through
   * Make with AI or Add now, both of which open Add → From Arabic. English
   * gets its English definition looked up quietly afterwards (Auto-fill on,
   * online only); the sense's Arabic is stored silently for the word card.
   * `folder` is optional: a shared word defaults to Shared, everything else
   * to General. Returns { ok, entry, word, reason }; every message is shown
   * here so both boxes speak the same way.
   */
  VS.walletCapture = async function (fields) {
    const f = fields || {};
    const input = f.input || null;
    let word = String(f.word || "").trim().replace(/\s+/g, " ");
    if (!word) { if (input) input.focus(); return { ok: false, reason: "empty" }; }
    const typedArabic = VS.isArabicTyping(word) ? word : "";
    const r = VS.store.walletAdd(word, f.sentence || "", f.source || "", typedArabic ? "ar" : (f.kind || ""), typedArabic, f.folder || "");
    if (r.inLibrary) {
      VS.toast(`“${VS.cap(word)}” is already in your words.`);
      return { ok: false, reason: "library", word };
    }
    if (r.existed) {
      // The same English word kept earlier: the Arabic typed now still belongs to it.
      if (typedArabic) {
        VS.store.walletSetArabic(r.entry.id, typedArabic);     // the store keeps the first Arabic it was given
      }
      VS.toast(`“${VS.cap(r.entry.word)}” is already saved in your wallet.`);
      return { ok: false, reason: "wallet", entry: r.entry, word };
    }
    if (!r.ok) return { ok: false, reason: "bad", word };
    VS.sfx.play("pop");
    VS.toast(`“${VS.cap(r.entry.word)}” saved to your wallet.`, {
      label: "Undo",
      run: () => { VS.store.walletRemove(r.entry.id); VS.app.render(); },
    });
    // The meaning fills in by itself, unless Auto-fill is off (nothing leaves the device).
    if (!typedArabic && VS.autofill.enabled() && navigator.onLine) {
      VS.autofill.senses(r.entry.word, f.sentence || "").then((senses) => {
        const m = (senses || [])[0];
        if (!m) return;
        if (m.definition) VS.store.walletSetDefinition(r.entry.id, m.definition);
        if (m.arabic) VS.store.walletSetArabic(r.entry.id, m.arabic);
        if (m.definition) paintDefinition(r.entry.id, m.definition);
      }).catch(() => {});
    }
    return { ok: true, entry: r.entry, word: r.entry.word };
  };

  /** How a kept word came in, said in the slip's voice. */
  function sourceLead(kind) {
    if (kind === "shared") return "Shared by";
    if (kind === "meaning") return "From the meaning of";
    if (kind === "memory") return "From the memory hook for";
    if (kind === "mistake") return "From a mistake to avoid for";
    if (kind === "article") return "From the article";
    return "From the example for";
  }

  /** One slip: its number, the word and its sound, its English meaning when one
      was looked up, where you met it (the sentence with the word marked), where
      it came from and when, its folder tag, and the two doors plus remove. */
  function slip(e, i) {
    const lead = sourceLead(e.kind);
    const from = e.source ? html`${lead} <b ${arNameAttrs(e.source)}>${e.kind === "shared" ? e.source : VS.cap(e.source)}</b>` : "";
    const isArabic = VS.isArabicTyping(e.word);
    const inName = folderName(e.folder);
    return html`
      <li class="wallet-slip ${isArabic ? "is-arabic" : ""}" data-id="${e.id}">
        <div class="wallet-slip-head">
          <label class="wallet-select-label"><input type="checkbox" class="wallet-select" data-id="${e.id}"
            aria-label="Select “${e.word}”" ${st.selIds.has(e.id) ? VS.raw("checked") : ""}></label>
          <span class="wallet-slip-n" aria-hidden="true">${String(i + 1).padStart(2, "0")}</span>
          <h2 class="wallet-word ${isArabic ? "is-arabic" : ""}" ${isArabic ? VS.raw('lang="ar" dir="rtl"') : VS.raw('lang="en"')}>${VS.cap(e.word)}</h2>
          ${isArabic ? "" : VS.ui.speakButton(e.word, `Hear “${e.word}”`)}
          <button class="icon-btn wallet-copy" type="button" data-action="wallet-copy" data-id="${e.id}"
            aria-label="Copy “${e.word}”" title="Copy">${icon("copy", "icon-sm")}</button>
        </div>
        ${isArabic
          ? html`<p class="wallet-next">${icon("arrow-right", "icon-sm")}<span>English comes next — Make with AI or Add now.</span></p>`
          : e.definition ? html`
            <div class="wallet-meaning">
              <p class="wallet-def-label">Meaning</p>
              <p class="wallet-def">${e.definition}</p>
            </div>` : ""}
        ${e.sentence ? html`<blockquote class="wallet-sentence" ${VS.isArabicTyping(e.sentence) ? VS.raw('lang="ar" dir="rtl"') : VS.raw('dir="auto"')}>“${sentence(e)}”</blockquote>` : ""}
        ${e.sentence && String(e.sentence).length > 90 ? html`<button class="link-btn wallet-sentence-toggle" type="button" data-action="wallet-sentence-toggle" data-id="${e.id}" aria-expanded="false">Show full sentence</button>` : ""}
        <div class="wallet-meta">
          <button class="wallet-folder-tag" type="button" data-action="wallet-move" data-id="${e.id}"
            aria-label="Move “${VS.cap(e.word)}” — in ${inName}. Change folder" title="Change folder">
            ${icon("folder", "icon-sm")}<span ${arNameAttrs(inName)}>${inName}</span></button>
          <span class="wallet-sep" aria-hidden="true">·</span>
          <span class="wallet-meta-text">${from}${from ? html`<span class="wallet-sep" aria-hidden="true">·</span>` : ""}<span>Saved ${VS.ui.dateText(e.added)}</span></span>
          ${!isArabic && !e.definition ? html`<span class="wallet-sep" aria-hidden="true">·</span><span class="wallet-status-chip">No meaning yet</span>` : ""}
        </div>
        <div class="wallet-actions">
          <button class="btn btn-tonal wallet-ai" type="button" data-action="wallet-ai" data-id="${e.id}"
            title="Ask ChatGPT or Claude for its Arabic, definition and example — then check it and add it">
            ${icon("bolt", "icon-sm")}<span>Make with AI</span></button>
          <button class="btn wallet-add" type="button" data-action="wallet-add" data-id="${e.id}"
            title="${VS.autofill.enabled()
              ? "Add it to your words now — its meaning, Arabic and example fill in by themselves. Edit it any time."
              : "Open the Add form with this word filled in (Auto-fill is off)"}">
            ${icon("plus", "icon-sm")}<span>Add now</span></button>
          <button class="icon-btn wallet-remove" type="button" data-action="wallet-remove" data-id="${e.id}"
            aria-label="Remove “${e.word}” from your wallet" title="Remove from your wallet">${icon("trash", "icon-sm")}</button>
        </div>
      </li>`;
  }

  /** Wallet words that are not library words yet (a word added elsewhere leaves quietly). */
  function waiting() {
    VS.store.wallet().filter((e) => VS.findWord(e.word)).forEach((e) => VS.store.walletRemove(e.id));
    return VS.store.wallet().slice().reverse();      // newest first: what you just kept is at the top
  }

  /** The whole wallet, the selected folder's words, and the counts for the
      chips and the folder sheet — all from one read. */
  function snapshot() {
    const all = waiting();
    const counts = { all: all.length, by: {} };
    all.forEach((e) => { counts.by[e.folder] = (counts.by[e.folder] || 0) + 1; });
    const alive = new Set(all.map((e) => e.id));
    st.selIds.forEach((id) => { if (!alive.has(id)) st.selIds.delete(id); });
    const list = st.folder === "all" ? all : all.filter((e) => e.folder === st.folder);
    return { all, list, counts };
  }

  /** The search box: hide the slips that match neither the word, its Arabic nor its sentence.
      The quick filter has already chosen which slips are rendered; search is
      an overlay on top of it. Visible slips are renumbered as they stand, so
      the numbers match what is on screen. */
  function filter(root) {
    const norm = (t) => String(t || "").toLowerCase().replace(/\s+/g, " ").trim();
    const q = norm(st.q);
    const byId = {};
    VS.store.wallet().forEach((e) => { byId[e.id] = e; });
    let shown = 0;
    const visibleIds = [];
    root.querySelectorAll(".wallet-slip").forEach((li) => {
      const e = byId[li.dataset.id];
      const hit = !q || (e && norm([e.word, e.arabic, e.sentence, e.source].join(" ")).includes(q));
      li.hidden = !hit;
      if (hit) {
        shown++;
        visibleIds.push(li.dataset.id);
        const num = li.querySelector(".wallet-slip-n");
        if (num) num.textContent = String(shown).padStart(2, "0");
      }
    });
    const none = root.querySelector(".wallet-none");
    if (none) {
      none.hidden = shown > 0;
      const term = none.querySelector("[data-wallet-q-term]");
      if (term) term.textContent = st.q;
      const termWrap = none.querySelector(".wallet-none-termwrap");
      if (termWrap) termWrap.hidden = !q;
      const filterWrap = none.querySelector(".wallet-none-filterwrap");
      if (filterWrap) filterWrap.hidden = !!q;
    }
    root.querySelectorAll("[data-action='wallet-search-clear']").forEach((b) => { b.hidden = !st.q; });
    const count = root.querySelector(".wallet-count");
    if (count) {
      const folderList = snapshot().list;
      const denom = st.qf !== "all" ? computeViewList(folderList).length : folderList.length;
      count.textContent = (q || st.qf !== "all") ? `${shown} of ${denom}` : "";
    }
    const selBtn = root.querySelector("[data-action='wallet-select-shown']");
    if (selBtn) {
      selBtn.hidden = visibleIds.length === 0;
      const allSel = visibleIds.length > 0 && visibleIds.every((id) => st.selIds.has(id));
      selBtn.textContent = allSel ? "Clear selection" : "Select all shown";
      selBtn.setAttribute("aria-pressed", allSel ? "true" : "false");
    }
  }

  /** The bulk bar: one Undo per action, only while something is ticked. */
  function bulkBarMarkup() {
    const nSel = st.selIds.size;
    return html`
      <div class="wallet-bulkbar" role="region" aria-label="Selected words">
        <p class="wallet-bulk-count">${nSel} selected</p>
        <div class="wallet-bulk-actions">
          <button class="btn btn-tonal" type="button" data-action="wallet-bulk-ai">${icon("bolt", "icon-sm")}<span>Make with AI</span></button>
          ${VS.autofill.enabled() ? html`<button class="btn btn-primary" type="button" data-action="wallet-bulk-add"><span>Add all</span></button>` : ""}
          <button class="btn" type="button" data-action="wallet-bulk-move"><span>Move to folder</span></button>
          <button class="btn btn-danger-quiet" type="button" data-action="wallet-bulk-remove">${icon("trash", "icon-sm")}<span>Remove</span></button>
          <button class="btn btn-quiet" type="button" data-action="wallet-bulk-clear"><span>Clear</span></button>
        </div>
      </div>`;
  }

  /** Keep the chosen folder honest: a deleted id falls back to All and the
      address is cleaned, so a stale link never shows an empty lie. */
  function ensureFolder() {
    if (validFolder(st.folder)) return;
    st.folder = "all";
    st.selIds.clear();
    st.q = "";
    if (/[?&]folder=/.test(location.hash)) { qInUrl = ""; VS.replaceAddress(VS.cleanPath() + "#/wallet"); }
  }

  /* ── The folder sheet: create, rename, delete ──────────────────── */
  const folderError = (code) => code === "empty" ? "Give the folder a name."
    : code === "reserved" ? "“All” is the view that shows every folder — choose another name."
    : code === "duplicate" ? "A folder with that name already exists."
    : code === "limit" ? "You have reached the folder limit — delete one first."
    : code === "builtin" ? "General and Shared can be renamed, not deleted."
    : code === "missing" ? "That folder is no longer here."
    : "That folder could not be saved.";

  function folderRow(f, n) {
    const builtin = f.id === "general" || f.id === "shared";
    if (st.rename === f.id) {
      return html`<li class="wallet-folder-row is-renaming" data-folder="${f.id}">
        <form class="wallet-folder-rename" data-form="wallet-folder-rename">
          <label class="form-field"><span>Rename “<span ${arNameAttrs(f.name)}>${f.name}</span>”</span>
            <input name="name" data-rename-input maxlength="40" dir="auto" value="${st.renameName}" autocomplete="off"></label>
          ${st.renameError ? html`<p class="wallet-form-error" role="alert">${st.renameError}</p>` : ""}
          <div class="row wallet-folder-row-actions">
            <button class="btn btn-primary" type="submit">Save</button>
            <button class="btn btn-quiet" type="button" data-action="wallet-folder-rename-cancel">Cancel</button>
          </div>
        </form>
      </li>`;
    }
    return html`<li class="wallet-folder-row" data-folder="${f.id}">
      <span class="wallet-folder-ico" aria-hidden="true">${icon("folder", "icon-sm")}</span>
      <span class="wallet-folder-name" ${arNameAttrs(f.name)}>${f.name}</span>
      ${builtin ? html`<span class="wallet-folder-badge">Default</span>` : ""}
      <span class="wallet-folder-n">${n}</span>
      <button class="icon-btn" type="button" data-action="wallet-folder-rename" data-id="${f.id}"
        aria-label="Rename “${f.name}”" title="Rename">${icon("pen", "icon-sm")}</button>
      ${builtin ? "" : html`<button class="icon-btn wallet-folder-del" type="button" data-action="wallet-folder-delete" data-id="${f.id}"
        aria-label="Delete “${f.name}”" title="Delete">${icon("trash", "icon-sm")}</button>`}
    </li>`;
  }

  function folderSheetMarkup() {
    const { counts } = snapshot();
    return html`
      <div class="sheet-head"><h2 id="walletFoldersTitle">Folders</h2>
        <button class="icon-btn" type="button" data-action="wallet-folders-close" aria-label="Close">${icon("x")}</button></div>
      <div class="sheet-body wallet-folder-sheet">
        <form class="wallet-folder-create" data-form="wallet-folder-create">
          <label class="form-field"><span>New folder</span>
            <input name="name" data-new-folder maxlength="40" dir="auto" value="${st.createName}"
              placeholder="Film, Work, IELTS…" autocomplete="off"></label>
          ${st.createError ? html`<p class="wallet-form-error" role="alert">${st.createError}</p>` : ""}
          <button class="btn btn-primary" type="submit">${icon("plus", "icon-sm")}<span>Create folder</span></button>
        </form>
        <div class="wallet-folder-list-wrap">
          <h3 class="sheet-group">Your folders</h3>
          <ul class="wallet-folder-list">${folders().map((f) => folderRow(f, counts.by[f.id] || 0))}</ul>
        </div>
        <p class="hint">General is where quick saves land. Shared is for words a friend sends. Both can be renamed.</p>
      </div>
      <div class="sheet-foot"><button class="btn" type="button" data-action="wallet-folders-close">Done</button></div>`;
  }

  function ensureFolderDialog() {
    let dlg = document.getElementById("walletFolders");
    if (dlg) return dlg;
    dlg = document.createElement("dialog");
    dlg.id = "walletFolders";
    dlg.className = "sheet wallet-sheet";
    dlg.setAttribute("aria-labelledby", "walletFoldersTitle");
    dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener("close", () => { st.rename = ""; st.renameError = ""; });
    dlg.addEventListener("input", (e) => {
      if (e.target.matches("[data-new-folder]")) { st.createName = e.target.value; st.createError = ""; }
      if (e.target.matches("[data-rename-input]")) { st.renameName = e.target.value; st.renameError = ""; }
      const form = e.target.closest("form");
      const err = form && form.querySelector(".wallet-form-error");
      if (err) err.remove();
    });
    dlg.addEventListener("submit", (e) => {
      e.preventDefault();
      if (e.target.matches("[data-form='wallet-folder-create']")) createFolder();
      else if (e.target.matches("[data-form='wallet-folder-rename']")) renameFolder();
    });
    document.body.appendChild(dlg);
    return dlg;
  }

  function drawFolders(focusSel) {
    const dlg = document.getElementById("walletFolders");
    if (!dlg) return;
    const top = dlg.scrollTop;
    dlg.innerHTML = String(folderSheetMarkup());
    dlg.scrollTop = top;
    if (focusSel) {
      const el = dlg.querySelector(focusSel);
      if (el) { el.focus(); if (el.select) el.select(); }
    }
  }

  function openFolderSheet() {
    st.createName = "";
    st.createError = "";
    st.rename = "";
    st.renameName = "";
    st.renameError = "";
    const dlg = ensureFolderDialog();
    drawFolders();
    dlg.showModal();
    const input = dlg.querySelector("[data-new-folder]");
    if (input) input.focus();
  }

  function closeFolderSheet() {
    const dlg = document.getElementById("walletFolders");
    if (dlg && dlg.open) dlg.close();
    st.rename = "";
    st.renameError = "";
  }

  function createFolder() {
    const dlg = document.getElementById("walletFolders");
    const input = dlg && dlg.querySelector("[data-new-folder]");
    const name = input ? input.value : st.createName;
    const r = VS.store.walletFolderCreate(name);
    if (!r.ok) {
      st.createName = name;
      st.createError = folderError(r.error);
      drawFolders("[data-new-folder]");
      return;
    }
    st.createName = "";
    st.createError = "";
    closeFolderSheet();
    st.folder = r.folder.id;
    st.selIds.clear();
    st.q = "";
    qInUrl = "";
    const href = folderHref(r.folder.id);
    if (location.hash === href) VS.app.render(); else location.hash = href;
    VS.toast(`Folder “${r.folder.name}” created — new words save there.`);
  }

  function renameFolder() {
    if (!st.rename) return;
    const dlg = document.getElementById("walletFolders");
    const input = dlg && dlg.querySelector("[data-rename-input]");
    const name = input ? input.value : st.renameName;
    const id = st.rename;
    const r = VS.store.walletFolderRename(id, name);
    if (!r.ok) {
      st.renameName = name;
      st.renameError = folderError(r.error);
      drawFolders("[data-rename-input]");
      return;
    }
    st.rename = "";
    st.renameName = "";
    st.renameError = "";
    VS.app.render();
    drawFolders(`[data-action="wallet-folder-rename"][data-id="${id}"]`);
    VS.toast(`Renamed to “${r.folder.name}”.`);
  }

  /* ── The move sheet: one radio per folder ──────────────────────── */
  function ensureMoveDialog() {
    let dlg = document.getElementById("walletMove");
    if (dlg) return dlg;
    dlg = document.createElement("dialog");
    dlg.id = "walletMove";
    dlg.className = "sheet wallet-sheet";
    dlg.setAttribute("aria-labelledby", "walletMoveTitle");
    dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener("close", () => { st.moveId = ""; st.moveIds = []; });
    dlg.addEventListener("submit", (e) => { e.preventDefault(); moveEntry(); });
    document.body.appendChild(dlg);
    return dlg;
  }

  function moveMarkup(items, counts) {
    const list = Array.isArray(items) ? items : [items];
    const title = list.length === 1 ? `Move “${VS.cap(list[0].word)}”` : `Move ${VS.plural(list.length, "word")}`;
    const checkedId = list.length && list.every((e) => e.folder === list[0].folder) ? list[0].folder : "";
    return html`
      <div class="sheet-head"><h2 id="walletMoveTitle">${title}</h2>
        <button class="icon-btn" type="button" data-action="wallet-move-close" aria-label="Close">${icon("x")}</button></div>
      <form data-form="wallet-move">
        <div class="sheet-body wallet-move-body">
          <fieldset class="wallet-move-list">
            <legend class="sr-only">Choose a folder</legend>
            ${folders().map((f) => html`
              <label class="wallet-move-row">
                <input type="radio" name="folder" value="${f.id}" ${f.id === checkedId ? VS.raw("checked") : ""}>
                <span class="wallet-move-name" ${arNameAttrs(f.name)}>${f.name}</span>
                <span class="wallet-move-n">${counts.by[f.id] || 0}</span>
              </label>`)}
          </fieldset>
        </div>
        <div class="sheet-foot">
          <button class="btn" type="button" data-action="wallet-move-close">Cancel</button>
          <button class="btn btn-primary" type="submit">Move</button>
        </div>
      </form>`;
  }

  function openMoveMany(items) {
    const list = (items || []).filter(Boolean);
    if (!list.length) return;
    st.moveId = list.length === 1 ? list[0].id : "";
    st.moveIds = list.map((e) => e.id);
    const dlg = ensureMoveDialog();
    dlg.innerHTML = String(moveMarkup(list, snapshot().counts));
    dlg.showModal();
    const checked = dlg.querySelector("input[name='folder']:checked") || dlg.querySelector("input[name='folder']");
    if (checked) checked.focus();
  }

  function openMove(id) {
    const e = VS.store.wallet().find((x) => x.id === id);
    if (!e) return;
    openMoveMany([e]);
  }

  function focusMoveTag(id) {
    const tag = document.querySelector(`.wallet-slip[data-id="${CSS.escape(id)}"] [data-action="wallet-move"]`);
    if (tag) { tag.focus({ preventScroll: true }); return; }
    const view = VS.$("#view");
    if (view) view.focus({ preventScroll: true });
  }

  function moveEntry() {
    const dlg = document.getElementById("walletMove");
    if (!dlg || !st.moveIds.length) return;
    const picked = dlg.querySelector("input[name='folder']:checked");
    if (!picked) return;
    const ids = st.moveIds.slice();
    const froms = [];
    ids.forEach((id) => {
      const r = VS.store.walletSetFolder(id, picked.value);
      if (r.ok && r.from) froms.push({ id, from: r.from });
    });
    const single = ids.length === 1 ? ids[0] : "";
    const multi = ids.length > 1;
    dlg.close();
    st.moveId = "";
    st.moveIds = [];
    if (!froms.length) {
      if (multi) VS.app.render();
      else if (single) focusMoveTag(single);
      return;
    }
    if (multi) st.selIds.clear();
    VS.app.render();
    VS.toast(multi
      ? `${VS.plural(froms.length, "word")} moved to “${folderName(picked.value)}”.`
      : `Moved to “${folderName(picked.value)}”.`, {
        label: "Undo",
        run: () => { froms.forEach((f) => VS.store.walletSetFolder(f.id, f.from)); VS.app.render(); if (single) focusMoveTag(single); },
      });
    if (single) focusMoveTag(single);
  }

  /* Browse state (decision 9): scroll place per exact folder+search
     signature. dy is minus the anchor slip's viewport top at save, because
     scrollRestore adds dy to the slip's document top. The search half of
     the signature is qInUrl — the search last written to the address — so
     a place saved while a typed search is still debounce-pending lands
     under the reachable (unsearched) signature, and only a search that
     has landed in the URL earns its own signature. */
  const browseSig = () => {
    try {
      const base = VS.sessions && VS.sessions.sigBrowse ? VS.sessions.sigBrowse("wallet", { folder: st.folder, q: qInUrl }) : null;
      return base ? base + "|" + st.sort + "|" + st.qf : null;
    } catch (e) { return null; }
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
      for (const el of VS.$$(".wallet-slip")) {
        if (el.hidden) continue;
        const r = el.getBoundingClientRect();
        if (r && r.bottom > 90 && r.top < window.innerHeight && el.dataset.id) {
          anchor = { sel: "data-id", key: el.dataset.id, dy: -Math.round(r.top) };
          break;
        }
      }
    }
    VS.sessions.scrollSave(sig, { y: window.scrollY, anchor, dy: anchor ? anchor.dy : 0 });
  }
  const browseCapture = VS.sessions && VS.sessions.trailingCapture ? VS.sessions.trailingCapture(captureBrowse, 200) : null;
  if (browseCapture && VS.sessions.registerScrollCapture) VS.sessions.registerScrollCapture(browseCapture.flush);
  function browseThrottled() { if (browseCapture) browseCapture.call(); else captureBrowse(); }
  function browseFinder(anchor) {
    if (!anchor || anchor.sel !== "data-id" || anchor.key == null) return null;
    const el = document.querySelector('.wallet-slip[data-id="' + CSS.escape(String(anchor.key)) + '"]');
    return el && !el.hidden ? el : null;
  }
  VS._browse = Object.assign(VS._browse || {}, {
    walletState: () => ({ folder: st.folder, q: st.q, qInUrl, sig: browseSig() }),
  });

  VS.views.wallet = {
    title: () => (st.folder === "all" ? "Wallet" : folderName(st.folder) + " · Wallet"),

    start(p) {
      const parsed = parseWalletQ(p.query);
      const next = validFolder(parsed.folder) ? parsed.folder : "all";
      /* The address now owns the search: a deep link's q stands (even into
         another folder), a chip link's missing q clears it. An invalid
         folder falls back to All and drops the search with the cleanup
         below, exactly as it dropped the folder. */
      st.q = next === parsed.folder ? parsed.q : "";
      if (next !== st.folder) st.selIds.clear();
      st.folder = next;
      qInUrl = st.q;
      browsePendingSig = browseSig();
      browsePendingRestore = !!browseRecord(browsePendingSig);
      if (next !== parsed.folder) VS.replaceAddress(VS.cleanPath() + "#/wallet");
    },

    leave() {
      captureBrowse();
      if (browseCapture) browseCapture.cancel();
      if (walletQTimer) { clearTimeout(walletQTimer); walletQTimer = null; }
      if (walletKeyHandler) { window.removeEventListener("keydown", walletKeyHandler); walletKeyHandler = null; }
      if (walletRootEl) { walletRootEl.removeEventListener("change", walletChange); walletRootEl = null; }
      if (browseScrollHandler) { window.removeEventListener("scroll", browseScrollHandler); browseScrollHandler = null; }
      if (folderRO) { folderRO.disconnect(); folderRO = null; }
      ["walletFolders", "walletMove"].forEach((id) => {
        const dlg = document.getElementById(id);
        if (dlg && dlg.open) dlg.close();
      });
      st.moveId = "";
      st.moveIds = [];
      st.selIds.clear();
      st.rename = "";
      st.renameError = "";
    },

    render() {
      ensureFolder();
      const { list, counts } = snapshot();
      const n = list.length;
      const view = computeViewList(list);
      const qCounts = qfCounts(list);
      const total = counts.all;
      const inAll = st.folder === "all";
      const name = inAll ? "" : folderName(st.folder);
      const dest = effectiveDestName();
      const effDest = effectiveDest();
      const allViewSel = view.length > 0 && view.every((e) => st.selIds.has(e.id));
      return html`
        <div class="page wallet-page view-enter">
          <header class="page-head wallet-head">
            <div>
              <h1>Wallet</h1>
              <p class="hint">${inAll
                ? total
                  ? html`<b>${VS.plural(total, "word")}</b> waiting. Add one when you're ready — nothing here is studied until you do.`
                  : "Words you're saving for later. Nothing here is studied until you choose to learn it."
                : n
                  ? html`<b>${VS.plural(n, "word")}</b> in <b ${arNameAttrs(name)}>${name}</b>. Add one when you're ready — nothing here is studied until you do.`
                  : html`No words in <b ${arNameAttrs(name)}>${name}</b> yet. Save one in the pocket, or move one here from another folder.`}</p>
            </div>
          </header>

          <nav class="wallet-folders" aria-label="Wallet folders">
            <a class="chip wallet-folder-chip" href="#/wallet" ${inAll ? VS.raw('aria-current="true"') : ""}>
              <span class="wallet-folder-name">All</span><span class="chip-n">${counts.all}</span></a>
            ${folders().map((f) => html`
              <a class="chip wallet-folder-chip" href="${folderHref(f.id)}" ${st.folder === f.id ? VS.raw('aria-current="true"') : ""}>
                <span class="wallet-folder-name" ${arNameAttrs(f.name)}>${f.name}</span><span class="chip-n">${counts.by[f.id] || 0}</span></a>`)}
            <button class="chip wallet-folder-new" type="button" data-action="wallet-folders">
              ${icon("plus", "icon-sm")}<span>New folder</span></button>
          </nav>

          <div class="wallet-grid">
            <aside class="wallet-pocket" aria-labelledby="walletKeepTitle">
              <span class="wallet-pocket-edge is-back" aria-hidden="true"></span>
              <span class="wallet-pocket-edge is-front" aria-hidden="true"></span>
              <div class="wallet-pocket-in">
                <div class="wallet-pocket-head">
                  <h2 class="wallet-pocket-title" id="walletKeepTitle">Keep a word</h2>
                  ${n ? html`<span class="wallet-pocket-count">${VS.plural(n, "word")} saved</span>` : ""}
                </div>
                <p class="wallet-dest">${icon("folder", "icon-sm")}<label class="wallet-dest-pick"><span>Saving to</span>
                  <select class="wallet-dest-select" data-wallet-dest aria-label="Saving to">
                    ${folders().map((f) => html`<option value="${f.id}" dir="auto" ${VS.isArabicTyping(f.name) ? VS.raw('lang="ar"') : ""} ${f.id === effDest ? VS.raw("selected") : ""}>${f.name}</option>`)}
                  </select></label></p>
                <form class="wallet-keep" data-form="wallet-keep" autocomplete="off" aria-label="Save a word in your wallet">
                  <div class="wallet-keep-line">
                    <span class="field wallet-keep-field">
                      <input name="word" dir="auto" value="${st.draft}" placeholder="Word or phrase" aria-label="A word or phrase — English or Arabic"
                        spellcheck="false" autocapitalize="off" maxlength="80" enterkeyhint="done" required/>
                    </span>
                    <button class="btn btn-primary wallet-keep-btn" type="submit" aria-label="Save this word in your wallet">
                      ${icon("plus", "icon-sm")}<span>Save</span></button>
                  </div>
                  ${st.sentence
                    ? html`<label class="field wallet-keep-sentence"><span class="sr-only">Where you met it (optional)</span>
                        <textarea name="sentence" rows="2" dir="auto" maxlength="300" placeholder="Where you met it — the sentence you read or heard (optional)">${st.draftSentence}</textarea></label>`
                    : html`<button class="link-btn wallet-keep-more" type="button" data-action="wallet-keep-more">${icon("plus", "icon-sm")}<span>Add where you met it</span></button>`}
                  <p class="wallet-keep-hint">English or Arabic — Arabic is saved exactly as you write it.</p>
                </form>
                ${n > 1 ? html`
                  <div class="wallet-pocket-foot">
                    <button class="btn btn-tonal wallet-all" type="button" data-action="wallet-ai-all"
                      title="One prompt for ${n > 30 ? "the 30 newest words" : "every word"} ${inAll ? "here" : "in " + name}, each with its sentence">
                      ${icon("bolt", "icon-sm")}<span>Make ${n > 30 ? "30" : "all"} with AI</span></button>
                    <p class="hint">One prompt. Each word keeps its sentence.</p>
                  </div>` : ""}
              </div>
            </aside>

            <section class="wallet-slips" aria-label="${inAll ? "Words saved for later" : "Words in " + name}">
              ${n ? html`
                <div class="wallet-tools-wrap">
                  <div class="wallet-tools">
                    <label class="field wallet-search">${icon("search", "icon-sm")}<span class="sr-only">Search ${inAll ? "your wallet" : name}</span>
                      <input type="search" data-wallet-q maxlength="120" value="${st.q}" placeholder="Search ${inAll ? "your wallet" : name}" autocomplete="off" spellcheck="false"/>
                      <button class="icon-btn wallet-search-clear" type="button" data-action="wallet-search-clear" aria-label="Clear search" title="Clear search" ${st.q ? "" : VS.raw("hidden")}>${icon("x", "icon-sm")}</button></label>
                    <label class="wallet-sort"><span class="sr-only">Sort</span>
                      <select class="wallet-sort-select" data-wallet-sort aria-label="Sort">
                        <option value="new" ${st.sort === "new" ? VS.raw("selected") : ""}>Newest</option>
                        <option value="old" ${st.sort === "old" ? VS.raw("selected") : ""}>Oldest</option>
                        <option value="az" ${st.sort === "az" ? VS.raw("selected") : ""}>A to Z</option>
                      </select></label>
                    <p class="wallet-count" aria-live="polite"></p>
                    ${view.length ? html`<button class="link-btn wallet-select-shown" type="button" data-action="wallet-select-shown" aria-pressed="${allViewSel ? "true" : "false"}">${allViewSel ? "Clear selection" : "Select all shown"}</button>` : ""}
                  </div>
                  <div class="wallet-qf" role="group" aria-label="Quick filters">
                    ${QF_DEFS.map(([key, label]) => html`<button class="chip wallet-qf-chip" type="button" data-action="wallet-qf" data-qf="${key}" aria-pressed="${st.qf === key ? "true" : "false"}"><span>${label}</span><span class="chip-n">${qCounts[key]}</span></button>`)}
                  </div>
                </div>
                <ol class="wallet-slip-list">${view.map((e, i) => slip(e, i))}</ol>
                <p class="wallet-none hint" ${view.length ? VS.raw("hidden") : ""}><span class="wallet-none-msg"><span class="wallet-none-termwrap" ${st.q ? "" : VS.raw("hidden")}>${inAll ? "Nothing in your wallet" : html`Nothing in <b ${arNameAttrs(name)}>${name}</b>`} matches “<b data-wallet-q-term></b>”.</span><span class="wallet-none-filterwrap" ${st.q ? VS.raw("hidden") : ""}>Nothing matches the current filter.</span></span><span class="wallet-none-actions"><button class="btn btn-quiet wallet-none-btn" type="button" data-action="wallet-search-clear" ${st.q ? "" : VS.raw("hidden")}>Clear search</button><button class="btn btn-quiet wallet-none-btn" type="button" data-action="wallet-show-all">Show all</button></span></p>
                ${st.selIds.size ? bulkBarMarkup() : ""}
                <footer class="wallet-end">
                  <p class="hint">Saved on this device, inside your backup.</p>
                  <button class="btn btn-danger-quiet wallet-clear" type="button" data-action="wallet-clear">
                    ${icon("trash", "icon-sm")}<span>${inAll ? "Clear wallet" : "Clear folder"}</span></button>
                </footer>`
              : total === 0 ? html`
                <div class="empty wallet-empty">
                  <h2>Your wallet is empty</h2>
                  <p>Keep a word here when you meet it — type it in the pocket, or tap a word you don't know while reading and save it with its sentence. New words land in <b ${arNameAttrs(dest)}>${dest}</b>.</p>
                  <div class="row empty-actions"><a class="btn" href="#/library">Open your library</a></div>
                </div>`
              : html`
                <div class="empty wallet-empty wallet-folder-empty">
                  <span class="wallet-empty-mark" aria-hidden="true">${icon("folder", "icon-lg")}</span>
                  <h2>Nothing in “<span ${arNameAttrs(name)}>${name}</span>” yet</h2>
                  <p>Save a word in the pocket above and it lands here. Or move one in from another folder with the folder tag on its slip.</p>
                  <div class="row empty-actions"><a class="btn" href="#/wallet">Show all words</a></div>
                </div>`}
            </section>
          </div>
        </div>`;
    },

    mount(root) {
      if (browseScrollHandler) { window.removeEventListener("scroll", browseScrollHandler); browseScrollHandler = null; }
      if (browseCapture) browseCapture.reset();
      browseScrollHandler = browseThrottled;
      window.addEventListener("scroll", browseScrollHandler, { passive: true });
      const form = root.querySelector("[data-form='wallet-keep']");
      if (form) {
        const input = form.querySelector("[name='word']");
        const sentenceBox = form.querySelector("[name='sentence']");
        if (input) input.addEventListener("input", () => { st.draft = input.value; });
        if (sentenceBox) sentenceBox.addEventListener("input", () => { st.draftSentence = sentenceBox.value; });
        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          const r = await VS.walletCapture({
            word: input.value,
            sentence: sentenceBox ? sentenceBox.value : "",
            folder: effectiveDest(),
            input,
            anchor: form.querySelector(".wallet-keep-line"),
          });
          if (!r.ok) { if (input) input.focus(); return; }
          st.q = ""; st.qf = "all"; st.sort = "new"; st.sentence = false; st.draft = ""; st.draftSentence = "";
          if (walletQTimer) { clearTimeout(walletQTimer); walletQTimer = null; }
          qInUrl = "";
          VS.replaceAddress(VS.cleanPath() + walletQUrl(st.folder, ""));
          VS.app.render();
          const fresh = document.querySelector(`.wallet-slip[data-id="${CSS.escape(r.entry.id)}"]`);
          if (fresh) fresh.classList.add("is-new");
          const again = document.querySelector("[data-form='wallet-keep'] [name='word']");
          if (again) again.focus();
        });
      }
      const q = root.querySelector("[data-wallet-q]");
      if (q) {
        q.addEventListener("input", () => {
          st.q = q.value;
          filter(root);
          if (walletQTimer) clearTimeout(walletQTimer);
          walletQTimer = setTimeout(() => {
            walletQTimer = null;
            qInUrl = String(st.q || "").slice(0, 120);
            VS.replaceAddress(VS.cleanPath() + walletQUrl(st.folder, st.q));
            captureBrowse();
          }, 300);
        });
        /* The box is always there now (any non-empty folder), so a restored
           or deep-linked search simply filters in front of it. */
        filter(root);
      }
      /* "/" finds the search from anywhere on the page; Escape inside the
         search clears it at once. Typing in any other field is left alone. */
      if (walletKeyHandler) { window.removeEventListener("keydown", walletKeyHandler); walletKeyHandler = null; }
      walletKeyHandler = (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const searchEl = document.querySelector("[data-wallet-q]");
        if (!searchEl) return;
        const t = e.target;
        if (e.key === "Escape" && t === searchEl) {
          e.preventDefault();
          syncClearSearch();
          searchEl.value = "";
          filter(document);
          searchEl.focus();
          return;
        }
        const tag = t && t.tagName ? String(t.tagName).toLowerCase() : "";
        if (t && (tag === "input" || tag === "textarea" || tag === "select" || t.isContentEditable)) return;
        if (e.key === "/") {
          e.preventDefault();
          searchEl.focus();
          if (searchEl.select) searchEl.select();
        }
      };
      window.addEventListener("keydown", walletKeyHandler);
      /* Sort, the pocket destination and the slip checkboxes are native
         controls: one delegated change listener, re-render, focus restored.
         mount() runs on every render against the same root, so the named
         handler is removed before it is added again. */
      if (walletRootEl && walletRootEl !== root) walletRootEl.removeEventListener("change", walletChange);
      walletRootEl = root;
      root.removeEventListener("change", walletChange);
      root.addEventListener("change", walletChange);

      /* The chip row is one line on a phone. Fade its edge while a folder is
         off-screen, clear the fade at the end, and bring the chosen folder
         into view when a link opens the wallet deep in the row. */
      const nav = root.querySelector(".wallet-folders");
      if (nav) {
        if (folderRO) { folderRO.disconnect(); folderRO = null; }
        const update = () => {
          const over = nav.scrollWidth > nav.clientWidth + 1;
          nav.classList.toggle("is-overflow", over);
          nav.classList.toggle("is-end", !over || nav.scrollLeft + nav.clientWidth >= nav.scrollWidth - 2);
        };
        const reveal = () => {
          const current = nav.querySelector('[aria-current="true"]');
          if (!current || nav.scrollWidth <= nav.clientWidth + 1) return;
          const box = nav.getBoundingClientRect();
          const chip = current.getBoundingClientRect();
          if (chip.left < box.left) nav.scrollLeft -= box.left - chip.left + 16;
          else if (chip.right > box.right) nav.scrollLeft += chip.right - box.right + 16;
        };
        requestAnimationFrame(() => { reveal(); update(); });
        nav.addEventListener("scroll", update, { passive: true });
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(update).catch(() => {});
        if (window.ResizeObserver) {
          folderRO = new ResizeObserver(update);
          folderRO.observe(nav);
        }
      }
      /* Back here after a refresh, a tab return or Back: the slip that was
         at the top of the screen is there again, under this folder+search.
         The signature is the one frozen in start(), before mount() may
         clear a search the folder is too small to show. */
      if (browsePendingRestore) {
        browsePendingRestore = false;
        const sig = browsePendingSig;
        browsePendingSig = null;
        if (VS.sessions && VS.sessions.scrollRestore) {
          browseRestoreBusy = true;
          const done = () => { browseRestoreBusy = false; };
          try { Promise.resolve(VS.sessions.scrollRestore(sig, browseFinder)).then(done, done); }
          catch (e) { done(); }
        }
      }
    },

    actions: {
      "wallet-keep-more"() {
        const input = document.querySelector("[data-form='wallet-keep'] [name='word']");
        if (input) st.draft = input.value;
        st.sentence = true;
        VS.app.render();
        const t = document.querySelector("[data-form='wallet-keep'] [name='sentence']");
        if (t) t.focus();
      },

      "wallet-folders"() { openFolderSheet(); },
      "wallet-folders-close"() { closeFolderSheet(); },
      "wallet-folder-rename"(el) {
        const f = VS.store.walletFolder(el.dataset.id);
        if (!f) return;
        st.rename = f.id;
        st.renameName = f.name;
        st.renameError = "";
        drawFolders("[data-rename-input]");
      },
      "wallet-folder-rename-cancel"() {
        const id = st.rename;
        st.rename = "";
        st.renameError = "";
        drawFolders(`[data-action="wallet-folder-rename"][data-id="${id}"]`);
      },
      async "wallet-folder-delete"(el) {
        const f = VS.store.walletFolder(el.dataset.id);
        if (!f) return;
        const n = snapshot().counts.by[f.id] || 0;
        const general = folderName("general");
        const yes = await VS.confirm({
          title: `Delete “${f.name}”?`,
          body: n
            ? `${VS.plural(n, "word")} in it move to ${general}. Nothing is lost, and your other folders are not touched.`
            : "The folder is empty. Nothing is lost, and your other folders are not touched.",
          confirmLabel: "Delete folder",
        });
        if (!yes) return;
        const r = VS.store.walletFolderDelete(f.id);
        if (!r.ok) return;
        if (st.folder === f.id) {
          st.folder = "all";
          st.selIds.clear();
          st.q = "";
          qInUrl = "";
          VS.replaceAddress(VS.cleanPath() + "#/wallet");
        }
        VS.app.render();
        drawFolders("[data-new-folder]");
        VS.toast(r.moved
          ? `“${f.name}” deleted. ${VS.plural(r.moved, "word")} moved to ${general}.`
          : `“${f.name}” deleted.`);
      },

      "wallet-move"(el) { openMove(el.dataset.id); },
      "wallet-move-close"() {
        const dlg = document.getElementById("walletMove");
        if (dlg && dlg.open) dlg.close();
        st.moveId = "";
        st.moveIds = [];
      },

      "wallet-search-clear"() {
        syncClearSearch();
        const input = document.querySelector("[data-wallet-q]");
        if (input) input.value = "";
        filter(document);
        if (input) input.focus();
      },

      "wallet-show-all"() {
        syncClearSearch();
        st.qf = "all";
        VS.app.render();
        const input = document.querySelector("[data-wallet-q]");
        if (input) input.focus({ preventScroll: true });
      },

      "wallet-qf"(el) {
        const key = el.dataset.qf || "all";
        st.qf = QF_DEFS.some(([k]) => k === key) ? key : "all";
        VS.app.render();
        const chip = document.querySelector(`[data-action="wallet-qf"][data-qf="${CSS.escape(st.qf)}"]`);
        if (chip) chip.focus({ preventScroll: true });
      },

      "wallet-copy"(el) {
        const e = VS.store.wallet().find((x) => x.id === el.dataset.id);
        if (!e) return;
        return VS.copyText(e.word).then((ok) => {
          if (ok) VS.toast("Copied.");
          else VS.toast("Couldn't copy that word.");
        });
      },

      "wallet-sentence-toggle"(el) {
        const slipEl = el.closest(".wallet-slip");
        if (!slipEl) return;
        const open = slipEl.classList.toggle("is-open");
        el.setAttribute("aria-expanded", open ? "true" : "false");
        el.textContent = open ? "Show less" : "Show full sentence";
      },

      "wallet-select-shown"() {
        const visible = Array.from(document.querySelectorAll(".wallet-slip:not([hidden])"))
          .map((li) => li.dataset.id).filter(Boolean);
        if (!visible.length) return;
        const allSel = visible.every((id) => st.selIds.has(id));
        visible.forEach((id) => { if (allSel) st.selIds.delete(id); else st.selIds.add(id); });
        VS.app.render();
        const btn = document.querySelector("[data-action='wallet-select-shown']");
        if (btn) btn.focus({ preventScroll: true });
      },

      "wallet-bulk-ai"() {
        const all = selectedEntries();
        if (!all.length) return;
        /* The AI prompt and the Add step hold 30 words at most, and adding
           removes every slip it was given — so the batch is capped at 30
           before the Arabic/English split, never after it. */
        const entries = all.slice(0, 30);
        const capped = all.length > 30;
        const arabic = entries.filter((e) => VS.isArabicTyping(e.word));
        const english = entries.filter((e) => !VS.isArabicTyping(e.word));
        const tag = st.folder === "all" ? "" : folderName(st.folder);
        st.selIds.clear();
        const notes = [];
        if (capped) notes.push("Only the first 30 selected words go — the rest stay in your wallet.");
        if (!english.length) {
          if (notes.length) VS.toast(notes.join(" "));
          VS.walletDraft = { ar: arabic.map((e) => e.word).join("\n"), items: arabic };
          location.hash = "#/add?tab=ai-ar";
          return;
        }
        if (arabic.length) notes.push("English slips go to With AI. The Arabic ones wait here for From Arabic.");
        if (notes.length) VS.toast(notes.join(" "));
        VS.walletDraft = { ai: true, items: english, tag };
        location.hash = "#/add?tab=ai";
      },

      "wallet-bulk-add"() {
        const entries = selectedEntries();
        if (!entries.length) return;
        const arabic = entries.filter((e) => VS.isArabicTyping(e.word));
        const english = entries.filter((e) => !VS.isArabicTyping(e.word));
        /* One batch save, not a loop of single adds: VS.saveWords marks the
           missing fields for auto-fill and fills them in one pass, and its
           celebration is one plural pop-card for the whole batch. Fields go
           through checkWord for the same cleaning a single add gets; the
           added slips then leave the wallet as usual on render. */
        const prepared = [];
        const byKey = {};
        english.forEach((e) => {
          const source = e.source ? sourceLead(e.kind) + " " + VS.cap(e.source) : "";
          const fields = { word: e.word, context: e.sentence, source, arabic: e.arabic || "" };
          const w = VS.importer.checkWord(fields);
          if (!w.word || VS.isArabicTyping(w.word)) return;
          const cleanFields = { word: w.word, arabic: w.arabic, context: w.context, source: w.source };
          ["sense", "definition", "example", "type", "ipa", "level", "memory"].forEach((k) => {
            if (w[k]) cleanFields[k] = w[k];
          });
          prepared.push(cleanFields);
          byKey[VS.wordKey(e.word)] = e;
          byKey[VS.wordKey(w.word)] = e;
        });
        let added = [];
        if (prepared.length) {
          const r = VS.saveWords(prepared);
          added = (r && r.added) || [];
          if (added.length) VS.sfx.play("pop");
        }
        const addedIds = added.map((w) => w.id);
        const seen = new Set();
        const restored = [];
        added.forEach((w) => {
          const e = byKey[VS.wordKey(w.word)];
          if (e && !seen.has(e.id)) { seen.add(e.id); restored.push(e); }
        });
        const hadArabic = arabic.length > 0;
        st.selIds.clear();
        VS.app.render();
        if (!addedIds.length) {
          if (hadArabic) VS.toast("The Arabic ones wait here for From Arabic.");
          return;
        }
        VS.toast(`${VS.plural(addedIds.length, "word")} added to your words.${hadArabic ? " The Arabic ones wait here for From Arabic." : ""}`, {
          label: "Undo",
          run: () => { VS.store.deleteUserWords(addedIds); VS.store.walletRestore(restored); VS.app.render(); },
        });
      },

      "wallet-bulk-move"() {
        const entries = selectedEntries();
        if (!entries.length) return;
        openMoveMany(entries);
      },

      async "wallet-bulk-remove"() {
        const entries = selectedEntries();
        if (!entries.length) return;
        const nSel = entries.length;
        const yes = await VS.confirm({
          title: `Remove ${VS.plural(nSel, "word")} from your wallet?`,
          body: entries.some((e) => e.sentence)
            ? "The sentences you kept with them go too. You can undo it right after."
            : "You can undo it right after.",
          confirmLabel: "Remove",
        });
        if (!yes) return;
        const gone = [];
        entries.forEach((e) => {
          const g = VS.store.walletRemove(e.id);
          if (g) gone.push(g);
        });
        st.selIds.clear();
        VS.app.render();
        if (!gone.length) return;
        VS.toast(`${VS.plural(gone.length, "word")} removed from your wallet.`, {
          label: "Undo",
          run: () => { VS.store.walletRestore(gone); VS.app.render(); },
        });
      },

      "wallet-bulk-clear"() {
        st.selIds.clear();
        VS.app.render();
        const target = document.querySelector("[data-action='wallet-select-shown']")
          || document.querySelector("[data-wallet-q]")
          || VS.$("#view");
        if (target) target.focus({ preventScroll: true });
      },

      /* Nothing is added from here in one tap: both doors open the Add
         screen with the word, its Arabic and its sentence filled in, and the
         learner checks it there. "Make with AI" opens With AI (the
         prompt carries the sentence and Arabic, so the AI explains THAT
         meaning); "Add now" opens the form when Auto-fill is off. The word
         leaves the wallet once it is added. */
      "wallet-ai"(el) {
        const e = VS.store.wallet().find((x) => x.id === el.dataset.id);
        if (!e) return;
        // An Arabic slip goes straight to "From Arabic": that prompt asks the
        // AI for the natural English, which is exactly what the slip needs.
        if (VS.isArabicTyping(e.word)) {
          VS.walletDraft = { ar: e.word, items: [e] };
          location.hash = "#/add?tab=ai-ar";
          return;
        }
        VS.walletDraft = { ai: true, items: [e] };
        location.hash = "#/add?tab=ai";
      },
      "wallet-ai-all"() {
        const items = snapshot().list.slice(0, 30);
        if (!items.length) return;
        // A folder batch suggests the folder's name as the batch tag, so the
        // words can be studied together after they are added. It is visible
        // and editable on the Add screen, never a hidden write.
        const tag = st.folder === "all" ? "" : folderName(st.folder);
        const arabic = items.filter((e) => VS.isArabicTyping(e.word));
        const english = items.filter((e) => !VS.isArabicTyping(e.word));
        if (!english.length) {
          VS.walletDraft = { ar: arabic.map((e) => e.word).join("\n"), items: arabic };
          location.hash = "#/add?tab=ai-ar";
          return;
        }
        if (arabic.length) VS.toast("English slips go to With AI. The Arabic ones wait here for From Arabic.");
        VS.walletDraft = { ai: true, items: english, tag };
        location.hash = "#/add?tab=ai";
      },
      /* Add now: the word joins the library immediately, its sentence as
         "where you met it", its Arabic kept, and Auto-fill completes the rest
         in the background; the learner can edit anything later. With
         Auto-fill off nothing may leave the device, so the filled-in Add form
         opens instead. */
      "wallet-add"(el) {
        const e = VS.store.wallet().find((x) => x.id === el.dataset.id);
        if (!e) return;
        // The library needs an English headword. An Arabic slip opens the
        // same "From Arabic" route as Make with AI, ready to ask.
        if (VS.isArabicTyping(e.word)) {
          VS.walletDraft = { ar: e.word, items: [e] };
          location.hash = "#/add?tab=ai-ar";
          return;
        }
        const source = e.source ? sourceLead(e.kind) + " " + VS.cap(e.source) : "";
        const fields = { word: e.word, context: e.sentence, source, arabic: e.arabic || "" };
        if (!VS.autofill.enabled()) {
          VS.walletDraft = fields;
          location.hash = "#/add?tab=type";
          return;
        }
        const w = VS.addWord(fields);
        if (!w) return;
        VS.app.render();
        VS.toast(`“${w.word}” added to your words — its meaning fills in by itself. Edit it any time.`, {
          label: "Undo",
          run: () => { VS.store.deleteUserWords([w.id]); VS.store.walletRestore([e]); VS.app.render(); },
        });
      },

      async "wallet-remove"(el) {
        const e = VS.store.wallet().find((x) => x.id === el.dataset.id);
        if (!e) return;
        const yes = await VS.confirm({
          title: `Remove “${VS.cap(e.word)}” from your wallet?`,
          body: e.sentence ? "The sentence you kept with it goes too. You can undo it right after." : "You can undo it right after.",
          confirmLabel: "Remove",
        });
        if (!yes) return;
        const gone = VS.store.walletRemove(el.dataset.id);
        if (!gone) return;
        VS.app.render();
        VS.toast(`“${VS.cap(gone.word)}” removed from your wallet.`, {
          label: "Undo",
          run: () => { VS.store.walletRestore([gone]); VS.app.render(); },
        });
      },

      async "wallet-clear"() {
        const inAll = st.folder === "all";
        const name = folderName(st.folder);
        const n = snapshot().list.length;
        if (!n) return;
        const yes = await VS.confirm({
          title: inAll ? `Clear ${VS.plural(n, "word")} from your wallet?` : `Clear ${VS.plural(n, "word")} from “${name}”?`,
          body: inAll
            ? "The words and the sentences you kept go too. Your library and your progress are not touched."
            : `Only the words in “${name}” go. Words in your other folders, your library and your progress are not touched.`,
          confirmLabel: inAll ? "Clear wallet" : "Clear folder",
        });
        if (!yes) return;
        const gone = VS.store.walletClear(inAll ? undefined : st.folder);
        VS.app.render();
        VS.toast(inAll ? "Wallet cleared." : `“${name}” cleared.`, {
          label: "Undo",
          run: () => { VS.store.walletRestore(gone); VS.app.render(); },
        });
      },
    },
  };
})();
