# Search Console, Bing and IndexNow — setup runbook

**Status:** deployed on 2026-11-28; verified 2026-12-10 in GSC under domain property `sc-domain:nagdista.com` (covers `volish.nagdista.com`); Bing property `nagdista.com` verified 2026-12-10 and `volish.nagdista.com/sitemap.xml` submitted (Processing).
**Canonical domain:** https://volish.nagdista.com/
**Sitemap:** https://volish.nagdista.com/sitemap.xml
**IndexNow key:** `76c5101da7d1c6ad4a579e18a35016d9`
**Key file:** https://volish.nagdista.com/76c5101da7d1c6ad4a579e18a35016d9.txt

Everything below is free. None of it adds a script to the app, so the
"no account, no tracking" promise stays intact.

---

## 0. Before you start

The site must be live on the canonical domain, with HTTPS, and every URL in `sitemap.xml` must return `200` (14 on 2026-12-12). The list below is the original ten; the check loop that follows reads the live sitemap, so it cannot go stale:

- https://volish.nagdista.com/
- https://volish.nagdista.com/about.html
- https://volish.nagdista.com/ar/
- https://volish.nagdista.com/ar/best-vocabulary-apps/
- https://volish.nagdista.com/ar/how-to-memorize-english-words/
- https://volish.nagdista.com/ar/volish-vs-anki/
- https://volish.nagdista.com/en/
- https://volish.nagdista.com/en/best-vocabulary-apps/
- https://volish.nagdista.com/en/how-to-memorize-english-words/
- https://volish.nagdista.com/en/volish-vs-anki/

Quick check from a terminal:

```bash
curl -s https://volish.nagdista.com/sitemap.xml \
  | grep -o '<loc>[^<]*</loc>' | sed 's/<[^>]*>//g' \
  | while read -r url; do
      printf '%s ' "$url"
      curl -s -o /dev/null -w '%{http_code}\n' "$url"
    done
```

Also confirm:

```bash
curl -s https://volish.nagdista.com/robots.txt
curl -s https://volish.nagdista.com/sitemap.xml | head
curl -s https://volish.nagdista.com/76c5101da7d1c6ad4a579e18a35016d9.txt
```

The last one must print exactly:

```text
76c5101da7d1c6ad4a579e18a35016d9
```

---

## 1. Google Search Console

### 1a. Add the property

Go to <https://search.google.com/search-console/> and add a property.

**Recommended: Domain property** for `nagdista.com` if you control its DNS.
It covers `volish.nagdista.com` and every other subdomain, and it survives
a change of host.

- Choose **Domain**.
- Google gives a TXT record such as
  `google-site-verification=...`.
- Add it at your DNS provider for `nagdista.com`.
- Wait for propagation (usually minutes), then click **Verify**.

**Alternative: URL-prefix property** for
`https://volish.nagdista.com/` if you prefer not to touch DNS. Use the
HTML file method:

1. Download the verification file, for example `google1234abcd.html`.
2. Put it in the repo root.
3. Add the file name to `SITE_FILES` in `tools/build.py`.
4. Rebuild and deploy.
5. Open `https://volish.nagdista.com/google1234abcd.html`; it must return
   the token, not the app shell.
6. Click **Verify** in Search Console.

Do not use the "Google Analytics" or "Google Tag Manager" verification
methods. They would add tracking and break the privacy promise.

### 1b. Submit the sitemap

1. In Search Console, open **Sitemaps**.
2. Enter `sitemap.xml`.
3. Submit.
4. Status should become **Success** within a day or two. It can say
   "Discovered URLs: 14".

### 1c. Request indexing for the fourteen URLs

Use **URL Inspection** for each URL in the sitemap, then **Request indexing**. Google
limits requests per day, so do them in two batches if needed. Requesting
indexing is a hint, not a guarantee; the sitemap and internal links do the
real work.

### 1d. What to watch

| Report | What it tells you | First check |
|---|---|---|
| **Pages** | which URLs are indexed, excluded, or errors | all 14 should be "Indexed" within 2–4 weeks |
| **Sitemaps** | whether Google read the sitemap | status "Success", 14 discovered |
| **Performance** | queries, impressions, clicks, average position | first Arabic impressions in 2–4 weeks |
| **Core Web Vitals** | real-user speed and stability | mobile "Good" |
| **Enhancements** | structured-data warnings | no errors; FAQ rich results are retired, so silence is expected |

