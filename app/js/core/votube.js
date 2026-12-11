/* core/votube.js — Votube (local YouTube): pasted links in, a channel's
   recent videos out, played inside the app. No account, no API key.
   ------------------------------------------------------------------
   YouTube serves channel RSS at feeds/videos.xml, but that endpoint
   sends no CORS headers, so a browser-direct fetch is impossible.
   The only way in is the owner's worker (workers/votube, CONFIG
   below) — by design there is no other reader and no fallback:
   every URL is built here from a validated id/handle/name, never
   from the pasted text raw, and the worker re-validates before
   fetching anything.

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

  /* ── CONFIG — the one reader ────────────────────────────────────
     Worker-only by design (owner decision — no middlemen): the
     deployed worker URL lives in VS.votube.CONFIG.workerUrl at
     the bottom of this file, and fetchViaWorker below is the
     single transport. To change the reader, change that one line
     or redeploy workers/votube; there is no fallback chain. */
  const WORKER_TIMEOUT_MS = 10000;

  /* Size limits, one home: a feed is ~35KB, rejected past 200KB
     in parseFeedText — the one size gate the app needs, since the
     worker caps upstream bodies itself and channel answers are
     a few bytes of JSON. */
  const MAX_FEED_CHARS = 200 * 1024;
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

  /* ── parseWorkerChannel ─────────────────────────────────────────
     The worker's /channel answer: {id, avatar} JSON extracted
     server-side from the channel page (the HTML itself never
     crosses to the app). Pure and defensive — the worker already
     validates, and the app re-validates anyway (defense in depth:
     the avatar must be an https yt3 URL, bounded length, or it
     becomes "", never an arbitrary <img> source). → {id, avatar}. */
  const AVATAR_RE = /^https:\/\/(yt3\.googleusercontent\.com|yt3\.ggpht\.com)\/[^\s"']+$/;

  function parseWorkerChannel(text) {
    if (typeof text !== "string" || !text) return null;
    let d;
    try { d = JSON.parse(text); } catch (e) { return null; }
    if (!d || typeof d !== "object" || Array.isArray(d)) return null;
    if (typeof d.id !== "string" || !UC_RE.test(d.id)) return null;
    const avatar = typeof d.avatar === "string" && d.avatar.length <= 600 && AVATAR_RE.test(d.avatar)
      ? d.avatar : "";
    return { id: d.id, avatar };
  }

  /* ── parseResolve ───────────────────────────────────────────────
     The worker /resolve answer: {id, title, handle, avatar} from
     the official Data API consolidation. Same defensive shape as
     parseWorkerChannel, plus title/handle carried through. The
     handle is re-validated loosely (ASCII charset — the worker
     already validates; this is belt-and-braces for display). */
  function parseResolve(text) {
    if (typeof text !== "string" || !text) return null;
    let d;
    try { d = JSON.parse(text); } catch (e) { return null; }
    if (!d || typeof d !== "object" || Array.isArray(d)) return null;
    if (typeof d.id !== "string" || !UC_RE.test(d.id)) return null;
    const title = typeof d.title === "string" ? d.title.trim().slice(0, 200) : "";
    const rawHandle = typeof d.handle === "string" ? d.handle.trim().replace(/^@/, "") : "";
    const handle = /^[A-Za-z0-9._-]{3,30}$/.test(rawHandle) ? rawHandle : "";
    const avatar = typeof d.avatar === "string" && d.avatar.length <= 600 && AVATAR_RE.test(d.avatar)
      ? d.avatar : "";
    return { id: d.id, title, handle, avatar };
  }

  /* ── classifyBody ───────────────────────────────────────────────
     What IS this worker body? The one question the error policy
     needs, kept pure so it can be pinned in Node. Order matters:
     a real feed first (it can contain almost any other string),
     then the ONLY notfound signal — YouTube's own 404 page text.
     A tiny error body is NOT a notfound: outages arrive exactly
     like that ("error code: 522", 16 bytes) and misreading them
     as a missing channel is the false-404 bug this classification
     exists to prevent. Channel answers are JSON, gated by
     parseWorkerChannel, not by classification. */
  function classifyBody(text) {
    if (typeof text !== "string" || !text) return "unknown";
    if (text.includes("<feed") && text.includes("<entry")) return "feed";
    if (/Error 404 \(Not Found\)/i.test(text)) return "notfound";
    if (/error code: 5\d\d/.test(text) || text.trimStart().startsWith('{"error"')) return "proxy-error";
    return "unknown";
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

  /* ── Fetching via the worker ────────────────────────────────────
     One fetch helper with one home (fetchViaWorker below), the
     single transport. Each attempt gets its own AbortController
     deadline (a manual controller, not the timeout-signal
     helper, so older Safari without it still works). Only paths
     built above are ever requested. */

  function offlineNow() {
    return typeof navigator !== "undefined" && navigator.onLine === false;
  }

  /* The deployment knob (VS.votube.CONFIG.workerUrl, set at the
     bottom of this file): normalized on every read — trimmed, no
     trailing slash. It names the one reader this app has; see
     the CONFIG comment at the export for the full story. */
  function workerBase() {
    try {
      const raw = VS.votube && VS.votube.CONFIG && typeof VS.votube.CONFIG.workerUrl === "string"
        ? VS.votube.CONFIG.workerUrl : "";
      return raw.trim().replace(/\/+$/, "");
    } catch (e) { return ""; }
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

  /* The single transport: one worker attempt per hop, same
     attempts-sink contract the error policy reads. The worker
     passes YouTube's status through, so 404 here means YouTube
     said 404 — a notfound attempt; 429 is a quota attempt (the
     worker's own daily free quota — fetchFeed surfaces it as its
     "quota" code); any other !ok is a proxy-error attempt. OK
     bodies go through the classifyBody gate + callers' parsers. */
  async function fetchViaWorker(path, accept, sink) {
    const attempt = { proxy: "worker" };
    const fail = (kind) => {
      attempt.kind = kind;
      if (sink) sink.push(attempt);
      const err = codedError("failed", "votube: worker request failed");
      err.attempts = [attempt];
      return err;
    };
    let resp;
    try {
      resp = await fetchOnce(workerBase() + path, WORKER_TIMEOUT_MS);
    } catch (e) {
      throw fail(e && e.name === "TypeError" && offlineNow() ? "offline"
        : (e && (e.name === "AbortError" || e.name === "TimeoutError") ? "timeout" : "network"));
    }
    let body = "";
    try { body = await resp.text(); } catch (e) { throw fail("network"); }
    if (!resp.ok) throw fail(resp.status === 404 ? "notfound"
      : (resp.status === 429 ? "quota" : "proxy-error"));
    attempt.kind = classifyBody(body);
    if (sink) sink.push(attempt);
    if (accept && !accept(body)) {
      const err = codedError("failed", "votube: worker body rejected by parser");
      err.attempts = [attempt];
      throw err;
    }
    return { text: body, proxy: "worker" };
  }

  /* The attempts sink is threaded through every hop of one
     fetchFeed call so its single error decision sees all evidence,
     and two overlapping lookups never share one. A failed hop
     resolves null — the strategy continues to the next hop; the
     sink already holds the classification. */
  async function fetchFeedByChannelId(channelId, sink) {
    try {
      const { text } = await fetchViaWorker(
        "/feed?id=" + encodeURIComponent(channelId),
        (t) => parseFeedText(t) !== null, sink);
      return parseFeedText(text);
    } catch (e) { return null; }
  }

  async function fetchResolve(ref, sink) {
    try {
      const { text } = await fetchViaWorker(
        workerResolvePath(ref),
        (t) => parseResolve(t) !== null, sink);
      return parseResolve(text);
    } catch (e) { return null; }
  }

  function workerResolvePath(ref) {
    if (ref.kind === "channelId") return "/resolve?id=" + encodeURIComponent(ref.id);
    if (ref.kind === "handle") return "/resolve?handle=" + encodeURIComponent("@" + ref.handle);
    return "/resolve?handle=" + encodeURIComponent("@" + ref.name);
  }

  async function fetchChannelPage(ref, sink) {
    try {
      const { text } = await fetchViaWorker(
        workerChannelPath(ref),
        (t) => parseWorkerChannel(t) !== null, sink);
      return parseWorkerChannel(text);
    } catch (e) { return null; }
  }

  /* A legacy user-kind ref resolves as a handle: the bare vanity
     name usually IS the channel's handle, and handles are unique
     — the page's canonical id is authoritative either way, and a
     name that is not the handle simply 404s (honest notfound).
     (Bare-name RSS feeds were deleted instead: live-verified to
     resolve to a different channel sharing the display name.) */
  function workerChannelPath(ref) {
    if (ref.kind === "channelId") return "/channel?id=" + encodeURIComponent(ref.id);
    if (ref.kind === "handle") return "/channel?handle=" + encodeURIComponent("@" + ref.handle);
    return "/channel?handle=" + encodeURIComponent("@" + ref.name);
  }

  /* Best-effort channel picture for a ref whose record has none.
     The worker /resolve answer first (official API thumbnail);
     on transport failure — or a resolve answer naming a different
     channel than a channelId ref asked for — the /channel page
     hop. "" on any failure — an avatar is decoration, never a
     reason to fail a lookup. */
  async function channelAvatar(ref) {
    if (!ref || !["channelId", "handle", "user"].includes(ref.kind)) return "";
    if (ref.kind === "channelId" && !UC_RE.test(ref.id || "")) return "";
    if (ref.kind === "handle" && !validHandle(ref.handle || "")) return "";
    if (ref.kind === "user" && !validBareName(ref.name || "")) return "";
    const resolved = await fetchResolve(ref, null);
    if (resolved && resolved.avatar &&
        (ref.kind !== "channelId" || resolved.id === ref.id)) {
      return resolved.avatar;
    }
    const page = await fetchChannelPage(ref, null);
    if (!page) return "";
    if (ref.kind === "channelId" && page.id !== ref.id) return "";
    return page.avatar || "";
  }

  /* ── fetchFeed ──────────────────────────────────────────────────
     channelId ref: RSS straight by id. Handle/user ref: resolve
     first via the worker's official-API /resolve (page fetches
     from cloud egress hit YouTube's consent wall; the API does
     not) → RSS by id. On ANY /resolve failure (transport, 503,
     or 404) the /channel page hop engages as fallback — a
     deployed worker may predate /resolve (unknown-path 404),
     and the page canonical is equally authoritative; only a
     page 404 then concludes notfound. (The bare-name user feed was deleted:
     live-verified to sometimes return a different channel that
     merely shares the display name.) Every hop goes to the
     worker and nowhere else.
     Error policy, decided ONCE from every attempt's classification
     across all hops: "offline" when offline; "quota" when the
     worker answered 429 (its daily free quota — the UI shows a
     busy message); "notfound" only when at least one attempt
     happened and every attempt was classified notfound (worker
     404 / YouTube's own 404 page); anything else — worker 5xx/403,
     unknown, timeout, network — is "failed" (retryable). A 404
     must be genuine evidence, never an outage in disguise: that
     distinction is the false-404 fix. */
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
    } else {
      if (ref.kind === "handle") handle = ref.handle;
      const resolved = await fetchResolve(ref, attempts);
      if (resolved) {
        if (!handle) handle = resolved.handle || "";
        avatar = resolved.avatar || "";
        parsed = await fetchFeedByChannelId(resolved.id, attempts);
        if (parsed && !parsed.title && resolved.title) parsed.title = resolved.title;
      } else {
        /* Any resolve failure — transport OR 404 — falls through to
           the page hop: a deployed worker may predate /resolve
           (unknown-path 404), and a page canonical is equally
           authoritative. Only when the page also answers notfound
           does the final policy conclude notfound. */
        const page = await fetchChannelPage(ref, attempts);
        if (page) {
          avatar = page.avatar;
          parsed = await fetchFeedByChannelId(page.id, attempts);
        }
      }
    }

    if (!parsed) {
      if (offlineNow() || attempts.some((a) => a.kind === "offline")) {
        throw codedError("offline", "votube: offline");
      }
      if (attempts.some((a) => a.kind === "quota")) {
        throw codedError("quota", "votube: worker quota reached, try again later");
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

  /* THE reader — this one line names the only transport the app
     has (owner decision: no middlemen, no fallbacks by design).
     To change the reader, change this URL or redeploy
     workers/votube. Worker errors surface as fetchFeed codes
     ("quota" / "failed" / "notfound") for the UI to explain.
     The worker's resolver key (YOUTUBE_API_KEY, a Worker secret)
     is optional: without it /resolve answers 503 and handle
     resolution falls back to the /channel page hop, with the app
     code unchanged either way. Keep the https:// scheme; a
     trailing slash is normalized away on read. */
  VS.votube = {
    CONFIG: { workerUrl: "https://volish-votube.nagdista.workers.dev" },
    parseInput,
    parseFeedText,
    parseWorkerChannel,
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
    parseResolve,
  };
})();
