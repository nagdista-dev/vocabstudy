/* views/word-pop.js — the word lookup PAGE (#/lookup?word=…&raw=…&sentence=…
   &source=…&kind=…&via=tap|select), formerly the floating word pop (D-019).
   A tapped .tap-word (views/shared.js) or a selection's Translate tap
   (views/selection-pop.js) navigates here via the VS.openWordPop shim;
   VS.closeWordPop is the defensive no-op shim for old callers. The
   selection BAR stays a bar (selection-pop.js) — only its Translate tap
   navigates. This file also keeps the shared seams the bar uses:
   VS.placeAnchored / VS.insertAfterBlock (bar placement), VS.popCopy,
   VS.keepInWallet, VS.announcePop, VS.popHelpText.

   Opening the lookup IS the explicit lookup request (founder override,
   2026-12-10, amending D-019): the Arabic meaning is the primary line
   through the one helper below, with the English definition secondary
   beneath it. Everywhere else — wallet, library, all learning flows —
   the environment stays English-first, unchanged. */
(function () {
  "use strict";
  const { html, icon } = VS;

  /* The single sanctioned display of a fetched Arabic gloss on the lookup page.
     One line on purpose: tools/check.py R1 allowlists exactly this home. */
  const popHelpers = {
    popArabicLine: (sense) => sense.arabic ? html`<p class="word-pop-arabic" lang="ar" dir="rtl">${sense.arabic}</p>` : "",
    /* POS labels render in Arabic: a beginner does not know English grammar
       words. Keys are the normalized type values that can arrive here —
       autofill title-case types + typeOf derivations (core/autofill.js),
       lowercase pos passthrough, arbitrary dictionary strings (miss -> "").
       (Importer short forms are normalized to these full forms upstream
       in core/importer.js, so no alias keys.) Raw type text never renders. */
    popPosLabel: (type) => POP_POS_AR[String(type || "").trim().toLowerCase().replace(/\s+/g, " ").replace(/\.$/, "")] || "",
    popHelpLine: (key) => html`<p class="word-pop-help" lang="ar" dir="rtl">${POP_HELP[key] || ""}</p>`,
  };
  const POP_POS_AR = { noun: "اسم", verb: "فعل", adjective: "صفة", adverb: "ظرف", pronoun: "ضمير", preposition: "حرف جر", conjunction: "أداة ربط", interjection: "أداة تعجب", exclamation: "أداة تعجب", article: "أداة تعريف", determiner: "أداة", abbreviation: "اختصار", idiom: "تعبير اصطلاحي", phrase: "عبارة", "phrasal verb": "فعل عباري" };
  const POP_HELP = Object.freeze({ autofillOff: "لا تظهر المعاني الآن. فعّلها من الإعدادات ثم اضغط الكلمة مرة أخرى.", offline: "لا يوجد اتصال بالإنترنت. سيظهر المعنى عندما يعود الاتصال.", noWord: "لا أعرف هذه الكلمة. راجع الإملاء ثم حاول مرة أخرى.", noPhrase: "لا أعرف هذه العبارة. اضغط كلمة واحدة.", noGloss: "المعنى بالعربية غير موجود بعد.", inBox: "لا يظهر المعنى داخل الخانة. اضغط السماعة لسماعه أو انسخه.", tapOneWord: "اضغط كلمة واحدة لمعرفة معناها." });

  /* Section entrance runs once per fill: the first render (skeleton)
     animates, the data arriving after it must not replay the entrance. */
  let popEntered = false;

  /* Safe-area insets, probed once at load (cached — never per placement):
     the 12px viewport edge grows by the device insets (notch/home bar). */
  const safeArea = { top: 0, right: 0, bottom: 0, left: 0 };
  if (typeof document !== "undefined" && document.body && document.createElement) {
    try {
      const probe = document.createElement("div");
      probe.style.cssText = "position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;" +
        "padding-top:env(safe-area-inset-top);padding-right:env(safe-area-inset-right);" +
        "padding-bottom:env(safe-area-inset-bottom);padding-left:env(safe-area-inset-left)";
      document.body.appendChild(probe);
      const cs = typeof getComputedStyle === "function" ? getComputedStyle(probe) : null;
      if (cs) {
        safeArea.top = parseFloat(cs.paddingTop) || 0;
        safeArea.right = parseFloat(cs.paddingRight) || 0;
        safeArea.bottom = parseFloat(cs.paddingBottom) || 0;
        safeArea.left = parseFloat(cs.paddingLeft) || 0;
      }
      probe.remove();
    } catch (e) { /* env() unsupported: zero insets */ }
  }

  /* Insert after the anchor's closest BLOCK ancestor (never inside a
     <p>: a div there is invalid nesting and inherits the paragraph's
     type). Returns false when no block parent is available. The
     selection bar still presents itself this way. */
  function insertAfterBlock(anchor, nodes, host) {
    try {
      const block = anchor && anchor.closest
        ? anchor.closest("p, li, h1, h2, h3, h4, blockquote, [data-sentence]") : null;
      const refEl = block || anchor;
      const parent = refEl && refEl.parentNode;
      if (!parent || !parent.insertBefore) return false;
      if (host && host !== document.body && !(host.contains && host.contains(refEl))) return false;
      const ref = refEl.nextSibling;
      nodes.forEach((n) => parent.insertBefore(n, ref));
      return true;
    } catch (e) { return false; }
  }
  VS.insertAfterBlock = insertAfterBlock;

  /* One placement math for the selection bar: above its anchor (never
     covering it; coarse pointers need 44px clear air for the touch
     handles first), flipping at the edges, clamped 12px, pointing
     --pop-x at the anchor centre. (The lookup is a page now — no
     placement follows it; this survives for the bar alone.) */
  function placeAnchored(el, r, mode) {
    if (!el || !r) return false;
    const w = el.offsetWidth || 340, h = el.offsetHeight || 120, gap = 10, edge = 12;
    const viewW = typeof window !== "undefined" ? window.innerWidth : 800;
    const viewH = typeof window !== "undefined" ? window.innerHeight : 600;
    const edgeL = edge + safeArea.left, edgeR = edge + safeArea.right;
    const edgeT = edge + safeArea.top, edgeB = edge + safeArea.bottom;
    const left = Math.max(edgeL, Math.min(r.left + r.width / 2 - w / 2, viewW - w - edgeR));
    const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
    let below, belowExtra = 0;
    if (mode === "select") {
      // Above: 44px clear air for coarse handles. Below: symmetric extra
      // 24px beyond the gap toward the end handle.
      const clearance = coarse ? 44 : 0;
      belowExtra = coarse ? 24 : 0;
      const aboveFits = r.top - gap - h >= edgeT + clearance;
      const belowFits = r.bottom + gap + belowExtra + h <= viewH - edgeB;
      below = !aboveFits && (belowFits || viewH - r.bottom > r.top);
    } else {
      below = r.bottom + gap + h <= viewH - edgeB || r.top - gap - h < edgeT;
    }
    el.style.left = left + "px";
    /* A tall card below its anchor can run past the bottom edge (short
       landscape viewports): clamp into the safe viewport so the footer
       stays reachable and the meaning scrolls internally instead. */
    const wantTop = below ? r.bottom + gap + belowExtra : r.top - gap - h;
    el.style.top = Math.max(edgeT, Math.min(wantTop, viewH - edgeB - h)) + "px";
    el.classList.toggle("is-above", !below);
    const arrowX = Math.max(18, Math.min(w - 18, r.left + r.width / 2 - left)) + "px";
    if (el.style.setProperty) el.style.setProperty("--pop-x", arrowX); else el.style["--pop-x"] = arrowX;
    return below;
  }

  /** The meaning body: waiting, found, not found, or auto-fill switched off.
      Flat labelled sections (founder polish): Translation (Arabic gloss
      primary, on open, via the one helper) above Meaning (English
      definition secondary when a gloss exists, primary when none). Every
      state — loading included — renders inside the Meaning section; no
      gloss means no Translation section at all. Nothing here is carried
      into the wallet on Keep (R2). `box` is the .word-pop-meaning
      container; `state` is {word, known, sentence}. */
  async function fillMeaningInto(box, state) {
    if (!box) return;
    const word = String(state.word || "");
    const knownWord = state.known || null;
    const say = (body) => {
      box.className = "word-pop-meaning" + (popEntered ? " is-entered" : "");
      popEntered = true;
      box.innerHTML = String(body);
    };
    /* One announcement path per outcome: failures speak from the box
       itself (live on, set before render); success/loading stay silent
       here — the singleton announcer owns success, nobody owns loading. */
    const setLive = (v) => { if (box.setAttribute) box.setAttribute("aria-live", v); };
    const meaningSec = (body) => html`<section class="word-pop-sec word-pop-sec-meaning" dir="ltr"><p class="word-pop-sec-label">Meaning</p>${body}</section>`;
    let popArabicSense = null;
    if (!VS.autofill || !VS.autofill.enabled()) {
      setLive("polite");
      say(meaningSec(html`<p class="word-pop-msg">Meanings are off. Turn on Auto-fill in Settings, then tap the word again.</p>${popHelpers.popHelpLine("autofillOff")}`));
      return;
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setLive("polite");
      say(meaningSec(html`<p class="word-pop-msg">No internet now. The meaning will show when you are online.</p>${popHelpers.popHelpLine("offline")}
        <button class="link-btn word-pop-retry" type="button" data-action="lookup-retry">Try again</button>`));
      return;
    }
    setLive("off");
    say(meaningSec(html`<span class="word-pop-skel" aria-hidden="true"><i></i><i></i></span><span class="sr-only">Looking up…</span>`));
    let senses = [];
    try { senses = await VS.autofill.senses(word, state.sentence || undefined); } catch (e) { senses = []; }
    if (!box.isConnected) return;
    const mainIndex = senses.findIndex((s) => s && s.definition);
    if (mainIndex < 0) {
      setLive("polite");
      const isPhraseLookup = String(word || "").trim().includes(" ");
      say(meaningSec(html`<p class="word-pop-msg">${isPhraseLookup ? "I don't know this phrase. Tap one word to see its meaning." : "I don't know this word. Check the spelling and try again."}</p>${popHelpers.popHelpLine(isPhraseLookup ? "noPhrase" : "noWord")}
        <button class="link-btn word-pop-retry" type="button" data-action="lookup-retry">Try again</button>`));
      return;
    }
    const main = senses[mainIndex];
    /* Priority: a word already in the library carries its gloss; otherwise
       the main sense's gloss — the SAME sense whose definition shows below,
       so the gloss always matches its part of speech (founder R1). */
    popArabicSense = (knownWord && knownWord.arabic) ? knownWord : main;
    /* Simplified card (founder override): MAIN sense only — its gloss as
       the primary Translation line, its definition as secondary Meaning.
       Alt senses and example aids are not rendered; learning happens
       after the word is kept (wallet -> library). */
    const arabicHtml = popArabicSense.arabic ? popHelpers.popArabicLine(popArabicSense) : "";
    const glossRaw = popArabicSense && (popArabicSense.type || popArabicSense.pos);
    const glossPos = popHelpers.popPosLabel(glossRaw);
    const translationSec = arabicHtml
      ? html`<section class="word-pop-sec word-pop-sec-translation" dir="rtl"><p class="word-pop-sec-label" dir="ltr"><span lang="en" dir="ltr">Translation</span>${glossPos ? html` · <span lang="ar" dir="rtl">${glossPos}</span>` : ""}</p>${arabicHtml}</section>`
      : "";
    const noGlossHtml = arabicHtml ? "" : html`<p class="word-pop-no-gloss">No Arabic meaning yet.</p>${popHelpers.popHelpLine("noGloss")}`;
    setLive("off");
    say(html`
      ${translationSec}
      ${meaningSec(html`
        <p class="word-pop-def${arabicHtml ? " is-secondary" : ""}">${main.definition}</p>
        ${noGlossHtml}`)}`);
    const glossText = popArabicSense && popArabicSense.arabic;
    const plainParts = [`“${word}”`];
    if (glossText) plainParts.push("Translation: " + glossText);
    plainParts.push(main.definition);
    announcePopHtml(
      VS.escape(`“${word}”.`) + (glossText ? ` Translation: <span lang="ar" dir="rtl">${VS.escape(glossText)}</span>.` : "") + " " + VS.escape(main.definition),
      plainParts.join(" "));
  }

  /* Copy saved text — never the live selection, which a press may already
     have collapsed. Shared by the lookup page and the selection bar:
     success swaps the button to a check and speaks "Copied" in the given
     live status; failure falls to the manual sheet. */
  async function popCopy(text, btn, statusEl, labelPhrase, announceLabel) {
    const value = String(text || "").trim();
    if (!value) return;
    const ok = await VS.copyText(value);
    if (ok) {
      if (btn) {
        btn.classList.add("is-done");
        btn.innerHTML = String(icon("check", "icon-sm"));
        clearTimeout(btn._copyT);
        btn._copyT = setTimeout(() => {
          btn.classList.remove("is-done");
          btn.innerHTML = String(icon("copy", "icon-sm"));
        }, 2200);
      }
      if (statusEl) statusEl.textContent = "Copied";
      announcePop(announceLabel || `Copied “${labelPhrase || value}”.`);
    } else {
      if (statusEl) statusEl.textContent = "Copy failed";
      announcePop("Copy failed.");
      VS.copySheet(value, "Copy the text");
    }
  }

  /* The one Keep seam (lookup footer + selection bar): the wallet gets the
     English word (+ where it was met) ONLY — arabic argument always "",
     and no definition is stored from a lookup. Returns a status the
     caller renders in its own shape. */
  function keepInWallet(anchor) {
    const word = String((anchor && anchor.phrase) || "");
    const r = VS.store.walletAdd(word, (anchor && anchor.sentence) || "", (anchor && anchor.source) || "",
      (anchor && anchor.kind) || "", "");
    if (r.inLibrary) return { status: "known", result: r };
    if (!r.ok) return { status: "failed", result: r };
    return { status: r.existed ? "wallet" : "kept", entry: r.entry, result: r };
  }

  /* ── The lookup page (#/lookup?…) ──────────────────────────────────
     start() stores the query state; render() draws the headword, Listen/
     Copy and the footer choice (computed from library/wallet state at
     render, like the old pop); mount() lands focus on the headword and
     runs the one lookup fill per entry. Re-renders (app.js calls mount
     every render) never refetch: the entered flag guards the fill, and
     a re-render that wiped the meaning box refills it once. Keeping a
     word swaps the footer in place (no full re-render), exactly as the
     pop did. */
  let lk = null;
  let lkEntered = false;

  function lookupState(params) {
    const q = params && params.query ? new URLSearchParams(params.query) : null;
    const get = (key, field) => q ? (q.get(key) || "") : String((params && params[field]) || "");
    const word = get("word", "word");
    return {
      word,
      rawText: get("raw", "raw") || word,
      sentence: get("sentence", "sentence"),
      source: get("source", "source"),
      kind: get("kind", "kind"),
      via: get("via", "via") || "tap",
      known: null,
    };
  }

  function lkFillState() {
    return { word: lk.word, known: lk.known, sentence: lk.sentence };
  }

  function footMarkup(known, kept, word) {
    if (known) return html`<p class="word-pop-state">${icon("check", "icon-sm")} Already one of your words <a class="link-btn word-pop-open-known" href="#/word?id=${encodeURIComponent(known.id)}" aria-label="Open “${word}” in your library">Open</a></p>`;
    if (kept) return html`<p class="word-pop-state">${icon("wallet", "icon-sm")} In your wallet · <a href="#/wallet?folder=${encodeURIComponent(kept.folder)}">Open</a></p>`;
    return html`<button class="btn btn-tonal word-pop-keep" type="button" data-action="lookup-keep">${icon("wallet", "icon-sm")} Keep in wallet</button>`;
  }

  function backFromLookup() {
    if (VS.backOr) VS.backOr("#/");
    else location.hash = "#/";
  }

  VS.views = VS.views || {};
  VS.views.lookup = {
    title(params) {
      const word = lookupState(params).word;
      return word ? `“${word}”` : "Lookup";
    },

    start(params) {
      lk = lookupState(params);
      lk.known = VS.findWord ? VS.findWord(lk.word) : null;
      lkEntered = false;
      popEntered = false;
    },

    render(params) {
      if (!lk) lk = lookupState(params);
      if (!lk.word.trim()) return html`<div class="page lookup-page view-enter"><div class="empty system-state">
        <h1 tabindex="-1">No word to look up</h1>
        <p>Tap a word in a text to hear it and see what it means.</p>
        <div class="empty-actions">
          <a class="btn btn-primary" href="#/library">Go to library</a>
        </div>
      </div></div>`;
      const word = lk.word;
      const known = VS.findWord ? VS.findWord(word) : lk.known;
      lk.known = known;
      const id = VS.wordKey ? VS.wordKey(word) : word;
      const kept = VS.store && VS.store.wallet
        ? VS.store.wallet().find((e) => e.id === id) : null;
      const speak = VS.ui && VS.ui.speakButton ? VS.ui.speakButton(word, `Hear “${word}”`) : "";
      return html`<div class="page lookup-page view-enter">
        <div class="lookup-back-row">
          <button class="lookup-back" type="button" data-action="lookup-close">${icon("arrow-left", "icon-sm")} Back</button>
        </div>
        <article class="word-pop word-pop-page">
          <div class="word-pop-head">
            <div class="word-pop-title">
              <h1 class="word-pop-word" lang="en" tabindex="-1">${word}</h1>
              ${known && known.ipa && VS.ui && VS.ui.ipa ? VS.ui.ipa(known) : ""}
            </div>
            <div class="word-pop-head-actions">
              ${speak}
              <button class="icon-btn word-pop-copy" type="button" data-action="lookup-copy" aria-label="Copy “${word}”">${icon("copy", "icon-sm")}</button>
              <span class="word-pop-copy-status"></span>
            </div>
          </div>
          <div class="word-pop-meaning"></div>
          <div class="word-pop-foot">${footMarkup(known, kept, word)}</div>
        </article>
      </div>`;
    },

    mount(root, params) {
      if (!lk) lk = lookupState(params);
      if (!root) return;
      if (!lk.word.trim()) {
        // The empty state is a page too: land focus on its h1 like every
        // other entry (the router would otherwise leave it on #view).
        const h = root.querySelector("h1");
        if (h && h.focus) h.focus({ preventScroll: true });
        return;
      }
      lk.known = (VS.findWord && VS.findWord(lk.word)) || lk.known;
      const box = root.querySelector(".word-pop-meaning");
      if (lkEntered) {
        // A re-render rebuilt the box empty: refill once, focus untouched.
        if (box && !box.innerHTML) fillMeaningInto(box, lkFillState());
        return;
      }
      lkEntered = true;
      const h = root.querySelector(".word-pop-word");
      if (h && h.focus) h.focus({ preventScroll: true });
      if (box) fillMeaningInto(box, lkFillState());
    },

    actions: {
      "lookup-close"() { backFromLookup(); },

      async "lookup-copy"(el) {
        if (!lk) return;
        const host = el && el.closest ? el.closest(".word-pop-page") : null;
        const statusEl = host && host.querySelector ? host.querySelector(".word-pop-copy-status") : null;
        await VS.popCopy(lk.rawText, el, statusEl, lk.word, `Copied “${lk.word}”.`);
      },

      "lookup-retry"() {
        if (!lk) return;
        const box = document.querySelector(".word-pop-meaning");
        if (box) fillMeaningInto(box, lkFillState());
      },

      "lookup-keep"(el) {
        if (!lk) return;
        const keptRes = VS.keepInWallet({ phrase: lk.word, sentence: lk.sentence, source: lk.source, kind: lk.kind });
        const r = keptRes.result;
        if (keptRes.status === "known") {
          if (VS.toast) VS.toast(`“${lk.word}” is already one of your words.`);
          backFromLookup();
          return;
        }
        if (!r.ok) return;
        if (VS.app && VS.app.bar) VS.app.bar();
        const foot = document.querySelector(".word-pop-foot");
        if (foot) foot.innerHTML = String(html`<p class="word-pop-state is-new">${icon("check", "icon-sm")} Kept in your wallet · <a href="#/wallet?folder=${encodeURIComponent(r.entry.folder)}">Open</a></p>`);
        if (!r.existed && VS.sfx && VS.sfx.play) VS.sfx.play("pop");
        announcePop(keptRes.status === "wallet" ? "Already in your wallet." : "Kept in your wallet.");
        const open = foot && foot.querySelector(".word-pop-state a");
        if (open && open.focus) open.focus({ preventScroll: true });
      },
    },

    keys(event) {
      if (event && event.key === "Escape") backFromLookup();
    },
  };

  /* ── Navigation shims (old pop callers keep working) ───────────────
     VS.openWordPop(anchor) used to open the floating card; it now
     navigates to the lookup page, carrying the met sentence with it
     (capped at 1500 chars so the address stays safe). A graded prompt
     face (data-no-lookup) still refuses — enforced here as well as in
     selection-pop.js, so no trigger can leak through. */
  function openWordPop(anchor) {
    anchor = anchor || {};
    const phrase = String(anchor.phrase == null ? (anchor.rawText || "") : anchor.phrase).trim();
    const rawText = String(anchor.rawText == null ? phrase : anchor.rawText).trim() || phrase;
    if (!phrase && !rawText) return false;
    const srcEl = anchor.spotEl || anchor.el || null;
    if (srcEl && srcEl.closest) { try { if (srcEl.closest("[data-no-lookup]")) return false; } catch (e) { /* stub elements */ } }
    let line = null;
    if (srcEl && srcEl.closest) { try { line = srcEl.closest("[data-sentence]"); } catch (e) { /* stub elements */ } }
    const sentence = String(anchor.sentence || (line ? line.dataset.sentence : "") || "").slice(0, 1500);
    const source = String(anchor.source || (line ? line.dataset.source : "") || "");
    const kind = String(anchor.kind || (line ? line.dataset.kind : "") || "");
    const params = new URLSearchParams();
    params.set("word", phrase || rawText);
    params.set("raw", rawText);
    if (sentence) params.set("sentence", sentence);
    if (source) params.set("source", source);
    if (kind) params.set("kind", kind);
    params.set("via", anchor.mode === "select" ? "select" : "tap");
    location.hash = "#/lookup?" + params.toString();
    return true;
  }

  /* Defensive close for old callers (shared.js word page, selection
     bar): on the lookup page it goes back; anywhere else, a no-op. */
  function closeWordPop() {
    try {
      if (VS.app && VS.app.current && VS.app.current() === "lookup") backFromLookup();
    } catch (e) { /* no router here */ }
  }

  VS.placeAnchored = placeAnchored;
  VS.popCopy = popCopy;
  VS.keepInWallet = keepInWallet;
  VS.popArabicLine = popHelpers.popArabicLine;
  VS.popPosLabel = popHelpers.popPosLabel;
  VS.popHelpLine = popHelpers.popHelpLine;
  VS.openWordPop = openWordPop;
  VS.closeWordPop = closeWordPop;

  /* One polite announcer for the lookup's lifetime (never recreated per
     entry): lookup completion is announced once, here — the loading text
     lives outside any live region so nothing is announced twice. */
  let announcer = null, lastAnnounce = "";
  function announcePop(text) {
    if (!text) return;
    if (!announcer) {
      if (typeof document === "undefined" || !document.body) return;
      announcer = document.createElement("span");
      announcer.className = "sr-only";
      announcer.setAttribute("role", "status");
      announcer.setAttribute("aria-live", "polite");
      announcer.setAttribute("aria-atomic", "true");
      document.body.appendChild(announcer);
    }
    if (text === lastAnnounce) text += "\u00A0";   // repeat announcements must differ to be re-read
    lastAnnounce = text;
    announcer.textContent = text;
  }
  VS.announcePop = announcePop;
  VS.popHelpText = (key) => POP_HELP[key] || "";
  /* Rich variant for the one success announcement, so the Arabic gloss
     carries lang="ar" for screen-reader pronunciation. */
  function announcePopHtml(markup, plainText) {
    if (!announcer && !plainText) return;
    announcePop(plainText || "");
    if (announcer) announcer.innerHTML = markup;
  }
  VS.announcePopHtml = announcePopHtml;
  if (typeof document !== "undefined" && document.body) announcePop("");
})();
