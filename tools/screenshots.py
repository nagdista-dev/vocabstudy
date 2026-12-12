#!/usr/bin/env python3
"""Screenshot every screen at phone, tablet and desktop width — a responsive check.

    python3 tools/screenshots.py            # all screens × all widths
    python3 tools/screenshots.py quiz add   # only screens whose name contains these

Writes PNGs to tools/.screenshots/ (safe to delete). Open them side by side
and look for text that wraps badly, buttons off screen or cramped layouts.
Needs google-chrome or chromium; starts its own local server.

    python3 tools/screenshots.py --profile-dir tools/.screenshots/profile-uae

`--profile-dir PATH` reuses a persistent Chrome profile (created if needed),
so a profile seeded once — country, text size, words — is reused for the
fit gates instead of reseeding on every run.
"""

from __future__ import annotations

import functools
import http.server
import shutil
import socketserver
import subprocess
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = Path(__file__).resolve().parent / ".screenshots"
WIDTHS = {"phone": (375, 812), "tablet": (768, 1024), "desktop": (1280, 900),
          "compact600": (600, 900), "desktop1200": (1200, 800), "wide1440": (1440, 900)}
SCREENS = {
    "home": "index.html",
    "library": "index.html#/library",
    "cards": "index.html#/all/cards",
    "quiz": "index.html#/all/quiz",
    "spell": "index.html#/all/spell",
    "match": "index.html#/all/match",
    "speak": "index.html#/all/speak",
    "stats": "index.html#/progress",
    "add": "index.html#/add",
    "wallet": "index.html#/wallet",
    "articles": "index.html#/articles",
    "votube": "index.html#/votube",
    "votube-channels": "index.html#/votube/channels",
    "start": "index.html#/start",
    "pairs": "index.html#/pairs",
    "backup": "index.html#/backup",
    "more": "index.html#/more",
    "print": "index.html#/print/all",
    "settings": "index.html#/settings",
    "word": "index.html#/word?id=borrow",
    "lookup": "index.html#/lookup?word=borrow",
}


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def main(argv: list[str]) -> int:
    chrome = next((shutil.which(c) for c in ("google-chrome", "chromium", "chromium-browser") if shutil.which(c)), None)
    if not chrome:
        raise SystemExit("needs google-chrome or chromium")
    # Options and screen filters can mix (--profile-dir may come last), so
    # pull the profile out first and treat whatever remains as filters.
    profile_dir = None
    filters: list[str] = []
    i = 1
    while i < len(argv):
        arg = argv[i]
        if arg == "--profile-dir" and i + 1 < len(argv):
            profile_dir = argv[i + 1]
            i += 2
        elif arg.startswith("--profile-dir="):
            profile_dir = arg.split("=", 1)[1]
            i += 1
        else:
            filters.append(arg)
            i += 1
    profile_args: list[str] = []
    if profile_dir:
        Path(profile_dir).mkdir(parents=True, exist_ok=True)
        profile_args = [f"--user-data-dir={profile_dir}"]
    OUT.mkdir(exist_ok=True)
    if not (ROOT / "_site" / "index.html").exists():
        raise SystemExit("_site/ is missing — run python3 tools/build.py first (screenshots serve _site/)")
    # Threaded: the browser fetches ~50 assets in parallel; a single-threaded
    # server starves the boot (and the IndexedDB load behind it) on big windows.
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT / "_site")))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    port = server.server_address[1]
    wanted = {k: v for k, v in SCREENS.items() if not filters or any(a in k for a in filters)}
    try:
        for name, path in wanted.items():
            for size, (w, h) in WIDTHS.items():
                png = OUT / f"{name}-{size}.png"
                # The boot load is IndexedDB work (core/db.js): creating the
                # database and reading it races the virtual-time budget, so
                # it gets a long one — and a shot that came back as almost
                # nothing (the "Loading your words…" splash) is retried.
                for _attempt in range(3):
                    subprocess.run([chrome, "--headless=new", "--disable-gpu", "--hide-scrollbars", *profile_args,
                                    f"--window-size={w},{h}", "--virtual-time-budget=60000",
                                    f"--screenshot={png}", f"http://127.0.0.1:{port}/{path}"],
                               capture_output=True, timeout=90)
                    if png.exists() and png.stat().st_size > 30000:
                        break
                if not png.exists() or png.stat().st_size <= 30000:
                    print(f"WARN     {png.relative_to(ROOT)} is still <=30000 bytes "
                          "after 3 attempts — likely a boot splash, not the screen")
                print(f"{name:8} {size:7} {png.relative_to(ROOT)}")
    finally:
        server.shutdown()
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
