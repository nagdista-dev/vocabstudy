#!/usr/bin/env node
/* tools/tests/test_tapwords.js — tapWords eligibility, selection tiers,
   the lookup page (#/lookup, views/word-pop.js) and its navigation shims,
   the selection bar (views/selection-pop.js).
   Public seams only: VS.ui.tapWords, VS.selectionPop.evaluate,
   VS.views.lookup (start/render/mount/actions), VS.openWordPop/VS.closeWordPop.
   MOCK Arabic below is a fake gloss string for tests only (tools/ is not
   shipped; no real Arabic meaning is asserted anywhere).

       node tools/tests/test_tapwords.js   (tools/check.py runs it too)
------------------------------------------------------------------ */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..", "..");
const noop = () => {};
const MOCK_ARABIC = "MOCK-ARABIC-GLOSS";
const MOCK_KNOWN_ARABIC = "MOCK-KNOWN-GLOSS";
const MOCK_PHRASE_ARABIC = "MOCK-PHRASE-GLOSS";

function makeClassList(el) {
  const set = new Set(el._classes || []);
  return {
    add: (...cs) => cs.forEach((c) => set.add(c)),
    remove: (...cs) => cs.forEach((c) => set.delete(c)),
    toggle: (c, on) => { if (on === undefined ? !set.has(c) : on) set.add(c); else set.delete(c); },
    contains: (c) => set.has(c),
    _set: set,
  };
}
let created = [];
function stubEl(tag) {
  const el = {
    nodeType: 1, tagName: String(tag || "div").toUpperCase(), style: {}, dataset: {}, _attrs: {},
    _html: "", textContent: "", className: "", tabIndex: 0, hidden: false,
    offsetWidth: 320, offsetHeight: 160, isConnected: true, removed: false,
    _handlers: {}, _query: {}, value: "", ownerDocument: null,
    setAttribute(k, v) { this._attrs[k] = String(v); },
    getAttribute(k) { return k in this._attrs ? this._attrs[k] : null; },
    removeAttribute(k) { delete this._attrs[k]; },
    addEventListener(t, fn) { (this._handlers[t] = this._handlers[t] || []).push(fn); },
    removeEventListener() {},
    appendChild(c) { this.children = this.children || []; this.children.push(c); return c; },
    append(...cs) { cs.forEach((c) => this.appendChild(c)); },
    remove() { this.removed = true; this.isConnected = false; },
    focus() { this._focused = true; },
    closest(sel) {
      if (sel && sel.includes("data-no-lookup")) return this._noLookupEl || null;
      if (sel && sel.includes("data-sentence")) return this._sentenceEl || null;
      if (sel && sel.includes("dialog")) return null;
      if (sel && (this.className || "").split(" ").some((c) => c && sel.includes("." + c))) return this;
      return null;
    },
    contains(n) { return n === this; },
    querySelector(sel) {
      if (!this._query[sel]) {
        const child = stubEl("div");
        child.dataset = {};
        if (sel.includes("keep")) child.dataset.pop = "keep";
        this._query[sel] = child;
      }
      return this._query[sel];
    },
    querySelectorAll() { return []; },
    getBoundingClientRect() { return { left: 100, top: 100, right: 150, bottom: 122, width: 50, height: 22 }; },
    set innerHTML(v) { this._html = String(v); },
    get innerHTML() { return this._html; },
  };
  el.classList = makeClassList(el);
  created.push(el);
  return el;
}
function tapEl(word, opts) {
  const el = stubEl("button");
  el.dataset.word = word;
  el.textContent = word;
  el._sentenceEl = { dataset: { sentence: "A cat sat down.", source: "Test source", kind: "example" } };
  if (opts && opts.noLookup) el._noLookupEl = { dataset: {} };
  return el;
}

const docHandlers = {};
const doc = {
  addEventListener: (type, fn) => { (docHandlers[type] = docHandlers[type] || []).push(fn); },
  removeEventListener: noop,
  createElement: (t) => stubEl(t),
  querySelector: (sel) => {
    if (sel === ".word-pop.word-pop-select") return [...created].reverse().find((e) => { const cs = (e.className || "").split(" "); return cs.includes("word-pop") && cs.includes("word-pop-select") && !e.removed; }) || null;
    if (sel === ".word-pop") return [...created].reverse().find((e) => e.className && e.className.split(" ").includes("word-pop") && !e.removed) || null;
    if (sel && sel.includes("word-pop-select")) return [...created].reverse().find((e) => e.className && e.className.split(" ").includes("word-pop-select") && !e.removed) || null;
    if (sel && sel.includes("data-pressing")) return [...created].reverse().find((e) => e._attrs && e._attrs["data-pressing"] === "true" && !e.removed) || null;
    return null;
  },
  querySelectorAll: () => [], getElementById: () => null,
  head: stubEl("head"), body: stubEl("body"),
  documentElement: stubEl("html"), activeElement: { tagName: "BODY" },
};
doc.body.classList = makeClassList(doc.body);
doc.documentElement.style = { setProperty: noop };
const origDocQuery = doc.querySelector;

/* location.hash assignments are counted: the lookup shims navigate by
   setting the hash, and several checks assert "no navigation happened". */
let hashValue = "";
const hashSets = [];
const locationObj = {};
Object.defineProperty(locationObj, "hash", {
  get: () => hashValue,
  set: (v) => { hashValue = String(v); hashSets.push(String(v)); },
});
const resetHash = () => { hashValue = ""; hashSets.length = 0; };
const winHandlers = {};
const fireWin = (type, ev) => { (winHandlers[type] || []).forEach((fn) => fn(ev || {})); };

