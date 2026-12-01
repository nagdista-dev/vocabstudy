#!/usr/bin/env python3
"""Fetch real articles for the Articles screen.

    python3 tools/articles.py            # refresh assets/data/articles.js
    python3 tools/articles.py --dry      # fetch, print what would be written

The app is a reader, not a newsroom: it does not write or rewrite the
articles. It collects them from **The Conversation**, which publishes all
of its work under a Creative Commons Attribution/No Derivatives licence
(CC BY-ND 4.0). That licence allows free republication when:

  • the author and their institution are credited,
  • The Conversation is credited and linked,
  • the text is not edited.

So this script keeps the words exactly as published. It only removes what
it cannot republish (photographs, which are separately licensed, and their
captions), keeps the paragraph and heading structure, and stores the
byline, date and canonical link next to the text. The reader shows that
credit and links back to the original.

Each run writes one data file. Feeds are fetched per topic; a failed feed
is skipped. If every feed fails, the old file is kept — a build never
publishes an empty reading room.

The site itself is static and offline-first, so the refresh runs in the
publish workflow (a daily schedule) rather than in the browser.
"""

from __future__ import annotations

import json
import re
import sys
import urllib.request
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "data" / "articles.js"
ATOM = "{http://www.w3.org/2005/Atom}"

# section slug on theconversation.com/us → the label the app shows
FEEDS = [
    ("world", "World"),
    ("politics", "Politics"),
    ("business", "Business"),
    ("technology", "Science & Tech"),
    ("health", "Health"),
    ("environment", "Environment"),
    ("education", "Education"),
    ("arts", "Culture"),
    ("ethics", "Ethics"),
]
PER_TOPIC = 6          # newest six per topic: enough to choose from, small enough to cache
TIMEOUT = 30
USER_AGENT = (
    "VocabStudy/1.0 (+https://vocabstudy.nagdista.com; "
    "an offline reading app for Arabic speakers learning English)"
)

# An article's body, as blocks the reader can render without trusting HTML.
BLOCKS = {"p", "h2", "h3", "h4", "blockquote", "li"}
# Photographs carry their own licences; we never republish them, so neither
# the picture nor its caption enters the text.
SKIP = {"figure", "figcaption", "script", "style", "aside", "table", "svg", "noscript"}
BOILERPLATE = re.compile(
    r"^(read more|read more:|this article (is|was)|republish this article|"
    r"sign up|subscribe|donate|listen to|watch:)",
    re.I,
)


class Blocks(HTMLParser):
    """Turn one article's HTML into plain paragraphs and headings.

    Inline tags disappear (their words stay); links keep their text but not
    their href, because the reader shows the article, not a web page. Nothing
    is rewritten: whitespace is collapsed and entities decoded, which is
    presentation, not editing.
    """

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.blocks: list[dict[str, str]] = []
        self.buf: list[str] = []
        self.kind = ""
        self.skip = 0

    def handle_starttag(self, tag: str, attrs) -> None:
        tag = tag.lower()
        if tag in SKIP:
            self.skip += 1
            return
        if self.skip:
            return
        if tag == "br":
            self.buf.append(" ")
        elif tag in BLOCKS:
            self.flush()
            self.kind = "p" if tag == "li" else ("h2" if tag == "h4" else tag)

    def handle_startendtag(self, tag: str, attrs) -> None:
        if tag.lower() == "br" and not self.skip:
            self.buf.append(" ")

    def handle_endtag(self, tag: str) -> None:
        tag = tag.lower()
        if tag in SKIP:
            self.skip = max(0, self.skip - 1)
            return
        if not self.skip and tag in BLOCKS:
            self.flush()

    def handle_data(self, data: str) -> None:
        if not self.skip:
            self.buf.append(data)

    def flush(self) -> None:
        text = re.sub(r"[\s\u00a0\u200b\u00ad]+", " ", "".join(self.buf)).strip()
        kind, self.buf = self.kind, []
        self.kind = ""
        if not text or BOILERPLATE.match(text):
            return
        # A lone image credit or a stray symbol is not a paragraph.
        if kind == "p" and len(text) < 24 and not re.search(r"[.!?]$", text):
            return
        if self.blocks and self.blocks[-1]["text"] == text:
            return
        self.blocks.append({"t": kind or "p", "text": text})


def blocks_from(html_text: str) -> list[dict[str, str]]:
    parser = Blocks()
    parser.feed(html_text or "")
    parser.close()
    parser.flush()
    return parser.blocks


def plain(blocks: list[dict[str, str]]) -> str:
    return "\n\n".join(b["text"] for b in blocks)


def syllables(word: str) -> int:
    w = re.sub(r"[^a-z]", "", word.lower())
    if not w:
        return 0
    n = len(re.findall(r"[aeiouy]+", w))
    if w.endswith("e") and n > 1 and not w.endswith(("le", "ee", "ye")):
        n -= 1
    return max(1, n)


