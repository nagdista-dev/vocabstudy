/* shell-settings.js — the Settings page (#/settings): markup and view.
   Extracted from app.js in the 2026-12-09 reorganization; app.js owns
   the router, the redraw-in-place behaviour (VS.app.redrawSettings)
   and every setting action — this file builds the markup through
   VS.settingsMarkup() and registers VS.views.settings around it.
   Every section is open: a sticky rail (desktop) / chip strip (phone)
   with live one-line summaries jumps to each section instead of
   hiding settings behind a disclosure. */
(function () {
  "use strict";
  const { html, icon } = VS;

  const QUIZ_TYPES = [["meaning", "Definition → word"], ["wordmean", "Word → definition"],
                      ["gap", "Fill the gap"], ["listen", "Listening"]];

  const ACCENTS = [["blue", "Ink blue"], ["teal", "Teal"], ["sky", "Sky"], ["violet", "Violet"],
                   ["plum", "Plum"], ["rose", "Rose"], ["cocoa", "Cocoa"], ["amber", "Amber"], ["graphite", "Graphite"]];

  const THEMES = [["light", "Light", "is-light"], ["night", "Night", "is-night"], ["auto", "Auto", "is-auto"]];

  /* id, rail label, chip label — one list drives both jump navs, so the
     rail and the chips can never disagree about the sections. */
  const SECTIONS = [
    ["settings-lang", "Language & level", "Language"],
    ["settings-learning", "Learning", "Learning"],
    ["settings-sound", "Sound", "Sound"],
    ["settings-look", "Look", "Look"],
    ["settings-online", "Online helpers", "Online"],
    ["settings-data", "Your data & the app", "Data"],
    ["settings-help", "Help & about", "Help"],
    ["settings-reset", "Start again", "Reset"],
  ];

  /* The section last jumped to. render() marks it, so a redraw-in-place
     keeps it; a jump itself moves only the DOM markers (no re-render). */
  let activeSection = "settings-lang";

  /* One live line per section, drawn from the settings themselves: the
     rail is where a learner sees where they stand before scrolling. */
  function summaries(st) {
    const accent = (ACCENTS.find(([v]) => v === st.accent) || ACCENTS[0])[1];
    const theme = (THEMES.find(([v]) => v === st.theme) || THEMES[0])[1];
    return {
      "settings-lang": VS.profileSet() ? `${VS.myLevel()} · ${VS.dialectDisplayName(VS.myDialect()[0])}` : "Not chosen yet",
      "settings-learning": `${st.newPerDay} new a day · goal ${st.dailyGoal || "Off"}`,
      "settings-sound": `${st.voice === "uk" ? "British" : "American"} · effects ${st.effects ? "on" : "off"}`,
      "settings-look": `${theme} · ${accent}`,
      "settings-online": "Auto-fill, grammar, Votube",
      "settings-data": "Backup, move, install",
      "settings-help": "Community, ideas",
      "settings-reset": "Reset or start over",
    };
  }

  // Google paused or back (core/autofill.js): the settings page says so at once.
  VS.google.onStatus(() => { if (VS.app && VS.app.current() === "settings" && VS.app.redrawSettings) VS.app.redrawSettings(); });

  function settingsMarkup() {
    const st = VS.store.settings();
    const choice = (name, value, label) =>
      html`<button type="button" data-action="setting" data-name="${name}" data-value="${value}" aria-pressed="${String(st[name]) === String(value)}">${label}</button>`;

    /* Label-left / control-right row; the hint is the small text under
       the label. app.js's setting action stores data-value as-is. Wide
       controls (quiz checks, swatches) take "settings-row-wide" so they
       stack under the label below 1200px instead of spilling the card. */
    const row = (label, hint, ctl, cls = "") =>
      html`<div class="settings-row${cls ? " " + cls : ""}"><div class="settings-row-text"><b>${label}</b>${hint ? html`<small>${hint}</small>` : ""}</div><div class="settings-row-ctl">${ctl}</div></div>`;

    /* Binary prefs are switches (role=switch, patterned on views/write.js);
       multi-way and tri-state prefs stay segmented. data-value is the
       OPPOSITE of the current state, aria-checked is true only when the
       setting itself is true. The button's id is stable across toggles:
       app.js's focus restore keys on #id first, and a data-value twin
       would never match after the value flips — without it, a keyboard
       toggle would drop focus to <body>. */
    function switchRow(name, label, hint) {
      const on = st[name] === true;
      const labelId = `settings-${name}-label`;
      const hintId = `settings-${name}-hint`;
      return html`<div class="settings-row"><div class="settings-row-text"><b id="${labelId}">${label}</b>${hint ? html`<small id="${hintId}">${hint}</small>` : ""}</div><div class="settings-row-ctl"><button type="button" class="switch" id="settings-${name}-switch" role="switch" aria-checked="${on}" aria-labelledby="${labelId}"${hint ? html` aria-describedby="${hintId}"` : ""} data-action="setting" data-name="${name}" data-value="${!on}"><span class="switch-track"><span class="switch-thumb"></span></span></button></div></div>`;
    }

    const seg = (...btns) => html`<div class="seg">${btns}</div>`;

    const secHead = (id, title, sub) =>
      html`<div class="settings-sec-head"><h2 id="${id}" tabindex="-1">${title}</h2><p>${sub}</p></div>`;

    const reminder = VS.store.reminder();
    const goalPart = st.dailyGoal ? html`aim for <b>${st.dailyGoal}</b> answers` : html`have <b>no daily goal to hit</b>`;
    const breakPart = st.breakEvery ? html`take a break every <b>${st.breakEvery} min</b>` : html`take <b>no break reminder</b>`;

    return html`
      <div class="settings-head">
        <button class="settings-back" type="button" data-action="close-settings">${icon("arrow-left", "icon-sm")}<span>Back</span></button>
        <h1 id="settingsTitle" tabindex="-1">Settings</h1>
        <p class="settings-head-note">Changes save on this device as you make them.</p>
      </div>
      ${/* Chips use aria-pressed (the .chip pattern in components.css); the rail uses aria-current="location". The jump handler syncs both. */ ""}
      <div class="settings-chips chip-row" role="group" aria-label="Settings sections">
        ${SECTIONS.map(([target, , chip]) => html`<button type="button" class="chip" data-action="settings-jump" data-target="${target}" aria-pressed="${activeSection === target}">${chip}</button>`)}
      </div>

      <section class="settings-sec">
        ${secHead("settings-lang", "Language & level", "Who the app writes for.")}
        <div class="settings-card">
          <div class="settings-row settings-row-lang"><div class="settings-row-text"><b>Level &amp; Arabic</b><small>The AI writes meanings and examples for your level, with the Arabic in your own dialect.</small></div><div class="settings-row-ctl">${VS.levelPick()}</div></div>
        </div>
      </section>

      <section class="settings-sec">
        ${secHead("settings-learning", "Learning", "Your daily rhythm.")}
        <div class="settings-card">
          <p class="settings-summary">In short: you learn <b>${st.newPerDay}</b> new words a day, ${goalPart}, play rounds of <b>${st.roundSize}</b> and ${breakPart}.</p>
          ${row("New words per day", "How many new words “Learn” brings each day. The rest wait for tomorrow.",
            seg(choice("newPerDay", 5, "5"), choice("newPerDay", 10, "10"), choice("newPerDay", 20, "20"), choice("newPerDay", 30, "30")))}
          ${row("Daily goal", "Answers per day across all activities (each new word you meet counts too). Progress shows on today's plan.",
            seg(choice("dailyGoal", 20, "20"), choice("dailyGoal", 50, "50"), choice("dailyGoal", 100, "100"), choice("dailyGoal", 200, "200"), choice("dailyGoal", 0, "Off")))}
          ${row("Round size", "",
            seg(choice("roundSize", 10, "10"), choice("roundSize", 20, "20"), choice("roundSize", 30, "30")))}
          ${row("Quiz questions", "",
            html`<div class="checks">${QUIZ_TYPES.map(([v, l]) => html`<label class="check"><input type="checkbox" data-quiz-type value="${v}" ${(st.quizTypes || []).map((t) => t === "english" ? "wordmean" : t === "arabic" ? "meaning" : t).includes(v) ? VS.raw("checked") : ""}><span>${l}</span></label>`)}</div>`, "settings-row-wide")}
          ${row("Study reminder", reminder ? "In your calendar: " + reminder + ". A new choice adds a new event — delete the old one in your calendar." : "A calendar event on the days and at the time you choose — a small file you open once.",
            html`<button class="btn" type="button" data-action="daily-reminder">${icon("clock", "icon-sm")} ${reminder ? "Change the time or days" : "Choose a time and days"}</button>`)}
          ${row("Break reminder", "",
            seg(choice("breakEvery", 25, "25 min"), choice("breakEvery", 50, "50 min"), choice("breakEvery", 0, "Off")))}
        </div>
      </section>

      <section class="settings-sec">
        ${secHead("settings-sound", "Sound", "Voices and effects.")}
        <div class="settings-card">
          <button class="btn settings-hear" type="button" data-action="speak" data-say="borrow">${icon("volume", "icon-sm")} Hear “borrow” with these settings</button>
          ${VS.speech.supported ? "" : html`<p class="hint settings-hear-hint">This browser has no built-in voices, so words can't be read aloud.</p>`}
          ${row("Voice", "", seg(choice("voice", "us", "American"), choice("voice", "uk", "British")))}
          ${switchRow("sound", "Pronunciation", "Show the IPA and word stress.")}
          ${switchRow("recorded", "Recorded voice", "Off by default. When on, a real person says the word from the dictionary while you're online. Offline — or for sentences — your browser's voice speaks.")}
          ${switchRow("autoplay", "Say new words automatically", "")}
          ${row("Speaking speed", "", seg(choice("rate", 0.7, "Slow"), choice("rate", 0.9, "Normal"), choice("rate", 1.1, "Fast")))}
          ${switchRow("effects", "Sound effects", "")}
          ${switchRow("celebrations", "Celebrations", "Confetti and milestone moments when a word sticks, a streak grows, or a round is perfect. Separate from sound effects above.")}
          ${VS.listen.available ? switchRow("speak", "Speak practice", "Say words out loud and the app checks them. Your browser does the listening — Chrome and Edge use their online speech service.") : ""}
        </div>
      </section>

      <section class="settings-sec">
        ${secHead("settings-look", "Look", "Your desk, as you like it.")}
        <div class="settings-card">
          <div class="settings-preview study-surface" aria-hidden="true">
            <div class="settings-preview-word"><span class="mark">borrow</span></div>
            ${st.sound !== false ? html`<p class="settings-preview-ipa">/ˈbɒrəʊ/ · <i>May I borrow your pen?</i></p>` : ""}
          </div>
          <div class="settings-row"><div class="settings-row-text"><b>Theme</b><small>Night is easier in a dark room. Auto follows your device. Printing and PDFs are always light.</small></div></div>
          <div class="settings-thumbs">
            ${THEMES.map(([v, l, c]) => html`<button type="button" class="settings-thumb" data-action="setting" data-name="theme" data-value="${v}" aria-pressed="${String(st.theme) === v}"><span class="settings-thumb-prev ${c}"></span><span class="settings-thumb-label">${l}</span></button>`)}
          </div>
          ${row("Text size", "", seg(choice("textScale", 1, "Normal"), choice("textScale", 1.12, "Large"), choice("textScale", 1.25, "Larger")))}
          ${row("Accent colour", "",
            html`<span class="settings-swatches">${ACCENTS.map(([v, l]) => html`<button type="button" class="settings-swatch" data-action="setting" data-name="accent" data-value="${v}" aria-pressed="${st.accent === v}" aria-label="${l}"><i class="settings-swatch-disc sw-${v}"></i></button>`)}</span>`, "settings-row-wide")}
        </div>
      </section>

      <section class="settings-sec">
        ${secHead("settings-online", "Online helpers", "All optional, no account. Each sends only what it needs.")}
        <div class="settings-card">
          ${st.autofill !== false && VS.google.status() === "paused" ? html`<p class="setting-status" role="status">${icon("clock", "icon-sm")}
            <span>Google Translate isn't answering right now. New words get what the other dictionaries have, and are
            finished when it's back — in about ${Math.max(1, Math.round((VS.google.pausedUntil() - Date.now()) / 60000))} min.</span></p>` : ""}
          ${switchRow("autofill", "Auto-fill meanings", "Fills in the Arabic, definition, example, pronunciation and the words it goes with, from free online dictionaries. Only the English word is sent. Off: no word leaves this device.")}
          ${row("Grammar check", "In Use it, LanguageTool reads your sentence for grammar and spelling (“She don't”, “I didn't went”). Only that sentence is sent, when you press Check — and only after you say yes the first time.",
            seg(choice("grammarOnline", "ask", "Ask"), choice("grammarOnline", true, "On"), choice("grammarOnline", false, "Off")))}
          ${row("Votube feed", "Votube checks a channel through a small reader service that fetches YouTube's public feed for that channel. It can see which channel you asked for; your channels and watched videos never leave this device. When Votube is on, thumbnails load from YouTube and opening a video checks whether it can play here; the video itself loads from YouTube only when you press play. Off: Votube shows what it already saved and loads nothing.",
            seg(choice("votubeOnline", "ask", "Ask"), choice("votubeOnline", true, "On"), choice("votubeOnline", false, "Off")))}
        </div>
      </section>

      <section class="settings-sec">
        ${secHead("settings-data", "Your data & the app", "Everything lives on this device.")}
        <div class="settings-card">
          ${row("Backup & move", "Saved in this browser only. Back it up, restore it on another device, or export your words.",
            html`<a class="btn" href="#/backup">Open<span class="sr-only"> backup and move</span></a>`)}
          ${row("Move to another device", "Send everything to another device by QR code.",
            html`<a class="btn" href="#/backup?section=move">${icon("qr", "icon-sm")} Open<span class="sr-only"> move to another device</span></a>`)}
          <div class="settings-row settings-row-wide"><div class="settings-row-text"><b>Install VOLISH</b></div><div class="settings-row-ctl"><span class="settings-install">${VS.installMarkup()}</span></div></div>
        </div>
      </section>

      <section class="settings-sec">
        ${secHead("settings-help", "Help & about", "Updates, ideas, and the people behind VOLISH.")}
        <div class="settings-card">
          ${row("Community", "Updates, suggestions and app talk with other learners — one WhatsApp group.",
            html`<a class="btn" href="${VS.COMMUNITY_URL}" target="_blank" rel="noopener">${icon("whatsapp", "icon-sm")} Join the community</a>`)}
          ${row("Ideas, problems, anything", "Something you'd add, change or remove — or something that isn't working? Send it on WhatsApp or by email; every message is read.",
            VS.feedback.buttons())}
          <details class="settings-row shortcuts">
            <summary><b>Keyboard shortcuts</b>${icon("chevron-right", "icon-sm")}</summary>
            <dl>
              <div><dt><kbd>Space</kbd></dt><dd>Flip the card · show the answer</dd></div>
              <div><dt><kbd>1</kbd>–<kbd>4</kbd></dt><dd>Choose an answer · grade a card</dd></div>
              <div><dt><kbd>Enter</kbd></dt><dd>Check · next question</dd></div>
              <div><dt><kbd>←</kbd> <kbd>→</kbd></dt><dd>Still learning · I know it (cards)</dd></div>
              <div><dt><kbd>H</kbd></dt><dd>A hint in recall</dd></div>
              <div><dt><kbd>U</kbd></dt><dd>Undo the last answer (cards, recall)</dd></div>
              <div><dt><kbd>/</kbd></dt><dd>Search words</dd></div>
              <div><dt><kbd>n</kbd></dt><dd>New word (capture box)</dd></div>
            </dl>
          </details>
          ${row("About VOLISH", "What it does and why, in Arabic — a page to share with a friend.",
            html`<a class="btn" href="about.html">Read it in Arabic</a>`)}
          <p class="hint settings-credit">Made by ${VS.credit.link()} — free and open source.</p>
        </div>
      </section>

      <section class="settings-sec">
        ${secHead("settings-reset", "Start again", "Careful: these cannot be undone.")}
        <div class="settings-card">
          ${row("Reset progress only", "Keep your words and settings. Clear the recall schedule, streak and scores.",
            html`<button class="btn btn-danger-quiet" type="button" data-action="reset-progress">Reset progress</button>`)}
          ${row("Start over", "Delete every word, note and answer on this device and go back to the first day. You'll save a backup first.",
            html`<a class="btn btn-danger-quiet" href="#/reset">Start over…</a>`)}
        </div>
      </section>`;
  }

  VS.settingsMarkup = settingsMarkup;

  let entered = false;   // the title takes focus once per entry, never on a redraw

  VS.views.settings = {
    title: () => "Settings",

    start() { entered = false; },

    render() {
      const sum = summaries(VS.store.settings());
      return html`<div class="page settings-page view-enter">
        <nav class="settings-rail" aria-label="Settings sections">
          ${SECTIONS.map(([target, label]) => html`<button class="settings-nav-item${target === "settings-reset" ? " is-reset" : ""}" type="button" data-action="settings-jump" data-target="${target}"${activeSection === target ? VS.raw(' aria-current="location"') : ""}><b>${label}</b><small>${sum[target]}</small></button>`)}
        </nav>
        <div class="settings-main">${settingsMarkup()}</div>
      </div>`;
    },

    mount(root) {
      if (entered) return;
      entered = true;
      const title = VS.$("#settingsTitle", root);
      if (title) title.focus({ preventScroll: true });
    },

    actions: {
      "settings-jump"(el) {
        const id = el && el.dataset.target;
        const heading = id && document.getElementById(id);
        if (!heading) return;
        /* A jump redraws nothing: it syncs the rail's aria-current and
           the chips' aria-pressed in the DOM, then scrolls and focuses. */
        activeSection = id;
        VS.$$('.settings-nav-item[data-target], .settings-chips .chip[data-target]').forEach((b) => {
          const on = b.dataset.target === id;
          if (b.classList.contains("settings-nav-item")) {
            if (on) b.setAttribute("aria-current", "location"); else b.removeAttribute("aria-current");
          } else {
            b.setAttribute("aria-pressed", String(on));
          }
        });
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        heading.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
        heading.focus({ preventScroll: true });
      },
    },
  };
})();
