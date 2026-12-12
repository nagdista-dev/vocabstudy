#!/usr/bin/env python3
"""Check the generated app before it ships.

    python3 tools/check.py

ERRORS: a file the page or the offline list needs is missing, a class in the
markup has no CSS rule, a screen re-implements a helper that lives in
core/, or a usage trap's pattern misses its own mistake (tools/tests/test_traps.js,
run when Node is installed). The app ships with no words, so there is no
word data to check.
"""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "_site"   # the generated site: output checks read it, never the sources


def check_pages(errors: list[str]) -> None:
    if not (OUT / "index.html").exists():
        errors.append("_site/index.html is missing — run python3 tools/build.py")
    sw = OUT / "sw.js"
    if not sw.exists():
        errors.append("_site/sw.js is missing — run python3 tools/build.py")
    else:
        # One missing file in the precache list breaks offline install of the app.
        listed = re.search(r"const PRECACHE = (\[.*?\]);", sw.read_text(encoding="utf-8"), re.S)
        for f in json.loads(listed.group(1)) if listed else []:
            if not (OUT / f.split("?")[0]).exists():
                errors.append(f"sw.js precaches a missing file: {f}")
    manifest = OUT / "manifest.webmanifest"
    for icon in json.loads(manifest.read_text(encoding="utf-8")).get("icons", []) if manifest.exists() else []:
        if not (OUT / icon["src"]).exists():
            errors.append(f"manifest.webmanifest: missing icon {icon['src']}")
    for page in [OUT / "index.html"]:
        if not page.exists():
            continue
        for ref in re.findall(r'(?:src|href)="((?:\.\./)?(?:assets|data)/[^"?]+)', page.read_text(encoding="utf-8")):
            if not (page.parent / ref).resolve().exists():
                errors.append(f"{page.relative_to(ROOT)}: missing file {ref}")
    # One helper, one home: these must not be redefined outside core/.
    # (Web storage is banned repo-wide by check_storage; core/db.js is its only home.)
    for js in (ROOT / "app" / "js" / "views").glob("*.js"):
        text = js.read_text(encoding="utf-8")
        for helper in ("function escape", "replace(/[&<>", "Math.random() - .5"):
            if helper in text:
                errors.append(f"{js.relative_to(ROOT)}: uses '{helper}' — use the shared helper in core/ instead")


# Classes used only as hooks for JavaScript or as plain wrappers — no style needed.
UNSTYLED_OK = {"forecast", "target", "print-preview", "spell-meta", "import-mine", "c-word", "p-backs", "p-empty"}


def check_styles(errors: list[str]) -> None:
    """Every class the markup uses must have a CSS rule — catches styles lost in edits."""
    css = " ".join(p.read_text(encoding="utf-8") for p in
                   list((ROOT / "app" / "css").rglob("*.css")) + list((ROOT / "website" / "css").rglob("*.css")))
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    defined = set(re.findall(r"\.(-?[A-Za-z_][\w-]*)", css))
    sources = list((ROOT / "app" / "js").rglob("*.js")) + [ROOT / "app" / "page.html"]
    for src in sources:
        text = src.read_text(encoding="utf-8")
        for m in re.finditer(r'class="([^"]*)"', text):
            static = re.sub(r"\$\{[^}]*\}", " ", m.group(1)).split()
            for cls in static:
                if not re.fullmatch(r"[A-Za-z][\w-]*[A-Za-z0-9]", cls) or cls.endswith("-"):
                    continue
                if cls not in defined and cls not in UNSTYLED_OK:
                    errors.append(f"{src.relative_to(ROOT)}: class “{cls}” has no CSS rule")


# Tokens the self-contained system pages copy inline from tokens.css. Their
# values must stay in step with tokens.css (see check_system_pages).
SYSTEM_PAGE_TOKENS = (
    "--paper", "--surface", "--surface-2", "--surface-3", "--line", "--line-strong",
    "--ink", "--ink-2", "--ink-3", "--brand", "--brand-hover", "--brand-soft", "--on-brand",
    "--brand-fill", "--brand-fill-hover", "--on-bad",
    "--mark", "--mark-soft", "--on-mark", "--on-mark-soft",
    "--good", "--good-soft", "--bad", "--bad-soft",
    "--note", "--note-soft", "--note-line", "--note-ink",
    "--r-xs", "--r-sm", "--r-md", "--r-lg", "--r-add",
    "--font-word", "--font-body", "--font-arabic", "--font-ipa", "--font-mono",
)


def _css_block_body(text: str, open_brace: int) -> str:
    """Body of the {…} block starting at open_brace (brace-counted)."""
    depth = 0
    for i in range(open_brace, len(text)):
        if text[i] == "{":
            depth += 1
        elif text[i] == "}":
            depth -= 1
            if depth == 0:
                return text[open_brace + 1:i]
    return text[open_brace + 1:]


def _css_custom_properties(body: str) -> tuple[dict[str, str], list[str]]:
    """--name: value; declarations in a block, whitespace-normalised.
    Returns the values (last declaration wins) and any duplicated names."""
    values: dict[str, str] = {}
    duplicates: list[str] = []
    for name, value in re.findall(r"(--[a-z0-9-]+)\s*:\s*([^;]+);", body):
        if name in values:
            duplicates.append(name)
        values[name] = " ".join(value.split())
    return values, duplicates


def _first_css_block(text: str, pattern: str) -> str:
    match = re.search(pattern, text)
    return _css_block_body(text, match.end() - 1) if match else ""


