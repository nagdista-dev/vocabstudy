/* views/write.js — Use it: write a sentence of your own with the word.
   ------------------------------------------------------------------
   Knowing what "depend" means is not the same as using it. Arab learners
   say "it depends of", "I did a mistake", "before three years" — not
   because they forgot the word, but because nobody marked their own
   sentence. This screen does what a teacher's red pen does, kindly and
   on the device (VS.checkSentence in core/practice.js):

     1. See the word: meaning, sound, and what Arab learners get wrong
        with it (core/usage-traps.js).
     2. Write one sentence about your own life with it.
     3. Check: the word is there (any form), it's a full sentence, it's
        not the example copied, and no usage trap is hiding in it. Then,
        online, LanguageTool reads its grammar (core/grammar.js): "She
        don't", "I didn't went". The learner can keep a sentence anyway —
        no checker is always right.
   A sentence that passes is kept with the word ("Your sentences") and
   comes back in Recall as a gap — the strongest cue there is: your life.
   A sentence kept against a warning ("Keep it anyway") is saved but never
   used as a Recall cue: a mistake shown back as a reminder gets learned.

   Session persistence (core/sessions.js): the queue, position, draft,
   written/skipped counters and idea are snapshotted by route signature
   in the kv store and rebuilt here from ids — a refresh mid-sentence
   keeps the draft. A locally-failed check is recomputed on restore
   (its problems are derivable from the draft); an online-failed check
   restores as a plain draft to re-check. Restart deletes the snapshot
   and deals fresh.
   ------------------------------------------------------------------ */
