# Tools

Everything that builds, checks or maintains the site. All paths are relative
to the repository root; Python tools derive their root from their own
location, so they run from any working directory.

Sources live in `app/` (the PWA, published under `assets/`) and `website/`
(reading-page sources and public root files). Everything the build
generates lands in `_site/` — that tree is what GitHub Pages publishes.

## Build pipeline (runs in GitHub Actions on every push to `main`)

| Tool | Purpose |
|---|---|
| `build.py` | Generates `_site/index.html` and `_site/sw.js` from `../app/page.html` and `../app/sw.template.js`, builds the guides into `_site/`, copies the static app/website files, then runs the checks |
| `build_guides.py` | Generates the 12 Arabic/English reading pages from `../website/content/` (shell: `../website/guide.html`), plus `_site/sitemap.xml` and `_site/llms-full.txt` |
| `articles.py` | Refreshes `app/data/articles.js` from The Conversation feed (keeps the last file if the feed is unreachable) |
| `check.py` | Validates app data and behaviour before shipping; runs `tests/test_*.js` |
| `seo_check.py` | Verifies the generated pages in `_site/`, sitemap, hreflang, JSON-LD and discovery files |

Run the whole pipeline locally with:

```bash
python3 tools/build.py
```

Open `_site/index.html` to run the app. Generated files (`_site/`) are
build outputs: never edit them by hand. The published URLs are unchanged
by the source layout — `app/` ships as `assets/`, and the guide pages
keep their `ar/`/`en/` paths inside `_site/`.

## Data and assets

| Tool | Purpose |
|---|---|
| `vendor.py` | Copies fonts, the PDF maker and QR libraries into `app/` so the app runs with no internet |
| `frequency.py` | Writes the word-frequency list shipped in `app/data/frequency.js` |
| `build_icons.py` | Renders the PNG app icons from the brand mark (`app/favicon.svg`) |
| `indexnow.py` | Submits changed pages to IndexNow (`--dry` first, then `--submit`); reads `_site/sitemap.xml` and the key file in `website/` |

## Tests and QA

| Tool | Purpose |
|---|---|
| `tests/test_traps.js` | Every usage trap catches its own mistake |
| `tests/test_pairs.js` | The pair parser reads every AI answer shape |
| `tests/test_ai_prompt.js` | The AI prompt follows the learner's level and dialect |
| `screenshots.py` | Screenshots every screen at phone, tablet and desktop widths, serving `_site/` (writes to `tools/.screenshots/`, safe to delete) |
| `seed_learner.js` | QA only: seeds a realistic two-weeks-in learner in the browser console for design reviews; never shipped |

## Shells (templates)

`app/page.html` is the hand-written app shell, `website/guide.html` is the
reading-page shell, and `app/sw.template.js` is the service-worker source.
The `{{…}}` placeholders in them are filled by the build tools above.
