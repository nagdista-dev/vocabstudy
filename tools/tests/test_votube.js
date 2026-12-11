#!/usr/bin/env node
/* tools/tests/test_votube.js — Votube input/feed/page parsing and URL
   builders (core/votube.js): pure functions pinned against realistic
   shapes, including the traps the real feeds set (a feed-level
   channelId with its UC prefix stripped, JSON channel ids naming
   other channels, lookalike hosts).
   ------------------------------------------------------------------
        node tools/tests/test_votube.js        (no dependencies)
   ------------------------------------------------------------------ */
"use strict";
const path = require("path");

/* votube.js reads VS.store.settings() at call time only, so a stub
   is enough to load it in Node. */
let setting = "ask";
global.VS = { store: { settings: () => ({ votubeOnline: setting }) } };
require(path.join(__dirname, "..", "..", "app", "js", "core", "votube.js"));
const votube = VS.votube;

let failed = 0, cases = 0;
const fail = (m) => { failed++; console.log("  FAIL  " + m); };
const eq = (name, got, want) => {
  cases++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    fail(name + ": got " + JSON.stringify(got) + ", expected " + JSON.stringify(want));
  }
};
const ok = (name, cond) => { cases++; if (!cond) fail(name); };

const UC = "UCabcdefghijklmnopqrstuv";   // UC + 22 chars
const VID = "dQw4w9WgXcQ";

/* ── parseFeedText: a realistic three-entry feed ──────────────────
   The feed-level yt:channelId carries the stripped id (no UC
   prefix): the UC id must come from the author uri instead. */
const FEED = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns="http://www.w3.org/2005/Atom">
 <yt:channelId>abcdefghijklmnopqrstuv</yt:channelId>
 <title>BBC Learning English</title>
 <link rel="self" href="https://www.youtube.com/feeds/videos.xml?channel_id=${UC}"/>
 <author>
  <name>BBC Learning English</name>
  <uri>https://www.youtube.com/channel/${UC}</uri>
 </author>
 <entry>
  <yt:videoId>${VID}</yt:videoId>
  <yt:channelId>${UC}</yt:channelId>
  <title>Tom &amp; Jerry &#8212; Best Moments</title>
  <link rel="alternate" href="https://www.youtube.com/watch?v=${VID}"/>
  <published>2026-12-01T10:00:00+00:00</published>
 </entry>
 <entry>
  <yt:videoId>abc123XYZ_-</yt:videoId>
  <title>A &lt;quick&gt; lesson &#x2014; don&#8217;t miss it</title>
  <link rel="alternate" href="https://www.youtube.com/shorts/abc123XYZ_-"/>
  <published>2026-12-02T11:30:00+00:00</published>
 </entry>
 <entry>
  <yt:videoId>12345678901</yt:videoId>
  <title>Plain &quot;quoted&quot; title</title>
  <link rel="alternate" href="https://www.youtube.com/watch?v=12345678901"/>
  <published>2026-12-03T09:15:00+00:00</published>
 </entry>
