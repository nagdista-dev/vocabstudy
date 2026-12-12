# Documentation audit

**Scope.** Nine files: ARCHITECTURE, DESIGN, LEARN, PRODUCT, SEO-SETUP,
SEO-STRATEGY, SHARE, SPLASH and the Arabic notes file (now
[ROADMAP.md](ROADMAP.md), in English). I read the documents only, not the
code, so anything the docs cannot settle is listed in section 3.

**Assumption to confirm.** "Everything in English" is applied to the
**product** (every app screen, including onboarding) and to **all
documentation**. The Arabic marketing layer (`about.html` and the `/ar/`
guides) is kept: the SEO strategy exists to be found by people searching in
Arabic. See decision 1.

---

## 1. Fixed in the delivered files

| # | Contradiction | Files | Resolution (source of truth) |
| --- | --- | --- | --- |
| F1 | "Ships with no words" vs 30 bundled starter cards | PRODUCT, LEARN, ARCHITECTURE, SEO-STRATEGY | No word lists; five removable starter cards per level (30 total). PRODUCT and LEARN reworded. |
| F2 | Audience stated as A2–C1, B1–C1 and A1–C2 | PRODUCT, DESIGN, ARCHITECTURE | Designed around A2–C1; setup offers A1–C2. |
| F3 | "Data never leaves the device" and "no server" vs LanguageTool, Tatoeba, Google/MyMemory/dictionary auto-fill, the Votube worker and browser speech recognition | PRODUCT, ARCHITECTURE | Library, progress and notes stay on the device; optional features are named and send only what they need. This protects the promise from being called false. |
| F4 | Boot stages: `opening → words → plan → ready` vs `… → today → …` | SPLASH, DESIGN | SPLASH is the contract; DESIGN corrected to `plan`. |
| F5 | Menu groups: ARCHITECTURE "Study, Practice, Library, Progress, The app" vs DESIGN glossary "Keep" (and "never Library" as a group) with Progress inside Study | ARCHITECTURE, DESIGN | DESIGN wins: Study (ending with Progress), Practice, Keep, The app. **Superseded 2026-12-12:** the Menu overlay was deleted in the sidebar + More navigation change — there is no Menu and no Keep group; groups now live in `VS.NAV` (sidebar Study / Your words / Explore with a pinned foot; More-page Explore / You / VOLISH). See DESIGN → App bar, tabs and More and ARCHITECTURE → Navigation. |
| F6 | Start screen: ARCHITECTURE shows a learner card with **Arabic country names** and "cards are never previewed"; DESIGN shows an English-only screen with a live first-word preview | ARCHITECTURE, DESIGN | DESIGN wins (it also satisfies D-019, which allows Arabic in two places only). **Confirm against `views/start.js` (V1).** |
| F7 | Home section order differed in three places | PRODUCT, ARCHITECTURE, DESIGN | Stage → capture strip → three shortcuts → recently added → utility group. **Confirm in `views/home.js` (V2).** |
| F8 | Daily goal: "answers" (ARCHITECTURE) vs "answers plus new words met" (DESIGN, store) | ARCHITECTURE | Answers plus new words met today. |
| F9 | Routes table missing `#/articles`, `#/share`, `#/shared` (all used elsewhere) | ARCHITECTURE | Rows added. |
| F10 | Web-storage rule "exactly two touches … plus the theme mirror" vs SPLASH "count stays 4" vs DESIGN's sanctioned `volish-start-draft` | ARCHITECTURE | One wording: allow-list pinned by count; learner data never in web storage. **List the four touches (V3).** |
| F11 | `about.html` called "the only Arabic-first static surface" while `/ar/` hub and guides exist | DESIGN | Reworded: about.html and the `/ar/` pages are Arabic by design; the app is English-only. |
| F12 | SEO rule said "the app and about.html stay Egyptian", but the app is English-only | SEO-STRATEGY | Corrected. |
| F13 | URL count: "eight pages", 10, and 14 across SEO docs | SEO-STRATEGY, SEO-SETUP | 14 is current (12 hub/guide pages + app + about). The check loop now reads `sitemap.xml`, so the number can never go stale again. |
| F14 | Night blue: "keeps the light theme's blue (`#3653de`)" but light is `#2b48d6`; and "no pale blue fill ever" vs slate-blue `--note-soft` and `--paper` | DESIGN | Reworded: `#3653de` is the logo blue lifted for dark surfaces; the rule is "the action blue is never a tint"; cool neutrals are slate greys. |
| F15 | Theme listed under Settings → Basics but accents under Look | DESIGN | Theme moved to Look. |
| F16 | LEARN stale: "page is almost empty", id is the word itself, filter URL `#/?tag=`, shorter CSS order, `check.py` "validates data", "change `--brand` and the whole site changes" | LEARN | Rewritten to match the code as documented. |
| F17 | SHARE stale: "Words page", payload without `z.`/`u.` prefix, promise of "their own dialect" (auto-fill writes standard Arabic) | SHARE | Corrected; test widths now include 1024. |
| F18 | ARCHITECTURE tools table missing `build_guides.py`, `seo_check.py`, `indexnow.py`, tests; three different descriptions of `check.py` | ARCHITECTURE, LEARN | Table completed; one description of `check.py`. |
| F19 | "Opens with a double-click" vs a mandatory build step | ARCHITECTURE | The built `_site/index.html` opens that way. |
| F20 | PRODUCT omitted Articles, Votube, Pairs, Progress; repeated the D-019 paragraph twice | PRODUCT | Added; D-019 now stated once. |
| F21 | SEO roadmap listed finished work as to-do; baseline path `docs/marketing/…` vs `marketing/…`; SEO-STRATEGY keyword map had no offline page | SEO-STRATEGY | Updated. |
| F22 | Typos: "refuses it an origin"; "in this rebrand" repeated | ARCHITECTURE, SEO-SETUP | Fixed. |
| F23 | Roadmap ideas clashing with rules (Arabic greetings vs D-019, "wallet" for the onboarding card, confetti vs celebration policy, flags vs native select) | ROADMAP | Each resolved or flagged inside R1. |

