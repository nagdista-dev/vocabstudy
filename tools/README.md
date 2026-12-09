# Tools

Everything that builds, checks or maintains the site. All paths are relative
to the repository root (`app/`); Python tools derive their root from their own
location, so they run from any working directory.

## Build pipeline (runs in GitHub Actions on every push to `main`)

| Tool | Purpose |
|---|---|
| `build.py` | Generates `index.html` and `sw.js` from `templates/page.html`, runs the checks, and with `--site` collects the publishable app into `_site/` |
| `build_guides.py` | Generates the 12 Arabic/English reading pages from `../content/`, plus `sitemap.xml` and `llms-full.txt` |
| `articles.py` | Refreshes `assets/data/articles.js` from The Conversation feed (keeps the last file if the feed is unreachable) |
| `check.py` | Validates app data and behaviour before shipping; runs `test_*.js` |
| `seo_check.py` | Verifies pages, sitemap, hreflang, JSON-LD and discovery files |

Run the whole pipeline locally with:

```bash
python3 tools/build.py --site
```

Generated files (`index.html`, `sw.js`, `ar/`, `en/`, `sitemap.xml`,
`llms-full.txt`, `_site/`) are build outputs: never edit them by hand, and
they are not kept in the working tree between builds.

## Data and assets

| Tool | Purpose |
|---|---|
| `vendor.py` | Copies fonts, the PDF maker and QR libraries into `assets/` so the app runs with no internet |
| `frequency.py` | Writes the word-frequency list shipped in `assets/data/frequency.js` |
| `build_icons.py` | Renders the PNG app icons from the brand mark |
| `indexnow.py` | Submits changed pages to IndexNow (`--dry` first, then `--submit`) |

## Tests and QA

| Tool | Purpose |
|---|---|
| `test_traps.js` | Every usage trap catches its own mistake |
| `test_pairs.js` | The pair parser reads every AI answer shape |
| `test_ai_prompt.js` | The AI prompt follows the learner's level and dialect |
| `screenshots.py` | Screenshots every screen at phone, tablet and desktop widths (writes to `tools/.screenshots/`, safe to delete) |
| `seed_learner.js` | QA only: seeds a realistic two-weeks-in learner in the browser console for design reviews; never shipped |

## Templates

`templates/page.html` is the hand-written app shell, `templates/guide.html`
is the reading-page shell, and `templates/sw.js` is the service-worker
source. The `{{…}}` placeholders in them are filled by the build tools above.
