/* volish-votube worker — the app's owned RSS/page reader.
   ------------------------------------------------------------------
   YouTube's RSS and channel pages send no CORS headers, so the
   browser cannot read them directly. This worker is the one
   narrow door around that: it validates a channel id / handle /
   vanity name, fetches the matching YouTube URL server-side, and
   hands the body back with CORS open for the app alone. It never
   fetches an arbitrary URL — every upstream URL is built here
   from a validated component, so the worker cannot be used as a
   general proxy by anyone who finds its address.

   Deploy: see workers/votube/README.md (free plan, no bindings). */

const UC_RE = /^UC[0-9A-Za-z_-]{22}$/;
const MAX_UPSTREAM_CHARS = 3 * 1024 * 1024;
/* Browser-like headers: YouTube serves datacenter egress (this
   worker) a consent redirect that a browser-shaped request
   mostly avoids — and when it does redirect, the consent flow
   below cooperates instead of erroring out. */
const UPSTREAM_HEADERS = {
  "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "accept-language": "en-US,en;q=0.9",
  "accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
};
const CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, OPTIONS",
  "access-control-allow-headers": "*",
};

function jsonResponse(status, obj) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...CORS_HEADERS, "content-type": "application/json" },
  });
}

/* A handle (one leading @ is stripped by the caller): letters and
   numbers in any script plus the separators . _ - and the middle
   dot, 3-30 code points, never starting or ending with a
   separator — the same rule the app applies before sending. */
const HANDLE_SEPS = "._-\u00B7";
const HANDLE_CHAR_RE = /^[\p{L}\p{N}._\-\u00B7]$/u;

/* A bare legacy vanity name (the app sends it without @): 3-30
   characters, no slash, space or query/fragment marks. Restored
   for /feed?user= ONLY with client-side identity verification —
   the app cross-checks the feed's first video author before
   trusting it (a bare-name feed can otherwise return a different
   channel sharing the display name; live-verified). */
