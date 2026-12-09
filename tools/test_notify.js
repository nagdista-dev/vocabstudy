#!/usr/bin/env node
/* tools/test_notify.js — VS.toast (legacy) + VS.notify (rich card) in core/vs.js:
   flat QA durations, guarded auto-split, Study≠Undo, stamp visual, dual live
   announcers, waiting queue (priority/no-clobber/overflow), freeze-all
   (dialog + hidden, ≤250ms slices), pause source set {hover,focus,touch,
   dialog,hidden} + hover ceiling, activity seam-hold, dedupe-by-id.
   ------------------------------------------------------------------
       node tools/test_notify.js        (no dependencies)

   Stubs (house style, as test_celebrate.js): a minimal DOM, controllable
   fake timers + Date.now, a fake open <dialog>, document.hidden, and a
   MutationObserver capture for the seam signal. What these stubs CANNOT
   prove: real CSS layout/contrast/reflow, the stamp press animation,
   real screen-reader announcements, native pointer/focus event ordering,
   or real dialog/hidden timing in a browser (see the Chrome evidence).
   ------------------------------------------------------------------ */
"use strict";
const path = require("path");
const fs = require("fs");

/* ── Minimal DOM stub ─────────────────────────────────────────────── */
let layoutReads = 0;
class El {
  constructor(tag) {
    this.tagName = String(tag || "div").toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.parentElement = null;
    this._text = "";
    this._innerHTML = "";
    this.attributes = {};
    this.style = {};
    this.dataset = {};
    this.listeners = {};
    this._classes = new Set();
    this.id = "";
    this.type = "";
    this.href = "";
    this.open = false;
    this.hidden = false;
    this.offsetWidth = 10;
    const self = this;
    this.classList = {
      add: (...cs) => cs.forEach((c) => self._classes.add(c)),
      remove: (...cs) => cs.forEach((c) => self._classes.delete(c)),
      toggle: (c, force) => {
        if (force === undefined) { if (self._classes.has(c)) self._classes.delete(c); else self._classes.add(c); }
        else if (force) self._classes.add(c); else self._classes.delete(c);
        return self._classes.has(c);
      },
      contains: (c) => self._classes.has(c),
    };
  }
  get className() { return [...this._classes].join(" "); }
  set className(v) { this._classes = new Set(String(v || "").split(/\s+/).filter(Boolean)); }
  get firstChild() { return this.children[0] || null; }
  set textContent(v) {
    this.children.forEach((c) => { c.parentNode = null; c.parentElement = null; });
    this.children = [];
    this._text = String(v == null ? "" : v);
    this._innerHTML = "";
  }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); }
  set innerHTML(v) {
    this.children.forEach((c) => { c.parentNode = null; c.parentElement = null; });
    this.children = [];
    this._text = "";
    this._innerHTML = String(v);
  }
  get innerHTML() { return this._innerHTML; }
  setAttribute(k, v) { this.attributes[k] = String(v); if (k === "id") this.id = String(v); }
  getAttribute(k) { return k in this.attributes ? this.attributes[k] : null; }
  removeAttribute(k) { delete this.attributes[k]; }
  appendChild(c) {
    if (c && c.parentNode) c.remove();
    c.parentNode = this;
    c.parentElement = this;
    this.children.push(c);
    return c;
  }
  insertBefore(c, ref) {
    if (c && c.parentNode) c.remove();
    c.parentNode = this;
    c.parentElement = this;
    const i = ref ? this.children.indexOf(ref) : -1;
    if (i < 0) this.children.push(c); else this.children.splice(i, 0, c);
    return c;
  }
  append(...nodes) { nodes.forEach((n) => { if (typeof n === "string") this._text += n; else this.appendChild(n); }); }
  remove() {
    if (this.parentNode) {
      const i = this.parentNode.children.indexOf(this);
      if (i >= 0) this.parentNode.children.splice(i, 1);
      this.parentNode = null;
      this.parentElement = null;
    }
  }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  removeEventListener(t, fn) { this.listeners[t] = (this.listeners[t] || []).filter((f) => f !== fn); }
  dispatch(t, ev) {
    ev = ev || {};
    ev.type = t;
    if (!ev.target) ev.target = this;
    let node = this;
    while (node) {
      (node.listeners[t] || []).slice().forEach((fn) => fn(ev));
      if (ev.bubbles === false) break;
      node = node.parentNode;
    }
  }
  contains(node) {
    let n = node;
    while (n) { if (n === this) return true; n = n.parentNode; }
    return false;
  }
  focus() {
    document.activeElement = this;
    this.dispatch("focusin", { bubbles: true, relatedTarget: null });
  }
  blur() {
    if (document.activeElement === this) document.activeElement = document.body;
    this.dispatch("focusout", { bubbles: true, relatedTarget: document.body });
  }
  click() { this.dispatch("click", { bubbles: true }); }
  querySelector(sel) { return findAll(this, sel)[0] || null; }
  querySelectorAll(sel) { return findAll(this, sel); }
}
function matches(el, sel) {
  sel = String(sel).trim();
  if (sel[0] === "#") return el.id === sel.slice(1);
  if (sel[0] === ".") return el._classes.has(sel.slice(1));
  if (sel === "dialog[open]") return el.tagName === "DIALOG" && !!el.open;
  const m = sel.match(/^([a-zA-Z][\w-]*)?(?:\.([\w-]+))?$/);
  if (m) {
    if (m[1] && el.tagName !== m[1].toUpperCase()) return false;
    if (m[2] && !el._classes.has(m[2])) return false;
    return !!(m[1] || m[2]);
  }
  return el.tagName === sel.toUpperCase();
}
function findAll(root, sel, out) {
  out = out || [];
  (root.children || []).forEach((c) => {
    if (matches(c, sel)) out.push(c);
    findAll(c, sel, out);
  });
  return out;
}

