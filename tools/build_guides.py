#!/usr/bin/env python3
"""Build the reading pages, the sitemap and the AI-readable full text.

    python3 tools/build_guides.py

Source of truth:
    website/guide.html              the shell (head, header, footer are built here)
    website/content/<lang>/<slug>.html   the article body, plain HTML
    PAGES (below)                   title, description, pairing, schema kind

Generated into _site/ (do not edit by hand):
    _site/ar/index.html, _site/ar/<slug>/index.html
    _site/en/index.html, _site/en/<slug>/index.html
    _site/sitemap.xml
    _site/llms-full.txt

The app itself is still built by tools/build.py; that script calls build() so
GitHub Actions regenerates these pages on every deploy.
"""

from __future__ import annotations

import html
import json
import re
from datetime import date
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TEMPLATE = ROOT / "website" / "guide.html"
SITE = "https://volish.nagdista.com"
UPDATED = "2026-12-01"
OG_IMAGE = SITE + "/assets/icons/og.png"
AUTHOR_URL = "https://nagdista.com/"
GITHUB_URL = "https://github.com/nagdista-dev/volish"
TIKTOK_URL = "https://www.tiktok.com/@vocabstudy.nagdista"

PAGES = [
    {
        "lang": "ar",
        "slug": "",
        "body": "website/content/ar/index.html",
        "title": "ڤوليش — تطبيق حفظ كلمات الإنجليزية للعرب | مجاني",
        "desc": "تطبيق مجاني لحفظ كلمات الإنجليزية للعرب: محفظة كلمات، سبعة قوالب طباعة وPDF، صور بطاقات، بناء بالذكاء الاصطناعي، مراجعة متباعدة، استريك، وسوم، ونسخ احتياطي.",
        "kicker": "دليل ڤوليش · عربي أولًا",
        "h1": "تطبيق لحفظ كلمات الإنجليزية، مبني للعرب من الأساس.",
        "dek": "ڤوليش تطبيق مجاني ومفتوح المصدر. تضيف الكلمة التي قابلتها في مسلسل أو مقال أو إيميل، وتكتب جملة عنها، وتراجعها في أيام متباعدة. لا حساب، ولا إعلانات، ويعمل بدون إنترنت.",
        "reading": "6 دقائق",
        "pair": "en/index.html",
        "kind": "hub",
        "modified": "2026-12-10",
        "crumb": "الدليل العربي",
        "nav": "hub",
    },
    {
        "lang": "ar",
        "slug": "best-vocabulary-apps",
        "body": "website/content/ar/best-vocabulary-apps.html",
        "title": "أفضل تطبيقات حفظ كلمات الإنجليزية للعرب (مقارنة 2026)",
        "desc": "مقارنة صريحة بين ڤوليش وAnki وMemrise وQuizlet وDuolingo وLanGeek: المعنى بالعربي، السياق، المراجعة المتباعدة، العمل بدون إنترنت، والسعر.",
        "kicker": "مقارنة · 6 تطبيقات · 5 معايير",
        "h1": "أفضل تطبيقات حفظ الكلمات الإنجليزية للعرب: مقارنة 2026",
        "dek": "ستة تطبيقات مشهورة، وخمسة معايير تهم المتعلم العربي تحديدًا. لا نرشّح تطبيقًا واحدًا للجميع، لأن الهدف يختلف: كلماتك أنت، أم كورس جاهز، أم نظام مراجعة قوي؟",
        "reading": "9 دقائق",
        "pair": "en/best-vocabulary-apps/index.html",
        "kind": "comparison",
        "modified": "2026-12-12",
        "crumb": "أفضل التطبيقات",
        "nav": "compare",
        "itemlist": [
            ("VOLISH", SITE + "/ar/"),
            ("Anki", "https://apps.ankiweb.net/"),
            ("Memrise", "https://www.memrise.com/"),
            ("Quizlet", "https://quizlet.com/"),
            ("Duolingo", "https://www.duolingo.com/"),
            ("LanGeek", "https://langeek.co/"),
        ],
    },
    {
        "lang": "ar",
        "slug": "how-to-memorize-english-words",
        "body": "website/content/ar/how-to-memorize-english-words.html",
        "title": "كيف تحفظ كلمات الإنجليزية وتثبت في ذاكرتك (دليل عملي 2026)",
        "desc": "طريقة عملية لحفظ كلمات الإنجليزية: استدعاء نشط، تكرار متباعد، جملة شخصية، ونطق. مع خطة أسبوعية 20 دقيقة وأخطاء شائعة يجب تجنبها.",
        "kicker": "دليل الحفظ · 7 تقنيات · خطة أسبوعية",
        "h1": "كيف تحفظ كلمات الإنجليزية وتثبت في ذاكرتك",
        "dek": "الحفظ ليس تكرار الكتابة. الكلمة تثبت عندما تستخرجها من ذاكرتك، وتراها في سياق، وتراجعها على فترات متباعدة. هذا الدليل يحوّل ذلك إلى خطة يومية قصيرة.",
        "reading": "10 دقائق",
        "pair": "en/how-to-memorize-english-words/index.html",
        "kind": "guide",
        "modified": "2026-11-30",
        "crumb": "طريقة الحفظ",
        "nav": "guide",
    },
    {
        "lang": "ar",
        "slug": "volish-vs-anki",
        "body": "website/content/ar/volish-vs-anki.html",
        "title": "ڤوليش ولا Anki؟ مقارنة صريحة للمتعلم العربي",
        "desc": "أيهما أفضل لك: ڤوليش أم Anki؟ مقارنة في السعر، المحتوى العربي، المراجعة المتباعدة، العمل بدون إنترنت، والتخصيص، مع توصية واضحة لكل نوع متعلم.",
        "kicker": "مقارنة · قرار في 5 دقائق",
        "h1": "ڤوليش ولا Anki؟ أيهما يناسبك؟",
        "dek": "كلاهما مجاني على أغلب المنصات، وكلاهما يعتمد على التكرار المتباعد. الفرق في وقت الإعداد، وفي مقدار الدعم العربي، وفي حرية التخصيص. هذه مقارنة صريحة، نذكر فيها حدود تطبيقنا.",
        "reading": "7 دقائق",
        "pair": "en/volish-vs-anki/index.html",
        "kind": "comparison",
        "modified": "2026-11-30",
        "crumb": "ڤوليش مقابل Anki",
        "nav": "compare",
    },
    {
        "lang": "ar",
        "slug": "features",
        "body": "website/content/ar/features.html",
        "title": "كل مميزات ڤوليش: المحفظة والطباعة والبطاقات",
        "desc": "ليست فلاش كاردز فقط: محفظة كلمات بمجلدات، سبعة قوالب طباعة وPDF، صور بطاقات، بناء بالذكاء الاصطناعي، استريك ودقة، وسوم، نسخ احتياطي، وثيمات.",
        "kicker": "دليل المميزات · كل شيء في صفحة",
        "h1": "كل مميزات ڤوليش في مكان واحد",
        "dek": "ڤوليش مساحة عمل للمفردات، وليس تطبيق فلاش كاردز فقط. احفظ الكلمة الآن وادرسها لاحقًا، اطبعها في سبعة قوالب أو PDF، حوّلها إلى صورة، ابنِ بطاقات بالذكاء الاصطناعي، وتابع تقدمك.",
        "reading": "10 دقائق",
        "pair": "en/features/index.html",
        "kind": "guide",
        "modified": "2026-11-30",
        "crumb": "كل المميزات",
        "nav": "features",
    },
    {
        "lang": "ar",
        "slug": "vocabulary-app-without-internet",
        "body": "website/content/ar/vocabulary-app-without-internet.html",
        "title": "تطبيق مفردات إنجليزية يعمل بدون نت للعرب (دليل 2026)",
        "desc": "دليل عملي لحفظ كلمات الإنجليزية بدون إنترنت للعرب: تطبيق يعمل بعد الزيارة الأولى، بلا حساب ولا إعلانات، مع مراجعة متباعدة وشرح عربي. محدّث 1 ديسمبر 2026.",
        "kicker": "دليل عملي · بدون نت · للعرب",
        "h1": "تطبيق مفردات إنجليزية يعمل بدون إنترنت للعرب",
        "dek": "يمكنك حفظ كلماتك الإنجليزية ومراجعتها دون اتصال بالإنترنت. ڤوليش تطبيق مجاني للعرب يعمل بدون إنترنت بعد الزيارة الأولى، بدون حساب وبدون إعلانات.",
        "reading": "8 دقائق",
        "pair": "en/vocabulary-app-without-internet/index.html",
        "kind": "guide",
        "modified": "2026-12-01",
        "crumb": "تطبيق بدون نت",
        "nav": "guide",
    },
    {
        "lang": "en",
        "slug": "",
        "body": "website/content/en/index.html",
        "title": "VOLISH — English Vocabulary App for Arabic Speakers",
        "desc": "Free English vocabulary workspace for Arabic speakers: a wallet, seven print layouts, card images, spaced recall, progress and backup. No account, offline.",
        "kicker": "VOLISH guide · Arabic-first",
        "h1": "The English words you meet, made to stay.",
        "dek": "VOLISH is a free, open-source app for Arabic speakers. Add the word you met in a series, an article or an email, write a sentence with it, and recall it on spaced days. No account, no ads, and it works offline.",
        "reading": "6 min read",
        "pair": "ar/index.html",
        "kind": "hub",
        "modified": "2026-12-10",
        "crumb": "English guide",
        "nav": "hub",
    },
    {
        "lang": "en",
        "slug": "best-vocabulary-apps",
        "body": "website/content/en/best-vocabulary-apps.html",
        "title": "Best Vocabulary Apps for Arabic Speakers (2026 Comparison)",
        "desc": "An honest comparison of VOLISH, Anki, Memrise, Quizlet, Duolingo and LanGeek for Arabic speakers: Arabic support, context, review, offline use and price.",
        "kicker": "Comparison · 6 apps · 5 criteria",
        "h1": "Best vocabulary apps for Arabic speakers: a 2026 comparison",
        "dek": "Six well-known apps, judged on five things that matter to an Arabic speaker. There is no single winner: the right choice depends on whether you want your own words, a ready-made course, or a powerful review system.",
        "reading": "9 min read",
        "pair": "ar/best-vocabulary-apps/index.html",
        "kind": "comparison",
        "modified": "2026-12-12",
        "crumb": "Best apps",
        "nav": "compare",
        "itemlist": [
            ("VOLISH", SITE + "/en/"),
            ("Anki", "https://apps.ankiweb.net/"),
            ("Memrise", "https://www.memrise.com/"),
            ("Quizlet", "https://quizlet.com/"),
            ("Duolingo", "https://www.duolingo.com/"),
            ("LanGeek", "https://langeek.co/"),
        ],
    },
    {
        "lang": "en",
        "slug": "how-to-memorize-english-words",
        "body": "website/content/en/how-to-memorize-english-words.html",
        "title": "How to Memorize English Words So They Stay (Practical Guide)",
        "desc": "A practical method for Arabic speakers: active recall, spaced repetition, personal sentences and pronunciation, with a weekly plan and common mistakes.",
        "kicker": "Study guide · 7 techniques · weekly plan",
        "h1": "How to memorize English words so they stay",
        "dek": "Memorizing is not copying a word ten times. A word sticks when you pull it out of memory, meet it in context, and review it on expanding intervals. This guide turns that into a short daily routine.",
        "reading": "10 min read",
        "pair": "ar/how-to-memorize-english-words/index.html",
        "kind": "guide",
        "modified": "2026-11-30",
        "crumb": "How to memorize",
        "nav": "guide",
    },
    {
        "lang": "en",
        "slug": "volish-vs-anki",
        "body": "website/content/en/volish-vs-anki.html",
        "title": "VOLISH vs Anki: Which Fits Arabic Speakers?",
        "desc": "VOLISH or Anki? A fair comparison of price, Arabic support, spaced repetition, offline use and customization, with a clear recommendation for each learner.",
        "kicker": "Comparison · a decision in 5 minutes",
        "h1": "VOLISH or Anki? Which one fits you?",
        "dek": "Both are free on most platforms, and both use spaced repetition. The difference is setup time, Arabic support, and how much control you want. Here is the honest comparison, including our own limits.",
        "reading": "7 min read",
        "pair": "ar/volish-vs-anki/index.html",
        "kind": "comparison",
        "modified": "2026-11-30",
        "crumb": "VOLISH vs Anki",
        "nav": "compare",
    },
    {
        "lang": "en",
        "slug": "features",
        "body": "website/content/en/features.html",
        "title": "VOLISH Features: Wallet, PDF, Card Images and AI",
        "desc": "Not just flashcards: a wallet with folders, seven print and PDF layouts, card images, AI-assisted cards, streaks, tags, backup and themes in VOLISH.",
        "kicker": "Feature catalogue · everything in one page",
        "h1": "Every VOLISH feature, in one place",
        "dek": "VOLISH is a vocabulary workspace, not a flashcard app. Save a word now and study it later, print seven kinds of sheet or PDF, turn a word into an image, build cards with AI, and watch your progress.",
        "reading": "10 min read",
        "pair": "ar/features/index.html",
        "kind": "guide",
        "modified": "2026-11-30",
        "crumb": "All features",
        "nav": "features",
    },
    {
        "lang": "en",
        "slug": "vocabulary-app-without-internet",
        "body": "website/content/en/vocabulary-app-without-internet.html",
        "title": "Offline Vocabulary App for Arabic Speakers (2026 Guide)",
        "desc": "A practical guide to offline English vocabulary study for Arabic speakers: works after the first visit, no account or ads, with spaced review and Arabic meanings.",
        "kicker": "Practical guide · offline · Arabic-first",
        "h1": "An offline vocabulary app for Arabic speakers",
        "dek": "You can save and review English words without an internet connection. VOLISH is a free vocabulary app for Arabic speakers that works offline after the first visit, with no account and no ads.",
        "reading": "8 min read",
        "pair": "ar/vocabulary-app-without-internet/index.html",
        "kind": "guide",
        "modified": "2026-12-01",
        "crumb": "Offline app",
        "nav": "guide",
    },
]