(function () {
  "use strict";
  const { html, icon } = VS;

  const ROUND = 5;          // writing is slow, careful work: five sentences make a round
  /* Starters for the blank page — the hardest part of writing is the first word. */
  const IDEAS = ["Yesterday I…", "At work, …", "My friend…", "Next week I want to…", "When I was a child, …",
                 "In my city, …", "I think that…", "Last summer…", "Every morning I…", "My family…"];

  let s = null;   // { scope, words, index, draft, result, written, skipped, idea, checking }

  /* Session snapshots are ids and scalars only (core/sessions.js owns
     the store); start() rebuilds word objects from VS.byId. Deep
     validation runs before a single restored card renders: any missing
     queue id invalidates the whole record; written ids only feed the
     summary, so stale ids there are pruned to the queue — except the
     current word: a record that already counts it written at its own
     index is inconsistent (keep() previews past it), so it goes whole. */
  const plainObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const clampInt = (v, lo, hi, fallback) => {
    const n = typeof v === "number" && isFinite(v) ? Math.floor(v) : fallback;
    return Math.min(hi, Math.max(lo, n));
  };
  const stringIds = (v) => (Array.isArray(v) && v.every((x) => typeof x === "string")) ? v.slice() : null;
  const wordExists = (id) => !!(VS.byId && Object.prototype.hasOwnProperty.call(VS.byId, id) && VS.byId[id]);
  /* The current card's draft, as it should survive. Only sync=true calls
     (the input listener already synced s.draft, check() and leave()) may
     read the live textarea — a fresh deal or an advance must never harvest
     the previous card's DOM. Stage: "local-failed" only for a failed
     result with no grammar problems (recomputable from the draft on
     restore); an online failure or an in-flight check is just a draft. */
  function writeRecord(sync, override) {
    let draft = s.draft || "";
    if (sync) {
      const input = VS.$("#writeInput");
      if (input && typeof input.value === "string") { s.draft = input.value; draft = input.value; }
    }
    const r = s.result;
    const hasGrammar = !!(r && Array.isArray(r.problems) && r.problems.some((p) => p && p.grammar));
    const stage = !s.checking && r && !r.ok && !hasGrammar ? "local-failed" : "unchecked";
    const rec = {
      kind: "write",
      queueIds: s.words.map((w) => w.id),
      index: s.index,
      draft: String(draft).slice(0, 300),
      stage,
      writtenIds: s.written.slice(),
      skipped: s.skipped,
      idea: s.idea,
    };
    if (override) Object.assign(rec, override);
    rec.draft = String(rec.draft || "").slice(0, 300);
    return rec;
  }
  function saveWrite(now, sync, override) {
    if (VS.sessions && s && s._gen !== VS.sessions.generation()) return;   // pre-purge session: never resurrect its snapshot (T11)
    if (!VS.sessions || !s || !s._sig || !s.words || !s.words.length) return;   // an empty deal is not a session
    VS.sessions.setActivity(s._sig, writeRecord(!!sync, override), now ? { now: true } : undefined);
  }
  /* Is the live session worth resuming as-is? Mid-round, or finished
     (restoring to the summary is decision 8); an empty deal is not a
     round. Deleting a word does not reload, so a live session can hold
     a deleted word object: never resume one. */
  function writeLive() {
    return !!s && !!s.words && !!s.words.length && s.words.every((w) => w && wordExists(w.id));
  }
  function restoreWrite(rec, scope, sig) {
    if (!plainObj(rec) || rec.kind !== "write") return null;
    const queueIds = stringIds(rec.queueIds);
    if (!queueIds || !queueIds.length) return null;   // an empty deal is not a session
    if (queueIds.some((id) => !wordExists(id))) return null;
    const index = clampInt(rec.index, 0, queueIds.length, 0);
    const allowed = new Set(queueIds);   // written ids never outlive the round's own words
    const written = [];
    const seen = new Set();
    if (Array.isArray(rec.writtenIds)) rec.writtenIds.forEach((id) => {
      if (typeof id === "string" && allowed.has(id) && !seen.has(id)) { seen.add(id); written.push(id); }
    });
    if (index < queueIds.length && written.includes(queueIds[index])) return null;
    const draft = typeof rec.draft === "string" ? rec.draft.slice(0, 300) : "";
    const stage = rec.stage === "local-failed" ? "local-failed" : "unchecked";
    let result = null;
    if (stage === "local-failed" && index < queueIds.length) {
      // Recomputed against the live word/example — a sentence that now
      // passes (or a word that changed) comes back as a plain draft.
      const local = VS.checkSentence(VS.byId[queueIds[index]], draft);
      if (local && !local.ok) {
        result = Object.assign(local, { canKeep: local.problems.every((p) => p.trap && p.trap.soft) });
      }
    }
    return {
      scope,
      words: queueIds.map((id) => VS.byId[id]),
      index,
      draft,
      result,
      written,
      skipped: clampInt(rec.skipped, 0, 1000, 0),
      idea: (typeof rec.idea === "number" && isFinite(rec.idea))
        ? ((Math.floor(rec.idea) % IDEAS.length) + IDEAS.length) % IDEAS.length : 0,
      checking: false, _checkToken: 1, _sig: sig, _at: rec.at, _gen: VS.sessions ? VS.sessions.generation() : 0,
    };
  }

  /* "Use this sentence" is offered only when the corrected sentence passes every
     check — a fix that then fails ("no borrow in it") is the app contradicting itself. */
  const fixPasses = (fixed) => {
    const w = s.words[s.index];
    const r = w && VS.checkSentence(w, fixed);
    return !!(r && r.ok);
  };

  function feedback() {
    const r = s.result;
    if (!r) return "";
    if (r.ok) {
      // Green only when something actually checked it. Offline, or with the
      // online check off, the app can't vouch for the grammar — so it says so
      // in the quiet note colour instead of a teacher's tick (critique v10).
      const unchecked = !r.unsure && (r.grammarSkipped || !VS.grammar.enabled());
      return html`
        <div class="feedback ${unchecked ? "is-note" : "is-right"} write-ok" role="status">
          <p class="feedback-title">${icon(unchecked ? "bulb" : "check", "icon-sm")} ${unchecked ? "Saved — the word is used well; grammar not checked" : r.unsure ? "Kept with the word" : "Kept with the word — no mistakes found"}</p>
          <p class="write-saved" dir="${VS.ui.textDir(r.clean)}">${VS.ui.mixed(r.clean)}</p>
          ${r.tips.length ? html`<p class="hint">${r.tips.join(" ")} (Fixed in the saved copy.)</p>` : ""}
          <p class="hint">${r.unsure
            ? "Kept as you wrote it. It may have a mistake, so Recall won't use it — write another one later."
            : "It comes back in Recall as a gap — your own life is the strongest reminder."}</p>
          ${unchecked ? html`<p class="hint">${VS.grammar.enabled() ? "You're offline, so the grammar check didn't run." : "The online grammar check is off in Settings."} Read it once more before you trust it.</p>` : ""}
        </div>`;
    }
    return html`
      <div class="write-check" role="status">
        <p class="write-check-title">${r.problems.length === 1 ? "One thing to change" : "A few things to change"}, then check again:</p>
        <ul>
          ${r.problems.map((p) => html`
            <li>${p.trap
              ? html`<span class="usage-kind">${p.trap.label}</span>
                     ${p.found ? html`<span class="usage-wrong">${icon("x", "icon-sm")}<span>${p.found}</span><small>you wrote</small></span>` : ""}
                     ${p.fixed ? html`<span class="usage-right">${icon("check", "icon-sm")}<span>${p.fixed}</span><small>your sentence, fixed</small></span>
                       ${fixPasses(p.fixed) ? html`<button class="btn btn-tonal write-use-fix" type="button" data-action="use-fix" data-fix="${p.fixed}">Use this sentence</button>` : ""}` : ""}
                     <span class="usage-why" dir="${VS.ui.textDir(p.text)}">${VS.ui.mixed(p.text)}</span>`
              : p.grammar
              ? html`<span class="usage-kind">${p.grammar.label}</span>
                     ${p.grammar.found ? html`<span class="usage-wrong">${icon("x", "icon-sm")}<span>${p.grammar.found}</span><small>you wrote</small></span>` : ""}
                     ${p.grammar.fixes.length ? html`<span class="usage-right">${icon("check", "icon-sm")}<span>${p.grammar.fixes.join(" / ")}</span></span>` : ""}
                     <span class="usage-why" dir="auto">${p.text}</span>`
              : html`<span dir="${VS.ui.textDir(p.text)}">${VS.ui.mixed(p.text)}</span>`}</li>`)}
        </ul>
        ${r.canKeep ? html`<p class="hint write-keep">Sure it's right? A checker can be wrong too.
          <button class="link-btn" type="button" data-action="keep">Keep it anyway</button>
          — it stays with the word, but Recall won't use it as a reminder.</p>` : ""}
      </div>`;
  }

  /* A sentence that passed (or that the learner chose to keep): saved with the word. */
  function keep(w, result) {
    // Keeping settles the card: any in-flight online check for it is dead
    // (a flight resolving after a Keep-it-anyway must not keep twice).
    s._checkToken = (s._checkToken || 0) + 1;
    s.checking = false;
    s.result = Object.assign(result, { ok: true });
    VS.store.addSentence(w.id, result.clean, { unsure: !!result.unsure });
    VS.store.grade(w.id, "good");      // using a word is a real right answer
    s.written.push(w.id);
    // Snapshot the destination before the Next screen renders: a kill in
    // between must land on the next word (or the summary), never re-keep
    // this one. Live s stays put for the Next-button screen.
    saveWrite(true, false, { index: s.index + 1, draft: "", stage: "unchecked" });
    VS.sfx.play("right");
    VS.app.render();
  }

  function finish() {
    const next = VS.finishStep(s.scope, "write");
    return VS.ui.summary({
      title: s.written.length ? "Your words, your sentences" : "Round over",
      message: s.written.length
        ? "Each sentence is kept with its word and comes back in Recall."
        : "Skipped this time. A sentence a day makes a word yours.",
      stats: [
        { value: s.written.length, label: s.written.length === 1 ? "sentence" : "sentences", tone: "good" },
        { value: s.skipped, label: "skipped" },
      ],
      words: s.written.map((id) => VS.byId[id]).filter(Boolean),
      actions: [
        next ? Object.assign({ primary: true }, next) : { href: s.scope.back, label: "Done", primary: true },
        s.scope.kind !== "word" ? { action: "restart", label: "Write more" } : null,
      ],
    });
  }

  VS.views.write = {
    title: () => "Use it",

    start(p, opts) {
      const scope = VS.scope(p);
      const sig = VS.sessions ? VS.sessions.sigActivity("write", p) : null;
      const fresh = !!(opts && opts.fresh);
      const ttlKind = scope && (scope.kind === "new" || scope.kind === "today") ? "daily" : "week";
      // (1) The live session, same route signature: resume as-is,
      // transients sanitized — an in-flight online check must not land
      // when it resolves (its token is bumped). A finished round resumes
      // to its summary; an empty deal is not a session. The deal's own
      // stamp (_at, never persisted) must still be fresh enough.
      if (!fresh && sig && VS.sessions && s && s._sig === sig && s._gen === (VS.sessions ? VS.sessions.generation() : 0) && writeLive() &&
          VS.sessions.freshEnough({ at: s._at }, ttlKind)) {
        s._checkToken = (s._checkToken || 0) + 1;
        s.checking = false;
        return;
      }
      if (s) s._checkToken = (s._checkToken || 0) + 1;   // a replaced session's in-flight check must not land on the new one
      // (2) The kv snapshot, deep-validated and fresh enough. A fresh
      // deal (Restart) deletes it first, so a stale snapshot can never
      // resurrect the round just replaced.
      if (sig && VS.sessions) {
        if (fresh) VS.sessions.delActivity(sig);
        else if (scope) {
          const rec = VS.sessions.getActivity(sig);
          if (rec) {
            const restored = VS.sessions.freshEnough(rec, ttlKind) ? restoreWrite(rec, scope, sig) : null;
            if (restored) { s = restored; return; }
            VS.sessions.delActivity(sig);   // stale or invalid: discard, deal fresh below
          }
        }
      }
      // (3) A fresh deal, exactly as before sessions existed.
      // Words with the fewest sentences first: every word deserves one.
      const words = scope ? VS.sessionWords(scope.words).sort((a, b) => a.mine.length - b.mine.length).slice(0, ROUND) : [];
      s = { scope, words, index: 0, draft: "", result: null, written: [], skipped: 0, checking: false, _checkToken: 0,
            idea: Math.floor(Math.random() * IDEAS.length), _sig: sig, _at: Date.now(), _gen: VS.sessions ? VS.sessions.generation() : 0 };
      saveWrite(false, false);   // debounced; never sync the previous card's DOM
    },

    leave() {
      if (!s) return;
      s._checkToken = (s._checkToken || 0) + 1;   // an in-flight online check must not land after leaving
      s.checking = false;
      const w = s.words && s.words[s.index];
      if (s.result && s.result.ok && w && s.written.includes(w.id)) {
        // Kept and awaiting Next: settle to the same preview keep() saved,
        // never a record counting this word written at its own index.
        saveWrite(true, true, { index: s.index + 1, draft: "", stage: "unchecked" });
      } else {
        saveWrite(true, true);   // sync the live input first
      }
    },

    render() {
      if (!s.scope || !s.words.length) return VS.ui.emptyActivity("#/", "There are no words to write with yet.");
      if (s.index >= s.words.length) return html`<div class="activity">${finish()}</div>`;
      const w = s.words[s.index];
      const done = s.result && s.result.ok;
      return html`
        <div class="activity">
          ${VS.ui.activityHead({ back: s.scope.back, title: "Use it", sub: s.scope.title, index: s.index, total: s.words.length })}
          <div class="activity-stage stage-center">
          <section class="write study-surface">
            <div class="write-word">
              <p class="write-headword" lang="en"><span class="mark">${VS.cap(w.word)}</span></p>
              <div class="row">${VS.ui.speakButton(w.word)}${VS.ui.ipa(w)}</div>
              ${w.arabic ? html`<p class="write-ar" lang="ar" dir="rtl">${w.arabic}</p>` : ""}
              ${w.definition ? html`<p class="write-def">${w.definition}</p>` : ""}
            </div>
            ${VS.ui.usage(w, 2, "write-usage")}
            ${w.example || w.context ? html`
              <details class="write-example">
                <summary>See how it's used</summary>
                ${VS.ui.context(w)}
                ${w.example ? html`<p class="feedback-example">${VS.ui.quote(w)}</p>` : ""}
              </details>` : ""}
            <form class="write-form" data-form="write" autocomplete="off">
              ${VS.ui.goes(w)}
              <label class="form-field">
                <span>Write a sentence about <b>your own life</b> with “<span lang="en">${w.word}</span>”</span>
                <textarea dir="auto" id="writeInput" rows="3" maxlength="300" spellcheck="true" lang="en" enterkeyhint="done"
                  placeholder="${IDEAS[(s.idea + s.index) % IDEAS.length]}" ${done ? VS.raw("readonly") : ""}>${s.draft}</textarea>
              </label>
            </form>
            ${done || s.result ? "" : VS.grammar.undecided() ? html`
              <div class="write-ask" role="group" aria-label="Online grammar check">
                <p><b>Check the grammar too?</b> LanguageTool, a free online checker, reads only this sentence when you press Check. Nothing else leaves your device.</p>
                <div class="row"><button class="btn btn-tonal" type="button" data-action="grammar-yes">Yes, check online</button>
                <button class="btn btn-quiet" type="button" data-action="grammar-no">No, keep it here</button></div>
              </div>`
              : VS.grammar.enabled() ? html`<p class="hint write-privacy">Grammar is checked online by LanguageTool — only this sentence is sent. (Settings → Grammar check)</p>` : ""}
            ${feedback()}
          </section>
          </div>
          <div class="action-bar">
            ${done
              ? html`<button class="btn btn-lg btn-primary" type="button" data-action="next" id="writeNext">
                  ${s.index + 1 < s.words.length ? "Next word" : "See results"} <kbd>Enter</kbd></button>`
              : html`
                <button class="btn btn-lg btn-quiet" type="button" data-action="skip">Skip</button>
                <button class="btn btn-lg btn-primary" type="button" data-action="check" ${s.checking ? VS.raw("disabled") : ""}>${s.checking ? "Checking…" : "Check"} <kbd>Enter</kbd></button>`}
          </div>
        </div>`;
    },

    mount() {
      const input = VS.$("#writeInput");
      if (input) {
        VS.ui.watchKeyboard(input);
        input.addEventListener("input", () => {
          s.draft = input.value;
          input.style.height = "auto";
          input.style.height = Math.min(input.scrollHeight + 2, 220) + "px";
          saveWrite(false, false);   // debounced: s.draft just synced from this input
        });
        // Enter checks (a sentence is one line); Shift+Enter is still a new line.
        input.addEventListener("keydown", (e) => {
          if (e.key === "Enter" && !e.shiftKey && !input.readOnly) { e.preventDefault(); VS.views.write.actions.check(); }
        });
        if (!input.readOnly && matchMedia("(hover: hover)").matches) {
          input.focus();
          input.setSelectionRange(input.value.length, input.value.length);
        }
        // A restored long draft arrives in a 3-row box: grow it to fit, as typing does.
        if (input.value) {
          input.style.height = "auto";
          input.style.height = Math.min(input.scrollHeight + 2, 220) + "px";
        }
      }
      const next = VS.$("#writeNext");
      if (next) next.focus({ preventScroll: true });
      const fb = VS.$(".write-check, .write-ok");
      if (fb && innerWidth <= 599) fb.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "nearest" });
    },

    actions: {
      async check() {
        if (s.checking) return;
        const session = s;
        const w = s.words[s.index];
        const input = VS.$("#writeInput");
        s.draft = input ? input.value : s.draft;
        // The draft as typed, before any verdict: a kill from here on
        // restores an unchecked draft, never a stale verdict for old text.
        saveWrite(true, true, { stage: "unchecked" });
        if (!s.draft.trim()) { VS.toast("Write a sentence first — or Skip."); return; }
        const local = VS.checkSentence(w, s.draft);
        // Only tense patterns found (soft, core/usage-traps.js): the learner may keep it.
        if (!local.ok) {
          s.result = Object.assign(local, { canKeep: local.problems.every((p) => p.trap && p.trap.soft) });
          VS.sfx.play("wrong");
          saveWrite(true, false);   // local-failed, before the feedback render
          VS.app.render();
          return;
        }
        // The word is used well: now the general grammar, online (core/grammar.js).
        // The stale verdict clears for the flight: no old feedback (its
        // Keep-it-anyway / Use-this-sentence buttons included) is actionable
        // against the sentence now being checked.
        s.checking = true;
        s.result = null;
        const tk = (session._checkToken = (session._checkToken || 0) + 1);
        VS.app.render();
        const g = await VS.grammar.check(local.clean);
        // Left (or dealt fresh) meanwhile: the verdict must not land — no
        // keep, no grade, no render against a session that is not this one.
        if (session !== s || tk !== session._checkToken) return;
        s.checking = false;
        if (g.issues.length) {
          s.result = Object.assign({}, local, { ok: false, canKeep: true,
            problems: g.issues.map((i) => ({ text: i.message, grammar: i })) });
          VS.sfx.play("wrong");
          saveWrite(true, false);   // grammar problems serialize as stage "unchecked" (draft only)
          VS.app.render();
          return;
        }
        keep(w, Object.assign(local, { grammarSkipped: g.skipped }));
      },
      keep() {
        // Kept against a warning: saved, but never shown back as a Recall cue —
        // a mistake repeated as a reminder is a mistake learned.
        const w = s.words[s.index];
        keep(w, Object.assign(VS.checkSentence(w, s.draft), { ok: true, unsure: true }));
      },
      skip() { s.skipped++; this.next(); },
      // Take the teacher's correction into the box; Check still has to pass it.
      "use-fix"(el) {
        s._checkToken = (s._checkToken || 0) + 1;   // the box now holds a different sentence: a flight for the old one is dead
        s.draft = el.dataset.fix; s.result = null;
        saveWrite(true, false);   // the fix as a plain draft, before the render
        VS.app.render();
        const box = document.getElementById("writeInput"); if (box) box.focus();
      },
      "grammar-yes"() { VS.store.setSetting("grammarOnline", true); VS.app.render(); },
      "grammar-no"() {
        VS.store.setSetting("grammarOnline", false);
        VS.toast("Kept on this device. You can turn it on in Settings → Grammar check.");
        VS.app.render();
      },
      next() {
        s._checkToken = (s._checkToken || 0) + 1;   // advancing (Next, or Skip via skip()) kills any flight for the old card
        s.index++; s.draft = ""; s.result = null; s.checking = false;
        saveWrite(true, false);   // the advance (and a skip's increment, via skip()), before the render
        VS.app.render(); window.scrollTo({ top: 0 });
      },
      restart() { VS.views.write.start(VS.app.params(), { fresh: true }); VS.app.render(); },
    },

    keys(e) {
      if (!s || s.index >= s.words.length) return;
      if (e.key === "Enter" && s.result && s.result.ok && document.activeElement.id !== "writeNext") { e.preventDefault(); this.actions.next(); }
    },
  };
})();
