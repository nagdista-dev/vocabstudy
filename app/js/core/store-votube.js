/* core/store-votube.js — Votube channels, lists, cached videos and
   watched marks (VS.store.votube*), in state.votube.
   Split from core/store.js following core/store-articles.js: the
   shared state and save queue stay in core/store.js, reached here
   through VS.store._state()/_save(). Behaviour is pinned by
   tools/tests/test_store.js.
   ------------------------------------------------------------------
   Two kinds of data live here and they age differently. Channels,
   lists and watched marks are the learner's own choices: they
   travel in backups and survive a progress reset. The cached
   videos and fetchedAt stamps are a refetchable cache of someone
   else's feed, so backups strip them (store-library.js) and a
   merge never takes them. Everything is coerced by
   _normalizeVotube, which never throws: a hand-made backup can
   carry anything in this key, and boot must survive it.

   Adding a channel is instant and local: a pasted handle/name is
   saved at once as a pending record (id p@handle / p~name) and
   only migrated to the real UC id when the background fetch
   resolves (votubeResolveChannel) — the learner never waits on
   the network to see the channel they just added.

   Persistence invariant (a founder rule): channels are the
   learner's own content, saved in the meta store alongside their
   words, and they must not be lost. NOTHING in this file deletes
   a channel record except votubeRemoveChannel — the explicit
   removal the learner confirms in the UI, with Undo behind it.
   Resolving a pending channel migrates or folds its record, a
   failed fetch changes nothing, merging another device's backup
   only adds or fills empty fields, and resetting progress keeps
   channels whole. The one deliberate wipe of everything is
   Start over, owned by core/store.js, never by a votube path.
   _normalizeVotube may drop a record only when its id or shape
   is invalid, or past the 100-channel cap (first 100 kept) —
   never because a fetch failed or a merge did not mention it.  */
