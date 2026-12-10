#!/usr/bin/env python3
"""Check the generated app before it ships.

    python3 tools/check.py

ERRORS: a file the page or the offline list needs is missing, a class in the
markup has no CSS rule, a screen re-implements a helper that lives in
core/, or a usage trap's pattern misses its own mistake (tools/test_traps.js,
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


def check_pages(errors: list[str]) -> None:
    if not (ROOT / "index.html").exists():
        errors.append("index.html is missing — run python3 tools/build.py")
    sw = ROOT / "sw.js"
    if not sw.exists():
        errors.append("sw.js is missing — run python3 tools/build.py")
    else:
        # One missing file in the precache list breaks offline install of the app.
        listed = re.search(r"const PRECACHE = (\[.*?\]);", sw.read_text(encoding="utf-8"), re.S)
        for f in json.loads(listed.group(1)) if listed else []:
            if not (ROOT / f.split("?")[0]).exists():
                errors.append(f"sw.js precaches a missing file: {f}")
    manifest = ROOT / "manifest.webmanifest"
    for icon in json.loads(manifest.read_text(encoding="utf-8")).get("icons", []) if manifest.exists() else []:
        if not (ROOT / icon["src"]).exists():
            errors.append(f"manifest.webmanifest: missing icon {icon['src']}")
    for page in [ROOT / "index.html"]:
        if not page.exists():
            continue
        for ref in re.findall(r'(?:src|href)="((?:\.\./)?(?:assets|data)/[^"?]+)', page.read_text(encoding="utf-8")):
            if not (page.parent / ref).resolve().exists():
                errors.append(f"{page.relative_to(ROOT)}: missing file {ref}")
    # One helper, one home: these must not be redefined outside core/.
    # (Web storage is banned repo-wide by check_storage; core/db.js is its only home.)
    for js in (ROOT / "assets" / "js" / "views").glob("*.js"):
        text = js.read_text(encoding="utf-8")
        for helper in ("function escape", "replace(/[&<>", "Math.random() - .5"):
            if helper in text:
                errors.append(f"{js.relative_to(ROOT)}: uses '{helper}' — use the shared helper in core/ instead")


# Classes used only as hooks for JavaScript or as plain wrappers — no style needed.
UNSTYLED_OK = {"forecast", "target", "print-preview", "spell-meta", "import-mine", "c-word", "p-backs", "p-empty"}


def check_styles(errors: list[str]) -> None:
    """Every class the markup uses must have a CSS rule — catches styles lost in edits."""
    css = " ".join(p.read_text(encoding="utf-8") for p in (ROOT / "assets" / "css").rglob("*.css"))
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    defined = set(re.findall(r"\.(-?[A-Za-z_][\w-]*)", css))
    sources = list((ROOT / "assets" / "js").rglob("*.js")) + [ROOT / "tools" / "templates" / "page.html"]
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
    tokens_path = ROOT / "assets" / "css" / "tokens.css"
    if not tokens_path.exists():
        errors.append("assets/css/tokens.css is missing — cannot check 404/offline token sync")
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
            errors.append("assets/css/tokens.css: could not parse its light/night token blocks")
    for name in ("404.html", "offline.html"):
        page = ROOT / name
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
    fonts_css = ROOT / "assets" / "css" / "fonts.css"
    if not fonts_css.exists():
        errors.append("assets/css/fonts.css is missing — cannot check shipped fonts")
        return
    css = fonts_css.read_text(encoding="utf-8")
    urls = sorted(set(re.findall(r"url\(\s*['\"]?(\.\./fonts/[^'\")\s]+)['\"]?\s*\)", css)))
    for url in urls:
        if not (fonts_css.parent / url).resolve().exists():
            errors.append(f"assets/css/fonts.css: missing font file {url}")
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
            errors.append(f"assets/css/fonts.css: could not read {url} ({exc})")
    missing = sorted(required - covered)
    if missing:
        listing = ", ".join(f"U+{cp:04X}" for cp in missing)
        errors.append(f"assets/css/fonts.css: Noto Serif cmap missing {listing}")


def check_traps(errors: list[str]) -> None:
    """Every usage trap must catch its own mistake and leave good English alone."""
    node = shutil.which("node")
    if not node:
        return
    run = subprocess.run([node, str(ROOT / "tools" / "test_traps.js")], capture_output=True, text=True)
    if run.returncode:
        fails = [line.strip() for line in run.stdout.splitlines() if "FAIL" in line]
        if fails:
            errors.extend(fails)
        else:
            # A crash has no FAIL line — report it instead of passing silently.
            detail = (run.stderr or run.stdout).strip().splitlines()
            errors.append("test_traps.js crashed: " + (detail[-1] if detail else f"exit {run.returncode}"))


def check_pairs(errors: list[str]) -> None:
    """The AI comparison parser reads labelled answers and leaves odd input alone."""
    node = shutil.which("node")
    if not node:
        return
    run = subprocess.run([node, str(ROOT / "tools" / "test_pairs.js")], capture_output=True, text=True)
    if run.returncode:
        fails = [line.strip() for line in run.stdout.splitlines() if "FAIL" in line]
        if fails:
            errors.extend(fails)
        else:
            detail = (run.stderr or run.stdout).strip().splitlines()
            errors.append("test_pairs.js crashed: " + (detail[-1] if detail else f"exit {run.returncode}"))


def check_ai_prompt(errors: list[str]) -> None:
    """The AI prompt is rebuilt at send time from the learner's level and dialect."""
    node = shutil.which("node")
    if not node:
        return
    try:
        run = subprocess.run([node, str(ROOT / "tools" / "test_ai_prompt.js")], capture_output=True, text=True, timeout=40)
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
    src = (ROOT / "assets" / "js" / "core" / "icons.js").read_text(encoding="utf-8")
    known = set(re.findall(r"^\s+\"?([a-z][a-z-]*)\"?:\s*'", src, re.M))
    for f in sorted((ROOT / "assets" / "js").rglob("*.js")):
        for n, line in enumerate(f.read_text(encoding="utf-8").splitlines(), 1):
            for name in re.findall(r"icon\(\s*\"([a-z][a-z-]*)\"", line):
                if name not in known:
                    errors.append(f"{f.relative_to(ROOT)}:{n}: icon “{name}” doesn't exist in core/icons.js")


