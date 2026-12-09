# Content sources

Hand-written source fragments for the public reading pages, in Arabic
(`ar/`) and English (`en/`): a hub page and five guides per language.

These files are never published directly. `../tools/build_guides.py` wraps
each fragment in `../tools/templates/guide.html` and generates:

- `../ar/` and `../en/` — the published pages
- `../sitemap.xml`
- `../llms-full.txt`

To change a reading page, edit the fragment here and rebuild with
`python3 ../tools/build.py`. The Arabic `features.html` fragment is the
learner-facing feature page; it is distinct from the machine-readable
`../features.md` fact sheet.
