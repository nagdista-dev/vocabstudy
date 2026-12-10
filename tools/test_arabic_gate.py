#!/usr/bin/env python3
"""tools/test_arabic_gate.py — the Arabic-display gate, both directions.

Drives check.check_arabic_display with ROOT monkeypatched to a temp
fixture (mock content only; tools/ is not shipped or scanned):
  (a) the allowlisted popArabicLine helper line passes R1,
  (b) the same .arabic interpolation elsewhere fails R1,
  (c) an Arabic-script literal in code fails R2,
  (d) Arabic-script text in a // comment passes R2.

    python3 tools/test_arabic_gate.py   (tools/check.py runs it too)
"""
import importlib.util
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("volish_check", ROOT / "tools" / "check.py")
check = importlib.util.module_from_spec(spec)
spec.loader.exec_module(check)

fails = []


def run_fixture(files):
    with tempfile.TemporaryDirectory() as td:
        base = Path(td)
        (base / "assets" / "js" / "views").mkdir(parents=True)
        (base / "assets" / "js" / "core").mkdir(parents=True)
        for rel, text in files.items():
            p = base / rel
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(text, encoding="utf-8")
        errors = []
        old = check.ROOT
        check.ROOT = base
        try:
            check.check_arabic_display(errors)
        finally:
            check.ROOT = old
        return errors


def expect(name, cond, detail=""):
    print(("  PASS  " if cond else "  FAIL  ") + name + (("  -- " + detail) if detail else ""))
    if not cond:
        fails.append(name)


AR_WORD = "\u0633\u0644\u0627\u0645"  # mock Arabic-script fixture word (not shipped)

# (a) allowlisted helper passes; (b) same shape elsewhere fails.
errors = run_fixture({
    "assets/js/views/word-pop.js":
        "const helpers = {\n"
        '  popArabicLine: (sense) => html`<p lang="ar" dir="rtl">${sense.arabic}</p>`,\n'
        "};\n",
    "assets/js/views/other.js":
        'const bad = html`<p>${w.arabic}</p>`;\n',
})
r1 = [e for e in errors if "R1" in e]
expect("(a) allowlisted popArabicLine helper passes R1",
       not any("word-pop.js" in e for e in r1), "; ".join(r1))
expect("(b) .arabic interpolation elsewhere fails R1",
       any("other.js" in e for e in r1), "; ".join(r1))

# (a2) The Library card's existing arabicLine helper passes R1 — the other
# of the two sanctioned homes (D-019 exactly-two-places rule).
errors = run_fixture({
    "assets/js/views/shared.js":
        '    arabicLine: (w) => (w && w.arabic ? html`<p lang="ar" dir="rtl">${w.arabic}</p>` : ""),\n',
})
r1 = [e for e in errors if "R1" in e]
expect("(a2) Library arabicLine passes R1", not r1, "; ".join(r1))

# (e) the enumerated POP_POS_AR line passes R2; (f) an unlisted key on
# that same line shape fails closed.
POS_KEYS = ["noun", "verb", "adjective", "adverb", "pronoun", "preposition",
            "conjunction", "interjection", "exclamation", "article",
            "determiner", "abbreviation", "idiom", "phrase", "phrasal verb"]
def pos_line(extra=""):
    items = ", ".join((f'"{k}"' if " " in k else k) + f': "{AR_WORD}"' for k in POS_KEYS)
    return f"const POP_POS_AR = {{ {items}{extra} }};\n"
errors = run_fixture({"assets/js/views/word-pop.js": pos_line()})
r2 = [e for e in errors if "R2" in e]
expect("(e) enumerated POP_POS_AR line passes R2", not r2, "; ".join(r2))
errors = run_fixture({"assets/js/views/word-pop.js": pos_line(f', foo: "{AR_WORD}"')})
r2 = [e for e in errors if "R2" in e]
expect("(f) POP_POS_AR with unlisted key fails R2 closed", any("word-pop.js:1" in e for e in r2), "; ".join(r2))

# (c) Arabic literal in code fails R2; (d) in a // comment passes.
errors = run_fixture({
    "assets/js/views/literal.js":
        f'const word = "{AR_WORD}";\n'
        f"// {AR_WORD} in a comment only\n",
})
r2 = [e for e in errors if "R2" in e]
expect("(c) Arabic-script literal in code fails R2",
       any("literal.js:1" in e for e in r2), "; ".join(r2))
expect("(d) Arabic-script text in a // comment passes R2",
       not any("literal.js:2" in e for e in r2), "; ".join(r2))

# (g) enumerated POP_HELP line passes R2; (h) unlisted help key fails closed;
# (i) Arabic literal on a non-map word-pop line / in shared.js fails R2;
# (j) popHelpLine shape passes R1, stray ${w.arabic} in word-pop fails R1.
HELP_KEYS = ["autofillOff", "offline", "noWord", "noPhrase", "noGloss", "inBox", "tapOneWord"]
def help_line(extra=""):
    items = ", ".join(f'{k}: "{AR_WORD}"' for k in HELP_KEYS)
    return f"const POP_HELP = Object.freeze({{ {items}{extra} }});\n"
errors = run_fixture({"assets/js/views/word-pop.js": help_line()})
r2 = [e for e in errors if "R2" in e]
expect("(g) enumerated POP_HELP line passes R2", not r2, "; ".join(r2))
errors = run_fixture({"assets/js/views/word-pop.js": help_line(f', extraKey: "{AR_WORD}"')})
r2 = [e for e in errors if "R2" in e]
expect("(h) POP_HELP with unlisted key fails R2 closed", any("word-pop.js:1" in e for e in r2), "; ".join(r2))
errors = run_fixture({
    "assets/js/views/word-pop.js": f'const z = "{AR_WORD}";\n',
    "assets/js/views/shared.js": f'const z = "{AR_WORD}";\n',
})
r2 = [e for e in errors if "R2" in e]
expect("(i) Arabic literal on non-map lines fails R2 (word-pop + shared)",
       any("word-pop.js:1" in e for e in r2) and any("shared.js:1" in e for e in r2), "; ".join(r2))
errors = run_fixture({
    "assets/js/views/word-pop.js":
        'popHelpLine: (key) => html`<p class="word-pop-help" lang="ar" dir="rtl">${POP_HELP[key] || ""}</p>`,\n'
        'const bad = html`<p>${w.arabic}</p>`;\n',
})
r1 = [e for e in errors if "R1" in e]
expect("(j) popHelpLine passes R1, stray .arabic in word-pop fails R1",
       any("word-pop.js:2" in e for e in r1) and not any("word-pop.js:1" in e for e in r1), "; ".join(r1))

print(f"arabic-gate FAILED: {len(fails)} check(s)" if fails else "arabic-gate OK")
sys.exit(1 if fails else 0)