def check_starters(errors: list[str]) -> None:
    """The first five words are complete for every level: no half card reaches a learner."""
    node = shutil.which("node")
    path = ROOT / "assets" / "data" / "starters.js"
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
    for f in sorted((ROOT / "assets" / "js").rglob("*.js")):
        for n, line in enumerate(f.read_text(encoding="utf-8").splitlines(), 1):
            if "(?<=" in line or "(?<!" in line:
                errors.append(f"{f.relative_to(ROOT)}:{n}: regex lookbehind breaks older iPhones")


def check_overrides(errors: list[str]) -> None:
    """Every hand-checked meaning (assets/data/overrides.js) is complete: no half entries reach a learner."""
    node = shutil.which("node")
    path = ROOT / "assets" / "data" / "overrides.js"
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
    db_js = ROOT / "assets" / "js" / "core" / "db.js"
    targets = sorted((ROOT / "assets" / "js").rglob("*.js")) + [
        ROOT / "tools" / "templates" / "page.html",
        ROOT / "tools" / "seed_learner.js",
    ]
    for f in targets:
        if f == db_js or not f.exists():
            continue
        for n, line in enumerate(f.read_text(encoding="utf-8").splitlines(), 1):
            # The sanctioned reads outside db.js: the pre-paint hints in
            # <head> and the splash motto script (page.html template),
            # read-only mirror keys: theme and motto. Writes stay in db.js.
            if ("volish-theme" in line or "volish-motto" in line) and "localStorage.getItem" in line:
                continue
            # The first-run draft (views/start.js): the two unfinished
            # choices ride in sessionStorage so restoring/duplicating
            # the tab mid-flow keeps them (a fresh tab does not),
            # without writing Settings early (which would strand the
            # learner in an empty library). Session-scoped, cleared on
            # finish, and both the literal key and sessionStorage must
            # be on the line.
            if f == ROOT / "assets" / "js" / "views" / "start.js" and "volish-start-draft" in line and "sessionStorage" in line:
                continue
            for token in ("localStorage.", "localStorage[", "sessionStorage.", "sessionStorage[", "indexedDB"):
                if token in line:
                    errors.append(f"{f.relative_to(ROOT)}:{n}: '{token}' — persistence lives in core/db.js (VS.db / VS.store)")
    # db.js touches storage exactly five times: the legacy bridge
    # (readLegacy + purgeLegacy = 2), the theme mirror (mirrorTheme x2,
    # the pre-paint hint the <head> script reads) and the motto mirror
    # (mirrorMotto x1, the index the splash script reads on the next
    # open). If that ever changes, change this count on purpose, in the
    # same commit.
    if db_js.exists():
        bridge = db_js.read_text(encoding="utf-8").count("localStorage.")
        if bridge != 5:
            errors.append(f"assets/js/core/db.js: has {bridge} localStorage touch(es), expected 5 (legacy bridge read+purge, theme mirror x2, motto mirror x1)")


