#!/usr/bin/env node
/* tools/test_tapwords.js — tapWords eligibility, selection tiers, word pop.
   Public seams only: VS.ui.tapWords, VS.selectionPop.evaluate,
   VS.openWordPop/VS.closeWordPop (+ the pop's own click delegation).
   MOCK Arabic below is a fake gloss string for tests only (tools/ is not
   shipped; no real Arabic meaning is asserted anywhere).

       node tools/test_tapwords.js   (tools/check.py runs it too)
------------------------------------------------------------------ */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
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

const ctx = {
  console, setTimeout, clearTimeout, setInterval, clearInterval,
  document: doc,
  navigator: { onLine: true },
  requestAnimationFrame: () => 0,
  getComputedStyle: () => ({ fontFamily: "sans-serif", fontSize: "16px", fontWeight: "400", fontStyle: "normal", letterSpacing: "0px", userSelect: "auto" }),
};
ctx.window = {
  document: doc, addEventListener: noop, removeEventListener: noop,
  innerWidth: 800, innerHeight: 600,
  matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop }),
  getComputedStyle: ctx.getComputedStyle,
};
ctx.matchMedia = ctx.window.matchMedia;
vm.createContext(ctx);
const load = (rel) => vm.runInContext(fs.readFileSync(path.join(root, rel), "utf8"), ctx, { filename: rel });
load("assets/js/core/vs.js");
ctx.VS = ctx.window.VS;
load("assets/js/core/icons.js");
load("assets/js/views/shared.js");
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

// --- selectionPop.evaluate tiers ---
const hasNewModules = fs.existsSync(path.join(root, "assets/js/views/word-pop.js")) && fs.existsSync(path.join(root, "assets/js/views/selection-pop.js"));
if (hasNewModules) { load("assets/js/views/word-pop.js"); load("assets/js/views/selection-pop.js"); }
check("VS.selectionPop.evaluate exists", !!(VS.selectionPop && typeof VS.selectionPop.evaluate === "function"));
check("VS.openWordPop/VS.closeWordPop exist", typeof VS.openWordPop === "function" && typeof VS.closeWordPop === "function");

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