Do not panic if the first report shows zero. A new domain with no backlinks
takes time. Judge content after 8–12 weeks; fix technical errors immediately.

---

## 2. Bing Webmaster Tools

Go to <https://www.bing.com/webmasters/>.

### Fastest path: import from Google

1. Sign in.
2. Choose **Import from Google Search Console**.
3. Authorize and import `volish.nagdista.com`.
4. Confirm the sitemap is imported; if not, submit
   `https://volish.nagdista.com/sitemap.xml` manually.

### Alternative: add the site directly

1. Add `https://volish.nagdista.com/`.
2. Verify with DNS, or with an XML file:
   - Download `BingSiteAuth.xml`.
   - Put it in the repo root.
   - Add it to `SITE_FILES` in `tools/build.py`.
   - Rebuild, deploy, and verify.
3. Submit the sitemap in **Sitemaps**.

### IndexNow

Bing uses IndexNow for near-instant discovery. The key file is already in the
repo and deployed with the site. After every content change and deploy, run:

```bash
python3 tools/indexnow.py            # dry run: shows the 14 URLs
python3 tools/indexnow.py --submit   # sends them to IndexNow
```

The script reads `sitemap.xml`, checks the key file, and posts to
`api.indexnow.org` and `bing.com/indexnow`. Check **IndexNow** in Bing
Webmaster Tools for the submission status.

Do not run `--submit` before the new URLs are live; IndexNow will fetch them
and may see a 404.

---

## 3. First-month schedule

| When | Task | Time |
|---|---|---|
| Deploy day | verify 14 URLs, robots, sitemap, key file | 10 min |
| Deploy day | GSC property + sitemap + request indexing | 20 min |
| Deploy day | Bing import + sitemap | 10 min |
| Deploy day | `indexnow.py --submit` | 2 min |
| Day 2 | check GSC/Bing verification and sitemap status | 5 min |
| Day 7 | check **Pages** report; fix any "Excluded" URL that should be indexed | 15 min |
| Day 14 | check first impressions and queries; note them in the log | 15 min |
| Day 30 | first monthly review: GSC, Bing, AI prompts, content gaps | 45 min |

---

## 4. If a page is not indexed

Check in this order:

1. **Is it in the sitemap?** Open `sitemap.xml` and search for the URL.
2. **Does it return 200?** `curl -I` the exact URL.
3. **Is it canonical to itself?** View source, find `<link rel="canonical">`.
4. **Is it blocked?** Check `robots.txt` and the page's `<meta name="robots">`.
5. **Is it linked internally?** The hub and footer should link to it.
6. **Is the content distinct?** The Arabic and English pages are translations,
   not duplicates: `hreflang` and canonical are correct.
7. **Request indexing again** after fixing anything.
8. **Wait.** A new site can take 2–6 weeks for the first page.

Common false alarms:

- "Discovered – currently not indexed" on a new site is normal.
- "Crawled – currently not indexed" usually means Google saw the page but
  judged it not yet worth indexing. Improve the page and earn a mention; do
  not resubmit daily.
- "Duplicate, Google chose a different canonical" means Google preferred
  another URL. Check that internal links use the canonical URL, not a variant.

---

## 5. Monthly review

### Search Console

- Which queries already get impressions? Write them down.
- Which page gets the most impressions but few clicks? Improve its title and
  description.
- Which Arabic query is closest to the product but still missing? That is the
  next article.
- Are all 14 URLs indexed? If not, use section 4.

### Bing

- Same questions as GSC, plus IndexNow status.
- Bing sometimes indexes faster on a new site; use it as an early signal, not
  as the final judge.

### AI visibility

Run the prompts in `marketing/ai-visibility-baseline.md` once a month. Record
mentions and citations; do not chase a single answer.

### Content

- Update the "last updated" date only when the content actually changes.
- Re-check competitor prices and features every quarter.
- Add one new guide only when GSC shows demand for it.

---

## 6. Guardrails

- **No analytics script.** GSC and Bing give query data without touching the
  learner. If you ever add analytics, it must be opt-in, self-hosted, and
  disclosed; otherwise the privacy promise is false.
- **No paid links, link exchanges, or mass guest posts.**
- **No fake reviews, ratings, user counts, or testimonials.**
- **No keyword stuffing.** The pages are written for people first.
- **Do not change the app UI as part of SEO work.** The English interface is a
  deliberate learning feature.
