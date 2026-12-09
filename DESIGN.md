# Design

## Direction: "Study desk"

The learner is an adult (B1–C1 words) who may study for **six hours a day**.
Everything serves long, focused sessions:

- **Light by default, Night for the dark room** (V6, Settings → Basics → Theme:
  Light / Night / Auto). The app always opens Light; Night only when the
  learner chooses it (or chooses Auto on a dark device). Night is a navy desk, not black; every colour has a
  night token in `tokens.css`, the ten accents get a light tint and mix their
  soft fill and hover from it, the highlighter becomes a muted yellow band
  behind the whole word with dark text, and green / red stay ≥ 4.5:1.
  Glass is day-only (at night it is a flat accent). Paper and PDFs are always
  light. A `<head>` script applies the theme before the first paint.
- **One action accent at a time** — ink blue by default, plus nine alternates in
  Settings → Look (teal, sky, violet, plum, rose, cocoa, amber, graphite, glass) —
  and **one for memory** (highlighter yellow). The nine flat colours and the
  Liquid Glass material all pass AA on their surfaces. The picker is a 3×3 grid
  at ≥520px, with the tenth (Glass) centred beneath; on a phone it is two
  columns — five full rows.
- **Green / red only for right / wrong.** Never decoration.
- **Motion answers the learner** and finishes in under a second. Nothing loops —
  except the mic while it is listening (Speak), which is a live status.
- **Local first.** Fonts ship with the app (`assets/fonts`, `tools/vendor.py`);
  no font server, no CDN.
- **Breaks are built in** (Settings → Break reminder, default every 50 minutes).

## Tokens (`assets/css/tokens.css`)

| Token | Value | Use |
| --- | --- | --- |
| `--paper` | `#f3f5f9` | page background |
| `--surface` | `#ffffff` | cards |
| `--ink` / `--ink-2` / `--ink-3` | `#141b2d` / `#465066` / `#56617a` | text, secondary, hints |
| `--brand` | `#2b48d6` | actions, links, current step |
| accent sets | teal `#0a6f6a`, sky `#0e6688`, violet `#6a3fc4`, plum `#8a2f6b`, rose `#b8325f`, cocoa `#7a4a2b`, amber `#8a5600`, graphite `#3d4452` | optional action colours; each brings its own hover and soft tint |
| `--brand` (glass) | `#26384a` · hover `#17283a` · soft `#eef4f8` | the tenth accent; swaps the action surfaces for the Liquid Glass material (`glass.css`) |
| `--mark` | `#ffe066` | the highlighter: **memory only** — the word being learned and the count that is due |
| `--note` / `-soft` / `-line` / `-ink` | `#3b5b8c` / `#eef2f8` / `#c8d3e6` / `#22344f` | the app asking or warning: spelling checks, flags, status lines, milestones |
| `--good` / `--bad` | `#0f744f` / `#b3302f` | right / wrong (≥ 5:1 on their soft fills) |
| `--lvl-a/b/c` | teal / blue / violet | CEFR level badges |
| `--photo-frame` / `-line` / `--photo-ink` / `--photo-ink-2` | `#ffffff` / `#e1e5ec` / `#141b2d` / `#465066` | a photograph's paper frame and caption; fixed in both themes, like a real print |

## The system (`assets/css/system.css`, v10 V3)

One rule per concern, written once. Screens use them; they never restate them.

**Breakpoints — three, and only these:**

| Name | Width | Queries |
| --- | --- | --- |
| phone | < 600px | `max-width: 599px` (narrow phones: `max-width: 374px`) |
| tablet | 600–1023px | `min-width: 600px` / `max-width: 1023px` |
| desktop | ≥ 1024px | `min-width: 1024px` |

`about.html` is a marketing page with its own reading widths and is exempt.

**Layers (`--z-*`):** base 1 · sticky 10 · bar 20 · float 30 · sheet 40 ·
toast 50 · dialog 60. No raw z-index numbers anywhere. The toast, update bar
and install card float above the action bar, never over a primary button.

**Type floor:** nothing you read is under 13px (`--text-2xs` = .8125rem).
The one exception is a number inside a badge (`--text-badge` = .75rem).
Reading text is 15–17px; a definition longer than a line is left-aligned.

**Shape (v20):** one rectangular family, three sizes — **6px** (`--r-sm`) for
tags, counts, badges and chips; **8px** (`--r-md`) for controls: buttons,
fields, segmented controls, speaker squares, tab highlights, the toast;
**12px** (`--r-lg`) for surfaces: cards, sheets, dialogs, the wallet pocket.
`--r-pill` is only for true circles — the microphone, accent swatches and
rings. Nothing that carries text is a pill; the Add action is a 16px rounded
square. The desk is paper and index cards, not bubbles.

