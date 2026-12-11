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

  /* ── Same meaning, fuzzier than exact ─────────────────────────────
     VS.meaningTier is the single decision seam for surfaces where a
     learner SEES the decision (AI review, manual/text/share/edit/CSV
     gates). It must never be routed into VS.addWords, VS.findSameWord,
     boot load or mergeJSON: those stay exact-only by design, so stored
     twins (بنك + مصرف saved on purpose, with their progress) load
     intact instead of being silently dropped as "the same meaning".
     The helpers are self-contained here (core/autofill.js may not be
     loaded when a test harness loads only vs.js; its light stemming in
     core() is mirrored, not imported). */
  const MT_AR_PARTICLES = new Set(("في من إلى الي على علي عن ما لا هو هي أن إن ان").split(" "));
  const mtArStem = (token) => {
    let w = String(token || "");
    if (w.startsWith("ال")) w = w.slice(2);
    if (w.length > 3 && /^[يتان]/.test(w)) w = w.slice(1);
    if (w.length > 3 && /[يا]$/.test(w)) w = w.slice(0, -1);
    return w;
  };
  const mtArStems = (arabic) => {
    const key = VS.arKey(arabic);
    if (!key) return new Set();
    return new Set(key.split(" ").filter((t) => t && !MT_AR_PARTICLES.has(t)).map(mtArStem).filter(Boolean));
  };
  const MT_EN_STOP = new Set(("a an the and or but if then than to of in on at for with from by as into onto over under between through during before after about against without within upon " +
    "is are was were be been being am have has had having do does did doing will would can could shall should may might must it its itself this that these those " +
    "i you he she we they me him her us them my your his hers our theirs mine yours who whom whose which what when where why how so such someone something somebody anyone anything anybody everyone everything").split(" "));
  const mtEnStem = (w) => {
    if (w.length <= 3) return w;
    if (w.length > 4 && w.endsWith("ies")) return w.slice(0, -3) + "y";
    if (w.length > 4 && w.endsWith("ing")) return w.slice(0, -3);
    if (w.length > 4 && w.endsWith("ed")) return w.slice(0, -2);
    if (/(?:sses|xes|zes|ches|shes)$/.test(w)) return w.slice(0, -2);
    if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
    return w;
  };
  const mtEnTokens = (text, headStems) => {
    const out = new Set();
    String(text || "").toLowerCase().replace(/[’‘]/g, "'").split(/[^a-z0-9']+/).forEach((t) => {
      if (!t || t.length < 2 || MT_EN_STOP.has(t)) return;
      const s = mtEnStem(t);
      if (!s || MT_EN_STOP.has(s) || (headStems && headStems.has(s))) return;
      out.add(s);
    });
    return out;
  };
  const mtTypeOf = (o) => {
    // A defaulted display type (addWords' `given`) proves nothing about
    // compatibility; an untracked plain object keeps the type it carries.
    if (o && o.given && o.given.type === false) return "";
    return String((o && o.type) || "").trim().toLowerCase();
  };
  const mtTypeGroup = (t) => (t === "phrase" || t === "phrasal verb" ? "phrase" : t);
  const mtSetOf = (a, b) => {
    const inter = new Set([...a].filter((x) => b.has(x)));
    const union = new Set([...a, ...b]);
    return { inter, union, containment: Math.min(a.size, b.size) ? inter.size / Math.min(a.size, b.size) : 0, jaccard: union.size ? inter.size / union.size : 0 };
  };

  /**
   * How alike two word-shaped meanings are: "A" exact Arabic, "B" same
   * Arabic stems, "C" Arabic containment (near-same gloss), "D" probable
   * paraphrase (different Arabic gloss, same English meaning), or null
   * (different meanings / different headwords). Add-surface gates only —
   * see the boot-load constraint above; load/merge stay exact.
   */
  VS.meaningTier = function (a, b) {
    if (!a || !b || VS.wordKey(a.word) !== VS.wordKey(b.word)) return null;
    const arA = VS.arKey(a.arabic), arB = VS.arKey(b.arabic);
    if (!arA && !arB) return "A";                    // legacy: empty ≡ empty
    if (!arA || !arB) return null;
    if (arA === arB) return "A";

    const stemsA = mtArStems(a.arabic), stemsB = mtArStems(b.arabic);
    if (stemsA.size && stemsA.size === stemsB.size && [...stemsA].every((x) => stemsB.has(x))) return "B";

    const headStems = new Set(String(a.word || "").toLowerCase().split(/[^a-z0-9']+/).filter(Boolean).map(mtEnStem));
    const defA = mtEnTokens(a.definition, headStems), defB = mtEnTokens(b.definition, headStems);
    const senseA = mtEnTokens(a.sense, headStems), senseB = mtEnTokens(b.sense, headStems);
    // English tokens of a meaning: its definition, plus its sense when given.
    const enA = new Set([...defA, ...senseA]), enB = new Set([...defB, ...senseB]);
    const enCmp = mtSetOf(enA, enB);
    const typeA = mtTypeOf(a), typeB = mtTypeOf(b);
    const typesKnown = !!(typeA && typeB);
    const typesIncompatible = typesKnown && mtTypeGroup(typeA) !== mtTypeGroup(typeB);

    // Tier C, unless the English vetoes it: both definitions substantial
    // and unrelated, with senses that name different meanings (or types
    // that cannot be one meaning). يفتح "open a door" vs يفتح حساب
    // "open an account" is contained Arabic but a different sense.
    const sensesDisjoint = senseA.size && senseB.size && ![...senseA].some((x) => senseB.has(x));
    const englishContradiction = defA.size >= 3 && defB.size >= 3 && enCmp.jaccard < 0.15 && (sensesDisjoint || typesIncompatible);
    if (!englishContradiction && stemsA.size && stemsB.size) {
      const arCmp = mtSetOf(stemsA, stemsB);
      const symDiff = arCmp.union.size - arCmp.inter.size;
      if (arCmp.containment >= 1 && symDiff <= 1) return "C";
      if (Math.min(stemsA.size, stemsB.size) >= 3 && arCmp.containment >= 0.67 && arCmp.jaccard >= 0.5) return "C";
    }

    // Tier D: probable paraphrase — different Arabic gloss, same English.
    const senseCmp = mtSetOf(senseA, senseB);
    const senseContain = senseA.size && senseB.size ? senseCmp.containment : 0;
    if (defA.size >= 3 && defB.size >= 3 && !typesIncompatible) {
      if (enCmp.jaccard >= 0.15 && enCmp.inter.size >= 2 && (senseContain >= 0.5 || enCmp.containment >= 0.6)) return "D";
    } else if (!typesIncompatible && senseA.size && senseB.size) {
      // Sense-only D: with a definition missing/short on either side the
      // check above cannot run, but an identical sense label on a different
      // Arabic gloss is still probable paraphrase (shared CSV/hand-typed
      // rows often carry sense + type with no definition). Distinct senses
      // share nothing here and stay null.
      if (senseCmp.inter.size >= 2 && senseContain >= 0.5) return "D";
    }
    return null;
  };

  /**
   * The meanings a learner already knows for a headword, for the AI
   * prompt's exclusion block: up to 3 { sense, arabic, definition }.
   * The sense falls back to a definition-derived label when the prompt
   * helpers are loaded (guarded: test harnesses load vs.js alone).
   * Definitions are truncated at render time, not here. Read-only —
   * like meaningTier above, this never feeds the exact-only load path.
   */
  VS.knownSenses = function (word) {
    const head = VS.wordKey(word);
    if (!head) return [];
    return (VS.words || []).filter((w) => VS.wordKey(w.word) === head).slice(0, 3).map((w) => {
      let sense = String(w.sense || "").trim();
      if (!sense && w.definition && typeof VS.senseFrom === "function") {
        try { sense = VS.senseFrom(w.definition) || ""; } catch (e) { sense = ""; }
      }
      return { sense, arabic: String(w.arabic || ""), definition: String(w.definition || "") };
    });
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

  /* ── Toasts, notifications, queue, freeze and seam-hold ─────────────
     VS.toast(message, action?) — legacy short message, signature unchanged.
     VS.notify({...}) — the rich card:
       { kind:"success|info|warning|error", title, body,
         action:{label,run} | {label,href}, secondary:{label,run},
         id, sticky, duration, aria, onDismiss(reason) }
     Returns a dismiss function for that notice only; pass a reason string
     ("recovered", "dismissed", "action") to tag the dismissal for onDismiss.
     All caller strings go in with textContent only (icon SVG blobs are
     internal constants from VS.icon).

     One visible slot. A new notice NEVER replaces a visible Undo or sticky
     (it queues); a transient may be replaced by a higher-or-equal priority
     transient (latest wins). Waiting queue cap 3, priority
     error>undo>warning>success>info, FIFO within a priority; overflow drops
     the lowest-priority oldest waiting entry (an incoming strictly-lowest
     entry is dropped instead; error-vs-full-of-errors drops the oldest
     error). Dedupe by id replaces the queued entry, or mutates the visible
     card's text spans in place (focus node identity preserved).

     Freeze-all: while a dialog is open or the tab is hidden, the running
     item freezes (remaining time preserved), new notices queue unstarted
     and unannounced, and nothing expires or promotes. Expiry runs on
     ≤250ms slices so a dialog opening mid-run freezes within one slice.
     Stale handling uses wall enqueue time: queued success/info/Undo older
     than 30s are dropped at promotion; error/warning/sticky never stale.

     Pause sources {hover, focus, touch, dialog, hidden} — resume only when
     the set is empty, with remaining-time bookkeeping. Hover alone for
     >10s wall drops the hover source (rejoin needs a new pointerenter).
     Expiry never fires under a pause source or focus inside the card.

     Seam-hold: while body[data-mode="activity"], success notices are
     dropped silently and info notices wait (seam-held); a mode flip flushes
     them (age>60s dropped). Legacy Undo joins a visible Undo instead of
     queueing. Ctrl+Z only ever reaches the newest VISIBLE Undo.

     Announcing happens at promotion only, into the template's two
     screen-reader announcers (#notifyLive / #notifyAlert); the card itself
     (#toast, role=region) is not a live region. Undo has no stamp element:
     the Undo button already carries that signal, a stamp would duplicate it. */
  let toastTimer = 0;
  let hoverCeilingTimer = 0;
  let undos = [];          // runs of the VISIBLE Undo ("Undo" label only), newest last
  let toastCurrent = null; // {kind,id,sticky,isUndo,duration,remaining,deadline,token,fingerprint,spec,dom}
  let toastShowSeq = 0;
  let toastQueue = [];     // waiting specs (cap 3), each with enqueuedAt (wall ms)
  const pauseSources = new Set();
  let deferredCloseWired = false;
  let seamObserverWired = false;
  const TOAST_KINDS = { success: 1, info: 1, warning: 1, error: 1 };
  const TOAST_ICONS = { success: "check", info: "info", warning: "alert", error: "alert", undo: "undo" };
  const TOAST_RANK = { error: 5, undo: 4, warning: 3, success: 2, info: 1 };
  const STAMP_WORDS = { success: "DONE", info: "NOTE", warning: "WARNING", error: "ERROR" };

  function toastEl() {
    try { return VS.$("#toast"); } catch (e) { return null; }
  }
  /* Word count for durations: plain whitespace words, plus 1 extra per quoted
     segment ("…" or “…” — a quoted UI label counts a little double). Titles,
     bodies and action labels all count. */
  function toastWordCount(parts) {
    let n = 0;
    (parts || []).forEach((part) => {
      const s = String(part == null ? "" : part).trim();
      if (!s) return;
      n += s.split(/\s+/).filter(Boolean).length;
      const quoted = s.match(/"[^"]+"|“[^”]+”/g);
      if (quoted) n += quoted.length;
    });
    return n;
  }
  /* Flat QA durations (running time while unpaused; the clamp IS the cap —
     there is no separate wall-clock kill timer). Trivial ≤2-word notices
     without body/action run at the 2200ms floor unless the formula passes it. */
  function flatDurationMs(words, hasAction, hasBody) {
    const w = Math.max(0, words || 0);
    if (hasAction) return Math.min(12000, Math.max(6000, 4200 + 275 * w));
    if (w <= 2 && !hasBody) return Math.min(9000, Math.max(2200, 1800 + 275 * w));
    return Math.min(9000, Math.max(2800, 1800 + 275 * w));
  }
  /* Guessed kinds are warning/success/info ONLY — never "error" (error is the
     sticky data-loss class, claimable only by an explicit VS.notify). */
  function toastGuessKind(message) {
    const head = String(message || "").trim().slice(0, 48).toLowerCase();
    if (/^(couldn'?t|could not|can'?t|cannot|failed|error|not saved|won'?t)\b/.test(head)) return "warning";
    if (/\b(saved|copied)\b/.test(head) || /^(added|created|updated|restored|merged|removed|deleted|renamed|moved|hidden|kept|done)\b/.test(head)) return "success";
    return "info";
  }
  function toastTitleOk(sentence) {
    const t = String(sentence || "").trim();
    if (t.length < 15 || t.length > 44) return false;
    if (/[?!]$/.test(t)) return false;
    const words = t.split(/\s+/).filter(Boolean);
    if (words.length < 3) return false;
    const first = words[0].replace(/[^A-Za-z]/g, "").toLowerCase();
    return ["it", "that", "this", "they", "he", "she"].indexOf(first) < 0;
  }
  /* Legacy auto-split: a guarded first sentence becomes the title; anything
     else multi-sentence (or one long sentence) is a body-only card with no
     title element. Short single sentences stay compact. */
  function toastSplitLegacy(message) {
    const s = String(message || "").trim();
    const first = s.match(/^[^.!?]+[.!?]+/);
    const sentences = (s.match(/[.!?]+/g) || []).length;
    if (first && sentences >= 2) {
      const firstText = first[0].trim();
      const rest = s.slice(first[0].length).trim();
      if (rest && toastTitleOk(firstText)) return { title: firstText, body: rest, rich: true };
      return { title: "", body: s, rich: true };
    }
    if (s.length > 44) return { title: "", body: s, rich: true };
    return { title: s, body: "", rich: false };
  }
  function toastFingerprint(spec) {
    const a = spec.action || {}, b = spec.secondary || {};
    return [spec.kind, spec.title || "", spec.body || "", a.label || "", a.href || "", b.label || "", b.href || ""].join("|");
  }
  function rankOf(spec) { return TOAST_RANK[spec.kind] || 1; }
  function openDialogEl() {
    try { return document.querySelector ? document.querySelector("dialog[open]") : null; } catch (e) { return null; }
  }
  function activityMode() {
    try { return !!(document.body && document.body.dataset && document.body.dataset.mode === "activity"); } catch (e) { return false; }
  }
  function syncBlockSources() {
    if (openDialogEl()) pauseSources.add("dialog"); else pauseSources.delete("dialog");
    if (document.hidden) pauseSources.add("hidden"); else pauseSources.delete("hidden");
  }
  function blockedNow() { return !!(openDialogEl() || document.hidden); }
  function syncBodyClasses() {
    if (!document.body || !document.body.classList) return;
    document.body.classList.toggle("has-undo", !!(toastCurrent && toastCurrent.isUndo));
    document.body.classList.toggle("has-notice", !!(toastCurrent && (toastCurrent.sticky || toastCurrent.kind === "error")));
  }
  function announce(spec) {
    let el = null;
    try { el = VS.$(spec.kind === "error" ? "#notifyAlert" : "#notifyLive"); } catch (e) { el = null; }
    if (!el) return;   // stale shell without announcers: degrade silent
    const prefix = spec.kind === "error" ? "Error: " : (spec.kind === "warning" && !spec.guessed) ? "Warning: " : "";
    const parts = [];
    if (spec.title) parts.push(prefix + spec.title);
    else if (prefix && spec.body) parts.push(prefix.trim());
    if (spec.body) parts.push(spec.body);
    const text = parts.join(" ");
    if (!text.trim()) return;
    try { el.textContent = ""; } catch (e) { /* announcer gone */ }
    setTimeout(() => { try { el.textContent = text; } catch (e) { /* announcer gone */ } }, 0);
  }
  /** Put the visible toast away completely, then promote the next in queue. */
  function hideToast(reason) {
    const el = toastEl();
    clearTimeout(toastTimer);
    clearTimeout(hoverCeilingTimer);
    const done = toastCurrent;
    undos = [];
    toastCurrent = null;
    pauseSources.delete("focus");
    pauseSources.delete("touch");
    syncBodyClasses();
    const manual = reason === "dismissed";
    let hadFocus = false;
    if (el) {
      hadFocus = !!(document.activeElement && el.contains && el.contains(document.activeElement));
      el.classList.remove("is-on", "has-action", "has-dismiss", "is-compact");
      el.removeAttribute("data-kind");
      el.textContent = "";
      if (!manual && hadFocus && document.activeElement === document.body) {
        try { const v = VS.$("#view"); if (v && v.focus) v.focus({ preventScroll: true }); } catch (e) { /* no view */ }
      }
    }
    if (done && done.spec && typeof done.spec.onDismiss === "function") {
      try { done.spec.onDismiss(reason || "expired"); } catch (e) { /* listener isolation */ }
    }
    tryPromote();
    if (manual && hadFocus) {
      // Manual dismiss with focus inside: land on the promoted card's first
      // button (focusin then pauses it), else back to the view.
      let target = null;
      try {
        target = el && el.querySelector
          ? (el.querySelector(".toast-action") || el.querySelector(".toast-close") || el.querySelector(".toast-dismiss"))
          : null;
      } catch (e) { target = null; }
      if (target && target.focus) {
        try { target.focus({ preventScroll: true }); } catch (e) { try { target.focus(); } catch (e2) { /* best-effort */ } }
      } else if (document.activeElement === document.body || !el.contains(document.activeElement)) {
        try { const v = VS.$("#view"); if (v && v.focus) v.focus({ preventScroll: true }); } catch (e) { /* no view */ }
      }
    }
  }
  function undoAll() {
    const list = undos.slice().reverse();
    hideToast("action");
    list.forEach((run) => { try { run(); } catch (e) { /* one bad undo must not block the rest */ } });
    if (document.activeElement === document.body) {
      const view = VS.$("#view");
      if (view) view.focus({ preventScroll: true });
    }
  }
  function freezeRemaining() {
    clearTimeout(toastTimer);
    if (toastCurrent && toastCurrent.deadline != null) {
      toastCurrent.remaining = Math.max(0, toastCurrent.deadline - Date.now());
      toastCurrent.deadline = null;
    }
  }
  function armSlice() {
    clearTimeout(toastTimer);
    if (!toastCurrent || toastCurrent.sticky || pauseSources.size) return;
    toastCurrent.deadline = Date.now() + toastCurrent.remaining;
    toastTimer = setTimeout(onSlice, Math.min(250, Math.max(0, toastCurrent.remaining)));
  }
  function onSlice() {
    if (!toastCurrent) return;
    syncBlockSources();
    const el = toastEl();
    const focusInside = !!(el && document.activeElement && el.contains && el.contains(document.activeElement));
    if (pauseSources.size || focusInside) { freezeRemaining(); return; }   // re-check at fire: never expire under a source
    const now = Date.now();
    if (toastCurrent.deadline != null && now >= toastCurrent.deadline) { hideToast("expired"); return; }
    if (toastCurrent.deadline != null) toastCurrent.remaining = Math.max(0, toastCurrent.deadline - now);
    armSlice();
  }
  function recalcPause() {
    syncBlockSources();
    if (!toastCurrent || toastCurrent.sticky) return;
    if (pauseSources.size) freezeRemaining();
    else if (toastCurrent.deadline == null) {
      if (toastCurrent.remaining == null) toastCurrent.remaining = toastCurrent.duration || 4000;
      armSlice();
    }
  }
  function addSource(name) {
    pauseSources.add(name);
    if (name === "hover") armHoverCeiling();
    recalcPause();
  }
  function removeSource(name) {
    pauseSources.delete(name);
    if (name === "hover") clearTimeout(hoverCeilingTimer);
    recalcPause();
  }
  function armHoverCeiling() {
    clearTimeout(hoverCeilingTimer);
    if (!pauseSources.has("hover")) return;
    hoverCeilingTimer = setTimeout(() => {
      if (pauseSources.has("hover") && pauseSources.size === 1) {
        pauseSources.delete("hover");   // sole source >10s wall: drop hover only
        recalcPause();
      }
    }, 10000);
  }
  function dismissFor(token) {
    return function (reason) {
      if (token != null && toastCurrent && toastCurrent.token === token) hideToast(reason || "dismissed");
    };
  }
  function dismissQueued(spec) {
    return function (reason) {
      const i = toastQueue.indexOf(spec);
      if (i >= 0) toastQueue.splice(i, 1);
      if (typeof spec.onDismiss === "function") {
        try { spec.onDismiss(reason || "dismissed"); } catch (e) { /* listener isolation */ }
      }
    };
  }
  function buildToastAction(actionSpec, primary, spec) {
    if (!actionSpec) return null;
    const label = String(actionSpec.label || (primary ? "Undo" : ""));
    if (!label) return null;
    const cls = "toast-action " + (primary ? "toast-action-primary" : "toast-action-secondary");
    if (actionSpec.href) {
      const a = document.createElement("a");
      a.href = String(actionSpec.href);
      a.className = cls;
      a.textContent = label;
      a.addEventListener("click", () => hideToast("action"));
      return a;
    }
    const b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    b.textContent = label;
    b.addEventListener("click", () => {
      if (spec && spec.isUndo) { undoAll(); return; }
      const tk = toastCurrent ? toastCurrent.token : null;
      try { if (actionSpec.run) actionSpec.run(); }
      catch (e) { /* a throwing action still dismisses its own notice */ }
      finally { if (toastCurrent && toastCurrent.token === tk) hideToast("action"); }
    });
    return b;
  }
  function iconSvg(name) {
    try { return typeof VS.icon === "function" ? String(VS.icon(name)) : ""; } catch (e) { return ""; }
  }
  function makeStamp(spec, effectiveWords) {
    const word = STAMP_WORDS[spec.kind];
    if (!word || spec.kind === "undo") return null;   // Undo: no stamp (see header)
    if (spec.compact && effectiveWords <= 2) return null;
    const s = document.createElement("span");
    s.className = "toast-stamp";   // readable by SR browse (no focusables inside); kept out of the announcer string
    s.textContent = word;
    return s;
  }
  function renderToast(spec) {
    const el = toastEl();
    if (!el) return null;
    const hadFocus = !!(document.activeElement && el.contains && el.contains(document.activeElement));
    if (hadFocus) pauseSources.delete("focus");   // the focused node is about to be destroyed; refocus re-adds via focusin
    clearTimeout(toastTimer);
    undos = spec.isUndo ? (spec.runs ? spec.runs.slice() : []) : [];
    el.textContent = "";
    el.setAttribute("data-kind", spec.kind);
    if (spec.aria) el.setAttribute("aria-label", String(spec.aria));   // else keep the template's permanent region name
    el.classList.toggle("has-action", !!(spec.action || spec.secondary));
    el.classList.toggle("has-dismiss", !!spec.dismiss);
    el.classList.toggle("is-compact", !!spec.compact);
    const effectiveWords = spec.effectiveWords != null ? spec.effectiveWords
      : toastWordCount([spec.title, spec.body, spec.action && spec.action.label, spec.secondary && spec.secondary.label]);

    const copy = document.createElement("div");
    copy.className = "toast-copy";
    copy.setAttribute("dir", "auto");
    /* Head row: glyph + flexible title + dismiss. Body sits BELOW the head
       at full card width (Gate 1: no dismiss reserve squeezed over the body). */
    const head = document.createElement("div");
    head.className = "toast-head";
    const compactStamp = spec.compact ? makeStamp(spec, effectiveWords) : null;
    if (compactStamp) head.appendChild(compactStamp);
    const glyph = document.createElement("span");
    glyph.className = "toast-glyph";
    glyph.setAttribute("aria-hidden", "true");
    glyph.innerHTML = iconSvg(TOAST_ICONS[spec.kind] || "info");
    head.appendChild(glyph);
    let titleEl = null, titleTextEl = null, bodyEl = null, dismissEl = null;
    if (spec.title) {
      titleEl = document.createElement("p");
      titleEl.className = "toast-title";
      titleTextEl = document.createElement("span");
      titleTextEl.className = "toast-title-text";
      titleTextEl.textContent = spec.title;
      titleEl.appendChild(titleTextEl);
      head.appendChild(titleEl);
    }
    if (spec.dismiss) {
      dismissEl = document.createElement("button");
      dismissEl.type = "button";
      dismissEl.className = "toast-dismiss";
      dismissEl.setAttribute("aria-label", "Dismiss notification");
      dismissEl.innerHTML = iconSvg("x");
      dismissEl.addEventListener("click", () => hideToast("dismissed"));
      head.appendChild(dismissEl);
    }
    copy.appendChild(head);
    if (spec.body) {
      bodyEl = document.createElement("p");
      bodyEl.className = "toast-body";
      bodyEl.textContent = spec.body;
      copy.appendChild(bodyEl);
    }
    el.appendChild(copy);

    let primaryEl = null, closeEl = null;
    const footStamp = spec.compact ? null : makeStamp(spec, effectiveWords);
    const footClose = spec.kind === "error" && spec.sticky;   // sticky-error only: taught text dismiss
    if (spec.action || spec.secondary || footStamp || footClose) {
      const foot = document.createElement("div");
      foot.className = "toast-foot";
      if (spec.action || spec.secondary) {
        const actions = document.createElement("div");
        actions.className = "toast-actions";
        const p = buildToastAction(spec.action, true, spec);
        const s = buildToastAction(spec.secondary, false, spec);
        if (p) { actions.appendChild(p); if (!primaryEl) primaryEl = p; }
        if (s) actions.appendChild(s);
        foot.appendChild(actions);
      }
      if (footClose) {
        // Intentional redundancy (dismiss ruling): sticky errors also get a
        // visible-text Close in the foot row; the head × does the same thing.
        closeEl = document.createElement("button");
        closeEl.type = "button";
        closeEl.className = "toast-close";
        closeEl.setAttribute("aria-label", "Close notification");
        closeEl.innerHTML = iconSvg("x");
        const closeLabel = document.createElement("span");
        closeLabel.textContent = "Close";
        closeEl.appendChild(closeLabel);
        closeEl.addEventListener("click", () => hideToast("dismissed"));
        foot.appendChild(closeEl);
      }
      if (footStamp) foot.appendChild(footStamp);
      el.appendChild(foot);
    }

    spec.fingerprint = toastFingerprint(spec);
    const token = ++toastShowSeq;
    toastCurrent = {
      kind: spec.kind, id: spec.id || null, sticky: !!spec.sticky, isUndo: !!spec.isUndo,
      duration: spec.sticky ? null : spec.duration, remaining: spec.sticky ? null : spec.duration,
      deadline: null, token, fingerprint: spec.fingerprint, spec,
      dom: { titleEl, titleTextEl, bodyEl, headEl: head, copyEl: copy, dismissEl, glyphEl: glyph, stampEl: footStamp || compactStamp },
    };
    syncBodyClasses();
    el.classList.add("is-on");
    announce(spec);   // promotion only — queued notices never reach here
    if (!spec.sticky && spec.duration != null) armSlice();
    if (pauseSources.has("hover")) armHoverCeiling();
    if (hadFocus) {
      const target = primaryEl || closeEl || dismissEl;
      if (target && target.focus) {
        try { target.focus({ preventScroll: true }); } catch (e) { try { target.focus(); } catch (e2) { /* best-effort */ } }
      } else {
        try { const v = VS.$("#view"); if (v && v.focus) v.focus({ preventScroll: true }); } catch (e) { /* no view */ }
      }
    }
    return token;
  }
  /* Dedupe/coalesce in place: mutate text spans only, never rebuild the
     subtree, so a focused button inside keeps its node identity. */
  function mutateVisible(spec) {
    const cur = toastCurrent;
    if (!cur) return false;
    spec.fingerprint = toastFingerprint(spec);
    const changed = cur.fingerprint !== spec.fingerprint;
    const dom = cur.dom || {};
    const el = toastEl();
    cur.spec = Object.assign({}, cur.spec, spec, { enqueuedAt: cur.spec.enqueuedAt });
    cur.kind = spec.kind;
    cur.sticky = !!spec.sticky;
    cur.isUndo = !!spec.isUndo;
    cur.duration = spec.sticky ? null : spec.duration;
    cur.remaining = spec.sticky ? null : spec.duration;
    cur.deadline = null;
    cur.fingerprint = spec.fingerprint;
    if (el) el.setAttribute("data-kind", spec.kind);
    if (dom.titleTextEl) dom.titleTextEl.textContent = spec.title || "";
    if (!dom.titleTextEl && spec.title && dom.headEl) {
      const t = document.createElement("p");
      t.className = "toast-title";
      const s = document.createElement("span");
      s.className = "toast-title-text";
      s.textContent = spec.title;
      t.appendChild(s);
      if (dom.headEl.insertBefore) dom.headEl.insertBefore(t, dom.dismissEl || null);
      else dom.headEl.appendChild(t);
      cur.dom.titleEl = t;
      cur.dom.titleTextEl = s;
    }
    if (dom.bodyEl) dom.bodyEl.textContent = spec.body || "";
    if (!dom.bodyEl && spec.body && dom.copyEl) {
      const b = document.createElement("p");
      b.className = "toast-body";
      b.textContent = spec.body;
      dom.copyEl.appendChild(b);
      cur.dom.bodyEl = b;
    }
    if (dom.stampEl) dom.stampEl.textContent = STAMP_WORDS[spec.kind] || "";
    syncBodyClasses();
    clearTimeout(toastTimer);
    if (!spec.sticky && spec.duration != null) armSlice();
    if (changed) announce(spec);
    return true;
  }
  function dropStaleQueued() {
    const now = Date.now();
    toastQueue = toastQueue.filter((e) => {
      if (e.seamHeld) return true;   // seam age rule (>60s) applies at seam flush
      const age = now - (e.enqueuedAt || now);
      if ((e.kind === "success" || e.kind === "info" || e.isUndo) && age > 30000) return false;
      return true;
    });
  }
  function flushSeam() {
    if (activityMode()) return;   // seam hold persists while an activity is active (incl. dialog-close flushes)
    const now = Date.now();
    for (let i = toastQueue.length - 1; i >= 0; i--) {
      const e = toastQueue[i];
      if (!e.seamHeld) continue;
      toastQueue.splice(i, 1);
      if (now - (e.enqueuedAt || now) <= 60000) {
        e.seamHeld = false;
        toastQueue.splice(i, 0, e);
      }
    }
    if (!activityMode()) tryPromote();
  }
  function tryPromote() {
    if (toastCurrent) return;
    syncBlockSources();
    if (pauseSources.has("dialog") || pauseSources.has("hidden") || blockedNow()) return;
    dropStaleQueued();
    const inActivity = activityMode();
    let best = null, bestIdx = -1;
    toastQueue.forEach((e, i) => {
      if (e.seamHeld && inActivity) return;
      if (!best || rankOf(e) > rankOf(best)) { best = e; bestIdx = i; }
    });
    if (!best) return;
    toastQueue.splice(bestIdx, 1);
    renderToast(best);
  }
  function enqueue(spec) {
    spec.enqueuedAt = spec.enqueuedAt || Date.now();
    if (toastQueue.length >= 3) {
      let lowIdx = 0;
      toastQueue.forEach((e, i) => {
        const low = toastQueue[lowIdx];
        if (rankOf(e) < rankOf(low) || (rankOf(e) === rankOf(low) && (e.enqueuedAt || 0) < (low.enqueuedAt || 0))) lowIdx = i;
      });
      if (rankOf(spec) < rankOf(toastQueue[lowIdx])) return false;   // incoming strictly lowest: dropped
      toastQueue.splice(lowIdx, 1);                                  // evict lowest-priority oldest
    }
    toastQueue.push(spec);
    return true;
  }
  function enterSpec(spec) {
    const el = toastEl();
    if (!el) return function () {};
    spec.enqueuedAt = Date.now();
    spec.fingerprint = toastFingerprint(spec);
    spec.effectiveWords = toastWordCount([spec.title, spec.body, spec.action && spec.action.label, spec.secondary && spec.secondary.label]);
    if (activityMode()) {
      if (spec.kind === "success" && !spec.isUndo) return function () {};   // seam: success dropped silently
      if (spec.kind === "info" && !spec.sticky) spec.seamHeld = true;
    }
    if (spec.id && toastCurrent && !toastCurrent.isUndo && toastCurrent.id === spec.id) {
      if (!(spec.sticky && toastCurrent.fingerprint === spec.fingerprint)) mutateVisible(spec);
      return dismissFor(toastCurrent.token);
    }
    const qi = spec.id ? toastQueue.findIndex((e) => e.id === spec.id) : -1;
    if (qi >= 0) {
      const old = toastQueue[qi];
      spec.enqueuedAt = old.enqueuedAt;
      spec.seamHeld = old.seamHeld || spec.seamHeld;
      toastQueue[qi] = spec;
      return dismissQueued(spec);
    }
    syncBlockSources();
    const blocked = pauseSources.has("dialog") || pauseSources.has("hidden") || blockedNow();
    if (spec.seamHeld || blocked) { enqueue(spec); return dismissQueued(spec); }
    if (!toastCurrent) return dismissFor(renderToast(spec));
    const vis = toastCurrent;
    if (!vis.isUndo && !vis.sticky && rankOf(spec) >= rankOf(vis.spec)) {
      return dismissFor(renderToast(spec));
    }
    enqueue(spec);
    return dismissQueued(spec);
  }
  function flushDeferredNotify(e) {
    syncBlockSources();
    recalcPause();
    flushSeam();
    tryPromote();
    void e;
  }
  function wireDeferredClose() {
    if (deferredCloseWired || !document.addEventListener) return;
    deferredCloseWired = true;
    document.addEventListener("close", flushDeferredNotify, true);
  }
  function wireSeamObserver() {
    if (seamObserverWired) return;
    seamObserverWired = true;
    try {
      if (typeof MutationObserver === "function" && document.body) {
        const mo = new MutationObserver(() => { if (!activityMode()) flushSeam(); });
        mo.observe(document.body, { attributes: true, attributeFilter: ["data-mode"] });
      }
    } catch (e) { /* seam flush still happens on dialog close / next promotion chance */ }
  }
  document.addEventListener("visibilitychange", () => {
    syncBlockSources();
    recalcPause();
    if (!document.hidden) tryPromote();
  });
  /**
   * The rich notification card. Returns a dismiss function for this notice
   * (visible, queued, or a no-op for a seam-dropped success).
   */
  VS.notify = function (opts) {
    opts = opts || {};
    const kind = TOAST_KINDS[opts.kind] ? opts.kind : "info";
    let title = String(opts.title || "");
    let body = String(opts.body || "");
    if (!title && body) { title = body; body = ""; }
    const action = opts.action || null;
    const secondary = opts.secondary || null;
    const sticky = !!opts.sticky || kind === "error" || (kind === "warning" && !!(action && action.href));
    const words = toastWordCount([title, body, action && action.label, secondary && secondary.label]);
    let duration = null;
    if (!sticky) {
      duration = (typeof opts.duration === "number" && isFinite(opts.duration) && opts.duration >= 0)
        ? opts.duration
        : flatDurationMs(words, !!(action || secondary), !!body);
    }
    return enterSpec({
      kind, title, body, action, secondary,
      id: opts.id ? String(opts.id) : null, sticky, duration,
      compact: false, dismiss: true, isUndo: false, aria: opts.aria || null,
      onDismiss: typeof opts.onDismiss === "function" ? opts.onDismiss : null,
    });
  };
  /**
   * A short message at the bottom (legacy, unchanged signature). Plain
   * strings auto-split (guarded) into a title/body or body-only card, or stay
   * compact. With action {label, run}: the "Undo" label coalesces into the
   * visible Undo (6s-ish running time by the flat action formula, Ctrl/Cmd+Z
   * works); any OTHER defined label (e.g. import's "Study") is its own
   * notice — it never coalesces and is never Ctrl+Z-eligible, because it is
   * not an undoable change.
   */
  VS.toast = function (message, action) {
    const el = toastEl();
    if (!el) return;
    const msg = String(message || "");
    if (action) {
      const label = action.label || "Undo";
      if (label !== "Undo") {
        const split = toastSplitLegacy(msg);
        const words = toastWordCount([msg, label]);
        enterSpec({
          kind: toastGuessKind(msg), guessed: true, title: split.title, body: split.body,
          compact: !split.rich, dismiss: true,
          action: { label, run: action.run }, secondary: null, id: null,
          sticky: false, duration: flatDurationMs(words, true, !!split.body),
          isUndo: false, aria: null, onDismiss: null,
        });
        return;
      }
      if (toastCurrent && toastCurrent.isUndo) {
        undos.push(action.run);
        const base = toastCurrent.spec.baseTitle || toastCurrent.spec.title || msg;
        const title = undos.length > 1 ? base + " · " + undos.length + " changes" : base;
        const spec = Object.assign({}, toastCurrent.spec, {
          title,
          duration: flatDurationMs(toastWordCount([title, label]), true, false),
        });
        mutateVisible(spec);
        return;
      }
      const queuedUndo = toastQueue.find((e) => e.isUndo);
      if (queuedUndo) {
        queuedUndo.runs.push(action.run);
        queuedUndo.title = queuedUndo.runs.length > 1
          ? queuedUndo.baseTitle + " · " + queuedUndo.runs.length + " changes" : queuedUndo.baseTitle;
        queuedUndo.duration = flatDurationMs(toastWordCount([queuedUndo.title, label]), true, false);
        queuedUndo.fingerprint = toastFingerprint(queuedUndo);
        return;
      }
      enterSpec({
        kind: "undo", title: msg, body: "", baseTitle: msg, runs: [action.run],
        compact: false, dismiss: true,
        action: { label: "Undo", run: undoAll }, secondary: null, id: null,
        sticky: false, duration: flatDurationMs(toastWordCount([msg, label]), true, false),
        isUndo: true, aria: null, onDismiss: null,
      });
      return;
    }
    const split = toastSplitLegacy(msg);
    enterSpec({
      kind: toastGuessKind(msg), guessed: true, title: split.title, body: split.body,
      compact: !split.rich, dismiss: split.rich,
      action: null, secondary: null, id: null, sticky: false,
      duration: flatDurationMs(toastWordCount([msg]), false, !!split.body),
      isUndo: false, aria: null, onDismiss: null,
    });
  };
  document.addEventListener("DOMContentLoaded", () => {
    wireDeferredClose();
    wireSeamObserver();
    const el = VS.$("#toast");
    if (!el) return;
    syncBlockSources();
    el.addEventListener("pointerenter", (e) => {
      if (e && e.pointerType === "touch") return;   // hover is mouse/pen only (undefined = legacy hover)
      addSource("hover");
    });
    el.addEventListener("pointerleave", () => removeSource("hover"));
    el.addEventListener("pointerdown", (e) => { if (e && e.pointerType === "touch") addSource("touch"); });
    el.addEventListener("pointerup", (e) => { if (e && e.pointerType === "touch") removeSource("touch"); });
    el.addEventListener("pointercancel", (e) => { if (e && e.pointerType === "touch") removeSource("touch"); });
    el.addEventListener("focusin", () => addSource("focus"));
    el.addEventListener("focusout", (e) => {
      if (e && e.relatedTarget && el.contains && el.contains(e.relatedTarget)) return;
      removeSource("focus");
    });
    el.addEventListener("keydown", (e) => {
      if (!e || e.key !== "Escape") return;
      if (openDialogEl()) return;   // dialogs/splash keep their own Escape
      if (!(document.activeElement && el.contains && el.contains(document.activeElement))) return;
      hideToast("dismissed");
    });
    tryPromote();
  });
  // Ctrl/Cmd+Z takes back the last change while its Undo is VISIBLE (a queued
  // Undo has no entry in undos[] yet, so it is ineligible). Not in text fields.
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
