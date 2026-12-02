/* core/pair-parse.js — the AI's comparison of two confusing words → fields.
   ------------------------------------------------------------------
   The learner types two words they mix up (affect / effect) and pastes
   the AI's answer. Labelled lines (or JSON) become difference, aWhen,
   aExample, bWhen, bExample, trap, wrong, right and memory. Labels
   ignore case and take _, space or - as one separator; the learner's
   words may replace "first"/"second" ("When to use affect:").
   ------------------------------------------------------------------ */
(function () {
  "use strict";

  const VS = (window.VS = window.VS || {});
  const FIELDS = ["difference", "aWhen", "aExample", "bWhen", "bExample", "trap", "wrong", "right", "memory"];

  const empty = () => {
    const out = {};
    FIELDS.forEach((k) => { out[k] = ""; });
    out.found = [];
    return out;
  };

  /** A label as one key: case, quotes, markdown, _ - : all stop mattering. */
  const labelKey = (s) => String(s == null ? "" : s)
    .toLowerCase()
    .replace(/[*_`#“”‘’"«»]/g, " ")
    .replace(/[‐‑‒–—−-]/g, " ")
    .replace(/[:：]/g, " ")
    .replace(/[^\w\u00C0-\u024F\u0600-\u06FF ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const ALIASES = {
    difference: ["difference", "the difference", "key difference", "main difference"],
    aWhen: ["first when", "when first", "when to use first", "first word when"],
    aExample: ["first example", "example first", "example 1"],
    bWhen: ["second when", "when second", "when to use second", "second word when"],
    bExample: ["second example", "example second", "example 2"],
    trap: ["trap", "common trap", "common mistake", "the mistake", "mistake"],
    wrong: ["wrong", "wrong sentence", "incorrect", "incorrect sentence"],
    right: ["right", "right sentence", "correct", "correct sentence"],
    memory: ["memory", "memory hook", "memory trick", "mnemonic"],
  };

  /** Every label this answer may use → its field. */
  const labelMap = (first, second) => {
    const map = {};
    const add = (label, field) => { const k = labelKey(label); if (k && !map[k]) map[k] = field; };
    Object.keys(ALIASES).forEach((f) => ALIASES[f].forEach((a) => add(a, f)));
    [first, second].forEach((word, i) => {
      const tokens = i ? ["second", "2", word] : ["first", word];
      const when = i ? "bWhen" : "aWhen", example = i ? "bExample" : "aExample";
      tokens.forEach((tok) => {
        if (!tok) return;
        add(tok + " when", when);
        add("when " + tok, when);
        add("when to use " + tok, when);
        add("when to use the " + tok, when);
        add("when to use " + tok + " word", when);
        add("when to use the " + tok + " word", when);
        add("use " + tok + " when", when);
        add("use the " + tok + " word when", when);
        add("how to use " + tok, when);
        add(tok + " word when", when);
        add(tok + " example", example);
        add("example " + tok, example);
        add("example with " + tok, example);
        add("example with the " + tok, example);
        add("example with " + tok + " word", example);
        add("example with the " + tok + " word", example);
        add("example for " + tok, example);
        add("an example with " + tok, example);
        add("an example with the " + tok, example);
        add("an example with the " + tok + " word", example);
        add("example sentence with " + tok, example);
      });
    });
    return map;
  };

  const fieldOf = (label, map) => {
    const k = labelKey(label);
    return k ? map[k] || (/^(?:(?:the|key|main) )?difference between /.test(k) ? "difference" : null) : null;
  };

  /** Strip only quotes that wrap the whole value, so "Affect" is a verb keeps its quote. */
  const unquote = (s) => {
    const q = (c) => "\"“”‘’'«»".indexOf(c) >= 0;
    let a = 0, b = s.length;
    while (a < b && q(s[a]) && q(s[b - 1])) { a++; b--; }
    return s.slice(a, b).trim();
  };

  /** A value: no markdown, wrapping quotes or bullet, and no empty placeholder. */
  const clean = (v) => {
    let s = unquote(String(v == null ? "" : v).replace(/\*\*|`/g, "").trim()).replace(/^[-–—•*]\s*/, "").trim();
    s = unquote(s).replace(/\s+/g, " ");
    return /^(?:—|–|-|n\/a|none|null|nil|<.*>)\.?$/i.test(s) ? "" : s;
  };

  /** A JSON object (or the first object of an array) → raw fields. */
  const readJson = (text, map) => {
    const take = (obj) => {
      const out = {};
      if (!obj || typeof obj !== "object" || Array.isArray(obj)) return out;
      Object.keys(obj).forEach((k) => {
        const field = fieldOf(k, map);
        const v = obj[k];
        if (!field || out[field] || v == null || typeof v === "object") return;
        out[field] = String(v);
      });
      return out;
    };
    const slice = (a, b) => {
      if (a < 0 || b <= a) return null;
      try {
        const x = JSON.parse(text.slice(a, b + 1));
        const list = Array.isArray(x) ? x : [x];
        for (let i = 0; i < list.length; i++) {
          const got = take(list[i]);
          if (Object.keys(got).length) return got;
        }
      } catch (e) { /* not JSON: the lines below */ }
      return null;
    };
    return slice(text.indexOf("{"), text.lastIndexOf("}")) || slice(text.indexOf("["), text.lastIndexOf("]"));
  };

  /** A line the AI says to the learner, not about the words. */
  const CLOSING = /^(?:i )?(?:hope (?:this|that|it) helps|hope you find|let me know|feel free|would you like|if you(?:'|’)d like|good luck|happy learning|keep practi[cs]ing)\b/i;

  /** "label: value" lines, headings, and the lines that continue a value. */
  const readLines = (text, map) => {
    const out = {};
    let cur = null;
    text.split(/\r?\n/).forEach((raw) => {
      let line = raw.trim();
      const heading = /^#{1,6}(?:\s+|$)/.test(line);
      if (heading) line = line.replace(/^#{1,6}\s*/, "");
      line = line.replace(/^(?:[-*•–—]|\d+[.)])\s+/, "");
      const bold = /^\*\*[^*]+\*\*\s*[:：]?\s*$/.test(line);
      line = line.replace(/\*\*|`/g, "").trim();
      if (!line || /^[-–—•*]$/.test(line) || /^[-*_]{3,}$/.test(line)) return;
      if (CLOSING.test(line)) { cur = null; return; }
      const m = /^([^:：]{1,80})[:：]\s*(.*)$/.exec(line);
      let key = m ? fieldOf(m[1], map) : null;
      let rest = key ? m[2].trim() : "";
      if (!key) { key = fieldOf(line, map); rest = ""; }
      if (key) {
        cur = out[key] ? null : key;
        if (cur && rest) out[cur] = rest;
        return;
      }
      if (heading || bold) { cur = null; return; }
      if (cur) out[cur] = out[cur] ? out[cur] + " " + line : line;
    });
    return out;
  };

  /** The AI's answer → the nine fields plus found[]. The two words only
      help recognise labels such as "When to use affect:". */
  VS.parsePairAnswer = function (text, firstWord, secondWord) {
    const out = empty();
    try {
      const t = String(text == null ? "" : text).replace(/^\s*```[^\n]*$/gm, "").trim();
      if (!t) return out;
      const map = labelMap(firstWord, secondWord);
      const raw = readJson(t, map) || readLines(t, map);
      FIELDS.forEach((k) => {
        const v = clean(raw[k]);
        if (v) { out[k] = v; out.found.push(k); }
      });
    } catch (e) { /* odd input never breaks the form */ }
    return out;
  };
})();