def check_system_pages(errors: list[str]) -> None:
    """404.html + offline.html: the pages a learner meets when something is
    wrong must ship with the site, stay out of the index (noindex), carry one
    heading, and never depend on an external script — they answer exactly
    when the usual machinery may be the thing that failed. They are
    hand-synced (build.py only copies them into _site/), so their inline
    design tokens are checked against assets/css/tokens.css here."""
    tokens_light: dict[str, str] = {}
    tokens_night: dict[str, str] = {}
    tokens_path = ROOT / "app" / "css" / "tokens.css"
    if not tokens_path.exists():
        errors.append("app/css/tokens.css is missing — cannot check 404/offline token sync")
    else:
        tokens_css = re.sub(r"/\*.*?\*/", "", tokens_path.read_text(encoding="utf-8"), flags=re.S)
        tokens_light, _ = _css_custom_properties(_first_css_block(tokens_css, r":root\s*\{"))
        # Generic night blocks only (not the per-accent ones, which these
        # pages never take): the main night block plus the later block that
        # sets --brand-hover/--brand-soft for every night accent.
        for match in re.finditer(
            r':root\[data-theme="night"\](?:\s*,\s*:root\[data-theme="night"\]\[data-accent\])?\s*\{',
            tokens_css,
        ):
            block, _ = _css_custom_properties(_css_block_body(tokens_css, match.end() - 1))
            tokens_night.update(block)
        if not tokens_light or not tokens_night:
            errors.append("app/css/tokens.css: could not parse its light/night token blocks")
    for name in ("404.html", "offline.html"):
        page = ROOT / "app" / name
        if not page.exists():
            errors.append(f"{name} is missing — the site needs its error pages")
            continue
        text = page.read_text(encoding="utf-8")
        if 'content="noindex' not in text:
            errors.append(f"{name}: missing noindex robots meta")
        if text.count("<h1") != 1:
            errors.append(f"{name}: expected exactly one <h1>")
        if "<script src" in text:
            errors.append(f"{name}: must not load an external script")
        if 'href="/"' not in text:
            errors.append(f"{name}: no absolute link home (it is served at any depth)")
        if tokens_light:
            stripped = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
            inline_blocks = {
                "light": _first_css_block(stripped, r":root\s*\{"),
                "night": _first_css_block(
                    stripped, r"@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root\s*\{"),
            }
            for label, reference in (("light", tokens_light), ("night", tokens_night)):
                if not inline_blocks[label]:
                    errors.append(f"{name}: inline {label} :root token block not found")
                    continue
                inline, duplicates = _css_custom_properties(inline_blocks[label])
                for token in sorted(set(duplicates)):
                    errors.append(
                        f"{name}: token {token} is declared more than once in the inline {label} block "
                        "(dead declaration) — remove the overridden copy")
                for token in sorted(set(inline) & set(reference)):
                    if inline[token] != reference[token]:
                        errors.append(
                            f"{name}: token {token} drifted from tokens.css ({label}): "
                            f"inline {inline[token]!r} != tokens.css {reference[token]!r}")
                for token in SYSTEM_PAGE_TOKENS:
                    if (label == "light" or token in reference) and token not in inline:
                        errors.append(
                            f"{name}: missing inline token {token} ({label}) — copy it from tokens.css")


def check_fonts(errors: list[str]) -> None:
    """Every font fonts.css names must ship, and the Noto Serif files together
    must cover the IPA the word cards use (stress ˈˌ, length ː, θ ð ʃ ʒ ŋ ɪ ʊ ə æ).
    A missing file breaks the face silently; a missing glyph renders the IPA
    with a fallback box. fontTools is optional: without it the cmap half warns
    instead of failing."""
    fonts_css = ROOT / "app" / "css" / "fonts.css"
    if not fonts_css.exists():
        errors.append("app/css/fonts.css is missing — cannot check shipped fonts")
        return
    css = fonts_css.read_text(encoding="utf-8")
    urls = sorted(set(re.findall(r"url\(\s*['\"]?(\.\./fonts/[^'\")\s]+)['\"]?\s*\)", css)))
    for url in urls:
        if not (fonts_css.parent / url).resolve().exists():
            errors.append(f"app/css/fonts.css: missing font file {url}")
    try:
        from fontTools.ttLib import TTFont
    except ImportError:
        print("  WARN     fontTools unavailable — Noto Serif cmap check skipped")
        return
    required = {0x02C8, 0x02CC, 0x02D0, 0x03B8, 0x00F0, 0x0283, 0x0292, 0x014B, 0x026A, 0x028A, 0x0259, 0x00E6}
    serif_urls: set[str] = set()
    for block in re.findall(r"@font-face\s*\{(.*?)\}", css, re.S):
        family = re.search(r"font-family\s*:\s*['\"]?([^;'\"]+)['\"]?\s*;", block)
        name = family.group(1).strip().strip("'\"").lower() if family else ""
        for url in re.findall(r"url\(\s*['\"]?([^'\")\s]+)['\"]?\s*\)", block):
            if name == "noto serif" or "noto-serif" in url.lower():
                serif_urls.add(url)
    covered: set[int] = set()
    for url in sorted(serif_urls):
        path = (fonts_css.parent / url).resolve()
        if not path.exists():
            continue
        try:
            font = TTFont(str(path))
            try:
                covered |= set(font.getBestCmap() or {})
            finally:
                font.close()
        except Exception as exc:
            errors.append(f"app/css/fonts.css: could not read {url} ({exc})")
    missing = sorted(required - covered)
    if missing:
        listing = ", ".join(f"U+{cp:04X}" for cp in missing)
        errors.append(f"app/css/fonts.css: Noto Serif cmap missing {listing}")


def check_traps(errors: list[str]) -> None:
    """Every usage trap must catch its own mistake and leave good English alone."""
    node = shutil.which("node")
    if not node:
        return
    run = subprocess.run([node, str(ROOT / "tools" / "tests" / "test_traps.js")], capture_output=True, text=True)
    if run.returncode:
        fails = [line.strip() for line in run.stdout.splitlines() if "FAIL" in line]
        if fails:
            errors.extend(fails)
        else:
            # A crash has no FAIL line — report it instead of passing silently.
            detail = (run.stderr or run.stdout).strip().splitlines()
            errors.append("test_traps.js crashed: " + (detail[-1] if detail else f"exit {run.returncode}"))


def check_tapwords(errors: list[str]) -> None:
    """tapWords eligibility, selection tiers and the word pop (D-019)."""
    node = shutil.which("node")
    if not node:
        return
    run = subprocess.run([node, str(ROOT / "tools" / "tests" / "test_tapwords.js")], capture_output=True, text=True)
    if run.returncode:
        fails = [line.strip() for line in run.stdout.splitlines() if "FAIL" in line]
        if fails:
            errors.extend(fails)
        else:
            detail = (run.stderr or run.stdout).strip().splitlines()
            errors.append("test_tapwords.js crashed: " + (detail[-1] if detail else f"exit {run.returncode}"))


def check_arabic_gate(errors: list[str]) -> None:
    """The Arabic-display gate itself, driven both directions on fixtures."""
    run = subprocess.run([sys.executable, str(ROOT / "tools" / "tests" / "test_arabic_gate.py")], capture_output=True, text=True)
    if run.returncode:
        fails = [line.strip() for line in run.stdout.splitlines() if "FAIL" in line]
        if fails:
            errors.extend(fails)
        else:
            detail = (run.stderr or run.stdout).strip().splitlines()
            errors.append("test_arabic_gate.py crashed: " + (detail[-1] if detail else f"exit {run.returncode}"))


