/* views/word-pop.js — the small card for a tapped or selected word.
   Extracted from views/shared.js (D-019): one component, two triggers.
   Tap mode (VS.openWordPop from a .tap-word) keeps the old behaviour —
   scrim, lifted word, focus trap, follows its word while scrolling.
   Select mode (views/selection-pop.js) is a non-modal popover: same
   dimming scrim as tap mode, but no spot clone and no focus move;
   dismissed when the selection or the page moves on. A press on the
   scrim dismisses too — re-selecting reopens (focus over handle-adjust).

   Opening the card IS the explicit lookup request (founder override,
   2026-12-10, amending D-019): the Arabic meaning is the primary line
   through the one helper below, with the English definition secondary
   beneath it. Everywhere else — wallet, library, all learning flows —
   the environment stays English-first, unchanged. */
(function () {
  "use strict";
  const { html, icon } = VS;

  /* The single sanctioned display of a fetched Arabic gloss in a popup.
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

  let pop = null, popFor = null, scrim = null, spot = null;
  let popText = "", popPhrase = "", popAnchor = null, popKnown = null;
  let popArabicSense = null;                // {arabic} chosen as known?.arabic || main.arabic, set on lookup
  let popMode = "tap", popEntered = false;
  let popSentence = "", popKind = "";

  function anchorRect() {
    if (popMode === "select" && popAnchor && popAnchor.rect) return popAnchor.rect;
    if (popFor && popFor.getBoundingClientRect) return popFor.getBoundingClientRect();
    if (popAnchor && popAnchor.rect) return popAnchor.rect;
    if (popAnchor && popAnchor.el && popAnchor.el.getBoundingClientRect) return popAnchor.el.getBoundingClientRect();
    return null;
  }

  function closePop(back, heldKind) {
    if (!pop) return;
    const closing = pop, forEl = popFor, anchor = popAnchor;
    /* Select-mode closes tell the selection trigger how to remember this
       selection: explicit (Esc/scrim/Close) and implicit (scroll/resize)
       hold it so a re-check cannot instantly reopen; route clears it.
       The bar's own signature passes through untouched (anchor.selSig). */
    const dismissedToken = heldKind && popMode === "select"
      ? { text: popText, rect: anchorRect(), el: anchor && anchor.el, selSig: anchor && anchor.selSig } : null;
    pop = null; popFor = null; popAnchor = null; popArabicSense = null; popKnown = null;
    popText = ""; popPhrase = ""; popSentence = ""; popKind = "";
    closing.remove();
    // Tap mode: the page comes back — dim fades, lifted word rejoins its line.
    const reducedMotion = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    [scrim, spot].forEach((n) => {
      if (!n) return;
      if (reducedMotion) n.remove();
      else { n.classList.add("is-leaving"); setTimeout(() => n.remove(), 140); }
    });
    scrim = spot = null;
    if (forEl) forEl.setAttribute("aria-expanded", "false");
    if (back) {
      const target = forEl || (anchor && anchor.el);
      if (target && target.focus) target.focus({ preventScroll: true });
    }
    if (dismissedToken && VS.selectionPop && VS.selectionPop._dismissed) VS.selectionPop._dismissed(dismissedToken, heldKind);
  }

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
     type). Returns false when no block parent is available. */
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

  /* One placement math for card and selection bar alike: select mode sits
     above its anchor (never covering it; coarse pointers need 44px clear
     air for the touch handles first), tap mode below its word; both flip
     at the edges, clamp 12px, and point --pop-x at the anchor centre. */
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

  function placePop() {
    if (!pop) return;
    const r = anchorRect();
    if (!r) return;
    if (r.bottom < 0 || (typeof window !== "undefined" && r.top > window.innerHeight)) { closePop(false, "implicit"); return; }
    if (spot) Object.assign(spot.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px", lineHeight: r.height + "px" });
    placeAnchored(pop, r, popMode);
  }

  /** The meaning body: waiting, found, not found, or auto-fill switched off.
      Flat labelled sections (founder polish): Translation (Arabic gloss
      primary, on open, via the one helper) above Meaning (English
      definition secondary when a gloss exists, primary when none; other
      senses grouped by type under it). Every state — loading included —
      renders inside the Meaning section; no gloss means no Translation
      section at all. Nothing here is carried into the wallet on Keep (R2). */
  async function fillMeaning(word) {
    const box = pop && pop.querySelector(".word-pop-meaning");
    if (!box) return;
    const say = (body) => {
      box.className = "word-pop-meaning" + (popEntered ? " is-entered" : "");
      popEntered = true;
      box.innerHTML = String(body); placePop();
    };
    /* One announcement path per outcome: failures speak from the box
       itself (live on, set before render); success/loading stay silent
       here — the singleton announcer owns success, nobody owns loading. */
    const setLive = (v) => { if (box.setAttribute) box.setAttribute("aria-live", v); };
    const meaningSec = (body) => html`<section class="word-pop-sec word-pop-sec-meaning" dir="ltr"><p class="word-pop-sec-label">Meaning</p>${body}</section>`;
    popArabicSense = null;
    if (!VS.autofill || !VS.autofill.enabled()) {
      setLive("polite");
      say(meaningSec(html`<p class="word-pop-msg">Meanings are off. Turn on Auto-fill in Settings, then tap the word again.</p>${popHelpers.popHelpLine("autofillOff")}`));
      return;
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setLive("polite");
      say(meaningSec(html`<p class="word-pop-msg">No internet now. The meaning will show when you are online.</p>${popHelpers.popHelpLine("offline")}
        <button class="link-btn word-pop-retry" type="button" data-pop="retry">Try again</button>`));
      return;
    }
    setLive("off");
    say(meaningSec(html`<span class="word-pop-skel" aria-hidden="true"><i></i><i></i></span><span class="sr-only">Looking up…</span>`));
    let senses = [];
    try { senses = await VS.autofill.senses(word, popSentence || undefined); } catch (e) { senses = []; }
    if (!pop || !box.isConnected) return;
    const mainIndex = senses.findIndex((s) => s && s.definition);
    if (mainIndex < 0) {
      setLive("polite");
      const isPhraseLookup = String(word || "").trim().includes(" ");
      say(meaningSec(html`<p class="word-pop-msg">${isPhraseLookup ? "I don't know this phrase. Tap one word to see its meaning." : "I don't know this word. Check the spelling and try again."}</p>${popHelpers.popHelpLine(isPhraseLookup ? "noPhrase" : "noWord")}
        <button class="link-btn word-pop-retry" type="button" data-pop="retry">Try again</button>`));
      return;
    }
    const main = senses[mainIndex];
    /* Priority: a word already in the library carries its gloss; otherwise
       the main sense's gloss — the SAME sense whose definition shows below,
       so the gloss always matches its part of speech (founder R1). */
    popArabicSense = (popKnown && popKnown.arabic) ? popKnown : main;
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
     have collapsed. Shared by card and selection bar: success swaps the
     button to a check and speaks "Copied" in the given live status;
     failure falls to the manual sheet. */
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

  async function doCopy(btn) {
    if (!pop) return;
    await popCopy(popText, btn, pop.querySelector(".word-pop-copy-status"), popPhrase, `Copied “${popPhrase}”.`);
  }

  /* The one Keep seam (card footer + selection bar): the wallet gets the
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

  /**
   * Open the card. anchor = {mode:"tap"|"select", phrase, rawText, el?,
   * spotEl?, rect?, sentence, source, kind, folder?, tier:"full"|"compact"|"field"}.
   * Tap mode is modal-ish (scrim + focus); select mode never moves focus.
   */
  function openWordPop(anchor) {
    anchor = anchor || {};
    const phrase = String(anchor.phrase == null ? (anchor.rawText || "") : anchor.phrase).trim();
    if (!phrase && !String(anchor.rawText || "").trim()) return;
    popMode = anchor.mode === "select" ? "select" : "tap";
    const srcEl = anchor.spotEl || anchor.el || null;
    // A graded prompt face is a question, not a lookup door — enforced here
    // as well as in selection-pop.js, so no trigger can leak through.
    if (srcEl && srcEl.closest) { try { if (srcEl.closest("[data-no-lookup]")) return; } catch (e) { /* stub elements */ } }
    if (popFor && srcEl && popFor === srcEl) { closePop(true); return; }
    closePop();
    popAnchor = anchor;
    popEntered = false;
    const lineAtOpen = srcEl && srcEl.closest ? srcEl.closest("[data-sentence]") : null;
    popSentence = anchor.sentence || (lineAtOpen ? lineAtOpen.dataset.sentence : "") || "";
    popKind = anchor.kind || (lineAtOpen ? lineAtOpen.dataset.kind : "") || "";
    popFor = popMode === "tap" ? srcEl : null;
    popPhrase = phrase;
    popText = String(anchor.rawText == null ? phrase : anchor.rawText).trim() || phrase;
    const word = phrase;
    const known = VS.findWord ? VS.findWord(word) : null;
    popKnown = known;
    const id = VS.wordKey ? VS.wordKey(word) : word;
    const kept = VS.store && VS.store.wallet
      ? VS.store.wallet().find((e) => e.id === id) : null;
    // Inside an open native dialog the card must live in that dialog too:
    // the dialog rides the top layer, and body children stay behind it.
    let host = document.body;
    if (srcEl && srcEl.closest) { try { host = srcEl.closest("dialog[open]") || document.body; } catch (e) { /* keep body */ } }
    pop = document.createElement("div");
    pop.className = "word-pop" + (popMode === "select" ? " word-pop-select" : "");
    pop.setAttribute("role", "dialog");
    if (popMode === "tap") pop.setAttribute("aria-modal", "true");
    pop.setAttribute("aria-label", `“${word}”`);
    pop.tabIndex = -1;
    const speak = VS.ui && VS.ui.speakButton ? VS.ui.speakButton(word, `Hear “${word}”`) : "";
    pop.innerHTML = String(html`
      <div class="word-pop-head">
        <div class="word-pop-title">
          <p class="word-pop-word" lang="en">${word}</p>
          ${known && known.ipa && VS.ui && VS.ui.ipa ? VS.ui.ipa(known) : ""}
        </div>
        <div class="word-pop-head-actions">
          ${speak}
          <button class="icon-btn word-pop-copy" type="button" data-pop="copy" aria-label="Copy “${word}”">${icon("copy", "icon-sm")}</button>
          <span class="word-pop-copy-status"></span>
          <button class="icon-btn word-pop-close" type="button" data-pop="close" aria-label="Close">${icon("x", "icon-sm")}</button>
        </div>
      </div>
      <div class="word-pop-meaning"></div>
      <div class="word-pop-foot">
        ${known ? html`<p class="word-pop-state">${icon("check", "icon-sm")} Already one of your words <button class="link-btn word-pop-open-known" type="button" data-pop="open-known" aria-label="Open “${word}” in your library">Open</button></p>`
          : kept ? html`<p class="word-pop-state">${icon("wallet", "icon-sm")} In your wallet · <a href="#/wallet?folder=${encodeURIComponent(kept.folder)}">Open</a></p>`
          : html`<button class="btn btn-tonal word-pop-keep" type="button" data-pop="keep">${icon("wallet", "icon-sm")} Keep in wallet</button>`}
      </div>`);
    pop.addEventListener("click", async (e) => {
      const b = e.target.closest && e.target.closest("[data-pop]");
      if (!b) return;
      e.stopPropagation();
      const act = b.dataset.pop;
      if (act === "retry") { fillMeaning(word); return; }
      if (act === "open-known") {
        const id = popKnown && popKnown.id;
        closePop();
        if (id && VS.openWordCard) VS.openWordCard(id);
        return;
      }
      if (act === "copy") { await doCopy(b); return; }
      if (act === "close") { closePop(true, "explicit"); return; }
      const line = srcEl && srcEl.closest ? srcEl.closest("[data-sentence]") : null;
      const sentence = popSentence;
      const source = anchor.source || (line ? line.dataset.source : "");
      const kind = popKind;
      const keptRes = VS.keepInWallet({ phrase: word, sentence, source, kind });
      const r = keptRes.result;
      if (keptRes.status === "known") { VS.toast(`“${word}” is already one of your words.`); closePop(false, "explicit"); return; }
      if (!r.ok) return;
      if (srcEl && srcEl.classList) srcEl.classList.add("is-kept");
      VS.app.bar();
      b.outerHTML = String(html`<p class="word-pop-state is-new">${icon("check", "icon-sm")} Kept in your wallet · <a href="#/wallet?folder=${encodeURIComponent(r.entry.folder)}">Open</a></p>`);
      if (!r.existed) VS.sfx.play("pop");
      announcePop(keptRes.status === "wallet" ? "Already in your wallet." : "Kept in your wallet.");
      const open = pop.querySelector(".word-pop-state a");
      if (open && open.focus) open.focus({ preventScroll: true });
      placePop();
    });
    pop.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closePop(true, "explicit"); return; }
      if (popMode !== "tap" || e.key !== "Tab") return;
      const f = [...pop.querySelectorAll("button, a[href]")].filter((n) => !n.disabled);
      if (!f.length) { e.preventDefault(); return; }
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === pop)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    pop.addEventListener("pointerdown", (e) => {
      // A press on the card must not collapse the learner's selection: the
      // selection is the anchor, and Copy reads the saved text, not the page.
      if (popMode === "select") { e.preventDefault(); pop.setAttribute("data-pressing", "true"); }
    });
    pop.addEventListener("pointerup", () => { if (pop) pop.removeAttribute("data-pressing"); });
    pop.addEventListener("pointercancel", () => { if (pop) pop.removeAttribute("data-pressing"); });

    /* Both modes dim the page behind the card (founder: focus belongs on
       the popup). Tap mode additionally lifts the tapped word above the
       dim in its own type; select mode has no spot — a range can span
       lines. The scrim lives/dies with the pop in every close path. */
    scrim = document.createElement("div");
    scrim.className = "word-pop-scrim";
    scrim.setAttribute("aria-hidden", "true");
    if (popMode === "tap" && srcEl) {
      spot = document.createElement("span");
      spot.className = "word-pop-spot";
      spot.setAttribute("aria-hidden", "true");
      spot.textContent = srcEl.textContent || word;
      if (typeof getComputedStyle === "function") {
        const cs = getComputedStyle(srcEl);
        ["fontFamily", "fontSize", "fontWeight", "fontStyle", "letterSpacing"].forEach((k) => { spot.style[k] = cs[k]; });
      }
    }
    /* Insert right after the anchor (not body-end) so the next Tab from
       the anchor reaches the card's actions; scrim/spot/pop stay in
       paint order. Falls back to appending on the host. */
    const popNodes = spot ? [scrim, spot, pop] : [scrim, pop];
    if (!insertAfterBlock(srcEl, popNodes, host)) popNodes.forEach((n) => host.appendChild(n));
    if (popFor) popFor.setAttribute("aria-expanded", "true");
    fillMeaning(word);
    placePop();
    if (popMode === "tap" && popFor && popFor.getBoundingClientRect && typeof requestAnimationFrame === "function") {
      // Follow the word every frame while open: a card still sliding in, a
      // flip or a late layout shift must not leave the pointer behind.
      const el = popFor;
      let lastTop = NaN, lastLeft = NaN;
      const follow = () => {
        if (!pop || popFor !== el) return;
        const r = el.getBoundingClientRect();
        if (r.top !== lastTop || r.left !== lastLeft) { lastTop = r.top; lastLeft = r.left; placePop(); }
        requestAnimationFrame(follow);
      };
      requestAnimationFrame(follow);
    }
    if (popMode === "tap") {
      const keepBtn = pop.querySelector(".word-pop-keep");
      const target = keepBtn || pop;
      if (target && target.focus) target.focus({ preventScroll: true });
    }
  }

  VS.placeAnchored = placeAnchored;
  VS.popCopy = popCopy;
  VS.keepInWallet = keepInWallet;
  VS.openWordPop = openWordPop;
  VS.closeWordPop = closePop;

  /* One polite announcer for the card's lifetime (never recreated per
     open): lookup completion is announced once, here — the loading text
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

  /* A tap anywhere else, Escape, a resize or a new screen closes the card.
     Tap mode scrolls along with its word; select mode dismisses on scroll
     (the anchor rect is stale the moment the page moves), ignoring scrolls
     that happen inside the card itself. */
  if (typeof document !== "undefined" && document.addEventListener) {
    document.addEventListener("pointerdown", (e) => {
      /* The eager second tap of a double-tapped Translate lands here as an
         outside press on the fresh card's scrim — swallow exactly that
         one outside press. Inside-pop presses never consume the flag
         (selection-pop clears it on the next inside pointerup). */
      if (VS._swallowNextDismiss && pop && e.target && pop.contains && !pop.contains(e.target)) {
        VS._swallowNextDismiss = false;
        return;
      }
      if (pop && !(pop.contains && pop.contains(e.target)) && !(popFor && e.target.closest && e.target.closest(".tap-word") === popFor)) closePop(false, "explicit");
    }, true);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && pop) closePop(true, "explicit"); });
    let scrollQueued = false;
    document.addEventListener("scroll", (e) => {
      if (!pop) return;
      if (popMode === "select") {
        if (e.target && pop.contains && pop.contains(e.target)) return;
        closePop(false, "implicit");
      } else if (typeof requestAnimationFrame === "function" && !scrollQueued) {
        /* Coalesce scroll bursts into the follow loop's frame — geometry
           is read once per frame, never per scroll event. */
        scrollQueued = true;
        requestAnimationFrame(() => { scrollQueued = false; placePop(); });
      } else placePop();
    }, true);
  }
  if (typeof window !== "undefined" && window.addEventListener) {
    window.addEventListener("resize", () => {
      closePop(false, "implicit");
      if (VS.selectionPop && VS.selectionPop._barImplicitClose) VS.selectionPop._barImplicitClose();
    });
    window.addEventListener("hashchange", () => closePop(false, "route"));
  }
})();
