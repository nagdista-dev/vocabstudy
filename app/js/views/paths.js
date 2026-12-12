/* views/paths.js — Paths (#/paths) and one roadmap (#/paths/<id>).
   ------------------------------------------------------------------
   Browse is read-only on purpose: it only helps the learner choose.
   Starting, switching and resuming all happen on the detail page,
   where the plan (daily minutes, weeks, phases) is already on screen
   when the learner commits. The featured card follows the level in
   Settings (VS.myLevel) because that is the learner's own answer to
   "where do I start?"; there is no level picker here — changing level
   belongs to Settings, and a picker here would silently fight it.

   Persistence: progress is the store's pathProgress singleton. The
   store layer owns persistence (core/store.js + core/db.js), so this
   file reads VS.store._state().pathProgress and writes it back with
   VS.store._save() — the same internal surface core/celebrate.js
   uses, guarded the same way. core/paths.js owns all the math and
   stays pure; these views only draw and route.
   ------------------------------------------------------------------ */
(function () {
  "use strict";
  const { html, icon } = VS;
  VS.views = VS.views || {};

  const FILTERS = [
    ["all", "All"],
    ["a1-a2", "A1 → A2"],
    ["a2-b1", "A2 → B1"],
    ["b1-b2", "B1 → B2"],
    ["b2-c1", "B2 → C1"],
    ["c1-c2", "C1 → C2"],
    ["exams", "Exams"],
    ["work", "Work"],
  ];

  let filter = "all";
  let currentId = "";
  let minutes = 45;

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

  function clonePlain(obj) {
    try { return JSON.parse(JSON.stringify(obj)); } catch (e) { return null; }
  }

  /* Archived roadmaps form a chain under the active progress
     (active.previous.previous …): switching archives the old active
     whole, so older roadmaps sit deeper in the chain. Walk it for a
     node — checking only .previous misses everything below the top. */
  function findInChain(active, id) {
    let node = active && active.previous;
    while (node) {
      if (node.roadmapId === id) return node;
      node = node.previous;
    }
    return null;
  }

  function validMinutes(v) {
    const n = Number(v);
    return VS.paths.DAILY_MINUTES.includes(n) ? n : 45;
  }

  const lvlClass = (rm) => {
    if (!rm || rm.kind !== "level") return "";
    const first = String(rm.fromLevel || "").charAt(0).toUpperCase();
    return first === "A" ? "lvl-a" : first === "B" ? "lvl-b" : first === "C" ? "lvl-c" : "";
  };

  const matchesFilter = (rm, f) => {
    if (!rm) return false;
    if (f === "all") return true;
    if (f === "exams") return rm.kind === "exam";
    if (f === "work") return rm.kind === "work";
    return rm.id === f;
  };

  const weeksAt = (rm, mins) => VS.paths.durationWeeks(rm.estimatedHours, mins);

  const roadmapName = (rm) => (rm.kind === "level" ? rm.badge + " roadmap" : rm.title);

  /* ── Browse (#/paths) ─────────────────────────────────────────── */

  function featuredCard(rm, level) {
    return html`
      <section class="paths-featured" aria-labelledby="pathsFeaturedTitle">
        <p class="paths-featured-top"><span class="badge paths-featured-badge">Recommended · your level is ${level}</span></p>
        <h2 class="paths-featured-title" id="pathsFeaturedTitle"><span class="badge ${lvlClass(rm)}">${rm.badge}</span><span>${rm.title} roadmap</span></h2>
        <p class="paths-featured-line">About ${weeksAt(rm, 45)} weeks · 45 min a day · all six skills</p>
        <a class="btn paths-featured-btn" href="#/paths/${rm.id}">View roadmap</a>
      </section>`;
  }

  function roadmapCard(rm) {
    return html`
      <article class="paths-card card">
        <p class="paths-card-badge"><span class="badge ${lvlClass(rm)}">${rm.badge}</span></p>
        <h3 class="paths-card-title">${rm.title}</h3>
        <p class="paths-card-promise">${rm.promise}</p>
        <p class="paths-muted paths-card-line">About ${weeksAt(rm, 45)} weeks · 45 min a day</p>
        <footer class="paths-card-foot">
          <span class="paths-free">Free</span>
          <a class="paths-card-link" href="#/paths/${rm.id}" aria-label="View roadmap: ${rm.title}, ${rm.badge}"><span>View roadmap</span>${icon("chevron-right", "icon-sm")}</a>
        </footer>
      </article>`;
  }

  VS.views.paths = {
    title: () => "Paths",

    start() {
      filter = "all";
    },

    render() {
      const level = typeof VS.myLevel === "function" ? VS.myLevel() : "";
      const featured = level && VS.paths && typeof VS.paths.forLevel === "function"
        ? VS.paths.forLevel(level) : null;
      const showFeatured = !!(featured && matchesFilter(featured, filter));
      const list = VS.paths.ROADMAPS.filter((rm) => matchesFilter(rm, filter) &&
        !(showFeatured && rm.id === featured.id));
      /* The empty state belongs only to a filter with literally nothing
         to show: when the featured card is the whole result (filter ==
         the featured roadmap), it stands alone with its one button. */
      return html`
        <div class="page view-enter">
          <header class="page-head">
            <div>
              <h1>Paths</h1>
              <p class="hint">Pick a roadmap and follow it one day at a time. Every resource is free.</p>
            </div>
          </header>
          <div class="chip-row paths-filters" role="group" aria-label="Filter roadmaps">
            ${FILTERS.map(([value, label]) => html`
              <button class="chip" type="button" data-action="paths-filter" data-filter="${value}" aria-pressed="${filter === value}">${label}</button>`)}
          </div>
          ${showFeatured ? featuredCard(featured, level) : ""}
          ${list.length ? html`
            <div class="paths-grid">${list.map(roadmapCard)}</div>` : showFeatured ? "" : html`
            <div class="empty system-state paths-empty">
              <h2>No roadmaps here</h2>
              <p>Nothing matches this filter yet.</p>
              <div class="empty-actions">
                <button class="btn btn-primary" type="button" data-action="paths-filter" data-filter="all">Show all roadmaps</button>
              </div>
            </div>`}
        </div>`;
    },

    actions: {
      "paths-filter"(el) {
        filter = el.dataset.filter || "all";
        VS.app.render();
      },
    },
  };

  /* ── Detail (#/paths/<id>) ────────────────────────────────────── */

  function planCard(rm, progress) {
    const today = VS.paths.todayKey();
    const activeThis = !!(progress && progress.roadmapId === rm.id);
    // An active roadmap projects from its real start, so the plan numbers
    // and the summary line below can never show two different finishes;
    // a roadmap not yet started projects from today.
    const anchor = activeThis && progress.startedAt ? progress.startedAt : today;
    const finishKey = VS.paths.projectedFinishKey(anchor, rm.estimatedHours, minutes);
    const finishLong = VS.paths.formatKey(finishKey);
    const weeks = weeksAt(rm, minutes);
    const sessions = VS.paths.studyDays(rm.estimatedHours, minutes);
    const previousThis = !!(progress && !activeThis && findInChain(progress, rm.id));

    let action = "";
    let mutedLine = "";
    if (activeThis) {
      const s = VS.paths.summary(progress, today);
      const finishText = s.finishKey ? VS.paths.formatKey(s.finishKey) : "";
      mutedLine = "Day " + s.dayNumber + " of " + s.totalDays +
        (s.streak ? " · " + VS.plural(s.streak, "day") + " streak" : "") +
        (finishText ? " · finish around " + finishText : "") + ".";
      action = html`<a class="btn btn-primary paths-plan-btn" href="#/today">Go to today's roadmap</a>`;
    } else if (previousThis) {
      action = html`<button class="btn btn-primary paths-plan-btn" type="button" data-action="path-start">Resume this roadmap</button>`;
    } else {
      action = html`<button class="btn btn-primary paths-plan-btn" type="button" data-action="path-start">Start this roadmap</button>`;
    }

    const liveText = finishLong
      ? weeks + " weeks at " + minutes + " minutes a day, finishing around " + finishLong + "."
      : weeks + " weeks at " + minutes + " minutes a day.";

    return html`
      <aside class="card paths-plan" aria-labelledby="pathPlanTitle">
        <h2 class="paths-plan-title" id="pathPlanTitle">Your plan</h2>
        <p class="paths-plan-label" id="pathMinutesLabel">Daily time</p>
        <div class="chip-row paths-minutes" role="group" aria-labelledby="pathMinutesLabel">
          ${VS.paths.DAILY_MINUTES.map((m) => html`
            <button class="chip" type="button" data-action="path-minutes" data-value="${m}" aria-pressed="${minutes === m}">${m} min</button>`)}
        </div>
        <p class="paths-plan-weeks"><b>${weeks}</b><span>weeks</span></p>
        <p class="paths-plan-finish">${sessions} sessions${finishLong ? " · finish around " + finishLong : ""}</p>
        <p class="paths-muted paths-plan-note">Hours are estimates. Your pace may differ.</p>
        ${action}
        ${mutedLine ? html`<p class="paths-muted paths-plan-muted">${mutedLine}</p>` : ""}
        <p class="paths-muted paths-plan-muted">Pause or switch anytime. Your progress stays on this device.</p>
        <span class="sr-only" role="status" aria-live="polite">${liveText}</span>
      </aside>`;
  }

  function phasesCard(rm, progress) {
    /* Non-overlapping week ranges over the plan's total weeks: quarter
       boundaries rounded once, each range starting the week after the
       previous one ends (the old pct math shared the boundary week). */
    const weeks = weeksAt(rm, minutes);
    const b1 = Math.max(1, Math.round(weeks * 0.25));
    const b2 = Math.max(b1 + 1, Math.round(weeks * 0.5));
    const b3 = Math.max(b2 + 1, Math.round(weeks * 0.75));
    const ranges = [[1, b1], [b1 + 1, b2], [b2 + 1, b3], [b3 + 1, weeks]];
    const activeThis = !!(progress && progress.roadmapId === rm.id);
    const currentPhase = activeThis ? VS.paths.phaseIndexFor(rm, progress) : -1;
    return html`
      <section class="card paths-section" aria-labelledby="pathPhasesTitle">
        <h2 class="paths-section-title" id="pathPhasesTitle">Four phases</h2>
        <ol class="paths-phases">
          ${rm.phases.map((phase, i) => {
            const range = ranges[i] || [i + 1, i + 1];
            const a = range[0];
            const b = Math.max(a, range[1]);
            const done = activeThis && i < currentPhase;
            const current = activeThis && i === currentPhase;
            const stateCls = done ? "is-done" : current ? "is-current" : "";
            return html`
              <li class="paths-phase">
                <span class="paths-phase-node ${stateCls}" aria-hidden="true">${done ? icon("check", "icon-sm") : i + 1}</span>
                <div class="paths-phase-copy">
                  <p class="paths-phase-name">${phase.name}</p>
                  <p class="paths-muted paths-phase-meta">Weeks ${a}–${b}</p>
                  <p class="paths-muted paths-phase-focus">${phase.focus}</p>
                  ${current ? html`<span class="sr-only">Current phase</span>` : done ? html`<span class="sr-only">Done</span>` : ""}
                </div>
              </li>`;
          })}
        </ol>
      </section>`;
  }

  function detailBody(rm, progress) {
    const steps = [
      ["clock", "Daily session", "About " + minutes + " min, split into 4 short tasks across skills."],
      ["check", "Weekly check-in", "A short check-in every Sunday, then a new week."],
      ["target", "Phase checkpoint", "A real task that proves you are ready to move on."],
    ];
    return html`
      <section class="card paths-section" aria-labelledby="pathOutcomesTitle">
        <h2 class="paths-section-title" id="pathOutcomesTitle">By the end you can</h2>
        <ul class="paths-outcomes">
          ${rm.outcomes.map((o) => html`<li>${o}</li>`)}
        </ul>
      </section>
      <div class="paths-steps">
        ${steps.map(([ico, title, text]) => html`
          <section class="card paths-step" aria-label="${title}">
            <span class="paths-step-ico" aria-hidden="true">${icon(ico)}</span>
            <h3 class="paths-step-title">${title}</h3>
            <p class="paths-muted paths-step-text">${text}</p>
          </section>`)}
      </div>
      ${phasesCard(rm, progress)}
      <section class="card paths-section" aria-labelledby="pathSkillsTitle">
        <h2 class="paths-section-title" id="pathSkillsTitle">Where your time goes</h2>
        <ul class="paths-skills">
          ${VS.paths.SKILLS.map((s) => {
            const pct = Number(rm.skillSplit && rm.skillSplit[s.id]) || 0;
            return html`
              <li class="paths-skill">
                <span class="paths-skill-label">${s.label}</span>
                <span class="paths-skill-track" aria-hidden="true"><i style="width:${pct}%"></i></span>
                <span class="paths-skill-pct">${pct}%</span>
              </li>`;
          })}
        </ul>
        <p class="paths-muted paths-section-note">Estimated split of your study time.</p>
      </section>
      <section class="card paths-section" aria-labelledby="pathResourcesTitle">
        <h2 class="paths-section-title" id="pathResourcesTitle">Free resources</h2>
        ${VS.paths.SKILLS.map((s) => {
          const list = (rm.resources && rm.resources[s.id]) || [];
          if (!list.length) return "";
          return html`
            <div class="paths-resource-group">
              <h3 class="paths-resource-title">${s.label}</h3>
              <ul class="paths-resource-list">
                ${list.map((r) => html`
                  <li class="paths-resource-item">
                    ${r.url
                      ? html`<a class="paths-resource-link" href="${r.url}" target="_blank" rel="noopener">${r.name}</a>`
                      : html`<span class="paths-resource-name">${r.name}</span>`}
                    <span class="paths-muted paths-resource-note">${r.note}</span>
                  </li>`)}
              </ul>
            </div>`;
        })}
      </section>`;
  }

  VS.views.path = {
    title(params) {
      const rm = VS.paths && params ? VS.paths.byId(params.id) : null;
      return rm ? rm.badge + " roadmap" : "Roadmap not found";
    },

    start(params) {
      currentId = (params && params.id) || "";
      const progress = readProgress();
      if (progress && progress.roadmapId === currentId) {
        minutes = Number(progress.dailyMinutes) || 45;
      } else {
        const archived = progress ? findInChain(progress, currentId) : null;
        minutes = archived ? Number(archived.dailyMinutes) || 45 : 45;
      }
    },

    render(params) {
      const rm = VS.paths.byId((params && params.id) || currentId);
      if (!rm) {
        return html`
          <div class="page view-enter">
            <div class="empty system-state">
              <h1>Roadmap not found</h1>
              <p>That roadmap is not in VOLISH. Your words are safe on this device.</p>
              <div class="empty-actions">
                <a class="btn btn-primary" href="#/paths">Browse roadmaps</a>
              </div>
            </div>
          </div>`;
      }
      const progress = readProgress();
      const heading = rm.kind === "level" ? rm.title + " roadmap" : rm.title;
      return html`
        <div class="page view-enter">
          <a class="link-btn paths-back" href="#/paths">${icon("arrow-left", "icon-sm")}<span>Paths</span></a>
          <header class="page-head paths-detail-head">
            <div>
              <p class="paths-badge-row"><span class="badge ${lvlClass(rm)}">${rm.badge}</span></p>
              <h1>${heading}</h1>
              <p class="paths-detail-promise">${rm.promise}</p>
            </div>
          </header>
          <div class="paths-detail">
            ${planCard(rm, progress)}
            <div class="paths-detail-main">${detailBody(rm, progress)}</div>
          </div>
        </div>`;
    },

    actions: {
      "path-minutes"(el) {
        minutes = validMinutes(el.dataset.value);
        const progress = readProgress();
        if (progress && progress.roadmapId === currentId) {
          /* This roadmap is active, so the chips are not just a preview:
             persist, and the plan numbers, the summary line and Today's
             generation all read the same daily minutes. */
          const updated = VS.paths.withDailyMinutes(progress, minutes);
          if (updated) saveProgress(updated);
        } else if (progress && findInChain(progress, currentId)) {
          /* Archived roadmap: update that node's minutes inside a clone
             of the chain, so resuming it later keeps the choice. */
          const copy = clonePlain(progress);
          let node = copy && copy.previous;
          while (node) {
            if (node.roadmapId === currentId) { node.dailyMinutes = minutes; break; }
            node = node.previous;
          }
          if (copy) saveProgress(copy);
        }
        VS.app.render();
      },

      async "path-start"() {
        const today = VS.paths.todayKey();
        const current = readProgress();
        if (!current) {
          if (saveProgress(VS.paths.newProgress(currentId, minutes, today))) location.hash = "#/today";
          return;
        }
        if (current.roadmapId === currentId) { location.hash = "#/today"; return; }
        const currentRm = VS.paths.byId(current.roadmapId);
        const currentName = currentRm ? roadmapName(currentRm) : "your current roadmap";
        const found = findInChain(current, currentId);
        if (found) {
          const yes = await VS.confirm({
            title: "Resume this roadmap?",
            body: "Your progress on " + currentName + " is kept. You can switch back any time.",
            confirmLabel: "Resume this roadmap",
            cancelLabel: "Keep current roadmap",
          });
          if (!yes) return;
          /* Splice the found node out of the chain and make it active.
             The old active takes its place, linked past it through the
             nodes that sat between active and found, ending at whatever
             sat below the found node — so no archived roadmap is lost
             and none appears twice. (Linking oldActive straight to
             found.previous would orphan those in-between nodes.) */
          const resumed = clonePlain(found);
          const oldActive = clonePlain(current);
          if (resumed && oldActive) {
            let segHead = null, segTail = null, cursor = current.previous;
            while (cursor && cursor !== found) {
              const seg = clonePlain(cursor);
              if (!seg) break;
              if (!segHead) segHead = seg; else segTail.previous = seg;
              segTail = seg;
              cursor = cursor.previous;
            }
            const deeper = found.previous ? clonePlain(found.previous) : null;
            if (segTail) segTail.previous = deeper;
            oldActive.previous = segHead || deeper;
            resumed.previous = oldActive;   // archived progress rides on this plain field
            if (saveProgress(resumed)) location.hash = "#/today";
          }
          return;
        }
        const yes = await VS.confirm({
          title: "Switch roadmap?",
          body: "Your progress on " + currentName + " is kept. You can resume it later from its page.",
          confirmLabel: "Switch roadmap",
          cancelLabel: "Keep current roadmap",
        });
        if (!yes) return;
        const next = VS.paths.newProgress(currentId, minutes, today);
        next.previous = clonePlain(current) || current;   // archived on switch, chain intact; resumed from its page
        if (saveProgress(next)) location.hash = "#/today";
      },
    },
  };
})();