function validUserName(name) {
  return typeof name === "string" && [...name].length >= 3 && [...name].length <= 30 &&
    !/[\s/?&#@]/.test(name);
}

function validHandle(handle) {
  if (typeof handle !== "string") return false;
  const chars = [...handle];
  if (chars.length < 3 || chars.length > 30) return false;
  if (HANDLE_SEPS.includes(chars[0]) || HANDLE_SEPS.includes(chars[chars.length - 1])) return false;
  return chars.every((c) => HANDLE_CHAR_RE.test(c));
}

/* Origin gate for /feed and /channel. Allowed: no Origin header
   at all (curl / health checks), "null" (the file:// build of the
   app), the production origin exactly, and local development on
   http://localhost / http://127.0.0.1 with any port. WHY: a random
   web page cannot forge its Origin in a browser, so this stops
   casual drive-by abuse of the quota from other people's sites.
   Honest limit: a scripted client CAN forge Origin — quota safety
   ultimately rests on response caching plus the free-plan hard
   cap (see README "Security & abuse"). */
function originAllowed(origin) {
  if (origin === null || origin === undefined || origin === "") return true;
  if (origin === "null") return true;
  if (origin === "https://volish.nagdista.com") return true;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

function cacheStore() {
  try {
    return typeof caches !== "undefined" && caches && caches.default ? caches.default : null;
  } catch (e) { return null; }
}

async function cacheMatch(request) {
  const store = cacheStore();
  if (!store) return null;
  try { return await store.match(request); } catch (e) { return null; }
}

async function storeInCache(request, response, ctx, maxAgeSeconds) {
  const store = cacheStore();
  if (!store) return;
  try {
    const cachedResponse = new Response(await response.clone().text(), {
      status: response.status,
      headers: {
        ...Object.fromEntries(response.headers.entries()),
        "access-control-allow-origin": "*",
        "cache-control": "public, max-age=" + maxAgeSeconds,
      },
    });
    const put = store.put(request, cachedResponse);
    if (put && typeof put.catch === "function") put.catch(() => {});
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(put);
    else await put;
  } catch (e) { /* best-effort: the live response still goes out */ }
}

/* Upstream fetch with a redirect lockdown, plus one cooperating
   exception. Manual redirects are followed at most 3 times and
   ONLY to https on youtube.com hosts — any other target is a 502,
   so the worker never becomes an open redirector. The exception:
   Cloudflare egress IPs get bounced to YouTube's consent page
   (live-verified: cookie retry alone did not clear it). So every
   request starts with pre-seeded consent cookies, and on a
   redirect to consent.youtube.com (max once) we also submit its
   first form when present, harvest cookies into the jar, then
   RE-FETCH the original URL once and proceed normally from that
   response (its own chain still locked as above). Cookies from
   every response in the chain feed the jar. A 3xx without
   Location is returned as-is. Resolves {status, text,
   contentType} or {error: Response} for the 502 shapes. */
/* Minimal entity decoder for consent-form attribute values
   (single pass, like the app's: &amp; must not double-decode). */
function decodeHtmlEntities(s) {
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

/* The consent page's first form, if any: {action, fields} for a
   usable submit, {invalid: true} when an action is present but
   leaves the allowlist (caller aborts 502), null when there is
   no form to cooperate with (cookie-only retry still applies). */
function parseConsentForm(html, baseUrl) {
  const formM = /<form\b[^>]*>/i.exec(html);
  if (!formM) return null;
  const actionM = /\baction="([^"]*)"/i.exec(formM[0]);
  if (!actionM) return null;
  let action;
  try { action = new URL(decodeHtmlEntities(actionM[1]), baseUrl); } catch (e) {
    return { invalid: true };
  }
  if (action.protocol !== "https:" ||
      (action.hostname !== "consent.youtube.com" && action.hostname !== "www.youtube.com")) {
    return { invalid: true };
  }
  const rest = html.slice(formM.index + formM[0].length, formM.index + formM[0].length + 20000);
  const fields = [];
  for (const m of rest.matchAll(/<input\b[^>]*>/gi)) {
    const tag = m[0];
    if (!/\btype="hidden"/i.test(tag)) continue;
    const nameM = /\bname="([^"]*)"/i.exec(tag);
    if (!nameM) continue;
    const valueM = /\bvalue="([^"]*)"/i.exec(tag);
    fields.push([decodeHtmlEntities(nameM[1]), valueM ? decodeHtmlEntities(valueM[1]) : ""]);
  }
  return { action: action.href, fields };
}