</feed>`;

const parsed = votube.parseFeedText(FEED);
ok("feed parses", !!parsed);
eq("feed channelId from author uri (feed-level stripped id ignored)", parsed && parsed.channelId, UC);
eq("feed title", parsed && parsed.title, "BBC Learning English");
eq("feed video ids", parsed && parsed.videos.map((v) => v.id), [VID, "abc123XYZ_-", "12345678901"]);
eq("feed entities decoded in titles", parsed && parsed.videos.map((v) => v.title),
  ["Tom & Jerry \u2014 Best Moments", "A <quick> lesson \u2014 don\u2019t miss it", 'Plain "quoted" title']);
eq("feed shorts flags", parsed && parsed.videos.map((v) => v.short), [false, true, false]);
eq("feed published kept verbatim", parsed && parsed.videos[1].published, "2026-12-02T11:30:00+00:00");
eq("feed videos without description carry empty string", parsed && parsed.videos.map((v) => v.description), ["", "", ""]);

/* Descriptions: media:description decoded like titles (entities,
   newlines, quotes), sliced to 2000 chars, "" when absent. */
const DESC_FEED = `<feed><title>Desc Chan</title>` +
  `<author><name>Desc Chan</name><uri>https://www.youtube.com/channel/${UC}</uri></author>` +
  `<entry><yt:videoId>${VID}</yt:videoId><title>One</title>` +
  `<media:description>First line &amp; more\nSecond &lt;line&gt; &#8212; &quot;quoted&quot;` +
  `\nWatch: https://example.com/?a=1&amp;b=2</media:description>` +
  `<link rel="alternate" href="https://www.youtube.com/watch?v=${VID}"/>` +
  `<published>2026-12-01T00:00:00+00:00</published></entry>` +
  `<entry><yt:videoId>abc123XYZ_-</yt:videoId><title>Two</title>` +
  `<link rel="alternate" href="https://www.youtube.com/watch?v=abc123XYZ_-"/>` +
  `<published>2026-12-02T00:00:00+00:00</published></entry>` +
  `<entry><yt:videoId>12345678901</yt:videoId><title>Three</title>` +
  `<media:description>${"d".repeat(2100)}</media:description>` +
  `<link rel="alternate" href="https://www.youtube.com/shorts/12345678901"/>` +
  `<published>2026-12-03T00:00:00+00:00</published></entry></feed>`;
const descParsed = votube.parseFeedText(DESC_FEED);
eq("description entities + newlines decoded", descParsed && descParsed.videos[0].description,
  'First line & more\nSecond <line> \u2014 "quoted"\nWatch: https://example.com/?a=1&b=2');
eq("missing description is empty string", descParsed && descParsed.videos[1].description, "");
eq("description sliced to 2000 chars", descParsed && descParsed.videos[2].description.length, 2000);
eq("sliced description keeps short flag", descParsed && descParsed.videos.map((v) => v.short), [false, false, true]);

/* Entry-level yt:channelId rescues a feed whose author uri is absent. */
const noAuthorUri = FEED.replace(/<uri>[\s\S]*?<\/uri>/, "");
eq("feed channelId from entry when no author uri",
  votube.parseFeedText(noAuthorUri) && votube.parseFeedText(noAuthorUri).channelId, UC);

/* Rejections: garbage, oversize, no entries, only invalid ids, no UC source. */
eq("feed garbage rejected", votube.parseFeedText("this is not xml"), null);
eq("feed empty rejected", votube.parseFeedText(""), null);
eq("feed oversize rejected", votube.parseFeedText("x".repeat(200 * 1024 + 1)), null);
eq("feed without entries rejected",
  votube.parseFeedText(`<feed><title>X</title><author><uri>https://www.youtube.com/channel/${UC}</uri></author></feed>`), null);
eq("feed with only invalid video ids returns null",
  votube.parseFeedText(`<feed><title>X</title><author><uri>https://www.youtube.com/channel/${UC}</uri></author><entry><yt:videoId>bad</yt:videoId><title>t</title></entry></feed>`), null);

/* Cap: 20 valid entries keep the first 15. */
const many = Array.from({ length: 20 }, (_, i) => {
  const id = "vid" + String(i).padStart(8, "0");
  return `<entry><yt:videoId>${id}</yt:videoId><yt:channelId>${UC}</yt:channelId><title>v${i}</title><link rel="alternate" href="https://www.youtube.com/watch?v=${id}"/><published>2026-12-01T00:00:00+00:00</published></entry>`;
}).join("");
const capped = votube.parseFeedText(
  `<feed><title>Many</title><author><uri>https://www.youtube.com/channel/${UC}</uri></author>${many}</feed>`);
eq("feed capped at 15 videos", capped && capped.videos.length, 15);

/* ── parseInput matrix ──────────────────────────────────────────── */
eq("bare UC id", votube.parseInput(UC), { kind: "channelId", id: UC });
eq("channel URL", votube.parseInput(`https://www.youtube.com/channel/${UC}`), { kind: "channelId", id: UC });
eq("bare @handle", votube.parseInput("@BBCLearningEnglish"), { kind: "handle", handle: "BBCLearningEnglish" });
eq("handle URL with share param",
  votube.parseInput("https://www.youtube.com/@BBCLearningEnglish?si=x9abc"), { kind: "handle", handle: "BBCLearningEnglish" });
