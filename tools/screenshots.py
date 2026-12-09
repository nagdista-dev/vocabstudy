#!/usr/bin/env python3
"""Screenshot every screen at phone, tablet and desktop width — a responsive check.

    python3 tools/screenshots.py            # all screens × all widths
    python3 tools/screenshots.py quiz add   # only screens whose name contains these

Writes PNGs to tools/.screenshots/ (safe to delete). Open them side by side
and look for text that wraps badly, buttons off screen or cramped layouts.
Needs google-chrome or chromium; starts its own local server.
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
WIDTHS = {"phone": (375, 812), "tablet": (768, 1024), "desktop": (1280, 900)}
SCREENS = {
    "home": "index.html",
    "library": "index.html#/words",
    "cards": "index.html#/all/cards",
    "quiz": "index.html#/all/quiz",
    "spell": "index.html#/all/spell",
    "match": "index.html#/all/match",
    "speak": "index.html#/all/speak",
    "stats": "index.html#/progress",
    "add": "index.html#/add",
    "data": "index.html#/data",
    "print": "index.html#/print/all",
}


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def main(argv: list[str]) -> int:
    chrome = next((shutil.which(c) for c in ("google-chrome", "chromium", "chromium-browser") if shutil.which(c)), None)
    if not chrome:
        raise SystemExit("needs google-chrome or chromium")
    OUT.mkdir(exist_ok=True)
    # Threaded: the browser fetches ~50 assets in parallel; a single-threaded
    # server starves the boot (and the IndexedDB load behind it) on big windows.
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    port = server.server_address[1]
    wanted = {k: v for k, v in SCREENS.items() if len(argv) < 2 or any(a in k for a in argv[1:])}
    try:
        for name, path in wanted.items():
            for size, (w, h) in WIDTHS.items():
                png = OUT / f"{name}-{size}.png"
                # The boot load is IndexedDB work (core/db.js): creating the
                # database and reading it races the virtual-time budget, so
                # it gets a long one — and a shot that came back as almost
                # nothing (the "Loading your words…" splash) is retried once.
                for _attempt in range(2):
                    subprocess.run([chrome, "--headless=new", "--disable-gpu", "--hide-scrollbars",
                                    f"--window-size={w},{h}", "--virtual-time-budget=60000",
                                    f"--screenshot={png}", f"http://127.0.0.1:{port}/{path}"],
                               capture_output=True, timeout=90)
                    if png.exists() and png.stat().st_size > 30000:
                        break
                print(f"{name:8} {size:7} {png.relative_to(ROOT)}")
    finally:
        server.shutdown()
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
