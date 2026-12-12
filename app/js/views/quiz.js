/* views/quiz.js — a round of mixed multiple-choice questions (Settings → Round size).
   Four question types test the word from different sides:
     meaning  → pick the word for a definition
     wordmean → pick the definition for the English word
     gap      → pick the word missing from its example sentence
     listen   → hear the word, pick its definition
   After every answer the full word is shown, so a mistake becomes a
   mini-lesson instead of just a red mark.

   Session persistence (core/sessions.js): the dealt questions (target,
   type, field and option ids in dealt order), the picked answer with
   its counters, and the wrong list are snapshotted by route signature
   in the kv store and rebuilt here from VS.byId — a refresh on the
   feedback shows the same feedback without re-grading. Restart and
   Retry delete the snapshot and deal fresh. */
(function () {
  "use strict";
  const { html, icon } = VS;
    // "listen" needs the browser's voices; without them it falls back to "wordmean".
  const TYPES = ["meaning", "wordmean", "gap", "listen"];
  const LABELS = {
    meaning: "Which word matches this meaning?",
    wordmean: "What does this word mean?",
    gap: "Which word completes the sentence?",
    listen: "Listen. What does this word mean?",
  };

  /* Spoken outcomes go to the sr-only live region, written after the
     render that rebuilds it (the Match pattern). The visible feedback
     panel carries no live role — it would announce word-by-word chat. */
  function announce(text) {
    const el = VS.$("#quizLive");
    if (!el) return;
    el.textContent = "";
    requestAnimationFrame(() => { el.textContent = text; });
  }

  let s = null;   // { scope, questions, index, picked, right, wrong: [] }

  /* Session snapshots are ids and scalars only (core/sessions.js owns
     the store); start() rebuilds word objects from VS.byId. Deep
     validation runs before a single restored question renders: any
     missing target or option id invalidates the whole record (a quiz
     with a vanished answer is not the quiz that was dealt); the wrong
     list only feeds the summary, so stale ids there are pruned. */
  const plainObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const clampInt = (v, lo, hi, fallback) => {
    const n = typeof v === "number" && isFinite(v) ? Math.floor(v) : fallback;
    return Math.min(hi, Math.max(lo, n));
  };
  const wordExists = (id) => !!(VS.byId && Object.prototype.hasOwnProperty.call(VS.byId, id) && VS.byId[id]);
  function quizRecord() {
    return {
      kind: "quiz",
      questions: s.questions.map((q) => ({ id: q.w.id, type: q.type, field: q.field, optionIds: q.options.map((o) => o.id) })),
      index: s.index,
      pickedId: s.picked || null,
      right: s.right,
      wrongIds: s.wrong.map((w) => w.id),
      combo: s.combo,
    };
  }
  function saveQuiz(now) {
    if (VS.sessions && s && s._gen !== VS.sessions.generation()) return;   // pre-purge session: never resurrect its snapshot (T11)
    if (!VS.sessions || !s || !s._sig || !s.questions.length) return;   // an empty deal is not a session
    VS.sessions.setActivity(s._sig, quizRecord(), now ? { now: true } : undefined);
  }
  /* Is the live session worth resuming as-is? Mid-round, or finished
     (restoring to the summary is decision 8); an empty deal is not a
     round. Deleting a word does not reload, so a live session can hold
     a deleted word object: never resume one — fall through to the kv
     snapshot, which whole-invalidates on a missing id, then fresh. */
  function quizLive() {
    if (!s || !s.questions || !s.questions.length) return false;
    return s.questions.every((q) => q && q.w && wordExists(q.w.id) &&
      Array.isArray(q.options) && q.options.every((o) => o && wordExists(o.id)));
  }
  function restoreQuiz(rec, scope, sig) {
    if (!plainObj(rec) || rec.kind !== "quiz") return null;
    if (!Array.isArray(rec.questions) || !rec.questions.length) return null;
    const migrated = [];
    for (const q of rec.questions) {
      if (!plainObj(q) || typeof q.id !== "string" || !wordExists(q.id)) return null;
      // Legacy rounds: the arabic-prompt type becomes a meaning question, the
      // english type becomes wordmean, and the arabic option field becomes
      // the definition field (wordmean/listen options are now definitions).
      // (Pre-2026-12-10 shape; drop this mapping once those snapshots age out.)
      const type = q.type === "arabic" ? "meaning" : q.type === "english" ? "wordmean" : q.type;
      const field = q.field === "arabic" ? "definition" : q.field;
      if (!TYPES.includes(type) || (field !== "word" && field !== "definition")) return null;
      if (!Array.isArray(q.optionIds) || q.optionIds.length < 2) return null;
      if (q.optionIds.some((id) => typeof id !== "string" || !wordExists(id))) return null;
      if (!q.optionIds.includes(q.id)) return null;
      // The live word must still be viable for its dealt type — a word
      // edited since the deal (example gone, definition cleared) would
      // crash or mislead the prompt, so the whole record goes. Meaning,
      // wordmean and listen all ask with the English definition; wordmean
      // and listen also need every dealt option to still carry one.
      const w = VS.byId[q.id];
      if (type === "gap" && !VS.findInExample(w)) return null;
      if ((type === "meaning" || type === "wordmean" || type === "listen") && !w.definition) return null;
      if ((type === "wordmean" || type === "listen") && q.optionIds.some((id) => !VS.byId[id].definition)) return null;
      migrated.push({ id: q.id, type, field, optionIds: q.optionIds });
    }
    const index = clampInt(rec.index, 0, rec.questions.length, 0);
    const pickedId = rec.pickedId === undefined ? null : rec.pickedId;
    if (pickedId !== null &&
        (typeof pickedId !== "string" || index >= rec.questions.length ||
         !rec.questions[index].optionIds.includes(pickedId))) return null;
    const inQuestions = new Set(rec.questions.map((q) => q.id));   // wrong ids never outlive the round's own words
    const wrong = [];
    const seenWrong = new Set();
    if (Array.isArray(rec.wrongIds)) rec.wrongIds.forEach((id) => {
      if (typeof id === "string" && inQuestions.has(id) && !seenWrong.has(id)) { seenWrong.add(id); wrong.push(VS.byId[id]); }
    });
    return {
      scope,
      questions: migrated.map((q) => ({ w: VS.byId[q.id], type: q.type, field: q.field, options: q.optionIds.map((id) => VS.byId[id]) })),
      index,
      picked: pickedId,
      settled: true, settleTimer: null, fresh: false,
      right: clampInt(rec.right, 0, index + (pickedId ? 1 : 0), 0),
      wrong,
      combo: clampInt(rec.combo, 0, 100000, 0),
      _sig: sig, _at: rec.at, _gen: VS.sessions ? VS.sessions.generation() : 0,
    };
  }

  /* A question needs something to ask about (a definition or a sentence
     with the word) and at least two answers. A word that's still being
     auto-filled may have neither yet: it falls back, or is skipped.
     Fallbacks: gap → meaning (no example); meaning → gap (no definition
     but an example) or skip; listen → wordmean (no sound support);
     wordmean/listen need the target's definition and at least two
     definition-bearing options, else they fall back to meaning/gap/skip.
     The option field is never "arabic": wordmean/listen options are the
     candidates' English definitions. VS.distractors already skips words
     lacking the field's value (practice.js), and the filter below keeps
     that guarantee explicit. */
  function makeQuestion(w, type) {
    if (type === "gap" && !VS.findInExample(w)) type = "meaning";
    if (type === "listen" && !(VS.speech.supported && VS.store.settings().sound)) type = "wordmean";
    if ((type === "wordmean" || type === "listen") && !w.definition) type = "meaning";
    if (type === "meaning" && !w.definition) type = VS.findInExample(w) ? "gap" : "";
    if (!type) return null;
    if (type === "wordmean" || type === "listen") {
      const field = "definition";
      const options = [w].concat(VS.distractors(w, field, 3)).filter((o) => o.definition);
      if (options.length < 2) return makeQuestion(w, w.definition ? "meaning" : VS.findInExample(w) ? "gap" : "");
      return { w, type, field, options: VS.shuffle(options) };
    }
    const field = "word";
    const options = VS.shuffle([w].concat(VS.distractors(w, field, 3)));
    return options.length < 2 ? null : { w, type, field, options };
  }

  /* Fill the gap: every option in the form the sentence needs. "I was ___ by the
     news" with relieved / suggest / improve gives the answer away by its -ed;
     relieved / suggested / improved makes the learner think about meaning. */
  function formKind(answer, base) {
    const a = answer.toLowerCase(), b = base.toLowerCase();
    if (a === b) return "";
    if (/ing$/.test(a)) return "ing";
    if ((VS.IRREGULAR[b] || []).includes(a) || /ed$/.test(a)) return "ed";
    if (/s$/.test(a)) return "s";
    return "";
  }
  function inForm(word, kind) {
    if (!kind || /\s/.test(word)) return word;
    const w = word.toLowerCase();
    const cvc = /^[^aeiou]*[aeiou][bdgmnprt]$/.test(w) && w.length <= 4;            // stop → stopped, plan → planning
    if (kind === "ed") return (VS.IRREGULAR[w] || [])[0] || (/e$/.test(w) ? w + "d" : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + "ied" : cvc ? w + w.slice(-1) + "ed" : w + "ed");
    if (kind === "ing") return /ie$/.test(w) ? w.slice(0, -2) + "ying" : /[^aeiou]e$/.test(w) ? w.slice(0, -1) + "ing" : cvc ? w + w.slice(-1) + "ing" : w + "ing";
    return /(s|x|z|ch|sh)$/.test(w) ? w + "es" : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + "ies" : w + "s";
  }
  function optionText(q, o) {
    if (q.type !== "gap") return o[q.field];
    const hit = VS.findInExample(q.w);
    if (o.id === q.w.id) return hit ? hit.answer.toLowerCase() : o.word;
    return hit ? inForm(o.word, formKind(hit.answer, q.w.word)) : o.word;
  }

  /* The word being asked about, with its sense quiet underneath — the
     same two-line entry the Match tiles use, never a bracketed tail. */
  function promptWord(w) {
    const sense = VS.ui.senseOf(w);
    return html`<span class="q-word-text"><span class="q-word" lang="en">${VS.cap(w.word)}</span>${sense ? html`<span class="q-sense">${sense.toLowerCase().replace(/\bi\b/g, "I")}</span>` : ""}</span>`;
  }

  function promptMarkup(q) {
    const w = q.w;
    switch (q.type) {
      case "wordmean":
        return html`<p class="q-label">What does this word mean?</p>
          <div class="row q-word-row">${promptWord(w)}${VS.ui.speakButton(w.word)}</div>`;
      case "listen":
        return html`<p class="q-label">Listen. What does this word mean?</p>
          <div class="row q-word-row">
            <button class="speak-btn speak-xl" type="button" data-action="speak" data-say="${w.word}" aria-label="Tap to hear it again — play the word">${icon("headphones", "icon-lg")}</button>
            ${s.picked ? promptWord(w) : html`<p class="hint">Tap to hear it again</p>`}
          </div>
          ${s.picked ? "" : html`<button class="link-btn q-no-listen" type="button" data-action="no-listen">Can't listen now? Read the questions instead</button>`}`;
      case "gap": {
        const hit = VS.findInExample(w);
        // Belt-and-braces (restore validates viability): a live edit must never crash the render.
        if (!hit) return html`<p class="q-label">Which word matches this meaning?</p><p class="q-def">${w.definition}</p>`;
        return html`<p class="q-label">Which word completes the sentence?</p>
          <p class="q-sentence">${hit.before}${s.picked ? html`<mark class="mark">${hit.answer}</mark>` : html`<span class="gap"><span class="sr-only">blank</span></span>`}${hit.after}</p>`;
      }
      default:
        return html`<p class="q-label">Which word matches this meaning?</p><p class="q-def">${w.definition}</p>`;
    }
  }

  function optionMarkup(q, o, i) {
    const value = optionText(q, o);
    let state = "", mark = "";
    if (s.picked) {
      if (o.id === q.w.id) { state = "is-right"; mark = icon("check", "icon-sm"); }
      else if (o.id === s.picked) { state = "is-wrong"; mark = icon("x", "icon-sm"); }
    }
    // Meaning/gap options are words (with their sense under); wordmean and
    // listen options are whole definitions, rendered as the option text.
    const isDef = q.field === "definition";
    const sense = !isDef && o.sense ? o.sense.toLowerCase().replace(/\bi\b/g, "I") : "";
    const stateTxt = state === "is-right" ? ", correct" : state === "is-wrong" ? ", you chose this" : "";
    const label = `Option ${"ABCD"[i]} (${i + 1}): ${value}${sense ? " (" + sense + ")" : ""}${stateTxt}`;
    return html`
      <button class="option ${state} ${s.settled && state ? 'is-settled' : ''}" type="button" data-action="pick" data-id="${o.id}" ${s.picked ? "disabled" : ""}
        aria-label="${label}">
        <kbd class="opt-key"><span class="opt-letter">${"ABCD"[i]}</span><span class="opt-num">${i + 1}</span></kbd>
        <span class="opt-label"><span class="opt-word" lang="en">${value}</span>${sense ? html`<span class="opt-sense">${sense}</span>` : ""}</span>
        <span class="opt-mark" aria-hidden="true">${mark}</span>
      </button>`;
  }

  /* The teaching after an answer: a margin note ruled across the desk,
     not a floating panel — the correct word first, then the definition
     and its sentence, then what was chosen. Spell keeps the boxed
     .feedback inside its card; Quiz is out on the open desk, so it gets
     .feedback-quiz. */
  function feedback(q) {
    const ok = s.picked === q.w.id;
    const w = q.w;
    return html`
      <div class="feedback feedback-quiz ${ok ? "is-right" : "is-wrong"} ${s.settled ? "is-settled" : ""}">
        <div class="feedback-quiz-head">
          <p class="feedback-title">${icon(ok ? "check" : "x", "icon-sm")}<span>${ok ? "Correct" : "Not quite"}</span></p>
          <div class="row"><b class="feedback-word" lang="en">${VS.cap(w.word)}</b>${VS.ui.speakButton(w.word)}${VS.ui.ipa(w)}</div>
        </div>
        ${w.definition ? html`<p class="feedback-def">${w.definition}</p>` : ""}
        ${w.example ? html`<p class="feedback-example">${VS.ui.quote(w)}</p>` : ""}
        ${ok ? "" : picked(VS.byId[s.picked])}
        ${VS.ui.usage(w, 1, "feedback-usage")}
      </div>`;
  }

  /* A wrong pick is a word too: name it on its own ruled lines — the
     word, then its short definition — so the difference itself is
     learned ("actually" ≠ "eventually"). */
  function picked(o) {
    if (!o) return "";
    return html`
      <div class="feedback-picked">
        <p class="feedback-picked-label">${icon("x", "icon-sm")}<span>You chose</span></p>
        <p class="feedback-picked-word"><bdi class="feedback-picked-name" lang="en" dir="ltr">${VS.cap(o.word)}</bdi></p>
        ${o.definition ? html`<p class="feedback-picked-def">${VS.ui.shortDef(o.definition)}</p>` : ""}
      </div>`;
  }
  /* One-line definitions come from VS.ui.shortDef (views/shared.js). */

  function finish() {
    const mode = "quiz";
    const next = VS.finishStep(s.scope, mode);
    const total = s.questions.length;
    const pct = Math.round((s.right / total) * 100);
    if (pct === 100) VS.celebrate?.notePerfect?.({ kind: "quiz", count: total });
    return VS.ui.summary({
      title: pct === 100 ? "Perfect score" : pct >= 70 ? "Well done" : "Keep going",
      message: s.wrong.length
        ? "The words you missed are scheduled for recall tomorrow."
        : "Every answer was right.",
      stats: [
        { value: s.right + " / " + total, label: "correct", tone: "good" },
        { value: pct + "%", label: "score" },
        { value: s.wrong.length, label: "to review", tone: s.wrong.length ? "bad" : "" },
      ],
      words: s.wrong,
      actions: [
        next ? Object.assign({ primary: true }, next) : { href: s.scope.back, label: "Done", primary: true },
        s.wrong.length ? { action: "retry", label: "Practise these" } : null,
        { action: "restart", label: "New quiz" },
      ],
    });
  }

  VS.views.quiz = {
    title: () => "Quiz",

    /** `only` (optional): quiz exactly these words — used by "Practise mistakes".
        `opts.fresh` (Restart) and any `only` (Retry) always deal fresh:
        resume is only for a plain entry on the same route. */
    start(p, only, opts) {
      const scope = VS.scope(p);
      const sig = VS.sessions ? VS.sessions.sigActivity("quiz", p) : null;
      const fresh = !!(opts && opts.fresh) || !!only;
      const ttlKind = scope && (scope.kind === "new" || scope.kind === "today") ? "daily" : "week";
      // (1) The live session, same route signature: resume as-is,
      // transients sanitized — a pending settle must not fire into the
      // resumed round. A finished round resumes to its summary. The
      // deal's own stamp (_at, never persisted) must still be fresh
      // enough for this scope.
      if (!fresh && sig && VS.sessions && s && s._sig === sig && s._gen === (VS.sessions ? VS.sessions.generation() : 0) && quizLive() &&
          VS.sessions.freshEnough({ at: s._at }, ttlKind)) {
        clearTimeout(s.settleTimer);
        s.settleTimer = null;
        s.settled = true;
        return;
      }
      if (s) clearTimeout(s.settleTimer);   // a replaced session's timer must not mutate the new one
      // (2) The kv snapshot, deep-validated and fresh enough. A fresh
      // deal (Restart, or Retry's `only`) deletes it first, so a stale
      // snapshot can never resurrect the round just replaced.
      if (sig && VS.sessions) {
        if (fresh) VS.sessions.delActivity(sig);
        else if (scope) {
          const rec = VS.sessions.getActivity(sig);
          if (rec) {
            const restored = VS.sessions.freshEnough(rec, ttlKind) ? restoreQuiz(rec, scope, sig) : null;
            if (restored) { s = restored; return; }
            VS.sessions.delActivity(sig);   // stale or invalid: discard, deal fresh below
          }
        }
      }
      // (3) A fresh deal, exactly as before sessions existed.
      const words = only || (scope ? VS.sessionWords(scope.words, VS.roundSize()) : []);
      // Sanitize the stored quiz types at deal time (never by rewriting the
      // stored setting): legacy "english" deals as wordmean, legacy "arabic"
      // and anything unknown drop out; an empty result deals meaning+gap.
      const rawTypes = VS.store.settings().quizTypes;
      const mappedTypes = (Array.isArray(rawTypes) ? rawTypes : TYPES).map((t) => t === "english" ? "wordmean" : t);
      const chosen = TYPES.filter((t) => mappedTypes.includes(t));
      if (!chosen.length) chosen.push("meaning", "gap");
      s = { scope, index: 0, picked: null, right: 0, wrong: [], combo: 0, fresh: true, settled: false, settleTimer: null,
            _sig: sig, _at: Date.now(), _gen: VS.sessions ? VS.sessions.generation() : 0,
            questions: words.map((w, i) => makeQuestion(w, chosen[i % chosen.length])).filter(Boolean) };
      s.questions = VS.shuffle(s.questions);
      // Never open on a listening question: the learner may be on a bus.
      // They meet audio once they are already in the round.
      const first = s.questions.findIndex((q) => q.type !== "listen");
      if (first > 0) [s.questions[0], s.questions[first]] = [s.questions[first], s.questions[0]];
      saveQuiz(false);   // debounced: the first pick snapshots immediately anyway
    },

    leave() {
      if (!s) return;
      clearTimeout(s.settleTimer);
      s.settleTimer = null;
      saveQuiz(true);
    },

    render() {
      if (!s.scope || !s.questions.length) {
        return VS.ui.emptyActivity("#/", VS.allWords().length < 2
          ? "A quiz needs at least two words in your library. Add another one."
          : s.scope && !s.scope.words.length
            ? (s.scope.kind === "tricky" ? "No tricky words — nothing you keep missing. Well done."
              : "No words in this list. Choose other words, or loosen a filter.")
            : "These words have no meaning yet — wait for auto-fill, or add it in your words.");
      }
      if (s.index >= s.questions.length) return html`<div class="activity">${finish()}</div>`;
      const q = s.questions[s.index];
      const e = VS.store.word(q.w.id) || {};
      return html`
        <div class="activity pd-desk">
          ${VS.ui.activityHead({ back: s.scope.back, title: "Quiz", sub: s.scope.title, index: s.index, total: s.questions.length, combo: s.combo })}
          <div class="activity-stage ${s.picked ? "" : "q-fresh"}">
            <p class="sr-only" aria-live="polite" aria-atomic="true" id="quizLive"></p>
            <div class="pd-layout"><div class="pd-main"><section class="question study-surface" ${s.picked ? "" : "data-no-lookup"}>
              ${promptMarkup(q)}
              <div class="options ${s.picked ? "is-resolved" : ""}" role="group" aria-label="Answers" ${s.picked ? "" : html`aria-describedby="quizKeys"`}>${q.options.map((o, i) => optionMarkup(q, o, i))}</div>
              ${s.picked ? "" : html`<p class="sr-only" id="quizKeys">Press 1 to 4 to answer, or Tab and Enter. After you answer, press Enter for the next question.</p>`}
            </section>${s.picked ? feedback(q) : ""}</div><aside class="pd-side"><div class="pd-side-inner"><div class="pd-side-sec"><p class="pd-side-title">Where this word stands</p>${VS.ui.ruler(e.box || 0)}</div><div class="pd-side-sec"><p class="pd-side-title">This round</p><div class="pd-rows"><div class="pd-row"><span>Right</span><b>${s.right}</b></div><div class="pd-row"><span>To review</span><b>${s.wrong.length}</b></div></div></div></div></aside></div>
          </div>
          ${s.picked ? html`<div class="action-bar"><button class="btn btn-lg btn-primary" type="button" data-action="next" id="nextBtn">
            ${s.index + 1 < s.questions.length ? "Next question" : "See results"} <kbd>Enter</kbd></button></div>` : ""}
        </div>`;
    },

    mount() {
      const q = s && s.questions[s.index];
      if (!q || !s) return;
      const fresh = !!s.fresh;
      s.fresh = false;
      // The listening word plays once, when its question arrives — not on
      // every re-render while it waits for an answer.
      if (q.type === "listen" && !s.picked && fresh) VS.speech.say(q.w.word);
      if (s.picked) {
        const next = VS.$("#nextBtn");
        if (next) next.focus({ preventScroll: true });
        // On a phone the fixed Next bar would cover the feedback's first
        // lines; bring the note to the top instead. Desktop keeps the
        // prompt, the marked answer and the explanation in view as they
        // are — no auto-scroll there.
        if (matchMedia("(max-width: 599px)").matches) {
          const fb = VS.$(".feedback");
          if (fb) fb.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        }
      } else if (fresh) {
        // A new question starts at its first option, announced — focus
        // must never fall back to the page top (and the Leave link) here.
        const first = VS.$(".option:not(:disabled)");
        if (first) first.focus({ preventScroll: true });
        announce("Question " + (s.index + 1) + " of " + s.questions.length + ". " + LABELS[q.type]);
      }
    },

    actions: {
      pick(el) {
        if (s.picked) return;
        const q = s.questions[s.index];
        s.picked = el.dataset.id;
        const ok = s.picked === q.w.id;
        s.settled = false;
        clearTimeout(s.settleTimer);
        VS.store.grade(q.w.id, ok ? "good" : "again");
        if (ok) { s.right++; s.combo++; } else { s.wrong.push(q.w); s.combo = 0; }
        VS.sfx.play(ok ? "right" : "wrong");
        saveQuiz(true);   // pickedId + counters atomic, before the feedback render: a kill here cannot re-grade
        VS.app.render();
        const o = VS.byId[s.picked];
        const means = q.w.definition ? " It means: " + VS.ui.shortDef(q.w.definition) : "";
        const message = ok
          ? "Correct — " + VS.cap(q.w.word) + "." + means
          : "Not quite — " + VS.cap(q.w.word) + "." + means + " You chose " + (o ? VS.cap(o.word) : "") + ".";
        announce(message);
        if (ok) VS.speech.auto(q.w.word);
        /* The pop/shake play once, then the state settles (the Match
           rule): the right option quiets to ink, and re-renders after
           this beat replay nothing. Re-announce after the rebuild. */
        s.settleTimer = setTimeout(() => {
          s.settled = true;
          if (VS.app.current() === "quiz") {
            VS.app.render();
            announce(message);
          }
        }, 360);
      },
      next() {
        s.index++; s.picked = null; s.fresh = true; s.settled = false; clearTimeout(s.settleTimer);
        saveQuiz(true);   // the advance, before the render lands on the next question
        VS.app.render(); window.scrollTo({ top: 0 });
      },
      // No headphones on the metro: this round's listening questions become reading ones.
      "no-listen"() {
        for (let i = s.index; i < s.questions.length; i++) {
          if (s.questions[i].type === "listen") s.questions[i] = makeQuestion(s.questions[i].w, "wordmean") || s.questions[i];
        }
        saveQuiz(true);   // the converted questions themselves are the snapshot — no separate flag to drift
        VS.app.render();
        const first = VS.$(".option:not(:disabled)");
        if (first) first.focus({ preventScroll: true });
        const q = s.questions[s.index];
        announce("Listening is off. Question " + (s.index + 1) + " of " + s.questions.length + ". " + LABELS[q.type]);
      },
      restart() { VS.views.quiz.start(VS.app.params(), null, { fresh: true }); VS.app.render(); },
      retry() { VS.views.quiz.start(VS.app.params(), VS.shuffle(s.wrong)); VS.app.render(); },
    },

    keys(e) {
      if (!s || s.index >= s.questions.length) return;
      const q = s.questions[s.index];
      const n = parseInt(e.key, 10);
      if (!s.picked && n >= 1 && n <= q.options.length) this.actions.pick({ dataset: { id: q.options[n - 1].id } });
      else if (s.picked && e.key === "Enter" && document.activeElement.id !== "nextBtn") {
        /* Enter on a link or control does that control's job — it must
           never also advance the question (Leave included). */
        const ae = document.activeElement;
        if (ae && ae.closest && ae.closest("a, button, input, select, textarea")) return;
        e.preventDefault(); this.actions.next();
      }
    },
  };
})();