async function fetchUpstreamText(originalUrl) {
  /* Pre-seeded consent cookies (yt-dlp style): most visitor-like
     requests then never see the consent wall at all. Harvested
     cookies overwrite these on name conflict. Harmless when no
     wall is present. */
  const jar = new Map([
    ["SOCS", "SOCS=CAISHAgBEhIaAB0AAAaABFBEgA0"],
    ["CONSENT", "CONSENT=YES+cb." + Math.floor(Date.now() / 1000)],
  ]);
  const harvest = (resp) => {
    try {
      const raw = typeof resp.headers.getSetCookie === "function"
        ? resp.headers.getSetCookie()
        : (resp.headers.get("set-cookie") ? [resp.headers.get("set-cookie")] : []);
      for (const entry of raw) {
        const pair = String(entry).split(";")[0].trim();
        const eq = pair.indexOf("=");
        if (eq > 0) jar.set(pair.slice(0, eq).trim(), pair);
      }
    } catch (e) { /* cookies are best-effort */ }
  };
  const readBody = async (upstream) => {
    const text = await upstream.text();
    if (text.length > MAX_UPSTREAM_CHARS) {
      return { error: jsonResponse(502, { error: "upstream response too large" }) };
    }
    return { status: upstream.status, text, contentType: upstream.headers.get("content-type") };
  };

  let current = originalUrl;
  let consentUsed = false;
  let redirects = 0;
  for (;;) {
    const headers = { ...UPSTREAM_HEADERS };
    if (jar.size) headers.cookie = [...jar.values()].join("; ");
    let upstream;
    try {
      upstream = await fetch(current, { headers, redirect: "manual" });
    } catch (e) {
      return { error: jsonResponse(502, { error: "upstream fetch failed" }) };
    }
    harvest(upstream);
    if (upstream.status < 300 || upstream.status >= 400) {
      return readBody(upstream);
    }
    const location = upstream.headers.get("location");
    if (!location) return readBody(upstream);
    let next;
    try { next = new URL(location, current); } catch (e) {
      return { error: jsonResponse(502, { error: "bad upstream redirect" }) };
    }
    if (next.hostname === "consent.youtube.com" && next.protocol === "https:") {
      if (consentUsed) {
        return { error: jsonResponse(502, { error: "upstream redirect not allowed" }) };
      }
      consentUsed = true;
      try {
        const consentResp = await fetch(next.href, { headers, redirect: "manual" });
        harvest(consentResp);
        /* Best-effort form cooperation: submit the consent page's
           first form (hidden fields) so YouTube actually records
           the consent, then retry the original with the jar.
           No form / unparsable form → cookie-only retry (v3
           behavior). A form leaving the allowlist aborts 502. */
        try {
          const consentHtml = await consentResp.text();
          const form = parseConsentForm(consentHtml, next.href);
          if (form && form.invalid) {
            return { error: jsonResponse(502, { error: "bad consent form action" }) };
          }
          if (form) {
            const formHeaders = { ...UPSTREAM_HEADERS, "content-type": "application/x-www-form-urlencoded" };
            if (jar.size) formHeaders.cookie = [...jar.values()].join("; ");
            const formResp = await fetch(form.action, {
              method: "POST",
              headers: formHeaders,
              body: new URLSearchParams(form.fields).toString(),
              redirect: "manual",
            });
            harvest(formResp);
          }
        } catch (e) { /* form cooperation is best-effort */ }
      } catch (e) {
        return { error: jsonResponse(502, { error: "upstream fetch failed" }) };
      }
      current = originalUrl;
      redirects = 0;
      continue;
    }
    if (next.protocol !== "https:" ||
        (next.hostname !== "www.youtube.com" && next.hostname !== "youtube.com")) {
      return { error: jsonResponse(502, { error: "upstream redirect not allowed" }) };
    }
    if (redirects >= 3) {
      return { error: jsonResponse(502, { error: "too many upstream redirects" }) };
    }
    redirects++;
    current = next.href;
  }
}

async function fetchUpstream(url, fallbackType) {
  const result = await fetchUpstreamText(url);
  if (result.error) return result.error;
  return new Response(result.text, {
    status: result.status,
    headers: {
      ...CORS_HEADERS,
      "content-type": result.contentType || fallbackType,
    },
  });
}

/* Channel-page extraction (server-side twin of the app's old
   parser): canonical link vs RSS-alternate channel_id must agree
   when both are present; avatar from og:image, else the first
   avatar thumbnails JSON URL — yt3 hosts only, bounded length. */