def check_pairs(errors: list[str]) -> None:
    """The AI comparison parser reads labelled answers and leaves odd input alone."""
    node = shutil.which("node")
    if not node:
        return
    run = subprocess.run([node, str(ROOT / "tools" / "tests" / "test_pairs.js")], capture_output=True, text=True)
    if run.returncode:
        fails = [line.strip() for line in run.stdout.splitlines() if "FAIL" in line]
        if fails:
            errors.extend(fails)
        else:
            detail = (run.stderr or run.stdout).strip().splitlines()
            errors.append("test_pairs.js crashed: " + (detail[-1] if detail else f"exit {run.returncode}"))


def check_votube(errors: list[str]) -> None:
    """Votube parsing (pasted links, channel RSS, channel pages) behaves as pinned."""
    node = shutil.which("node")
    if not node:
        return
    run = subprocess.run([node, str(ROOT / "tools" / "tests" / "test_votube.js")], capture_output=True, text=True)
    if run.returncode:
        fails = [line.strip() for line in run.stdout.splitlines() if "FAIL" in line]
        if fails:
            errors.extend(fails)
        else:
            # A crash has no FAIL line — report it instead of passing silently.
            detail = (run.stderr or run.stdout).strip().splitlines()
            errors.append("test_votube.js crashed: " + (detail[-1] if detail else f"exit {run.returncode}"))


def check_worker(errors: list[str]) -> None:
    """The votube Cloudflare Worker (workers/votube) routes and validates as pinned."""
    node = shutil.which("node")
    if not node:
        return
    run = subprocess.run([node, str(ROOT / "tools" / "tests" / "test_worker.js")], capture_output=True, text=True)
    if run.returncode:
        fails = [line.strip() for line in run.stdout.splitlines() if "FAIL" in line]
        if fails:
            errors.extend(fails)
        else:
            # A crash has no FAIL line — report it instead of passing silently.
            detail = (run.stderr or run.stdout).strip().splitlines()
            errors.append("test_worker.js crashed: " + (detail[-1] if detail else f"exit {run.returncode}"))


def check_ai_prompt(errors: list[str]) -> None:
    """The AI prompt is rebuilt at send time from the learner's level and dialect."""
    node = shutil.which("node")
    if not node:
        return
    try:
        run = subprocess.run([node, str(ROOT / "tools" / "tests" / "test_ai_prompt.js")], capture_output=True, text=True, timeout=40)
    except subprocess.TimeoutExpired:
        errors.append("test_ai_prompt.js: timed out")
        return
    if run.returncode:
        fails = [line.strip() for line in run.stdout.splitlines() if "FAIL" in line]
        if fails:
            errors.extend(fails)
        else:
            detail = (run.stderr or run.stdout).strip().splitlines()
            errors.append("test_ai_prompt.js crashed: " + (detail[-1] if detail else f"exit {run.returncode}"))


def check_icons(errors: list[str]) -> None:
    """Every icon("name") used in the app exists in core/icons.js (a missing one renders as an empty gap)."""
    src = (ROOT / "app" / "js" / "core" / "icons.js").read_text(encoding="utf-8")
    known = set(re.findall(r"^\s+\"?([a-z][a-z-]*)\"?:\s*'", src, re.M))
    for f in sorted((ROOT / "app" / "js").rglob("*.js")):
        for n, line in enumerate(f.read_text(encoding="utf-8").splitlines(), 1):
            for name in re.findall(r"icon\(\s*\"([a-z][a-z-]*)\"", line):
                if name not in known:
                    errors.append(f"{f.relative_to(ROOT)}:{n}: icon “{name}” doesn't exist in core/icons.js")


def check_starters(errors: list[str]) -> None:
    """The first five words are complete for every level: no half card reaches a learner."""
    node = shutil.which("node")
    path = ROOT / "app" / "data" / "starters.js"
    if not node or not path.exists():
        return
    script = (
        "const window={};" + path.read_text(encoding="utf-8") + r"""
;const S=window.VS_STARTERS||{}, levels=['A1','A2','B1','B2','C1','C2'], bad=[], seen={};
for(const lv of levels){
  const list=S[lv];
  if(!Array.isArray(list)||list.length!==5){bad.push(lv+': expected 5 cards, got '+(list?list.length:0));continue;}
  list.forEach((w,i)=>{
    const at=lv+'['+i+'] '+(w&&w.word?w.word:'?');
    for(const k of ['word','type','level','ipa','arabic','definition','example','memory'])
      if(!w||!w[k]||!String(w[k]).trim())bad.push(at+': missing '+k);
    if(!w)return;
    if(w.level!==lv)bad.push(at+': level is '+w.level+', not '+lv);
    if(!w.definition||String(w.definition).trim().split(/\s+/).filter(Boolean).length<4||!/[.!?]$/.test(String(w.definition).trim()))bad.push(at+': definition needs 4+ words ending in . ! or ?');
    if(!w.sense||!String(w.sense).trim()||String(w.sense).trim().split(/\s+/).filter(Boolean).length>4)bad.push(at+': sense needs 1-4 words');
    if(!/[\u0600-\u06FF]/.test(w.arabic||''))bad.push(at+': arabic is not Arabic');
    if((w.example||'').split(/\s+/).filter(Boolean).length>14)bad.push(at+': example over 14 words');
    if(!w.mistake||!String(w.mistake.wrong||'').trim()||!String(w.mistake.right||'').trim())
      bad.push(at+': mistake needs wrong and right');
    if(!Array.isArray(w.goes)||!w.goes.length)bad.push(at+': no collocations');
    const key=String(w.word||'').toLowerCase();
    if(seen[key])bad.push(at+': duplicate word (also '+seen[key]+')'); else seen[key]=lv;
  });
}
for(const lv of Object.keys(S))if(!levels.includes(lv))bad.push('unexpected level '+lv);
console.log(bad.join('\n'));
"""
    )
    run = subprocess.run([node, "-e", script], capture_output=True, text=True)
    if run.returncode:
        errors.append("starters.js does not load: " + run.stderr.strip()[:200])
    errors.extend("starters.js — " + line for line in run.stdout.splitlines() if line.strip())


def check_old_safari(errors: list[str]) -> None:
    """No regex lookbehind in the app's JS: Safari before 16.4 can't parse it and the whole file stops working."""
    for f in sorted((ROOT / "app" / "js").rglob("*.js")):
        for n, line in enumerate(f.read_text(encoding="utf-8").splitlines(), 1):
            if "(?<=" in line or "(?<!" in line:
                errors.append(f"{f.relative_to(ROOT)}:{n}: regex lookbehind breaks older iPhones")