---

## 2. Decisions that need you

Recommendation first; nothing below is applied to the docs until you agree.

1. **"Everything English" and the Arabic marketing layer.** *Recommend keep
   it.* The keyword map, the 14 URLs and the whole AI-visibility plan target
   Arabic queries. Dropping them removes the discovery channel.
2. **Quick 5 loads 10 words** (ARCHITECTURE routes table). *Recommend change
   the code to 5.* A name is a promise; if 10 is better, rename to Quick 10
   everywhere (PRODUCT, DESIGN, the Menu). *(Follow-up, 2026-12-12: the
   Menu named here was deleted in the sidebar + More navigation change;
   the Quick 5 name now lives in PRODUCT, DESIGN and the Practice page.)*
3. **Arabic dialect greetings vs D-019.** *Recommend Latin-script greetings*
   (Ezzayyak, Shlonak, Keefak, Labas) with native-speaker review and
   gender-neutral forms. Alternative: amend D-019 with a third Arabic home.
4. **Country flags.** *Recommend self-hosted SVG flags and an accessible
   searchable listbox.* Emoji flags do not render on Windows, and a native
   `<select>` cannot show images, so this amends DESIGN's native-select rule.
5. **Onboarding celebration.** *Recommend one documented once-ever exception*
   to the celebration policy (small, reduced-motion safe).
6. **Naming.** *Recommend "learner card" for the onboarding card* and
   "Share VOLISH" for the share button. "Wallet" and "Share" already mean
   something else.
7. **Competitor claim "none of them has this".** *Recommend drop it.* Anki is
   free, open source and offline; the SEO guardrails forbid unverifiable
   comparisons.