const bodyEl = new El("body");
bodyEl.dataset.mode = "";
const toastEl = new El("div");
toastEl.id = "toast";
toastEl.className = "toast";
toastEl.setAttribute("aria-label", "Notifications");   // as the template ships it
Object.defineProperty(toastEl, "offsetWidth", { get() { layoutReads++; return 10; } });
bodyEl.appendChild(toastEl);
const liveEl = new El("div");
liveEl.id = "notifyLive";
bodyEl.appendChild(liveEl);
const alertEl = new El("div");
alertEl.id = "notifyAlert";
bodyEl.appendChild(alertEl);
const viewEl = new El("main");
viewEl.id = "view";
bodyEl.appendChild(viewEl);
const dialogEl = new El("dialog");
dialogEl.open = false;
bodyEl.appendChild(dialogEl);

const docListeners = {};
global.document = {
  hidden: false,
  addEventListener(t, fn, opt) { (docListeners[t] = docListeners[t] || []).push({ fn, capture: !!opt }); },
  removeEventListener() {},
  querySelector(sel) {
    if (sel === "#toast") return toastEl;
    if (sel === "#notifyLive") return liveEl;
    if (sel === "#notifyAlert") return alertEl;
    if (sel === "#view") return viewEl;
    if (sel === "dialog[open]") return dialogEl.open ? dialogEl : null;
    return null;
  },
  querySelectorAll: (sel) => findAll(bodyEl, sel),
  getElementById: (id) => (id === "toast" ? toastEl : id === "view" ? viewEl : null),
  createElement: (t) => new El(t),
  body: bodyEl,
  head: new El("head"),
  activeElement: bodyEl,
};
global.window = {
  addEventListener() {},
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
};
global.matchMedia = global.window.matchMedia;
const moInstances = [];
global.MutationObserver = class {
  constructor(cb) { this.cb = cb; moInstances.push(this); }
  observe(target, opts) { this.target = target; this.opts = opts; }
  disconnect() {}
};
function fireModeFlip() { moInstances.forEach((m) => m.cb()); }

/* Fake timers + clock (vs.js reads both globals at call time). */
let nowMs = 1000000;
Date.now = () => nowMs;
let timerSeq = 0;
const timers = new Map();
global.setTimeout = (fn, ms) => {
  const id = ++timerSeq;
  timers.set(id, { fn, due: nowMs + (ms || 0) });
  return id;
};
global.clearTimeout = (id) => { timers.delete(id); };
function advance(ms) {
  nowMs += ms;
  for (;;) {
    const due = [...timers.entries()].filter(([, t]) => t.due <= nowMs).sort((a, b) => a[1].due - b[1].due);
    if (!due.length) break;
    const [id, t] = due[0];
    timers.delete(id);
    t.fn();
  }
}
function pendingDelays() { return [...timers.values()].map((t) => t.due - nowMs).sort((a, b) => a - b); }
function flushAnnounce() { advance(0); }

require(path.join(__dirname, "..", "assets", "js", "core", "vs.js"));
global.VS = global.window.VS;
const VS = global.window.VS;
require(path.join(__dirname, "..", "assets", "js", "core", "icons.js"));
(docListeners["DOMContentLoaded"] || []).forEach((h) => h.fn());

