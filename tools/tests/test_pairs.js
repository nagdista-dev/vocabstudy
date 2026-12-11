#!/usr/bin/env node
/* tools/tests/test_pairs.js — the pair parser reads the AI's comparison answer.
   ------------------------------------------------------------------
   Every label shape the prompt may come back in: plain lines, bold
   bullets, fenced blocks, word-specific headings, values on the next
   line, multi-line values, JSON, and the empty placeholders.

       node tools/tests/test_pairs.js        (no dependencies)
   ------------------------------------------------------------------ */
"use strict";
const path = require("path");

global.window = { VS: {} };
require(path.join(__dirname, "..", "..", "app", "js", "core", "pair-parse.js"));
const VS = global.window.VS;

const FIELDS = ["difference", "aWhen", "aExample", "bWhen", "bExample", "trap", "wrong", "right", "memory"];
let failed = 0;
let cases = 0;

const fail = (msg) => { failed++; console.log("  FAIL  " + msg); };

const shape = (values) => {
  const out = { found: FIELDS.filter((k) => values[k]) };
  FIELDS.forEach((k) => { out[k] = values[k] || ""; });
  return out;
};

const check = (name, text, first, second, values) => {
  cases++;
  const want = shape(values);
  const got = VS.parsePairAnswer(text, first, second);
  Object.keys(want).forEach((k) => {
    const a = k === "found" ? got.found.join("|") : got[k];
    const b = k === "found" ? want.found.join("|") : want[k];
    if (a !== b) fail(name + " " + k + ": got " + JSON.stringify(a) + ", expected " + JSON.stringify(b));
  });
};

// 1. The prompt's own shape: all nine values.
check("clean", [
  "difference: Affect is usually a verb; effect is usually a noun.",
  "first_when: Use affect when someone or something changes.",
  "first_example: The rain affected our plans.",
  "second_when: Use effect when you mean a result.",
  "second_example: The effect was immediate.",
  "trap: Learners use effect as a verb.",
  "wrong: The weather effected my mood.",
  "right: The weather affected my mood.",
  "memory: Affect is an action; effect is an end result.",
].join("\n"), "affect", "effect", {
  difference: "Affect is usually a verb; effect is usually a noun.",
  aWhen: "Use affect when someone or something changes.",
  aExample: "The rain affected our plans.",
  bWhen: "Use effect when you mean a result.",
  bExample: "The effect was immediate.",
  trap: "Learners use effect as a verb.",
  wrong: "The weather effected my mood.",
  right: "The weather affected my mood.",
  memory: "Affect is an action; effect is an end result.",
});

// 2. Bold labels, bullets, numbering, a fence, and a quoted bulleted value.
check("markdown", [
  "```markdown",
  "**difference:** Affect is a verb; effect is a noun.",
  "- **first_when:** Use affect for an action.",
  '* **first_example:** - "The news affected me."',
  "• **second_when:** Use effect for a result.",
  "1. **second_example:** The effect was huge.",
  "2. **trap:** Effect is not a verb.",
  "3. **wrong:** It effected me.",
  "4. **right:** It affected me.",
  "5. **memory:** Affect = action.",
  "```",
].join("\n"), "affect", "effect", {
  difference: "Affect is a verb; effect is a noun.",
  aWhen: "Use affect for an action.",
  aExample: "The news affected me.",
  bWhen: "Use effect for a result.",
  bExample: "The effect was huge.",
  trap: "Effect is not a verb.",
  wrong: "It effected me.",
  right: "It affected me.",
  memory: "Affect = action.",
});

// 3. Word-specific headings, with and without a markdown heading marker.
check("word labels", [
  '## When to use "affect":',
  "It names the action.",
  "Example with effect:",
  "The result was clear.",
  "Use effect when:",
  "You mean a result.",
  "Example for affect:",
  "The news affected me.",
].join("\n"), "affect", "effect", {
  aWhen: "It names the action.",
  aExample: "The news affected me.",
  bWhen: "You mean a result.",
  bExample: "The result was clear.",
});

// 4. A label on its own line, value on the following line(s).
check("next line", [
  "difference:",
  "Affect is the verb.",
  "effect is the noun.",
  "",
  "first_when:",
  "Use it for the action.",
  "first_example:",
  "The news affected me.",
].join("\n"), "affect", "effect", {
  difference: "Affect is the verb. effect is the noun.",
  aWhen: "Use it for the action.",
  aExample: "The news affected me.",
});