8. **Word of the day / Notes / Categories.** *Recommend the mappings in
   ROADMAP R2* (own-library spotlight only if wanted; Notes index; tag
   management). They overlap with shipped features.
9. **`about.html` dialect.** It is Egyptian while every other marketing page
   is clear MSA for all 22 Arab countries. *Recommend MSA-warm*, or accept
   Egyptian as a deliberate exception and say so.
10. **Glossary gaps.** Add: Tricky (words missed 3+ times) vs "Words you mix up"
    vs Pairs (which is which?); Country (what the learner sees) vs dialect
    (what the code stores); Explore; Daylight/Lamplight (card-studio export)
    vs Light/Night (app theme); Quick 5.
11. **Tagline.** Three variants exist (PRODUCT promise, SEO English line, SEO
    Arabic line). *Recommend one canonical pair in PRODUCT* reused by splash,
    manifest, Open Graph and the app.
12. **Documented design debt.** Yellow means memory only, yet the week card
    uses gold for today; celebration strips use green; the confetti layer sits
    above the dialog layer. Schedule them as one deliberate fix.
13. **"Made by Nagdista" in "the setup footer"** while the start screen hides
    the site footer. Name the exact element.
14. **Settings sections.** ARCHITECTURE says "level & Arabic, sound, study,
    look, reset"; DESIGN says Basics, Look, App & data. Pick one list.

---

## 3. Verify against the code

| # | Check | Why |
| --- | --- | --- |
| V1 | `views/start.js`: does it show a live word preview (DESIGN) or a learner card (ARCHITECTURE)? Any Arabic text left? | F6 assumed DESIGN |
| V2 | `views/home.js`: order of capture strip and shortcuts | F7 |
| V3 | `tools/check.py`: name the four storage touches | F10 |
| V4 | Routes and views not in the docs: `#/explore`, `#/pairs`, the bookmarks-bar button, `core/share.js`, `views/pairs.js` missing from the load-order table, `views/*.js` list still names `stats` and `week` though both land on `#/progress` | completeness |
| V5 | Is "More examples" (Tatoeba) switchable? PRODUCT says every network call is optional | F3 |
| V6 | Are the five starter cards removable like any word? | F1 |
| V7 | `indexGroups()` group names | F5 — **superseded 2026-12-12:** `indexGroups()` was deleted with the Menu; group names now live in `VS.NAV` (`core/nav.js`) |
| V8 | `sitemap.xml` composition: 12 generated pages + app + about = 14 | F13 |

---

## 4. One home per fact

Duplicated facts are where contradictions came from (the splash is described
in four files, the Arabic rule in four, Home in three). Keep one owner and link
from everywhere else.

| Topic | Owner | Others should |
| --- | --- | --- |
| What the product is, scope, principles, the English-immersion rule (D-019) | PRODUCT | link, never restate |
| Look, tokens, motion, copy rules, glossary | DESIGN | link |
| Code structure, data, routes, tools | ARCHITECTURE | link |
| Boot sequence and constants | SPLASH | DESIGN and ARCHITECTURE keep one sentence plus a link |
| Sharing words | SHARE | link |
| Search, discovery, launch | SEO-STRATEGY (what) and SEO-SETUP (how) | link |
| Proposed, unshipped work | ROADMAP | move to the owner file when shipped |

Also recommended: a `DECISIONS.md` (D-016 and D-019 are cited but no log was
provided), a `CHANGELOG.md` instead of version stamps inside specs (v10, v20,
V4.1 are used inconsistently), and a short `README.md` index. `DESIGN.md`
links to a `features.md` that was not part of this set.

---

## 5. Files delivered

`PRODUCT.md`, `LEARN.md` (rewritten); `ARCHITECTURE.md`, `DESIGN.md`,
`SHARE.md`, `SEO-STRATEGY.md`, `SEO-SETUP.md` (targeted edits, every other line
unchanged); `SPLASH.md` (no contradiction found, copied unchanged);
`ROADMAP.md` (new, English); this file.
