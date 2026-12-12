/* views/practice.js — Practice (#/practice): today's plan as one page.
   ------------------------------------------------------------------
   Practice used to open the Menu at its Practice group; now the
   rail/tab Practice door is a page of its own — the chooser's cards
   opened out into a route, so Back leaves it like every other page
   and the door carries aria-current while the learner is here (and
   during the activities it served, per app.js's navOn). The Menu
   keeps its Practice group as the full map; this page is the daily
   door. The Library's list-scoped "Practise" menu and Home's
   shortcuts keep their direct links unchanged.

   Content, top to bottom (built from VS.practiceData() in
   shell-menu.js on every render, like indexGroups()):
     header (title + due/new-left subline) · the one next step ·
     Quick 5 + Learn new words · today's five modes with honest
     statuses · Focus on (Tricky / Words you mix up / Your whole
     library). An empty library folds to one compact starter card.
   No done-marking happens here: finishing an activity marks its own
   step (VS.finishStep); this page only reads it back.
   ------------------------------------------------------------------ */
(function () {
  "use strict";
  const { html, icon } = VS;

  const sentence = (next) => {
    if (next.kind === "recall") return html`You have <mark class="mark">${VS.plural(next.count, "word")}</mark> to recall.`;
    if (next.kind === "learn") return html`You have ${VS.plural(next.count, "new word")} to learn.`;
    if (next.kind === "today") return html`Now practise today's ${VS.plural(next.count, "word")}.`;
    return html`You're done for today.`;
  };

  const todayTile = (m) => html`
    <a class="practice-tile" href="${m.href}" aria-label="${m.label}, ${m.status}">
      <span class="practice-ico" aria-hidden="true">${icon(m.icon)}</span>
      <span class="practice-copy"><span class="practice-title">${m.label}</span><span class="practice-detail">${m.status}</span></span>
    </a>`;

  // Mode links recur by name across scopes (today's grid, the Tricky
  // pane, the Library pane), so each one names its scope aloud.
  const modeLink = (m, scopeLabel) => html`
    <a class="practice-mode" href="${m.href}" aria-label="${m.label}, ${scopeLabel}">${icon(m.icon, "icon-sm")}<span>${m.label}</span></a>`;

  /* A Focus row: Tricky words and Your whole library name a scope, not
     one activity, so the row opens the mode choice in place (the same
     five modes, filtered for that scope) and each mode links onward.
     Words you mix up is a place of its own (Pairs), so its row links
     straight there. Counts stay neutral ink — yellow is memory only,
     and the only yellow here is the due count in the next step. */
  function focusRow(title, detail, count, scope, modes) {
    const id = `practice-modes-${scope}`;
    const scopeLabel = scope === "tricky" ? "tricky words" : "your whole library";
    return html`
      <button class="practice-row" type="button" data-action="practice-toggle"
        aria-expanded="false" aria-controls="${id}"
        aria-label="${title}, ${detail}, ${VS.plural(count, "word")}">
        <span class="practice-ico" aria-hidden="true">${icon(scope === "tricky" ? "alert" : "book")}</span>
        <span class="practice-copy"><span class="practice-title">${title}</span><span class="practice-detail">${detail}</span></span>
        <span class="practice-count" aria-hidden="true">${count}</span>
        <span class="practice-go" aria-hidden="true">${icon("chevron-right")}</span>
      </button>
      <div class="practice-modes" id="${id}" hidden>${modes.map((m) => modeLink(m, scopeLabel))}</div>`;
  }

  const head = (d) => html`
    <header class="practice-head">
      <div class="practice-head-copy">
        <h1 id="practiceTitle" tabindex="-1">Practice</h1>
        ${d.words ? html`<p class="practice-sub">${d.due} due · ${VS.plural(d.learnToday, "new word")} left today</p>` : ""}
      </div>
    </header>`;

  const emptyCard = () => html`
    <section class="practice-empty" aria-labelledby="practiceEmptyTitle">
      <span class="practice-ico" aria-hidden="true">${icon("cards")}</span>
      <h2 id="practiceEmptyTitle">Start with five words</h2>
      <p>Add your first word, or let VOLISH fill your library with five complete cards for your level.</p>
      <div class="practice-empty-actions">
        <a class="btn btn-primary" href="#/add">${icon("plus")} Add a word</a>
        <button class="btn" type="button" data-action="practice-starters">${icon("sparkles")} Get 5 starter words</button>
      </div>
    </section>`;

  VS.views.practice = {
    title: () => "Practice",

    render() {
      const d = VS.practiceData();
      if (!d.words) {
        return html`
          <div class="page view-enter">
            ${head(d)}
            ${emptyCard()}
          </div>`;
      }
      const next = d.next;
      return html`
        <div class="page view-enter">
          ${head(d)}
          <div class="practice-sections">
            <section class="practice-next" aria-labelledby="practiceNextLabel">
              <h2 class="practice-label" id="practiceNextLabel">Next step</h2>
              <p class="practice-sentence">${sentence(next)}</p>
              ${next.href ? html`<a class="btn btn-primary practice-next-btn" href="${next.href}" aria-label="${next.ariaLabel || next.label}"><span>${next.label}</span>${icon("chevron-right", "icon-sm")}</a>` : ""}
              ${next.quiet ? html`<p class="practice-quiet">${next.quiet}</p>` : ""}
            </section>
            <div class="practice-main">
              <div class="practice-pair">
                <a class="practice-tile" href="#/quick" aria-label="Quick 5, the words that matter most">
                  <span class="practice-ico" aria-hidden="true">${icon("bolt")}</span>
                  <span class="practice-copy"><span class="practice-title">Quick 5</span><span class="practice-detail">The words that matter most</span></span>
                  <span class="practice-go" aria-hidden="true">${icon("chevron-right")}</span>
                </a>
                <a class="practice-tile" href="#/new/cards" aria-label="Learn new words, ${d.learnToday ? `${d.learnToday} left today` : "nothing new today"}">
                  <span class="practice-ico" aria-hidden="true">${icon("cards-new")}</span>
                  <span class="practice-copy"><span class="practice-title">Learn new words</span><span class="practice-detail">${d.learnToday ? `${d.learnToday} left today` : "Nothing new today"}</span></span>
                  <span class="practice-go" aria-hidden="true">${icon("chevron-right")}</span>
                </a>
              </div>
              ${d.todayCount ? html`
              <section aria-labelledby="practiceTodayLabel">
                <h2 class="practice-label" id="practiceTodayLabel"><span>Practise today's words</span><span>${VS.plural(d.todayCount, "word")}</span></h2>
                <div class="practice-today-grid">${d.todayModes.map(todayTile)}</div>
              </section>` : ""}
            </div>
            <section class="practice-focus-section" aria-labelledby="practiceFocusLabel">
              <h2 class="practice-label" id="practiceFocusLabel">Focus on</h2>
              <div class="practice-focus">
                ${focusRow("Tricky words", "Words you keep missing", d.trickyCount, "tricky", d.trickyModes)}
                <a class="practice-row" href="#/pairs" aria-label="Words you mix up, Pairs, ${VS.plural(d.pairsCount, "pair")}">
                  <span class="practice-ico" aria-hidden="true">${icon("swap")}</span>
                  <span class="practice-copy"><span class="practice-title">Words you mix up</span><span class="practice-detail">Pairs</span></span>
                  <span class="practice-count" aria-hidden="true">${d.pairsCount}</span>
                  <span class="practice-go" aria-hidden="true">${icon("chevron-right")}</span>
                </a>
                ${focusRow("Your whole library", "Any activity", d.words, "all", d.allModes)}
              </div>
            </section>
          </div>
        </div>`;
    },

    actions: {
      "practice-toggle"(el) {
        const pane = el.getAttribute("aria-controls") && document.getElementById(el.getAttribute("aria-controls"));
        const open = el.getAttribute("aria-expanded") === "true";
        el.setAttribute("aria-expanded", String(!open));
        if (pane) pane.hidden = open;
      },
      // The empty page's starter door, mirroring the Library card's
      // seed-starters: no profile yet goes to first run; otherwise
      // seed this level's five starters and stay on the page, re-
      // rendered with words to practise.
      "practice-starters"() {
        if (!VS.profileSet()) { location.hash = "#/start"; return; }
        const result = VS.seedStarters(VS.myLevel());
        if (!result || !result.added.length) {
          VS.toast("Your starter words are already in your library.");
          return;
        }
        VS.app.render();
        VS.toast(`${result.added.length} starter words are ready.`);
        // The render replaced the button that had focus; land it on
        // the new page's primary action instead of dropping to <body>.
        const first = document.querySelector(".practice-next-btn") || document.querySelector("#practiceTitle");
        if (first) first.focus({ preventScroll: true });
      },
    },
  };
})();
