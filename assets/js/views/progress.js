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

  /* Browse state (decision 9): the scroll place for this exact week. The
     anchor is the first chart/week heading [id] in view (wk-title, the
     *-t chart titles, fc-title — the ids the sections already carry, no
     new markup); dy is minus its viewport top at save, because
     scrollRestore adds dy to its document top. No heading in view (the
     tile row, say) falls back to pixels alone. */
  let browseScrollHandler = null, browseRestoreBusy = false, browsePendingRestore = false;
  const browseSig = () => {
    try { return VS.sessions && VS.sessions.sigBrowse ? VS.sessions.sigBrowse("progress", { start: wkStart }) : null; }
    catch (e) { return null; }
  };
  const browseRecord = (sig) => {
    try { return sig && VS.sessions && VS.sessions.getBrowse ? VS.sessions.getBrowse(sig) : null; }
    catch (e) { return null; }
  };
  function captureBrowse() {
    if (!VS.sessions || !VS.sessions.scrollSave || browseRestoreBusy) return;
    const sig = browseSig();
    if (!sig) return;
    let anchor = null;
    if (window.scrollY > 0) {
      for (const el of VS.$$("#view [id]")) {
        if (!el.id) continue;
        const r = el.getBoundingClientRect();
        if (r && r.bottom > 90 && r.top < window.innerHeight) {
          anchor = { sel: "id", key: el.id, dy: -Math.round(r.top) };
          break;
        }
      }
    }
    VS.sessions.scrollSave(sig, { y: window.scrollY, anchor, dy: anchor ? anchor.dy : 0 });
  }
  const browseCapture = VS.sessions && VS.sessions.trailingCapture ? VS.sessions.trailingCapture(captureBrowse, 200) : null;
  if (browseCapture && VS.sessions.registerScrollCapture) VS.sessions.registerScrollCapture(browseCapture.flush);
  function browseThrottled() { if (browseCapture) browseCapture.call(); else captureBrowse(); }
  function browseFinder(anchor) {
    if (!anchor || anchor.sel !== "id" || !anchor.key) return null;
    return document.getElementById(String(anchor.key));
  }

  VS.views.progress = {
    title: () => "Progress",

    start(p) {
      const raw = new URLSearchParams(p.query || "").get("start");
      const d = raw ? new Date(raw + "T12:00:00") : null;
      const valid = d && /^\d{4}-\d{2}-\d{2}$/.test(raw) && !Number.isNaN(d.getTime()) && VS.dateKey(d) === raw;
      wkStart = VS.week.range(valid ? raw : undefined).start;
      browsePendingRestore = !!browseRecord(browseSig());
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
      if (browseScrollHandler) { window.removeEventListener("scroll", browseScrollHandler); browseScrollHandler = null; }
      if (browseCapture) browseCapture.reset();
      browseScrollHandler = browseThrottled;
      window.addEventListener("scroll", browseScrollHandler, { passive: true });
      VS.ui.weekSeenCheck(wkStart);
      if (browsePendingRestore) {
        browsePendingRestore = false;
        if (VS.sessions && VS.sessions.scrollRestore) {
          browseRestoreBusy = true;
          const done = () => { browseRestoreBusy = false; };
          try { Promise.resolve(VS.sessions.scrollRestore(browseSig(), browseFinder)).then(done, done); }
          catch (e) { done(); }
        }
      }
    },

    leave() {
      captureBrowse();
      if (browseCapture) browseCapture.cancel();
      if (browseScrollHandler) { window.removeEventListener("scroll", browseScrollHandler); browseScrollHandler = null; }
    },
  };
})();
