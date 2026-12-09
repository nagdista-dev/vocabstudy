/* views/import.js — "Add words": one clear door, then the optional ways in.
   ------------------------------------------------------------------
   Add a word     the page's one job: type it, press Enter. The app fills in
                  the rest (core/autofill.js). "More details" lets you type
                  any field yourself — your typing always wins.
   From text      paste a paragraph (an article, subtitles, an email) and tap
                  the words you don't know; each keeps the sentence it came
                  from. Shared text lands here too: Share → VOLISH on a
                  phone, or the bookmarks-bar button on a computer.
   With AI        a guided batch: your words → ask ChatGPT / Claude → paste
                  its answer → check the cards → add. Kept folded away until
                  asked for, because most visits add one word.

   The library holds each word once: words already in it are marked
   "In your library" and skipped. Everything is saved on this device.
   A spreadsheet is imported in Backup & export (views/data.js), not here.
   core/importer.js parses tables; core/store.js keeps the words.
   ------------------------------------------------------------------ */
(function () {
  "use strict";
  const { html, icon } = VS;

  const DETAILS = ["arabic", "type", "level", "tags", "context", "source", "definition", "example", "ipa", "sense"];

  const st = {
    tab: "type",                  // type | text | ai | ai-topic | ai-ar
    lastAi: "ai",                 // the AI way to reopen
    ai: { mode: "words", words: "", topic: "", count: 10, ar: "", answer: "", rows: [], tags: "", ctx: {}, fromFolder: "", step: 1, via: "" },   // ctx: words from the wallet → { id, context, arabic, source }; fromFolder: a wallet-folder batch, for the Study toast; step: the open wizard step; via: how the prompt left (ChatGPT / Claude / copied)   // With AI
    collect: { text: "", source: "", picked: new Set(), done: "" },   // From text
    form: {},                     // the one-word form
    recent: [],                   // ids added on this screen, newest first
  };

  const clean = (r) => {
    const w = {};
    ["word", "sense", "type", "level", "ipa", "definition", "example", "arabic", "context", "source", "memory"]
      .forEach((k) => { if (r[k]) w[k] = String(r[k]).trim(); });
    w.tags = VS.parseTags(r.tags);
    if (r.synonyms) w.synonyms = VS.parseTags(r.synonyms).slice(0, 6);
    if (r.antonyms) w.antonyms = VS.parseTags(r.antonyms).slice(0, 4);
    if (r.goes) w.goes = VS.parseTags(r.goes).slice(0, 6);
    const mistake = VS.mistakeOf(r);
    if (mistake) w.mistake = mistake;
    return w;
  };

  /** Save words, then let auto-fill complete them in the background. */
  function save(words) {
    const auto = VS.autofill.enabled();
    const result = VS.store.saveUserWords(words.map((w) => {
      const missing = !w.arabic || !w.definition || !w.example || !w.ipa || !w.type;
      return auto && missing ? Object.assign({}, w, { auto: "todo" }) : w;
    }));
    const ids = result.added.map((w) => w.id);
    // A kept word that just became a library word leaves the wallet.
    result.added.forEach((w) => VS.store.walletRemove(VS.wordKey(w.word)));
    st.recent = ids.slice().reverse().concat(st.recent.filter((id) => !ids.includes(id))).slice(0, 12);
    VS.autofill.fill(ids);
    VS.celebrateAdded(result.added);
    return result;
  }

  VS.saveWords = save;          // Share with (views/share.js) adds a received list the same way

  /**
   * Add one word — the library's add box and the form here both use it.
   * Returns the new word, or null (with a toast saying why).
   */
  VS.addWord = function (fields) {
    const w = VS.importer.checkWord(fields);
    if (!VS.addWordReady(w.word, w.sense, w.arabic)) return null;
    if (!VS.autofill.enabled() && !w.arabic) { VS.toast("Add the Arabic meaning (auto-fill is off)."); return null; }
    const r = save([clean(Object.assign({}, w, { tags: fields.tags }))]);
    if (!r.added.length) {
      VS.toast(r.needsArabic.length
        ? `“${w.word}” is already in your library — add the Arabic of this meaning to keep a second word.`
        : "That word and meaning are already in your library.");
      return null;
    }
    VS.sfx.play("pop");
    return r.added[0] || null;
  };

  /**
   * The quick checks before a word is added (and before its spelling is
   * checked): something typed, not Arabic, and not already there with the
   * same Arabic meaning. The same English word with another meaning is fine.
   * Returns the trimmed word, or "" with a toast saying why.
   */
  VS.addWordReady = function (word, sense, arabic) {
    const t = String(word || "").trim();
    if (!t) { VS.toast("Type a word first."); return ""; }
    if (VS.isArabicTyping(t)) { VS.toast("That's Arabic — switch your keyboard to English."); return ""; }
    const twins = VS.words.filter((w) => VS.wordKey(w.word) === VS.wordKey(t));
    if (twins.length) {
      const ar = VS.arKey(arabic);
      if (!ar) { VS.toast(`“${twins[0].word}” is already in your library. Add the Arabic meaning of this one to keep another meaning.`); return ""; }
      if (twins.some((w) => VS.arKey(w.arabic) === ar)) { VS.toast(`“${twins[0].word}” with that Arabic meaning is already in your library.`); return ""; }
    }
    return t;
  };

  /* ── The one-word form (always on screen) ─────────────────────── */
  function field(name, label, opts) {
    const o = opts || {};
    const value = st.form[name] || "";
    const control = o.options
      ? html`<select data-form-field="${name}"><option value="">${o.empty}</option>${o.options.map((v) => html`<option ${v === value ? VS.raw("selected") : ""}>${v}</option>`)}</select>`
      : o.long
        ? html`<textarea data-form-field="${name}" rows="2" dir="auto" placeholder="${o.placeholder || ""}">${value}</textarea>`
        : html`<input data-form-field="${name}" value="${value}" placeholder="${o.placeholder || ""}" ${o.ar ? VS.raw('lang="ar" dir="rtl"') : ""} ${name === "ipa" ? VS.raw('data-ai-k="ipa"') : ""} ${o.list ? VS.raw('list="' + o.list + '"') : ""} autocomplete="off"/>`;
    return html`<label class="form-field ${o.wide ? "is-wide" : ""}"><span>${label}</span>${control}</label>`;
  }

  function typeTab() {
    const auto = VS.autofill.enabled();
    const filled = DETAILS.some((k) => st.form[k]);
    return html`
      <form class="add-form" data-form="one-word" autocomplete="off">
        <div class="add-line">
          <label class="field field-xl">
            <span class="sr-only">English word or phrase</span>
            <input data-form-field="word" id="addWord" dir="auto" value="${st.form.word || ""}" placeholder="Word or phrase" aria-label="English word or phrase"
                   spellcheck="false" autocapitalize="off" enterkeyhint="done"/>
          </label>
          <button class="btn btn-primary btn-lg" type="submit" aria-label="Add this word">${icon("plus", "icon-sm")}<span class="add-label">Add</span></button>
        </div>
        <p class="hint">${auto
          ? (navigator.onLine
            ? "Enter fills in the Arabic meaning and definition."
            : "Saved now. Its meaning fills in when you're back online.")
          : html`Auto-fill is off (Settings), so nothing leaves this device. Add the details below.`}</p>
        <details class="add-more" ${!auto || filled || st.openDetails ? VS.raw("open") : ""}>
          <summary>${icon("chevron-right", "icon-sm")} More details <span class="hint">(optional)</span></summary>
          <div class="word-form">
            ${field("arabic", "Arabic meaning", { ar: true, placeholder: "مثلاً: يستغل - يستفيد من" })}
            ${field("tags", "Tags", { placeholder: "IELTS, work", list: "tagList" })}
            ${field("context", "The sentence you met it in", { wide: true, long: true, placeholder: "The sentence you saw it in — it's the best reminder there is" })}
            ${field("source", "Where you met it", { placeholder: "A series, a book, an email…" })}
            ${field("type", "Type", { options: VS.importer.TYPES, empty: auto ? "Auto" : "—" })}
            ${field("level", "Level (CEFR)", { options: VS.importer.LEVELS, empty: "—" })}
            ${field("definition", "Definition (English)", { wide: true, long: true, placeholder: "What it means, in simple English" })}
            ${field("example", "Example sentence", { wide: true, long: true, placeholder: "A sentence that uses the word" })}
            ${field("ipa", "Pronunciation (IPA)", { placeholder: "/ˈhæbɪt/" })}
            ${field("sense", "Sense", { placeholder: "e.g. tool — only if the word has two meanings" })}
          </div>
          ${VS.ui.tagList()}
        </details>
      </form>`;
  }

  /* ── Tab 5: with AI — the word, the prompt, the answer, a review, Add ──
     Any AI chat (ChatGPT, Claude, Gemini) fills the details; the learner
     checks them in plain fields and adds the word. Nothing is added before Add. */
  /** The words typed in step 1: one per line or separated by commas, no repeats. */
  /* Internal surface for the split import files (views/import-ai.js and
     views/import-text.js): the one session object and the field helper.
     The view and its mount wiring stay here and call VS.importAi.* /
     VS.importText.* at render and action time. */
  VS._importState = () => st;
  VS._importField = field;
  VS.importAi = {};
  VS.importText = {};

  function recent() {
    const seen = new Set();
    const words = [];
    const push = (w) => { if (w && !seen.has(w.id)) { seen.add(w.id); words.push(w); } };
    st.recent.map((id) => VS.byId[id]).forEach(push);
    if (words.length < 6) VS.allWords().slice().reverse().forEach(push);
    if (!words.length) return html`
      <section class="card import-next" id="recentBox" aria-label="What happens after your first word">
        <details class="next-fold">
          <summary class="next-summary"><b>What happens after your first word</b>${icon("chevron-right", "icon-sm recent-chev")}</summary>
          <ol class="import-next-list">
            <li><span class="import-next-when">Today</span><p>The meaning, Arabic and example fill in for you.</p></li>
            <li><span class="import-next-when">Tomorrow</span><p>It comes back in Recall — say how well you remembered it.</p></li>
            <li><span class="import-next-when">Then</span><p>3 days, 1 week, 2 weeks. Each return makes it harder to forget.</p></li>
          </ol>
        </details>
      </section>`;
    return html`
      <section class="card recent-card" id="recentBox" aria-labelledby="recent-title">
        <div class="recent-head">
          <h2 id="recent-title">${st.recent.length ? "Just added" : "Newest words"}</h2>
          <span class="recent-count">${VS.plural(VS.allWords().length, "word")}</span>
        </div>
        <ul class="recent-list">
          ${words.slice(0, 6).map((w) => {
            const waiting = VS.autofill.pending(w.id);
            const s = VS.store.status(w.id);
            return html`<li class="${VS.justAdded.has(w.id) ? "just-added" : ""}">
              <a class="recent-row" href="#/?q=${encodeURIComponent(w.word)}">
                <span class="recent-word"><i class="recent-dot" data-s="${s}" aria-hidden="true"></i><b lang="en" title="${w.word}">${VS.cap(w.word)}</b></span>
                <span class="recent-meta">${waiting ? html`<span>Filling in…</span>` : html`<span class="recent-state" data-s="${s}">${s === "new" ? "New" : s === "learning" ? "Learning" : "Mastered"}</span>`}${[w.type, w.level].filter(Boolean).map((x) => " · " + x).join("")}</span>
              </a>
            </li>`;
          })}
        </ul>
        <div class="recent-foot">
          ${VS.newLeftToday() && VS.store.newWords().length ? html`<a class="btn btn-tonal recent-learn" href="#/new/cards">${icon("cards", "icon-sm")} Learn the new ones</a>` : ""}
          <a class="recent-all" href="#/">All words ${icon("arrow-right", "icon-sm")}</a>
        </div>
      </section>`;
  }

  /* ── From text — tap the words you don't know ─────────────────── */

  /** "It depends on you." → [{ text: "It", word: true, at: 0 }, { text: " " }, …] */
  function takeCapture() {
    const cap = VS.capture;
    if (!cap) return;
    VS.capture = null;
    const words = cap.text.split(/\s+/).filter(Boolean);
    if (cap.text && words.length <= 4 && !/[.!?]\s/.test(cap.text)) {
      st.tab = "type";
      const at = cap.context ? cap.context.toLowerCase().indexOf(cap.text.toLowerCase()) : -1;
      st.form = { word: cap.text.replace(/^[^A-Za-z]+|[^A-Za-z'’]+$/g, ""), context: at >= 0 ? VS.importText.sentenceAt(cap.context, at) : "", source: cap.source };
      st.openDetails = true;
    } else {
      st.tab = "text";
      st.collect = { text: cap.text || cap.context || "", source: cap.source, picked: new Set(), done: "" };
    }
  }

  /* A word from the wallet arrives with its sentence when auto-fill is
     off: nothing may leave the device, so the learner adds the details. */
  function takeWalletDraft() {
    const d = VS.walletDraft;
    if (!d) return;
    VS.walletDraft = null;
    if (d.ar) {
      // An Arabic slip: "From Arabic" with the learner's own words already in
      // the box. The AI answers with the natural English and a full card.
      // Once that card is added, the slip has done its job and leaves.
      st.tab = "ai-ar";
      st.lastAi = "ai-ar";
      st.ai.ctx = {};
      st.ai.fromFolder = "";
      Object.assign(st.ai, { ar: d.ar, answer: "", rows: [], walletIds: (d.items || []).map((e) => e.id), step: 1, via: "" });
      return;
    }
    if (d.ai) {
      // "Make with AI": With AI, the words typed, each one's sentence
      // and Arabic kept for the prompt.
      st.tab = "ai";
      st.lastAi = "ai";
      st.ai.ctx = {};
      st.ai.walletIds = [];
      // A batch from a wallet folder suggests the folder's name as its tag,
      // so the words can be studied together. It is visible and editable.
      st.ai.fromFolder = d.tag || "";
      if (d.tag) st.ai.tags = d.tag;
      d.items.forEach((e) => { st.ai.ctx[e.word.toLowerCase()] = {
        id: e.id, context: e.sentence || "", arabic: e.arabic || "",
        source: e.source ? (e.kind === "meaning" ? "From the meaning of " : "From the example for ") + VS.cap(e.source) : "",
      }; });
      Object.assign(st.ai, { words: d.items.map((e) => e.word).join("\n"), answer: "", rows: [], step: 1, via: "" });
      return;
    }
    st.tab = "type";
    st.ai.walletIds = [];
    st.ai.fromFolder = "";
    st.form = { word: d.word, context: d.context, source: d.source, arabic: d.arabic || "" };
    st.openDetails = true;
  }
  /** The wallet entry a row from the AI belongs to: by the word typed, or by its base form. */
  function walletMatch(word) {
    const k = String(word || "").toLowerCase();
    if (st.ai.ctx[k]) return st.ai.ctx[k];
    const key = VS.wordKey(word);
    const all = Object.values(st.ai.ctx);
    return all.find((c) => c.id === key) || all.find((c) => c.context && VS.findIn({ word }, c.context)) || null;
  }

  const isAiTab = (t) => t in VS.importAi.AI_TAB_MODE;

  /** A secondary way in takes the desk for itself, with one clear way back. */
  function modePanel(open) {
    const text = open === "text";
    return html`
      <section class="add-mode" aria-labelledby="addModeTitle">
        <button class="add-back" type="button" data-action="add-back">${icon("arrow-left", "icon-sm")} Add a word</button>
        <div class="add-mode-body">
          <div class="add-mode-head">
            <h2 id="addModeTitle" tabindex="-1">${text ? "From text" : "With AI"}</h2>
            <p class="hint">${text
              ? "Paste a paragraph, then tap the words you don't know. Each keeps the sentence it came from."
              : "The AI writes the cards. You check every one before anything is added."}</p>
          </div>
          ${text ? VS.importText.textTab() : VS.importAi.aiTab()}
        </div>
      </section>`;
  }

  VS.views.import = {
    title: () => "Add words",

    start(p) {
      const query = new URLSearchParams(p.query || "");
      const tab = query.get("tab");
      st.tab = ["type", "text", "ai", "ai-topic", "ai-ar"].includes(tab) ? tab : "type";
      if (isAiTab(st.tab)) st.lastAi = st.tab;
      takeWalletDraft();
      takeCapture();
      // A deep link opens the mode once; it is not a place the page stays.
      // Leaving the mode must not leave ?tab= behind for the next reload.
      if (tab) {
        query.delete("tab");
        const rest = query.toString();
        VS.replaceAddress("#/add" + (rest ? "?" + rest : ""));
      }
    },

    render() {
      if (isAiTab(st.tab)) st.ai.mode = VS.importAi.AI_TAB_MODE[st.tab];
      const open = st.tab === "text" ? "text" : isAiTab(st.tab) ? "ai" : "";
      const total = VS.allWords().length;
      return html`
        <div class="page add-page view-enter">
          <header class="page-head add-head"><div>
            <h1>Add words</h1>
            <p class="hint">${VS.plural(total, "word")} · saved on this device</p>
          </div></header>

          <div class="add-layout">
            <div class="add-main">
              ${open ? modePanel(open) : html`
              <section class="add-slip" aria-label="Add a word">
                ${typeTab()}
                <div class="add-divide"><span>More than one word?</span></div>
                <div class="way-list">
                  <button class="way-row" type="button" data-action="add-mode" data-value="text">
                    <span class="way-ico" aria-hidden="true">${icon("text")}</span>
                    <span class="way-copy"><b>From text</b><small>Paste text, tap unknown words.</small></span>
                    ${icon("chevron-right", "icon-sm way-chev")}
                  </button>
                  <button class="way-row" type="button" data-action="add-mode" data-value="ai">
                    <span class="way-ico" aria-hidden="true">${icon("bolt")}</span>
                    <span class="way-copy"><b>With AI</b><small>Full cards, from any AI chat.</small></span>
                    ${icon("chevron-right", "icon-sm way-chev")}
                  </button>
                </div>
              </section>`}
            </div>

            <aside class="add-rail">${recent()}</aside>
          </div>

          <div class="add-foot">
            <a class="add-file-link" href="#/data">${icon("folder", "icon-sm")} Have a spreadsheet? Import a .csv or .tsv</a>
            <p class="add-privacy">${icon("lock", "icon-sm")} Only the English word is looked up online.</p>
          </div>
        </div>`;
    },

    mount(root) {
      const collect = VS.$("#collectText", root);
      if (collect) collect.addEventListener("input", () => {
        st.collect.text = collect.value;
        st.collect.picked = new Set();
        st.collect.done = "";
        const box = VS.$("#collectPick");
        if (box) box.innerHTML = String(VS.importText.collectPick());
      });
      // "Join words next to each other into one phrase": the learner's choice, never a guess.
      root.addEventListener("change", (e) => {
        if (!e.target.matches || !e.target.matches("[data-collect-join]")) return;
        st.collect.join = e.target.checked;
        const box = VS.$("#collectPick");
        if (box) box.innerHTML = String(VS.importText.collectPick());
        VS.importText.glossPicked();
      });
      // Esc leaves a secondary mode and puts focus back on the door that opened it.
      // It works wherever focus is, unless a sheet or dialog owns the key.
      root.addEventListener("keydown", (e) => {
        if (e.key !== "Escape" || st.tab === "type") return;
        if (e.target.closest && e.target.closest("dialog[open], .sheet")) return;
        e.preventDefault();
        const was = isAiTab(st.tab) ? "ai" : "text";
        st.tab = "type";
        VS.app.render();
        const back = VS.$(`[data-action="add-mode"][data-value="${was}"]`);
        if (back) back.focus();
      });
      VS.$$("[data-form-field]", root).forEach((el) => {
        el.addEventListener("input", () => {
          st.form[el.dataset.formField] = el.value;
          if (el.dataset.formField === "word") VS.spelling.cancel();
        });
      });
      // With AI: words typed, answer pasted, cards edited — all kept in st.ai.
      // Step 1 → the step-2 buttons wake up together (once, with a pulse).
      const askBtns = VS.$$(".ai-ask .ai-provider", root);
      const wake = () => {
        const ready = VS.importAi.aiReady();
        const why = !VS.profileSet() ? "Choose your level and Arabic first" : st.ai.mode === "words" ? "Type a word first" : "Fill in step 1 first";
        askBtns.forEach((btn) => {
          if (!btn.dataset.tip) btn.dataset.tip = btn.title;
          btn.disabled = !ready;
          btn.title = ready ? btn.dataset.tip : why;
        });
      };
      const words = VS.$("[data-ai-words]", root);
      if (words) words.addEventListener("input", () => { st.ai.words = words.value; wake(); });
      VS.$$("[data-ai-in]", root).forEach((el) => {
        const keep = () => { const k = el.dataset.aiIn; st.ai[k] = k === "count" ? Number(el.value) : el.value; wake(); };
        el.addEventListener("input", keep);
        el.addEventListener("change", keep);
      });
      const aiBox = VS.$("[data-ai-add]", root);
      const review = VS.$("#aiReview", root);
      const readAnswer = () => {
        st.ai.answer = aiBox.value;
        const typed = VS.importAi.aiWords();
        let rows = VS.parseAiWords(aiBox.value);
        // One typed word and an answer without a "word:" line: it's that word.
        if (st.ai.mode === "words" && rows.length === 1 && !rows[0].word && typed.length === 1) rows[0].word = typed[0];
        rows = rows.filter((r) => r.word && !VS.isArabicTyping(r.word));
        st.ai.rows = rows.map((r) => {
          const row = Object.assign({ keep: true }, r);
          if (!row.sense && row.definition) row.sense = VS.senseFrom(row.definition);
          const m = walletMatch(r.word);
          if (m) {
            row.walletId = m.id;
            if (m.context) row.context = m.context;
            if (m.source) row.source = m.source;
            // The learner already knew this meaning when they kept the word:
            // show it in the card so it is checked, not looked up again.
            if (!row.arabic && m.arabic) row.arabic = m.arabic;
          }
          return row;
        });
        if (review) review.innerHTML = String(VS.importAi.aiReview());
        const infos = st.ai.rows.map((r, i) => VS.importAi.aiRowInfo(r, st.ai.rows, i));
        const fine = st.ai.rows.filter((r, i) => !VS.importAi.aiRowBlocked(infos[i]));
        const skipped = st.ai.rows.length - fine.length;
        VS.aiFillStatus(aiBox.closest(".ai-fill"), fine.map((r) => r.word), !!aiBox.value.trim());
        const status = aiBox.closest(".ai-fill").querySelector(".ai-fill-status");
        if (status && st.ai.rows.length) {
          status.hidden = false;
          status.classList.toggle("is-ok", fine.length > 0);
          const kinds = infos.map((i) => i.kind);
          const missingAr = kinds.some((k) => k === "needar" || k === "bad");
          const allThere = kinds.every((k) => k === "dup" || k === "repeat");
          status.innerHTML = fine.length
            ? String(html`${icon("check", "icon-sm")}<span><b>${VS.plural(fine.length, "word")} ready</b>${skipped ? " — " + skipped + " skipped" : ""} — check ${fine.length === 1 ? "it" : "them"} in the next step.</span>`)
            : allThere
              ? String(html`${icon("book", "icon-sm")}<span>Nothing new here — ${st.ai.rows.length === 1 ? "this word is" : "these words are"} already in your library.</span>`)
              : missingAr
                ? String(html`${icon("info", "icon-sm")}<span>Nothing can be added yet — give each second meaning its own Arabic.</span>`)
                : String(html`${icon("info", "icon-sm")}<span>Nothing can be added yet — the reasons are on the next step.</span>`);
        }
      };
      if (aiBox) {
        aiBox.addEventListener("input", readAnswer);
        // A paste is one deliberate act: read it, and when it holds words,
        // open the review without making the learner find the Next button.
        // Typing never moves the page on its own.
        aiBox.addEventListener("paste", () => {
          setTimeout(() => {
            readAnswer();
            if (st.ai.rows.length && st.ai.step === 3) {
              VS.importAi.showStep(4, { note: VS.importAi.aiStepNote(), focus: "review" });
            }
          }, 0);
        });
      }
      if (review) {
        review.addEventListener("input", (e) => {
          const i = e.target.dataset.aiRow;
          if (i != null) { st.ai.rows[Number(i)][e.target.dataset.aiK] = e.target.value; VS.importAi.refreshAiReview(); }
          if (e.target.matches("[data-ai-tags]")) st.ai.tags = e.target.value;
        });
        review.addEventListener("change", (e) => {
          const i = e.target.dataset.aiKeep;
          if (i == null) return;
          st.ai.rows[Number(i)].keep = e.target.checked;
          VS.importAi.refreshAiReview();
        });
      }
      VS.ui.watchMark(VS.$("#addWord", root));
      VS.ui.watchKeyboard(VS.$("#addWord", root), { lookup: true });
      VS.ui.watchDuplicate(VS.$("#addWord", root), VS.$("#addWord", root) && VS.$("#addWord", root).closest(".add-line"));
      const form = VS.$("[data-form='one-word']", root);
      if (form) form.addEventListener("submit", (e) => { e.preventDefault(); VS.views.import.actions["form-add"](); });
      const first = VS.$("#addWord", root);
      if (first && matchMedia("(hover: hover)").matches) first.focus({ preventScroll: true });
    },

    actions: {
      async "add-ai-copy"(el) {
        if (!VS.importAi.aiReady()) { VS.importAi.aiWhy(); return; }
        if (st.ai.mode === "words" && VS.importAi.aiWords().some((w) => VS.isArabicTyping(w))) { VS.toast("Type the English words — the AI adds the Arabic."); return; }
        st.ai.via = "Copy prompt";
        const ok = await VS.copyWithFeedback(VS.importAi.aiPromptNow(), el, "Your prompt");
        if (ok) { st.ai.via = "Prompt copied"; VS.importAi.showStep(3, { note: "Prompt copied", focus: "paste" }); }
      },
      /* A new chat with the prompt already typed (both read ?q=). The prompt is
         copied too, so a long one — or Gemini — still works with one paste. */
      "ai-open"(el) {
        if (!VS.importAi.aiReady()) { VS.importAi.aiWhy(); return; }
        if (st.ai.mode === "words" && VS.importAi.aiWords().some((w) => VS.isArabicTyping(w))) { VS.toast("Arabic? Use “From Arabic”."); return; }
        st.ai.via = el.dataset.to === "claude" ? "Claude" : "ChatGPT";
        VS.aiOpen(el.dataset.to, VS.importAi.aiPromptNow());
        VS.importAi.showStep(3, { note: st.ai.via + " opened", focus: "paste" });
      },
      "ai-next"(el) {
        const to = Number(el.dataset.next) || 1;
        if (to === 2 && !VS.importAi.aiReady()) { VS.importAi.aiWhy(); return; }
        if (to === 4 && !st.ai.rows.length) {
          VS.toast("Paste the AI's answer first.");
          const box = VS.$("[data-ai-add]");
          if (box) box.focus();
          return;
        }
        VS.importAi.showStep(to, { note: to === 4 ? VS.importAi.aiStepNote() : "", focus: to === 4 ? "review" : "title" });
      },
      "ai-step"(el) {
        const n = Number(el.dataset.step) || 1;
        if (el.dataset.via === "paste") st.ai.via = "Pasted directly";
        VS.importAi.showStep(n, { focus: n === 1 ? "words" : n === 3 ? "paste" : "title" });
      },
      /* The two optional doors on the slip. */
      "add-mode"(el) {
        st.tab = el.dataset.value === "ai" ? st.lastAi || "ai" : "text";
        if (isAiTab(st.tab)) st.ai.mode = VS.importAi.AI_TAB_MODE[st.tab];
        VS.app.render();
        const title = VS.$("#addModeTitle");
        if (title) title.focus({ preventScroll: true });
      },
      "add-back"() {
        const was = isAiTab(st.tab) ? "ai" : "text";
        st.tab = "type";
        VS.app.render();
        const door = VS.$(`[data-action="add-mode"][data-value="${was}"]`);
        if (door) door.focus();
      },
      /* With AI starts from your words, a topic or Arabic. One mode at a time. */
      "add-ai-mode"(el) {
        const v = el.dataset.value;
        if (v === st.tab) return;
        Object.assign(st.ai, { answer: "", rows: [], walletIds: [], fromFolder: "", step: 1, via: "" });
        st.tab = v;
        st.lastAi = v;
        VS.app.render();
        const title = VS.$("#addModeTitle");
        if (title) title.focus({ preventScroll: true });
      },
      "ai-add"() {
        const globalTags = VS.parseTags(st.ai.tags);
        const fromFolder = st.ai.fromFolder;
        const batchTag = globalTags[0] || "";
        const rows = st.ai.rows;
        const infos = rows.map((r, i) => VS.importAi.aiRowInfo(r, rows, i));
        const words = rows.filter((r, i) => r.keep && !VS.importAi.aiRowBlocked(infos[i])).map((r) => {
          const w = { word: r.word, tags: [...new Set(globalTags)] };
          ["arabic", "sense", "definition", "example", "type", "level", "ipa", "context", "source", "memory"]
            .forEach((k) => { if (r[k]) w[k] = String(r[k]).trim(); });
          if (r.synonyms) w.synonyms = VS.parseTags(r.synonyms).slice(0, 6);
          if (r.antonyms) w.antonyms = VS.parseTags(r.antonyms).slice(0, 4);
          if (r.goes) w.goes = VS.parseTags(r.goes).slice(0, 6);
          const mistake = VS.mistakeOf(r);
          if (mistake) w.mistake = mistake;
          return w;
        });
        if (!words.length) return;
        const r = save(words);
        // A wallet word the AI turned into its base form ("postponed" → "postpone") leaves the wallet too.
        const addedKeys = new Set(r.added.map((w) => VS.wordKey(w.word)));
        st.ai.rows.forEach((row) => { if (row.walletId && addedKeys.has(VS.wordKey(row.word))) VS.store.walletRemove(row.walletId); });
        // Arabic slips have no English headword to match yet: they leave by id
        // once their cards are added.
        if (r.added.length && (st.ai.walletIds || []).length) st.ai.walletIds.forEach((id) => VS.store.walletRemove(id));
        if (r.added.length) VS.sfx.play("pop");
        if (r.needsArabic.length) VS.toast(`“${r.needsArabic[0].word}” is already in your library — add this meaning's Arabic to keep a second word.`);
        else if (!r.added.length) { VS.toast("Those words and meanings are already in your library."); VS.app.render(); return; }
        // Added: every field is empty again, ready for the next words (tags kept on purpose).
        Object.assign(st.ai, { words: "", topic: "", ar: "", answer: "", rows: [], ctx: {}, walletIds: [], fromFolder: "", step: 1, via: "" });
        // The new words are the point: show them at once in the whole library.
        location.hash = "#/?added=today";   // lands on the list (entry scroll), new rows highlighted
        // A batch from a wallet folder can be studied at once. The tag is
        // whatever is in the field (the folder's name, unless edited).
        if (!r.needsArabic.length && r.added.length && fromFolder && batchTag) {
          VS.toast(`Added ${VS.plural(r.added.length, "word")} with the tag #${batchTag}.`, {
            label: "Study",
            run: () => { location.hash = "#/pick/cards?tag=" + encodeURIComponent(batchTag); },
          });
        }
      },

      "collect-tok"(el) {
        const i = Number(el.dataset.i);
        const c = st.collect;
        if (c.picked.has(i)) c.picked.delete(i); else c.picked.add(i);
        c.done = "";
        const src = VS.$("#collectSource");
        if (src) c.source = src.value;
        const box = VS.$("#collectPick");
        if (box) box.innerHTML = String(VS.importText.collectPick());
        VS.importText.glossPicked();
        const again = VS.$(`[data-action="collect-tok"][data-i="${i}"]`);
        if (again) again.focus({ preventScroll: true });
      },
      "collect-save"() {
        const c = st.collect;
        const src = VS.$("#collectSource");
        if (src) c.source = src.value.trim();
        // The gloss fetched for the appointment is the meaning: it keeps a word
        // already in the library apart from a genuinely different meaning.
        const fresh = VS.importText.pickedPhrases().filter((p) => {
          const twins = VS.words.filter((w) => VS.wordKey(w.word) === VS.wordKey(p.word));
          if (!twins.length) return true;
          const ar = VS.arKey(VS.importText.gloss[p.word] || "");
          return !!ar && !twins.some((w) => VS.arKey(w.arabic) === ar);
        });
        if (!fresh.length) { VS.toast("Those words are already in your library — or their meanings are."); return; }
        const r = save(fresh.map((p) => ({ word: p.word, arabic: VS.importText.gloss[p.word] || "", context: p.context, source: c.source, tags: [] })));
        c.picked = new Set(); c.text = ""; c.source = "";
        c.done = `Added ${VS.plural(r.added.length, "word")}, each with its sentence.`;
        VS.sfx.play("done");
        VS.app.render();
      },
      "bookmarklet-tip"(el, e) {
        // A click inside the app does nothing useful: it's meant for the bookmarks bar.
        e.preventDefault();
        VS.toast("Drag this button to your bookmarks bar.");
      },

      async "form-add"() {
        const input = VS.$("#addWord");
        // Arabic typed: find the English word first («تحدي» → challenge).
        const fromArabic = VS.isArabicTyping(st.form.word);
        if (fromArabic) {
          const en = await VS.spelling.chooseEnglish(st.form.word, input && input.closest(".add-line"));
          if (!en) return;
          st.form.word = en;
          if (input) input.value = en;
        }
        if (!VS.addWordReady(st.form.word, st.form.sense, st.form.arabic)) return;
        // A typo would be taught as the right answer: ask first (core/spelling.js).
        const word = fromArabic ? st.form.word : await VS.spelling.confirm(st.form.word, input && input.closest(".add-line"));
        if (!word) return;
        st.form.word = word;
        if (!VS.addWord(st.form)) return;
        st.form = st.form.tags ? { tags: st.form.tags } : {};        // keep the tags for the next word
        st.openDetails = false;
        VS.app.render();
        const first = VS.$("#addWord");
        if (first) first.focus();
      },

      "collect-clear"() { st.collect.picked = new Set(); VS.app.render(); },
    },
  };

  // Each filled word updates "Just added" while you're on this screen.
  // Only the list is redrawn, so typing the next word isn't interrupted.
  VS.autofill.onFill((id, oldId) => {
    if (oldId && oldId !== id) st.recent = st.recent.map((r) => (r === oldId ? id : r));
    const box = VS.app.current() === "import" && (st.tab === "type" || isAiTab(st.tab)) && VS.$("#recentBox");
    if (box) box.outerHTML = String(recent());
  });
})();