/* ── Harness (as test_celebrate.js) ───────────────────────────────── */
let failed = 0, cases = 0;
const fail = (m) => { failed++; console.log("  FAIL  " + m); };
const ok = (name, cond) => { cases++; if (!cond) fail(name); };
const eq = (name, got, want) => {
  cases++;
  if (JSON.stringify(got) !== JSON.stringify(want)) fail(name + ": got " + JSON.stringify(got) + ", expected " + JSON.stringify(want));
};
const runCase = (label, fn) => {
  try { fn(); } catch (e) { cases++; fail(label + " threw: " + ((e && e.message) || e)); }
};
const q = (sel) => toastEl.querySelector(sel);
const qa = (sel) => toastEl.querySelectorAll(sel);
const titleText = () => { const t = q(".toast-title-text"); return t ? t.textContent : null; };
const bodyText = () => { const t = q(".toast-body"); return t ? t.textContent : null; };
const stampText = () => { const s = q(".toast-stamp"); return s ? s.textContent : null; };
const liveText = () => liveEl.textContent;
const alertText = () => alertEl.textContent;
function fireClose() { (docListeners["close"] || []).forEach((h) => h.fn({ type: "close", target: dialogEl })); }
function fireVisibility() { (docListeners["visibilitychange"] || []).forEach((h) => h.fn({ type: "visibilitychange" })); }
function fireCtrlZ() {
  (docListeners["keydown"] || []).forEach((h) =>
    h.fn({ key: "z", ctrlKey: true, shiftKey: false, preventDefault() {} }));
}
function hideNow() {
  const d = q(".toast-dismiss");
  if (d) d.click();
  else advance(200000);
}
function reset() {
  dialogEl.open = false;
  document.hidden = false;
  bodyEl.dataset.mode = "browse";
  fireVisibility();
  fireClose();
  fireModeFlip();
  advance(300000);   // drain any visible item + queue chain on fake time
  timers.clear();
  toastEl.textContent = "";
  toastEl.className = "toast";
  toastEl.removeAttribute("data-kind");
  liveEl.textContent = "";
  alertEl.textContent = "";
  document.body.classList.remove("has-undo", "has-notice");
  document.activeElement = document.body;
}

/* ── Case 1: legacy short → compact, glyph, no stamp (≤2 words), flat duration ── */
runCase("case1 legacy short", () => {
  reset();
  ok("notify is a function", typeof VS.notify === "function");
  VS.toast("Note saved.");
  flushAnnounce();
  ok("short: is-on", toastEl.classList.contains("is-on"));
  ok("short: compact", toastEl.classList.contains("is-compact"));
  eq("short: title is the message", titleText(), "Note saved.");
  eq("short: no body", bodyText(), null);
  eq("short: no dismiss on plain compact", q(".toast-dismiss"), null);
  eq("short: kind guessed success", toastEl.getAttribute("data-kind"), "success");
  ok("short: glyph present", !!q(".toast-glyph"));
  ok("short: check glyph", (q(".toast-glyph") || {}).innerHTML.indexOf("M20 6 9 17l-5-5") >= 0);
  eq("short: no stamp for ≤2 words", stampText(), null);
  eq("short: announcer got it", liveText(), "Note saved.");
  advance(2349);
  ok("short: on at 2349ms (1800+275*2)", toastEl.classList.contains("is-on"));
  advance(1);
  ok("short: hidden at 2350ms", !toastEl.classList.contains("is-on"));
  eq("short: card text cleared on hide", toastEl.textContent, "");
});

/* ── Case 2: Undo coalescing, focus-node identity, throwing isolation, Ctrl+Z ── */
runCase("case2 legacy undo", () => {
  reset();
  const ran = [];
  VS.toast("Word deleted.", { label: "Undo", run: () => { ran.push(1); throw new Error("boom"); } });
  flushAnnounce();
  eq("undo: title", titleText(), "Word deleted.");
  ok("undo: has-undo", document.body.classList.contains("has-undo"));
  ok("undo: no has-notice", !document.body.classList.contains("has-notice"));
  eq("undo: one action", qa(".toast-action").length, 1);
  eq("undo: no stamp", stampText(), null);
  ok("undo: head dismiss icon-only", !!q(".toast-dismiss") && q(".toast-dismiss").textContent === "");
  eq("undo: no foot Close", q(".toast-close"), null);
  ok("undo: glyph is undo icon", (q(".toast-glyph") || {}).innerHTML.indexOf("M9 14 4 9l5-5") >= 0);
  const btnBefore = q(".toast-action");
  const titleNodeBefore = q(".toast-title-text");
  VS.toast("Word deleted.", { label: "Undo", run: () => ran.push(2) });
  flushAnnounce();
  eq("undo: coalesced title", titleText(), "Word deleted. · 2 changes");
  eq("undo: still one action", qa(".toast-action").length, 1);
  ok("undo: button node identity preserved", q(".toast-action") === btnBefore);
  ok("undo: title node identity preserved", q(".toast-title-text") === titleNodeBefore);
  q(".toast-action").click();
  eq("undo: throwing run isolated, both attempted newest first", ran, [2, 1]);
  ok("undo: hidden after Undo", !toastEl.classList.contains("is-on"));
  ok("undo: has-undo removed", !document.body.classList.contains("has-undo"));
  eq("undo: no invisible button left", qa(".toast-action").length, 0);

  let zRan = 0;
  VS.toast("Pair removed.", { label: "Undo", run: () => { zRan++; } });
  fireCtrlZ();
  eq("undo: Ctrl+Z runs visible undo", zRan, 1);
  ok("undo: Ctrl+Z hides", !toastEl.classList.contains("is-on"));
});

