/* views/start.js — the first screen: your country, then your level.
   ------------------------------------------------------------------
   A new learner should not meet a marketing page or an empty library.
   This screen asks two questions in order — where they learn from, then
   the English they are working at — and keeps a learner card beside the
   questions that fills itself in as they choose. The defaults (Egypt,
   A2) are already in place, so the primary button works on the first tap.

   Country is asked first because it sets the Arabic dialect the app uses
   when it writes new meanings. The words themselves come from
   assets/data/starters.js: five complete cards for every level, saved
   offline, so the first lesson works with no network and no AI call.

   Nothing is saved until the last tap. Closing the tab while choosing
   leaves the learner on this screen next time, not in an empty app. */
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

  /* The country list is built from VS.DIALECTS — the one source for the
     Arabic the app writes in. These are the two extra pieces the learner
     card needs: an ISO stamp and an English name for the country and the
     dialect. Egypt is first because it is the default. */
  const COUNTRY_META = {
    eg: ["EG", "Egypt", "Egyptian Arabic"],
    sa: ["SA", "Saudi Arabia", "Saudi Arabic"],
    ae: ["AE", "United Arab Emirates", "Emirati Arabic"],
    kw: ["KW", "Kuwait", "Kuwaiti Arabic"],
    qa: ["QA", "Qatar", "Qatari Arabic"],
    bh: ["BH", "Bahrain", "Bahraini Arabic"],
    om: ["OM", "Oman", "Omani Arabic"],
    ye: ["YE", "Yemen", "Yemeni Arabic"],
    iq: ["IQ", "Iraq", "Iraqi Arabic"],
    sy: ["SY", "Syria", "Syrian Arabic"],
    lb: ["LB", "Lebanon", "Lebanese Arabic"],
    jo: ["JO", "Jordan", "Jordanian Arabic"],
    ps: ["PS", "Palestine", "Palestinian Arabic"],
    sd: ["SD", "Sudan", "Sudanese Arabic"],
    ly: ["LY", "Libya", "Libyan Arabic"],
    tn: ["TN", "Tunisia", "Tunisian Arabic"],
    dz: ["DZ", "Algeria", "Algerian Arabic"],
    ma: ["MA", "Morocco", "Moroccan Arabic"],
    mr: ["MR", "Mauritania", "Hassaniya Arabic"],
    so: ["SO", "Somalia", "Arabic in Somalia"],
    dj: ["DJ", "Djibouti", "Arabic in Djibouti"],
    km: ["KM", "Comoros", "Arabic in Comoros"],
    msa: ["AR", "Clear Arabic", "Modern Standard Arabic"],
  };
  const COUNTRY_ORDER = [
    "eg", "sa", "ae", "kw", "qa", "bh", "om", "ye", "iq", "sy", "lb", "jo",
    "ps", "sd", "ly", "tn", "dz", "ma", "mr", "so", "dj", "km", "msa",
  ];

  const COUNTRIES = (() => {
    const list = COUNTRY_ORDER
      .map((value) => {
        const d = VS.DIALECTS.find((x) => x[0] === value);
        if (!d) return null;
        const meta = COUNTRY_META[value] ||
          [value.slice(0, 2).toUpperCase(), d[2], d[1].replace(/\s*\(.*$/, "")];
        return { value, iso: meta[0], name: meta[1], dialect: meta[2], ar: d[2], ai: d[1] };
      })
      .filter(Boolean);
    /* If a dialect is added to VS.DIALECTS later, it still appears here
       before its card metadata is written; the Arabic label is enough. */
    VS.DIALECTS.forEach((d) => {
      if (list.some((c) => c.value === d[0])) return;
      list.push({
        value: d[0],
        iso: d[0].slice(0, 2).toUpperCase(),
        name: d[2],
        dialect: d[1].replace(/\s*\(.*$/, ""),
        ar: d[2],
        ai: d[1],
      });
    });
    return list;
  })();

  /* The same country card data feeds the small stamp beside the wordmark,
     so the code and the English name never drift from first run. */
  VS.countryInfo = (value) => COUNTRIES.find((c) => c.value === value) || null;

  let step = 1;          // 1 = country, 2 = level
  let country = "eg";
  let level = "A2";
  let dir = 0;           // 1 = forward, -1 = back: how the next step enters
  let pulse = "";        // "country" | "level": the card field that just changed

  const hasWords = () => VS.allWords().length > 0;
  const countryOf = () => COUNTRIES.find((c) => c.value === country) || COUNTRIES[0];
  const levelOf = () => LEVELS.find((l) => l[0] === level) || LEVELS[1];

  /** A fresh copy of the five cards for a level: the data must never be mutated. */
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

  const countryOptions = () => COUNTRIES.filter((c) => c.value !== "msa");
  const msaOption = () => COUNTRIES.find((c) => c.value === "msa");

  function countryOption(c) {
    return html`<option value="${c.value}" ${country === c.value ? VS.raw("selected") : ""}>${c.name} — ${c.dialect} · ${c.ar}</option>`;
  }

  function railMarkup() {
    const steps = [["1", "Country"], ["2", "Level"]];
    return html`
      <ol class="start-rail" aria-label="Setup steps">
        ${steps.map(([n, label], i) => {
          const num = i + 1;
          const current = step === num, done = step > num;
          return html`
            <li class="start-rail-item ${current ? "is-current" : ""} ${done ? "is-done" : ""}">
              <button class="start-rail-btn" type="button" data-action="start-step" data-value="${num}" ${current ? VS.raw('aria-current="step"') : ""}>
                <span class="start-rail-n" aria-hidden="true">${done ? icon("check", "icon-sm") : n}</span>
                <span class="start-rail-label">${label}</span>
              </button>
            </li>`;
        })}
      </ol>`;
  }

  function countryStep() {
    const c = countryOf();
    return html`
      <div class="start-answer">
        <div class="start-country">
          <label class="start-field-label" for="startCountry">Country</label>
          <div class="start-country-field">
            <span class="start-country-stamp" aria-hidden="true">${c.iso}</span>
            <span class="start-country-copy" aria-hidden="true">
              <span class="start-country-name">${c.name}</span>
              <span class="start-country-sub"><bdi lang="ar" dir="rtl">${c.ar}</bdi> · ${c.dialect}</span>
            </span>
            <span class="start-country-chevron" aria-hidden="true">${icon("chevron-down")}</span>
            <select id="startCountry" aria-describedby="startCountryNote">
              <optgroup label="Countries">${countryOptions().map(countryOption)}</optgroup>
              ${msaOption() ? html`<optgroup label="Everywhere">${countryOption(msaOption())}</optgroup>` : ""}
            </select>
          </div>
          <p class="start-field-note" id="startCountryNote">Sets the Arabic for new meanings. You can change it later in Settings.</p>
        </div>
      </div>`;
  }

  function levelStep() {
    return html`
      <div class="start-answer">
        <div class="start-levels" role="group" aria-label="English level">
          ${LEVELS.map(([code, name, note]) => html`
            <button class="start-level" type="button" data-action="start-level" data-value="${code}" aria-pressed="${level === code}">
              <span class="start-level-top">
                <span class="start-level-code">${code}</span>
                <span class="start-level-name">${name}</span>
              </span>
              <span class="start-level-note">${note}</span>
              ${level === code ? html`<span class="start-level-tick" aria-hidden="true">${icon("check", "icon-sm")}</span>` : ""}
            </button>`)}
        </div>
        <p class="start-level-hint"><b>${levelOf()[0]} ${levelOf()[1]}</b> — ${levelOf()[2]}</p>
      </div>`;
  }

  function cardMarkup(pulseNow, known) {
    const c = countryOf(), lv = levelOf();
    return html`
      <aside class="start-aside" aria-label="Your learner card">
        <div class="start-card">
          <header class="start-card-head">
            <span class="start-card-brand">${VS.brandMark}<span>VOLISH</span></span>
            <span class="start-card-kind">Learner card</span>
            <span class="start-card-head-no" aria-hidden="true">No. 001</span>
          </header>
          <div class="start-card-body">
            <div class="start-card-row ${pulseNow === "country" ? "is-changed" : ""}">
              <p class="start-card-label">${c.value === "msa" ? "Arabic" : "Country"}</p>
              <div class="start-card-value">
                <span class="start-card-stamp" aria-hidden="true">${c.iso}</span>
                <div class="start-card-copy">
                  <p class="start-card-name">${c.name}</p>
                  <p class="start-card-sub"><bdi lang="ar" dir="rtl">${c.ar}</bdi><span class="start-card-dialect">${c.dialect}</span></p>
                </div>
              </div>
            </div>
            <div class="start-card-row ${pulseNow === "level" ? "is-changed" : ""}">
              <p class="start-card-label">English level</p>
              <div class="start-card-value">
                <span class="start-card-stamp start-card-stamp-level ${VS.levelGroup(lv[0])}" aria-hidden="true">${lv[0]}</span>
                <div class="start-card-copy">
                  <p class="start-card-name">${lv[1]}</p>
                  <p class="start-card-sub">CEFR ${lv[0]}<span class="start-card-note"> · ${lv[2]}</span></p>
                </div>
              </div>
            </div>
          </div>
          <footer class="start-card-foot">
            <p class="start-card-promise">${known
              ? html`Your level and dialect are saved when you start.`
              : html`Your first <mark class="mark start-card-mark">five words</mark> are added when you start.`}</p>
            <p class="start-card-serial"><span>${c.iso} / ${lv[0]}</span><span class="start-card-no">No. 001</span></p>
          </footer>
        </div>
      </aside>`;
  }

  VS.views.start = {
    title: () => "Set up your learning",

    start() {
      step = 1;
      dir = 0;
      pulse = "";
      const savedLevel = VS.myLevel();
      level = LEVELS.some((l) => l[0] === savedLevel) ? savedLevel : "A2";
      const savedCountry = VS.store.settings().dialect;
      country = COUNTRIES.some((c) => c.value === savedCountry) ? savedCountry : "eg";
    },

    render() {
      /* The animation flags are consumed by this render. They stay in the
         markup, but the next re-render starts clean. */
      const dirNow = dir, pulseNow = pulse;
      dir = 0; pulse = "";
      const stepClass = dirNow === 1 ? "is-next" : dirNow === -1 ? "is-back" : "";
      /* A learner with words is not seeded again; the words stay theirs. */
      const known = hasWords();

      return html`
        <div class="page start-page view-enter">
          <header class="start-top">
            <a class="start-brand" href="#/" aria-label="VOLISH">${VS.brandMark}<span class="start-brand-name">VOLISH</span></a>
            ${known
              ? html`<a class="start-exit" href="#/">${icon("arrow-left", "icon-sm")} Back to Library</a>`
              : html`<p class="start-top-note">${icon("lock", "icon-sm")} On this device only</p>`}
          </header>

          <div class="start-layout">
            <section class="start-flow" aria-labelledby="startQuestion">
              ${railMarkup()}
              <div class="start-step ${stepClass}">
                <h1 class="start-question" id="startQuestion" tabindex="-1">${step === 1 ? "Where are you from?" : "How good is your English?"}</h1>
                <p class="start-sub">${step === 1
                  ? "It sets the Arabic dialect we use for the meanings written for you."
                  : known
                    ? "This sets the level for new words. Your library and progress stay as they are."
                    : "We'll prepare five complete words at the level you choose. If you're between levels, take the lower one."}</p>
                ${step === 1 ? countryStep() : levelStep()}
                <div class="start-actions">
                  <button class="btn btn-primary btn-lg start-next" type="button" data-action="${step === 1 ? "start-next" : "start-go"}">
                    <span>${step === 1 ? "Next: your English level" : known ? "Save and go to Library" : "Add 5 words and start"}</span>
                    ${icon("arrow-right", "icon-sm")}
                  </button>
                  ${step === 2 ? html`<button class="btn btn-quiet start-back" type="button" data-action="start-back">${icon("arrow-left", "icon-sm")}<span>Back to country</span></button>` : ""}
                </div>
                <p class="start-reassure">${step === 1
                  ? "Both answers can be changed later in Settings."
                  : known ? "Your library is untouched." : "Five complete cards, saved on this device."}</p>
              </div>
            </section>

            ${cardMarkup(pulseNow, known)}
          </div>

          <footer class="start-foot">
            <p class="start-foot-line">${icon("lock", "icon-sm")} No account, no server. Your words stay on this device.</p>
            <p class="start-foot-credit">Made by ${VS.credit.link()}.</p>
            <a class="start-foot-about" href="about.html" hreflang="ar" lang="ar" dir="rtl">اقرأ عن التطبيق بالعربي</a>
          </footer>
        </div>`;
    },

    mount(root) {
      const sel = VS.$("#startCountry", root);
      if (sel) sel.addEventListener("change", () => {
        if (!COUNTRIES.some((c) => c.value === sel.value)) return;
        country = sel.value;
        pulse = "country";
        VS.app.render();
      });

      /* A step change is a new question: move the reading point to it.
         Country and level changes keep focus on their own control instead
         (app.js restores it after the re-render). */
      const stepEl = root.querySelector(".start-step");
      if (stepEl && (stepEl.classList.contains("is-next") || stepEl.classList.contains("is-back"))) {
        const q = root.querySelector("#startQuestion");
        if (q) q.focus({ preventScroll: true });
      }
    },

    actions: {
      "start-step"(el) {
        const next = Number(el.dataset.value);
        if ((next !== 1 && next !== 2) || next === step) return;
        dir = next > step ? 1 : -1;
        step = next;
        VS.app.render();
      },
      "start-next"() {
        if (step !== 1) return;
        dir = 1;
        step = 2;
        VS.app.render();
      },
      "start-back"() {
        if (step !== 2) return;
        dir = -1;
        step = 1;
        VS.app.render();
      },
      "start-level"(el) {
        const code = el.dataset.value;
        if (!LEVELS.some((l) => l[0] === code) || code === level) return;
        level = code;
        pulse = "level";
        VS.app.render();
      },
      "start-go"() {
        if (step !== 2) return;
        VS.store.setSetting("level", level);
        VS.store.setSetting("dialect", country);
        if (!hasWords()) {
          const result = VS.seedStarters(level);
          if (result && result.added.length) {
            // seedStarters → saveUserWords → VS.addWords returns normalized
            // word objects (id/word/arabic) — the same shape import.js
            // save() passes to celebrateAdded (views/shared.js).
            if (VS.celebrateAdded) VS.celebrateAdded(result.added);
            else VS.toast(`${result.added.length} words are ready. Start with the first one.`);
          }
        }
        location.hash = "#/";
      },
    },
  };
})();