const ctx = {
  console, setTimeout, clearTimeout, setInterval, clearInterval,
  document: doc,
  navigator: { onLine: true },
  location: locationObj,
  URLSearchParams,
  requestAnimationFrame: () => 0,
  getComputedStyle: () => ({ fontFamily: "sans-serif", fontSize: "16px", fontWeight: "400", fontStyle: "normal", letterSpacing: "0px", userSelect: "auto" }),
};
ctx.window = {
  document: doc,
  addEventListener: (type, fn) => { (winHandlers[type] = winHandlers[type] || []).push(fn); },
  removeEventListener: noop,
  innerWidth: 800, innerHeight: 600,
  matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop }),
  getComputedStyle: ctx.getComputedStyle,
};
ctx.matchMedia = ctx.window.matchMedia;
vm.createContext(ctx);
const load = (rel) => vm.runInContext(fs.readFileSync(path.join(root, rel), "utf8"), ctx, { filename: rel });
load("app/js/core/vs.js");
ctx.VS = ctx.window.VS;
load("app/js/core/icons.js");
load("app/js/views/shared.js");
const VS = ctx.window.VS;

let failed = 0;
const check = (name, cond, detail) => {
  console.log((cond ? "  PASS  " : "  FAIL  ") + name + (detail ? "  -- " + detail : ""));
  if (!cond) failed++;
};
const hasWord = (html, w) => String(html).includes('data-word="' + w + '"');
const tw = (text, opts) => String(VS.ui.tapWords(text, opts));
const flush = async () => { await new Promise((r) => setTimeout(r, 0)); await new Promise((r) => setTimeout(r, 0)); };
const fireDoc = (type, ev) => { (docHandlers[type] || []).forEach((fn) => fn(ev || {})); };

// --- tapWords: B1 singles/short words, skip-list retained in default mode ---
check('tapWords default "B" is a tappable single', hasWord(tw("B"), "B") && tw("B").includes("is-single"), tw("B"));
check('tapWords default "x" is a tappable single', hasWord(tw("x"), "x") && tw("x").includes("is-single"), tw("x"));
check('tapWords default "up" is tappable (2-char non-common)', hasWord(tw("up"), "up"), tw("up"));
check('tapWords default "cat" tappable', hasWord(tw("cat"), "cat"));
check('tapWords default "the" stays plain (skip list)', !hasWord(tw("the word"), "the") && hasWord(tw("the word"), "word"), tw("the word"));
check('tapWords default "A" tappable single (B1 repro)', hasWord(tw("A cat"), "A") && tw("A cat").includes("is-single"), tw("A cat"));
check('tapWords default "I" tappable single (B1 repro)', hasWord(tw("I go"), "I"));
check('tapWords default "a" tappable single (B1 repro)', hasWord(tw("a cat"), "a"));
check('tapWords all "A" tappable single+common', hasWord(tw("A cat", { all: true }), "A") && tw("A cat", { all: true }).includes("tap-word-common") && tw("A cat", { all: true }).includes("is-single"));
check('tapWords all "I" tappable single', hasWord(tw("I go", { all: true }), "I") && tw("I go", { all: true }).includes("is-single"));
check('tapWords all "a" tappable single', hasWord(tw("a cat", { all: true }), "a"));
check('tapWords default "look up the word": look/up/word buttons, the plain',
  hasWord(tw("look up the word"), "look") && hasWord(tw("look up the word"), "up") && hasWord(tw("look up the word"), "word") && !hasWord(tw("look up the word"), "the"));
check('tapWords buttons carry no aria-haspopup/aria-expanded (page, not dialog)',
  !tw("cat").includes("aria-haspopup") && !tw("cat").includes("aria-expanded"), tw("cat"));

// --- selectionPop.evaluate tiers ---
const hasNewModules = fs.existsSync(path.join(root, "app/js/views/word-pop.js")) && fs.existsSync(path.join(root, "app/js/views/selection-pop.js"));
if (hasNewModules) { load("app/js/views/word-pop.js"); load("app/js/views/selection-pop.js"); }
check("VS.selectionPop.evaluate exists", !!(VS.selectionPop && typeof VS.selectionPop.evaluate === "function"));
check("VS.openWordPop/VS.closeWordPop shims exist", typeof VS.openWordPop === "function" && typeof VS.closeWordPop === "function");
check("VS.views.lookup registered", !!(VS.views && VS.views.lookup && typeof VS.views.lookup.render === "function" && typeof VS.views.lookup.mount === "function" && VS.views.lookup.actions));
check("shared seams survive (popCopy/keepInWallet/announcePop/popHelpText/placeAnchored/insertAfterBlock)",
  ["popCopy", "keepInWallet", "announcePop", "popHelpText", "placeAnchored", "insertAfterBlock"].every((k) => typeof VS[k] === "function"));

if (VS.selectionPop && VS.selectionPop.evaluate) {
  const ev = VS.selectionPop.evaluate;
  const six = "one two three four five six";
  const thirty = Array.from({ length: 30 }, (_, i) => "word" + i).join(" ");
  check('evaluate "give up" full phrase', ev("give up").tier === "full" && ev("give up").phrase === "give up", JSON.stringify(ev("give up")));
  check('evaluate "B" full single', ev("B").tier === "full" && ev("B").phrase === "B");
  check("evaluate trims punctuation for phrase, keeps rawText", ev("  hello.  ").tier === "full" && ev("  hello.  ").phrase === "hello" && ev("  hello.  ").rawText === "  hello.  ", JSON.stringify(ev("  hello.  ")));
  check("evaluate 6 words compact", ev(six).tier === "compact", JSON.stringify(ev(six)));
  check("evaluate 81 chars compact", ev("a".repeat(81)).tier === "compact");
  check("evaluate 30 words none", ev(thirty).tier === "none");
  check("evaluate 301 chars none", ev("a".repeat(301)).tier === "none");
  check("evaluate punctuation-only none", ev("!!! ???").tier === "none");
  check("evaluate empty none", ev("").tier === "none" && ev("   ").tier === "none");
  check("evaluate no-Latin none", ev("\u0600\u0601").tier === "none");
  check("evaluate multi-block ctx none", ev("give up", { multiBlock: true }).tier === "none");
}