# ── Small helpers ──────────────────────────────────────────────────────────

def output_path(page: dict) -> str:
    slug = page["slug"]
    return f'{page["lang"]}/{slug + "/" if slug else ""}index.html'


def url_for_output(out: str) -> str:
    return SITE + "/" + out[: -len("index.html")]


def canonical(page: dict) -> str:
    return url_for_output(output_path(page))


def other_lang(page: dict) -> str:
    return "en" if page["lang"] == "ar" else "ar"


def version(rel: str) -> str:
    return format(int((ROOT / rel).stat().st_mtime), "x")


def esc(value: str) -> str:
    return html.escape(value, quote=True)


def lastmod(*rels: str) -> str:
    stamps = [(ROOT / rel).stat().st_mtime for rel in rels if (ROOT / rel).exists()]
    if not stamps:
        return UPDATED
    return date.fromtimestamp(max(stamps)).isoformat()


# ── The head ───────────────────────────────────────────────────────────────

def nav_html(page: dict) -> str:
    ar = page["lang"] == "ar"
    guide = ("/ar/", "الدليل") if ar else ("/en/", "Guide")
    features = ("/ar/features/", "المميزات") if ar else ("/en/features/", "Features")
    compare = ("/ar/best-vocabulary-apps/", "المقارنة") if ar else ("/en/best-vocabulary-apps/", "Compare")
    if page["nav"] == "hub":
        links = [("/ar/#how", "كيف يعمل")] if ar else [("/en/#how", "How it works")]
        links += [features, compare]
    elif page["nav"] == "guide":
        links = [guide, features]
    elif page["nav"] == "features":
        links = [guide, compare]
    else:
        links = [guide, features]
    pair_url = url_for_output(page["pair"])
    pair_lang = other_lang(page)
    label = "English" if ar else "العربية"
    attrs = f' hreflang="{pair_lang}" lang="{pair_lang}"' + (' dir="rtl"' if pair_lang == "ar" else "")
    out = [f'<a href="{href}">{text}</a>' for href, text in links]
    out.append(f'<a class="lang-switch" href="{pair_url}"{attrs}>{label}</a>')
    return "\n      ".join(out)


