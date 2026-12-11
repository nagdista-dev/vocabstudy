#!/usr/bin/env node
/* tools/tests/test_ai_prompt.js — the prompt sent to an AI follows the learner's
   saved level and spoken dialect, rebuilt at send time.
   ------------------------------------------------------------------
   Regression covered here: the card template used to be a const array
   evaluated once at page load, so the arabic: line kept naming the dialect
   captured then (Modern Standard Arabic for a first-run learner) and never
   followed a later change until reload. The builders must read the current
   settings on every call. Also covered: per-level example caps in the
   parser, and no MSA gloss examples priming every dialect.

       node tools/tests/test_ai_prompt.js        (no dependencies)
   ------------------------------------------------------------------ */
"use strict";
const path = require("path");

const settings = { level: "B1", dialect: "eg" };
global.window = { addEventListener() {} };
global.document = { addEventListener() {} };
/* Load the real registry first: VS.knownSenses/VS.wordKey live in core/vs.js
   and the prompts below must exclude meanings from the real VS.words. */
require(path.join(__dirname, "..", "..", "app", "js", "core", "vs.js"));
global.VS = global.window.VS;
global.VS.store = { settings: () => settings };
global.VS.importer = { TYPES: ["Noun", "Verb", "Adjective", "Adverb", "Phrase", "Phrasal Verb", "Idiom"] };
global.VS.icon = () => "";
require(path.join(__dirname, "..", "..", "app", "js", "core", "learner-profile.js"));
require(path.join(__dirname, "..", "..", "app", "js", "core", "ai-prompt.js"));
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
lacks(p, "every block is a genuinely different meaning", "topic builder unchanged by the known-meanings check");

// From-Arabic prompt keeps the learner's spoken Arabic as written.
p = VS.aiPromptArabic(["عايز أروح"]);
has(p, "as I wrote it", "arabic input kept as written");
has(p, "do not rewrite it into fusha", "no fusha rewrite instruction");
lacks(p, "every block is a genuinely different meaning", "arabic builder unchanged by the known-meanings check");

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

// Parser language gate: an Arabic-script mistakeWhy or memory hook is dropped
// (the trap/card itself is kept); English explanations stay.
settings.level = "B1";
settings.dialect = "eg";
const arabicWhyCard = VS.parseAiWord([
  "word: depend",
  "definition: to rely on someone or something",
  "wrong: It depends of the weather.",
  "right: It depends on the weather.",
  "why: «يعتمد على» is on, never of",
].join("\n"));
ok(!arabicWhyCard.mistakeWhy, "parser drops an Arabic-script mistakeWhy");
ok(arabicWhyCard.mistakeWrong === "It depends of the weather." && arabicWhyCard.mistakeRight === "It depends on the weather.",
  "parser keeps the trap sentences when mistakeWhy is dropped");
const englishWhyCard = VS.parseAiWord([
  "word: depend",
  "definition: to rely on someone or something",
  "wrong: It depends of the weather.",
  "right: It depends on the weather.",
  "why: Always depend on — never of, from or at.",
].join("\n"));
ok(englishWhyCard.mistakeWhy === "Always depend on — never of, from or at.", "parser keeps an English mistakeWhy");
const arabicMemoryCard = VS.parseAiWord([
  "word: depend",
  "definition: to rely on someone or something",
  "memory: تذكرها كصورة",
].join("\n"));
ok(!arabicMemoryCard.memory && arabicMemoryCard.word === "depend", "parser drops an Arabic-script memory hook, keeps the card");
const arabicMistakeCard = VS.parseAiWord([
  "word: depend",
  "definition: to rely on someone or something",
  "mistake: «يعتمد على»",
].join("\n"));
ok(!arabicMistakeCard.mistakeWhy, "parser drops Arabic-script why from the cleanMistake path");

// Display labels are English only: the level chip names the dialect in English.
const chip = String(VS.levelPick());
ok(chip.includes("Egyptian Arabic"), "level chip shows the English dialect name");
ok(!chip.includes('lang="ar"'), "level chip carries no lang=ar");

// No profile chosen yet: builders never throw (every sending surface gates
// on the profile, so this is preview-only).
settings.level = "";
settings.dialect = "";
ok(typeof VS.aiPrompt({ word: "deliver" }) === "string", "unset profile: aiPrompt still builds");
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

// Known meanings ride along in a new-meaning prompt (bank/بنك already stored):
// the AI is asked only for a DIFFERENT meaning, never the unqualified list.
VS.words = [{ id: "bank", word: "bank", sense: "financial institution", arabic: "بنك", definition: "a business that keeps or borrows money", type: "Noun" }];
VS.byId = { bank: VS.words[0] };
settings.level = "B1";
settings.dialect = "eg";
const knownBank = VS.knownSenses("bank");
p = VS.aiPrompt({ word: "bank", known: knownBank });
has(p, "بنك", "single+known carries the known arabic");
has(p, "financial institution", "single+known carries the known sense");
has(p, "DIFFERENT", "single+known asks for a DIFFERENT meaning");
has(p, "do not repeat or paraphrase", "single+known forbids paraphrases");
has(p, "every block is a genuinely different meaning", "silent check (4) on rewordings (single+known)");
lacks(p, "each common meaning", "single+known drops the unqualified solicitation");
ok(("https://chatgpt.com/?q=" + encodeURIComponent(p)).length < 6000,
  "single+known encoded prompt fits the chat URL limit");

