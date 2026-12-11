# AGENTS.md — app

Render English everywhere in the app; the Arabic meaning of a word is
displayed in exactly two places: the Library word card's 'In Arabic'
field, and the word/selection lookup popup when the learner opens it
(Arabic primary there, English definition secondary below)
(docs/PRODUCT.md Principle 4; management decisions D-018, D-019).
`python3 tools/build.py` (which
runs tools/check.py) enforces this — a new Arabic display fails the build
on purpose.

- Build/check: `python3 tools/build.py`; `python3 tools/check.py`.
- Edit sources under app/ and website/, never generated files (_site/).
- Ground rules: [CONTRIBUTING.md](CONTRIBUTING.md); product principles:
  [docs/PRODUCT.md](docs/PRODUCT.md).