// --- wordPop: mocks at public seams ---
const copies = [], sheets = [], keeps = [], walletDefCalls = [], sayCalls = [], sensesArgs = [], openCardCalls = [];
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
  VS.toast = noop; VS.sfx = { play: noop }; VS.app = { bar: noop };
  VS.speech = { say: (txt, el) => { sayCalls.push([txt, el]); } };
  VS.openWordCard = (id) => { openCardCalls.push(id); };
  VS.copyText = async (t) => { copies.push(t); return true; };
  VS.copySheet = (t, title) => { sheets.push([t, title]); };

  const lastPop = () => [...created].reverse().find((e) => e.className && e.className.split(" ").includes("word-pop"));
  const popTextAll = (pop) => [pop._html, pop.querySelector(".word-pop-meaning")._html].join("\n");
  const clickPop = async (pop, btn) => {
    const handlers = pop._handlers.click || [];
    for (const h of handlers) await h({ target: { closest: () => btn }, stopPropagation: noop, preventDefault: noop });
    await flush();
  };

  (async () => {
    // Arabic primary on open, English below it; reopen shows it again.
    let el = tapEl("cat");
    await VS.openWordPop({ mode: "tap", phrase: "cat", spotEl: el, rect: el.getBoundingClientRect(), sentence: "A cat sat down.", source: "Test source", kind: "example" });
    await flush();
    let pop = lastPop();
    check("wordPop tap opens (pop created)", !!pop);
    check("wordPop shows English definition", !!pop && popTextAll(pop).includes("A small animal."), pop && popTextAll(pop));
    // Founder override (2026-12-10): opening the popup IS the lookup request,
    // so Arabic is the primary line immediately — no Translate tap.
    const meaningHtml = pop ? pop.querySelector(".word-pop-meaning")._html : "";
    check("wordPop Arabic PRESENT immediately on open (mock)", meaningHtml.includes(MOCK_ARABIC) && meaningHtml.includes('lang="ar"'), meaningHtml);
    check("wordPop Arabic is primary, English def below it", meaningHtml.indexOf(MOCK_ARABIC) >= 0 && meaningHtml.indexOf(MOCK_ARABIC) < meaningHtml.indexOf("A small animal."), meaningHtml);
    check("wordPop Translation label (Arabic POS span) precedes Arabic gloss", meaningHtml.includes(">Translation</span>") && meaningHtml.includes('dir="rtl">اسم</span>') && meaningHtml.indexOf("Translation</span>") < meaningHtml.indexOf(MOCK_ARABIC), meaningHtml);
    check("wordPop Meaning label precedes English def, after Translation", meaningHtml.indexOf(">Meaning<") > meaningHtml.indexOf("Translation</span>") && meaningHtml.indexOf(">Meaning<") < meaningHtml.indexOf("A small animal."), meaningHtml);
    check("wordPop renders NO English POS jargon", !/>noun<|>verb<|>adverb<|>interjection<|>also</.test(meaningHtml), meaningHtml);
    check("wordPop sections carry word-pop-sec classes", meaningHtml.includes("word-pop-sec word-pop-sec-translation") && meaningHtml.includes("word-pop-sec word-pop-sec-meaning"), meaningHtml);
    check("wordPop gloss has no old In Arabic label (plain EN labels only)", !meaningHtml.includes("In Arabic"), meaningHtml);
    check("wordPop Translation zone is RTL, Meaning zone is LTR", meaningHtml.includes('word-pop-sec-translation" dir="rtl"') && meaningHtml.includes('word-pop-sec-meaning" dir="ltr"'), meaningHtml);
    check("wordPop has no Translate reveal button", !meaningHtml.includes("Translate to Arabic"), meaningHtml);

    VS.closeWordPop(true);
    el = tapEl("cat");
    await VS.openWordPop({ mode: "tap", phrase: "cat", spotEl: el, rect: el.getBoundingClientRect(), sentence: "A cat sat down.", source: "Test source", kind: "example" });
    await flush();
    pop = lastPop();
    check("wordPop reopen shows Arabic on open again (per-open display)", !!pop && popTextAll(pop).includes(MOCK_ARABIC), pop && popTextAll(pop));
    VS.closeWordPop(true);

    // Fallback: a sense with no Arabic gloss -> English def is primary, no Arabic line.
    const realSenses = VS.autofill.senses;
    VS.autofill.senses = async () => [{ definition: "A small animal.", type: "noun" }];
    el = tapEl("cat");
    await VS.openWordPop({ mode: "tap", phrase: "cat", spotEl: el, rect: el.getBoundingClientRect(), sentence: "", source: "", kind: "" });
    await flush();
    pop = lastPop();
    const fbHtml = pop ? pop.querySelector(".word-pop-meaning")._html : "";
    check("wordPop no-Arabic fallback shows English def primary", fbHtml.includes("A small animal."), fbHtml);
    check("wordPop no-Arabic fallback has NO Arabic line", !fbHtml.includes(MOCK_ARABIC) && !fbHtml.includes('class="word-pop-arabic"'), fbHtml);
    check("wordPop no-gloss case has Meaning section only (no Translation)", fbHtml.includes(">Meaning<") && fbHtml.includes("word-pop-sec word-pop-sec-meaning") && !fbHtml.includes("Translation") && !fbHtml.includes("word-pop-sec-translation"), fbHtml);
    check("wordPop C5 quiet line + AR help, no gloss element", fbHtml.includes("No Arabic meaning yet.") && fbHtml.includes('class="word-pop-help"') && !fbHtml.includes('class="word-pop-arabic"'), fbHtml);
    VS.autofill.senses = realSenses;

    // Copy uses the saved anchor text via mocked VS.copyText.
    const copyBtn = { dataset: { pop: "copy" }, setAttribute: noop, focus: noop, classList: { add: noop, remove: noop }, innerHTML: "" };
    await clickPop(pop, copyBtn);
    check("wordPop Copy copies saved anchor text via VS.copyText", copies.includes("cat"), JSON.stringify(copies));
    const status = pop.querySelector(".word-pop-copy-status");
    check("wordPop Copy success says Copied in live status", /Copied/.test(status.textContent + status.innerHTML), status.textContent + status.innerHTML);
    VS.closeWordPop(true);

    const rect = { left: 100, top: 100, right: 300, bottom: 122, width: 200, height: 22 };

    // R1: POS-matched gloss — verb-phrase selection, whole phrase + its type.
    VS.autofill.senses = async () => [{ definition: "To stop trying.", arabic: MOCK_PHRASE_ARABIC, type: "phrasal verb" }];
    await VS.openWordPop({ mode: "select", phrase: "give up", rawText: "give up", rect: { left: 100, top: 100, right: 260, bottom: 122, width: 160, height: 22 }, tier: "full" });
    await flush();
    pop = lastPop();
    check("wordPop verb phrase gloss + Arabic POS label", popTextAll(pop).includes(MOCK_PHRASE_ARABIC) && popTextAll(pop).includes('dir="rtl">فعل عباري</span>') && !popTextAll(pop).includes("phrasal verb"), popTextAll(pop));
    VS.closeWordPop(false);
    VS.autofill.senses = realSenses;

    // R1: a gloss-supplying sense with no type -> plain "Translation".
    VS.autofill.senses = async () => [{ definition: "A small animal.", arabic: MOCK_ARABIC }];
    el = tapEl("cat");
    await VS.openWordPop({ mode: "tap", phrase: "cat", spotEl: el, rect: el.getBoundingClientRect(), sentence: "", source: "", kind: "" });
    await flush();
    pop = lastPop();
    check("wordPop no-type sense gets plain Translation label", popTextAll(pop).includes('dir="ltr">Translation</span></p>') && popTextAll(pop).includes(MOCK_ARABIC), popTextAll(pop));
    VS.closeWordPop(true);
    VS.autofill.senses = realSenses;

    // R2: popup Keep stores the English word (+ met sentence) only.
    el = tapEl("cat");
    await VS.openWordPop({ mode: "tap", phrase: "cat", spotEl: el, rect: el.getBoundingClientRect(), sentence: "A cat sat down.", source: "Test source", kind: "example" });
    await flush();
    pop = lastPop();
    const defCallsBefore = walletDefCalls.length, keepsBefore = keeps.length;
    await clickPop(pop, { dataset: { pop: "keep" } });
    const keepArgs = keeps[keeps.length - 1] || [];
    check("wordPop Keep passes English word + met sentence, empty arabic", keeps.length > keepsBefore && keepArgs[0] === "cat" && keepArgs[1] === "A cat sat down." && keepArgs[2] === "Test source" && keepArgs[3] === "example" && keepArgs[4] === "", JSON.stringify(keepArgs));
    check("wordPop Keep does NOT call walletSetDefinition", walletDefCalls.length === defCallsBefore, JSON.stringify(walletDefCalls));
    VS.closeWordPop(false);

    // Priority: a known word's gloss wins over the fetched main sense.
    VS.words = [{ word: "cat", arabic: MOCK_KNOWN_ARABIC, id: "known-cat-id" }];
    el = tapEl("cat");
    await VS.openWordPop({ mode: "tap", phrase: "cat", spotEl: el, rect: el.getBoundingClientRect(), sentence: "", source: "", kind: "" });
    await flush();
    pop = lastPop();
    check("wordPop open prefers known word gloss over fetched sense (mock)", popTextAll(pop).includes(MOCK_KNOWN_ARABIC) && !popTextAll(pop).includes(MOCK_ARABIC), popTextAll(pop));
    VS.closeWordPop(true);
    VS.words = [];

    // Offline: existing message kept, no Arabic line at all.
    ctx.navigator.onLine = false;
    el = tapEl("cat");
    await VS.openWordPop({ mode: "tap", phrase: "cat", spotEl: el, rect: el.getBoundingClientRect(), sentence: "", source: "", kind: "" });
    await flush();
    pop = lastPop();
    check("wordPop offline C2 exact + help line, no Translation", popTextAll(pop).includes("No internet now. The meaning will show when you are online.") && popTextAll(pop).includes('class="word-pop-help"') && popTextAll(pop).includes(">Meaning<") && !popTextAll(pop).includes("Translation"), popTextAll(pop));
    check("wordPop offline still offers Retry, Listen and Keep", popTextAll(pop).includes("Try again") && pop._html.includes('data-action="speak"') && pop._html.includes("word-pop-keep"), popTextAll(pop));
    VS.closeWordPop(false);
    ctx.navigator.onLine = true;

    // Copy failure falls to the manual sheet, and says so in the status.
    const realCopy = VS.copyText;
    VS.copyText = async () => false;
    await VS.openWordPop({ mode: "select", phrase: "give up", rawText: "give up", rect, tier: "full" });
    await flush();
    pop = lastPop();
    await clickPop(pop, { dataset: { pop: "copy" }, setAttribute: noop, focus: noop, classList: { add: noop, remove: noop }, innerHTML: "" });
    check("wordPop Copy failure opens copy sheet with saved text", sheets.some(([txt]) => txt === "give up"), JSON.stringify(sheets));
    check("wordPop Copy failure status says Copy failed", /Copy failed/.test(pop.querySelector(".word-pop-copy-status").textContent));
    VS.copyText = realCopy;
    VS.closeWordPop(false);

    // Not-found dead-end: simple message + Retry, Listen/Keep still usable.
    const emptySenses = VS.autofill.senses;
    VS.autofill.senses = async () => [];
    el = tapEl("cat");
    await VS.openWordPop({ mode: "tap", phrase: "cat", spotEl: el, rect: el.getBoundingClientRect(), sentence: "", source: "", kind: "" });
    await flush();
    pop = lastPop();
    check("wordPop not-found C3 exact + help + Retry in Meaning", popTextAll(pop).includes("know this word. Check the spelling and try again.") && popTextAll(pop).includes('class="word-pop-help"') && popTextAll(pop).includes("Try again") && popTextAll(pop).includes(">Meaning<"), popTextAll(pop));
    check("wordPop not-found still offers Listen and Keep", pop._html.includes('data-action="speak"') && pop._html.includes("word-pop-keep"));
    VS.closeWordPop(false);
    VS.autofill.senses = emptySenses;
    await new Promise((r) => setTimeout(r, 200));

    // POS map: founder-screenshot shapes — interjection main, adverb/noun alts.
    VS.autofill.senses = async () => [
      { type: "Interjection", definition: "A short sound that shows feeling.", arabic: MOCK_PHRASE_ARABIC },
      { type: "Adverb", definition: "In a sudden way.", arabic: "بشكل مفاجئ" },
      { type: "Noun", definition: "A short cry.", arabic: "صرخة" },
    ];
    await VS.openWordPop({ mode: "select", phrase: "wow", rawText: "wow", rect, tier: "full" });
    await flush();
    pop = lastPop();
    check("wordPop interjection gloss labelled in Arabic", popTextAll(pop).includes('dir="rtl">أداة تعجب</span>') && popTextAll(pop).includes(MOCK_PHRASE_ARABIC), popTextAll(pop));
    check("simplified card: alt senses absent, no English POS anywhere", !popTextAll(pop).includes("In a sudden way.") && !popTextAll(pop).includes("بشكل مفاجئ") && !popTextAll(pop).includes("A short cry.") && !/>noun<|>verb<|>adverb<|>interjection<|>also</i.test(popTextAll(pop)), popTextAll(pop));
    VS.closeWordPop(false);
    await new Promise((r) => setTimeout(r, 200));

    // POS map: arbitrary external type passthrough ("Xyzzy") never reaches HTML.
    VS.autofill.senses = async () => [
      { type: "Xyzzy", definition: "A small animal.", arabic: MOCK_ARABIC },
      { definition: "Another sense entirely." },
    ];
    await VS.openWordPop({ mode: "select", phrase: "cat", rawText: "cat", rect, tier: "full" });
    await flush();
    pop = lastPop();
    check("wordPop unknown external type omitted from Translation label", popTextAll(pop).includes('dir="ltr">Translation</span></p>') && popTextAll(pop).includes(MOCK_ARABIC) && !popTextAll(pop).includes("Xyzzy"), popTextAll(pop));
    check("simplified card: unknown/also alt absent, never أخرى/also rendered", !popTextAll(pop).includes("أخرى") && !/>also</.test(popTextAll(pop)) && !popTextAll(pop).includes("Another sense entirely."), popTextAll(pop));
    VS.closeWordPop(false);
    VS.autofill.senses = realSenses;
    await new Promise((r) => setTimeout(r, 200));

    // Known-gloss honesty: label follows the KNOWN word's type, not fetched sense.
    VS.words = [{ word: "cat", arabic: MOCK_KNOWN_ARABIC, type: "Adjective", id: "known-cat-id" }];
    el = tapEl("cat");
    await VS.openWordPop({ mode: "tap", phrase: "cat", spotEl: el, rect: el.getBoundingClientRect(), sentence: "", source: "", kind: "" });
    await flush();
    pop = lastPop();
    check("wordPop known gloss labelled with known word POS (Arabic)", popTextAll(pop).includes('dir="rtl">صفة</span>') && popTextAll(pop).includes(MOCK_KNOWN_ARABIC) && !popTextAll(pop).includes('dir="rtl">اسم</span>'), popTextAll(pop));
    VS.closeWordPop(true);
    VS.words = [];
    await new Promise((r) => setTimeout(r, 200));

    // M1: every approved POS value renders its exact Arabic term.
    const POS_TABLE = [["noun", "اسم"], ["verb", "فعل"], ["adjective", "صفة"], ["adverb", "ظرف"],
      ["pronoun", "ضمير"], ["preposition", "حرف جر"], ["conjunction", "أداة ربط"], ["interjection", "أداة تعجب"],
      ["exclamation", "أداة تعجب"], ["article", "أداة تعريف"], ["determiner", "أداة"], ["abbreviation", "اختصار"],
      ["idiom", "تعبير اصطلاحي"], ["phrase", "عبارة"], ["phrasal verb", "فعل عباري"]];
    for (const [type, ar] of POS_TABLE) {
      VS.autofill.senses = async () => [{ type, definition: "A small animal.", arabic: MOCK_ARABIC }];
      await VS.openWordPop({ mode: "select", phrase: "cat", rawText: "cat", rect, tier: "full" });
      await flush();
      pop = lastPop();
      check("POS value " + type + " -> " + ar, popTextAll(pop).includes('dir="rtl">' + ar + "</span>"), type);
      VS.closeWordPop(false);
    }
    VS.autofill.senses = realSenses;
    await new Promise((r) => setTimeout(r, 200));

    // G1: tap path threads the met sentence into senses(word, context).
    check("G1 tap senses context threaded", sensesArgs.length && sensesArgs[0][0] === "cat" && sensesArgs[0][1] === "A cat sat down.", JSON.stringify(sensesArgs[0]));

    // A: per-sense Arabic in alts (deduped by definition, only when present).
    VS.autofill.senses = async () => [
      { type: "Interjection", definition: "Main def.", arabic: MOCK_ARABIC },
      { type: "Adverb", definition: "Alt one.", arabic: "بشكل مفاجئ" },
      { type: "Noun", definition: "Alt two." },
      { type: "Adverb", definition: "Alt one.", arabic: "بشكل مفاجئ" },
      { type: "Noun", definition: "Dup def." },
      { type: "Noun", definition: "Dup def.", arabic: "تكرار" },
    ];
    await VS.openWordPop({ mode: "select", phrase: "cat", rawText: "cat", rect, tier: "full" });
    await flush();
    pop = lastPop();
    const altHtml = pop.querySelector(".word-pop-meaning")._html;
    check("simplified: only MAIN gloss rendered, alt arabics absent", altHtml.includes(MOCK_ARABIC) && !altHtml.includes("بشكل مفاجئ") && !altHtml.includes("تكرار"), altHtml);
    check("simplified: alt definitions absent from card", !altHtml.includes("Alt one.") && !altHtml.includes("Dup def.") && !altHtml.includes("Alt two."), altHtml);
    check("simplified: exactly one gloss element (main)", (altHtml.match(/class="word-pop-arabic"/g) || []).length === 1, altHtml);
    VS.closeWordPop(false);
    VS.autofill.senses = realSenses;
    await new Promise((r) => setTimeout(r, 200));

    // C4: phrase no-answer variant + help, announcer silent on failure.
    const announcerEl = created.find((e) => e.className === "sr-only");
    const announceBefore = announcerEl ? announcerEl.textContent : null;
    VS.autofill.senses = async () => [];
    await VS.openWordPop({ mode: "select", phrase: "give up", rawText: "give up", rect, tier: "full" });
    await flush();
    pop = lastPop();
    check("C4 phrase exact + AR help, announcer silent", popTextAll(pop).includes("know this phrase. Tap one word to see its meaning.") && popTextAll(pop).includes('class="word-pop-help"') && popTextAll(pop).includes("لا أعرف هذه العبارة") && (announcerEl ? announcerEl.textContent === announceBefore : true), popTextAll(pop));
    VS.closeWordPop(false);
    VS.autofill.senses = realSenses;
    await new Promise((r) => setTimeout(r, 200));

    // F: known footer Open button -> openWordCard(id), pop closes first.
    VS.words = [{ word: "cat", arabic: MOCK_KNOWN_ARABIC, id: "known-cat-id" }];
    el = tapEl("cat");
    await VS.openWordPop({ mode: "tap", phrase: "cat", spotEl: el, rect: el.getBoundingClientRect(), sentence: "", source: "", kind: "" });
    await flush();
    pop = lastPop();
    check("F known footer has Open button exact aria", pop._html.includes('data-pop="open-known"') && pop._html.includes("Open “cat” in your library"), pop._html);
    const ocBefore = openCardCalls.length;
    await clickPop(pop, { dataset: { pop: "open-known" } });
    check("F Open calls openWordCard once and closes pop", openCardCalls.length === ocBefore + 1 && openCardCalls[openCardCalls.length - 1] === "known-cat-id" && pop.removed === true, JSON.stringify(openCardCalls));
    VS.words = [];
    await new Promise((r) => setTimeout(r, 200));

    // B+E: met sentence qualifies -> Hear the sentence only.
    VS.autofill.senses = async () => [{ type: "noun", definition: "A small animal.", arabic: MOCK_ARABIC, example: "Example should hide when sentence qualifies." }];
    el = tapEl("cat");
    await VS.openWordPop({ mode: "tap", phrase: "cat", spotEl: el, rect: el.getBoundingClientRect(), sentence: "The cat sat down.", source: "Test source", kind: "example" });
    await flush();
    pop = lastPop();
    check("simplified: no Hear buttons, no example line (met sentence present)", !popTextAll(pop).includes("Hear the sentence") && !popTextAll(pop).includes("Hear the example") && !popTextAll(pop).includes("Example should hide") && popTextAll(pop).includes("A small animal."), popTextAll(pop));
    VS.closeWordPop(false);
    await new Promise((r) => setTimeout(r, 200));

    // B+E: no met sentence -> example line + Hear the example.
    await VS.openWordPop({ mode: "select", phrase: "cat", rawText: "cat", rect, sentence: "", source: "", kind: "" });
    await flush();
    pop = lastPop();
    check("simplified: no example line/buttons (example present in data)", !popTextAll(pop).includes("Example should hide when sentence qualifies.") && !popTextAll(pop).includes("Hear the example") && !popTextAll(pop).includes("Hear the sentence"), popTextAll(pop));
    VS.closeWordPop(false);
    await new Promise((r) => setTimeout(r, 200));

    // B+E caps: 241-char sentence falls through to example; 31-word example suppressed.
    await VS.openWordPop({ mode: "select", phrase: "cat", rawText: "cat", rect, sentence: "a".repeat(241), source: "", kind: "example" });
    await flush();
    pop = lastPop();
    check("simplified: 241-char sentence still no Hear aids", !popTextAll(pop).includes("Hear the example") && !popTextAll(pop).includes("Hear the sentence"), popTextAll(pop));
    VS.closeWordPop(false);
    VS.autofill.senses = async () => [{ type: "noun", definition: "A small animal.", arabic: MOCK_ARABIC, example: Array.from({ length: 31 }, () => "word").join(" ") }];
    await VS.openWordPop({ mode: "select", phrase: "cat", rawText: "cat", rect, sentence: "", source: "", kind: "" });
    await flush();
    pop = lastPop();
    check("B+E 31-word example suppressed (neither branch)", !popTextAll(pop).includes("Hear the sentence") && !popTextAll(pop).includes("Hear the example") && !popTextAll(pop).includes("word word word"), popTextAll(pop));
    VS.closeWordPop(false);
    VS.autofill.senses = realSenses;
    await new Promise((r) => setTimeout(r, 200));

    // Dismiss/reopen guard: explicit dismiss holds that exact selection.
    await VS.openWordPop({ mode: "select", phrase: "give up", rawText: "give up", rect, tier: "full" });
    await flush();
    VS.closeWordPop(false, true);
    await new Promise((r) => setTimeout(r, 200));
    check("guard holds dismissed selection (no reopen)", VS.selectionPop._isHeld("give up", rect) === true);
    check("guard releases on changed selection", VS.selectionPop._isHeld("give up now", rect) === false);
    check("guard stays released after change", VS.selectionPop._isHeld("give up", rect) === false);

    // Auto-fill-off state: plain words, Listen/Keep still usable.
    const realEnabled = VS.autofill.enabled;
    VS.autofill.enabled = () => false;
    el = tapEl("cat");
    await VS.openWordPop({ mode: "tap", phrase: "cat", spotEl: el, rect: el.getBoundingClientRect(), sentence: "", source: "", kind: "" });
    await flush();
    pop = lastPop();
    check("wordPop autofill-off C1 exact + help + Listen/Keep usable", popTextAll(pop).includes("Meanings are off. Turn on Auto-fill in Settings, then tap the word again.") && popTextAll(pop).includes('class="word-pop-help"') && pop._html.includes('data-action="speak"') && pop._html.includes("word-pop-keep"), popTextAll(pop));
    VS.closeWordPop(false);
    VS.autofill.enabled = realEnabled;
    await new Promise((r) => setTimeout(r, 200));

    // Founder obs.1: select mode dims too (scrim), but no spot clone.
    const spotsBefore = created.filter((e) => e.className === "word-pop-spot").length;
    await VS.openWordPop({ mode: "select", phrase: "give up", rawText: "give up", rect, tier: "full" });
    await flush();
    pop = lastPop();
    const scrimEl = [...created].reverse().find((e) => e.className === "word-pop-scrim");
    check("wordPop select-mode open creates scrim", !!scrimEl && !scrimEl.removed, scrimEl && scrimEl.className);
    check("wordPop select-mode open creates NO spot", created.filter((e) => e.className === "word-pop-spot").length === spotsBefore);
    check("wordPop scrim sits under pop in host order", !!scrimEl && doc.body.children && doc.body.children.indexOf(scrimEl) >= 0 && doc.body.children.indexOf(scrimEl) < doc.body.children.indexOf(pop), doc.body.children ? doc.body.children.map((c) => c.className).join(",") : "no children");
    VS.closeWordPop(false);
    await new Promise((r) => setTimeout(r, 200));
    check("wordPop select-mode close removes scrim (no orphan)", !!scrimEl.removed);
    await new Promise((r) => setTimeout(r, 200));

    // Two-step selection flow (founder): selection -> singleton BAR ->
    // Translate tap -> card. Drives real selectionchange/pointerup
    // listeners with a fake selection; counts bar builds + card opens +
    // senses fetches at the public seams.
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
      const countCards = () => created.filter((e) => e.className && e.className.split(" ").includes("word-pop")).length;
      const barBtn = (bar, sel) => bar.querySelector(sel);
      const clickBar = async (bar, sel, datasetBar) => {
        const btn = barBtn(bar, sel);
        btn.dataset.bar = datasetBar;
        const handlers = bar._handlers.click || [];
        for (const h of handlers) await h({ target: { closest: () => btn }, preventDefault: noop, stopPropagation: noop });
        await flush();
        return btn;
      };
      const senses0 = sensesCalls, cards0 = countCards();
      fireDoc("selectionchange", {});
      await new Promise((r) => setTimeout(r, 350));
      const bar = [...created].reverse().find((e) => e.className && e.className.split(" ").includes("sel-bar"));
      check("selection opens singleton BAR, no card, no fetch yet", !!bar && countBars() === 1 && countCards() === cards0 && sensesCalls === senses0, `bars=${countBars()} cards=${countCards()} senses=${sensesCalls}`);
      const transBtn = barBtn(bar, "[data-bar='translate']");
      const listenBtn = barBtn(bar, "[data-bar='listen']");
      check("bar Translate is text button with exact aria", bar._html.includes(">Translate</button>") && transBtn._attrs["aria-label"] === "Translate “give up”", JSON.stringify(transBtn._attrs));
      check("bar status span is visual-only (no live region)", barBtn(bar, ".sr-only")._attrs.role === undefined && barBtn(bar, ".sr-only")._attrs["aria-live"] === undefined);
      check("bar Keep slot initial label exact", barBtn(bar, "[data-bar='keep']")._attrs["aria-label"] === "Keep “give up” in wallet", JSON.stringify(barBtn(bar, "[data-bar='keep']")._attrs));
      const insideTarget = stubEl("button");
      insideTarget.closest = (sel) => (sel && (sel.includes("sel-bar") || sel.includes("word-pop")) ? bar : null);
      fireDoc("pointerup", ev(insideTarget));
      await new Promise((r) => setTimeout(r, 350));
      check("pointerup INSIDE bar does not rebuild", countBars() === 1 && countCards() === cards0);
      await clickBar(bar, "[data-bar='listen']", "listen");
      check("bar Listen speaks phrase, bar stays, no card/fetch", sayCalls.length && sayCalls[sayCalls.length - 1][0] === "give up" && countBars() === 1 && countCards() === cards0 && sensesCalls === senses0, JSON.stringify(sayCalls.map((c) => c[0])));
      await clickBar(bar, "[data-bar='copy']", "copy");
      check("bar Copy copies saved text + announcer, bar stays", copies.includes("give up") && barBtn(bar, ".sr-only").textContent === "Copied", JSON.stringify(copies));
      const keepBtn = await clickBar(bar, "[data-bar='keep']", "keep");
      const keepArgs2 = keeps[keeps.length - 1] || [];
      check("bar Keep wallets English only + flips slot", keepArgs2[0] === "give up" && keepArgs2[4] === "" && keepBtn.dataset.bar === "wallet-open" && keepBtn._attrs["aria-label"] === "Open “give up” in wallet" && countCards() === cards0, JSON.stringify(keepArgs2));
      fireDoc("pointerup", ev(stubEl("div")));
      await new Promise((r) => setTimeout(r, 350));
      check("re-check same selection does not rebuild bar (idempotent)", countBars() === 1 && countCards() === cards0);
      fakeRect.left += 3; fakeRect.right += 3;
      fireDoc("selectionchange", {});
      await new Promise((r) => setTimeout(r, 350));
      check("rect jitter same text/nodes keeps bar (no rebuild)", countBars() === 1 && countCards() === cards0);
      await clickBar(bar, "[data-bar='translate']", "translate");
      check("Translate opens card once + scrim, lookup fetched once", countCards() === cards0 + 1 && sensesCalls === senses0 + 1 && bar.classList.contains("is-hidden"), `cards=${countCards()} senses=${sensesCalls}`);
      await clickBar(bar, "[data-bar='translate']", "translate");
      check("double-tap Translate still one card", countCards() === cards0 + 1);
      VS.closeWordPop(true, "explicit");
      await new Promise((r) => setTimeout(r, 200));
      fireDoc("pointerup", ev(stubEl("div")));
      await new Promise((r) => setTimeout(r, 350));
      check("Esc-dismissed card: re-check same selection stays closed (held)", countCards() === cards0 + 1 && countBars() === 1 && bar.classList.contains("is-hidden"));
      fakeText = "give up now";
      fakeRange.endOffset = 11;
      fireDoc("selectionchange", {});
      await new Promise((r) => setTimeout(r, 350));
      const barAgain = [...created].reverse().find((e) => e.className && e.className.split(" ").includes("sel-bar"));
      check("changed selection re-shows SAME bar element, no card/fetch", barAgain === bar && !bar.classList.contains("is-hidden") && countCards() === cards0 + 1 && sensesCalls === senses0 + 1);
      // Translate into graded guard: card refuses, bar must recover (not stuck).
      const cardsRel = countCards();
      anchorEl._noLookupEl = {};
      await clickBar(bar, "[data-bar='translate']", "translate");
      check("Translate into graded guard recovers bar visible", countCards() === cardsRel && !bar.classList.contains("is-hidden") && VS._swallowNextDismiss === false, "cards=" + countCards());
      anchorEl._noLookupEl = null;
      await clickBar(bar, "[data-bar='translate']", "translate");
      check("Translate after recovery opens card once", countCards() === cardsRel + 1);
      const cardElNow = [...created].reverse().find((e) => e.className && e.className.split(" ").includes("word-pop"));
      check("swallow flag armed by Translate", VS._swallowNextDismiss === true);
      fireDoc("pointerdown", ev(cardElNow));
      check("inside-pop pointerdown does not consume swallow flag", VS._swallowNextDismiss === true && !cardElNow.removed);
      fireDoc("pointerup", ev(cardElNow));
      check("inside-pop pointerup clears swallow flag", VS._swallowNextDismiss === false);
      fireDoc("pointerdown", ev(stubEl("div")));
      check("genuine outside pointerdown closes card after flag cleared", cardElNow.removed === true, "removed=" + cardElNow.removed + " cls=" + cardElNow.className + " flag=" + VS._swallowNextDismiss);
      fireDoc("pointerup", ev(stubEl("div")));
      await new Promise((r) => setTimeout(r, 350));
      check("scrim-dismissed card held on re-check", countCards() === cardsRel + 1 && bar.classList.contains("is-hidden"));
      await new Promise((r) => setTimeout(r, 200));

      // Compact tier via bar: Listen/Copy/Close + exact hint, no Translate/Keep.
      const sensesRel = sensesCalls;
      fakeText = "one two three four five six";
      fakeRange.endOffset = 27;
      fireDoc("selectionchange", {});
      await new Promise((r) => setTimeout(r, 350));
      const hintEl = barBtn(bar, ".sel-bar-hint");
      check("compact bar: hint exact EN+AR, Translate/Keep hidden, no fetch", hintEl._html.includes("Tap one word for its meaning.") && hintEl._html.includes('lang="ar"') && hintEl._html.includes("اضغط كلمة واحدة لمعرفة معناها.") && transBtn.hidden === true && barBtn(bar, "[data-bar='keep']").hidden === true && sensesCalls === sensesRel, hintEl._html);
      check("bar group aria-describedby wires hint", bar._attrs["aria-describedby"] === "selBarHint", JSON.stringify(bar._attrs));
      await clickBar(bar, "[data-bar='listen']", "listen");
      check("compact Listen speaks raw selection", sayCalls[sayCalls.length - 1][0] === "one two three four five six", JSON.stringify(sayCalls.map((c) => c[0])));
      // Outside tap (pointerdown+up, no selection change) dismisses + holds.
      fireDoc("pointerdown", ev(stubEl("div")));
      fireDoc("pointerup", ev(stubEl("div")));
      await new Promise((r) => setTimeout(r, 350));
      check("outside tap dismisses bar and holds (second press too)", bar.classList.contains("is-hidden"));
      fireDoc("pointerdown", ev(stubEl("div")));
      fireDoc("pointerup", ev(stubEl("div")));
      await new Promise((r) => setTimeout(r, 350));
      check("second outside press stays held (no bare pointerdown expiry)", bar.classList.contains("is-hidden"));
      VS.closeWordPop(false);
      await new Promise((r) => setTimeout(r, 200));
      // Field tier: bar over an input selection — Listen/Copy/Close + field hint.
      const savedActive = doc.activeElement;
      const inputEl = stubEl("input");
      inputEl.value = "hello world";
      inputEl.selectionStart = 0; inputEl.selectionEnd = 5;
      doc.activeElement = inputEl;
      fireDoc("selectionchange", {});
      await new Promise((r) => setTimeout(r, 350));
      check("field bar: hint exact EN+AR inBox, Translate/Keep hidden, no card/fetch", barBtn(bar, ".sel-bar-hint")._html.includes("No meaning inside a box.") && barBtn(bar, ".sel-bar-hint")._html.includes("لا يظهر المعنى داخل الخانة") && transBtn.hidden === true && sensesCalls === sensesRel, barBtn(bar, ".sel-bar-hint")._html);
      await clickBar(bar, "[data-bar='listen']", "listen");
      check("field Listen speaks raw field text", sayCalls[sayCalls.length - 1][0] === "hello", JSON.stringify(sayCalls.map((c) => c[0])));
      doc.activeElement = savedActive;
      // Suppression ancestry: start inside a graded zone, common ancestor outside.
      fakeText = "give up";
      fakeRange.endOffset = 7;
      const gradedStart = stubEl("p");
      gradedStart._noLookupEl = {};
      fakeRange.startContainer = gradedStart;
      const cardsBeforeAncestry = countCards();
      fireDoc("selectionchange", {});
      await new Promise((r) => setTimeout(r, 350));
      check("suppressed start ancestry: no bar/no card", bar.classList.contains("is-hidden") && countCards() === cardsBeforeAncestry);
      fakeRange.startContainer = anchorEl;
      delete doc.getSelection;
    }

    // Tap-card immunity regression (user bug): selection checks must never
    // close a TAP-origin card; select-origin card still closes on collapse.
    {
      const ev2 = (target) => ({ target, pointerType: "mouse", preventDefault: noop, stopPropagation: noop });
      const clickTrans2 = async (barElX) => {
        const btn = barElX.querySelector("[data-bar='translate']");
        btn.dataset.bar = "translate";
        for (const h of (barElX._handlers.click || [])) await h({ target: { closest: () => btn }, preventDefault: noop, stopPropagation: noop });
        await flush();
      };
      doc.getSelection = () => ({ isCollapsed: true, rangeCount: 0, toString: () => "", getRangeAt: () => { throw new Error("collapsed has no range"); } });
      const tapA = tapEl("cat");
      VS.actions["word-pop"](tapA);
      await flush();
      const tapCardA = lastPop();
      check("tap card opens via action delegation", !!tapCardA && !tapCardA.removed);
      fireDoc("pointerup", ev2(stubEl("div")));
      await new Promise((r) => setTimeout(r, 350));
      check("collapsed re-check (pointerup schedule) does not close tap card", !tapCardA.removed);
      fireDoc("selectionchange", {});
      await new Promise((r) => setTimeout(r, 350));
      check("stray collapsed selectionchange does not close tap card", !tapCardA.removed);
      const anchor2 = stubEl("p");
      anchor2._sentenceEl = { dataset: { sentence: "We give up too early.", source: "Harness", kind: "example" } };
      const rect2 = { left: 100, top: 100, right: 260, bottom: 122, width: 160, height: 22 };
      const range2 = { commonAncestorContainer: anchor2, startContainer: anchor2, endContainer: anchor2, startOffset: 0, endOffset: 7, toString: () => "give up", getClientRects: () => [rect2], getBoundingClientRect: () => rect2 };
      doc.getSelection = () => ({ isCollapsed: false, rangeCount: 1, toString: () => "give up", getRangeAt: () => range2 });
      fireDoc("selectionchange", {});
      await new Promise((r) => setTimeout(r, 350));
      const barEl2 = [...created].reverse().find((e) => e.className && e.className.split(" ").includes("sel-bar"));
      check("bar waits while tap card present (no steal-close)", !!barEl2 && barEl2.classList.contains("is-hidden") && !tapCardA.removed);
      VS.closeWordPop(false);
      await new Promise((r) => setTimeout(r, 200));
      fireDoc("selectionchange", {});
      await new Promise((r) => setTimeout(r, 350));
      check("bar shows after tap card closes by its own path", !!barEl2 && !barEl2.classList.contains("is-hidden"));
      const tapB = tapEl("cat");
      VS.actions["word-pop"](tapB);
      await flush();
      const tapCardB = lastPop();
      anchor2._noLookupEl = {};
      await clickTrans2(barEl2);
      check("Translate refusal with tap card present: scoped verify recovers bar, tap card survives", !tapCardB.removed && !barEl2.classList.contains("is-hidden") && VS._swallowNextDismiss === false, "tapRemoved=" + tapCardB.removed);
      anchor2._noLookupEl = null;
      VS.closeWordPop(false);
      await new Promise((r) => setTimeout(r, 200));
      await clickTrans2(barEl2);
      const selCard = lastPop();
      check("Translate after recovery opens select card", !!selCard && selCard.className.includes("word-pop-select") && !selCard.removed);
      const tapC = tapEl("cat");
      fireDoc("pointerdown", ev2(tapC));
      check("first outside press after Translate is swallowed (double-tap guard)", selCard.removed === false && VS._swallowNextDismiss === false, "removed=" + selCard.removed);
      VS.actions["word-pop"](tapC);
      await flush();
      const tapCardC = lastPop();
      doc.getSelection = () => ({ isCollapsed: true, rangeCount: 0, toString: () => "", getRangeAt: () => { throw new Error("collapsed has no range"); } });
      fireDoc("selectionchange", {});
      await new Promise((r) => setTimeout(r, 350));
      check("collapsed check after tap-press does not close new tap card", !tapCardC.removed);
      VS.closeWordPop(false);
      await new Promise((r) => setTimeout(r, 200));
      doc.getSelection = () => ({ isCollapsed: false, rangeCount: 1, toString: () => "give up", getRangeAt: () => range2 });
      fireDoc("selectionchange", {});
      await new Promise((r) => setTimeout(r, 350));
      await clickTrans2(barEl2);
      const selCard2 = lastPop();
      doc.getSelection = () => ({ isCollapsed: true, rangeCount: 0, toString: () => "", getRangeAt: () => { throw new Error("collapsed has no range"); } });
      fireDoc("selectionchange", {});
      await new Promise((r) => setTimeout(r, 350));
      check("select card still closes on collapsed check (preserved)", !!selCard2 && selCard2.removed === true);
      delete doc.getSelection;
    }

    // data-no-lookup: tap adapter must not open inside a graded prompt.
    const before = created.length;
    const popBeforeGraded = lastPop();
    const gradedEl = tapEl("cat", { noLookup: true });
    if (VS.actions && VS.actions["word-pop"]) VS.actions["word-pop"](gradedEl);
    await flush();
    check("wordPop tap inside [data-no-lookup] is inert", lastPop() === popBeforeGraded, "created grew=" + (created.length - before));

    console.log(failed ? `tapwords FAILED: ${failed} check(s)` : "tapwords OK");
    process.exit(failed ? 1 : 0);
  })().catch((e) => { console.log("  FAIL  wordPop threw: " + (e && e.stack || e)); process.exit(1); });
} else {
  console.log(failed ? `tapwords FAILED: ${failed} check(s)` : "tapwords OK");
  process.exit(failed ? 1 : 0);
}
