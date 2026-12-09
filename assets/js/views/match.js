/* views/match.js — pair English words with their Arabic meanings.
   Two columns (English left, Arabic right) read more clearly than a
   shuffled grid. The clock starts on your first tap; every wrong pair
   counts as a miss for that word's recall schedule. No running clock is
   shown: time pressure fights a calm study tool, and the time appears
   in the results instead.

   A miss is a mini-lesson, not a shake-and-vanish (the Quiz rule): the
   two tiles stay marked, and the status line says the right meaning and
   what was chosen, until the next tap. A match gets its moment — the
   pair settles, then the board turns — so the last pair of a board is
   confirmed before it leaves, and keyboard focus lands on the next
   tile instead of falling back to the page. */
(function () {
  "use strict";
  const { html, icon } = VS;
  const PAIRS = 6;
  const BOARDS = 3;

  let s = null;  // { scope, boards, board, en, ar, pick: {en, ar}, matched:Set, misses, missed:Set,
                 //   wrongPair: {en, ar}|null, lastCorrect: {en, ar}|null, lastMatch, boardDone,
                 //   start, elapsed, timers…, focusSide }

  function deal() {
    const words = s.boards[s.board];
    s.en = VS.shuffle(words);
    s.ar = VS.shuffle(words);
    s.pick = { en: null, ar: null };
    s.matched = new Set();
    s.wrongPair = null;
    s.lastCorrect = null;
    s.lastMatch = null;
    s.boardDone = false;
  }

  function tileLabel(w, side, state) {
    const sense = VS.ui.senseOf(w);
    const name = side === "ar"
      ? w.arabic + ", Arabic meaning"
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
        ${side === "ar" ? html`<span class="tile-text"><span class="tile-artext" lang="ar" dir="rtl">${w.arabic}</span></span>`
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
      const en = VS.byId[s.wrongPair.en], ar = VS.byId[s.wrongPair.ar];
      if (en && ar) return html`<span class="match-status-icon is-bad">${icon("x", "icon-sm")}</span>
        <span><b class="match-status-bad">Not a pair.</b> <span lang="en">${VS.cap(en.word)}</span> means <bdi lang="ar" dir="rtl">${en.arabic}</bdi> — you chose <bdi lang="ar" dir="rtl">${ar.arabic}</bdi>.</span>`;
    }
    if (s.lastCorrect) {
      const en = VS.byId[s.lastCorrect.en];
      if (en) return html`<span class="match-status-icon is-good">${icon("check", "icon-sm")}</span>
        <span><b>Correct.</b> <span lang="en">${VS.cap(en.word)}</span> means <bdi lang="ar" dir="rtl">${en.arabic}</bdi>.</span>`;
    }
    if (s.pick.en) {
      const en = VS.byId[s.pick.en];
      if (en) return html`<span><b><span lang="en">${VS.cap(en.word)}</span></b> — now tap its meaning.</span>`;
    }
    if (s.pick.ar) {
      const ar = VS.byId[s.pick.ar];
      if (ar) return html`<span><bdi lang="ar" dir="rtl">${ar.arabic}</bdi> — now tap its English word.</span>`;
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

    start(p) {
      const scope = VS.scope(p);
      if (s) { clearTimeout(s.settleTimer); clearTimeout(s.boardTimer); }
      // Pairs need both sides: a word still waiting for its Arabic sits this one out.
      const words = scope ? VS.sessionWords(scope.words.filter((w) => w.arabic), PAIRS * BOARDS) : [];
      const boards = [];
      for (let i = 0; i + 2 <= words.length && boards.length < BOARDS; i += PAIRS) boards.push(words.slice(i, i + PAIRS));
      s = { scope, boards, board: 0, misses: 0, missed: new Set(), start: 0, elapsed: 0,
            wrongPair: null, lastCorrect: null, lastMatch: null, boardDone: false,
            settleTimer: null, boardTimer: null, focusSide: null };
      if (boards.length) deal();
    },

    leave() { if (s) { clearTimeout(s.settleTimer); clearTimeout(s.boardTimer); } },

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
      if (!s.scope || !s.boards.length) return VS.ui.emptyActivity("#/", "Match needs at least two words with their Arabic meaning.");
      if (s.board >= s.boards.length) return html`<div class="activity">${finish()}</div>`;
      const total = s.en.length;
      const boardFresh = !!s.boardFresh;
      const markup = html`
        <div class="activity activity-wide">
          ${VS.ui.activityHead({ back: s.scope.back, title: "Match", sub: s.scope.title, index: s.board, total: s.boards.length })}
          <div class="activity-stage">
            <section class="match-board study-surface${boardFresh ? " board-fresh" : ""}" aria-label="Matching board">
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
                <span>Meaning · <span lang="ar">المعنى</span></span>
              </div>
              <div class="match-grid" style="--match-rows:${total}">
                <div class="match-col" role="group" aria-label="English words">${s.en.map((w) => tile(w, "en"))}</div>
                <div class="match-col" role="group" aria-label="Arabic meanings">${s.ar.map((w) => tile(w, "ar"))}</div>
              </div>
            </section>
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
        if (s.pick.en && s.pick.ar) {
          const word = VS.byId[s.pick.en];
          if (s.pick.en === s.pick.ar) {
            s.matched.add(s.pick.en);
            VS.sfx.play("pop");
            s.lastMatch = s.pick.en;
            s.lastCorrect = { en: s.pick.en, ar: s.pick.ar };
            s.focusSide = side;
            if (!s.missed.has(word.id)) VS.store.grade(word.id, "good");
            say = "Correct — " + VS.cap(word.word) + " matched. " + s.matched.size + " of " + s.en.length + " pairs.";
            if (s.matched.size === s.en.length) {
              /* Let the finished board be seen before it turns. */
              s.boardDone = true;
              s.focusSide = null;
              say = "Board complete — all " + s.en.length + " pairs matched.";
              s.boardTimer = setTimeout(() => {
                if (VS.app.current() !== "match") return;
                s.boardDone = false;
                s.board++;
                if (s.board >= s.boards.length) {
                  s.elapsed = Date.now() - s.start;
                  s.focusSide = "primary";
                  VS.app.render();
                } else {
                  deal();
                  s.boardFresh = true;   // a new board only; the first board enters with the route
                  s.focusSide = "en";
                  VS.app.render();
                  announce("Board " + (s.board + 1) + " of " + s.boards.length + ". Tap a word, then its meaning.");
                }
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
            s.wrongPair = { en: s.pick.en, ar: s.pick.ar };
            s.focusSide = null;
            const ar = VS.byId[s.pick.ar];
            say = "Not quite. " + VS.cap(word.word) + " means " + word.arabic + ". You chose " + (ar ? ar.arabic : "") + ".";
          }
          s.pick = { en: null, ar: null };
        }
        VS.app.render();
        if (say) announce(say);
      },
      restart() { VS.views.match.start(VS.app.params()); VS.app.render(); },
    },
  };
})();