/* ── Case 3: auto-split guard + fixtures + flat durations ──────────── */
runCase("case3 auto-split guard", () => {
  reset();
  VS.toast("Saved. The dictionary is busy and will finish in a few minutes.");
  flushAnnounce();
  eq("Saved.: body-only (no title element)", titleText(), null);
  ok("Saved.: body holds whole string", (bodyText() || "").indexOf("Saved. The dictionary is busy") === 0);
  ok("Saved.: rich with dismiss", !!q(".toast-dismiss") && !toastEl.classList.contains("is-compact"));
  eq("Saved.: stamp DONE (guessed success)", stampText(), "DONE");
  advance(5099);
  ok("Saved.: on at 5099 (12w → 5100)", toastEl.classList.contains("is-on"));
  advance(1);
  ok("Saved.: hidden at 5100", !toastEl.classList.contains("is-on"));

  VS.toast("Backup finished for today. Your file is in downloads.");
  flushAnnounce();
  eq("guarded split: title", titleText(), "Backup finished for today.");
  eq("guarded split: body", bodyText(), "Your file is in downloads.");
  advance(4274);
  ok("guarded split: on at 4274 (9w → 4275)", toastEl.classList.contains("is-on"));
  advance(1);
  ok("guarded split: hidden at 4275", !toastEl.classList.contains("is-on"));

  VS.toast("Hidden. It's in Settings → Daily reminder whenever you want it.");
  flushAnnounce();
  eq("Hidden.: body-only", titleText(), null);
  hideNow();

  VS.toast("Arabic? Use “From Arabic”.");
  flushAnnounce();
  eq("Arabic?: body-only (ends ?)", titleText(), null);
  ok("Arabic?: body holds whole string", (bodyText() || "").indexOf("Arabic?") === 0);
  hideNow();

  VS.toast("It is ready to download now. Open it from the list.");
  flushAnnounce();
  eq("pronoun-led: body-only", titleText(), null);
  hideNow();
});

/* ── Case 4: sticky error card, alert announcer, stamp, has-notice, onDismiss ── */
runCase("case4 sticky error", () => {
  reset();
  const reasons = [];
  VS.notify({
    kind: "error", sticky: true, id: "persist",
    title: "Words not saved",
    body: "Your words are here now. Close the app and they are gone.",
    action: { label: "Open Backup & export", href: "#/data" },
    onDismiss: (r) => reasons.push(r),
  });
  flushAnnounce();
  ok("error: is-on", toastEl.classList.contains("is-on"));
  eq("error: title", titleText(), "Words not saved");
  eq("error: stamp ERROR", stampText(), "ERROR");
  eq("error: no kicker element", q(".toast-kicker"), null);
  ok("error: alert glyph", (q(".toast-glyph") || {}).innerHTML.indexOf("M12 3.5 21 20H3Z") >= 0);
  eq("error: alert announcer prefix", alertText(), "Error: Words not saved Your words are here now. Close the app and they are gone.");
  eq("error: live announcer untouched", liveText(), "");
  const a = q(".toast-action");
  ok("error: link action", !!a && a.tagName === "A" && a.href === "#/data");
  eq("error: no timers (sticky)", pendingDelays(), []);
  ok("error: has-notice on body", document.body.classList.contains("has-notice"));
  advance(60000);
  ok("error: still on after 60s", toastEl.classList.contains("is-on"));
  const d = q(".toast-dismiss");
  ok("error: head dismiss icon-only (no visible text)", !!d && d.textContent === "");
  eq("error: dismiss aria-label", d.getAttribute("aria-label"), "Dismiss notification");
  const closeBtn = q(".toast-close");
  ok("error: foot Close text present (sticky only)", !!closeBtn && closeBtn.textContent.indexOf("Close") >= 0);
  d.click();
  ok("error: dismissed", !toastEl.classList.contains("is-on"));
  eq("error: onDismiss reason dismissed", reasons, ["dismissed"]);
  ok("error: has-notice removed", !document.body.classList.contains("has-notice"));

  // Link click = reason "action" (no cooldown semantics on this side).
  const reasons2 = [];
  VS.notify({
    kind: "error", sticky: true, id: "persist2", title: "Words not saved",
    body: "Your words are here now. Close the app and they are gone.",
    action: { label: "Open Backup & export", href: "#/data" },
    onDismiss: (r) => reasons2.push(r),
  });
  flushAnnounce();
  q(".toast-action").click();
  eq("error: link click reason action", reasons2, ["action"]);
  ok("error: hidden after link click", !toastEl.classList.contains("is-on"));

  const reasons3 = [];
  VS.notify({
    kind: "error", sticky: true, id: "persist3", title: "Words not saved",
    body: "Your words are here now. Close the app and they are gone.",
    onDismiss: (r) => reasons3.push(r),
  });
  flushAnnounce();
  q(".toast-close").click();
  ok("error: foot Close dismisses sticky", !toastEl.classList.contains("is-on"));
  eq("error: foot Close reason dismissed", reasons3, ["dismissed"]);
});

