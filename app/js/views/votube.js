/* views/votube.js — Votube: a local, distraction-free YouTube surface.
   ------------------------------------------------------------------
   Three screens share this file:

     #/votube                  the feed: one section per channel, its
                               newest unwatched video as the lead card
     #/votube/channel/<UC id>  one channel: every saved video, newest first
     #/votube/watch/<video id> one video behind a play facade

   Votube is an Explore satellite: no tab, no counts in the chrome, no
   highlight yellow, no hero stage. It renders from the on-device cache
   first; the network (VS.votube) is touched only when the learner has
   turned it on (VS.votube.enabled()), and an undecided learner is asked
   in place — in the feed, on the channel, on the watch page, or inside
   the sheet that needs the network. Nothing plays until a tap on the
   watch facade presses play. Watched is quiet ink text plus a muted
   thumbnail, never a badge.

   Videos and channel titles are remote strings: every one sits in a
   <bdi dir="auto"> so an RTL title cannot scramble the line around it.
   ------------------------------------------------------------------ */
(function () {
  "use strict";
  const { html, icon } = VS;

  const plural = (n, one, many) =>
    typeof VS.plural === "function" ? VS.plural(n, one, many) : n + " " + (n === 1 ? one : many || one + "s");
  const escSel = (s) => (window.CSS && CSS.escape ? CSS.escape(String(s)) : String(s).replace(/"/g, ""));
  const decode = (s) => { try { return decodeURIComponent(String(s || "")); } catch (e) { return String(s || ""); } };
  const sanitizeId = (s) => String(s || "section").replace(/[^\w-]+/g, "-");

  /* ── Feature-detected APIs ──────────────────────────────────────
     Core and store land beside this file; until every function is
     there, each call fails soft to the cache and the empty states.

     Invariant: channels are the learner's content in IndexedDB. Only
     removeChannelWithUndo (explicit confirm + Undo) ever deletes one;
     fetch failures, pending states, list edits and search never
     remove or rewrite the stored list beyond resolve-migration. */
  const vtApi = () => (VS.votube && typeof VS.votube === "object" ? VS.votube : null);
  function vtCall(name, ...args) {
    const api = vtApi();
    if (!api || typeof api[name] !== "function") return undefined;
    try { return api[name](...args); } catch (e) { return undefined; }
  }
  function storeCall(name, ...args) {
    if (!VS.store || typeof VS.store[name] !== "function") return undefined;
    try { return VS.store[name](...args); } catch (e) { return undefined; }
  }
  function votubeSetting() {
    try {
      const s = VS.store && VS.store.settings ? VS.store.settings() : null;
      return s ? s.votubeOnline : undefined;
    } catch (e) { return undefined; }
  }
  function enabled() {
    const api = vtApi();
    if (api && typeof api.enabled === "function") {
      try { return !!api.enabled(); } catch (e) { /* fall through to the setting */ }
    }
    return votubeSetting() === true;
  }
  function undecided() {
    const api = vtApi();
    if (api && typeof api.undecided === "function") {
      try { return !!api.undecided(); } catch (e) { /* fall through */ }
    }
    return votubeSetting() === "ask";
  }
  /* Thumbnails are a network product too: no thumb URL is even built
     unless Votube is on, so Off and undecided render placeholders. */
  const canThumb = () => enabled();

  /* ── Module state ─────────────────────────────────────────────── */
  let navToken = 0;              // bumped on leave/start: late fetches stop touching the DOM
  // (checking/failed channel sets live with the checker, below.)
  let fetching = false;
  let feedList = "all";
  let lastView = "";
  let feedScroll = 0, restoreFeed = false, feedAutoTried = false;
  let channelScroll = 0, channelScrollId = "", restoreChannel = false, channelAutoTried = false;
  let currentChannelId = "", currentVideoId = "";
  let playerState = "idle";      // idle | unplayable | playing
  let playableCheckedFor = "";
  let chipScrollHandler = null;
  let askPending = null;         // the network action waiting on an Allow
  const askDismissed = {};       // context → panel put away for this visit ("Not now")
  const dialogInvokers = {};     // dialog id → the control that opened it
  const dialogInvokerDesc = {};  // dialog id → {action, id} of that control, for finding its twin after a re-render
  const suppressReturn = new Set();

  /* ── Dates ────────────────────────────────────────────────────── */
  function parseMs(v) {
    if (v == null || v === "") return 0;
    if (typeof v === "number" && isFinite(v)) return v;
    const t = v instanceof Date ? v.getTime() : Date.parse(String(v));
    return isNaN(t) ? 0 : t;
  }
  function absDate(v) {
    const ms = parseMs(v);
    if (!ms) return "";
    return new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  }
  function relDate(v) {
    const ms = parseMs(v);
    if (!ms) return "";
    const diff = Date.now() - ms;
    if (diff < 60000) return "just now";
    const mins = Math.floor(diff / 60000);
    if (mins < 60) return mins + " min ago";
    const hours = Math.floor(mins / 60);
    if (hours < 24) return plural(hours, "hour") + " ago";
    const days = Math.floor(hours / 24);
    if (days < 7) return plural(days, "day") + " ago";
    if (days < 30) return plural(Math.floor(days / 7), "week") + " ago";
    const months = Math.floor(days / 30);
    if (months < 12) return plural(months, "month") + " ago";
    return absDate(ms);
  }
  function formatChecked(ms) {
    if (!ms) return "";
    return new Date(ms).toLocaleString("en-GB", {
      day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
    });
  }
  function fetchedAtOf(ch) {
    const fromStore = parseMs(storeCall("votubeFetchedAt", ch.id));
    if (fromStore) return fromStore;
    const raw = ch.raw || {};
    return parseMs(raw.fetchedAt != null ? raw.fetchedAt : raw.lastChecked != null ? raw.lastChecked : raw.lastFetchedAt);
  }

  /* ── Cached data, normalised defensively ──────────────────────── */
  function normListIds(raw) {
    const src = raw && (raw.listIds || raw.lists || raw.list_ids);
    if (!Array.isArray(src)) return [];
    return src.map((x) => String(typeof x === "string" ? x : (x && (x.id || x._id)) || x))
      .filter((x) => x && x !== "[object Object]");
  }
  function rawLists() {
    const v = storeCall("votubeLists");
    return Array.isArray(v) ? v : [];
  }
  function lists() {
    return rawLists()
      .map((l) => ({
        id: String((l && (l.id || l._id || l.listId)) || ""),
        name: String((l && (l.name || l.title)) || "List"),
        raw: l || {},
      }))
      .filter((l) => l.id);
  }
  function listName(id) {
    const l = lists().find((x) => x.id === String(id));
    return l ? l.name : "";
  }
  function channels() {
    const raw = storeCall("votubeChannels");
    const list = Array.isArray(raw) ? raw : [];
    // A list may carry its channels instead of the channel carrying lists.
    const inverse = {};
    rawLists().forEach((l) => {
      const lid = String((l && (l.id || l._id)) || "");
      const members = l && (l.channelIds || l.channels);
      if (!lid || !Array.isArray(members)) return;
      members.forEach((m) => {
        const cid = String(typeof m === "string" ? m : (m && (m.id || m._id)) || "");
        if (cid) (inverse[cid] = inverse[cid] || []).push(lid);
      });
    });
    return list.map((c) => {
      const id = String((c && (c.id || c.channelId || c._id)) || "");
      const listIds = Array.from(new Set(normListIds(c).concat(inverse[id] || [])));
      return {
        id,
        title: String((c && (c.title || c.name)) || ""),
        handle: String((c && c.handle) || ""),
        avatar: String((c && c.avatar) || ""),
        listIds,
        raw: c || {},
      };
    }).filter((c) => c.id);
  }
  function channelById(id) {
    const sid = String(id || "");
    const found = channels().find((c) => c.id === sid);
    if (found) return found;
    const one = storeCall("votubeChannel", sid);
    if (!one) return null;
    const cid = String(one.id || one.channelId || one._id || sid);
    return {
      id: cid,
      title: String(one.title || one.name || ""),
      handle: String(one.handle || ""),
      avatar: String(one.avatar || ""),
      listIds: normListIds(one),
      raw: one,
    };
  }
  function normVideo(raw) {
    return {
      id: String((raw && (raw.id || raw.videoId)) || ""),
      title: String((raw && (raw.title || raw.name)) || "Untitled video"),
      description: String((raw && raw.description) || "").slice(0, 2000),
      published: raw ? (raw.published != null ? raw.published : raw.publishedAt != null ? raw.publishedAt : raw.date) : null,
      short: !!(raw && (raw.short || raw.isShort || raw.kind === "short")),
      // Only when a provider actually supplied one (RSS never does):
      // anything else is absent, and the card shows no badge at all.
      duration: (() => { const d = raw ? Number(raw.duration) : NaN; return Number.isFinite(d) && d > 0 ? Math.floor(d) : undefined; })(),
      watched: !!(raw && raw.watched),
    };
  }
  const byPublishedDesc = (a, b) => parseMs(b.published) - parseMs(a.published);
  function videosOf(channelId) {
    const v = storeCall("votubeVideos", channelId);
    const arr = Array.isArray(v) ? v : (v && Array.isArray(v.videos) ? v.videos : []);
    return arr.map(normVideo).filter((x) => x.id).sort(byPublishedDesc);
  }
  function watchedOf(video) {
    if (VS.store && typeof VS.store.votubeIsWatched === "function") {
      try { return !!VS.store.votubeIsWatched(video.id); } catch (e) { return !!video.watched; }
    }
    return !!video.watched;
  }
  function visibleChannels() {
    const all = channels();
    if (feedList !== "all" && !lists().some((l) => l.id === feedList)) feedList = "all";
    return feedList === "all" ? all : all.filter((c) => c.listIds.includes(feedList));
  }
  function channelsInList(listId) {
    return channels().filter((c) => c.listIds.includes(listId)).length;
  }
  function latestFetched(list) {
    return list.reduce((max, ch) => Math.max(max, fetchedAtOf(ch)), 0);
  }
  function findVideo(videoId) {
    const vid = String(videoId || "");
    for (const ch of channels()) {
      const hit = videosOf(ch.id).find((v) => v.id === vid);
      if (hit) return { channel: ch, video: hit };
    }
    return null;
  }
  const leadOf = (vids) => vids.find((v) => !watchedOf(v)) || vids[0] || null;

  const feedHref = () => "#/votube" + (feedList !== "all" ? "?list=" + encodeURIComponent(feedList) : "");
  const channelHref = (id) => "#/votube/channel/" + encodeURIComponent(id);
  const watchAddress = (id) => "#/votube/watch/" + encodeURIComponent(id);
  function externalWatchUrl(videoId) {
    const u = vtCall("watchUrl", videoId);
    return u ? String(u) : "https://www.youtube.com/watch?v=" + encodeURIComponent(videoId);
  }
  function initialsOf(title, handle) {
    const s = String(title || handle || "?").trim();
    return (s.charAt(0) || "?").toUpperCase();
  }
  /* A pending record saved from a paste has no title yet: its display
     name is the handle or name inside its id. Resolved records carry
     the title the feed gave them. */
  function displayTitle(ch) {
    if (!ch) return "Channel";
    if (ch.title) return ch.title;
    const id = String(ch.id || "");
    if (id.startsWith("p@")) return "@" + id.slice(2);
    if (id.startsWith("p~")) return id.slice(2);
    return "Channel";
  }
  function channelInitial(ch) {
    const fromHandle = ch && String(ch.id || "").startsWith("p@") ? (ch.handle || String(ch.id).slice(2)) : "";
    return initialsOf(fromHandle || displayTitle(ch), ch && ch.handle);
  }
  /* The channel picture when the store has one, over the initial
     beneath it: the avatar layer is absolutely positioned, so a
     broken image is simply removed by wireAvatars and the initial
     that was always there shows through. */
  function channelTile(channel, sizeClass) {
    const initial = channelInitial(channel);
    // The avatar layer follows the thumbnail gate: rendering a stored
    // URL is still a network fetch, so Off/undecided show the initial.
    const avatar = canThumb() && channel && typeof channel.avatar === "string" && channel.avatar ? channel.avatar : "";
    return html`<span class="votube-tile ${sizeClass || ""}" aria-hidden="true"><span class="votube-tile-initial">${initial}</span>${avatar ? html`<img class="votube-avatar" src="${avatar}" alt="" loading="lazy" data-initial="${initial}">` : ""}</span>`;
  }
  function wireAvatars(root) {
    if (!root || typeof root.querySelectorAll !== "function") return;
    root.querySelectorAll("img.votube-avatar").forEach((img) => {
      if (img.complete && img.naturalWidth === 0) img.remove();
      else img.addEventListener("error", () => img.remove(), { once: true });
    });
  }
  function handleText(handle) {
    const h = String(handle || "").replace(/^@+/, "");
    return h ? "@" + h : "";
  }
  /* The @handle line for a channel, on every surface that shows one
     (feed header, watch meta, channel head, channels rows) — omitted
     when the title shown already IS that handle (a pending record's
     fallback title), so the handle never prints twice. The block
     form is the sub-line under a title; the inline form sits beside
     the title or channel link in a meta row. */
  function handleLine(ch, shownTitle, cls) {
    const h = handleText(ch && ch.handle);
    if (!h || shownTitle === h) return "";
    return cls
      ? html` <span class="${cls}">${h}</span>`
      : html`<span class="votube-handle">${h}</span>`;
  }

  /* ── Shared fragments ─────────────────────────────────────────── */
  function askPanel(context, opts) {
    const variant = opts && opts.variant === "check";
    const text = variant
      ? "Votube can check this channel online through a public reader service — it can see which channel you asked for."
      : "Votube checks your channels through a public reader service. It can see which channel you asked for; your channels stay on this device.";
    return html`
      <div class="votube-ask${context === "feed" ? " votube-ask-feed" : ""}">
        <p class="votube-ask-text">${text}</p>
        <div class="votube-ask-actions">
          <button class="btn btn-primary" type="button" data-action="votube-ask-allow" data-context="${context}">${variant ? "Allow and check" : "Allow"}</button>
          <button class="btn btn-quiet" type="button" data-action="votube-ask-no" data-context="${context}">Not now</button>
        </div>
      </div>`;
  }
  const showAsk = (context) => undecided() && !askDismissed[context];

  function thumbImg(video, inSpan) {
    if (canThumb()) {
      const url = vtCall("thumbUrl", video.id);
      if (url) {
        return html`<img class="votube-thumb-img" src="${String(url)}" alt="" width="480" height="360" loading="lazy">`;
      }
    }
    return inSpan
      ? html`<span class="votube-thumb-placeholder" aria-hidden="true">${icon("screen")}</span>`
      : html`<div class="votube-thumb-placeholder" aria-hidden="true">${icon("screen")}</div>`;
  }
  function metaLine(video) {
    const abs = absDate(video.published);
    const watched = watchedOf(video);
    return html`
      <p class="votube-meta">
        ${watched ? "" : html`<span class="votube-new-dot" aria-hidden="true"></span>`}
        <span class="votube-meta-item" ${abs ? VS.raw('title="' + VS.escape(abs) + '"') : ""}>${relDate(video.published)}</span>
        ${video.short ? html`<span class="votube-short-chip">Short</span>` : ""}
        ${watched ? html`<span class="votube-watched">${icon("check", "icon-sm")}Watched</span>` : ""}
      </p>`;
  }
  /* m:ss under an hour, h:mm:ss above; anything unusable is "". */
  function formatDuration(seconds) {
    const n = Number(seconds);
    if (!Number.isFinite(n) || n <= 0) return "";
    const total = Math.floor(n);
    const s = total % 60;
    const m = Math.floor(total / 60) % 60;
    const h = Math.floor(total / 3600);
    const ss = String(s).padStart(2, "0");
    if (h > 0) return h + ":" + String(m).padStart(2, "0") + ":" + ss;
    return m + ":" + ss;
  }
  function videoCard(video, lead) {
    const watched = watchedOf(video);
    const dur = formatDuration(video.duration);
    return html`
      <article class="votube-card${lead ? " is-lead" : ""}${watched ? " is-watched" : ""}">
        <div class="votube-thumb">${thumbImg(video, false)}<span class="votube-play-hint" aria-hidden="true">${icon("play", "icon-sm")}</span>${dur ? html`<span class="votube-duration" aria-hidden="true">${dur}</span>` : ""}</div>
        <div class="votube-card-body">
          <h3 class="votube-card-title"><a class="votube-card-link" href="${watchAddress(video.id)}"><bdi dir="auto">${video.title}</bdi></a></h3>
          ${metaLine(video)}
        </div>
      </article>`;
  }
  function miniCard(video) {
    const watched = watchedOf(video);
    return html`
      <a class="votube-mini${watched ? " is-watched" : ""}" href="${watchAddress(video.id)}">
        <span class="votube-mini-thumb">${thumbImg(video, true)}</span>
        <span class="votube-mini-body">
          <span class="votube-mini-title"><bdi dir="auto">${video.title}</bdi></span>
          <span class="votube-mini-meta">${watched ? "" : html`<span class="votube-new-dot" aria-hidden="true"></span>`}<span>${relDate(video.published)}</span>${video.short ? html`<span class="votube-short-chip">Short</span>` : ""}</span>
        </span>
      </a>`;
  }
  function statusLine(list, extraLists, isFeed) {
    if (fetching) return html`<p class="votube-status" role="status">Checking…</p>`;
    const bits = [];
    const latest = latestFetched(list);
    const offline = isFeed && typeof navigator !== "undefined" && navigator.onLine === false;
    if (latest) bits.push(html`<span>Last checked ${formatChecked(latest)}</span>`);
    if (offline && latest) bits.push(html`<span>You're offline. Showing your saved videos.</span>`);
    if (extraLists && extraLists.length) {
      bits.push(html`<span class="votube-status-lists">In: ${extraLists.map((n, i) => html`${i ? ", " : ""}<bdi dir="auto">${n}</bdi>`)}</span>`);
    }
    if (!bits.length) {
      if (!enabled() && undecided()) bits.push(html`<span>Not checked yet.</span>`);
      else if (!enabled()) bits.push(html`<span>Votube is off. Showing your saved videos.</span>`);
      else if (offline) bits.push(html`<span>You're offline. Showing your saved videos.</span>`);
      else bits.push(html`<span>Not checked yet.</span>`);
    }
    return html`<p class="votube-status">${bits.map((b, i) => html`${i ? " · " : ""}${b}`)}</p>`;
  }
  function rerender() {
    if (VS.app && typeof VS.app.render === "function") VS.app.render();
  }
  function restoreScrollTo(y) {
    if (!y) return;
    requestAnimationFrame(() => {
      const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      window.scrollTo(0, Math.min(y, max));
    });
  }

  /* ── Fetching ─────────────────────────────────────────────────── */
  /* One background checker for every surface: refresh, mount checks,
     a fresh add, a retry. It dedupes in-flight ids, migrates a pending
     record to its UC id (or UC-direct title fill) through
     votubeResolveChannel, then caches the videos under the final id.
     The store writes land even if the learner has since navigated
     away; only the re-render is token-guarded (and never under an
     open sheet, whose state the background must not repaint). */
  const checkingChannels = new Set();
  const failedChannels = new Set();
  const failedCodes = new Map(); // channel id → last failure code ("quota" speaks differently)
  function markFailed(id, code) {
    failedChannels.add(id);
    failedCodes.set(id, code || "failed");
  }
  function clearFailed(id) {
    failedChannels.delete(id);
    failedCodes.delete(id);
  }
  function failedCopy(code) {
    return code === "quota"
      ? "The reader is busy right now (daily limit). Try again later."
      : "Couldn't check this channel yet.";
  }
  const isVotubeView = () => !!(
    VS.app && VS.app.current &&
    ["votube", "votubeChannels", "votubeChannel", "votubeWatch"].includes(VS.app.current())
  );
  function anyVotubeDialogOpen() {
    return ["votubeAdd", "votubeLists", "votubeChannelLists"].some((id) => {
      const d = document.getElementById(id);
      return !!(d && d.open);
    });
  }
  function rerenderIfHere() {
    if (!isVotubeView() || anyVotubeDialogOpen()) return;
    const cur = VS.app.current();
    // The watch page shows no tiles, and repainting it would restart
    // a playing embed — the avatar simply appears next visit there.
    if (cur === "votubeWatch") return;
    if (cur === "votubeChannels") repaintChannelsList();
    else rerender();
  }
  /* Best-effort channel picture, fetched after the check itself has
     succeeded and never awaited by it: the feed must not wait on a
     page scrape. RSS carries no channel image, so this page fetch is
     the only source besides a page-path fetchFeed result (which
     resolveChannel above already stored — then rec.avatar is set and
     this does nothing). The resolve call carries empty title/handle
     so it can only fill the avatar, never blank anything. */
  function fetchAvatarInBackground(finalId) {
    try {
      const api = vtApi();
      if (!api || typeof api.channelAvatar !== "function") return;
      const rec = channelById(finalId);
      if (!rec || rec.avatar) return;
      if (typeof api.refForChannel !== "function") return;
      const ref = api.refForChannel({ id: finalId, title: rec.title || "", handle: rec.handle || "" });
      if (!ref) return;
      Promise.resolve(api.channelAvatar(ref)).then((avatar) => {
        if (!avatar || typeof avatar !== "string") return;
        storeCall("votubeResolveChannel", finalId, { id: finalId, title: "", handle: "", avatar });
        rerenderIfHere();
      }).catch(() => { /* best-effort: the initial tile stands */ });
    } catch (e) { /* best-effort: the initial tile stands */ }
  }
  async function checkChannel(channel, opts) {
    const quiet = !!(opts && opts.fromRefresh);
    if (!enabled() || !channel || !channel.id) return false;
    const startId = String(channel.id);
    if (checkingChannels.has(startId)) return false;
    const api = vtApi();
    if (!api || typeof api.fetchFeed !== "function" || typeof api.refForChannel !== "function") {
      markFailed(startId, "failed");
      return false;
    }
    checkingChannels.add(startId);
    clearFailed(startId); // a fresh attempt supersedes the last failure's code
    const tk = navToken;
    let finalId = "";
    try {
      const ref = api.refForChannel({ id: startId, title: channel.title || "", handle: channel.handle || "" });
      if (!ref) throw codedErrorLike("failed");
      const res = await api.fetchFeed(ref);
      if (!res || !res.channel || !res.channel.id || !Array.isArray(res.videos)) throw codedErrorLike("failed");
      finalId = String(res.channel.id);
      const resolved = storeCall("votubeResolveChannel", startId, res.channel);
      if (resolved && resolved.channel && resolved.channel.id) finalId = String(resolved.channel.id);
      else if (typeof resolved === "string" && resolved) finalId = resolved;
      // votubeSetVideos stamps fetchedAt from its third argument.
      storeCall("votubeSetVideos", finalId, res.videos, Date.now());
      clearFailed(startId);
      clearFailed(finalId);
      // Fire-and-forget: its promise settles after this check's own
      // finally re-render, so the picture lands behind the videos.
      fetchAvatarInBackground(finalId);
      return finalId;
    } catch (e) {
      markFailed(startId, e && e.code ? String(e.code) : "failed");
      return false;
    } finally {
      checkingChannels.delete(startId);
      if (finalId) checkingChannels.delete(finalId);
      if (!quiet && tk === navToken && isVotubeView() && !anyVotubeDialogOpen()) {
        if (VS.app.current() === "votubeChannels") repaintChannelsList();
        else rerender();
      }
    }
  }
  function codedErrorLike(code) { const e = new Error(code); e.code = code; return e; }
  async function runFetch(list, tk, toastMsg) {
    if (fetching || !list.length) return;
    fetching = true;
    rerender(); // the flat "Checking…" status; there is no spinner to wait on
    let successes = 0;
    for (const ch of list) {
      if (tk !== navToken) { fetching = false; return; }
      if (await checkChannel(ch, { fromRefresh: true })) successes += 1;
    }
    fetching = false;
    if (tk !== navToken) return;
    rerender();
    if (toastMsg && successes > 0 && VS.toast) VS.toast(toastMsg);
  }
  function retryChannel(id) {
    const ch = channelById(id);
    if (!ch) return;
    const view = VS.app && VS.app.current ? VS.app.current() : "votube";
    const context = view === "votubeChannel" ? "channel" : view === "votubeChannels" ? "channels" : "feed";
    gateNetwork(context, () => {
      const p = checkChannel(ch);
      rerender();
      return p;
    });
  }
  function gateNetwork(context, pending) {
    if (enabled()) { if (pending) pending(); return true; }
    if (undecided()) {
      askPending = pending || null;
      askDismissed[context] = false;
      if (context === "add") drawAdd();
      else rerender();
      return false;
    }
    if (VS.toast) VS.toast("Votube is off. Turn it on in Settings to check your channels.");
    return false;
  }
  function handleAskAllow(context) {
    try { if (VS.store && VS.store.setSetting) VS.store.setSetting("votubeOnline", true); } catch (e) { /* stay undecided */ }
    askDismissed[context] = false;
    const run = askPending;
    askPending = null;
    if (context === "add") drawAdd();
    else rerender();
    if (run) run();
  }
  function handleAskNo(context) {
    askPending = null;
    askDismissed[context] = true;
    if (context === "add") drawAdd();
    else rerender();
  }
  const askActions = {
    "votube-ask-allow"(el) { handleAskAllow(el.dataset.context || "feed"); },
    "votube-ask-no"(el) { handleAskNo(el.dataset.context || "feed"); },
  };

  /* ── Body-level sheets ────────────────────────────────────────── */
  /* A sheet mutation re-renders the page behind the dialog, which
     detaches the invoker element. Remember its data-action/data-id
     alongside it so the close handler can focus the twin the
     re-render built, instead of dropping focus on the view. */
  function rememberInvoker(id, el) {
    const target = el && document.contains(el) ? el : document.activeElement;
    dialogInvokers[id] = target;
    const d = target && target.dataset;
    dialogInvokerDesc[id] = {
      action: d && d.action ? String(d.action) : "",
      id: d && d.id ? String(d.id) : "",
    };
  }
  function ensureDialog(id, labelledBy) {
    let dlg = document.getElementById(id);
    if (dlg) return dlg;
    dlg = document.createElement("dialog");
    dlg.id = id;
    dlg.className = "sheet votube-sheet";
    dlg.setAttribute("aria-labelledby", labelledBy);
    dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener("close", () => {
      if (suppressReturn.has(id)) { suppressReturn.delete(id); return; }
      const invoker = dialogInvokers[id];
      if (invoker && document.contains(invoker)) { invoker.focus({ preventScroll: true }); return; }
      const desc = dialogInvokerDesc[id];
      if (desc && desc.action) {
        const sel = '[data-action="' + escSel(desc.action) + '"]' +
          (desc.id ? '[data-id="' + escSel(desc.id) + '"]' : "");
        const twin = document.querySelector(sel);
        if (twin) { twin.focus({ preventScroll: true }); return; }
      }
      const h1 = document.querySelector("#view h1");
      if (h1) {
        if (!h1.hasAttribute("tabindex")) h1.setAttribute("tabindex", "-1");
        h1.focus({ preventScroll: true });
      }
    });
    document.body.appendChild(dlg);
    return dlg;
  }
  function closeDialog(id, suppress) {
    const dlg = document.getElementById(id);
    if (!dlg || !dlg.open) return;
    if (suppress) suppressReturn.add(id);
    dlg.close();
  }
  function closeDialogs(suppress) {
    closeDialog("votubeAdd", suppress);
    closeDialog("votubeLists", suppress);
    closeDialog("votubeChannelLists", suppress);
  }
  function drawDialog(id, markup, focusSel) {
    const dlg = document.getElementById(id);
    if (!dlg) return;
    const top = dlg.scrollTop;
    dlg.innerHTML = String(markup);
    dlg.scrollTop = top;
    if (focusSel) {
      const el = dlg.querySelector(focusSel);
      if (el) { el.focus(); if (el.select && /INPUT|TEXTAREA/.test(el.tagName)) el.select(); }
    }
  }
  function sheetHead(titleId, titleHtml) {
    return html`
      <div class="sheet-head">
        <h2 id="${titleId}">${titleHtml}</h2>
        <button class="icon-btn" type="button" data-action="${titleId === "votubeAddTitle" ? "votube-add-close" : titleId === "votubeListsTitle" ? "votube-lists-close" : "votube-channel-lists-close"}" aria-label="Close">${icon("x")}</button>
      </div>`;
  }

  /* ── Add a channel sheet ──────────────────────────────────────── */
  const addSt = {
    step: "input", input: "", error: "",
    selected: [], showNewList: false, newListName: "",
    duplicateId: "", addedId: "",
  };
  let addToken = 0;
  const ADD_ERRORS = {
    badformat: "Paste a YouTube channel link, an @handle, or a channel ID.",
    video: "We couldn't find that video's channel. Check the link, or paste the channel ID (it starts with UC).",
  };

  function addMarkup() {
    if (addSt.step === "added") {
      return html`
        ${sheetHead("votubeAddTitle", html`Add a channel`)}
        <div class="sheet-body">
          <div class="votube-ask">
            <p class="votube-ask-text">Added to your channels. Votube can check it online through a public reader service — it can see which channel you asked for.</p>
            <div class="votube-ask-actions">
              <button class="btn btn-primary" type="button" data-action="votube-add-check-now">Check now</button>
              <button class="btn btn-quiet" type="button" data-action="votube-add-later">Later</button>
            </div>
          </div>
        </div>
        <div class="sheet-foot"><button class="btn" type="button" data-action="votube-add-close">Close</button></div>`;
    }
    const finding = addSt.step === "finding";
    const allLists = lists();
    const body = html`
      ${addSt.duplicateId ? html`
        <div class="votube-duplicate-block">
          <p class="votube-duplicate">Already in your channels.</p>
          <a class="link-btn" data-add-open-channel href="${channelHref(addSt.duplicateId)}">Open channel</a>
        </div>` : ""}
      <label class="form-field"><span>Channel URL or @handle</span>
        <input data-add-input maxlength="300" dir="auto" value="${addSt.input}" inputmode="url"
          autocomplete="off" spellcheck="false" aria-describedby="votubeAddHint${addSt.error ? " votubeAddError" : ""}"
          ${addSt.error ? VS.raw('aria-invalid="true"') : ""}></label>
      <p class="hint" id="votubeAddHint">Paste a link to the channel, your @handle, or a channel ID starting with UC.</p>
      ${addSt.error ? html`<p class="votube-form-error" id="votubeAddError" role="alert">${addSt.error}</p>` : ""}
      ${finding ? html`<p class="votube-find-status" role="status">Looking up that video's channel…</p>` : ""}
      ${allLists.length ? html`
        <fieldset class="votube-list-picks">
          <legend>Add to lists</legend>
          ${allLists.map((l) => html`
            <label class="votube-check-row">
              <input type="checkbox" data-add-list value="${l.id}" ${addSt.selected.includes(l.id) ? VS.raw("checked") : ""}>
              <span class="votube-check-name"><bdi dir="auto">${l.name}</bdi></span>
            </label>`)}
        </fieldset>` : ""}
      ${addSt.showNewList ? html`
        <div class="votube-new-list">
          <label class="form-field"><span>New list name</span>
            <input data-add-newlist-name maxlength="40" dir="auto" value="${addSt.newListName}" autocomplete="off"></label>
        </div>` : html`<button class="link-btn" type="button" data-action="votube-add-newlist">Add a new list</button>`}
    `;
    return html`
      ${sheetHead("votubeAddTitle", html`Add a channel`)}
      <form data-form="votube-add">
        <div class="sheet-body">${body}</div>
        <div class="sheet-foot">
          <button class="btn" type="button" data-action="votube-add-close">Cancel</button>
          <button class="btn btn-primary" type="submit" ${finding ? VS.raw("disabled") : ""}>Add channel</button>
        </div>
      </form>`;
  }
  function drawAdd(focusSel) { drawDialog("votubeAdd", addMarkup(), focusSel); }
  function ensureAddDialog() {
    const dlg = ensureDialog("votubeAdd", "votubeAddTitle");
    if (dlg.dataset.bound) return dlg;
    dlg.dataset.bound = "true";
    dlg.addEventListener("input", (e) => {
      if (e.target.matches("[data-add-input]")) addSt.input = e.target.value;
      if (e.target.matches("[data-add-newlist-name]")) addSt.newListName = e.target.value;
      const err = dlg.querySelector(".votube-form-error");
      if (err && (e.target.matches("[data-add-input]") || e.target.matches("[data-add-newlist-name]"))) err.remove();
    });
    dlg.addEventListener("change", (e) => {
      if (!e.target.matches("[data-add-list]")) return;
      addSt.selected = VS.$$("input[data-add-list]:checked", dlg).map((i) => i.value);
    });
    dlg.addEventListener("submit", (e) => {
      e.preventDefault();
      if (e.target.matches("[data-form='votube-add']")) confirmAdd();
    });
    return dlg;
  }
  function openAdd(invoker) {
    addToken += 1;
    addSt.step = "input";
    addSt.input = "";
    addSt.error = "";
    addSt.showNewList = false;
    addSt.newListName = "";
    addSt.duplicateId = "";
    addSt.addedId = "";
    addSt.selected = feedList !== "all" && lists().some((l) => l.id === feedList) ? [feedList] : [];
    const dlg = ensureAddDialog();
    rememberInvoker("votubeAdd", invoker);
    drawAdd();
    if (!dlg.open) dlg.showModal();
    const input = dlg.querySelector("[data-add-input]");
    if (input) input.focus();
  }
  function findDuplicateChannel(record) {
    const byId = channelById(record.id);
    if (byId) return byId;
    if (record.id.startsWith("p@") && record.handle) {
      const h = String(record.handle).toLowerCase();
      const byHandle = channels().find((c) => c.handle && c.handle.toLowerCase() === h);
      if (byHandle) return byHandle;
    }
    return null;
  }
  function localParseRef(text) {
    // Only used when core parseInput is somehow absent; mirrors its kinds.
    if (/^UC[\w-]{10,}$/.test(text)) return { kind: "channelId", id: text };
    if (text.startsWith("@")) return { kind: "handle", handle: text.slice(1) };
    const watch = /[?&]v=([0-9A-Za-z_-]{11})/.exec(text);
    if (/youtube\.com/i.test(text) && watch) return { kind: "video", id: watch[1] };
    const at = /youtube\.com\/@([^/?#\s]+)/i.exec(text);
    if (at) return { kind: "handle", handle: at[1] };
    if (!/[\s/?#:@]/.test(text) && text.length >= 3) return { kind: "user", name: text };
    return null;
  }
  function finishAddedEnabled(addedId) {
    const ch = channelById(addedId);
    const onFeed = VS.app && VS.app.current && VS.app.current() === "votube";
    if (onFeed) suppressReturn.add("votubeAdd");
    closeDialog("votubeAdd");
    addSt.step = "input";
    addSt.addedId = "";
    let undoId = addedId;
    if (ch) {
      // Undo follows the record if the check migrates pending → UC.
      checkChannel(ch).then((fid) => { if (fid) undoId = String(fid); });
    }
    rerender();
    if (VS.toast) {
      VS.toast("Channel added — checking for its latest videos.", {
        label: "Undo",
        run() { storeCall("votubeRemoveChannel", undoId); rerender(); },
      });
    }
    if (onFeed) {
      const heading = VS.$('[data-channel-section="' + escSel(addedId) + '"] .votube-channel-name');
      if (heading) heading.focus();
    }
  }
  async function confirmAdd() {
    if (addSt.step === "finding" || addSt.step === "added") return;
    const dlg = document.getElementById("votubeAdd");
    const input = dlg && dlg.querySelector("[data-add-input]");
    const text = (input ? input.value : addSt.input || "").trim();
    addSt.input = input ? input.value : addSt.input;
    const badFormat = () => {
      addSt.error = ADD_ERRORS.badformat;
      drawAdd("[data-add-input]");
    };
    if (!text) { badFormat(); return; }
    const api = vtApi();
    let ref = null;
    if (api && typeof api.parseInput === "function") {
      try { ref = api.parseInput(text); } catch (e) { ref = null; }
    } else {
      ref = localParseRef(text);
    }
    if (!ref) { badFormat(); return; }

    const kind = String(ref.kind || ref.type || "");
    let record = null;
    if (kind === "video" || kind === "watch") {
      const vid = String(ref.videoId || ref.videoID || ref.id || "");
      if (!vid || !api || typeof api.channelFromVideo !== "function") { badFormat(); return; }
      addSt.step = "finding";
      addSt.error = "";
      drawAdd("[data-add-input]");
      const myToken = ++addToken;
      let meta = null;
      try { meta = await api.channelFromVideo(vid); } catch (e) { meta = null; }
      if (myToken !== addToken || addSt.step !== "finding") return;
      addSt.step = "input";
      if (!meta || !meta.handle) {
        addSt.error = ADD_ERRORS.video;
        drawAdd("[data-add-input]");
        return;
      }
      record = {
        id: "p@" + String(meta.handle).toLowerCase(),
        title: String(meta.title || ""),
        handle: String(meta.handle),
      };
    } else if (kind === "channelId") {
      record = { id: String(ref.id || ""), title: "", handle: "" };
    } else if (kind === "handle") {
      const h = String(ref.handle || "");
      record = { id: "p@" + h.toLowerCase(), title: "", handle: h };
    } else if (kind === "user") {
      record = { id: "p~" + String(ref.name || ""), title: "", handle: "" };
    } else {
      badFormat();
      return;
    }
    if (!record.id) { badFormat(); return; }

    // Duplicate first: no list is created for a channel already here.
    const existing = findDuplicateChannel(record);
    if (existing) {
      addSt.duplicateId = existing.id;
      addSt.error = "";
      drawAdd("[data-add-open-channel]");
      return;
    }
    addSt.duplicateId = "";

    const listIds = addSt.selected.slice();
    const newName = String(addSt.newListName || "").trim();
    if (newName) {
      let r;
      try { r = await storeCall("votubeListCreate", newName); } catch (e) { r = null; }
      if (r && (r.ok === false || r.error)) {
        addSt.error = listErrorText(r.error);
        drawAdd("[data-add-newlist-name]");
        return;
      }
      const created = r && (r.list || r);
      let nid = created ? String(created.id || created._id || "") : "";
      if (!nid) {
        const found = lists().find((l) => l.name.toLowerCase() === newName.toLowerCase());
        nid = found ? found.id : "";
      }
      if (nid && !listIds.includes(nid)) listIds.push(nid);
    }

    let res;
    try { res = await storeCall("votubeAddChannel", record, listIds); } catch (e) { res = null; }
    if (res && res.error) {
      const ec = String(res.error);
      if (/duplicate|already|exists/i.test(ec)) {
        const ex = findDuplicateChannel(record);
        addSt.duplicateId = ex ? ex.id : record.id;
        drawAdd("[data-add-open-channel]");
        return;
      }
      addSt.error = ec === "full"
        ? "You have reached the channel limit — remove one first."
        : "That channel couldn't be added. Try again.";
      drawAdd("[data-add-input]");
      return;
    }
    if (res && res.added === false) {
      const ex = findDuplicateChannel(record);
      addSt.duplicateId = ex ? ex.id : record.id;
      drawAdd("[data-add-open-channel]");
      return;
    }
    const addedRaw = (res && res.channel) || record;
    const addedId = String(addedRaw.id || addedRaw.channelId || record.id);
    addSt.addedId = addedId;

    if (enabled()) {
      finishAddedEnabled(addedId);
    } else if (undecided()) {
      // Saved locally; the sheet itself now asks about checking it.
      addSt.step = "added";
      addSt.error = "";
      drawAdd("[data-action='votube-add-check-now']");
    } else {
      closeDialog("votubeAdd");
      addSt.step = "input";
      addSt.addedId = "";
      rerender();
      if (VS.toast) VS.toast("Channel added. Turn Votube on in Settings to check for new videos.");
    }
  }

  /* ── Lists sheet ──────────────────────────────────────────────── */
  const listsSt = { createName: "", createError: "", renameId: "", renameName: "", renameError: "" };
  function listErrorText(code) {
    const c = String(code || "");
    if (c === "empty" || c === "name") return "Give the list a name.";
    if (c === "duplicate") return "A list with that name already exists.";
    if (c === "limit" || c === "full") return "You have reached the list limit — delete one first.";
    if (c === "reserved") return "“All” shows every channel — choose another name.";
    if (c === "missing") return "That list is no longer here.";
    return "That list couldn't be saved.";
  }
  function listRow(l) {
    const n = channelsInList(l.id);
    if (listsSt.renameId === l.id) {
      return html`<li class="votube-list-row is-renaming">
        <form class="votube-rename-form" data-form="votube-list-rename">
          <label class="form-field"><span>Rename “<bdi dir="auto">${l.name}</bdi>”</span>
            <input data-rename-input maxlength="40" dir="auto" value="${listsSt.renameName}" autocomplete="off"></label>
          ${listsSt.renameError ? html`<p class="votube-form-error" role="alert">${listsSt.renameError}</p>` : ""}
          <div class="votube-rename-actions">
            <button class="btn btn-primary" type="submit">Save</button>
            <button class="btn btn-quiet" type="button" data-action="votube-list-rename-cancel" data-id="${l.id}">Cancel</button>
          </div>
        </form>
      </li>`;
    }
    return html`<li class="votube-list-row">
      <span class="votube-list-name"><bdi dir="auto">${l.name}</bdi></span>
      <span class="votube-list-count">${plural(n, "channel")}</span>
      <span class="votube-list-actions">
        <button class="icon-btn" type="button" data-action="votube-list-rename" data-id="${l.id}"
          aria-label="Rename “${l.name}”" title="Rename">${icon("pen", "icon-sm")}</button>
        <button class="icon-btn" type="button" data-action="votube-list-delete" data-id="${l.id}"
          aria-label="Delete “${l.name}”" title="Delete">${icon("trash", "icon-sm")}</button>
      </span>
    </li>`;
  }
  function listsMarkup() {
    const all = lists();
    return html`
      ${sheetHead("votubeListsTitle", html`Your lists`)}
      <div class="sheet-body">
        <form data-form="votube-lists-create">
          <label class="form-field"><span>New list</span>
            <input data-lists-new maxlength="40" dir="auto" value="${listsSt.createName}" autocomplete="off"></label>
          ${listsSt.createError ? html`<p class="votube-form-error" role="alert">${listsSt.createError}</p>` : ""}
          <button class="btn btn-primary" type="submit">${icon("plus", "icon-sm")}<span>Add list</span></button>
        </form>
        ${all.length
          ? html`<ul class="votube-lists-list">${all.map(listRow)}</ul>`
          : html`<p class="votube-no-lists">No lists yet. A list only filters your feed — a channel can be in more than one.</p>`}
        <p class="hint">Deleting a list never deletes its channels.</p>
      </div>
      <div class="sheet-foot"><button class="btn" type="button" data-action="votube-lists-close">Done</button></div>`;
  }
  function drawLists(focusSel) { drawDialog("votubeLists", listsMarkup(), focusSel); }
  function ensureListsDialog() {
    const dlg = ensureDialog("votubeLists", "votubeListsTitle");
    if (dlg.dataset.bound) return dlg;
    dlg.dataset.bound = "true";
    dlg.addEventListener("input", (e) => {
      if (e.target.matches("[data-lists-new]")) { listsSt.createName = e.target.value; listsSt.createError = ""; }
      if (e.target.matches("[data-rename-input]")) { listsSt.renameName = e.target.value; listsSt.renameError = ""; }
      const err = dlg.querySelector(".votube-form-error");
      if (err) err.remove();
    });
    dlg.addEventListener("submit", (e) => {
      e.preventDefault();
      if (e.target.matches("[data-form='votube-lists-create']")) createList();
      else if (e.target.matches("[data-form='votube-list-rename']")) renameList();
    });
    return dlg;
  }
  function openLists(invoker) {
    listsSt.createName = "";
    listsSt.createError = "";
    listsSt.renameId = "";
    listsSt.renameName = "";
    listsSt.renameError = "";
    const dlg = ensureListsDialog();
    rememberInvoker("votubeLists", invoker);
    drawLists();
    if (!dlg.open) dlg.showModal();
    const input = dlg.querySelector("[data-lists-new]");
    if (input) input.focus();
  }
  async function createList() {
    const dlg = document.getElementById("votubeLists");
    const input = dlg && dlg.querySelector("[data-lists-new]");
    const name = input ? input.value : listsSt.createName;
    let r;
    try { r = await storeCall("votubeListCreate", name); } catch (e) { r = null; }
    if (r && (r.ok === false || r.error)) {
      listsSt.createName = name;
      listsSt.createError = listErrorText(r.error);
      drawLists("[data-lists-new]");
      return;
    }
    listsSt.createName = "";
    listsSt.createError = "";
    rerender();
    drawLists("[data-lists-new]");
  }
  async function renameList() {
    if (!listsSt.renameId) return;
    const dlg = document.getElementById("votubeLists");
    const input = dlg && dlg.querySelector("[data-rename-input]");
    const name = input ? input.value : listsSt.renameName;
    const id = listsSt.renameId;
    let r;
    try { r = await storeCall("votubeListRename", id, name); } catch (e) { r = null; }
    if (r && (r.ok === false || r.error)) {
      listsSt.renameName = name;
      listsSt.renameError = listErrorText(r.error);
      drawLists("[data-rename-input]");
      return;
    }
    listsSt.renameId = "";
    listsSt.renameName = "";
    listsSt.renameError = "";
    rerender();
    drawLists('[data-action="votube-list-rename"][data-id="' + escSel(id) + '"]');
    const renamed = (r && r.list && r.list.name) || name;
    if (VS.toast) VS.toast("Renamed to “" + renamed + "”");
  }

  /* ── One channel's lists sheet ────────────────────────────────── */
  const chanListsSt = { channelId: "", title: "" };
  function channelListsMarkup() {
    const ch = channelById(chanListsSt.channelId);
    const mine = ch ? ch.listIds : [];
    const all = lists();
    return html`
      ${sheetHead("votubeChannelListsTitle", html`Lists for <bdi dir="auto">${chanListsSt.title || (ch && displayTitle(ch)) || "channel"}</bdi>`)}
      <div class="sheet-body">
        <p class="votube-sheet-note">Choose where <bdi dir="auto">${chanListsSt.title || (ch && displayTitle(ch)) || "this channel"}</bdi> appears. Changes save straight away.</p>
        ${all.length ? html`
          <fieldset class="votube-list-picks">
            <legend>Lists</legend>
            ${all.map((l) => html`
              <label class="votube-check-row">
                <input type="checkbox" data-channel-list value="${l.id}" ${mine.includes(l.id) ? VS.raw("checked") : ""}>
                <span class="votube-check-name"><bdi dir="auto">${l.name}</bdi></span>
              </label>`)}
          </fieldset>`
          : html`<p class="votube-no-lists">No lists yet. Create one from Manage lists on the feed.</p>`}
      </div>
      <div class="sheet-foot"><button class="btn btn-primary" type="button" data-action="votube-channel-lists-close">Done</button></div>`;
  }
  function drawChannelLists(focusSel) { drawDialog("votubeChannelLists", channelListsMarkup(), focusSel); }
  function ensureChannelListsDialog() {
    const dlg = ensureDialog("votubeChannelLists", "votubeChannelListsTitle");
    if (dlg.dataset.bound) return dlg;
    dlg.dataset.bound = "true";
    dlg.addEventListener("change", (e) => {
      if (!e.target.matches("[data-channel-list]")) return;
      // Saving on change: ticking is the decision, Done only closes.
      const ids = VS.$$("input[data-channel-list]:checked", dlg).map((i) => i.value);
      storeCall("votubeSetChannelLists", chanListsSt.channelId, ids);
      rerender();
    });
    return dlg;
  }
  function openChannelLists(invoker, channelId) {
    const ch = channelById(channelId);
    if (!ch) return;
    chanListsSt.channelId = ch.id;
    chanListsSt.title = displayTitle(ch);
    const dlg = ensureChannelListsDialog();
    rememberInvoker("votubeChannelLists", invoker);
    drawChannelLists();
    if (!dlg.open) dlg.showModal();
    const first = dlg.querySelector("input[data-channel-list]") || dlg.querySelector("button[type='button']");
    if (first) first.focus();
  }

  const sheetActions = {
    ...askActions,
    "votube-add-open"(el) { openAdd(el); },
    "votube-add-close"() {
      // Closing from the added state is Later by another name.
      const wasAdded = addSt.step === "added";
      closeDialog("votubeAdd");
      addSt.step = "input";
      addSt.addedId = "";
      if (wasAdded) {
        rerender();
        if (VS.toast) VS.toast("Channel added");
      }
    },
    "votube-add-later"() {
      closeDialog("votubeAdd");
      addSt.step = "input";
      addSt.addedId = "";
      rerender();
      if (VS.toast) VS.toast("Channel added");
    },
    "votube-add-check-now"() {
      const id = addSt.addedId;
      try { if (VS.store && VS.store.setSetting) VS.store.setSetting("votubeOnline", true); } catch (e) { /* stay undecided */ }
      if (id) finishAddedEnabled(id);
      else { closeDialog("votubeAdd"); rerender(); }
    },
    "votube-add-newlist"() { addSt.showNewList = true; drawAdd("[data-add-newlist-name]"); },
    "votube-lists-open"(el) { openLists(el); },
    "votube-lists-close"() { closeDialog("votubeLists"); },
    "votube-list-rename"(el) {
      const l = lists().find((x) => x.id === el.dataset.id);
      if (!l) return;
      listsSt.renameId = l.id;
      listsSt.renameName = l.name;
      listsSt.renameError = "";
      drawLists("[data-rename-input]");
    },
    "votube-list-rename-cancel"(el) {
      const id = el.dataset.id;
      listsSt.renameId = "";
      listsSt.renameName = "";
      listsSt.renameError = "";
      drawLists('[data-action="votube-list-rename"][data-id="' + escSel(id) + '"]');
    },
    async "votube-list-delete"(el) {
      const l = lists().find((x) => x.id === el.dataset.id);
      if (!l || typeof VS.confirm !== "function") return;
      const yes = await VS.confirm({
        title: "Delete the list “" + l.name + "”?",
        body: "Its channels stay in Votube.",
        confirmLabel: "Delete list",
      });
      if (!yes) return;
      let r;
      try { r = await storeCall("votubeListDelete", l.id); } catch (e) { r = null; }
      if (r === false || (r && (r.ok === false || r.error))) {
        listsSt.createError = listErrorText(r.error);
        drawLists("[data-lists-new]");
        return;
      }
      if (feedList === l.id) {
        feedList = "all";
        if (VS.replaceAddress) VS.replaceAddress("#/votube");
      }
      rerender();
      drawLists("[data-lists-new]");
      if (VS.toast) VS.toast("List deleted");
    },
    "votube-channel-lists-open"(el) { openChannelLists(el, el.dataset.id || currentChannelId); },
    "votube-channel-lists-close"() { closeDialog("votubeChannelLists"); rerender(); },
  };

  /* ── The feed ─────────────────────────────────────────────────── */
  function feedSection(entry) {
    const { ch, vids, lead } = entry;
    const secId = "votube-sec-" + sanitizeId(ch.id);
    const title = displayTitle(ch);
    let stateLine = "";
    if (checkingChannels.has(ch.id)) {
      stateLine = html`<p class="votube-section-state" role="status">Checking this channel…</p>`;
    } else if (failedChannels.has(ch.id)) {
      stateLine = html`<p class="votube-section-state">${failedCopy(failedCodes.get(ch.id))} <button class="btn btn-quiet" type="button" data-action="votube-retry" data-id="${ch.id}">Retry</button></p>`;
    } else if (!vids.length && !fetchedAtOf(ch)) {
      stateLine = html`<p class="votube-section-state">Not checked yet.</p>`;
    }
    return html`
      <section class="votube-section" data-channel-section="${ch.id}" aria-labelledby="${secId}">
        <header class="votube-channel-head">
          ${channelTile(ch, "votube-initials")}
          <h2 class="votube-channel-name" id="${secId}" tabindex="-1"><a href="${channelHref(ch.id)}"><bdi dir="auto">${title}</bdi></a>${handleLine(ch, title, "votube-handle-inline")}</h2>
          ${vids.length ? html`<span class="votube-channel-latest">Latest ${relDate(vids[0].published)}</span>` : ""}
          <a class="votube-more" href="${channelHref(ch.id)}"><span>More from</span> <bdi dir="auto">${title}</bdi></a>
        </header>
        ${stateLine}
        ${lead ? videoCard(lead, true) : (!vids.length && fetchedAtOf(ch) && !stateLine ? html`<p class="votube-section-note">No videos listed for this channel yet.</p>` : "")}
      </section>`;
  }
  function feedSections(shown) {
    const enriched = shown.map((ch, idx) => {
      const vids = videosOf(ch.id);
      const lead = leadOf(vids);
      const group = !vids.length ? 2 : (lead && !watchedOf(lead) ? 0 : 1);
      return { ch, vids, lead, group, idx };
    });
    enriched.sort((a, b) => {
      if (a.group !== b.group) return a.group - b.group;
      if (a.group === 2) return a.idx - b.idx;
      return parseMs(b.lead.published) - parseMs(a.lead.published) || a.idx - b.idx;
    });
    return enriched.map(feedSection);
  }
  function doFeedRefresh() {
    runFetch(visibleChannels(), navToken, "Feed refreshed");
  }

  VS.views.votube = {
    title: () => "Votube",

    start(params) {
      navToken += 1;
      const q = new URLSearchParams((params && params.query) || "").get("list");
      feedList = q || "all";
      fetching = false;
      feedAutoTried = false;
      restoreFeed = (lastView === "votubeChannel" || lastView === "votubeWatch") && feedScroll > 0;
      closeDialogs(true);
    },

    render() {
      const allCh = channels();
      const allLists = lists();
      if (feedList !== "all" && !allLists.some((l) => l.id === feedList)) feedList = "all";
      const shown = feedList === "all" ? allCh : allCh.filter((c) => c.listIds.includes(feedList));
      const currentName = feedList === "all" ? "" : listName(feedList);
      let content = "";
      // When an empty state already carries the explanation (ask/off/
      // offline/off-list), the global status line would only repeat it.
      let hideStatus = false;

      if (!allCh.length) {
        content = html`
          <div class="empty votube-empty">
            <h2>No channels yet.</h2>
            <p>Add a channel you follow. Its newest videos will wait here — nothing from YouTube's home page, and nothing plays until you press it.</p>
            <button class="btn btn-primary" type="button" data-action="votube-add-open">Add a channel</button>
          </div>`;
      } else if (feedList !== "all" && !shown.length) {
        hideStatus = true;
        content = html`
          <div class="empty votube-empty">
            <h2>No videos in <bdi dir="auto">${currentName}</bdi> yet.</h2>
            <p>Add a channel to this list and its newest videos will wait here.</p>
            <button class="btn btn-primary" type="button" data-action="votube-add-open">Add a channel</button>
          </div>`;
      } else if (shown.length && shown.every((c) => !videosOf(c.id).length) && !fetching) {
        hideStatus = true;
        if (undecided()) {
          content = html`
            <div class="empty system-state votube-empty">
              <h2>Check your channels when you're ready.</h2>
              <p>Allow Votube above, and it will look for the newest videos from your channels.</p>
            </div>`;
        } else if (!enabled()) {
          content = html`
            <div class="empty system-state votube-empty">
              <h2>Votube is off.</h2>
              <p>Turn it on in Settings to check your channels.</p>
              <a class="btn btn-primary" href="#/settings">Open Settings</a>
            </div>`;
        } else if (typeof navigator !== "undefined" && navigator.onLine === false) {
          content = html`
            <div class="empty system-state votube-empty">
              <h2>Votube needs a connection for the first check.</h2>
              <p>Your channels are saved on this device. Connect, then try again.</p>
              <button class="btn btn-primary" type="button" data-action="votube-refresh">Try again</button>
            </div>`;
        } else {
          content = feedSections(shown);
        }
      } else {
        content = feedSections(shown);
      }

      return html`
        <div class="page votube-page view-enter">
          <header class="votube-masthead">
            <div class="votube-masthead-copy">
              <h1>Votube</h1>
              <p class="votube-deck">New videos from your channels. No recommendations, no autoplay.</p>
            </div>
            <div class="votube-masthead-actions">
              <button class="btn btn-tonal" type="button" data-action="votube-refresh" ${!shown.length || fetching ? VS.raw("disabled") : ""}>${icon("refresh", "icon-sm")}<span>Refresh</span></button>
              <a class="btn btn-tonal" href="#/votube/channels">${icon("screen", "icon-sm")}<span>Your channels</span></a>
              <button class="btn ${allCh.length ? "btn-tonal" : "btn-primary"}" type="button" data-action="votube-add-open">Add a channel</button>
            </div>
            ${showAsk("feed") ? askPanel("feed") : ""}
          </header>

          <div class="chip-row votube-chips" role="group" aria-label="Filter channels by list">
            <button class="chip" type="button" data-action="votube-list-filter" data-value="all" aria-pressed="${feedList === "all"}">All</button>
            ${allLists.map((l) => html`<button class="chip" type="button" data-action="votube-list-filter" data-value="${l.id}" aria-pressed="${feedList === l.id}"><bdi dir="auto">${l.name}</bdi></button>`)}
            <button class="btn btn-quiet votube-chip-manage" type="button" data-action="votube-lists-open">Manage lists</button>
          </div>

          ${allCh.length && !hideStatus ? statusLine(shown, [], true) : ""}

          ${content}
        </div>`;
    },

    mount(root) {
      wireAvatars(root);
      const chips = root.querySelector(".votube-chips");
      if (chips) {
        const update = () => {
          const over = chips.scrollWidth > chips.clientWidth + 1;
          chips.classList.toggle("is-overflow", over);
          chips.classList.toggle("is-end", !over || chips.scrollLeft + chips.clientWidth >= chips.scrollWidth - 2);
        };
        chipScrollHandler = update;
        update();
        chips.addEventListener("scroll", update, { passive: true });
      }
      if (restoreFeed) {
        restoreFeed = false;
        restoreScrollTo(feedScroll);
      }
      if (!feedAutoTried) {
        feedAutoTried = true;
        // Channels (pending or UC) with nothing saved yet: check just
        // those, one by one, only when Votube is already on.
        if (enabled() && !fetching) {
          const targets = visibleChannels().filter((c) => !videosOf(c.id).length);
          if (targets.length) runFetch(targets, navToken, null);
        }
      }
    },

    leave() {
      feedScroll = window.scrollY;
      navToken += 1;
      lastView = "votube";
      fetching = false;
      closeDialogs(true);
      if (chipScrollHandler) {
        const chips = VS.$(".votube-chips");
        if (chips) chips.removeEventListener("scroll", chipScrollHandler);
        chipScrollHandler = null;
      }
    },

    actions: {
      ...sheetActions,
      "votube-list-filter"(el) {
        feedList = el.dataset.value || "all";
        if (VS.replaceAddress) VS.replaceAddress(feedHref());
        restoreFeed = false;
        rerender();
        window.scrollTo(0, 0);
      },
      "votube-retry"(el) { retryChannel(el.dataset.id); },
      "votube-refresh"() {
        if (fetching) return;
        gateNetwork("feed", () => doFeedRefresh());
      },
    },
  };

  /* ── Every channel ────────────────────────────────────────────── */
  let channelsQ = "";
  let channelsAutoTried = false;
  function channelMatches(ch, q) {
    const hay = [displayTitle(ch), ch.handle || "", ch.id]
      .concat(ch.listIds.map(listName))
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  }
  function channelRow(ch) {
    const title = displayTitle(ch);
    const vids = videosOf(ch.id);
    const latest = vids[0] || null;
    const unwatched = vids.filter((v) => !watchedOf(v)).length;
    const stateWord = checkingChannels.has(ch.id)
      ? "Checking…"
      : failedChannels.has(ch.id)
        ? "Couldn't check yet"
        : latest
          ? "Latest: " + relDate(latest.published)
          : "Not checked yet";
    const listNames = ch.listIds.map(listName).filter(Boolean);
    const metaParts = [];
    if (listNames.length) metaParts.push(listNames.join(", "));
    metaParts.push(stateWord);
    return html`<li class="votube-chan-row">
      ${channelTile(ch, "votube-initials")}
      <div class="votube-chan-main">
        <a class="votube-chan-link" href="${channelHref(ch.id)}"><bdi dir="auto">${title}</bdi></a>
        ${handleLine(ch, title)}
        <p class="votube-chan-meta"><bdi dir="auto">${metaParts.join(" · ")}</bdi>${unwatched ? html`<span class="votube-newcount">${unwatched} new</span>` : ""}</p>
      </div>
      <div class="votube-chan-actions">
        ${failedChannels.has(ch.id) && enabled() ? html`<button class="icon-btn" type="button" data-action="votube-retry" data-id="${ch.id}" aria-label="Retry checking ${title}" title="Retry">${icon("refresh", "icon-sm")}</button>` : ""}
        <button class="icon-btn" type="button" data-action="votube-remove-channel-row" data-id="${ch.id}" aria-label="Remove ${title}" title="Remove">${icon("trash", "icon-sm")}</button>
      </div>
    </li>`;
  }
  function channelsRowsHtml() {
    const q = channelsQ.trim().toLowerCase();
    const all = channels();
    const shown = q ? all.filter((ch) => channelMatches(ch, q)) : all;
    if (q && !shown.length) {
      return html`<p class="votube-section-state">No channels match “${channelsQ.trim()}”.</p>`;
    }
    return html`<ul class="votube-channels-list">${shown.map(channelRow)}</ul>`;
  }
  /* Typing repaints only the list wrap, never the page: the search
     field (and its focus) lives outside it. With no query a full
     render is safe and keeps the tools row honest (Clear button). */
  function repaintChannelsList() {
    if (!VS.app || VS.app.current() !== "votubeChannels") return;
    if (channelsQ.trim()) {
      const wrap = VS.$("[data-channels-list]");
      if (wrap) { wrap.innerHTML = String(channelsRowsHtml()); return; }
    }
    rerender();
  }
  async function autoCheckChannels() {
    if (fetching || !enabled()) return;
    const tk = navToken;
    const targets = channels().filter((ch) => !videosOf(ch.id).length);
    if (!targets.length) return;
    fetching = true;
    for (const ch of targets) {
      if (tk !== navToken) { fetching = false; return; }
      repaintChannelsList();
      await checkChannel(ch, { fromRefresh: true });
    }
    fetching = false;
    if (tk === navToken) repaintChannelsList();
  }

  VS.views.votubeChannels = {
    title: () => "Your channels",

    start() {
      navToken += 1;
      fetching = false;
      channelsAutoTried = false;
      closeDialogs(true);
    },

    render() {
      const all = channels();
      const allLists = lists();
      const bits = [];
      if (all.length) bits.push(plural(all.length, "channel"));
      if (allLists.length) bits.push(plural(allLists.length, "list"));
      const deck = bits.join(" · ");
      const content = !all.length
        ? html`
          <div class="empty votube-empty">
            <h2>No channels yet.</h2>
            <p>Add a channel you follow. Its newest videos will wait here — nothing from YouTube's home page, and nothing plays until you press it.</p>
            <button class="btn btn-primary" type="button" data-action="votube-add-open">Add a channel</button>
          </div>`
        : html`
          <div class="votube-channels-tools">
            <label class="form-field votube-channels-search"><span>Search your channels</span>
              <input data-channels-search type="search" inputmode="search" autocomplete="off" spellcheck="false" value="${channelsQ}"></label>
            ${channelsQ ? html`<button class="btn btn-quiet" type="button" data-action="votube-channels-clear">Clear</button>` : ""}
            <button class="btn btn-tonal" type="button" data-action="votube-add-open">Add a channel</button>
          </div>
          <div class="votube-channels-list-wrap" data-channels-list>${channelsRowsHtml()}</div>`;
      return html`
        <div class="page votube-page view-enter">
          <a class="votube-back" href="${feedHref()}">${icon("arrow-left", "icon-sm")}<span>Votube</span></a>
          <header class="votube-masthead">
            <div class="votube-masthead-copy">
              <h1>Your channels</h1>
              ${deck ? html`<p class="votube-deck">${deck}</p>` : ""}
            </div>
          </header>
          ${content}
        </div>`;
    },

    mount(root) {
      wireAvatars(root);
      const input = root.querySelector("[data-channels-search]");
      if (input) {
        input.addEventListener("input", () => {
          channelsQ = input.value;
          repaintChannelsList();
          if (!channelsQ.trim()) {
            const again = VS.$("[data-channels-search]");
            if (again && document.activeElement !== again) again.focus();
          }
        });
      }
      if (!channelsAutoTried) {
        channelsAutoTried = true;
        autoCheckChannels();
      }
    },

    leave() {
      navToken += 1;
      lastView = "votubeChannels";
      fetching = false;
      closeDialogs(true);
    },

    actions: {
      ...sheetActions,
      "votube-retry"(el) { retryChannel(el.dataset.id); },
      "votube-remove-channel-row"(el) {
        removeChannelWithUndo(channelById(el.dataset.id), () => rerender());
      },
      "votube-channels-clear"() {
        channelsQ = "";
        repaintChannelsList();
        const input = VS.$("[data-channels-search]");
        if (input) input.focus();
      },
    },
  };

  /* ── One channel ──────────────────────────────────────────────── */
  function doChannelRefresh() {
    const ch = channelById(currentChannelId);
    if (ch) runFetch([ch], navToken, null);
  }
  async function removeChannelWithUndo(ch, after) {
    if (!ch || typeof VS.confirm !== "function") return;
    const title = displayTitle(ch);
    const yes = await VS.confirm({
      title: "Remove “" + title + "” from Votube?",
      body: "Its videos and watched marks go with it. Nothing on YouTube changes.",
      confirmLabel: "Remove channel",
    });
    if (!yes) return;
    const snap = storeCall("votubeRemoveChannel", ch.id);
    if (snap && VS.toast) {
      VS.toast("Channel removed", {
        label: "Undo",
        run() { storeCall("votubeRestoreChannel", snap); rerender(); },
      });
    }
    if (after) after();
  }

  VS.views.votubeChannel = {
    title: (p) => {
      const ch = channelById((p && p.id) || currentChannelId);
      return ch ? displayTitle(ch) : "Channel";
    },

    start(p) {
      navToken += 1;
      currentChannelId = decode((p && p.id) || "");
      fetching = false;
      channelAutoTried = false;
      restoreChannel = lastView === "votubeWatch" && channelScroll > 0 && channelScrollId === currentChannelId;
      closeDialogs(true);
    },

    render(p) {
      const ch = channelById(currentChannelId || (p && p.id));
      if (!ch) {
        return html`
          <div class="page votube-page view-enter">
            <div class="empty system-state votube-empty">
              <h1>Channel not found</h1>
              <p>This channel is not in Votube on this device. It may have been removed, or the link is wrong.</p>
              <a class="btn btn-primary" href="${feedHref()}">Back to Votube</a>
            </div>
          </div>`;
      }
      currentChannelId = ch.id;
      const vids = videosOf(ch.id);
      const title = displayTitle(ch);
      const inLists = ch.listIds.map(listName).filter(Boolean);
      const stateLine = checkingChannels.has(ch.id)
        ? html`<p class="votube-section-state" role="status">Checking this channel…</p>`
        : failedChannels.has(ch.id)
          ? html`<p class="votube-section-state">${failedCopy(failedCodes.get(ch.id))}${/^p[@~]/.test(ch.id) ? " Tip: paste the channel ID (it starts with UC) in Add a channel to follow it directly." : ""}</p>`
          : (!vids.length && !fetchedAtOf(ch) ? html`<p class="votube-section-state">Not checked yet.</p>` : "");
      const grid = vids.length
        ? html`<div class="votube-grid">${vids.map((v) => videoCard(v, false))}</div>`
        : fetchedAtOf(ch)
          ? html`
            <div class="empty votube-empty">
              <h2>No videos listed for this channel yet.</h2>
              <p>When this channel posts a video, it will wait here.</p>
              <button class="btn btn-quiet" type="button" data-action="votube-channel-refresh">${icon("refresh", "icon-sm")}<span>Refresh</span></button>
            </div>`
          : "";

      return html`
        <div class="page votube-page view-enter">
          <a class="votube-back" href="${feedHref()}">${icon("arrow-left", "icon-sm")}<span>Votube</span></a>
          <div class="votube-channel-top">
            ${channelTile(ch, "votube-initials")}
            <div class="votube-channel-titles">
              <h1 class="votube-channel-title"><bdi dir="auto">${title}</bdi></h1>
              ${handleLine(ch, title)}
            </div>
          </div>
          <div class="votube-channel-actions">
            <button class="btn btn-tonal" type="button" data-action="votube-channel-lists-open" data-id="${ch.id}">Edit lists</button>
            <button class="icon-btn" type="button" data-action="votube-channel-refresh" aria-label="Refresh" title="Refresh">${icon("refresh")}</button>
            ${failedChannels.has(ch.id) && enabled() ? html`<button class="btn btn-tonal" type="button" data-action="votube-retry" data-id="${ch.id}"><span>Retry</span></button>` : ""}
            <button class="btn btn-danger-quiet votube-remove" type="button" data-action="votube-remove-channel">Remove channel</button>
          </div>
          ${statusLine([ch], inLists)}
          ${showAsk("channel") ? askPanel("channel", { variant: "check" }) : ""}
          ${stateLine}
          ${grid}
        </div>`;
    },

    mount(root) {
      wireAvatars(root);
      if (restoreChannel) {
        restoreChannel = false;
        restoreScrollTo(channelScroll);
      }
      if (!channelAutoTried) {
        channelAutoTried = true;
        const ch = channelById(currentChannelId);
        if (ch && enabled() && !fetching && !videosOf(ch.id).length && !fetchedAtOf(ch)) {
          runFetch([ch], navToken, null);
        }
      }
    },

    leave() {
      channelScroll = window.scrollY;
      channelScrollId = currentChannelId;
      navToken += 1;
      lastView = "votubeChannel";
      fetching = false;
      closeDialogs(true);
    },

    actions: {
      ...sheetActions,
      "votube-channel-refresh"() {
        if (fetching) return;
        gateNetwork("channel", () => doChannelRefresh());
      },
      "votube-retry"(el) { retryChannel(el.dataset.id); },
      "votube-remove-channel"() {
        const ch = channelById(currentChannelId);
        removeChannelWithUndo(ch, () => { location.hash = feedHref(); });
      },
    },
  };

  /* ── One video ────────────────────────────────────────────────── */
  /* The toggle, plus the way out to YouTube itself while the facade or
     the player stands. The unplayable and off branches already carry
     their own primary link, so the quiet one joins only these two. */
  /* Descriptions are someone else's text: the only markup they ever
     get is the links linkify picks out of them. Everything else goes
     through html`` as escaped plain strings — never raw. A URL match
     sheds trailing sentence punctuation and unbalanced closing
     parens back into the text that follows it, and only http(s)
     protocols become links, so "javascript:…" stays inert text. */
  /* Timestamps in plain text only (URLs are tokenized first, so a
     "1:23" inside a link never becomes a button): m:ss or h:mm:ss,
     parts validated (seconds — and minutes in the three-part form —
     under 60), so 12:99 and 3:5 stay plain text and partials like
     12:345 never match at all through the word boundaries. */
  function timestampPieces(seg) {
    const parts = [];
    const tsRe = /\b(\d{1,2}):(\d{2})(?::(\d{2}))?\b/g;
    let last = 0;
    let m;
    while ((m = tsRe.exec(seg)) !== null) {
      let secs;
      if (m[3] !== undefined) {
        const h = +m[1], mins = +m[2], s = +m[3];
        if (mins >= 60 || s >= 60) continue;
        secs = h * 3600 + mins * 60 + s;
      } else {
        const mins = +m[1], s = +m[2];
        if (s >= 60) continue;
        secs = mins * 60 + s;
      }
      if (!Number.isInteger(secs) || secs < 0 || secs > 86400) continue;
      if (m.index > last) parts.push(seg.slice(last, m.index));
      parts.push(html`<button type="button" class="votube-timestamp" data-action="votube-seek" data-seconds="${secs}" aria-label="Play from ${m[0]}">${m[0]}</button>`);
      last = m.index + m[0].length;
    }
    if (last < seg.length) parts.push(seg.slice(last));
    return parts;
  }
  function linkifyDescription(text) {
    const parts = [];
    const urlRe = /https?:\/\/[^\s<>"']+/g;
    let last = 0;
    let m;
    const countChar = (s, c) => s.split(c).length - 1;
    while ((m = urlRe.exec(text)) !== null) {
      if (m.index > last) parts.push(...timestampPieces(text.slice(last, m.index)));
      let url = m[0];
      let tail = "";
      for (;;) {
        const ch = url.slice(-1);
        if (/[.,;:!?]/.test(ch)) { tail = ch + tail; url = url.slice(0, -1); continue; }
        if (ch === ")" && countChar(url, ")") > countChar(url, "(")) { tail = ")" + tail; url = url.slice(0, -1); continue; }
        break;
      }
      let valid = false;
      try {
        const u = new URL(url);
        valid = u.protocol === "http:" || u.protocol === "https:";
      } catch (e) { valid = false; }
      if (valid && url) parts.push(html`<a href="${url}" target="_blank" rel="noopener">${url}</a>`);
      else if (url) parts.push(url);
      if (tail) parts.push(...timestampPieces(tail));
      last = m.index + m[0].length;
    }
    if (last < text.length) parts.push(...timestampPieces(text.slice(last)));
    return parts;
  }
  function descriptionSection(video) {
    const text = String(video.description || "");
    if (!text.trim()) return "";
    // Blank lines make paragraphs; each carries its own direction so
    // an Arabic-first paragraph reads RTL even in a Latin-led text.
    // Single newlines stay line breaks via pre-wrap on the paragraph.
    const paras = text.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
    if (!paras.length) return "";
    return html`
      <section class="votube-desc-section" aria-labelledby="votubeDescTitle">
        <h2 class="votube-desc-title" id="votubeDescTitle">Description</h2>
        ${paras.map((p) => html`<p class="votube-desc" dir="auto">${linkifyDescription(p)}</p>`)}
      </section>`;
  }
  function watchActionsRow(video, watched) {
    const showOutside = playerState === "playing" || (playerState === "idle" && enabled());
    return html`
      <div class="votube-watch-actions">
        <button class="btn btn-quiet votube-watch-toggle" type="button" data-action="votube-toggle-watched" data-id="${video.id}" aria-pressed="${watched}">${watched ? html`${icon("check", "icon-sm")}<span>Watched</span>` : html`<span>Mark watched</span>`}</button>
        ${showOutside ? html`<a class="btn btn-quiet" href="${externalWatchUrl(video.id)}" target="_blank" rel="noopener">${icon("external", "icon-sm")}<span>Watch on YouTube</span></a>` : ""}
      </div>`;
  }
  /* The facade and the iframe share one builder so a timestamp seek
     can swap just the player container (no re-render, focus stays on
     the pressed timestamp). The tap that starts playback is the
     learner pressing play, so autoplay joins the embed URL only
     then — never on load; a seek adds start=<seconds> the same way. */
  function iframeMarkup(video, secs) {
    const base = String(vtCall("embedUrl", video.id) || "");
    if (!base) {
      return html`
        <div class="votube-player-off">
          <p>This video can't play inside Votube.</p>
          <a class="btn btn-primary" href="${externalWatchUrl(video.id)}" target="_blank" rel="noopener">${icon("external", "icon-sm")}<span>Watch on YouTube</span></a>
        </div>`;
    }
    const sep = base.includes("?") ? "&" : "?";
    const src = base + sep + (secs > 0 ? "start=" + secs + "&" : "") + "autoplay=1";
    return html`
      <div class="votube-player-box">
        <iframe class="votube-embed" src="${src}" title="Video player: ${video.title}"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
      </div>`;
  }
  function facadeMarkup(video) {
    let facadeImg = "";
    if (canThumb()) {
      const url = vtCall("thumbUrl", video.id);
      if (url) facadeImg = html`<img class="votube-player-img" src="${String(url)}" alt="" width="480" height="360">`;
    }
    return html`
      <button type="button" class="votube-player" data-action="votube-play">
        ${facadeImg || html`<span class="votube-player-placeholder" aria-hidden="true">${icon("screen")}</span>`}
        <span class="votube-play-tile" aria-hidden="true">${icon("play")}</span>
        <span class="sr-only">Play: ${video.title}</span>
      </button>`;
  }
  /* secs == null renders the facade; any number renders the iframe. */
  function playerMarkup(video, secs) {
    return secs == null ? facadeMarkup(video) : iframeMarkup(video, secs);
  }
  function playerBlock(video) {
    if (playerState === "playing") {
      return iframeMarkup(video, 0);
    }
    if (playerState === "unplayable") {
      return html`
        <div class="votube-player-off">
          <p>This video can't play inside Votube.</p>
          <a class="btn btn-primary" href="${externalWatchUrl(video.id)}" target="_blank" rel="noopener">${icon("external", "icon-sm")}<span>Watch on YouTube</span></a>
        </div>`;
    }
    if (enabled()) {
      return facadeMarkup(video);
    }
    if (undecided()) {
      return html`
        <div class="votube-player-off">
          <p>Votube hasn't checked this video yet.</p>
          ${showAsk("watch") ? askPanel("watch") : ""}
        </div>`;
    }
    return html`
      <div class="votube-player-off">
        <p>Votube is off. Turn it on in Settings to watch here.</p>
        <a class="btn btn-primary" href="#/settings">Open Settings</a>
        <a class="btn btn-tonal" href="${externalWatchUrl(video.id)}" target="_blank" rel="noopener">${icon("external", "icon-sm")}<span>Watch on YouTube</span></a>
      </div>`;
  }
  function upNextGroups(found) {
    const { channel, video } = found;
    const same = videosOf(channel.id)
      .filter((v) => v.id !== video.id && !watchedOf(v))
      .slice(0, 3);
    const others = channels()
      .filter((c) => c.id !== channel.id)
      .map((c) => leadOf(videosOf(c.id)))
      .filter((v) => v && v.id !== video.id)
      .sort(byPublishedDesc)
      .slice(0, 2);
    if (!same.length && !others.length) return "";
    return html`
      <div class="votube-upnext">
        ${same.length ? html`
          <section class="votube-upnext-group" aria-labelledby="votubeUpTitle">
            <h2 class="votube-upnext-title" id="votubeUpTitle">Up next from <bdi dir="auto">${displayTitle(channel)}</bdi></h2>
            ${same.map(miniCard)}
          </section>` : ""}
        ${others.length ? html`
          <section class="votube-upnext-group" aria-labelledby="votubeUpAllTitle">
            <h2 class="votube-upnext-title" id="votubeUpAllTitle">Up next from your channels</h2>
            ${others.map(miniCard)}
          </section>` : ""}
      </div>`;
  }

  VS.views.votubeWatch = {
    title: (p) => {
      const found = findVideo((p && p.id) || currentVideoId);
      return found ? found.video.title : "Watch";
    },

    start(p) {
      navToken += 1;
      currentVideoId = decode((p && p.id) || "");
      playerState = "idle";
      playableCheckedFor = "";
      closeDialogs(true);
    },

    render(p) {
      const found = findVideo(currentVideoId || (p && p.id));
      if (!found) {
        return html`
          <div class="page votube-page view-enter">
            <div class="empty system-state votube-empty">
              <h1>Video not found</h1>
              <p>This video isn't in your saved channel videos on this device.</p>
              <div class="empty-actions">
                <a class="btn btn-primary" href="${feedHref()}">Back to Votube</a>
                <a class="btn btn-quiet" href="#/library">Go to your library</a>
              </div>
            </div>
          </div>`;
      }
      const { channel, video } = found;
      currentVideoId = video.id;
      const watched = watchedOf(video);
      const abs = absDate(video.published);
      return html`
        <div class="page votube-page view-enter">
          <div class="votube-watch">
            <div class="votube-watch-main">
              <a class="votube-back" href="${channelHref(channel.id)}">${icon("arrow-left", "icon-sm")}<span>Back to <bdi dir="auto">${displayTitle(channel)}</bdi></span></a>
              <h1 class="votube-watch-title"><bdi dir="auto">${video.title}</bdi></h1>
              <p class="votube-watch-meta">
                <a href="${channelHref(channel.id)}"><bdi dir="auto">${displayTitle(channel)}</bdi></a>${handleLine(channel, displayTitle(channel), "votube-handle-inline")}
                <span class="votube-meta-item" ${abs ? VS.raw('title="' + VS.escape(abs) + '"') : ""}>${relDate(video.published)}</span>
                ${video.short ? html`<span class="votube-short-chip">Short</span>` : ""}
              </p>
              <div data-votube-player>${playerBlock(video)}</div>
              <p class="sr-only" role="status" data-votube-seek-status></p>
              ${watchActionsRow(video, watched)}
              ${descriptionSection(video)}
            </div>
            ${upNextGroups(found)}
          </div>
        </div>`;
    },

    mount() {
      // One embeddability check on arrival, only when Votube is on and
      // the device is online. A false answer swaps the facade for the
      // way out; null keeps the facade standing.
      if (!enabled() || playerState !== "idle" || playableCheckedFor === currentVideoId) return;
      const api = vtApi();
      if (!api || typeof api.playable !== "function") return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      const found = findVideo(currentVideoId);
      if (!found) return;
      playableCheckedFor = currentVideoId;
      const tk = navToken;
      const vid = currentVideoId;
      let pending;
      try { pending = api.playable(vid); } catch (e) { return; }
      Promise.resolve(pending).then((res) => {
        if (tk !== navToken || currentVideoId !== vid) return;
        if (res === false) {
          playerState = "unplayable";
          rerender();
        }
      }).catch(() => { /* an unanswered check keeps the facade */ });
    },

    leave() {
      navToken += 1;
      lastView = "votubeWatch";
      playerState = "idle";
      playableCheckedFor = "";
      closeDialogs(true);
    },

    actions: {
      ...sheetActions,
      "votube-play"() {
        playerState = "playing";
        rerender();
      },
      "votube-seek"(el) {
        const secs = parseInt(el.dataset.seconds, 10);
        if (!Number.isInteger(secs) || secs < 0 || secs > 86400) return;
        if (playerState === "unplayable" || !enabled()) return;
        const found = findVideo(currentVideoId);
        if (!found) return;
        const wrap = VS.$("[data-votube-player]");
        if (!wrap) return;
        // Swap only the player container — no re-render, so the
        // pressed timestamp keeps its focus. No YouTube API:
        // pointing the iframe at ?start= reloads it at the moment,
        // with no extra script for the app to load or trust.
        wrap.innerHTML = String(playerMarkup(found.video, secs));
        playerState = "playing";
        const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        wrap.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
        const status = VS.$("[data-votube-seek-status]");
        if (status) status.textContent = "Playing from " + String(el.textContent || "").trim();
      },
      "votube-toggle-watched"(el) {
        const found = findVideo(el.dataset.id || currentVideoId);
        if (!found) return;
        const next = !watchedOf(found.video);
        storeCall("votubeMarkWatched", found.video.id, next);
        // Update in place: a re-render would drop the keyboard focus
        // from the toggle the learner just used.
        el.setAttribute("aria-pressed", String(next));
        el.innerHTML = String(next
          ? html`${icon("check", "icon-sm")}<span>Watched</span>`
          : html`<span>Mark watched</span>`);
      },
    },
  };
})();
