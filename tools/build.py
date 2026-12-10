#!/usr/bin/env python3
"""Build the app: one page and the offline cache list.

    python3 tools/build.py            # build in place (open index.html)
    python3 tools/build.py --site     # also collect the publishable app in _site/

Writes (generated — never edit by hand):
    index.html       the whole app (every screen lives inside it)
    sw.js            the offline cache list for the installed app

The app ships with no words: every learner builds their own library in the
app, and it stays on their device. Then it runs tools/check.py.
"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TEMPLATE = ROOT / "tools" / "templates" / "page.html"

# Load order matters: each file may use what the files before it define.
STYLES = [
    "assets/css/fonts.css",          # self-hosted fonts (tools/vendor.py): no font server
    "assets/css/tokens.css",
    "assets/css/base.css",
    "assets/css/shell.css",            # layout containers, app bar, icons (was components.css)
    "assets/css/components.css",        # buttons, surfaces, small parts
    "assets/css/overlays.css",          # sheets, toasts, scrims
    "assets/css/menu.css",              # the Menu panel, confirm, swatches, entrance
    "assets/css/forms.css",             # form fields, checkboxes, touch sizing
    "assets/css/word-bits.css",         # traps, memory, stress, frequency labels
    "assets/css/ai-bits.css",           # Fill-it-in-with-AI pieces
    "assets/css/desktop.css",           # the wordmark + desktop bar line
    "assets/css/views/home.css",
    "assets/css/views/start.css",   # the first run: country, level, first-word preview
    "assets/css/views/library.css",
    "assets/css/views/articles.css",  # Articles and the reader
    "assets/css/views/activities.css",
    "assets/css/views/stats.css",
    "assets/css/views/import.css",
    "assets/css/views/data.css",
    "assets/css/views/wallet.css",
    "assets/css/views/reset.css",
    "assets/css/word-card.css",     # the word, opened over the list (a native dialog)
    "assets/css/motion.css",
    "assets/css/celebrate.css",      # celebration overlay (detected wins and milestones)
    "assets/css/system.css",        # the floors: 44px targets, visible focus, one stacking order (v10)
]
SCRIPTS = [
    "assets/js/core/vs.js",          # must come first: defines VS.addWords
    "assets/js/core/word-forms.js",
    "assets/js/core/icons.js",
    "assets/js/core/db.js",            # the IndexedDB engine + record mapping (store.js writes through it)
    "assets/js/core/store.js",
    "assets/js/core/store-wallet.js",   # wallet folders + kept words (split from store.js)
    "assets/js/core/store-pairs.js",    # confusing pairs (split from store.js)
    "assets/js/core/store-articles.js", # read/saved articles + meta flags (split from store.js)
    "assets/js/core/store-library.js", # user-word library + merge/import (split from store.js)
    "assets/js/core/pair-parse.js",    # the AI's comparison of two words → fields (views/pairs.js)
    "assets/js/core/backup.js",      # one full backup, shared by Backup & export and Start over
    "assets/js/core/speech.js",
    "assets/js/core/listen.js",
    "assets/js/core/sfx.js",
    "assets/js/core/practice.js",
    "assets/js/core/filters.js",
    "assets/js/core/sessions.js",      # session snapshots, browse state, form drafts (VS.sessions / VS.draft)
    "assets/js/core/sound-traps.js",
    "assets/js/core/usage-traps.js",   # the mistakes Arab learners make with a word (hand-written)
    "assets/js/core/frequency.js",     # how common a word is (list in assets/data, loaded after start-up)
    "assets/js/core/study-time.js",
    "assets/js/core/week.js",          # the Saturday–Friday week and milestones
    "assets/js/core/celebrate.js",     # celebration detection, loads before views
    "assets/js/core/importer.js",
    "assets/data/overrides.js",       # meanings checked by hand (core/autofill.js uses them first)
    "assets/data/starters.js",        # five complete words for each CEFR level (views/start.js)
    "assets/js/core/autofill.js",
    "assets/js/core/spelling.js",      # "Did you mean receive?" before a typo becomes a lesson
    "assets/js/core/grammar.js",       # grammar check for Use it (LanguageTool, online, optional)
    "assets/js/core/share.js",         # words in a link: the Share with page (docs/SHARE.md)
    "assets/js/core/learner-profile.js", # the learner's level + dialect (AI prompts read them)
    "assets/js/core/ai-prompt.js",        # AI prompt builders + answer parsers (split from views/shared.js)
    "assets/js/views/shared.js",
    "assets/js/views/word-pop.js",       # the tapped/selected word card (extracted from shared.js, D-019)
    "assets/js/views/selection-pop.js",  # selection → word pop trigger + tiers (D-019)
    "assets/js/views/home.js",
    "assets/js/views/start.js",        # first run: country + level → five starter cards
    "assets/js/views/cards.js",
    "assets/js/views/recall.js",
    "assets/js/views/quiz.js",
    "assets/js/views/spell.js",
    "assets/js/views/match.js",
    "assets/js/views/speak.js",
    "assets/js/views/write.js",
    "assets/js/views/library.js",
    "assets/js/views/articles.js",     # Articles and one article at a time
    "assets/js/views/stats.js",
    "assets/js/views/week.js",
    "assets/js/views/progress.js",     # Progress: week report + charts (stats/week land here)
    "assets/js/views/import.js",
    "assets/js/views/import-ai.js",    # With AI wizard (split from import.js; loads after it)
    "assets/js/views/import-text.js",  # From text (split from import.js; loads after it)
    "assets/js/views/wallet.js",
    "assets/js/views/data.js",
    "assets/js/views/reset.js",
    "assets/js/shell-menu.js",     # Menu panel data (extracted from app.js)
    "assets/js/shell-settings.js", # Settings sheet markup (extracted from app.js)
    "assets/js/shell-install.js",    # PWA registration + install invitation (extracted from app.js)
    "assets/js/app.js",
]
NOTE = "Generated by tools/build.py. Do not edit."


def version(path: str) -> str:
    """Cache-buster from the file's content hash: browsers reload changed files.

    A content hash, not mtime, so a checkout or a touched-but-unchanged
    file keeps the same ?v= URL (and the same precache entry)."""
    import hashlib

    return hashlib.sha1((ROOT / path).read_bytes()).hexdigest()[:8]


def render(root: str, title: str, description: str, body_attrs: str) -> str:
    styles = "\n".join(f'<link rel="stylesheet" href="{root}{p}?v={version(p)}">' for p in STYLES)
    scripts = "\n".join(f'<script src="{root}{p}?v={version(p)}"></script>' for p in SCRIPTS)
    page = TEMPLATE.read_text(encoding="utf-8")
    for key, value in {
        "{{ROOT}}": root, "{{TITLE}}": title, "{{DESCRIPTION}}": description,
        "{{BODY_ATTRS}}": body_attrs, "{{STYLES}}": styles, "{{SCRIPTS}}": scripts,
        "{{GENERATED_NOTE}}": NOTE + " Template: tools/templates/page.html",
    }.items():
        page = page.replace(key, value)
    if "{{" in page:
        raise SystemExit("template has an unknown {{placeholder}}")
    return page


# Everything the published site needs — and nothing else (no tools, no docs).
# CNAME pins the GitHub Pages custom domain (volish.nagdista.com).
SITE_FILES = [
    "index.html", "about.html", "404.html", "offline.html", "sw.js", "manifest.webmanifest", ".nojekyll", "CNAME",
    # Search and AI discovery
    "robots.txt", "sitemap.xml", "llms.txt", "llms-full.txt", "facts.md", "features.md", "pricing.md",
    "76c5101da7d1c6ad4a579e18a35016d9.txt",   # IndexNow key
]
SITE_DIRS = ["assets", "ar", "en"]


def collect_site() -> None:
    """Copy the publishable app into _site/ (used by .github/workflows/pages.yml)."""
    import shutil
    site = ROOT / "_site"
    shutil.rmtree(site, ignore_errors=True)
    for rel in SITE_FILES:
        (site / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / rel, site / rel)
    for rel in SITE_DIRS:
        shutil.copytree(ROOT / rel, site / rel)
    count = sum(1 for p in site.rglob("*") if p.is_file())
    print(f"site ready in _site/ · {count} files")


def write_service_worker() -> None:
    """sw.js lists every file the app needs offline, with the same ?v= URLs the pages use."""
    import hashlib
    import json
    files = ["index.html", "offline.html", "manifest.webmanifest", "assets/favicon.svg",
             "assets/icons/icon-192.png", "assets/icons/icon-512.png",
             "assets/icons/maskable-512.png", "assets/icons/apple-touch-icon.png"]
    files += [f"{p}?v={version(p)}" for p in STYLES + SCRIPTS]
    # Fonts and the PDF maker live in the project too, so everything works offline.
    files += sorted(str(p.relative_to(ROOT)) for p in (ROOT / "assets" / "fonts").glob("*.woff2"))
    files += ["assets/vendor/html2pdf.bundle.min.js", "assets/vendor/qrcode.js", "assets/vendor/jsQR.js",
              "assets/data/frequency.js", "assets/data/articles.js"]
    # Lazy screens (app.js LAZY): precached plain so first entry works offline.
    files += ["assets/js/views/word-image-measure.js", "assets/js/views/word-image-draw.js", "assets/js/views/word-image.js", "assets/js/views/print.js", "assets/js/views/pairs.js",
              "assets/js/views/share.js", "assets/js/views/transfer.js",
              "assets/css/views/word-image.css", "assets/css/views/print.css",
              "assets/css/views/pairs.css", "assets/css/views/share.css"]
    stamp_src = "|".join(files)
    for rel in files:  # unversioned entries: their bytes must move the stamp too
        if "?" not in rel:
            data_file = ROOT / rel
            if data_file.exists():
                stamp_src += "|" + rel + ":" + hashlib.sha1(data_file.read_bytes()).hexdigest()
    stamp = hashlib.sha1(stamp_src.encode()).hexdigest()[:10]
    sw = (ROOT / "tools" / "templates" / "sw.js").read_text(encoding="utf-8")
    sw = sw.replace("{{VERSION}}", stamp).replace("{{PRECACHE}}", json.dumps(files, indent=2))
    (ROOT / "sw.js").write_text(sw, encoding="utf-8")




def main() -> int:
    (ROOT / "index.html").write_text(
        render("", "VOLISH — Vocabulary Workspace for Arabic Speakers",
               "Free open-source vocabulary workspace for Arabic speakers: wallet, 112 usage traps, 7 print/PDF layouts, QR cards, AI cards, quiz, tags, backup. No account.", ""),
        encoding="utf-8")
    write_service_worker()
    # The reading pages, sitemap and llms-full.txt live beside the app.
    sys.path.insert(0, str(ROOT / "tools"))
    import build_guides
    build_guides.build()
    if "--site" in sys.argv:
        collect_site()
    print("built index.html, sw.js and reading pages")
    app = subprocess.run([sys.executable, str(ROOT / "tools" / "check.py")])
    seo = subprocess.run([sys.executable, str(ROOT / "tools" / "seo_check.py")])
    return app.returncode or seo.returncode


if __name__ == "__main__":
    sys.exit(main())
