# Architecture

## The big picture

```text
app/page.html ──build.py──▶ _site/index.html   (the whole app)
app/sw.template.js ──build.py──▶ _site/sw.js           (offline cache list)
tools/vendor.py (by hand) ──▶ app/fonts/, app/vendor/   (fonts, PDF maker)

In the browser:  core/vs.js ─▶ core/* ─▶ views/* ─▶ app.js
                 core/db.js loads the learner's words from IndexedDB;
                 core/store.js keeps them in memory for the screens
```

There is one page and **one word library**. Home (`#/`) is the dashboard over
it; the Library (`#/library`) is the complete list. The
library starts empty; setup can seed five bundled starter cards for the chosen
level, and every word after that is the learner's and lives in `VS.words`. An
entry is identified by its English word **and its Arabic meaning**, so `bank`
(ضفة النهر) and `bank` (بنك) are two words — `bank` and `bank~بنك` — while the
same word with the same meaning is a duplicate. A new word with no Arabic yet
is kept once; a second meaning waits for its Arabic. Words are typed, pasted,
uploaded or brought in with an AI chat and saved on the device. The only words
that ship in the build are the 30 starter cards (five per level), copied into
the library when the learner chooses.

**Local first.** The app has no account, no CDN and no server of its own: fonts and the PDF maker ship with it, and the only server code is the optional Votube reader worker (`workers/votube/`). Every network call is optional, goes to a free service with no account, and sends only what the feature needs (a word, a sentence, a channel id): Use it sends the learner's sentence to LanguageTool only after asking once
(Settings → Grammar check), "More examples" sends the word to Tatoeba, and
auto-fill sends a new English word to free dictionaries — Google Translate's free endpoint for
meanings, examples, Arabic, similar words and its spelling correction (only for a word that
isn't one of the 30,000 most used), dictionaryapi.dev for the IPA,
MyMemory as a fallback (Settings → Auto-fill) — and in
Chrome/Edge the browser's own speech recognition powers Speak.

## Why these choices

| Choice | Why |
| --- | --- |
| Plain HTML/CSS/JS, no framework, no bundler | The built `_site/index.html` opens with a double-click (`file://`); nothing to install to use it, only Python to build it; every line is readable. |
| Classic `<script>` files + one global `VS` | ES modules are blocked on `file://`. One namespace means every shared thing has exactly one name. |
| One library, one word per meaning | The same English word can be kept twice only with a different Arabic meaning; progress belongs to that meaning, not to when it was added. |
| Hash routes, filters in the address (`#/library?tag=IELTS`; old `#/words` links redirect) | Work on `file://`, keep the back button, make any list bookmarkable. |
| Learner's words + progress in IndexedDB (`core/db.js`), one object store per kind | No account and no server: free and private. No ~5 MB blob ceiling, and a flush writes only the records that changed. |
| Markup from template strings via `VS.html` | Escapes every value automatically, so word data can never break the page. |
| One click handler (`data-action`) | No `onclick` in HTML; every screen lists its actions in one object. |

## The database (`core/db.js`, `core/store.js`)

The learner's data lives in one IndexedDB database (`volish`, v1; the pre-rebrand `vocabstudy` database is copy-migrated into an empty `volish` on first open — verified by counts and record fingerprints, re-checked against the legacy database before it is deleted; a bare rename would orphan learner data) with
an object store per kind: `library` (the word fields plus a derived `_id`
and the learner's own `seq` order), `progress` (box, due, right, wrong per
word), `notes`, `wallet`, `walletFolders`, `pairs` (with its `pairKey`
index), `history` (one row per study day), `meta` (settings, streak,
today, done, best, article marks and the other singletons) and `kv` for
small screen-owned values (the pairs draft).

Two layers, one job each. `store.js` keeps the whole state in memory and
every screen reads and mutates it **synchronously**, exactly as before;
`db.js` is only the storage engine — state→records, records→state, and a
fingerprint diff so a flush writes just the records that changed, in one
transaction. `save()` fires the change listeners immediately and flushes
at once (rapid answers coalesce through the in-flight flush loop, so a
reload in the old debounce window can no longer lose the last answer —
and a flush that would delete the whole library is refused unless Start
over, delete, or import explicitly allowed it); `VS.store.flush()`
awaits it where the truth matters: pair saves roll back if the write
fails, and screens that reload after an edit, restore or transfer flush
first. Loading is async — `VS.store.ready` gates the first render in
`app.js` under the splash overlay (`VS_BOOT` in `page.html`, see
[SPLASH.md](SPLASH.md)), and the handful of load-time timers
(`study-time`, `week`, the autofill online listener) wait for
`VS.store.loaded()`. The splash controller lives inline in `page.html`
so it runs before `app.js`: it tracks real boot stages, keeps a 1.8s
floor and a 3.5s ceiling, and hands over to the app's own loading state
if the store is late — it never waits on a timer for its own sake.

If IndexedDB is unavailable (a `file://` page in a browser that denies IndexedDB to that origin, a hard private mode), the app runs the session in memory
and says so in a persistent dismissible bar — it never falls back to web
storage. The one exception is history: on the first database boot, a blob
left by the old localStorage app is read, written to IndexedDB, and
deleted only after that transaction commits; on later boots a surviving
blob (written by an old-code client) is merged into the live state and
purged only after the merge is persisted, so an upgrade loses nobody's
library. A saved state that cannot be normalized blocks all flushing
instead of defaulting over the database.
`tools/check.py` bans `localStorage.`/`sessionStorage.`/`indexedDB` outside `core/db.js`, except for an allow-list it pins by count (4 touches; [SPLASH.md](SPLASH.md) explains why the splash adds none): the theme/accent mirror that lets the pre-paint script apply the theme, and the first-run draft key `volish-start-draft` (session storage). Inside `core/db.js` the legacy bridge is two touches, read and purge. Learner data is never kept in web storage; and
`tools/tests/test_db.js` pins the record mapping and the diff.

## Load order (`tools/build.py → SCRIPTS`)

| File | Defines |
| --- | --- |
| `core/vs.js` | `VS`, `VS.addWords`, `VS.wordKey`, `VS.arKey`, `VS.wordId`, `VS.findWord`, `VS.findSameWord`, `VS.parseTags`, `VS.allTags`, `VS.html`, `VS.shuffle`, dates, toast |
| `core/word-forms.js` | `VS.IRREGULAR`, `VS.STAND_INS` (brought ← bring, my ← your) |
| `core/icons.js` | `VS.icon(name)`, `VS.brandMark` |
| `core/nav.js` | `VS.NAV` — the one navigation list (id, label, icon, route, live count, sidebar group, More-page group, external, mobile tab/more/none) drawn by the sidebar, the phone bottom bar and the More page |
| `core/db.js` | `VS.db` — the IndexedDB engine (`volish`, schema v1; the legacy `vocabstudy` database is fingerprint-verified copy-migrated into an empty target and deleted only if still unchanged): stores `kv`, `meta`, `library`, `progress`, `notes`, `wallet`, `walletFolders`, `pairs`, `history`; state↔record mapping, the fingerprint diff a flush writes through, and the migration from the old localStorage blob (read, written/merged, verified, deleted) |
| `core/store.js` | `VS.store` — library, progress, spaced repetition, settings, wallet, backup; `ready` (the boot load), `flush()` (database caught up), `loaded()`, `storageMode()` |
| `core/speech.js` | `VS.speech.say()` — browser voices |
| `core/listen.js` | `VS.listen.hear()` — speech recognition for Speak |
| `core/sfx.js` | `VS.sfx.play()` — synthesised sound effects (Web Audio) |
| `core/practice.js` | `VS.scope`, `VS.finishStep`, `VS.sessionWords`, `VS.distractors`, `VS.findInExample`, `VS.wordForms` / `VS.isWordForm` (strict forms for judging a typed answer: "took off" for "take off", never "user" for "use") |
| `core/filters.js` | `VS.filters` — the library's filters and sorts, shared by every screen |
| `core/sound-traps.js` | `VS.soundTraps(word)` — P/B, V/F, silent letters, -ed, th…; `VS.stress(ipa)` — syllables and the stressed one |
| `core/usage-traps.js` | `VS.usageTraps(word)`, `VS.findUsageMistakes(text)` — 112 hand-written Arab-learner mistakes, each with a pattern (tested by `tools/tests/test_traps.js`); the `tense` ones (yesterday + a present verb, "didn't went") are soft |
| `core/frequency.js` | `VS.frequency` — loads `assets/data/frequency.js` after start-up; `rank(word)` (best rank of the word's forms), `band(word)` → Top 1,000 … Rare |
| `core/week.js` | `VS.week` — the Saturday–Friday week, its numbers and when the report is due; `VS.milestones` |
| `core/study-time.js` | active study time + break reminder |
| `core/importer.js` | `VS.importer` — parse pasted tables and word files |
| `core/autofill.js` | `VS.google` — every call to Google's free translate endpoint (auto-fill, spelling, Arabic → English, From text) goes through `VS.google.json()`: a 429/403/5xx pauses Google for 10, then 30 minutes, callers fall back, and `status()` tells Settings. `VS.autofill` — fills a new word's details in the background (incl. `goes`: collocations from Datamuse); `senses(word)` for Other meanings. Each meaning gets its own Arabic (matched through Google's back-translations), and a word is flagged `check: { kind: "spelling" \| "meaning" }` when it is a likely typo or its meanings translate differently; `review()` flags typos saved before the check existed. A word filled while Google was down is `partial` (with `tries`): it is filled again from scratch when Google is back (if not studied yet), at most three times |
| `core/spelling.js` | `VS.spelling` — "Did you mean receive?" before a word is added: words outside the 30,000-word list are checked with Google's spelling correction, or offline by edit distance against that list; `confirm(text, el)` asks under the add box; `chooseEnglish(ar, el)` turns Arabic typed in an add box into English choices (Google, ar→en); the heading echoes the learner's typed Arabic and the choices are English words, with no app-added Arabic hint |
| `core/grammar.js` | `VS.grammar.check(text)` — LanguageTool for Use it: grammar and spelling, online and optional; skipped quietly when offline |
| `core/votube.js` | `VS.votube` — the `votubeOnline` gate (`ask`/`on`/`off`) and public-feed fetching through the owned reader worker (`workers/votube/`, sole transport once `CONFIG.workerUrl` is set; public reader proxies + a Piped rescue remain the unconfigured fallback), classified by one proxy table so reader failures read apart from real YouTube 404s; a best-effort background fetch extracts the channel picture from the channel page (RSS carries none) for the avatar; channels and watched videos live in `core/store-votube.js`, beside `store-articles.js` as a split store file (the table does not list the split store files one by one) |
| `app/data/starters.js` | `VS_STARTERS` — five complete cards for every CEFR level, bundled so the first run needs no network |
| `core/learner-profile.js` | `VS.myLevel()` / `VS.myDialect()` / `VS.levelProfile()` / `VS.levelPick()` — the learner's chosen level and Arabic dialect (the picker and level chip display English names only; the dialect still anchors AI prompts for the stored Arabic meaning) |
| `core/paths.js` | `VS.paths` — the guided-roadmap catalog (7 roadmaps) and pure progress math: local date keys, study days from estimated hours, deterministic daily tasks, streaks, one rest day a week and the Sunday check-in; stores nothing (see Paths below) |
| `core/ai-prompt.js` | `VS.aiPrompt*` / `VS.parseAiWord(s)` / `VS.senseFrom` — AI prompt builders and answer parsers (the copy/paste UI stays in `views/shared.js`) |
| `views/shared.js` | `VS.ui.*` — word row, tags, note box, activity header, results, keyboard guard; the word page (`VS.ui.wordCard`, `VS.views.word`) |
| `views/word-image.js` | the Card studio (`#/image?id=…`): renders a word as a social-ready square/story PNG (Canvas 2D, Daylight/Lamplight, one focus colour), 1× preview and 2× export, download/share, QR carrying the whole dictionary entry as a one-word `#/shared` link; dictionary fields only, never learner notes/sentences |
| `views/home.js` | `VS.views.home` — the dashboard (`#/`): today's plan stage, capture, shortcuts, one progress card (week and mastery), recently added, backup |
| `views/practice.js` | `VS.views.practice` — the Practice page (`#/practice`): next step, today's modes, Focus scopes; data from the local `practiceData()` in this file (moved out of the deleted `shell-menu.js`) |
| `views/paths.js` | `VS.views.paths` (browse, `#/paths`) and `VS.views.path` (one roadmap, `#/paths/<id>`): level filter, featured roadmap for the learner's level, plan with daily minutes, phases, skill split and free resources; starting/switching/resuming writes the `pathProgress` singleton through the store |
| `views/today.js` | `VS.views.today` — one generated day of the active roadmap (`#/today`): stats, week strip, four tasks (vocabulary launches `#/recall`), explicit finish, one rest day a week, Sunday check-in |
| `views/more.js` | `VS.views.more` — the phone More page (`#/more`), rendered from `VS.NAV` |
| `views/library.js` | `VS.views.library` — the word list (`#/library`): counts, actions, status tabs, filters and the table; old `#/words` links land here |
| `views/start.js` | `VS.views.start`, `VS.seedStarters(level)` — choose country + level beside a live first-word preview, save five starter cards |
| `views/votube.js` | `VS.views.votube` (feed), `VS.views.votubeChannels` (every channel), `VS.views.votubeChannel` (one channel), `VS.views.votubeWatch` (full-page watch, read mode) — façade player, nothing plays until play is pressed |
| `views/*.js` | one screen each: home, library, cards, recall, quiz, spell, match, speak, write (Use it), stats, week, print, import, data, transfer, wallet, more |
| `app.js` | router, app bar, sidebar and bottom bar, settings, click + keyboard handling, focus keeping, boot |

## Routes

| Hash | Screen | Words |
| --- | --- | --- |
| `#/start` | first run: choose a country, then a CEFR level, then save five starter cards | five bundled starters |
| `#/` | Home dashboard: today's plan, capture, shortcuts, progress, recently added | every word, newest first in Recently added |
| `#/practice` | the Practice page: next step, today's modes, Focus scopes | live counts from the store (no words of its own) |
| `#/paths` | Paths browse: level/exam/work filter chips, a featured roadmap for the learner's level, one card per roadmap | the static catalog in `core/paths.js` (read-only) |
| `#/paths/<id>` | one roadmap: Your plan (daily minutes, weeks, projected finish), outcomes, how a day works, four phases, skill split, free resources; start / switch / resume | the `pathProgress` singleton (read here, written on start/resume) |
| `#/today` | Today: streak/day/week stats, this week's strip, today's four tasks or the Sunday check-in; rest day and explicit finish | the active roadmap's generated day (vocabulary opens `#/recall`) |
| `#/recall` | recall | words due today |
| `#/quick` | Quick 5 (the recall screen) | the 10 that matter most: due first (oldest, weakest), then weak learning words |
| `#/new/cards` | learn new words | the rest of today's *New words per day*, oldest added first |
| `#/today/quiz\|spell\|match\|write\|speak` | practise today's words | words first studied today |
| `#/word/<mode>?id=borrow` | an activity over one word (Use it from a word's details) | that word |
| `#/all/<mode>` | activity | the whole library |
| `#/tricky/<mode>` | activity | words missed 3+ times |
| `#/pick/<mode>?filters` | activity | a filtered list from the library |
| `#/library[?filters]` (old `#/words?…` and `#/?…` links land here) | the library: every word with status tabs, filters and sort | filtered and sorted |
| `#/wallet` | words kept from examples, waiting to be learned | wallet entries |
| `#/more` | More page (phones only; at ≥600px it redirects to `#/`): Add words primary, then Explore, You and VOLISH groups | live counts from `VS.NAV` |
| `#/articles` | the reading place: tap any English word to open its lookup page; Keep puts it in the Wallet | the learner's articles |
| `#/share[?filters]` | choose words, say what they are, send by link, QR, message or CSV | the filtered library list |
| `#/shared?d=<payload>` | open a received list, preview it, add or save for later | the words inside the link |
| `#/votube[?list=<list id>]` | Votube feed: latest videos from the channels you added, one section per channel | saved channels and videos |
| `#/votube/channels` | your channels: search, states, retry/remove | saved channels |
| `#/votube/channel/<UC id>` | one channel's videos in Votube | that channel |
| `#/votube/watch/<video id>` | one video in Votube: façade player, no autoplay; thumbnails and a play check load when it opens, the video stream only when play is pressed | that video |
| `#/add[?tab=text\|ai\|ai-topic\|ai-ar]` | add words: one word, from text, or with AI | — |
| `index.html?share-text=…` | a word or short phrase shared to the app → Wallet; longer text → `VS.capture` → Add words | — |
| `#/backup[?section=move]` | Backup & move: backup, restore and export, with the Move-to-another-device QR section embedded (the `views/data.js` view; QR component from `views/transfer.js`) | — |
| `#/data` | redirect → `#/backup` (the old address keeps working) | — |
| `#/progress[?start=YYYY-MM-DD]` (old `#/stats`, `#/week` land here) | your week, Saturday to Friday, then charts and memory boxes | history |
| `#/transfer` | redirect → `#/backup?section=move` (the old address keeps working) | everything |
| `#/print/<scope>[/layout][?filters]` | print / PDF | recall, tricky, all, today, new or pick |
| `#/image?id=<word>` | Card studio: shape, paper, focus, 2× PNG | that word |
| `#/word?id=<wordId>` | one word's dictionary sheet (`VS.ui.wordCard` in `views/shared.js`: hero, hairline rows, memory band; sticky "On this page" aside from 1200px, mini header, Previous/Next over the list captured at open; bare `#/word` only — `#/word/<mode>` stays the per-word activity) | that word |
| `#/lookup?word=…` | a tapped/selected word's lookup: Arabic gloss primary, English definition secondary | — |
| `#/settings` | settings as a page (level & Arabic, sound, study, look, reset) | — |

## First run (`#/start`)

A visitor with no profile, no words and no wallet has not started yet:
`firstRun()` in `app.js` is true only while `!VS.profileSet() &&
!VS.allWords().length && !VS.store.wallet().length`. Opening `#/`, `#/library`
(or a bare word/profile route) then replaces the history entry with `#/start`,
so an empty Home is never a place to go back to. The gate is deliberately narrow: someone with words keeps
their library even if they never chose a level, and explicit routes such as
`#/add`, `#/shared`, `#/wallet` and share links still open.

`views/start.js` asks two things — country first, then CEFR level — and shows a live preview beside them: the first starter word at the chosen level on the cream study surface, swapped in place when the level changes (see [DESIGN.md](DESIGN.md) → First run). The country is chosen with one native `<select>` with English names; its ISO stamp, the dialect and the level code (`EG / A2`) appear in English only (D-019). The five starter cards come from
`app/data/starters.js` (`VS_STARTERS`), five complete entries for each of
A1–C2, with Arabic, definition, example, IPA, type, memory hook, mistake and
collocations. Nothing is fetched: the first lesson works offline.
`VS.seedStarters(level)` deep-copies the starters and passes them
to `VS.store.saveUserWords`. The defaults are Egypt and A2, so the primary
button is ready immediately. Country and level stay in the view until the
final "Add 5 words and start", which writes both settings and seeds the
library, then goes to `#/`. Closing the tab mid-setup therefore leaves the
learner here, not in an empty library.

`body[data-mode="start"]` hides the app bar, phone tab bar and site footer on
this screen. The starter Arabic is clear Arabic for every learner. The chosen
dialect shapes every AI prompt (`core/learner-profile.js` + `core/ai-prompt.js`); dictionary auto-fill
(`core/autofill.js`) deliberately stays in generic Arabic — it is Google
Translate and a dictionary, and neither knows the learner's spoken variety.
An existing
learner who opens `#/start` sees a "Back to Library" link, the promise becomes
"Your level and dialect are saved when you start", the final action reads
"Save and go to Library", and their library is never seeded again.

If a library is emptied later, Home does not return to the marketing lesson:
`views/library.js` draws one compact `.empty-home` card with Add a word and
"Get 5 starter words" for the current level (`seed-starters`; it sends a
learner with no profile to `#/start` instead).

## Navigation

`VS.NAV` (`core/nav.js`) is the one navigation list: each item carries
`id`, `label`, `icon`, `route`, a live `count`, its sidebar `group`, its
More-page `moreGroup`, `external`, and `mobile`
(`tab` | `more` | `none`). Counts are read live: Recall =
`totals().due`; Learn new words = the same learn-ready count as Home
(`min(VS.newLeftToday(), newWords().length)`); Library =
`totals().words`, capped at `99+`; Wallet = `wallet().length`; Articles
= `VS_ARTICLES.length`.

From 600px a fixed, labelled 240px sidebar replaces the bottom bar:
logo, outline Add words (`#/add`), Home; Study (Recall, Learn new
words, Practice, Paths, Progress); Your words (Library, Wallet); Explore
(Articles, Votube); pinned after a divider at the foot — Share
(`#/share`), Backup & move (`#/backup`), Settings — then Community and
About as small external links in a new tab. Explore is a group, not a
route: `parse()` in `app.js` has no `#/explore` view, and its items link
the Articles and Votube pages. Below 600px the bottom bar shows Home,
Library, Practice, Wallet and More (`#/more`). Add words is never a
bottom-tab stop: it is Home's capture strip, the Library's "Add words",
the sidebar's outline action and the More page's primary action.
Activities hide the bar below 1024px; the sidebar stays.

`#/more` is a real, phone-only route (at ≥600px it redirects to `#/`):
`h1` More, primary Add words, groups Explore (Articles, Votube), You
(Progress, Paths, Share, Backup & move, Settings) and VOLISH (Community,
About; external); rows at least 56px (icon tile, label, count,
chevron); footer exactly "Your words stay on this device." Items with
`mobile: "none"` (Recall, Learn new words) appear in neither the bottom
bar nor More — they live on Home and the Practice page. Print & PDF
stays in the Library's More actions, and Tricky words / Words you mix
up stay on the Practice page.

The bar's country control, `#barCountry`, shows the country the learner chose
— from 600px only; the phone bar carries the brand and the profile avatar
instead, and the avatar opens the same sheet. The flag chip (native ratio)
and name come from `VS.countryInfo()`, built on
the start screen from `DIALECTS`; `renderBar()` reads `settings().dialect`, so
it follows a change made in the profile sheet. The button itself opens
that sheet (`data-action="open-profile"`); on a very narrow bar the name
collapses to the ISO code beside the flag and keeps its full aria-label.

Active-state ownership: exactly one Main landmark and one
`aria-current="page"` per band, rendered only on the visible copy (the
sidebar from 600px, the bottom bar below it). The activities keep
Practice current; `#/library?…` keeps Library and `#/wallet?…` keeps
Wallet; Articles and Votube carry their own items. On a phone the More
tab is current on `#/more` itself and on the no-tab pages (Articles,
Votube, Progress, Share, Backup & move, Settings).

Redirects keep old addresses working: `#/data` → `#/backup` and
`#/transfer` → `#/backup?section=move`. Reachability is in the open:
Share, Backup & move, Settings, Progress, Articles and Votube are
sidebar items and More-page rows, and Recall and Learn new words are
Study-group items on the sidebar (on Home and the Practice page on a
phone). The visual contract is [DESIGN.md](DESIGN.md) → App bar, tabs
and More.

The **Practice page** (`#/practice`, `views/practice.js`) is the
sidebar/bottom-bar Practice door's own page — a route like Home and
Library, so Back leaves it and the door carries `aria-current` (also
during the activities). `practiceData()` (local to
`views/practice.js`) builds its numbers and statuses from the live
store on every render: due count, learnable-today count
(`min(VS.newLeftToday(), newWords().length)`), today's-words count and
per-mode status, tricky/pairs/library counts, and the one next step
(recall → learn → practise today → done, exactly one primary button,
none when done). Its two in-page actions are view-local:
`practice-toggle` opens a Focus row's mode choice in place
(`#/tricky/<mode>`, `#/all/<mode>`, filtered like `practiceModes()`;
Words you mix up links to `#/pairs`), and `practice-starters` mirrors
the Library's `seed-starters` for the empty-library card. Layout
(`views/practice.css`, `--practice-rail-w` in `tokens.css`): the
standard `.page` frame (content-max + gutter) on the page's
`--paper`, `--surface` cards, the shared `.view-enter` arrival — no
dialog, no scrim; from 1200px Focus on is a sticky right rail beside
the tiles, Home's two-column pattern.

## Paths

Guided roadmaps sit beside the word library; they do not replace it. The
catalog is static data in `core/paths.js` (`VS.paths.ROADMAPS`, seven
roadmaps: five CEFR level routes plus IELTS and Work English), each with
estimated hours, four phases, a six-skill time split and free external
resources. Hours are estimates — every week count and projected finish
date is derived from them at the learner's chosen daily minutes (30, 45
or 60), never stored as a promise.

Progress is one singleton, `pathProgress`, in the store's `meta` records
(`core/db.js` `META_KEYS`, `core/store.js` defaults/normalize): the
active roadmap id, start key, daily minutes and a `days` map. It is
written only through the store's `_state()`/`_save()` surface (the same
one `core/celebrate.js` uses) and only by the Paths and Today views;
`core/paths.js` itself stays pure and stores nothing.

The rhythm is **six study days plus a Sunday check-in**, with **one rest
day a week** (`weekRestLeft`): a rest day counts for the streak and sets
no tasks. The streak rule lives in `core/paths.js` — consecutive complete
days (four tasks done, a rest day, or a Sunday check-in), with today
still incomplete allowed to look back to yesterday. A day's four tasks
are generated deterministically from roadmap + phase + date + minutes
(`generateDay`); the vocabulary task launches the real thing (`#/recall`,
the words due today), the others open their named free resources, and a
day is banked only by the learner's explicit "Finish today" tap.
Switching roadmaps archives the old progress on the new singleton's
plain `previous` field — nothing is lost, and the archived roadmap's
page offers Resume, which swaps the two back.

## Home's plan

1. **Recall** what's due. 2. **Learn new words** (cards over `new`), capped at
*New words per day*: words first met today count toward it, so stopping halfway
keeps the rest for today and the plan never overstates what's left.
3. **Practise today's words** with Quiz → Spell → Match (and Speak when it is
turned on in Settings). When an
activity ends it calls `VS.finishStep(scope, mode)`, which marks the step done
for today (`store.markDone("today", mode)`) and returns the next step's link.
The strip also shows *Daily goal* progress: answers plus new words met today against the goal in Settings (hidden when the goal is off).

## A view

```js
VS.views.quiz = {
  start(params)  { /* new session when the route is entered */ },
  render(params) { return html`…`; },          // required
  mount(root)    { /* focus, listeners after render */ },
  leave()        { /* stop timers */ },
  actions: { pick(el) { … } },                  // <button data-action="pick">
  keys(event)    { /* shortcuts */ },
};
```

`VS.app.render()` re-renders the current view after its state changes. It keeps
keyboard focus on the same control, and the screen's entrance plays only once.

## Spaced repetition (core/store.js)

Each word has a **box** 0–6 and a **due** date.

| Event | Effect |
| --- | --- |
| First meeting on a card (`grade(id, g, { meet: true })`, box 0) | box 1 (I know it / Still learning) — not a right or wrong answer, not in accuracy; counts for the daily goal as `today.met` |
| Right answer on a new or due word | box + 1 (Easy in recall: + 2), due = today + wait |
| Right answer on a word not yet due | counted only — cramming doesn't move it |
| Wrong answer / Forgot / Still learning | box 1, due tomorrow |

`grade()` returns an undo token; `VS.store.undo(token)` puts the word and
today's counts back (Undo in cards and recall — a mis-tap on a phone).
Recall suggests the honest grade from what was typed: exact → Got it, one
slip (`VS.isAlmost`, Levenshtein) → Got it without Easy, anything else → Forgot.

Waits per box: 1, 3, 7, 14, 30, 60 days. Box 4+ = **mastered**.
Writing a sentence that passes in **Use it** is a right answer (`grade(id, "good")`).
Tricky = 3+ wrong answers, more wrong than half the right ones, not mastered.

## What the learner writes

Each word can carry the learner's own language: `context` and `source`
(where they met it — From text and Share fill them), and `mine` (sentences
written in **Use it**, newest first, five kept; `store.addSentence`).
Recall's gap questions prefer these over the dictionary example.
`VS.checkSentence(word, text)` (core/practice.js) marks a sentence on the
device: the word in any form (`VS.findIn`), at least four words, not a copy,
and every usage-trap pattern over the whole sentence. When only soft (tense)
traps fire, the learner may "Keep it anyway": the sentence is saved and also
listed in the word's `unsure`, and Recall never uses an `unsure` sentence as
a cue — a mistake shown back as a reminder gets learned.

**Learn new words** (views/cards.js) teaches before it tests: *Meet* shows
each word open on one card with a single "Next" (nothing graded), then
*Check* runs the flip cards that feed the schedule. The counter counts words;
a word shown again says "Once more".

The card is one component with three bands (`views/cards.js` +
`views/activities.css`): a meta band (level, type, frequency), a reading body,
and a foot with the next micro-action. Front, back and Meet share the bands;
Meet is left-aligned and never flips. The card caps at 660px so it shares an
edge with the activity header and the answer bar. Sound is one pill (speaker
+ IPA, bare speaker when there is no IPA). Pronunciation and usage notes are
not rendered on any card face — the word page and Speak own them.

## The wallet (`core/store.js`, `views/wallet.js`)

`state.wallet` is a list of `{ id, word, sentence, source, kind?, arabic?,
definition?, folder, added }`, newest last, capped at 300. `state.walletFolders` is
`[{ id, name }]`, built-ins first (`general`, `shared`). `walletAdd(word,
sentence, source, kind, arabic, folder)` refuses a word already in the library
and reports a duplicate; the folder defaults to `shared` for a shared word and
`general` otherwise; the stored Arabic may come from the learner (typed Arabic, or the
gloss on a word card) or silently from auto-fill senses after an English word is typed
(the slip displays the English definition, not that stored Arabic).
`walletRemove` returns the entry for Undo; `walletClear(folderId)` returns
everything removed from the whole wallet or one folder. `walletSetFolder` moves
one entry and returns `{ from }` for Undo. `walletFolderCreate`,
`walletFolderRename` and `walletFolderDelete` return `{ ok, folder }` or
`{ ok: false, error }`; deleting moves the folder's words to General.
`normalizeWallet` migrates old saves (shared → Shared, everything else →
General), adds missing built-ins, falls back from unknown ids, and enforces the
name rules. Adding a wallet word to the library removes it from the wallet
(`views/import.js`). The wallet is content, so **Reset progress** keeps it and
its folders and **Start over** returns them to General + Shared; `exportJSON`
includes both and `mergeJSON` joins folders by id then case-insensitive name,
remaps incoming entries and unions words by id, skipping words now in the
library.

The wallet is reached from the phone tab bar (fourth stop, with a count
badge) and from the sidebar's Your words group (with its count).
Progress lives in the sidebar's Study group and, on a phone, in the
More page's You group.
`VS.walletCapture`
is the one capture path shared by the wallet's pocket and Home's compact box:
it keeps typed Arabic as the entry itself (English comes later through Make
with AI or Add now, which opens the From-Arabic picker in the Add flow),
refuses words already in the library or the wallet (with a toast that names
the folder), plays the pop, offers Undo, and for a typed English word looks
up its English definition afterwards via auto-fill `senses()` (Auto-fill on
and online only) — storing the definition for the slip and the sense's
Arabic silently for the later word card. The wallet searches past six entries and offers
two doors per word through `VS.walletDraft`: `{ ai: true, items, tag }` opens
Add → With AI with the words typed and their sentences and Arabic in
`st.ai.ctx`, so `VS.aiPrompt` / `VS.aiPromptMany` carry them ("use THAT
meaning") and each added row keeps its `context`, `source` and (when missing)
its wallet `arabic`; a folder batch also sets the visible batch tag and offers
a **Study** toast after adding. `{ word, context, source, arabic }` opens the
Add form. There is no sixth tab.

The page keeps the selected folder in the address (`#/wallet?folder=film`).
`views/wallet.js` validates it on `start()` and again in `render()`; an unknown
id falls back to All and the address is cleaned. Chips are links; the header,
pocket destination, search, no-results line, bulk AI, empty state and Clear
all read from `snapshot()`, which returns the whole wallet, the selected
folder's list and per-folder counts from one read. The folder sheet and move
sheet are body-level native dialogs so a re-render behind them does not close
them; the folder sheet stays open while `VS.confirm` deletes a folder.

**The slip (v20).** `slip(e, i)` renders one `<article class="wallet-slip">`:
a plain tabular index number (`wallet-slip-n`, no chip), a head with
the word itself and a square speaker, `.wallet-meaning` — a small
uppercase **Meaning** label above the English definition when one is known —
then the kept sentence as a
serif margin quote (`wallet-sentence`) with the word marked, and one meta line
where the folder is a quiet text button (`wallet-folder-tag`, opens the move
sheet) followed by source and day. There is no footer hairline:
`.wallet-actions` sits on spacing alone, with Make with AI, Add now and a quiet
remove. The English definition can arrive after the slip is painted
(auto-fill); `paintDefinition()` replaces the text and, when the slip had
none, inserts the whole `.wallet-meaning` block, so the label never appears
without its definition. The move sheet title and the remove confirm use `VS.cap(e.word)`,
matching the headword on the slip. A word kept from a definition, a memory
hook or a mistake reason stores that `kind` and the source word; `sourceLead`
turns it into the slip's one line (`From the memory hook for …`, `From a
mistake to avoid for …`) and the same lead travels into the Add form.

**Clear (v20).** `Clear wallet` / `Clear folder` is a `btn-danger-quiet` with
a trash icon in `.wallet-end` below the list — not a text link inside the page
head. The quiet line beside it says the wallet is saved on this device and in
the backup; the button opens `VS.confirm` (whose title names the whole wallet
or the folder) and the toast offers Undo through `walletRestore`. The folder
sheet's rows are unruled: spacing, a 6px hover fill and an 8px radius carry the
grouping, and the create form has no rule above it either.

Home's compact add box (`data-capture="wallet"`) routes its submit to
`VS.walletCapture` and names the current General folder; a pasted English
sentence of five or more words still opens Add → From text, checked after
Arabic. The empty library offers Add a word, or five complete starter cards
for the current level. The wallet count in the note and the bar comes from the
same `state.wallet`; the tab badge stays global while the chips show each
folder's count.

## Sharing words with a friend (core/share.js, views/share.js)

`VS.share.encode({ title, from, note, keys, words })` packs a list as rows of
values (`k` names the fields: a d e p l i c), deflate-raw + base64url, marked
`z.` (or `u.` where CompressionStream is missing); `VS.share.link(payload)`
puts it after `#/shared?d=`, so no server ever receives it. `decode` throws
`broken` (a cut link), `old-browser` or `version`. `#/share` builds the
payload a moment after each change and paints the send panel in place;
`#/shared` adds through `VS.saveWords` (views/import.js: Auto-fill, wallet
clean-up) or keeps them in the wallet (`walletAdd(…, "shared", arabic)`).
Limits: 200 words a link, a QR while the link is ≤ 1,800 characters.

## Moving between devices (views/transfer.js)

`store.exportJSON()` → deflate (`CompressionStream`) → base64 → frames of
600 characters (900 for big libraries): `VS1:<session>:<z|u>:<part>:<parts>:<data>`.
The sender loops the frames as QR codes (assets/vendor/qrcode.js); the
receiver reads them from the camera (`BarcodeDetector` where it exists,
assets/vendor/jsQR.js otherwise), in any order, then `store.mergeJSON`.

## The learner's words

`VS.store.saveUserWords(words)` adds them to `state.library` and returns
`{ added, skipped, needsArabic }`. The rule is **one English word per Arabic
meaning**: `VS.arKey` removes diacritics and tatweel, unifies alef/ya/ta-marbuta,
drops punctuation, collapses spaces and a leading `ال`, so "البنك." and "بنك"
match. The first meaning keeps the base id (`bank`); every further meaning gets
a hidden, stable `variant` (`bank~بنك`, id `bank~ضفه`) that is never shown in
the interface. Same word + same Arabic meaning is `skipped`; same word with no
Arabic on the new row is `needsArabic`; same word + a different Arabic meaning
is added as a variant.

Only the fields the learner gave are stored; `core/autofill.js` fills the empty
ones later with `store.fillUserWord` — never overwriting (the only exception: a
capital the dictionary proves, "wednesday" → "Wednesday", which keeps the id).
Words added offline keep `auto: "todo"` and are filled when the app is next
online. `editUserWord` returns `{ id, variant }` after a change, or an error
(`duplicate`, `needsArabic`); it moves progress, notes and tags when the id
changes. `deleteUserWords` / `resetWords` work on any list (the library's
actions).

`VS.parseTags` splits on `, ; ، #`, trims, removes repeats and caps at 12.
Tags are stored on the word, shown in its open row, and edited in the same
form as its other fields. A word can carry as many tags as the learner wants.

## Adding words with AI (`views/import.js`, `core/ai-prompt.js`, `views/shared.js`)

The "With AI" tab is a four-step checklist. `st.ai.step` (1–4) is the only
state; each `li.ai-flow-step` gets `is-done`, `is-current` or `is-next`, only
the current panel is unhidden, and a done step folds to a one-line receipt with
`Edit`. `showStep(n, { note, focus })` is the single mover: it updates the
classes, `aria-current`, panels, receipts, the live region, and focus
(`title`, `words`, `paste` or `review`). Copy or open calls
`showStep(3, { focus: "paste" })`; a paste that parses at least one row calls
`showStep(4, { focus: "review" })`; typing never moves. Step 4 focuses the tags
field and scrolls the review bar to the start, so the rows are not under the
fixed Add bar. Step 1 values live in `st.ai` (`words`, `topic`, `ar`, `count`,
`mode`) and are cleared on tab and group switches.

The ask row is shared: **ChatGPT**, **Claude** and **Copy prompt**
(`VS.aiAsk`, the same component in the "Fill it in with AI" panel).
ChatGPT and Claude open with the prompt already typed; Copy is for Gemini or
any other chat. The prompt asks for one block per word — or two blocks for one
English word with two common meanings, each with its own Arabic — carrying
`sense`, `arabic`, `definition`, `example`, `type`, `level`, `ipa`, synonyms,
antonyms, word partners, a memory hook and an optional mistake (tags are the
learner's own, entered on the review step). `VS.parseAiWords` reads it whether the AI answers with labelled lines, a table
or JSON. The learner can then edit each row — including its
tags — untick one, or add "Tags for all", which merges into every added word.

**The prompt is rebuilt at send time from the learner's saved level and
dialect** (`cardLines()`/`answerShape()` in `core/ai-prompt.js`, called by every
builder on every click — never cached at page load, which once froze the
first dialect a learner ever picked into every later prompt). Each CEFR level
carries countable rules — definition and example word caps, allowed grammar,
"every word easier than the headword" — repeated inside the template lines
themselves, and `VS.parseAiWord` enforces a hard per-level example ceiling
(prompt cap plus two words of slack) when the answer is read back. The
`arabic:` line demands the learner's everyday spoken variety (voice-note
Arabic, anchored by three spoken function words for the major dialects),
never news fusha, unless the learner chose Modern Standard Arabic; the
topic prompt additionally caps the *chosen words* at the learner's level.
The pairs prompt (`views/pairs.js`) reuses the same learner and dialect
lines. `tools/tests/test_ai_prompt.js` (run by `tools/check.py`)
pins the rebuild-at-send behaviour.
The review marks each row **Ready**, **Another meaning**, **In your library**
or **Needs Arabic** using the same Arabic-aware duplicate rule as the store; a
blocked row cannot be added. Nothing is saved until **Add N**.

**English learning content.** Every field the AI writes is English except
`arabic`, the one meaning line; `memory` and the mistake's `why` are English
too. The prompt says so in `cardLines()` and the line above them. The word
page renders the hook in its `Remember` row and the recall schedule in the
memory band at the foot of the sheet, one hairline per row; the Remember
row appears only when a hook exists.
Both the hook and each mistake reason carry `data-sentence`, `data-source` and
`data-kind` and pass `VS.ui.mixed(text, { tap: true })`, so every English word
opens the same lookup page for on-demand English meaning and **Keep in
wallet**. Old stored hooks and reasons (the learner's own earlier text) are
left exactly as stored — the learner regenerates
them with the AI — and still render through the mixed-direction helper.

A closed row is one line: `views/shared.js` adds the full text as a `title`,
and `views/library.css` clips the headword and the Arabic with an ellipsis.
Opening the `<details>` switches both to normal wrapping, so the full meaning
is readable on a phone; `views/import.js` applies the same single-line rule to
"Just added" rows. There is no `is-long` branch — one rule at every width.

**Add N** is the fixed bar on a phone and the inline toolbar action on a wide
screen. After a successful save the view sets `location.hash = "#/library?added=today"`,
the library scrolls to its list on entry, and `VS.celebrateAdded` marks the
new rows, so the library is the next thing the learner sees. `app.js`'s `nudgeWanted()` reads `#aiFlow`'s `data-ai-step` and
suppresses the install sheet while the wizard is past step 1; `showStep` also
removes a sheet that is already open.

## Installable app (PWA)

`manifest.webmanifest` names the app and its icons (`tools/build_icons.py`
renders them from `app/favicon.svg`). `tools/build.py` writes `sw.js` from
`app/sw.template.js` with the exact list of files to keep offline, fonts
and the PDF maker included. Pages load network-first;
versioned styles and scripts load cache-first. The service worker only runs
over http(s); opened as a file the app works without it.

## Tools

| Command | Does |
| --- | --- |
| `python3 tools/build.py` | write `_site/index.html` and `_site/sw.js`, then run the checks |
| `python3 tools/check.py` | missing files, classes without CSS, duplicated helpers, design-token rules (breakpoints, radii, z-index, hex outside `tokens.css`), the web-storage allow-list, vendored font coverage and starter-card shape; it also runs the unit tests in `tools/tests/` |
| `python3 tools/vendor.py` | download the fonts and the PDF maker into the project (run by hand, commit the result) |
| `python3 tools/build_icons.py` | app icons from the brand mark |
| `python3 tools/build_guides.py` | the Arabic and English hub and guide pages, `sitemap.xml`, `llms-full.txt` and JSON-LD (see [SEO-STRATEGY.md](SEO-STRATEGY.md)) |
| `python3 tools/seo_check.py` | fails the build on missing or duplicate metadata, broken internal links, bad JSON-LD or missing hreflang |
| `python3 tools/indexnow.py [--submit]` | lists, or with `--submit` sends, the sitemap URLs to IndexNow after a deploy (see [SEO-SETUP.md](SEO-SETUP.md)) |
| `python3 tools/screenshots.py [names]` | phone / tablet / desktop screenshots of every screen |

## Conventions

- **Edit sources, not outputs:** `app/`, `website/` (outputs land in `_site/`).
- **One helper, one home.** Escaping, shuffling, storage, dates and filters live in `core/`.
  `check.py` fails if a view re-implements them.
- **New screen:** add `app/js/views/name.js`, add it to `SCRIPTS` in
  `tools/build.py`, add its route in `app.js → parse()`, add CSS to
  `app/css/views/`.
- **Colours, sizes, fonts** only through tokens (`app/css/tokens.css`).
- **Comments say why**, not what. Names say what.
