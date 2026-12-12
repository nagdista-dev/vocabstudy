/* views/home.js — Home: what to do now, in one screen.
   ------------------------------------------------------------------
   The dashboard at #/. It answers "what should I do now?" in the order
   that builds memory, and keeps the rest one tap away:

     1. Recall            the words due today (spaced repetition)
     2. Learn new words   the next words you added (Settings → New words per day)
     3. Practise today's words — Quiz, Spell, Match (and Speak when it's on)

   Around the hero: three shortcuts, one quiet capture box (a word goes to
   the wallet), one compact progress card (the week and mastery together),
   the words you added most recently, and a backup nudge. The whole word
   list lives on its own page (views/library.js). English only: the two
   Arabic homes are the Library word card and the lookup page (D-019).
   ------------------------------------------------------------------ */
(function () {
  "use strict";
  const { html, icon } = VS;

  const PRACTICE = {
    quiz: { icon: "quiz", name: "Quiz", cta: "Start quiz" },
    spell: { icon: "spell", name: "Spell", cta: "Start spelling" },
    match: { icon: "match", name: "Match", cta: "Start matching" },
    write: { icon: "pen", name: "Use it", cta: "Write a sentence" },
    speak: { icon: "mic", name: "Speak", cta: "Start speaking" },
  };

  /* The Home illustrations: paper geometry, drawn inline so they take the
     page's tokens (and Night) instead of carrying their own colours. They
     are decorative; every meaning is in the copy beside them. */
  const ART = {
    /* A stack of index cards on the desk: the highlighted word, the brand
       tab, and the six spaced days (1·3·7·14·30·60) as growing dots. */
    slip: VS.raw(`<svg class="home-art-scene" viewBox="0 0 120 96" aria-hidden="true" focusable="false">
      <rect x="22" y="14" width="86" height="74" rx="3" fill="var(--paper-card)" stroke="var(--line-strong)" stroke-width="1.5"/>
      <rect x="14" y="8" width="86" height="74" rx="3" fill="var(--paper-card)" stroke="var(--line-strong)" stroke-width="1.5"/>
      <rect x="6" y="2" width="86" height="74" rx="3" fill="var(--surface)" stroke="var(--line-strong)" stroke-width="1.5"/>
      <rect x="64" y="2" width="24" height="18" rx="3" fill="var(--logo-blue)"/>
      <rect x="70" y="9" width="12" height="3" rx="1.5" fill="var(--logo-yellow)"/>
      <rect x="14" y="26" width="46" height="9" rx="2" fill="var(--mark)"/>
      <path d="M16 30.5h38" stroke="var(--ink)" stroke-width="2" stroke-linecap="round"/>
      <path d="M14 46h58M14 54h66M14 62h44" stroke="var(--line)" stroke-width="1.5" stroke-linecap="round"/>
      <g fill="var(--ink-2)">
        <circle cx="30" cy="90" r="1.6"/><circle cx="40" cy="90" r="2.2"/><circle cx="51" cy="90" r="2.8"/>
        <circle cx="63" cy="90" r="3.4"/><circle cx="76" cy="90" r="4"/>
        <circle cx="90" cy="90" r="4.6" fill="var(--mark)" stroke="var(--ink-2)" stroke-width="1"/>
      </g>
    </svg>`),
    /* A quiet week: seven day marks, today's one lit. */
    week: VS.raw(`<svg class="home-week-art" viewBox="0 0 140 64" aria-hidden="true" focusable="false">
      <path d="M8 52h124" stroke="var(--line-strong)" stroke-width="1.5" stroke-linecap="round"/>
      <g fill="none" stroke="var(--line-strong)" stroke-width="1.2" stroke-dasharray="3 3">
        <rect x="12" y="38" width="10" height="14" rx="2"/><rect x="29" y="30" width="10" height="22" rx="2"/>
        <rect x="46" y="42" width="10" height="10" rx="2"/><rect x="80" y="34" width="10" height="18" rx="2"/>
        <rect x="97" y="40" width="10" height="12" rx="2"/><rect x="114" y="44" width="10" height="8" rx="2"/>
      </g>
      <rect x="63" y="22" width="10" height="30" rx="2" fill="var(--mark)" stroke="var(--line-strong)" stroke-width="1"/>
      <circle cx="68" cy="12" r="3" fill="var(--brand-fill)"/>
    </svg>`),
    /* An empty list waiting for its first card. */
    recent: VS.raw(`<svg class="home-recent-art" viewBox="0 0 160 120" aria-hidden="true" focusable="false">
      <rect x="30" y="20" width="100" height="80" rx="4" fill="var(--paper-card)" stroke="var(--line-strong)" stroke-width="1.5"/>
      <rect x="20" y="10" width="100" height="80" rx="4" fill="var(--surface)" stroke="var(--line-strong)" stroke-width="1.5"/>
      <path d="M34 30h48M34 42h66M34 54h38M34 66h54" stroke="var(--line)" stroke-width="1.5" stroke-linecap="round"/>
      <rect x="32" y="38" width="30" height="8" rx="2" fill="var(--mark)"/>
      <path d="M34 42h26" stroke="var(--ink)" stroke-width="1.8" stroke-linecap="round"/>
      <g fill="none" stroke="var(--line-strong)" stroke-width="1.4">
        <circle cx="34" cy="86" r="2"/><circle cx="44" cy="86" r="2.6"/><circle cx="56" cy="86" r="3.2"/>
        <circle cx="70" cy="86" r="3.8"/><circle cx="86" cy="86" r="4.4"/>
      </g>
      <circle cx="132" cy="94" r="18" fill="var(--logo-blue)"/>
      <path d="M124 94h16M132 86v16" stroke="var(--logo-white)" stroke-width="2.4" stroke-linecap="round"/>
    </svg>`),
  };

  /* Each step knows whether it's done, open, or still waiting. */
  function plan() {
    const t = VS.store.totals();
    const news = VS.store.newWords();   // sorted once here; the hero reuses its head
    const newLeft = news.length;
    const remaining = VS.newLeftToday();      // today's allowance, not a per-session batch
    const learnDone = remaining === 0 || (newLeft === 0 && t.newToday > 0);
    const steps = [
      { key: "recall", icon: "review", name: "Recall", href: "#/recall",
        done: !t.due && t.started > 0, open: t.due > 0, count: t.due },
    ];
    if (newLeft > 0 || t.newToday > 0) steps.push({
      key: "learn", icon: "cards-new", name: "Learn", href: "#/new/cards",
      done: learnDone, open: newLeft > 0 && remaining > 0,
      count: learnDone ? 0 : Math.min(remaining, newLeft),
    });
    VS.todaySteps().forEach((mode) => steps.push({
      key: mode, icon: PRACTICE[mode].icon, name: PRACTICE[mode].name, cta: PRACTICE[mode].cta, href: "#/today/" + mode,
      done: t.learnedToday.length > 0 && VS.store.doneToday(mode), open: t.learnedToday.length > 0, count: 0,
    }));
    return { t, steps, next: steps.find((s) => s.open && !s.done),
             learned: t.learnedToday.length, newLeft,
             firstDue: t.due > 0 ? (VS.store.dueWords()[0] || null) : null };
  }

  /* One sentence for the next step — the thing to do now. */
  function headline(p) {
    const n = p.next;
    if (!n) {
      if (!p.t.started && !p.newLeft) return {
        markup: html`<span class="hl-phrase">Add the words</span> <span class="hl-phrase">you want</span> <span class="hl-phrase">to remember.</span>`,
        line: "Type a word below and save it for later.",
      };
      const next = VS.store.nextReview();
      if (next) return {
        markup: html`<span class="hl-phrase">You're done</span> <span class="hl-phrase">for today.</span>`,
        line: "Next recall: " + VS.plural(next.count, "word") + " " + VS.ui.whenText(next.date) + ".",
      };
      if (p.newLeft) return {
        markup: html`<span class="hl-phrase">You're done</span> <span class="hl-phrase">for today.</span>`,
        line: "That's your " + VS.plural(VS.newPerDay(), "new word") + " for today. More tomorrow.",
      };
      return { markup: html`<span class="hl-phrase">You're done</span> <span class="hl-phrase">for today.</span>`, line: "Add more words to keep learning." };
    }
    if (n.key === "recall") return {
      markup: html`<span class="hl-phrase">You have</span> <span class="hl-phrase"><mark class="mark">${VS.plural(n.count, "word")}</mark></span> <span class="hl-phrase">to recall.</span>`,
      line: "Answer from memory before you reveal.",
      estimate: "About " + VS.plural(minutes(n.count), "minute"),
    };
    if (n.key === "learn" && !p.t.started && VS.allWords().length === 1) return {
      markup: html`<mark class="mark">${VS.allWords()[0].word}</mark> <span class="hl-phrase">is ready</span> <span class="hl-phrase">to learn.</span>`,
      line: "Meaning, example and sound.",
      estimate: "About a minute",
      cta: "Learn it now",
    };
    if (n.key === "learn") return {
      markup: html`<span class="hl-phrase">You have</span> <span class="hl-phrase"><mark class="mark">${VS.plural(n.count, "new word")}</mark></span> <span class="hl-phrase">to learn.</span>`,
      line: "Meet each one once: meaning, example and sound.",
      estimate: "About " + VS.plural(minutes(n.count), "minute"),
    };
    return {
      markup: html`<span class="hl-phrase">Now practise</span> <span class="hl-phrase">today's words.</span>`,
      line: "Practise the " + VS.plural(p.learned, "word") + " you learned today, a few different ways.",
    };
  }

  const minutes = (n) => Math.max(1, Math.round((n * 20) / 60));

  /* The day's stages under the action: a map, not three more buttons.
     Only stages that exist today are shown — no invented "Learn" when
     there is nothing new, no "Practise" before a word has been met. */
  function homeSteps(p) {
    if (!VS.allWords().length) return "";
    const remaining = VS.newLeftToday();
    const practice = p.steps.filter((s) => s.key !== "recall" && s.key !== "learn");
    const practiceDone = practice.length > 0 && practice.every((s) => s.done);
    const stages = [{
      label: "Recall",
      done: !p.t.due && p.t.started > 0,
      now: p.next ? p.next.key === "recall" : false,
    }];
    if (p.newLeft > 0 || p.t.newToday > 0) stages.push({
      label: "Learn",
      done: !p.next || (p.next.key !== "learn" && (p.newLeft === 0 || remaining === 0)),
      now: p.next ? p.next.key === "learn" : false,
    });
    if (p.learned > 0 || (p.next && p.next.key !== "recall" && p.next.key !== "learn")) stages.push({
      label: "Practise",
      done: practiceDone && !p.next,
      now: p.next ? p.next.key !== "recall" && p.next.key !== "learn" : false,
    });
    return html`
      <ol class="home-steps" aria-label="Today's plan">
        ${stages.map((s, i) => html`<li class="${s.done ? "is-done" : s.now ? "is-now" : "is-next"}" ${s.now ? VS.raw('aria-current="step"') : ""}>
          <span class="home-step-mark" aria-hidden="true">${s.done ? icon("check", "icon-sm") : i + 1}</span>
          <span class="home-step-label">${s.label}</span>
        </li>`)}
      </ol>`;
  }

  /* Crossing moments worth one replay: the goal flipping to reached, and
     the streak moving. Compared against the previous render; the first
     render (prev null) never fires. */
  let prevGoalReached = null, prevStreak = null;
  let homeGoalJustDone = false;
  let stickyObs = null;

  function goal(t, celOn) {
    const target = VS.store.settings().dailyGoal || 0;
    if (!target) return { target: 0, done: 0, pct: 0, markup: "", band: "" };
    const done = (t.today.answered || 0) + (t.today.met || 0);
    const reached = done >= target;
    const justDone = ((prevGoalReached !== null && !prevGoalReached && reached) && celOn) || homeGoalJustDone;
    prevGoalReached = reached;
    const pct = Math.min(100, Math.round((done / target) * 100));
    const shown = Math.min(done, target);
    const stateCls = `${reached ? "is-done" : ""} ${justDone ? "is-just-done" : ""}`.trim();
    const seal = reached ? icon("check", "icon-sm") : icon("target", "icon-sm");
    const markup = html`
      <div class="home-goal ${stateCls}" style="--pct:${pct}">
        <span class="home-goal-label">${seal} Daily goal</span>
        <span class="home-goal-ring" role="progressbar" aria-label="Daily goal: ${shown} of ${target} answers and new words met today"
              aria-valuemin="0" aria-valuemax="${target}" aria-valuenow="${shown}">
          <span class="home-goal-num"><b>${shown} / ${target}</b><small>${reached ? "goal met" : "today"}</small></span>
        </span>
        <small class="home-goal-cap">answers + new words met today</small>
      </div>`;
    const band = html`
      <div class="home-goal-band ${stateCls}">
        <div class="home-goal-band-head">
          <span class="home-goal-band-label">${seal} Daily goal <small>answers + new words</small></span>
          <b>${shown} / ${target}</b>
        </div>
        <span class="home-goal-track" role="progressbar" aria-label="Daily goal: ${shown} of ${target}" aria-valuemin="0" aria-valuemax="${target}" aria-valuenow="${shown}"><i style="--fill:${pct / 100}"></i></span>
      </div>`;
    homeGoalJustDone = false;   // consumed by the render above
    return { target, done, pct, markup, band };
  }

  /* Suggested default hour for the daily-reminder chooser (below). */
  const reminderAt = () => {
    const h = new Date().getHours();
    return h < 7 ? 20 : h >= 23 ? 21 : h + 1;
  };

  /* ── The study reminder: you choose the time and the days first ── */
  const DAYS = [["SA", "Sat"], ["SU", "Sun"], ["MO", "Mon"], ["TU", "Tue"], ["WE", "Wed"], ["TH", "Thu"], ["FR", "Fri"]];
  const JS_DAY = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
  const pad = (x) => String(x).padStart(2, "0");
  const rem = { time: "", days: null };
  const timeText = (t) => { const [h, m] = t.split(":").map(Number); return (h % 12 || 12) + (m ? ":" + pad(m) : "") + (h < 12 ? " AM" : " PM"); };
  const daysText = (days) => days.length === 7 ? "every day"
    : DAYS.filter(([d]) => days.includes(d)).map(([, l]) => l).join(" · ");

  function reminderMarkup() {
    const presets = [["Every day", DAYS.map(([d]) => d)], ["Sun – Thu", ["SU", "MO", "TU", "WE", "TH"]], ["Mon – Fri", ["MO", "TU", "WE", "TH", "FR"]]];
    const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
    return html`
      <div class="sheet-head"><h2 id="reminderTitle">Study reminder</h2>
        <button class="icon-btn" type="button" data-action="close-reminder" aria-label="Close">${icon("x")}</button></div>
      <div class="sheet-body remind-body">
        <p class="hint">Your calendar reminds you — on the days and at the time you choose. Change it any time.</p>
        <label class="remind-time"><span>Time</span>
          <input type="time" id="remindTime" value="${rem.time}" step="300"></label>
        <fieldset class="remind-days">
          <legend>Days</legend>
          <div class="remind-presets">${presets.map(([l, d]) => html`<button type="button" class="chip" data-action="remind-preset" data-days="${d.join(",")}" aria-pressed="${same(rem.days, d)}">${l}</button>`)}</div>
          <div class="remind-week">${DAYS.map(([d, l]) => html`<button type="button" data-action="remind-day" data-day="${d}" aria-pressed="${rem.days.includes(d)}">${l}</button>`)}</div>
        </fieldset>
        <p class="remind-sum" aria-live="polite">${rem.days.length
          ? html`${icon("clock", "icon-sm")}<span><b>${timeText(rem.time)}</b>, ${daysText(rem.days)}</span>`
          : "Pick at least one day."}</p>
        <button class="btn btn-primary" type="button" data-action="remind-add" ${rem.days.length ? "" : VS.raw("disabled")}>${icon("plus", "icon-sm")} Add to my calendar</button>
        <span class="hint">A small file opens in your calendar app — one tap there adds it.</span>
      </div>`;
  }
  const drawReminder = () => {
    const dlg = document.getElementById("reminder");
    if (!dlg) return;
    dlg.innerHTML = String(reminderMarkup());
    VS.$("#remindTime", dlg).addEventListener("change", (e) => { if (e.target.value) { rem.time = e.target.value; drawSum(); } });
  };
  const drawSum = () => {
    const dlg = document.getElementById("reminder");
    const tmp = document.createElement("div");
    tmp.innerHTML = String(reminderMarkup());
    dlg.querySelector(".remind-sum").innerHTML = tmp.querySelector(".remind-sum").innerHTML;
  };

  VS.actions["daily-reminder"] = () => {
    const st = VS.store.settings();
    rem.time = st.reminderTime || pad(reminderAt()) + ":00";
    rem.days = Array.isArray(st.reminderDays) && st.reminderDays.length ? st.reminderDays.slice() : DAYS.map(([d]) => d);
    const settings = document.getElementById("settings");
    if (settings && settings.open) settings.close();
    let dlg = document.getElementById("reminder");
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.id = "reminder";
      dlg.className = "sheet";
      dlg.setAttribute("aria-labelledby", "reminderTitle");
      document.body.appendChild(dlg);
    }
    drawReminder();
    dlg.showModal();
  };
  VS.actions["close-reminder"] = () => document.getElementById("reminder").close();
  VS.actions["remind-day"] = (el) => {
    const d = el.dataset.day;
    rem.days = rem.days.includes(d) ? rem.days.filter((x) => x !== d) : rem.days.concat(d);
    keepTime(); drawReminder();
  };
  VS.actions["remind-preset"] = (el) => { rem.days = el.dataset.days.split(","); keepTime(); drawReminder(); };
  const keepTime = () => { const t = VS.$("#remindTime"); if (t && t.value) rem.time = t.value; };

  VS.actions["remind-add"] = () => {
    keepTime();
    if (!rem.days.length || !rem.time) return;
    const [h, m] = rem.time.split(":").map(Number);
    const d = new Date();
    for (let i = 0; i < 8; i++) {
      const c = new Date(); c.setDate(c.getDate() + i); c.setHours(h, m, 0, 0);
      if (c > new Date() && rem.days.some((x) => JS_DAY[x] === c.getDay())) { d.setTime(c.getTime()); break; }
    }
    const day = d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate());
    const now = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    const url = location.origin + location.pathname;
    const byday = DAYS.map(([x]) => x).filter((x) => rem.days.includes(x)).join(",");
    const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//VOLISH//Study reminder//EN", "BEGIN:VEVENT",
      "UID:vocabstudy-reminder-" + now + "@vocabstudy", "DTSTAMP:" + now,
      "DTSTART:" + day + "T" + pad(h) + pad(m) + "00", "DURATION:PT10M", "RRULE:FREQ=WEEKLY;WKST=SA;BYDAY=" + byday,
      "SUMMARY:VOLISH — recall your words",
      "DESCRIPTION:A few minutes today keeps them for good. Open VOLISH: " + url,
      "URL:" + url,
      "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Time for VOLISH", "TRIGGER:PT0M", "END:VALARM",
      "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
    a.download = "volish-reminder.ics";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    VS.store.setSetting("reminderTime", rem.time);
    VS.store.setSetting("reminderDays", rem.days.slice());
    VS.store.setReminder(timeText(rem.time) + ", " + daysText(rem.days));
    document.getElementById("reminder").close();
    VS.toast("Open the file to add the reminder to your calendar.");
    VS.app.render();
  };

  /* ── Capture: the same quiet box as before, now on Home ────────── */
  const CAPTURE_KEY = "quickCapture";
  const validateCapture = (d) => (d && typeof d.text === "string" && d.text.length <= 200 ? { text: d.text } : false);

  function walletWaiting() {
    return VS.store.wallet().filter((e) => !VS.findWord(e.word)).length;
  }

  function addBox() {
    const kept = walletWaiting();
    return html`
      <form class="quick-add is-compact" data-form="quick-add" data-capture="wallet" autocomplete="off">
        <div class="add-line">
          <span class="field field-xl">
            <input id="quickWord" dir="auto" placeholder="Add a word or phrase"
              aria-label="A word or phrase — English or Arabic — to save to your wallet for later"
              spellcheck="false" autocapitalize="off" enterkeyhint="done"/>
          </span>
          <button class="btn" type="submit" aria-label="Save this word in your wallet">${icon("plus", "icon-sm")}<span class="add-label">Save</span></button>
        </div>
        <p class="quick-wallet">
          ${kept
            ? html`<span class="quick-wallet-note">${VS.plural(kept, "word")} saved in your wallet ${kept === 1 ? "is" : "are"} waiting.</span><a href="#/wallet">Add them${icon("arrow-right", "icon-sm")}</a>`
            : html`<span class="quick-wallet-note">For later — English or Arabic.</span><a href="#/wallet">Open your wallet${icon("arrow-right", "icon-sm")}</a>`}
        </p>
      </form>`;
  }

  /* ── Shortcuts, recently added, and the quiet facts ────────────── */
  function shortcut(key, iconName, title, short, count, href) {
    return html`
      <a class="home-shortcut" href="${href}" data-shortcut="${key}">
        <span class="home-shortcut-ico" aria-hidden="true">${icon(iconName)}</span>
        <span class="home-shortcut-label"><span class="home-shortcut-long">${title}</span><span class="home-shortcut-short">${short}</span></span>
        <span class="home-shortcut-note">${count}</span>
        <span class="home-shortcut-go" aria-hidden="true">${icon("arrow-right", "icon-sm")}</span>
      </a>`;
  }

  function shortcuts(p) {
    const newCount = Math.min(VS.newLeftToday(), p.newLeft);
    const quickN = VS.store.quickWords(10).length;
    const trickyN = VS.store.trickyWords().length;
    return html`
      <nav class="home-shortcuts-wrap" aria-label="More ways to study today">
        <p class="home-shortcuts-cap">Other ways to study</p>
        <div class="home-shortcuts">
          ${shortcut("new", "cards-new", "Learn new words", "New words",
            newCount ? html`${newCount} ready` : "None today", "#/new/cards")}
          ${shortcut("quick", "bolt", "5-minute review", "Quick 5",
            quickN ? html`${VS.plural(quickN, "word")}` : "None yet", "#/quick")}
          ${shortcut("tricky", "swap", "Words you mix up", "Mix-ups",
            trickyN ? html`${trickyN} to fix` : "All clear", "#/tricky/quiz")}
        </div>
      </nav>`;
  }

  function recently() {
    const all = VS.allWords();
    if (!all.length) return html`
      <section class="home-card home-recent" aria-labelledby="recentTitle">
        <header class="home-card-head"><h2 id="recentTitle">Recently added</h2></header>
        <div class="home-recent-empty">
          <span class="home-recent-figure" aria-hidden="true">${ART.recent}</span>
          <p>No words yet. Add the first one above, or open your library to start with five.</p>
          <a class="btn" href="#/library">Open library</a>
        </div>
      </section>`;
    const recent = all.slice().sort((a, b) => (a.added < b.added ? -1 : a.added > b.added ? 1 : 0)).slice(-3).reverse();
    return html`
      <section class="home-card home-recent" aria-labelledby="recentTitle">
        <header class="home-card-head">
          <h2 id="recentTitle">Recently added</h2>
          <a class="home-card-link" href="#/library">Open library${icon("arrow-right", "icon-sm")}</a>
        </header>
        <div class="home-recent-list">
          ${recent.map((w) => {
            const s = VS.store.status(w.id);
            const state = s === "mastered" ? "Mastered" : s === "learning" ? "Learning" : "New";
            const sense = VS.ui.senseOf(w);
            return html`
              <div class="home-word" data-status="${s}" data-id="${w.id}">
                <button class="home-word-open" type="button" data-action="word-open" data-id="${w.id}">
                  <span class="home-word-head"><b lang="en" title="${w.word}">${VS.cap(w.word)}</b>${sense ? html`<span class="home-word-sense" title="${sense}">${sense.toLowerCase().replace(/\bi\b/g, "I")}</span>` : ""}</span>
                  ${w.example ? html`<span class="home-word-ex" dir="auto" title="${w.example}">${w.example}</span>` : ""}
                </button>
                <span class="home-word-status" data-s="${s}"><i aria-hidden="true"></i>${state}</span>
                ${VS.ui.speakButton(w.word, `Hear “${w.word}”`)}
              </div>`;
          })}
        </div>
      </section>`;
  }

  /* One progress card, one grammar: the week in answers and days, mastery
     in words. Both stay visible; the full detail lives on #/progress. */
  function progressCard() {
    const week = VS.week.summary();
    const s = VS.store.statsFor(VS.allWords());
    const pm = s.total ? Math.round((s.mastered / s.total) * 100) : 0;
    const pl = s.total ? Math.round((s.learning / s.total) * 100) : 0;
    const max = Math.max(20, ...week.days.map((d) => (d.row ? d.row.answered : 0)));
    const bars = html`
      <ol class="home-week-bars" aria-label="Answers each day this week">
        ${week.days.map((d) => {
          const n = d.row ? d.row.answered : 0;
          const dayDate = new Date(d.date + "T12:00:00");
          const code = dayDate.toLocaleDateString("en-GB", { weekday: "short" }).slice(0, 2);
          const dayLong = dayDate.toLocaleDateString("en-GB", { weekday: "long" });
          const h = n ? Math.max(8, Math.round((n / max) * 100)) : 0;
          return html`<li class="${d.today ? "is-today" : ""} ${d.future ? "is-future" : ""}">
            <span class="home-week-bar" title="${n} answers"><i class="${n ? "" : "is-zero"}" style="--h:${h}%"></i></span>
            <small><span aria-hidden="true">${code}</span><span class="sr-only">${dayLong}: ${VS.plural(n, "answer")}${d.today ? ", today" : ""}</span></small>
          </li>`;
        })}
      </ol>`;
    return html`
      <section class="home-card home-progress" aria-labelledby="progressTitle">
        <header class="home-card-head"><h2 id="progressTitle">Progress</h2><a class="home-card-link" href="#/progress">Open progress${icon("arrow-right", "icon-sm")}</a></header>
        <p class="home-progress-summary">
          ${week.answers
            ? html`<span class="home-progress-scope">This week:</span><span class="home-progress-figures"><b>${week.answers}</b> ${week.answers === 1 ? "answer" : "answers"} · <b>${week.studied}</b> ${week.studied === 1 ? "day" : "days"} studied</span>`
            : html`<span>No answers this week yet</span>`}
        </p>
        ${week.answers ? bars : html`
          <div class="home-week-empty">
            <span class="home-week-figure" aria-hidden="true">${ART.week}</span>
            <p>Study today and your week fills in.</p>
          </div>`}
        <div class="home-progress-mastery">
          <p class="home-progress-mastery-head"><span>${icon("trophy", "icon-sm")} Mastery</span><b>${s.mastered} of ${s.total}</b></p>
          <span class="home-mastery-track" role="progressbar" aria-label="Mastery: ${s.mastered} of ${s.total} words mastered"
                aria-valuemin="0" aria-valuemax="${Math.max(1, s.total)}" aria-valuenow="${s.mastered}">
            <i style="--pm:${pm}%;--pl:${pl}%"></i>
          </span>
          <p class="home-progress-counts">
            <span><i class="is-mastered" aria-hidden="true"></i>${s.mastered} mastered</span>
            <span><i class="is-learning" aria-hidden="true"></i>${s.learning} learning</span>
            <span><i class="is-new" aria-hidden="true"></i>${s.new} new</span>
          </p>
        </div>
      </section>`;
  }

  /* The active roadmap, quietly: core/paths.js owns the math and the
     store layer owns the pathProgress singleton's persistence, so
     Home only reads VS.store._state().pathProgress (the same guarded
     internal surface the Paths views use) and draws the count. No
     roadmap chosen, no card — Home never invents one. */
  function roadmapCard() {
    if (!VS.paths || !VS.store || typeof VS.store._state !== "function" ||
        typeof VS.paths.byId !== "function" || typeof VS.paths.summary !== "function") return "";
    let progress = null;
    try { progress = VS.store._state().pathProgress; } catch (e) { return ""; }
    if (!progress || !progress.roadmapId) return "";
    const rm = VS.paths.byId(progress.roadmapId);
    if (!rm) return "";
    const s = VS.paths.summary(progress, VS.paths.todayKey());
    const pct = s.totalDays > 0 ? Math.min(1, s.doneDays / s.totalDays) : 0;
    const now = Math.min(s.doneDays, s.totalDays);
    const vmax = s.totalDays > 0 ? s.totalDays : 1;
    const finish = s.finishKey && typeof VS.paths.formatKey === "function"
      ? VS.paths.formatKey(s.finishKey) : "";
    return html`
      <section class="home-card home-roadmap" aria-labelledby="roadmapTitle">
        <header class="home-card-head"><h2 id="roadmapTitle">Today's roadmap</h2><a class="home-card-link" href="#/today">Open${icon("arrow-right", "icon-sm")}</a></header>
        <p class="home-roadmap-title">${rm.badge} · ${rm.title}</p>
        <p class="home-roadmap-day">Day ${s.dayNumber} of ${s.totalDays}</p>
        <div class="home-roadmap-bar">
          <div class="progress" role="progressbar" aria-label="Roadmap progress: ${now} of ${vmax} days done" aria-valuemin="0" aria-valuemax="${vmax}" aria-valuenow="${now}"><i style="--value:${pct}"></i></div>
        </div>
        <p class="home-card-note">${VS.plural(s.streak, "day")} streak${finish ? " · finish around " + finish : ""}</p>
      </section>`;
  }

  function backupCard() {
    const started = VS.store.totals().started;
    if (started < 20) return "";
    const last = VS.store.lastBackup();
    const days = last ? Math.round((new Date(VS.todayKey()) - new Date(last)) / 864e5) : Infinity;
    if (days < 7) return "";
    const ignored = VS.store.backupNudgeIgnored();
    const sinceIgnored = ignored ? Math.round((new Date(VS.todayKey()) - new Date(ignored)) / 864e5) : Infinity;
    if (sinceIgnored < 7) return "";
    return html`
      <section class="home-card home-backup" aria-labelledby="backupTitle">
        <div class="home-backup-copy">
          <h2 id="backupTitle">Back up your words</h2>
          <p>${VS.plural(started, "word")} · ${last ? VS.plural(days, "day") + " ago" : "never backed up"}</p>
        </div>
        <a class="btn home-backup-btn" href="#/backup">Back up</a>
        <button class="icon-btn home-backup-x" type="button" data-action="backup-ignore" aria-label="Hide backup reminder for a week">${icon("x", "icon-sm")}</button>
      </section>`;
  }

  VS.actions["backup-ignore"] = () => {
    VS.store.ignoreBackupNudge();
    VS.toast("Hidden for a week. We'll remind you again next week.");
    VS.app.render();
  };

  function todayDateText() {
    return new Date().toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  }

  VS.views.home = {
    title: () => "Home",

    render() {
      const p = plan();
      const h = headline(p);
      const heroState = p.next ? "" : (p.t.started || p.newLeft ? "is-done" : "");
      const estimate = h.estimate || "";
      const celOn = !VS.celebrate || VS.celebrate.enabled() !== false;
      const ch = VS.celebrate?.claimHome?.() || null;
      homeGoalJustDone = !!(ch && ch.goalJustDone);
      const streak = p.t.streak || 0;
      const streakFresh = prevStreak !== null && streak > prevStreak;
      prevStreak = streak;
      const g = goal(p.t, celOn);
      const cta = h.cta || (p.next && (p.next.key === "recall" ? "Start recall"
        : p.next.key === "learn" ? "Learn new words"
        : p.next.cta || "Start " + p.next.name.toLowerCase()));
      let celebrateCopy = "";
      if (ch && ch.streakHit >= 7) {
        const hit = ch.streakHit;
        celebrateCopy = hit === 7 ? "7 days in a row — a habit now, not a day's enthusiasm."
          : hit === 30 ? "30 days in your bank. Your words feel it."
          : hit === 100 ? "100 days in a row — this is who you are as a learner now."
          : hit === 365 ? "A full year: 365 days in your bank."
          : hit === 60 ? `${hit} days in a row — your memory has a rhythm now.`
          : `${hit} days in a row.`;
      }
      const stickyHref = p.next ? p.next.href : "#/library";
      const stickyLabel = p.next ? cta : "Open library";
      return html`
        <div class="page home-page view-enter">
          <div class="home-grid">
            <div class="home-main">
              <section class="home-hero ${heroState}" aria-labelledby="home-title">
                <div class="home-hero-main">
                  <div class="home-hero-top">
                    <time class="home-hero-date" datetime="${VS.todayKey()}">${todayDateText()}</time>
                    ${streak ? html`<span class="home-hero-streak ${streakFresh ? "is-fresh" : ""}">${icon("flame", "icon-sm")} ${VS.plural(streak, "day")} streak</span>` : ""}
                  </div>
                  <h1 id="home-title" tabindex="-1">${h.markup}</h1>
                  <p class="home-hero-line">${h.line}</p>
                  ${celebrateCopy ? html`<p class="home-celebrate" role="status">${icon("flame", "icon-sm")} <span>${celebrateCopy}</span></p>` : ""}
                  <div class="home-hero-actions">
                    ${p.next
                      ? html`<a class="btn btn-primary home-hero-cta" href="${p.next.href}"><span>${cta}</span>${icon("arrow-right", "icon-sm")}</a>`
                      : html`<a class="btn btn-primary home-hero-cta" href="#/library"><span>Open library</span>${icon("arrow-right", "icon-sm")}</a>`}
                    ${estimate ? html`<span class="home-hero-estimate">${icon("clock", "icon-sm")}<span>${estimate}</span></span>` : ""}
                    <span class="home-hero-figure" aria-hidden="true">${ART.slip}</span>
                  </div>
                  ${homeSteps(p)}
                </div>
                <div class="home-hero-side">${g.markup}<span class="home-hero-art" aria-hidden="true">${ART.slip}</span></div>
                ${g.band}
              </section>
              ${shortcuts(p)}
              <div class="home-capture">${addBox()}</div>
            </div>
            <aside class="home-rail" aria-label="Your week and your progress">
              ${progressCard()}
              ${recently()}
              ${roadmapCard()}
              ${backupCard()}
            </aside>
          </div>
          ${p.next ? html`
            <div class="home-sticky-bar" hidden aria-hidden="true">
              <a class="btn btn-primary home-sticky-cta" href="${stickyHref}" tabindex="-1"><span>${stickyLabel}</span>${icon("arrow-right", "icon-sm")}</a>
            </div>` : ""}
        </div>`;
    },

    mount(root) {
      if (stickyObs) { stickyObs.disconnect(); stickyObs = null; }
      const heroCta = VS.$(".home-hero-cta", root);
      const stickyBar = VS.$(".home-sticky-bar", root);
      if (heroCta && stickyBar && "IntersectionObserver" in window) {
        stickyObs = new IntersectionObserver((entries) => {
          const entry = entries[0];
          const show = !entry.isIntersecting && entry.boundingClientRect.top < 72;
          stickyBar.hidden = !show;
          stickyBar.setAttribute("aria-hidden", show ? "false" : "true");
          const link = stickyBar.querySelector("a");
          if (link) link.tabIndex = show ? 0 : -1;
        }, { rootMargin: "-64px 0px 0px 0px", threshold: 0 });
        stickyObs.observe(heroCta);
      }
      const add = VS.$("#quickWord", root);
      if (add) {
        VS.ui.watchKeyboard(add, { lookup: "Save" });
        VS.ui.watchDuplicate(add, add.closest(".add-line"), { wallet: true });
        VS.ui.watchMark(add);
        add.addEventListener("input", () => VS.spelling.cancel());
        add.addEventListener("input", () => {
          if (!VS.draft) return;
          VS.draft.touch(CAPTURE_KEY);
          if (add.value) VS.draft.set(CAPTURE_KEY, { text: add.value.slice(0, 200) });
          else VS.draft.del(CAPTURE_KEY);
        });
        if (VS.draft) VS.draft.load(CAPTURE_KEY, validateCapture).then((data) => {
          if (data && !add.value && !VS.draft.wasTouched(CAPTURE_KEY)) {
            add.value = data.text;
            add.dispatchEvent(new Event("input", { bubbles: true }));
          }
        });
      }
      const addForm = VS.$("[data-form='quick-add']", root);
      if (addForm) addForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const text = add.value.trim();
        if (!text) { add.focus(); return; }
        const fromArabic = VS.isArabicTyping(text);
        if (!fromArabic && text.split(/\s+/).length >= 5) {
          VS.toast("That looks like a sentence — pick the words you mean on the Add page.");
          VS.capture = { text, context: "", source: "" };
          location.hash = "#/add?tab=text";
          return;
        }
        const kept = await VS.walletCapture({ word: text, input: add, anchor: add.closest(".add-line") });
        if (!kept.ok) return;
        if (VS.draft) await VS.draft.del(CAPTURE_KEY);
        VS.app.render();
        const again = VS.$("#quickWord");
        if (again) again.focus();
      });
    },

    keys(e) {
      if (e.key === "n" && VS.$("#quickWord")) { e.preventDefault(); VS.$("#quickWord").focus(); }
    },

    leave() {
      if (stickyObs) { stickyObs.disconnect(); stickyObs = null; }
    },
  };

  // A word just filled in by auto-fill: redraw the recent list.
  VS.autofill.onFill(() => { if (VS.app.current() === "home") VS.app.render(); });
})();