/* ── Case 5: announce repeats (clear→set) + dedupe no-reannounce ───── */
runCase("case5 announce repeats", () => {
  reset();
  const spec = { kind: "warning", id: "w1", title: "No words added", body: "Add a word column first.", duration: 9000 };
  VS.notify(spec);
  flushAnnounce();
  eq("warn: polite prefix", liveText(), "Warning: No words added Add a word column first.");
  VS.notify(spec);   // same id + same words: no re-announce
  eq("warn: dedupe no-op does not clear announcer", liveText(), "Warning: No words added Add a word column first.");
  hideNow();
  VS.notify(spec);
  eq("warn: repeat clears first (clear→set)", liveText(), "");
  flushAnnounce();
  eq("warn: repeat re-announces", liveText(), "Warning: No words added Add a word column first.");
});

/* ── Case 6: dedupe visible mutates in place ───────────────────────── */
runCase("case6 dedupe mutate", () => {
  reset();
  VS.notify({ kind: "info", id: "d1", title: "First title", duration: 9000 });
  flushAnnounce();
  const titleNode = q(".toast-title-text");
  const dismissNode = q(".toast-dismiss");
  VS.notify({ kind: "info", id: "d1", title: "Second title", duration: 9000 });
  flushAnnounce();
  eq("dedupe: title replaced", titleText(), "Second title");
  ok("dedupe: title node preserved", q(".toast-title-text") === titleNode);
  ok("dedupe: dismiss node preserved", q(".toast-dismiss") === dismissNode);
  eq("dedupe: announcer updated", liveText(), "Second title");
});

/* ── Case 7: queue — no-clobber undo/sticky, transient replace, overflow ── */
runCase("case7 queue", () => {
  reset();
  // Undo is never clobbered by a plain notice.
  let undoRan = 0;
  VS.toast("Word deleted.", { label: "Undo", run: () => { undoRan++; } });
  flushAnnounce();
  VS.toast("Note saved.");
  flushAnnounce();
  eq("queue: undo survives plain notice", titleText(), "Word deleted.");
  q(".toast-action").click();
  eq("queue: undo ran", undoRan, 1);
  flushAnnounce();
  eq("queue: plain promoted after undo", titleText(), "Note saved.");
  hideNow();

  // Sticky is never clobbered; queued item promotes on dismiss.
  VS.notify({ kind: "error", sticky: true, id: "s1", title: "Sticky one" });
  flushAnnounce();
  VS.notify({ kind: "info", title: "Waiting info", duration: 9000 });
  flushAnnounce();
  eq("queue: sticky survives info", titleText(), "Sticky one");
  hideNow();
  flushAnnounce();
  eq("queue: info promoted after sticky dismiss", titleText(), "Waiting info");
  hideNow();

  // Transient replaced by higher-or-equal priority transient.
  VS.notify({ kind: "info", title: "Transient info", duration: 9000 });
  VS.notify({ kind: "success", title: "Transient success", duration: 9000 });
  flushAnnounce();
  eq("queue: success replaces info (latest wins)", titleText(), "Transient success");
  hideNow();

  // Overflow cap 3: evict lowest-priority oldest; promotion is priority order.
  VS.notify({ kind: "error", sticky: true, id: "s2", title: "Blocker" });
  flushAnnounce();
  VS.notify({ kind: "info", title: "Q-info-old", duration: 9000 });
  VS.notify({ kind: "warning", title: "Q-warn", duration: 9000 });
  VS.notify({ kind: "success", title: "Q-success", duration: 9000 });
  VS.notify({ kind: "info", title: "Q-info-new", duration: 9000 });   // evicts Q-info-old
  flushAnnounce();
  eq("overflow: blocker still visible", titleText(), "Blocker");
  const seen = [];
  for (let i = 0; i < 5; i++) {
    hideNow();
    flushAnnounce();
    if (!toastEl.classList.contains("is-on")) break;
    seen.push(titleText());
  }
  eq("overflow: promotion order warn>success>info-new, oldest info evicted", seen, ["Q-warn", "Q-success", "Q-info-new"]);
});