THEME_HEAD = """<meta name="color-scheme" content="light dark">
<meta name="theme-color" media="(prefers-color-scheme: light)" content="#f3f5f9">
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0a0c11">
<script>
/* Theme before first paint: app.js mirrors the learner's Theme/Accent
   choice to localStorage (the setting itself lives in IndexedDB), so a
   night (or chosen-accent) page never flashes white. */
(function(){try{
var t=localStorage.getItem("volish-theme"),a=localStorage.getItem("volish-accent");
var night=t==="night"||(t==="auto"&&window.matchMedia("(prefers-color-scheme: dark)").matches);
if(t==="night"||t==="light"||night)document.documentElement.dataset.theme=night?"night":"light";
if(/^(teal|sky|violet|plum|rose|cocoa|amber|graphite)$/.test(a||""))document.documentElement.dataset.accent=a;
document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){m.content=night?"#0a0c11":"#f3f5f9";});
}catch(e){}})();
</script>"""


def head_html(page: dict) -> str:
    url = canonical(page)
    pair_url = url_for_output(page["pair"])
    is_ar = page["lang"] == "ar"
    og_locale = "ar_EG" if is_ar else "en_US"
    alt_locale = "en_US" if is_ar else "ar_EG"
    en_url = url if not is_ar else pair_url
    ar_url = url if is_ar else pair_url
    og_type = "website" if page["kind"] == "hub" else "article"
    # (source, published URL): fonts/tokens live in app/, the reading-page
    # styles in website/css/ — all of them ship under assets/css/.
    css = "\n".join(
        f'<link rel="stylesheet" href="{{{{ROOT}}}}{url}?v={version(src)}">'
        for src, url in (("app/css/fonts.css", "assets/css/fonts.css"),
                         ("app/css/tokens.css", "assets/css/tokens.css"),
                         ("website/css/about.css", "assets/css/about.css"),
                         ("website/css/guide.css", "assets/css/guide.css"),
                         ("website/css/footer.css", "assets/css/footer.css"))
    )
    schema = json.dumps(schema_graph(page), ensure_ascii=False, indent=2)
    return f"""<meta charset="utf-8">
<meta name="google-site-verification" content="BxGIGgYgIAEDpfUP1RiTUpCBy_e0Reas2aukQHyE3bI" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{esc(page["title"])}</title>
<meta name="description" content="{esc(page["desc"])}">
<meta name="author" content="Mahmoud Elnagdy (@nagdista)">
<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1">
{THEME_HEAD}
<link rel="canonical" href="{url}">
<link rel="alternate" hreflang="ar" href="{ar_url}">
<link rel="alternate" hreflang="en" href="{en_url}">
<link rel="alternate" hreflang="x-default" href="{en_url}">
<meta property="og:type" content="{og_type}">
<meta property="og:site_name" content="VOLISH">
<meta property="og:title" content="{esc(page["title"])}">
<meta property="og:description" content="{esc(page["desc"])}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{OG_IMAGE}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="VOLISH — English vocabulary for Arabic speakers.">
<meta property="og:locale" content="{og_locale}">
<meta property="og:locale:alternate" content="{alt_locale}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{esc(page["title"])}">
<meta name="twitter:description" content="{esc(page["desc"])}">
<meta name="twitter:image" content="{OG_IMAGE}">
<meta name="twitter:image:alt" content="VOLISH — English vocabulary for Arabic speakers.">
<link rel="icon" href="{{{{ROOT}}}}assets/favicon.svg" type="image/svg+xml">
{css}
<script type="application/ld+json">
{schema}
</script>"""