def reading_level(text: str) -> str:
    """A rough CEFR band from Flesch Reading Ease.

    The Conversation writes for curious adults, so most pieces land at
    B2–C2. The badge is an estimate, shown as one, not a promise.
    """
    sentences = [s for s in re.split(r"[.!?]+(?:\s|$)", text) if s.strip()]
    words = re.findall(r"[A-Za-z][A-Za-z'’-]*", text)
    if len(words) < 40 or not sentences:
        return "B2"
    per_sentence = len(words) / len(sentences)
    per_word = sum(syllables(w) for w in words) / len(words)
    score = 206.835 - 1.015 * per_sentence - 84.6 * per_word
    if score >= 75:
        return "A2"
    if score >= 65:
        return "B1"
    if score >= 55:
        return "B2"
    if score >= 45:
        return "C1"
    return "C2"


def clean(value: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", value or "")).strip()


def get(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
        return response.read()


def entry_article(entry: ET.Element, category: str, label: str) -> dict | None:
    link = entry.find(f"{ATOM}link[@rel='alternate']")
    url = link.get("href", "") if link is not None else ""
    content = entry.findtext(f"{ATOM}content") or ""
    title = clean(entry.findtext(f"{ATOM}title") or "")
    summary = clean(entry.findtext(f"{ATOM}summary") or "")
    published = (entry.findtext(f"{ATOM}published") or "").strip()
    if not url or not title or not content:
        return None

    body = blocks_from(content)
    text = plain(body)
    words = re.findall(r"[A-Za-z][A-Za-z'’-]*", text)
    if len(words) < 120:
        return None

    authors = [clean(a.findtext(f"{ATOM}name") or "") for a in entry.findall(f"{ATOM}author")]
    authors = [a for a in authors if a]
    rights = clean(entry.findtext(f"{ATOM}rights") or "")
    ident = entry.findtext(f"{ATOM}id") or ""
    number = re.search(r"article/(\d+)", ident)
    slug = url.rstrip("/").rsplit("/", 1)[-1]
    article_id = number.group(1) if number else slug

    return {
        "id": article_id,
        "title": title,
        "summary": summary[:420],
        "category": category,
        "categoryName": label,
        "author": "; ".join(authors),
        "published": published,
        "url": url,
        "source": "The Conversation",
        "license": "CC BY-ND 4.0" if "Creative Commons" in rights else "All rights reserved",
        "level": reading_level(text),
        "words": len(words),
        "minutes": max(1, round(len(words) / 200)),
        "body": body,
    }


def fetch_topic(slug: str, label: str) -> list[dict]:
    raw = get(f"https://theconversation.com/us/{slug}/articles.atom")
    root = ET.fromstring(raw)
    out = []
    for entry in root.findall(f"{ATOM}entry")[: PER_TOPIC * 2]:
        article = entry_article(entry, slug, label)
        if article:
            out.append(article)
        if len(out) >= PER_TOPIC:
            break
    return out


def main(argv: list[str]) -> int:
    dry = "--dry" in argv
    articles: list[dict] = []
    seen: set[str] = set()
    failed: list[str] = []

    for slug, label in FEEDS:
        try:
            found = fetch_topic(slug, label)
        except Exception as error:  # noqa: BLE001 — one dead feed must not stop the rest
            failed.append(f"{slug}: {error}")
            continue
        fresh = 0
        for article in found:
            if article["id"] in seen:
                continue
            seen.add(article["id"])
            articles.append(article)
            fresh += 1
        print(f"  {label:<15} {fresh} article(s)")

    if not articles:
        print("No articles fetched; keeping the file already on disk.")
        for line in failed:
            print("  ! " + line)
        return 0

    articles.sort(key=lambda a: a["published"], reverse=True)
    meta = {
        "source": "The Conversation",
        "sourceUrl": "https://theconversation.com/us",
        "license": "CC BY-ND 4.0",
        "licenseUrl": "https://creativecommons.org/licenses/by-nd/4.0/",
        "fetched": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "count": len(articles),
    }
    payload = json.dumps(articles, ensure_ascii=False, separators=(",", ":"))
    payload = payload.replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
    page = (
        "/* assets/data/articles.js — generated by tools/articles.py. Do not edit.\n"
        "   Real articles from The Conversation, republished under CC BY-ND 4.0\n"
        "   with the author, the publication and a link to the original. The text\n"
        "   is kept exactly as published; photographs are not included. */\n"
        "window.VS_ARTICLES_META = " + json.dumps(meta, ensure_ascii=False) + ";\n"
        "window.VS_ARTICLES = " + payload + ";\n"
    )

    print(f"{len(articles)} article(s), {len(page) // 1024} KB")
    for line in failed:
        print("  ! " + line)
    if dry:
        return 0
    OUT.parent.mkdir(parents=True, exist_ok=True)
    temp = OUT.with_suffix(".tmp")
    temp.write_text(page, encoding="utf-8")
    temp.replace(OUT)
    print(f"wrote {OUT.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