/* ── Case 8: freeze-all — dialog slices + hidden ──────────────────── */
runCase("case8 freeze dialog+hidden", () => {
  reset();
  VS.notify({ kind: "success", title: "Freeze me", duration: 1000 });
  flushAnnounce();
  advance(300);
  dialogEl.open = true;
  advance(250);   // slice wake sees the dialog and freezes (remaining ≈450)
  eq("freeze: no timer while dialog open", pendingDelays(), []);
  advance(5000);
  ok("freeze: still on while dialog open", toastEl.classList.contains("is-on"));
  VS.notify({ kind: "info", title: "Queued behind dialog", duration: 9000 });
  flushAnnounce();
  eq("freeze: new notice queued, not shown", titleText(), "Freeze me");
  dialogEl.open = false;
  fireClose();
  advance(449);
  ok("freeze: resumed, on at +449 of remaining", toastEl.classList.contains("is-on"));
  advance(1);
  flushAnnounce();
  eq("freeze: expiry promoted queued info", titleText(), "Queued behind dialog");
  hideNow();

  VS.notify({ kind: "info", title: "Hidden test", duration: 1000 });
  flushAnnounce();
  document.hidden = true;
  fireVisibility();
  advance(5000);
  ok("hidden: frozen while tab hidden", toastEl.classList.contains("is-on"));
  document.hidden = false;
  fireVisibility();
  advance(999);
  ok("hidden: on at 999 after resume", toastEl.classList.contains("is-on"));
  advance(1);
  ok("hidden: expires at remaining", !toastEl.classList.contains("is-on"));
});

/* ── Case 9: pause source set — touch, overlap, hover ceiling ─────── */
runCase("case9 pause sources", () => {
  reset();
  VS.notify({ kind: "success", title: "Touch pause", duration: 1000 });
  flushAnnounce();
  toastEl.dispatch("pointerdown", { pointerType: "touch", bubbles: true });
  eq("touch: timer cleared", pendingDelays(), []);
  advance(5000);
  ok("touch: frozen", toastEl.classList.contains("is-on"));
  toastEl.dispatch("pointerup", { pointerType: "touch", bubbles: true });
  advance(999);
  ok("touch: resumed, on at 999", toastEl.classList.contains("is-on"));
  advance(1);
  ok("touch: expires after release", !toastEl.classList.contains("is-on"));

  VS.notify({ kind: "info", title: "Overlap", duration: 1000 });
  flushAnnounce();
  const dBtn = q(".toast-dismiss");
  toastEl.dispatch("pointerenter", { bubbles: true });
  dBtn.focus();
  toastEl.dispatch("pointerdown", { pointerType: "touch", bubbles: true });
  toastEl.dispatch("pointerleave", { bubbles: true });
  advance(3000);
  ok("overlap: still frozen (focus+touch remain)", toastEl.classList.contains("is-on"));
  dBtn.blur();
  advance(3000);
  ok("overlap: still frozen (touch remains)", toastEl.classList.contains("is-on"));
  toastEl.dispatch("pointerup", { pointerType: "touch", bubbles: true });
  advance(1000);
  ok("overlap: expires when set empties", !toastEl.classList.contains("is-on"));

  VS.notify({ kind: "info", title: "Hover ceiling", duration: 30000 });
  flushAnnounce();
  toastEl.dispatch("pointerenter", { bubbles: true });
  eq("ceiling: hover freezes timer", pendingDelays().filter((d) => d === 250).length, 0);
  advance(9999);
  eq("ceiling: still frozen at 9999 (only ceiling timer)", pendingDelays().filter((d) => d === 250).length, 0);
  advance(1);   // 10s wall: hover source dropped, running resumes
  ok("ceiling: running again after 10s (250ms slice armed)", pendingDelays().indexOf(250) >= 0);
  hideNow();
});

/* ── Case 10: Study≠Undo split ─────────────────────────────────────── */
runCase("case10 study split", () => {
  reset();
  let studied = 0;
  VS.toast("Added 3 words.", { label: "Study", run: () => { studied++; } });
  flushAnnounce();
  eq("study: own notice title", titleText(), "Added 3 words.");
  eq("study: action label", (q(".toast-action") || {}).textContent, "Study");
  ok("study: no has-undo", !document.body.classList.contains("has-undo"));
  fireCtrlZ();
  eq("study: Ctrl+Z inert", studied, 0);
  ok("study: still visible after Ctrl+Z", toastEl.classList.contains("is-on"));
  q(".toast-action").click();
  eq("study: click runs once", studied, 1);
  ok("study: hidden after click", !toastEl.classList.contains("is-on"));

  let undoRan = 0, studyRan = 0;
  VS.toast("Word deleted.", { label: "Undo", run: () => { undoRan++; } });
  VS.toast("Added 2 words.", { label: "Study", run: () => { studyRan++; } });
  flushAnnounce();
  eq("study: queues behind visible Undo (no coalesce)", titleText(), "Word deleted.");
  eq("study: visible action is Undo", (q(".toast-action") || {}).textContent, "Undo");
  q(".toast-action").click();
  eq("study: undo ran, study not yet", [undoRan, studyRan], [1, 0]);
  flushAnnounce();
  eq("study: promoted after undo", titleText(), "Added 2 words.");
  q(".toast-action").click();
  eq("study: runs after promotion", studyRan, 1);
});

