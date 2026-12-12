# Product

## What it is
VOLISH is a free, open-source, local-first learning workspace for
**Arabic speakers learning English** — the name blends Vo- (vocabulary)
with -lish (English), and in Arabic the brand is ڤوليش. Vocabulary is its
core, with a reading room (Articles) and VoTube (your own YouTube channels)
around it. The learner tells it a word they want to
remember; the app fills in the rest, teaches it, and brings it back on spaced
days (1, 3, 7, 14, 30, 60) until it stays.

The library starts empty: no word lists, no course. First run offers five
starter cards for the learner's chosen level (30 bundled in total, five per
CEFR level, all removable) so the first lesson works offline. No account, no
ads, no analytics. The learner's library, progress and notes live on their
device.

**Local-first, stated honestly.** A few optional features call free services
when the learner uses them: dictionary auto-fill, grammar check, "More
examples", the Votube feed reader, and the browser's own speech recognition.
Each is optional, needs no account, and sends only what the feature needs (a
word, a sentence, a channel id). Nothing else leaves the device unless the
learner exports or shares it.

## Who it is for
An Arabic-speaking adult (A2–C1) — a student, an employee, someone preparing
for IELTS or a job abroad — who studies on a phone in short bursts and on a
laptop in long sessions (up to six hours a day). Many think in Egyptian or
another dialect, and are tired of apps that feel translated or built for
someone else. Setup offers all six CEFR levels (A1–C2) so nobody is turned
away; A2–C1 is who the product is designed around.

## The promise
"Your words, remembered for good — taught the way a good Arab teacher would."
This line is the product's tagline. The search-facing positioning (Arabic and
English) lives in [SEO-STRATEGY.md](SEO-STRATEGY.md).

- **English immersion (D-019).** Every screen is practice. Definitions,
  examples, recall cues and mistake explanations are in English. The app
  displays Arabic meanings in exactly two places: the Library word card's
  "In Arabic" field, and the word/selection lookup page when the learner
  opens it (Arabic primary there, English definition secondary). A short
  Arabic help line may appear inside that lookup page only when a lookup
  cannot be completed or no gloss exists — still the same second home. No
  third home, no ambient Arabic, no toggle. The learner's own Arabic (typed
  words, notes) is shown as they wrote it. The marketing pages (`about.html`,
  the `/ar/` guides) are Arabic by design and are not the app.
- It knows the mistakes Arabs make: P/B, V/F, silent letters, false friends
  (actually ≠ currently), an Arabic keyboard left on.
- It never feels like a machine: short human sentences, one clear next step.

## Surfaces and mode
The whole app is an **Operate** surface: a study tool. Precision, calm and a
clear next step outrank expression. Identity lives in details: the yellow
highlighter on every word being learned, ink-blue actions, a hyperlegible
face for English words and a well-sized Arabic face for the Library card's
"In Arabic" field and the learner's own Arabic text.

## Principles
1. One next step on every screen.
2. Remember, not just recognise: active recall first.
3. The learner's library, progress and notes never leave the device unless
   the learner exports or shares them.
4. English everywhere, with no exception for app chrome, celebrations or
   onboarding: the immersion rule above is the whole rule.
5. Open source and readable: plain HTML, CSS and JavaScript anyone can learn from.

## Surfaces
Two surfaces share one library. **Home** (#/) is the dashboard: today's plan
stage, the quiet capture strip under it, three practice shortcuts, recently
added, and the week and mastery cards. **Library** (#/library) is the whole
word list: status tabs, filters, sort, and one row per word. Navigation
is one list (`VS.NAV`): a labelled sidebar from 600px and a bottom bar
with a More page below it, so every surface is reachable without opening
anything else. Around them:

- **Activities** — learn, recall, quiz, spell, match, use it, speak, pairs and
  Quick 5. They open from either surface and come back to the list.
- **Wallet** — words kept from examples, waiting to be learned.
- **Progress** — the week and the charts.
- **Explore satellites** — Articles (reading with tap-to-lookup words) and
  Votube (a local watch place). Neither is a tab; both feed the Wallet.

Words also arrive from outside: Share → VOLISH, the bookmarks-bar button, From
text.

## What makes it a teacher, not a word list
1. **Use it**: the learner writes their own sentence and the app marks it.
2. **Usage traps**: the mistakes Arab learners make with each word, and why.
3. **Where you met it**: the learner's own sentence is the first recall cue.
4. **Stress you can see**, and real recorded voices.
And a week that ends with a report (Saturday → Friday, ready Thursday).

## Out of scope (for now)
Built-in word lists or courses (beyond the 30 starter cards), guessed CEFR
levels (the learner chooses their own; the app never infers one), grammar
lessons, cloud sync (devices meet by QR code instead), accounts, anything
paid. Dark mode shipped as the Night theme (Light / Night / Auto).
