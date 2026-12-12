/* views/home.js — Home: what to do now, in one screen.
   ------------------------------------------------------------------
   The dashboard at #/. It answers "what should I do now?" in the order
   that builds memory, and keeps the rest one tap away:

     1. Recall            the words due today (spaced repetition)
     2. Learn new words   the next words you added (Settings → New words per day)
     3. Practise today's words — Quiz, Spell, Match (and Speak when it's on)

   Around the hero: three shortcuts, one quiet capture box (a word goes to
   the wallet), the words you added most recently, and — from 600px — the
   week, mastery and a backup nudge. The whole word list lives on its own
   page (views/library.js). English only: the two Arabic homes are the
   Library word card and the lookup page (D-019).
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
      line: "About " + VS.plural(minutes(n.count), "minute") + ". Answer from memory before you reveal.",
    };
    if (n.key === "learn" && !p.t.started && VS.allWords().length === 1) return {
      markup: html`<mark class="mark">${VS.allWords()[0].word}</mark> <span class="hl-phrase">is ready</span> <span class="hl-phrase">to learn.</span>`,
      line: "Learn it now — it takes about a minute.",
      cta: "Learn it now",
    };
    if (n.key === "learn") return {
      markup: html`<span class="hl-phrase">You have</span> <span class="hl-phrase"><mark class="mark">${VS.plural(n.count, "new word")}</mark></span> <span class="hl-phrase">to learn.</span>`,
      line: "Meet each one once: meaning, example and sound.",
    };
    return {
      markup: html`<span class="hl-phrase">Now practise</span> <span class="hl-phrase">today's words.</span>`,
      line: "Practise the " + VS.plural(p.learned, "word") + " you learned today, a few different ways.",
    };
  }

  const minutes = (n) => Math.max(1, Math.round((n * 20) / 60));

  /* Crossing moments worth one replay: the goal flipping to reached, and
     the streak moving. Compared against the previous render; the first
     render (prev null) never fires. */
  let prevGoalReached = null, prevStreak = null;
  let homeGoalJustDone = false;

  function goal(t, celOn) {
    const target = VS.store.settings().dailyGoal || 0;
    if (!target) return { target: 0, done: 0, pct: 0, markup: "", bar: "" };
    const done = (t.today.answered || 0) + (t.today.met || 0);
    const reached = done >= target;
    homeGoalJustDone = ((prevGoalReached !== null && !prevGoalReached && reached) && celOn) || homeGoalJustDone;
    prevGoalReached = reached;
    const pct = Math.min(100, Math.round((done / target) * 100));
    const markup = html`
      <div class="home-goal ${reached ? "is-done" : ""}" style="--pct:${pct}">
        <span class="home-goal-ring" role="progressbar" aria-label="Daily goal: ${Math.min(done, target)} of ${target} answers and new words met today"
              aria-valuemin="0" aria-valuemax="${target}" aria-valuenow="${Math.min(done, target)}">
          <span class="home-goal-num"><b>${Math.min(done, target)} / ${target}</b><small>today</small></span>
        </span>
        <small class="home-goal-cap">Answers + new words met today</small>
      </div>`;
    const bar = html`
      <div class="home-goal-bar ${reached ? "is-done" : ""}">
        <span class="home-goal-bar-label">Daily goal</span><span class="home-goal-bar-sub">answers + new words today</span>
        <b>${Math.min(done, target)} / ${target}</b>
        <span class="home-goal-track" role="progressbar" aria-label="Daily goal: ${Math.min(done, target)} of ${target}" aria-valuemin="0" aria-valuemax="${target}" aria-valuenow="${Math.min(done, target)}"><i style="--fill:${pct / 100}"></i></span>
      </div>`;
    homeGoalJustDone = false;   // consumed by the render above
    return { target, done, pct, markup, bar };
  }

  /* The hero's picture: one composed tile beside the goal ring — an open
     book over the six spaced days (1·3·7·14·30·60, the splash's motif,
     dots growing as the gaps widen), the icon changing with the step:
     book for recall/learn, the mode's own icon for today's practice, a
     trophy when the day is done. Decorative: the headline says the step. */
  function heroArt(p) {
    const name = !p.next ? (p.t.started || p.newLeft ? "trophy" : "book-open")
      : (p.next.key === "recall" || p.next.key === "learn") ? "book-open" : p.next.icon;
    return html`
      <div class="home-hero-art" aria-hidden="true">
        <span class="home-art-tile">${icon(name, "home-art-ico")}<span class="home-art-mark"></span><span class="home-art-ruler">${[0, 1, 2, 3, 4, 5].map((i) => html`<i style="--d:${i}"></i>`)}</span></span>
      </div>`;
  }

  /* A reason to come back tomorrow: the forecast, and one tap to put the
     reminder in the learner's own calendar. */
  const reminderAt = () => {
    const h = new Date().getHours();
    return h < 7 ? 20 : h >= 23 ? 21 : h + 1;
  };
  const reminderAdded = () => VS.store.reminder();

  function tomorrow(p) {
    if (!p.t.started || (p.next && (p.next.key === "recall" || p.next.key === "learn"))) return "";
    const n = (VS.store.forecast()[1] || {}).count || 0;
    const min = Math.max(1, Math.round((n * 20) / 60));
    const offer = !reminderAdded() && !VS.store.settings().reminderHidden;
    return html`
      <div class="home-tomorrow">
        <p>${n
          ? html`Tomorrow you will recall <b>${VS.plural(n, "word")}</b> — about ${VS.plural(min, "minute")}.`
          : html`Nothing due tomorrow — a good day to add new words.`}</p>
        ${offer ? html`
          <div class="home-remind-row">
            <button class="btn home-remind" type="button" data-action="daily-reminder" title="Choose the time and the days, then add it to your calendar">${icon("clock", "icon-sm")}
              Set a study reminder</button>
            <button class="icon-btn home-remind-x" type="button" data-action="reminder-hide" aria-label="Hide the reminder offer">${icon("x", "icon-sm")}</button>
          </div>` : ""}
      </div>`;
  }

  VS.actions["reminder-hide"] = () => {
    VS.store.setSetting("reminderHidden", true);
    VS.app.render();
    VS.toast("Hidden. It's in Settings → Daily reminder whenever you want it.");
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
          <button class="btn btn-primary" type="submit" aria-label="Save this word in your wallet">${icon("plus", "icon-sm")}<span class="add-label">Save</span></button>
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
      </a>`;
  }

  function shortcuts(p) {
    const newCount = Math.min(VS.newLeftToday(), p.newLeft);
    const quickN = VS.store.quickWords(10).length;
    const trickyN = VS.store.trickyWords().length;
    return html`
      <nav class="home-shortcuts" aria-label="More ways to study today">
        ${shortcut("new", "plus", "Learn new words", "New words",
          newCount ? html`${newCount} ready today` : "Nothing new today", "#/new/cards")}
        ${shortcut("quick", "bolt", "5-minute review", "5-min review",
          quickN ? html`${VS.plural(quickN, "key word")}` : "None yet", "#/quick")}
        ${shortcut("tricky", "swap", "Words you mix up", "Mix-ups",
          trickyN ? html`${VS.plural(trickyN, "word")} to fix` : "Nothing to fix", "#/tricky/quiz")}
      </nav>`;
  }

  function recently() {
    const all = VS.allWords();
    if (!all.length) return html`
      <section class="home-card home-recent" aria-labelledby="recentTitle">
        <header class="home-card-head"><h2 id="recentTitle">Recently added</h2></header>
        <div class="home-recent-empty">
          <span class="home-recent-ico" aria-hidden="true">${icon("book-open")}</span>
          <p>No words yet. Add the first one above, or open your library to start with five.</p>
          <a class="btn" href="#/library">Open library</a>
        </div>
      </section>`;
    const recent = all.slice().sort((a, b) => (a.added < b.added ? -1 : a.added > b.added ? 1 : 0)).slice(-4).reverse();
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

  function weekCard() {
    const week = VS.week.summary();
    const max = Math.max(20, ...week.days.map((d) => (d.row ? d.row.answered : 0)));
    return html`
      <section class="home-card home-week" aria-labelledby="weekTitle">
        <header class="home-card-head"><h2 id="weekTitle">This week</h2><a class="home-card-link" href="#/progress">Open</a></header>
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
        </ol>
        ${week.answers === 0
          ? html`<p class="home-card-note">Study today and your week fills in.</p>`
          : html`<p class="home-card-note home-week-note">${icon("chart", "icon-sm")}<span><b>${week.answers}</b> answers · <b>${week.studied}</b> ${week.studied === 1 ? "day" : "days"} studied</span></p>`}
      </section>`;
  }

  function masteryCard() {
    const s = VS.store.statsFor(VS.allWords());
    const hist = VS.store.history();
    const answered = hist.reduce((n, r) => n + r.answered, 0);
    const right = hist.reduce((n, r) => n + r.right, 0);
    const pct = s.total ? (n) => Math.round((n / s.total) * 100) : () => 0;
    return html`
      <section class="home-card home-mastery" aria-labelledby="masteryTitle">
        <header class="home-card-head"><h2 id="masteryTitle">Mastery</h2><p class="home-mastery-total"><b>${s.mastered}</b> / ${s.total}</p></header>
        <div class="home-mastery-bar" aria-hidden="true">
          <i class="is-mastered" style="--w:${pct(s.mastered)}%"></i>
          <i class="is-learning" style="--w:${pct(s.learning)}%"></i>
          <i class="is-new" style="--w:${pct(s.new)}%"></i>
        </div>
        <dl class="home-mastery-keys">
          <div><span class="home-stat-ico is-mastered" aria-hidden="true">${icon("graduation-cap", "icon-sm")}</span><dt>Mastered</dt><dd>${s.mastered}</dd></div>
          <div><span class="home-stat-ico is-learning" aria-hidden="true">${icon("book-open", "icon-sm")}</span><dt>Learning</dt><dd>${s.learning}</dd></div>
          <div><span class="home-stat-ico is-new" aria-hidden="true">${icon("star", "icon-sm")}</span><dt>New</dt><dd>${s.new}</dd></div>
        </dl>
        <div class="home-accuracy"><span class="home-accuracy-label">${icon("target", "icon-sm")} Accuracy</span><b>${answered ? VS.accuracyText(right, answered) : "—"}</b></div>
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
        <a class="btn home-backup-btn" href="#/data">Back up</a>
        <button class="icon-btn home-backup-x" type="button" data-action="backup-ignore" aria-label="Hide backup reminder for a week">${icon("x", "icon-sm")}</button>
      </section>`;
  }

  /* Thursday and Friday: the week's report is ready. */
  function weekReady() {
    const start = VS.week.reportDue();
    if (!start) return "";
    const last = start !== VS.week.range().start;
    return html`
      <div class="recall-strip week-ready">
        <a class="recall-strip-main week-ready-main" href="#/progress?start=${start}">
          <span class="week-ready-ico" aria-hidden="true">${icon("trophy")}</span>
          <span class="week-ready-copy"><b>${last ? "Last week's report" : "Your week is ready"}</b>
            <span class="hint">What you did, and one thing for next week.</span></span>
          <span class="week-ready-cta"><span class="week-ready-cta-label">Open your week</span>${icon("arrow-right", "icon-sm")}</span>
        </a>
      </div>`;
  }

  function readingRow() {
    const list = Array.isArray(window.VS_ARTICLES) ? window.VS_ARTICLES : [];
    if (!list.length) return "";
    const next = list.find((a) => !VS.store.articleIsRead(a.id)) || list[0];
    return html`
      <a class="reading-row" href="#/articles">
        <span class="reading-row-ico">${icon("read", "icon-sm")}</span>
        <span class="reading-row-copy"><b>Articles</b><span class="hint">Next: ${next.title}</span></span>
        ${icon("arrow-right", "icon-sm reading-row-go")}
      </a>`;
  }

  function communityCard() {
    if (VS.store.totals().words < 1) return "";
    return html`
      <aside class="community-row" aria-labelledby="community-title">
        <span class="community-ico">${icon("whatsapp", "icon-sm")}</span>
        <span class="community-copy">
          <b id="community-title">The VOLISH community</b>
          <span class="hint">Updates and app talk on WhatsApp.</span>
        </span>
        <a class="btn btn-tonal community-join" href="${VS.COMMUNITY_URL}" target="_blank" rel="noopener">Join<span class="sr-only"> the VOLISH community on WhatsApp (opens in a new tab)</span>${icon("external", "icon-sm")}</a>
      </aside>`;
  }

  VS.actions["backup-ignore"] = () => {
    VS.store.ignoreBackupNudge();
    VS.toast("Hidden for a week. We'll remind you again next week.");
    VS.app.render();
  };

  function todayEyebrow() {
    return new Date().toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }).toUpperCase();
  }

  VS.views.home = {
    title: () => "Home",

    render() {
      const p = plan();
      const h = headline(p);
      const celOn = !VS.celebrate || VS.celebrate.enabled() !== false;
      const ch = VS.celebrate?.claimHome?.() || null;
      homeGoalJustDone = !!(ch && ch.goalJustDone);
      const streak = p.t.streak || 0;
      prevStreak = streak;
      const g = goal(p.t, celOn);
      const quickN = VS.store.quickWords(10).length;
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
      const more = [weekReady(), tomorrow(p), readingRow(), communityCard()].filter(Boolean);
      return html`
        <div class="page home-page view-enter">
          <div class="home-grid">
            <div class="home-main">
              <section class="home-hero ${p.next ? "" : "is-done"}" aria-labelledby="home-title">
                <div class="home-hero-main">
                  <p class="home-eyebrow">Today <span aria-hidden="true">·</span> <time datetime="${VS.todayKey()}">${todayEyebrow()}</time></p>
                  ${streak ? html`<p class="home-hero-streak">${icon("flame", "icon-sm")} ${VS.plural(streak, "day")} streak</p>` : ""}
                  ${celebrateCopy ? html`<p class="home-celebrate" role="status">${icon("flame", "icon-sm")} <span>${celebrateCopy}</span></p>` : ""}
                  <h1 id="home-title" tabindex="-1">${h.markup}</h1>
                  <p class="home-hero-line">${h.line}</p>
                  <div class="home-hero-actions">
                    ${p.next
                      ? html`<a class="btn btn-primary home-hero-cta" href="${p.next.href}"><span>${cta}</span>${icon("arrow-right", "icon-sm")}</a>`
                      : html`<a class="btn btn-primary home-hero-cta" href="#/library"><span>Open library</span>${icon("arrow-right", "icon-sm")}</a>`}
                    ${quickN >= 2 ? html`<a class="btn home-hero-second" href="#/quick">Just 5 minutes</a>` : ""}
                  </div>
                  ${g.bar}
                </div>
                <div class="home-hero-side">${heroArt(p)}${g.markup}</div>
              </section>
              ${shortcuts(p)}
              <div class="home-capture">${addBox()}</div>
              ${recently()}
              ${more.length ? html`<div class="home-utils" role="group" aria-label="More for you">${more}</div>` : ""}
            </div>
            <aside class="home-rail" aria-label="Your week and your progress">
              ${weekCard()}
              ${masteryCard()}
              ${backupCard()}
            </aside>
          </div>
        </div>`;
    },

    mount(root) {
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
  };

  // A word just filled in by auto-fill: redraw the recent list.
  VS.autofill.onFill(() => { if (VS.app.current() === "home") VS.app.render(); });
})();
