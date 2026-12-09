/* core/ai-prompt.js — AI prompt builders and answer parsers.
   ------------------------------------------------------------------
   Every AI answer is a stack of complete word cards — one per meaning
   (cardLines below). The learner copies a prompt into any AI chat and
   pastes the answer back; the parsers keep only fields that pass the
   same checks as typing. Prompts are built fresh on every call so the
   level/dialect lines follow the learner's saved choices (core/
   learner-profile.js). This file was views/shared.js lines 289-521
   before the 2026-12-09 split; the copy/paste UI stayed in shared.js.
   ------------------------------------------------------------------ */
(function () {
  "use strict";

  /* Every AI answer is a stack of complete word cards — one per meaning.
     The same lines serve one word and many, so a learner who learns one
     prompt has learned them all.
     Built fresh for every prompt, never cached: the level and dialect lines
     are baked from the learner's saved choices, and a template built once at
     page load kept sending the first dialect the learner ever picked (or
     Modern Standard Arabic for a first-run learner) until the next reload.
     The caps and the level-gated fields ride inside the lines themselves,
     where the writing happens. */
  const cardLines = () => {
    const p = VS.levelProfile();
    const lv = VS.levelCode() || "B1";
    const defMax = p ? p.defMax : 12;
    const exMax = p ? p.exMax : 14;
    const low = lv === "A1" || lv === "A2";   // below B1 the extras fire noise, not help
    return [
      "word: <the English base form>",
      "sense: <2–4 English words naming THIS meaning — REQUIRED, never blank and never just the part of speech. E.g. games and sport, music>",
      VS.aiArabicLine(),
      lv === "A1"
        ? "definition: <one identifying phrase, " + defMax + " words or fewer, using only words I already know (You drink it.)>"
        : "definition: <one simple English definition, " + defMax + " words or fewer, using only " + lv + "-or-easier words — learner-dictionary style>",
      "example: <one natural example sentence, " + exMax + " words or fewer, at " + lv + " grammar, that uses the word in THIS meaning>",
      "type: <Noun, Verb, Adjective, Adverb, Phrase, Phrasal Verb or Idiom>",
      "level: <the CEFR level of THIS word itself: A1, A2, B1, B2, C1 or C2 — not my level>",
      "ipa: <American English IPA inside /slashes/>",
      low
        ? "synonyms: <up to 2 very common synonyms at or below my level, comma-separated, or — if none>"
        : "synonyms: <up to 3 words with the same meaning, comma-separated, or —>",
      low
        ? "antonyms: <1 very common opposite everyone knows, or —>"
        : "antonyms: <up to 3 opposites, comma-separated, or —>",
      "goes with: <up to 3 natural word partners for THIS meaning (play the piano), comma-separated, or —>",
      "memory: <a short memory hook in English, 12 words or fewer, that ties this meaning to the word, or —>",
      low
        ? "# one mistake Arab learners often make with THIS meaning at my level — only if it is real and specific; otherwise — for all three:"
        : "# one mistake Arab learners often make with THIS meaning — only when it is real and specific; otherwise — for all three:",
      "wrong: <the wrong sentence, or —>",
      "right: <the correct sentence, or —>",
      "why: <one short line in English explaining the rule, or —>",
    ];
  };
  const answerShape = () => {
    const lv = VS.levelCode() || "B1";
    return [
      "",
      "Put ALL the blocks inside ONE markdown code block (```markdown … ```) so I can copy it in one tap — nothing outside it.",
      "Each block has exactly these lines, with a blank line between blocks. Every line is in English except the arabic: line — including the memory hook and the mistake's why:",
      ...cardLines(),
      "",
      "Before sending, silently check every block and rewrite any that fail: (1) " + VS.dialectCheck() +
        "; (2) definition and example stay within the " + lv + " limits above, and the example uses THIS meaning; " +
        "(3) sense: names THIS meaning and level: is this word's own level. If a block fails, fix it before you reply — no explanation, just the code block.",
    ];
  };

  function aiPrompt(w) {
    const fixed = !!(w.context || w.arabic || w.sense);
    const head = [
      VS.aiLearnerLine() + " Help me with the English word “" + w.word + "”" + (w.sense ? " (" + w.sense + ")" : "") + ".",
      w.context ? "I met it in this sentence: “" + w.context + "” — use THAT meaning." : "",
      w.arabic ? "My current Arabic meaning is: " + w.arabic + " — keep this meaning; fix the Arabic if it is wrong." : "",
      w.sense ? "My label for this meaning is: " + w.sense + "." : "",
    ].filter(Boolean).join("\n");
    return [head, "",
      fixed
        ? "Give exactly ONE block — this one meaning only. Do not add other meanings."
        : "Give each common meaning of “" + w.word + "” its own block — up to 4. Example: play (games and sport) is one block; play (music) is another. Skip rare meanings. If it has one common meaning, one block only.",
      ...answerShape()].join("\n");
  }
  VS.aiPrompt = aiPrompt;

  /** Several words I already know I want — with the sentences they were
      met in and the Arabic meanings the learner already knows. */
  VS.aiPromptMany = (words, contexts, arabics) => {
    const met = words.map((word, i) => {
      const c = (contexts || [])[i];
      const ar = (arabics || [])[i];
      if (!c && !ar) return "";
      return "- " + word + (c ? ": “" + c + "”" : "") + (ar ? " — the meaning I know: " + ar : "");
    }).filter(Boolean);
    return [VS.aiLearnerLine() + " For EACH of these English words, give a complete word card:", words.join(", "),
      ...(met.length ? ["", "I met some of them in these sentences, and I know some in Arabic — use THAT meaning for those words:", ...met] : []),
      "",
      "One block per word. If a word has two very common, clearly different meanings (like play: games and sport / play: music), give it two blocks — no more than two per word, each with its own sense and arabic. When I give a sentence or an Arabic meaning, use THAT meaning only. The arabic: line of each block must follow the template line exactly — my spoken dialect, or clear simple Modern Standard Arabic if that is what I chose — and never give the same Arabic word for two different meanings.",
      ...answerShape()].join("\n");
  };
  /** The most useful words about a topic, at a level. The level caps the
      words themselves here, not just the writing: an A2 learner asking for
      travel words needs A2 travel words, not C1 words defined simply. */
  VS.aiPromptTopic = (topic, n) => [
    VS.aiLearnerLine() + " Choose the " + n + " most useful English words and phrases about “" + topic + "” for my level.",
    "Every word you choose must be CEFR " + (VS.levelCode() || "B1") + " or easier — never above my level, unless the topic has no word at my level for something people there really need (then, and only then, take the common word everyone uses). Pick the words people really use in that situation. One block per word, with the meaning that fits this topic:",
    ...answerShape()].join("\n");
  /** Arabic I know → the natural English for it. */
  VS.aiPromptArabic = (arabic) => [
    VS.aiLearnerLine() + " For EACH Arabic word or phrase below, give the most natural English word or phrase with that meaning.",
    "One block per Arabic item. Keep my Arabic in the “arabic” line as I wrote it (keep the short phrase that carries this meaning if I wrote a whole sentence) — I may have written it in my own spoken dialect; do not rewrite it into fusha. The “sense” line names the English meaning, and the English word must be one a learner at my level can use.",
    arabic.join("\n"),
    ...answerShape()].join("\n");
  /**
   * The AI's answer for several words → [{ word, arabic, … }].
   * Reads a JSON array (or { meanings: [] }), or "key: value" blocks
   * (a new "word:" line starts a new block).
   */
  VS.parseAiWords = function (text) {
    const t = String(text || "").replace(/```[a-z]*\n?/gi, "").trim();
    if (!t) return [];
    const a = t.indexOf("["), b = t.lastIndexOf("]");
    if (a >= 0 && b > a) {
      try {
        const arr = JSON.parse(t.slice(a, b + 1));
        if (Array.isArray(arr)) return arr.map((o) => VS.parseAiWord(JSON.stringify(o))).filter((o) => o.word);
      } catch (e) { /* not JSON: read the lines */ }
    }
    const oa = t.indexOf("{"), ob = t.lastIndexOf("}");
    if (oa >= 0 && ob > oa) {
      try {
        const o = JSON.parse(t.slice(oa, ob + 1));
        const arr = Array.isArray(o.meanings) ? o.meanings : Array.isArray(o.words) ? o.words : null;
        if (arr) return arr.map((x) => VS.parseAiWord(JSON.stringify(x))).filter((x) => x.word);
      } catch (e) { /* not JSON: read the lines */ }
    }
    const blocks = [];
    let cur = [];
    const isWordLine = (line) => /^\s*[-*•]?\s*\**\s*(word|headword)\s*\**\s*[:：]/i.test(line);
    t.split(/\r?\n/).forEach((line) => {
      if (isWordLine(line) && cur.some(isWordLine)) { blocks.push(cur); cur = []; }
      cur.push(line);
    });
    blocks.push(cur);
    return blocks.map((lines) => VS.parseAiWord(lines.join("\n"))).filter((o) => o.word || o.arabic || o.definition);
  };
  const AI_KEYS = {
    word: "word", headword: "word", arabic: "arabic", "arabic meaning": "arabic", meaning: "arabic", "المعنى": "arabic", "عربي": "arabic",
    sense: "sense", "sense label": "sense", "meaning label": "sense",
    definition: "definition", "english definition": "definition", example: "example", "example sentence": "example",
    type: "type", "part of speech": "type", pos: "type", level: "level", cefr: "level", "cefr level": "level",
    ipa: "ipa", pronunciation: "ipa", synonyms: "synonyms", "similar words": "synonyms", similar: "synonyms",
    antonyms: "antonyms", antonym: "antonyms", opposites: "antonyms", "opposite words": "antonyms", opposite: "antonyms",
    "goes with": "goes", collocations: "goes", collocation: "goes", "word partners": "goes", partners: "goes",
    memory: "memory", "memory hook": "memory", "memory trick": "memory", mnemonic: "memory", note: "memory",
    mistake: "mistake", "mistake to avoid": "mistake", "common mistake": "mistake", error: "mistake",
    wrong: "mistakeWrong", "wrong sentence": "mistakeWrong", right: "mistakeRight", "right sentence": "mistakeRight", correct: "mistakeRight",
    why: "mistakeWhy", reason: "mistakeWhy", rule: "mistakeWhy", explanation: "mistakeWhy",
    context: "context", sentence: "context", "where i met it": "context",
  };
  const AI_NONE = /^(?:—|–|-|n\/?a|none|null|nil|nothing|لا يوجد|لا|غير متاح|<.*>)$/i;

  /**
   * A short sense label made from a definition, for answers that skip the
   * sense line: the first clause, at most five words, without the article or
   * the "to" that starts a learner definition.
   */
  VS.senseFrom = function (definition) {
    const first = String(definition || "").split(/[.;:,—–(]/)[0].trim();
    let words = first.split(/\s+/).filter(Boolean);
    while (words.length && /^(?:to|a|an|the|be|being|someone|something)$/i.test(words[0])) words.shift();
    // "leave someone or something behind" is a definition, not a sense:
    // take the filler out, keep the four words that still say the meaning.
    words = words.join(" ")
      .replace(/\b(?:someone|something)\b(?:\s+or\s+(?:someone|something))?/gi, " ")
      .split(/\s+/).filter(Boolean).slice(0, 4);
    while (words.length > 1 && /^(?:so|that|which|who|it|to|with|from|of|in|on|at|for|about|by|than|without|into|through|during|before|after|over|under|between|around)$/i.test(words[words.length - 1])) words.pop();
    return words.join(" ").replace(/[^\w' -]+$/g, "").toLowerCase();
  };
  /* Hard ceiling for an example sentence, per learner level: the prompt asks
     for stricter caps (LEVEL_PROFILE in core/learner-profile.js); these are the prompt cap plus a
     couple of words of slack, enforced when an AI answer is read back. */
  VS.exampleCaps = { A1: 10, A2: 12, B1: 16, B2: 18, C1: 22, C2: 26 };
  /** The AI's answer → { field: value } (only fields that look right). */
  VS.parseAiWord = function (text, opts) {
    let t = String(text || "").replace(/```[a-z]*\n?/gi, "").trim();
    const raw = {};
    let json = null;
    try { json = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); } catch (e) { /* lines below */ }
    if (json && typeof json === "object" && !Array.isArray(json)) {
      Object.keys(json).forEach((k) => {
        const key = AI_KEYS[k.toLowerCase()];
        if (!key) return;
        const v = json[k];
        if (key === "mistake") {
          if (v && typeof v === "object") {
            if (v.wrong) raw.mistakeWrong = v.wrong;
            if (v.right) raw.mistakeRight = v.right;
            if (v.why) raw.mistakeWhy = v.why;
          } else if (v) raw.mistake = v;
        } else raw[key] = Array.isArray(v) ? v.join(", ") : String(v == null ? "" : v);
      });
    } else {
      t.split(/\r?\n/).forEach((line) => {
        const m = /^\s*(?:[-*•]|\u274C|\u2705)?\s*\**\s*([A-Za-z\u0600-\u06FF ]{2,24}?)\s*\**\s*[:：]\s*(.+)$/.exec(line);
        const key = m && AI_KEYS[m[1].trim().toLowerCase()];
        if (key && !raw[key]) raw[key] = m[2].trim();
      });
    }
    const out = {};
    const clean = (v) => String(v).replace(/\*\*/g, "").trim().replace(/^["“'«]+|["”'»]+$/g, "").trim();
    Object.keys(raw).forEach((k) => {
      let v = clean(raw[k]);
      if (!v || AI_NONE.test(v)) return;                                  // "—" and the template itself are not values
      if (k === "arabic" && !/[\u0600-\u06FF]/.test(v)) return;
      if (k === "level") { v = v.toUpperCase().match(/[ABC][12]/); if (!v) return; v = v[0]; }
      if (k === "type") { const hit = VS.importer.TYPES.find((x) => x.toLowerCase() === v.toLowerCase()); if (!hit) return; v = hit; }
      if (k === "ipa") v = "/" + v.replace(/^\/+|\/+$/g, "") + "/";
      if (k === "example") {
        /* The prompt asks for a short, level-true sentence; this is the hard
           ceiling, with a couple of words of slack so one long word doesn't
           cost the whole sentence. A sentence far above the learner's level
           is dropped (the empty field is theirs to fix when they review)
           rather than taught. No level chosen → the old flat ceiling of 22. */
        if (v.split(/\s+/).length > (VS.exampleCaps[VS.myLevel()] || 22)) return;
      }
      if (k === "context") v = v.slice(0, 300);
      if (k === "sense") v = v.replace(/^[([{]+|[)\]}]+$/g, "").slice(0, 60);
      if (k === "synonyms") v = VS.parseTags(v).slice(0, 6).join(", ");
      if (k === "antonyms") v = VS.parseTags(v).slice(0, 4).join(", ");
      if (k === "goes") v = VS.parseTags(v).slice(0, 6).join(", ");
      if (k === "memory") v = v.slice(0, 300);
      out[k] = v.slice(0, 400);
    });
    if (out.mistake && !out.mistakeWrong && !out.mistakeRight && !out.mistakeWhy) {
      const m = VS.cleanMistake(out.mistake);
      if (m) { out.mistakeWrong = m.wrong; out.mistakeRight = m.right; out.mistakeWhy = m.why; }
    }
    delete out.mistake;
    // The sense is the short label beside the headword. If an answer skipped
    // it, take the first phrase of the definition: the card is never bare.
    // The quick refresh passes deriveSense: false — the word already has a
    // label, and a partial answer must not rename it (and change its id).
    if (!(opts && opts.deriveSense === false) && !out.sense && out.definition) out.sense = VS.senseFrom(out.definition);
    return out;
  };
})();
