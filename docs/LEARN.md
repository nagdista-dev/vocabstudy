# Learn from this project

This project is written to be read. There is no framework and no complicated
build — plain HTML, CSS and JavaScript, and every file is small with one job.
This guide walks you through it in order.

> Tip: open the file next to this guide, and read the comment at the top of
> each file first — every file starts by explaining **why** it was made that way.

---

## Stage 1 — The big picture (30 minutes)

1. Read `README.md` — it tells you what the site does.
2. Open `tools/templates/page.html` — this is the only HTML written by hand.
   Notice the page is almost empty: `<main id="view">`, and JavaScript is
   what fills it.
3. Run `python3 tools/build.py` and open the generated `index.html` (one page
   holding the whole app). Compare it with the template: what changed?
   (the `{{…}}` placeholders were replaced).

**You learned:** separating content from the template, and generating pages
instead of copying them.

## Stage 2 — The data (20 minutes)

1. Open `assets/js/core/vs.js` and find `VS.addWords`. Every word is an object
   with `word`, `definition` … and the app ships with no words at all: your
   library is yours from the first word.
2. In the same file, notice that the `id` is the word itself (`borrow`,
   `axe (tool)`): that is why a word cannot repeat in the library, and why
   progress survives if you edit the definition.
3. Open `core/store.js` and find `saveUserWords` and `fillUserWord`: how a
   word is saved with only the fields you wrote, and auto-fill completes the
   rest.
4. Open `core/filters.js`: all library filters are pure functions, and the
   filter itself is stored in the URL (`#/words?tag=IELTS`).
5. Open `core/autofill.js`: how the app completes the word on its own in the
   background, without overwriting what you wrote.
6. Try it: in the app → **Add words** → type a word and press Enter, then open
   the Library and see it there.

**You learned:** the data model, stable IDs, and background async work.

## Stage 3 — The CSS as a design system (45 minutes)

Read in exactly this order — it is the same as the load order:

1. `assets/css/tokens.css` — every colour and size in one place (CSS
   variables). **Try:** change `--brand` to `#0f766e` and watch the whole
   site change.
2. `base.css` — reset + fonts + `:focus-visible` + respecting reduced motion.
3. `components.css` — buttons, cards, chips. Every component uses tokens only.
4. `views/*.css` — each screen assembles components; it does not redefine them.
5. `motion.css` — all animation in one file. Start with `mark-draw`.
6. `glass.css` — the tenth accent: a Liquid Glass layer, all of its rules
   confined to `[data-accent="glass"]`, with transparency and forced-colours
   fallbacks.

**You learned:** design tokens, the cascade, mobile-first `@media`, and how
to put animation in the user's service.

## Stage 4 — Core JavaScript (one hour)

1. `core/vs.js` — focus on `VS.html` (a tagged template literal) and why it
   escapes every value. **This is the most important security lesson in the
   project** (XSS).
2. `core/store.js` — read the comment at the top: a Leitner system for spaced
   review. Then read `grade()` line by line. **Try:** change `WAIT_DAYS`.
3. `core/practice.js` — `VS.distractors` (how to pick fair wrong answers)
   and `VS.findInExample` (a regex that finds "brought" when the word is
   "bring").
4. `core/speech.js` — the Web Speech API in 40 lines.

**You learned:** closures, the namespace pattern, localStorage, regex, Web APIs.

## Stage 5 — Screens and routing (one hour)

1. `app.js` — start with `parse()` (from the URL to the screen), then `go()`
   and `render()`.
2. Notice **event delegation**: one listener for all clicks searching for
   `data-action`. Compare that with `onclick` on every button.
3. `views/quiz.js` — a complete screen: `start` → `render` → `actions.pick`
   → `finish`.
4. `views/cards.js` — find `swipe()`: Pointer Events for mobile.

**You learned:** hash-based SPA routing, per-view state, re-rendering after
every change, keyboard shortcuts, touch gestures.

## Stage 6 — The tools (30 minutes)

1. `tools/check.py` — validation of the data before it reaches the browser.
2. `tools/build.py` — file generation + cache busting with `?v=`.

**You learned:** automation, and catching mistakes early.

---

## Exercises (easiest first)

1. Add a new setting in Settings: "Round size 40".
2. Add a new question type to the quiz: "Hear the word and choose it" (use
   `VS.speech`).
3. Add a new game `views/listen.js` and wire it up: route + `SCRIPTS` + CSS
   (look at `views/speak.js` as the example).
4. Add a new library filter: "last reviewed when" (`core/filters.js`).
5. Write a warning in `check.py` if the IPA is not between `/…/`.

If an exercise breaks something: run `python3 tools/check.py` and open the
browser Console.
