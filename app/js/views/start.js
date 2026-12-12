/* views/start.js — the first screen: one word, two choices.
   ------------------------------------------------------------------
   A new learner should not meet a marketing page or an empty library,
   and should not be asked to name a CEFR level before seeing a single
   word. This screen shows one real starter word first — the word, its
   pronunciation, its definition, and an example (it swaps per level) —
   and asks the only two questions the app needs, on one screen:

     1. Your country          → the dialect for future meanings
        (settings.dialect), named in the line under the select.
     2. Your English level?  → how new words are pitched
        (settings.level; the preview word changes with the choice).

   Both answers have sensible defaults (Egypt, A2), so the primary
   button works on the first tap. Nothing is written to Settings until
   that tap; an unfinished choice survives a tab restore or duplicate
   as a session draft in this file only (see the check.py exception) —
   sessionStorage does not survive a fresh tab. Finishing
   seeds five complete starter cards for the chosen level, saved
   offline — the first lesson works with no network and no AI call.

   Country and level changes patch the page in place (preview word,
   dialect line, button label) instead of re-rendering it, so focus
   never moves and the word simply settles into its new shape. */
(function () {
  "use strict";
  const { html, icon } = VS;

  /* Level codes and names come from the one source (VS.LEVELS in
     core/learner-profile.js, shared with the profile sheet); only the
     first-run tip under each card is local copy. */
  const LEVEL_TIPS = {
    A1: "Everyday words: food, home, family.",
    A2: "Simple sentences about things you know.",
    B1: "Work and travel. Say what you think.",
    B2: "News and study. Harder ideas, in longer texts.",
    C1: "Long, serious writing for work and study.",
    C2: "English at its hardest.",
  };
  const LEVELS = (VS.LEVELS || []).map((l) => [l.code, l.name, LEVEL_TIPS[l.code] || l.desc]);

  /* The country list is built from VS.DIALECTS — the one source for the
     Arabic the app writes in. These are the two extra pieces each entry
     needs: an ISO stamp and an English name for the country and the
     dialect. Egypt is first because it is the default. */
  const COUNTRY_ORDER = [
    "eg", "sa", "ae", "kw", "qa", "bh", "om", "ye", "iq", "sy", "lb", "jo",
    "ps", "sd", "ly", "tn", "dz", "ma", "mr", "so", "dj", "km", "msa",
  ];
  /* ISO stamp, English country name and display dialect all come from the
     one source (VS.DIALECT_META / VS.dialectDisplayName in learner-profile.js,
     shared with the profile sheet) so first run and Settings never drift. */
  const COUNTRY_META = {};
  COUNTRY_ORDER.forEach((value) => {
    const m = (VS.DIALECT_META || {})[value] || {};
    COUNTRY_META[value] = [
      m.iso || value.slice(0, 2).toUpperCase(),
      m.country || value.toUpperCase(),
      VS.dialectDisplayName ? VS.dialectDisplayName(value) : value.toUpperCase(),
    ];
  });

  const COUNTRIES = (() => {
    const list = COUNTRY_ORDER
      .map((value) => {
        const d = VS.DIALECTS.find((x) => x[0] === value);
        if (!d) return null;
        const meta = COUNTRY_META[value] ||
          [value.slice(0, 2).toUpperCase(), d[0].toUpperCase(), d[1].replace(/\s*\(.*$/, "")];
        return { value, iso: meta[0], name: meta[1], dialect: meta[2], ar: d[2], ai: d[1] };
      })
      .filter(Boolean);
    /* If a dialect is added to VS.DIALECTS later, it still appears here
       before its card metadata is written; the code is enough (the page
       is English only, so the fallback name is never Arabic script). */
    VS.DIALECTS.forEach((d) => {
      if (list.some((c) => c.value === d[0])) return;
      list.push({
        value: d[0],
        iso: d[0].slice(0, 2).toUpperCase(),
        name: d[0].toUpperCase(),
        dialect: d[1].replace(/\s*\(.*$/, ""),
        ar: d[2],
        ai: d[1],
      });
    });
    return list;
  })();

  /* The same country data feeds the small stamp beside the wordmark,
     so the code and the English name never drift from first run. */
  VS.countryInfo = (value) => COUNTRIES.find((c) => c.value === value) || null;

  let country = "eg";
  let level = "A2";

  const hasWords = () => VS.allWords().length > 0;
  const countryOf = () => COUNTRIES.find((c) => c.value === country) || COUNTRIES[0];
  const levelOf = () => LEVELS.find((l) => l[0] === level) || LEVELS[1];
  const validCountry = (v) => COUNTRIES.some((c) => c.value === v);
  const validLevel = (v) => LEVELS.some((l) => l[0] === v);

  /** A fresh copy of a level's starter cards: the data is never mutated. */
  function startersFor(lv) {
    const list = (window.VS_STARTERS || {})[lv] || [];
    return JSON.parse(JSON.stringify(list));
  }

  /** Put a level's starter cards in the library. Shared with the empty state. */
  VS.seedStarters = function (lv) {
    const words = startersFor(lv);
    if (!words.length) return null;
    return VS.store.saveUserWords(words);
  };

  /** The preview is the level's first real card — the word the learner
      will meet first, shown honestly before they commit to anything. */
  const previewWord = () => startersFor(level)[0] || null;

  /* ── The unfinished-choice draft ────────────────────────────────
     Settings stay untouched until the last tap (writing them early
     would mark the profile set and strand a returning learner in an
     empty library). The two answers themselves ride in session
     storage instead — the one sanctioned exception in tools/check.py,
     adjacent to the theme/motto mirrors — so restoring or duplicating
     the tab mid-flow keeps the choices (sessionStorage does not
     survive a fresh tab), and finishing clears them. */
  function readDraft() {
    try {
      const d = JSON.parse(sessionStorage.getItem("volish-start-draft") || "null");
      return d && typeof d === "object" ? d : null;
    } catch (e) { return null; }
  }
  function saveDraft() {
    try { sessionStorage.setItem("volish-start-draft", JSON.stringify({ country, level })); } catch (e) { /* private mode: the defaults still carry the learner */ }
  }
  function clearDraft() {
    try { sessionStorage.removeItem("volish-start-draft"); } catch (e) { /* nothing to clear */ }
  }

  /* ── Copy helpers ─────────────────────────────────────────────── */

  /** What the country choice does, in one plain sentence. The page is
      English only; the dialect itself shows up later, in the meanings. */
  function dialectLine(c) {
    const note = ((VS.DIALECT_META || {})[c.value] || {}).note || "";
    if (c.value === "msa" || note.includes("Modern Standard")) {
      return "New words you add later will be explained in simple Arabic.";
    }
    if (note.includes("clear everyday")) {
      return "New words you add later will be explained in clear everyday Arabic.";
    }
    return `New words you add later will be explained in ${c.dialect}.`;
  }

  function levelHint(lv) {
    const first = startersFor(lv[0])[0];
    return html`<b>Level ${lv[0]}</b> — your first word will be <b>“${first.word}”</b>. You can change your level later.`;
  }

  function ctaLabel(known) {
    return known ? "Save and go to Library" : "Start with 5 starter words";
  }

  /* ── Markup ───────────────────────────────────────────────────── */

  function heroMarkup(known) {
    return html`
      <div class="start-hero">
        <h1 class="start-hero-title">English words you'll remember.</h1>
        <p class="start-hero-lede">${known ? "Change your country or your English level. Your words will not change." : "Tell us your country and your English level. We'll give you five words to learn first."}</p>
      </div>`;
  }

  function countryField(c) {
    return html`
      <fieldset class="start-field">
        <legend class="start-legend">Your country</legend>
        <div class="start-selectwrap">
          <select id="startCountry" name="dialect" aria-label="Your country" aria-describedby="startDialectNote">
            ${COUNTRIES.map((o) => html`<option value="${o.value}" ${country === o.value ? VS.raw("selected") : ""}>${o.name}</option>`)}
          </select>
          <span class="start-select-chev" aria-hidden="true">${icon("chevron-down")}</span>
        </div>
        <p class="start-hint" id="startDialectNote" aria-live="polite">${VS.flagChip ? VS.raw(`<span data-country-flag>${VS.flagChip(c.value, "start-country-flag")}</span>`) : ""}<span data-dialect-line>${dialectLine(c)}</span> <span class="start-hint-tail">You can change your country in Settings.</span></p>
      </fieldset>`;
  }

  function levelField() {
    return html`
      <fieldset class="start-field">
        <legend class="start-legend">Your English level</legend>
        <p class="start-hint start-hint-tip">Not sure? Pick the easier level. A1 is easiest and C2 is hardest. Choose one to see its first word.</p>
        <div class="start-levels">
          ${LEVELS.map(([code, name, note]) => html`
              <span class="start-level-opt">
                <input class="sr-only start-level-input" type="radio" name="level" id="lvl-${code}" value="${code}" ${level === code ? VS.raw("checked") : ""}>
                <label class="start-level-card" for="lvl-${code}">
                  <span class="start-level-top">
                    <span class="start-level-code">${code}</span>
                    <span class="start-level-name">${name}</span>
                    <span class="start-level-check" aria-hidden="true">${icon("check", "icon-sm")}</span>
                  </span>
                  <span class="start-level-note">${note}</span>
                </label>
              </span>`)}
        </div>
        <p class="start-hint" aria-live="polite"><span data-level-note>${levelHint(levelOf())}</span></p>
      </fieldset>`;
  }

  /* First-five words as nowrap clusters, so a comma never orphans at a
     line start: every word but the last carries its "," inside its span. */
  function firstFiveMarkup(lv) {
    const words = startersFor(lv);
    return html`${words.map((x, i) => (i === words.length - 1
      ? html`<span class="start-preview-words-item" lang="en">${x.word}</span>`
      : html`<span class="start-preview-words-item" lang="en">${x.word},</span> `))}`;
  }

  function previewMarkup(known) {
    const w = previewWord();
    const lv = levelOf();
    return html`
      <aside class="start-preview" aria-label="${known ? "A preview of a word at your level" : "A preview of your first word"}">
        <div class="start-wordcard study-surface">
          <div class="start-wordcard-top">
            <span class="start-wordcard-kind">${known ? "An example at your level" : "Your first word"}</span>
            <span class="badge ${VS.levelGroup(lv[0])} start-wordcard-badge" data-spec-badge>Level ${lv[0]}</span>
          </div>
          <div class="start-wordcard-body" data-spec-body>
            <div class="start-wordcard-wordrow">
              <p class="start-wordcard-word">
                <span class="mark" lang="en" data-spec-word>${w ? w.word : ""}</span>
                <span class="sr-only">Pronunciation </span><span class="start-wordcard-ipa" data-spec-ipa>${w ? w.ipa : ""}</span>
              </p>
              ${w ? html`<button class="speak-btn start-wordcard-speak" type="button" data-action="speak" data-say="${w.word}" aria-label="Hear ${w.word}">${icon("volume", "icon-sm")}</button>` : ""}
            </div>
            <p class="start-wordcard-def" data-spec-def>${w ? w.definition : ""}</p>
            ${w ? html`<p class="start-wordcard-ex" data-spec-ex>“${w.example}”</p>` : ""}
          </div>
        </div>
        <p class="start-preview-words">${known ? "Your new words at this level will look like this."
          : html`Your first five words: <span class="start-preview-words-list" data-first-words>${firstFiveMarkup(level)}</span>`}</p>
      </aside>`;
  }

  /* ── In-place patches (no re-render, no focus loss) ───────────── */

  function restart(el, cls) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;   // restart the animation
    el.classList.add(cls);
  }

  function patchCountry(root) {
    const el = root.querySelector("[data-dialect-line]");
    if (!el) return;
    el.textContent = dialectLine(countryOf());
    const flag = root.querySelector("[data-country-flag]");
    if (flag && VS.flagChip) flag.innerHTML = VS.flagChip(country, "start-country-flag");
    restart(el.closest(".start-hint") || el, "is-swapping");
  }

  function patchLevel(root) {
    const w = previewWord();
    const lv = levelOf();
    const put = (sel, text) => { const el = root.querySelector(sel); if (el) el.textContent = text; };
    put("[data-spec-word]", w ? w.word : "");
    put("[data-spec-ipa]", w ? w.ipa : "");
    put("[data-spec-def]", w ? w.definition : "");
    const ex = root.querySelector("[data-spec-ex]");
    if (ex) ex.textContent = w ? "“" + w.example + "”" : "";
    const speak = root.querySelector(".start-wordcard-speak");
    if (speak && w) { speak.dataset.say = w.word; speak.setAttribute("aria-label", "Hear " + w.word); }
    const firstWords = root.querySelector("[data-first-words]");
    if (firstWords) firstWords.innerHTML = String(firstFiveMarkup(level));
    const badge = root.querySelector("[data-spec-badge]");
    if (badge) {
      badge.textContent = `Level ${lv[0]}`;
      badge.className = "badge start-wordcard-badge " + VS.levelGroup(lv[0]);
    }
    const note = root.querySelector("[data-level-note]");
    if (note) note.innerHTML = String(levelHint(lv));
    restart(note ? note.closest(".start-hint") : null, "is-swapping");
    restart(root.querySelector("[data-spec-body]"), "is-swapping");
  }

  function finish() {
    /* Seed first, save second: if the words cannot be added, stay here
       and say so — never land a new learner in an empty library in
       silence. (The starter data is completeness-checked by
       tools/check.py, so this is a guard, not an expected path.) */
    if (!hasWords()) {
      let result = null;
      try {
        result = VS.seedStarters(level);
      } catch (e) {
        result = null;
      }
      if (!result || !result.added || !result.added.length) {
        VS.toast("We could not save your five words. Please try again.");
        return;
      }
      // seedStarters → saveUserWords → VS.addWords returns normalized
      // word objects (id/word/arabic) — the same shape import.js
      // save() passes to celebrateAdded (views/shared.js).
      if (VS.celebrateAdded) VS.celebrateAdded(result.added);
      else VS.toast(`${result.added.length} starter words are ready. Start with the first one.`);
    }
    VS.store.setSetting("level", level);
    VS.store.setSetting("dialect", country);
    clearDraft();
    location.hash = "#/";
  }

  VS.views.start = {
    title: () => "Choose your country and level",

    start() {
      const savedLevel = VS.myLevel();
      level = validLevel(savedLevel) ? savedLevel : "A2";
      const savedCountry = VS.store.settings().dialect;
      country = validCountry(savedCountry) ? savedCountry : "eg";
      /* Country precedence: a valid saved setting, then this session's
         unfinished draft (only when the saved setting was invalid),
         then the browser language's region, then Egypt. An unfinished
         choice from this session fills each field whose saved setting
         was invalid: restoring or duplicating the tab mid-flow must
         not silently reset the learner (a fresh tab starts from the
         defaults, and a saved setting always wins). */
      const draft = readDraft();
      if (draft) {
        if (!validLevel(savedLevel) && validLevel(draft.level)) level = draft.level;
        if (!validCountry(savedCountry) && validCountry(draft.country)) country = draft.country;
      }
      if (!validCountry(savedCountry) && !(draft && validCountry(draft.country))) {
        try {
          const langs = (Array.isArray(navigator.languages) && navigator.languages.length ? navigator.languages.slice() : [])
            .concat(navigator.language ? [navigator.language] : []);
          for (const lang of langs) {
            let region = null;
            try { region = new Intl.Locale(lang).region; } catch (e) { /* fall through to the regex */ }
            if (!region) {
              const m = String(lang).match(/[-_]([A-Za-z]{2})$/);
              region = m ? m[1] : null;
            }
            if (region && validCountry(region.toLowerCase())) { country = region.toLowerCase(); break; }
          }
        } catch (e) { /* no language to read: Egypt, the default, stands */ }
      }
    },

    render() {
      const known = hasWords();
      const c = countryOf();
      return html`
        <div class="page start-page view-enter">
          <header class="start-top">
            <a class="start-brand" href="#/" aria-label="VOLISH — home">${VS.brandMark}<span class="start-brand-name">VOLISH</span></a>
            ${known
              ? html`<a class="start-exit" href="#/library">${icon("arrow-left", "icon-sm")} Back to Library</a>`
              : ""}
          </header>

          <div class="start-grid">
            ${heroMarkup(known)}

            ${previewMarkup(known)}

            <form class="start-form" id="startForm" novalidate aria-label="Choose your country and level">
              ${countryField(c)}
              ${levelField()}
              <div class="start-submit">
                <div class="start-actions">
                  <button class="btn btn-primary btn-lg start-cta" type="submit">
                    <span data-cta-label>${ctaLabel(known)}</span>
                    ${icon("arrow-right", "icon-sm")}
                  </button>
                </div>
                <p class="start-reassure">${icon("lock", "icon-sm")}<span>
                  ${known ? "You can change both answers at any time in Settings."
                    : "5 complete starter words, saved on this device. No account needed."}
                </span></p>
              </div>
            </form>
          </div>

          <footer class="start-foot">
            <p class="start-foot-credit">Made by ${VS.credit.link()}.</p>
          </footer>
        </div>`;
    },

    mount(root) {
      /* The shell carries one crawlable sr-only h1 (app/page.html);
         this screen has its own visible h1, so the shell one is hidden from
         assistive tech while the start screen is up (see leave()). */
      const shellH1 = document.querySelector("body > h1.sr-only");
      if (shellH1) shellH1.setAttribute("aria-hidden", "true");
      const form = VS.$("#startForm", root);
      if (!form) return;
      form.addEventListener("change", (e) => {
        const t = e.target;
        if (t.id === "startCountry") {
          if (!validCountry(t.value)) return;
          country = t.value;
          patchCountry(root);
          saveDraft();
        } else if (t.name === "level" && validLevel(t.value)) {
          level = t.value;
          patchLevel(root);
          const cta = root.querySelector("[data-cta-label]");
          if (cta) cta.textContent = ctaLabel(hasWords());
          saveDraft();
        }
      });
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const sel = VS.$("#startCountry", root);
        if (sel && validCountry(sel.value)) country = sel.value;
        const radio = root.querySelector("input[name=level]:checked");
        if (radio && validLevel(radio.value)) level = radio.value;
        finish();
      });
    },

    leave() {
      const shellH1 = document.querySelector("body > h1.sr-only");
      if (shellH1) shellH1.removeAttribute("aria-hidden");
    },
  };
})();
