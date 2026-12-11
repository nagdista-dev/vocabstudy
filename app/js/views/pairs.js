/* views/pairs.js — two words you keep mixing up, explained once and kept.
   ------------------------------------------------------------------
   The job is small and personal: "I never know which one to use." The page
   holds the two words and the explanation that finally made them different —
   the AI's answer, read into its useful parts, with the whole reply kept.

   The comparison is content, not progress (core/store.js): it survives Reset
   progress, travels in a backup, and survives "Ask again". The same two words
   in either order are one pair, so effect / affect can never make a twin.

     #/pairs        every pair, newest first
     #/pairs/new    the two words → ask an AI → paste its answer → save
     #/pairs/<id>   one comparison, at reading width

   The AI hand-off is the app's own (VS.aiAsk / VS.aiOpen): no key, no account,
   no call from this page. The learner opens a chat, pastes the reply back here,
   and nothing is saved until Save. The prompt asks for fixed labels so the
   answer can be read into the page; an answer without them is still kept whole
   and shown as written. */
(function () {
  "use strict";
  const { html, icon } = VS;

  const st = {
    a: "",
    b: "",
    answer: "",
    originId: "",   // the saved pair this form was opened from, if any
    busy: false,
  };

  const clean = (v) => String(v || "").trim().replace(/\s+/g, " ");
  const words = () => [clean(st.a).slice(0, 60), clean(st.b).slice(0, 60)];
  const sameWord = (a, b) => !!a && !!b && VS.wordKey(a) === VS.wordKey(b);

  /** The one thing missing from the two words, in the learner's language. */
  function wordsIssue() {
    const [a, b] = words();
    if (!a && !b) return "Write both words first.";
    if (!a) return "Write the first word.";
    if (!b) return "Write the second word.";
    if (sameWord(a, b)) return "Those are the same word — write the two you mix up.";
    if (VS.isArabicTyping(a) || VS.isArabicTyping(b)) return "Write the two words in English.";
    return "";
  }

  const canSave = () => !wordsIssue() && st.answer.trim().length >= 12;

  /* ── The draft ───────────────────────────────────────────────────
     Leaving the page must not throw away an answer the learner just pasted.
     The draft lives in the database's kv store (core/db.js): it survives
     Back and a reload, expires after a week, and clearing it is a delete
     there too. In memory it is a cache over that store; the first load
     is async, so start() kicks draftFetch() and applies the draft when
     it lands — but only onto a form nobody has typed in yet. */
  const DRAFT_KEY = "pairDraft";
  const DRAFT_TTL = 7 * 24 * 60 * 60 * 1000;
  let draftCache;   // undefined: not fetched yet · null: none · object: the draft
  let draftWriteTimer = 0;
  let draftTouched = false;   // typed or cleared since the fetch started: their draft wins
  function draftSave() {
    draftTouched = true;
    draftCache = (!st.a && !st.b && !st.answer)
      ? null
      : { a: st.a, b: st.b, answer: st.answer, originId: st.originId, at: Date.now() };
    clearTimeout(draftWriteTimer);
    draftWriteTimer = setTimeout(() => {
      if (draftCache) VS.db.kvSet(DRAFT_KEY, draftCache);
      else VS.db.kvDel(DRAFT_KEY);
    }, 300);
  }
  function draftClear() {
    draftTouched = true;
    draftCache = null;
    clearTimeout(draftWriteTimer);
    VS.db.kvDel(DRAFT_KEY);
  }
  function draftLoad() {
    if (draftCache && draftCache.at && Date.now() - draftCache.at > DRAFT_TTL) { draftClear(); return null; }
    return draftCache || null;
  }
  /* Write the draft now, not after the debounce: leaving the page or
     closing the tab must not lose what was just typed. */
  function draftWriteNow() {
    clearTimeout(draftWriteTimer);
    if (draftCache) VS.db.kvSet(DRAFT_KEY, draftCache);
  }
  window.addEventListener("pagehide", draftWriteNow);
  /* This draft bypasses VS.draft, so a purge must reach in here: kill
     the pending write and the cache, and mark touched so a fetch still
     in flight cannot reapply the draft after Start over / a restore. */
  if (VS.sessions && VS.sessions.onPurge) {
    VS.sessions.onPurge(() => {
      clearTimeout(draftWriteTimer);
      draftCache = null;
      draftTouched = true;
    });
  }
  function draftFetch() {
    if (draftCache !== undefined) return;
    draftCache = null;   // until the fetch lands, behave as "no draft"
    VS.db.kvGet(DRAFT_KEY).then((d) => {
      if (draftTouched) return;   // typed or cancelled meanwhile: never overwrite it, never resurrect a cleared draft
      if (!d || typeof d !== "object") return;
      draftCache = {
        a: clean(d.a), b: clean(d.b),
        answer: String(d.answer || ""), originId: String(d.originId || ""),
        at: Number(d.at) || 0,
      };
      if (draftLoad() &&
          VS.app.current() === "pairs" && VS.app.params() && VS.app.params().mode === "new") {
        VS.views.pairs.start(VS.app.params());   // re-fill from the loaded draft (start() re-reads the words from the address)
        VS.app.render();
      }
    });
  }

  function parseNow() {
    const [a, b] = words();
    return VS.parsePairAnswer(st.answer, a, b);
  }

  /** The prompt is built from the two words and the learner's level, and asks
      for every field in simple English. It asks for one fixed label per line so
      the answer can be read back; the code block keeps the copy in one tap. */
  function promptNow() {
    const [a, b] = words();
    const one = a || "<first word>";
    const two = b || "<second word>";
    /* Same learner line as every other prompt (core/ai-prompt.js): the level
       caps ride inside the example lines, and every field — difference, trap
       and memory hook included — is written in simple English. */
    const profile = VS.levelProfile ? VS.levelProfile() : null;
    const exMax = profile ? profile.exMax : 14;
    return [
      (VS.aiLearnerLine ? VS.aiLearnerLine() : "I'm an Arabic speaker learning English.") +
        " I keep mixing up the words “" + one + "” and “" + two + "”. Explain the difference so I stop confusing them.",
      "",
      "The first word is “" + one + "”; the second is “" + two + "”. Write in simple English I can understand, at my level. Write every field — difference, trap and memory hook included — in simple English. Reply with exactly these nine lines, one per line, inside one markdown code block:",
      "",
      "difference: <the difference in one sentence>",
      "first_when: <when to use the first word>",
      "first_example: <one natural example sentence with the first word, " + exMax + " words or fewer>",
      "second_when: <when to use the second word>",
      "second_example: <one natural example sentence with the second word, " + exMax + " words or fewer>",
      "trap: <the mistake learners make with these two>",
      "wrong: <a short wrong sentence that mixes them up>",
      "right: <the same sentence, corrected>",
      "memory: <a short memory hook, 12 words or fewer>",
    ].join("\n");
  }

  /** The word inside its example, marked the way the app marks every word
      being learned. Falls back to the plain sentence. */
  function example(text, word) {
    if (!text) return "";
    const hit = VS.findIn({ word }, text, true);
    return hit
      ? html`${hit.before}<mark class="mark">${hit.answer}</mark>${hit.after}`
      : html`${text}`;
  }

  /** One short line for the list: cut at a word boundary, never mid-word. */
  function shorten(text, max) {
    const s = String(text || "").replace(/\s+/g, " ").trim();
    if (s.length <= max) return s;
    const cut = s.slice(0, max);
    const at = cut.lastIndexOf(" ");
    return (at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[.,;:!?]$/, "") + "…";
  }

  /** The first sensible line of an answer the parser could not structure. */
  function lead(p) {
    if (p.difference) return shorten(p.difference, 180);
    const line = rawAnswer(p).split(/\r?\n/).map((x) => x.trim()).filter(Boolean)[0] || "";
    return shorten(line.replace(/^\s*[-*•]\s*/, "").replace(/^[A-Za-z ]{2,24}:\s*/, ""), 180) ||
      "Open to read the comparison.";
  }

  function rawAnswer(p) {
    return String(p.answer || "")
      .replace(/```[a-z]*\r?\n?/gi, "")
      .replace(/\*\*/g, "")
      .trim();
  }

  /** The saved comparison written back into the labelled shape the parser
      reads. Used by Edit when the pair was saved without its raw answer. */
  function pairAnswer(p) {
    if (p.answer) return p.answer;
    const lines = [];
    [["difference", p.difference], ["first_when", p.aWhen], ["first_example", p.aExample],
      ["second_when", p.bWhen], ["second_example", p.bExample], ["trap", p.trap],
      ["wrong", p.wrong], ["right", p.right], ["memory", p.memory]]
      .forEach(([label, value]) => { if (value) lines.push(label + ": " + value); });
    return lines.join("\n");
  }

  function structured(p) {
    return !!(p.difference || p.aWhen || p.bWhen || p.aExample || p.bExample || p.trap || p.wrong || p.right || p.memory);
  }

  const longPair = (p) => Math.max(String(p.a || "").length, String(p.b || "").length) > 9;

  /** A saved day, shown only when it adds something to the first day. */
  function dateLine(p) {
    const saved = "Saved " + VS.ui.dateText(p.added);
    return p.updated && p.updated !== p.added
      ? saved + " · updated " + VS.ui.dateText(p.updated)
      : saved;
  }

  /** One pair as a slip on the list: two words, the difference, the day. */
  function card(p) {
    return html`
      <li class="pairs-item">
        <a class="pairs-card" href="#/pairs/${encodeURIComponent(p.id)}">
          <span class="pairs-card-words${longPair(p) ? " is-long" : ""}">
            <span class="pairs-card-side is-a"><span class="pairs-tag" aria-hidden="true">A</span><span class="pairs-card-word" lang="en">${VS.cap(p.a)}</span></span>
            <span class="sr-only"> and </span>
            <span class="pairs-vs" aria-hidden="true">vs</span>
            <span class="pairs-card-side is-b"><span class="pairs-tag" aria-hidden="true">B</span><span class="pairs-card-word" lang="en">${VS.cap(p.b)}</span></span>
          </span>
          <span class="pairs-card-diff" dir="auto">${lead(p)}</span>
          <span class="pairs-card-meta">
            <span>${dateLine(p)}</span>
            <span class="pairs-go" aria-hidden="true">${icon("arrow-right", "icon-sm")}</span>
          </span>
        </a>
      </li>`;
  }

  function emptyState() {
    return html`
      <section class="empty pairs-empty" aria-labelledby="pairsEmptyTitle">
        <div class="pairs-empty-art" aria-hidden="true">
          <span class="pairs-empty-slip is-a"><span class="pairs-empty-tag">A</span><span class="mark">affect</span></span>
          <span class="pairs-empty-vs">vs</span>
          <span class="pairs-empty-slip is-b"><span class="pairs-empty-tag">B</span>effect</span>
        </div>
        <h2 id="pairsEmptyTitle">No pairs yet</h2>
        <p>Start with two words you mix up, like affect and effect or borrow and lend. Keep the difference in plain English.</p>
        <a class="btn btn-primary" href="#/pairs/new">${icon("plus", "icon-sm")} Compare two words</a>
        <p class="pairs-empty-note">You ask an AI; the answer stays on this device.</p>
      </section>`;
  }

  function listPage() {
    const list = VS.store.pairs().slice().sort((x, y) => {
      const kx = x.updated || x.added, ky = y.updated || y.added;
      return kx === ky ? 0 : kx < ky ? 1 : -1;
    });
    return html`
      <div class="page pairs-page view-enter">
        <header class="page-head pairs-head">
          <div>
            <h1>Words you mix up</h1>
            ${list.length ? html`<p class="hint"><b>${VS.plural(list.length, "pair")}</b>. Open one when you can't remember which is which.</p>` : ""}
          </div>
          ${list.length ? html`<a class="btn btn-primary pairs-new-btn" href="#/pairs/new">${icon("plus", "icon-sm")} Compare two words</a>` : ""}
        </header>
        ${list.length
          ? html`<ul class="pairs-list">${list.map(card)}</ul>`
          : emptyState()}
      </div>`;
  }

  function backLink(text) {
    return html`<a class="link-btn pairs-back" href="#/pairs">${icon("arrow-left", "icon-sm")} ${text || "Words you mix up"}</a>`;
  }

  function useSection(p, side) {
    const isA = side === "a";
    const word = isA ? p.a : p.b;
    const when = isA ? p.aWhen : p.bWhen;
    const ex = isA ? p.aExample : p.bExample;
    if (!when && !ex) return "";
    const known = VS.findWord(word);
    return html`
      <section class="pairs-use is-${side}" aria-labelledby="pairsUse${isA ? "A" : "B"}">
        <div class="pairs-use-head">
          <h2 id="pairsUse${isA ? "A" : "B"}">When to use <span lang="en">“${VS.cap(word)}”</span></h2>
          ${VS.ui.speakButton(word, "Hear “" + word + "”")}
        </div>
        ${when ? html`<p dir="auto">${when}</p>` : ""}
        ${ex ? html`<blockquote class="pairs-example" dir="auto">“${example(ex, word)}”</blockquote>` : ""}
        ${known ? html`<button class="link-btn pairs-in-words" type="button" data-action="pair-open-word" data-id="${known.id}">
          ${icon("book", "icon-sm")} Open “${VS.cap(word)}” in your words</button>` : ""}
      </section>`;
  }

  function shareText(p) {
    const lines = [VS.cap(p.a) + " vs " + VS.cap(p.b), ""];
    const add = (label, value) => { if (value) lines.push(label + ": " + value); };
    add("The difference", p.difference);
    add("When to use " + p.a, p.aWhen);
    add("Example", p.aExample);
    add("When to use " + p.b, p.bWhen);
    add("Example", p.bExample);
    add("The trap", p.trap);
    add("Wrong", p.wrong);
    add("Right", p.right);
    add("Remember it", p.memory);
    if (lines.length === 2 && p.answer) lines.push(rawAnswer(p));
    return lines.join("\n");
  }

  function pairPage(p) {
    if (!p) {
      return html`
        <div class="page pairs-page view-enter">
          ${backLink()}
          <section class="empty">
            <h1>That pair is no longer here</h1>
            <p>It may have been removed on this device. Your other pairs are still in the list.</p>
            <a class="btn btn-primary" href="#/pairs">See all pairs</a>
          </section>
        </div>`;
    }
    const hasParts = structured(p);
    const hasUses = !!(p.aWhen || p.aExample || p.bWhen || p.bExample);
    return html`
      <div class="page pairs-page pairs-one view-enter">
        ${backLink()}
        <article class="card pairs-sheet">
          <h1 class="pairs-hero${longPair(p) ? " is-long" : ""}">
            <span class="pairs-hero-side is-a">
              <span class="pairs-tag" aria-hidden="true">A</span>
              <span class="pairs-hero-word" lang="en">${VS.cap(p.a)}</span>
            </span>
            <span class="sr-only"> and </span>
            <span class="pairs-vs" aria-hidden="true">vs</span>
            <span class="pairs-hero-side is-b">
              <span class="pairs-tag" aria-hidden="true">B</span>
              <span class="pairs-hero-word" lang="en">${VS.cap(p.b)}</span>
            </span>
          </h1>

          ${p.difference ? html`
            <section class="pairs-difference" aria-labelledby="pairsDiffTitle">
              <h2 id="pairsDiffTitle">The difference</h2>
              <p dir="auto" ${VS.isWhollyArabic(p.difference) ? VS.raw('lang="ar"') : ""}>${p.difference}</p>
            </section>` : ""}

          ${!hasParts && p.answer ? html`
            <section class="pairs-difference" aria-labelledby="pairsAnswerTitle">
              <h2 id="pairsAnswerTitle">The AI's answer</h2>
              <div class="pairs-prose" dir="auto">${rawAnswer(p)}</div>
            </section>` : ""}

          ${hasUses ? html`<div class="pairs-uses">${useSection(p, "a")}${useSection(p, "b")}</div>` : ""}

          ${(p.trap || p.wrong || p.right) ? html`
            <section class="pairs-trap" aria-labelledby="pairsTrapTitle">
              <h2 id="pairsTrapTitle">${icon("info", "icon-sm")} The trap</h2>
              ${p.trap ? html`<p dir="auto" ${VS.isWhollyArabic(p.trap) ? VS.raw('lang="ar"') : ""}>${p.trap}</p>` : ""}
              ${(p.wrong || p.right) ? html`
                <div class="pairs-wrong-right">
                  ${p.wrong ? html`<p class="pairs-wrong" dir="auto">${icon("x", "icon-sm")}<span class="pen-wrong"><span class="sr-only">Wrong: </span>${p.wrong}</span></p>` : ""}
                  ${p.right ? html`<p class="pairs-right" dir="auto">${icon("check", "icon-sm")}<span><span class="sr-only">Right: </span>${p.right}</span></p>` : ""}
                </div>` : ""}
            </section>` : ""}

          ${p.memory ? html`
            <p class="pairs-memory">${icon("bulb", "icon-sm")}<span dir="auto"><b>Remember it:</b> ${p.memory}</span></p>` : ""}

          ${hasParts && p.answer ? html`
            <details class="pairs-answer">
              <summary>${icon("chat", "icon-sm")} The answer as you pasted it <span class="pairs-chev" aria-hidden="true">${icon("chevron-down", "icon-sm")}</span></summary>
              <div class="pairs-prose" dir="auto">${rawAnswer(p)}</div>
            </details>` : ""}

          <footer class="pairs-foot">
            <div class="pairs-foot-actions">
              <a class="btn btn-tonal" href="#/pairs/new?one=${encodeURIComponent(p.a)}&two=${encodeURIComponent(p.b)}&pair=${encodeURIComponent(p.id)}">
                ${icon("sparkles", "icon-sm")} Ask again with AI</a>
              <button class="btn btn-quiet" type="button" data-action="pair-copy" data-id="${p.id}">
                ${icon("copy", "icon-sm")} Copy</button>
              <a class="btn btn-quiet" href="#/pairs/new?one=${encodeURIComponent(p.a)}&two=${encodeURIComponent(p.b)}&pair=${encodeURIComponent(p.id)}&edit=1">
                ${icon("pen", "icon-sm")} Edit</a>
              <button class="btn btn-danger-quiet" type="button" data-action="pair-remove" data-id="${p.id}">
                ${icon("trash", "icon-sm")} Remove</button>
            </div>
            <p class="hint">Saved ${VS.ui.dateText(p.added)}${p.updated && p.updated !== p.added ? " · updated " + VS.ui.dateText(p.updated) : ""}. On this device — it travels in your backup.</p>
          </footer>
        </article>
      </div>`;
  }

  function stepHead(n, title, desc, id) {
    return html`
      <div class="pairs-step-head">
        <span class="step-n" aria-hidden="true">${n}</span>
        <div>
          <h2 id="${id}">${title}</h2>
          <p>${desc}</p>
        </div>
      </div>`;
  }

  /** The saved pair these two words would update, if there is one. */
  function editingPair() {
    const [a, b] = words();
    if (!a || !b || sameWord(a, b)) return null;
    return VS.store.pairFind(a, b);
  }

  /** The saved pair this form was opened from ("Ask again"), even after one
      word is changed. It is what makes the "this becomes a new pair" note
      possible before the learner presses Save. */
  function originPair() {
    return st.originId ? VS.store.pair(st.originId) : null;
  }

  function saveLabel() {
    if (editingPair()) return "Update pair";
    if (originPair()) return "Save as new pair";
    return "Save pair";
  }

  /** The note under the two words is only shown when it adds something:
      updating a saved pair, or deliberately branching to a new one. */
  function showNote() {
    return !!(editingPair() || (originPair() && !wordsIssue()));
  }

  /** What the note under the two words says right now. It changes as the
      learner types, because "this pair is already saved" is only true for
      the two words in the boxes. */
  function noteText() {
    const editing = editingPair();
    if (editing) return "This pair is already saved. Saving updates it and keeps its first day.";
    const origin = originPair();
    if (origin) return "These are new words. Saving adds a pair; “" + VS.cap(origin.a) + " / " + VS.cap(origin.b) + "” stays as it is.";
    return "The pair stays on this device — nothing is sent from here.";
  }

  function newPage() {
    const issue = wordsIssue();
    return html`
      <div class="page pairs-page pairs-new view-enter">
        ${backLink()}
        <header class="page-head pairs-head">
          <div>
            <h1>Compare two words</h1>
            <p class="hint">Ask an AI to explain the difference, then keep the answer here.</p>
          </div>
        </header>

        <form class="card pairs-form" data-form="pairs-new" novalidate>
          <section class="pairs-step" aria-labelledby="pairsStep1">
            ${stepHead(1, "The two words", "Write both in English.", "pairsStep1")}
            <div class="pairs-words">
              <label class="pairs-word-field is-a">
                <span class="pairs-word-label"><span class="pairs-tag" aria-hidden="true">A</span> First word</span>
                <input name="a" data-pair-word="a" value="${st.a}" maxlength="60" dir="ltr" lang="en"
                  autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="next"
                  aria-describedby="pairsWordsError pairsWordsHint" placeholder="e.g. affect">
              </label>
              <button class="icon-btn pairs-swap" type="button" data-action="pair-swap"
                aria-label="Swap the two words" title="Swap">${icon("swap")}</button>
              <label class="pairs-word-field is-b">
                <span class="pairs-word-label"><span class="pairs-tag" aria-hidden="true">B</span> Second word</span>
                <input name="b" data-pair-word="b" value="${st.b}" maxlength="60" dir="ltr" lang="en"
                  autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="next"
                  aria-describedby="pairsWordsError pairsWordsHint" placeholder="e.g. effect">
              </label>
            </div>
            <p class="pairs-error" id="pairsWordsError" data-pair-error="words" role="alert" hidden></p>
            <p class="pairs-note pairs-words-hint" id="pairsWordsHint" data-pair-words-hint ${issue ? "" : "hidden"}>${issue || ""}</p>
            <p class="pairs-note" data-pair-note ${showNote() ? "" : "hidden"}>${icon("info", "icon-sm")} <span data-pair-note-text>${noteText()}</span></p>
          </section>

          <section class="pairs-step" aria-labelledby="pairsStep2">
            ${stepHead(2, "Ask an AI", "Open a chat with the prompt already written, or copy it for Gemini or any chat.", "pairsStep2")}
            <div class="pairs-ai">
              ${VS.levelPick()}
              ${VS.aiAsk({ openAction: "pair-open", copyAction: "pair-copy-prompt", disabled: !!issue })}
              <details class="pairs-prompt">
                <summary>${icon("text", "icon-sm")} See the prompt <span class="pairs-chev" aria-hidden="true">${icon("chevron-down", "icon-sm")}</span></summary>
                <pre class="pairs-prompt-text" data-pair-prompt>${VS.profileSet() ? promptNow() : "Choose your level and Arabic first — the prompt is written for them."}</pre>
              </details>
            </div>
          </section>

          <section class="pairs-step" aria-labelledby="pairsStep3">
            ${stepHead(3, "Paste its answer", "Paste the whole reply. The labels are read for you, and nothing is saved yet.", "pairsStep3")}
            <textarea class="pairs-paste" name="answer" data-pair-answer rows="8" dir="auto" spellcheck="false"
              maxlength="16000" aria-label="The AI's answer" aria-describedby="pairsAnswerError"
              placeholder="Paste the AI's answer here — labels and all.">${st.answer}</textarea>
            <p class="pairs-error" id="pairsAnswerError" data-pair-error="answer" role="alert" hidden></p>
            <div class="pairs-receipt" data-pair-receipt role="status" aria-live="polite">
              ${st.answer.trim() ? receiptMarkup() : html`<p class="hint">${icon("lock", "icon-sm")} The answer is kept on this device — nothing leaves it.</p>`}
            </div>
            <p class="pairs-error" id="pairsSaveError" data-pair-error="save" role="alert" hidden></p>
            <div class="pairs-save-row">
              <button class="btn btn-primary pairs-save" type="submit" data-pair-save
                aria-describedby="pairsSaveHint" ${canSave() ? "" : VS.raw("disabled")}>
                ${icon("check", "icon-sm")} <span data-pair-save-label>${saveLabel()}</span></button>
              <a class="btn btn-quiet" href="#/pairs" data-pair-cancel>Cancel</a>
              <p class="hint pairs-save-hint" id="pairsSaveHint" data-pair-save-hint>${saveHint()}</p>
            </div>
          </section>
        </form>
      </div>`;
  }

  function saveHint() {
    const issue = wordsIssue();
    const editing = editingPair();
    if (issue) return "";
    if (st.answer.trim().length < 12) return editing ? "Paste the new answer to update this pair." : "Paste the AI's answer first.";
    if (!editing && VS.store.pairs().length >= VS.store.pairLimit) return "The list is full — remove a pair to make room.";
    if (!editing && originPair()) return "Saving adds a new pair — the old one stays as it is.";
    if (!editing) return "Saving the same two words again updates their pair.";
    const parsed = parseNow();
    return parsed.found && parsed.found.length
      ? "Saving updates the parts this answer names; the rest stay."
      : "Saving replaces the comparison — the first day stays.";
  }

  function receiptMarkup() {
    const answer = st.answer.trim();
    if (!answer) return html`<p class="hint">${icon("lock", "icon-sm")} The answer is kept on this device — nothing leaves it.</p>`;
    const parsed = parseNow();
    const found = parsed.found || [];
    if (!found.length) {
      return html`<p class="pairs-receipt-line">${icon("info", "icon-sm")}
        <span>No labelled sections found — the full answer is saved as written, and shown on the pair.</span></p>`;
    }
    // This line reports what the parser recognised, not whether the AI's
    // answer is correct: keep it neutral and never use the "right" green.
    const tail = found.length === 9
      ? " This checks the shape, not whether the answer is right."
      : editingPair()
        ? " Saving updates the parts it names; the rest stay as saved."
        : " The full answer is kept as you pasted it.";
    return html`<p class="pairs-receipt-line">${icon("info", "icon-sm")}
      <span><b>${found.length === 9 ? "All nine sections" : found.length + " of 9 sections"} recognized</b>.${tail}</span></p>`;
  }

  /* ── Small live updates ─────────────────────────────────────────
     The form is not re-rendered while typing: the caret, the scroll and the
     keyboard stay where they are. Only the prompt, the ask buttons, the
     receipt, the note and the Save button are painted again. */
  let rootEl = null;

  function updatePrompt() {
    const pre = rootEl && rootEl.querySelector("[data-pair-prompt]");
    /* The preview is a copyable prompt like any other: until the level and
       dialect are chosen it shows the invitation, never a generic prompt. */
    if (pre) pre.textContent = VS.profileSet() ? promptNow() : "Choose your level and Arabic first — the prompt is written for them.";
  }

  function updateAsk() {
    const issue = wordsIssue();
    rootEl.querySelectorAll(".pairs-ai .ai-provider").forEach((b) => { b.disabled = !!issue; });
  }

  /** Keep the explanation next to the two fields: a quiet hint while one is
      still missing, the red error when both are filled but unusable. */
  function updateWordsHelp() {
    const issue = wordsIssue();
    const [a, b] = words();
    const both = !!a && !!b;
    error("words", issue && both ? issue : "");
    const hint = rootEl && rootEl.querySelector("[data-pair-words-hint]");
    if (hint) {
      const text = issue && !both ? issue : "";
      hint.textContent = text;
      hint.hidden = !text;
    }
  }

  function updateReceipt() {
    const box = rootEl && rootEl.querySelector("[data-pair-receipt]");
    if (!box) return;
    const markup = String(st.answer.trim()
      ? receiptMarkup()
      : html`<p class="hint">${icon("lock", "icon-sm")} The answer is kept on this device — nothing leaves it.</p>`);
    // A live region that is rewritten on every keystroke talks over the
    // learner. Paint it only when the summary it announces actually changes.
    if (box.dataset.markup === markup) return;
    box.dataset.markup = markup;
    box.innerHTML = markup;
  }

  function updateSave() {
    const btn = rootEl && rootEl.querySelector("[data-pair-save]");
    if (btn) btn.disabled = !canSave();
    const label = rootEl && rootEl.querySelector("[data-pair-save-label]");
    if (label) label.textContent = saveLabel();
    const hint = rootEl && rootEl.querySelector("[data-pair-save-hint]");
    if (hint) {
      const text = saveHint();
      hint.textContent = text;
      hint.hidden = !text;
    }
    const note = rootEl && rootEl.querySelector("[data-pair-note]");
    if (note) note.hidden = !showNote();
    const noteTextEl = rootEl && rootEl.querySelector("[data-pair-note-text]");
    if (noteTextEl) noteTextEl.textContent = noteText();
  }

  function error(where, message) {
    const el = rootEl && rootEl.querySelector('[data-pair-error="' + where + '"]');
    if (!el) return;
    el.textContent = message || "";
    el.hidden = !message;
    const fields = !rootEl || (where !== "words" && where !== "answer")
      ? []
      : rootEl.querySelectorAll(where === "words" ? "[data-pair-word]" : "[data-pair-answer]");
    fields.forEach((f) => {
      if (message) f.setAttribute("aria-invalid", "true");
      else f.removeAttribute("aria-invalid");
    });
  }

  function clearErrors() {
    error("words", "");
    error("answer", "");
    error("save", "");
  }

  function focusField(name) {
    const el = rootEl && rootEl.querySelector('[data-pair-word="' + name + '"]');
    if (el) { el.focus(); el.select && el.select(); }
  }

  function requireWords() {
    const issue = wordsIssue();
    if (!issue) return true;
    const hint = rootEl && rootEl.querySelector("[data-pair-words-hint]");
    if (hint) hint.hidden = true;
    error("words", issue);
    const [a] = words();
    focusField(!a ? "a" : "b");
    return false;
  }

  async function savePair() {
    if (st.busy) return;
    clearErrors();
    if (!requireWords()) return;
    if (st.answer.trim().length < 12) {
      error("answer", "Paste the AI's answer first — or at least the part that explains the difference.");
      const box = rootEl && rootEl.querySelector("[data-pair-answer]");
      if (box) box.focus();
      return;
    }
    st.busy = true;
    const [a, b] = words();
    const parsed = parseNow();
    let r;
    try {
      r = await VS.store.pairSave(Object.assign({ a, b, answer: st.answer.trim() }, parsed));
    } finally {
      st.busy = false;
    }
    if (!r.ok) {
      if (r.error === "full") {
        error("save", "You've saved " + VS.store.pairLimit + " pairs — remove one before adding another.");
      } else if (r.error === "storage") {
        error("save", "This browser is out of space. Export a backup, then remove a pair or some words to make room.");
      } else {
        error("save", "Couldn't save that pair. Your other pairs are safe — try again.");
      }
      const alertEl = rootEl && rootEl.querySelector('[data-pair-error="save"]');
      if (alertEl && !alertEl.hidden) alertEl.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      return;
    }
    VS.sfx.play("pop");
    draftClear();
    VS.toast((r.updated ? "Updated “" : "Saved “") + VS.cap(a) + " / " + VS.cap(b) + "”.");
    // Still on the form? Opening the saved pair is the reward. If the
    // learner navigated away during the save, don't yank them back.
    if (VS.app.current() === "pairs" && VS.app.params() && VS.app.params().mode === "new") {
      location.hash = "#/pairs/" + encodeURIComponent(r.pair.id);
    }
  }

  /* ── The view ──────────────────────────────────────────────────── */
  VS.views.pairs = {
    title(p) {
      if (p.mode === "new") return "Compare two words";
      if (p.mode === "one") {
        const pair = VS.store.pair(p.id);
        return pair ? VS.cap(pair.a) + " / " + VS.cap(pair.b) : "Pair";
      }
      return "Words you mix up";
    },

    start(p) {
      document.body.classList.toggle("is-pairs-one", p.mode === "one");
      st.busy = false;
      if (p.mode !== "new") return;
      draftFetch();
      const q = new URLSearchParams(p.query || "");
      const qa = clean(q.get("one")).slice(0, 60);
      const qb = clean(q.get("two")).slice(0, 60);
      const qPair = q.get("pair") || "";
      const isEdit = q.get("edit") === "1";
      const draft = draftLoad();
      st.a = qa;
      st.b = qb;
      st.answer = "";
      st.originId = "";
      if (qa || qb) {
        // Coming from "Ask again" (or a deep link): the words win over an old
        // draft. A draft for these same two words is still the learner's work.
        if (draft && draft.a === qa && draft.b === qb &&
            (!qPair || !draft.originId || draft.originId === qPair)) {
          st.answer = String(draft.answer || "");
          st.originId = draft.originId || qPair;
          const origin = originPair();
          if (isEdit && !st.answer.trim() && origin) st.answer = pairAnswer(origin);
        } else {
          const found = VS.store.pairFind(qa, qb);
          st.originId = qPair || (found ? found.id : "");
          // Before the fetch lands the draft may still turn out to be for
          // these very words: clear it from the database only once loaded.
          if (draftCache !== undefined) draftClear();
          const origin = originPair();
          // Edit opens the saved comparison in the paste box; Ask again starts
          // empty so the new reply can be pasted straight in.
          if (isEdit && origin) st.answer = pairAnswer(origin);
        }
      } else if (draft) {
        st.a = clean(draft.a).slice(0, 60);
        st.b = clean(draft.b).slice(0, 60);
        st.answer = String(draft.answer || "");
        st.originId = draft.originId || "";
      }
      rootEl = null;
    },

    render(p) {
      if (p.mode === "new") return newPage();
      if (p.mode === "one") return pairPage(VS.store.pair(p.id));
      return listPage();
    },

    mount(root, p) {
      // Coming back from a word page: land the keyboard on the word's
      // button (VS.openWordCard left its id; consumed once, here).
      if (VS._wordReturnFocusId) {
        const rid = VS._wordReturnFocusId;
        VS._wordReturnFocusId = null;
        const btn = root.querySelector('[data-action="pair-open-word"][data-id="' + CSS.escape(String(rid)) + '"]');
        if (btn) btn.focus({ preventScroll: true });
      }
      if (p.mode !== "new") return;
      rootEl = root;
      const form = root.querySelector("[data-form='pairs-new']");
      const a = root.querySelector('[data-pair-word="a"]');
      const b = root.querySelector('[data-pair-word="b"]');
      const box = root.querySelector("[data-pair-answer]");

      const typed = (input) => {
        st[input.dataset.pairWord] = input.value;
        clearErrors();
        updatePrompt();
        updateAsk();
        updateWordsHelp();
        updateReceipt();
        updateSave();
        draftSave();
      };
      if (a) a.addEventListener("input", () => typed(a));
      if (b) b.addEventListener("input", () => typed(b));
      if (box) {
        box.addEventListener("input", () => {
          st.answer = box.value;
          clearErrors();
          updateWordsHelp();
          updateReceipt();
          updateSave();
          draftSave();
        });
        box.addEventListener("keydown", (e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
            e.preventDefault();
            savePair();
          }
        });
      }
      if (form) form.addEventListener("submit", (e) => { e.preventDefault(); savePair(); });

      const cancel = root.querySelector("[data-pair-cancel]");
      if (cancel) cancel.addEventListener("click", draftClear);

      // Enter walks the form in order: first word → second word → the AI row.
      [a, b].forEach((input) => {
        if (!input) return;
        input.addEventListener("keydown", (e) => {
          if (e.key !== "Enter" || e.ctrlKey || e.metaKey) return;
          e.preventDefault();
          if (input === a) { if (b) b.focus(); return; }
          const next = root.querySelector(".pairs-ai .ai-provider:not(:disabled)") || box;
          if (next) next.focus();
        });
      });

      // A paste is a deliberate act: read it at once, but never move the page.
      if (box) box.addEventListener("paste", () => setTimeout(() => {
        st.answer = box.value;
        updateWordsHelp();
        updateReceipt();
        updateSave();
        draftSave();
      }, 0));

      updatePrompt();
      updateAsk();
      updateWordsHelp();
      updateSave();
    },

    leave() {
      document.body.classList.remove("is-pairs-one");
      rootEl = null;
      st.busy = false;
      draftWriteNow();
    },

    actions: {
      "pair-swap"() {
        [st.a, st.b] = [st.b, st.a];
        const a = rootEl && rootEl.querySelector('[data-pair-word="a"]');
        const b = rootEl && rootEl.querySelector('[data-pair-word="b"]');
        if (a) a.value = st.a;
        if (b) b.value = st.b;
        clearErrors();
        updatePrompt();
        updateAsk();
        updateWordsHelp();
        updateReceipt();
        updateSave();
        draftSave();
        const swap = rootEl && rootEl.querySelector(".pairs-swap");
        if (swap) swap.focus();
      },

      "pair-open"(el) {
        if (!VS.profileSet()) { VS.openProfile(true); return; }
        if (!requireWords()) return;
        VS.aiOpen(el.dataset.to, promptNow());
        const box = rootEl && rootEl.querySelector("[data-pair-answer]");
        // Coming back from the chat tab, the paste box should be the thing
        // under the thumb, not the provider buttons above it.
        if (box) setTimeout(() => {
          box.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
          box.focus({ preventScroll: true });
        }, 80);
      },

      async "pair-copy-prompt"(el) {
        if (!VS.profileSet()) { VS.openProfile(true); return; }
        if (!requireWords()) return;
        const ok = await VS.copyWithFeedback(promptNow(), el, "Your prompt");
        if (!ok) return;
        VS.toast("Prompt copied — paste it in any AI chat.");
        const box = rootEl && rootEl.querySelector("[data-pair-answer]");
        if (box) box.focus();
      },

      async "pair-copy"(el) {
        const pair = VS.store.pair(el.dataset.id);
        if (!pair) return;
        await VS.copyWithFeedback(shareText(pair), el, "The comparison");
      },

      "pair-open-word"(el) {
        VS.openWordCard(el.dataset.id, { opener: el });
      },

      async "pair-remove"(el) {
        const pair = VS.store.pair(el.dataset.id);
        if (!pair) return;
        const gone = await VS.store.pairRemove(pair.id);
        if (!gone) {
          VS.toast("Couldn't remove it — this browser is out of space. Export a backup first.");
          return;
        }
        if (VS.app.current() === "pairs") location.hash = "#/pairs";
        VS.toast("Pair removed.", {
          label: "Undo",
          run: () => {
            VS.store.pairRestore(gone).then((back) => {
              VS.app.render();
              if (!back) VS.toast("Couldn't put that pair back — the list is full, or the browser is out of space.");
            });
          },
        });
      },
    },
  };
})();