def check_overrides(errors: list[str]) -> None:
    """Every hand-checked meaning (assets/data/overrides.js) is complete: no half entries reach a learner."""
    node = shutil.which("node")
    path = ROOT / "app" / "data" / "overrides.js"
    if not node or not path.exists():
        return
    script = (
        "const window={};" + path.read_text(encoding="utf-8") +
        ";const bad=[];for(const [w,o] of Object.entries(window.VS_OVERRIDES)){"
        "for(const m of (o.senses||[o])){for(const k of ['type','arabic','definition','example'])"
        "if(!m[k]||!String(m[k]).trim())bad.push(w+': missing '+k);"
        "if(!/[\\u0600-\\u06FF]/.test(m.arabic||''))bad.push(w+': arabic is not Arabic');"
        "if((m.example||'').split(/\\s+/).length>14)bad.push(w+': example over 14 words');"
        "for(const k of String(m.keys||'').split(/\\s+/).filter(Boolean)){if(k.length<2)bad.push(w+': key too short: '+k);"
        "if(/^(i|me|my|you|your|he|him|his|she|her|it|its|we|us|our|they|them|their|the|a|an|to|of|and)$/.test(k))bad.push(w+': key is a pronoun or a little word: '+k);}}}"
        "for(const [a,b] of Object.entries(window.VS_OVERRIDE_ALIASES||{}))if(!window.VS_OVERRIDES[b])bad.push('alias '+a+' points to a missing entry '+b);"
        "console.log(bad.join('\\n'));"
    )
    run = subprocess.run([node, "-e", script], capture_output=True, text=True)
    if run.returncode:
        errors.append("overrides.js does not load: " + run.stderr.strip()[:200])
    errors.extend("overrides.js — " + line for line in run.stdout.splitlines() if line.strip())


def check_storage(errors: list[str]) -> None:
    """One database, one home: no web storage anywhere in the shipped app
    except the one-time legacy bridge in core/db.js, and no IndexedDB
    outside core/db.js. A new touchpoint has to argue its way in here."""
    db_js = ROOT / "app" / "js" / "core" / "db.js"
    targets = sorted((ROOT / "app" / "js").rglob("*.js")) + [
        ROOT / "app" / "page.html",
        ROOT / "tools" / "seed_learner.js",
    ]
    for f in targets:
        if f == db_js or not f.exists():
            continue
        for n, line in enumerate(f.read_text(encoding="utf-8").splitlines(), 1):
            # The sanctioned reads outside db.js: the pre-paint hints in
            # <head> (page.html template), read-only mirror keys: theme
            # and accent. Writes stay in db.js.
            if ("volish-theme" in line or "volish-accent" in line) and "localStorage.getItem" in line:
                continue
            # The first-run draft (views/start.js): the two unfinished
            # choices ride in sessionStorage so restoring/duplicating
            # the tab mid-flow keeps them (a fresh tab does not),
            # without writing Settings early (which would strand the
            # learner in an empty library). Session-scoped, cleared on
            # finish, and both the literal key and sessionStorage must
            # be on the line.
            if f == ROOT / "app" / "js" / "views" / "start.js" and "volish-start-draft" in line and "sessionStorage" in line:
                continue
            for token in ("localStorage.", "localStorage[", "sessionStorage.", "sessionStorage[", "indexedDB"):
                if token in line:
                    errors.append(f"{f.relative_to(ROOT)}:{n}: '{token}' — persistence lives in core/db.js (VS.db / VS.store)")
    # db.js touches storage exactly four times: the legacy bridge
    # (readLegacy + purgeLegacy = 2) and the theme mirror (mirrorTheme
    # x2, the pre-paint hint the <head> script reads; its presence also
    # tells the splash that this browser has opened VOLISH before). If
    # that ever changes, change this count on purpose, in the same commit.
    if db_js.exists():
        bridge = db_js.read_text(encoding="utf-8").count("localStorage.")
        if bridge != 4:
            errors.append(f"app/js/core/db.js: has {bridge} localStorage touch(es), expected 4 (legacy bridge read+purge, theme mirror x2)")


def check_store(errors: list[str]) -> None:
    """Store logic (grading, totals, wallet, merge) behaves as pinned."""
    node = shutil.which("node")
    if not node:
        return
    run = subprocess.run([node, str(ROOT / "tools" / "tests" / "test_store.js")], capture_output=True, text=True)
    if run.returncode:
        fails = [line.strip() for line in run.stdout.splitlines() if "FAIL" in line or "CRASHED" in line]
        errors.extend(fails or ["test_store.js crashed: " + ((run.stderr or run.stdout).strip().splitlines() or ["?"])[-1]])


def check_db(errors: list[str]) -> None:
    """The IndexedDB record mapping round-trips and the flush diff is exact."""
    node = shutil.which("node")
    if not node:
        return
    run = subprocess.run([node, str(ROOT / "tools" / "tests" / "test_db.js")], capture_output=True, text=True)
    if run.returncode:
        fails = [line.strip() for line in run.stdout.splitlines() if "FAIL" in line]
        if fails:
            errors.extend(fails)
        else:
            detail = (run.stderr or run.stdout).strip().splitlines()
            errors.append("test_db.js crashed: " + (detail[-1] if detail else f"exit {run.returncode}"))


def check_sessions(errors: list[str]) -> None:
    """Session snapshots, route signatures, browse state and form drafts
    (core/sessions.js) behave as pinned; a missing test file is an error,
    not a silent pass."""
    test = ROOT / "tools" / "tests" / "test_sessions.js"
    if not test.exists():
        errors.append("tools/tests/test_sessions.js is missing")
        return
    node = shutil.which("node")
    if not node:
        return
    run = subprocess.run([node, str(test)], capture_output=True, text=True)
    if run.returncode:
        fails = [line.strip() for line in run.stdout.splitlines() if "FAIL" in line]
        if fails:
            errors.extend(fails)
        else:
            detail = (run.stderr or run.stdout).strip().splitlines()
            errors.append("test_sessions.js crashed: " + (detail[-1] if detail else f"exit {run.returncode}"))


def check_boot(errors: list[str]) -> None:
    """Boot hardening: a failed normalize blocks flushing, the whole-library
    guard refuses accidental deletes, Start over still clears, and a
    surviving legacy blob merges then purges (tools/tests/test_boot.js)."""
    node = shutil.which("node")
    if not node:
        return
    run = subprocess.run([node, str(ROOT / "tools" / "tests" / "test_boot.js")], capture_output=True, text=True)
    if run.returncode:
        fails = [line.strip() for line in run.stdout.splitlines() if "FAIL" in line or "CRASHED" in line]
        errors.extend(fails or ["test_boot.js crashed: " + ((run.stderr or run.stdout).strip().splitlines() or ["?"])[-1]])


