#!/usr/bin/env node
/* tools/tests/test_sessions.js — session persistence pure logic (core/sessions.js).
   ------------------------------------------------------------------
   The real core/filters.js is loaded: at load time it only defines
   functions — VS.frequency / VS.store / VS.soundTraps are touched
   inside apply()/comparer(), which this test never calls, and
   parse()/query() are pure — so it stands alone on a minimal VS.
   VS.todayKey/VS.dateKey are stubbed with core/vs.js's own two lines.
   VS.db is stubbed with an in-memory kv map: kvGet/kvSet/kvDel plus
   kvDelPrefix over the map's keys (the core/db.js contract), cloning
   values on the way in and out the way IndexedDB's structured copy
   would, so reference leaks between boots show up here.

   A "new boot" is a fresh require of core/sessions.js (cache cleared)
   over the same stub store: what survives it survived a real close.

       node tools/tests/test_sessions.js        (no dependencies)
   ------------------------------------------------------------------ */
"use strict";
const path = require("path");

const store = new Map();
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
global.VS = {
  db: {
    available: true,
    kvGet: async (key) => (store.has(key) ? clone(store.get(key)) : null),
    kvSet: async (key, value) => { store.set(key, clone(value)); },
    kvDel: async (key) => { store.delete(key); },
    kvDelPrefix: async (prefix) => {
      [...store.keys()].filter((k) => k.startsWith(prefix)).forEach((k) => store.delete(k));
    },
  },
};
const dateKey = (d) =>
  d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
VS.dateKey = dateKey;
VS.todayKey = () => dateKey(new Date());

const CORE = path.join(__dirname, "..", "..", "app", "js", "core");
require(path.join(CORE, "filters.js"));
const sessionsPath = path.join(CORE, "sessions.js");
function freshBoot() {
  delete require.cache[require.resolve(sessionsPath)];
  require(sessionsPath);
  return VS.sessions;
}

