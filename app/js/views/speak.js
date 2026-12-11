/* views/speak.js — say the word out loud; the app listens.
   Many Arabic speakers know a word and still avoid saying it: P that
   turns into B, a silent letter pronounced, an extra vowel before "st".
   Here you hear the word, see its sound traps, then say it yourself.

   A miss is never held against your memory: speech recognition can be
   wrong, so only a word you said right counts (VS.store.grade "good").
   Up to three tries per word, then move on.

   Session persistence (core/sessions.js): the queue, position, tries,
   heard attempt, right/missed counters and combo are snapshotted by
   route signature in the kv store and rebuilt here from ids — a
   refresh mid-word keeps the tries already spent. A word said right
   previews past itself, so it can never be graded twice. Restart
   deletes the snapshot and deals fresh. */
(function () {
  "use strict";
  const { html, icon } = VS;
  const TRIES = 3;

  let s = null;   // { scope, words, index, tries, state, heard, error, right, missed: [], combo, fresh }

  /* Session snapshots are ids and scalars only (core/sessions.js owns
     the store); start() rebuilds word objects from VS.byId. Deep
     validation runs before a single restored card renders: any missing
     queue id invalidates the whole record; the missed list only feeds
     the summary, so stale ids there are pruned to the queue. */
  const plainObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const clampInt = (v, lo, hi, fallback) => {
    const n = typeof v === "number" && isFinite(v) ? Math.floor(v) : fallback;
    return Math.min(hi, Math.max(lo, n));
  };
  const stringIds = (v) => (Array.isArray(v) && v.every((x) => typeof x === "string")) ? v.slice() : null;
  const wordExists = (id) => !!(VS.byId && Object.prototype.hasOwnProperty.call(VS.byId, id) && VS.byId[id]);
  /* State as it should survive: "listening" is a moment, not a place —
     tries already spent read as "wrong", otherwise "ready". "right" is
     saved only via the preview override (the next word, ready, counters
     counted), so a said-right word can never be graded again; the
     generic mapping here is never a resting state for it. The error
     message is never persisted. */
  function speakRecord(override) {
    let state = "ready";
    if (s.state === "listening") state = s.tries > 0 ? "wrong" : "ready";
    else if (s.state === "wrong" || s.state === "ready") state = s.state;
    const rec = {
      kind: "speak",
      queueIds: s.words.map((w) => w.id),
      index: s.index,
      tries: s.tries,
      state,
      heard: String(s.heard || "").slice(0, 200),
      right: s.right,
      missedIds: s.missed.map((w) => w.id),
      combo: s.combo,
    };
    if (override) Object.assign(rec, override);
    return rec;
  }
  function saveSpeak(now, override) {
    if (VS.sessions && s && s._gen !== VS.sessions.generation()) return;   // pre-purge session: never resurrect its snapshot (T11)
    if (!VS.sessions || !s || !s._sig || !s.words || !s.words.length) return;   // an empty deal is not a session
    VS.sessions.setActivity(s._sig, speakRecord(override), now ? { now: true } : undefined);
  }
  /* Is the live session worth resuming as-is? Mid-round, or finished
     (restoring to the summary is decision 8); an empty deal is not a
     round. Deleting a word does not reload, so a live session can hold
     a deleted word object: never resume one. */
  function speakLive() {
    return !!s && !!s.words && !!s.words.length && s.words.every((w) => w && wordExists(w.id));
  }
  function restoreSpeak(rec, scope, sig) {
    if (!plainObj(rec) || rec.kind !== "speak") return null;
    if (rec.state !== "ready" && rec.state !== "wrong") return null;
    const queueIds = stringIds(rec.queueIds);
    if (!queueIds || !queueIds.length) return null;   // an empty deal is not a session
    if (queueIds.some((id) => !wordExists(id))) return null;
    const index = clampInt(rec.index, 0, queueIds.length, 0);
    const tries = clampInt(rec.tries, 0, TRIES, 0);
    const allowed = new Set(queueIds);   // missed ids never outlive the round's own words
    const missed = [];
    const seen = new Set();
    if (Array.isArray(rec.missedIds)) rec.missedIds.forEach((id) => {
      if (typeof id === "string" && allowed.has(id) && !seen.has(id)) { seen.add(id); missed.push(VS.byId[id]); }
    });
    return {
      scope,
      words: queueIds.map((id) => VS.byId[id]),
      index,
      tries,
      // "wrong" with no try spent is a no-speech moment, not a miss: ready.
      state: rec.state === "wrong" && tries === 0 ? "ready" : rec.state,
      heard: typeof rec.heard === "string" ? rec.heard.slice(0, 200) : "",
      error: "",   // never persisted
      right: clampInt(rec.right, 0, queueIds.length, 0),
      missed,
      combo: clampInt(rec.combo, 0, 100000, 0),
      fresh: false,   // no entry animation on restore; mount() still auto-speaks a ready word
      _sig: sig, _at: rec.at, _gen: VS.sessions ? VS.sessions.generation() : 0,
    };
  }

  const MESSAGES = {
    "not-allowed": "Allow the microphone for this page to use Speak.",
    "service-not-allowed": "Allow the microphone for this page to use Speak.",
    "no-speech": "I didn't hear anything. Tap the mic and say the word.",
    "audio-capture": "No microphone found.",
    network: "Speech recognition needs a connection in this browser.",
  };

  function finish() {
    const next = VS.finishStep(s.scope, "speak");
    if (!s.missed.length && s.right) VS.celebrate?.notePerfect?.({ kind: "speak", count: s.right });
    return VS.ui.summary({
      title: s.missed.length ? "Speaking done" : "Every word said right",
      message: s.missed.length ? "Listen to these again, then try once more — slowly is fine." : "Your mouth knows these words now.",
      stats: [
        { value: s.right + " / " + s.words.length, label: "said right", tone: "good" },
        { value: s.missed.length, label: "to practise", tone: s.missed.length ? "bad" : "" },
      ],
      words: s.missed,
      actions: [
        next ? Object.assign({ primary: true }, next) : { href: s.scope.back, label: "Done", primary: true },
        { action: "restart", label: "Speak again" },
      ],
    });
  }

  VS.views.speak = {
    title: () => "Speak",

    start(p, opts) {
      const scope = VS.scope(p);
      const sig = VS.sessions ? VS.sessions.sigActivity("speak", p) : null;
      const fresh = !!(opts && opts.fresh);
      const ttlKind = scope && (scope.kind === "new" || scope.kind === "today") ? "daily" : "week";
      // (1) The live session, same route signature: resume as-is. A
      // finished round resumes to its summary; an empty deal is not a
      // session. The deal's own stamp (_at, never persisted) must still
      // be fresh enough for this scope. A mic left listening is settled
      // to the state its tries say, so a resurrected "listening" never
      // renders (the recognition callback itself is guarded by view and
      // word identity in listen() below, exactly as before).
      if (!fresh && sig && VS.sessions && s && s._sig === sig && s._gen === (VS.sessions ? VS.sessions.generation() : 0) && speakLive() &&
          VS.sessions.freshEnough({ at: s._at }, ttlKind)) {
        if (s.state === "listening") s.state = s.tries > 0 ? "wrong" : "ready";
        return;
      }
      // (2) The kv snapshot, deep-validated and fresh enough. A fresh
      // deal (Restart) deletes it first, so a stale snapshot can never
      // resurrect the round just replaced.
      if (sig && VS.sessions) {
        if (fresh) VS.sessions.delActivity(sig);
        else if (scope) {
          const rec = VS.sessions.getActivity(sig);
          if (rec) {
            const restored = VS.sessions.freshEnough(rec, ttlKind) ? restoreSpeak(rec, scope, sig) : null;
            if (restored) { s = restored; return; }
            VS.sessions.delActivity(sig);   // stale or invalid: discard, deal fresh below
          }
        }
      }
      // (3) A fresh deal, exactly as before sessions existed.
      s = { scope, words: scope ? VS.sessionWords(scope.words, VS.roundSize()) : [], index: 0,
            tries: 0, state: "ready", heard: "", error: "", right: 0, missed: [], combo: 0, fresh: true,
            _sig: sig, _at: Date.now(), _gen: VS.sessions ? VS.sessions.generation() : 0 };
      saveSpeak(false);   // debounced: the first attempt snapshots immediately anyway
    },

    leave() {
      VS.listen.stop();
      if (!s) return;
      // Settle a live "listening" (and a "right" awaiting Next, to keep()'s
      // preview in Write's sense) before saving: resume never resurrects
      // either. A recognition resolving after this is already refused by
      // listen()'s view+word guard when the learner went elsewhere; an
      // abort always resolves as no-speech, never a grade or a try.
      if (s.state === "listening") s.state = s.tries > 0 ? "wrong" : "ready";
      if (s.state === "right") saveSpeak(true, { index: s.index + 1, tries: 0, state: "ready", heard: "" });
      else saveSpeak(true);
    },

    render() {
      if (!VS.listen.supported) {
        // Off is one tap from here — not a trip to More settings → Study.
        if (VS.listen.available) return html`
          <div class="activity view-enter"><div class="empty">
            <h1>Speak practice is off</h1>
            <p>Say each word out loud and the app checks it. Your browser does the listening.</p>
            <div class="row empty-actions">
              <button class="btn btn-primary" type="button" data-action="speak-on">${icon("mic", "icon-sm")} Turn it on</button>
              <a class="btn btn-quiet" href="#/">Go back</a>
            </div></div></div>`;
        return VS.ui.emptyActivity("#/", "This browser can't listen. Speak works in Chrome, Edge and Safari.");
      }
      if (!s.scope || !s.words.length) return VS.ui.emptyActivity("#/", "There are no words to say.");
      if (s.index >= s.words.length) return html`<div class="activity">${finish()}</div>`;
      const w = s.words[s.index];
      const said = s.state === "right";
      const missed = s.state === "wrong";
      const speakFresh = !!s.fresh;
      const markup = html`
        <div class="activity">
          ${VS.ui.activityHead({ back: s.scope.back, title: "Speak", sub: s.scope.title, index: s.index, total: s.words.length, combo: s.combo })}
          <div class="activity-stage stage-center">
          <section class="speak study-surface${speakFresh ? " speak-fresh" : ""}" ${said ? "" : "data-no-lookup"}>
            ${(w.definition || w.sense) ? html`<p class="speak-def" lang="en">${w.definition || w.sense}</p>` : ""}
            <p class="speak-word" lang="en"><span class="mark">${w.word}</span></p>
            <div class="row speak-sound">${VS.ui.speakButton(w.word)}${VS.ui.ipa(w)}
              <button class="btn btn-quiet" type="button" data-action="slow">${icon("clock", "icon-sm")} Slower</button></div>
            ${VS.ui.soundTraps(w)}
            <button class="mic ${s.state === "listening" ? "is-listening" : ""}" type="button" data-action="listen"
                    aria-label="${s.state === "listening" ? "Listening — say the word" : "Tap and say the word"}" ${said ? VS.raw("disabled") : ""}>
              ${icon("mic", "icon-lg")}
            </button>
            <p class="speak-status" role="status">${
              s.state === "listening" ? "Listening… say the word."
              : said ? html`${icon("check", "icon-sm")} Clear — I heard “${s.heard}”.`
              : missed ? (s.heard ? html`I heard “${s.heard}”. ${s.tries < TRIES ? "Listen once more and try again." : "Listen to it again later."}` : MESSAGES[s.error] || "Couldn't hear that. Try again.")
              : "Tap the mic and say it."}</p>
          </section>
          <p class="hint speak-note">Your browser does the listening (Chrome and Edge use their online speech service). Turn Speak off in Settings.</p>
          </div>
          <div class="action-bar">
            ${said || s.tries >= TRIES
              ? html`<button class="btn btn-lg btn-primary" type="button" data-action="next" id="nextBtn">Next word <kbd>Enter</kbd></button>`
              : html`<button class="btn btn-lg" type="button" data-action="skip">Skip</button>
                     <button class="btn btn-lg btn-primary" type="button" data-action="listen">${icon("mic", "icon-sm")} Say it <kbd>Space</kbd></button>`}
          </div>
        </div>`;
      s.fresh = false;   // consumed once, after building the markup
      return markup;
    },

    mount() {
      const w = s && s.words[s.index];
      if (w && s.state === "ready" && s.tries === 0) VS.speech.auto(w.word);
    },

    actions: {
      "speak-on"() {
        VS.store.setSetting("speak", true);
        VS.views.speak.start(VS.app.params(), { fresh: true });   // as before: turning Speak on deals its round then
        VS.app.render();
      },
      slow() { VS.speech.say(VS.spellingOf(s.words[s.index]), null, 0.6); },
      async listen() {
        if (s.state === "listening") return;
        const w = s.words[s.index];
        s.state = "listening";
        VS.app.render();
        const r = await VS.listen.hear(w.word);
        if (VS.app.current() !== "speak" || s.words[s.index] !== w) return;    // left the screen meanwhile
        s.heard = r.heard;
        s.error = r.error;
        if (r.ok) {
          s.state = "right";
          s.right++; s.combo++;
          VS.store.grade(w.id, "good");
          // Preview past the word before its Next screen renders: a kill in
          // between lands on the next word, never a second grade. Live s
          // keeps state "right" (and its heard text) for that screen.
          saveSpeak(true, { index: s.index + 1, tries: 0, state: "ready", heard: "" });
          VS.sfx.play("right");
        } else if (r.error && !r.heard) {
          s.state = "wrong";                       // no speech / no mic: not a try
        } else {
          s.state = "wrong";
          s.tries++; s.combo = 0;
          VS.sfx.play("wrong");
          if (s.tries >= TRIES && !s.missed.includes(w)) s.missed.push(w);
          saveSpeak(true);   // tries spent (+ the missed list at the cap), before the render
        }
        VS.app.render();
      },
      skip() {
        const w = s.words[s.index];
        if (!s.missed.includes(w)) s.missed.push(w);
        this.next();
      },
      next() {
        s.index++; s.tries = 0; s.state = "ready"; s.heard = ""; s.error = ""; s.fresh = true;
        saveSpeak(true);   // the advance (a skip's missed entry rides along), before the render
        VS.app.render();
      },
      restart() { VS.views.speak.start(VS.app.params(), { fresh: true }); VS.app.render(); },
    },

    keys(e) {
      if (!s || s.index >= s.words.length) return;
      if (e.key === " ") { e.preventDefault(); if (s.state !== "right" && s.tries < TRIES) this.actions.listen(); }
      else if (e.key === "Enter" && (s.state === "right" || s.tries >= TRIES)) { e.preventDefault(); this.actions.next(); }
    },
  };
})();
