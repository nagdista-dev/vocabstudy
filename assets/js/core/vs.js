/* core/vs.js — the app namespace, the word registry and tiny helpers.
   ------------------------------------------------------------------
   Why one global (window.VS)? The site must open with a double-click
   (file://), where ES modules are blocked by the browser. Classic
   scripts + one namespace keep it working everywhere, and every
   shared thing has exactly one name: VS.something.

   Load order (see index.html): core/* → views/* → app.js.
   ------------------------------------------------------------------ */
(function () {
  "use strict";

  const VS = (window.VS = {
    words: [],     // the library: every word once, in the order it was added
    byId: {},      // word id → word
    views: {},     // screen name → view object (see views/*.js)
  });

  /* ── The word library ───────────────────────────────────────────
     There are no "days" or sets: every word lives once in one library.
     A word's id is the word itself (plus its sense when it has two
     meanings): "borrow", "axe (tool)". So the same word can't be added
     twice, and progress belongs to the word, not to when it was added.

     Each word: { id, word, sense, type, level, ipa, definition, example,
                  arabic, synonyms: [], antonyms: [], tags: [], added: "YYYY-MM-DD",
                  context, source,   where the learner met it (the sentence, and where)
                  mine: [],          sentences the learner wrote with it ("Use it")
                  goes: [],          the words it goes with ("heavy rain"), from auto-fill
                  memory,            one memory hook, often from the AI
                  mistake: { wrong, right, why }   one mistake worth avoiding
                  audio: { us, uk }  recordings from the dictionary (auto-fill) }
     Every word is the learner's own: the app ships with none. They are
     saved by core/store.js and join VS.words at start-up. */

  /** The id of a word: lower case, single spaces, curly quotes straightened. */
  VS.wordKey = (word, sense) =>
    (String(word || "").trim() + (sense ? " (" + String(sense).trim() + ")" : ""))
      .toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ");

  /**
   * An Arabic meaning as a key: the short vowels and tatweel go, the alef and
   * ya forms are unified, punctuation becomes a space, and a leading "ال" is
   * dropped. So "البنك." and "بنك" are one meaning — and "ضفة" is another.
   */
  VS.arKey = (text) => String(text || "")
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[.,،؛;:!?؟'"“”‘’()\[\]{}<>\/\\|+\-_=*&^%$#@~`]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/^ال(?=\S{3,})/, "");

  /**
   * A word's id: the headword (plus its sense), and — only when the same
   * English word is kept with another Arabic meaning — a hidden variant:
   * "bank" and "bank~ضفه". The variant never shows in the interface.
   */
  VS.wordId = (word, sense, variant) =>
    VS.wordKey(word, sense) + (variant ? "~" + String(variant).trim() : "");

  /** The id a stored word already has (library entries keep their variant). */
  VS.idOf = (w) => VS.wordId(w && w.word, w && w.sense, w && w.variant);

  /** The first word with this headword, whatever its sense or Arabic meaning. */
  VS.findWord = (word) => {
    const head = VS.wordKey(word);
    return VS.words.find((w) => VS.wordKey(w.word) === head) || null;
  };

  /** The word with this headword AND this Arabic meaning — the duplicate test.
      A sense label only names a meaning; the Arabic is what tells two apart. */
  VS.findSameWord = (word, sense, arabic) => {
    const head = VS.wordKey(word);
    const ar = VS.arKey(arabic);
    return VS.words.find((w) => VS.wordKey(w.word) === head && VS.arKey(w.arabic) === ar) || null;
  };

  /** "—", "n/a", "none"… mean the AI had nothing to give, not a value. */
  const NO_VALUE = /^(?:—|–|-|n\/?a|none|null|nil|nothing|لا يوجد|لا|غير متاح|<.*>)$/i;

  /**
   * One mistake worth avoiding, cleaned: { wrong, right, why } or null.
   * Accepts the AI's object, its three flat fields, or one line written as
   * "what learners say → the fix". The AI is allowed to know only the rule
   * (why) or only the two sentences; nothing is invented to fill a gap.
   */
  VS.cleanMistake = function (m) {
    if (!m) return null;
    if (typeof m === "string") {
      const line = m.trim();
      if (!line || NO_VALUE.test(line)) return null;
      const parts = line.split(/\s*(?:→|->|=>)\s*/);
      return parts.length === 2
        ? { wrong: parts[0].trim().slice(0, 300), right: parts[1].trim().slice(0, 300), why: "" }
        : { wrong: "", right: "", why: line.slice(0, 300) };
    }
    const take = (v) => { const s = String(v == null ? "" : v).trim(); return !s || NO_VALUE.test(s) ? "" : s.slice(0, 300); };
    const wrong = take(m.wrong), right = take(m.right), why = take(m.why);
    return wrong || right || why ? { wrong, right, why } : null;
  };
  /** The mistake fields as they arrive from the AI parser or a table row. */
  VS.mistakeOf = (r) => VS.cleanMistake({
    wrong: r.mistakeWrong || (r.mistake && typeof r.mistake === "object" ? r.mistake.wrong : ""),
    right: r.mistakeRight || (r.mistake && typeof r.mistake === "object" ? r.mistake.right : ""),
    why: r.mistakeWhy || (typeof r.mistake === "string" ? r.mistake : r.mistake && r.mistake.why),
  });

  /**
   * Put words in the library. Returns { added, skipped, needsArabic }:
   * one English word lives once per Arabic meaning. The same word with a
   * different Arabic meaning is a second word (with a hidden variant id);
   * without Arabic there is no way to tell two meanings apart, so it waits.
   */
  VS.addWords = function (list) {
    const out = { added: [], skipped: [], needsArabic: [] };
    (list || []).forEach((raw) => {
      if (!raw || !raw.word) return;
      const w = Object.assign({ sense: "" }, raw);
      // Type and level get display defaults below; remember whether they were
      // really given, so the store saves only those and auto-fill can fill the rest.
      Object.defineProperty(w, "given", { value: { type: !!raw.type, level: !!raw.level }, enumerable: false });
      w.sense = String(w.sense || "").trim().slice(0, 60);
      // "Habit (N)": the sense only repeats the word type, which a badge already shows.
      if (/^(n|v|adj|adv|noun|verb|adjective|adverb)\.?$/i.test(w.sense)) w.sense = "";
      w.word = VS.naturalCase(String(w.word).trim(), w.example);
      w.arabic = w.arabic || "";
      w.definition = w.definition || "";
      w.example = w.example || "";
      w.ipa = w.ipa || "";
      w.level = w.level || "";                                         // only if you set it
      w.type = w.type || (/\s/.test(w.word) ? "Phrase" : "Noun");     // until auto-fill knows better
      w.tags = Array.isArray(w.tags) ? w.tags : VS.parseTags(w.tags);
      w.synonyms = Array.isArray(w.synonyms) ? w.synonyms : VS.parseTags(w.synonyms).slice(0, 6);
      w.antonyms = (Array.isArray(w.antonyms) ? w.antonyms : VS.parseTags(w.antonyms)).slice(0, 4);
      w.goes = (Array.isArray(w.goes) ? w.goes : VS.parseTags(w.goes)).slice(0, 6);   // collocations: "heavy rain"
      w.memory = String(w.memory || "").trim().slice(0, 300);
      w.mistake = VS.cleanMistake(w.mistake || { wrong: w.mistakeWrong, right: w.mistakeRight, why: w.mistakeWhy });
      delete w.mistakeWrong; delete w.mistakeRight; delete w.mistakeWhy;
      w.context = String(w.context || "").trim();
      w.source = String(w.source || "").trim();
      w.mine = Array.isArray(w.mine) ? w.mine : [];
      w.added = w.added || VS.todayKey();

      // The same English word may live twice only when its Arabic meaning differs.
      const same = VS.findSameWord(w.word, w.sense, w.arabic);
      if (same) { out.skipped.push(w); return; }
      // Without Arabic, a second meaning of the same headword cannot be told
      // apart from the first — whatever its sense label says.
      const head = VS.wordKey(w.word);
      if (!VS.arKey(w.arabic) && VS.words.some((x) => VS.wordKey(x.word) === head)) {
        out.needsArabic.push(w); return;
      }
      const base = VS.wordKey(w.word, w.sense);
      const twins = VS.words.filter((x) => VS.wordKey(x.word, x.sense) === base);
      let variant = String(raw.variant || "").trim();
      if (twins.length) {
        const ar = VS.arKey(w.arabic);
        if (!ar) { out.needsArabic.push(w); return; }
        // A word stored without a variant is the primary one: if it loads after
        // its variant twin, it still takes the base id (its progress lives there).
        if (!variant) variant = twins.some((x) => !x.variant) ? ar : "";
        let n = 2;
        const want = variant;
        while (variant && twins.some((x) => x.variant === variant)) variant = want + "-" + n++;
      }
      w.variant = variant;
      w.id = VS.wordId(w.word, w.sense, variant);

      if (VS.byId[w.id]) { out.skipped.push(w); return; }
      VS.words.push(w);
      VS.byId[w.id] = w;
      out.added.push(w);
    });
    return out;
  };

  /** Take words out of the library (the store deletes them from storage). */
  VS.removeWords = function (ids) {
    const gone = new Set(ids);
    VS.words = VS.words.filter((w) => !gone.has(w.id));
    ids.forEach((id) => delete VS.byId[id]);
  };

  /** "IELTS, work;travel" → ["IELTS", "work", "travel"] — tags group words your way. */
  VS.parseTags = (text) => [...new Set(String(text || "").split(/[,;،#]+/).map((t) => t.trim()).filter(Boolean))].slice(0, 12);

  /** Every tag in the library, most used first → [{ tag, count }] */
  VS.allTags = function () {
    const n = {};
    VS.words.forEach((w) => w.tags.forEach((t) => { n[t] = (n[t] || 0) + 1; }));
    return Object.keys(n).sort((a, b) => n[b] - n[a] || a.localeCompare(b)).map((tag) => ({ tag, count: n[tag] }));
  };

  /** Show a headword the way it is written in a sentence: "Get Used To" →
      "get used to". Learners copy what they see, and Spell checks every
      letter. "I", acronyms, days, months, languages and words the example
      capitalises mid-sentence keep their capital (wednesday → Wednesday).
      The id is lower case, so progress stays. */
  // "May" and "March" are left out: they are everyday words too (may, march).
  const PROPER = new Set(("monday tuesday wednesday thursday friday saturday sunday january february april " +
    "june july august september october november december english arabic french german spanish italian chinese " +
    "japanese turkish russian egyptian american british european african asian muslim christian christmas ramadan eid"
  ).split(" "));
  VS.naturalCase = function (text, example) {
    const ex = String(example || "");
    return String(text || "").replace(/[A-Za-z’']+/g, (t) => {
      // Days, months and languages always take a capital: wednesday → Wednesday.
      if (PROPER.has(t.toLowerCase())) return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
      if (t === "I" || !/^[A-Z][a-z’']*$/.test(t)) return t;        // I, TV, iPhone stay as written
      const mid = new RegExp("[^.!?\\s]\\s+" + t + "\\b").test(ex);
      return mid ? t : t.toLowerCase();
    });
  };

  VS.allWords = () => VS.words;

  /* ── HTML templating ─────────────────────────────────────────────
     html`<p>${text}</p>` escapes every value, so word data can never
     break the page. Wrap trusted markup in VS.raw() to skip escaping.
     Arrays are joined, so html`${items.map(renderItem)}` just works. */

  const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  VS.escape = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (c) => ESC[c]);

  function Raw(s) { this.s = s; }
  Raw.prototype.toString = function () { return this.s; };
  VS.raw = (s) => new Raw(String(s));

  function piece(v) {
    if (v instanceof Raw) return v.s;
    if (Array.isArray(v)) return v.map(piece).join("");
    if (v === false || v == null) return "";
    return VS.escape(v);
  }
  VS.html = function (strings, ...values) {
    let out = strings[0];
    values.forEach((v, i) => {
      // Inside an attribute (aria-pressed="${on}", data-value="${false}") a
      // boolean is its text, "true" or "false". Elsewhere false renders
      // nothing, so ${cond && html`…`} still works.
      const inAttr = typeof v === "boolean" && /="$/.test(strings[i]);
      out += (inAttr ? String(v) : piece(v)) + strings[i + 1];
    });
    return new Raw(out);
  };

  /* ── Small utilities ──────────────────────────────────────────── */

  VS.$ = (sel, root) => (root || document).querySelector(sel);
  VS.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  /** history.replaceState that never throws: on file:// the origin is
      opaque and Chrome refuses the call outright — and at boot that
      refusal used to stop app.js before it ever drew a screen. The
      address is a nicety (clean URLs, filter state), never worth dying for. */
  VS.replaceAddress = (url) => { try { history.replaceState(null, "", url); } catch (e) { /* file:// */ } if (VS.onAddressReplace) VS.onAddressReplace(url); };

  /**
   * The splash gate (app.js): hold the boot splash for at least minMs
   * unless the learner skips it. Pure timing — no DOM, no storage.
   * Contract: promise never rejects; skip() releases the duration
   * condition only ("released"); cancel() is for the boot error path
   * ("cancelled"). Whichever comes first wins; later calls are ignored.
   */
  VS.splashWait = function (minMs) {
    let timer = 0, done = false, release;
    const promise = new Promise((r) => { release = r; });
    const finish = (value) => { if (done) return; done = true; clearTimeout(timer); release(value); };
    timer = setTimeout(() => finish("released"), Math.max(0, minMs || 0));
    return { promise, skip: () => finish("released"), cancel: () => finish("cancelled") };
  };

  /** Fisher–Yates: an unbiased shuffle (sort(() => Math.random() - .5) is not). */
  VS.shuffle = function (list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  VS.escapeRegExp = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  VS.levelGroup = (level) => "lvl-" + String(level || "B").charAt(0).toLowerCase();

  VS.plural = (n, one, many) => n + " " + (n === 1 ? one : many || one + "s");

  /** Local calendar date as "YYYY-MM-DD" (local, not UTC: a late-night
      session in Cairo still counts for today). */
  VS.dateKey = (d) =>
    d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  VS.todayKey = () => VS.dateKey(new Date());
  /** A word as a title: first letter capital ("Achieve", "Take off"). Display only — stored words and answer checks never change. */
  VS.cap = (s) => { const t = String(s || ""); return t ? t.charAt(0).toUpperCase() + t.slice(1) : t; };
  /** A word's IPA as learners see it: one way to write r (/ɹ/ → /r/), no
      dictionary syllable dots, and optional sounds written in, not in
      brackets (/ˈæk.(t)ʃu.ə.li/ → /ˈæktʃuəli/). The stress dots still read the original. */
  VS.ipaText = (w) => String((w && w.ipa) || "").replace(/ɹ/g, "r").replace(/[()]/g, "").replace(/\./g, "");
  VS.yesterdayKey = () => VS.dateKey(new Date(Date.now() - 864e5));

  VS.formatTime = function (ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  };

  /** Load a script that ships with the app (assets/vendor/) only when a screen needs it.
      Resolves with window[name]; the same promise is reused, a failure can be retried. */
  const loading = {};
  VS.loadScript = function (src, name) {
    if (window[name]) return Promise.resolve(window[name]);
    if (!loading[src]) {
      loading[src] = new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = src;
        s.onload = () => { if (window[name]) resolve(window[name]); else { delete loading[src]; s.remove(); reject(new Error("missing " + name)); } };
        s.onerror = () => { delete loading[src]; s.remove(); reject(new Error("missing " + src)); };
        document.head.appendChild(s);
      });
    }
    return loading[src];
  };

  /** Load one of the app's own view scripts on first use (lazy screens:
      word-image, print, pairs, share, transfer). Resolves on load
      regardless of globals; the promise is cached, a failure can retry. */
  const loadingViews = {};
  VS.loadView = function (src) {
    if (!loadingViews[src]) {
      loadingViews[src] = new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = src;
        s.onload = () => resolve();
        s.onerror = () => { delete loadingViews[src]; s.remove(); reject(new Error("missing " + src)); };
        document.head.appendChild(s);
      });
    }
    return loadingViews[src];
  };

  /** Load a view stylesheet on first use, inserted before motion.css so
      the cascade order (views, then motion/system) is preserved. */
  const loadingStyles = {};
  VS.loadStyle = function (href) {
    if (document.querySelector('link[href="' + href + '"]')) return Promise.resolve();
    if (!loadingStyles[href]) {
      loadingStyles[href] = new Promise((resolve, reject) => {
        const l = document.createElement("link");
        l.rel = "stylesheet";
        l.href = href;
        l.onload = () => resolve();
        l.onerror = () => { delete loadingStyles[href]; l.remove(); reject(new Error("missing " + href)); };
        const motion = document.querySelector('link[href*="css/motion.css"]');
        if (motion) motion.before(l); else document.head.appendChild(l);
      });
    }
    return loadingStyles[href];
  };

  let toastTimer;
  let toastCap;            // the hard limit: a hovered or focused toast still goes away
  let undos = [];          // what "Undo" will take back, newest last (several changes in a row add up)
  /** Put the toast away completely: no invisible button left behind, nothing left to undo. */
  function hideToast() {
    const el = VS.$("#toast");
    clearTimeout(toastTimer);
    clearTimeout(toastCap);
    undos = [];
    document.body.classList.remove("has-undo");
    if (!el) return;
    el.classList.remove("is-on", "has-action");
    const b = el.querySelector(".toast-action");
    if (b) b.remove();
  }
  function undoAll() {
    const list = undos.slice().reverse();
    hideToast();
    list.forEach((run) => run());
    // The Undo button that held focus has just been removed. If nothing else
    // claimed focus, return the keyboard to the screen instead of <body>.
    if (document.activeElement === document.body) {
      const view = VS.$("#view");
      if (view) view.focus({ preventScroll: true });
    }
  }
  /**
   * A short message at the bottom. With `action` ({ label, run }) it carries one
   * "Undo" button and stays 6 seconds — paused while a finger or the keyboard
   * is on it, but never past 10 seconds, so a resting pointer cannot leave it
   * on screen forever. A second change before then joins the first ("2
   * changes"): Undo takes back both, so nothing is lost silently. Ctrl/Cmd+Z
   * works too.
   */
  VS.toast = function (message, action) {
    const el = VS.$("#toast");
    if (!el) return;
    const wasOn = el.classList.contains("is-on");   // a repeat while visible restarts the rise below
    const hadUndoFocus = el.contains(document.activeElement);   // textContent below destroys the button: refocus its replacement
    if (!action) hideToast();
    if (action) undos.push(action.run);
    el.textContent = action && undos.length > 1 ? message + " · " + undos.length + " changes" : message;
    el.classList.toggle("has-action", !!action);
    document.body.classList.toggle("has-undo", !!action);
    if (action) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "toast-action";
      b.textContent = action.label || "Undo";
      b.addEventListener("click", undoAll, { once: true });
      el.append(" ", b);
      if (hadUndoFocus) b.focus({ preventScroll: true });
    }
    if (wasOn) { el.classList.remove("is-on"); void el.offsetWidth; }   // forced reflow: the rise replays
    el.classList.add("is-on");
    clearTimeout(toastTimer);
    clearTimeout(toastCap);
    toastTimer = setTimeout(hideToast, action ? 6000 : 2200);
    if (action) toastCap = setTimeout(hideToast, 10000);
  };
  document.addEventListener("DOMContentLoaded", () => {
    const el = VS.$("#toast");
    if (!el) return;
    const pause = () => { if (undos.length) clearTimeout(toastTimer); };
    const resume = () => { if (undos.length) { clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, 4000); } };
    el.addEventListener("pointerenter", pause);
    el.addEventListener("focusin", pause);
    el.addEventListener("pointerleave", resume);
    el.addEventListener("focusout", resume);
  });
  // Ctrl/Cmd+Z takes back the last change while its Undo is on screen (not inside a text field).
  document.addEventListener("keydown", (e) => {
    if (!undos.length || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "z" || e.shiftKey) return;
    if (/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName)) return;
    e.preventDefault();
    undoAll();
  });

  /* ── Asking before something is lost ────────────────────────────
     The browser's confirm() blocks the page, cannot be styled and
     wears the browser's voice, not ours. Every destructive action asks
     here instead: the app's own sheet, one sentence about what goes,
     the safe choice holding the focus, and the action named in red.
     `VS.confirm({...})` resolves true only when the learner says yes. */
  let confirmDialog;
  VS.confirm = function ({ title, body, confirmLabel = "Continue", cancelLabel = "Cancel" }) {
    return new Promise((resolve) => {
      if (!confirmDialog) {
        confirmDialog = document.createElement("dialog");
        confirmDialog.id = "confirm";
        confirmDialog.className = "sheet confirm";
        document.body.appendChild(confirmDialog);
      }
      const dlg = confirmDialog;
      if (dlg.open) dlg.close("cancel");
      dlg.setAttribute("role", "alertdialog");
      dlg.setAttribute("aria-labelledby", "confirmTitle");
      dlg.setAttribute("aria-describedby", "confirmBody");
      dlg.innerHTML = `
        <div class="confirm-body">
          <span class="confirm-mark" aria-hidden="true">${VS.icon("trash", "icon-lg")}</span>
          <h2 id="confirmTitle"></h2>
          <p id="confirmBody"></p>
        </div>
        <div class="confirm-foot">
          <button class="btn" type="button" data-confirm="no"></button>
          <button class="btn btn-danger" type="button" data-confirm="yes"></button>
        </div>`;
      dlg.querySelector("#confirmTitle").textContent = title;
      dlg.querySelector("#confirmBody").textContent = body;
      dlg.querySelector('[data-confirm="no"]').textContent = cancelLabel;
      dlg.querySelector('[data-confirm="yes"]').textContent = confirmLabel;

      let answered = false;
      const answer = (yes) => {
        if (answered) return;
        answered = true;
        dlg.close();
        resolve(yes);
      };
      dlg.onclick = (e) => {
        const btn = e.target.closest("[data-confirm]");
        if (btn) return answer(btn.dataset.confirm === "yes");
        if (e.target === dlg) answer(false);        // the backdrop
      };
      dlg.onclose = () => {                         // Escape
        if (answered) return;
        answered = true;
        resolve(false);
      };
      dlg.showModal();
      // The safe choice holds the focus, so Enter never destroys anything.
      dlg.querySelector('[data-confirm="no"]').focus();
    });
  };
})();