# ── Structured data ────────────────────────────────────────────────────────

def schema_graph(page: dict) -> dict:
    url = canonical(page)
    is_ar = page["lang"] == "ar"
    website_id = SITE + "/#website"
    org_id = SITE + "/#organization"
    person_id = SITE + "/#person"
    app_id = SITE + "/#app"
    qualified_name = "VOLISH"
    disambiguation = (
        "ڤوليش (VOLISH)، وكان اسمها سابقًا VocabStudy، مساحة عمل مجانية ومفتوحة المصدر لحفظ كلمات الإنجليزية للعرب، من Mahmoud Elnagdy (@nagdista)."
        if is_ar else
        "VOLISH (formerly VocabStudy) is a free, open-source English learning workspace for Arabic speakers, by Mahmoud Elnagdy (@nagdista)."
    )
    graph = [
        {
            "@type": "WebSite",
            "@id": website_id,
            "url": SITE + "/",
            "name": qualified_name,
            "alternateName": ["ڤوليش", "VocabStudy"],
            "disambiguatingDescription": disambiguation,
            "inLanguage": ["ar", "en"],
            "publisher": {"@id": org_id},
        },
        {
            "@type": "Person",
            "@id": person_id,
            "name": "Mahmoud Elnagdy",
            "alternateName": ["@nagdista"],
            "url": AUTHOR_URL,
            "sameAs": ["https://github.com/nagdista-dev"],
        },
        {
            "@type": "Organization",
            "@id": org_id,
            "name": qualified_name,
            "alternateName": ["ڤوليش", "VocabStudy"],
            "disambiguatingDescription": disambiguation,
            "url": SITE + "/",
            "logo": {"@type": "ImageObject", "url": OG_IMAGE},
            "founder": {"@id": person_id},
            "sameAs": [GITHUB_URL, TIKTOK_URL],
        },
        {
            "@type": "WebPage",
            "@id": url + "#webpage",
            "url": url,
            "name": page["title"],
            "description": page["desc"],
            "inLanguage": page["lang"],
            "isPartOf": {"@id": website_id},
            "datePublished": UPDATED,
            "dateModified": page.get("modified", UPDATED),
            "author": {"@id": person_id},
            "publisher": {"@id": org_id},
            "primaryImageOfPage": {"@type": "ImageObject", "url": OG_IMAGE},
        },
    ]
    graph.append({
            "@type": "SoftwareApplication",
            "@id": app_id,
            "name": qualified_name,
            "alternateName": ["ڤوليش", "VocabStudy"],
            "disambiguatingDescription": disambiguation,
            "applicationCategory": "EducationalApplication",
            "applicationSubCategory": "English vocabulary learning",
            "operatingSystem": "Any (web browser)",
            "url": SITE + "/",
            "description": "Free, open-source app for Arabic speakers learning English: vocabulary with spaced recall (1, 3, 7, 14, 30 and 60 days), a reading room (Articles with tap-to-lookup) and VoTube for following your own YouTube channels. The Arabic meaning appears in the Library word card and the word lookup page; English definitions, examples and pronunciation included. No account or ads, works offline after the first visit, installable PWA, MIT licence; not a complete A1-C2 course.",
            "featureList": [
                "Word wallet with folders for saving words to study later",
                "Reading room: Articles with tap-to-lookup words that feed your wallet",
                "VoTube: follow your own YouTube channels in one calm feed",
                "Seven print and PDF layouts, including cut-out flashcards",
                "Square and story card images with a QR code",
                "Share up to 200 words by link, QR code, message or CSV",
                "AI-assisted card creation with ChatGPT, Claude or Gemini",
                "Active recall with spaced review after 1, 3, 7, 14, 30 and 60 days",
                "112 hand-written usage traps for Arabic speakers",
                "Quiz, spelling, matching, sentence writing and speaking practice",
                "Streak, daily goal, accuracy, memory boxes and weekly report",
                "Up to 12 hashtag-style tags per word, with search and filters",
                "JSON backup, CSV export and QR device transfer",
                "Light, Night and Auto themes with nine accent colours",
            ],
            "inLanguage": "en",
            "availableLanguage": ["ar", "en"],
            "isAccessibleForFree": True,
            "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
            "license": "https://opensource.org/licenses/MIT",
            "sameAs": [GITHUB_URL, TIKTOK_URL],
        })
    if page["kind"] != "hub":
        graph.append({
            "@type": "Article",
            "@id": url + "#article",
            "headline": page["h1"],
            "description": page["desc"],
            "inLanguage": page["lang"],
            "datePublished": UPDATED,
            "dateModified": page.get("modified", UPDATED),
            "author": {"@id": person_id},
            "publisher": {"@id": org_id},
            "mainEntityOfPage": {"@id": url + "#webpage"},
            "image": OG_IMAGE,
            "isPartOf": {"@id": website_id},
            "about": {"@type": "Thing", "name": "Learning English vocabulary" if not is_ar else "حفظ مفردات اللغة الإنجليزية"},
        })

    crumbs = [{"@type": "ListItem", "position": 1, "name": "VOLISH", "item": SITE + "/"}]
    if page["kind"] == "hub":
        crumbs.append({"@type": "ListItem", "position": 2, "name": page["crumb"], "item": url})
    else:
        hub_url = SITE + ("/ar/" if is_ar else "/en/")
        hub_name = "الدليل العربي" if is_ar else "English guide"
        crumbs.append({"@type": "ListItem", "position": 2, "name": hub_name, "item": hub_url})
        crumbs.append({"@type": "ListItem", "position": 3, "name": page["crumb"], "item": url})
    graph.append({
        "@type": "BreadcrumbList",
        "@id": url + "#breadcrumb",
        "itemListElement": crumbs,
    })

    faq = extract_faq(page)
    if faq:
        graph.append({
            "@type": "FAQPage",
            "@id": url + "#faq",
            "mainEntity": [
                {
                    "@type": "Question",
                    "name": question,
                    "acceptedAnswer": {"@type": "Answer", "text": answer},
                }
                for question, answer in faq
            ],
        })

    if page.get("itemlist"):
        graph.append({
            "@type": "ItemList",
            "@id": url + "#apps",
            "name": "Vocabulary apps compared" if not is_ar else "تطبيقات المفردات التي تمت مقارنتها",
            "itemListElement": [
                {"@type": "ListItem", "position": i, "name": name, "url": link}
                for i, (name, link) in enumerate(page["itemlist"], start=1)
            ],
        })

    return {"@context": "https://schema.org", "@graph": graph}


