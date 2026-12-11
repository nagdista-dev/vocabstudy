#!/usr/bin/env node
/* tools/tests/test_worker.js — the votube Cloudflare Worker
   (workers/votube/src/index.js): routing, validation, CORS, and
   upstream passthrough, with global fetch stubbed in Node so the
   validation cases can prove ZERO upstream calls happen.
   ------------------------------------------------------------------
        node tools/tests/test_worker.js        (no dependencies)
   ------------------------------------------------------------------ */
"use strict";
const path = require("path");
const { pathToFileURL } = require("url");

let failed = 0, cases = 0;
const fail = (m) => { failed++; console.log("  FAIL  " + m); };
const eq = (name, got, want) => {
  cases++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    fail(name + ": got " + JSON.stringify(got) + ", expected " + JSON.stringify(want));
  }
};
const ok = (name, cond) => { cases++; if (!cond) fail(name); };

const UC = "UCabcdefghijklmnopqrstuv";
const CHAN_AV = "https://yt3.googleusercontent.com/chanav=s900-c-k-c0x00ffffff-no-rj";
const CHANNEL_HTML = `<html><head>` +
  `<link rel="canonical" href="https://www.youtube.com/channel/${UC}">` +
  `<link rel="alternate" type="application/atom+xml" href="https://www.youtube.com/feeds/videos.xml?channel_id=${UC}">` +
  `<meta property="og:image" content="${CHAN_AV}"></head><body>page</body></html>`;
const YT404 = "<html><head><title>Error 404 (Not Found)!!1</title></head></html>";

const realFetch = globalThis.fetch;
let calls = [];
let canned = { status: 200, body: "<feed/>", type: "text/xml; charset=utf-8" };
globalThis.fetch = async (url, opts) => {
  calls.push({ url: String(url), opts: opts || {} });
  return new Response(canned.body, {
    status: canned.status,
    headers: { "content-type": canned.type },
  });
};

