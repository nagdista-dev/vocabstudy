/* shell-settings.js — the Settings sheet markup. Extracted from app.js
   in the 2026-12-09 reorganization; app.js owns the sheet element, the
   redraw-in-place behaviour (VS.app.redrawSettings) and every setting
   action — this file only builds the markup, through VS.settingsMarkup().
   The "More settings" open state and its toggle listener live here. */
(function () {
  "use strict";
  const { html, icon } = VS;

  const QUIZ_TYPES = [["meaning", "Definition → word"], ["arabic", "Arabic → English"], ["english", "English → Arabic"],
                      ["gap", "Fill the gap"], ["listen", "Listening"]];

  /* Settings open on the four choices a new learner may want (accent, new
     words a day, daily goal, text size) and their data. The other twenty
     wait under "More settings" — open, they stay open while you change
     things (the sheet redraws in place). */
  let moreSettingsOpen = false;
  document.addEventListener("toggle", (e) => {
    if (e.target.classList && e.target.classList.contains("more-settings")) moreSettingsOpen = e.target.open;
  }, true);

  // Google paused or back (core/autofill.js): an open settings sheet says so at once.
  VS.google.onStatus(() => { const dlg = VS.$("#settings"); if (dlg && dlg.open && VS.app && VS.app.redrawSettings) VS.app.redrawSettings(); });

  function settingsMarkup() {
    const st = VS.store.settings();
    const choice = (name, value, label) =>
      html`<button type="button" data-action="setting" data-name="${name}" data-value="${value}" aria-pressed="${String(st[name]) === String(value)}">${label}</button>`;
    return html`
      <div class="sheet-head"><h2 id="settingsTitle">Settings</h2>
        <button class="icon-btn" type="button" data-action="close-settings" aria-label="Close">${icon("x")}</button></div>
      <div class="sheet-body">
        ${st.autofill !== false && VS.google.status() === "paused" ? html`<p class="setting-status" role="status">${icon("clock", "icon-sm")}
          <span>Google Translate isn't answering right now. New words get what the other dictionaries have, and are
          finished when it's back — in about ${Math.max(1, Math.round((VS.google.pausedUntil() - Date.now()) / 60000))} min.</span></p>` : ""}
        <h3 class="sheet-group">Basics</h3>
        <div class="setting"><b>Voice</b><div class="seg">${choice("voice", "us", "American")}${choice("voice", "uk", "British")}</div></div>
        <div class="setting"><b>Your level &amp; Arabic</b>${VS.levelPick()}
          <span class="hint">The AI writes meanings and examples for your level, with the Arabic in your own dialect.</span></div>
        <div class="setting"><b>New words per day</b><div class="seg">${choice("newPerDay", 5, "5")}${choice("newPerDay", 10, "10")}${choice("newPerDay", 20, "20")}${choice("newPerDay", 30, "30")}</div>
          <span class="hint">How many new words “Learn” brings each day. The rest wait for tomorrow.</span></div>
        <div class="setting"><b>Daily goal</b><div class="seg">${choice("dailyGoal", 20, "20")}${choice("dailyGoal", 50, "50")}${choice("dailyGoal", 100, "100")}${choice("dailyGoal", 200, "200")}${choice("dailyGoal", 0, "Off")}</div><span class="hint">Answers per day across all activities (each new word you meet counts too). Progress shows on today's plan.</span></div>
        <div class="setting"><b>Theme</b><div class="seg">${choice("theme", "light", "Light")}${choice("theme", "night", "Night")}${choice("theme", "auto", "Auto")}</div>
          <span class="hint">Night is easier in a dark room. Auto follows your device. Printing and PDFs are always light.</span></div>
        <div class="setting"><b>Text size</b><div class="seg">${choice("textScale", 1, "Normal")}${choice("textScale", 1.12, "Large")}${choice("textScale", 1.25, "Larger")}</div></div>

        <h3 class="sheet-group">Help shape VOLISH</h3>
        <div class="setting"><b>Community</b>
          <p class="hint">Updates, suggestions and app talk with other learners — one WhatsApp group.</p>
          <div class="row"><a class="btn" href="${VS.COMMUNITY_URL}" target="_blank" rel="noopener">${icon("whatsapp", "icon-sm")} Join the community</a></div></div>
        <div class="setting feedback-setting"><b>Ideas, problems, anything</b>
          <p class="hint">Something you'd add, change or remove — or something that isn't working? Send it on WhatsApp or by email; every message is read.</p>
          <div class="row">${VS.feedback.buttons()}</div></div>

        <h3 class="sheet-group">App &amp; data</h3>
        ${VS.speech.supported ? "" : html`<p class="hint">This browser has no built-in voices, so words can't be read aloud.</p>`}
        <div class="setting"><b>Install as an app</b>${VS.installMarkup()}</div>
        <div class="setting"><b>Your data</b>
          <p class="hint">Saved in this browser only. Back it up, restore it on another device, or export your words.</p>
          <div class="row"><a class="btn" href="#/data" data-action="close-settings">Backup &amp; export</a>
          <a class="btn" href="#/transfer" data-action="close-settings">${icon("qr", "icon-sm")} Move to another device</a></div>
        </div>
        <div class="setting"><b>About VOLISH</b><p class="hint">What it does and why, in Arabic — a page to share with a friend.</p>
          <a class="btn" href="about.html">Read it in Arabic</a>
          <p class="hint">Made by ${VS.credit.link()} — free and open source.</p></div>

        <details class="more-settings" ${moreSettingsOpen ? VS.raw("open") : ""}>
          <summary>${icon("settings", "icon-sm")} More settings <span class="hint">sound, study, look, reset</span></summary>
          <div class="more-settings-body">
          <h3 class="sheet-group">Sound</h3>
        <div class="setting"><b>Pronunciation</b><div class="seg">${choice("sound", true, "On")}${choice("sound", false, "Off")}</div></div>
        <div class="setting"><b>Recorded voice</b><div class="seg">${choice("recorded", false, "Off")}${choice("recorded", true, "On")}</div>
          <span class="hint">Off by default. When on, a real person says the word from the dictionary while you're online. Offline — or for sentences — your browser's voice speaks.</span></div>
        <div class="setting"><b>Say new words automatically</b><div class="seg">${choice("autoplay", true, "On")}${choice("autoplay", false, "Off")}</div></div>
        <div class="setting"><b>Speaking speed</b><div class="seg">${choice("rate", 0.7, "Slow")}${choice("rate", 0.9, "Normal")}${choice("rate", 1.1, "Fast")}</div></div>
        <div class="setting"><b>Sound effects</b><div class="seg">${choice("effects", true, "On")}${choice("effects", false, "Off")}</div></div>
        <div class="setting"><b>Celebrations</b><div class="seg">${choice("celebrations", true, "On")}${choice("celebrations", false, "Off")}</div><span class="hint">Confetti and milestone moments when a word sticks, a streak grows, or a round is perfect. Separate from sound effects above.</span></div>

          <h3 class="sheet-group">Study</h3>
        <div class="setting"><b>Study cards show first</b><div class="seg">${choice("cardFront", "en", "English word")}${choice("cardFront", "ar", "Arabic meaning")}</div>
          <span class="hint">Arabic first makes you produce the English word — harder, and it sticks better.</span></div>
        <div class="setting"><b>Quiz questions</b>
          <div class="checks">${QUIZ_TYPES.map(([v, l]) => html`<label class="check"><input type="checkbox" data-quiz-type value="${v}" ${(st.quizTypes || []).includes(v) ? VS.raw("checked") : ""}><span>${l}</span></label>`)}</div></div>
        <div class="setting"><b>Auto-fill new words</b><div class="seg">${choice("autofill", true, "On")}${choice("autofill", false, "Off")}</div>
          <span class="hint">Fills in the Arabic, definition, example, pronunciation and the words it goes with, from free online dictionaries. Only the English word is sent. Off: no word leaves this device.</span></div>
        <div class="setting"><b>Grammar check</b><div class="seg">${choice("grammarOnline", true, "On")}${choice("grammarOnline", false, "Off")}</div>
          <span class="hint">In Use it, LanguageTool reads your sentence for grammar and spelling (“She don't”, “I didn't went”). Only that sentence is sent, when you press Check — and only after you say yes the first time.</span></div>
        ${VS.listen.available ? html`<div class="setting"><b>Speak practice</b><div class="seg">${choice("speak", true, "On")}${choice("speak", false, "Off")}</div>
          <span class="hint">Say words out loud and the app checks them. Your browser does the listening — Chrome and Edge use their online speech service.</span></div>` : ""}
        <div class="setting"><b>Round size</b><div class="seg">${choice("roundSize", 10, "10")}${choice("roundSize", 20, "20")}${choice("roundSize", 30, "30")}</div></div>
        <div class="setting"><b>Study reminder</b>
          <div class="row"><button class="btn" type="button" data-action="daily-reminder">${icon("clock", "icon-sm")} ${VS.store.reminder() ? "Change the time or days" : "Choose a time and days"}</button></div>
          <span class="hint">${VS.store.reminder() ? "In your calendar: " + VS.store.reminder() + ". A new choice adds a new event — delete the old one in your calendar." : "A calendar event on the days and at the time you choose — a small file you open once."}</span></div>
        <div class="setting"><b>Break reminder</b><div class="seg">${choice("breakEvery", 25, "25 min")}${choice("breakEvery", 50, "50 min")}${choice("breakEvery", 0, "Off")}</div></div>

          <h3 class="sheet-group">Look</h3>
        <div class="setting"><b>Accent colour</b><div class="seg swatches">
          ${[["blue", "Ink blue"], ["teal", "Teal"], ["sky", "Sky"], ["violet", "Violet"], ["plum", "Plum"], ["rose", "Rose"], ["cocoa", "Cocoa"], ["amber", "Amber"], ["graphite", "Graphite"]].map(([v, l]) =>
            html`<button type="button" data-action="setting" data-name="accent" data-value="${v}" aria-pressed="${st.accent === v}"><i class="swatch sw-${v}"></i>${l}</button>`)}
          </div>
        </div>
        <details class="setting shortcuts">
          <summary><b>Keyboard shortcuts</b></summary>
          <dl>
            <div><dt><kbd>Space</kbd></dt><dd>Flip the card · show the answer</dd></div>
            <div><dt><kbd>1</kbd>–<kbd>4</kbd></dt><dd>Choose an answer · grade a card</dd></div>
            <div><dt><kbd>Enter</kbd></dt><dd>Check · next question</dd></div>
            <div><dt><kbd>←</kbd> <kbd>→</kbd></dt><dd>Still learning · I know it (cards)</dd></div>
            <div><dt><kbd>H</kbd></dt><dd>A hint in recall</dd></div>
            <div><dt><kbd>U</kbd></dt><dd>Undo the last answer (cards, recall)</dd></div>
            <div><dt><kbd>/</kbd></dt><dd>Search words</dd></div>
          </dl>
        </details>

          <h3 class="sheet-group">Start again</h3>
        <div class="setting"><b>Reset progress only</b>
          <p class="hint">Keep your words and settings. Clear the recall schedule, streak and scores.</p>
          <button class="danger-link" type="button" data-action="reset-progress">Reset progress</button>
        </div>
        <div class="setting"><b>Start over</b>
          <p class="hint">Delete every word, note and answer on this device and go back to the first day. You'll save a backup first.</p>
          <a class="btn btn-danger-quiet" href="#/reset" data-action="close-settings">Start over…</a>
        </div>
          </div>
        </details>
      </div>
      <div class="sheet-foot"><button class="btn btn-primary" type="button" data-action="close-settings">Done</button></div>`;
  }

  VS.settingsMarkup = settingsMarkup;
})();
