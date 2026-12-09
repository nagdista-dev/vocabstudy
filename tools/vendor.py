#!/usr/bin/env python3
"""Copy the app's fonts, PDF maker and QR libraries into the project, so it runs with no internet.

    python3 tools/vendor.py            # everything
    python3 tools/vendor.py qr         # only the QR libraries (pdf, fonts work the same way)

VOLISH works fully on your device: no server, no CDN. This script is
the only thing that downloads, and you run it by hand when a font or the
PDF library should change. It writes:

    assets/fonts/*.woff2          the self-hosted families (OFL licence), per-family subsets
                                  (Latin/Arabic, plus Greek for Noto Serif normal)
    assets/css/fonts.css          their @font-face rules (loaded first by the page)
    assets/vendor/html2pdf.bundle.min.js   the PDF maker used by Print (MIT licence)
    assets/vendor/qrcode.js        draws QR codes for "Move to another device" (MIT licence)
    assets/vendor/jsQR.js          reads QR codes from the camera there (Apache-2.0 licence)

Commit the results. tools/build.py never touches the network.
"""

from __future__ import annotations

import hashlib
import re
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FONTS = ROOT / "assets" / "fonts"
VENDOR = ROOT / "assets" / "vendor"
CSS = ROOT / "assets" / "css" / "fonts.css"

GOOGLE = ("https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:wght@400;500;600;700"
          "&family=Noto+Serif:ital,wght@0,400;1,400"
          "&family=Aref+Ruqaa:wght@400"
          "&family=Caveat:wght@400;500;600"
          "&family=Newsreader:ital,opsz,wght@0,6..72,400;1,6..72,400"
          "&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700"
          "&family=Instrument+Serif:ital@0;1&display=swap")
PDF_LIB = "https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js"
QR_LIBS = {
    "qrcode.js": "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js",
    "jsQR.js": "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js",
}
# Per-family subsets: latin-ext carries most IPA symbols; Noto Serif additionally
# needs its greek subset (normal style only) for θ (U+03B8) in IPA transcriptions.
# Italic must not pull greek — θ never appears in English example sentences.
SUBSETS_BY_FAMILY: dict[str, set[str]] = {
    "Atkinson Hyperlegible Next": {"latin", "latin-ext"},
    "Caveat": {"latin", "latin-ext"},
    "Newsreader": {"latin", "latin-ext"},
    "Instrument Serif": {"latin", "latin-ext"},
    "IBM Plex Sans Arabic": {"arabic"},
    "Aref Ruqaa": {"arabic"},
    "Noto Serif": {"latin", "latin-ext", "greek"},  # greek restricted to normal in fonts()
}
DEFAULT_SUBSETS = {"latin", "latin-ext"}
# IPA codepoints Noto Serif must cover (ˈ ˌ ː θ ð ʃ ʒ ŋ ɪ ʊ ə æ). Guarded in fonts()
# so a family swap that silently drops IPA coverage fails loudly instead of shipping.
NOTO_SERIF_REQUIRED_CMAP = {
    0x02C8,  # ˈ
    0x02CC,  # ˌ
    0x02D0,  # ː
    0x03B8,  # θ
    0x00F0,  # ð
    0x0283,  # ʃ
    0x0292,  # ʒ
    0x014B,  # ŋ
    0x026A,  # ɪ
    0x028A,  # ʊ
    0x0259,  # ə
    0x00E6,  # æ
}
# A current browser's User-Agent makes Google Fonts answer with woff2 files.
AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"


def get(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": AGENT})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=60) as res:
                return res.read()
        except OSError:
            if attempt == 3:
                raise
            time.sleep(2 * (attempt + 1))
    raise RuntimeError("unreachable")


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def _check_noto_serif_cmap() -> None:
    """Fail loudly if the vendored Noto Serif files lack required IPA codepoints."""
    try:
        from fontTools.ttLib import TTFont
    except ImportError:
        print("WARNING: fontTools not available — skipping Noto Serif cmap guard "
              "(IPA coverage unverified)", file=sys.stderr)
        return
    files = sorted(FONTS.glob("noto-serif-*.woff2"))
    if not files:
        raise AssertionError("Noto Serif cmap guard: no noto-serif-*.woff2 files vendored")
    covered: set[int] = set()
    for path in files:
        font = TTFont(path)
        try:
            covered.update((font.getBestCmap() or {}).keys())
        finally:
            font.close()
    missing = NOTO_SERIF_REQUIRED_CMAP - covered
    if missing:
        detail = ", ".join(f"{chr(cp)!r} U+{cp:04X}" for cp in sorted(missing))
        raise AssertionError(
            f"Noto Serif cmap missing required IPA codepoints: {detail} "
            f"(files: {', '.join(p.name for p in files)})"
        )


def fonts() -> None:
    FONTS.mkdir(parents=True, exist_ok=True)
    for old in FONTS.glob("*.woff2"):
        old.unlink()
    css = get(GOOGLE).decode("utf-8")
    out = ["/* fonts.css — generated by tools/vendor.py. Do not edit.\n"
           "   Self-hosted fonts (SIL Open Font License): the app needs no font server. */\n"]
    # Google serves the same variable font for several requested weights. Keep
    # one file per unique payload and point every weight's rule at it.
    by_hash: dict[str, str] = {}
    blocks = 0
    for subset, block in re.findall(r"/\* ([\w-]+) \*/\s*(@font-face \{.*?\})", css, re.S):
        family_match = re.search(r"font-family: '([^']+)'", block)
        style_match = re.search(r"font-style: (\w+)", block)
        if family_match is None or style_match is None:
            continue
        family = family_match.group(1)
        style = style_match.group(1)
        if subset not in SUBSETS_BY_FAMILY.get(family, DEFAULT_SUBSETS):
            continue
        # Noto Serif greek carries θ for IPA, but only the normal style needs it.
        if family == "Noto Serif" and subset == "greek" and style != "normal":
            continue
        weight = re.search(r"font-weight: ([\d ]+);", block).group(1).replace(" ", "-")
        url = re.search(r"src: url\((https://[^)]+)\)", block).group(1)
        name = f"{slug(family)}-{weight}-{style}-{subset}.woff2"
        data = get(url)
        digest = hashlib.sha256(data).hexdigest()
        kept = by_hash.get(digest)
        if kept is None:
            kept = name
            by_hash[digest] = kept
            (FONTS / kept).write_bytes(data)
        out.append(block.replace(url, "../fonts/" + kept) + "\n")
        blocks += 1
    CSS.write_text("\n".join(out), encoding="utf-8")
    _check_noto_serif_cmap()
    size = sum(p.stat().st_size for p in FONTS.glob("*.woff2")) // 1024
    print(f"fonts: {blocks} blocks, {len(by_hash)} files, {size} KB → assets/fonts/, rules in assets/css/fonts.css")


def pdf_lib() -> None:
    VENDOR.mkdir(parents=True, exist_ok=True)
    data = get(PDF_LIB)
    (VENDOR / "html2pdf.bundle.min.js").write_bytes(data)
    print(f"pdf maker: {len(data) // 1024} KB → assets/vendor/html2pdf.bundle.min.js")


def qr_libs() -> None:
    VENDOR.mkdir(parents=True, exist_ok=True)
    for name, url in QR_LIBS.items():
        data = get(url)
        (VENDOR / name).write_bytes(data)
        print(f"qr: {name} {len(data) // 1024} KB → assets/vendor/{name}")


if __name__ == "__main__":
    jobs = {"fonts": fonts, "pdf": pdf_lib, "qr": qr_libs}
    for job in sys.argv[1:] or list(jobs):
        jobs[job]()