def check_celebrate(errors: list[str]) -> None:
    """Celebration detection (wins and milestones) behaves as pinned."""
    test = ROOT / "tools" / "tests" / "test_celebrate.js"
    if not test.exists():
        errors.append("tools/tests/test_celebrate.js is missing")
        return
    node = shutil.which("node")
    if not node:
        return
    run = subprocess.run([node, str(test)], capture_output=True, text=True)
    if run.returncode:
        fails = [line.strip() for line in run.stdout.splitlines() if "FAIL" in line or "CRASHED" in line]
        errors.extend(fails or ["test_celebrate.js crashed: " + ((run.stderr or run.stdout).strip().splitlines() or ["?"])[-1]])


def check_paths(errors: list[str]) -> None:
    """Guided roadmaps (catalog, date math, daily generation) as pinned."""
    test = ROOT / "tools" / "tests" / "test_paths.js"
    if not test.exists():
        errors.append("tools/tests/test_paths.js is missing")
        return
    node = shutil.which("node")
    if not node:
        return
    run = subprocess.run([node, str(test)], capture_output=True, text=True)
    if run.returncode:
        fails = [line.strip() for line in run.stdout.splitlines() if "FAIL" in line or "CRASHED" in line]
        errors.extend(fails or ["test_paths.js crashed: " + ((run.stderr or run.stdout).strip().splitlines() or ["?"])[-1]])


def check_notify(errors: list[str]) -> None:
    """Toast/notify behaviour (queue, freeze, seam, durations) as pinned."""
    test = ROOT / "tools" / "tests" / "test_notify.js"
    if not test.exists():
        errors.append("tools/tests/test_notify.js is missing")
        return
    node = shutil.which("node")
    if not node:
        return
    run = subprocess.run([node, str(test)], capture_output=True, text=True)
    if run.returncode:
        fails = [line.strip() for line in run.stdout.splitlines() if "FAIL" in line or "CRASHED" in line]
        errors.extend(fails or ["test_notify.js crashed: " + ((run.stderr or run.stdout).strip().splitlines() or ["?"])[-1]])


def check_js_syntax(errors: list[str]) -> None:
    """Every shipped script parses. Node is required: a missing Node is an
    error here (once), not a silent skip of every Node-gated check below."""
    node = shutil.which("node")
    if not node:
        errors.append("Node.js is required to check JavaScript syntax and run the Node tests")
        return
    files = (sorted((ROOT / "app").glob("js/**/*.js")) + sorted((ROOT / "app").glob("data/*.js"))
             + sorted((ROOT / "app").glob("vendor/*.js")))
    if (OUT / "sw.js").exists():  # the generated service worker (its template carries {{PRECACHE}})
        files.append(OUT / "sw.js")
    for js in files:
        try:
            run = subprocess.run([node, "--check", str(js)], capture_output=True, text=True, timeout=30)
        except subprocess.TimeoutExpired:
            errors.append(f"{js.relative_to(ROOT)}: syntax check timed out")
            continue
        if run.returncode:
            detail = (run.stderr or run.stdout).strip().splitlines()
            errors.append(f"{js.relative_to(ROOT)}: syntax error — {detail[0] if detail else run.returncode}")


def check_custom_properties(errors: list[str]) -> None:
    """Every var(--x) used in CSS/JS is defined in CSS or set inline by JS.
    (The --card-paper rename shipped green without this: classes were
    checked, custom-property resolution was not.)"""
    defined: set[str] = set()
    for css in sorted((ROOT / "app" / "css").glob("**/*.css")) + sorted((ROOT / "website" / "css").glob("**/*.css")):
        defined |= set(re.findall(r"(--[a-z0-9-]+)\s*:", css.read_text(encoding="utf-8")))
    used: dict[str, str] = {}
    inline: set[str] = set()
    for f in sorted((ROOT / "app").glob("js/**/*.js")) + sorted((ROOT / "app").glob("data/*.js")):
        text = f.read_text(encoding="utf-8")
        inline |= set(re.findall(r"(--[a-z0-9-]+)\s*:", text))
        inline |= set(re.findall(r"setProperty\(\s*['\"](--[a-z0-9-]+)['\"]", text))
    for f in sorted((ROOT / "app" / "css").glob("**/*.css")) + sorted((ROOT / "website" / "css").glob("**/*.css")) + sorted((ROOT / "app").glob("js/**/*.js")) + sorted((ROOT / "app").glob("data/*.js")):
        for name in re.findall(r"var\(\s*(--[a-z0-9-]+)", f.read_text(encoding="utf-8")):
            used.setdefault(name, str(f.relative_to(ROOT)))
    for name in sorted(set(used) - defined - inline):
        errors.append(f"CSS variable {name} is used in {used[name]} but never defined")


