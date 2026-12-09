/* views/progress.js — your week, then your charts: one Progress screen.
   ------------------------------------------------------------------
   The standalone stats page and week report retired into this one screen
   in the 2026-12-09 IA merge: #/progress is the tab, and the old #/stats
   and #/week addresses (bookmarks, the rail, the week-ready strip) land
   here too, ?start= intact. The week report comes first — it is the
   Saturday-to-Friday ritual object — then the long-term charts.
   Sections live in views/week.js (report) and views/stats.js (charts).
   ------------------------------------------------------------------ */
(function () {
  "use strict";
  const { html, icon } = VS;

  let wkStart = "";

  VS.views.progress = {
    title: () => "Progress",

    start(p) {
      const raw = new URLSearchParams(p.query || "").get("start");
      const d = raw ? new Date(raw + "T12:00:00") : null;
      const valid = d && /^\d{4}-\d{2}-\d{2}$/.test(raw) && !Number.isNaN(d.getTime()) && VS.dateKey(d) === raw;
      wkStart = VS.week.range(valid ? raw : undefined).start;
    },

    render() {
      if (!VS.store.history().length) {
        return html`<div class="page view-enter"><div class="empty">
          <h1>Your progress shows up here</h1>
          <p>Study a set or answer a quiz, and your days start filling in.</p>
          <a class="btn btn-primary" href="#/">Start studying</a></div></div>`;
      }
      return html`
        <div class="page view-enter">
          ${VS.ui.statsHead()}
          ${VS.ui.weekReport(wkStart)}
          ${VS.ui.statsSections()}
        </div>`;
    },

    mount() {
      VS.ui.weekSeenCheck(wkStart);
    },
  };
})();