let failed = 0, cases = 0;
const fail = (msg) => { failed++; console.log("  FAIL  " + msg); };
const eq = (name, got, want) => {
  cases++;
  if (JSON.stringify(got) !== JSON.stringify(want)) fail(name + ": got " + JSON.stringify(got) + ", expected " + JSON.stringify(want));
};
const ok = (name, cond) => { cases++; if (!cond) fail(name); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  let S = freshBoot();
  const draft = () => VS.draft;
  await S.load();
  eq("generation starts at 0 on a fresh boot", S.generation(), 0);

  /* ── Route signatures: activity ──────────────────────────────── */
  const pickA = S.sigActivity("quiz", { scope: "pick", query: "tag=IELTS&status=learning" });
  const pickB = S.sigActivity("quiz", { scope: "pick", query: "status=learning&tag=IELTS&sort=newest" });
  eq("pick: param order and defaults collapse", pickA, pickB);
  eq("pick: canonical form", pickA, "quiz|pick|status=learning&tag=IELTS");
  eq("pick: defaults only", S.sigActivity("cards", { scope: "pick", query: "status=all&sort=newest" }), "cards|pick|");
  eq("word: id from query", S.sigActivity("write", { scope: "word", query: "id=borrow&x=1" }), "write|word|id=borrow");
  eq("word: id param fallback", S.sigActivity("spell", { scope: "word", id: "bank" }), "spell|word|id=bank");
  eq("plain scope", S.sigActivity("match", { scope: "new" }), "match|new|");
  eq("recall quick", S.sigActivity("recall", { scope: "quick" }), "recall|quick|");
  eq("recall daily", S.sigActivity("recall", { scope: "recall" }), "recall|recall|");
  eq("activity: browse view is null", S.sigActivity("library", { scope: "pick", query: "" }), null);
  eq("activity: unknown view is null", S.sigActivity("nope", {}), null);
  eq("activity: null params", S.sigActivity("quiz", null), "quiz||");

  /* ── Route signatures: browse ────────────────────────────────── */
  eq("library: canonical", S.sigBrowse("library", { query: "tag=IELTS&status=learning" }),
    S.sigBrowse("library", { query: "status=learning&tag=IELTS&sort=newest" }));
  eq("library: form", S.sigBrowse("library", { query: "status=learning&tag=IELTS" }), "library|status=learning&tag=IELTS");
  eq("wallet: query params", S.sigBrowse("wallet", { query: "folder=ielts&q=borrow" }), "wallet|ielts|borrow");
  eq("wallet: direct params match query form", S.sigBrowse("wallet", { folder: "ielts", q: "borrow" }), "wallet|ielts|borrow");
  eq("wallet: defaults", S.sigBrowse("wallet", { query: "" }), "wallet|all|");
  eq("articles: cat", S.sigBrowse("articles", { query: "cat=tech" }), "articles|tech");
  eq("articles: default cat", S.sigBrowse("articles", {}), "articles|all");
  eq("article: id", S.sigBrowse("article", { id: "art-1" }), "article|art-1");
  eq("votube: list", S.sigBrowse("votube", { query: "list=UC123" }), "votube|UC123");
  eq("votube: direct param matches query form", S.sigBrowse("votube", { list: "UC123" }), "votube|UC123");
  eq("votube: default list", S.sigBrowse("votube", {}), "votube|all");
  eq("votubeChannel: id", S.sigBrowse("votubeChannel", { id: "UC123" }), "votubeChannel|UC123");
  eq("votubeChannel: id from query", S.sigBrowse("votubeChannel", { query: "id=UC123" }), "votubeChannel|UC123");
  eq("votubeChannels: single shelf", S.sigBrowse("votubeChannels", {}), "votubeChannels|");
  eq("votubeChannels: params ignored", S.sigBrowse("votubeChannels", { query: "q=x" }), "votubeChannels|");
  eq("progress: start", S.sigBrowse("progress", { query: "start=2026-12-07" }), "progress|2026-12-07");
  eq("progress: default", S.sigBrowse("progress", {}), "progress|");
  eq("pairs: list only", S.sigBrowse("pairs", { mode: "list" }), "pairs|");
  eq("pairs: new is null", S.sigBrowse("pairs", { mode: "new" }), null);
  eq("browse: unknown view is null", S.sigBrowse("home", {}), null);

  /* ── Freshness ───────────────────────────────────────────────── */
  const now = Date.now();
  ok("daily: now", S.freshEnough({ at: now }, "daily"));
  ok("daily: yesterday", !S.freshEnough({ at: now - 864e5 }, "daily"));
  ok("week: 6 days", S.freshEnough({ at: now - 6 * 864e5 }, "week"));
  ok("week: 8 days", !S.freshEnough({ at: now - 8 * 864e5 }, "week"));
  ok("browse: 29 days", S.freshEnough({ at: now - 29 * 864e5 }, "browse"));
  ok("browse: 31 days", !S.freshEnough({ at: now - 31 * 864e5 }, "browse"));
  ok("future at refused (daily)", !S.freshEnough({ at: now + 60000 }, "daily"));
  ok("future at refused (week)", !S.freshEnough({ at: now + 60000 }, "week"));
  ok("future at refused (browse)", !S.freshEnough({ at: now + 60000 }, "browse"));
  ok("missing at refused", !S.freshEnough({}, "week"));
  ok("string at refused", !S.freshEnough({ at: "2026-12-10" }, "week"));
  ok("null record refused", !S.freshEnough(null, "week"));
  ok("unknown kind refused", !S.freshEnough({ at: now }, "ever"));

  /* ── Corrupt preload: empty maps, never a throw ──────────────── */
  store.set("practiceSessions", [1, 2, 3]);
  store.set("browseState", "junk");
  store.set("lastRoute", { hash: "no-hash", view: "library", at: now });
  S = freshBoot();
  await S.load();
  ok("corrupt activity map reads empty", !S.hasActivity("quiz|new|"));
  eq("corrupt lastRoute reads null", S.lastRouteHash(), null);
  eq("corrupt browse reads null", S.getBrowse("library|"), null);
  store.clear();

  /* ── Round-trip through a fresh boot ─────────────────────────── */
  S = freshBoot();
  await S.load();
  const sig = "quiz|pick|status=learning";
  const rec = { queue: ["borrow", "bank"], index: 1 };
  await S.setActivity(sig, rec, { now: true });
  eq("setActivity stamps the envelope", [rec.v, typeof rec.at], [1, "number"]);
  ok("hasActivity after set", S.hasActivity(sig));
  await S.setBrowse("library|status=learning", { y: 480, limit: 100 }, { now: true });
  S.scrollSave("library|status=learning",
    { y: 512, anchor: { sel: "data-id", key: "borrow", dy: -8 }, dy: -8 });
  await sleep(220);   // the browse debounce (150 ms) lands the scroll place
  S.noteRoute("#/library?status=learning", "library");
  S.noteRoute("not-a-hash", "wallet");   // refused: must start with #
  await sleep(220);   // lastRoute + browseState debounces land

  S = freshBoot();
  await S.load();
  eq("activity survives a fresh boot", S.getActivity(sig).queue, ["borrow", "bank"]);
  eq("activity index survives", S.getActivity(sig).index, 1);
  eq("bad envelope reads absent", S.hasActivity("quiz|all|"), false);
  const saved = S.getBrowse("library|status=learning");
  eq("scrollSave merged y", saved.y, 512);
  eq("scrollSave kept other fields", saved.limit, 100);
  eq("scrollSave kept anchor", saved.anchor, { sel: "data-id", key: "borrow", dy: -8 });
  eq("lastRoute survives a fresh boot", S.lastRouteHash(), "#/library?status=learning");
  eq("lastUrl for library", S.lastUrl("library"), "#/library?status=learning");
  eq("lastUrl refuses unlisted views", S.lastUrl("cards"), null);
  eq("lastUrl refused the wallet note", S.lastUrl("wallet"), null);
  await S.scrollRestore("library|status=learning", () => null);   // no window here: resolves, no throw
  ok("scrollRestore with no record resolves", await S.scrollRestore("nope|", () => null) === undefined);

  /* ── trailingCapture: the refresh-scroll-jump fix ──────────────
     A leading-edge-only throttle drops the final position when
     scrolling stops inside the window (reload then restores a stale
     place). The trailing call must fire exactly once, reading live
     state at fire time; cancel drops it; flush runs it now. */
  {
    let pos = 0; const seen = [];
    const cap = S.trailingCapture(() => seen.push(pos), 50);
    cap.call();
    eq("trailing: leading fires at once", seen, [0]);
    pos = 600; cap.call();
    pos = 0; cap.call(); cap.call();
    pos = 42;              // moves again before the window expires
    eq("trailing: burst inside window does not fire", seen, [0]);
    ok("trailing: pending inside window", cap.pending());
    await sleep(170);   // trailing fires at ~50; wakes well past its window
    eq("trailing: one trailing call, latest live value", seen, [0, 42]);
    ok("trailing: nothing pending after trailing", !cap.pending());
    pos = 300; cap.call();   // window (from the trailing call) has expired
    eq("trailing: window expiry allows new leading", seen, [0, 42, 300]);
    pos = 301; cap.call();
    cap.cancel();
    ok("trailing: cancel drops pending", !cap.pending());
    await sleep(100);
    eq("trailing: cancelled call never fires", seen, [0, 42, 300]);
    let p2 = 0; const seen2 = [];
    const cap2 = S.trailingCapture(() => seen2.push(p2), 50);
    cap2.call(); p2 = 9; cap2.call(); cap2.flush();
    eq("trailing: flush fires pending now", seen2, [0, 9]);
    ok("trailing: flush clears pending", !cap2.pending());
    cap2.reset(); p2 = 10; cap2.call();
    eq("trailing: reset forgets the window (leading again)", seen2, [0, 9, 10]);
    ok("trailing: registerScrollCapture accepts a hook", (() => { S.registerScrollCapture(() => {}); return true; })());
  }

  /* noteRoute exclusions (F2): share payloads and one-way doors are
     never recorded as a place to reopen — lastRoute, lastUrl and the
     kv row all stay exactly as they were. */
  const routeBefore = clone(store.get("lastRoute"));
  for (const v of ["share", "shared", "image", "start", "reset", "data", "transfer"]) {
    S.noteRoute("#/" + v + "?d=SECRET", v);
    eq("noteRoute refuses view " + v, S.lastRouteHash(), "#/library?status=learning");
  }
  S.noteRoute("#/shared?d=SECRET");   // no view arg: the hash guard refuses it too
  S.noteRoute("#/image?x=1");
  S.noteRoute("#/transfer");
  eq("noteRoute hash guard (view missing)", S.lastRouteHash(), "#/library?status=learning");
  S.noteRoute("#/shared?d=SECRET", "library");   // M2: hash denylist is unconditional — a wrong view arg cannot sneak a payload in
  eq("noteRoute hash guard (view present but wrong)", S.lastRouteHash(), "#/library?status=learning");
  await sleep(220);   // past the debounce: a wrongly-scheduled write would land here
  eq("excluded routes write nothing", store.get("lastRoute"), routeBefore);
  eq("excluded routes leave lastUrl", S.lastUrl("library"), "#/library?status=learning");
  /* M2 false-positive sweep: every legit route family still records
     (#/data is denied by design and not in this list; #/add records —
     cold restore simply never selects it). */
  for (const [hash, view] of [
    ["#/articles?cat=tech", "articles"], ["#/article/art-1", "article"],
    ["#/wallet?folder=ielts", "wallet"], ["#/progress", "progress"],
    ["#/pairs", "pairs"], ["#/recall", "recall"], ["#/quick", "recall"],
    ["#/new/cards", "cards"], ["#/word/write?id=borrow", "write"], ["#/add", "import"],
  ]) {
    S.noteRoute(hash, view);
    eq("noteRoute still records " + hash, S.lastRouteHash(), hash);
  }
  S.noteRoute("#/library?status=learning", "library");
  eq("noteRoute still records library", S.lastRouteHash(), "#/library?status=learning");

  /* Reference isolation (F7): caller mutations after set, and
     mutations of a returned record after get, never reach the map. */
  const isoRec = { queue: ["borrow"], nested: { n: 1 } };
  await S.setActivity("match|new|", isoRec, { now: true });
  isoRec.queue.push("bank"); isoRec.nested.n = 99;
  eq("setActivity clones (mutate-after-set)", [S.getActivity("match|new|").queue, S.getActivity("match|new|").nested.n], [["borrow"], 1]);
  const isoGot = S.getActivity("match|new|");
  isoGot.queue.push("axe"); isoGot.nested.n = 42;
  eq("getActivity clones (mutate-after-get)", [S.getActivity("match|new|").queue, S.getActivity("match|new|").nested.n], [["borrow"], 1]);
  const isoBrowse = { y: 10, anchor: { dy: 3 } };
  await S.setBrowse("wallet|all|", isoBrowse, { now: true });
  isoBrowse.y = 999; isoBrowse.anchor.dy = 99;
  eq("setBrowse clones (mutate-after-set)", [S.getBrowse("wallet|all|").y, S.getBrowse("wallet|all|").anchor.dy], [10, 3]);
  const isoGotB = S.getBrowse("wallet|all|");
  isoGotB.y = 555; isoGotB.anchor.dy = 55;
  eq("getBrowse clones (mutate-after-get)", [S.getBrowse("wallet|all|").y, S.getBrowse("wallet|all|").anchor.dy], [10, 3]);

  /* Envelope sanity: wrong version and own-ttl expiry read absent,
     without deleting (the view validates deep, the helper does not). */
  await S.setActivity("quiz|all|", { queue: ["axe"] }, { now: true });
  store.get("practiceSessions")["quiz|all|"].v = 2;
  S = freshBoot();
  await S.load();
  ok("v=2 record reads absent", !S.hasActivity("quiz|all|"));
  ok("v=2 record not deleted by a read", !!store.get("practiceSessions")["quiz|all|"]);
  await S.setActivity("spell|new|", { queue: ["axe"], ttl: 1 }, { now: true });
  await sleep(10);
  ok("ttl-expired record reads absent", !S.hasActivity("spell|new|"));

  /* Future envelope stamps read absent too (F8c), without deletion. */
  await S.setActivity("write|new|", { queue: ["axe"] }, { now: true });
  store.get("practiceSessions")["write|new|"].at = Date.now() + 60000;
  S = freshBoot();
  await S.load();
  ok("future-at record reads absent (hasActivity)", !S.hasActivity("write|new|"));
  eq("future-at getActivity is null", S.getActivity("write|new|"), null);
  ok("future-at record not deleted by a read", !!store.get("practiceSessions")["write|new|"]);

  /* Generation guard (T11): stable across ordinary work, bumped by
     each purge so a pre-purge live session cannot live-resume. */
  const genBeforePurgeOnly = S.generation();
  S.getActivity(sig); S.hasActivity(sig);
  eq("generation stable otherwise", S.generation(), genBeforePurgeOnly);

  /* ── purgeSessionsOnly: sessions go, browse stays ────────────── */
  await S.purgeSessionsOnly();
  eq("purgeSessionsOnly bumps generation by one", S.generation(), genBeforePurgeOnly + 1);
  ok("purgeSessionsOnly deletes the kv row", !store.has("practiceSessions"));
  ok("purgeSessionsOnly clears the map", !S.hasActivity(sig));
  ok("purgeSessionsOnly leaves browseState", store.has("browseState"));
  eq("browse record still readable", S.getBrowse("library|status=learning").y, 512);

  /* ── Drafts ──────────────────────────────────────────────────── */
  const D = draft();
  ok("wasTouched starts false", !D.wasTouched("pairDraft"));
  D.touch("pairDraft");
  ok("touch marks", D.wasTouched("pairDraft"));
  D.resetTouch("pairDraft");
  ok("resetTouch clears", !D.wasTouched("pairDraft"));

  // The race guard: touches after load begins win over the late draft.
  D.set("importTextDraft", { text: "hello", source: "BBC" });
  await D.flush("importTextDraft");
  eq("draft envelope stored", store.get("importTextDraft").v, 1);
  eq("draft data stored", store.get("importTextDraft").data, { text: "hello", source: "BBC" });
  const loading = D.load("importTextDraft", (d) => ({ text: String(d.text || "") }));
  D.touch("importTextDraft");
  eq("load touched during load resolves null", await loading, null);
  ok("touch during load is seen", D.wasTouched("importTextDraft"));
  ok("touched load does not delete the stored draft", store.has("importTextDraft") && store.get("importTextDraft").data.text === "hello");
  D.resetTouch("importTextDraft");

  eq("validate may sanitize", await D.load("importTextDraft", (d) => ({ text: d.text + "!" })), { text: "hello!" });
  const rejected = await D.load("importTextDraft", () => false);
  eq("validate false rejects", rejected, null);
  ok("rejected draft is deleted", !store.has("importTextDraft"));

  store.set("importAiDraft", { v: 99, at: Date.now(), data: { rows: [] } });
  eq("bad envelope rejects", await D.load("importAiDraft", (d) => d), null);
  ok("bad-envelope draft is deleted", !store.has("importAiDraft"));

  /* Draft TTL (F5): older than 7 days, or stamped in the future,
     rejects and deletes; validate receives (data, at). */
  store.set("importTextDraft", { v: 1, at: Date.now() - 8 * 864e5, data: { text: "old" } });
  eq("8-day draft rejects", await D.load("importTextDraft", (d) => d), null);
  ok("8-day draft is deleted", !store.has("importTextDraft"));
  store.set("importTextDraft", { v: 1, at: Date.now() + 60000, data: { text: "future" } });
  eq("future-at draft rejects", await D.load("importTextDraft", (d) => d), null);
  ok("future-at draft is deleted", !store.has("importTextDraft"));
  D.set("importAiDraft", { rows: [1] });
  await D.flush("importAiDraft");
  const envAt = store.get("importAiDraft").at;
  let seenAt = null;
  eq("validate(data, at) sanitizes", await D.load("importAiDraft", (d, at) => { seenAt = at; return { rows: d.rows }; }), { rows: [1] });
  eq("validate receives env.at", seenAt, envAt);

  /* peek: same envelope/TTL/validate contract as load, but never
     touched-gated — it exists to populate multi-slot caches. */
  D.set("importAiDraft", { rows: [1, 2] });
  await D.flush("importAiDraft");
  D.touch("importAiDraft");
  eq("peek ignores touched", await D.peek("importAiDraft", (d) => ({ rows: d.rows })), { rows: [1, 2] });
  ok("peek does not clear touched", D.wasTouched("importAiDraft"));
  D.resetTouch("importAiDraft");
  eq("peek validate false rejects", await D.peek("importAiDraft", () => false), null);
  ok("peek-rejected draft is deleted", !store.has("importAiDraft"));
  store.set("importAiDraft", { v: 1, at: Date.now() - 8 * 864e5, data: { rows: [] } });
  eq("peek rejects expired draft", await D.peek("importAiDraft", (d) => d), null);
  ok("peek-expired draft is deleted", !store.has("importAiDraft"));
  eq("peek of missing key is null", await D.peek("importAiDraft", (d) => d), null);

  D.touch("shareSendDraft");
  D.set("shareSendDraft", { picks: ["borrow"] });
  await D.flush();   // no key: all pending
  ok("flush() writes every pending draft", store.has("shareSendDraft"));
  await D.del("shareSendDraft");
  ok("del removes the key", !store.has("shareSendDraft"));
  ok("del clears touched", !D.wasTouched("shareSendDraft"));

  /* ── purgeAll: everything session-shaped goes, nothing else ──── */
  await S.setActivity(sig, { queue: ["borrow"] }, { now: true });
  S.noteRoute("#/wallet?folder=ielts", "wallet");
  await sleep(220);
  store.set("wordEditDraft:borrow", { v: 1, at: Date.now(), data: { word: "borrow" } });
  store.set("wordEditDraft:bank", { v: 1, at: Date.now(), data: { word: "bank" } });
  store.set("wordAiDraft:borrow", { v: 1, at: Date.now(), data: { answer: "x" } });
  store.set("pairDraft", { v: 1, at: Date.now(), data: { a: "affect" } });
  store.set("importAiDraft", { v: 1, at: Date.now(), data: { rows: [] } });
  store.set("unrelatedKey", { keep: true });
  D.touch("pairDraft");
  D.set("printOpts", { layout: "test" });   // pending when the purge lands: must not resurrect
  S.setActivity("cards|new|", { queue: ["borrow"] });   // debounced, never flushed: must not resurrect either (F1)
  let hookCalls = 0, hookSawLive = null;
  S.onPurge(() => { hookCalls++; hookSawLive = S.hasActivity(sig); });
  const genBeforePurgeAll = S.generation();
  await S.purgeAll();
  eq("purgeAll bumps generation exactly once (via purgeSessionsOnly)", S.generation(), genBeforePurgeAll + 1);
  ok("awaited purgeAll: deletes landed before it resolves (F3)", !store.has("practiceSessions") && !store.has("browseState"));
  eq("purge hook ran exactly once", hookCalls, 1);
  eq("purge hook ran first, before maps cleared", hookSawLive, true);
  await sleep(350);   // a resurrected debounce would land inside this window
  ok("purgeAll deletes practiceSessions", !store.has("practiceSessions"));
  ok("purgeAll: pending debounced activity absent in memory too", !S.hasActivity("cards|new|"));
  ok("purgeAll deletes browseState", !store.has("browseState"));
  ok("purgeAll deletes lastRoute", !store.has("lastRoute"));
  ok("purgeAll deletes wordEditDraft:*", !store.has("wordEditDraft:borrow") && !store.has("wordEditDraft:bank"));
  ok("purgeAll deletes wordAiDraft:*", !store.has("wordAiDraft:borrow"));
  ok("purgeAll deletes pairDraft", !store.has("pairDraft"));
  ok("purgeAll deletes importAiDraft", !store.has("importAiDraft"));
  ok("purgeAll deletes printOpts", !store.has("printOpts"));
  ok("purgeAll leaves unrelated keys", store.has("unrelatedKey"));
  ok("purgeAll clears the activity map", !S.hasActivity(sig));
  eq("purgeAll clears lastRoute in memory", S.lastRouteHash(), null);
  ok("purgeAll resets touched", !D.wasTouched("pairDraft"));

  /* ── Browse TTL + scrollRestore fonts race (T9 review) ────────── */
  S.scrollSave("library|", { y: 10 });
  eq("scrollSave stamps the 30-day browse ttl", S.getBrowse("library|").ttl, 30 * 864e5);
  await S.setBrowse("wallet|all|", { y: 5 }, { now: true });
  store.get("browseState").scroll["wallet|all|"].ttl = 1;
  await sleep(10);
  S = freshBoot();
  await S.load();
  eq("past-ttl browse record reads absent", S.getBrowse("wallet|all|"), null);

  const restoreCalls = [];
  global.window = { scrollY: 0, innerHeight: 100, scrollTo: (o) => { restoreCalls.push(o && o.top); global.window.scrollY = o && o.top; } };
  global.document = { documentElement: { scrollHeight: 1000 }, fonts: { ready: new Promise(() => {}) } };
  await S.setBrowse("library|", { y: 400, anchor: { sel: "data-id", key: "borrow", dy: -10 } }, { now: true });
  const t0 = Date.now();
  const outcome = await Promise.race([
    S.scrollRestore("library|", () => null).then(() => "resolved"),
    sleep(4000).then(() => "hung"),
  ]);
  eq("scrollRestore resolves despite fonts.ready never settling", outcome, "resolved");
  ok("scrollRestore waited for the 1500ms race, then settled", Date.now() - t0 >= 1400 && Date.now() - t0 < 4000);
  eq("scrollRestore still applied twice (pixel fallback)", restoreCalls, [400, 400]);

  console.log(failed ? `test_sessions: ${failed}/${cases} FAILED` : `test_sessions: all ${cases} checks passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.log("  FAIL  crashed: " + ((e && e.stack) || e));
  process.exit(1);
});
