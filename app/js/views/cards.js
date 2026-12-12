/* views/cards.js — Study: first contact with each word.
   Front: the English word (highlighted), IPA and sound — or, after Meet,
   the English definition. Back:  the definition and the example — or the
   English word itself, after Meet.
   The learner decides "Still learning" or "I know it"; both feed the
   recall schedule through VS.store.grade(). Cards marked "still
   learning" come back once more at the end of the round.

   Session persistence (core/sessions.js): the round — Meet/Check
   position and who was graded how — is snapshotted by route signature
   in the kv store and rebuilt here from ids, always unflipped, so a
   refresh or a trip away and back lands on the same card. Restart
   deletes the snapshot and deals a fresh round.

   New words are taught before they are tested. "Learn new words" runs in
   two steps: Meet — each word open on one card (word, meaning, example,
   sound), one "Next", nothing graded: you can't remember what you have
   never seen. Then Check — the same words as flip cards, and
   that answer feeds the schedule. "I already know this word" during Meet
   skips its check. The counter counts words, not cards: a word shown
   again says "Once more" instead of growing the total (6 → 9). */
(function () {
  "use strict";
  const { html, icon } = VS;
  
  let s = null;   // session: { scope, queue, index, flipped, known, learning, again }

  /* Session snapshots are ids and scalars only (core/sessions.js owns
     the store); start() rebuilds word objects from VS.byId. Deep
     validation runs before a single restored card renders: any missing
     met/queue id invalidates the whole record, while the grade sets
     only ever feed counters, so stale ids there are pruned. */
  const plainObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const clampInt = (v, lo, hi, fallback) => {
    const n = typeof v === "number" && isFinite(v) ? Math.floor(v) : fallback;
    return Math.min(hi, Math.max(lo, n));
  };
  const stringIds = (v) => (Array.isArray(v) && v.every((x) => typeof x === "string")) ? v.slice() : null;
  const wordExists = (id) => !!(VS.byId && Object.prototype.hasOwnProperty.call(VS.byId, id) && VS.byId[id]);
  function prunedIdSet(v, allowed) {
    const out = new Set();
    if (Array.isArray(v)) v.forEach((id) => { if (typeof id === "string" && allowed.has(id)) out.add(id); });
    return out;
  }
  function cardsRecord(indexOverride) {
    return {
      kind: "cards",
      phase: s.phase === "meet" ? "meet" : "check",
      metIds: s.met.map((w) => w.id),
      metIndex: s.metIndex,
      queueIds: s.queue.map((w) => w.id),
      index: typeof indexOverride === "number" ? indexOverride : s.index,
      base: s.base,
      knownIds: [...s.known],
      learningIds: [...s.learning],
      againIds: [...s.again],
    };
  }
  function saveCards(now, indexOverride) {
    if (VS.sessions && s && s._gen !== VS.sessions.generation()) return;   // pre-purge session: never resurrect its snapshot (T11)
    if (!VS.sessions || !s || !s._sig) return;
    if (s.phase === "check" && !s.met.length && !s.queue.length) return;   // no round to keep
    VS.sessions.setActivity(s._sig, cardsRecord(indexOverride), now ? { now: true } : undefined);
  }
  /* A grade advances on a timer (the card flies out first): settling
     one applies that advance now, so leaving or resuming the live
     session never loses it — the snapshot's preview already saved it. */
  function settlePending() {
    if (!s || !s._t) return;
    clearTimeout(s._t);
    s._t = null;
    s.index++;
    s.flipped = false;
    s.busy = false;
  }
  /* Is the live session worth resuming as-is? Mid-round, or finished
     (restoring to the summary is decision 8). An empty deal is not a
     round: fall through and deal again from the live scope. */
  function cardsLive() {
    if (!s) return false;
    // Deleting a word does not reload, so a live session can hold a
    // deleted word object: never resume one (fall through to the kv
    // snapshot, which whole-invalidates on a missing id, then fresh).
    if ((s.met || []).some((w) => !w || !wordExists(w.id))) return false;
    if ((s.queue || []).some((w) => !w || !wordExists(w.id))) return false;
    if (s.phase === "meet") return !!(s.met && s.met.length && s.metIndex < s.met.length);
    if (s.queue && s.queue.length) return true;
    return !!(s.met && s.met.length);   // every Meet word already known: the summary
  }
  function restoreCards(rec, scope, sig) {
    if (!plainObj(rec) || rec.kind !== "cards") return null;
    if (rec.phase !== "meet" && rec.phase !== "check") return null;
    const metIds = stringIds(rec.metIds);
    const queueIds = stringIds(rec.queueIds);
    if (!metIds || !queueIds) return null;
    if (metIds.concat(queueIds).some((id) => !wordExists(id))) return null;
    const metIndex = clampInt(rec.metIndex, 0, metIds.length, 0);
    const index = clampInt(rec.index, 0, queueIds.length, 0);
    const base = (typeof rec.base === "number" && isFinite(rec.base) && rec.base >= 0 && rec.base <= 100000)
      ? Math.floor(rec.base) : queueIds.length;
    if (rec.phase === "meet") {
      if (!metIds.length || metIndex >= metIds.length || queueIds.length) return null;
    } else if (!metIds.length && !queueIds.length) return null;
    const allowed = new Set(metIds.concat(queueIds));   // grade sets never outlive the round's own words
    return {
      scope,
      queue: queueIds.map((id) => VS.byId[id]),
      index,
      flipped: false,   // NEVER restore a flipped card
      base,
      phase: rec.phase,
      met: metIds.map((id) => VS.byId[id]),
      metIndex,
      known: prunedIdSet(rec.knownIds, allowed),
      learning: prunedIdSet(rec.learningIds, allowed),
      again: prunedIdSet(rec.againIds, allowed),
      undo: null, busy: false, suppressFlip: false, _t: null, _sig: sig, _at: rec.at, _gen: VS.sessions ? VS.sessions.generation() : 0,
    };
  }

  /* Every face on the study card shares three bands: a quiet index line (which
     side, then the facts in one typographic run), the reading body, and one
     line at the foot that says what to do next. The bands are what make the
     card a page instead of floating pieces. */
  function meta(w, side, sub) {
    return html`<div class="flash-top">
      <span class="flash-side">${side}${sub ? html` · <span>${sub}</span>` : ""}</span>
      <div class="row flash-badges">${VS.ui.levelBadge(w)}${w.type ? html`<span class="badge">${w.type}</span>` : ""}${VS.ui.freq(w)}</div>
    </div>`;
  }

  /** The speaker and the IPA as one pill, so pronunciation reads as a unit. */
  function sound(w) {
    return html`<div class="flash-sound ${w.ipa ? "" : "is-bare"}">${VS.ui.speakButton(w.word)}${w.ipa ? VS.ui.ipa(w) : ""}</div>`;
  }

  /** Everything under the headword, in ONE column of one width with one left
      edge. Reading first — where you met it, or the example with its own
      label — then a separate "Related words" group where "Goes with" and
      "Similar" keep their own rows. The hairline keeps the two kinds apart. */
  function extra(w, move) {
    const reading = [
      VS.ui.context(w, move ? "flash-met pd-move-in-card" : "flash-met"),
      w.example && !w.context ? html`<figure class="flash-example">
        <figcaption>Example</figcaption>
        <div class="flash-example-line">
          <p>“${VS.ui.exampleTap(w)}”</p>${VS.ui.speakButton(w.example, "Hear the example")}
        </div>
      </figure>` : "",
    ].filter((x) => String(x).trim());
    const related = [
      VS.ui.goes(w, move ? "flash-related pd-move-in-card" : "flash-related"),
      VS.ui.similar(w, "flash-related"),
    ].filter((x) => String(x).trim());
    if (!reading.length && !related.length) return "";
    return html`<div class="flash-extra">
      ${reading.length ? html`<div class="flash-reading">${reading}</div>` : ""}
      ${related.length ? html`<section class="flash-related-group" aria-label="Related words">
        <p class="flash-group-label">Related words</p>${related}</section>` : ""}
    </div>`;
  }

  function foot(ico, text) {
    return html`<div class="flash-foot"><p class="flash-tip">${icon(ico, "icon-sm")}<span>${text}</span></p></div>`;
  }

  /** Definition-first front, after Meet: recall the English word from its meaning. */
  function definitionFront(w) {
    return html`
      <div class="flash-face flash-front" aria-hidden="${s.flipped}" data-no-lookup>
        ${meta(w, "Front", "Meaning")}
        <div class="flash-main">
          ${w.definition ? html`<p class="flash-def flash-def-front">${VS.ui.defTap(w, { tab: false })}</p>`
            : w.sense ? html`<p class="flash-def flash-def-front">${w.sense}</p>` : ""}
        </div>
        ${foot("flip", "Say it in English, then tap to check")}
      </div>
      <div class="flash-face flash-back" aria-hidden="${!s.flipped}">
        ${meta(w, "Back", "English")}
        <div class="flash-main">
          <div class="flash-answer">
            <p class="flash-word" lang="en"><span class="mark">${VS.cap(w.word)}</span></p>
            ${w.sense ? html`<p class="flash-sense">${w.sense}</p>` : ""}
            ${sound(w)}
          </div>
          ${extra(w)}
        </div>
        ${foot("text", "Say it once in a sentence")}
      </div>`;
  }

  /** Meet: the whole word on one open card — nothing hidden, nothing asked. */
  function teachCard(w) {
    return html`
      <div class="flash flash-teach">
        <div class="flash-face flash-open">
          ${meta(w, "Meet", "First meeting")}
          <div class="flash-main">
            <div class="flash-headrow">
              <div class="flash-answer">
                <p class="flash-word" lang="en"><span class="mark">${VS.cap(w.word)}</span></p>
                ${w.sense ? html`<p class="flash-sense">${w.sense}</p>` : ""}
                ${sound(w)}
              </div>
            </div>
            ${w.definition ? html`<p class="flash-def">${VS.ui.defTap(w, { tab: false })}</p>` : ""}
            ${extra(w, true)}
          </div>
          ${w.example
            ? foot("translate", "Tap a dotted word to translate or keep it")
            : foot("volume", "Read it, listen, say it once")}
        </div>
      </div>`;
  }

  function card(w) {
    // After Meet, the check starts from the English definition: recall the word, don't recognise it.
    if (s.met.length) {
      return html`<div class="flash ${s.flipped ? "is-flipped" : ""}" data-action="flip" role="button" tabindex="0"
        aria-label="${s.flipped ? "Card back" : "Card front. Press space to see the word"}">${definitionFront(w)}</div>`;
    }
    return html`
      <div class="flash ${s.flipped ? "is-flipped" : ""}" data-action="flip" role="button" tabindex="0"
           aria-label="${s.flipped ? "Card back" : "Card front. Press space to see the meaning"}">
        <div class="flash-face flash-front" aria-hidden="${s.flipped}" data-no-lookup>
          ${meta(w, "Front", "English")}
          <div class="flash-main">
            <p class="flash-word" lang="en"><span class="mark">${VS.cap(w.word)}</span></p>
            ${w.sense ? html`<p class="flash-sense">${w.sense}</p>` : ""}
            ${sound(w)}
          </div>
          ${foot("flip", "Tap to see the meaning")}
        </div>
        <div class="flash-face flash-back" aria-hidden="${!s.flipped}">
          ${meta(w, "Back", "Meaning")}
          <div class="flash-main">
            <div class="flash-meaning">
              ${w.definition ? html`<p class="flash-def">${VS.ui.defTap(w, { tab: false })}</p>` : ""}
            </div>
            ${extra(w)}
          </div>
          ${foot("text", "Say it once in a sentence")}
        </div>
      </div>`;
  }

  /* Swipe on touch screens: right = "I know it", left = "Still learning".
     A short drag that is not far enough springs back; a tap still flips. */
  function swipe(card) {
    let x0 = null, dx = 0, samples = [], pid = null;
    // Recent drag samples (last ~120ms) for a flick velocity; keep at least the first.
    const recent = (now) => {
      const win = samples.filter((sm) => now - sm.t <= 120);
      return win.length ? win : samples.slice(0, 1);
    };
    card.addEventListener("pointerdown", (e) => {
      if (pid !== null || e.pointerType === "mouse" || e.target.closest("[data-action='speak']")) return;
      pid = e.pointerId; x0 = e.clientX; dx = 0; samples = [];
    });
    card.addEventListener("pointermove", (e) => {
      if (x0 === null || e.pointerId !== pid) return;
      dx = e.clientX - x0;
      const now = performance.now();
      samples.push({ t: now, dx });
      samples = recent(now);
      if (Math.abs(dx) < 8) return;
      card.classList.add("is-dragging");
      const sign = dx < 0 ? -1 : 1;
      const adx = Math.abs(dx);
      const eff = sign * Math.min(adx, 180) + sign * Math.max(0, adx - 180) * 0.35;
      card.style.transform = `translateX(${eff}px) rotate(${eff / 30}deg)`;
      card.dataset.lean = dx > 60 ? "good" : dx < -60 ? "again" : "";
    });
    const end = (e, cancelled) => {
      if (x0 === null || (e && e.pointerId !== pid)) return;
      x0 = null; pid = null;
      card.classList.remove("is-dragging");
      card.dataset.lean = "";
      const win = recent(performance.now());
      let v = 0;
      if (win.length > 1) {
        const first = win[0], last = win[win.length - 1], dt = last.t - first.t;
        if (dt > 0) v = (last.dx - first.dx) / dt;
      }
      /* A flick grades by its direction of travel, a drag by where it ended.
         A cancelled pointer (system takeover) never grades: it springs back. */
      const flick = Math.abs(v) > 0.5 && Math.abs(dx) > 24;
      if (!cancelled && (Math.abs(dx) > 90 || flick)) {
        s.suppressFlip = true;
        VS.views.cards.actions.grade({ dataset: { grade: (flick ? v : dx) > 0 ? "good" : "again" } });
      } else {
        card.style.transform = "";
      }
      samples = [];
    };
    card.addEventListener("pointerup", (e) => end(e, false));
    card.addEventListener("pointercancel", (e) => end(e, true));
  }

  function finish() {
    const next = VS.finishStep(s.scope, "cards");
    const total = s.known.size + s.learning.size;
    const learning = [...s.learning].map((id) => VS.byId[id]).filter(Boolean);
    if (VS.celebrate && VS.celebrate.noteLearnDone) VS.celebrate.noteLearnDone();
    return VS.ui.summary({
      title: "Round complete",
      message: learning.length
        ? "Good work. The words you're still learning will come back tomorrow for recall."
        : "You knew every word in this round.",
      stats: [
        { value: total, label: total === 1 ? "word" : "words" },
        { value: s.known.size, label: "I know it", tone: "good" },
        { value: s.learning.size, label: "still learning", tone: "mark" },
      ],
      words: learning,
      actions: [
        next ? Object.assign({ primary: true }, next) : { href: s.scope.back, label: "Done", primary: true },
        // After learning new words, offer another round only while today's allowance has words left.
        s.scope.kind === "new"
          ? (VS.newLeftToday() > 0 && VS.store.newWords().length ? { action: "restart", label: "Learn more words" } : null)
          : { action: "restart", label: "Another round" },
      ],
    });
  }

  VS.views.cards = {
    title: () => "Learn",

    start(p, opts) {
      const scope = VS.scope(p);
      const sig = VS.sessions ? VS.sessions.sigActivity("cards", p) : null;
      const fresh = !!(opts && opts.fresh);
      const ttlKind = scope && (scope.kind === "new" || scope.kind === "today") ? "daily" : "week";
      // (1) The live session, same route signature: resume as-is (undo
      // and all), transients sanitized. A finished round resumes to
      // its summary; restart is the way out. The deal's own stamp
      // (_at, never persisted) must still be fresh — a daily round
      // from yesterday does not resume across midnight.
      if (!fresh && sig && s && s._sig === sig && s._gen === (VS.sessions ? VS.sessions.generation() : 0) && cardsLive() && VS.sessions.freshEnough({ at: s._at }, ttlKind)) {
        settlePending();
        s.busy = false;
        s.suppressFlip = false;
        return;
      }
      if (s && s._t) { clearTimeout(s._t); s._t = null; }   // a replaced session's timer must not mutate the new one
      // (2) The kv snapshot, deep-validated and fresh enough.
      if (sig && VS.sessions) {
        if (fresh) VS.sessions.delActivity(sig);
        else if (scope) {
          const rec = VS.sessions.getActivity(sig);
          if (rec) {
            const restored = VS.sessions.freshEnough(rec, ttlKind) ? restoreCards(rec, scope, sig) : null;
            if (restored) { s = restored; return; }
            VS.sessions.delActivity(sig);   // stale or invalid: discard, deal fresh below
          }
        }
      }
      // (3) A fresh deal, exactly as before sessions existed.
      // "Learn new words" meets every word in today's batch; other lists
      // take a round (Settings → Round size), weakest words first.
      const queue = !scope ? [] : scope.kind === "new" ? scope.words.slice() : VS.sessionWords(scope.words, VS.roundSize());
      const meet = !!scope && scope.kind === "new" && queue.length > 0;
      s = { scope, queue: meet ? [] : queue, index: 0, flipped: false, base: queue.length,
            phase: meet ? "meet" : "check", met: meet ? queue : [], metIndex: 0,
            known: new Set(), learning: new Set(), again: new Set(), _sig: sig, _at: Date.now(), _gen: VS.sessions ? VS.sessions.generation() : 0 };
      saveCards(false);   // debounced: the first grade snapshots immediately anyway
    },

    render(p) {
      if (s.phase === "meet") {
        const w = s.met[s.metIndex];
        const e = VS.store.word(w.id) || {};
        const facts = [e.due ? `Comes back ${VS.ui.whenText(e.due)}` : "",
                       (e.right || e.wrong) ? `${e.right} right · ${e.wrong} wrong` : ""].filter(Boolean).join(" · ");
        return html`
          <div class="activity pd-desk">
            ${VS.ui.activityHead({ back: s.scope.back, title: "Meet the words", sub: "Step 1 of 2 · read, listen, say it", index: s.metIndex, total: s.met.length })}
            <div class="activity-stage stage-center"><div class="pd-layout"><div class="pd-main">${teachCard(w)}</div><aside class="pd-side"><div class="pd-side-inner">${w.context ? html`<div class="pd-side-sec">${VS.ui.context(w, "pd-rail-met")}</div>` : ""}${w.goes && w.goes.length ? html`<div class="pd-side-sec"><p class="pd-side-title">Goes with</p><p class="pd-rail-goes">${w.goes.join(" · ")}</p></div>` : ""}<div class="pd-side-sec"><p class="pd-side-title">Where this word stands</p>${VS.ui.ruler(e.box || 0)}${facts ? html`<p class="pd-side-facts">${facts}</p>` : ""}</div></div></aside></div></div>
            <div class="action-bar meet-bar">
              <button class="btn btn-lg btn-quiet" type="button" data-action="meet-knew">I already know it</button>
              <button class="btn btn-lg btn-primary" type="button" data-action="meet-next" id="meetNext">
                ${s.metIndex + 1 < s.met.length ? "Next word" : "Now check yourself"} ${icon("arrow-right", "icon-sm")} <kbd>Enter</kbd></button>
            </div>
          </div>`;
      }
      // After Meet, every word may have been "already known": straight to the results.
      if (s.met.length && !s.queue.length) return html`<div class="activity">${finish()}</div>`;
      if (!s.scope || !s.queue.length) {
        if (s.scope && s.scope.kind === "new") {
          return VS.store.newWords().length
            ? VS.ui.emptyActivity("#/", "You've finished today's new words. The rest are waiting for tomorrow.", "Back to today")
            : VS.ui.emptyActivity("#/add", "You've started every word in your library. Add more words to keep learning.", "Add words");
        }
        return VS.ui.emptyActivity("#/", "There are no words in this list.");
      }
      if (s.index >= s.queue.length) return html`<div class="activity">${finish()}</div>`;
      const w = s.queue[s.index];
      const e = VS.store.word(w.id) || {};
      const facts = [e.due ? `Comes back ${VS.ui.whenText(e.due)}` : "",
                     (e.right || e.wrong) ? `${e.right} right · ${e.wrong} wrong` : ""].filter(Boolean).join(" · ");
      return html`
        <div class="activity pd-desk">
          ${VS.ui.activityHead({ back: s.scope.back, title: s.met.length ? "Check yourself" : "Learn",
            sub: s.met.length ? "Step 2 of 2 · do you remember it?" : s.scope.title,
            index: s.index, total: s.base, again: Math.max(0, s.queue.length - Math.max(s.index, s.base)), undo: !!s.undo })}
          <div class="activity-stage stage-center">
            <div class="pd-layout"><div class="pd-main">${card(w)}</div><aside class="pd-side"><div class="pd-side-inner"><div class="pd-side-sec"><p class="pd-side-title">Where this word stands</p>${VS.ui.ruler(e.box || 0)}${facts ? html`<p class="pd-side-facts">${facts}</p>` : ""}</div><div class="pd-side-sec"><p class="pd-side-title">This round</p><div class="pd-rows"><div class="pd-row"><span>I know it</span><b>${s.known.size}</b></div><div class="pd-row"><span>Still learning</span><b>${s.learning.size}</b></div></div></div></div></aside></div>
          </div>
          <!-- One clear step at a time: "Show" until the card is turned, then the two answers
               (faded, disabled answers read as broken). -->
          <div class="action-bar card-bar ${s.flipped ? "is-flipped" : ""}">
            <button class="btn btn-lg btn-primary card-show" type="button" data-action="flip">
              ${icon("flip", "icon-sm")} ${s.met.length ? "Show the English" : "Show the meaning"} <kbd>Space</kbd></button>
            <button class="btn btn-lg btn-bad card-grade" type="button" data-action="grade" data-grade="again">
              ${icon("arrow-left", "icon-sm")} Still learning <kbd>1</kbd></button>
            <button class="btn btn-lg btn-good card-grade" type="button" data-action="grade" data-grade="good">
              I know it ${icon("arrow-right", "icon-sm")} <kbd>2</kbd></button>
          </div>
        </div>`;
    },

    mount() {
      if (s && s.phase === "meet") {
        const w = s.met[s.metIndex];
        if (w) VS.speech.auto(w.word);
        const card = VS.$(".flash");
        if (card) card.classList.add("enter");
        return;
      }
      const w = s && s.queue[s.index];
      if (!w || s.index >= s.queue.length) return;
      if (!s.flipped && !s.met.length) VS.speech.auto(w.word);
      const card = VS.$(".flash");
      card.classList.add("enter");
      swipe(card);
    },

    leave() {
      if (!s) return;
      settlePending();
      s.busy = false;
      s.suppressFlip = false;
      saveCards(true);
    },

    actions: {
      /* Meet: one word after another; then the check, without the words already known. */
      "meet-next"() {
        if (s.phase !== "meet") return;
        s.metIndex++;
        if (s.metIndex >= s.met.length) {
          s.phase = "check";
          // No definition and no sense: nothing English to put on the front — the word was met, but it is not checked.
          s.queue = s.met.filter((w) => !s.known.has(w.id) && (w.definition || w.sense));
          s.base = s.queue.length;
          s.index = 0;
        }
        VS.sfx.play("flip");
        saveCards(true);   // the advance — and, on the last Meet card, the check queue it deals
        VS.app.render();
        window.scrollTo({ top: 0 });
      },
      "meet-knew"() {
        if (s.phase !== "meet") return;
        const w = s.met[s.metIndex];
        VS.store.grade(w.id, "good", { meet: true });
        s.known.add(w.id);
        this["meet-next"]();   // its save snapshots grade + advance atomically
      },
      flip(el, e) {
        if (e && e.target.closest("[data-action='speak']")) return;
        if (s.suppressFlip) { s.suppressFlip = false; return; }   // the swipe already answered
        s.flipped = !s.flipped;
        VS.sfx.play("flip");
        if (s.flipped && s.met.length) VS.speech.auto(s.queue[s.index].word);
        VS.$(".flash").classList.toggle("is-flipped", s.flipped);
        // The answer comes after the check: "Show" gives way to the two answers once the card is turned.
        const bar = VS.$(".card-bar");
        if (bar) bar.classList.toggle("is-flipped", s.flipped);
        VS.$$(".flash-face").forEach((f) => f.setAttribute("aria-hidden", f.classList.contains("flash-back") ? !s.flipped : s.flipped));
      },
      grade(el) {
        if (s.busy) return;
        // A grade before the card is turned (a swipe, a key) turns it first: you check, then answer.
        if (!s.flipped) {
          const swiped = s.suppressFlip;          // a swipe: flip now, and swallow the click that follows it
          s.suppressFlip = false;
          this.flip();
          s.suppressFlip = swiped;
          const card = VS.$(".flash");
          if (card) card.style.transform = "";
          return;
        }
        const w = s.queue[s.index];
        const grade = el.dataset.grade;
        // Remember the round as it was, so Undo can put this card back.
        s.undo = { index: s.index, queue: s.queue.slice(), known: new Set(s.known), learning: new Set(s.learning),
                   again: new Set(s.again), token: null };
        // Grade the schedule once per round; a card shown again only moves the round on.
        // A new word met for the first time is not a test: "Still learning" is no mistake.
        if (!s.again.has(w.id)) s.undo.token = VS.store.grade(w.id, grade, { meet: true });
        if (grade === "again") {
          s.learning.add(w.id); s.known.delete(w.id);
          if (!s.again.has(w.id)) { s.again.add(w.id); s.queue.push(w); }
        } else if (!s.learning.has(w.id)) {
          s.known.add(w.id);
        }
        VS.sfx.play(grade === "again" ? "flip" : "pop");
        // Let the card fly out toward the answer, then show the next one.
        s.busy = true;
        const card = VS.$(".flash");
        if (card) { card.removeAttribute("style"); card.classList.remove("enter"); card.classList.add(grade === "again" ? "leave-again" : "leave-good"); }
        // Snapshot the destination before the flight timer fires: a kill
        // in between must land on the next card, never re-grade this one.
        // The timer's own save settles the preview once it advance lands.
        saveCards(true, s.index + 1);
        s._t = setTimeout(() => {
          s._t = null;
          s.index++; s.flipped = false; s.busy = false;
          VS.app.render();
          saveCards(true);
        }, !card || matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 220);
      },
      restart() { VS.views.cards.start(VS.app.params(), { fresh: true }); VS.app.render(); },
      undo() {
        const u = s.undo;
        if (!u || s.busy) return;
        if (u.token) VS.store.undo(u.token);
        Object.assign(s, { index: u.index, queue: u.queue, known: u.known, learning: u.learning, again: u.again,
                           flipped: true, undo: null });
        saveCards(true);
        VS.toast("Answer taken back.");
        VS.app.render();
      },
    },

    keys(e) {
      if (s && s.phase === "meet") {
        if (e.key === "Enter" || e.key === "ArrowRight") { e.preventDefault(); this.actions["meet-next"](); }
        return;
      }
      if (!s || s.index >= s.queue.length) return;
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); this.actions.flip(); }
      else if (e.key === "1" || e.key === "ArrowLeft") this.actions.grade({ dataset: { grade: "again" } });
      else if (e.key === "2" || e.key === "ArrowRight") this.actions.grade({ dataset: { grade: "good" } });
      else if (e.key === "u" || e.key === "U") this.actions.undo();
    },
  };
})();