class FAQParser(HTMLParser):
    """Read <details><summary>Q</summary>A</details> from a body fragment."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.depth = 0
        self.in_summary = False
        self.in_answer = False
        self.question: list[str] = []
        self.answer: list[str] = []
        self.items: list[tuple[str, str]] = []

    def handle_starttag(self, tag: str, attrs) -> None:
        if tag == "details":
            self.depth += 1
            self.question, self.answer = [], []
            self.in_summary = self.in_answer = False
        elif tag == "summary" and self.depth:
            self.in_summary, self.in_answer = True, False
        elif self.depth and not self.in_summary:
            self.in_answer = True

    def handle_endtag(self, tag: str) -> None:
        if tag == "summary":
            self.in_summary = False
        elif tag == "details" and self.depth:
            self.depth -= 1
            question = " ".join("".join(self.question).split())
            answer = " ".join("".join(self.answer).split())
            if question and answer:
                self.items.append((question, answer))
            self.in_answer = False

    def handle_data(self, data: str) -> None:
        if self.in_summary:
            self.question.append(data)
        elif self.in_answer:
            self.answer.append(data)


def extract_faq(page: dict) -> list[tuple[str, str]]:
    parser = FAQParser()
    parser.feed((ROOT / page["body"]).read_text(encoding="utf-8"))
    return parser.items


# ── Body, footer and the build ─────────────────────────────────────────────

def footer_html(page: dict) -> str:
    ar = page["lang"] == "ar"
    modified = date.fromisoformat(page.get("modified", UPDATED))
    months = (
        ("يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
         "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر")
        if ar else
        ("January", "February", "March", "April", "May", "June",
         "July", "August", "September", "October", "November", "December")
    )
    updated = f"{modified.day} {months[modified.month - 1]} {modified.year}"
    brand_mark = (
        '<svg class="foot-mark" viewBox="0 0 32 32" aria-hidden="true">'
        '<rect width="32" height="32" rx="8" fill="var(--brand-fill)"/>'
        '<path d="M6 21.5h20" stroke="var(--mark)" stroke-width="5" stroke-linecap="round"/>'
        '<path d="M9.5 8.5 16 23l6.5-14.5" fill="none" stroke="var(--on-brand)" '
        'stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    )
    lock = (
        '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="10" width="16" '
        'height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>'
    )
    if ar:
        return f"""<div class="foot-inner">
  <div class="foot-brand">
    <a class="foot-brand-link" href="/" lang="en" dir="ltr" aria-label="VOLISH — افتح التطبيق">{brand_mark}<span>VOLISH</span></a>
    <p class="foot-tagline">مساحة عمل مجانية ومفتوحة المصدر للعرب الذين يتعلمون الإنجليزية.</p>
    <p class="foot-note">{lock}<span>من غير حساب ولا سيرفر. كلماتك على جهازك.</span></p>
  </div>
  <nav class="foot-nav" aria-label="موقع ڤوليش">
    <div class="foot-col">
      <h2 class="foot-head">استكشف</h2>
      <div class="foot-links">
        <a href="/">افتح التطبيق</a>
        <a href="/ar/">الدليل العربي</a>
        <a href="/ar/features/">المميزات</a>
        <a href="/about.html">عن التطبيق</a>
      </div>
    </div>
    <div class="foot-col">
      <h2 class="foot-head">تعلّم</h2>
      <div class="foot-links">
        <a href="/ar/best-vocabulary-apps/">أفضل التطبيقات</a>
        <a href="/ar/how-to-memorize-english-words/">طريقة الحفظ</a>
        <a href="/ar/volish-vs-anki/">مقارنة Anki</a>
        <a href="/ar/vocabulary-app-without-internet/">تطبيق بدون نت</a>
      </div>
    </div>
    <div class="foot-col foot-col-machines">
      <h2 class="foot-head">للآلات</h2>
      <div class="foot-links">
        <a href="/llms.txt">llms.txt</a>
        <a href="/llms-full.txt">llms-full.txt</a>
        <a href="/facts.md">facts.md</a>
        <a href="/pricing.md">pricing.md</a>
        <a href="/features.md">features.md</a>
        <a href="/sitemap.xml">sitemap.xml</a>
      </div>
    </div>
  </nav>