// 5. Multi-line difference joins with one space; an unrelated heading stops it.
check("multiline", [
  "difference: Affect is the verb",
  "that names the action;",
  "effect is the noun",
  "that names the result.",
  "## Examples",
  "This line must not join.",
  "first_when: Use it for the action.",
].join("\n"), "affect", "effect", {
  difference: "Affect is the verb that names the action; effect is the noun that names the result.",
  aWhen: "Use it for the action.",
});

// 6. JSON object, inside a fence.
check("json", [
  "```json",
  JSON.stringify({
    difference: "Affect is a verb; effect is a noun.",
    first_when: "Use affect for an action.",
    first_example: "The news affected me.",
    second_when: "Use effect for a result.",
    second_example: "The effect was huge.",
    trap: "Effect is not a verb.",
    wrong: "It effected me.",
    right: "It affected me.",
    memory: "Affect = action.",
  }, null, 2),
  "```",
].join("\n"), "affect", "effect", {
  difference: "Affect is a verb; effect is a noun.",
  aWhen: "Use affect for an action.",
  aExample: "The news affected me.",
  bWhen: "Use effect for a result.",
  bExample: "The effect was huge.",
  trap: "Effect is not a verb.",
  wrong: "It effected me.",
  right: "It affected me.",
  memory: "Affect = action.",
});

// 6b. A JSON array: the first object with recognisable keys wins; keys normalise.
check("json array", JSON.stringify([{
  "Difference": "One is a verb, the other a noun.",
  "First when": "Use it for an action.",
  "first-example": "The news affected me.",
  "Second Example": "The effect was huge.",
}]), "affect", "effect", {
  difference: "One is a verb, the other a noun.",
  aWhen: "Use it for an action.",
  aExample: "The news affected me.",
  bExample: "The effect was huge.",
});

// 7. Empty, unrelated and odd input: the empty shape, never a crash.
["", "Here is a comparison of the two words.\n\nThey are often confused.",
  "## Overview\nSome prose about them.", null, 42].forEach((text, i) => {
  check("empty " + (i + 1), text, "affect", "effect", {});
});

// 8. Dash placeholders empty every field.
check("dashes", [
  "difference: —",
  "first_when: n/a",
  "first_example: -",
  "second_when: –",
  "second_example: none",
  "trap: N/A",
  "wrong: —",
  "right: -",
  "memory: None",
].join("\n"), "affect", "effect", {});

// …and a real value beside a dash keeps only the real value.
check("mixed dashes", [
  "difference: Affect is a verb; effect is a noun.",
  "first_when: —",
  "trap: none",
].join("\n"), "affect", "effect", {
  difference: "Affect is a verb; effect is a noun.",
});

// 9. The app's exact nine labels, bold and bulleted, inside one markdown fence.
check("prompt fenced markdown", [
  "```markdown",
  "**difference:** Affect is the verb; effect is the noun.",
  "- **first_when:** Use affect when something changes.",
  "- **first_example:** The news affected me.",
  "- **second_when:** Use effect when you mean a result.",
  "- **second_example:** The effect was huge.",
  "- **trap:** Learners use effect as a verb.",
  "- **wrong:** The weather effected my mood.",
  "- **right:** The weather affected my mood.",
  "- **memory:** Affect is an action; effect is an end result.",
  "```",
].join("\n"), "affect", "effect", {
  difference: "Affect is the verb; effect is the noun.",
  aWhen: "Use affect when something changes.",
  aExample: "The news affected me.",
  bWhen: "Use effect when you mean a result.",
  bExample: "The effect was huge.",
  trap: "Learners use effect as a verb.",
  wrong: "The weather effected my mood.",
  right: "The weather affected my mood.",
  memory: "Affect is an action; effect is an end result.",
});

// 10. A bold label alone, with its value on the next line (blank lines ignored).
check("bold label alone", [
  "**First when:**",
  "",
  "Use affect when something changes.",
  "**Second when:**",
  "Use effect when you mean a result.",
].join("\n"), "affect", "effect", {
  aWhen: "Use affect when something changes.",
  bWhen: "Use effect when you mean a result.",
});

// 11. Word-specific heading, paragraph, then a subheading and its sentence.
check("word headings", [
  '## When to use "effect"',
  "Use effect when you mean a result.",
  '### Example with "effect"',
  "The effect was huge.",
].join("\n"), "affect", "effect", {
  bWhen: "Use effect when you mean a result.",
  bExample: "The effect was huge.",
});