eq("scheme-less handle URL",
  votube.parseInput("youtube.com/@BBCLearningEnglish?si=x9abc"), { kind: "handle", handle: "BBCLearningEnglish" });
eq("mobile handle URL",
  votube.parseInput("https://m.youtube.com/@BBCLearningEnglish"), { kind: "handle", handle: "BBCLearningEnglish" });
eq("bare name is a legacy user", votube.parseInput("BBCLearning"), { kind: "user", name: "BBCLearning" });
eq("/c/ URL is a user",
  votube.parseInput("https://www.youtube.com/c/BBCLearning"), { kind: "user", name: "BBCLearning" });
eq("/user/ URL is a user",
  votube.parseInput("https://www.youtube.com/user/BBCLearning"), { kind: "user", name: "BBCLearning" });
eq("youtu.be video", votube.parseInput(`https://youtu.be/${VID}?si=abc`), { kind: "video", id: VID });
eq("shorts video", votube.parseInput(`https://www.youtube.com/shorts/${VID}`), { kind: "video", id: VID });
eq("watch video", votube.parseInput(`https://www.youtube.com/watch?v=${VID}&t=10s`), { kind: "video", id: VID });
eq("embed video", votube.parseInput(`https://www.youtube.com/embed/${VID}`), { kind: "video", id: VID });

eq("evil lookalike host rejected",
  votube.parseInput("https://youtube.com.evil.example/@BBCLearningEnglish"), null);
eq("javascript: scheme rejected", votube.parseInput("javascript:alert(1)"), null);
eq("http (not https) rejected",
  votube.parseInput("http://www.youtube.com/@BBCLearningEnglish"), null);
eq("other host rejected", votube.parseInput("https://example.com/@BBCLearningEnglish"), null);
eq("spaces rejected", votube.parseInput("two words"), null);
eq("short handle rejected", votube.parseInput("@ab"), null);
eq("separator-first handle rejected", votube.parseInput("@-badhandle-"), null);
eq("watch without v rejected", votube.parseInput("https://www.youtube.com/watch"), null);
eq("bad channel id in URL rejected",
  votube.parseInput("https://www.youtube.com/channel/UCshort"), null);
eq("empty rejected", votube.parseInput("   "), null);
eq("non-string rejected", votube.parseInput(undefined), null);

/* ── parseChannelPage: canonical + RSS agreement ────────────────── */
const page = (canonical, rss) => `<html><head>` +
  (canonical ? `<link rel="canonical" href="https://www.youtube.com/channel/${canonical}">` : "") +
  (rss ? `<link rel="alternate" type="application/atom+xml" href="https://www.youtube.com/feeds/videos.xml?channel_id=${rss}">` : "") +
  `</head><body>{"channelId":"UCzzzzzzzzzzzzzzzzzzzzzz"}</body></html>`;

eq("page both present and agreeing", votube.parseChannelPage(page(UC, UC)), { id: UC, avatar: "" });
eq("page both present but disagreeing rejected",
  votube.parseChannelPage(page(UC, "UC1234567890abcdefghijkl")), null);
eq("page canonical only", votube.parseChannelPage(page(UC, "")), { id: UC, avatar: "" });
eq("page rss only", votube.parseChannelPage(page("", UC)), { id: UC, avatar: "" });
eq("page JSON channelId alone never trusted",
  votube.parseChannelPage(`<html><body>{"channelId":"${UC}"}</body></html>`), null);
eq("page garbage rejected", votube.parseChannelPage("hello"), null);

/* Avatar: og:image preferred, JSON thumbnails fallback, yt3 hosts only */
const AV = "https://yt3.googleusercontent.com/ANAs2cAxyz=s900-c-k-c0x00ffffff-no-rj";
const ogPage = (content) => `<html><head>` +
  `<link rel="canonical" href="https://www.youtube.com/channel/${UC}">` +
  `<meta property="og:image" content="${content}"></head></html>`;
