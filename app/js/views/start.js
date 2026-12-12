/* views/start.js — first run: three short steps to a working library.
   ------------------------------------------------------------------
   The app opens on the setup desk, not an empty library. The screen
   does one job at a time:

     1. Where your Arabic is from  → settings.dialect, from one country
        select (English options only; the dialect name appears under it).
     2. How much English you know  → settings.level, six radio cards on
        one visible scale, with the real first word named live.
     3. The first five            → the actual starter card, the five
        words, and one honest action.

   The first step carries the welcome: a value line, one lede, and the
   first question, so there is no tap spent on a screen that only says
   hello (the boot splash already did that). Both answers have defaults
   (Egypt, A2), so the primary action works on the first tap. Nothing
   reaches Settings until the last tap; an unfinished choice rides in a
   session draft (the sanctioned sessionStorage exception in
   tools/check.py) so a restored or duplicated tab keeps it. Finishing
   seeds five complete starter cards for the chosen level — offline, no
   AI call — only when the library is empty.

   Steps are in-page, and the browser Back button walks them (one
   pushState per forward step; popstate re-renders without pushing).
   Nothing is re-rendered on a country or level change: the live fields
   are patched in place, so focus never moves and the card settles into
   its new shape. Every visible class has a rule in views/start.css. */
(function () {
  "use strict";
  const { html, icon } = VS;

  /* Level codes and names come from the one source (VS.LEVELS in
     core/learner-profile.js, shared with the profile sheet); only the
     first-run note under each card is local copy. */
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
     Arabic the app writes in. The metadata (ISO stamp, English country
     name, region, display dialect) comes from VS.DIALECT_META /
     VS.dialectDisplayName so first run and the profile sheet never drift. */
  const COUNTRY_ORDER = [
    "eg", "sa", "ae", "kw", "qa", "bh", "om", "ye", "iq", "sy", "lb", "jo",
    "ps", "sd", "ly", "tn", "dz", "ma", "mr", "so", "dj", "km", "msa",
  ];
  const COUNTRY_META = {};
  COUNTRY_ORDER.forEach((value) => {
    const m = (VS.DIALECT_META || {})[value] || {};
    COUNTRY_META[value] = [
      m.iso || value.slice(0, 2).toUpperCase(),
      m.country || value.toUpperCase(),
      VS.dialectDisplayName ? VS.dialectDisplayName(value) : value.toUpperCase(),
      m.region || null,
    ];
  });

  const COUNTRIES = (() => {
    const list = COUNTRY_ORDER
      .map((value) => {
        const d = VS.DIALECTS.find((x) => x[0] === value);
        if (!d) return null;
        const meta = COUNTRY_META[value] ||
          [value.slice(0, 2).toUpperCase(), d[0].toUpperCase(), d[1].replace(/\s*\(.*$/, ""), null];
        return { value, iso: meta[0], name: meta[1], dialect: meta[2], region: meta[3], ai: d[1] };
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
        region: (VS.DIALECT_META || {})[d[0]] ? (VS.DIALECT_META[d[0]].region || null) : null,
        ai: d[1],
      });
    });
    return list;
  })();

  /* The select groups the 23 picks by the same regions the profile sheet
     uses (VS.REGIONS is the one list; "All" is that sheet's filter, not a
     place). Clear Arabic is its own first option — it is a register, not a
     country — and every place with an Arabic dialect follows by region. */
  const REGION_ORDER = (VS.REGIONS || []).filter((r) => r !== "All");
  const COUNTRY_GROUPS = (() => {
    const groups = [];
    const used = new Set(["msa"]);
    REGION_ORDER.forEach((region) => {
      const list = COUNTRIES.filter((c) => c.value !== "msa" && c.region === region);
      if (!list.length) return;
      list.forEach((c) => used.add(c.value));
      groups.push({ region, list });
    });
    const rest = COUNTRIES.filter((c) => !used.has(c.value));
    if (rest.length) groups.push({ region: "More places", list: rest });
    return groups;
  })();
  const CLEAR_ARABIC = COUNTRIES.find((c) => c.value === "msa") || null;

  /* The same country data feeds the small stamp beside the wordmark,
     so the code and the English name never drift from first run. */
  VS.countryInfo = (value) => COUNTRIES.find((c) => c.value === value) || null;

  let country = "eg";
  let level = "A2";
  let step = "country";
  let known = false;
  let rootEl = null;

  const STEPS = ["country", "level", "ready"];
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
     empty library). The two answers themselves ride in session storage
     instead — the one sanctioned exception in tools/check.py — so
     restoring or duplicating the tab mid-flow keeps the choices
     (sessionStorage does not survive a fresh tab), and finishing clears
     them. */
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
      return "Meanings will be in clear Modern Standard Arabic.";
    }
    if (note.includes("clear everyday")) {
      return "Meanings will be in clear everyday Arabic.";
    }
    return `Meanings will be in ${c.dialect}.`;
  }

  function ctaLabel() {
    if (step === "ready") return known ? "Save and go Home" : "Add 5 words";
    return "Continue";
  }

  function reassureText() {
    if (step === "country") {
      return "No account. Nothing is saved until you finish.";
    }
    if (step === "level") {
      return "Both answers stay on this device. No account.";
    }
    return known
      ? "Change both answers any time in Settings."
      : "Saved to your library. Works offline.";
  }

  function stepLabel(index) {
    return `Step ${index + 1} of 3`;
  }

  /* ── The illustration ─────────────────────────────────────────────
     One index card, in the app's own paper language, carrying the real
     first A2 word and its real sense. Six review days sit on a measured
     rail below it — log-spaced, as the schedule itself is. No mascot,
     no gradients, no Arabic. Decorative only: the stage line and the
     copy carry the meaning, and the aria-hidden SVG is never read out. */
  function artMarkup() {
    return html`
      <svg class="start-art" viewBox="0 0 520 420" aria-hidden="true" focusable="false">
        <g transform="rotate(3 260 180)">
          <rect x="96" y="78" width="356" height="216" rx="12" style="fill: var(--hero-ink)" opacity=".08"/>
        </g>
        <g transform="rotate(-1.2 260 180)">
          <rect x="88" y="70" width="356" height="216" rx="12" style="fill: var(--hero-ink)" opacity=".12"/>
        </g>
        <g transform="rotate(-2 260 180)">
          <rect x="80" y="62" width="356" height="216" rx="12" style="fill: var(--paper-card); stroke: var(--line-strong)" stroke-width="1.5"/>
          <rect x="104" y="86" width="46" height="24" rx="6" style="fill: var(--lvl-a-soft)"/>
          <text x="127" y="103" text-anchor="middle" style="font-family: var(--font-body); fill: var(--lvl-a)" font-size="14" font-weight="700">A2</text>
          <g class="start-art-mark">
            <rect x="102" y="137" width="238" height="36" rx="2" style="fill: var(--mark)" transform="rotate(-1 221 155)"/>
          </g>
          <text x="104" y="170" style="font-family: var(--font-word); fill: var(--on-mark)" font-size="72" font-weight="700">advice</text>
          <text x="104" y="200" style="font-family: var(--font-ipa); fill: var(--ink-2)" font-size="22">/ədˈvaɪs/</text>
          <line x1="104" y1="222" x2="412" y2="222" style="stroke: var(--line)" stroke-width="1.5"/>
          <text x="104" y="250" style="font-family: var(--font-body); fill: var(--ink-2)" font-size="20">helpful suggestion</text>
          <g>
            <circle cx="398" cy="160" r="17" style="fill: var(--mark-soft)"/>
            <path d="M392 154h4l5-4v11l-5-4h-4z" fill="none" style="stroke: var(--on-mark-soft)" stroke-width="1.8" stroke-linejoin="round"/>
            <path d="M405 156a5.5 5.5 0 0 1 0 8" fill="none" style="stroke: var(--on-mark-soft)" stroke-width="1.8" stroke-linecap="round"/>
          </g>
        </g>
        <line class="start-art-rail" pathLength="1" x1="80" y1="360" x2="440" y2="360" style="stroke: var(--hero-ink)" stroke-opacity=".3" stroke-width="2"/>
        <g style="font-family: var(--font-body)" font-size="20" font-weight="600" text-anchor="middle">
          <circle cx="80" cy="360" r="22" style="fill: var(--hero-ink)"/>
          <text x="80" y="367" style="fill: var(--hero-bg)">1</text>
          <circle cx="178" cy="360" r="22" style="fill: var(--hero-bg); stroke: var(--hero-ink)" stroke-width="1.8"/>
          <text x="178" y="367" style="fill: var(--hero-ink)">3</text>
          <circle cx="252" cy="360" r="22" style="fill: var(--hero-bg); stroke: var(--hero-ink)" stroke-width="1.8"/>
          <text x="252" y="367" style="fill: var(--hero-ink)">7</text>
          <circle cx="313" cy="360" r="22" style="fill: var(--hero-bg); stroke: var(--hero-ink)" stroke-width="1.8"/>
          <text x="313" y="367" style="fill: var(--hero-ink)">14</text>
          <circle cx="381" cy="360" r="22" style="fill: var(--hero-bg); stroke: var(--hero-ink)" stroke-width="1.8"/>
          <text x="381" y="367" style="fill: var(--hero-ink)">30</text>
          <circle cx="440" cy="360" r="22" style="fill: var(--hero-ink)"/>
          <text x="440" y="367" style="fill: var(--hero-bg)">60</text>
        </g>
      </svg>`;
  }

  /* ── Markup ───────────────────────────────────────────────────── */

  function countryOptions() {
    return html`
      ${CLEAR_ARABIC ? html`
        <option value="msa" ${country === "msa" ? VS.raw("selected") : ""}>Clear Arabic — understood everywhere</option>` : ""}
      ${COUNTRY_GROUPS.map((g) => html`
        <optgroup label="${g.region}">
          ${g.list.map((o) => html`<option value="${o.value}" ${country === o.value ? VS.raw("selected") : ""}>${o.name}</option>`)}
        </optgroup>`)}`;
  }

  function countryField() {
    const c = countryOf();
    return html`
      <div class="start-ask">
        <label class="start-question" for="startCountry">Where is your Arabic from?</label>
        <div class="start-selectwrap">
          <span class="start-select-flag" data-select-flag aria-hidden="true">${VS.raw(VS.flagChip(c.value))}</span>
          <select id="startCountry" name="dialect">
            ${countryOptions()}
          </select>
          <span class="start-select-chev" aria-hidden="true">${icon("chevron-down")}</span>
        </div>
        <div class="start-dialect" aria-live="polite">
          <span class="start-dialect-flag" data-dialect-flag aria-hidden="true">${VS.raw(VS.flagChip(c.value))}</span>
          <span class="start-dialect-text">
            <strong class="start-dialect-name" data-dialect-name>${c.dialect}</strong>
            <span class="start-dialect-line" data-dialect-line>${dialectLine(c)}</span>
          </span>
        </div>
        <p class="start-hint">You can change this any time in Settings.</p>
      </div>`;
  }

  function levelField() {
    return html`
      <fieldset class="start-field" aria-describedby="startLevelHint">
        <legend class="sr-only">Your English level</legend>
        <div class="start-scale" aria-hidden="true"><span>A1 · easiest</span><span>C2 · hardest</span></div>
        <div class="start-levels">
          ${LEVELS.map(([code, name, note]) => html`
            <div class="start-level-opt">
              <input class="sr-only start-level-input" type="radio" name="level" id="lvl-${code}" value="${code}" ${level === code ? VS.raw("checked") : ""}>
              <label class="start-level-card" for="lvl-${code}">
                <span class="start-level-code">${code}</span>
                <span class="start-level-text">
                  <span class="start-level-name">${name}</span>
                  <span class="start-level-note">${note}</span>
                </span>
                <span class="start-level-check" aria-hidden="true">${icon("check", "icon-sm")}</span>
              </label>
            </div>`)}
        </div>
        <p class="start-hint" id="startLevelHint">Not sure? Pick the easier level — you can change it any time.</p>
        <p class="start-firstword" aria-live="polite">Your first word will be <strong data-first-word>${previewWord() ? previewWord().word : ""}</strong>.</p>
      </fieldset>`;
  }

  function readyMarkup() {
    const w = previewWord();
    return html`
      <div class="start-wordcard study-surface">
        <div class="start-wordcard-top">
          <span class="start-wordcard-kind">${known ? "A word at your level" : "Your first word"}</span>
          <span class="badge ${VS.levelGroup(level)} start-wordcard-badge" data-ready-badge>Level ${level}</span>
        </div>
        <div class="start-wordcard-body" data-ready-body>
          <div class="start-wordcard-wordrow">
            <p class="start-wordcard-word">
              <span class="mark" data-ready-word>${w ? w.word : ""}</span>
              <span class="start-wordcard-ipa" data-ready-ipa>${w ? w.ipa : ""}</span>
            </p>
            ${w ? html`<button class="speak-btn start-wordcard-speak" type="button" data-action="speak" data-say="${w.word}" aria-label="Hear ${w.word}">${icon("volume", "icon-sm")}</button>` : ""}
          </div>
          <p class="start-wordcard-def" data-ready-def>${w ? w.definition : ""}</p>
          ${w ? html`<p class="start-wordcard-ex" data-ready-ex>“${w.example}”</p>` : ""}
        </div>
      </div>
      <div class="start-five" data-five ${known ? VS.raw("hidden") : ""}>
        <p class="start-five-label">All five, ready to practise</p>
        <ol class="start-five-list" data-five-list>${fiveMarkup()}</ol>
      </div>`;
  }

  function fiveMarkup() {
    return html`${startersFor(level).map((x, i) => html`
      <li class="start-five-item"><span class="start-five-num">${String(i + 1).padStart(2, "0")}</span><span class="start-five-word">${x.word}</span></li>`)}`;
  }

  function welcomeStep() {
    return html`
      <p class="start-kicker">Welcome <span class="start-kicker-soft">· about a minute</span></p>
      <h1 class="start-title start-title-display" id="startTitleCountry" tabindex="-1" data-step-title>English that stays.</h1>
      <p class="start-lede">Keep the words you meet. Each one comes back on day 1, 3, 7, 14, 30 and 60 — until it stays.</p>`;
  }

  function setupStep() {
    return html`
      <p class="start-kicker">Setup</p>
      <h1 class="start-title" id="startTitleCountry" tabindex="-1" data-step-title>Your Arabic and level.</h1>
      <p class="start-lede">Change your answers. Your library stays exactly as it is.</p>`;
  }

  /* ── In-place patches (no re-render, no focus loss) ───────────── */

  function restart(el, cls) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;   // restart the animation
    el.classList.add(cls);
  }

  function patchCountry() {
    const c = countryOf();
    const flag = rootEl.querySelector("[data-select-flag]");
    if (flag) flag.innerHTML = VS.flagChip(c.value);
    const dflag = rootEl.querySelector("[data-dialect-flag]");
    if (dflag) dflag.innerHTML = VS.flagChip(c.value);
    const name = rootEl.querySelector("[data-dialect-name]");
    if (name) name.textContent = c.dialect;
    const line = rootEl.querySelector("[data-dialect-line]");
    if (line) line.textContent = dialectLine(c);
    restart(rootEl.querySelector(".start-dialect"), "is-swapping");
  }

  function patchLevel() {
    const w = previewWord();
    const hint = rootEl.querySelector("[data-first-word]");
    if (hint) hint.textContent = w ? w.word : "";
    const card = rootEl.querySelector(".start-wordcard");
    if (!card) return;
    const badge = rootEl.querySelector("[data-ready-badge]");
    if (badge) {
      badge.textContent = `Level ${level}`;
      badge.className = "badge start-wordcard-badge " + VS.levelGroup(level);
    }
    const put = (sel, text) => { const el = rootEl.querySelector(sel); if (el) el.textContent = text; };
    put("[data-ready-word]", w ? w.word : "");
    put("[data-ready-ipa]", w ? w.ipa : "");
    put("[data-ready-def]", w ? w.definition : "");
    put("[data-ready-ex]", w ? "“" + w.example + "”" : "");
    const speak = rootEl.querySelector(".start-wordcard-speak");
    if (speak && w) { speak.dataset.say = w.word; speak.setAttribute("aria-label", "Hear " + w.word); }
    const list = rootEl.querySelector("[data-five-list]");
    if (list) list.innerHTML = String(fiveMarkup());
    restart(rootEl.querySelector("[data-ready-body]"), "is-swapping");
  }

  /* ── Steps and history ─────────────────────────────────────────── */

  function stepIndex(name) {
    const i = STEPS.indexOf(name);
    return i < 0 ? 0 : i;
  }

  function renderChrome() {
    const index = stepIndex(step);
    rootEl.dataset.step = step;
    rootEl.querySelectorAll(".start-step").forEach((section) => {
      section.hidden = section.dataset.step !== step;
    });
    const back = rootEl.querySelector(".start-back");
    if (back) back.hidden = index === 0;
    const label = rootEl.querySelector("[data-step-label]");
    if (label) label.textContent = stepLabel(index);
    const rail = rootEl.querySelector(".start-rail");
    if (rail) rail.setAttribute("aria-valuenow", String(index + 1));
    rootEl.querySelectorAll(".start-rail-seg").forEach((seg, i) => {
      seg.classList.toggle("is-done", i <= index);
    });
    const cta = rootEl.querySelector("[data-cta-label]");
    if (cta) cta.textContent = ctaLabel();
    const reassure = rootEl.querySelector("[data-reassure]");
    if (reassure) reassure.textContent = reassureText();
    if (step === "ready") {
      const active = rootEl.querySelector('.start-step[data-step="ready"]');
      restart(active, "is-entering");
      restart(rootEl.querySelector("[data-ready-body]"), "is-swapping");
    }
  }

  function setStep(name, opts) {
    if (stepIndex(name) === stepIndex(step) && rootEl.dataset.step === name) return;
    if (!STEPS.includes(name)) return;
    const moving = opts && opts.focus;
    step = name;
    renderChrome();
    if (moving) {
      const title = rootEl.querySelector('.start-step:not([hidden]) [data-step-title]');
      if (title) title.focus({ preventScroll: true });
      window.scrollTo(0, 0);
      restart(rootEl.querySelector('.start-step:not([hidden])'), "is-entering");
    }
  }

  function goto(name) {
    if (!STEPS.includes(name) || name === step) return;
    const index = stepIndex(name);
    try {
      history.pushState({ volishStart: index }, "", location.hash);
    } catch (e) { /* no history to push: the step still works */ }
    setStep(name, { focus: true });
  }

  function goBack() {
    const index = stepIndex(step);
    if (index === 0) return;
    const state = (typeof history !== "undefined" && history.state) || null;
    if (state && Number.isInteger(state.volishStart) && state.volishStart === index) {
      history.back();
      return;
    }
    setStep(STEPS[index - 1], { focus: true });
  }

  function onPopState(e) {
    if (!rootEl || !rootEl.isConnected) return;
    if (!String(location.hash || "").startsWith("#/start")) return;
    const state = e && e.state;
    const index = state && Number.isInteger(state.volishStart) ? state.volishStart : 0;
    setStep(STEPS[index] || "country", { focus: true });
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
    }
    VS.store.setSetting("level", level);
    VS.store.setSetting("dialect", country);
    clearDraft();
    location.hash = "#/";
  }

  /* ── The view ─────────────────────────────────────────────────── */

  VS.views.start = {
    title: () => "Set up your Arabic and English level",

    start() {
      const savedLevel = VS.myLevel();
      level = validLevel(savedLevel) ? savedLevel : "A2";
      known = hasWords();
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
      step = "country";
    },

    render() {
      return html`
        <div class="page start-page view-enter" data-start-app data-step="country" data-known="${known ? "true" : "false"}">
          <div class="start-stage">
            <header class="start-stage-top">
              <a class="start-brand" href="#/" aria-label="VOLISH — home">${VS.brandMark}</a>
              ${known
                ? html`<a class="start-exit" href="#/">${icon("home", "icon-sm")} Home</a>`
                : ""}
            </header>
            <div class="start-stage-art">${artMarkup()}</div>
            <div class="start-stage-foot">
              <p class="start-stage-note"><strong>One card. Six returns.</strong> Then it stays.</p>
              <p class="start-stage-credit">Made by ${VS.credit.link()}.</p>
            </div>
          </div>

          <div class="start-panel">
            <div class="start-panel-in">
              <div class="start-progress">
                <button class="start-back" type="button" data-back hidden>${icon("arrow-left", "icon-sm")} Back</button>
                <div class="start-rail" role="progressbar" aria-label="Setup progress" aria-valuemin="1" aria-valuemax="3" aria-valuenow="1">
                  <span class="start-rail-seg" data-rail-seg><span class="start-rail-fill"></span></span>
                  <span class="start-rail-seg" data-rail-seg><span class="start-rail-fill"></span></span>
                  <span class="start-rail-seg" data-rail-seg><span class="start-rail-fill"></span></span>
                </div>
                <span class="start-step-label" data-step-label>Step 1 of 3</span>
              </div>

              <form class="start-form" id="startForm" novalidate>
                <div class="start-steps">
                  <section class="start-step" data-step="country" aria-labelledby="startTitleCountry">
                    ${known ? setupStep() : welcomeStep()}
                    ${countryField()}
                  </section>
                  <section class="start-step" data-step="level" aria-labelledby="startTitleLevel" hidden>
                    <p class="start-kicker">Your English</p>
                    <h1 class="start-title" id="startTitleLevel" tabindex="-1" data-step-title>How much English do you know?</h1>
                    <p class="start-lede">Meanings and examples are pitched to this level. Pick where you are now.</p>
                    ${levelField()}
                  </section>
                  <section class="start-step" data-step="ready" aria-labelledby="startTitleReady" hidden>
                    <p class="start-kicker">Ready</p>
                    <h1 class="start-title" id="startTitleReady" tabindex="-1" data-step-title>${known ? "Everything is set." : "Your first five words."}</h1>
                    <p class="start-lede">${known
                      ? "Save these answers and open Home. Your words stay as they are."
                      : "Five complete cards, ready offline: meaning, example, pronunciation — and the mistake to avoid."}</p>
                    ${readyMarkup()}
                  </section>
                </div>

                <footer class="start-actions">
                  <button class="btn btn-primary btn-lg start-cta" type="submit">
                    <span data-cta-label>${ctaLabel()}</span>
                    ${icon("arrow-right", "icon-sm")}
                  </button>
                  <p class="start-reassure">${icon("lock", "icon-sm")}<span data-reassure>${reassureText()}</span></p>
                </footer>
              </form>
            </div>
          </div>
        </div>`;
    },

    mount(root) {
      /* The shell carries one crawlable sr-only h1 (app/page.html);
         this screen has its own visible h1, so the shell one is hidden from
         assistive tech while the start screen is up (see leave()). */
      const shellH1 = document.querySelector("body > h1.sr-only");
      if (shellH1) shellH1.setAttribute("aria-hidden", "true");
      rootEl = root.querySelector("[data-start-app]");
      if (!rootEl) return;

      try { history.replaceState({ volishStart: 0 }, "", location.hash); } catch (e) { /* no history: steps still work */ }

      const form = VS.$("#startForm", root);
      if (form) {
        form.addEventListener("change", (e) => {
          const t = e.target;
          if (t.id === "startCountry") {
            if (!validCountry(t.value)) return;
            country = t.value;
            patchCountry();
            saveDraft();
          } else if (t.name === "level" && validLevel(t.value)) {
            level = t.value;
            patchLevel();
            saveDraft();
          }
        });
        form.addEventListener("submit", (e) => {
          e.preventDefault();
          const sel = VS.$("#startCountry", root);
          if (sel && validCountry(sel.value)) country = sel.value;
          const radio = root.querySelector("input[name=level]:checked");
          if (radio && validLevel(radio.value)) level = radio.value;
          if (step === "ready") finish();
          else goto(STEPS[stepIndex(step) + 1]);
        });
      }

      const back = root.querySelector(".start-back");
      if (back) back.addEventListener("click", goBack);

      renderChrome();
      window.addEventListener("popstate", onPopState);
    },

    leave() {
      window.removeEventListener("popstate", onPopState);
      rootEl = null;
      const shellH1 = document.querySelector("body > h1.sr-only");
      if (shellH1) shellH1.removeAttribute("aria-hidden");
    },
  };
})();
