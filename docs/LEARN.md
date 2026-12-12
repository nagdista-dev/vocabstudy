# Learn from this project

This project is written to be read. There is no framework and no complicated
build — plain HTML, CSS and JavaScript, and every file is small with one job.
This guide walks you through it in order.

> Tip: open the file next to this guide, and read the comment at the top of
> each file first — every file starts by explaining **why** it was made that way.

---

## Stage 1 — The big picture (30 minutes)

1. Read `README.md` — it tells you what the site does, and
   [PRODUCT.md](PRODUCT.md) says who it is for.
2. Open `app/page.html` — the only app HTML written by hand. It is a small
   shell: the boot splash and its inline controller, the critical CSS, one
   empty `<main id="view">`, and a no-JavaScript fallback. JavaScript fills
   `#view` with every screen.
3. Run `python3 tools/build.py` and open the generated `_site/index.html`
   (one page holding the whole app). Compare it with the template: what
   changed? (the `{{…}}` placeholders were replaced).

**You learned:** separating content from the template, and generating pages
instead of copying them.

## Stage 2 — The data (30 minutes)

1. Open `app/js/core/vs.js` and find `VS.addWords`. Every word is an object
   with `word`, `definition` … The library starts empty: the only words that
   ship are 30 starter cards in `app/data/starters.js`, copied in when the
   learner chooses a level on first run.
2. In the same file, find `VS.wordKey`, `VS.arKey` and `VS.wordId`. The rule
   is **one English word per Arabic meaning**: the first meaning's id is the
   word itself (`bank`), and each further meaning gets a hidden, stable
   variant (`bank~ضفه`). That is why `bank` can exist twice with different
   meanings but never twice with the same one, and why progress follows the
   meaning when you edit a word.
3. Open `core/db.js` and `core/store.js`. Two layers, one job each: `store.js`
   keeps everything in memory so screens read it synchronously; `db.js` is the
   IndexedDB engine that writes only the records that changed. Then find
   `saveUserWords` and `fillUserWord`: a word is saved with only the fields
   you wrote, and auto-fill completes the rest.
4. Open `core/filters.js`: all library filters are pure functions, and the
   filter itself is stored in the URL (`#/library?tag=IELTS`).
5. Open `core/autofill.js`: how the app completes the word on its own in the
   background, without overwriting what you wrote.
6. Try it: in the app → **Add words** → type a word and press Enter, then open
   the Library and see it there.

**You learned:** the data model, stable IDs, two-layer storage, and
background async work.

## Stage 3 — The CSS as a design system (45 minutes)

Read in exactly this order — it is the load order:

1. `app/css/tokens.css` — every colour and size in one place (CSS
   variables). **Try:** change `--brand` to `#0f766e`: actions, links and
   focus rings change. The logo, the first-run stage and the sidebar keep the
   logo blue on purpose (`--logo-blue` is never overridden).
2. `base.css` — reset + fonts + `:focus-visible` + respecting reduced motion.
3. The component files — `shell.css`, `components.css`, `overlays.css`,
   `forms.css`, `word-bits.css`, `ai-bits.css`, `desktop.css`. (The
   settings page, confirm and sheet styling lives in `overlays.css`.)
   Every component uses tokens only and is defined once.
4. `views/*.css` — each screen assembles components; it does not redefine them.
5. `motion.css` and `celebrate.css` — all animation. Start with `mark-draw`.
6. `system.css` — the last word: breakpoints, touch floor, focus ring.

**You learned:** design tokens, the cascade, four canonical breakpoints
(phone, tablet, desktop, desktop-wide), and how to put animation in the
user's service.

## Stage 4 — Core JavaScript (one hour)

1. `core/vs.js` — focus on `VS.html` (a tagged template literal) and why it
   escapes every value. **This is the most important security lesson in the
   project** (XSS).
2. `core/store.js` — read the comment at the top: a Leitner system for spaced
   review. Then read `grade()` line by line. **Try:** change `WAIT_DAYS`.
3. `core/practice.js` — `VS.distractors` (how to pick fair wrong answers)
   and `VS.findInExample` (a regex that finds "brought" when the word is
   "bring").
4. `core/nav.js` — `VS.NAV`, the one navigation list (route, icon, live
   count, sidebar group, More-page group) that the sidebar, the phone
   bottom bar and the More page all render from.
5. `core/speech.js` — the Web Speech API in 40 lines.

**You learned:** closures, the namespace pattern, IndexedDB, regex, Web APIs.

## Stage 5 — Screens and routing (one hour)

1. `app.js` — start with `parse()` (from the URL to the screen), then `go()`
   and `render()`.
2. Notice **event delegation**: one listener for all clicks searching for
   `data-action`. Compare that with `onclick` on every button.
3. `views/quiz.js` — a complete screen. Every view has the same contract:
   `start`, `render`, `mount`, `leave`, `actions`, `keys`
   (see [ARCHITECTURE.md](ARCHITECTURE.md) → A view).
4. `views/cards.js` — find `swipe()`: Pointer Events for mobile.
5. `views/more.js` — the phone More page (`#/more`): how one page renders
   three groups straight from `VS.NAV` (compare `views/practice.js`).

**You learned:** hash-based SPA routing, per-view state, re-rendering after
every change, keyboard shortcuts, touch gestures.

## Stage 6 — The tools (45 minutes)

1. `tools/build.py` — file generation + cache busting with `?v=`, then it runs
   the checks.
2. `tools/check.py` — the project's guard rails: missing files, classes
   without CSS, duplicated helpers, design-token rules, the web-storage
   allow-list, font coverage and the shape of every starter card. It also runs
   the unit tests in `tools/tests/`.
3. `tools/build_guides.py` and `tools/seo_check.py` — the Arabic and English
   guide pages and the checks that gate them (see
   [SEO-STRATEGY.md](SEO-STRATEGY.md)).

**You learned:** automation, and catching mistakes early.

---

## Exercises (easiest first)

1. Add a new setting in Settings: "Round size 40".
2. Add a new question type to the quiz: "Hear the word and choose it" (use
   `VS.speech`).
3. Add a new game `views/hear.js` and wire it up: route + `SCRIPTS` + CSS
   (look at `views/speak.js` as the example). Avoid the name `listen.js`:
   `core/listen.js` is already the speech-recognition helper.
4. Add a new library filter: "last reviewed when" (`core/filters.js`).
5. Write a warning in `check.py` if the IPA is not between `/…/`.

If an exercise breaks something: run `python3 tools/check.py` and open the
browser Console.
