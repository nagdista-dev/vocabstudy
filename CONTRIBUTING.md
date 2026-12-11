# Contributing to VOLISH

Thanks for helping! VOLISH is plain HTML, CSS and JavaScript — no
framework, no npm. If you can edit a text file and run Python 3, you can
contribute.

## Run it

```bash
python3 tools/build.py        # check everything, generate index.html
open _site/index.html         # or double-click it — no server needed
```

## Before you open a pull request

```bash
python3 tools/check.py        # must say: check OK
python3 tools/screenshots.py  # optional: phone / tablet / desktop screenshots
```

Then test the screens you changed at phone width (375px) and desktop width.

## Ground rules

- **Edit sources, never generated files.** `_site/index.html`, `_site/sw.js`
  and the rest of `_site/` are written by `tools/build.py`.
- **No words in the repository.** The app ships empty; learners build their
  own library in the app, and it stays on their device.
- **Local first.** No servers, no accounts, no CDN. Anything that touches the
  network must be optional, say what it sends, and have a switch in Settings.
- **One helper, one home.** Shared logic lives in `app/js/core/`.
  `check.py` fails if a view re-implements escaping, shuffling or storage.
- **Design tokens only.** Colours, sizes and fonts come from
  `app/css/tokens.css`.
- **English immersion is the product:** render definitions in English
  everywhere; the Arabic meaning is displayed in exactly two places —
  the Library word card's "In Arabic" field, and the word/selection
  lookup popup when the learner opens it (`docs/PRODUCT.md` Principle 4).
  `tools/check.py` enforces it.
- **Comments explain why.** Names explain what.
- **The learner comes first.** Every change should make studying clearer,
  calmer or more effective — see `docs/DESIGN.md`.

## The best first contribution: a usage trap

If you teach English to Arabic speakers, you know mistakes the app doesn't
yet. Add one to `app/js/core/usage-traps.js`:

```js
["depend|dependent", "prep", "It depends of the weather.", "It depends on the weather.",
  "Always depend on — it takes on, never of, from or at.", "\\bdepend\\w*\\s+(?:of|from|at)\\b"],
```

keys · kind (prep, mix, meaning, count, with, grammar) · what learners say ·
what natives say · one line on why · a pattern that finds the mistake in a
sentence. Then run `node tools/tests/test_traps.js`: the pattern must catch your
wrong sentence, miss your right one, and leave everyday good English alone.

## Ideas that fit well

- New question types for the quiz (see `app/js/views/quiz.js → promptMarkup`)
- New print layouts (see `app/js/views/print.js`)
- More sound traps for Arabic speakers (see `app/js/core/sound-traps.js`)
- Other language pairs (only `arabic` would change — a `meaning` field is a
  good first refactor; the one-place display rule in `docs/PRODUCT.md`
  Principle 4 would apply to any successor meaning field)

Read `docs/ARCHITECTURE.md` for how the app boots and routes, and
`docs/LEARN.md` for a guided tour of the code.