# ── Arabic-display gate (Arabic shown in two sanctioned homes only:
# the Library word card's "In Arabic" field in views/shared.js, and the
# word/selection lookup popup in views/word-pop.js, D-019) ────────────
# R1: a word's `.arabic` field interpolated (${…}) or assigned via
#     textContent outside the two sanctioned helpers (arabicLine() in
#     views/shared.js; popArabicLine() in views/word-pop.js), scanned
#     over views/, core/, shell-*.js and
#     app.js. Data-transport lines are not flagged because they never
#     interpolate: the Backup CSV row in views/data.js (array join) and
#     the share payload lines in views/share.js (delete out.arabic /
#     walletAdd(… w.arabic)) carry the field as data, not display.
#     User-content conditional lang attributes (VS.raw('lang="ar"…'))
#     render the learner's own text and never interpolate `.arabic`, so
#     R1 leaves them alone. Known limit: aliasing or concatenation
#     (`const a = w.arabic`) evades a line-based scan — review catches it.
# R2: no Arabic-script literal (or \u06XX escape) in the learning
#     surfaces, except the allowlist below and comment text (// lines
#     and /* … */ spans are stripped before scanning).
# R3: no `cardFront` token anywhere under assets/js/ — Arabic-first
#     study cards are abolished.
# R4: banned docs claims in the app docs (never ../management).
# Allowlist entries are permanent-legitimate only, DESIGN_TOKEN_ALLOWLIST
# style: each entry is tied to its reason.
ARABIC_R1_ALLOWLIST = [
    # The single allowed rendering home, created by a later task: the
    # Library card's "In Arabic" field goes through arabicLine() in
    # views/shared.js. Exempt any line that calls/defines it there.
    {"file": "app/js/views/shared.js", "needle": "arabicLine: (w)"},
    # The lookup popup's Arabic primary line (views/word-pop.js, D-019):
    # shown when the learner opens the lookup (tap a word or choose
    # Translate in the selection toolbar), English definition secondary
    # below it — never ambient, never a persisted display preference.
    {"file": "app/js/views/word-pop.js", "needle": "popArabicLine: (sense)"},
    # The <input> for the arabic field itself in the AI-check rows
    # (views/import-ai.js): editing the field, not rendering a meaning.
    {"file": "app/js/views/import-ai.js", "needle": 'data-ai-k="arabic"'},
]
ARABIC_R2_ALLOWLIST = [
    # POS labels in the lookup popup (views/word-pop.js, D-019 beginner
    # aid): the single enumerated POP_POS_AR line only. The full-line
    # shape names every key in order, so any added/unlisted key or any
    # other Arabic literal in the file fails closed.
    {"file": "app/js/views/word-pop.js",
     "pattern": r'^const POP_POS_AR = \{ noun: "[^"]+", verb: "[^"]+", adjective: "[^"]+", adverb: "[^"]+", pronoun: "[^"]+", preposition: "[^"]+", conjunction: "[^"]+", interjection: "[^"]+", exclamation: "[^"]+", article: "[^"]+", determiner: "[^"]+", abbreviation: "[^"]+", idiom: "[^"]+", phrase: "[^"]+", "phrasal verb": "[^"]+" \};$'},
    # Arabic help lines in the lookup popup (views/word-pop.js, Stage-2):
    # the single enumerated frozen POP_HELP line only, same fail-closed
    # full-line shape. Home #2 now also carries short help lines when a
    # lookup cannot be completed (or no gloss exists) — nowhere else.
    {"file": "app/js/views/word-pop.js",
     "pattern": r'^const POP_HELP = Object\.freeze\(\{ autofillOff: "[^"]+", offline: "[^"]+", noWord: "[^"]+", noPhrase: "[^"]+", noGloss: "[^"]+", inBox: "[^"]+", tapOneWord: "[^"]+" \}\);$'},
    # Share-the-app invitation texts in views/shared.js (APP_SHARE_AR,
    # one per dialect, plus the email subject built from the same text):
    # the D-005 marketing surface, not the learning environment. Each
    # needle is a distinctive phrase from one legit line.
    {"file": "app/js/views/shared.js", "needle": "إذا كنت تتعلم الإنجليزية"},  # msa
    {"file": "app/js/views/shared.js", "needle": "لو بتتعلم إنجليزي"},  # eg
    {"file": "app/js/views/shared.js", "needle": "يحفظ الكلمات اللي تقابلك، ويرجّعها لك في الأيام"},  # gulf
    {"file": "app/js/views/shared.js", "needle": "إذا عم تتعلم إنجليزي"},  # lev
    {"file": "app/js/views/shared.js", "needle": "يحفظ الكلمات اللي تصادفك، ويرجّعها لك بالأيام"},  # iq
    {"file": "app/js/views/shared.js", "needle": "ليك في الأيام اللي بتنساها"},  # sd
    {"file": "app/js/views/shared.js", "needle": "إذا راك تتعلم إنجليزي"},  # mag
    {"file": "app/js/views/shared.js", "needle": 'channel === "email"'},  # email subject
    # Arabic keyboard map in views/shared.js (AR_KEYS): the Arabic letters
    # are source keys mapped to Latin keys, never displayed. Continuation
    # lines start with a quoted key; the first line carries the declaration
    # prefix, hence the optional `const AR_KEYS = { ` before the key.
    {"file": "app/js/views/shared.js",
     "pattern": r'^(?:const AR_KEYS = \{ )?"[\u0600-\u06FF]":'},
    # Schema alternateName for the brand on reading pages
    # (app/page.html): machine-readable site identity, not a
    # word meaning shown in the learning environment.
    {"file": "app/page.html", "needle": "ڤوليش"},
    # views/import-ai.js parses the learner's own typed text: splitting on
    # the Arabic comma and joining an Arabic receipt back with it. Parsing
    # and echoing the learner's text, not displaying a translation.
    {"file": "app/js/views/import-ai.js", "needle": r"[\n,،;]+"},
    {"file": "app/js/views/import-ai.js", "needle": '"، "'},
    # Arabic-detection utilities in views/shared.js: script-range regexes
    # and the keyboard digraph/fold they feed. They classify the
    # learner's typing; nothing here is rendered.
    {"file": "app/js/views/shared.js", "pattern": r"^const ARABIC = "},
    {"file": "app/js/views/shared.js", "pattern": r"replace\(/لا/g"},
    {"file": "app/js/views/shared.js", "pattern": r"^const JOIN = "},
    # \u06XX escape forms of the same detection ranges in shared.js.
    {"file": "app/js/views/shared.js", "pattern": r"\\u06[0-9A-Fa-f]{2}"},
]
_ARABIC_SCRIPT = re.compile("[\u0600-\u06FF]")
_ARABIC_ESCAPE = re.compile(r"\\u06[0-9A-Fa-f]{2}")
_ARABIC_FIELD = re.compile(r"\.arabic\b|\[\"arabic\"\]")
_ARABIC_DOCS_NEEDLES = (
    "Arabic only where it teaches",
    "Arabic appears where it teaches",
    "Arabic appears in meanings and traps",
    "Arabic meaning on every card",
    "Arabic-first explanations",
    "Arabic as fallback",
)


def _arabic_allowlisted(allowlist: list[dict], rel: str, line: str) -> bool:
    # Entries carry a literal "needle" or a "pattern" regex (matched
    # against the stripped line, so ^ anchors at the first code char).
    for a in allowlist:
        if a["file"] != rel:
            continue
        if "needle" in a and a["needle"] in line:
            return True
        if "pattern" in a and re.search(a["pattern"], line.lstrip()):
            return True
    return False


