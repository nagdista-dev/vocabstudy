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

/* ── parseWorkerChannel: the worker's /channel JSON ─────────────── */
const AV = "https://yt3.googleusercontent.com/ANAs2cAxyz=s900-c-k-c0x00ffffff-no-rj";
eq("worker channel JSON parses",
  votube.parseWorkerChannel(JSON.stringify({ id: UC, avatar: AV })), { id: UC, avatar: AV });
eq("worker channel JSON without avatar",
  votube.parseWorkerChannel(JSON.stringify({ id: UC })), { id: UC, avatar: "" });
eq("worker channel bad JSON rejected", votube.parseWorkerChannel("not json"), null);
eq("worker channel bad id rejected",
  votube.parseWorkerChannel(JSON.stringify({ id: "bad", avatar: AV })), null);
eq("worker channel evil-host avatar never trusted",
  votube.parseWorkerChannel(JSON.stringify({ id: UC, avatar: "https://example.com/x.jpg" })),
  { id: UC, avatar: "" });
eq("worker channel non-object rejected", votube.parseWorkerChannel("[1,2]"), null);

/* ── classifyBody: what is this proxy body? ─────────────────────── */
const YT404 = `<html><head><title>Error 404 (Not Found)!!1</title></head><body>Sorry…</body></html>`;
eq("classify feed", votube.classifyBody(FEED), "feed");
eq("classify channel JSON is unknown (parser-gated, not classify)",
  votube.classifyBody(JSON.stringify({ id: UC, avatar: AV })), "unknown");