</div>
<div class="foot-meta">
  <p>عمله <a href="https://nagdista.com/?utm_source=volish&amp;utm_medium=guide&amp;utm_campaign=credit" lang="en" dir="ltr">Mahmoud Elnagdy (@nagdista)</a>&nbsp;· مفتوح المصدر برخصة MIT&nbsp;· <a href="{GITHUB_URL}" lang="en" dir="ltr">GitHub</a></p>
  <p class="foot-lang"><span lang="ar">العربية</span> <span aria-hidden="true">·</span> <a href="/en/" hreflang="en" lang="en" dir="ltr">English</a></p>
</div>
<div class="foot-fine">
  <p>آخر تحديث: {updated} · أرقام شيوع الكلمات من <a href="https://github.com/rspeer/wordfreq" lang="en">wordfreq</a> <span class="foot-nowrap" lang="en" dir="ltr">(CC BY-SA 4.0).</span></p>
</div>"""
    return f"""<div class="foot-inner">
  <div class="foot-brand">
    <a class="foot-brand-link" href="/" aria-label="VOLISH — open the app">{brand_mark}<span>VOLISH</span></a>
    <p class="foot-tagline">A free, open-source English learning workspace for Arabic speakers.</p>
    <p class="foot-note">{lock}<span>No account, no server. Your words stay on this device.</span></p>
  </div>
  <nav class="foot-nav" aria-label="VOLISH site">
    <div class="foot-col">
      <h2 class="foot-head">Explore</h2>
      <div class="foot-links">
        <a href="/">Open the app</a>
        <a href="/en/">English guide</a>
        <a href="/en/features/">Features</a>
        <a href="/about.html">About</a>
      </div>
    </div>
    <div class="foot-col">
      <h2 class="foot-head">Learn</h2>
      <div class="foot-links">
        <a href="/en/best-vocabulary-apps/">Best vocabulary apps</a>
        <a href="/en/how-to-memorize-english-words/">How to memorize words</a>
        <a href="/en/volish-vs-anki/">VOLISH vs Anki</a>
        <a href="/en/vocabulary-app-without-internet/">Works offline</a>
      </div>
    </div>
    <div class="foot-col foot-col-machines">
      <h2 class="foot-head">For machines</h2>
      <div class="foot-links">
        <a href="/llms.txt">llms.txt</a>
        <a href="/llms-full.txt">llms-full.txt</a>
        <a href="/facts.md">facts.md</a>
        <a href="/pricing.md">pricing.md</a>
        <a href="/features.md">features.md</a>
        <a href="/sitemap.xml">sitemap.xml</a>
      </div>
    </div>
  </nav>