def check_store(errors: list[str]) -> None:
    """Store logic (grading, totals, wallet, merge) behaves as pinned."""
    node = shutil.which("node")
    if not node:
        return
    run = subprocess.run([node, str(ROOT / "tools" / "test_store.js")], capture_output=True, text=True)
    if run.returncode:
        fails = [line.strip() for line in run.stdout.splitlines() if "FAIL" in line or "CRASHED" in line]
        errors.extend(fails or ["test_store.js crashed: " + ((run.stderr or run.stdout).strip().splitlines() or ["?"])[-1]])


def check_db(errors: list[str]) -> None:
    """The IndexedDB record mapping round-trips and the flush diff is exact."""
    node = shutil.which("node")
    if not node:
        return
    run = subprocess.run([node, str(ROOT / "tools" / "test_db.js")], capture_output=True, text=True)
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
    test = ROOT / "tools" / "test_sessions.js"
    if not test.exists():
        errors.append("tools/test_sessions.js is missing")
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
    surviving legacy blob merges then purges (tools/test_boot.js)."""
    node = shutil.which("node")
    if not node:
        return
    run = subprocess.run([node, str(ROOT / "tools" / "test_boot.js")], capture_output=True, text=True)
    if run.returncode:
        fails = [line.strip() for line in run.stdout.splitlines() if "FAIL" in line or "CRASHED" in line]
        errors.extend(fails or ["test_boot.js crashed: " + ((run.stderr or run.stdout).strip().splitlines() or ["?"])[-1]])


def check_celebrate(errors: list[str]) -> None:
    """Celebration detection (wins and milestones) behaves as pinned."""
    test = ROOT / "tools" / "test_celebrate.js"
    if not test.exists():
        errors.append("tools/test_celebrate.js is missing")
        return
    node = shutil.which("node")
    if not node:
        return
    run = subprocess.run([node, str(test)], capture_output=True, text=True)
    if run.returncode:
        fails = [line.strip() for line in run.stdout.splitlines() if "FAIL" in line or "CRASHED" in line]
        errors.extend(fails or ["test_celebrate.js crashed: " + ((run.stderr or run.stdout).strip().splitlines() or ["?"])[-1]])


def check_notify(errors: list[str]) -> None:
    """Toast/notify behaviour (queue, freeze, seam, durations) as pinned."""
    test = ROOT / "tools" / "test_notify.js"
    if not test.exists():
        errors.append("tools/test_notify.js is missing")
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
    files = (sorted((ROOT / "assets").glob("js/**/*.js")) + sorted((ROOT / "assets").glob("data/*.js"))
             + sorted((ROOT / "assets").glob("vendor/*.js")))
    if (ROOT / "sw.js").exists():  # the generated service worker (its template carries {{PRECACHE}})
        files.append(ROOT / "sw.js")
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
    for css in sorted((ROOT / "assets" / "css").glob("**/*.css")):
        defined |= set(re.findall(r"(--[a-z0-9-]+)\s*:", css.read_text(encoding="utf-8")))
    used: dict[str, str] = {}
    inline: set[str] = set()
    for f in sorted((ROOT / "assets").glob("js/**/*.js")) + sorted((ROOT / "assets").glob("data/*.js")):
        text = f.read_text(encoding="utf-8")
        inline |= set(re.findall(r"(--[a-z0-9-]+)\s*:", text))
        inline |= set(re.findall(r"setProperty\(\s*['\"](--[a-z0-9-]+)['\"]", text))
    for f in sorted((ROOT / "assets" / "css").glob("**/*.css")) + sorted((ROOT / "assets").glob("js/**/*.js")) + sorted((ROOT / "assets").glob("data/*.js")):
        for name in re.findall(r"var\(\s*(--[a-z0-9-]+)", f.read_text(encoding="utf-8")):
            used.setdefault(name, str(f.relative_to(ROOT)))
    for name in sorted(set(used) - defined - inline):
        errors.append(f"CSS variable {name} is used in {used[name]} but never defined")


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
    check_notify(errors)
    check_styles(errors)
    check_custom_properties(errors)
    check_traps(errors)
    check_pairs(errors)
    check_ai_prompt(errors)
    check_overrides(errors)
    check_starters(errors)
    check_old_safari(errors)
    check_icons(errors)
    for e in errors:
        print(f"  ERROR    {e}")
    print(f"check {'FAILED' if errors else 'OK'}: {len(errors)} error(s)")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