// Worst-case known senses (long arabic, ~60-char sense, long definition):
// the rendered block caps at ~900 chars (definitions dropped first, then
// trailing entries) so the encoded URL still fits.
const longKnown = [0, 1, 2].map(() => ({
  arabic: "بنك ".repeat(80).trim(),
  sense: "financial institution ".repeat(4).trim().slice(0, 60),
  definition: "a business that keeps or borrows money ".repeat(6).trim(),
}));
p = VS.aiPrompt({ word: "bank", known: longKnown });
ok(("https://chatgpt.com/?q=" + encodeURIComponent(p)).length < 6000,
  "single+known worst-case encoded prompt fits the chat URL limit");

// Refresh intent forces the fixed one-block prompt, exclusion or not.
p = VS.aiPrompt({ word: "bank", known: knownBank }, { intent: "refresh" });
has(p, "exactly ONE block", "refresh with empty pin fields stays one-block");
lacks(p, "DIFFERENT", "refresh carries no exclusion instruction");
lacks(p, "already know these meanings", "refresh carries no known block");
lacks(p, "already known", "refresh carries no known-meaning silent check");
lacks(p, "borrows money", "refresh does not leak the known definition");

// A pin (arabic/context/sense) wins by omission: no exclusion block at all.
p = VS.aiPrompt({ word: "bank", arabic: "بنك", known: knownBank });
has(p, "exactly ONE block", "pinned single stays one-block");
lacks(p, "DIFFERENT", "pinned single carries no exclusion instruction");
lacks(p, "borrows money", "pinned single does not leak the known definition");

// Many: the known block is separate from the met block, and only for words
// that carry known senses (play has none here).
p = VS.aiPromptMany(["bank", "play"], [], [], [knownBank, []]);
has(p, "I already know these meanings", "many renders the known block");
has(p, "بنك", "many known block carries the known arabic");
has(p, "financial institution", "many known block carries the known sense");
has(p, "- bank: بنك (financial institution)", "many known lines carry the headword");
has(p, "different blocks must be genuinely different meanings, not rewordings of one meaning", "many forbids reworded blocks");
has(p, "every block is a genuinely different meaning", "silent check (4) on rewordings (many)");
lacks(p, "I met some of them in these sentences", "many known block is separate from the met block");
lacks(p, "never give the same Arabic word for two different meanings", "many drops the old same-Arabic rule");
// A pinned word in the many prompt gets no known line.
p = VS.aiPromptMany(["bank"], ["I went to the bank to deposit money."], [], [knownBank]);
lacks(p, "I already know these meanings", "many pinned word gets no known block");
lacks(p, "borrows money", "many pinned word does not leak the known definition");

// Split safety net: views/shared.js's AI actions call the prompt builders
// in core/ai-prompt.js. A bare aiPrompt() call there once shipped dead
// (ReferenceError) while this harness stayed green, because it never
// loaded shared.js. Load it and invoke the ai-copy action for real.
require(path.join(__dirname, "..", "..", "app", "js", "views", "shared.js"));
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
  // Refresh of a populated twin: fix-the-card wording only — no known/exclusion
  // block leaks in even though VS.words holds the same meaning.
  VS.byId = { w1: { id: "w1", word: "deliver" }, bank: { id: "bank", word: "bank", sense: "financial institution", arabic: "بنك", definition: "a business that keeps or borrows money", type: "Noun" } };
  try {
    await VS.actions["ai-copy"]({ dataset: { id: "bank" } });
    ok(copied.includes("bank") && copied.includes("exactly ONE block"), "ai-copy refresh of a twin stays one-block");
    ok(!copied.includes("DIFFERENT") && !copied.includes("already know these meanings") && !copied.includes("borrows money"),
      "ai-copy refresh of a twin carries no exclusion text");
  } catch (e) { ok(false, "ai-copy refresh of a twin stays one-block (" + e.message + ")"); }
  try {
    VS.actions["ai-fill-open"]({ dataset: { id: "bank", to: "chatgpt" } });
    ok(opened.includes("bank") && opened.includes("exactly ONE block"), "ai-fill-open refresh of a twin stays one-block");
    ok(!opened.includes("DIFFERENT") && !opened.includes("already know these meanings") && !opened.includes("borrows money"),
      "ai-fill-open refresh of a twin carries no exclusion text");
  } catch (e) { ok(false, "ai-fill-open refresh of a twin stays one-block (" + e.message + ")"); }
  console.log(failed ? `ai-prompt FAILED: ${failed}/${cases}` : `ai-prompt OK (${cases} checks)`);
  process.exit(failed ? 1 : 0);
})();
