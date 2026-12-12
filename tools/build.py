#!/usr/bin/env python3
"""Build the site into _site/: the app page, the guides and the offline list.

    python3 tools/build.py            # build _site/, then run the checks

Sources live in app/ (the PWA, published under assets/) and website/ (the
reading pages and root files). Everything generated lands in _site/ —
open _site/index.html to run the app. The published URLs are unchanged:
app/ sources ship as assets/, website/ pages keep their root names.

Writes (generated — never edit by hand):
    _site/index.html   the whole app (every screen lives inside it)
    _site/sw.js        the offline cache list for the installed app

The app ships with no words: every learner builds their own library in the
app, and it stays on their device. Then it runs tools/check.py.
"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE_DIR = ROOT / "_site"
TEMPLATE = ROOT / "app" / "page.html"

# Load order matters: each file may use what the files before it define.
STYLES = [
    "app/css/fonts.css",          # self-hosted fonts (tools/vendor.py): no font server
    "app/css/tokens.css",
    "app/css/base.css",
    "app/css/shell.css",            # layout containers, app bar, icons (was components.css)
    "app/css/components.css",        # buttons, surfaces, small parts
    "app/css/overlays.css",          # sheets, toasts, scrims, confirm, settings page, entrance
    "app/css/forms.css",             # form fields, checkboxes, touch sizing
    "app/css/word-bits.css",         # traps, memory, stress, frequency labels
    "app/css/ai-bits.css",           # Fill-it-in-with-AI pieces
    "app/css/profile-sheet.css",     # Your level & Arabic: level scale, tabs, dialect picker
    "app/css/desktop.css",           # the wordmark + desktop bar line
    "app/css/views/home.css",
    "app/css/views/practice.css",   # the Practice page (#/practice)
    "app/css/views/paths.css",      # Paths + one roadmap + Today (#/paths, #/today)
    "app/css/views/start.css",   # the first run: country, level, first-word preview
    "app/css/views/library.css",
    "app/css/views/articles.css",  # Articles and the reader
    "app/css/views/activities.css",
    "app/css/views/stats.css",
    "app/css/views/import.css",
    "app/css/views/data.css",
    "app/css/views/wallet.css",
    "app/css/views/more.css",      # More (#/more): the phone full-page map
    "app/css/views/votube.css",   # Votube feed, channel and watch pages
    "app/css/views/reset.css",
    "app/css/word-card.css",     # the word page (#/word?id=…, a page of its own)
    "app/css/motion.css",
    "app/css/celebrate.css",      # celebration overlay (detected wins and milestones)
    "app/css/system.css",        # the floors: 44px targets, visible focus, one stacking order (v10)
]
SCRIPTS = [
    "app/js/core/vs.js",          # must come first: defines VS.addWords
    "app/js/core/word-forms.js",
    "app/js/core/icons.js",
    "app/js/core/db.js",            # the IndexedDB engine + record mapping (store.js writes through it)
    "app/js/core/store.js",
    "app/js/core/store-wallet.js",   # wallet folders + kept words (split from store.js)
    "app/js/core/store-pairs.js",    # confusing pairs (split from store.js)
    "app/js/core/store-articles.js", # read/saved articles + meta flags (split from store.js)
    "app/js/core/store-votube.js",   # Votube channels + watched videos (split from store.js)
    "app/js/core/store-library.js", # user-word library + merge/import (split from store.js)
    "app/js/core/pair-parse.js",    # the AI's comparison of two words → fields (views/pairs.js)
    "app/js/core/backup.js",      # one full backup, shared by Backup & move and Start over
    "app/js/core/speech.js",
    "app/js/core/listen.js",
    "app/js/core/sfx.js",
    "app/js/core/practice.js",
    "app/js/core/filters.js",
    "app/js/core/sessions.js",      # session snapshots, browse state, form drafts (VS.sessions / VS.draft)
    "app/js/core/sound-traps.js",
    "app/js/core/usage-traps.js",   # the mistakes Arab learners make with a word (hand-written)
    "app/js/core/frequency.js",     # how common a word is (list in app/data, loaded after start-up)
    "app/js/core/study-time.js",
    "app/js/core/week.js",          # the Saturday–Friday week and milestones
    "app/js/core/celebrate.js",     # celebration detection, loads before views
    "app/js/core/importer.js",
    "app/data/overrides.js",       # meanings checked by hand (core/autofill.js uses them first)
    "app/data/starters.js",        # five complete words for each CEFR level (views/start.js)
    "app/js/core/autofill.js",
    "app/js/core/spelling.js",      # "Did you mean receive?" before a typo becomes a lesson
    "app/js/core/grammar.js",       # grammar check for Use it (LanguageTool, online, optional)
    "app/js/core/votube.js",        # Votube: the votubeOnline gate and public feed fetching
    "app/js/core/share.js",         # words in a link: the Share with page (docs/SHARE.md)
    "app/js/core/learner-profile.js", # the learner's level + dialect (AI prompts read them)
    "app/js/core/paths.js",         # guided roadmaps: catalog + pure progress math (VS.paths)
    "app/js/core/nav.js",             # the one nav list: sidebar, phone tabs and More read it
    "app/js/core/ai-prompt.js",        # AI prompt builders + answer parsers (split from views/shared.js)
    "app/js/views/shared.js",
    "app/js/views/word-pop.js",       # the lookup page for a tapped/selected word (D-019)
    "app/js/views/selection-pop.js",  # selection → word pop trigger + tiers (D-019)
    "app/js/views/home.js",
    "app/js/views/practice.js",     # the Practice page (#/practice)
    "app/js/views/paths.js",        # Paths browse + one roadmap (#/paths, #/paths/<id>)
    "app/js/views/today.js",        # Today: one day of the active roadmap (#/today)
    "app/js/views/start.js",        # first run: country + level → five starter cards
    "app/js/views/cards.js",
    "app/js/views/recall.js",
    "app/js/views/quiz.js",
    "app/js/views/spell.js",
    "app/js/views/match.js",
    "app/js/views/speak.js",
    "app/js/views/write.js",
    "app/js/views/library.js",
    "app/js/views/articles.js",     # Articles and one article at a time
    "app/js/views/stats.js",
    "app/js/views/week.js",
    "app/js/views/progress.js",     # Progress: week report + charts (stats/week land here)
    "app/js/views/import.js",
    "app/js/views/import-ai.js",    # With AI wizard (split from import.js; loads after it)
    "app/js/views/import-text.js",  # From text (split from import.js; loads after it)
    "app/js/views/wallet.js",
    "app/js/views/votube.js",     # Votube feed, channel and watch pages
    "app/js/views/data.js",
    "app/js/views/more.js",        # More (#/more): every place outside the phone tab bar
    "app/js/views/reset.js",
    "app/js/shell-settings.js", # Settings page + markup (extracted from app.js)
    "app/js/shell-install.js",    # PWA registration + install invitation (extracted from app.js)
    "app/js/app.js",
]
NOTE = "Generated by tools/build.py. Do not edit."


def url_of(src: str) -> str:
    """Published path for a source file: app/ sources ship under assets/."""
    return "assets/" + src[len("app/"):] if src.startswith("app/") else src


def src_of(url: str) -> str:
    """Source path for a published path (the inverse of url_of)."""
    return "app/" + url[len("assets/"):] if url.startswith("assets/") else url


def version(path: str) -> str:
    """Cache-buster from the file's content hash: browsers reload changed files.

    A content hash, not mtime, so a checkout or a touched-but-unchanged
    file keeps the same ?v= URL (and the same precache entry)."""
    import hashlib

    return hashlib.sha1((ROOT / path).read_bytes()).hexdigest()[:8]


def render(root: str, title: str, description: str, body_attrs: str) -> str:
    styles = "\n".join(f'<link rel="stylesheet" href="{root}{url_of(p)}?v={version(p)}">' for p in STYLES)
    scripts = "\n".join(f'<script src="{root}{url_of(p)}?v={version(p)}"></script>' for p in SCRIPTS)
    page = TEMPLATE.read_text(encoding="utf-8")
    for key, value in {
        "{{ROOT}}": root, "{{TITLE}}": title, "{{DESCRIPTION}}": description,
        "{{BODY_ATTRS}}": body_attrs, "{{STYLES}}": styles, "{{SCRIPTS}}": scripts,
        "{{GENERATED_NOTE}}": NOTE + " Template: app/page.html",
    }.items():
        page = page.replace(key, value)
    if "{{" in page:
        raise SystemExit("template has an unknown {{placeholder}}")
    return page


# Static sources copied verbatim into _site/ — and nothing else (no tools,
# no docs). Pairs are (source, destination under _site/): the app's system
# pages and manifest come from app/, the public root files from website/,
# and CNAME/.nojekyll stay in the repo root (the GitHub Pages markers).
# CNAME pins the GitHub Pages custom domain (volish.nagdista.com).
SITE_COPIES = [
    ("app/404.html", "404.html"),
    ("app/offline.html", "offline.html"),
    ("app/manifest.webmanifest", "manifest.webmanifest"),
    ("website/about.html", "about.html"),
    ("website/robots.txt", "robots.txt"),
    ("website/llms.txt", "llms.txt"),
    ("website/facts.md", "facts.md"),
    ("website/features.md", "features.md"),
    ("website/pricing.md", "pricing.md"),
    ("CNAME", "CNAME"),
    (".nojekyll", ".nojekyll"),
]


def collect_site(site: Path) -> None:
    """Copy the static publishable files into _site/ (index.html, sw.js and
    the guides are generated straight into it by the steps above)."""
    import glob
    import shutil

    shutil.copytree(ROOT / "app", site / "assets")
    # The reading-page styles live in website/css/ but publish beside the
    # app styles, under assets/css/ (their URLs never moved).
    shutil.copytree(ROOT / "website" / "css", site / "assets" / "css", dirs_exist_ok=True)
    # The app sources that publish at the site root (or nowhere) must not
    # also ship inside assets/: the templates stay in the source tree, and
    # 404/offline/manifest are copied to _site/ root below.
    for name in ("page.html", "sw.template.js", "404.html", "offline.html", "manifest.webmanifest"):
        (site / "assets" / name).unlink(missing_ok=True)
    for src, dst in SITE_COPIES:
        shutil.copy2(ROOT / src, site / dst)
    # The IndexNow key file: the single <32 hex>.txt in website/ (deployed
    # so the search engines can verify ownership of the IndexNow key).
    keys = [p for p in glob.glob(str(ROOT / "website" / "*.txt"))
            if len(Path(p).stem) == 32 and all(c in "0123456789abcdef" for c in Path(p).stem)]
    if len(keys) != 1:
        raise SystemExit(f"expected exactly one IndexNow key file in website/, found {len(keys)}")
    shutil.copy2(keys[0], site / Path(keys[0]).name)
    count = sum(1 for p in site.rglob("*") if p.is_file())
    print(f"site ready in _site/ · {count} files")


def write_service_worker(site: Path) -> None:
    """sw.js lists every file the app needs offline, with the same ?v= URLs the pages use."""
    import hashlib
    import json
    files = ["index.html", "offline.html", "manifest.webmanifest", "assets/favicon.svg",
             "assets/icons/icon-192.png", "assets/icons/icon-512.png",
             "assets/icons/maskable-512.png", "assets/icons/apple-touch-icon.png"]
    files += [f"{url_of(p)}?v={version(p)}" for p in STYLES + SCRIPTS]
    # Fonts and the PDF maker live in the project too, so everything works offline.
    files += sorted("assets/fonts/" + p.name for p in (ROOT / "app" / "fonts").glob("*.woff2"))
    files += ["assets/vendor/html2pdf.bundle.min.js", "assets/vendor/qrcode.js", "assets/vendor/jsQR.js",
              "assets/data/frequency.js", "assets/data/articles.js", "assets/flags.svg"]
    # Lazy screens (app.js LAZY): precached plain so first entry works offline.
    files += ["assets/js/views/word-image-measure.js", "assets/js/views/word-image-draw.js", "assets/js/views/word-image.js", "assets/js/views/print.js", "assets/js/views/pairs.js",
              "assets/js/views/share.js", "assets/js/views/transfer.js",
              "assets/css/views/word-image.css", "assets/css/views/print.css",
              "assets/css/views/pairs.css", "assets/css/views/share.css"]
    stamp_src = "|".join(files)
    for rel in files:  # unversioned entries: their bytes must move the stamp too
        if "?" not in rel:
            data_file = ROOT / src_of(rel) if rel.startswith("assets/") else site / rel
            if data_file.exists():
                stamp_src += "|" + rel + ":" + hashlib.sha1(data_file.read_bytes()).hexdigest()
    stamp = hashlib.sha1(stamp_src.encode()).hexdigest()[:10]
    sw = (ROOT / "app" / "sw.template.js").read_text(encoding="utf-8")
    sw = sw.replace("{{VERSION}}", stamp).replace("{{PRECACHE}}", json.dumps(files, indent=2))
    (site / "sw.js").write_text(sw, encoding="utf-8")




def main() -> int:
    import shutil

    # Fresh output tree: _site/ is the whole generated site, rebuilt from
    # scratch on every run (the old --site flag is still accepted).
    shutil.rmtree(SITE_DIR, ignore_errors=True)
    SITE_DIR.mkdir(parents=True)
    (SITE_DIR / "index.html").write_text(
        render("", "VOLISH — Free App to Learn English for Arabic Speakers",
               "Free app for Arabic speakers learning English: vocabulary with spaced review, reading articles and VoTube channels. No account, works offline.", ""),
        encoding="utf-8")
    write_service_worker(SITE_DIR)
    # The reading pages, sitemap and llms-full.txt are generated beside the
    # app, inside _site/.
    sys.path.insert(0, str(ROOT / "tools"))
    import build_guides
    build_guides.build(SITE_DIR)
    collect_site(SITE_DIR)
    print("built _site/index.html, _site/sw.js and the reading pages — open _site/index.html")
    app = subprocess.run([sys.executable, str(ROOT / "tools" / "check.py")])
    seo = subprocess.run([sys.executable, str(ROOT / "tools" / "seo_check.py")])
    return app.returncode or seo.returncode


if __name__ == "__main__":
    sys.exit(main())