// --- lookup page: mocks at public seams ---
const copies = [], sheets = [], keeps = [], walletDefCalls = [], sayCalls = [], sensesArgs = [], openCardCalls = [], toasts = [], backCalls = [];
  let sensesCalls = 0;
if (typeof VS.openWordPop === "function") {
  VS.words = [];
  VS.autofill = {
    enabled: () => true,
    senses: async (w, c) => { sensesCalls++; sensesArgs.push([w, c]); return [{ definition: "A small animal.", arabic: MOCK_ARABIC, type: "noun" }]; },
  };
  VS.store = {
    wallet: () => [],
    walletAdd: (...a) => { keeps.push(a); return { ok: true, entry: { id: "mock-id", folder: "general" } }; },
    walletSetDefinition: (...a) => { walletDefCalls.push(a); },
  };
  VS.toast = (m) => { toasts.push(m); }; VS.sfx = { play: noop }; VS.app = { bar: noop };
  VS.backOr = (fb) => { backCalls.push(fb); };
  VS.speech = { say: (txt, el) => { sayCalls.push([txt, el]); } };
  VS.openWordCard = (id) => { openCardCalls.push(id); };
  VS.copyText = async (t) => { copies.push(t); return true; };
  VS.copySheet = (t, title) => { sheets.push([t, title]); };

  const lookupView = VS.views.lookup;
  const qs = (o) => new URLSearchParams(o).toString();
  /* Drive the real view lifecycle with a stub root whose meaning box and
     headword are capturable elements (render returns a string; mount
     fills the box). */
  async function openLookup(query) {
    const params = { query };
    if (lookupView.start) lookupView.start(params);
    const htmlOut = String(lookupView.render(params));
    const box = stubEl("div");
    box.className = "word-pop-meaning";
    const h = stubEl("h1");
    const rootEl = stubEl("div");
    rootEl.querySelector = (sel) => sel.includes("word-pop-meaning") ? box : sel.includes("word-pop-word") ? h : null;
    if (lookupView.mount) lookupView.mount(rootEl, params);
    await flush();
    return { htmlOut, box, h, rootEl, params };
  }

  (async () => {
    check("lookup title names the word in quotes", lookupView.title({ query: "word=cat" }) === "“cat”");
    check("lookup title falls back to Lookup", lookupView.title({ query: "" }) === "Lookup");

    // Empty state: no word in the address.
    const emptyR = await openLookup("");
    check("empty lookup shows system state + Go to library #/library", emptyR.htmlOut.includes("No word to look up") && emptyR.htmlOut.includes('href="#/library"') && emptyR.htmlOut.includes("Go to library"), emptyR.htmlOut);

    // Main success: Arabic primary on open, English below it.
    let r = await openLookup(qs({ word: "cat", raw: "cat", sentence: "A cat sat down.", source: "Test source", kind: "example", via: "tap" }));
    check("lookup render has h1 headword + Back row", r.htmlOut.includes('<h1 class="word-pop-word"') && r.htmlOut.includes(">cat</h1>") && r.htmlOut.includes('data-action="lookup-close"') && r.htmlOut.includes("> Back</button>"), r.htmlOut);
    check("lookup render has Listen + Copy + Keep footer", r.htmlOut.includes('data-action="speak"') && r.htmlOut.includes('data-action="lookup-copy"') && r.htmlOut.includes("word-pop-keep") && r.htmlOut.includes("Keep in wallet"), r.htmlOut);
    check("lookup mount focuses the headword once", r.h._focused === true);
    const sensesAfterFirst = sensesCalls;
    lookupView.mount(r.rootEl, r.params);
    await flush();
    check("lookup re-mount does not refetch (entered flag)", sensesCalls === sensesAfterFirst);
    // Founder override (2026-12-10): opening the lookup IS the lookup request.
    const meaningHtml = r.box._html;
    check("lookup Arabic PRESENT immediately on open (mock)", meaningHtml.includes(MOCK_ARABIC) && meaningHtml.includes('lang="ar"'), meaningHtml);
    check("lookup Arabic is primary, English def below it", meaningHtml.indexOf(MOCK_ARABIC) >= 0 && meaningHtml.indexOf(MOCK_ARABIC) < meaningHtml.indexOf("A small animal."), meaningHtml);
    check("lookup Translation label (Arabic POS span) precedes Arabic gloss", meaningHtml.includes(">Translation</span>") && meaningHtml.includes('dir="rtl">اسم</span>') && meaningHtml.indexOf("Translation</span>") < meaningHtml.indexOf(MOCK_ARABIC), meaningHtml);
    check("lookup Meaning label precedes English def, after Translation", meaningHtml.indexOf(">Meaning<") > meaningHtml.indexOf("Translation</span>") && meaningHtml.indexOf(">Meaning<") < meaningHtml.indexOf("A small animal."), meaningHtml);
    check("lookup renders NO English POS jargon", !/>noun<|>verb<|>adverb<|>interjection<|>also</.test(meaningHtml), meaningHtml);
    check("lookup sections carry word-pop-sec classes", meaningHtml.includes("word-pop-sec word-pop-sec-translation") && meaningHtml.includes("word-pop-sec word-pop-sec-meaning"), meaningHtml);
    check("lookup gloss has no old In Arabic label (plain EN labels only)", !meaningHtml.includes("In Arabic"), meaningHtml);
    check("lookup Translation zone is RTL, Meaning zone is LTR", meaningHtml.includes('word-pop-sec-translation" dir="rtl"') && meaningHtml.includes('word-pop-sec-meaning" dir="ltr"'), meaningHtml);
    check("lookup has no Translate reveal button", !meaningHtml.includes("Translate to Arabic"), meaningHtml);
    check("lookup G1: senses context threaded from the page params", sensesArgs.length && sensesArgs[0][0] === "cat" && sensesArgs[0][1] === "A cat sat down.", JSON.stringify(sensesArgs[0]));

    // Copy through the page action: saved raw text via VS.copyText.
    const statusEl = stubEl("span");
    const copyHost = stubEl("article");
    copyHost.querySelector = () => statusEl;
    const copyBtn = { closest: () => copyHost, dataset: {}, setAttribute: noop, focus: noop, classList: { add: noop, remove: noop }, innerHTML: "" };
    await lookupView.actions["lookup-copy"](copyBtn);
    check("lookup Copy copies saved raw text via VS.copyText", copies.includes("cat"), JSON.stringify(copies));
    check("lookup Copy success says Copied in live status", /Copied/.test(statusEl.textContent), statusEl.textContent);

    // Copy failure falls to the manual sheet, and says so in the status.
    const realCopy = VS.copyText;
    VS.copyText = async () => false;
    await lookupView.actions["lookup-copy"](copyBtn);
    check("lookup Copy failure opens copy sheet with saved text", sheets.some(([txt]) => txt === "cat"), JSON.stringify(sheets));
    check("lookup Copy failure status says Copy failed", /Copy failed/.test(statusEl.textContent));
    VS.copyText = realCopy;

    // Fallback: a sense with no Arabic gloss -> English def is primary, no Arabic line.
    const realSenses = VS.autofill.senses;
    VS.autofill.senses = async () => [{ definition: "A small animal.", type: "noun" }];
    r = await openLookup("word=cat");
    const fbHtml = r.box._html;
    check("lookup no-Arabic fallback shows English def primary", fbHtml.includes("A small animal.") && fbHtml.includes('<p class="word-pop-def">'), fbHtml);
    check("lookup no-Arabic fallback has NO Arabic line", !fbHtml.includes(MOCK_ARABIC) && !fbHtml.includes('class="word-pop-arabic"'), fbHtml);
    check("lookup no-gloss case has Meaning section only (no Translation)", fbHtml.includes(">Meaning<") && fbHtml.includes("word-pop-sec word-pop-sec-meaning") && !fbHtml.includes("Translation") && !fbHtml.includes("word-pop-sec-translation"), fbHtml);
    check("lookup C5 quiet line + AR help, no gloss element", fbHtml.includes("No Arabic meaning yet.") && fbHtml.includes('class="word-pop-help"') && !fbHtml.includes('class="word-pop-arabic"'), fbHtml);
    VS.autofill.senses = realSenses;

    // R1: POS-matched gloss — verb-phrase selection, whole phrase + its type.
    VS.autofill.senses = async () => [{ definition: "To stop trying.", arabic: MOCK_PHRASE_ARABIC, type: "phrasal verb" }];
    r = await openLookup(qs({ word: "give up", raw: "give up", via: "select" }));
    check("lookup verb phrase gloss + Arabic POS label", r.box._html.includes(MOCK_PHRASE_ARABIC) && r.box._html.includes('dir="rtl">فعل عباري</span>') && !r.box._html.includes("phrasal verb"), r.box._html);
    VS.autofill.senses = realSenses;

    // R1: a gloss-supplying sense with no type -> plain "Translation".
    VS.autofill.senses = async () => [{ definition: "A small animal.", arabic: MOCK_ARABIC }];
    r = await openLookup("word=cat");
    check("lookup no-type sense gets plain Translation label", r.box._html.includes('dir="ltr">Translation</span></p>') && r.box._html.includes(MOCK_ARABIC), r.box._html);
    VS.autofill.senses = realSenses;

    // R2: page Keep stores the English word (+ met sentence) only; footer swaps in place.
    r = await openLookup(qs({ word: "cat", raw: "cat", sentence: "A cat sat down.", source: "Test source", kind: "example", via: "tap" }));
    const footEl = stubEl("div");
    const openLink = stubEl("a");
    footEl.querySelector = () => openLink;
    doc.querySelector = (sel) => sel === ".word-pop-foot" ? footEl : origDocQuery(sel);
    const defCallsBefore = walletDefCalls.length, keepsBefore = keeps.length;
    await lookupView.actions["lookup-keep"]({});
    doc.querySelector = origDocQuery;
    const keepArgs = keeps[keeps.length - 1] || [];
    check("lookup Keep passes English word + met sentence, empty arabic", keeps.length > keepsBefore && keepArgs[0] === "cat" && keepArgs[1] === "A cat sat down." && keepArgs[2] === "Test source" && keepArgs[3] === "example" && keepArgs[4] === "", JSON.stringify(keepArgs));
    check("lookup Keep does NOT call walletSetDefinition", walletDefCalls.length === defCallsBefore, JSON.stringify(walletDefCalls));
    check("lookup Keep swaps footer to kept state + wallet link", footEl._html.includes("Kept in your wallet") && footEl._html.includes('#/wallet?folder=general'), footEl._html);
    check("lookup Keep focuses the Open link", openLink._focused === true);

    // Priority + honesty: a known word's gloss wins, labelled with ITS type.
    VS.words = [{ word: "cat", arabic: MOCK_KNOWN_ARABIC, type: "Adjective", id: "known-cat-id" }];
    r = await openLookup("word=cat");
    check("lookup known footer links to the word page", r.htmlOut.includes("Already one of your words") && r.htmlOut.includes('href="#/word?id=known-cat-id"') && r.htmlOut.includes("Open “cat” in your library"), r.htmlOut);
    check("lookup open prefers known word gloss over fetched sense (mock)", r.box._html.includes(MOCK_KNOWN_ARABIC) && !r.box._html.includes(MOCK_ARABIC), r.box._html);
    check("lookup known gloss labelled with known word POS (Arabic)", r.box._html.includes('dir="rtl">صفة</span>') && !r.box._html.includes('dir="rtl">اسم</span>'), r.box._html);

    // Known Keep: toast, then back (the old pop closed back to the text).
    const realAdd = VS.store.walletAdd;
    VS.store.walletAdd = (...a) => { keeps.push(a); return { ok: false, inLibrary: true }; };
    VS.app = { bar: noop, current: () => "lookup" };
    toasts.length = 0; backCalls.length = 0;
    await lookupView.actions["lookup-keep"]({});
    check("lookup known Keep toasts + goes back", toasts.some((t) => t.includes("already one of your words")) && backCalls.includes("#/"), JSON.stringify(toasts) + " / " + JSON.stringify(backCalls));
    VS.store.walletAdd = realAdd;
    VS.app = { bar: noop };
    VS.words = [];
    await new Promise((r2) => setTimeout(r2, 200));

    // Offline: existing message kept, no Arabic line; Retry refills when back.
    ctx.navigator.onLine = false;
    r = await openLookup("word=cat");
    check("lookup offline C2 exact + help line, no Translation", r.box._html.includes("No internet now. The meaning will show when you are online.") && r.box._html.includes('class="word-pop-help"') && r.box._html.includes(">Meaning<") && !r.box._html.includes("Translation"), r.box._html);
    check("lookup offline still offers Retry, Listen and Keep", r.box._html.includes('data-action="lookup-retry"') && r.htmlOut.includes('data-action="speak"') && r.htmlOut.includes("word-pop-keep"), r.box._html);
    ctx.navigator.onLine = true;
    doc.querySelector = (sel) => sel === ".word-pop-meaning" ? r.box : origDocQuery(sel);
    await lookupView.actions["lookup-retry"]();
    doc.querySelector = origDocQuery;
    await flush();
    check("lookup Retry refills the meaning box", r.box._html.includes(MOCK_ARABIC) && r.box._html.includes("A small animal."), r.box._html);

    // Not-found dead-end: simple message + Retry, Listen/Keep still usable.
    const emptySenses = VS.autofill.senses;
    VS.autofill.senses = async () => [];
    r = await openLookup("word=cat");
    check("lookup not-found C3 exact + help + Retry in Meaning", r.box._html.includes("know this word. Check the spelling and try again.") && r.box._html.includes('class="word-pop-help"') && r.box._html.includes('data-action="lookup-retry"') && r.box._html.includes(">Meaning<"), r.box._html);
    check("lookup not-found still offers Listen and Keep", r.htmlOut.includes('data-action="speak"') && r.htmlOut.includes("word-pop-keep"));
    VS.autofill.senses = emptySenses;
    await new Promise((r2) => setTimeout(r2, 200));

    // C4: phrase no-answer variant + help, announcer silent on failure.
    const announcerEl = created.find((e) => e.className === "sr-only");
    const announceBefore = announcerEl ? announcerEl.textContent : null;
    VS.autofill.senses = async () => [];
    r = await openLookup(qs({ word: "give up", raw: "give up", via: "select" }));
    check("C4 phrase exact + AR help, announcer silent", r.box._html.includes("know this phrase. Tap one word to see its meaning.") && r.box._html.includes('class="word-pop-help"') && r.box._html.includes("لا أعرف هذه العبارة") && (announcerEl ? announcerEl.textContent === announceBefore : true), r.box._html);
    VS.autofill.senses = realSenses;
    await new Promise((r2) => setTimeout(r2, 200));

    // Simplified page: main sense only — alt senses/examples never render.
    VS.autofill.senses = async () => [
      { type: "Interjection", definition: "A short sound that shows feeling.", arabic: MOCK_PHRASE_ARABIC, example: "Example should hide." },
      { type: "Adverb", definition: "In a sudden way.", arabic: "بشكل مفاجئ" },
      { type: "Noun", definition: "A short cry.", arabic: "صرخة" },
    ];
    r = await openLookup(qs({ word: "wow", raw: "wow", via: "select", sentence: "Wow, look at that." }));
    check("lookup interjection gloss labelled in Arabic", r.box._html.includes('dir="rtl">أداة تعجب</span>') && r.box._html.includes(MOCK_PHRASE_ARABIC), r.box._html);
    check("simplified page: alt senses absent, no English POS anywhere", !r.box._html.includes("In a sudden way.") && !r.box._html.includes("بشكل مفاجئ") && !r.box._html.includes("A short cry.") && !r.box._html.includes("Example should hide") && !/>noun<|>verb<|>adverb<|>interjection<|>also</i.test(r.box._html), r.box._html);
    check("simplified page: exactly one gloss element (main)", (r.box._html.match(/class="word-pop-arabic"/g) || []).length === 1, r.box._html);
    VS.autofill.senses = realSenses;
    await new Promise((r2) => setTimeout(r2, 200));

    // Unknown external type passthrough ("Xyzzy") never reaches HTML.
    VS.autofill.senses = async () => [
      { type: "Xyzzy", definition: "A small animal.", arabic: MOCK_ARABIC },
      { definition: "Another sense entirely." },
    ];
    r = await openLookup(qs({ word: "cat", raw: "cat", via: "select" }));
    check("lookup unknown external type omitted from Translation label", r.box._html.includes('dir="ltr">Translation</span></p>') && r.box._html.includes(MOCK_ARABIC) && !r.box._html.includes("Xyzzy"), r.box._html);
    check("simplified page: unknown/also alt absent, never أخرى/also rendered", !r.box._html.includes("أخرى") && !/>also</.test(r.box._html) && !r.box._html.includes("Another sense entirely."), r.box._html);
    VS.autofill.senses = realSenses;
    await new Promise((r2) => setTimeout(r2, 200));

    // M1: every approved POS value renders its exact Arabic term.
    const POS_TABLE = [["noun", "اسم"], ["verb", "فعل"], ["adjective", "صفة"], ["adverb", "ظرف"],
      ["pronoun", "ضمير"], ["preposition", "حرف جر"], ["conjunction", "أداة ربط"], ["interjection", "أداة تعجب"],
      ["exclamation", "أداة تعجب"], ["article", "أداة تعريف"], ["determiner", "أداة"], ["abbreviation", "اختصار"],
      ["idiom", "تعبير اصطلاحي"], ["phrase", "عبارة"], ["phrasal verb", "فعل عباري"]];
    for (const [type, ar] of POS_TABLE) {
      VS.autofill.senses = async () => [{ type, definition: "A small animal.", arabic: MOCK_ARABIC }];
      r = await openLookup(qs({ word: "cat", raw: "cat", via: "select" }));
      check("POS value " + type + " -> " + ar, r.box._html.includes('dir="rtl">' + ar + "</span>"), type);
    }
    VS.autofill.senses = realSenses;
    await new Promise((r2) => setTimeout(r2, 200));

    // Auto-fill-off state: plain words, Listen/Keep still usable.
    const realEnabled = VS.autofill.enabled;
    VS.autofill.enabled = () => false;
    r = await openLookup("word=cat");
    check("lookup autofill-off C1 exact + help + Listen/Keep usable", r.box._html.includes("Meanings are off. Turn on Auto-fill in Settings, then tap the word again.") && r.box._html.includes('class="word-pop-help"') && r.htmlOut.includes('data-action="speak"') && r.htmlOut.includes("word-pop-keep"), r.box._html);
    VS.autofill.enabled = realEnabled;
    await new Promise((r2) => setTimeout(r2, 200));

    // Escape on the lookup page goes back.
    backCalls.length = 0;
    lookupView.keys({ key: "Escape" });
    check("lookup Escape goes back", backCalls.includes("#/"), JSON.stringify(backCalls));

    // ── Navigation shims ─────────────────────────────────────────────
    resetHash();
    let ok = VS.openWordPop({ mode: "tap", phrase: "cat", rawText: "cat", spotEl: tapEl("cat"), sentence: "A cat sat down.", source: "Test source", kind: "example" });
    check("openWordPop shim navigates to #/lookup with params", ok === true && hashValue.startsWith("#/lookup?") && hashValue.includes("word=cat") && hashValue.includes("raw=cat") && hashValue.includes("via=tap") && hashValue.includes("source=Test+source") && hashValue.includes("kind=example"), hashValue);
    check("openWordPop shim threads the met sentence", new URLSearchParams(hashValue.slice(hashValue.indexOf("?") + 1)).get("sentence") === "A cat sat down.", hashValue);
    const setsBefore = hashSets.length;
    ok = VS.openWordPop({ mode: "tap", phrase: "cat", spotEl: tapEl("cat", { noLookup: true }) });
    check("openWordPop shim refuses a [data-no-lookup] anchor", ok === false && hashSets.length === setsBefore, hashValue);
    ok = VS.openWordPop({ mode: "tap", phrase: "", rawText: "" });
    check("openWordPop shim refuses an empty word", ok === false && hashSets.length === setsBefore);
    ok = VS.openWordPop({ mode: "select", phrase: "give up", rawText: "give up" });
    check("openWordPop shim select mode carries via=select + phrase", ok === true && hashValue.includes("via=select") && new URLSearchParams(hashValue.slice(hashValue.indexOf("?") + 1)).get("word") === "give up", hashValue);
    ok = VS.openWordPop({ mode: "tap", phrase: "cat", sentence: "a".repeat(2000) });
    check("openWordPop shim caps sentence at 1500 chars", ok === true && new URLSearchParams(hashValue.slice(hashValue.indexOf("?") + 1)).get("sentence").length === 1500, hashValue.length);
    VS.app = { bar: noop, current: () => "lookup" };
    backCalls.length = 0;
    VS.closeWordPop();
    check("closeWordPop shim goes back on the lookup page", backCalls.includes("#/"), JSON.stringify(backCalls));
    VS.app = { bar: noop, current: () => "library" };
    backCalls.length = 0;
    VS.closeWordPop(true);
    check("closeWordPop shim is a no-op off the lookup page", backCalls.length === 0);
    VS.app = { bar: noop };
    resetHash();

    // Two-step selection flow (founder): selection -> singleton BAR ->
    // Translate tap -> navigation to #/lookup (no fetch at the bar).
    {
      let fakeText = "give up";
      const fakeRect = { left: 100, top: 100, right: 260, bottom: 122, width: 160, height: 22 };
      const anchorEl = stubEl("p");
      anchorEl._sentenceEl = { dataset: { sentence: "We give up too early.", source: "Harness", kind: "example" } };
      const fakeRange = {
        commonAncestorContainer: anchorEl, startContainer: anchorEl, endContainer: anchorEl,
        startOffset: 0, endOffset: 7,
        toString: () => fakeText,
        getClientRects: () => [fakeRect], getBoundingClientRect: () => fakeRect,
      };
      doc.getSelection = () => ({ isCollapsed: false, rangeCount: 1, toString: () => fakeText, getRangeAt: () => fakeRange });
      const ev = (target, extra) => Object.assign({ target, pointerType: "mouse", preventDefault: noop, stopPropagation: noop }, extra || {});
      const countBars = () => created.filter((e) => e.className && e.className.split(" ").includes("sel-bar")).length;
      const barBtn = (bar, sel) => bar.querySelector(sel);
      const clickBar = async (bar, sel, datasetBar) => {
        const btn = barBtn(bar, sel);
        btn.dataset.bar = datasetBar;
        const handlers = bar._handlers.click || [];
        for (const h of handlers) await h({ target: { closest: () => btn }, preventDefault: noop, stopPropagation: noop });
        await flush();
        return btn;
      };
      const senses0 = sensesCalls;
      resetHash();
      fireDoc("selectionchange", {});
      await new Promise((r2) => setTimeout(r2, 350));
      const bar = [...created].reverse().find((e) => e.className && e.className.split(" ").includes("sel-bar"));
      check("selection opens singleton BAR, no navigation, no fetch yet", !!bar && countBars() === 1 && hashSets.length === 0 && sensesCalls === senses0, `bars=${countBars()} hashes=${hashSets.length} senses=${sensesCalls}`);
      const transBtn = barBtn(bar, "[data-bar='translate']");
      check("bar Translate is text button with exact aria", bar._html.includes(">Translate</button>") && transBtn._attrs["aria-label"] === "Translate “give up”", JSON.stringify(transBtn._attrs));
      check("bar status span is visual-only (no live region)", barBtn(bar, ".sr-only")._attrs.role === undefined && barBtn(bar, ".sr-only")._attrs["aria-live"] === undefined);
      check("bar Keep slot initial label exact", barBtn(bar, "[data-bar='keep']")._attrs["aria-label"] === "Keep “give up” in wallet", JSON.stringify(barBtn(bar, "[data-bar='keep']")._attrs));
      const insideTarget = stubEl("button");
      insideTarget.closest = (sel) => (sel && (sel.includes("sel-bar") || sel.includes("word-pop")) ? bar : null);
      fireDoc("pointerup", ev(insideTarget));
      await new Promise((r2) => setTimeout(r2, 350));
      check("pointerup INSIDE bar does not rebuild", countBars() === 1 && hashSets.length === 0);
      await clickBar(bar, "[data-bar='listen']", "listen");
      check("bar Listen speaks phrase, bar stays, no navigation/fetch", sayCalls.length && sayCalls[sayCalls.length - 1][0] === "give up" && countBars() === 1 && hashSets.length === 0 && sensesCalls === senses0, JSON.stringify(sayCalls.map((c) => c[0])));
      await clickBar(bar, "[data-bar='copy']", "copy");
      check("bar Copy copies saved text + announcer, bar stays", copies.includes("give up") && barBtn(bar, ".sr-only").textContent === "Copied", JSON.stringify(copies));
      const keepBtn = await clickBar(bar, "[data-bar='keep']", "keep");
      const keepArgs2 = keeps[keeps.length - 1] || [];
      check("bar Keep wallets English only + flips slot", keepArgs2[0] === "give up" && keepArgs2[4] === "" && keepBtn.dataset.bar === "wallet-open" && keepBtn._attrs["aria-label"] === "Open “give up” in wallet" && hashSets.length === 0, JSON.stringify(keepArgs2));
      fireDoc("pointerup", ev(stubEl("div")));
      await new Promise((r2) => setTimeout(r2, 350));
      check("re-check same selection does not rebuild bar (idempotent)", countBars() === 1 && hashSets.length === 0);
      fakeRect.left += 3; fakeRect.right += 3;
      fireDoc("selectionchange", {});
      await new Promise((r2) => setTimeout(r2, 350));
      check("rect jitter same text/nodes keeps bar (no rebuild)", countBars() === 1 && hashSets.length === 0);
      await clickBar(bar, "[data-bar='translate']", "translate");
      check("Translate dismisses bar + navigates to #/lookup?word=give+up&via=select, no fetch at the bar",
        bar.classList.contains("is-hidden") && hashSets.length === 1 && hashValue.startsWith("#/lookup?") && hashValue.includes("word=give+up") && hashValue.includes("via=select") && sensesCalls === senses0,
        `hashes=${hashSets.length} ${hashValue} senses=${sensesCalls}`);
      await clickBar(bar, "[data-bar='translate']", "translate");
      check("double-tap Translate still one navigation", hashSets.length === 1);
      check("no swallow flag survives the shim (VS._swallowNextDismiss unset)", VS._swallowNextDismiss === undefined);
      fireDoc("pointerup", ev(stubEl("div")));
      await new Promise((r2) => setTimeout(r2, 350));
      check("Translate-dismissed selection held on re-check (bar stays hidden)", hashSets.length === 1 && bar.classList.contains("is-hidden"));
      // Returning to the text is a route change: holds clear (hashchange).
      fireWin("hashchange", {});
      fakeText = "give up now";
      fakeRange.endOffset = 11;
      fireDoc("selectionchange", {});
      await new Promise((r2) => setTimeout(r2, 350));
      const barAgain = [...created].reverse().find((e) => e.className && e.className.split(" ").includes("sel-bar"));
      check("changed selection after route clears re-shows SAME bar element, no fetch", barAgain === bar && !bar.classList.contains("is-hidden") && sensesCalls === senses0);
      // Translate into graded guard: shim refuses, bar stays dismissed.
      anchorEl._noLookupEl = {};
      const setsRel = hashSets.length;
      await clickBar(bar, "[data-bar='translate']", "translate");
      check("Translate into graded guard: no navigation, bar dismissed", hashSets.length === setsRel && bar.classList.contains("is-hidden"), "hashes=" + hashSets.length);
      anchorEl._noLookupEl = null;
      await new Promise((r2) => setTimeout(r2, 200));
      fireWin("hashchange", {});
      fakeText = "give up";
      fakeRange.endOffset = 7;
      fireDoc("selectionchange", {});
      await new Promise((r2) => setTimeout(r2, 350));
      check("bar re-shows for the same selection after route clear", !bar.classList.contains("is-hidden"));
      // Esc dismisses the bar (capture handler, bar-only branch).
      fireDoc("keydown", { key: "Escape", preventDefault: noop, stopPropagation: noop });
      check("Esc dismisses the bar", bar.classList.contains("is-hidden"));
      await new Promise((r2) => setTimeout(r2, 200));

      // Compact tier via bar: Listen/Copy/Close + exact hint, no Translate/Keep.
      const sensesRel = sensesCalls;
      fakeText = "one two three four five six";
      fakeRange.endOffset = 27;
      fireWin("hashchange", {});
      fireDoc("selectionchange", {});
      await new Promise((r2) => setTimeout(r2, 350));
      const hintEl = barBtn(bar, ".sel-bar-hint");
      check("compact bar: hint exact EN+AR, Translate/Keep hidden, no fetch", hintEl._html.includes("Tap one word for its meaning.") && hintEl._html.includes('lang="ar"') && hintEl._html.includes("اضغط كلمة واحدة لمعرفة معناها.") && transBtn.hidden === true && barBtn(bar, "[data-bar='keep']").hidden === true && sensesCalls === sensesRel, hintEl._html);
      check("bar group aria-describedby wires hint", bar._attrs["aria-describedby"] === "selBarHint", JSON.stringify(bar._attrs));
      await clickBar(bar, "[data-bar='listen']", "listen");
      check("compact Listen speaks raw selection", sayCalls[sayCalls.length - 1][0] === "one two three four five six", JSON.stringify(sayCalls.map((c) => c[0])));
      // Outside tap (pointerdown+up, no selection change) dismisses + holds.
      fireDoc("pointerdown", ev(stubEl("div")));
      fireDoc("pointerup", ev(stubEl("div")));
      await new Promise((r2) => setTimeout(r2, 350));
      check("outside tap dismisses bar and holds (second press too)", bar.classList.contains("is-hidden"));
      fireDoc("pointerdown", ev(stubEl("div")));
      fireDoc("pointerup", ev(stubEl("div")));
      await new Promise((r2) => setTimeout(r2, 350));
      check("second outside press stays held (no bare pointerdown expiry)", bar.classList.contains("is-hidden"));
      await new Promise((r2) => setTimeout(r2, 200));
      // Field tier: bar over an input selection — Listen/Copy/Close + field hint.
      const savedActive = doc.activeElement;
      const inputEl = stubEl("input");
      inputEl.value = "hello world";
      inputEl.selectionStart = 0; inputEl.selectionEnd = 5;
      doc.activeElement = inputEl;
      fireWin("hashchange", {});
      fireDoc("selectionchange", {});
      await new Promise((r2) => setTimeout(r2, 350));
      check("field bar: hint exact EN+AR inBox, Translate/Keep hidden, no fetch", barBtn(bar, ".sel-bar-hint")._html.includes("No meaning inside a box.") && barBtn(bar, ".sel-bar-hint")._html.includes("لا يظهر المعنى داخل الخانة") && transBtn.hidden === true && sensesCalls === sensesRel, barBtn(bar, ".sel-bar-hint")._html);
      await clickBar(bar, "[data-bar='listen']", "listen");
      check("field Listen speaks raw field text", sayCalls[sayCalls.length - 1][0] === "hello", JSON.stringify(sayCalls.map((c) => c[0])));
      doc.activeElement = savedActive;
      // Suppression ancestry: start inside a graded zone, common ancestor outside.
      fakeText = "give up";
      fakeRange.endOffset = 7;
      const gradedStart = stubEl("p");
      gradedStart._noLookupEl = {};
      fakeRange.startContainer = gradedStart;
      const hashesBeforeAncestry = hashSets.length;
      fireWin("hashchange", {});
      fireDoc("selectionchange", {});
      await new Promise((r2) => setTimeout(r2, 350));
      check("suppressed start ancestry: bar hidden, no navigation", bar.classList.contains("is-hidden") && hashSets.length === hashesBeforeAncestry);
      fakeRange.startContainer = anchorEl;
      delete doc.getSelection;
    }

    // Tap navigation + selection checks: a tap navigates; stray collapsed
    // checks never navigate or steal; a fresh selection after a route
    // change shows the bar again.
    {
      const ev2 = (target) => ({ target, pointerType: "mouse", preventDefault: noop, stopPropagation: noop });
      doc.getSelection = () => ({ isCollapsed: true, rangeCount: 0, toString: () => "", getRangeAt: () => { throw new Error("collapsed has no range"); } });
      resetHash();
      const sensesRel2 = sensesCalls;
      VS.actions["word-pop"](tapEl("cat"));
      check("tap action navigates to #/lookup?word=cat&via=tap (no fetch yet)", hashSets.length === 1 && hashValue.startsWith("#/lookup?") && hashValue.includes("word=cat") && hashValue.includes("via=tap") && sensesCalls === sensesRel2, hashValue);
      fireDoc("pointerup", ev2(stubEl("div")));
      await new Promise((r2) => setTimeout(r2, 350));
      check("collapsed re-check (pointerup schedule) does not navigate again", hashSets.length === 1);
      fireDoc("selectionchange", {});
      await new Promise((r2) => setTimeout(r2, 350));
      check("stray collapsed selectionchange does not navigate again", hashSets.length === 1);
      const anchor2 = stubEl("p");
      anchor2._sentenceEl = { dataset: { sentence: "We give up too early.", source: "Harness", kind: "example" } };
      const rect2 = { left: 100, top: 100, right: 260, bottom: 122, width: 160, height: 22 };
      const range2 = { commonAncestorContainer: anchor2, startContainer: anchor2, endContainer: anchor2, startOffset: 0, endOffset: 7, toString: () => "give up", getClientRects: () => [rect2], getBoundingClientRect: () => rect2 };
      doc.getSelection = () => ({ isCollapsed: false, rangeCount: 1, toString: () => "give up", getRangeAt: () => range2 });
      fireWin("hashchange", {});
      fireDoc("selectionchange", {});
      await new Promise((r2) => setTimeout(r2, 350));
      const barEl2 = [...created].reverse().find((e) => e.className && e.className.split(" ").includes("sel-bar"));
      check("bar shows for a fresh selection after return (route cleared holds)", !!barEl2 && !barEl2.classList.contains("is-hidden"));
      delete doc.getSelection;
    }

    // data-no-lookup: tap adapter must not navigate inside a graded prompt.
    const setsGraded = hashSets.length;
    if (VS.actions && VS.actions["word-pop"]) VS.actions["word-pop"](tapEl("cat", { noLookup: true }));
    await flush();
    check("tap inside [data-no-lookup] is inert (no navigation)", hashSets.length === setsGraded, "hashes=" + hashSets.length);

    console.log(failed ? `tapwords FAILED: ${failed} check(s)` : "tapwords OK");
    process.exit(failed ? 1 : 0);
  })().catch((e) => { console.log("  FAIL  lookup threw: " + (e && e.stack || e)); process.exit(1); });
} else {
  console.log(failed ? `tapwords FAILED: ${failed} check(s)` : "tapwords OK");
  process.exit(failed ? 1 : 0);
}
