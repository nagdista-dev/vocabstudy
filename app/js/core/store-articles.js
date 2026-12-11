/* core/store-articles.js — read/saved articles and small meta flags.
   Split from core/store.js in the 2026-12-09 reorganization; behaviour is
   pinned by tools/tests/test_store.js. The shared state and save queue stay in
   core/store.js, reached here through the documented internal surface
   (VS.store._state/_save/...) — screens never call those.
   ------------------------------------------------------------------ */
(function () {
  "use strict";

  Object.assign(VS.store, {
    articleIsRead: (id) => !!(VS.store._state().readArticles || {})[id],
    articleMarkRead(id) {
      if (!id) return false;
      const seen = VS.store._state().readArticles || (VS.store._state().readArticles = {});
      if (seen[id]) return false;
      seen[id] = VS.todayKey();
      VS.store._save();
      return true;
    },
    /* A bookmark is not a lesson: one id, one day kept, nothing scheduled.
       It travels with the rest of the state in a backup, so saved articles
       survive a restore and a device transfer like every other choice. */
    articlesSaved: () => VS.store._state().savedArticles || {},
    articleIsSaved: (id) => !!(VS.store._state().savedArticles || {})[id],
    /** Toggle a bookmark. Returns its new state, or false for a bad id. */
    articleToggleSave(id) {
      if (!id) return false;
      const kept = VS.store._state().savedArticles || (VS.store._state().savedArticles = {});
      if (kept[id]) { delete kept[id]; VS.store._save(); return false; }
      kept[id] = VS.todayKey();
      VS.store._save();
      return true;
    },
    lastBackup: () => VS.store._state().lastBackup,
    markBackup() { VS.store._state().lastBackup = VS.todayKey(); VS.store._save(); },
    backupNudgeIgnored: () => VS.store._state().backupNudgeIgnored,
    communityHiddenAt: () => VS.store._state().communityHiddenAt || "",
    hideCommunity() { VS.store._state().communityHiddenAt = VS.todayKey(); VS.store._save(); },
    storageBarHiddenAt: () => VS.store._state().storageBarHiddenAt || "",
    hideStorageBar() { VS.store._state().storageBarHiddenAt = VS.todayKey(); VS.store._save(); },
    reminder: () => VS.store._state().reminder || "",
    setReminder(at) { VS.store._state().reminder = at; VS.store._save(); },
    weekSeen: () => VS.store._state().weekSeen || "",
    setWeekSeen(start) { if (VS.store._state().weekSeen !== start) { VS.store._state().weekSeen = start; VS.store._save(); } },
    milestoneSeen: () => VS.store._state().milestone || 0,
    setMilestoneSeen(n) { VS.store._state().milestone = n; VS.store._save(); },
    ignoreBackupNudge() { VS.store._state().backupNudgeIgnored = VS.todayKey(); VS.store._save(); },
  });
})();
