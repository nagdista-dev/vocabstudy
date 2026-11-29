/* views/start.js — the first screen: choose Arabic, then a level, meet five words.
   ------------------------------------------------------------------
   A new learner should not meet a marketing page or an empty library. This
   screen asks the two things the app needs — Arabic dialect first, then CEFR
   level — and shows the five complete cards that will be waiting after the
   first tap.

   The words come from assets/data/starters.js, so nothing is fetched and the
   first lesson works offline. The Arabic in those cards is clear Arabic for
   everyone; the chosen dialect is saved for every meaning the AI writes later.

   Nothing is saved until "Add these 5 words and start": closing the tab while
   choosing leaves the learner on this screen next time, not in an empty app. */
(function () {
  "use strict";
  const { html, icon } = VS;

  const LEVELS = [
    ["A1", "Beginner", "Everyday words for food, home and people."],
    ["A2", "Elementary", "Simple ideas and everyday situations."],
    ["B1", "Intermediate", "Work, travel and opinions."],
    ["B2", "Upper-mid", "News, study and abstract ideas."],
    ["C1", "Advanced", "Nuance, argument and professional writing."],
    ["C2", "Proficient", "Precise, formal and idiomatic English."],
  ];

  let level = "";
  let dialect = "";

  const hasWords = () => VS.allWords().length > 0;
  const ready = () => !!(level && dialect);
  const levelName = () => (LEVELS.find((l) => l[0] === level) || [])[1] || "";
  const dialectOf = () => VS.DIALECTS.find((d) => d[0] === dialect) || null;
  const dialectName = () => {
    const d = dialectOf();
    return d ? d[2] + " · " + d[3] : "";
  };

  /** A fresh copy of the five cards for a level: the data must never be mutated. */
  function startersFor(lv) {
    const list = (window.VS_STARTERS || {})[lv] || [];
    return JSON.parse(JSON.stringify(list));
  }
  VS.startersFor = startersFor;

  /** Put a level's starter cards in the library. Shared with the empty state. */
  VS.seedStarters = function (lv) {
    const words = startersFor(lv);
    if (!words.length) return null;
    return VS.store.saveUserWords(words);
  };

  function previewMarkup() {
    if (!level) {
      return html`
        <div class="start-preview-empty">
          <span class="start-preview-empty-ico" aria-hidden="true">${icon("cards")}</span>
          <p><b>Five words, ready to go.</b></p>
          <p>Choose a level and its five complete cards appear here — Arabic, meaning, example, pronunciation and a memory hook.</p>
        </div>`;
    }
    return html`
      <ol class="start-words">
        ${startersFor(level).map((w) => html`
          <li class="start-word">
            <div class="start-word-top">
              <div class="start-word-main">
                <b class="start-word-hw">${w.word}</b>
                <span class="start-word-ipa">${w.ipa}</span>
                <span class="start-word-meta">${w.type} · ${w.level}</span>
              </div>
              <p class="start-word-ar" lang="ar" dir="rtl">${w.arabic}</p>
              ${VS.speech.supported ? html`<button class="start-word-speak" type="button" data-action="speak" data-say="${w.word}" aria-label="Hear ${w.word}">${icon("volume", "icon-sm")}</button>` : ""}
            </div>
            <p class="start-word-def">${w.definition}</p>
            <p class="start-word-ex" dir="auto">“${w.example}”</p>
          </li>`)}
      </ol>`;
  }

  function ctaNote() {
    if (!dialect) return "Choose your Arabic to start.";
    if (!level) return "Choose a level to prepare your five words.";
    return "Saved on this device. Edit or delete them like any other word.";
  }

  VS.views.start = {
    title: () => "Set up your learning",
    crumbs: () => [],

    start() {
      level = VS.myLevel();
      dialect = VS.store.settings().dialect || "";
    },

    render() {
      return html`
        <div class="page start-page view-enter">
          <div class="start-shell">
            <header class="start-top">
              <a class="start-brand" href="#/" aria-label="VocabStudy">${VS.brandMark}<span class="start-brand-name">VocabStudy</span></a>
              ${hasWords() ? html`<a class="start-exit" href="#/">${icon("arrow-left", "icon-sm")} Back to Today</a>` : ""}
            </header>

            <div class="start-hero">
              <p class="start-kicker">${icon("sparkles", "icon-sm")} Your first five words, ready</p>
              <h1 class="start-title">Your Arabic first.<br><mark class="mark">Then your level.</mark></h1>
              <p class="start-lede">Choose the Arabic you think in, then the English you are learning. VocabStudy fills your library with five complete words for that level — meaning, example, pronunciation and a mistake to avoid — before your first lesson.</p>
            </div>

            <div class="start-board">
              <div class="start-setup">
                <section class="start-panel" aria-labelledby="startArabicTitle">
                  <div class="start-step-head">
                    <span class="start-num" aria-hidden="true">1</span>
                    <div class="start-step-copy">
                      <h2 id="startArabicTitle">Your Arabic</h2>
                      <p class="start-step-note">New AI meanings use this dialect. These five starter words use clear Arabic everyone understands.</p>
                    </div>
                  </div>
                  <label class="start-select">
                    <span class="start-select-label">${icon("translate", "icon-sm")} Where are you from?</span>
                    <select id="startDialect" aria-label="Your Arabic dialect">
                      <option value="">Choose your Arabic…</option>
                      ${VS.DIALECTS.map(([v, , place, dia]) => html`
                        <option value="${v}" ${dialect === v ? VS.raw("selected") : ""}>${place} — ${dia}</option>`)}
                    </select>
                  </label>
                  <p class="start-dialect-note">${dialect
                    ? html`New words will be written in <bdi lang="ar" dir="rtl">${dialectName()}</bdi>.`
                    : "You can change this later in Settings."}</p>
                </section>

                <section class="start-panel" aria-labelledby="startLevelTitle">
                  <div class="start-step-head">
                    <span class="start-num" aria-hidden="true">2</span>
                    <div class="start-step-copy">
                      <h2 id="startLevelTitle">Your English level</h2>
                      <p class="start-step-note">Not sure? Start one step lower than you think. You can change it any time in Settings.</p>
                    </div>
                  </div>
                  <div class="start-levels">
                    ${LEVELS.map(([code, name, note]) => html`
                      <button class="start-level" type="button" data-action="start-level" data-value="${code}" aria-pressed="${level === code}">
                        <span class="start-level-code">${code}</span>
                        <span class="start-level-name">${name}</span>
                        <small class="start-level-note">${note}</small>
                      </button>`)}
                  </div>
                </section>
              </div>

              <section class="start-preview" aria-labelledby="startPreviewTitle">
                <header class="start-preview-head">
                  <div>
                    <p class="start-preview-kicker">Ready when you are</p>
                    <h2 id="startPreviewTitle">Your first five words</h2>
                  </div>
                  ${level ? html`<span class="start-preview-level ${VS.levelGroup(level)}">${level}</span>` : ""}
                </header>
                <div id="startPreviewBody" aria-live="polite">${previewMarkup()}</div>
                <p class="start-preview-note">${icon("check", "icon-sm")}<span>Complete cards: Arabic, meaning, example, IPA, a memory hook and one mistake to avoid.</span></p>
              </section>

              <div class="start-cta-box">
                <button class="btn btn-primary btn-lg start-cta" type="button" data-action="start-go" ${ready() ? "" : VS.raw("disabled")}>
                  ${icon("sparkles", "icon-sm")}<span>Add these 5 words and start</span>${icon("arrow-right", "icon-sm")}
                </button>
                <p class="start-cta-note">${ctaNote()}</p>
              </div>
            </div>

            <footer class="start-foot">
              <p class="start-foot-line">${icon("lock", "icon-sm")} No account, no server. Your words stay on this device.</p>
              <p class="start-foot-credit">Made by ${VS.credit.link()}.</p>
              <a class="start-foot-about" href="about.html" hreflang="ar" lang="ar" dir="rtl">اقرأ عن التطبيق بالعربي</a>
            </footer>
          </div>
        </div>`;
    },

    mount(root) {
      const sel = VS.$("#startDialect", root);
      if (sel) sel.addEventListener("change", () => {
        dialect = sel.value;
        VS.app.render();
      });
    },

    actions: {
      "start-level"(el) {
        level = el.dataset.value;
        VS.app.render();
      },
      "start-go"() {
        if (!ready()) return;
        VS.store.setSetting("level", level);
        VS.store.setSetting("dialect", dialect);
        const result = VS.seedStarters(level);
        if (result && result.added.length) {
          VS.toast(`${result.added.length} words are ready. Start with the first one.`);
        } else if (result && result.skipped.length) {
          VS.toast("Your starter words are already in your library.");
        }
        location.hash = "#/";
      },
    },
  };
})();