eq("page og:image avatar extracted", votube.parseChannelPage(ogPage(AV)), { id: UC, avatar: AV });
eq("page evil-host og:image rejected", votube.parseChannelPage(ogPage("https://example.com/x.jpg")),
  { id: UC, avatar: "" });
eq("page JSON avatar fallback when no og:image",
  votube.parseChannelPage(`<html><head><link rel="canonical" href="https://www.youtube.com/channel/${UC}"></head>` +
    `<body>{"avatar":{"thumbnails":[{"url":"https://yt3.ggpht.com/jsonav=s88"}]}}</body></html>`),
  { id: UC, avatar: "https://yt3.ggpht.com/jsonav=s88" });
eq("page og:image preferred over JSON avatar",
  votube.parseChannelPage(ogPage(AV).replace("</head>", `{"avatar":{"thumbnails":[{"url":"https://yt3.ggpht.com/other=s88"}]}}</head>`)),
  { id: UC, avatar: AV });
eq("page disagreeing ids null even with avatar",
  votube.parseChannelPage(`<html><head>` +
    `<link rel="canonical" href="https://www.youtube.com/channel/${UC}">` +
    `<link rel="alternate" type="application/atom+xml" href="https://www.youtube.com/feeds/videos.xml?channel_id=UC1234567890abcdefghijkl">` +
    `<meta property="og:image" content="${AV}"></head></html>`), null);

/* ── classifyBody: what is this proxy body? ─────────────────────── */
const YT404 = `<html><head><title>Error 404 (Not Found)!!1</title></head><body>Sorry…</body></html>`;
eq("classify feed", votube.classifyBody(FEED), "feed");
eq("classify page (canonical)", votube.classifyBody(page(UC, UC)), "page");
eq("classify YouTube 404 page", votube.classifyBody(YT404), "notfound");
eq("classify YouTube 404 lower-case", votube.classifyBody("<title>error 404 (not found)!!1</title>"), "notfound");
eq("classify Cloudflare 522", votube.classifyBody("error code: 522\n"), "proxy-error");
eq("classify key-required proxy JSON", votube.classifyBody('{"error":"api_key_required"}'), "proxy-error");
eq("classify junk is unknown", votube.classifyBody("hello world"), "unknown");
eq("classify empty is unknown", votube.classifyBody(""), "unknown");
eq("classify null is unknown", votube.classifyBody(null), "unknown");
eq("classify feed wins over 404 text", votube.classifyBody(FEED + "Error 404 (Not Found)"), "feed");

/* ── parsePipedChannel: the rescue provider's JSON shape ────────── */
const PIPED_AVATAR_URL = "https://proxy.piped.private.coffee/abcDEF123_token-xyz=s900";
const PIPED_AVATAR = "https://yt3.googleusercontent.com/abcDEF123_token-xyz=s900";
const PIPED_JSON = JSON.stringify({
  id: UC,
  name: "Piped Channel",
  avatarUrl: PIPED_AVATAR_URL,
  relatedStreams: [
    { url: "/watch?v=" + VID, title: "First Video", uploaded: 1767225600000, uploadedDate: "2025-01-01T00:00:00Z", duration: 754, uploaderUrl: "/channel/" + UC + "/@PipedChan" },
    { url: "https://www.youtube.com/shorts/abc123XYZ_-", title: "A Short", uploadedDate: "2026-12-02T11:30:00+00:00", duration: 59.7 },
    { url: "/watch?v=12345678901", title: "Third Video", uploaded: "oops", duration: 0 },
    { url: "/watch?v=bad", title: "Bad Id Stream" },
    { url: "/watch?v=zzzzzzzzzzz", title: "" },
  ],
});
const pipedParsed = votube.parsePipedChannel(PIPED_JSON);
ok("piped fixture parses", !!pipedParsed);
eq("piped channel mapping (avatar rewritten proxy→yt3)", pipedParsed && pipedParsed.channel,
  { id: UC, title: "Piped Channel", handle: "PipedChan", avatar: PIPED_AVATAR });