eq("classify YouTube 404 page", votube.classifyBody(YT404), "notfound");
eq("classify YouTube 404 lower-case", votube.classifyBody("<title>error 404 (not found)!!1</title>"), "notfound");
eq("classify Cloudflare 522", votube.classifyBody("error code: 522\n"), "proxy-error");
eq("classify key-required proxy JSON", votube.classifyBody('{"error":"api_key_required"}'), "proxy-error");
eq("classify junk is unknown", votube.classifyBody("hello world"), "unknown");
eq("classify empty is unknown", votube.classifyBody(""), "unknown");
eq("classify null is unknown", votube.classifyBody(null), "unknown");
eq("classify feed wins over 404 text", votube.classifyBody(FEED + "Error 404 (Not Found)"), "feed");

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

    /* fetchFeed error policy, worker the ONLY transport: genuine
       404 chains read "notfound", worker 429 reads "quota",
       worker 5xx/network reads "failed" — and nothing else is
       ever contacted. fetch is stubbed; no network in tests. */
    const UC2v = "UC1234567890abcdefghijkl";
    const FEED_MINI = `<feed><title>Chan</title>` +
      `<author><name>Chan</name><uri>https://www.youtube.com/channel/${UC}</uri></author>` +
      `<entry><yt:videoId>${VID}</yt:videoId><title>One</title>` +
      `<link rel="alternate" href="https://www.youtube.com/watch?v=${VID}"/>` +
      `<published>2026-12-01T00:00:00+00:00</published></entry></feed>`;
    const CHANNEL_JSON = JSON.stringify({ id: UC, avatar: AV });
    const CF_BODY = "error code: 522";
    let order = [];
    const workerReqs = [];
    const workerStub = (handler) => async (url) => {
      const u = String(url);
      order.push(u.startsWith("https://worker.test") ? "worker" : "OTHER:" + u);
      const parsedUrl = new URL(u);
      workerReqs.push(parsedUrl.pathname + parsedUrl.search);
      const raw = handler(parsedUrl);
      const body = raw && typeof raw === "object" ? raw.body : raw;
      const status = raw && typeof raw === "object" && raw.status ? raw.status : 200;
      return { ok: status >= 200 && status < 300, status, text: async () => body, json: async () => JSON.parse(body) };
    };
    const codeOf = async (promise) => {
      try { await promise; return ""; } catch (e) { return (e && e.code) || ""; }
    };
    const prevWorkerUrl = VS.votube.CONFIG.workerUrl;
    VS.votube.CONFIG.workerUrl = "https://worker.test/";   // trailing slash normalized on read

    order = []; workerReqs.length = 0;
    global.fetch = workerStub(() => ({ status: 429, body: "quota exceeded" }));
    eq("worker 429 is quota (daily free quota reached)",
      await codeOf(votube.fetchFeed({ kind: "channelId", id: UC })), "quota");
    eq("worker 429 touched ONLY the worker", order, ["worker"]);

    order = []; workerReqs.length = 0;
    global.fetch = async (url) => {
      order.push("worker");
      workerReqs.push(String(url));
      throw new TypeError("Failed to fetch");
    };
    eq("worker network throw is failed",
      await codeOf(votube.fetchFeed({ kind: "channelId", id: UC })), "failed");
    eq("worker network throw touched ONLY the worker", order, ["worker"]);

    /* ── Worker-only scenarios (the only transport there is) ────── */
    try {
      order = []; workerReqs.length = 0;
      global.fetch = workerStub((p) => p.pathname === "/feed" ? FEED_MINI : CF_BODY);
      const wDirect = await votube.fetchFeed({ kind: "channelId", id: UC });
      eq("worker feed success parses", [wDirect.channel.id, wDirect.videos.length], [UC, 1]);
      eq("worker success requests ONLY worker", order, ["worker"]);
      eq("worker success request path", workerReqs, ["/feed?id=" + UC]);

      order = []; workerReqs.length = 0;
      global.fetch = workerStub(() => ({ status: 404, body: YT404 }));
      eq("worker feed+channel 404s are notfound",
        await codeOf(votube.fetchFeed({ kind: "handle", handle: "somehandle" })), "notfound");
      eq("worker notfound: resolve 404 falls through to channel, both 404", workerReqs,
        ["/resolve?handle=%40somehandle", "/channel?handle=%40somehandle"]);

      order = []; workerReqs.length = 0;
      global.fetch = workerStub(() => ({ status: 500, body: "boom" }));
      eq("worker 500 is failed",
        await codeOf(votube.fetchFeed({ kind: "channelId", id: UC })), "failed");
      eq("worker 500 touched ONLY the worker", order, ["worker"]);

      order = []; workerReqs.length = 0;
      global.fetch = workerStub((p) => {
        if (p.pathname === "/resolve") return { status: 503, body: "resolver not configured" };
        if (p.pathname === "/channel") return CHANNEL_JSON;
        return FEED_MINI;
      });
      const wHandle = await votube.fetchFeed({ kind: "handle", handle: "somehandle" });
      eq("worker handle flow gains avatar", [wHandle.channel.id, wHandle.channel.avatar], [UC, AV]);
      eq("worker handle flow sequence resolve(503) → channel → feed?id", workerReqs,
        ["/resolve?handle=%40somehandle", "/channel?handle=%40somehandle", "/feed?id=" + UC]);

      order = []; workerReqs.length = 0;
      global.fetch = workerStub((p) => {
        if (p.pathname === "/resolve") return { status: 503, body: "resolver not configured" };
        if (p.pathname === "/channel") return CHANNEL_JSON;
        return FEED_MINI;
      });
      const wUser = await votube.fetchFeed({ kind: "user", name: "bbclearningenglish" });
      eq("user-kind resolves via channel-as-handle", wUser.channel.id, UC);
      eq("user-kind sequence resolve?handle=@name → channel?handle=@name → feed?id", workerReqs,
        ["/resolve?handle=%40bbclearningenglish", "/channel?handle=%40bbclearningenglish", "/feed?id=" + UC]);

      order = []; workerReqs.length = 0;
      global.fetch = workerStub(() => CHANNEL_JSON);
      eq("channelAvatar via worker only", await votube.channelAvatar({ kind: "channelId", id: UC }), AV);
      eq("channelAvatar worker touches ONLY the worker", order, ["worker"]);

      order = []; workerReqs.length = 0;
      global.fetch = workerStub(() => ({ status: 403, body: "origin not allowed" }));
      eq("channelAvatar worker 403 is empty, no fallback attempted",
        await votube.channelAvatar({ kind: "channelId", id: UC }), "");
      eq("channelAvatar worker 403 touched ONLY the worker (resolve then channel)", order, ["worker", "worker"]);

      order = []; workerReqs.length = 0;
      global.fetch = workerStub(() => JSON.stringify({ id: UC2v, avatar: AV }));
      eq("channelAvatar JSON id mismatch vs channelId ref is empty",
        await votube.channelAvatar({ kind: "channelId", id: UC }), "");
    } finally {
      VS.votube.CONFIG.workerUrl = prevWorkerUrl;
    }
  } finally {
    global.fetch = realFetch;
  }

  console.log(failed ? `votube FAILED: ${failed}/${cases}` : `votube OK (${cases} checks)`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log("votube CRASHED:", (e && e.stack) || e); process.exit(1); });