def check_arabic_display(errors: list[str]) -> None:
    """Arabic translation is displayed only in its two sanctioned homes (D-019)."""
    # R1 — `.arabic` interpolated into template/HTML output.
    r1_files = (
        sorted((ROOT / "app" / "js" / "views").glob("*.js"))
        + sorted((ROOT / "app" / "js" / "core").glob("*.js"))
        + sorted((ROOT / "app" / "js").glob("shell-*.js"))
        + [ROOT / "app" / "js" / "app.js"]
    )
    for f in r1_files:
        if not f.exists():
            continue
        rel = str(f.relative_to(ROOT))
        for n, line in enumerate(f.read_text(encoding="utf-8").splitlines(), 1):
            # FACE.arabic is a font-face token (word-image canvas), not the
            # word's arabic field. \b in _ARABIC_FIELD keeps arabicKeys /
            # arabicWord (different properties) out.
            scrubbed = re.sub(r"FACE\.arabic\b", "FACE.font", line)
            if not _ARABIC_FIELD.search(scrubbed):
                continue
            # textContent assignment is rendering too, template or not.
            if ".textContent" in scrubbed and "=" in scrubbed.split(".textContent", 1)[1]:
                if not _arabic_allowlisted(ARABIC_R1_ALLOWLIST, rel, line):
                    errors.append(
                        f"{rel}:{n}: arabic-display R1 — .arabic rendered via textContent "
                        "outside the sanctioned arabicLine/popArabicLine helpers")
                continue
            if "${" not in line:
                continue
            # Any ${…arabic…} interpolation counts, marker or not, so a
            # multi-line template cannot hide the interpolation on its
            # own line. Limit: an alias (`const a = w.arabic; ${a}`) or
            # string concatenation still evades this line-based gate —
            # review must catch what the regex cannot.
            if _arabic_allowlisted(ARABIC_R1_ALLOWLIST, rel, line):
                continue
            errors.append(
                f"{rel}:{n}: arabic-display R1 — .arabic rendered into template/HTML "
                "outside the sanctioned arabicLine/popArabicLine helpers")
    # R2 — Arabic-script literals.
    r2_files = (
        sorted((ROOT / "app" / "js" / "views").glob("*.js"))
        + [ROOT / "app" / "js" / "shell-settings.js",
           ROOT / "app" / "js" / "app.js",
           ROOT / "app" / "offline.html",
           ROOT / "app" / "404.html",
           ROOT / "app" / "page.html"]
    )
    for f in r2_files:
        if not f.exists():
            continue
        rel = str(f.relative_to(ROOT))
        in_block_comment = False
        for n, line in enumerate(f.read_text(encoding="utf-8").splitlines(), 1):
            # Comment text is not display text: skip // lines and strip
            # /* … */ spans (state carried across lines, so a block
            # comment's continuation lines are skipped too).
            work = line
            if in_block_comment:
                end = work.find("*/")
                if end == -1:
                    continue
                work, in_block_comment = work[end + 2:], False
                if not work.strip():
                    continue
            start = work.find("/*")
            # A /* inside a string/regex on this line is not a comment
            # opener: an odd quote count before it means we are mid-string.
            if start != -1 and (work[:start].count('"') % 2 or work[:start].count("'") % 2 or work[:start].count("`") % 2):
                start = -1
            if start != -1:
                close = work.find("*/", start)
                if close == -1:
                    in_block_comment, work = True, work[:start]
                else:
                    work = work[:start] + work[close + 2:]
            if work.lstrip().startswith("//"):
                continue
            if (_ARABIC_SCRIPT.search(work) or _ARABIC_ESCAPE.search(work)) and not _arabic_allowlisted(ARABIC_R2_ALLOWLIST, rel, work):
                errors.append(
                    f"{rel}:{n}: arabic-display R2 — Arabic-script literal "
                    "(allowed only in the Library card; the share-app texts are allowlisted)")
    # R3 — cardFront anywhere under assets/js/.
    for f in sorted((ROOT / "app" / "js").rglob("*.js")):
        rel = str(f.relative_to(ROOT))
        for n, line in enumerate(f.read_text(encoding="utf-8").splitlines(), 1):
            if "cardFront" in line:
                errors.append(
                    f"{rel}:{n}: arabic-display R3 — 'cardFront' (Arabic-first study cards are abolished)")
    # R4 — banned docs claims, app docs only.
    for rel in ("docs/PRODUCT.md", "docs/DESIGN.md", "website/features.md",
                "website/facts.md", "README.md", "CONTRIBUTING.md"):
        f = ROOT / rel
        if not f.exists():
            continue
        for n, line in enumerate(f.read_text(encoding="utf-8").splitlines(), 1):
            for needle in _ARABIC_DOCS_NEEDLES:
                if needle in line:
                    errors.append(
                        f"{rel}:{n}: arabic-display R4 — banned claim {needle!r}")


# ── Design-token gate (DESIGN.md system rules, made enforceable) ─────
# Warn-first ratchet (Phase 1b): the gate ran warn-only first (15 findings:
# 8 provider hexes, 7 raw z-indexes), the tree was fixed to green, and it
# lands enforcing here in the same commit.
DESIGN_TOKENS_WARN_ONLY = False

# Canonical breakpoint widths (tools/build.py STYLES scope only — see
# check_design_tokens). Height and container-query values are the
# documented exceptions in DESIGN.md ("Documented breakpoint exceptions").
_DESIGN_MEDIA_WIDTHS = {374, 599, 600, 1023, 1024, 1199, 1200}
_DESIGN_MEDIA_HEIGHTS = {540, 820, 821}
_DESIGN_CONTAINER_WIDTHS = {420, 680, 680.01}
_DESIGN_LAZY_EXCLUDED = {
    "app/css/views/print.css", "app/css/views/word-image.css",
    "app/css/views/share.css", "app/css/views/pairs.css",
}
# Explicit allowlist — each entry is tied to its DESIGN.md exception.
DESIGN_TOKEN_ALLOWLIST = [
    # Confetti sits above the dialog layer: the documented inherited wart
    # ("Two inherited exceptions … fix them together" — DESIGN.md,
    # Celebrations). Phase 3 removes it with the --good strip fix.
    {"file": "app/css/motion.css", "kind": "z-index",
     "value": "calc(var(--z-dialog) + 10)"},
]


def _design_allowlisted(rel: str, kind: str, value: str) -> bool:
    return any(a["file"] == rel and a["kind"] == kind and a["value"] == value
               for a in DESIGN_TOKEN_ALLOWLIST)


def _strip_css_comments(text: str) -> str:
    """Blank /* … */ comments but keep newlines/offsets for line numbers."""
    def blank(m: re.Match) -> str:
        return "".join("\n" if c == "\n" else " " for c in m.group(0))
    return re.sub(r"/\*.*?\*/", blank, text, flags=re.S)


def _blank_print_blocks(text: str) -> str:
    """Blank @media print {…} blocks (offsets kept): print hexes and radii
    are the paper's, not the screen system's (DESIGN.md scope rule)."""
    out = list(text)
    for m in re.finditer(r"@media\s+print\b[^{]*\{", text):
        open_brace = m.end() - 1
        body = _css_block_body(text, open_brace)
        end = open_brace + 1 + len(body) + 1  # opening brace + body + closing brace
        for i in range(m.start(), min(end, len(out))):
            if out[i] != "\n":
                out[i] = " "
    return "".join(out)


def _design_styles_scope() -> list[str]:
    """build.py STYLES (parsed, not executed) minus tokens.css and the
    lazy view stylesheets — the core files the gate polices."""
    import ast
    src = (ROOT / "tools" / "build.py").read_text(encoding="utf-8")
    tree = ast.parse(src)
    styles: list[str] = []
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(
                isinstance(t, ast.Name) and t.id == "STYLES" for t in node.targets):
            styles = [e.value for e in node.value.elts
                      if isinstance(e, ast.Constant) and isinstance(e.value, str)]
            break
    return [s for s in styles if s.rsplit("/", 1)[-1] != "tokens.css"
            and s not in _DESIGN_LAZY_EXCLUDED]


