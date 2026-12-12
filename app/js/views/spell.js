/* views/spell.js — hear it, write it.
   Spelling from sound joins the word's sound to its letters. The English
   definition is shown so the learner knows *which* word they are writing.
   A wrong answer shows a letter-by-letter comparison.

   Session persistence (core/sessions.js): the queue, position, typed
   draft, checked/hint state and counters are snapshotted by route
   signature in the kv store and rebuilt here from VS.byId, so a
   refresh mid-word keeps what was typed and a checked word comes back
   checked without re-grading (the retype gate stays closed until the
   word is typed right again). The input syncs s.typed on every
   keystroke (a debounced save), as Recall and Write already do.
   Restart and Retry delete the snapshot and deal fresh. */
(function () {
  "use strict";
  const { html, icon } = VS;
  
  let s = null;   // { scope, words, index, typed, checked, hints, right, wrong: [], hinted: [] }

  /* Session snapshots are ids and scalars only (core/sessions.js owns
     the store); start() rebuilds word objects from VS.byId. Deep
     validation runs before a single restored card renders: any missing
     queue id invalidates the whole record; the wrong/hinted lists only
     feed the summary, so stale ids there are pruned to the queue. */
  const plainObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const clampInt = (v, lo, hi, fallback) => {
    const n = typeof v === "number" && isFinite(v) ? Math.floor(v) : fallback;
    return Math.min(hi, Math.max(lo, n));
  };
  const stringIds = (v) => (Array.isArray(v) && v.every((x) => typeof x === "string")) ? v.slice() : null;
  const wordExists = (id) => !!(VS.byId && Object.prototype.hasOwnProperty.call(VS.byId, id) && VS.byId[id]);
  /* The current card's typed text, as it should survive. Only calls
     made while this card's input is on screen may sync from the DOM
     (the leave path, sync=true, and only before the answer is checked
     — a checked word's typed answer is locked); a fresh deal or an
     advance must never harvest the previous card's input. */
  function spellRecord(sync) {
    let typed = s.typed || "";
    if (sync && !s.checked) {
      const input = VS.$("#spellInput");
      if (input && typeof input.value === "string") { s.typed = input.value; typed = input.value; }
    }
    return {
      kind: "spell",
      queueIds: s.words.map((w) => w.id),
      index: s.index,
      typed: String(typed).slice(0, 200),
      checked: s.checked === true,
      hints: s.hints,
      right: s.right,
      wrongIds: s.wrong.map((w) => w.id),
      hintedIds: s.hinted.map((w) => w.id),
      combo: s.combo,
      retype: String(s.retype || "").slice(0, 200),
      retyped: s.retyped === true,
    };
  }
  function saveSpell(now, sync) {
    if (VS.sessions && s && s._gen !== VS.sessions.generation()) return;   // pre-purge session: never resurrect its snapshot (T11)
    if (!VS.sessions || !s || !s._sig || !s.words || !s.words.length) return;   // an empty deal is not a session
    VS.sessions.setActivity(s._sig, spellRecord(sync), now ? { now: true } : undefined);
  }
  function restoredWords(v, allowed) {
    const out = [];
    const seen = new Set();
    if (Array.isArray(v)) v.forEach((id) => {
      if (typeof id === "string" && allowed.has(id) && !seen.has(id)) { seen.add(id); out.push(VS.byId[id]); }
    });
    return out;
  }
  /* Is the live session worth resuming as-is? Mid-round, or finished
     (restoring to the summary is decision 8); an empty deal is not a
     round. Deleting a word does not reload, so a live session can hold
     a deleted word object: never resume one. */
  function spellLive() {
    return !!s && !!s.words && !!s.words.length && s.words.every((w) => w && wordExists(w.id));
  }
  function restoreSpell(rec, scope, sig) {
    if (!plainObj(rec) || rec.kind !== "spell") return null;
    const queueIds = stringIds(rec.queueIds);
    if (!queueIds || !queueIds.length) return null;   // an empty deal is not a session
    if (queueIds.some((id) => !wordExists(id))) return null;
    const index = clampInt(rec.index, 0, queueIds.length, 0);
    const typed = typeof rec.typed === "string" ? rec.typed.slice(0, 200) : "";
    const checked = rec.checked === true;
    if (checked && !typed.trim()) return null;   // check() never grades an empty answer
    const allowed = new Set(queueIds);   // wrong/hinted ids never outlive the round's own words
    const retype = typeof rec.retype === "string" ? rec.retype.slice(0, 200) : "";
    const current = index < queueIds.length ? VS.byId[queueIds[index]] : null;
    return {
      scope,
      words: queueIds.map((id) => VS.byId[id]),
      index,
      typed,
      checked,
      hints: clampInt(rec.hints, 0, 1000, 0),
      right: clampInt(rec.right, 0, index + (checked ? 1 : 0), 0),
      wrong: restoredWords(rec.wrongIds, allowed),
      hinted: restoredWords(rec.hintedIds, allowed),
      combo: clampInt(rec.combo, 0, 100000, 0),
      retype,
      // Recomputed against the live spelling — the stored boolean is ignored (a spelling edited mid-round must re-close the gate).
      retyped: !!(checked && current && VS.normalise(retype) === VS.normalise(VS.spellingOf(current))),
      _sig: sig, _at: rec.at, _gen: VS.sessions ? VS.sessions.generation() : 0,
    };
  }

  function finish() {
    const next = VS.finishStep(s.scope, "spell");
    if (!s.wrong.length && !s.hinted.length) VS.celebrate?.notePerfect?.({ kind: "spell", count: s.words.length });
    return VS.ui.summary({
      title: s.wrong.length ? "Spelling done" : "Every word spelled right",
      message: s.wrong.length ? "Misspelled words come back tomorrow for recall." : "Your ear and your spelling agree.",
      stats: [
        { value: s.right + " / " + s.words.length, label: "spelled right", tone: "good" },
        { value: s.wrong.length, label: "to review", tone: s.wrong.length ? "bad" : "" },
      ],
      words: s.wrong,
      actions: [
        next ? Object.assign({ primary: true }, next) : { href: s.scope.back, label: "Done", primary: true },
        s.wrong.length ? { action: "retry", label: "Practise these" } : null,
        { action: "restart", label: "Spell again" },
      ],
    });
  }

  VS.views.spell = {
    title: () => "Spell",

    /** `only` (optional): spell exactly these words — used by "Practise mistakes".
        `opts.fresh` (Restart) and any `only` (Retry) always deal fresh:
        resume is only for a plain entry on the same route. */
    start(p, only, opts) {
      const scope = VS.scope(p);
      const sig = VS.sessions ? VS.sessions.sigActivity("spell", p) : null;
      const fresh = !!(opts && opts.fresh) || !!only;
      const ttlKind = scope && (scope.kind === "new" || scope.kind === "today") ? "daily" : "week";
      // (1) The live session, same route signature: resume as-is. A
      // finished round resumes to its summary; an empty deal is not a
      // session. The deal's own stamp (_at, never persisted) must still
      // be fresh enough for this scope.
      if (!fresh && sig && VS.sessions && s && s._sig === sig && s._gen === (VS.sessions ? VS.sessions.generation() : 0) && spellLive() &&
          VS.sessions.freshEnough({ at: s._at }, ttlKind)) return;
      // (2) The kv snapshot, deep-validated and fresh enough. A fresh
      // deal (Restart, or Retry's `only`) deletes it first, so a stale
      // snapshot can never resurrect the round just replaced.
      if (sig && VS.sessions) {
        if (fresh) VS.sessions.delActivity(sig);
        else if (scope) {
          const rec = VS.sessions.getActivity(sig);
          if (rec) {
            const restored = VS.sessions.freshEnough(rec, ttlKind) ? restoreSpell(rec, scope, sig) : null;
            if (restored) { s = restored; return; }
            VS.sessions.delActivity(sig);   // stale or invalid: discard, deal fresh below
          }
        }
      }
      // (3) A fresh deal, exactly as before sessions existed.
      s = { scope, words: only || (scope ? VS.sessionWords(scope.words, VS.roundSize()) : []), index: 0,
            typed: "", checked: false, hints: 0, right: 0, wrong: [], hinted: [], combo: 0,
            retype: "", retyped: false, _sig: sig, _at: Date.now(), _gen: VS.sessions ? VS.sessions.generation() : 0 };
      saveSpell(false, false);   // debounced; never sync the previous card's DOM
    },

    render() {
      if (!s.scope || !s.words.length) return VS.ui.emptyActivity("#/", "There are no words to spell.");
      if (s.index >= s.words.length) return html`<div class="activity">${finish()}</div>`;
      const w = s.words[s.index];
      const answer = VS.spellingOf(w);
      const ok = s.checked && VS.normalise(s.typed) === VS.normalise(answer);
      const e = VS.store.word(w.id) || {};
      const facts = [e.due ? `Comes back ${VS.ui.whenText(e.due)}` : "",
                     (e.right || e.wrong) ? `${e.right} right · ${e.wrong} wrong` : ""].filter(Boolean).join(" · ");
      return html`
        <div class="activity pd-desk">
          ${VS.ui.activityHead({ back: s.scope.back, title: "Spell", sub: s.scope.title, index: s.index, total: s.words.length, combo: s.combo })}
          <div class="activity-stage stage-center">
          <div class="pd-layout"><div class="pd-main">
          <section class="spell study-surface ${!s.checked && !s.hints && !s.typed ? "spell-fresh" : ""}" ${s.checked ? "" : "data-no-lookup"}>
            <div class="spell-listen">
              <button class="speak-btn speak-xl" type="button" data-action="speak" data-say="${answer}" aria-label="Play the word">${icon("volume", "icon-lg")}</button>
              <button class="btn btn-quiet" type="button" data-action="slow">${icon("clock", "icon-sm")} Slower</button>
            </div>
            ${(w.definition || w.sense) ? html`<p class="spell-def" lang="en">${w.definition || w.sense}</p>` : ""}
            <p class="hint spell-meta">${w.type} · ${answer.length} letters${answer.includes(" ") ? " · more than one word" : ""}</p>
            ${s.hints ? html`<p class="spell-hint">Starts with <b lang="en">${answer.slice(0, s.hints)}</b></p>` : ""}

            <form data-form="spell" autocomplete="off">
              <label class="field field-xl ${s.checked ? (ok ? "is-right" : "is-wrong") : ""}">
                <span class="sr-only">Type the word you hear</span>
                <input dir="auto" id="spellInput" type="text" value="${s.typed}" ${s.checked ? "readonly" : ""}
                       spellcheck="false" autocapitalize="off" autocorrect="off" placeholder="Type the word"/>
              </label>
            </form>

            ${s.checked
              ? html`<div class="feedback ${ok ? "is-right" : "is-wrong"}" role="status">
                  <p class="feedback-title">${ok ? "Correct" : "Not quite"}</p>
                  ${ok
                    ? html`<p class="spell-line"><span class="feedback-word"><span class="mark" lang="en">${VS.cap(answer)}</span></span> <span class="ipa">${VS.ipaText(w)}</span></p>`
                    : html`
                      <p class="spell-line"><span class="hint">You wrote</span><span class="spell-typed">${s.typed}</span></p>
                      <p class="spell-line"><span class="hint">Correct</span><span class="spell-diff" lang="en" aria-label="Correct spelling: ${answer}">${VS.ui.letters(s.typed, answer)}</span></p>
                      <p class="spell-legend hint"><span class="ch-bad">marked</span> = the letters to learn · <span class="ipa">${VS.ipaText(w)}</span></p>`}
                  ${VS.ui.soundTraps(w)}
                  ${w.example ? html`<p class="feedback-example">${VS.ui.quote(w)}</p>` : ""}
                </div>
                ${ok ? "" : html`
                  <form class="spell-retype" data-form="retype" autocomplete="off">
                    <label class="form-field"><span>Now type it once more, the right way</span>
                      <input dir="auto" id="retypeInput" type="text" spellcheck="false" autocapitalize="off" autocorrect="off" lang="en"
                             class="${s.retyped ? "is-right" : ""}" value="${s.retype || ""}" placeholder="${answer.replace(/[^\s]/g, "·")}"/>
                    </label>
                  </form>`}`
              : ""}
          </section>
          </div><aside class="pd-side"><div class="pd-side-inner"><div class="pd-side-sec"><p class="pd-side-title">Where this word stands</p>${VS.ui.ruler(e.box || 0)}${facts ? html`<p class="pd-side-facts">${facts}</p>` : ""}</div><div class="pd-side-sec"><p class="pd-side-title">This round</p><div class="pd-rows"><div class="pd-row"><span>Right</span><b>${s.right}</b></div><div class="pd-row"><span>To review</span><b>${s.wrong.length}</b></div></div></div></div></aside></div>
          </div>
          <div class="action-bar">
            ${s.checked
              ? html`<button class="btn btn-lg btn-primary" type="button" data-action="next" id="nextBtn"
                  ${ok || s.retyped ? "" : VS.raw("disabled")}>Next word <kbd>Enter</kbd></button>`
              : html`
                <button class="btn btn-lg" type="button" data-action="hint" ${s.hints >= answer.length - 1 ? "disabled" : ""}>${icon("bulb", "icon-sm")} Hint</button>
                <button class="btn btn-lg btn-primary" type="button" data-action="check">Check <kbd>Enter</kbd></button>`}
          </div>
        </div>`;
    },

    mount() {
      if (!s || s.index >= s.words.length) return;
      const input = VS.$("#spellInput");
      const form = VS.$("[data-form='spell']");
      VS.ui.watchKeyboard(input);
      if (input) input.addEventListener("input", () => { if (s.checked) return; s.typed = input.value; saveSpell(false, false); });
      if (form) form.addEventListener("submit", (e) => { e.preventDefault(); s.checked ? VS.views.spell.actions.next() : VS.views.spell.actions.check(); });
      // After a miss, the hand learns it: the word is typed once more before Next wakes up.
      const retype = VS.$("#retypeInput");
      if (retype) {
        const answer = VS.normalise(VS.spellingOf(s.words[s.index]));
        retype.addEventListener("input", () => {
          s.retype = retype.value;
          s.retyped = VS.normalise(retype.value) === answer;
          retype.classList.toggle("is-right", s.retyped);
          VS.$("#nextBtn").disabled = !s.retyped;
          saveSpell(false, false);   // debounced: typing, not a grade
          if (s.retyped) VS.sfx.play("right");
        });
        VS.$("[data-form='retype']").addEventListener("submit", (e) => { e.preventDefault(); if (s.retyped) VS.views.spell.actions.next(); });
      }
      if (!s.checked) {
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
        if (!s.typed && !s.hints) VS.speech.say(VS.spellingOf(s.words[s.index]));
      } else if (retype && !s.retyped) {
        retype.focus({ preventScroll: true });
      } else {
        VS.$("#nextBtn").focus({ preventScroll: true });
      }
    },

    leave() {
      if (s) saveSpell(true, true);   // sync the live input first (only while unchecked)
    },

    actions: {
      check() {
        const w = s.words[s.index];
        s.typed = VS.$("#spellInput").value.trim();
        if (!s.typed) { VS.toast("Type the word first — or use Hint."); return; }
        // Arabic letters mean the keyboard is in Arabic, not that you misspelled.
        // Keyboard left on Arabic: read the keys pressed, and say so once.
        if (VS.isArabicTyping(s.typed)) {
          s.typed = VS.fromArabicKeys(s.typed);
          VS.toast("Your keyboard is in Arabic — read as “" + s.typed + "”. Switch it to English next time.");
        }
        s.checked = true;
        const ok = VS.normalise(s.typed) === VS.normalise(VS.spellingOf(w));
        // A word you needed hints for still counts as a miss for the schedule.
        VS.store.grade(w.id, ok && !s.hints ? "good" : "again");
        if (ok) { s.right++; if (s.hints) s.hinted.push(w); } else s.wrong.push(w);
        s.combo = ok && !s.hints ? s.combo + 1 : 0;
        VS.sfx.play(ok ? "right" : "wrong");
        saveSpell(true, false);   // checked + typed + counters atomic, before the feedback render
        VS.app.render();
      },
      hint() {
        s.typed = VS.$("#spellInput").value;
        s.hints++;
        saveSpell(true, false);   // the hint is charged in the snapshot before the render can refund it
        VS.app.render();
      },
      slow() { VS.speech.say(VS.spellingOf(s.words[s.index]), null, 0.55); },
      next() {
        const w = s.words[s.index];
        const missed = s.checked && VS.normalise(s.typed) !== VS.normalise(VS.spellingOf(w));
        if (missed && !s.retyped) return;
        s.index++; s.typed = ""; s.checked = false; s.hints = 0; s.retype = ""; s.retyped = false;
        saveSpell(true, false);   // the advance (never the outgoing card's DOM), before the render
        VS.app.render();
      },
      restart() { VS.views.spell.start(VS.app.params(), null, { fresh: true }); VS.app.render(); },
      retry() { VS.views.spell.start(VS.app.params(), VS.shuffle(s.wrong)); VS.app.render(); },
    },

    keys(e) {
      if (s && s.checked && e.key === "Enter" && !["nextBtn", "retypeInput"].includes(document.activeElement.id)) { e.preventDefault(); this.actions.next(); }
    },
  };
})();
