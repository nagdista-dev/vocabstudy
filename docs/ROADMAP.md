# Roadmap

Replaces `my-toughts-and-future-updates.md` (Arabic notes). Everything here is
**proposed**, not shipped. Each item says which existing rule it touches and
how that conflict is resolved, so nothing contradicts [PRODUCT.md](PRODUCT.md),
[DESIGN.md](DESIGN.md) or [ARCHITECTURE.md](ARCHITECTURE.md). When an item
ships, move its rules into those files and delete it here.

Open decisions are marked **Decision needed**. The full list is in
[DOCS-AUDIT.md](DOCS-AUDIT.md).

---

## R1 — A professional first-run experience

**Goal.** Replace the single setup screen with a short, interactive,
world-class sequence that carries VOLISH's identity and works on every screen
size, from a 320px phone to a wide desktop.

### The sequence

| # | Screen | What it does | Primary action |
| --- | --- | --- | --- |
| 1 | Welcome | Greets the learner, says what VOLISH is, shows five trust chips | Continue |
| 2 | Country | Choose a country (flag beside every name); sets the dialect for AI-written meanings | Continue |
| 3 | Level | Choose A1–C2; live first-word preview, as today | Continue |
| 4 | Learner card | The card is stamped (sound, haptic, light confetti); "Your learner card is ready" | Start with your first word |

Rules that keep it consistent with the product:

- **One next step per screen** (Principle 1): one primary button each. Defaults
  are pre-selected (browser region → Egypt; A2), so Continue is always enabled.
- **Save on leaving screen 3, not on screen 4.** Screen 4 celebrates a setup
  that is already complete, so closing the tab there leaves a working app. This
  keeps today's rule "nothing is saved until the learner commits" and the
  `firstRun()` gate in `app.js` unchanged. The seed (five starter cards) and
  both settings are written on that commit.
- **Steps are not new routes.** Stay on `#/start`; keep the step index in the
  existing session draft (`volish-start-draft`, already a sanctioned storage
  key) and use `replaceState` for Back so the history does not fill with
  setup steps. No new storage key.
- **Accessibility:** one `<h1>` per step, focus moves to it on change, a polite
  live region says "Step 2 of 4", Back is always available, every control is
  ≥ 44px, all of it works at 1.25× text.
- **Layout:** one column on a phone; from 1024px the form sits beside the
  preview or learner card (the existing two-column first-run layout). Use the
  four canonical breakpoints only.

### Welcome greeting

The idea: a first-ever visit opens with a warm greeting in the learner's own
dialect, then "Hello". Four candidates, all in **Latin script**:

| Region | Greeting |
| --- | --- |
| Egypt | Ezzayyak? |
| Gulf and Iraq | Shlonak? |
| Levant | Keefak? |
| Morocco | Labas? |

- **Why Latin script:** D-019 allows Arabic in exactly two places in the app.
  A greeting in Arabic script would be a third. Romanised dialect greetings
  keep the warmth and keep the rule.
- **Which dialect before the learner has chosen a country?** Use the same
  region guess the setup already uses (browser region, then Egypt) and swap the
  greeting after the country step.
- **Gender:** "-ak" addresses a man and "-ik" a woman in most of these
  dialects. Prefer a gender-neutral form per dialect and have a native speaker
  of each review the final strings.
- **Decision needed:** alternatively amend D-019 to add a third Arabic home
  ("welcome greeting"). Not recommended: it opens the door to more exceptions.

### Country flags

- Every country shows its flag next to its name, in the picker and on the
  learner card (the app bar already shows flag + name).
- **Do not use emoji flags.** Windows does not render them (it shows letters
  such as "EG"), and the product is used on laptops for long sessions. Ship
  self-hosted SVG flags (no CDN: local-first rule), one per supported country.
- A native `<select>` cannot show images. Replace it with an accessible
  searchable listbox (ARIA combobox pattern) grouped by region (Egypt, Gulf,
  Levant, Maghreb…), or radio cards when the list is short.
  **Decision needed:** this amends the DESIGN rule "Country is a visible
  native select".

### Trust chips (screen 1)

Five small chips, not a paragraph: **Free · No account · Works offline ·
Open source · Your data stays on your device.** Every chip must be checkable
(SEO rule: no claims that cannot be verified).

- Do **not** add "none of your competitors has this". It is not true (Anki is
  free, open source and works offline) and the SEO guardrails forbid
  unverifiable comparisons.

### Completion moment (screen 4)

Stamp animation on the learner card, a short stamp sound, a light haptic where
supported, and a small confetti burst; then a smooth hand-over to Home via the
existing view transition.

- **Naming:** this is the **learner card**, never "wallet". *Wallet* is the
  glossary term for words kept for later; reusing it would confuse both. The
  optional share button is **Share VOLISH** (the share-the-app sheet), not
  "Share your card" and never Share words. A shared card image shows country
  and level only, never a name.
- **Celebration policy:** DESIGN limits celebrations to summary blocks and the
  Home strip. Add one documented exception: *first-run completion*, once ever,
  like the mastered milestones. Keep it small (≈ 30 pieces, under 1.5s),
  transform and opacity only.
- **Respect the user's settings:** reduced motion removes the confetti and the
  stamp motion (the card simply appears stamped); sound plays only if sound is
  enabled; haptics only where `navigator.vibrate` exists (not iOS Safari).

### Docs to update when this ships

DESIGN → First run and Celebrations; ARCHITECTURE → First run and the
`views/start.js` row; `tools/check.py` → flag assets and the no-new-storage-key
rule.

---

## R2 — New pages, mapped to what already exists

The three ideas overlap with shipped features. Build only the gap.

| Idea | What already exists | Recommendation |
| --- | --- | --- |
| Word of the day | Recall and Learn already choose today's words; PRODUCT puts built-in word lists out of scope | **Decision needed.** If built, it is a Home card that spotlights one word *from the learner's own library*, with no shipped content. Otherwise drop it: it competes with the plan's "one next step". |
| Notes | A note box on every word (`notes` store); the "note's bulb" | Not a new tab (five-stop navigation rule). If wanted, a Notes index in the Library's More actions: every note, grouped by word. |
| Store category of words | Tags on every word (up to 12, `VS.allTags`) and Wallet folders | Do not add a third taxonomy. Add tag management (rename, merge, delete) in the Library's More actions. |

---

## Notes on the old file

The Arabic notes contained a duplicated bullet ("word of the day" twice) and
two empty bullets; they are consolidated above. The file name had a typo
(`toughts`).