eq("piped video ids (bad id / title-less skipped)",
  pipedParsed && pipedParsed.videos.map((v) => v.id), [VID, "abc123XYZ_-", "12345678901"]);
eq("piped published: uploaded ms, uploadedDate fallback, garbage empty",
  pipedParsed && pipedParsed.videos.map((v) => v.published),
  ["2026-01-01T00:00:00.000Z", "2026-12-02T11:30:00.000Z", ""]);
eq("piped short flags from /shorts/ urls", pipedParsed && pipedParsed.videos.map((v) => v.short), [false, true, false]);
eq("piped descriptions always empty (channel endpoint has none)",
  pipedParsed && pipedParsed.videos.map((v) => v.description), ["", "", ""]);
eq("piped duration: kept/floored, invalid omitted (no key)",
  pipedParsed && pipedParsed.videos.map((v) => ("duration" in v ? v.duration : null)), [754, 59, null]);
eq("piped garbage JSON rejected", votube.parsePipedChannel("not json"), null);
eq("piped bad channel id rejected",
  votube.parsePipedChannel(JSON.stringify({ id: "bad", name: "X", relatedStreams: [{ url: "/watch?v=" + VID, title: "t" }] })), null);
eq("piped missing name rejected",
  votube.parsePipedChannel(JSON.stringify({ id: UC, relatedStreams: [{ url: "/watch?v=" + VID, title: "t" }] })), null);
const pipedEvil = JSON.parse(PIPED_JSON);
pipedEvil.avatarUrl = "https://example.com/x.jpg";
eq("piped evil-host avatarUrl never trusted",
  votube.parsePipedChannel(JSON.stringify(pipedEvil)).channel.avatar, "");
const pipedMany = JSON.stringify({
  id: UC, name: "Many",
  relatedStreams: Array.from({ length: 20 }, (_, i) => ({
    url: "/watch?v=vid" + String(i).padStart(8, "0"), title: "v" + i, duration: 10,
  })),
});
eq("piped videos capped at 15", votube.parsePipedChannel(pipedMany).videos.length, 15);

/* ── Builders ───────────────────────────────────────────────────── */
eq("watchUrl valid", votube.watchUrl(VID), `https://www.youtube.com/watch?v=${VID}`);
eq("embedUrl valid (no autoplay)", votube.embedUrl(VID), `https://www.youtube-nocookie.com/embed/${VID}`);
eq("thumbUrl valid", votube.thumbUrl(VID), `https://i1.ytimg.com/vi/${VID}/hqdefault.jpg`);
eq("watchUrl invalid id", votube.watchUrl("bad"), "");
eq("embedUrl invalid id", votube.embedUrl(""), "");
eq("thumbUrl invalid id", votube.thumbUrl("too-short"), "");

/* ── refForChannel: the fetch ref derives from the id alone ────── */
eq("refForChannel UC", votube.refForChannel({ id: UC }), { kind: "channelId", id: UC });
eq("refForChannel pending handle", votube.refForChannel({ id: "p@bbclearning" }),
  { kind: "handle", handle: "bbclearning" });
eq("refForChannel pending user", votube.refForChannel({ id: "p~BBCLearning" }),
  { kind: "user", name: "BBCLearning" });
eq("refForChannel garbage id", votube.refForChannel({ id: "garbage" }), null);
eq("refForChannel empty pending inner", votube.refForChannel({ id: "p@" }), null);
eq("refForChannel no id", votube.refForChannel({}), null);
eq("refForChannel null channel", votube.refForChannel(null), null);

/* ── The online switch ──────────────────────────────────────────── */
setting = "ask";
ok("undecided on ask", votube.undecided() === true && votube.enabled() === false);
setting = true;
ok("enabled on true", votube.enabled() === true && votube.undecided() === false);
setting = false;
ok("off on false", votube.enabled() === false && votube.undecided() === false);

