/* views/recall.js — Active recall: the heart of the app.
   ------------------------------------------------------------------
   Recognising a word ("oh, I've seen that") is easy and fades fast.
   Producing it from its meaning is what builds memory. So recall
   shows the *meaning* and asks for the *word*:

     1. Read the Arabic meaning and the definition.
     2. Say or type the English word — from memory. Stuck? A hint gives
        the first letter, then a few more (and similar words).
     3. Reveal, compare, and grade yourself honestly:
          Forgot  → back to box 1, due tomorrow
          Got it  → up one box (waits longer)
          Easy    → up two boxes (not offered after a hint)
   Typing is optional; when you type, the app checks it for you, shows
   the letters you missed, and suggests the honest grade: a one-letter
   slip is "Almost" (you remembered the word), a different word is
   "Forgot". Undo takes back a mis-tapped grade.
   ------------------------------------------------------------------ */
(function () {
  "use strict";
  const { html, icon } = VS;

  // Many due words? Recall them in batches so a session always has an end.
  const RECALL_BATCH = 50;
  const MAX_HINTS = 2;

  const WAIT_DAYS = [0, 1, 3, 7, 14, 30, 60];   // core/store.js: the wait for each box
  let s = null;   // { scope, queue, cues, index, revealed, typed, verdict, hints, results: Map(id → grade), undo }

  /* Two ways to ask, mixed at random: from the meaning, or from a sentence
     with a gap. Retrieving a word through different cues builds more paths
     back to it — that is what makes it last. The learner's own sentences
     come first: where they met the word, or one they wrote (Use it). */
  function pickCue(w) {
    // Sentences kept against a warning ("Keep it anyway") are never a cue: a mistake repeated is a mistake learned.
    const own = (w.mine || []).filter((t) => !VS.sentenceUnsure(w, t))
      .concat(w.context ? [w.context] : []).filter((t) => VS.findIn(w, t));
    if (own.length && Math.random() < 0.7) {
      const text = own[Math.floor(Math.random() * own.length)];
      return { style: "gap", text, own: w.mine.includes(text) ? "Your sentence" : "Where you met it" };
    }
    if (VS.findInExample(w) && (Math.random() < 0.5 || !w.definition)) return { style: "gap", text: w.example, own: "" };
    // Recall is English (the Arabic belongs to Learn): the definition is the question.
    // Only a word with no definition and no sentence falls back to its Arabic.
    return { style: w.definition ? "meaning" : "arabic", text: "", own: "" };
  }


  /** "7 letters" — or "4 + 3 letters" for a phrase — so the blank is never a blind guess. */
  function letterCount(w) {
    const parts = VS.spellingOf(w).split(/\s+/).filter(Boolean).map((p) => p.replace(/[^A-Za-z]/g, "").length);
    return parts.length > 1 ? parts.join(" + ") + " letters" : parts[0] + " letters";
  }

  function gapText(w) {
    const hit = VS.findIn(w, s.cues[s.index].text);
    return s.revealed ? html`${hit.before}<mark class="mark">${hit.answer}</mark>${hit.after}`
                      : html`${hit.before}<span class="gap"><span class="sr-only">blank</span></span>${hit.after}`;
  }

  /* Hint 1: the first letter and the length. Hint 2: a third of the word.
     Similar words come with the first hint: another way in to the meaning. */
  function hintMarkup(w) {
    if (!s.hints || s.revealed) return "";
    const word = VS.spellingOf(w);
    const shown = s.hints === 1 ? 1 : Math.max(2, Math.ceil(word.replace(/\s/g, "").length / 3));
    let n = 0;
    const letters = [...word].map((ch) => {
      if (ch === " ") return html`<span class="hint-space"></span>`;
      n++;
      return n <= shown ? html`<b>${ch}</b>` : html`<span class="hint-blank">_</span>`;
    });
    return html`
      <div class="recall-hint view-enter">
        <p class="recall-hint-letters" aria-label="Starts with ${word.slice(0, shown)}, ${word.replace(/\s/g, "").length} letters">${letters}</p>
        ${VS.ui.similar(w)}
      </div>`;
  }

  function verdictMarkup(w) {
    if (!s.verdict) return "";
    if (s.verdict === "right") return html`<p class="verdict is-right">${icon("check", "icon-sm")} You typed it right.${s.arabicKeys ? html` <span class="hint">(Your keyboard was in Arabic — switch it to English next time.)</span>` : ""}</p>`;
    if (s.verdict === "form") return html`<p class="verdict is-right">${icon("check", "icon-sm")} Right — “${s.typed}” is a form of “${w.word}”.</p>`;
    return html`
      <div class="verdict is-${s.verdict}">
        <p>${s.verdict === "almost" ? html`<b>Almost.</b> You typed <del class="pen-wrong">${s.typed}</del> — one slip, marked below.` : html`You typed <del class="pen-wrong">${s.typed}</del>. The letters you missed are marked below.`}</p>
      </div>`;
  }

  function prompt(w) {
    const cue = s.cues[s.index];
    const gap = cue.style === "gap";
    const enterDir = s.enterDir || "";
    const fresh = (!s.revealed && !s.hints) || enterDir ? `recall-fresh${enterDir ? " " + enterDir : ""}` : "";
    const markup = html`
      <article class="recall study-surface ${fresh}">
        <div class="row recall-badges">${VS.ui.levelBadge(w)}<span class="badge">${w.type}</span>
          ${w.tags.length ? html`<span class="hint recall-from">#${w.tags.join(" #")}</span>` : ""}</div>
        ${gap
          ? html`<p class="q-label">${cue.own ? html`${icon(cue.own === "Your sentence" ? "pen" : "bulb", "icon-sm")} ${cue.own} — which word fits?` : "Which word fits the sentence?"}
                   <span class="recall-len">${letterCount(w)}</span></p>
                 <p class="recall-gap">${gapText(w)}</p>
                 ${w.definition ? html`<p class="recall-clue"><span>Meaning</span>${w.definition}</p>` : ""}`
          : cue.style === "meaning"
            ? html`<p class="q-label">Which English word means… <span class="recall-len">${letterCount(w)}</span></p>
                 <p class="recall-def recall-def-q">${w.definition}</p>`
            : html`<p class="q-label">Which English word means… <span class="recall-len">${letterCount(w)}</span></p>
                 <p class="recall-ar" lang="ar" dir="rtl">${w.arabic}</p>`}
        ${w.sense ? html`<p class="hint">Sense: ${w.sense}</p>` : ""}
        ${hintMarkup(w)}

        ${s.revealed
          ? html`
            <div class="recall-answer view-enter">
              ${verdictMarkup(w)}
              <div class="row">
                <p class="recall-word" lang="en"><span class="mark">${s.verdict === "almost" || s.verdict === "wrong"
                  // The word once, with the slip marked inside it — not a diff and then the word again.
                  ? html`<span class="spell-diff" aria-label="Correct spelling: ${w.word}">${VS.ui.letters(s.typed, VS.spellingOf(w))}</span>`
                  : VS.cap(w.word)}</span></p>
                ${VS.ui.speakButton(w.word)}
              </div>
              ${VS.ui.ipa(w)}
              ${!gap && w.example ? html`<p class="recall-example">${VS.ui.quote(w)}</p>` : ""}
              ${VS.ui.similar(w)}
              ${VS.ui.usage(w, 1)}
            </div>`
          : html`
            <form class="recall-form" data-form="reveal" autocomplete="off">
              <label class="field">
                <span class="sr-only">Type the English word (optional)</span>
                <input dir="auto" id="recallInput" type="text" value="${s.draft || ""}" placeholder="Type the word… (optional)" spellcheck="false" autocapitalize="off" autocorrect="off"/>
              </label>
            </form>`}
      </article>`;
    s.enterDir = "";   // consumed once, after building the markup
    return markup;
  }

  /** The honest grade for what was typed: the button that Enter presses. */
  const suggested = () => (s.verdict === "wrong" ? "again" : "good");

  /* The same two answers on every card: Forgot · Got it ("Easy" stays on the 3 key
     for people who know it — one less choice for everyone else). A word typed right
     needs no second decision: one Continue, and a quiet way to say it was luck. */
  function gradeBar() {
    if (s.verdict === "right" || s.verdict === "form") return html`
      <button class="btn btn-lg btn-quiet" type="button" data-action="grade" data-grade="again">Actually, I forgot <kbd>1</kbd></button>
      <button class="btn btn-lg btn-primary is-suggested" type="button" data-action="grade" data-grade="good" id="suggestedGrade">${icon("check", "icon-sm")} Continue <kbd>Enter</kbd></button>`;
    const pick = suggested();
    const btn = (grade, tone, label, key) => html`
      <button class="${["btn btn-lg", tone, pick === grade ? "is-suggested" : ""].join(" ")}" type="button" data-action="grade" data-grade="${grade}"
        ${pick === grade ? VS.raw('id="suggestedGrade"') : ""}>${label} <kbd>${key}</kbd></button>`;
    return html`
      ${btn("again", "btn-bad", "Forgot", "1")}
      ${btn("good", "btn-good", "Got it", "2")}`;
  }

  function finish() {
    const counts = { again: 0, good: 0, easy: 0 };
    s.results.forEach((g) => counts[g]++);
    const forgot = [...s.results].filter(([, g]) => g === "again").map(([id]) => VS.byId[id]).filter(Boolean);
    if (!counts.again) VS.celebrate?.notePerfect?.({ kind: "recall", count: s.results.size });
    const next = VS.store.nextReview();
    const due = VS.store.totals().due;
    // The end names what moved: each word remembered, and when it comes back (peak-end).
    const moved = [...s.results].filter(([, g]) => g !== "again").map(([id]) => VS.byId[id]).filter(Boolean)
      .map((w) => ({ id: w.id, word: w.word, box: VS.store.word(w.id).box, when: VS.ui.whenText(VS.store.word(w.id).due) }));
    // One teacher's line for the end (V4.3, peak-end): the word that came back
    // after the longest gap. Only said when it is true and worth saying (3+ days).
    const star = moved.filter((m) => s.gaps && s.gaps.has(m.id))
      .sort((a, b) => s.gaps.get(b.id) - s.gaps.get(a.id))[0];
    const gap = star ? s.gaps.get(star.id) : 0;
    const teacher = gap >= 3
      ? html`<mark class="mark" lang="en">${VS.cap(star.word)}</mark> came back after ${gap} days — ${star.box >= 4 ? "it's yours now." : "it's sticking."}`
      : "";
    if (s.scope.kind === "quick") return VS.ui.summary({
      title: "Five minutes, well spent",
      message: due ? html`${VS.plural(due, "word")} still due today — finish them when you have more time.` : "Nothing else is due today.",
      stats: [
        { value: s.results.size, label: "words" },
        { value: counts.good + counts.easy, label: "remembered", tone: "good" },
        { value: counts.again, label: "forgot", tone: "bad" },
      ],
      words: forgot,
      moved,
      teacher,
      actions: [due ? { href: "#/recall", label: "Recall the rest", primary: true } : { href: s.scope.back, label: "Done", primary: true },
                due ? { href: s.scope.back, label: "Stop for now" } : null],
    });
    return VS.ui.summary({
      title: counts.again ? "Recall done" : "Every word came back",
      message: next
        ? html`Next recall: ${VS.plural(next.count, "word")} ${VS.ui.whenText(next.date)}.`
        : "Nothing else is scheduled yet.",
      stats: [
        { value: s.results.size, label: "recalled" },
        { value: counts.good + counts.easy, label: "remembered", tone: "good" },
        { value: counts.again, label: "forgot", tone: "bad" },
      ],
      words: forgot,
      moved,
      teacher,
      actions: s.more
        ? [{ action: "restart", label: "Next " + Math.min(s.more, RECALL_BATCH) + " words", primary: true }, { href: s.scope.back, label: "Stop for now" }]
        : [{ href: s.scope.back, label: "Done", primary: true }],
    });
  }

  function nextCard() {
    s.index++; s.revealed = false; s.typed = ""; s.draft = ""; s.verdict = ""; s.hints = 0;
  }

  VS.views.recall = {
    title: () => "Recall",

    start(p) {
      const scope = VS.scope(p);
      // Quick 5 keeps its order (most important first) and includes weak words not yet due.
      const quick = scope && scope.kind === "quick";
      const words = !scope ? [] : quick ? scope.words : VS.store.dueWords(scope.words);
      const queue = quick ? words.slice() : VS.shuffle(words).slice(0, RECALL_BATCH);
      s = { scope, queue, cues: queue.map(pickCue),
            more: quick ? 0 : Math.max(0, words.length - RECALL_BATCH),
            index: 0, revealed: false, typed: "", draft: "", verdict: "", hints: 0, enterDir: "", results: new Map(), combo: 0, undo: null };
      s.base = s.queue.length;           // the round's words; forgotten ones come back as "to try again"
    },

    render() {
      if (!s.scope) return VS.ui.emptyActivity("#/", "This list was not found.");
      if (!s.queue.length && s.scope.kind === "quick") {
        return html`<div class="activity view-enter"><div class="empty">
          <h1>Nothing for a 5-minute review yet</h1>
          <p>The 5-minute review brings back words you've started learning. Meet a few new words first — it takes about five minutes too.</p>
          <div class="row empty-actions">
            <a class="btn btn-primary" href="#/new/cards">${icon("cards", "icon-sm")} Learn new words</a>
            <a class="btn btn-quiet" href="#/">Go back</a>
          </div></div></div>`;
      }
      if (!s.queue.length) {
        const next = VS.store.nextReview();
        // Nothing studied yet: the useful next step is learning, not practising.
        if (!next && VS.store.newWords().length) {
          return html`<div class="activity view-enter"><div class="empty">
            <h1>Nothing to recall yet</h1>
            <p>Words come back here after you learn them. Start with today's new words.</p>
            <div class="row empty-actions">
              <a class="btn btn-primary" href="#/new/cards">${icon("cards", "icon-sm")} Learn new words</a>
              <a class="btn btn-quiet" href="${s.scope.back}">Go back</a>
            </div></div></div>`;
        }
        // An empty library: Quiz and Spell would only say "needs two words".
        if (!VS.allWords().length) {
          return html`<div class="activity view-enter"><div class="empty">
            <h1>Nothing to recall yet</h1>
            <p>Words you add and learn come back here on the days you're about to forget them.</p>
            <div class="row empty-actions">
              <a class="btn btn-primary" href="#/">${icon("plus", "icon-sm")} Add your first word</a>
            </div></div></div>`;
        }
        return html`<div class="activity view-enter"><div class="empty">
          <h1>Nothing to recall right now</h1>
          <p>${next
            ? html`Your next recall is <b>${VS.ui.whenText(next.date)}</b>: ${VS.plural(next.count, "word")}.`
            : "Add words to your library — they come back here on their recall days."}</p>
          <p class="hint">Want to keep going? ${VS.newLeftToday() && VS.store.newWords().length ? "Meet today's new words, or practise" : "Practise"} — the words you've studied keep their recall days:</p>
          <div class="row empty-actions">
            ${VS.newLeftToday() && VS.store.newWords().length ? html`<a class="btn btn-primary" href="#/new/cards">${icon("plus", "icon-sm")} Learn new words</a>
            <a class="btn" href="#/all/quiz">${icon("quiz", "icon-sm")} Quiz</a>` : html`<a class="btn btn-primary" href="#/all/quiz">${icon("quiz", "icon-sm")} Quiz</a>`}
            <a class="btn" href="#/all/spell">${icon("spell", "icon-sm")} Spell</a>
            <a class="btn btn-quiet" href="${s.scope.back}">Go back</a>
          </div></div></div>`;
      }
      if (s.index >= s.queue.length) return html`<div class="activity">${finish()}</div>`;
      const w = s.queue[s.index];
      return html`
        <div class="activity">
          ${VS.ui.activityHead({ back: s.scope.back, title: s.scope.kind === "quick" ? "5-minute review" : "Recall", sub: s.scope.kind === "quick" ? "The 10 words that matter most" : s.scope.title, index: s.index, total: s.base, again: Math.max(0, s.queue.length - Math.max(s.index, s.base)), combo: s.combo, undo: !!s.undo })}
          <div class="activity-stage stage-center">
            ${prompt(w)}
          </div>
          <div class="action-bar">
            ${s.revealed
              ? gradeBar()
              : html`
                <button class="btn btn-lg btn-quiet" type="button" data-action="hint" ${s.hints >= MAX_HINTS ? VS.raw("disabled") : ""}>
                  ${icon("bulb", "icon-sm")} ${s.hints ? "Another letter" : "Hint"} <kbd>H</kbd></button>
                <button class="btn btn-lg btn-primary" type="button" data-action="reveal">Show the word <kbd>Enter</kbd></button>`}
          </div>
        </div>`;
    },

    mount() {
      const input = VS.$("#recallInput");
      VS.ui.watchKeyboard(input);
      if (input) {
        input.addEventListener("input", () => { s.draft = input.value; });
        if (matchMedia("(hover: hover)").matches) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
      }
      const form = VS.$("[data-form='reveal']");
      if (form) form.addEventListener("submit", (e) => { e.preventDefault(); VS.views.recall.actions.reveal(); });
      if (s && s.revealed && s.queue[s.index]) {
        VS.speech.auto(s.queue[s.index].word);
        const pick = VS.$("#suggestedGrade");
        if (pick && matchMedia("(hover: hover)").matches) pick.focus({ preventScroll: true });
      }
    },

    actions: {
      hint() {
        if (s.revealed || s.hints >= MAX_HINTS) return;
        const input = VS.$("#recallInput");
        if (input) s.draft = input.value;
        s.hints++;
        VS.sfx.play("flip");
        VS.app.render();
      },
      reveal() {
        const w = s.queue[s.index];
        const input = VS.$("#recallInput");
        s.typed = input ? input.value.trim() : "";
        // Arabic keyboard left on: read the keys the learner pressed ("شؤفعشممغ" = actually).
        s.arabicKeys = VS.isArabicTyping(s.typed);
        if (s.arabicKeys) s.typed = VS.fromArabicKeys(s.typed);
        const answer = VS.spellingOf(w);
        // Any real form is right: "took off" fills "Yesterday the plane ___" better than "take off".
        s.verdict = !s.typed ? "" : VS.normalise(s.typed) === VS.normalise(answer) ? "right"
          : VS.isWordForm(s.typed, answer) ? "form"
          : VS.wordForms(answer).some((f) => VS.isAlmost(s.typed, f)) ? "almost" : "wrong";
        s.revealed = true;
        VS.sfx.play(s.verdict === "wrong" ? "wrong" : "flip");
        VS.app.render();
      },
      restart() { VS.views.recall.start(VS.app.params()); VS.app.render(); },
      grade(el) {
        const w = s.queue[s.index];
        const grade = el.dataset.grade;
        // Remember the session as it was, so Undo can bring this word back.
        s.undo = { index: s.index, queue: s.queue.slice(), cues: s.cues.slice(), results: new Map(s.results), combo: s.combo,
                   typed: s.typed, verdict: s.verdict, hints: s.hints, token: null };
        if (!s.results.has(w.id)) {
          // How long the word really waited: from the day it was last seen
          // (its due date minus its box's wait) to today — late recalls count
          // in full. Only a due word remembered now earns a teacher's line.
          const e = VS.store.word(w.id);
          const today = VS.todayKey();
          if (grade !== "again" && e.box > 0 && e.due <= today) {
            const seen = new Date(e.due + "T12:00:00").getTime() - WAIT_DAYS[e.box] * 864e5;
            const gap = Math.round((new Date(today + "T12:00:00").getTime() - seen) / 864e5);
            (s.gaps || (s.gaps = new Map())).set(w.id, gap);
          }
          s.undo.token = VS.store.grade(w.id, grade);
        }
        s.results.set(w.id, s.results.get(w.id) === "again" ? "again" : grade);
        s.combo = grade === "again" ? 0 : s.combo + 1;
        VS.sfx.play(grade === "again" ? "wrong" : "right");
        // A forgotten word comes back once at the end, so the session ends on success.
        if (grade === "again" && s.queue.indexOf(w, s.index + 1) === -1) { s.queue.push(w); s.cues.push({ style: "meaning", text: "", own: "" }); }
        // The next card enters from the side answered toward — only when
        // there is a next card (a re-queued forgotten word counts), never on the summary.
        if (s.index + 1 < s.queue.length) s.enterDir = grade !== "again" ? "recall-from-good" : "recall-from-again";
        nextCard();
        VS.app.render();
      },
      undo() {
        const u = s.undo;
        if (!u) return;
        if (u.token) VS.store.undo(u.token);
        if (s.gaps) s.gaps.delete(s.queue[u.index] && s.queue[u.index].id);
        Object.assign(s, { index: u.index, queue: u.queue, cues: u.cues, results: u.results, combo: u.combo,
                           typed: u.typed, verdict: u.verdict, hints: u.hints, revealed: true, undo: null });
        VS.toast("Answer taken back.");
        VS.app.render();
      },
    },

    keys(e) {
      if (!s || s.index >= s.queue.length) return;
      if (e.key === "u" || e.key === "U") { this.actions.undo(); return; }
      if (!s.revealed) {                    // (Enter inside the input submits its form instead)
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); this.actions.reveal(); }
        else if (e.key === "h" || e.key === "H") { e.preventDefault(); this.actions.hint(); }
        return;
      }
      if (e.key === "Enter") { e.preventDefault(); this.actions.grade({ dataset: { grade: suggested() } }); return; }
      const grade = { 1: "again", 2: "good", 3: "easy" }[e.key];
      if (grade === "easy" && (s.hints || s.verdict === "almost")) return;
      if (grade) this.actions.grade({ dataset: { grade } });
    },
  };
})();
