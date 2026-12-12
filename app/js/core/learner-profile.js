/* core/learner-profile.js — the learner's level and Arabic dialect.
   ------------------------------------------------------------------
   Chosen once (first run / profile sheet / Settings), then read by every
   AI prompt so meanings and examples are pitched at the learner's level
   and spoken dialect. Extracted from views/shared.js in the 2026-12-09
   reorganization: profile logic is core logic, not screen UI.
   ------------------------------------------------------------------ */
(function () {
  "use strict";
  const { html, icon } = VS;
  VS.actions = VS.actions || {};

  /* The learner's own level (Settings → Your English level, A1–C2): chosen by
     them, never guessed, and written into every prompt so the AI's meanings
     and examples are pitched exactly at them. */
  VS.myLevel = () => VS.store.settings().level || "";
  /* The Arab world speaks many Arabics: the learner picks theirs once, and every
     Arabic meaning the AI writes is in it. [value, name for the AI, Arabic label]
     — the label (index 2) is prompt-internal (aiArabicLine + the start sheet's
     country meta); nothing Arabic from this table is displayed. */
  VS.DIALECTS = [
    ["msa", "clear Modern Standard Arabic (الفصحى)", "الفصحى"],
    ["eg", "Egyptian Arabic (العامية المصرية)", "مصر"],
    ["sa", "Saudi Arabic (اللهجة السعودية / النجدية والحجازية)", "السعودية"],
    ["ae", "Emirati Arabic (اللهجة الإماراتية)", "الإمارات"],
    ["kw", "Kuwaiti Arabic (اللهجة الكويتية)", "الكويت"],
    ["qa", "Qatari Arabic (اللهجة القطرية)", "قطر"],
    ["bh", "Bahraini Arabic (اللهجة البحرينية)", "البحرين"],
    ["om", "Omani Arabic (اللهجة العمانية)", "عُمان"],
    ["ye", "Yemeni Arabic (اللهجة اليمنية)", "اليمن"],
    ["iq", "Iraqi Arabic (اللهجة العراقية)", "العراق"],
    ["sy", "Syrian Arabic (اللهجة الشامية السورية)", "سوريا"],
    ["lb", "Lebanese Arabic (اللهجة اللبنانية)", "لبنان"],
    ["jo", "Jordanian Arabic (اللهجة الأردنية)", "الأردن"],
    ["ps", "Palestinian Arabic (اللهجة الفلسطينية)", "فلسطين"],
    ["sd", "Sudanese Arabic (اللهجة السودانية)", "السودان"],
    ["ly", "Libyan Arabic (اللهجة الليبية)", "ليبيا"],
    ["tn", "Tunisian Arabic (الدارجة التونسية)", "تونس"],
    ["dz", "Algerian Arabic (الدارجة الجزائرية)", "الجزائر"],
    ["ma", "Moroccan Arabic (الدارجة المغربية)", "المغرب"],
    ["mr", "Hassaniya Arabic of Mauritania (الحسانية)", "موريتانيا"],
    ["so", "the Arabic used in Somalia (simple Modern Standard Arabic)", "الصومال"],
    ["dj", "the Arabic used in Djibouti (simple Modern Standard Arabic)", "جيبوتي"],
    ["km", "the Arabic used in Comoros (simple Modern Standard Arabic)", "جزر القمر"],
  ];
  VS.myDialect = () => VS.DIALECTS.find((d) => d[0] === VS.store.settings().dialect) || null;
  /* English display name for a dialect pick: the DIALECTS entry's name field
     (index 1, e.g. "Egyptian Arabic (العامية المصرية)") with its parenthesised
     Arabic gloss stripped, capitalised. Derivation only — prompt anchors
     in this file are untouched. */
  const dialectNameEn = (d) => {
    if (!d) return "";
    const name = String(d[1] || "").replace(/\s*\(.*$/, "").trim();
    return name ? name.charAt(0).toUpperCase() + name.slice(1) : "";
  };
  /* English country, ISO stamp and region for every dialect pick, plus an
     honest sublabel where the app can say something true about how that
     Arabic is written. Display copy only: names and notes are English, and
     the Arabic labels in VS.DIALECTS stay prompt-internal. */
  VS.DIALECT_META = {
    msa: { country: "Clear Arabic", iso: "AR", region: null, note: "Neutral and understood in every country" },
    eg: { country: "Egypt", iso: "EG", region: "Nile Valley", note: "" },
    sa: { country: "Saudi Arabia", iso: "SA", region: "Arabian Peninsula", note: "" },
    ae: { country: "United Arab Emirates", iso: "AE", region: "Arabian Peninsula", note: "" },
    kw: { country: "Kuwait", iso: "KW", region: "Arabian Peninsula", note: "" },
    qa: { country: "Qatar", iso: "QA", region: "Arabian Peninsula", note: "" },
    bh: { country: "Bahrain", iso: "BH", region: "Arabian Peninsula", note: "" },
    om: { country: "Oman", iso: "OM", region: "Arabian Peninsula", note: "" },
    ye: { country: "Yemen", iso: "YE", region: "Arabian Peninsula", note: "Written in clear everyday Arabic" },
    iq: { country: "Iraq", iso: "IQ", region: "Levant and Iraq", note: "" },
    sy: { country: "Syria", iso: "SY", region: "Levant and Iraq", note: "" },
    lb: { country: "Lebanon", iso: "LB", region: "Levant and Iraq", note: "" },
    jo: { country: "Jordan", iso: "JO", region: "Levant and Iraq", note: "" },
    ps: { country: "Palestine", iso: "PS", region: "Levant and Iraq", note: "" },
    sd: { country: "Sudan", iso: "SD", region: "Nile Valley", note: "" },
    ly: { country: "Libya", iso: "LY", region: "Maghreb", note: "" },
    tn: { country: "Tunisia", iso: "TN", region: "Maghreb", note: "" },
    dz: { country: "Algeria", iso: "DZ", region: "Maghreb", note: "" },
    ma: { country: "Morocco", iso: "MA", region: "Maghreb", note: "" },
    mr: { country: "Mauritania", iso: "MR", region: "Maghreb", note: "Written in clear everyday Arabic" },
    so: { country: "Somalia", iso: "SO", region: "Horn and islands", note: "Written in clear Modern Standard Arabic" },
    dj: { country: "Djibouti", iso: "DJ", region: "Horn and islands", note: "Written in clear Modern Standard Arabic" },
    km: { country: "Comoros", iso: "KM", region: "Horn and islands", note: "Written in clear Modern Standard Arabic" },
  };
  VS.REGIONS = ["All", "Arabian Peninsula", "Levant and Iraq", "Nile Valley", "Maghreb", "Horn and islands"];
  /* A small flag for a dialect pick: the symbols live in assets/flags.svg
     (flag-{id}), drawn without any lettering. Decorative next to its text
     label, so it is hidden from assistive tech. */
  VS.flagChip = (id, cls) => {
    const safeId = String(id || "msa").replace(/[^a-z0-9-]/gi, "");
    const safeCls = String(cls || "").replace(/[^a-z0-9_-]/gi, "");
    return `<svg class="flag-chip${safeCls ? " " + safeCls : ""}" aria-hidden="true" focusable="false"><use href="assets/flags.svg#flag-${safeId}"></use></svg>`;
  };
  /* The English name shown for a pick everywhere in the sheet: the derived
     display name, with a plain name where the AI-name derivation reads like
     a sentence ("the Arabic used in Somalia" is shown as "Somali Arabic").
     Adding a dialect = one VS.DIALECTS row + one VS.DIALECT_META entry (+ a
     row here only when the derived name is not already the display name) +
     one <symbol> in app/flags.svg. Adding a level = one VS.LEVELS row + its
     LEVEL_PROFILE caps below (and five starter cards in app/data/starters.js). */
  const DIALECT_DISPLAY = {
    msa: "Modern Standard Arabic",
    so: "Somali Arabic",
    dj: "Djiboutian Arabic",
    km: "Comorian Arabic",
    mr: "Mauritanian Arabic",
  };
  const dialectDisplayName = (id) => {
    if (DIALECT_DISPLAY[id]) return DIALECT_DISPLAY[id];
    return dialectNameEn(VS.DIALECTS.find((d) => d[0] === id) || null);
  };
  VS.dialectDisplayName = dialectDisplayName;
  VS.profileSet = () => !!(VS.myLevel() && VS.myDialect());
  /* The six CEFR levels in order, with a plain description of what each one
     feels like in the app. LEVEL_NAMES below is derived from this table so
     the prompt line and the picker can never disagree. */
  VS.LEVELS = [
    { code: "A1", name: "Beginner", desc: "Everyday words and very short phrases, with definitions and examples kept very simple." },
    { code: "A2", name: "Elementary", desc: "Short everyday sentences about familiar things, in simple clear English." },
    { code: "B1", name: "Intermediate", desc: "You follow everyday topics and can handle travel and work conversations." },
    { code: "B2", name: "Upper-intermediate", desc: "You understand complex texts and speak fluently on most topics." },
    { code: "C1", name: "Advanced", desc: "You use English flexibly and naturally, including formal and abstract ideas." },
    { code: "C2", name: "Proficient", desc: "You understand nearly everything and express fine shades of meaning." },
  ];
  const LEVEL_NAMES = {};
  VS.LEVELS.forEach((l) => { LEVEL_NAMES[l.code] = l.name; });
  /* What "at my level" means, in numbers an AI can count. The level sentence
     alone ("so a B1 learner understands it easily") changes almost nothing:
     the model still writes C1 definitions for an A1 learner. So each level
     carries its own caps — definition words, example words, the grammar the
     example may use — and the card template repeats the caps on the very
     lines being written, because a rule stated once at the top drifts away
     by the last card of a long answer. */
  const LEVEL_PROFILE = {
    A1: { defMax: 8, exMax: 8, rules: "definition = one identifying phrase of at most 8 words (You drink it.); example = at most 8 words, present simple only, one short everyday sentence (I drink water every day.); no idioms, no relative clauses, no passive voice" },
    A2: { defMax: 10, exMax: 10, rules: "definition = at most 10 words, one clause (a person who … is allowed); example = at most 10 words: present/past simple, can, will, imperatives, one short because-clause; everyday situations only" },
    B1: { defMax: 12, exMax: 14, rules: "definition = one sentence of at most 12 words; example = at most 14 words: present/past simple and will, at most one subordinate clause (because, when, so); no passive, no present perfect, no conditionals" },
    B2: { defMax: 15, exMax: 16, rules: "definition = at most 15 words in natural learner-dictionary English; example = at most 16 words, natural and clear, two clauses allowed; everyday English, not formal or academic unless the word itself is formal" },
    C1: { defMax: 18, exMax: 18, rules: "definition = at most 18 words naming the exact sense and register; example = at most 18 words, natural and authentic — natural collocation matters more than simplicity; say formal or informal in the sense: line when it matters" },
    C2: { defMax: 24, exMax: 22, rules: "definition = at most 24 words and example = at most 22 words, natural, precise and native-like — never simplify in a way that changes the meaning; say formal or informal in the sense: line when it matters" },
  };
  const levelCode = () => (LEVEL_PROFILE[VS.myLevel()] ? VS.myLevel() : "");
  VS.levelCode = levelCode;
  VS.levelProfile = () => LEVEL_PROFILE[levelCode()] || null;
  const meLine = () => {
    const lv = levelCode();
    if (!lv) return "I'm an Arabic-speaking learner of English. Write every definition and example in simple, clear English.";
    return "I'm an Arabic-speaking learner of English at CEFR level " + lv + " (" + LEVEL_NAMES[lv] + "). " +
      "RULE FOR EVERY LINE (except a wrong: sentence, which is wrong on purpose): use only English words at or below " + lv + " — every word easier than the word itself — except the headword. " +
      "If a harder word is unavoidable, use a shorter, simpler sentence instead. At my level: " + LEVEL_PROFILE[lv].rules + ".";
  };
  VS.aiLearnerLine = meLine;
  /* Everyday anchors: three function words whose spoken form gives the dialect
     away. Naming the country alone earns generic Gulf or fusha-flavoured
     Arabic; a model told "want = عايز, now = دلوقتي, very = أوي" writes the
     rest of the gloss in the same spoken register. Only the learner's own
     dialect anchors are ever sent. Where training data for the spoken variety
     is thin (Hassaniya, Yemeni sub-varieties), no anchors are sent: a clear
     near-dialect gloss beats invented spelling. */
  const DIALECT_ANCHORS = {
    eg: { want: "عايز", now: "دلوقتي", very: "أوي", yes: "عايز أروح", no: "أريد الذهاب" },
    sa: { want: "أبغى", now: "الحين", very: "مرة", yes: "أبغى أروح", no: "أريد الذهاب" },
    ae: { want: "أبغي", now: "الحين", very: "وايد", yes: "أبغي أروح", no: "أريد الذهاب" },
    kw: { want: "أبي", now: "الحين", very: "وايد", yes: "أبي أروح", no: "أريد الذهاب" },
    qa: { want: "أبي", now: "الحين", very: "وايد", yes: "أبي أروح", no: "أريد الذهاب" },
    bh: { want: "أبي", now: "الحين", very: "وايد", yes: "أبي أروح", no: "أريد الذهاب" },
    om: { want: "أبغي", now: "الحين", very: "واجد", yes: "أبغي أروح", no: "أريد الذهاب" },
    iq: { want: "أريد", now: "هسّه", very: "كلش", yes: "أريد أروح", no: "أرغب في الذهاب" },
    sy: { want: "بدي", now: "هلّق", very: "كتير", yes: "بدي روح", no: "أريد أن أذهب" },
    lb: { want: "بدي", now: "هلأ", very: "كتير", yes: "بدي روح", no: "أريد أن أذهب" },
    jo: { want: "بدي", now: "هلأ", very: "كتير", yes: "بدي روح", no: "أريد أن أذهب" },
    ps: { want: "بدي", now: "هلأ", very: "كتير", yes: "بدي روح", no: "أريد أن أذهب" },
    sd: { want: "داير", now: "هسّي", very: "شديد", yes: "داير أمشي", no: "أريد الذهاب" },
    ma: { want: "بغيت", now: "دابا", very: "بزاف", yes: "بغيت نمشي", no: "أريد الذهاب" },
    dz: { want: "نحب", now: "دروك", very: "بزاف", yes: "نحب نروح", no: "أريد الذهاب" },
    tn: { want: "نحب", now: "توّا", very: "برشا", yes: "نحب نمشي", no: "أريد الذهاب" },
    ly: { want: "نبي", now: "توا", very: "هلبا", yes: "نبي نمشي", no: "أريد الذهاب" },
  };
  /* MSA itself, and the countries the app already teaches in simple MSA
     (Somalia, Djibouti, Comoros — their DIALECTS entries say so). */
  const simpleMsa = (d) => !d || /Standard/.test(d[1]);
  /** The "arabic:" line of every prompt: THIS meaning in the learner's own
      spoken Arabic — the form a friend from their country would say, so the
      gloss is the word they already own, not a textbook translation. */
  VS.aiArabicLine = () => {
    const d = VS.myDialect();
    if (simpleMsa(d)) return "arabic: <1–4 Arabic words in clear, simple Modern Standard Arabic (short everyday words a learner can read — no rare formal vocabulary): THIS meaning only>";
    const a = DIALECT_ANCHORS[d[0]];
    return "arabic: <1–4 Arabic words in Arabic script: THIS meaning in everyday spoken " + d[1] +
      " — the word people in " + d[2] + " actually say at home, like a WhatsApp voice note to a friend, not news or textbook fusha. " +
      "Prefer the spoken word even when it differs from the Modern Standard dictionary word" +
      (a ? ". Spoken anchors: want = " + a.want + ", now = " + a.now + ", very = " + a.very +
        " — write the whole gloss in this spoken style (✓ " + a.yes + " · ✗ fusha-flavoured: " + a.no + ")"
        : ". If no true spoken equivalent exists, use the clearest everyday Arabic word people there would understand") +
      ". For THIS meaning only>";
  };
  const dialectCheck = () => {
    const d = VS.myDialect();
    return simpleMsa(d)
      ? "the arabic: line is clear, simple Modern Standard Arabic with short everyday words"
      : "the arabic: line sounds like everyday spoken Arabic from " + d[2] + " — a friend there would say exactly this; if it sounds like news or fusha, replace it with the spoken word";
  };
  VS.dialectCheck = dialectCheck;   // the prompt builders (core/ai-prompt.js) read it from here
  /** One quiet line where the AI is used: who it writes for, and Change. */
  VS.levelPick = () => {
    const d = VS.myDialect();
    return html`<button type="button" class="me-chip ${VS.profileSet() ? "" : "is-unset"}" data-action="open-profile" aria-haspopup="dialog" aria-expanded="false" aria-controls="profile">
      ${VS.profileSet()
        ? html`<span class="me-chip-level" aria-hidden="true">${VS.myLevel()}</span>${VS.raw(VS.flagChip(d[0], "me-chip-flag"))}<span class="me-chip-text">Written for <b>${LEVEL_NAMES[VS.myLevel()] || VS.myLevel()}</b> · ${dialectDisplayName(d[0])}</span><span class="me-chip-edit">Change</span>`
        : html`${icon("target", "icon-sm")}<span class="me-chip-text">Choose your level and Arabic first</span><span class="me-chip-edit">Choose</span>`}
    </button>`;
  };

  /* ── Your level and your Arabic: asked once, at the start ───────────
     Draft model: picks in the sheet only change the draft. Nothing is
     written to the settings until Save succeeds, so closing the sheet
     (Esc, backdrop, swipe-down, or the close button) discards silently —
     except on the very first run, when the two choices must be made
     before anything else. All copy here is English; the Arabic labels
     in VS.DIALECTS above stay prompt-internal and are never shown. */
  let savedProfile = { level: "", dialect: "" };
  let draftProfile = { level: "A2", dialect: "eg" };
  let filterRegion = "All";
  let saveTimer = null;
  const LEVEL_CODES = VS.LEVELS.map((l) => l.code);
  const levelInfo = (code) => VS.LEVELS.find((l) => l.code === code) || VS.LEVELS[1];
  const profileLocked = (dlg) => !!dlg && dlg.dataset.first === "1" && !VS.profileSet();
  const cancelSaveTimer = () => { if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; } };

  function profileMarkup(first) {
    const info = levelInfo(draftProfile.level);
    const bandIndex = LEVEL_CODES.indexOf(info.code) >> 1;
    const dirty = draftProfile.level !== savedProfile.level || draftProfile.dialect !== savedProfile.dialect;
    const dialectOption = (d, pinned) => {
      const id = d[0];
      const meta = VS.DIALECT_META[id] || { note: "" };
      const checked = draftProfile.dialect === id;
      return html`<button type="button" class="dialect-opt${pinned ? " is-msa pinned-msa" : ""}" role="radio" data-action="dialect-pick" data-dialect="${id}" aria-checked="${checked}" tabindex="${checked ? 0 : -1}">${VS.raw(VS.flagChip(id))}<span class="dialect-text"><span class="dialect-name">${dialectDisplayName(id)}</span>${meta.note ? html`<span class="dialect-sub">${meta.note}</span>` : ""}</span><span class="dialect-check" aria-hidden="true">✓</span></button>`;
    };
    const msa = VS.DIALECTS.find((d) => d[0] === "msa");
    return html`
      <div class="profile-grab" aria-hidden="true"></div>
      <div class="sheet-head"><h2 id="profileTitle">${first ? "Make it yours" : "Your level & Arabic"}</h2>${first ? "" : html`<button class="icon-btn" type="button" data-action="close-profile" aria-label="Close">${icon("x")}</button>`}</div>
      <p class="profile-intro">${first ? "Two quick choices. The AI uses them for every word it writes for you — you can change them any time in Settings." : "Choose how new words are written for you. Changes apply when you save."}</p>
      <div class="profile-tabs" role="tablist" aria-label="Learning preferences">
        <button type="button" class="profile-tab" role="tab" id="profile-tab-level" data-action="profile-tab" data-tab="level" aria-controls="profile-panel-level" aria-selected="true" tabindex="0"><span class="profile-tab-label">English level</span><span class="profile-tab-value" id="tabLevelValue">${info.code} · ${info.name}</span></button>
        <button type="button" class="profile-tab" role="tab" id="profile-tab-dialect" data-action="profile-tab" data-tab="dialect" aria-controls="profile-panel-dialect" aria-selected="false" tabindex="-1"><span class="profile-tab-label">Arabic dialect</span><span class="profile-tab-value" id="tabDialectValue">${VS.raw(VS.flagChip(draftProfile.dialect))}${dialectDisplayName(draftProfile.dialect)}</span></button>
      </div>
      <div class="profile-panels">
        <section id="profile-panel-level" class="profile-panel is-on" role="tabpanel" aria-labelledby="profile-tab-level">
          <fieldset class="profile-set">
            <legend>Your English level</legend>
            <div class="level-scale" role="radiogroup" aria-label="English level" style="--k:${LEVEL_CODES.indexOf(info.code)}">
              <div class="level-tile" aria-hidden="true"></div>
              ${VS.LEVELS.map((l) => { const on = draftProfile.level === l.code; return html`<button type="button" class="level-stop${on ? " is-on" : ""}" role="radio" data-action="level-pick" data-level="${l.code}" aria-checked="${on}" aria-label="${l.code} ${l.name}" tabindex="${on ? 0 : -1}"><b>${l.code}</b></button>`; })}
            </div>
            <div class="level-bands" aria-hidden="true">${VS.raw(["Beginner", "Intermediate", "Advanced"].map((b, i) => "<span" + (i === bandIndex ? VS.raw(' class="is-on"') : "") + ">" + b + "</span>").join(""))}</div>
            <p class="level-desc" id="levelDesc" aria-live="polite">${info.code} · ${info.name} — ${info.desc}</p>
            <p class="profile-note">Applies to new words. Your saved words and review dates stay as they are.</p>
          </fieldset>
        </section>
        <section id="profile-panel-dialect" class="profile-panel" role="tabpanel" aria-labelledby="profile-tab-dialect">
        <div class="profile-radio-wrap" role="radiogroup" aria-label="Arabic dialect">
          <div class="dialect-tools">
            <label class="profile-search"><span>Search dialects</span><input id="dialectSearch" type="search" placeholder="Search a country" autocomplete="off"></label>
            <div class="profile-regions" role="group" aria-label="Region">${VS.REGIONS.map((r) => html`<button type="button" class="region-chip" data-action="region-pick" data-region="${r}" aria-pressed="${r === "All"}">${r}</button>`)}</div>
            ${dialectOption(msa, true)}
          </div>
          <div class="dialect-list" id="dialectList">${VS.DIALECTS.filter((d) => d[0] !== "msa").map((d) => dialectOption(d, false))}</div>
          <div class="dialect-empty" id="dialectEmpty" hidden>No dialect matches. Try a country name.</div>
          <span class="sr-only" id="dialectCount" aria-live="polite">${VS.DIALECTS.length} dialects</span>
        </div>
        </section>
      </div>
      <div class="sheet-foot profile-foot">
        <div class="profile-now"><span class="profile-now-label">Your choice</span><span id="nowFlag">${VS.raw(VS.flagChip(draftProfile.dialect))}</span><span id="nowText">${draftProfile.level} · ${dialectDisplayName(draftProfile.dialect)}</span></div>
        <p class="profile-error" id="profileError" role="alert" hidden></p>
        <button type="button" class="btn btn-primary profile-save" id="profileSave" data-action="profile-save" ${dirty ? "" : VS.raw("disabled")}>${dirty ? "Save changes" : "No changes"}</button>
        <span class="sr-only" id="profileLive" aria-live="polite"></span>
      </div>`;
  }

  const announceProfile = (dlg, msg) => { const n = dlg.querySelector("#profileLive"); if (n) n.textContent = msg; };
  const hideProfileError = (dlg) => { const e = dlg.querySelector("#profileError"); if (e) e.hidden = true; };
  const updateSaveButton = (dlg) => {
    const btn = dlg.querySelector("#profileSave");
    if (!btn) return;
    const dirty = draftProfile.level !== savedProfile.level || draftProfile.dialect !== savedProfile.dialect;
    btn.classList.remove("is-saved");
    btn.disabled = !dirty;
    btn.textContent = dirty ? "Save changes" : "No changes";
  };
  /* The tab values and the footer summary always name the current draft. */
  const syncChoiceSummary = (dlg) => {
    const info = levelInfo(draftProfile.level);
    const name = dialectDisplayName(draftProfile.dialect);
    const tabLevel = dlg.querySelector("#tabLevelValue");
    if (tabLevel) tabLevel.textContent = info.code + " · " + info.name;
    const tabDialect = dlg.querySelector("#tabDialectValue");
    if (tabDialect) tabDialect.innerHTML = VS.flagChip(draftProfile.dialect) + VS.escape(name);
    const nowFlag = dlg.querySelector("#nowFlag");
    if (nowFlag) nowFlag.innerHTML = VS.flagChip(draftProfile.dialect);
    const nowText = dlg.querySelector("#nowText");
    if (nowText) nowText.textContent = draftProfile.level + " · " + name;
    updateSaveButton(dlg);
  };

  const pickLevel = (dlg, code, focusIt) => {
    const info = VS.LEVELS.find((l) => l.code === code);
    if (!info) return;
    draftProfile.level = code;
    cancelSaveTimer();
    hideProfileError(dlg);
    const idx = LEVEL_CODES.indexOf(code);
    const scale = dlg.querySelector(".level-scale");
    if (scale) scale.style.setProperty("--k", String(idx));
    dlg.querySelectorAll(".level-stop").forEach((b) => {
      const on = b.dataset.level === code;
      b.setAttribute("aria-checked", String(on));
      b.tabIndex = on ? 0 : -1;
      b.classList.toggle("is-on", on);
    });
    dlg.querySelectorAll(".level-bands > span").forEach((s, i) => s.classList.toggle("is-on", i === (idx >> 1)));
    const desc = dlg.querySelector("#levelDesc");
    if (desc) desc.textContent = info.code + " · " + info.name + " — " + info.desc;
    syncChoiceSummary(dlg);
    /* No second announcement here: #levelDesc is aria-live and already
       speaks the new level; announcing again would double-speak it. */
    if (focusIt) { const b = dlg.querySelector('.level-stop[data-level="' + code + '"]'); if (b) b.focus(); }
  };

  const pickDialect = (dlg, id, focusIt) => {
    if (!VS.DIALECTS.some((d) => d[0] === id)) return;
    draftProfile.dialect = id;
    cancelSaveTimer();
    hideProfileError(dlg);
    dlg.querySelectorAll(".dialect-opt").forEach((b) => {
      const on = b.dataset.dialect === id;
      b.setAttribute("aria-checked", String(on));
      b.tabIndex = on ? 0 : -1;
    });
    syncChoiceSummary(dlg);
    announceProfile(dlg, dialectDisplayName(id) + " selected");
    if (focusIt) { const b = dlg.querySelector('.dialect-opt[data-dialect="' + id + '"]'); if (b) b.focus(); }
  };

  const setActiveTab = (dlg, name, focusIt) => {
    if (name !== "level" && name !== "dialect") return;
    dlg.querySelectorAll(".profile-tab").forEach((t) => {
      const on = t.dataset.tab === name;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
    });
    const lp = dlg.querySelector("#profile-panel-level");
    if (lp) lp.classList.toggle("is-on", name === "level");
    const dp = dlg.querySelector("#profile-panel-dialect");
    if (dp) dp.classList.toggle("is-on", name === "dialect");
    if (focusIt) { const t = dlg.querySelector('.profile-tab[data-tab="' + name + '"]'); if (t) t.focus(); }
  };

  /* Search haystack for one pick: its display name, country, region, ISO,
     id, note and the Latin part of its AI name, all lowercased. The Arabic
     gloss of the AI name is stripped (non-Latin runs become spaces), so
     nothing Arabic from the prompt data can be matched or shown here. */
  const dialectHaystack = (id) => {
    const d = VS.DIALECTS.find((x) => x[0] === id);
    const meta = VS.DIALECT_META[id] || {};
    const latinAi = d ? d[1].replace(/[^\x00-\x7F]/g, " ") : "";
    const parts = [id, dialectDisplayName(id), meta.country || "", meta.region || "", meta.iso || "", meta.note || "", latinAi];
    if (id === "msa") parts.push("modern standard msa clear neutral understood");
    return parts.join(" ").toLowerCase();
  };
  const dialectMatches = (id, q) => {
    const hay = dialectHaystack(id);
    return q.split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
  };

  const syncRegionChips = (dlg) => {
    dlg.querySelectorAll(".region-chip").forEach((c) => c.setAttribute("aria-pressed", String(c.dataset.region === filterRegion)));
  };

  /* Filter by toggling hidden on the options built once at open — the
     options are never rebuilt per keystroke. A non-empty search matches
     across all regions; a region chip clears the search instead. */
  const applyDialectFilter = (dlg) => {
    const input = dlg.querySelector("#dialectSearch");
    const q = input ? input.value.trim() : "";
    const ql = q.toLowerCase();
    const opts = Array.from(dlg.querySelectorAll(".dialect-opt"));
    let visible = 0;
    opts.forEach((el) => {
      const id = el.dataset.dialect;
      const meta = VS.DIALECT_META[id] || {};
      let show = true;
      if (ql) show = dialectMatches(id, ql);
      else if (filterRegion !== "All") show = meta.region === filterRegion;
      el.hidden = !show;
      if (show) visible++;
    });
    const checkedEl = opts.find((el) => el.dataset.dialect === draftProfile.dialect && !el.hidden);
    const firstVisible = opts.find((el) => !el.hidden);
    opts.forEach((el) => { el.tabIndex = (el === checkedEl || (!checkedEl && el === firstVisible)) ? 0 : -1; });
    const empty = dlg.querySelector("#dialectEmpty");
    if (empty) {
      empty.hidden = visible !== 0;
      if (!visible) empty.textContent = "No dialect matches \u201C" + q + "\u201D. Try a country name.";
    }
    const count = dlg.querySelector("#dialectCount");
    if (count) {
      if (!visible) count.textContent = "No dialects match \u201C" + q + "\u201D";
      else if (!ql && filterRegion === "All") count.textContent = visible + " dialects";
      else count.textContent = visible + " " + (visible === 1 ? "dialect" : "dialects") + " shown";
    }
  };

  const pickRegion = (dlg, region) => {
    if (!VS.REGIONS.includes(region)) return;
    filterRegion = region;
    const input = dlg.querySelector("#dialectSearch");
    if (input) input.value = "";
    syncRegionChips(dlg);
    applyDialectFilter(dlg);
  };

  const onDialectSearch = (dlg) => {
    const input = dlg.querySelector("#dialectSearch");
    const q = input ? input.value.trim() : "";
    if (q && filterRegion !== "All") { filterRegion = "All"; syncRegionChips(dlg); }
    applyDialectFilter(dlg);
  };

  /* After any close the page behind the sheet must wake up with the saved
     choices (the .me-chip gates read them). On the settings page, redraw in
     place: a plain render would destroy the chip dlg.close() just returned
     focus to, dropping it to <body> — redrawSettings captures that focus
     first and restores its twin. */
  let profileCloseHandled = false;
  const refreshAfterProfileClose = () => {
    if (VS.app && VS.app.current && VS.app.current() === "settings" && VS.app.redrawSettings) VS.app.redrawSettings();
    else if (VS.app && VS.app.render) VS.app.render();
  };
  const closeProfile = () => {
    cancelSaveTimer();
    const dlg = document.getElementById("profile");
    /* Mark the coming close event as handled here so the listener does not
       refresh a second time; a native Esc close sets no mark and the
       listener refreshes instead (the Saved-window Esc path). */
    if (dlg && dlg.open) { profileCloseHandled = true; dlg.close(); }
    refreshAfterProfileClose();
  };

  const saveProfile = (dlg) => {
    const btn = dlg.querySelector("#profileSave");
    let ok = true;
    const prevLevel = VS.store.settings().level || "";
    const prevDialect = VS.store.settings().dialect || "";
    try {
      VS.store.setSetting("level", draftProfile.level);
      VS.store.setSetting("dialect", draftProfile.dialect);
    } catch (e) {
      ok = false;
      /* Never leave a half-save behind a "discard": put the old pair back
         (best effort, each on its own so one failure cannot skip the
         other) so closing after a failure really discards. */
      try { VS.store.setSetting("level", prevLevel); } catch (e2) { /* the retry button stays the way out */ }
      try { VS.store.setSetting("dialect", prevDialect); } catch (e3) { /* ditto */ }
    }
    if (ok && (VS.myLevel() !== draftProfile.level || ((VS.myDialect() || [])[0] || "") !== draftProfile.dialect)) ok = false;
    if (!ok) {
      const err = dlg.querySelector("#profileError");
      if (err) { err.textContent = "Could not save. Your choices are still here — try again."; err.hidden = false; }
      if (btn) { btn.classList.remove("is-saved"); btn.disabled = false; btn.textContent = "Save changes"; }
      return;
    }
    savedProfile = { level: draftProfile.level, dialect: draftProfile.dialect };
    if (btn) { btn.classList.add("is-saved"); btn.disabled = true; btn.textContent = "Saved ✓"; }
    announceProfile(dlg, "Your level and Arabic are saved.");
    if (VS.app && typeof VS.app.bar === "function") { try { VS.app.bar(); } catch (e) { /* the stamp refreshes on the next render */ } }
    cancelSaveTimer();
    saveTimer = setTimeout(() => { saveTimer = null; closeProfile(); }, 650);
  };

  /* Radio-group keyboard movement (APG pattern): arrows move focus and
     select at once, wrapping at both ends; Home and End jump. */
  const moveWithin = (list, currentEl, key, select) => {
    if (!list.length) return false;
    let idx = list.indexOf(currentEl);
    if (idx < 0) idx = 0;
    let next = null;
    if (key === "Home") next = list[0];
    else if (key === "End") next = list[list.length - 1];
    else if (key === "ArrowRight" || key === "ArrowDown") next = list[(idx + 1) % list.length];
    else if (key === "ArrowLeft" || key === "ArrowUp") next = list[(idx - 1 + list.length) % list.length];
    if (!next) return false;
    select(next);
    return true;
  };

  /* Wired once when the dialog is created; every open rebuilds the markup,
     and these listeners delegate from the dialog, so reopening never
     stacks handlers. The close button's data-action is left to the global
     VS.actions handler (close-profile) so it fires exactly once. */
  function attachProfileHandlers(dlg) {
    // The first time, the two choices come before anything else (Esc doesn't skip them).
    dlg.addEventListener("cancel", (e) => { if (profileLocked(dlg)) e.preventDefault(); });
    dlg.addEventListener("close", () => {
      cancelSaveTimer();
      dlg.style.transform = "";
      if (!profileCloseHandled) refreshAfterProfileClose();
      profileCloseHandled = false;
      syncProfileExpanded(false);
    });
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg) { if (!profileLocked(dlg)) closeProfile(); return; }
      const el = e.target.closest ? e.target.closest("[data-action]") : null;
      if (!el || !dlg.contains(el)) return;
      if (el.dataset.action === "level-pick") pickLevel(dlg, el.dataset.level, false);
      else if (el.dataset.action === "dialect-pick") pickDialect(dlg, el.dataset.dialect, false);
      else if (el.dataset.action === "region-pick") pickRegion(dlg, el.dataset.region);
      else if (el.dataset.action === "profile-tab") setActiveTab(dlg, el.dataset.tab, false);
      else if (el.dataset.action === "profile-save") saveProfile(dlg);
    });
    dlg.addEventListener("keydown", (e) => {
      const target = e.target && e.target.closest ? e.target : null;
      if (!target) return;
      const tab = target.closest(".profile-tab");
      if (tab) {
        const tabs = Array.from(dlg.querySelectorAll(".profile-tab"));
        if (moveWithin(tabs, tab, e.key, (next) => setActiveTab(dlg, next.dataset.tab, true))) e.preventDefault();
        return;
      }
      const stop = target.closest(".level-stop");
      if (stop) {
        const stops = Array.from(dlg.querySelectorAll(".level-stop"));
        if (moveWithin(stops, stop, e.key, (next) => pickLevel(dlg, next.dataset.level, true))) e.preventDefault();
        return;
      }
      const opt = target.closest(".dialect-opt");
      if (opt) {
        const visible = Array.from(dlg.querySelectorAll(".dialect-opt")).filter((el) => !el.hidden);
        if (moveWithin(visible, opt, e.key, (next) => pickDialect(dlg, next.dataset.dialect, true))) e.preventDefault();
      }
    });
    dlg.addEventListener("input", (e) => {
      if (e.target && e.target.id === "dialectSearch") onDialectSearch(dlg);
    });
    /* Swipe down on the grab handle or the head to dismiss (touch);
       the close button and fields keep their own presses. */
    let swipe = null;
    const reducedMotion = () => !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    dlg.addEventListener("pointerdown", (e) => {
      if (swipe || reducedMotion()) return;
      const zone = e.target.closest ? e.target.closest(".profile-grab, .sheet-head") : null;
      if (!zone) return;
      if (e.target.closest("button, input, a, [data-action]")) return;
      swipe = { id: e.pointerId, y: e.clientY, dy: 0 };
    });
    dlg.addEventListener("pointermove", (e) => {
      if (!swipe || e.pointerId !== swipe.id) return;
      swipe.dy = e.clientY - swipe.y;
      if (swipe.dy > 0) dlg.style.transform = "translateY(" + swipe.dy + "px)";
    });
    const endSwipe = (dismiss) => {
      const dy = swipe ? swipe.dy : 0;
      swipe = null;
      dlg.style.transform = "";
      if (dismiss && dy > 90 && !profileLocked(dlg)) closeProfile();
    };
    dlg.addEventListener("pointerup", (e) => { if (swipe && e.pointerId === swipe.id) endSwipe(true); });
    dlg.addEventListener("pointercancel", (e) => { if (swipe && e.pointerId === swipe.id) endSwipe(false); });
  }

  /* Every opener of this sheet (the bar country stamp, the bar avatar and
     each .me-chip) toggles aria-expanded with it, like the Menu trigger —
     they can be on screen together, so all of them move at once. */
  const syncProfileExpanded = (open) => {
    document.querySelectorAll("#barCountry, #barAvatar, .me-chip").forEach((el) => {
      el.setAttribute("aria-expanded", String(open));
    });
  };

  VS.openProfile = (first) => {
    let dlg = document.getElementById("profile");
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.id = "profile";
      dlg.className = "sheet profile-sheet";
      dlg.setAttribute("aria-labelledby", "profileTitle");
      attachProfileHandlers(dlg);
      document.body.appendChild(dlg);
    }
    savedProfile = { level: VS.myLevel() || "", dialect: (VS.myDialect() || [])[0] || "" };
    draftProfile = {
      level: LEVEL_CODES.includes(savedProfile.level) ? savedProfile.level : "A2",
      dialect: VS.DIALECTS.some((d) => d[0] === savedProfile.dialect) ? savedProfile.dialect : "eg",
    };
    filterRegion = "All";
    profileCloseHandled = false;
    cancelSaveTimer();
    dlg.dataset.first = first ? "1" : "";
    dlg.style.transform = "";
    dlg.innerHTML = String(profileMarkup(first));
    if (!dlg.open) dlg.showModal();
    syncProfileExpanded(true);
    const focusTarget = dlg.querySelector('.level-stop[aria-checked="true"]') || dlg.querySelector(".level-stop");
    if (focusTarget) requestAnimationFrame(() => focusTarget.focus());
  };
  // Settings is a page now: the profile sheet opens over it and
  // closes back to the place it was opened from.
  VS.actions["open-profile"] = () => {
    VS.openProfile(!VS.profileSet());
  };
  VS.actions["close-profile"] = () => {
    const dlg = document.getElementById("profile");
    if (dlg && profileLocked(dlg)) return;
    closeProfile();
  };
})();
