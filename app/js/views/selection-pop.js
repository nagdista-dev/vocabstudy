/* views/selection-pop.js — turn a text selection into a BAR of actions.
   Any non-collapsed Latin selection (not suppressed below) shows the
   persistent bar; tapping Translate there opens the word card
   (views/word-pop.js). The bar itself never fetches a meaning.
   `evaluate` is pure (tiers only) so node tests can drive it; all DOM
   reading — suppression, field tier, rects — stays in `check` below. */
(function () {
  "use strict";

  /**
   * Normalise selected text into a tier. full = 1–5 words, ≤80 chars, with a
   * Latin letter (lookup + Translate + Keep). compact = 6–20 words or
   * 81–300 chars (Listen + Copy only). none = longer than that, punctuation
   * or script with no Latin letter, or a multi-block selection (the DOM
   * layer passes that in ctx). The field tier is layered on by check(),
   * never returned here. phrase is punctuation-trimmed; rawText is verbatim.
   */
  function evaluate(rawText, ctx) {
    const raw = String(rawText == null ? "" : rawText);
    const none = { tier: "none", phrase: "", rawText: raw };
    if (ctx && ctx.multiBlock) return none;
    if (!/[A-Za-z]/.test(raw)) return none;
    const phrase = raw.trim().replace(/^[^A-Za-z0-9]+/, "").replace(/[^A-Za-z0-9]+$/, "");
    if (!phrase) return none;
    const words = phrase.split(/\s+/).filter(Boolean);
    const chars = raw.trim().length;
    if (!words.length) return none;
    if (words.length > 20 || chars > 300) return none;
    if (words.length <= 5 && chars <= 80) return { tier: "full", phrase, rawText: raw };
    return { tier: "compact", phrase, rawText: raw };
  }

  /* Popup state machine (selection side): closed / open-same-sig /
     held-dismissed. Identity is the SELECTION itself — trimmed text +
     anchor-node identity (field: element + selection offsets) — with the
     rect only as a 16px-bucketed sanity fallback, so handle micro-adjusts
     and subpixel shifts never defeat the hold. Transitions:
       closed   --check opens-->            open(sig)
       open     --check same sig-->         open (no-op: pop present)
       open     --check new sig-->          open(new sig) (replaces)
       open     --explicit dismiss-->       held(sig)  (via _dismissed)
       held     --check same sig-->         held (no-op)
       held     --check new sig-->          open
       any      --collapse/empty/hash-->    closed (sig + hold cleared)
     Signature is only honoured while a live .word-pop-select exists, so
     a stale sig can never resurrect a pop closed by route/scroll/etc. */
  const nodeIds = new WeakMap();
  let nodeSeq = 0;
  const nodeIdOf = (n) => {
    if (!n || (typeof n !== "object" && typeof n !== "function")) return 0;
    let id = nodeIds.get(n);
    if (!id) { id = ++nodeSeq; nodeIds.set(n, id); }
    return id;
  };
  const rectBucket = (rect) => {
    const r = rect || {};
    const b = (v) => Math.round((Number(v) || 0) / 16);
    return [b(r.left), b(r.top), b(r.right), b(r.bottom)].join(",");
  };
  function makeSig(rawText, tier, rect, anchorKey, el) {
    return {
      text: String(rawText || "").trim(), tier: tier || "",
      anchorKey: anchorKey || "", elId: el ? nodeIdOf(el) : 0, el: el || null,
      rectBucket: rectBucket(rect),
    };
  }
  function sameSelection(a, b) {
    if (!a || !b || a.text !== b.text) return false;
    if (a.anchorKey && b.anchorKey) return a.anchorKey === b.anchorKey;
    if (a.elId && b.elId) return a.elId === b.elId;
    return a.rectBucket === b.rectBucket;
  }
  let lastOpenSig = null, lastDismissed = null;
  function dismissedHold(sig) {
    if (!lastDismissed) return false;
    if (sameSelection(sig, lastDismissed.sig)) return true;
    lastDismissed = null;
    return false;
  }
  function shouldOpen(sig, popPresent) {
    if (!popPresent || !lastOpenSig) return true;
    if (lastOpenSig.tier !== sig.tier) return true;
    return !sameSelection(sig, lastOpenSig);
  }
  const rangeAnchorKey = (range) => nodeIdOf(range.startContainer) + ">" + nodeIdOf(range.endContainer)
    + "@" + (range.startOffset || 0) + "-" + (range.endOffset || 0);
  const isPopUI = (el) => !!closestOf(el, ".word-pop, .sel-bar");
  VS.selectionPop = {
    evaluate,
    _makeSig: makeSig,
    _sameSelection: sameSelection,
    _shouldOpen: shouldOpen,
    _dismissed(token, kind) {
      if (kind === "route") { lastDismissed = null; lastOpenSig = null; return; }
      lastDismissed = token && token.selSig ? { sig: token.selSig }
        : token && token.text ? { sig: makeSig(token.text, "", token.rect, "", token.el || null) } : null;
      lastOpenSig = null;
    },
    _barImplicitClose() {
      if (barState === "bar") dismissBar("implicit");
    },
    _isHeld(rawText, rect, anchorKey, el) { return dismissedHold(makeSig(rawText, "", rect, anchorKey || "", el || null)); },
  };

  /* ── DOM trigger ────────────────────────────────────────────────── */
  if (typeof document === "undefined" || !document.addEventListener) return;

  let timer = null, dragging = false, lastModality = "mouse";
  const fineOrKeyboard = () => {
    if (typeof matchMedia === "function" && matchMedia("(pointer: fine)").matches) return true;
    return lastModality === "keyboard" || lastModality === "mouse" || lastModality === "pen";
  };

  const elOf = (node) => {
    if (!node) return null;
    return node.nodeType === 1 ? node : node.parentElement;
  };
  const closestOf = (el, sel) => {
    if (!el || !el.closest) return null;
    try { return el.closest(sel); } catch (e) { return null; }
  };
  function userSelectNone(el) {
    let n = el;
    const csOf = typeof getComputedStyle === "function" ? getComputedStyle
      : (typeof window !== "undefined" && window.getComputedStyle) || null;
    while (n && n.nodeType === 1 && csOf) {
      try { if (csOf(n).userSelect === "none") return true; } catch (e) { return false; }
      n = n.parentElement;
    }
    return false;
  }
  function suppressed(el) {
    if (!el) return true;
    if (closestOf(el, "[data-no-lookup]")) return true;
    /* Selections inside the card are suppressed; bar-internal text is
       covered by the button rule below + the bar's pointerdown guard. */
    if (closestOf(el, ".word-pop")) return true;
    if (closestOf(el, ".app-bar, .tab-bar, nav")) return true;
    if (closestOf(el, "dialog.sheet")) return true;
    if (userSelectNone(el)) return true;
    const interactive = closestOf(el, "button, a");
    /* A .tap-word is a button that exists to be looked up: a selection that
       spans tap-words is a phrase lookup, and stays allowed. */
    if (interactive && !closestOf(el, ".tap-word")) return true;
    return false;
  }
  const BLOCK_SEL = "p, li, h1, h2, h3, h4, td, blockquote, div";
  function multiBlock(range) {
    const a = closestOf(elOf(range.startContainer), BLOCK_SEL);
    const b = closestOf(elOf(range.endContainer), BLOCK_SEL);
    return !!(a && b && a !== b && !a.contains(b) && !b.contains(a));
  }
  function unionRect(range) {
    let rects = null;
    try { rects = range.getClientRects && range.getClientRects(); } catch (e) { rects = null; }
    if (rects && rects.length) {
      let { left, top, right, bottom } = rects[0];
      for (let i = 1; i < rects.length; i++) {
        left = Math.min(left, rects[i].left); top = Math.min(top, rects[i].top);
        right = Math.max(right, rects[i].right); bottom = Math.max(bottom, rects[i].bottom);
      }
      return { left, top, right, bottom, width: right - left, height: bottom - top };
    }
    const r = range.getBoundingClientRect && range.getBoundingClientRect();
    return r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height } : null;
  }
  function closeIfSelect() {
    lastOpenSig = null;
    if (barState === "bar") { barState = "closed"; hideBarEl(); }
    /* Only OUR select-origin card may close here. A tap-mode card (plain
       .word-pop, no word-pop-select class) is word-pop's to own — closing
       it from a stray collapsed-selection check made tapped words open
       and instantly close (user-reported bug). */
    if (barState === "card") {
      const card = document.querySelector && document.querySelector(".word-pop.word-pop-select");
      if (card && VS.closeWordPop) VS.closeWordPop(false);
      barState = "closed";
    }
  }
  function pressingPop() {
    return !!(document.querySelector && document.querySelector(".word-pop[data-pressing]"));
  }

  function sentenceCtx(el) {
    const line = closestOf(el, "[data-sentence]");
    return line ? { sentence: line.dataset.sentence || "", source: line.dataset.source || "", kind: line.dataset.kind || "" } : { sentence: "", source: "", kind: "" };
  }

  /* ── Selection bar: one persistent singleton, updated in place ──
     States: closed -> bar(sig) -> card(sig, via Translate) / held(sig).
     The bar is created once and never rebuilt per settle: sig transitions
     rewrite labels/states only, gestures hide/show by class. */
  let barEl = null, barState = "closed", barSig = null, barCtx = null, barKeepState = null, shownSig = null;
  let dragHiding = false, gestureDirty = false;
  let btnTranslate = null, btnListen = null, btnCopy = null, btnKeepSlot = null, barHint = null, barStatus = null;

  function hideBarEl() { if (barEl) barEl.classList.add("is-hidden"); }
  function dismissBar(kind) {
    if (kind === "route") { lastDismissed = null; lastOpenSig = null; }
    else if (barSig) { lastDismissed = { sig: barSig }; lastOpenSig = null; }
    barState = "closed";
    hideBarEl();
  }
  function tapOutside(sig) {
    const was = dragHiding;
    dragHiding = false;
    if (was && !gestureDirty && barState === "bar" && barSig && sameSelection(sig, barSig)) {
      gestureDirty = false;
      dismissBar("explicit");
      return true;
    }
    gestureDirty = false;
    return false;
  }
  function updateKeepSlot() {
    if (!btnKeepSlot || !barCtx) return;
    const phrase = barCtx.phrase;
    if (barKeepState && barKeepState.mode === "known") {
      btnKeepSlot.dataset.bar = "open";
      btnKeepSlot.innerHTML = String(VS.icon("book", "icon-sm"));
      btnKeepSlot.setAttribute("aria-label", `Open “${phrase}” in your library`);
    } else if (barKeepState && barKeepState.mode === "wallet") {
      btnKeepSlot.dataset.bar = "wallet-open";
      btnKeepSlot.innerHTML = String(VS.icon("check", "icon-sm"));
      btnKeepSlot.setAttribute("aria-label", `Open “${phrase}” in wallet`);
    } else {
      btnKeepSlot.dataset.bar = "keep";
      btnKeepSlot.innerHTML = String(VS.icon("wallet", "icon-sm"));
      btnKeepSlot.setAttribute("aria-label", `Keep “${phrase}” in wallet`);
    }
    btnKeepSlot.disabled = false;
  }
  function updateBar(ctx, sig) {
    barCtx = ctx; barSig = sig;
    const full = ctx.tier === "full";
    btnTranslate.hidden = !full;
    btnKeepSlot.hidden = !full;
    barHint.hidden = full;
    if (!full) {
      const hintEn = ctx.tier === "field" ? "No meaning inside a box." : "Tap one word for its meaning.";
      const hintAr = VS.popHelpText ? VS.popHelpText(ctx.tier === "field" ? "inBox" : "tapOneWord") : "";
      barHint.innerHTML = VS.escape(hintEn) + (hintAr ? ` <span lang="ar" dir="rtl">${VS.escape(hintAr)}</span>` : "");
    }
    /* Listen speaks the phrase (full) or the raw selection (compact/field). */
    btnListen.dataset.say = full ? ctx.phrase : String(ctx.rawText || "").trim();
    btnListen.setAttribute("aria-label", full ? `Hear “${ctx.phrase}”` : "Hear selected text");
    btnCopy.setAttribute("aria-label", full ? `Copy “${ctx.phrase}”` : "Copy selected text");
    btnTranslate.setAttribute("aria-label", `Translate “${ctx.phrase}”`);
    /* Keep/Open state computed ONCE per sig transition (memoized in bar
       state); flips after a tap come from the walletAdd result alone. */
    const knownWord = VS.findWord ? VS.findWord(ctx.phrase) : null;
    const keptEntry = !knownWord && VS.store && VS.store.wallet
      ? VS.store.wallet().find((en) => en.id === (VS.wordKey ? VS.wordKey(ctx.phrase) : ctx.phrase)) : null;
    barKeepState = knownWord ? { mode: "known", id: knownWord.id }
      : keptEntry ? { mode: "wallet", folder: keptEntry.folder } : { mode: "keep" };
    updateKeepSlot();
  }
  async function onBarClick(e) {
    const b = e.target.closest && e.target.closest("[data-bar]");
    if (!b || !barCtx) return;
    const act = b.dataset.bar;
    if (act === "listen") {
      if (VS.speech && VS.speech.say) VS.speech.say(b.dataset.say || barCtx.phrase, b);
      return;
    }
    if (act === "copy") {
      if (VS.popCopy) await VS.popCopy(barCtx.rawText, b, barStatus, barCtx.phrase,
        barCtx.tier === "full" ? `Copied “${barCtx.phrase}”.` : "Copied.");
      return;
    }
    if (act === "keep") {
      const res = VS.keepInWallet ? VS.keepInWallet(barCtx) : { status: "failed" };
      if (res.status === "known") barKeepState = { mode: "known", id: res.result && res.result.id };
      else if (res.status === "kept" || res.status === "wallet") barKeepState = { mode: "wallet", folder: res.entry && res.entry.folder };
      updateKeepSlot();
      if (VS.app && VS.app.bar) VS.app.bar();
      if (barStatus) barStatus.textContent = res.status === "known" ? "Already one of your words"
        : res.status === "failed" ? "Could not keep it" : "Kept in your wallet";
      if (VS.announcePop && res.status === "kept") VS.announcePop("Kept in your wallet.");
      else if (VS.announcePop && res.status === "wallet") VS.announcePop("Already in your wallet.");
      return;
    }
    if (act === "open") {
      const id = barKeepState && barKeepState.id;
      dismissBar("explicit");
      if (id && VS.openWordCard) VS.openWordCard(id);
      return;
    }
    if (act === "wallet-open") {
      const folder = (barKeepState && barKeepState.folder) || "general";
      dismissBar("explicit");
      location.hash = "#/wallet?folder=" + encodeURIComponent(folder);
      return;
    }
    if (act === "close") { dismissBar("explicit"); return; }
    if (act === "translate") {
      if (barState !== "bar") return;   // double-tap guard: one card per bar showing
      barState = "card";
      hideBarEl();
      VS._swallowNextDismiss = true;
      const ctx = barCtx;
      VS.openWordPop({ mode: "select", phrase: ctx.phrase, rawText: ctx.rawText, el: ctx.anchorEl,
        rect: ctx.rect, sentence: ctx.sentence, source: ctx.source, kind: ctx.kind, selSig: barSig });
      /* openWordPop can refuse (graded-face guard) after barState flipped:
         if no card materialized, fall back to the bar so state never sticks. */
      if (!document.querySelector(".word-pop.word-pop-select")) {
        barState = "bar";
        VS._swallowNextDismiss = false;
        showBarAgain();
      }
    }
  }
  function createBar() {
    barEl = document.createElement("div");
    barEl.className = "sel-bar word-pop-select";
    barEl.setAttribute("role", "group");
    barEl.setAttribute("aria-label", "Actions for selected text");
    barEl.setAttribute("aria-describedby", "selBarHint");
    barEl.innerHTML = String(VS.html`
      <button class="sel-bar-translate" type="button" data-bar="translate">Translate</button>
      <button class="icon-btn sel-bar-btn" type="button" data-bar="listen" aria-label="Listen">${VS.icon("volume", "icon-sm")}</button>
      <button class="icon-btn sel-bar-btn" type="button" data-bar="copy" aria-label="Copy">${VS.icon("copy", "icon-sm")}</button>
      <button class="icon-btn sel-bar-btn" type="button" data-bar="keep" aria-label="Keep in wallet">${VS.icon("wallet", "icon-sm")}</button>
      <button class="icon-btn sel-bar-btn" type="button" data-bar="close" aria-label="Close">${VS.icon("x", "icon-sm")}</button>
      <p class="sel-bar-hint" id="selBarHint" hidden></p>
      <span class="sr-only"></span>`);
    btnTranslate = barEl.querySelector("[data-bar='translate']");
    btnListen = barEl.querySelector("[data-bar='listen']");
    btnCopy = barEl.querySelector("[data-bar='copy']");
    btnKeepSlot = barEl.querySelector("[data-bar='keep']");
    barHint = barEl.querySelector(".sel-bar-hint");
    barStatus = barEl.querySelector(".sr-only");
    barEl.addEventListener("click", onBarClick);
    barEl.addEventListener("pointerdown", (e) => { e.preventDefault(); barEl.setAttribute("data-pressing", "true"); });
    barEl.addEventListener("pointerup", () => barEl.removeAttribute("data-pressing"));
    barEl.addEventListener("pointercancel", () => barEl.removeAttribute("data-pressing"));
  }
  function presentBar(ctx, sig) {
    if (!barEl) createBar();
    const sigChanged = shownSig !== sig;
    updateBar(ctx, sig);
    /* After the anchor's block ancestor (valid nesting, no type leak);
       next Tab from the anchor still reaches the bar (block-end). */
    const anchor = ctx.anchorEl;
    let inserted = false;
    if (VS.insertAfterBlock) inserted = VS.insertAfterBlock(anchor, [barEl], document.body);
    if (!inserted) {
      try {
        const parent = anchor && anchor.parentNode;
        if (parent && parent.insertBefore) { parent.insertBefore(barEl, anchor.nextSibling); inserted = true; }
      } catch (err) { /* fall through to body */ }
    }
    if (!inserted) document.body.appendChild(barEl);
    barState = "bar";
    barEl.classList.remove("is-hidden");
    if (sigChanged) {
      barEl.classList.remove("is-in");
      void barEl.offsetWidth;
      barEl.classList.add("is-in");
      shownSig = sig;
      if (VS.announcePop) VS.announcePop(ctx.tier === "field"
        ? "Text selected. Actions available. No meaning inside a box."
        : ctx.tier === "compact" ? "Text selected. Actions available. Tap one word for its meaning."
        : "Text selected. Actions available.");
    }
    if (VS.placeAnchored) VS.placeAnchored(barEl, ctx.rect, "select");
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => { if (barState === "bar" && VS.placeAnchored) VS.placeAnchored(barEl, ctx.rect, "select"); });
    }
  }
  function showBarAgain() {
    if (!barEl || !barCtx) return;
    barEl.classList.remove("is-hidden");
    if (VS.placeAnchored) VS.placeAnchored(barEl, barCtx.rect, "select");
  }

  function checkField() {
    const a = document.activeElement;
    if (!a || !fineOrKeyboard()) return false;
    const isInput = a.tagName === "INPUT" || a.tagName === "TEXTAREA";
    const isEditable = a.isContentEditable && a !== document.body;
    if (!isInput && !isEditable) return false;
    if (suppressed(a)) { lastDismissed = null; closeIfSelect(); return true; }
    let raw = "", anchorKey = "";
    if (isInput) {
      if (typeof a.selectionStart !== "number" || a.selectionStart == null || a.selectionEnd == null || a.selectionStart >= a.selectionEnd) return false;
      raw = String(a.value || "").slice(a.selectionStart, a.selectionEnd);
      anchorKey = nodeIdOf(a) + "@" + a.selectionStart + "-" + a.selectionEnd;
    } else {
      const sel = document.getSelection && document.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount) return false;
      raw = String(sel.toString() || "");
      anchorKey = rangeAnchorKey(sel.getRangeAt(0));
    }
    const verdict = evaluate(raw);
    if (verdict.tier === "none") { lastDismissed = null; closeIfSelect(); return true; }
    const r = a.getBoundingClientRect ? a.getBoundingClientRect() : null;
    if (!r) return true;
    const sig = makeSig(raw, "field", r, anchorKey, a);
    if (tapOutside(sig)) return true;
    if (dismissedHold(sig)) return true;
    // A tap-origin card is word-pop's to close — never steal-close it here.
    if (barState !== "card" && document.querySelector && document.querySelector(".word-pop")) return true;
    const popPresent = !!((document.querySelector && document.querySelector(".word-pop")) || barState !== "closed");
    if (!shouldOpen(sig, popPresent)) { if (barState === "bar") showBarAgain(); return true; }
    lastOpenSig = sig;
    presentBar(Object.assign({
      phrase: verdict.phrase, rawText: verdict.rawText, anchorEl: a, fieldEl: a,
      rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height },
      tier: "field",
    }, sentenceCtx(a)), sig);
    return true;
  }

  function check() {
    if (pressingPop()) return;
    // Keyboard focus inside the pop (Tab reached its buttons): a collapsing
    // selection must not yank the card away from under the keyboard user.
    // Esc, an outside press and focus leaving the card still close it.
    const openPop = document.querySelector && document.querySelector(".word-pop-select");
    const openPopCard = document.querySelector && document.querySelector(".word-pop");
    const activeEl = document.activeElement;
    if (activeEl && ((barEl && barState !== "closed" && barEl.contains(activeEl)) || (openPop && openPop.contains(activeEl)))) return;
    // Fields first: an <input> selection is not a window Selection at all.
    if (checkField()) return;
    const sel = document.getSelection ? document.getSelection() : null;
    const selAnywhere = sel && !sel.isCollapsed && sel.rangeCount > 0;
    if (!selAnywhere) { lastDismissed = null; closeIfSelect(); return; }
    const range = sel.getRangeAt(0);
    const raw = String(sel.toString() || range.toString() || "");
    if (!raw.trim()) { lastDismissed = null; closeIfSelect(); return; }
    const anchorEl = elOf(range.commonAncestorContainer);
    /* Suppression is ancestral: a selection whose start OR end sits in a
       suppressed zone is suppressed even if the common ancestor is not. */
    const ancNodes = [range.startContainer, range.endContainer, range.commonAncestorContainer];
    if (!anchorEl || ancNodes.some((n) => { const e2 = elOf(n); return !e2 || suppressed(e2); })) {
      lastDismissed = null; closeIfSelect(); return;
    }
    const fieldEl = closestOf(anchorEl, "input, textarea, [contenteditable]");
    const verdict = evaluate(raw, { multiBlock: multiBlock(range) });
    if (verdict.tier === "none") { lastDismissed = null; closeIfSelect(); return; }
    const inField = !!(fieldEl && (fieldEl.tagName === "INPUT" || fieldEl.tagName === "TEXTAREA" || fieldEl.isContentEditable));
    if (inField && !fineOrKeyboard()) { closeIfSelect(); return; }
    const rect = inField && fieldEl.getBoundingClientRect
      ? (() => { const r = fieldEl.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; })()
      : unionRect(range);
    if (!rect) { closeIfSelect(); return; }
    const sigAnchor = inField && fieldEl && !fieldEl.isContentEditable
      ? nodeIdOf(fieldEl) + "@" + (fieldEl.selectionStart || 0) + "-" + (fieldEl.selectionEnd || 0)
      : rangeAnchorKey(range);
    const sig = makeSig(raw, inField ? "field" : verdict.tier, rect, sigAnchor, fieldEl || anchorEl);
    if (tapOutside(sig)) return;
    if (dismissedHold(sig)) return;
    /* A tap-origin card is word-pop's to close — the bar waits for it
       rather than steal-closing it (only our own select card, tracked by
       barState==="card", may be replaced by a new selection). */
    if (openPopCard && barState !== "card") return;
    if (!shouldOpen(sig, !!openPopCard || barState !== "closed")) { if (barState === "bar") showBarAgain(); return; }
    if (openPopCard && barState === "card" && VS.closeWordPop) VS.closeWordPop(false);
    lastOpenSig = sig;
    presentBar(Object.assign({
      phrase: verdict.phrase, rawText: verdict.rawText,
      anchorEl: fieldEl || anchorEl, fieldEl: fieldEl || null, rect,
      tier: inField ? "field" : verdict.tier,
    }, sentenceCtx(anchorEl)), sig);
  }

  function schedule() {
    if (timer) clearTimeout(timer);
    /* iOS fires selectionchange sparsely/late and the rect settles after
       the lift, so coarse pointers get a longer debounce (375ms). */
    const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
    timer = setTimeout(() => { timer = null; if (!dragging) check(); }, coarse ? 375 : 250);
  }

  document.addEventListener("selectionchange", () => {
    if (dragging) gestureDirty = true;
    /* Hide-during-handles: the moment a selectionchange reports a sig
       different from the bar's, hide the bar (sig preserved — hide is not
       close); the settle check re-shows or updates it. */
    if (barState === "bar" && barSig && document.getSelection) {
      try {
        const sel = document.getSelection();
        if (sel && !sel.isCollapsed && sel.rangeCount) {
          const range = sel.getRangeAt(0);
          const rawNow = String(sel.toString() || "");
          if (rawNow.trim()) {
            const sigNow = makeSig(rawNow, barCtx ? barCtx.tier : "", unionRect(range), rangeAnchorKey(range), barCtx ? barCtx.anchorEl : null);
            if (!sameSelection(sigNow, barSig)) hideBarEl();
          }
        }
      } catch (err) { /* stub ranges in tests: settle check decides */ }
    }
    schedule();
  });
  document.addEventListener("pointerdown", (e) => {
    dragging = true;
    gestureDirty = false;
    lastModality = e.pointerType || "mouse";
    /* Outside press: hide the bar for this gesture. The settle check
       decides — a tap with no selection change dismisses+holds, a drag
       re-evaluates. Held tokens are NEVER aged out on pointerdown; only
       an observed selection change/collapse in check() clears them. */
    const tgt = e.target;
    if (barState === "bar" && tgt && tgt.closest && !isPopUI(tgt)) {
      dragHiding = true;
      hideBarEl();
    }
  }, true);
  function onPointerSettle(e) {
    dragging = false;
    lastModality = e.pointerType || lastModality;
    /* Ends inside pop UI (bar or card buttons) never schedule: the
       selection cannot have changed there, and re-checking rebuilt the
       popup under the learner (the Listen-reload bug). */
    if (e.target && isPopUI(e.target)) {
      /* An inside-pop pointerup ends the transition window: clear a
         still-pending swallow flag so a later genuine dismiss is not eaten. */
      if (VS._swallowNextDismiss) VS._swallowNextDismiss = false;
      return;
    }
    schedule();
  }
  document.addEventListener("pointerup", onPointerSettle, true);
  document.addEventListener("pointercancel", onPointerSettle, true);
  document.addEventListener("keydown", (e) => {
    lastModality = "keyboard";
    /* Topmost-only Esc (capture, before inner handlers): card before bar,
       never both, never the dialog underneath. */
    if (e.key !== "Escape") return;
    const card = document.querySelector && document.querySelector(".word-pop");
    if (card) {
      e.preventDefault(); e.stopPropagation();
      if (VS.closeWordPop) VS.closeWordPop(true, "explicit");
      if (barState === "card") barState = "closed";
      return;
    }
    if (barState === "bar") {
      e.preventDefault(); e.stopPropagation();
      dismissBar("explicit");
    }
  }, true);
  /* Typing, leaving or composing inside a field ends its field-tier pop:
     the text it pointed at is changing under it. */
  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) closeIfSelect();
  }, true);
  document.addEventListener("compositionstart", () => closeIfSelect(), true);
  if (typeof window !== "undefined" && window.addEventListener) {
    window.addEventListener("hashchange", () => {
      lastDismissed = null; lastOpenSig = null; barState = "closed"; hideBarEl();
    });
  }
  document.addEventListener("scroll", (e) => {
    if (e.target && isPopUI(e.target)) return;
    if (barState === "bar") dismissBar("implicit");
    else lastOpenSig = null;
  }, true);
  document.addEventListener("focusout", (e) => {
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) {
      // Tabbing from the field into the pop's own buttons is not leaving it.
      const popEl = document.querySelector && document.querySelector(".word-pop-select");
      if (popEl && e.relatedTarget && popEl.contains(e.relatedTarget)) return;
      closeIfSelect();
    }
  }, true);
})();
