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

  /* The live checks under the box: the word is used (any form) and the
     four-word floor, counted the way checkSentence counts (whitespace-
     collapsed tokens carrying a Latin letter). Pure state, painted by
     updateLive only when it changes, so the polite region announces
     transitions rather than every keystroke. Neither check can block:
     Check still judges everything, and no verdict colour appears here. */
  function liveState(w, draft) {
    const raw = String(draft || "").replace(/\s+/g, " ").trim();
    const n = raw ? raw.split(" ").filter((x) => /[a-z]/i.test(x)).length : 0;
    return { uses: !!VS.findIn(w, raw, true), count: Math.min(n, 4) };
  }
  const liveKey = (st) => (st.uses ? "1" : "0") + ":" + st.count;
  function liveHtml(w, st) {
    return html`
      <span class="write-live-item ${st.uses ? "is-met" : ""}">${st.uses ? icon("check", "icon-sm") : html`<span class="write-live-dot" aria-hidden="true"></span>`}<span>Uses “${w.word}”</span></span>
      <span class="write-live-item ${st.count >= 4 ? "is-met" : ""}">${st.count >= 4 ? icon("check", "icon-sm") : html`<span class="write-live-dot" aria-hidden="true"></span>`}<span>${st.count} of 4 words</span></span>`;
  }
  function updateLive(input) {
    if (!s || !input || !s.words || !s.words[s.index]) return;
    const el = VS.$("#writeLive");
    if (!el) return;
    const st = liveState(s.words[s.index], input.value);
    const key = liveKey(st);
    if (el.dataset.key === key) return;
    el.dataset.key = key;
    el.innerHTML = String(liveHtml(s.words[s.index], st));
  }

  function feedback() {
    const r = s.result;
    if (!r) return "";
    if (r.ok) {
      // Green only when something actually checked it. Offline, or with the
      // online check off, the app can't vouch for the grammar — so it says so
      // in the quiet note colour instead of a teacher's tick (critique v10).
      const unchecked = !r.unsure && (r.grammarSkipped || !VS.grammar.enabled());
      return html`
        <div class="write-verdict is-pass" role="status">
          <p class="write-verdict-title">${icon(unchecked ? "bulb" : "check", "icon-sm")}<span>${unchecked ? "Saved — the word is used well; grammar not checked" : r.unsure ? "Kept with the word" : "Kept with the word — no mistakes found"}</span></p>
          <p class="write-saved" dir="${VS.ui.textDir(r.clean)}">${VS.ui.mixed(r.clean)}</p>
          ${r.tips.length ? html`<p class="hint">${r.tips.join(" ")} (Fixed in the saved copy.)</p>` : ""}
          <p class="hint">${r.unsure
            ? "Kept as you wrote it. It may have a mistake, so Recall won't use it — write another one later."
            : "It comes back in Recall as a gap — your own life is the strongest reminder."}</p>
          ${unchecked ? html`<p class="hint">${VS.grammar.enabled() ? "You're offline, so the grammar check didn't run." : "The online grammar check is off in Settings."} Read it once more before you trust it.</p>` : ""}
        </div>`;
    }
    // One wrong fragment, marked where it sits in the learner's own words:
    // the first trap (or grammar) hit, found case-insensitively in the
    // cleaned sentence. No hit, no strike — the sentence reads plain.
    const wrongP = r.problems.find((p) => p.found || (p.grammar && p.grammar.found));
    const fragment = wrongP ? (wrongP.found || wrongP.grammar.found) : "";
    const clean = r.clean || "";
    const at = fragment ? clean.toLowerCase().indexOf(String(fragment).toLowerCase()) : -1;
    const wrote = at >= 0
      ? html`${VS.ui.mixed(clean.slice(0, at))}<span class="pen-wrong">${VS.ui.mixed(clean.slice(at, at + fragment.length))}</span>${VS.ui.mixed(clean.slice(at + fragment.length))}`
      : VS.ui.mixed(clean);
    // The first fixable problem carries the correction, as a whole
    // sentence: a trap's fixed sentence, or a grammar issue's first
    // suggested replacement spliced into the learner's own sentence
    // where the found word sits. A grammar hit that cannot be located
    // shows no Say-it row — the note still explains it.
    const sayP = r.problems.find((p) => (p.trap && p.fixed) || (p.grammar && p.grammar.fixes && p.grammar.fixes.length));
    let sayText = "";
    if (sayP && sayP.trap) sayText = sayP.fixed;
    else if (sayP && sayP.grammar) {
      const gf = String(sayP.grammar.found || "");
      const gat = gf ? clean.toLowerCase().indexOf(gf.toLowerCase()) : -1;
      if (gat >= 0) sayText = clean.slice(0, gat) + sayP.grammar.fixes[0] + clean.slice(gat + gf.length);
    }
    return html`
      <div class="write-verdict is-fail" role="status">
        <p class="write-verdict-title is-bad">${r.problems.length === 1 ? "Almost. One thing to fix." : "Almost. A few things to fix."}</p>
        <div>
          <p class="write-caption">You wrote</p>
          <p class="write-sentence-wrote" dir="${VS.ui.textDir(r.clean)}">${wrote}</p>
        </div>
        ${sayText ? html`
        <div>
          <p class="write-caption">Say it like this</p>
          <p class="usage-right write-say" dir="${VS.ui.textDir(sayText)}">${icon("check", "icon-sm")}<span>${VS.ui.mixed(sayText)}</span></p>
          ${sayP.trap && fixPasses(sayP.fixed) ? html`<button class="btn btn-tonal write-use-fix" type="button" data-action="use-fix" data-fix="${sayP.fixed}">Use this sentence</button>` : ""}
        </div>` : ""}
        <div class="write-note">
          <p class="write-note-title">From your teacher</p>
          ${r.problems.map((p) => p.trap
            ? html`<p dir="${VS.ui.textDir(p.text)}">${VS.ui.mixed(p.text)}</p>`
            : p.grammar
            ? html`<p dir="auto">${p.text}</p>`
            : html`<p dir="${VS.ui.textDir(p.text)}">${VS.ui.mixed(p.text)}</p>`)}
          ${r.canKeep ? html`<p class="write-keep-hint">Sure it's right? A checker can be wrong too.
            <button class="link-btn" type="button" data-action="keep">Keep it anyway</button>
            — it stays with the word, but Recall won't use it as a reminder.</p>` : ""}
        </div>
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
      const failed = s.result && !s.result.ok;
      const traps = VS.usageTraps(w);
      // One typographic meta run — level, type, frequency — with a missing
      // segment (and its separator) simply absent.
      const metaParts = [];
      const levelHtml = VS.ui.levelBadge(w);
      if (levelHtml) metaParts.push(levelHtml);
      if (w.type) metaParts.push(html`<span>${w.type}</span>`);
      const band = VS.frequency && VS.frequency.band ? VS.frequency.band(w) : null;
      if (band && band.label) metaParts.push(html`<span>${band.label}</span>`);
      const live = liveState(w, s.draft);
      // data-no-lookup sits on the page wrapper, not the sheet: lookup and
      // selection suppression walk ancestors (closest), so the mistakes
      // disclosure below the sheet is inert pre-answer too.
      return html`
        <div class="activity">
          ${VS.ui.activityHead({ back: s.scope.back, title: "Use it", sub: s.scope.title, index: s.index, total: s.words.length })}
          <div class="activity-stage stage-center">
          <div class="write-page" ${s.result ? "" : "data-no-lookup"}>
          <section class="write study-surface${s.result ? " is-checked" : ""}${failed ? " is-wrong" : ""}">
            ${metaParts.length ? html`<p class="write-meta">${metaParts.map((part, i) => html`${i ? html`<span class="write-meta-sep" aria-hidden="true">·</span>` : ""}${part}`)}</p>` : ""}
            <p class="write-headword" lang="en"><span class="mark">${VS.cap(w.word)}</span></p>
            <div class="write-wordrow">${VS.ui.speakButton(w.word)}${VS.ui.ipa(w)}</div>
            ${w.definition ? html`<p class="write-def">${w.definition}</p>` : ""}
            <div class="write-rule" aria-hidden="true"></div>
            ${s.result ? feedback() : html`
            <h2 class="write-prompt" id="writePrompt">Write one sentence about your own life.</h2>
            <p class="write-prompt-line" id="writePromptLine">Use “<span lang="en">${w.word}</span>” in any form. Four words or more.</p>
            <form class="write-form" data-form="write" autocomplete="off">
              <textarea id="writeInput" class="write-box" dir="auto" rows="3" maxlength="300" spellcheck="true" lang="en" enterkeyhint="done"
                placeholder="${IDEAS[(s.idea + s.index) % IDEAS.length]}" aria-labelledby="writePrompt writePromptLine" ${done ? VS.raw("readonly") : ""}>${s.draft}</textarea>
            </form>
            <p class="write-live" id="writeLive" aria-live="polite" data-key="${liveKey(live)}">${liveHtml(w, live)}</p>
            ${w.goes && w.goes.length ? html`
            <div class="write-goes"><span class="write-goes-label">Try it with</span>${w.goes.map((g) => html`<button type="button" class="write-chip" data-action="insert-chip" data-text="${g}" aria-label="Add “${g}” to my sentence">${g}</button>`)}</div>` : ""}
            <div class="write-consent">
              <div class="switch-row">
                <span id="writeGrammarLabel">Check grammar online</span>
                <button type="button" class="switch" role="switch" aria-checked="${VS.grammar.enabled()}" aria-labelledby="writeGrammarLabel" aria-describedby="writeGrammarHint" data-action="grammar-toggle" ${s.checking ? VS.raw("disabled") : ""}><span class="switch-track"><span class="switch-thumb"></span></span></button>
              </div>
              <p class="write-consent-hint" id="writeGrammarHint">LanguageTool reads only this sentence when you press Check.</p>
            </div>`}
          </section>
          ${!s.result && traps.length ? html`
          <details class="write-traps">
            <summary class="write-traps-summary">${icon("chevron-right", "icon-sm write-traps-chevron")}<span>Mistakes Arab learners make with “${w.word}” · ${traps.length}</span></summary>
            <div class="write-traps-body">${VS.ui.usage(w, traps.length, "write-usage-flatten")}</div>
          </details>` : ""}
          </div>
          </div>
          <div class="action-bar write-bar${done ? " is-single" : ""}">
            ${done
              ? html`<button class="btn btn-lg btn-primary" type="button" data-action="next" id="writeNext">
                  ${s.index + 1 < s.words.length ? "Next word" : "See results"} <kbd>Enter</kbd></button>`
              : failed
              ? html`
                <button class="btn btn-lg btn-tonal" type="button" data-action="try-again">Try again</button>
                <button class="btn btn-lg btn-primary" type="button" data-action="skip" id="writeNext">Next <kbd>Enter</kbd></button>`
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
          updateLive(input);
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
      // A fresh verdict brings the sheet's top edge into view at every
      // width: aligning the verdict instead tucked the sheet under the
      // sticky head (phone) or app bar (desktop), red top edge and all.
      // scroll-padding-top (base.css) keeps the edge clear of both.
      // Verdict-present renders only — mount runs once per render, and
      // the editor state never scrolls.
      const fb = VS.$(".write-verdict") ? VS.$(".write") : null;
      if (fb) fb.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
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
      // A "Try it with" chip: its phrase lands at the cursor (or the end),
      // spaced from its neighbours, never past the box's 300 characters.
      // Focus stays where it was — or lands on the box on a fine pointer,
      // so a mouse tap never leaves the keyboard stranded.
      "insert-chip"(el) {
        const box = document.getElementById("writeInput");
        if (!box || box.readOnly) return;
        const phrase = el.dataset.text;
        if (!phrase) return;
        const hadFocus = document.activeElement === box;
        const start = typeof box.selectionStart === "number" ? box.selectionStart : box.value.length;
        const end = typeof box.selectionEnd === "number" ? box.selectionEnd : start;
        const remaining = 300 - (box.value.length - (end - start));
        if (remaining <= 0) return;
        const prefix = start > 0 && !/\s/.test(box.value[start - 1]) && !phrase.startsWith(" ") ? " " : "";
        const suffix = end < box.value.length && /[\p{L}\p{N}]/u.test(box.value[end]) ? " " : "";
        const room = remaining - prefix.length - suffix.length;
        if (room <= 0) return;
        box.setRangeText(prefix + phrase.slice(0, room) + suffix, start, end, "end");
        s.draft = box.value;
        box.style.height = "auto";
        box.style.height = Math.min(box.scrollHeight + 2, 220) + "px";
        saveWrite(false, false);
        updateLive(box);
        if (hadFocus || matchMedia("(hover: hover)").matches) box.focus();
      },
      // Back to the blank box with the draft kept: the verdict dies, any
      // in-flight check with it, and the cursor lands at the end.
      "try-again"() {
        s._checkToken = (s._checkToken || 0) + 1;
        s.result = null; s.checking = false;
        saveWrite(true, false);   // the draft as a plain draft, before the render
        VS.app.render();
        const box = document.getElementById("writeInput");
        if (box) { box.focus(); box.setSelectionRange(box.value.length, box.value.length); }
      },
      // The point-of-use consent: flipping the switch writes the same
      // grammarOnline setting Settings holds, and nothing else — no check
      // runs from it, no toast, no re-render (the switch paints itself).
      "grammar-toggle"(el) {
        if (s.checking) return;
        const nextOn = el.getAttribute("aria-checked") !== "true";
        VS.store.setSetting("grammarOnline", nextOn);
        el.setAttribute("aria-checked", String(nextOn));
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
      if (e.key !== "Enter" || !s.result) return;
      // The bar's Next promises Enter: on a pass it advances, on a fail it
      // skips (that button's own semantics). A focused button/link/summary
      // keeps its native Enter; the app's key dispatch already spares
      // buttons, and the focused Next acts natively.
      const ae = document.activeElement;
      if (ae && ae.id === "writeNext") return;
      if (ae && ae.closest && ae.closest("a, button, summary, input, textarea, select")) return;
      e.preventDefault();
      if (s.result.ok) this.actions.next(); else this.actions.skip();
    },
  };
})();
