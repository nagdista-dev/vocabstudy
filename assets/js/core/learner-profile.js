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
     Arabic meaning the AI writes is in it. [value, name for the AI, Arabic label, where] */
  VS.DIALECTS = [
    ["msa", "clear Modern Standard Arabic (الفصحى)", "الفصحى", "لكل العرب"],
    ["eg", "Egyptian Arabic (العامية المصرية)", "مصر", "مصري"],
    ["sa", "Saudi Arabic (اللهجة السعودية / النجدية والحجازية)", "السعودية", "سعودي"],
    ["ae", "Emirati Arabic (اللهجة الإماراتية)", "الإمارات", "إماراتي"],
    ["kw", "Kuwaiti Arabic (اللهجة الكويتية)", "الكويت", "كويتي"],
    ["qa", "Qatari Arabic (اللهجة القطرية)", "قطر", "قطري"],
    ["bh", "Bahraini Arabic (اللهجة البحرينية)", "البحرين", "بحريني"],
    ["om", "Omani Arabic (اللهجة العمانية)", "عُمان", "عماني"],
    ["ye", "Yemeni Arabic (اللهجة اليمنية)", "اليمن", "يمني"],
    ["iq", "Iraqi Arabic (اللهجة العراقية)", "العراق", "عراقي"],
    ["sy", "Syrian Arabic (اللهجة الشامية السورية)", "سوريا", "سوري"],
    ["lb", "Lebanese Arabic (اللهجة اللبنانية)", "لبنان", "لبناني"],
    ["jo", "Jordanian Arabic (اللهجة الأردنية)", "الأردن", "أردني"],
    ["ps", "Palestinian Arabic (اللهجة الفلسطينية)", "فلسطين", "فلسطيني"],
    ["sd", "Sudanese Arabic (اللهجة السودانية)", "السودان", "سوداني"],
    ["ly", "Libyan Arabic (اللهجة الليبية)", "ليبيا", "ليبي"],
    ["tn", "Tunisian Arabic (الدارجة التونسية)", "تونس", "تونسي"],
    ["dz", "Algerian Arabic (الدارجة الجزائرية)", "الجزائر", "جزائري"],
    ["ma", "Moroccan Arabic (الدارجة المغربية)", "المغرب", "مغربي"],
    ["mr", "Hassaniya Arabic of Mauritania (الحسانية)", "موريتانيا", "حساني"],
    ["so", "the Arabic used in Somalia (simple Modern Standard Arabic)", "الصومال", "صومالي"],
    ["dj", "the Arabic used in Djibouti (simple Modern Standard Arabic)", "جيبوتي", "جيبوتي"],
    ["km", "the Arabic used in Comoros (simple Modern Standard Arabic)", "جزر القمر", "قمري"],
  ];
  VS.myDialect = () => VS.DIALECTS.find((d) => d[0] === VS.store.settings().dialect) || null;
  const dialectLabel = (d) => d[0] === "msa" ? d[2] : d[3];
  VS.profileSet = () => !!(VS.myLevel() && VS.myDialect());
  const LEVEL_NAMES = { A1: "Beginner", A2: "Elementary", B1: "Intermediate", B2: "Upper-intermediate", C1: "Advanced", C2: "Proficient" };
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
  /** One instruction for any Arabic explanation (the pairs prompt): the same
      spoken-vs-fusha rule, without the card template around it. */
  VS.aiDialectLine = () => {
    const d = VS.myDialect();
    if (!d) return "";
    if (simpleMsa(d)) return " If you explain anything in Arabic, use clear, simple Modern Standard Arabic.";
    const a = DIALECT_ANCHORS[d[0]];
    return " If you explain anything in Arabic, use everyday spoken " + d[1] + " as people in " + d[2] +
      " really speak it (voice-note Arabic, not news fusha)" +
      (a ? " — spoken anchors: want = " + a.want + ", now = " + a.now + ", very = " + a.very : "") + ".";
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
        ? html`<span class="me-chip-level" aria-hidden="true">${VS.myLevel()}</span><span class="me-chip-text">Written for <b>${LEVEL_NAMES[VS.myLevel()] || VS.myLevel()}</b> · <bdi lang="ar" dir="rtl">${dialectLabel(d)}</bdi></span><span class="me-chip-edit">Change</span>`
        : html`${icon("target", "icon-sm")}<span class="me-chip-text">Choose your level and Arabic first</span><span class="me-chip-edit">Choose</span>`}
    </button>`;
  };

  /* ── Your level and your Arabic: asked once, at the start ─────────── */
  function profileMarkup(first) {
    const lv = VS.myLevel(), dv = (VS.myDialect() || [])[0];
    return html`
      <div class="sheet-head"><h2 id="profileTitle">${first ? "Make it yours" : "Your level & Arabic"}</h2>
        ${first ? "" : html`<button class="icon-btn" type="button" data-action="close-profile" aria-label="Close">${icon("x")}</button>`}</div>
      <div class="sheet-body profile-body">
        ${first ? html`<p class="hint">Two quick choices. The AI uses them for every word it writes for you — you can change them any time in Settings.</p>` : ""}
        <fieldset class="profile-set">
          <legend>Your English level</legend>
          <div class="profile-levels">
            ${Object.keys(LEVEL_NAMES).map((l) => html`<button type="button" data-action="profile-pick" data-name="level" data-value="${l}" aria-pressed="${lv === l}">
              <b>${l}</b><small>${LEVEL_NAMES[l]}</small></button>`)}
          </div>
        </fieldset>
        <fieldset class="profile-set">
          <legend>Your Arabic <span class="hint">— where you're from; meanings are written in your dialect</span></legend>
          <div class="profile-dialects">
            ${VS.DIALECTS.map(([v, , place, dia]) => html`<button type="button" data-action="profile-pick" data-name="dialect" data-value="${v}" aria-pressed="${dv === v}" lang="ar" dir="rtl" class="${v === "msa" ? "is-msa" : ""}">
              <b>${place}</b><small>${dia}</small></button>`)}
          </div>
        </fieldset>
        <button class="btn btn-primary profile-done" type="button" data-action="profile-done" ${lv && dv ? "" : VS.raw("disabled")}>${first ? "Start" : "Done"}</button>
      </div>`;
  }
  /* Every opener of this sheet (the bar country stamp and each .me-chip)
     toggles aria-expanded with it, like the Menu trigger — they can be on
     screen together, so all of them move at once. */
  const syncProfileExpanded = (open) => {
    document.querySelectorAll("#barCountry, .me-chip").forEach((el) => {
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
      // The first time, the two choices come before anything else (Esc doesn't skip them).
      dlg.addEventListener("cancel", (e) => { if (!VS.profileSet()) e.preventDefault(); });
      dlg.addEventListener("close", () => syncProfileExpanded(false));
      document.body.appendChild(dlg);
    }
    dlg.dataset.first = first ? "1" : "";
    dlg.innerHTML = String(profileMarkup(first));
    if (!dlg.open) dlg.showModal();
    syncProfileExpanded(true);
  };
  VS.actions["open-profile"] = () => {
    const s = document.getElementById("settings");
    if (s && s.open) s.close();
    VS.openProfile(!VS.profileSet());
  };
  VS.actions["profile-pick"] = (el) => {
    VS.store.setSetting(el.dataset.name, el.dataset.value);
    // The country stamp in the bar follows the pick at once, so a sheet
    // closed with Escape can never leave it naming the old country.
    if (el.dataset.name === "dialect") VS.app.bar();
    const dlg = document.getElementById("profile");
    dlg.querySelectorAll(`[data-name="${el.dataset.name}"]`).forEach((b) => b.setAttribute("aria-pressed", String(b === el)));
    dlg.querySelector(".profile-done").disabled = !VS.profileSet();
  };
  const closeProfile = () => {
    const dlg = document.getElementById("profile");
    if (dlg) dlg.close();
    VS.app.render();                              // the AI tabs and buttons wake up with the choice
  };
  VS.actions["profile-done"] = closeProfile;
  VS.actions["close-profile"] = () => { if (VS.profileSet()) closeProfile(); };
})();