**Touch:** every control is ≥ 44×44 (`--tap`) on every screen, phone or
desktop. Small inline links (#tags, rail links, crumbs) keep their look and
get an invisible `::after` hit ring.

**Focus:** `outline: 2px solid var(--brand)` with offset — ≥ 3:1 on paper
and surface. Never a soft shadow alone.

**Buttons — four kinds and one icon button:**

| Kind | Class | Use |
| --- | --- | --- |
| Primary | `.btn.btn-primary` | the one main action on a screen |
| Secondary | `.btn.btn-tonal` (or plain `.btn`) | every other real action |
| Quiet | `.btn-quiet`, `.link-btn`, `.word-manage-btn` | small actions inside content |
| Danger | `.btn-danger` (cannot undo) / `.btn-danger-quiet` (a door to it) | loss |
| Icon | `.icon-btn` | one size, `--tap` square, always with `aria-label` |

`.btn-good` / `.btn-bad` are answer buttons (Know / Again), not a fifth kind.
**Choice cards** (`.choice`, `.sense-opt`, `.ar-pick-opt`) are rows you pick
one of — one border, brand on hover, brand-soft when chosen.

**Status:** one treatment at every width — a dot beside the word and
"New / Learning / Mastered" leading its meta line. No status pill.

**Yellow means memory.** The highlighter marks the word being learned, the
due count, and what belongs to the learner's own memory: "Where you met it",
their note's bulb, the ruler's reached days, a "Learning" status, words
they keep from a text, and the sentence kept in the wallet. Everything the
*app* says — questions, warnings (the
Arabic-keyboard line), hints, flags, the week's note, "saved but not checked"
— uses `--note`. Counts that are not due (Learn, streak) are neutral; a
right-answer streak (combo) is green.

## Words we use (glossary)

| Say | Means | Never |
| --- | --- | --- |
| Learn | the flash cards: Meet, then Check | Cards, Flashcards |
| Recall | remember the English from the Arabic | Review, Test |
| Quiz / Spell / Match / Speak / Use it | the other activities | — |
| Due | a word whose day on the ruler has come | Overdue, Late |
| New / Learning / Mastered | a word's status | Box 3, Level 2 |
| Your words | the library | Deck, Collection |
| Wallet | words kept from examples, waiting to be learned | Saved, Inbox, Queue |
| Where you met it | the learner's own sentence | Context, Source |
| Checked by hand | a meaning from `overrides.js` | Verified, Official |
| Backup file | the exported `.json` | Export, Dump |

## Liquid Glass (`assets/css/glass.css`)

The tenth choice in Settings → Look is a material, not another hue. It is
scoped under `:root[data-accent="glass"]`, so the other nine accents are
untouched.

- **What turns to glass:** the app bar, the phone tab bar and its current-tab
  block, the Menu trigger, today's plan and its practice chips, the
  primary actions (`.btn-primary`, `.today-cta`, `.mic`), tonal
  buttons, speaker buttons and the swatch itself.
- **What never does:** cards, text surfaces, the Menu panel, the word being
  learned, the highlighter, and green / red. Meaning never becomes transparent.
- **How it is made:** a cool blue-grey tint, a top specular highlight, a white
  rim with a cool inner hairline, and a short soft shadow. Blur is used only
  where content can pass underneath — the two bars and the primary actions.
- **Contrast:** labels on clear glass are `--lg-ink` `#12263a`, never white.
  The deepest primary tint is `#a9cde9` (hover `#9ec6e2`); ink on it is 9.2:1,
  or 8.5:1 on hover. White appears only on the dark state fills: the listening
  mic and the "speaking" button use the dark `--brand` fill at 12:1.
- **Focus** stays the global 3px `--brand` ring; a field also gets a dark border
  and a cool ring, so pale glass can never swallow focus.
- **Fallbacks:** without `backdrop-filter` the bars become opaque paper and
  surface. `prefers-reduced-transparency: reduce` drops blur and uses opaque
  tints. `forced-colors: active` replaces the material with Canvas / CanvasText.

## Type

| Role | Font | Why |
| --- | --- | --- |
| Words being learned, all body text | Atkinson Hyperlegible Next | Look-alike letters (l I 1, rn m, O 0) can't be confused |
| Screen headings | Bricolage Grotesque | Characterful at large sizes; never the word being learned |
| Arabic | IBM Plex Sans Arabic | Set a step larger than the English, which looks the same size |
| IPA | Charis SIL | A dictionary face with full IPA coverage |

Scale: tuned for phones — 13 / 15 / 17 / 20 / 24 / 30 / 32–48px (12px only for numbers in badges).
Settings → Text size multiplies everything (`--text-scale`: Normal, Large 1.12,
Larger 1.25).

## Sound traps and the keyboard note

Advice, not errors: `.traps` is quiet ink on a soft fill (never red/green);
`.kb-warn` ("Your keyboard is in Arabic") uses the highlighter's soft yellow.

## The teacher's marks

The app speaks like a teacher who has marked thousands of Arab learners'
notebooks — never like a machine. Its marks are always the same, so a
learner learns to read them:

| Mark | Means | Where |
| --- | --- | --- |
| Struck-through line, red ✗, then ink line, green ✓ | "Arab learners say this → say this" (a usage trap) | word details, card back, recall, quiz, Use it |
| Soft yellow block with a bulb | *your* memory: where you met the word, a note from the teacher | word details, card back, your week |
| ○●○○ | word stress — the big dot is the stressed syllable | next to every IPA with two or more syllables |
| "Top 3,000" | how common the word is — a quiet label, no meter | word list, word details, card front |
| Highlighter on a word in a paragraph | "I'm keeping this one" | From text |
| Arabic on a small soft chip inside English | a quoted Arabic word, isolated so it reads right in both directions | trap explanations |

Red and green still mean only wrong and right: a trap's mistake is wrong,
its fix is right.

**The red pen (V4.1)** is one rule for every mistake on every screen: the
learner's words stay in their own ink (`--ink-2`) and the teacher strikes
them through in `--bad` at 2px (`.pen-wrong`). The fix beside it is ink with
a green tick. Recall, Spell, Use it, the traps and a kept sentence all use it.

**A mistake is a margin note, not a red page:** the feedback card stays
neutral with one red edge and a red title; only the chosen wrong option is
red. In Spell the right spelling is never red — the letters the learner had
stay in ink and the ones to learn wear the highlighter.

**The ruler (V4.2, `VS.ui.ruler`)** is where a word stands on the six spaced
days 1·3·7·14·30·60 — the same days the schedule uses. Reached days wear
`--mark-soft`, the current one `--mark`. Word page, end of Recall (compact,
no numbers) and Progress ("Your words on the ruler").

**The teacher's line (V4.3)** ends Recall: the word that came back after the
longest real gap (from the day it was last seen, late days included), said only for a due word remembered now after 3+ days.

**The maker's credit (V4.6, `VS.credit`)** — "Made by Nagdista" — lives in
exactly four places: the setup footer, Settings → App & data, the
about.html footer and the printed page / every PDF page. It is ink, never
brand, opens in a new tab, and its link carries only utm source tags. Never
in an activity, never a popup.

## The signature

Home opens with one index card, never a dark block. Its tint follows the
chosen action accent (`--brand-soft`), so the hero belongs to the same ink as
every button: the next action in a sentence, the count in a solid highlighter
chip ("**9 words** to recall."), one primary CTA — solid brand with a white
label, or under Glass a blue-tinted glass surface with an ink label — and the
practice chips as white cards. Under Glass the card itself is clear glass
instead of a tint. Under it, a slim capture bar:
type a word and a highlighter band draws under exactly what you typed (its
width is measured in `views/library.js`) — you are marking the word to keep.

`.mark` draws the same highlighter band behind a word. It appears on every new word
(cards, recall, quiz feedback) and draws itself in (`motion.css → mark-draw`).

## First run (`#/start`)

A visitor with no profile, no words and no wallet has not started yet:
`firstRun()` in `app.js` is true only while `!VS.profileSet() &&
!VS.allWords().length && !VS.store.wallet().length`. Opening `#/` or `#/words`
then replaces the history entry with `#/start`, so an empty Today is never a
place to go back to. The app bar, phone tab bar and site footer are hidden
there (`body[data-mode="start"]`), so the setup is one self-contained desk.

- **Two questions, in order.** Country first ("Where are you from?"), then
  level ("How good is your English?"). A two-step rail above the question
  says where you are and lets you go back or skip ahead. The defaults are
  Egypt and A2, so the primary button works on the first tap. Country is the
  23 dialects in `VS.DIALECTS` plus Clear Arabic (MSA); one native `<select>`
  sits invisibly over a document field showing the ISO stamp, English name,
  Arabic name and dialect, so a phone gets its own picker and a keyboard gets
  type-ahead. Level is six cards with a name and a practical note.
- **The learner card is the object.** The right-hand panel is a passport-like
  learner card: two stamps (ISO country code and CEFR code), the English and
  Arabic names, the dialect, the promise and a serial (`EG / A2 · No. 001`).
  It fills itself in as choices change; the changed stamp presses once. It
  deliberately previews no cards — the five starter words are a surprise
  until Today.
- **Nothing is saved until the last tap.** Country and level stay in the
  view's memory while the learner is choosing; closing the tab returns them
  to this screen, not to an empty library. "Add 5 words and start" writes
  both settings, seeds the five starter cards only if the library is empty,
  then goes to Today.
- **One authored entrance.** The card settles onto the desk and the
  highlighter under "five words" draws once. A forward step enters from the
  right and a backward step from the left; focus moves to the new question.
  `prefers-reduced-motion` removes all of it.
- **Offline by construction.** `assets/data/starters.js` ships five complete
  cards for every level (30 in all) with Arabic, definition, example, IPA,
  memory hook, mistake and collocations. No network or AI call happens on the
  first run. `tools/check.py` verifies every group is complete.
- **Edges.** On phones the learner card leads above the questions as a
  compact pass: two columns, the dialect line hidden, `No. 001` at the top
  right. The primary action and back link fit one 390×844 screen. At 320px
  each card column stacks its stamp over the name and the level grid drops to
  two columns. Tablet is one centred 700px column with the full card under
  the questions; from 1024px the questions sit left and the card is sticky
  and slightly rotated on the right. Checked at 320/360/375/390/768/1280 in
  Light and Night, with forced colours and reduced motion.
- **Returning and existing users.** The gate needs all three conditions — no
  profile, no words, no wallet. Anyone with words keeps Today even if they
  never chose a level; Settings still offers the level/Arabic chip. An
  existing learner who opens `#/start` gets a "Back to Today" link, the card
  says the settings are saved, the final action becomes "Save and go to
  Today", and the library is never seeded twice.
- **Empty library, later.** If someone deletes every word, Today shows one
  compact recovery card — Add a word, or "Get 5 starter words" for the
  current level. It is deliberately not the old three-act marketing lesson.

## The desk, photographed (`assets/css/photos.css`)

Two photographs carry the identity into the places text alone was doing
all the work. They are prints on the same desk, not stock decoration:

| Print | Where | Its job |
| --- | --- | --- |
| `wallet-page.webp` | empty wallet | an empty page waiting for the first kept word |
| `library-aisle.webp` | about.html, full width | where the words come from |

- **The frame is paper.** 8px white mat, one hairline, the app's 12px
  corner, a short shadow. It stays white in Night, because a print is a
  physical object on the desk; its caption uses the fixed `--photo-ink*`
  tokens so it never turns pale on white.
- **One caption voice.** A bold phrase, then one quiet sentence. The
  highlighter may mark one word in the phrase, never the whole caption.
- **Bundled, not hotlinked.** Webp files live in `assets/img`, are listed in
  the service worker and in `tools/build.py`, and have intrinsic
  width/height on the `<img>` so the frame never shifts. The local-first
  promise holds offline.
- **Credit is quiet.** The photographers are named once in the about.html
  footer and in the README, never on the working screens.

## The About page (`about.html`)

The only Arabic-first surface, and a static one (`assets/css/about.css`, no app
JS). It keeps the same desk without imitating an app screen:

- Sticky paper header with the brand centred on its own row and the section
  nav centred under it — no CTA competing with the logo. Then a two-column
  hero: the claim on one side, a CSS-drawn mini home screen on the other. The
  preview is decorative (`aria-hidden`, no focusables), so it can never drift
  from the real UI the way a screenshot would.
- Between the teacher and privacy sections, a full-width photograph of a
  library aisle in a paper frame, captioned "كل كلمة ليها مكان." It is the
  page's one atmospheric breath, and the only place the app's photography is
  wide rather than a detail. Photographers are credited in the footer.
- Numbered step cards, a six-tick review ruler, a pair of teacher specimens
  (trap + checked sentence), a hairline feature list, a split privacy card,
  three install cards, native `<details>` FAQ and a tinted final CTA.
- Arabic headings use IBM Plex Sans Arabic; Bricolage has no Arabic glyphs.
  English UI labels are isolated LTR islands, and tap sequences use the Arabic
  word "ثم" instead of a bidi arrow.
- Phones: one column, 16px gutters, header keeps the centred brand and the
  three section links under it. The header never overflows at 320px.
- Tablets get two step cards plus a wide third; desktop splits the hero,
  teacher, privacy and final. The privacy online list becomes two columns at
  ≥1024px.
- Every section anchor clears the taller sticky header
  (`scroll-margin-top: 120px`). No horizontal scroll at 320 or at 1.25× text;
  the ruler stays six ticks.

## Layout

- Content max 1120px; activities max 720px — one task, centred. The study
  card and its answer bar cap at 660px so the activity header, the card and
  the bar share one edge.
- 4px spacing grid (`--s-1` … `--s-8`).
- App bar: 56px on phones, 64px from 600px; opaque paper with a 1px line
  (under Glass: blurred glass). On a computer the bar carries six daily
  destinations as plain text links (Today, Words, Read, Recall, Wallet,
  Add); the Menu — an icon-only ghost trigger — stands alone on the right.
  Beside the wordmark sits the country stamp: the ISO initials, then the
  country's name from 600px, the Arabic chosen at the start. Phones and
  tablets keep the five-stop bottom bar
  (Today, Words, the raised Add, Recall, Wallet) and show the wordmark, the
  stamp and an icon-only Menu in the bar. The Menu opens as a bottom sheet
  below 1200px — phones, tablets and a narrow desktop window — and as a
  floating panel under the bar above it, with a light blur on the page
  behind. Every other screen lives in the Menu.
- **Today and Words are two pages** (v10 final): Today (#/) is the plan, the
  add box (which saves to the wallet for later) and the newest five words with
  "All N words →"; Words (#/words) is the whole library — title, search, status
  chips, filters, the list. Every review found the plan and the library crowded
  together on one phone screen.
- Activities ≤1023px hide the app bar and show their own header: exit, title,
  scope, count, 4px progress. Print stays a browse screen and keeps the tab bar.
- Phones (≤ 599px): answer buttons sit in a fixed opaque bar under the thumb;
  options stack. Print swaps that bar for Download PDF + an icon-only Print,
  fixed above the tab bar.
- Add is two columns from 1024px: form left, a 380px Latest words column right.
- Touch targets ≥ 44px (`--tap`) on every touch screen — one block in
  `components.css` ("Touch screens") sets it for every component.

## The study card (Learn)

The screen a learner looks at for hours is composed like a page in a
notebook, not a pile of centred pieces. Every face — front, back and Meet —
shares three bands:

| Band | What it holds |
| --- | --- |
| Top | CEFR level, word type and frequency — quiet, centred on a recall card, left on Meet |
| Reading body | One idea at a time: the word or the Arabic is the largest thing; definition ≤ 52ch; example in a soft block |
| Foot | The one small action after reading: "Say it in English, then tap to check", "Tap to see the meaning", "Say it once in a sentence", or the wallet hint |

- **Shape.** 660px max, the same edge as the activity header and the answer
  bar; 12px radius, one border, one shadow, no nested card. At 375px it is one
  column and the fixed answer bar never covers the foot.
- **Front, Arabic → English.** Arabic at display size, definition below it,
  then the foot asking for the English out loud before the flip.
- **Front, English → meaning.** The marked word, its sense, and pronunciation
  as one unit: square speaker + IPA. With no IPA the speaker stands bare — an
  empty frame would read as missing data. Foot: "Tap to see the meaning".
- **Back.** The answer (the English word when the front was Arabic; the Arabic
  meaning when the front was English), the memory sentence in its yellow
  band, the example, then "Goes with" / "Similar" as chips. Foot: "Say it once
  in a sentence".
- **Meet.** The same bands, read left-aligned like a dictionary entry: word,
  sound, meaning, a labelled **Example** block, then a separate **Related
  words** group with "Goes with" and "Similar" on their own rows, and the
  wallet hint. The Arabic meaning is capped smaller than the English headword
  (about 1.65rem before the Arabic scale). Nothing is hidden, nothing is
  graded, and the card does not flip. From 600px the one next step stays
  visible in a sticky bar under the card.
- **No notes on the card.** Pronunciation tips and usage traps were louder
  than the word; they stay on the word page (Sounds / Mistakes) and in Speak.
- **Type.** Body measure under 52ch; definition 20px; Arabic set larger than
  the English; foot copy 15px, never under 13px. Motion is unchanged: the flip,
  the highlighter drawing under the revealed word, the card leaving in the
  answer's direction.

## Phones first

Most learning happens on a phone, one-handed, by learners of every age.
Checked at 320, 360, 390, 768 and 1280px at Normal and Larger (1.25×) text,
with 22-letter words and long Arabic meanings:

- Nothing scrolls sideways. An input never widens its page (`.field` and
  `.add-line .field` have `min-width: 0`).
- Every control ≥ 44px; the hero CTA 48px, tab links 54px tall.
- Meta lines and tab labels use 13px (`--text-2xs`); only badge numbers are
  12px (`--text-badge`).
- Every form field is 16px or more on touch screens, or iPhone zooms the page.
- Textareas never resize by hand; they grow with the text.
- Choices never hide off-screen: the status filter scrolls with an edge fade,
  and its sheet drops to one column when a select needs the width.
- Word rows read in one stack, all on one left edge: the status dot hangs in
  a 7px gutter; the headword, its short sense (lower-case, no brackets), a
  one-line ellipsised example in the card's serif italic, then status · type ·
  level · frequency. The sense gets the full row width and up to two lines
  before it clips, so a longer gloss stays readable instead of fighting the
  headword for space; the card holds the full text. A word with no example has
  no empty line, so the row is simply shorter. Hover or keyboard focus tints
  the whole slip and sweeps the card's highlighter under the headword; the CEFR
  level keeps the card's colour. A visible 44px delete sits at the end, a
  sibling of the row button. The Arabic is deliberately absent (v16): it is
  the reward for opening the word card, not a label in the list. The same rule
  holds for "Just added" rows on Add.
- Week strips shorten "Today" to "Now" at ≤360px so seven labels never collide;
  charts use the same 2xs labels.

## The word page (a dialog over the list)

A word row opens the whole word in one native `<dialog>`; the row itself stays
in place underneath. The page behind is inert, keeps its scroll, and dims
under a plain scrim. On a computer the dialog is a centred 760px page
(max 88dvh); on a phone it rises from the bottom as a 92dvh sheet with rounded
top corners and safe-area padding. Opening puts focus on the dialog; Esc, the
close button and the backdrop close it; focus returns to the row that asked.

- **A cream head, white chapters.** The status line, hero and the learner's own
  paper blocks share one cream tint. The chapters between them stay white, and
  a single hairline divides chapters — no boxes, no stacked cards.
- **Hero.** The headword in the spelling face (`--font-word`), letter by
  letter, with one highlighter swipe under it; the speaker sits beside it. The
  short sense follows as a quiet subtitle under the word — no brackets, one
  line where it fits. The IPA follows, then type · level · frequency as one
  quiet line without chips. Under it, the `In Arabic · مثلاً` line starts on
  the left: a quiet label, a hairline dot, then the Arabic at `--ink-2` in its
  own face. The two languages are separated by whitespace, not a rule.
- **Tags and actions.** Tags are plain `#hashtags` with a dotted underline;
  `Fill in with AI`, `Edit`, `Share` and `Delete` are text actions (icon + word,
  44px) with no fills. The AI action is brand-coloured; the rest are ink. The
  three older actions stay together when the line is too narrow, so Delete is
  never orphaned. Delete turns red only on hover/focus.
- **A quick AI refresh.** `Fill in with AI` swaps the card body for the same
  two-step panel as Edit (ask an AI, paste its answer) but writes the answer
  straight back to the word: the status line names the fields it read, `Update
  word` applies them in place, and a card toast offers Undo. A partial answer
  keeps the current word, Arabic and sense label; nothing is saved until
  Update. Cancel returns focus to the button that opened it.
- **When the voice stays quiet.** A speaker tap that produces no sound says
  why in a card toast: sound off (with Settings), a browser without a voice,
  a blocked or busy audio device, no network voice, or a delayed start after
  1.5s. Automatic pronunciation never explains itself; repeated identical
  notices wait five seconds. The toast lives inside the dialog because the
  global toast sits under it on a phone.
- **Bilingual chapter heads.** `Meaning · المعنى`, `Example · المثال`,
  `In context · في السياق`, `Memory · الذاكرة`, `Recall · التذكّر`,
  `Your sentences · جُملك`, then `Mistake to avoid · غلطة تتجنّبها`,
  `Grammar · القواعد`, `Related words · كلمات مرتبطة` and `Sounds · النطق`
  when the word has them. The English title uses the display face; the
  Arabic gloss is small and quiet.
- **Meaning, then Example.** The definition is the largest reading text and
  keeps a 52ch measure. `Other meanings` is a quiet brand link. The example is
  its own labelled chapter, a serif italic pull quote without a bar; one quiet
  row under it holds `Hear it` and `More examples`. More examples open in the
  same chapter with a thin rule at the start, each with its own speaker, and
  end with the Tatoeba credit.
- **Paper for what the learner owns.** `In context`, `Memory` and `My note`
  share the same cream paper. The note is a ruled line, not a grey input inside
  a card, and saves when it loses focus. `Your sentences` lists their own lines
  with a quiet remove; `Write a sentence` is a brand-coloured underlined link.
- **Memory.** A memory hook, when the AI wrote one, is its own paper note: the
  bulb in the margin, a quiet label, and the sentence in English. The chapter
  exists only when there is a hook to read. Every English word is dotted-
  underlined; a tap opens the small word card for on-demand Arabic and
  `Keep in wallet`, with the hook kept as the sentence. Old Arabic hooks are
  left as written — regenerate them with the AI when convenient.
- **Recall.** The schedule is its own chapter after Memory, with the same
  hairline between them: a six-stop ruler (1 · 3 · 7 · 14 · 30 · 60) drawn as
  circles on a connecting line — past stops are soft yellow, the reached day is
  solid, the days ahead are quiet. `Next recall today` and `right · wrong` sit
  above and below it; `Reset to new` is a quiet icon at the end, with Undo.
- **A chapter per note.** Mistakes, grammar, related words and sounds do not
  share a wrapper: each kind of trap gets its own chapter, titled with its own
  label (`Mistake to avoid`, `Grammar`, `Preposition`, `Tense`, and so on) and
  its Arabic gloss. A mistake written for this meaning comes first; its `why`
  is English and every word is tappable for on-demand Arabic and
  `Keep in wallet`, with the reason kept as the sentence. A trap may show only
  the rule when that is all the AI knew. The trap label is not repeated inside
  the chapter. Related words are read, not pressed: `Goes with`, `Similar` and
  `Opposite` are three fixed-label rows with a hairline between them, their
  words separated by middots. The dot follows its word, so a wrapped line
  never starts with one. `Sounds` is its own chapter too.
- **Words inside the text.** Every English word in a definition, example,
  context, memory hook or mistake reason is dotted-underlined at rest; a tap
  opens the small word card inside the dialog — Arabic senses, speaker, and
  `Keep in wallet` — without leaving the word. Esc closes that card first,
  then the page.
- **One page at a time.** Opening another word replaces the dialog's contents;
  leaving the route, following a tag or Share closes it before the next screen
  is drawn. Native modal behavior keeps Tab inside; a small handler closes the
  reverse-Tab gap so Shift+Tab from the first control reaches the note.
- **Nothing is removed without a yes.** Delete a word, Reset to new, remove a
  sentence: each asks in the app's confirm sheet, Cancel holds focus, and the
  toast's Undo restores the word with its progress and note.
- **Night and motion.** The cream head becomes `--surface-2` at night; the
  highlighter becomes a solid band with dark ink. The sheet animates only
  transform (`card-rise` / `card-up`), never opacity; reduced motion turns the
  entrance off and forced colors keep every control legible.
- **Empty states keep the same order.** `No definition yet. Add a definition`,
  `Find a meaning`, `No example yet. Add an example`, then `More examples`.

## Add words (`#/add`)

One job comes first: **Add a word**. The page opens on a single slip — one
large field and `Add`, with `More details` folded under it. The highlighter
draws under what is typed, and Enter adds the word and leaves the cursor in the
field for the next one. Under a hairline, `More than one word?` offers two quiet
doors: **From text** and **With AI**, 60px rows with one line of plain English
each. They are doors, not tabs: choosing one gives it the desk, with
`← Add a word` as the only way back, and Esc does the same.

A CSV or TSV is not a way in on this screen. It is an import of a list that
already exists, so it lives in Backup & export (`#/data`) beside the CSV export
it mirrors; a quiet line at the foot of the page says where to find it.

To the right on a wide screen (380px, from 1024px) and below the slip on a
phone, the newest words are the receipt: three rows on a phone, six on a
desktop, headword then state, newest first, never Arabic. Adding one word keeps
the page where it is, clears the field, marks its row, and lets the toast say
what happened — no jump to the library. An empty shelf is one folded line,
`What happens after your first word`, with Today / Tomorrow / Then; it teaches
the method without competing with the field.

The install invitation never appears on this screen: adding a word is a capture,
not browsing, and a modal has no business between the learner and the box.

### With AI (`#/add?tab=ai`)

Four numbered steps: your words → ask the AI → paste its answer → check and
add. They are a checklist, not a form: only the current step is open; a finished
step folds to a one-line receipt with `Edit`, and the steps ahead are titles
only, dimmed. Copying the prompt or opening a chat moves straight to Paste; a
paste that parses at least one word moves straight to Check. Typing never moves
the page on its own, and each step that needs a decision keeps its own Next
button. The new step's heading takes focus and the live region says
`Step N of 4 — …`, so a screen reader hears the move.

The ask row is the same component in both AI places (`VS.aiAsk`): three
provider cards — ChatGPT with the OpenAI knot, Claude with its starburst, and
`Copy prompt` for Gemini or any chat. Each mark sits in its own soft tile
(mint for ChatGPT, terracotta for Claude; both lighten at night); at 480px the
provider cards lose their second line, under 720px they become two cards with
Copy full width.

**One card per meaning.** The prompt asks for complete cards, not a word and a
translation. A lone word with no context may come back with up to four blocks —
`play` = يلعب (games and sport) and `play` = يعزف (music) are two cards — but a
sentence, an Arabic meaning or a sense label locks the answer to exactly one
meaning. Several typed words get one block each (two only for a very common
second meaning); a topic gets one per word; Arabic gets one per item. Every
block carries the same lines: `word`, `sense`, `arabic`, `definition`,
`example`, `type`, `level`, `ipa`, `synonyms`, `antonyms`, `goes with`,
`memory`, and a `wrong` / `right` / `why` mistake. Every line is English except
`arabic`; the memory hook and the mistake's `why` are English too, with Arabic
kept for the meaning line and for on-demand translation in the card. `sense`
is required — two to four English words naming this meaning, never just a part
of speech — and the parser derives one from the definition when an answer
still leaves it out, so the muted label beside a headword is never blank. The AI is never asked for
tags and the parser ignores any it volunteers; tags belong to the learner
alone. A dash (`—`) means "nothing honest to say", never an empty field to fill
with invention.

**Checking the answer.** The answer lands as a numbered card per meaning, with
the sense label beside the headword and type · level · IPA underneath. On a
phone a long headword keeps its own line and the status chip wraps below it;
the IPA is a single unit, so it moves to its own line rather than splitting
mid-symbol. A sticky toolbar above the cards carries the learner's `Tags for
this batch` and the ready count; the cards themselves start closed as
`<details>`, so ten words are ten quiet lines instead of a wall of fields.
Opening one shows the meaning first — Arabic, sense, definition, example — then
type, level, IPA, and `More of the card`: similar, opposite, word partners,
memory hook, and a boxed `Mistake to avoid` with Wrong / Right / Why. `Add N`
waits in a bar fixed above the phone tab bar, so it never scrolls with the
cards; on a wide screen the toolbar carries the same action. Each card has one
checkbox outside its `<details>`, so ticking it never opens the card; its status
chip says **Ready**, **Another meaning**, **Needs Arabic**, **In your library**
or **Repeated**. A word already kept with another Arabic meaning says **Another
meaning** and keeps its fields; a duplicate of the same headword and the same
Arabic says **In your library** and folds them away. The sense label names a
meaning, but the Arabic is what decides whether two cards are the same word.
When a paste adds nothing, the line under the box says why: already in the
library, or a second meaning still missing its Arabic.

**Copy is never a dead end.** `Copy prompt` uses the Clipboard API, falls back
to the old selection trick, and if the browser blocks both, opens a sheet with
the prompt already selected plus `Try again`. It never writes the prompt into
the learner's answer box. In Edit, a parsed answer fills the fields, closes the
AI panel and puts focus on the first filled field so Save is in reach.

**After Add.** A successful batch opens `#/words` at once, with the new words
marked, so the learner sees what they just made instead of an empty form. The
wizard returns to step 1 with empty fields for the next batch; the batch tags
stay, because a study session usually keeps the same tag. The install
invitation is removed as soon as the wizard leaves step 1 — a sheet that steals
focus between steps is the opposite of help.

## The wallet (`#/wallet`)

Words saved for later — typed here, or kept while reading — not a second
library. Nothing in it is studied or scheduled until the learner chooses.

- **What is kept.** `{ id, word, sentence, source, kind?, arabic?, folder,
  added }` — the word, the sentence it was met in (optional when typed), where
  it came from (`kind: "meaning"` when tapped in a definition), the Arabic the
  learner typed or the word card showed (or the lookup after an English word was
  typed, Auto-fill on and online only), its folder, and the day. The id is the
  word, so it cannot be kept twice. At most 300.
- **Folders (v19).** `state.walletFolders` is `[{ id, name }]`, built-ins first:
  `general` → **General** (quick saves), `shared` → **Shared** (a friend's
  words). Both can be renamed, not deleted; a custom folder can be created,
  renamed and deleted (its words move to General). Names are trimmed,
  whitespace-collapsed, 40 characters, unique ignoring case; "All" is reserved
  and the cap is 50. Every entry carries a folder id. Old saves migrate by
  `kind === "shared"`; unknown ids fall back the same way. The chosen folder
  lives in the address (`#/wallet?folder=film`), so a refresh or a link keeps
  it. Chips are the filing tabs: **All**, every folder with its count, then
  **New folder**. Header, pocket, search, bulk AI, empty states and **Clear**
  all follow the selected folder; the tab badge stays the whole wallet.
- **Three ways in.** The pocket's capture line — one field and `Save`, English
  or Arabic. Arabic is saved exactly as typed, with no lookup and no English
  first: the slip is Arabic until the learner chooses it, and `Make with AI` or
  `Add now` carries it to Add → From Arabic, where the English is filled in
  next. English is looked up only when Auto-fill is on. "Add where you met it"
  opens an optional sentence under it; Undo in the toast. Or, reading, tap a
  word in an example or a meaning → the word card → `Keep in wallet`. Or a
  friend shares a list (`#/shared`) and the learner chooses **Save for later**
  (Shared).
- **The page (v20): a pocket of filed cards.** Two columns from 900px — a
  340px sticky pocket and the slips it holds — and one column on tablets and
  phones, pocket first. The pocket is a card with two stacked slip edges
  peeking above it (`wallet-pocket-edge`), so it reads as a place words go, not
  a toolbar. It holds "Keep a word", the saved count, the capture line and, in
  its foot, the bulk AI action as a tonal button — never the page's primary
  action. Slips are loose index cards, not the library's bound `.word-list`:
  a plain tabular index number (`01`) in the margin, the word at 17px/700 with
  a square speaker, the Arabic behind a small **TRANSLATION** label, the
  sentence set as a serif margin quote with the word marked, then one meta line
  (folder tag as a quiet text button · where it came from · saved when).
  There is no footer rule: Make with AI, Add now and a quiet remove sit on
  spacing alone, and the slip is one continuous card. On a phone the
  doors keep their words and drop their icons. The folder tag opens the move
  sheet; moving, removing and clearing offer Undo. Empty is `.empty` with a
  quiet wallet tile. Tokens only, 13px text floor, 44px targets, Light and
  Night.
- **Clear (v20).** A footer row under the slips, not a floating red link: a
  quiet line on the start ("Saved on this device, inside your backup") and, on
  the end, `Clear wallet` / `Clear folder` as a bordered `btn-danger-quiet`
  with a trash icon. It is the page's one danger door, so it looks like a
  button — tinted `--bad`, 8px radius, 44px on touch, a `--bad-soft` hover —
  and never like an alarm. It asks in the app's own confirm sheet, names the
  scope in the title and clears only what is on screen.
- **Always reachable.** Desktop: `Wallet` is a labelled link in the top nav
  (app.js `NAV`). Phones and tablets: Wallet is the fifth bottom tab, at the
  end after Recall, and Progress lives in the Menu; the wallet no longer has
  a top-bar icon. Its count is the same yellow badge as Recall's.
- **Counts in the bars.** Recall (due) and Wallet share one badge: the
  highlighter yellow with dark bold figures, a 2px paper ring where it sits on
  an icon.
- **No scrollbars.** The app draws none (`base.css`); scrolling is unchanged.
- **One focus ring per field.** `.field:focus-within` draws a single 2px accent
  ring over its own border (system.css); inputs inside it draw none.
- **Clean addresses.** The app lives at its folder (`/#/wallet`), never
  `index.html`: links point to `./`, the manifest uses `./#/…`, and arriving on
  `/index.html` rewrites the address in place (app.js `VS.cleanPath`).
- **Two doors.** `Make with AI` (tonal) opens Add → With AI with the word typed,
  its sentence and its Arabic carried into the prompt ("use THAT meaning"); the
  learner asks ChatGPT or Claude, pastes, checks, then adds. `Add now` (quiet)
  adds the word to the library now, its sentence as "where you met it", its
  Arabic kept, and Auto-fill completes the rest in the background — edit it any
  time; Undo in the toast. With Auto-fill off it opens the filled-in Add form
  instead (nothing leaves the device). When the word joins the library — even as
  its base form — it leaves the wallet. **Make all with AI** works on the
  selected folder (up to 30), suggests the folder name as the batch tag, and a
  successful add offers **Study** for that tag.
- **On Today.** The compact box under the plan saves to the wallet's **General**
  folder, not the library: placeholder `Save a word or phrase for later`, button
  `Save to wallet`, and one quiet note under it — `Saved for later · English or
  Arabic · wallet folder: General`, plus
  `N in your wallet →` while the wallet has words. A pasted English sentence
  (5+ words) still opens Add → From text, and Arabic is checked before that
  route. The learner decides in the wallet when a kept word becomes a library
  word. An empty library offers Add a word, or "Get 5 starter words" for the
  current level; those five are complete cards, not a wallet entry.
- **Loss is reversible.** Remove, move and Keep show Undo; Clear wallet (or
  Clear folder) asks in the app's own sheet and offers Undo. Reset progress
  keeps the wallet and its folders; Start over deletes the wallet and returns
  to General + Shared. Backup includes the wallet and its folders; merge joins
  folders by id then name, remaps entries and unions by word.

## The wordmark

`VocabStudy` beside the brand mark — nothing else. The bar keeps its room for
the destinations; the name is the whole lockup in the app bar and on the About
page.

## The app bar on desktop (≥1024px)

The wordmark on the left, the chosen country as a small highlighter stamp
beside it (ISO initials, then the name), then six daily destinations as plain
text links, each with its count but no icon — Today, Words, Read, Recall,
Wallet, Add. The Menu is alone on the right: an icon-only ghost trigger with
a hamburger. Add is a page like its neighbours, not a special button — the
plus belongs to the raised phone tab. Menu opens the map and keeps a small
dot when the current screen lives only inside it. The stamp opens the same
level-and-Arabic sheet as the profile chip. No breadcrumbs on a browse screen
(the highlighted link and the page title say where you are). Below 1024px the
bar keeps the wordmark, the stamp (the initials alone on a phone) and the
icon-only Menu trigger — the hamburger carries the meaning on its own; the
bottom tab bar carries the five touch destinations and the raised Add.

## Feedback

There is no floating development note: the app is finished enough to live
without one. Feedback lives in Settings → *Help shape VocabStudy* as the same
two buttons — WhatsApp (+20 114 304 4699, a greeting typed) and Gmail
(nagdista@gmail.com, a subject typed). Nothing is sent until the learner
sends it.

## The study card (v14)

The card is a page from the same notebook as the word card: cream paper, a
dark hairline, an index line at the top and a dashed fold at the foot. The
index line says which side you are on (`Front · العربية`, `Back · English`,
`Meet · أول لقاء`) and then type, level and frequency as one typographic run
— never three chips. Everything under the headword is ONE left-aligned
column under a hairline: where you met it (or the example) as a serif italic
margin quote with a highlighter rule, then "Goes with" and "Similar" as
label | words rows with a fixed 5.75rem label column (stacked under 420px).
The example is a pull quote, not a grey panel; word partners are separated
by middots, not pills. On Meet, the head is a bilingual-dictionary row — the
English word and sound left, the Arabic on the right edge — with the
definition under both (stacked under 480px).

## The end of a round (results)

A page, not a dashboard: one left-aligned editorial column, a quiet
`Round finished` kicker, the title in a highlighter, then the score as a
ruled tally across the page (label above value, hairline between columns)
instead of three floating stat boxes. The teacher's line is a margin note;
"Moving forward" is a ruled list on the page, not a stack of cards. Actions
sit left, primary first. "Words to look at again" uses the same tray as the
word list. On phones the tally keeps three columns and the actions become a
full-width primary over two secondary buttons.

## Match (`#/…/match`)

One cream worksheet (`.match-board`, the flash card's paper: `--mark-soft`
38% over surface, `--surface-2` at night) at the wide activity width —
860px, the one documented exception to the 720 activity measure, because
two columns of meanings need the room. Its padding starts at `--s-3` on
phones so the tiles keep theirs.

- **The head teaches in place.** The status line (two reserved lines,
  three on phones, so the board never jumps) says what to do next, names
  the picked word or meaning, and after a tap says the outcome:
  "Correct. Nut means …" or "Not a pair. Nut means … — you chose …".
  A miss is a mini-lesson (the Quiz rule): both tiles keep the margin-note
  treatment — their own border, a 4px red start edge, ✗ — until the next
  tap, and grading still happens at the moment of the miss. The pair
  count sits at the head's end; misses join it in neutral ink only after
  the first, because red belongs to the moment, not the corner. There is
  no second progress bar: the activity head's bar counts boards, the
  count counts pairs.
- **Tiles are index cards, start-aligned.** The word (word face, bold)
  with its sense quiet beneath — no brackets; the Arabic in its own face
  at the Arabic scale, reading from its own edge. Both columns step to
  shared rows (subgrid), so a two-line meaning never breaks the row
  rhythm. The mark slot at the end is always reserved, so nothing shifts:
  a dot when selected (the `.choice` recipe — brand border and soft fill,
  ink text), ✓ when matched. A matched pair wears the full
  `.option.is-right` green for its moment, then settles to quiet ink with
  a green check: green for the instant, never a wash that stays.
- **The board turns gently.** The last pair is confirmed (~1s) before the
  next board deals, and focus lands on the next tile (same column, then
  the other), on a new board's first English tile, and on the results'
  primary action — a matched tile going disabled must never drop a
  keyboard learner back to the page top. Arrow keys move inside a column
  and across to the same row; Tab order is unchanged. Outcomes are
  announced in the sr-only live region, written after the render that
  rebuilds it; picks are not announced, because `aria-pressed` and the
  spoken word already say them. No combo: a board is one parallel task,
  not a streak of answers. The hidden clock stays hidden; the time still
  lands in the results.

## Quiz (`#/…/quiz`)

Five question shapes on one desk: the question card is the study card's
cream paper (`.question`, `--paper-card` like `.flash-face`,
`--surface-2` at night) with the options inside it — one board for
question and answers, like Match — and the teaching after an answer is
a margin note ruled below the board on the desk, never a floating
panel.

- **Options.** The word first, its sense quiet beneath it (no brackets —
  the Match tile grammar); Arabic options in their own face, reading
  from their own edge. Both rows take the taller option's height, and
  the mark slot at the end is always reserved, so ✓/✗ never shift the
  text when they appear. The number chip stays neutral in every state:
  it is a keyboard hint (1–4, and the group says so for screen readers),
  not a verdict. Right is a soft green fill with ink text and a green
  ✓ for its moment, settling to quiet ink (the Match parity) once the
  note is read; wrong is a neutral surface with a red-tinted full border
  and ✗ — the verdict's colour lives in the border and the mark, never
  as a wash over the word being read. The pop and shake play once, then
  settle, so a re-render never replays them.
- **The feedback is a ruled note** (`.feedback-quiz`, Quiz only — Spell
  keeps the boxed `.feedback` inside its own card, where the box gathers
  its letter diff): a hairline over the verdict, its icon and title
  coloured, nothing else. The word follows with its speaker and sound,
  the Arabic anchored under it at the start edge — never floating at the
  far end of its own line — then the definition at reading size, then
  the example as a margin quote with the highlighter rule, exactly as on
  the study card. Correct and wrong get the same quiet treatment; only
  the verdict mark differs. A wrong pick is named on its own ruled
  lines — *You chose*, the word with its Arabic, its short definition —
  instead of an Arabic chip stranded in the middle of an English
  sentence.
- **Focus.** A new question starts at its first option and is announced
  ("Question 3 of 20. …"); answering moves focus to Next, and the
  outcome is spoken from the sr-only live region written after the
  render ("Correct — … means …" / "Not quite — … You chose …"). On
  phones the note is brought into view above the fixed Next bar. The
  listening word plays once, when its question arrives — not on every
  re-render while it waits.

## Share with (`#/share`, `#/shared`)

Send words to a friend; the friend opens them and learns them too
(docs/SHARE.md). The words travel inside the link's `#` part — no server,
no account; progress, notes and your own sentences are never sent.

- **Send** — four numbered steps (`.act-n`): Choose the words (starts from
  where you came: the Words filter, one word's page, or All/New/Learning/
  Mastered + a tag; a search; ticks; "12 of 40 chosen"), Say what it is
  (title, your name — kept as the `shareFrom` setting — a note), What goes
  (Arabic · definition and example · part of speech/level/IPA · where I met
  it, or Words only), Send (the phone's share sheet, Copy link, Copy message,
  QR code while the link fits one, Download a file). The link line says how
  long the link is and warns in `--note` past ~6,000 characters.
- **Receive** — the title as the heading, "From X · N words · K already
  yours", the friend's note in a `--note` panel, the words as full rows (word,
  Arabic, definition, example, where they met it, speaker; already-yours rows
  unticked and faded), a tag (the title), "Use their Arabic", then `Add N to
  my words` or `Save for later` (wallet, "Shared by X"). Done: `Learn them
  now` (`#/pick/cards?tag=…`), See them in Words, Share them on. A cut link
  opens a calm page that says what to ask for. First run waits: the shared
  words come before the level/dialect sheet.
- **Layout** — desktop: the words left, the steps right (380px); below 1024px
  one column and a bottom bar (on `<body>`, so the page's entrance transform
  can't pin it) that brings you to Send while it is out of sight. Phones:
  one action per line; the Arabic sits under the word.
- **Ways in** — Share beside Print & PDF on Words, "Share these words" in
  Manage, a share tool beside Edit and Delete on a word's page.

## Share VocabStudy itself (v15)

A separate, faster flow from sending words: the whole app, in one message.

- **Where.** Menu → The app → Share VocabStudy, on every screen size. One
  tap opens the Menu, one opens the sheet. Today carries no Share
  VocabStudy card: the home screen is the plan, not a billboard.
- **What it says.** The message is built from the learner's chosen dialect
  (Egyptian, Gulf, Levantine, Maghrebi, Iraqi, Yemeni, and a simple MSA
  fallback) and stays simple enough for any Arabic reader: free, no account,
  works offline, keeps the words you meet and brings them back on the right
  days; then `https://vocabstudy.nagdista.com/`. It is not a translation of an
  English pitch.
- **How it sends.** The phone's native sheet first when the browser supports
  it, then WhatsApp, Telegram, X, Facebook, LinkedIn, Email and SMS as plain
  links, plus Copy message and Copy link. A preview of the exact message sits
  above the channels; the URL is its own LTR run, so its trailing slash never
  jumps to the front of the Arabic line.
- **Nothing to measure.** No tracking pixel, no third-party script and no
  learner data in the link — the URL is only the app.

## The community door (v16)

One URL, several handles, no network call: `VS.COMMUNITY_URL` in `app.js`,
and the identical literal in the static About page (which has no app JS).
It opens `https://chat.whatsapp.com/EHuPYovOMIvCGPRdAZ28kT` in a new tab.

- **Menu.** A row in The app, with "Updates and app talk on WhatsApp" and an
  external arrow. It is a door, not a destination: paper, a brand-coloured
  mark, no green fill.
- **Today.** One dismissible row under the capture bar, and only after the
  learner has added a word — never on the first-run screen. It names the
  community in words, carries the WhatsApp mark in the brand colour, and
  one tonal Join opens the group in a new tab. The X stores the date and
  keeps the row away for 14 days; Menu → The app → Community remains the permanent
  door. The row sits in the page flow: never fixed, never a modal, never
  over a lesson.
- **Elsewhere.** Settings → Help shape VocabStudy, one quiet line under the
  share sheet's channels, and a CTA on the Arabic About page. The community
  never becomes a nav destination and never floats over the page.

## The Menu and the bottom bar (v23)

The bars hold what a learner needs every day; the Menu holds every place. It
is one native `<dialog>` — a floating, right-aligned panel under the bar from
1200px, a bottom sheet below that — rebuilt on every open so its counts and
notes are true at that moment. The trigger is the hamburger alone; the
internal `index*` names and `#indexBtn` keep their old spelling to limit
churn.

- **Top bar.** On a computer the wordmark, the country stamp, six text
  destinations (Today, Words, Read, Recall, Wallet, Add), and the Menu alone
  on the right. On a phone the wordmark, the stamp and the icon-only Menu
  trigger; the bottom bar carries the five touch destinations and the raised
  Add. The stamp is the country the learner chose at the start — a 27 × 21px
  tag in the start screen's highlighter yellow, with the ISO initials and,
  from 600px, the country's name. It opens the profile sheet, so changing
  country stays one tap away. The trigger is a ghost square with a
  hamburger, no chevron and no label. A small dot appears when the current
  screen lives only inside the panel (`stats`, `week`, `share`, `shared`,
  `print`, `data`, `transfer`, every practice mode, Articles, and Learn new
  words).
- **Three learning groups.** Study (Today, Recall, 5-minute review, Learn new
  words, Articles), Practice (Cards, Quiz, Spelling, Matching, Use it, and
  Speaking when the browser can listen), and Library (Your words, Add words,
  Wallet, Print & PDF, Share words, Shared with you) fill three columns.
  Practice opens only once the library has a word; it practises today's words
  when there are any, otherwise the whole library. Matching appears from two
  words, Speaking only where the browser can listen and Speak practice is on,
  so the map never offers a dead end. Recall and Wallet carry the same counts
  as the bars. The current place is `aria-current="page"` and a tinted row,
  never a second highlight colour.
- **A utility band, not a footer.** Progress (Progress, Your week) and The app
  (Settings, Backup & export, Move to a device, Share the app, Community,
  About) sit on tinted paper under the three groups: Progress on the left, The
  app in three compact columns, and the privacy promise as one quiet line
  closing the band. The labels do the work — one line each, no descriptions —
  so the utilities never compete with the learning places. There is no
  next-step CTA: the live note under the title already says what is waiting
  (`8 words due today`), and Recall is a row in Study like every other place.
- **One field through the map.** A search at the top filters every row by its
  group, label, description and a small keyword list (`quiz`, `test`,
  `اختبار`), so English and Arabic names both work. The note under the title
  becomes `N places match`; a no-results state names the query and offers the
  whole map back. The field keeps focus while the rows change. `Ctrl/⌘ K`
  opens the Menu from any screen and puts the caret in the field; `Enter`
  opens the first match and `↓` steps into the rows. On a phone the sheet
  holds the height it opened with while filtering, so the field never moves
  under the thumb.
- **A rail on touch.** Below 1200px the five group names sit in a single row
  under the search, with no rule under the row. It follows the scroll, and
  tapping a name jumps the body to that group and puts the first row in
  focus. The current name is brand ink and a step heavier. Group headings
  stick to the top on a phone, so a long map always says where the learner
  is. The rail leaves while searching; the five names fit on every phone, so
  it never has to abbreviate or hide.
- **Layout.** Three columns with descriptions plus the utility band from
  1200px; two columns from 600px; one column under 600px. At 1024px the same
  labels would wrap, so the Menu becomes a sheet below 1200px while the rest
  of the app keeps its 1024px bar. The top panel is the width of the app's
  content frame — never wider than the wordmark and the page cards — and
  floats under the bar, its right edge lined up with the Menu trigger. A 2px
  blur on the backdrop softens the page behind it, on a computer and a phone
  alike. The sheet is at most 90dvh and 560px wide, centred at the bottom; a
  phone sheet takes
  the full viewport width and at most 90dvh. A phone held sideways (under
  540px tall) gives the map the whole screen and folds the head to one row —
  title, field and close — so the body keeps the little height there is. The
  body scrolls alone; the head stays put.
- **Behaviour.** `closedby="any"` gives light dismissal where supported, with
  a pointer-position fallback for Safari. Escape clears a search before it
  closes the map; the ×, the backdrop and choosing a row close it. A manual
  Tab loop keeps focus inside even where the browser would hand it to the
  chrome, and includes the search field. A hash change closes the panel, so
  the map never floats over a page it was not built for.
- **Motion.** The panel drops 8px from under the bar from 1200px and rises
  28px from the thumb as a sheet below 1200px; the backdrop fades. Reduced
  motion removes both and makes a rail jump instant.
- **Glass, Night and forced colours.** The trigger is glass; the panel itself
  is solid `--surface` so labels and focus never compete with the page
  behind, and the utility band is `--paper`. Night uses its own paper and
  lines. Forced colours paints the current row and the active rail name with
  Highlight/HighlightText and keeps the Menu trigger as
  ButtonFace/ButtonText.
- **Bottom bar.** Five even `1fr` columns: Today, Words, the raised Add,
  Recall, Wallet. Add is a 54px ink rounded square that rises 13px above the
  edge, with a 4px surface ring. The plus is the whole label — the word under
  it was noise — so the link carries `aria-label="Add words"` and the four
  destinations keep their words. The order keeps the four destinations'
  relative order and puts the one action in the thumb's centre; desktop keeps
  its own labelled order (Today, Words, Read, Recall, Wallet, Add, then the
  Menu alone at the right edge). The bar is 69px with safe-area padding;
  `--tab-clear` (94px) gives
  browse pages, toasts and the break card room for the raised Add square.
- **Motion.** A real tab switch settles the new current-tab block once (140ms,
  0.84 → 1); a due or wallet count that changed pops once. There is no
  sliding indicator between tabs. Re-renders that keep the same place do not
  replay either.
- **Focus.** On a computer the Menu opens with the search field ready, so
  typing is the first thing that works. On touch it opens on the close
  button, so no keyboard covers the map. Closing returns focus to the
  trigger.

## Mixed direction and the AI hand-off (v15)

Arabic and English share almost every screen, so direction is explicit instead
of guessed. Every Arabic display carries `lang="ar" dir="rtl"`. Every mixed
line (context, example, memory hook, note, learner sentence, wallet sentence,
AI context) asks `VS.ui.textDir()` for its paragraph direction — taken from
the first letter — and renders through `VS.ui.mixed()`, which wraps each
detected run in an isolating `<bdi>`, including Arabic punctuation and digits.
On an Arabic-first line `mixed()` also wraps the English runs in
`<bdi dir="ltr">`; `dir="auto"` alone misreads such a line because the Arabic
run is itself isolated, so the auto scan never sees the first Arabic letter.
`.ar-chip` is `unicode-bidi: isolate`. The result is that an Arabic phrase
inside an English sentence keeps its order at 320px and in Night.

The AI open is synchronous on purpose: the clipboard write starts while the
tap still has focus, the chat opens in the same turn with the prompt in the
URL, and the "Your prompt" sheet is kept only for the case that actually needs
it — a prompt too long for the URL whose copy also failed. A prompt already in
the chat never hides behind a dialog.

The quiet-Arabic rule holds across the new work: Arabic is `--ink-2` on the
word page and `--ink-3` in list rows, never bolder than the English it
supports; in the list and the card a sense is lower-case and muted, stacked
under its headword without brackets — a second line in the row, a subtitle in
the card.

## A tapped word (the word card)

Any word in an example or an English meaning (word page, study cards, More
examples) is a quiet button. A tap opens **the word card** — a focus moment,
not a menu:

- **Focus.** The page dims (`--shadow-rgb` at .32, no blur); the tapped word
  is lifted above the dim in its own type with a 2px brand ring; the card
  sits beside it with a pointer, on the sheet layer (only toasts are above).
  Focus moves into the card and stays there (Tab cycles); Escape, a tap
  outside or a new screen closes it and returns focus to the word. The card
  follows its word every frame, so a card sliding in or a scroll never
  leaves the pointer behind.
- **Content.** The word and its speaker; then the Arabic, which loads by
  itself the moment the card opens (Google, then MyMemory; only that one word
  is sent, and only while Auto-fill is on). It sits in the app's `--note`
  panel: the app speaking, not the learner's memory. The main meaning is
  large IBM Plex Sans Arabic; under a hairline, one row per part of speech —
  the English label in a fixed left column, each Arabic term its own chip.
- **One choice.** `Keep in wallet` (tonal, full width). Nothing is kept on the
  tap itself. Already kept or already a library word → a plain state line.
- **States.** Waiting: two still bars (no loop). Offline, translation off,
  or no answer → one sentence, with Try again where it helps.

## The card studio (`#/image`)

A word card can become a picture. `Card image` in the card's actions closes the
card and opens **the studio**, a screen of its own (`#/image?id=…`) with a large
print, one quiet column of choices, and room for the next shape or paper. The
image is the app's public face, so it uses the Study Desk identity itself
rather than a separate social template.

- **The print under the lamp.** The stage stays dark in both app themes: a
  print is judged under a lamp, not on the wall it will hang on. The canvas
  floats on that desk with one restrained shadow, a `1080 × 1080` chip, a
  summary line (`Square · Daylight · Highlighter`) and the state of the 2×
  file. The page header carries the word as its title, the type · IPA · level
  facts and a way back to `All words`.
- **A preview first, a file second.** The canvas is painted at 1× so choices
  feel immediate; Download PNG and Share image paint a second canvas at 2×
  (2160px wide) and only then leave the app. Square is 1080×1080, Story
  1080×1920; Daylight is warm ivory, Lamplight a dark notebook page; the focus
  is Highlighter or Ink. A new ratio is a `FORMATS` entry, not a second
  drawing engine. Files are named for what they are
  (`vocabstudy-serendipity-story-night-ink.png`).
- **Three quiet decisions, one strong exit.** Shape and Paper are drawn as
  miniature sheets and real swatches; Focus is the mark itself — a chisel
  marker stroke for Highlighter, a drawn pen rule under the baseline for Ink.
  Each is a 60px card with `aria-pressed`, a check and a one-line reason (`1:1 ·
  feed`, `Ivory paper`). Download PNG is the only primary button; Share image
  is tonal and hands the PNG to the system share sheet where files are
  supported, falling back to a save. The fine print says what the stamp does
  and what never leaves the app.
- **A phone gets the thumb's door.** Below 1024px the choices stack under the
  print and the global tab bar steps aside: the studio ends in a file, and a
  raised Add over the sheet's footer is the wrong door. The back link, brand
  and menu still carry navigation. A dock slides up only once the print has
  left the viewport (`IntersectionObserver`, not a scroll guess), so it never
  covers the first choice, and it steps aside while the panel's own Download
  and Share are on screen. It sits above the safe area and repeats the two
  actions; the panel keeps the labelled buttons for keyboard and screen-reader
  use.
- **States are part of the page.** While fonts, the QR encoder and the link
  are prepared, the stage shows a paper skeleton with a shimmer and the line
  "Writing the note…". The export chip reads `Rendering 2×…`, then `2× file
  ready` (or `2× unavailable`). A failure becomes a card on the same desk
  with the reason and Try again; `aria-busy` and a live region carry the same
  news to a screen reader.
- **The press is held.** Exporting is the one slow job in the app, so the 2×
  paint raises a modal press sheet: a sheet under a scanning bar, the size
  being written and `Painting` → `Packing` → `Ready`. It cannot be dismissed
  (no Escape, no backdrop tap) and page scroll is locked, so a second press
  cannot start a second canvas; when it closes, focus returns to the button
  that opened it.
- **Dictionary only.** The image carries what a dictionary teaches: word,
  learner-written sense, IPA, type, level, Arabic, definition, example. Never
  the learner's context, notes, tags, memory hook, or "your sentences" — an
  image leaves the app, and those are theirs. A sense guessed from the
  definition is omitted rather than shown as a fragment.
- **Paper, not a poster.** The card is one sheet of warm paper on a linen
  desk: a torn left edge with bite marks, page-stack slivers at the
  bottom-right, paper grain and fibres, and a layered cast shadow. Daylight is
  ivory `#fbf7ed` on a warm `#d7d1c4` desk; Lamplight is a dark notebook page
  `#1b2230` under a lamp, with an ivory stamp. The highlighter wash, the ink
  pen rule and the postmark are the only accents. No wire binding, boxes,
  plaques or chips.
- **One written voice.** Instrument Serif italic carries the headword (up to
  132px Square / 204px Story, shrinking to 54 / 74) and the sense (44 / 68);
  Newsreader sets the definition (40 / 52) in roman and the example (36 / 48)
  in italic. Labels are Newsreader italic, lower-case and quiet (22px Square /
  28–30px Story) in `--ink-2`, never tracked caps. The IPA is Charis SIL
  (22 / 28), as a dictionary sets it. Aref Ruqaa sets the Arabic (up to 88 /
  126px, three / four lines), right-aligned, in bare consonants — the app
  keeps every vowel and the QR carries the exact entry. Caveat appears only
  in the two places a person would write by hand: `a word for you` beside the
  wordmark and `Keep this word.` at the close. Bricolage is the printed
  wordmark; Atkinson is kept for the rubber postmark. Size, weight and italic
  do the work of hierarchy, so the page does not change voice between blocks.
- **A printed header, a written hero.** The blue V tile and Bricolage wordmark
  sit on the left, the handwritten note on the right, closed by a 1px
  hairline. The headword is the largest thing on the sheet and carries one
  highlighter stroke: a broad, nearly blunt two-pass swipe laid first with
  `multiply`, so the ink stays crisp on the colour. Under the lamp that wash
  would turn olive, so Night keeps a narrow gold line just below the baseline,
  softened at both ends. The sense follows in Instrument Serif italic, then
  one facts line: type · IPA · a hand-circled CEFR level. A missing field
  simply disappears.
- **The body is one bilingual note.** The Arabic is set in Aref Ruqaa and
  right-aligned; its `in arabic` label stays on the left margin, centred
  against the word rather than pinned to its baseline. The definition follows
  under `the meaning`, the example under `as in`, with a small serif quote
  hanging in the margin while every written line keeps one left edge. Long
  fields are measured. On a tall sheet the body may grow to fill the page,
  but never meaningfully past the line that introduces it; when an entry is
  too long the example leaves first, then type falls to 0.74 / 0.76, and only
  then is one line taken from the Arabic or the meaning — never an ellipsis on
  a word the learner is trying to remember.
- **A closing that stays on the sheet.** `Keep this word.` is the one
  handwritten CTA; `Scan the stamp to keep it.` and the domain are Newsreader,
  not a UI sans. The postmark carries the date; the perforated stamp carries
  the QR (172px Square / 234px Story, with a 136 / 186px code). Spare height
  on a short note is shared between the space after the word (up to 64 / 430)
  and the gaps between the voices (up to 40 / 280), so the page opens up
  instead of ending in one dead band.
- **The QR is the point.** The stamp encodes the whole dictionary entry —
  word, sense, type, IPA, level, Arabic, definition and example — as the same
  compact one-word `#/shared` link the Share screen uses, so scanning opens
  VocabStudy with exactly what the picture showed, ready to add. `keys:
  "adepli"`; context and other private fields are never in the payload. M
  correction is the default; a long entry drops to L only when M would shrink
  a module below 2 logical px. There is no staged trimming any more. The stamp
  itself is the quiet zone.
- **Measured, not guessed.** Every block, label included, is sized before it
  is painted, so nothing clips or overlaps. One- and two-word entries stay on
  one line whenever one fits; a long single word hyphenates at its fewest
  lines; a multi-word phrase avoids a stub last line. Direction follows the
  letters that carry the field: a pure Arabic translation is set RTL, while
  an English example that quotes one Arabic word stays LTR.

## Confirming a loss

The browser's `confirm()` is never used: it blocks the page, wears the
browser's voice and cannot be styled. `VS.confirm({ title, body,
confirmLabel })` returns a promise and renders the app's own sheet:
`role="alertdialog"`, a red trash mark in a soft tile, the loss stated in one
sentence, Cancel first with the focus, and the action named in red
(`btn-danger`). Escape or the backdrop answers no. On phones it rises from
the thumb edge like every other sheet; on wide screens it is a small centred
page.

## The profile chip

Who the AI writes for is a small bookplate, not a settings row: a soft
`--brand` tile with the CEFR level (`B1`), "Written for Intermediate · مصري",
and an underlined Change. The level tile is information, not an action, so
it never uses the highlighter; the dialect keeps its Arabic face and RTL
isolation. On a narrow screen the text ellipses but the level and Change
stay whole, and the whole chip is one ≥44px target.

## Starting over (`#/reset`)

This app has one copy of the learner's words: this browser. "Start over" is
therefore the only door out, and it is built as a receipt, not a red button in
a menu.

- **Two losses, two names.** *Reset progress* keeps words and settings and
  clears the schedule, streak and scores. *Start over* deletes the words,
  notes, answers, history, streak and settings, then returns to setup
  (`#/start`). The Settings copy says which is which; the quiet red entry
  appears in both Settings and Backup & export.
- **A backup gate that is real.** The delete button unlocks only after a full
  backup has actually been saved from this screen (`VS.backup.save()` in
  `core/backup.js`, shared with Backup & export so the file and its name never
  drift). An older backup does not count: the learner may have added words
  since. Cancelling the save dialog leaves the gate locked and says "No backup
  saved. Nothing was deleted."
- **A typed word.** `RESET`, case-insensitive and trimmed, plus the saved
  backup. The button stays disabled until both are true, and a live hint names
  the missing step. Enter inside the field does nothing: the typed word
  unlocks, the button is the deliberate act. The reason is tied to the button
  with `aria-describedby`.
- **The receipt.** Four rows (words, notes, answers, settings) and one line
  saying the app and its restore path stay. On phones the rows are compact;
  the two exit actions go full width at ≤480px, with the safe exit outlined
  above the red one. From 481px they sit on one line, danger at the far end.
- **Landing.** Deletion clears the undo token and in-memory capture, applies
  the default accent and text size, replaces the history entry with `#/`, and
  the first-run gate sends the now-empty learner to setup (`#/start`) with
  focus on the screen; the toast says where the backup went, using the save
  method that actually succeeded.
- **Checked** at 320/360/390/520/768/1280 and 1.25×: no horizontal scroll, no
  clipped filename, and the gate behaves with mouse, touch and keyboard.

## The install invitation

A phone-and-tablet modal sheet above the tab bar. It is the one decision on
screen, so the page behind it dims and waits:

- **When.** Every visit, 3.5s after a browse screen settles, while the app is
  open in a browser. It stays away during an activity, while Settings or a
  confirmation sheet is open, while an update bar or toast is showing, and
  while the learner is typing. Opening any of those hides it for that visit.
- **What.** Chromium gets the real `beforeinstallprompt` and an `Install app`
  button. iOS (including iPadOS reporting a Mac) gets the Share → Add to Home
  Screen steps; other browsers get the menu instruction and a `Got it`
  button. The sheet wears the brand mark, not a generic download glyph.
- **How it behaves.** It is a native `<dialog>` shown with `showModal()`: the
  page behind is inert under a `::backdrop` dim, focus is inside the sheet, a
  tap on the dimmed page or Escape puts it away, and `Not now` does the same
  for this visit only — there is no stored snooze, so the next launch asks
  again. Accepting the system prompt sets `installedNow`; `appinstalled` and
  `standalone` end the invitation for good. Settings keeps a permanent
  install entry.
- **Fit.** ≤700px, or a coarse pointer up to 1023px where the tab bar still
  exists. It is hidden on desktop and on fine-pointer windows wider than
  700px. At 320 the sheet is 296px wide; at 390 it is 366px; at 1.25× the text
  wraps without clipping and the bottom gap to the tab bar stays 11px.

## Motion (`assets/css/motion.css`)

Motion shows what just happened and is over in under a second. Four
durations and one easing, from `tokens.css`: `--fast` 140ms (hover, press),
`--base` 240ms (opening, leaving, answering), `--slow` 320ms (a screen
arriving), `--draw` 560ms (the highlighter and meters), all on `--ease`.
**Text you are about to read never fades in piece by piece** — the screen
lifts in once, and only marks that carry meaning draw. Nothing
animates layout: only opacity and transform move (the highlighter's
`background-size` and the mic's shadow are paint-only). No blur, no filters.

| Moment | Animation |
| --- | --- |
| A new screen | one 320ms lift and fade (`.view-enter`). Re-rendering the same screen drops the class first, so typing, filtering and answering never replay it |
| Home on arrival | streak chip pops, goal track fills; the chips are already still |
| First run | the headline and example word draw their highlighters; the six recall ticks arrive 50ms apart |
| A new quiz question | question and options fade in together (`q-fresh`) |
| A new spelling or recall card | card settles in (`spell-fresh`, `recall-fresh`); hints and the reveal animate on their own |
| A new word | highlighter draws in (560ms) |
| Study card answered | card flies right (know) / left (learning); swipe on phones |
| Right / wrong | pop / shake; the option's icon pops |
| Streak of right answers | combo pill pulses |
| Results | arrive with their screen; a perfect round gets highlighter confetti |
| Sheets, menus, opened rows | sheet lifts from the bottom edge, a menu scales from its trigger, a row body fades down |
| Practise / Manage opens | the page and the app bar dim behind one scrim; the menu is the only paper in the light |
| An AI answer arrives | its closed rows cascade 24ms apart; opening one fades its fields down |
| A word is deleted | the row fades out for 170ms before the list closes the gap |
| The share sheet | the same bottom-edge arrival as every other sheet |
| Charts and the progress ring | bars rise and the ring draws once from its base |
| A tab switch | the new current-tab block settles once (140ms, 0.84 → 1); a due or wallet count that changed pops once; no sliding indicator |
| Presses | options and tiles sink 1.5% while held, nav icons 6%, the raised Add 8%; the hero arrow leans on hover |
| Speak | the mic pulses only while it is listening — the app's one loop |

The screen entrance (`.view-enter`) runs `view-in` with no fill mode. `both`
would leave the final transform on `.page`, create a stacking context and trap
the fixed Practise / Manage scrim below the app bar and tab bar. A future
entrance that needs a fill uses `backwards`, never `both`.

`prefers-reduced-motion` sets every animation and transition to 1ms and every
delay to 0 (`base.css`), so nothing is still waiting to start after the screen
is already visible.

## Files

`tokens.css` → `base.css` → `components.css` → `views/*.css` → `motion.css`
→ `system.css` → `glass.css`. Screens combine components; they never restyle them.
`glass.css` is the one material layer: every rule is scoped to
`[data-accent="glass"]`, so no other accent matches it.