def check_design_tokens(errors: list[str]) -> None:
    """The DESIGN.md contract, enforced on the core stylesheets:

    breakpoints come from the canonical set (query text only — declaration
    bodies never match, so e.g. a 44px width inside a coarse-pointer block
    is not a breakpoint); radius has no px literals beyond 0/50%/inherit/
    calc(var(--r-…)); z-index is var(--z-…) or calc(var(--z-…)+≤2); no hex
    outside tokens.css except #000 inside mask-image declarations (the
    scroll-fade masks) and the allowlist above; no negative letter-spacing.
    Provider brand colours are tokens now (--provider-* in tokens.css).
    """
    def fail(rel: str, text: str, pos: int, kind: str, detail: str) -> None:
        line = text.count("\n", 0, pos) + 1
        errors.append(f"{rel}:{line}: design-token {kind} — {detail}")

    for rel in _design_styles_scope():
        path = ROOT / rel
        if not path.exists():
            errors.append(f"{rel}: in build.py STYLES but missing — design-token gate cannot run")
            continue
        raw = _blank_print_blocks(_strip_css_comments(path.read_text(encoding="utf-8")))
        text = raw
        # Breakpoints: query text before "{" only.
        for m in re.finditer(r"@(media|container)\b([^{]*)\{", text):
            kind, query = m.group(1), m.group(2)
            for dim in re.finditer(r"(min|max)-(width|height)\s*:\s*(\d+(?:\.\d+)?)px", query):
                edge, axis, width = dim.group(1), dim.group(2), float(dim.group(3))
                if kind == "container":
                    allowed, what = _DESIGN_CONTAINER_WIDTHS, "container-query width"
                elif axis == "height":
                    allowed, what = _DESIGN_MEDIA_HEIGHTS, "height query"
                else:
                    allowed, what = _DESIGN_MEDIA_WIDTHS, "breakpoint width"
                if width not in allowed:
                    fail(rel, text, m.start(), "breakpoint",
                         f"{what} {edge}-{axis}: {width}px is not canonical "
                         f"(allowed {sorted(allowed)}; DESIGN.md breakpoints)")
        # Radius: no px literals outside the token forms. calc() contents
        # are validated, not stripped blindly: a radius calc must reference
        # var(--r-*) and may carry no bare px length except the permitted
        # ±1px adjustment.
        for m in re.finditer(r"border-radius\s*:\s*([^;{}]+);", text):
            value = m.group(1).strip()
            if _design_allowlisted(rel, "radius", value):
                continue
            bad_calc = None
            for cm in re.finditer(r"calc\((?:[^()]|\([^()]*\))*\)", value):
                expr = " ".join(cm.group(0).split())
                if not re.fullmatch(
                        r"calc\(var\(--r-[a-z0-9-]+\)(?:\s*[+-]\s*1px)?\)", expr):
                    bad_calc = expr
                    break
            if bad_calc is not None:
                fail(rel, text, m.start(), "radius",
                     f"border-radius calc {bad_calc!r} in {value!r} — calc must reference "
                     f"var(--r-*) with no bare px beyond ±1px")
                continue
            rest = re.sub(r"calc\((?:[^()]|\([^()]*\))*\)", " ", value)
            rest = re.sub(r"var\(--[a-z0-9-]+\)", " ", rest)
            for token in rest.split():
                if token not in ("0", "50%", "inherit"):
                    fail(rel, text, m.start(), "radius",
                         f"border-radius literal {token!r} in {value!r} — use var(--r-*)")
                    break
        # z-index: tokens only (plus the documented confetti allowlist).
        for m in re.finditer(r"z-index\s*:\s*([^;{}]+);", text):
            value = " ".join(m.group(1).split())
            if _design_allowlisted(rel, "z-index", value):
                continue
            if re.fullmatch(r"var\(--z-[a-z0-9-]+\)", value):
                continue
            cm = re.fullmatch(r"calc\(var\(--z-[a-z0-9-]+\)\s*\+\s*(\d+)\)", value)
            if cm and int(cm.group(1)) <= 2:
                continue
            fail(rel, text, m.start(), "z-index",
                 f"z-index {value!r} — use var(--z-*) or calc(var(--z-*)+≤2)")
        # Hex: none in core scope except exactly #000 inside
        # mask-image/-webkit-mask-image declarations (the scroll fades).
        mask_spans = [(m.start(), m.end()) for m in
                      re.finditer(r"(?:-webkit-)?mask-image\s*:[^;{}]+;", text)]
        for m in re.finditer(r"(?<![\w-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![\w-])", text):
            if m.group(0) == "#000" and any(start <= m.start() < end for start, end in mask_spans):
                continue
            if _design_allowlisted(rel, "hex", m.group(0)):
                continue
            fail(rel, text, m.start(), "hex",
                 f"hex {m.group(0)} — colours live in tokens.css (provider brands: --provider-*)")
        # Letter-spacing: never negative (DESIGN.md Type).
        for m in re.finditer(r"letter-spacing\s*:\s*-\s*[\d.]", text):
            fail(rel, text, m.start(), "letter-spacing",
                 "negative letter-spacing — DESIGN.md forbids it on learner-facing text")


def main(argv: list[str]) -> int:
    errors: list[str] = []
    check_js_syntax(errors)
    check_pages(errors)
    check_system_pages(errors)
    check_fonts(errors)
    check_storage(errors)
    check_db(errors)
    check_sessions(errors)
    check_store(errors)
    check_boot(errors)
    check_celebrate(errors)
    check_paths(errors)
    check_notify(errors)
    check_styles(errors)
    check_custom_properties(errors)
    check_traps(errors)
    check_tapwords(errors)
    check_arabic_gate(errors)
    check_pairs(errors)
    check_votube(errors)
    check_worker(errors)
    check_ai_prompt(errors)
    check_overrides(errors)
    check_starters(errors)
    check_old_safari(errors)
    check_icons(errors)
    check_arabic_display(errors)
    design_findings: list[str] = []
    check_design_tokens(design_findings)
    if DESIGN_TOKENS_WARN_ONLY:
        for e in design_findings:
            print(f"  WARN     design-tokens: {e}")
        print(f"design-tokens WARN-ONLY: {len(design_findings)} finding(s)")
    else:
        errors.extend(design_findings)
    for e in errors:
        print(f"  ERROR    {e}")
    print(f"check {'FAILED' if errors else 'OK'}: {len(errors)} error(s)")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
