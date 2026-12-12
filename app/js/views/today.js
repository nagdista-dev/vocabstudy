/* views/today.js — Today (#/today): one day of the active roadmap.
   ------------------------------------------------------------------
   Today is generated, never stored: generateDay(roadmap, phase,
   date, minutes) is deterministic, so the same roadmap on the same
   date always lays out the same four tasks. The vocabulary task
   launches the real Recall screen (#/recall, the words due today);
   the other tasks open their free resources. Completion is an
   explicit tap — finishing a resource elsewhere never marks a task,
   and a day is banked only when the learner taps "Finish today".
   Sundays carry no tasks: the week ends with a check-in instead.

   Persistence: the active roadmap is the store's pathProgress
   singleton, owned by the store layer (core/store.js + core/db.js).
   This view reads VS.store._state().pathProgress and writes the
   transformed progress back with VS.store._save() — the same
   internal surface core/celebrate.js uses, guarded the same way.
   All date and streak math stays in core/paths.js.
   ------------------------------------------------------------------ */
(function () {
  "use strict";
  const { html, icon } = VS;
  VS.views = VS.views || {};

  const SKILL_ICONS = {
    listening: "headphones",
    reading: "read",
    speaking: "mic",
    writing: "pen",
    vocabulary: "book-open",
    grammar: "text",
  };

  function readProgress() {
    try {
      const st = VS.store && typeof VS.store._state === "function" ? VS.store._state() : null;
      return st ? st.pathProgress || null : null;
    } catch (e) { return null; }
  }

  function saveProgress(next) {
    try {
      VS.store._state().pathProgress = next;
      VS.store._save();
      return true;
    } catch (e) { return false; }
  }

  const isSundayKey = (key) => VS.paths.isSunday(key);

  /* Monday of the week containing key, as an epoch day. */
  function mondayEpoch(key) {
    const epoch = VS.paths.epochDay(key);
    const dow = new Date(epoch * 86400000).getUTCDay();   // 0 Sun … 6 Sat
    return epoch - ((dow + 6) % 7);
  }

  function dueWords() {
    try {
      const t = VS.store && VS.store.totals ? VS.store.totals() : null;
      return t && Number.isFinite(Number(t.due)) ? Number(t.due) : 0;
    } catch (e) { return 0; }
  }

  function weekDoneCount(progress, monday) {
    let n = 0;
    for (let i = 0; i < 6; i++) {
      const key = VS.paths.keyFromEpoch(monday + i);
      if (key && VS.paths.dayComplete(progress.days && progress.days[key])) n++;
    }
    return n;
  }

  function weekStrip(progress, s, today) {
    const monday = mondayEpoch(today);
    const cells = [];
    for (let i = 0; i < 7; i++) {
      const epoch = monday + i;
      const key = VS.paths.keyFromEpoch(epoch);
      const entry = (progress.days && progress.days[key]) || {};
      const date = new Date(epoch * 86400000);
      const short = date.toLocaleDateString("en-GB", { weekday: "short" });
      const long = date.toLocaleDateString("en-GB", { weekday: "long" });
      const dayNum = VS.paths.parseKey(key) ? VS.paths.parseKey(key).d : "";
      const sunday = i === 6;
      let cls = "";
      let stateText = "upcoming";
      if (entry.rest === true) { cls = "is-rest"; stateText = "rest day"; }
      else if (VS.paths.dayComplete(entry)) { cls = "is-done"; stateText = "done"; }
      else if (key === today) { cls = "is-today"; stateText = sunday ? "today, weekly check-in" : "today"; }
      else if (epoch < VS.paths.epochDay(today)) { cls = "is-missed"; stateText = "not done"; }
      if (sunday && stateText === "upcoming") stateText = "weekly check-in";
      if (sunday && stateText === "done") stateText = "check-in done";
      cells.push(html`
        <li class="paths-week-cell ${cls}${sunday ? " is-sunday" : ""}">
          <span class="paths-week-dot" aria-hidden="true">${cls === "is-done" ? icon("check", "icon-sm") : dayNum}</span>
          <span class="paths-week-label" aria-hidden="true">${short}</span>
          <span class="sr-only">${long}: ${stateText}</span>
        </li>`);
    }
    return html`
      <section class="card paths-panel paths-week" aria-labelledby="todayWeekTitle">
        <h2 class="paths-section-title" id="todayWeekTitle">Week ${s.weekNumber} · your path</h2>
        <ol class="paths-week-list" aria-label="This week">${cells}</ol>
      </section>`;
  }

  function taskDesc(task, due) {
    if (task.kind === "vocabulary") {
      return due > 0
        ? "Review " + VS.plural(due, "due word") + " in VOLISH"
        : "No words due — open recall to look.";
    }
    if (task.resourceName && task.resourceNote) return task.resourceName + " — " + task.resourceNote;
    return task.resourceName || task.resourceNote || "";
  }

  function taskRow(task, doneIds, currentId, due) {
    const done = doneIds.includes(task.id);
    const isCurrent = !done && task.id === currentId;
    const stateCls = done ? "is-done" : isCurrent ? "is-current" : "";
    let start = "";
    if (!done) {
      const primary = isCurrent ? " btn-primary" : "";
      if (task.kind === "vocabulary") {
        start = html`<a class="btn${primary}" href="#/recall">Start review</a>`;
      } else if (task.url) {
        start = html`<a class="btn${primary}" href="${task.url}" target="_blank" rel="noopener">Start</a>`;
      } else {
        start = html`<button class="btn${primary}" type="button" data-action="today-resource" data-name="${task.resourceName}">Start</button>`;
      }
    }
    return html`
      <li class="paths-task ${stateCls}">
        <span class="paths-task-ico" aria-hidden="true">${icon(done ? "check" : SKILL_ICONS[task.skill] || "book-open")}</span>
        <div class="paths-task-body">
          <p class="paths-task-title"><b>${task.label}</b><span class="paths-muted"> · ${task.minutes} min</span></p>
          <p class="paths-muted paths-task-desc">${taskDesc(task, due)}</p>
        </div>
        ${done ? html`<span class="paths-task-done-label">${icon("check", "icon-sm")} Done</span>` : html`
          <div class="paths-task-actions">
            ${start}
            <button class="btn btn-quiet" type="button" data-action="today-done" data-task="${task.id}" data-value="${task.id}" aria-label="Mark ${String(task.skill).toLowerCase()} done">Mark done</button>
          </div>`}
      </li>`;
  }

  function focusAfterRender(selector) {
    try {
      const el = document.querySelector(selector);
      if (el) { el.focus({ preventScroll: true }); return true; }
    } catch (e) { /* focus is a courtesy here, never a blocker */ }
    return false;
  }

  VS.views.today = {
    title: () => "Today",

    render() {
      const progress = readProgress();
      const rm = progress && VS.paths ? VS.paths.byId(progress.roadmapId) : null;
      if (!progress || !rm) {
        return html`
          <div class="page view-enter">
            <header class="page-head"><div><h1>Today</h1></div></header>
            <div class="empty paths-today-empty">
              <h2>Choose a roadmap first</h2>
              <p>Pick a roadmap and VOLISH will lay out one day at a time — today's tasks, your streak, and a weekly check-in every Sunday.</p>
              <div class="empty-actions">
                <a class="btn btn-primary" href="#/paths">Browse roadmaps</a>
              </div>
            </div>
          </div>`;
      }

      const today = VS.paths.todayKey();
      const s = VS.paths.summary(progress, today);
      const phase = rm.phases[Math.min(Math.max(s.phaseIndex, 0), rm.phases.length - 1)] || {};
      const entry = (progress.days && progress.days[today]) || {};
      const monday = mondayEpoch(today);
      const doneWeek = weekDoneCount(progress, monday);
      const sunday = isSundayKey(today);
      const todayDone = VS.paths.dayComplete(entry);

      const stats = html`
        <div class="paths-stats">
          <div class="card paths-panel paths-stat">
            <p class="paths-stat-value">${icon("flame", "icon-sm")} ${VS.plural(s.streak, "day")} streak</p>
            <p class="paths-muted paths-stat-sub">${todayDone || entry.finished ? "Done today" : "Keep it going today"}</p>
          </div>
          <div class="card paths-panel paths-stat">
            <p class="paths-stat-value">Day ${s.dayNumber} of ${s.totalDays}</p>
            <p class="paths-muted paths-stat-sub">${rm.badge} · ${phase.name}</p>
          </div>
          <div class="card paths-panel paths-stat">
            <p class="paths-stat-value">Week ${s.weekNumber}</p>
            <p class="paths-muted paths-stat-sub">${doneWeek} of 6 days done</p>
          </div>
        </div>`;

      let main = "";
      if (sunday) {
        main = entry.checkin === true ? html`
          <section class="card paths-panel paths-checkin" aria-labelledby="todayCheckinTitle">
            <span class="paths-task-ico" aria-hidden="true">${icon("check")}</span>
            <h2 class="paths-section-title" id="todayCheckinTitle" tabindex="-1">Weekly check-in</h2>
            <p>You finished ${doneWeek} of 6 study days this week.</p>
            <p class="paths-checkin-done" role="status">${icon("check", "icon-sm")} Check-in done. See you tomorrow.</p>
            <a class="link-btn" href="#/progress">See your week</a>
          </section>` : html`
          <section class="card paths-panel paths-checkin" aria-labelledby="todayCheckinTitle">
            <span class="paths-task-ico" aria-hidden="true">${icon("target")}</span>
            <h2 class="paths-section-title" id="todayCheckinTitle" tabindex="-1">Weekly check-in</h2>
            <p>You finished ${doneWeek} of 6 study days this week.</p>
            <p class="paths-muted">${s.streak ? VS.plural(s.streak, "day") + " streak — finish the check-in to close the week." : "Finish the check-in to close the week."}</p>
            <button class="btn btn-primary paths-checkin-btn" type="button" data-action="today-checkin">Finish check-in</button>
          </section>`;
      } else if (entry.rest === true) {
        main = html`
          <section class="card paths-panel paths-rest-panel" aria-labelledby="todayRestTitle">
            <span class="paths-task-ico" aria-hidden="true">${icon("bookmark")}</span>
            <h2 class="paths-section-title" id="todayRestTitle" tabindex="-1">Rest day</h2>
            <p class="paths-muted">No tasks today. Your streak stays alive — see you tomorrow.</p>
            <a class="link-btn" href="#/progress">See your week</a>
          </section>`;
      } else {
        const gen = VS.paths.generateDay(rm, s.phaseIndex, today, progress.dailyMinutes);
        const tasks = gen.tasks || [];
        const doneIds = Array.isArray(entry.tasksDone) ? entry.tasksDone : [];
        const doneCount = tasks.filter((t) => doneIds.includes(t.id)).length;
        const doneMinutes = tasks.reduce((sum, t) => sum + (doneIds.includes(t.id) ? Number(t.minutes) || 0 : 0), 0);
        const currentTask = tasks.find((t) => !doneIds.includes(t.id));
        const allDone = tasks.length > 0 && doneCount === tasks.length;
        const remaining = tasks.length - doneCount;
        const due = dueWords();

        let finishArea = "";
        if (entry.finished === true) {
          finishArea = html`
            <div class="paths-done-panel" role="status">
              <span class="paths-task-ico" aria-hidden="true">${icon("check")}</span>
              <p class="paths-finish-title"><b>Today complete</b></p>
              <p class="paths-muted">Day ${s.dayNumber} done — ${VS.plural(s.streak, "day")} streak.</p>
              <a class="link-btn" href="#/progress">See your week</a>
            </div>`;
        } else {
          finishArea = html`
            <div class="paths-finish-area">
              <button class="btn${allDone ? " btn-primary" : ""} paths-finish-btn" type="button" data-action="today-finish" aria-describedby="todayFinishHint"${allDone ? "" : VS.raw(" disabled")}>${allDone ? "Finish today" : "Finish " + remaining + " more " + (remaining === 1 ? "task" : "tasks") + " to keep your streak"}</button>
              <p class="paths-muted paths-finish-hint" id="todayFinishHint">${allDone ? "All four tasks done. Finish the day to bank it." : "Finish all 4 tasks to complete today."}</p>
            </div>`;
        }

        const restLeft = VS.paths.weekRestLeft(progress, today);
        const canRest = restLeft > 0 && doneIds.length === 0;
        const restHint = doneIds.length > 0
          ? "Finish or mark done today's tasks first — a rest day replaces today."
          : restLeft <= 0 ? "No rest days left this week." : "";
        const restArea = entry.finished === true ? "" : html`
          <div class="paths-rest-area">
            <button class="btn btn-tonal paths-rest-btn" type="button" data-action="today-rest" aria-describedby="todayRestHint"${canRest ? "" : VS.raw(" disabled")}>${restLeft > 0 ? "Take a rest day · " + VS.plural(restLeft, "rest day") + " left this week" : "No rest days left this week"}</button>
            ${restHint ? html`<p class="paths-muted paths-rest-hint" id="todayRestHint">${restHint}</p>` : ""}
          </div>`;

        main = html`
          <section class="card paths-panel paths-tasks" aria-labelledby="todayTasksTitle">
            <div class="paths-tasks-head">
              <h2 class="paths-section-title" id="todayTasksTitle" tabindex="-1">Today · Day ${s.dayNumber}</h2>
              <p class="paths-tasks-minutes"><b>${doneMinutes}</b> of ${progress.dailyMinutes} min</p>
            </div>
            <div class="progress paths-progress" role="progressbar" aria-valuemin="0" aria-valuemax="4" aria-valuenow="${doneCount}" aria-label="Tasks done today"><i style="--value:${doneCount / 4}"></i></div>
            <p class="paths-muted paths-tasks-count">${doneCount} of 4 tasks done</p>
            <span class="sr-only" role="status" aria-live="polite">Tasks done today: ${doneCount} of 4.</span>
            <ul class="paths-task-list">
              ${tasks.map((t) => taskRow(t, doneIds, currentTask ? currentTask.id : "", due))}
            </ul>
            ${finishArea}
          </section>
          ${restArea}`;
      }

      return html`
        <div class="page view-enter">
          <header class="page-head">
            <div>
              <h1>Today</h1>
              <p class="hint">${rm.badge} · ${rm.title}</p>
            </div>
          </header>
          ${stats}
          <div class="paths-today-grid">
            ${weekStrip(progress, s, today)}
            <div class="paths-today-main">${main}</div>
          </div>
        </div>`;
    },

    actions: {
      "today-done"(el) {
        const progress = readProgress();
        if (!progress) return;
        const today = VS.paths.todayKey();
        if (saveProgress(VS.paths.markTaskDone(progress, today, el.dataset.task))) {
          VS.app.render();
          focusAfterRender('.paths-task.is-current [data-action="today-done"]') ||
            focusAfterRender("#todayTasksTitle");
        }
      },

      "today-resource"(el) {
        const name = el.dataset.name || "this resource";
        VS.toast("This resource link is being added. Search \"" + name + "\" to open it free today.");
      },

      "today-finish"() {
        const progress = readProgress();
        if (!progress) return;
        const today = VS.paths.todayKey();
        const s = VS.paths.summary(progress, today);
        const gen = VS.paths.generateDay(
          VS.paths.byId(progress.roadmapId), s.phaseIndex, today, progress.dailyMinutes);
        const entry = (progress.days && progress.days[today]) || {};
        if (entry.finished === true) return;   // already banked: never celebrate twice
        const doneIds = Array.isArray(entry.tasksDone) ? entry.tasksDone : [];
        const tasks = gen.tasks || [];
        if (!tasks.length || !tasks.every((t) => doneIds.includes(t.id))) return;
        const next = JSON.parse(JSON.stringify(progress));
        if (!next.days || typeof next.days !== "object") next.days = {};
        const cur = next.days[today] && typeof next.days[today] === "object" ? next.days[today] : { tasksDone: [], minutes: 0 };
        cur.finished = true;
        next.days[today] = cur;
        if (!saveProgress(next)) return;
        try {
          const hit = VS.celebrate && typeof VS.celebrate.detect === "function"
            ? VS.celebrate.detect(s.streak - 1, s.streak) : 0;
          if (VS.ui && typeof VS.ui.celebrate === "function") VS.ui.celebrate(hit ? 2 : 1);
        } catch (e) { /* a celebration must never block banking the day */ }
        VS.app.render();
        focusAfterRender("#todayTasksTitle");
      },

      async "today-rest"() {
        const progress = readProgress();
        if (!progress) return;
        const today = VS.paths.todayKey();
        const yes = await VS.confirm({
          title: "Take a rest day today?",
          body: "Today counts for your streak and no tasks are set. You have 1 rest day a week.",
          confirmLabel: "Take rest day",
          cancelLabel: "Not today",
        });
        if (!yes) return;
        if (saveProgress(VS.paths.markRest(progress, today))) {
          VS.app.render();
          VS.toast("Rest day taken. Your streak stays alive.");
          focusAfterRender("#todayRestTitle");
        }
      },

      "today-checkin"() {
        const progress = readProgress();
        if (!progress) return;
        const today = VS.paths.todayKey();
        if (saveProgress(VS.paths.markCheckin(progress, today))) {
          VS.app.render();
          focusAfterRender("#todayCheckinTitle");
        }
      },
    },
  };
})();