// 12. JSON in a fence: the colon inside memory must survive intact.
check("json memory colon", [
  "```json",
  JSON.stringify({
    difference: "Affect is a verb; effect is a noun.",
    first_when: "Use affect for an action.",
    first_example: "The news affected me.",
    second_when: "Use effect for a result.",
    second_example: "The effect was huge.",
    trap: "Effect is not a verb.",
    wrong: "It effected me.",
    right: "It affected me.",
    memory: "Remember: affect = action, effect = end result.",
  }, null, 2),
  "```",
].join("\n"), "affect", "effect", {
  difference: "Affect is a verb; effect is a noun.",
  aWhen: "Use affect for an action.",
  aExample: "The news affected me.",
  bWhen: "Use effect for a result.",
  bExample: "The effect was huge.",
  trap: "Effect is not a verb.",
  wrong: "It effected me.",
  right: "It affected me.",
  memory: "Remember: affect = action, effect = end result.",
});

// 13. A colon in the value, not the label, stays in the value.
check("value colon", "difference: It is the noun: the result.", "affect", "effect", {
  difference: "It is the noun: the result.",
});

// 14. Preamble ignored; a closing under a heading is not glued onto memory.
check("preamble ignored; closing under heading not glued", [
  "Here is a simple way to remember the difference.",
  "",
  "difference: Affect is a verb; effect is a noun.",
  "first_when: Use affect for an action.",
  "memory: Affect = action.",
  "",
  "## Final note",
  "Hope this helps!",
].join("\n"), "affect", "effect", {
  difference: "Affect is a verb; effect is a noun.",
  aWhen: "Use affect for an action.",
  memory: "Affect = action.",
});

// 15. A conversational closing after memory is the AI talking to the learner,
// not part of the hook: it is dropped, heading or no heading.
check("direct closing after memory is dropped", [
  "Here is a simple way to remember the difference.",
  "",
  "difference: Affect is a verb; effect is a noun.",
  "memory: Affect = action.",
  "Hope this helps!",
  "Let me know if you want more examples.",
].join("\n"), "affect", "effect", {
  difference: "Affect is a verb; effect is a noun.",
  memory: "Affect = action.",
});

// 15b. A horizontal rule and its closing never join the last value.
check("rule and closing dropped", [
  "difference: Affect is a verb; effect is a noun.",
  "memory: Affect = action.",
  "---",
  "Feel free to ask a follow-up.",
].join("\n"), "affect", "effect", {
  difference: "Affect is a verb; effect is a noun.",
  memory: "Affect = action.",
});

// 16. The prompt's own <placeholders> are not content: no crash, all empty.
check("prompt placeholders empty", [
  "difference: <the difference in one sentence>",
  "first_when: <when to use the first word>",
  "first_example: <one natural example sentence with the first word>",
  "second_when: <when to use the second word>",
  "second_example: <one natural example sentence with the second word>",
  "trap: <the mistake learners make with these two>",
  "wrong: <a short wrong sentence that mixes them up>",
  "right: <the same sentence, corrected>",
  "memory: <a short memory hook, 12 words or fewer>",
].join("\n"), "affect", "effect", {});

// 17. The learner typed "Effect", the labels use other casing: still matches.
check("learner word case-insensitive", [
  "## When to use EFFECT",
  "Use effect when you mean a result.",
  "### Example with effect",
  "The effect was huge.",
].join("\n"), "Effect", "Affect", {
  aWhen: "Use effect when you mean a result.",
  aExample: "The effect was huge.",
});

// 18. An AI rewords the labels as "When to use the first word" — the exact
// phrase of the prompt's own placeholder. It must not glue onto the difference.
check("when to use the first word", [
  "difference: One is a verb; the other is a noun.",
  "When to use the first word: Use affect for the action.",
  "When to use the second word: Use effect for the result.",
  "An example with the first word: The news affected me.",
  "An example with the second word: The effect was huge.",
  "trap: Effect is not a verb.",
].join("\n"), "affect", "effect", {
  difference: "One is a verb; the other is a noun.",
  aWhen: "Use affect for the action.",
  bWhen: "Use effect for the result.",
  aExample: "The news affected me.",
  bExample: "The effect was huge.",
  trap: "Effect is not a verb.",
});

// 19. The same shape with the learner's actual words instead of ordinals.
check("when to use the affect word", [
  "difference: One is a verb; the other is a noun.",
  "When to use the affect word: Use it for the action.",
  "When to use the effect word: Use it for the result.",
].join("\n"), "affect", "effect", {
  difference: "One is a verb; the other is a noun.",
  aWhen: "Use it for the action.",
  bWhen: "Use it for the result.",
});

if (failed) {
  console.log("test_pairs FAILED (" + failed + " problem(s), " + cases + " cases)");
  process.exit(1);
}
console.log("test_pairs OK (" + cases + " cases)");
