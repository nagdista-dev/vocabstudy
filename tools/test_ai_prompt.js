#!/usr/bin/env node
/* tools/test_ai_prompt.js — the prompt sent to an AI follows the learner's
   saved level and spoken dialect, rebuilt at send time.
   ------------------------------------------------------------------
   Regression covered here: the card template used to be a const array
   evaluated once at page load, so the arabic: line kept naming the dialect
   captured then (Modern Standard Arabic for a first-run learner) and never
   followed a later change until reload. The builders must read the current
   settings on every call. Also covered: per-level example caps in the
   parser, and no MSA gloss examples priming every dialect.

       node tools/test_ai_prompt.js        (no dependencies)
   ------------------------------------------------------------------ */
"use strict";
const path = require("path");

const settings = { level: "B1", dialect: "eg" };
global.window = {
  VS: {
    store: { settings: () => settings },
    importer: { TYPES: ["Noun", "Verb", "Adjective", "Adverb", "Phrase", "Phrasal Verb", "Idiom"] },
    parseTags: (s) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean),
    cleanMistake: () => null,
    raw: (s) => s,
    escape: (s) => s,
  },
  addEventListener() {},
};
global.VS = global.window.VS;
global.document = { addEventListener() {} };
global.window.VS.html = (parts, ...vals) => parts.reduce((a, p, i) => a + p + (i > 0 ? String(vals[i - 1] ?? "") : ""), "");
global.window.VS.icon = () => "";
require(path.join(__dirname, "..", "assets", "js", "core", "learner-profile.js"));
require(path.join(__dirname, "..", "assets", "js", "core", "ai-prompt.js"));
const VS = global.window.VS;

let failed = 0;
let cases = 0;
const ok = (cond, what) => { cases++; if (!cond) { failed++; console.log("  FAIL " + what); } };
const has = (text, needle, what) => ok(text.includes(needle), what + " — missing: " + JSON.stringify(needle));
const lacks = (text, needle, what) => ok(!text.includes(needle), what + " — should not contain: " + JSON.stringify(needle));

// B1 + Egyptian: level rules, spoken anchors, word's-own-level line.
let p = VS.aiPrompt({ word: "deliver" });
has(p, "CEFR level B1", "B1 in learner line");
has(p, "at most 12 words", "B1 definition cap in template");
has(p, "14 words or fewer, at B1 grammar", "B1 example cap in template");
has(p, "عايز", "Egyptian anchor want");
has(p, "دلوقتي", "Egyptian anchor now");
has(p, "أوي", "Egyptian anchor very");
has(p, "not my level", "level: line is the word's own level");
lacks(p, "يلعب", "no MSA play gloss example");
lacks(p, "يعزف", "no MSA play gloss example");

// Change settings mid-session: the NEXT prompt must follow, no reload.
settings.level = "A2";
settings.dialect = "ma";
p = VS.aiPrompt({ word: "deliver" });
has(p, "CEFR level A2", "A2 after change");
has(p, "10 words or fewer, at A2 grammar", "A2 example cap after change");
has(p, "Moroccan Arabic", "Moroccan dialect after change");
has(p, "بغيت", "Moroccan anchor want");
has(p, "دابا", "Moroccan anchor now");
has(p, "بزاف", "Moroccan anchor very");
lacks(p, "عايز", "Egyptian anchors gone after change");

// A1: identifying phrase, no passive, gated extras.
settings.level = "A1";
settings.dialect = "eg";
p = VS.aiPrompt({ word: "water" });
has(p, "You drink it.", "A1 identifying-phrase definition");
has(p, "8 words or fewer, at A1 grammar", "A1 example cap");
has(p, "present simple only", "A1 grammar rule");
has(p, "up to 2 very common synonyms", "A1 synonyms gated");

// C2: no stifling caps, but register still named.
settings.level = "C2";
settings.dialect = "sa";
p = VS.aiPrompt({ word: "resilient" });
has(p, "native-like", "C2 natural usage rule");
has(p, "أبغى", "Saudi anchor want");
has(p, "مرة", "Saudi anchor very");

// MSA choice: clear simple MSA, no dialect anchors.
settings.level = "B2";
settings.dialect = "msa";
p = VS.aiPrompt({ word: "deliver" });
has(p, "clear, simple Modern Standard Arabic", "MSA arabic line");
lacks(p, "Spoken anchors", "no anchors for MSA");

// Topic prompt caps the chosen words at the learner's level.
settings.level = "A2";
settings.dialect = "eg";
p = VS.aiPromptTopic("travel", 10);
has(p, "CEFR A2 or easier", "topic words capped at learner level");