/* ── Case 11: seam-hold ────────────────────────────────────────────── */
runCase("case11 seam", () => {
  reset();
  bodyEl.dataset.mode = "activity";
  VS.toast("Note saved.");   // guessed success → dropped in activity
  flushAnnounce();
  ok("seam: success dropped (no card)", !toastEl.classList.contains("is-on"));
  eq("seam: success dropped (no announce)", liveText(), "");
  VS.notify({ kind: "info", title: "Seam info", duration: 9000 });
  flushAnnounce();
  ok("seam: info held (no card)", !toastEl.classList.contains("is-on"));
  VS.notify({ kind: "warning", title: "Seam warn", duration: 9000 });
  flushAnnounce();
  eq("seam: warning immediate in activity", titleText(), "Seam warn");
  hideNow();
  flushAnnounce();
  ok("seam: info still held after warning gone", !toastEl.classList.contains("is-on"));
  bodyEl.dataset.mode = "browse";
  fireModeFlip();
  flushAnnounce();
  eq("seam: info flushed on mode flip", titleText(), "Seam info");
  hideNow();

  bodyEl.dataset.mode = "activity";
  VS.notify({ kind: "info", title: "Old seam info", duration: 9000 });
  advance(61000);
  bodyEl.dataset.mode = "browse";
  fireModeFlip();
  flushAnnounce();
  ok("seam: stale >60s dropped at flush", !toastEl.classList.contains("is-on"));
  bodyEl.dataset.mode = "browse";
});

/* ── Case 12: stamp matrix + compact stamp placement ───────────────── */
runCase("case12 stamps", () => {
  reset();
  const matrix = [
    [{ kind: "success", title: "Word saved", duration: 9000 }, "DONE"],
    [{ kind: "info", title: "Heads up", duration: 9000 }, "NOTE"],
    [{ kind: "warning", title: "Careful here", duration: 9000 }, "WARNING"],
  ];
  matrix.forEach(([spec, word]) => {
    VS.notify(spec);
    flushAnnounce();
    eq("stamp: " + spec.kind + " → " + word, stampText(), word);
    const stEl = q(".toast-stamp");
    ok("stamp readable: no aria-hidden (" + spec.kind + ")", !!stEl && stEl.getAttribute("aria-hidden") === null);
    hideNow();
  });
  VS.notify({ kind: "success", title: "Word saved", duration: 9000 });
  flushAnnounce();
  ok("fix6: announcer has no DONE duplicate", liveText().indexOf("DONE") < 0);
  hideNow();
  VS.toast("Your note is saved.");
  flushAnnounce();
  eq("compact >2w: stamp word present", stampText(), "DONE");
  const st = q(".toast-stamp");
  ok("compact >2w: stamp is inline-start prefix (in head)", !!st && st.parentNode && st.parentNode.classList.contains("toast-head"));
  hideNow();
});

/* ── Case 13: source pins for migrations + zero layout reads ───────── */
runCase("case13 migration pins", () => {
  const read = (rel) => fs.readFileSync(path.join(__dirname, "..", rel), "utf8");
  const appJs = read("assets/js/app.js");
  ok("D1: persist notify exact", appJs.indexOf('title: "Words not saved"') >= 0
    && appJs.indexOf('body: "Your words are here now. Close the app and they are gone."') >= 0
    && appJs.indexOf('label: "Open Backup & export"') >= 0);
  ok("D3: autofill notify exact", read("assets/js/core/autofill.js").indexOf(
    'VS.notify({kind:"info", title:"Word saved", body:"We will add the meaning later. You do not need to do anything."})') >= 0);
  ok("D3: data notify exact", read("assets/js/views/data.js").indexOf(
    'VS.notify({kind:"warning", title:"No words added", body:"Add a word column first."})') >= 0);
  ok("D3: print notify exact", read("assets/js/views/print.js").indexOf(
    'VS.notify({kind:"warning", title:"PDF not made", body:"Your words did not change."') >= 0);
  ok("D4: five reload delays at 6000", (read("assets/js/views/shared.js").match(/ok \? 0 : 6000/g) || []).length === 2
    && (read("assets/js/views/data.js").match(/ok \? 0 : 6000/g) || []).length === 1
    && (read("assets/js/views/transfer.js").match(/ok \? 0 : 6000/g) || []).length === 2);
  ok("D5: backup errorText prefixed", read("assets/js/core/backup.js").indexOf(
    '"Couldn\'t save the backup. Saving was blocked.') >= 0);
  const shared = read("assets/js/views/shared.js");
  ok("FIX2: sentence-fix routes via cardNote", shared.indexOf('VS.cardNote("Sentence fixed') >= 0);
  ok("FIX2: sentence-removed routes via cardNote", shared.indexOf('VS.cardNote("Sentence removed."') >= 0);
  ok("FIX2: meaning-changed routes via cardNote", shared.indexOf('VS.cardNote("Meaning changed."') >= 0);
  ok("FIX2: respell stays VS.toast (reopen clears cardNote)", shared.indexOf('VS.toast(`Changed to') >= 0);
  ok("GATE1: no dismiss-reserve padding rule", read("assets/css/overlays.css").indexOf("has-dismiss") < 0);
  ok("FIX11: overlays print rule present", read("assets/css/overlays.css").indexOf("@media print { .toast { display: none !important; } }") >= 0);
  ok("FIX10: forced-colors primary rule present", read("assets/css/system.css").indexOf(".toast-action-primary { forced-color-adjust: none;") >= 0);
  ok("zero layout reads (offsetWidth) in toast flows", layoutReads === 0);
});