</div>
<div class="foot-meta">
  <p>Built by <a href="https://nagdista.com/?utm_source=volish&amp;utm_medium=guide&amp;utm_campaign=credit">Mahmoud Elnagdy (@nagdista)</a>&nbsp;· open source under the MIT licence&nbsp;· <a href="{GITHUB_URL}">GitHub</a></p>
  <p class="foot-lang"><span lang="en">English</span> <span aria-hidden="true">·</span> <a href="/ar/" hreflang="ar" lang="ar" dir="rtl">العربية</a></p>
</div>
<div class="foot-fine">
  <p>Last updated: {updated} · Word frequency data from <a href="https://github.com/rspeer/wordfreq">wordfreq</a> <span class="foot-nowrap" lang="en" dir="ltr">(CC BY-SA 4.0).</span></p>
</div>"""


def render(page: dict) -> str:
    out = output_path(page)
    root = "../" * out.count("/")
    body = (ROOT / page["body"]).read_text(encoding="utf-8").replace("{{ROOT}}", root)
    shell = TEMPLATE.read_text(encoding="utf-8")
    values = {
        "{{LANG}}": page["lang"],
        "{{DIR}}": "rtl" if page["lang"] == "ar" else "ltr",
        "{{HEAD}}": head_html(page),
        "{{SKIP}}": "انتقل إلى المحتوى" if page["lang"] == "ar" else "Skip to content",
        "{{ROOT}}": root,
        "{{NAV_LABEL}}": "أقسام الصفحة" if page["lang"] == "ar" else "Page sections",
        "{{NAV}}": nav_html(page),
        "{{CONTENT}}": body,
        "{{FOOTER}}": footer_html(page),
    }
    for key, value in values.items():
        shell = shell.replace(key, value)
    if "{{" in shell:
        raise SystemExit(f"guide template has an unknown placeholder in {out}")
    return shell


def build_sitemap(out_dir: Path) -> None:
    entries: list[tuple[str, str, list[tuple[str, str]] | None]] = [
        (SITE + "/", "2026-12-10", [("en", SITE + "/"), ("x-default", SITE + "/")]),
        (SITE + "/about.html", "2026-12-12", [("ar", SITE + "/about.html"), ("x-default", SITE + "/about.html")]),
    ]
    for page in PAGES:
        url = canonical(page)
        pair_url = url_for_output(page["pair"])
        is_ar = page["lang"] == "ar"
        alternates = [
            ("ar", url if is_ar else pair_url),
            ("en", pair_url if is_ar else url),
            ("x-default", pair_url if is_ar else url),
        ]
        entries.append((url, page.get("modified") or lastmod(page["body"], "website/guide.html"), alternates))
    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ]
    for url, modified, alternates in entries:
        lines.append("  <url>")
        lines.append(f"    <loc>{esc(url)}</loc>")
        lines.append(f"    <lastmod>{modified}</lastmod>")
        for lang, href in alternates or []:
            lines.append(f'    <xhtml:link rel="alternate" hreflang="{lang}" href="{esc(href)}"/>')
        lines.append("  </url>")
    lines.append("</urlset>")
    (out_dir / "sitemap.xml").write_text("\n".join(lines) + "\n", encoding="utf-8")


class TextExtractor(HTMLParser):
    BLOCK = {"p", "h1", "h2", "h3", "h4", "li", "tr", "div", "section", "article",
             "details", "summary", "br", "blockquote", "figcaption"}
    SKIP = {"script", "style", "svg"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.skip = 0

    def handle_starttag(self, tag: str, attrs) -> None:
        if tag in self.SKIP:
            self.skip += 1
        if tag in self.BLOCK:
            self.parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        if tag in self.SKIP and self.skip:
            self.skip -= 1
        if tag in self.BLOCK:
            self.parts.append("\n")
        else:
            # Adjacent inline spans must not run together in llms-full.txt.
            self.parts.append(" ")

    def handle_data(self, data: str) -> None:
        if not self.skip:
            self.parts.append(data)


def plain_text(fragment: str) -> str:
    parser = TextExtractor()
    parser.feed(fragment)
    text = "".join(parser.parts)
    lines = [" ".join(line.split()) for line in text.splitlines()]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(line for line in lines if line)).strip()


def build_llms_full(out_dir: Path) -> None:
    parts = [
        "# VOLISH — full text",
        "",
        "> The complete text of the VOLISH reading pages, for AI search engines and agents.",
        "> Canonical domain: https://volish.nagdista.com/",
        "> Product: free, open-source English learning workspace for Arabic speakers. MIT licence.",
        "",
    ]
    for page in PAGES:
        body = (ROOT / page["body"]).read_text(encoding="utf-8")
        parts += [
            f'## {page["h1"]}',
            f'URL: {canonical(page)}',
            f'Language: {page["lang"]}',
            "",
            plain_text(body),
            "",
        ]

    about = ROOT / "website" / "about.html"
    if about.exists():
        text = about.read_text(encoding="utf-8")
        match = re.search(r"<main\b[^>]*>(.*?)</main>", text, re.S | re.I)
        if match:
            parts += [
                "## عن ڤوليش، بالعربي",
                f"URL: {SITE}/about.html",
                "Language: ar",
                "",
                plain_text(match.group(1)),
                "",
            ]

    (out_dir / "llms-full.txt").write_text("\n".join(parts), encoding="utf-8")


def build_redirect_stubs(out_dir: Path) -> None:
    # Former slug (pre-2026-12-09 rename): GitHub Pages has no true 301, so
    # each old path gets a meta-refresh stub to the new page. Stubs are not
    # in PAGES or the sitemap.
    for lang in ("ar", "en"):
        is_ar = lang == "ar"
        label = "ڤوليش مقابل Anki" if is_ar else "VOLISH vs Anki"
        moved = "انتقلت هذه الصفحة إلى" if is_ar else "This page has moved to"
        direction = ' dir="rtl"' if is_ar else ""
        target = f"/{lang}/volish-vs-anki/"
        html = f"""<!doctype html>
<html lang="{lang}"{direction}>
<head>
<meta charset="utf-8">
<title>{label}</title>
<link rel="canonical" href="{SITE}{target}">
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0;url={target}">
<script>location.replace("{target}");</script>
</head>
<body><p>{moved} <a href="{target}">{label}</a>.</p></body>
</html>
"""
        out = out_dir / lang / "vocabstudy-vs-anki" / "index.html"
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(html, encoding="utf-8")
        flat = out_dir / lang / "vocabstudy-vs-anki.html"
        flat.parent.mkdir(parents=True, exist_ok=True)
        flat.write_text(html, encoding="utf-8")


def build(out_dir: Path | None = None) -> None:
    """Generate the reading pages into out_dir (default: _site/)."""
    out_dir = out_dir or (ROOT / "_site")
    for page in PAGES:
        out = out_dir / output_path(page)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(render(page), encoding="utf-8")
    build_redirect_stubs(out_dir)
    build_sitemap(out_dir)
    build_llms_full(out_dir)
    print(f"built {len(PAGES)} reading pages · sitemap.xml · llms-full.txt")


if __name__ == "__main__":
    build()