// From-Arabic prompt keeps the learner's spoken Arabic as written.
p = VS.aiPromptArabic(["عايز أروح"]);
has(p, "as I wrote it", "arabic input kept as written");
has(p, "do not rewrite it into fusha", "no fusha rewrite instruction");

// Parser: per-level example ceiling (prompt caps + slack), drop beyond it.
settings.level = "A1";
settings.dialect = "eg";
const long13 = "word: cat\nexample: " + Array(13).fill("word").join(" ") + "\ndefinition: an animal";
ok(!VS.parseAiWord(long13).example, "A1 parser drops a 13-word example");
const short7 = "word: cat\nexample: " + Array(7).fill("word").join(" ") + "\ndefinition: an animal";
ok(!!VS.parseAiWord(short7).example, "A1 parser keeps a 7-word example");
settings.level = "C2";
ok(!!VS.parseAiWord(long13).example, "C2 parser keeps the same 13-word example");

// Parser boundaries: exactly at the cap is kept, one word over is dropped.
const ex = (n) => "word: cat\nexample: " + Array(n).fill("word").join(" ") + "\ndefinition: an animal";
settings.level = "A1";
ok(!!VS.parseAiWord(ex(10)).example, "A1 parser keeps a 10-word example (at cap)");
ok(!VS.parseAiWord(ex(11)).example, "A1 parser drops an 11-word example (over cap)");
settings.level = "B1";
ok(!!VS.parseAiWord(ex(16)).example, "B1 parser keeps a 16-word example (at cap)");
ok(!VS.parseAiWord(ex(17)).example, "B1 parser drops a 17-word example (over cap)");

// No profile chosen yet: builders never throw; the dialect line stays empty
// (every sending surface gates on the profile, so this is preview-only).
settings.level = "";
settings.dialect = "";
ok(typeof VS.aiPrompt({ word: "deliver" }) === "string", "unset profile: aiPrompt still builds");
ok(VS.aiDialectLine() === "", "unset profile: no dialect line invented");
ok(VS.levelProfile() === null, "unset profile: no level profile invented");

// Anchorless dialect (Yemeni): the honest generic fallback, no invented anchors.
settings.level = "B1";
settings.dialect = "ye";
p = VS.aiPrompt({ word: "deliver" });
has(p, "Yemeni Arabic", "Yemeni dialect named");
has(p, "clearest everyday Arabic word", "anchorless dialect falls back to clearest everyday word");
lacks(p, "Spoken anchors", "no invented anchors for Yemeni");

// A country taught in simple MSA (Somalia) gets the MSA line, not a dialect one.
settings.dialect = "so";
p = VS.aiPrompt({ word: "deliver" });
has(p, "clear, simple Modern Standard Arabic", "Somalia uses the simple-MSA line");

// A single-word prompt stays inside the chat URL limit as aiOpen measures
// it: the full sent URL (base + ?q= + percent-encoded prompt) against 6000.
settings.level = "B1";
settings.dialect = "eg";
ok(("https://chatgpt.com/?q=" + encodeURIComponent(VS.aiPrompt({ word: "deliver" }))).length < 6000,
  "single-word prompt encoded fits the chat URL limit");

// Split safety net: views/shared.js's AI actions call the prompt builders
// in core/ai-prompt.js. A bare aiPrompt() call there once shipped dead
// (ReferenceError) while this harness stayed green, because it never
// loaded shared.js. Load it and invoke the ai-copy action for real.
require(path.join(__dirname, "..", "assets", "js", "views", "shared.js"));
VS.byId = { w1: { id: "w1", word: "deliver" } };
(async () => {
  let copied = "", opened = "";
  VS.copyWithFeedback = async (text) => { copied = text; };
  VS.aiOpen = (to, text) => { opened = text; };
  try {
    await VS.actions["ai-copy"]({ dataset: { id: "w1" } });
    ok(copied.includes("deliver"), "ai-copy action builds its prompt via core/ai-prompt.js");
  } catch (e) { ok(false, "ai-copy action builds its prompt via core/ai-prompt.js (" + e.message + ")"); }
  try {
    VS.actions["ai-fill-open"]({ dataset: { id: "w1", to: "chatgpt" } });
    ok(opened.includes("deliver"), "ai-fill-open action builds its prompt via core/ai-prompt.js");
  } catch (e) { ok(false, "ai-fill-open action builds its prompt via core/ai-prompt.js (" + e.message + ")"); }
  console.log(failed ? `ai-prompt FAILED: ${failed}/${cases}` : `ai-prompt OK (${cases} checks)`);
  process.exit(failed ? 1 : 0);
})();
