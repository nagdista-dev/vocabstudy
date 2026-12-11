/* core/votube.js — Votube (local YouTube): pasted links in, a channel's
   recent videos out, played inside the app. No account, no API key.
   ------------------------------------------------------------------
   YouTube serves channel RSS at feeds/videos.xml, but that endpoint
   sends no CORS headers, so a browser-direct fetch is impossible.
   The only way in is a public proxy, and only ever with URLs this
   file built itself from a validated id/handle/name — the pasted
   text is never handed to a proxy raw. Proxies run strictly one at
   a time in the order the CONFIG table below is observed to work
   (allorigins raw first — the only endpoint seen succeeding —
   then allorigins' JSON form): sequential keeps one third party
   in the picture at a time and lets a dead proxy fail fast
   instead of racing several.

   Everything here is offline data-shaping except fetchFeed /
   channelAvatar / channelFromVideo / playable. The parse* functions are pure so
   they can be pinned in Node (tools/tests/test_votube.js) with no
   DOM: the feed parser is regex extraction over entry blocks, not
   a DOM walk, because the text is escaped XML (a title can never
   contain a literal closing entry tag) and because there is no
   document to parse into when the app runs from a file.          */
(function () {
  "use strict";

  const UC_RE = /^UC[0-9A-Za-z_-]{22}$/;
  const VIDEO_RE = /^[0-9A-Za-z_-]{11}$/;
  const HOSTS = ["www.youtube.com", "youtube.com", "m.youtube.com", "youtu.be"];
  const CANONICAL_UC_RE = /\/channel\/(UC[0-9A-Za-z_-]{22})(?![0-9A-Za-z_-])/;
  const RSS_UC_RE = /[?&]channel_id=(UC[0-9A-Za-z_-]{22})(?![0-9A-Za-z_-])/;

  /* ── CONFIG — the one table to edit ─────────────────────────────
     Provider chain, in order (see fetchFeed): allorigins raw then
     allorigins' JSON envelope form read YouTube RSS through a
     proxy — RSS is primary (it carries titles + descriptions) and
     raw, the only endpoint seen succeeding (~5s), goes first on a
     10s deadline. Piped (direct, CORS *) is fetchFeed's final
     rescue hop only: real but intermittent (200s and 500s both
     observed), and its channel endpoint has no descriptions.
     Direct YouTube fetches are impossible (the RSS response sends
     no CORS headers). codetabs was removed by owner decision
     (dead: fast 521s, no CORS). To point the app at an owned
     proxy later, add or replace entries HERE only —
     fetchViaProxies/fetchPipedChannel and everything above stay
     unchanged. `json` marks the envelope form whose body is
     { contents: "<the real body>" } and must be unwrapped. */
  const PROXIES = [
    { name: "allorigins-raw", timeoutMs: 10000, build: (u) => "https://api.allorigins.win/raw?url=" + encodeURIComponent(u) },
    { name: "allorigins-get", timeoutMs: 10000, json: true, build: (u) => "https://api.allorigins.win/get?url=" + encodeURIComponent(u) },
  ];
  const PIPED_API = "https://api.piped.private.coffee";
  const PIPED_TIMEOUT_MS = 10000;

  /* Size limits, one home: a feed is ~35KB (parse-level reject past
     200KB in parseFeedText); a channel page is far larger, capped
     at 2MB of text before classification/parsing ever sees it. */
  const MAX_FEED_CHARS = 200 * 1024;
  const MAX_ANY_CHARS = 2000000;
  const MAX_VIDEOS = 15;

  /* ── Handles and bare names ─────────────────────────────────────
     A handle (after the @, on the page or in a pasted link) is
     letters/numbers in any script plus the separators . _ - and
     the middle dot, 3-30 code points, never starting or ending
     with a separator. A bare legacy name is looser: no spaces,
     slashes, query/fragment marks, colons or @, 3-30 characters —
     it names a feeds/videos.xml?user= lookup, nothing more. */
  const HANDLE_SEPS = "._-\u00B7";
  const HANDLE_CHAR_RE = /^[\p{L}\p{N}._\-\u00B7]$/u;

  function validHandle(handle) {
    if (typeof handle !== "string") return false;
    const chars = [...handle];
    if (chars.length < 3 || chars.length > 30) return false;
    if (HANDLE_SEPS.includes(chars[0]) || HANDLE_SEPS.includes(chars[chars.length - 1])) return false;
    return chars.every((c) => HANDLE_CHAR_RE.test(c));
  }

  function validBareName(name) {
    return typeof name === "string" && name.length >= 3 && name.length <= 30 &&
      !/[\s/?&#:@]/.test(name);
  }

  function decodeSegment(segment) {
    try { return decodeURIComponent(segment); } catch (e) { return null; }
  }

  /* ── parseInput ─────────────────────────────────────────────────
     One paste box, four meanings. URLs are judged by the URL
     parser (exact hostname allowlist, https only) rather than by
     substring matching: a lookalike host such as
     youtube.com.evil.example fails the hostname check outright,
     and a javascript: paste fails the scheme check before any
     path logic runs. Scheme-less pastes retry once with https://
     prepended — only when they look URL-shaped (a slash, a known
     host, or a scheme colon), never for a plain bare name. */
  function parseInput(text) {
    if (typeof text !== "string") return null;
    const t = text.trim();
    if (!t || /\s/.test(t)) return null;
    if (UC_RE.test(t)) return { kind: "channelId", id: t };
    if (t.startsWith("@")) {
      const handle = t.slice(1);
      return validHandle(handle) ? { kind: "handle", handle } : null;
    }
    const lower = t.toLowerCase();
    const looksUrl = /^[a-z][a-z0-9+.-]*:/i.test(t) || t.includes("/") ||
      HOSTS.some((h) => lower === h || lower.startsWith(h + "/") || lower.startsWith(h + "?") || lower.startsWith(h + "#"));
    if (!looksUrl) return validBareName(t) ? { kind: "user", name: t } : null;

    let url;
    try {
      url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : "https://" + t);
    } catch (e) { return null; }
    if (url.protocol !== "https:") return null;
    if (!HOSTS.includes(url.hostname)) return null;

    const segments = url.pathname.split("/").filter((s) => s !== "");
    const first = segments[0] || "";

    if (url.hostname === "youtu.be") {
      const id = decodeSegment(first);
      return id && VIDEO_RE.test(id) && segments.length === 1 ? { kind: "video", id } : null;
    }
    if (first === "channel") {
      const id = decodeSegment(segments[1] || "");
      return id && UC_RE.test(id) ? { kind: "channelId", id } : null;
    }
    if (first.startsWith("@")) {
      const handle = decodeSegment(first.slice(1));
      return handle && validHandle(handle) ? { kind: "handle", handle } : null;
    }
    if (first === "c" || first === "user") {
      const name = decodeSegment(segments[1] || "");
      return name && validBareName(name) ? { kind: "user", name } : null;
    }
    if (first === "watch") {
      const id = url.searchParams.get("v") || "";
      return VIDEO_RE.test(id) ? { kind: "video", id } : null;
    }
    if (first === "shorts" || first === "embed") {
      const id = decodeSegment(segments[1] || "");
      return id && VIDEO_RE.test(id) ? { kind: "video", id } : null;
    }
    return null;
  }

  /* ── XML text ───────────────────────────────────────────────────
     Feed text is escaped XML, so a single left-to-right pass over
     the entity references is the whole decoder: &amp; must not be
     re-decoded a second time, which a chain of replaces would do. */
  function decodeEntities(s) {
    return String(s || "").replace(/&(#x[0-9A-Fa-f]+|#[0-9]+|amp|lt|gt|quot|apos);/g, (m, body) => {
      if (body === "amp") return "&";
      if (body === "lt") return "<";
      if (body === "gt") return ">";
      if (body === "quot") return '"';
      if (body === "apos") return "'";
      const cp = body[1] === "x" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10FFFF ? String.fromCodePoint(cp) : m;
    });
  }

  function tagText(block, tag) {
    const m = new RegExp("<" + tag + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + tag + ">").exec(block);
    if (!m) return "";
    let inner = m[1].trim();
    if (inner.startsWith("<![CDATA[") && inner.endsWith("]]>")) inner = inner.slice(9, -3);
    return decodeEntities(inner).trim();
  }

  /* The feed-level yt:channelId element carries the id with its UC
     prefix stripped, so it can never be trusted on its own. The
     channel's full id lives in the author uri
     (https://www.youtube.com/channel/UC...) and in each entry's
     yt:channelId. A feed-level value is accepted only when it
     already is a full UC id — and only after both real sources. */
  function feedChannelId(head, firstEntry) {
    const author = /<author(?:\s[^>]*)?>([\s\S]*?)<\/author>/.exec(head);
    if (author) {
      const uri = tagText(author[1], "uri");
      const m = /\/channel\/(UC[0-9A-Za-z_-]{22})(?![0-9A-Za-z_-])/.exec(uri);
      if (m && UC_RE.test(m[1])) return m[1];
    }
    if (firstEntry) {
      const entryId = tagText(firstEntry, "yt:channelId");
      if (UC_RE.test(entryId)) return entryId;
    }
    const feedId = tagText(head, "yt:channelId");
    return UC_RE.test(feedId) ? feedId : "";
  }

  function entryLink(block) {
    const links = block.match(/<link\b[^>]*>/g) || [];
    for (const tag of links) {
      const hrefM = /\bhref="([^"]*)"/.exec(tag);
      if (!hrefM) continue;
      const href = decodeEntities(hrefM[1]);
      if (href.includes("/shorts/") || href.includes("watch?v=")) return href;
    }
    return "";
  }

  /* ── parseFeedText ──────────────────────────────────────────────
     Pure. Entries are cut out with a non-greedy block match — safe
     because escaped titles cannot contain a literal closing tag.
     An entry whose id fails the video-id shape is dropped; if no
     valid entry (or no valid channel id) survives, the whole feed
     is rejected, so a proxy error page can never pose as a feed.
     Each video carries its media:description (always a string,
     "" when the feed has none), decoded exactly like titles and
     sliced to 2000 chars: descriptions can be long and sometimes
     hold useful links for the learner, but the full text lives on
     YouTube — the cached copy only needs to be welcoming, not
     complete, and the cap keeps a feed from bloating the store. */
  function parseFeedText(text) {
    if (typeof text !== "string" || text.length > MAX_FEED_CHARS) return null;
    const blocks = [...text.matchAll(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/g)].map((m) => m[1]);
    if (!blocks.length) return null;

    const videos = [];
    for (const block of blocks) {
      if (videos.length >= MAX_VIDEOS) break;
      let id = tagText(block, "yt:videoId");
      const href = entryLink(block);
      if (!VIDEO_RE.test(id)) {
        const fromHref = /[?&]v=([0-9A-Za-z_-]{11})(?![0-9A-Za-z_-])/.exec(href) ||
          /\/shorts\/([0-9A-Za-z_-]{11})(?![0-9A-Za-z_-])/.exec(href);
        id = fromHref ? fromHref[1] : "";
      }
      if (!VIDEO_RE.test(id)) continue;
      if (videos.some((v) => v.id === id)) continue;
      videos.push({
        id,
        title: tagText(block, "title"),
        description: tagText(block, "media:description").slice(0, 2000),
        published: tagText(block, "published"),
        short: href.includes("/shorts/"),
      });
    }
    if (!videos.length) return null;

    const head = text.slice(0, text.indexOf("<entry"));
    const channelId = feedChannelId(head, blocks[0]);
    if (!UC_RE.test(channelId)) return null;

    let title = tagText(head, "title");
    if (!title) {
      const author = /<author(?:\s[^>]*)?>([\s\S]*?)<\/author>/.exec(head);
      if (author) title = tagText(author[1], "name");
    }
    return { channelId, title, videos };
  }

  /* ── Channel avatar ─────────────────────────────────────────────
     The RSS feed carries no channel image at all (no icon/logo, no
     yt3 URLs — verified); the avatar lives on the channel page:
     the og:image meta, or the first avatar thumbnails URL in the
     page JSON (the two are the same image). Only yt3 hosts are
     trusted, https only, bounded length — a page scraped through a
     proxy must never be able to point the app's <img> anywhere
     else. "" means "no usable avatar found". */
  const AVATAR_RE = /^https:\/\/(yt3\.googleusercontent\.com|yt3\.ggpht\.com)\/[^\s"']+$/;

  function validAvatarUrl(url) {
    return typeof url === "string" && url.length <= 600 && AVATAR_RE.test(url) ? url : "";
  }

  function extractAvatar(text) {
    for (const m of text.matchAll(/<meta\b[^>]*>/g)) {
      const tag = m[0];
      if (!/\bproperty="og:image"/.test(tag)) continue;
      const contentM = /\bcontent="([^"]*)"/.exec(tag);
      return contentM ? validAvatarUrl(contentM[1]) : "";
    }
    const jsonM = /"avatar"\s*:\s*\{\s*"thumbnails"\s*:\s*\[\s*\{\s*"url"\s*:\s*"(https:\/\/yt3[^"\s]+)"/.exec(text);
    return jsonM ? validAvatarUrl(jsonM[1]) : "";
  }

  /* ── parseChannelPage ───────────────────────────────────────────
     A channel page names its own channel twice: the canonical
     link (/channel/UC...) and the RSS alternate link
     (feeds/videos.xml?channel_id=UC...). When both are present
     they must agree — a page scraped through a proxy can carry a
     related channel's metadata, and the JSON blobs in the page
     name dozens of channels that are not this one, so embedded
     JSON occurrences are never read for the id. (The JSON avatar
     above is the one exception: it is the channel's own picture,
     taken only when the id itself checked out.) → {id, avatar}. */
  function parseChannelPage(text) {
    if (typeof text !== "string" || !text) return null;
    let canonical = "";
    let rss = "";
    for (const m of text.matchAll(/<link\b[^>]*>/g)) {
      const tag = m[0];
      const hrefM = /\bhref="([^"]*)"/.exec(tag);
      if (!hrefM) continue;
      const href = hrefM[1];
      if (!canonical && /\brel="canonical"/.test(tag)) {
        const uc = CANONICAL_UC_RE.exec(href);
        if (uc) canonical = uc[1];
      }
      if (!rss && href.includes("feeds/videos.xml")) {
        const uc = RSS_UC_RE.exec(href);
        if (uc) rss = uc[1];
      }
    }
    if (canonical && rss && canonical !== rss) return null;
    const id = canonical || rss;
    if (!UC_RE.test(id)) return null;
    return { id, avatar: extractAvatar(text) };
  }

  /* ── classifyBody ───────────────────────────────────────────────
     What IS this proxy body? The one question the error policy
     needs, kept pure so it can be pinned in Node. Order matters:
     a real feed or channel page first (they can contain almost any
     other string), then the ONLY notfound signal — YouTube's own
     404 page text. A tiny error body is NOT a notfound: proxy
     outages arrive exactly like that ("error code: 522", 16
     bytes) and misreading them as a missing channel is the
     false-404 bug this classification exists to prevent. */
  function classifyBody(text) {
    if (typeof text !== "string" || !text) return "unknown";
    if (text.includes("<feed") && text.includes("<entry")) return "feed";
    for (const m of text.matchAll(/<link\b[^>]*>/g)) {
      const tag = m[0];
      const hrefM = /\bhref="([^"]*)"/.exec(tag);
      if (!hrefM) continue;
      if (/\brel="canonical"/.test(tag) &&
          /youtube\.com\/(channel\/UC[0-9A-Za-z_-]{22}(?![0-9A-Za-z_-])|@[^"/]+)/.test(hrefM[1])) return "page";
      if (hrefM[1].includes("feeds/videos.xml") && RSS_UC_RE.test(hrefM[1])) return "page";
    }
    if (/Error 404 \(Not Found\)/i.test(text)) return "notfound";
    if (/error code: 5\d\d/.test(text) || text.trimStart().startsWith('{"error"')) return "proxy-error";
    return "unknown";
  }

  /* ── parsePipedChannel ──────────────────────────────────────────
     The rescue provider's channel JSON → the same channel/videos
     shape the RSS path produces, so fetchFeed and the store see
     one form. Mapping, defensively (every field may be missing or
     mistyped — parse failures are null, never throws):
       channel.id    UC id, UC_RE or the whole answer is null
       channel.title name, non-empty trim, sliced 200
       channel.avatar avatarUrl rewritten (below) or ""
       channel.handle first stream's uploaderUrl @capture, else a
                     top-level handle field if one appears, else ""
       videos        relatedStreams capped at 15, each needing a
                     valid id (watch?v= / shorts/ URL) and a title
                     (sliced 300). published from numeric uploaded
                     (unix ms) or an ISO uploadedDate, else "".
                     short from the /shorts/ URL form. duration
                     kept as integer seconds only in (0, 43200],
                     the key omitted otherwise. description is ""
                     always — the channel endpoint carries none. */
  function parsePipedChannel(text) {
    if (typeof text !== "string" || !text || text.length > MAX_ANY_CHARS) return null;
    let d;
    try { d = JSON.parse(text); } catch (e) { return null; }
    if (!d || typeof d !== "object" || Array.isArray(d)) return null;
    const id = typeof d.id === "string" ? d.id : "";
    if (!UC_RE.test(id)) return null;
    const title = typeof d.name === "string" ? d.name.trim().slice(0, 200) : "";
    if (!title) return null;
    if (!Array.isArray(d.relatedStreams)) return null;

    /* The avatar URL points at Piped's own image proxy; rewrite it
       onto YouTube's yt3 host so displaying the picture never
       depends on that proxy being up. Only the exact proxy prefix
       plus a sane token shape is trusted — anything else is "". */
    let avatar = "";
    const AVATAR_PREFIX = "https://proxy.piped.private.coffee/";
    if (typeof d.avatarUrl === "string" && d.avatarUrl.startsWith(AVATAR_PREFIX)) {
      const token = d.avatarUrl.slice(AVATAR_PREFIX.length);
      if (token.length <= 500 && /^[A-Za-z0-9_\-\.=%~]+$/.test(token)) {
        avatar = "https://yt3.googleusercontent.com/" + token;
      }
    }

    let handle = "";
    const firstStream = d.relatedStreams[0];
    if (firstStream && typeof firstStream === "object" && typeof firstStream.uploaderUrl === "string") {
      const m = /@([\p{L}\p{N}._-]+)/u.exec(firstStream.uploaderUrl);
      if (m && validHandle(m[1])) handle = m[1];
    }
    if (!handle && typeof d.handle === "string") {
      const h = d.handle.trim().replace(/^@/, "");
      if (validHandle(h)) handle = h;
    }

    const videos = [];
    const seen = new Set();
    for (const s of d.relatedStreams) {
      if (videos.length >= MAX_VIDEOS) break;
      if (!s || typeof s !== "object") continue;
      const url = typeof s.url === "string" ? s.url : "";
      const idm = /[?&]v=([0-9A-Za-z_-]{11})(?![0-9A-Za-z_-])/.exec(url) ||
        /\/shorts\/([0-9A-Za-z_-]{11})(?![0-9A-Za-z_-])/.exec(url);
      if (!idm || seen.has(idm[1])) continue;
      const sTitle = typeof s.title === "string" ? s.title.trim().slice(0, 300) : "";
      if (!sTitle) continue;
      seen.add(idm[1]);
      let published = "";
      if (typeof s.uploaded === "number" && Number.isFinite(s.uploaded) && s.uploaded > 0) {
        const dt = new Date(s.uploaded);
        if (!Number.isNaN(dt.getTime())) published = dt.toISOString();
      } else if (typeof s.uploadedDate === "string") {
        const t = Date.parse(s.uploadedDate);
        if (Number.isFinite(t)) published = new Date(t).toISOString();
      }
      const video = {
        id: idm[1],
        title: sTitle,
        published,
        short: url.includes("/shorts/"),
        description: "",
      };
      if (typeof s.duration === "number" && Number.isFinite(s.duration) &&
          s.duration > 0 && s.duration <= 43200) {
        video.duration = Math.floor(s.duration);
      }
      videos.push(video);
    }
    if (!videos.length) return null;
    return { channel: { id, title, handle, avatar }, videos };
  }

  /* ── URL builders ───────────────────────────────────────────────
     Every id is validated before it becomes a URL, so a builder
     can never mint a link to somewhere the caller did not mean.
     Invalid ids build the empty string, which renders nothing. */
  function watchUrl(videoId) {
    return VIDEO_RE.test(videoId || "") ? "https://www.youtube.com/watch?v=" + videoId : "";
  }

  function embedUrl(videoId) {
    return VIDEO_RE.test(videoId || "") ? "https://www.youtube-nocookie.com/embed/" + videoId : "";
  }

  function thumbUrl(videoId) {
    return VIDEO_RE.test(videoId || "") ? "https://i1.ytimg.com/vi/" + videoId + "/hqdefault.jpg" : "";
  }

  /* ── Fetching through the proxies ───────────────────────────────
     One fetch helper with one home (fetchViaProxies below), driven
     by the CONFIG table at the top of the file. Each attempt gets
     its own AbortController deadline (a manual controller, not the
     timeout-signal helper, so older Safari without it still
     works). Only URLs built above are ever proxied. */

  function offlineNow() {
    return typeof navigator !== "undefined" && navigator.onLine === false;
  }

  function codedError(code, message) {
    const err = new Error(message);
    err.code = code;
    return err;
  }

  async function fetchOnce(url, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { signal: controller.signal, credentials: "omit", cache: "no-store" });
    } finally {
      clearTimeout(timer);
    }
  }

  /* Try each proxy in CONFIG order for one app-built target URL.
     Resolves {text, proxy} on the first body `accept` (default:
     anything not classified proxy-error, size-capped) takes;
     every attempt — success, proxy-error body, YouTube 404 page,
     timeout, network failure — is recorded as {proxy, kind} into
     `sink` when one is given, so callers make ONE error decision
     from the whole strategy's evidence instead of guessing per
     hop. Rejects with a coded Error carrying `.attempts` when no
     proxy yields an acceptable body. Kinds: the classifyBody
     verdict for bodies, plus "timeout" / "network" / "offline"
     for attempts that never produced one. */
  async function fetchViaProxies(targetUrl, accept, sink) {
    const attempts = [];
    const record = (proxy, kind) => {
      const entry = { proxy: proxy.name, kind };
      attempts.push(entry);
      if (sink) sink.push(entry);
    };
    for (const proxy of PROXIES) {
      let resp;
      try {
        resp = await fetchOnce(proxy.build(targetUrl), proxy.timeoutMs);
      } catch (e) {
        record(proxy, e && e.name === "TypeError" && offlineNow() ? "offline"
          : (e && (e.name === "AbortError" || e.name === "TimeoutError") ? "timeout" : "network"));
        continue;
      }
      let body = "";
      try { body = await resp.text(); } catch (e) { record(proxy, "network"); continue; }
      let text = body;
      if (proxy.json && resp.ok) {
        try {
          const data = JSON.parse(body);
          text = data && typeof data.contents === "string" ? data.contents : "";
        } catch (e) { text = ""; }
      }
      if (!resp.ok || !text || text.length > MAX_ANY_CHARS) {
        record(proxy, classifyBody(text || body));
        continue;
      }
      const kind = classifyBody(text);
      record(proxy, kind);
      if (accept ? !accept(text) : kind === "proxy-error") continue;
      return { text, proxy: proxy.name };
    }
    const err = codedError("failed", "votube: every proxy failed for this URL");
    err.attempts = attempts;
    throw err;
  }

  /* The attempts sink is threaded through every hop of one
     fetchFeed call so its single error decision sees all evidence,
     and two overlapping lookups never share one. A hop whose
     proxies all failed resolves null — the strategy continues to
     the next hop; the sink already holds the classifications. */
  async function fetchFeedByChannelId(channelId, sink) {
    try {
      const { text } = await fetchViaProxies(
        "https://www.youtube.com/feeds/videos.xml?channel_id=" + channelId,
        (t) => parseFeedText(t) !== null,
        sink);
      return parseFeedText(text);
    } catch (e) { return null; }
  }

  async function fetchFeedByUser(name, sink) {
    try {
      const { text } = await fetchViaProxies(
        "https://www.youtube.com/feeds/videos.xml?user=" + encodeURIComponent(name),
        (t) => parseFeedText(t) !== null,
        sink);
      return parseFeedText(text);
    } catch (e) { return null; }
  }

  async function fetchChannelPage(pageUrl, sink) {
    try {
      const { text } = await fetchViaProxies(
        pageUrl,
        (t) => parseChannelPage(t) !== null,
        sink);
      return parseChannelPage(text);
    } catch (e) { return null; }
  }

  /* One direct Piped attempt (CORS *, so no proxy), recording into
     the same attempts sink fetchFeed decides from: HTTP 404 is a
     notfound attempt; 5xx/other failures are proxy-error attempts.
     Callers validate the ref first — the component below is built
     from a validated UC id / handle / name only. */
  function pipedChannelUrl(ref) {
    const comp = ref.kind === "channelId" ? ref.id
      : (ref.kind === "handle" ? "@" + ref.handle : ref.name);
    return PIPED_API + "/channel/" + encodeURIComponent(comp);
  }

  async function fetchPipedChannel(ref, sink) {
    const record = (kind) => { if (sink) sink.push({ proxy: "piped", kind }); };
    let resp;
    try {
      resp = await fetchOnce(pipedChannelUrl(ref), PIPED_TIMEOUT_MS);
    } catch (e) {
      record(e && e.name === "TypeError" && offlineNow() ? "offline"
        : (e && (e.name === "AbortError" || e.name === "TimeoutError") ? "timeout" : "network"));
      return null;
    }
    let body = "";
    try { body = await resp.text(); } catch (e) { record("network"); return null; }
    if (!resp.ok) {
      record(resp.status === 404 ? "notfound" : "proxy-error");
      return null;
    }
    const parsed = parsePipedChannel(body);
    record(parsed ? "feed" : classifyBody(body));
    return parsed;
  }

  function channelPageUrl(ref) {
    if (ref.kind === "channelId") return "https://www.youtube.com/channel/" + ref.id;
    if (ref.kind === "handle") return "https://www.youtube.com/@" + encodeURIComponent(ref.handle);
    return "https://www.youtube.com/user/" + encodeURIComponent(ref.name);
  }

  /* Best-effort channel picture for a ref whose record has none.
     Piped first (one direct call — its avatar rewrite lands on the
     yt3 host either way): for a channelId ref the piped answer
     must name that very channel, else it is skipped. Then the
     channel page via proxies (app-built URL only) and its
     og:image. "" on any failure — an avatar is decoration, never
     a reason to fail a lookup. */
  async function channelAvatar(ref) {
    if (!ref || !["channelId", "handle", "user"].includes(ref.kind)) return "";
    if (ref.kind === "channelId" && !UC_RE.test(ref.id || "")) return "";
    if (ref.kind === "handle" && !validHandle(ref.handle || "")) return "";
    if (ref.kind === "user" && !validBareName(ref.name || "")) return "";
    const piped = await fetchPipedChannel(ref, null);
    if (piped && piped.channel.avatar &&
        (ref.kind !== "channelId" || piped.channel.id === ref.id)) {
      return piped.channel.avatar;
    }
    const page = await fetchChannelPage(channelPageUrl(ref), null);
    if (!page) return "";
    if (ref.kind === "channelId" && page.id !== ref.id) return "";
    return page.avatar || "";
  }

  /* ── fetchFeed ──────────────────────────────────────────────────
     channelId ref: RSS straight by id. Handle/user ref: the
     legacy user feed first (it works for old vanity names and
     answers in one hop); when it fails, the channel page itself
     is fetched — its canonical/RSS links give the UC id and its
     og:image the avatar — then RSS by id. When every RSS hop has
     failed, one direct Piped call is the final rescue hop (real
     but intermittent; RSS stays primary because it alone carries
     descriptions).
     Error policy, decided ONCE from every attempt's classification
     across all hops: "notfound" only when at least one attempt
     happened and every attempt was YouTube's own 404 page. Any
     proxy-error, unknown, timeout or network attempt means the
     evidence is "the proxies are sick, ask again" → "failed"
     (retryable) — never "channel not found" on a proxy outage.
     That distinction is the false-404 fix: the old rule (any small
     unparseable body = notfound) reported every Cloudflare 522 as
     a missing channel. Offline upfront stays its own code. */
  async function fetchFeed(ref) {
    if (!ref || !["channelId", "handle", "user"].includes(ref.kind)) {
      throw codedError("failed", "votube: nothing to fetch");
    }
    if (ref.kind === "channelId" && !UC_RE.test(ref.id || "")) {
      throw codedError("failed", "votube: bad channel id");
    }
    if (ref.kind === "handle" && !validHandle(ref.handle || "")) {
      throw codedError("failed", "votube: bad handle");
    }
    if (ref.kind === "user" && !validBareName(ref.name || "")) {
      throw codedError("failed", "votube: bad channel name");
    }
    if (offlineNow()) throw codedError("offline", "votube: offline");

    const attempts = [];
    let parsed = null;
    let handle = "";
    let avatar = "";
    if (ref.kind === "channelId") {
      parsed = await fetchFeedByChannelId(ref.id, attempts);
      if (parsed && parsed.channelId !== ref.id) parsed = null;
    } else if (ref.kind === "handle") {
      handle = ref.handle;
      parsed = await fetchFeedByUser(ref.handle, attempts);
      if (!parsed) {
        const page = await fetchChannelPage(channelPageUrl(ref), attempts);
        if (page) {
          avatar = page.avatar;
          parsed = await fetchFeedByChannelId(page.id, attempts);
        }
      }
    } else {
      parsed = await fetchFeedByUser(ref.name, attempts);
      if (!parsed) {
        const page = await fetchChannelPage(channelPageUrl(ref), attempts);
        if (page) {
          avatar = page.avatar;
          parsed = await fetchFeedByChannelId(page.id, attempts);
        }
      }
    }

    if (!parsed) {
      const rescue = await fetchPipedChannel(ref, attempts);
      if (rescue && (ref.kind !== "channelId" || rescue.channel.id === ref.id)) {
        parsed = { channelId: rescue.channel.id, title: rescue.channel.title, videos: rescue.videos };
        if (!handle) handle = rescue.channel.handle;
        if (!avatar) avatar = rescue.channel.avatar;
      }
    }

    if (!parsed) {
      if (offlineNow() || attempts.some((a) => a.kind === "offline")) {
        throw codedError("offline", "votube: offline");
      }
      if (attempts.length > 0 && attempts.every((a) => a.kind === "notfound")) {
        throw codedError("notfound", "votube: channel not found");
      }
      throw codedError("failed", "votube: could not load the channel feed");
    }

    let title = parsed.title || "";
    if (!title && ref.kind === "handle") title = "@" + ref.handle;
    if (!title && ref.kind === "user") title = ref.name;
    if (!title) title = parsed.channelId;
    return {
      channel: { id: parsed.channelId, title, handle, avatar },
      videos: parsed.videos,
    };
  }

  /* ── oEmbed: CORS-ok direct, no proxy ───────────────────────────
     200 means embeddable and names the author; 401 means the
     owner disabled embedding; 404 means no such video. */
  async function fetchOEmbed(videoId) {
    const url = "https://www.youtube.com/oembed?url=" +
      encodeURIComponent(watchUrl(videoId)) + "&format=json";
    return fetchOnce(url, 10000);
  }

  async function channelFromVideo(videoId) {
    if (!VIDEO_RE.test(videoId || "")) return null;
    try {
      const resp = await fetchOEmbed(videoId);
      if (!resp.ok) return null;
      const data = await resp.json();
      if (!data || typeof data !== "object") return null;
      let handle = "";
      if (typeof data.author_url === "string") {
        const parsed = parseInput(data.author_url);
        if (parsed && parsed.kind === "handle") handle = parsed.handle;
      }
      const title = typeof data.author_name === "string" ? data.author_name : "";
      return handle || title ? { handle, title } : null;
    } catch (e) {
      return null;
    }
  }

  async function playable(videoId) {
    if (!VIDEO_RE.test(videoId || "")) return false;
    try {
      const resp = await fetchOEmbed(videoId);
      if (resp.status === 200) return true;
      if (resp.status === 401 || resp.status === 404) return false;
      return null;
    } catch (e) {
      return null;
    }
  }

  /* ── refForChannel ──────────────────────────────────────────────
     The fetchFeed ref for a stored channel, derived from its id
     alone — the id is the single source of truth, so no extra
     stored field can drift out of step with it. A pending id
     (p@handle / p~name, saved instantly before the network answer
     arrives) maps back to the handle/user ref it was pasted from;
     anything else is not a channel id this app stores. */
  function refForChannel(channel) {
    const id = channel && typeof channel.id === "string" ? channel.id : "";
    if (UC_RE.test(id)) return { kind: "channelId", id };
    if (id.startsWith("p@") && id.length > 2) return { kind: "handle", handle: id.slice(2) };
    if (id.startsWith("p~") && id.length > 2) return { kind: "user", name: id.slice(2) };
    return null;
  }

  /* The online switch lives in Settings (core/store.js): true is
     on, "ask" is undecided (the view asks once), anything else is
     off. Read at call time so a Settings change applies at once. */
  function votubeSetting() {
    try {
      const s = VS.store.settings();
      return s ? s.votubeOnline : undefined;
    } catch (e) {
      return undefined;
    }
  }

  VS.votube = {
    parseInput,
    parseFeedText,
    parseChannelPage,
    fetchFeed,
    channelFromVideo,
    playable,
    enabled: () => votubeSetting() === true,
    undecided: () => votubeSetting() === "ask",
    thumbUrl,
    watchUrl,
    embedUrl,
    refForChannel,
    classifyBody,
    channelAvatar,
    parsePipedChannel,
  };
})();