const AVATAR_RE = /^https:\/\/(yt3\.googleusercontent\.com|yt3\.ggpht\.com)\/[^\s"']+$/;
const CANONICAL_UC_RE = /\/channel\/(UC[0-9A-Za-z_-]{22})(?![0-9A-Za-z_-])/;
const RSS_UC_RE = /[?&]channel_id=(UC[0-9A-Za-z_-]{22})(?![0-9A-Za-z_-])/;

function validAvatarUrl(url) {
  return typeof url === "string" && url.length <= 600 && AVATAR_RE.test(url) ? url : "";
}

function extractChannelPage(text) {
  let canonical = "";
  let rss = "";
  for (const m of text.matchAll(/<link\b[^>]*>/g)) {
    const tag = m[0];
    const hrefM = /\bhref="([^"]*)"/.exec(tag);
    if (!hrefM) continue;
    if (!canonical && /\brel="canonical"/.test(tag)) {
      const uc = CANONICAL_UC_RE.exec(hrefM[1]);
      if (uc) canonical = uc[1];
    }
    if (!rss && hrefM[1].includes("feeds/videos.xml")) {
      const uc = RSS_UC_RE.exec(hrefM[1]);
      if (uc) rss = uc[1];
    }
  }
  if (canonical && rss && canonical !== rss) return { mismatch: true };
  const id = canonical || rss;
  if (!UC_RE.test(id)) return { mismatch: false, id: "" };
  let avatar = "";
  for (const m of text.matchAll(/<meta\b[^>]*>/g)) {
    if (!/\bproperty="og:image"/.test(m[0])) continue;
    const contentM = /\bcontent="([^"]*)"/.exec(m[0]);
    avatar = contentM ? validAvatarUrl(contentM[1]) : "";
    break;
  }
  if (!avatar) {
    const jsonM = /"avatar"\s*:\s*\{\s*"thumbnails"\s*:\s*\[\s*\{\s*"url"\s*:\s*"(https:\/\/yt3[^"\s]+)"/.exec(text);
    if (jsonM) avatar = validAvatarUrl(jsonM[1]);
  }
  return { mismatch: false, id, avatar };
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const params = url.searchParams;
    const gated = url.pathname === "/feed" || url.pathname === "/channel" || url.pathname === "/resolve";
    if (request.method === "OPTIONS") {
      if (gated && !originAllowed(request.headers.get("origin"))) {
        return jsonResponse(403, { error: "origin not allowed" });
      }
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (request.method !== "GET") {
      return jsonResponse(405, { error: "method not allowed" });
    }
    if (gated && !originAllowed(request.headers.get("origin"))) {
      return jsonResponse(403, { error: "origin not allowed" });
    }

    if (url.pathname === "/health") {
      return jsonResponse(200, { ok: true, service: "volish-votube" });
    }

    if (url.pathname === "/feed") {
      /* Bare-name feed restored WITH a client-side identity check:
         the app cross-verifies the first video's author (oEmbed)
         against the requested handle before trusting this feed —
         the worker alone cannot verify identity. */
      let upstreamUrl;
      let cacheable = false;
      if (params.has("id")) {
        const id = params.get("id") || "";
        if (!UC_RE.test(id)) return jsonResponse(400, { error: "bad channel id" });
        upstreamUrl = "https://www.youtube.com/feeds/videos.xml?channel_id=" + id;
        cacheable = true;
      } else if (params.has("user")) {
        const name = params.get("user") || "";
        if (!validUserName(name)) return jsonResponse(400, { error: "bad channel name" });
        upstreamUrl = "https://www.youtube.com/feeds/videos.xml?user=" + encodeURIComponent(name);
        cacheable = true;
      } else {
        return jsonResponse(400, { error: "bad channel id" });
      }

      /* Cache is best-effort only (storeInCache/cacheMatch never
         throw): a missing cache API must not break the response.
         OK feeds only, 15 minutes — feeds change often. */
      if (cacheable) {
        const hit = await cacheMatch(request);
        if (hit) return hit;
      }
      const response = await fetchUpstream(upstreamUrl, "text/xml; charset=utf-8");
      if (cacheable && response.status === 200) {
        await storeInCache(request, response, ctx, 900);
      }
      return response;
    }

    /* Handle/id resolution via the official YouTube Data API —
       the reliable path where page fetches hit the consent wall.
       The key lives ONLY in env.YOUTUBE_API_KEY (a Worker secret,
       see README); without it this endpoint answers 503 and the
       app falls back to /channel. One quota unit per call, and
       200s cache for an hour like channel pages. */
    if (url.pathname === "/resolve") {
      const present = ["id", "handle"].filter((k) => params.has(k));
      if (present.length !== 1) {
        return jsonResponse(400, { error: "expected exactly one of id, handle" });
      }
      let apiParam;
      if (present[0] === "id") {
        const id = params.get("id") || "";
        if (!UC_RE.test(id)) return jsonResponse(400, { error: "bad channel id" });
        apiParam = "id=" + encodeURIComponent(id);
      } else {
        const raw = params.get("handle") || "";
        const handle = raw.startsWith("@") ? raw.slice(1) : raw;
        if (!validHandle(handle)) return jsonResponse(400, { error: "bad handle" });
        apiParam = "forHandle=" + encodeURIComponent("@" + handle);
      }
      const key = env && typeof env.YOUTUBE_API_KEY === "string" ? env.YOUTUBE_API_KEY : "";
      if (!key) return jsonResponse(503, { error: "resolver not configured" });
      const hit = await cacheMatch(request);
      if (hit) return hit;
      let data;
      try {
        const googleResp = await fetch(
          "https://www.googleapis.com/youtube/v3/channels?part=id,snippet&" + apiParam +
          "&key=" + encodeURIComponent(key),
          { redirect: "follow" });
        if (!googleResp.ok) return jsonResponse(502, { error: "upstream fetch failed" });
        data = await googleResp.json();
      } catch (e) {
        return jsonResponse(502, { error: "upstream fetch failed" });
      }
      const items = data && Array.isArray(data.items) ? data.items : [];
      if (!items.length) return jsonResponse(404, { error: "channel not found" });
      const item = items[0] && typeof items[0] === "object" ? items[0] : {};
      const resId = typeof item.id === "string" ? item.id : "";
      if (!UC_RE.test(resId)) return jsonResponse(502, { error: "bad upstream channel id" });
      const snippet = item.snippet && typeof item.snippet === "object" ? item.snippet : {};
      const title = typeof snippet.title === "string" ? snippet.title.trim().slice(0, 200) : "";
      const rawHandle = typeof snippet.customUrl === "string"
        ? snippet.customUrl.trim().replace(/^@/, "") : "";
      const handle = /^[A-Za-z0-9._-]{3,30}$/.test(rawHandle) ? rawHandle : "";
      const thumbs = snippet.thumbnails && typeof snippet.thumbnails === "object" ? snippet.thumbnails : {};
      const avatarRaw = (thumbs.high && thumbs.high.url) || (thumbs.medium && thumbs.medium.url) ||
        (thumbs.default && thumbs.default.url) || "";
      const response = jsonResponse(200, { id: resId, title, handle, avatar: validAvatarUrl(avatarRaw) });
      await storeInCache(request, response, ctx, 3600);
      return response;
    }

    if (url.pathname === "/channel") {
      /* ?user= is gone here too (same correctness hazard as the
         feed): resolve the handle, or the id — nothing ambiguous. */
      if (params.has("user")) {
        return jsonResponse(400, { error: "user feed removed; use /channel then /feed?id=" });
      }
      const present = ["id", "handle"].filter((k) => params.has(k));
      if (present.length !== 1) {
        return jsonResponse(400, { error: "expected exactly one of id, handle" });
      }
      let upstreamUrl;
      if (present[0] === "id") {
        const id = params.get("id") || "";
        if (!UC_RE.test(id)) return jsonResponse(400, { error: "bad channel id" });
        upstreamUrl = "https://www.youtube.com/channel/" + id;
      } else {
        const raw = params.get("handle") || "";
        const handle = raw.startsWith("@") ? raw.slice(1) : raw;
        if (!validHandle(handle)) return jsonResponse(400, { error: "bad handle" });
        upstreamUrl = "https://www.youtube.com/@" + encodeURIComponent(handle);
      }
      /* Channel pages change rarely (id + avatar are stable), so
         the extracted JSON caches for an hour — most repeat lookups
         never reach YouTube at all. Same best-effort contract as
         feeds. The page HTML itself never leaves the worker: the
         app gets {id, avatar} JSON, which is all it ever used. */
      const hit = await cacheMatch(request);
      if (hit) return hit;
      const result = await fetchUpstreamText(upstreamUrl);
      if (result.error) return result.error;
      if (result.status === 404) {
        return jsonResponse(404, { error: "channel not found" });
      }
      if (result.status !== 200) {
        return jsonResponse(502, { error: "upstream fetch failed" });
      }
      const extracted = extractChannelPage(result.text);
      if (extracted.mismatch) {
        return jsonResponse(502, { error: "channel page mismatch" });
      }
      if (!extracted.id) {
        return jsonResponse(502, { error: "channel page has no id" });
      }
      const response = jsonResponse(200, { id: extracted.id, avatar: extracted.avatar });
      await storeInCache(request, response, ctx, 3600);
      return response;
    }

    return jsonResponse(404, { error: "not found" });
  },
};