/* ── Case 14: fix patch — aria-label permanence, guessed prefix, seam leak, focus fallback ── */
runCase("case14 fix patch", () => {
  reset();
  VS.notify({ kind: "info", title: "Aria check", duration: 9000 });
  flushAnnounce();
  eq("fix1: aria-label kept on render", toastEl.getAttribute("aria-label"), "Notifications");
  hideNow();
  eq("fix1: aria-label kept after hide", toastEl.getAttribute("aria-label"), "Notifications");

  VS.toast("Couldn't copy here. Use Share, or select the link from a message.");
  flushAnnounce();
  eq("fix3: guessed kind is warning (never error)", toastEl.getAttribute("data-kind"), "warning");
  ok("fix3: no Warning prefix for guessed warning", liveText().indexOf("Warning:") !== 0);
  ok("fix3: guessed announce text intact", liveText().indexOf("Couldn't copy here.") === 0);
  hideNow();

  VS.notify({ kind: "info", title: "Focusable card", duration: 9000 });
  flushAnnounce();
  q(".toast-dismiss").focus();
  VS.toast("Note saved.");   // plain compact replacement: no focusable in new card
  flushAnnounce();
  ok("fix5: focus falls back to #view", document.activeElement === viewEl);
  hideNow();

  bodyEl.dataset.mode = "activity";
  VS.notify({ kind: "info", title: "Seam leak info", duration: 9000 });
  dialogEl.open = true;
  dialogEl.open = false;
  fireClose();
  flushAnnounce();
  ok("fix4: dialog close in activity does not flush seam info", !toastEl.classList.contains("is-on"));
  bodyEl.dataset.mode = "browse";
  fireModeFlip();
  flushAnnounce();
  eq("fix4: mode flip flushes seam info", titleText(), "Seam leak info");
  hideNow();

  const escReasons = [];
  VS.notify({ kind: "info", title: "Esc test", duration: 9000, onDismiss: (r) => escReasons.push(r) });
  flushAnnounce();
  document.activeElement = document.body;
  toastEl.dispatch("keydown", { key: "Escape", bubbles: true });
  ok("fix7: Escape with focus outside is no-op", toastEl.classList.contains("is-on"));
  const escBtn = q(".toast-dismiss");
  escBtn.focus();
  escBtn.dispatch("keydown", { key: "Escape", bubbles: true });
  ok("fix7: Escape with focus inside dismisses", !toastEl.classList.contains("is-on"));
  eq("fix7: Esc reason dismissed", escReasons, ["dismissed"]);
  ok("fix7: focus fallback to #view", document.activeElement === viewEl);

  VS.notify({ kind: "warning", title: "First warn", duration: 9000, action: { label: "Go", run: function () {} } });
  flushAnnounce();
  VS.notify({ kind: "info", title: "Sibling info", duration: 9000, action: { label: "Go sibling", run: function () {} } });
  flushAnnounce();
  eq("fix8: sibling queued behind warning", titleText(), "First warn");
  q(".toast-dismiss").focus();
  q(".toast-dismiss").click();
  flushAnnounce();
  eq("fix8: sibling promoted on dismiss", titleText(), "Sibling info");
  ok("fix8: focus lands on sibling primary", !!q(".toast-action") && document.activeElement === q(".toast-action"));
  hideNow();
});

console.log(failed ? `notify FAILED: ${failed}/${cases}` : `notify OK (${cases} checks)`);
process.exit(failed ? 1 : 0);
