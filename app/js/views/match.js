/* views/match.js — pair English words with their English definitions.
   Two columns (English left, definitions right) read more clearly than a
   shuffled grid. The clock starts on your first tap; every wrong pair
   counts as a miss for that word's recall schedule. No running clock is
   shown: time pressure fights a calm study tool, and the time appears
   in the results instead.

   A miss is a mini-lesson, not a shake-and-vanish (the Quiz rule): the
   two tiles stay marked, and the status line says the right definition and
   what was chosen, until the next tap. A match gets its moment — the
   pair settles, then the board turns — so the last pair of a board is
   confirmed before it leaves, and keyboard focus lands on the next
   tile instead of falling back to the page.

   Session persistence (core/sessions.js): the boards, the current
   board's tile orders, picks and matched/missed sets, and the banked
   clock are snapshotted by route signature in the kv store and
   rebuilt here from VS.byId — a refresh mid-board keeps its tiles and
   grades exactly once, and a kill inside the board turn lands on the
   next board. Restart deletes the snapshot and deals fresh. */
(function () {
  "use strict";
  const { html, icon } = VS;
  const PAIRS = 6;
  const BOARDS = 3;

  let s = null;  // { scope, boards, board, en, meaning, pick: {en, meaning}, matched:Set, misses, missed:Set,
                 //   wrongPair: {en, meaning}|null, lastCorrect: {en, meaning}|null, lastMatch, boardDone,
                 //   start, elapsed, timers…, focusSide, _bank, _sig, _at, _gen }

  /* Session snapshots are ids and scalars only (core/sessions.js owns
     the store); start() rebuilds word objects from VS.byId. Deep
     validation runs before a single restored board renders: a missing
     or definition-less board word invalidates the whole record, and the
     current board's en/meaning orders must be permutations of it, while
     the id sets only ever feed counters and tile states, so stale ids
     there are pruned. The clock banks at every save (elapsedMs): a
     restore re-arms `start` on the first pick, so time away between
     visits does not count. */
  const plainObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const clampInt = (v, lo, hi, fallback) => {
    const n = typeof v === "number" && isFinite(v) ? Math.floor(v) : fallback;
    return Math.min(hi, Math.max(lo, n));
  };
  const wordExists = (id) => !!(VS.byId && Object.prototype.hasOwnProperty.call(VS.byId, id) && VS.byId[id]);
  function prunedIdSet(v, allowed) {
    const out = new Set();
    if (Array.isArray(v)) v.forEach((id) => { if (typeof id === "string" && allowed.has(id)) out.add(id); });
    return out;
  }
  function isPermutation(ids, boardIds) {
    if (!Array.isArray(ids) || ids.length !== boardIds.length) return false;
    const left = new Map();
    boardIds.forEach((id) => left.set(id, (left.get(id) || 0) + 1));
    for (const id of ids) {
      if (typeof id !== "string" || !left.get(id)) return false;
      left.set(id, left.get(id) - 1);
    }
    return true;
  }
  function boardPair(v, allowed) {
    // Legacy snapshot compat: pre-rename records stored the second id as `ar`.
    // (All `ar`-named fallbacks in this file: drop once pre-2026-12-10 snapshots age out.)
    const meaning = plainObj(v) ? (v.meaning !== undefined ? v.meaning : v.ar) : undefined;
    if (!plainObj(v) || !allowed.has(v.en) || !allowed.has(meaning)) return null;
    return { en: v.en, meaning };
  }
  /* Status/SR lines use the shared VS.ui.shortDef one-liner (the tiles
     carry the full definition). */
  const shortDef = (t) => VS.ui.shortDef(t);
  function elapsedNow() {
    return ((s && s._bank) || 0) + (s && s.start ? Date.now() - s.start : 0);
  }
  function matchRecord() {
    return {
      kind: "match",
      boards: s.boards.map((b) => b.map((w) => w.id)),
      board: s.board,
      enIds: s.en.map((w) => w.id),
      meaningIds: s.meaning.map((w) => w.id),
      matchedIds: [...s.matched],
      pick: { en: s.pick.en || null, meaning: s.pick.meaning || null },
      misses: s.misses,
      missedIds: [...s.missed],
      wrongPair: s.wrongPair ? { en: s.wrongPair.en, meaning: s.wrongPair.meaning } : null,
      lastCorrect: s.lastCorrect ? { en: s.lastCorrect.en, meaning: s.lastCorrect.meaning } : null,
      elapsedMs: Math.min(864e5, Math.max(0, elapsedNow())),
    };
  }
  function saveMatch(now) {
    if (VS.sessions && s && s._gen !== VS.sessions.generation()) return;   // pre-purge session: never resurrect its snapshot (T11)
    if (!VS.sessions || !s || !s._sig || !s.boards.length) return;   // an empty deal is not a session
    VS.sessions.setActivity(s._sig, matchRecord(), now ? { now: true } : undefined);
  }
  /* Is the live session worth resuming as-is? Mid-board, or finished
     (restoring to the summary is decision 8); an empty deal is not a
     session. Deleting a word does not reload, so a live session can
     hold a deleted word object: never resume one — fall through to
     the kv snapshot, which whole-invalidates on a missing id, then
     fresh. */
  function matchLive() {
    if (!s || !s.boards || !s.boards.length) return false;
    return s.boards.every((b) => Array.isArray(b) && !!b.length && b.every((w) => w && wordExists(w.id)));
  }
  function restoreMatch(rec, scope, sig) {
    if (!plainObj(rec) || rec.kind !== "match") return null;
    if (!Array.isArray(rec.boards) || !rec.boards.length) return null;
    for (const b of rec.boards) {
      if (!Array.isArray(b) || !b.length) return null;
      // A duplicated id makes the board uncompletable (matched is a
      // set, so its size can never reach the board length): invalid.
      // Duplicates across boards are playable and stay allowed.
      if (new Set(b).size !== b.length) return null;
      // Board eligibility (start's deal filter): a word gone, or its
      // definition edited away since the deal, invalidates the record.
      for (const id of b) if (typeof id !== "string" || !wordExists(id) || !VS.byId[id].definition) return null;
    }
    const board = clampInt(rec.board, 0, rec.boards.length, 0);
    const elapsedMs = typeof rec.elapsedMs === "number" && isFinite(rec.elapsedMs)
      ? Math.min(864e5, Math.max(0, rec.elapsedMs)) : 0;
    const base = {
      scope,
      boards: rec.boards.map((b) => b.map((id) => VS.byId[id])),
      board,
      // missed may overlap matched on purpose (wronged, then matched:
      // the good grade was already skipped live) — never prune it away.
      missed: prunedIdSet(rec.missedIds, new Set(rec.boards.flat())),
      misses: clampInt(rec.misses, 0, 100000, 0),
      wrongPair: null, lastCorrect: null, lastMatch: null, boardDone: false, boardFresh: false,
      focusSide: null, start: 0, elapsed: elapsedMs, _bank: elapsedMs,
      settleTimer: null, boardTimer: null, _sig: sig, _at: rec.at, _gen: VS.sessions ? VS.sessions.generation() : 0,
    };
    // Legacy snapshot compat: pre-rename records used `arIds` / `pick.ar`
    // (and `ar` in the pair objects, handled by boardPair above). The
    // sessions envelope version (v:1 in core/sessions.js) gates only the
    // envelope, so both shapes restore under it — no version bump.
    const meaningIds = rec.meaningIds ?? rec.arIds;
    if (board >= rec.boards.length) {
      // Finished: the summary renders from board >= boards.length, so
      // the stored board orders only need to be plausible, never exact.
      const lastIds = rec.boards[rec.boards.length - 1];
      const byIds = (ids) => (isPermutation(ids, lastIds) ? ids : lastIds).map((id) => VS.byId[id]);
      return Object.assign(base, {
        en: byIds(rec.enIds), meaning: byIds(meaningIds),
        pick: { en: null, meaning: null },
        matched: new Set(lastIds),
        focusSide: "primary",
      });
    }
    const curIds = rec.boards[board];
    if (!isPermutation(rec.enIds, curIds) || !isPermutation(meaningIds, curIds)) return null;
    const curSet = new Set(curIds);
    const matched = prunedIdSet(rec.matchedIds, curSet);
    const pick = plainObj(rec.pick) ? rec.pick : {};
    const pickMeaning = pick.meaning ?? pick.ar;   // legacy snapshot compat: `pick.ar`
    return Object.assign(base, {
      en: rec.enIds.map((id) => VS.byId[id]),
      meaning: meaningIds.map((id) => VS.byId[id]),
      matched,
      pick: { en: curSet.has(pick.en) ? pick.en : null, meaning: curSet.has(pickMeaning) ? pickMeaning : null },
      wrongPair: boardPair(rec.wrongPair, curSet),
      lastCorrect: boardPair(rec.lastCorrect, curSet),
      // A kill inside the 950 ms board turn froze boardDone=true:
      // restoring this board complete tells start() to settle the
      // turn (advanceBoard) instead of re-showing a finished board.
      boardDone: matched.size === curIds.length,
    });
  }

  function deal() {
    const words = s.boards[s.board];
    s.en = VS.shuffle(words);
    s.meaning = VS.shuffle(words);
    s.pick = { en: null, meaning: null };
    s.matched = new Set();
    s.wrongPair = null;
    s.lastCorrect = null;
    s.lastMatch = null;
    s.boardDone = false;
  }

  /* The 950 ms board turn, extracted so a settle (leaving, or resuming
     the live session) applies exactly the same advance the timer
     would — never twice: the turn clears boardDone and its timer, and
     a settled board has neither left to fire. renderIt false is the
     settle form: state (and snapshot) advance, but the entering
     render still to come lands it, focus and all. */
  function advanceBoard(renderIt) {
    if (!s || !s.boardDone) return;
    s.boardTimer = null;
    s.boardDone = false;
    s.board++;
    if (s.board >= s.boards.length) {
      s.elapsed = elapsedNow();
      s.focusSide = "primary";
      saveMatch(true);
      if (renderIt !== false) VS.app.render();
    } else {
      deal();
      s.boardFresh = true;   // a new board only; the first board enters with the route
      s.focusSide = "en";
      saveMatch(true);   // the turn, before the render can lose it
      if (renderIt !== false) VS.app.render();
      if (renderIt !== false) announce("Board " + (s.board + 1) + " of " + s.boards.length + ". Tap a word, then its meaning.");
    }
  }

  function tileLabel(w, side, state) {
    const sense = VS.ui.senseOf(w);
    const name = side === "meaning"
      ? w.definition + ", definition"
      : VS.cap(w.word) + (sense ? " (" + sense.toLowerCase().replace(/\bi\b/g, "I") + ")" : "") + ", English word";
    return name + (state === "done" ? ", matched" : state === "on" ? ", selected" : "");
  }

  function tile(w, side) {
    const done = s.matched.has(w.id);
    const on = s.pick[side] === w.id;
    const wrong = s.wrongPair && s.wrongPair[side] === w.id;
    const fresh = s.lastMatch === w.id;
    const state = done ? "done" : on ? "on" : wrong ? "wrong" : "";
    const mark = done ? icon("check", "icon-sm") : wrong ? icon("x", "icon-sm") : "";
    return html`
      <button class="tile tile-${side} ${done ? "is-done" : ""} ${fresh ? "just-matched" : ""} ${on ? "is-on" : ""} ${wrong ? "is-wrong" : ""}" type="button" data-action="pick" data-side="${side}" data-id="${w.id}"
              ${done ? "disabled" : ""} ${done ? "" : html`aria-pressed="${on}"`} aria-label="${tileLabel(w, side, state)}">
        ${side === "meaning" ? html`<span class="tile-text"><span class="tile-deftext" lang="en">${w.definition}</span></span>`
                        : html`<span class="tile-text"><span class="tile-word" lang="en">${VS.cap(w.word)}</span>${VS.ui.senseOf(w) ? html`<span class="tile-sense">${VS.ui.senseOf(w).toLowerCase().replace(/\bi\b/g, "I")}</span>` : ""}</span>`}
        <span class="tile-mark" aria-hidden="true">${mark}</span>
      </button>`;
  }

  /* Spoken outcomes go to the sr-only live region, written after the
     render that rebuilds it (a write before would be wiped). Picks are
     not announced: aria-pressed and the spoken word already say them. */
  function announce(text) {
    const el = VS.$("#matchLive");
    if (!el) return;
    el.textContent = "";
    requestAnimationFrame(() => { el.textContent = text; });
  }

  /* The one line that teaches: what to do next, or what just happened.
     Visual only — the spoken twin is `announce()` above. */
  function statusLine() {
    if (s.boardDone) {
      return html`<span class="match-status-icon is-good">${icon("check", "icon-sm")}</span>
        <span><b>Board finished</b> — all ${s.en.length} pairs matched.</span>`;
    }
    if (s.wrongPair) {
      const en = VS.byId[s.wrongPair.en], other = VS.byId[s.wrongPair.meaning];
      if (en && other) return html`<span class="match-status-icon is-bad">${icon("x", "icon-sm")}</span>
        <span><b class="match-status-bad">Not a pair.</b> <b lang="en">${VS.cap(en.word)}</b> — ${shortDef(en.definition)}. You chose <b lang="en">${VS.cap(other.word)}</b> — ${shortDef(other.definition)}.</span>`;
    }
    if (s.lastCorrect) {
      const en = VS.byId[s.lastCorrect.en];
      if (en) return html`<span class="match-status-icon is-good">${icon("check", "icon-sm")}</span>
        <span><b>Correct.</b> <b lang="en">${VS.cap(en.word)}</b> — ${en.definition}</span>`;
    }
    if (s.pick.en) {
      const en = VS.byId[s.pick.en];
      if (en) return html`<span><b><span lang="en">${VS.cap(en.word)}</span></b> — now tap its meaning.</span>`;
    }
    if (s.pick.meaning) {
      const picked = VS.byId[s.pick.meaning];
      if (picked) return html`<span><span lang="en">${shortDef(picked.definition)}</span> — now tap its English word.</span>`;
    }
    return html`<span>Tap a word, then its meaning.</span>`;
  }

  function finish() {
    const key = "match";
    const best = VS.store.setBest(key, s.elapsed);
    const next = VS.finishStep(s.scope, "match");
    const missed = [...s.missed].map((id) => VS.byId[id]);
    return VS.ui.summary({
      title: best ? "New best time" : "All pairs matched",
      message: best ? "Your fastest time yet." : "Your best time: " + VS.formatTime(VS.store.best(key)) + ".",
      stats: [
        { value: VS.formatTime(s.elapsed), label: "time" },
        { value: s.boards.flat().length, label: "pairs", tone: "good" },
        { value: s.misses, label: "wrong taps", tone: s.misses ? "bad" : "" },
      ],
      words: missed,
      actions: [
        next ? Object.assign({ primary: true }, next) : { href: s.scope.back, label: "Done", primary: true },
        { action: "restart", label: "Play again" },
      ],
    });
  }

  VS.views.match = {
    title: () => "Match",

    start(p, opts) {
      const scope = VS.scope(p);
      const sig = VS.sessions ? VS.sessions.sigActivity("match", p) : null;
      const fresh = !!(opts && opts.fresh);
      const ttlKind = scope && (scope.kind === "new" || scope.kind === "today") ? "daily" : "week";
      if (s) { clearTimeout(s.settleTimer); clearTimeout(s.boardTimer); }
      // (1) The live session, same route signature: resume as-is,
      // transients sanitized. A finished game resumes to its summary;
      // a board turn frozen by leaving settles now. The deal's own
      // stamp (_at, never persisted) must still be fresh enough.
      if (!fresh && sig && VS.sessions && s && s._sig === sig && s._gen === (VS.sessions ? VS.sessions.generation() : 0) && matchLive() &&
          VS.sessions.freshEnough({ at: s._at }, ttlKind)) {
        s.settleTimer = null;
        s.boardTimer = null;
        if (s.boardDone) advanceBoard(false);
        else s.lastMatch = null;
        return;
      }
      // (2) The kv snapshot, deep-validated and fresh enough. A fresh
      // deal (Restart) deletes it first, so a stale snapshot can never
      // resurrect the game just replaced.
      if (sig && VS.sessions) {
        if (fresh) VS.sessions.delActivity(sig);
        else if (scope) {
          const rec = VS.sessions.getActivity(sig);
          if (rec) {
            const restored = VS.sessions.freshEnough(rec, ttlKind) ? restoreMatch(rec, scope, sig) : null;
            if (restored) {
              s = restored;
              if (s.boardDone) advanceBoard(false);   // the frozen turn settles; it also saves
              return;
            }
            VS.sessions.delActivity(sig);   // stale or invalid: discard, deal fresh below
          }
        }
      }
      // (3) A fresh deal, exactly as before sessions existed.
      // Pairs need both sides: a word still waiting for its English definition sits this one out.
      const words = scope ? VS.sessionWords(scope.words.filter((w) => w.definition), PAIRS * BOARDS) : [];
      const boards = [];
      for (let i = 0; i + 2 <= words.length && boards.length < BOARDS; i += PAIRS) boards.push(words.slice(i, i + PAIRS));
      s = { scope, boards, board: 0, misses: 0, missed: new Set(), start: 0, elapsed: 0,
            wrongPair: null, lastCorrect: null, lastMatch: null, boardDone: false,
            settleTimer: null, boardTimer: null, focusSide: null, _bank: 0, _sig: sig, _at: Date.now(), _gen: VS.sessions ? VS.sessions.generation() : 0 };
      if (boards.length) { deal(); saveMatch(false); }   // debounced: the first pick snapshots immediately anyway
    },

    leave() {
      if (!s) return;
      clearTimeout(s.settleTimer);
      s.settleTimer = null;
      clearTimeout(s.boardTimer);
      s.boardTimer = null;
      if (s.boardDone) advanceBoard(false);   // settle the frozen turn exactly once; it saves
      saveMatch(true);
    },

    /* After a match the tile that held focus is disabled, so the shared
       focus restore cannot land anywhere. Move to the next tile on the
       same side instead (then the other side); a new board starts at its
       first English tile, and the results at their primary action.
       Arrow keys move between tiles: up/down in a column, left/right to
       the same row of the other column, Home/End to its ends. Tab order
       is untouched — the arrows are a shortcut, never the only way. */
    mount(root) {
      if (!root.dataset.matchKeys) {
        root.dataset.matchKeys = "1";
        root.addEventListener("keydown", (e) => {
          const t = e.target.closest && e.target.closest(".tile");
          if (!t || VS.app.current() !== "match" || !s) return;
          const col = t.closest(".match-col");
          const cols = VS.$$(".match-col", root);
          const other = cols[0] === col ? cols[1] : cols[0];
          const enabled = (c) => VS.$$(".tile:not(:disabled)", c);
          const row = [...col.children].indexOf(t);
          let target = null;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            const list = enabled(col);
            const i = list.indexOf(t);
            target = list[i + (e.key === "ArrowDown" ? 1 : -1)] || (e.key === "ArrowDown" ? list[0] : list[list.length - 1]);
          } else if (e.key === "ArrowRight" && other === cols[1]) {
            target = other.children[row];
          } else if (e.key === "ArrowLeft" && other === cols[0]) {
            target = other.children[row];
          } else if (e.key === "Home") {
            target = enabled(col)[0];
          } else if (e.key === "End") {
            const list = enabled(col);
            target = list[list.length - 1];
          }
          if (target && !target.disabled) { e.preventDefault(); target.focus({ preventScroll: true }); }
        });
      }
      if (!s || !s.focusSide) return;
      const t = s.focusSide === "primary"
        ? VS.$(".summary-actions .btn-primary") || VS.$(".summary-actions .btn")
        : VS.$(`.tile:not(:disabled)[data-side="${s.focusSide}"]`) || VS.$(".tile:not(:disabled)");
      if (t) t.focus({ preventScroll: true });
      s.focusSide = null;
    },

    render() {
      if (!s.scope || !s.boards.length) return VS.ui.emptyActivity("#/", "Match needs at least two words with an English definition.");
      if (s.board >= s.boards.length) return html`<div class="activity">${finish()}</div>`;
      const total = s.en.length;
      const boardFresh = !!s.boardFresh;
      const markup = html`
        <div class="activity activity-wide pd-desk">
          ${VS.ui.activityHead({ back: s.scope.back, title: "Match", sub: s.scope.title, index: s.board, total: s.boards.length })}
          <div class="activity-stage">
            <div class="pd-layout"><div class="pd-main">
            <section class="match-board study-surface${boardFresh ? " board-fresh" : ""}" aria-label="Matching board" data-no-lookup>
              <p class="sr-only" aria-live="polite" aria-atomic="true" id="matchLive"></p>
              <div class="match-bar">
                <p class="match-status">${statusLine()}</p>
                <div class="match-score">
                  <span class="match-count">${s.matched.size} / ${total} pairs</span>
                  ${s.misses ? html`<span class="match-misses">${VS.plural(s.misses, "miss", "misses")}</span>` : ""}
                </div>
              </div>
              <div class="match-cols-head" aria-hidden="true">
                <span>English</span>
                <span>Meaning</span>
              </div>
              <div class="match-grid" style="--match-rows:${total}">
                <div class="match-col" role="group" aria-label="English words">${s.en.map((w) => tile(w, "en"))}</div>
                <div class="match-col" role="group" aria-label="Definitions">${s.meaning.map((w) => tile(w, "meaning"))}</div>
              </div>
            </section>
            </div><aside class="pd-side"><div class="pd-side-inner"><div class="pd-side-sec"><p class="pd-side-title">Pairs</p><p class="pd-side-big"><b>${s.matched.size}</b> <span>of ${s.en.length}</span></p></div><div class="pd-side-sec"><p class="pd-side-title">This round</p><div class="pd-rows"><div class="pd-row"><span>Wrong taps</span><b>${s.misses}</b></div><div class="pd-row"><span>To review</span><b>${s.missed.size}</b></div></div></div><p class="pd-note"><b>Mixed up two?</b>When a pair is wrong, the line above the board shows how the two words differ, so the next try is easier.</p></div></aside></div>
          </div>
        </div>`;
      s.boardFresh = false;   // consumed once, after building the markup
      return markup;
    },

    actions: {
      pick(el) {
        const side = el.dataset.side;
        if (!s || s.boardDone) return;
        if (!s.start) s.start = Date.now();
        clearTimeout(s.settleTimer);
        s.lastMatch = null;
        s.lastCorrect = null;
        if (s.wrongPair) s.wrongPair = null;
        s.pick[side] = s.pick[side] === el.dataset.id ? null : el.dataset.id;
        if (side === "en" && s.pick.en) VS.speech.auto(VS.byId[s.pick.en].word);

        let say = "";
        if (s.pick.en && s.pick.meaning) {
          const word = VS.byId[s.pick.en];
          if (s.pick.en === s.pick.meaning) {
            s.matched.add(s.pick.en);
            VS.sfx.play("pop");
            s.lastMatch = s.pick.en;
            s.lastCorrect = { en: s.pick.en, meaning: s.pick.meaning };
            s.focusSide = side;
            if (!s.missed.has(word.id)) VS.store.grade(word.id, "good");
            say = "Correct — " + VS.cap(word.word) + " means: " + shortDef(word.definition) + ". " + s.matched.size + " of " + s.en.length + " pairs.";
            if (s.matched.size === s.en.length) {
              /* Let the finished board be seen before it turns. */
              s.boardDone = true;
              s.focusSide = null;
              say = "Board complete — all " + s.en.length + " pairs matched.";
              s.boardTimer = setTimeout(() => {
                if (VS.app.current() !== "match") return;
                advanceBoard();
              }, 950);
            } else {
              /* The bright "just matched" settles to the quiet done state. */
              s.settleTimer = setTimeout(() => {
                if (VS.app.current() !== "match") return;
                s.lastMatch = null;
                VS.app.render();
              }, 800);
            }
          } else {
            s.misses++;
            VS.sfx.play("wrong");
            if (!s.missed.has(word.id)) { s.missed.add(word.id); VS.store.grade(word.id, "again"); }
            s.wrongPair = { en: s.pick.en, meaning: s.pick.meaning };
            s.focusSide = null;
            const chosen = VS.byId[s.pick.meaning];
            // SR wrong-pair line: short definitions for both words (see shortDef).
            say = "Not quite. " + VS.cap(word.word) + " means: " + shortDef(word.definition) + ". You chose " + (chosen ? VS.cap(chosen.word) : "") + ", which means: " + shortDef(chosen && chosen.definition) + ".";
          }
          s.pick = { en: null, meaning: null };
        }
        saveMatch(true);   // every tap, before the render: a kill cannot undo a grade, a pick or the board turn
        VS.app.render();
        if (say) announce(say);
      },
      restart() { VS.views.match.start(VS.app.params(), { fresh: true }); VS.app.render(); },
    },
  };
})();