(async () => {
  const mod = await import(pathToFileURL(path.join(__dirname, "..", "..", "workers", "votube", "src", "index.js")).href);
  const worker = mod.default;
  ok("worker default export has fetch", !!worker && typeof worker.fetch === "function");

  /* Fake request objects (method/url/headers.get) so Origin values
     can be set exactly — a real Request's headers guard may refuse
     the Origin header, and the worker only reads those fields. */
  const makeReq = (rawUrl, method, origin) => ({
    method: method || "GET",
    url: rawUrl,
    headers: { get: (n) => (n.toLowerCase() === "origin" ? (origin ?? null) : null) },
  });
  const call = async (rawUrl, method, origin, ctx, env) => {
    calls = [];
    const res = await worker.fetch(makeReq(rawUrl, method, origin), env || {}, ctx || {});
    return res;
  };
  const corsOk = (res) => res.headers.get("access-control-allow-origin") === "*";

  /* health + CORS + preflight */
  let res = await call("https://worker.test/health");
  eq("health status", res.status, 200);
  eq("health body", await res.json(), { ok: true, service: "volish-votube" });
  ok("health ACAO *", corsOk(res));
  res = await call("https://worker.test/feed?id=" + UC, "OPTIONS");
  eq("OPTIONS preflight status 204", res.status, 204);
  ok("OPTIONS ACAO *", corsOk(res));

  /* bad UCs: 400 with ZERO upstream calls */
  for (const bad of ["UCshort", "UCabcdefghijklmnopqrstu!", ""]) {
    calls = [];
    res = await call("https://worker.test/feed?id=" + encodeURIComponent(bad));
    eq("bad UC " + JSON.stringify(bad) + " → 400", res.status, 400);
    eq("bad UC → zero upstream calls", calls.length, 0);
    ok("bad UC error is JSON + CORS", corsOk(res));
  }
  res = await call("https://worker.test/feed");
  eq("missing id/user → 400", res.status, 400);
  eq("missing id/user → zero upstream calls", calls.length, 0);

  /* good UC: exact upstream URL, passthrough body/status, ACAO */
  canned = { status: 200, body: "<feed><entry>x</entry></feed>", type: "text/xml; charset=utf-8" };
  res = await call("https://worker.test/feed?id=" + UC);
  eq("good UC upstream URL exact", calls.map((c) => c.url),
    ["https://www.youtube.com/feeds/videos.xml?channel_id=" + UC]);
  eq("good UC upstream UA header is browser-like", calls[0].opts.headers["user-agent"],
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36");
  eq("good UC upstream accept-language", calls[0].opts.headers["accept-language"], "en-US,en;q=0.9");
  ok("preemptive consent cookies on FIRST upstream call",
    (calls[0].opts.headers.cookie || "").includes("SOCS=CAISHAgBEhIaAB0AAAaABFBEgA0") &&
    /(^|; )CONSENT=YES\+cb\.\d+/.test(calls[0].opts.headers.cookie || ""));
  eq("good UC status passthrough", res.status, 200);
  eq("good UC body passthrough", await res.text(), "<feed><entry>x</entry></feed>");
  ok("good UC ACAO *", corsOk(res));

  /* upstream 404 passes through with body (app classification) */
  canned = { status: 404, body: YT404, type: "text/html; charset=utf-8" };
  res = await call("https://worker.test/feed?id=" + UC);
  eq("upstream 404 → worker 404", res.status, 404);
  eq("upstream 404 body passthrough", await res.text(), YT404);
  ok("upstream 404 ACAO *", corsOk(res));

  /* ?user= validation */
  canned = { status: 200, body: "<feed/>", type: "text/xml" };
  res = await call("https://worker.test/feed?user=" + encodeURIComponent("bad/name"));
  eq("user with slash → 400", res.status, 400);
  eq("user with slash → zero upstream calls", calls.length, 0);
  res = await call("https://worker.test/feed?user=BBCLearning");
  eq("good user name on /feed → 200 passthrough (endpoint restored)", res.status, 200);
  eq("feed ?user= upstream URL", calls.map((c) => c.url),
    ["https://www.youtube.com/feeds/videos.xml?user=BBCLearning"]);
  eq("feed ?user= body passthrough", await res.text(), "<feed/>");

  /* /channel param validation + upstream building */
  res = await call("https://worker.test/channel?handle=" + encodeURIComponent("@BBC x"));
  eq("handle with space → 400", res.status, 400);
  eq("handle with space → zero upstream calls", calls.length, 0);
  canned = { status: 200, body: CHANNEL_HTML, type: "text/html; charset=utf-8" };
  res = await call("https://worker.test/channel?id=" + UC);
  eq("channel?id upstream URL", calls.map((c) => c.url),
    ["https://www.youtube.com/channel/" + UC]);
  eq("channel returns extracted JSON, not HTML", await res.clone().text().then((t) => t.startsWith("{")), true);
  eq("channel JSON {id, avatar}", await res.json(), { id: UC, avatar: CHAN_AV });
  eq("channel content-type is JSON", res.headers.get("content-type"), "application/json");
  res = await call("https://worker.test/channel?handle=" + encodeURIComponent("@BBCLearning"));
  eq("channel?handle=@ strips @ upstream", calls.map((c) => c.url),
    ["https://www.youtube.com/@BBCLearning"]);
  res = await call("https://worker.test/channel?id=" + UC + "&user=BBCLearning");
  eq("channel with two params → 400", res.status, 400);
  eq("channel two params → zero upstream calls", calls.length, 0);
  res = await call("https://worker.test/channel");
  eq("channel with no params → 400", res.status, 400);
  res = await call("https://worker.test/channel?user=BBCLearning");
  eq("channel ?user= → 400 guidance (endpoint deleted)", res.status, 400);
  eq("channel ?user= → zero upstream calls", calls.length, 0);

  /* unknown path + wrong method */
  res = await call("https://worker.test/nope");
  eq("unknown path → 404 JSON", res.status, 404);
  eq("unknown path body", await res.json(), { error: "not found" });
  ok("unknown path ACAO *", corsOk(res));
  res = await call("https://worker.test/health", "POST");
  eq("POST → 405", res.status, 405);
  ok("405 ACAO *", corsOk(res));

  /* ── Origin gate (feed/channel only; health stays open) ──────── */
  canned = { status: 200, body: "<feed/>", type: "text/xml" };
  const allowedOrigins = [
    ["https://volish.nagdista.com", "prod origin"],
    ["http://localhost:3000", "localhost any port"],
    ["http://127.0.0.1:8791", "127.0.0.1 any port"],
    ["null", "file:// origin (null)"],
    [null, "absent Origin header"],
  ];
  for (const [origin, label] of allowedOrigins) {
    res = await call("https://worker.test/feed?id=" + UC, "GET", origin);
    eq("origin allowed: " + label, res.status, 200);
    eq("origin allowed upstream called: " + label, calls.length, 1);
  }
  for (const origin of ["https://evil.example", "https://volish.nagdista.com.evil.example"]) {
    res = await call("https://worker.test/feed?id=" + UC, "GET", origin);
    eq("origin denied: " + origin, res.status, 403);
    eq("origin denied body: " + origin, await res.json(), { error: "origin not allowed" });
    eq("origin denied → ZERO upstream calls: " + origin, calls.length, 0);
    ok("origin denied still carries CORS: " + origin, corsOk(res));
  }
  res = await call("https://worker.test/feed?id=" + UC, "OPTIONS", "https://evil.example");
  eq("OPTIONS from evil origin → 403", res.status, 403);
  res = await call("https://worker.test/feed?id=" + UC, "OPTIONS", "https://volish.nagdista.com");
  eq("OPTIONS from prod origin → 204", res.status, 204);
  res = await call("https://worker.test/health", "GET", "https://evil.example");
  eq("health is not gated by origin", res.status, 200);

  /* ── Redirect lockdown: manual, ≤3, youtube.com https only ───── */
  const outerStub = globalThis.fetch;
  let redirectQueue = [];
  globalThis.fetch = async (url, opts) => {
    calls.push({ url: String(url), opts: opts || {} });
    const next = redirectQueue.shift();
    return new Response(next.body || "", { status: next.status, headers: next.headers || {} });
  };
  redirectQueue = [
    { status: 302, headers: { location: "https://www.youtube.com/feedback?done=1" } },
    { status: 200, body: "<feed>ok</feed>", headers: { "content-type": "text/xml" } },
  ];
  res = await call("https://worker.test/feed?id=" + UC, "GET", "https://volish.nagdista.com");
  eq("same-host redirect followed → 200", res.status, 200);
  eq("same-host redirect body", await res.text(), "<feed>ok</feed>");
  eq("same-host redirect made 2 upstream calls", calls.length, 2);
  eq("second hop URL resolved", calls[1].url, "https://www.youtube.com/feedback?done=1");
  eq("upstream uses redirect:manual", calls[0].opts.redirect, "manual");

  redirectQueue = [{ status: 302, body: "evil-body", headers: { location: "https://evil.example/x" } }];
  res = await call("https://worker.test/feed?id=" + UC, "GET", "https://volish.nagdista.com");
  eq("evil redirect → 502", res.status, 502);
  ok("evil redirect body not returned", !(await res.text()).includes("evil-body"));
  eq("evil redirect made 1 upstream call", calls.length, 1);

  redirectQueue = [{ status: 302, body: "redirect-body", headers: {} }];
  res = await call("https://worker.test/feed?id=" + UC, "GET", "https://volish.nagdista.com");
  eq("3xx without Location passes through", res.status, 302);
  eq("3xx without Location body passthrough", await res.text(), "redirect-body");
  globalThis.fetch = outerStub;

  /* ── Channel cache: second identical request never hits upstream */
  const cacheMap = new Map();
  globalThis.caches = {
    default: {
      match: async (req) => cacheMap.get(req.url) || null,
      put: async (req, res2) => { cacheMap.set(req.url, res2); },
    },
  };
  canned = { status: 200, body: CHANNEL_HTML, type: "text/html; charset=utf-8" };
  const waits = [];
  const cacheCtx = { waitUntil: (p) => { waits.push(Promise.resolve(p)); } };
  res = await call("https://worker.test/channel?id=" + UC, "GET", "https://volish.nagdista.com", cacheCtx);
  eq("channel cache first request 200 + upstream called", [res.status, calls.length], [200, 1]);
  await Promise.all(waits);
  res = await call("https://worker.test/channel?id=" + UC, "GET", "https://volish.nagdista.com", cacheCtx);
  eq("channel cache second request served from cache (0 upstream)", calls.length, 0);
  eq("channel cache second body is the JSON", await res.json(), { id: UC, avatar: CHAN_AV });
  ok("channel cache carries max-age=3600", (res.headers.get("cache-control") || "").includes("max-age=3600"));

  /* ── /resolve via the official Data API (optional env key) ────── */
  const GOOGLE_OK = JSON.stringify({
    items: [{
      id: UC,
      snippet: {
        title: "Foo Bar",
        customUrl: "@FooBar",
        thumbnails: { high: { url: CHAN_AV } },
      },
    }],
  });
  const KEY_ENV = { YOUTUBE_API_KEY: "test-key" };
  res = await call("https://worker.test/resolve?handle=" + encodeURIComponent("@FooBar"),
    "GET", "https://volish.nagdista.com", {}, {});
  eq("resolve without key → 503", res.status, 503);
  eq("resolve without key body", await res.json(), { error: "resolver not configured" });
  eq("resolve without key → zero google calls", calls.length, 0);

  res = await call("https://worker.test/resolve?handle=" + encodeURIComponent("@bad handle"),
    "GET", "https://volish.nagdista.com", {}, KEY_ENV);
  eq("resolve bad handle → 400", res.status, 400);
  eq("resolve bad handle → zero google calls", calls.length, 0);
  res = await call("https://worker.test/resolve?id=short", "GET", "https://volish.nagdista.com", {}, KEY_ENV);
  eq("resolve bad id → 400", res.status, 400);
  eq("resolve bad id → zero google calls", calls.length, 0);

  canned = { status: 200, body: GOOGLE_OK, type: "application/json" };
  res = await call("https://worker.test/resolve?handle=" + encodeURIComponent("@FooBar"),
    "GET", "https://volish.nagdista.com", {}, KEY_ENV);
  eq("resolve success JSON", await res.json(), { id: UC, title: "Foo Bar", handle: "FooBar", avatar: CHAN_AV });
  ok("resolve upstream is googleapis channels?forHandle + key",
    calls.length === 1 &&
    calls[0].url.startsWith("https://www.googleapis.com/youtube/v3/channels?part=id,snippet&forHandle=%40FooBar") &&
    calls[0].url.includes("&key=test-key"));
  res = await call("https://worker.test/resolve?handle=" + encodeURIComponent("@FooBar"),
    "GET", "https://volish.nagdista.com", {}, KEY_ENV);
  eq("resolve cached second request → 0 google calls", calls.length, 0);
  ok("resolve cache carries max-age=3600", (res.headers.get("cache-control") || "").includes("max-age=3600"));

  canned = { status: 200, body: JSON.stringify({ items: [] }), type: "application/json" };
  res = await call("https://worker.test/resolve?handle=" + encodeURIComponent("@NobodyHere"),
    "GET", "https://volish.nagdista.com", {}, KEY_ENV);
  eq("resolve empty items → 404", [res.status, await res.json()], [404, { error: "channel not found" }]);

  canned = { status: 500, body: "google broke", type: "text/plain" };
  res = await call("https://worker.test/resolve?handle=" + encodeURIComponent("@BrokenChan"),
    "GET", "https://volish.nagdista.com", {}, KEY_ENV);
  eq("google 500 → worker 502", res.status, 502);

  canned = { status: 200, body: GOOGLE_OK, type: "application/json" };
  res = await call("https://worker.test/resolve?handle=" + encodeURIComponent("@FooBar"),
    "GET", "https://evil.example", {}, KEY_ENV);
  eq("resolve evil origin → 403", res.status, 403);
  eq("resolve evil origin → zero google calls", calls.length, 0);
  globalThis.caches = undefined;

  /* ── /channel extraction failures + consent-cookie retry ─────── */
  canned = {
    status: 200, type: "text/html; charset=utf-8",
    body: `<html><head>` +
      `<link rel="canonical" href="https://www.youtube.com/channel/${UC}">` +
      `<link rel="alternate" type="application/atom+xml" href="https://www.youtube.com/feeds/videos.xml?channel_id=UC1234567890abcdefghijkl">` +
      `</head></html>`,
  };
  res = await call("https://worker.test/channel?id=" + UC, "GET", "https://volish.nagdista.com");
  eq("canonical/rss mismatch → 502", res.status, 502);
  eq("mismatch body", await res.json(), { error: "channel page mismatch" });

  canned = { status: 404, body: YT404, type: "text/html; charset=utf-8" };
  res = await call("https://worker.test/channel?id=" + UC, "GET", "https://volish.nagdista.com");
  eq("upstream channel 404 → worker 404 JSON", [res.status, await res.json()],
    [404, { error: "channel not found" }]);

  /* Consent flow: 302 to consent host (with cookie) → follow it
     (collects second cookie) → re-fetch ORIGINAL with cookies. */
  const consentCalls = [];
  globalThis.fetch = async (url, opts) => {
    const u = String(url);
    consentCalls.push({ url: u, opts: opts || {} });
    if (consentCalls.length === 1) {
      return new Response("", {
        status: 302,
        headers: {
          location: "https://consent.youtube.com/save?continue=https://www.youtube.com/@BBCLearning",
          "set-cookie": "CONSENT=abc123; Path=/; HttpOnly",
        },
      });
    }
    if (consentCalls.length === 2) {
      return new Response("<html>consent</html>", {
        status: 200,
        headers: { "content-type": "text/html", "set-cookie": "SOCS=xyz; Path=/" },
      });
    }
    return new Response(CHANNEL_HTML, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
  };
  res = await call("https://worker.test/channel?handle=" + encodeURIComponent("@BBCLearning"),
    "GET", "https://volish.nagdista.com");
  eq("consent retry ends in extracted JSON", [res.status, await res.json()],
    [200, { id: UC, avatar: CHAN_AV }]);
  eq("consent flow made 3 upstream calls (orig, consent, refetch)", consentCalls.length, 3);
  eq("consent retry re-fetches the ORIGINAL url", consentCalls[2].url,
    "https://www.youtube.com/@BBCLearning");
  ok("consent retry carries harvested cookies",
    (consentCalls[2].opts.headers.cookie || "").includes("CONSENT=abc123") &&
    (consentCalls[2].opts.headers.cookie || "").includes("SOCS=xyz"));
  globalThis.fetch = outerStub;

  /* Consent FORM cooperation: the consent page's first form is
     POSTed (hidden fields, entity-decoded), its cookies harvested,
     then the original URL is re-fetched with the jar. */
  const formCalls = [];
  globalThis.fetch = async (url, opts) => {
    const u = String(url);
    formCalls.push({ url: u, opts: opts || {} });
    if (formCalls.length === 1) {
      return new Response("", {
        status: 302,
        headers: {
          location: "https://consent.youtube.com/save?continue=https://www.youtube.com/@BBCLearning",
          "set-cookie": "CONSENT=pre1; Path=/",
        },
      });
    }
    if (formCalls.length === 2) {
      return new Response(
        `<form action="save?continue=abc&amp;x=1" method="post">` +
        `<input type="hidden" name="u" value="v&amp;1">` +
        `<input type="hidden" name="o4" value="a&quot;b">` +
        `<input type="text" name="nope" value="skip"></form>`,
        { status: 200, headers: { "content-type": "text/html", "set-cookie": "SOCS=formcookie; Path=/" } });
    }
    if (formCalls.length === 3) {
      return new Response("", {
        status: 200,
        headers: { "set-cookie": "CONSENT=final9; Path=/" },
      });
    }
    return new Response(CHANNEL_HTML, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
  };
  res = await call("https://worker.test/channel?handle=" + encodeURIComponent("@BBCLearning"),
    "GET", "https://volish.nagdista.com");
  eq("consent form flow ends in extracted JSON", [res.status, await res.json()],
    [200, { id: UC, avatar: CHAN_AV }]);
  eq("consent form flow made 4 upstream calls (orig, consent GET, form POST, refetch)", formCalls.length, 4);
  eq("form POST method + resolved action", [formCalls[2].opts.method, formCalls[2].url],
    ["POST", "https://consent.youtube.com/save?continue=abc&x=1"]);
  const formBody = new URLSearchParams(formCalls[2].opts.body || "");
  eq("form fields entity-decoded, non-hidden skipped",
    [formBody.get("u"), formBody.get("o4"), formBody.get("nope")], ["v&1", 'a"b', null]);
  ok("form POST carries jar incl. consent-page cookies",
    (formCalls[2].opts.headers.cookie || "").includes("SOCS=formcookie"));
  ok("refetch after form carries final consent cookie",
    (formCalls[3].opts.headers.cookie || "").includes("CONSENT=final9"));
  globalThis.fetch = outerStub;

  globalThis.fetch = realFetch;
  console.log(failed ? `worker FAILED: ${failed}/${cases}` : `worker OK (${cases} checks)`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  globalThis.fetch = realFetch;
  console.log("worker CRASHED:", (e && e.stack) || e);
  process.exit(1);
});