(function () {
  "use strict";

  const UC_RE = /^UC[0-9A-Za-z_-]{22}$/;
  /* Channel pictures come from the channel page's og:image (the RSS
     feed carries none) and are only ever trusted from YouTube's own
     yt3 image hosts — a scraped page must not aim the app's <img>
     at an arbitrary URL. "" = no picture known yet. */
  const AVATAR_RE = /^https:\/\/(yt3\.googleusercontent\.com|yt3\.ggpht\.com)\/[^\s"']{1,500}$/;
  const VIDEO_RE = /^[0-9A-Za-z_-]{11}$/;
  const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
  const LIST_ID_RE = /^[A-Za-z0-9_-]{1,48}$/;
  /* A pending channel id, saved the instant a handle/name is pasted
     and before any fetch resolves it: p@<handle> or p~<name>. The
     inner part carries no slash, space or ? (it was validated when
     pasted; this guards hand-made saves). Length is capped at 60
     so a garbage key cannot grow without bound. */
  const PENDING_RE = /^p[@~][^\s/?]{1,60}$/;
  const MAX_CHANNELS = 100;
  const MAX_LISTS = 50;
  const MAX_VIDEOS = 15;

  const isPlain = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const cleanText = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const cleanDay = (v) => (typeof v === "string" && DAY_RE.test(v) ? v : "");
  const cleanHandle = (v) => (typeof v === "string" ? v.trim().replace(/^@/, "").slice(0, 40) : "");
  const cleanAvatar = (v) => (typeof v === "string" && v.length <= 600 && AVATAR_RE.test(v) ? v : "");

  /* The one stored form of a channel id: a UC id as-is, or a pending
     id with its handle part lower-cased (so two pastes of the same
     handle in different cases are one channel, and dedupe is an
     exact match on the stored form). "" for anything else. */
  function canonicalChannelId(id) {
    if (typeof id !== "string") return "";
    if (UC_RE.test(id)) return id;
    if (PENDING_RE.test(id)) return id[1] === "@" ? "p@" + id.slice(2).toLowerCase() : id;
    return "";
  }

  /* The handle field a record with this id keeps: pending handle
     records carry the derived handle from the id itself (the id is
     the single source of truth — core/votube.js refForChannel
     derives the fetch ref from it the same way), pending name
     records carry none, resolved records carry what was resolved. */
  const pendingChannelId = (id) => id.startsWith("p@") || id.startsWith("p~");

  function storedHandle(id, rawHandle) {
    if (id.startsWith("p@")) return id.slice(2).slice(0, 40);
    if (id.startsWith("p~")) return "";
    return cleanHandle(rawHandle);
  }

  /* List names follow the wallet folder rules (trim, one space,
     slice 40, case-insensitive uniqueness) — reused from
     store-wallet.js when it has loaded, spelled the same way here
     so this file still works if it has not. */
  function cleanListName(name) {
    if (typeof VS.store._cleanFolderName === "function") return VS.store._cleanFolderName(name);
    return String(name || "").trim().replace(/\s+/g, " ").slice(0, 40);
  }
  function listNameKey(name) {
    if (typeof VS.store._folderKey === "function") return VS.store._folderKey(name);
    return String(name || "").toLocaleLowerCase();
  }

  function defaultVotube() {
    return { channels: [], lists: [], videos: {}, fetchedAt: {}, watched: {} };
  }

  function cleanVideos(list) {
    const out = [];
    const seen = new Set();
    if (!Array.isArray(list)) return out;
    for (const v of list) {
      if (out.length >= MAX_VIDEOS) break;
      if (!isPlain(v) && !v) continue;
      const id = isPlain(v) ? v.id : "";
      if (typeof id !== "string" || !VIDEO_RE.test(id) || seen.has(id)) continue;
      seen.add(id);
      const video = {
        id,
        title: cleanText(v.title, 200),
        /* The RSS media:description, kept to 2000 chars (the parser
           slices the same way): long enough for the useful links
           descriptions often carry, bounded so a cached feed stays
           small. Always a string, "" when the feed had none. */
        description: typeof v.description === "string" ? v.description.slice(0, 2000) : "",
        published: cleanText(v.published, 40),
        short: v.short === true,
      };
      /* Optional length in seconds (the Piped rescue path supplies
         it; RSS videos simply have none). Kept only as a bounded
         integer — anything else drops the key entirely, never a
         null placeholder in the stored shape. */
      if (typeof v.duration === "number" && Number.isFinite(v.duration) &&
          v.duration > 0 && v.duration <= 43200) {
        video.duration = Math.floor(v.duration);
      }
      out.push(video);
    }
    return out;
  }

  function cleanListIds(ids, validIds) {
    const out = [];
    if (!Array.isArray(ids)) return out;
    ids.forEach((id) => {
      if (typeof id === "string" && validIds.has(id) && !out.includes(id)) out.push(id);
    });
    return out;
  }

  /* Coerce state.votube to the one safe shape, dropping anything
     invalid: channels by canonical id (UC or pending, first wins,
     capped), lists by id (capped), cached videos per kept channel
     (validated, capped, orphans dropped — cache without its
     channel is garbage), fetch stamps, and watched days.
     Pure-ish: only st.votube is touched, and it never throws. */
  function normalizeVotube(st) {
    try {
      if (!isPlain(st)) return st;
      const src = isPlain(st.votube) ? st.votube : {};

      const lists = [];
      const listIds = new Set();
      (Array.isArray(src.lists) ? src.lists : []).forEach((l) => {
        if (lists.length >= MAX_LISTS || !isPlain(l)) return;
        const id = typeof l.id === "string" && LIST_ID_RE.test(l.id) ? l.id : "";
        const name = cleanListName(l.name);
        if (!id || !name || listIds.has(id)) return;
        listIds.add(id);
        lists.push({ id, name });
      });

      const channels = [];
      const channelIds = new Set();
      (Array.isArray(src.channels) ? src.channels : []).forEach((c) => {
        if (channels.length >= MAX_CHANNELS || !isPlain(c)) return;
        const id = canonicalChannelId(c.id);
        if (!id || channelIds.has(id)) return;
        channelIds.add(id);
        channels.push({
          id,
          title: cleanText(c.title, 200),
          handle: storedHandle(id, c.handle),
          avatar: cleanAvatar(c.avatar),
          lists: cleanListIds(c.lists, listIds),
          added: cleanDay(c.added),
        });
      });

      const videos = {};
      if (isPlain(src.videos)) {
        Object.entries(src.videos).forEach(([key, list]) => {
          const uc = canonicalChannelId(key);
          if (!uc || !channelIds.has(uc)) return;
          const cleaned = cleanVideos(list);
          if (cleaned.length) videos[uc] = cleaned;
        });
      }

      const fetchedAt = {};
      if (isPlain(src.fetchedAt)) {
        Object.entries(src.fetchedAt).forEach(([key, ms]) => {
          const uc = canonicalChannelId(key);
          if (!uc || !channelIds.has(uc)) return;
          if (typeof ms === "number" && Number.isFinite(ms) && ms > 0) {
            fetchedAt[uc] = Math.floor(ms);
          }
        });
      }

      const watched = {};
      if (isPlain(src.watched)) {
        Object.entries(src.watched).forEach(([vid, day]) => {
          if (!VIDEO_RE.test(vid)) return;
          const clean = cleanDay(day);
          if (clean) watched[vid] = clean;
        });
      }

      st.votube = { channels, lists, videos, fetchedAt, watched };
      return st;
    } catch (e) {
      try { st.votube = defaultVotube(); } catch (ignore) { /* not ours to fix */ }
      return st;
    }
  }

  /* The live normalized state. A missing or misshapen key is
     created from the default shape in memory only — reading never
     saves; the next real mutation persists the cleaned shape. */
  function votube() {
    const st = VS.store._state();
    const vt = st && st.votube;
    const shaped = isPlain(vt) && Array.isArray(vt.channels) && Array.isArray(vt.lists) &&
      isPlain(vt.videos) && isPlain(vt.fetchedAt) && isPlain(vt.watched);
    if (!shaped) normalizeVotube(st);
    return st.votube;
  }

  function listSlug(name, lists) {
    let base = String(name || "").toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40)
      .replace(/-+$/g, "");
    if (!base) base = "list";
    const taken = new Set(lists.map((l) => l.id));
    if (!taken.has(base)) return base;
    let n = 2;
    let candidate = base + "-" + n;
    while (taken.has(candidate)) candidate = base + "-" + (++n);
    return candidate;
  }

  Object.assign(VS.store, {
    _normalizeVotube: normalizeVotube,

    votube,

    votubeChannels: () => votube().channels,
    votubeChannel: (id) => votube().channels.find((c) => c.id === canonicalChannelId(id)) || null,
    votubeLists: () => votube().lists,

    /* Add a channel instantly, or refresh the one already there:
       lists are unioned and only empty title/handle fields are
       filled, so a refetch can never overwrite a name the learner's
       earlier add established. The id is a UC id (resolved, instant
       already) or a pending p@handle / p~name id saved before the
       background fetch resolves it — pending records may carry an
       empty title; their handle field is derived from the id. At
       the 100-channel cap a new channel is refused
       ({ error: "full" }); an existing one still updates. */
    votubeAddChannel(input, listIds) {
      const vt = votube();
      const id = canonicalChannelId(input && input.id);
      if (!id) return { error: "invalid" };
      const validIds = new Set(vt.lists.map((l) => l.id));
      const wanted = cleanListIds(listIds, validIds);
      const title = cleanText(input.title, 200);
      const handle = storedHandle(id, input.handle);
      const existing = vt.channels.find((c) => c.id === id);
      if (existing) {
        wanted.forEach((lid) => { if (!existing.lists.includes(lid)) existing.lists.push(lid); });
        if (!existing.title && title) existing.title = title;
        if (!existing.handle && handle) existing.handle = handle;
        VS.store._save();
        return { channel: existing, added: false };
      }
      if (vt.channels.length >= MAX_CHANNELS) return { error: "full" };
      /* A new record starts unresolved, so it starts picture-less:
         any avatar is ignored here and arrives with the background
         resolution (votubeResolveChannel), never blanking an
         existing record's picture on the dedupe path above. */
      const channel = { id, title, handle, avatar: "", lists: wanted, added: VS.todayKey() };
      vt.channels.push(channel);
      VS.store._save();
      return { channel, added: true };
    },

    /* A background fetch has resolved a channel's real UC id.
       UC-direct: the same record, with non-empty resolved
       title/handle winning and never blanking what is there.
       Pending: migrate the record in place (lists, added day and
       list order preserved; cache keys move with it) — unless the
       UC channel already exists, in which case the pending record
       folds into it (lists unioned, its empty title/handle filled,
       its cache kept when it has videos, otherwise the pending
       cache moves over) and the pending record goes away. This is
       also where a pending add and a later direct UC add of the
       same channel meet. Unknown old id or bad resolved id:
       null, nothing changes. */
    votubeResolveChannel(oldId, resolved) {
      const vt = votube();
      const oldKey = canonicalChannelId(oldId);
      const resId = resolved && typeof resolved.id === "string" && UC_RE.test(resolved.id)
        ? resolved.id : "";
      if (!oldKey || !resId) return null;
      const pending = pendingChannelId(oldKey);
      if (!pending && oldKey !== resId) return null;
      const i = vt.channels.findIndex((c) => c.id === oldKey);
      if (i < 0) return null;
      const record = vt.channels[i];
      const resTitle = cleanText(resolved.title, 200);
      const resHandle = cleanHandle(resolved.handle);
      const resAvatar = cleanAvatar(resolved.avatar);

      if (!pending) {
        if (resTitle) record.title = resTitle;
        if (resHandle) record.handle = resHandle;
        if (resAvatar) record.avatar = resAvatar;
        VS.store._save();
        return { channel: record, merged: false };
      }

      const existing = vt.channels.find((c) => c.id === resId);
      if (existing) {
        record.lists.forEach((lid) => { if (!existing.lists.includes(lid)) existing.lists.push(lid); });
        if (!existing.title) existing.title = resTitle || record.title;
        if (!existing.handle) existing.handle = resHandle || record.handle;
        if (!existing.avatar) existing.avatar = resAvatar || cleanAvatar(record.avatar);
        const pendingVideos = vt.videos[oldKey];
        if ((!vt.videos[resId] || !vt.videos[resId].length) && pendingVideos && pendingVideos.length) {
          vt.videos[resId] = pendingVideos;
          if (typeof vt.fetchedAt[oldKey] === "number") vt.fetchedAt[resId] = vt.fetchedAt[oldKey];
        }
        delete vt.videos[oldKey];
        delete vt.fetchedAt[oldKey];
        vt.channels.splice(vt.channels.findIndex((c) => c.id === oldKey), 1);
        VS.store._save();
        return { channel: existing, merged: true };
      }

      record.id = resId;
      if (resTitle) record.title = resTitle;
      if (resHandle) record.handle = resHandle;
      if (resAvatar) record.avatar = resAvatar;
      if (oldKey in vt.videos) { vt.videos[resId] = vt.videos[oldKey]; delete vt.videos[oldKey]; }
      if (oldKey in vt.fetchedAt) { vt.fetchedAt[resId] = vt.fetchedAt[oldKey]; delete vt.fetchedAt[oldKey]; }
      VS.store._save();
      return { channel: record, merged: false };
    },

    /* Remove a channel with its cache and the watched marks of the
       videos it had cached — those marks go with the channel when
       the removal stands. The snapshot carries exactly the watched
       entries deleted ({videoId: day} for its cached videos that
       were watched) so Undo via votubeRestoreChannel is exact:
       channel, lists, videos, fetchedAt and watched marks all back. */
    votubeRemoveChannel(rawId) {
      const vt = votube();
      const id = canonicalChannelId(rawId);
      const i = vt.channels.findIndex((c) => c.id === id);
      if (i < 0) return null;
      const [channel] = vt.channels.splice(i, 1);
      const cached = vt.videos[id] || [];
      const watched = {};
      cached.forEach((v) => {
        if (vt.watched[v.id]) {
          watched[v.id] = vt.watched[v.id];
          delete vt.watched[v.id];
        }
      });
      const snapshot = {
        channel: JSON.parse(JSON.stringify(channel)),
        videos: cached.map((v) => Object.assign({}, v)),
        fetchedAt: typeof vt.fetchedAt[id] === "number" ? vt.fetchedAt[id] : null,
        watched,
      };
      delete vt.videos[id];
      delete vt.fetchedAt[id];
      VS.store._save();
      return snapshot;
    },

    votubeRestoreChannel(snapshot) {
      const vt = votube();
      const incoming = snapshot && isPlain(snapshot.channel) ? snapshot.channel : null;
      const id = canonicalChannelId(incoming && incoming.id);
      if (!id) return null;
      const validIds = new Set(vt.lists.map((l) => l.id));
      const existing = vt.channels.find((c) => c.id === id);
      let channel = existing;
      if (!existing) {
        if (vt.channels.length >= MAX_CHANNELS) return null;
        channel = {
          id,
          title: cleanText(incoming.title, 200),
          handle: storedHandle(id, incoming.handle),
          avatar: cleanAvatar(incoming.avatar),
          lists: cleanListIds(incoming.lists, validIds),
          added: cleanDay(incoming.added) || VS.todayKey(),
        };
        vt.channels.push(channel);
      } else {
        cleanListIds(incoming.lists, validIds).forEach((lid) => {
          if (!channel.lists.includes(lid)) channel.lists.push(lid);
        });
        const title = cleanText(incoming.title, 200);
        if (!channel.title && title) channel.title = title;
        const handle = storedHandle(id, incoming.handle);
        if (!channel.handle && handle) channel.handle = handle;
        const avatar = cleanAvatar(incoming.avatar);
        if (!channel.avatar && avatar) channel.avatar = avatar;
      }
      const videos = cleanVideos(snapshot.videos);
      if (videos.length) vt.videos[id] = videos; else delete vt.videos[id];
      if (typeof snapshot.fetchedAt === "number" && Number.isFinite(snapshot.fetchedAt) && snapshot.fetchedAt > 0) {
        vt.fetchedAt[id] = Math.floor(snapshot.fetchedAt);
      } else {
        delete vt.fetchedAt[id];
      }
      /* Reapply exactly the watched marks the remove snapshot carried
         (old snapshots without the field, or with garbage there,
         restore no marks and must not crash). */
      const snapWatched = isPlain(snapshot.watched) ? snapshot.watched : {};
      Object.entries(snapWatched).forEach(([vid, day]) => {
        const clean = cleanDay(day);
        if (VIDEO_RE.test(vid) && clean) vt.watched[vid] = clean;
      });
      VS.store._save();
      return channel;
    },

    /* Cache one channel's latest videos (validated, capped at the
       feed's own 15). fetchedAtMs, when given, is the stamp the
       view shows as "checked … ago". */
    votubeSetVideos(rawId, videos, fetchedAtMs) {
      const vt = votube();
      const id = canonicalChannelId(rawId);
      if (!id || !vt.channels.some((c) => c.id === id)) return false;
      vt.videos[id] = cleanVideos(videos);
      if (typeof fetchedAtMs === "number" && Number.isFinite(fetchedAtMs) && fetchedAtMs > 0) {
        vt.fetchedAt[id] = Math.floor(fetchedAtMs);
      }
      VS.store._save();
      return true;
    },

    votubeVideos(rawId) {
      const vt = votube();
      const list = vt.videos[canonicalChannelId(rawId)] || [];
      return list.map((v) => Object.assign({}, v));
    },

    votubeFetchedAt: (rawId) => votube().fetchedAt[canonicalChannelId(rawId)] || 0,

    votubeMarkFetched(rawId, ms) {
      const vt = votube();
      const id = canonicalChannelId(rawId);
      if (!id || !vt.channels.some((c) => c.id === id)) return 0;
      const stamp = typeof ms === "number" && Number.isFinite(ms) && ms > 0 ? Math.floor(ms) : Date.now();
      vt.fetchedAt[id] = stamp;
      VS.store._save();
      return stamp;
    },

    votubeListCreate(name) {
      const vt = votube();
      const clean = cleanListName(name);
      if (!clean) return { ok: false, error: "name" };
      if (vt.lists.some((l) => listNameKey(l.name) === listNameKey(clean))) {
        return { ok: false, error: "duplicate" };
      }
      if (vt.lists.length >= MAX_LISTS) return { ok: false, error: "full" };
      const list = { id: listSlug(clean, vt.lists), name: clean };
      vt.lists.push(list);
      VS.store._save();
      return { ok: true, list };
    },

    votubeListRename(id, name) {
      const vt = votube();
      const list = vt.lists.find((l) => l.id === id);
      if (!list) return { ok: false, error: "name" };
      const clean = cleanListName(name);
      if (!clean) return { ok: false, error: "name" };
      if (vt.lists.some((l) => l.id !== id && listNameKey(l.name) === listNameKey(clean))) {
        return { ok: false, error: "duplicate" };
      }
      list.name = clean;
      VS.store._save();
      return { ok: true, list };
    },

    votubeListDelete(id) {
      const vt = votube();
      const i = vt.lists.findIndex((l) => l.id === id);
      if (i < 0) return false;
      vt.lists.splice(i, 1);
      vt.channels.forEach((c) => {
        c.lists = c.lists.filter((lid) => lid !== id);
      });
      VS.store._save();
      return true;
    },

    votubeSetChannelLists(rawId, listIds) {
      const vt = votube();
      const channel = vt.channels.find((c) => c.id === canonicalChannelId(rawId));
      if (!channel) return false;
      channel.lists = cleanListIds(listIds, new Set(vt.lists.map((l) => l.id)));
      VS.store._save();
      return true;
    },

    votubeIsWatched: (videoId) =>
      VIDEO_RE.test(videoId || "") && !!votube().watched[videoId],

    /* The day watched — today, like every other "done" mark in the
       app. Returns the new state. */
    votubeMarkWatched(videoId, on) {
      if (!VIDEO_RE.test(videoId || "")) return false;
      const vt = votube();
      if (on) {
        vt.watched[videoId] = VS.todayKey();
        VS.store._save();
        return true;
      }
      if (vt.watched[videoId]) {
        delete vt.watched[videoId];
        VS.store._save();
      }
      return false;
    },
  });
})();
