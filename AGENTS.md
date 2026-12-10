# AGENTS.md — app

Render English everywhere in the app; the Arabic meaning of a word is
shown only in the Library word card's 'In Arabic' field (docs/PRODUCT.md
Principle 4; management decision D-018). `python3 tools/build.py` (which
runs tools/check.py) enforces this — a new Arabic display fails the build
on purpose.

- Build/check: `python3 tools/build.py`; `python3 tools/check.py`.
- Edit sources under assets/, never generated files.
- Ground rules: [CONTRIBUTING.md](CONTRIBUTING.md); product principles:
  [docs/PRODUCT.md](docs/PRODUCT.md).