/* ── oEmbed paths, with fetch stubbed (no network in tests) ─────── */
(async () => {
  const realFetch = global.fetch;
  const respond = (status, body) => async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  });
  try {
    global.fetch = respond(200, {
      author_name: "BBC Learning English",
      author_url: "https://www.youtube.com/@BBCLearningEnglish",
    });
    eq("playable 200", await votube.playable(VID), true);
    eq("channelFromVideo reads author",
      await votube.channelFromVideo(VID), { handle: "BBCLearningEnglish", title: "BBC Learning English" });

    global.fetch = respond(401, {});
    eq("playable 401 (embedding disabled)", await votube.playable(VID), false);
    global.fetch = respond(404, {});
    eq("playable 404", await votube.playable(VID), false);
    eq("channelFromVideo 404 is null", await votube.channelFromVideo(VID), null);

    global.fetch = async () => { throw new TypeError("Failed to fetch"); };
    eq("playable network error is null", await votube.playable(VID), null);
    eq("channelFromVideo network error is null", await votube.channelFromVideo(VID), null);
    eq("playable invalid id is false", await votube.playable("bad"), false);
    eq("channelFromVideo invalid id is null", await votube.channelFromVideo("bad"), null);

    /* fetchFeed error policy + proxy order, with the proxy layer
       stubbed. The regression being pinned: a proxy outage body
       ("error code: 522") must read as retryable "failed", never
       as channel-not-found — only YouTube's own 404 page may say
       notfound, and only when EVERY attempt was that page. */
    const UC2v = "UC1234567890abcdefghijkl";
    const FEED_MINI = `<feed><title>Chan</title>` +
      `<author><name>Chan</name><uri>https://www.youtube.com/channel/${UC}</uri></author>` +
      `<entry><yt:videoId>${VID}</yt:videoId><title>One</title>` +
      `<link rel="alternate" href="https://www.youtube.com/watch?v=${VID}"/>` +
      `<published>2026-12-01T00:00:00+00:00</published></entry></feed>`;
    const PAGE_OK = `<html><head>` +
      `<link rel="canonical" href="https://www.youtube.com/channel/${UC}">` +
      `<link rel="alternate" type="application/atom+xml" href="https://www.youtube.com/feeds/videos.xml?channel_id=${UC}">` +
      `<meta property="og:image" content="${AV}"></head><body>x</body></html>`;
    const CF_BODY = "error code: 522";
    let order = [];
    const proxyNameOf = (u) => u.includes("api.piped.private.coffee") ? "piped"
      : (u.includes("/raw?") ? "allorigins-raw" : (u.includes("/get?") ? "allorigins-get" : "direct"));
    const targetOf = (u) => {
      const parsedUrl = new URL(u);
      return parsedUrl.searchParams.get("quest") || parsedUrl.searchParams.get("url") || "";
    };
    const stubProxies = (handler) => async (url) => {
      const u = String(url);
      const name = proxyNameOf(u);
      order.push(name);
      const raw = handler(name, targetOf(u));
      const body = raw && typeof raw === "object" ? raw.body : raw;
      const status = raw && typeof raw === "object" && raw.status ? raw.status : 200;
      const text = name === "allorigins-get" ? JSON.stringify({ contents: body }) : body;
      return { ok: status >= 200 && status < 300, status, text: async () => text, json: async () => JSON.parse(text) };
    };
    const codeOf = async (promise) => {
      try { await promise; return ""; } catch (e) { return (e && e.code) || ""; }
    };
    const PROXY_ORDER = ["allorigins-raw", "allorigins-get", "piped"];

    order = []; global.fetch = stubProxies(() => CF_BODY);
    eq("fetchFeed all-522 is failed, NOT notfound (false-404 regression)",
      await codeOf(votube.fetchFeed({ kind: "channelId", id: UC })), "failed");
    eq("proxy order is raw, get, piped", order, PROXY_ORDER);

    order = []; global.fetch = stubProxies((name) => name === "piped" ? { status: 404, body: "not found" } : YT404);
    eq("fetchFeed RSS-404s + piped-404 is notfound",
      await codeOf(votube.fetchFeed({ kind: "channelId", id: UC })), "notfound");
    eq("notfound path tried every proxy in order", order, PROXY_ORDER);

    global.fetch = stubProxies((name) => name === "allorigins-get" ? CF_BODY : YT404);
    eq("fetchFeed mixed 404+522 is failed (retryable)",
      await codeOf(votube.fetchFeed({ kind: "channelId", id: UC })), "failed");

    order = []; global.fetch = stubProxies((name) => name === "piped" ? PIPED_JSON : CF_BODY);
    const rescued = await votube.fetchFeed({ kind: "channelId", id: UC });
    eq("fetchFeed piped rescue resolves after RSS 522s",
      [rescued.channel.id, rescued.channel.title, rescued.videos.length, rescued.videos[0].duration],
      [UC, "Piped Channel", 3, 754]);
    eq("rescue attempt order raw,get,piped", order, PROXY_ORDER);
    eq("rescue avatar rewritten to yt3", rescued.channel.avatar, PIPED_AVATAR);

    order = []; global.fetch = stubProxies((name) =>
      name === "piped" ? { status: 500, body: JSON.stringify({ error: "ContentNotAvailableException" }) } : CF_BODY);
    eq("fetchFeed 522s + piped 500 is failed",
      await codeOf(votube.fetchFeed({ kind: "channelId", id: UC })), "failed");
    eq("all-fail attempt order raw,get,piped", order, PROXY_ORDER);

    order = []; global.fetch = stubProxies(() => FEED_MINI);
    const direct = await votube.fetchFeed({ kind: "channelId", id: UC });
    eq("fetchFeed direct success shape (avatar empty, no page used)",
      [direct.channel.id, direct.channel.avatar, direct.videos.length], [UC, "", 1]);
    eq("fetchFeed direct success stops at first proxy", order, ["allorigins-raw"]);

    global.fetch = stubProxies((name, target) =>
      target.includes("user=") ? CF_BODY : (target.includes("channel_id=") ? FEED_MINI : PAGE_OK));
    const viaPage = await votube.fetchFeed({ kind: "handle", handle: "somehandle" });
    eq("fetchFeed handle page-fallback gains avatar",
      [viaPage.channel.id, viaPage.channel.handle, viaPage.channel.avatar], [UC, "somehandle", AV]);

    /* channelAvatar: best-effort picture, "" on any failure */
    global.fetch = stubProxies(() => PAGE_OK);
    eq("channelAvatar by channelId", await votube.channelAvatar({ kind: "channelId", id: UC }), AV);
    eq("channelAvatar by handle", await votube.channelAvatar({ kind: "handle", handle: "somehandle" }), AV);
    global.fetch = stubProxies(() => CF_BODY);
    eq("channelAvatar proxy failure is empty", await votube.channelAvatar({ kind: "channelId", id: UC }), "");
    global.fetch = stubProxies(() => PAGE_OK.replaceAll(UC, UC2v));
    eq("channelAvatar page naming another channel is empty",
      await votube.channelAvatar({ kind: "channelId", id: UC }), "");

    order = []; global.fetch = stubProxies((name) => name === "piped" ? PIPED_JSON : CF_BODY);
    eq("channelAvatar piped-first returns rewritten avatar",
      await votube.channelAvatar({ kind: "channelId", id: UC }), PIPED_AVATAR);
    eq("channelAvatar piped-first touches no proxy", order, ["piped"]);

    order = []; global.fetch = stubProxies((name) => name === "piped" ? CF_BODY : PAGE_OK);
    eq("channelAvatar piped failure falls through to page",
      await votube.channelAvatar({ kind: "channelId", id: UC }), AV);
    eq("channelAvatar piped-fail order piped then raw", order, ["piped", "allorigins-raw"]);

    const pipedOther = JSON.parse(PIPED_JSON);
    pipedOther.id = UC2v;
    global.fetch = stubProxies((name) => name === "piped" ? JSON.stringify(pipedOther) : PAGE_OK);
    eq("channelAvatar piped id mismatch skips to page",
      await votube.channelAvatar({ kind: "channelId", id: UC }), AV);
  } finally {
    global.fetch = realFetch;
  }

  console.log(failed ? `votube FAILED: ${failed}/${cases}` : `votube OK (${cases} checks)`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log("votube CRASHED:", (e && e.stack) || e); process.exit(1); });