- **Keep the date honest.** `dateModified` and the visible date must match a
  real content change.

---

## 7. Change log

| Date | Change | By |
|---|---|---|
| 2026-11-28 | Runbook created; technical SEO and 8 pages built; IndexNow key added | Nagdista |
| 2026-11-28 | Deployed commit `0187daa` to GitHub Pages; all 10 URLs verified `200` | Nagdista |
| 2026-11-28 | IndexNow submission accepted: `api.indexnow.org` returned `202`, Bing returned `200` | Nagdista |
| 2026-12-01 | Deployed commit `25f9793`; 14 URLs verified `200`; two offline-app guides added; IndexNow accepted (`api.indexnow.org` 200, Bing 200) | Nagdista |
| 2026-12-01 | GitHub Pages was interrupted when the repository was made private; repository returned to public, Pages re-enabled and the custom domain re-saved. Site restored and verified `200` | Nagdista |
| 2026-12-09 | Rebrand: display name VocabStudy → VOLISH; domain unchanged; slug `vocabstudy-vs-anki` → `volish-vs-anki` with redirect stubs at the old paths | Nagdista |
| 2026-12-10 | D-016 domain migration `vocabstudy.nagdista.com` → `volish.nagdista.com`; sitemap `https://volish.nagdista.com/sitemap.xml` submitted in GSC 2026-12-10, status Success, 14 pages discovered; homepage Request Indexing submitted 2026-12-10 | Nagdista |
| 2026-12-11 | Daily automation: per-page `modified` dates pinned in schema, sitemap `lastmod` and guide footers (hubs 2026-12-10, offline pair 2026-12-01, rest 2026-11-30; no mtime drift); canonical "workspace" entity wording unified (schema, noscript, llms-full, manifest, GitHub description); TikTok `sameAs` added to SoftwareApplication; `vocabstudy-vs-anki.html` stubs emitted; offline-guide EN title shortened; old-host per-path redirect stubs shipped from `vocabstudy-redirect` repo. Brand site still absent from search snapshots — indexing pending, monitored daily | OpenCode daily automation |
| 2026-12-12 | Daily automation: Google `site:` indexing confirmed in browser SERP (homepage, about, guides indexed); brand query not yet ranking ("POLISH English app" suggestion remains); Bing brand query absent and `site:` check challenge-blocked; websearch tool shows the memorize guide at #1 for "VOLISH English app". **No code changes shipped** — monitoring only; no IndexNow (no live content change) | OpenCode daily automation |
| 2026-12-12 | Manual same-day run (founder-requested): generic-intent evidence pass — brand query ranks volish.nagdista.com #1-4 (websearch), generic "best app to learn English for Arabic speakers" absent (complete-course competitors win); conditional recommendation (who VOLISH fits / does not fit, EN+AR) added to website/llms.txt and to the best-vocabulary-apps answer boxes (EN+AR), visible dates and `modified` bumped to 2026-12-12 to match the real edit; homepage title change deferred (protects brand #1). Build + seo_check green before deploy | OpenCode daily automation (manual run) |
| 2026-12-12 | Founder corrections (manual run 2, second commit): about.html content revised from vocabulary-only framing to full learning workspace (Articles reading room + VoTube channels in hero/steps/features/privacy/FAQ/final CTA, FAQ schema mirrored, visible date + sitemap bumped), public byline corrected to Mahmoud Elnagdy (@nagdista) across homepage/about/guide templates and guide bylines (historical changelog rows untouched); hubs/features guide body revisions queued as next paired batches. Build + seo_check green before deploy | OpenCode daily automation (manual run) |
| 2026-12-12 | Founder corrections applied same day (second manual-run commit): Arabic brand spelling فوليش → ڤوليش across site/app schema/build (check.py needle synced); name origin Vo(cabulary)+Eng(lish) documented; workspace scope corrected beyond flashcards — Articles (reading room, tap-to-lookup) and VoTube (follow your own YouTube channels) added to llms.txt, facts.md, features.md; Arabic-meaning display wording aligned to its two sanctioned places; homepage title/meta/schema aligned to free app to learn English for Arabic speakers (VOLISH first). Build + seo_check green before deploy | OpenCode daily automation (manual run) |

Add a row whenever verification, sitemap submission, or a significant content
change happens.
