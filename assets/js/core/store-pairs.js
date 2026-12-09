/* core/store-pairs.js — confusing pairs (VS.store.pair*).
   Split from core/store.js in the 2026-12-09 reorganization; behaviour is
   pinned by tools/test_store.js. The shared state and save queue stay in
   core/store.js, reached here through the documented internal surface
   (VS.store._state/_save/...) — screens never call those.
   ------------------------------------------------------------------ */
(function () {
  "use strict";

  /* ── Confusing pairs ─────────────────────────────────────────────
     Two words the learner keeps mixing up, kept with the AI's comparison.
     The pair is content, like a note or a wallet slip: it is not a study
     card, carries no schedule, and survives Reset progress. The id is
     stable because "Ask again" updates the same pair instead of making a
     second copy. The unordered key is what decides "same pair": entering
     effect / affect must not save a twin. */
  const MAX_PAIRS = 200;
  const pairText = (v, max) => String(v || "").replace(/\s+/g, " ").trim().slice(0, max);
  const pairDate = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : "");

  function newPairId(pairs) {
    let id;
    do { id = "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
    while ((pairs || []).some((p) => p.id === id));
    return id;
  }
  const pairKey = VS.pairKey;   // defined in core/db.js, next to the pairs store it keys

  function normalizePairs(st) {
    if (!Array.isArray(st.pairs)) st.pairs = [];
    const seenKeys = new Set();
    const seenIds = new Set();
    st.pairs = st.pairs.slice(-MAX_PAIRS).reduce((out, p) => {
      if (!p || typeof p !== "object") return out;
      const a = pairText(p.a, 60), b = pairText(p.b, 60);
      if (!a || !b || VS.wordKey(a) === VS.wordKey(b)) return out;
      const key = pairKey(a, b);
      if (seenKeys.has(key)) return out;
      const id = typeof p.id === "string" && /^p[A-Za-z0-9_-]{1,48}$/.test(p.id) && !seenIds.has(p.id)
        ? p.id : newPairId(out);
      const pair = {
        id, a, b,
        difference: pairText(p.difference, 500),
        aWhen: pairText(p.aWhen, 400),
        aExample: pairText(p.aExample, 300),
        bWhen: pairText(p.bWhen, 400),
        bExample: pairText(p.bExample, 300),
        trap: pairText(p.trap, 400),
        wrong: pairText(p.wrong, 300),
        right: pairText(p.right, 300),
        memory: pairText(p.memory, 240),
        answer: String(p.answer || "").slice(0, 16000),
        added: pairDate(p.added) || VS.todayKey(),
        ...(pairDate(p.updated) ? { updated: pairDate(p.updated) } : {}),
      };
      // A pair with no comparison is not content: it would open an empty
      // sheet. Backups or hand-edited files cannot plant one.
      if (!["difference", "aWhen", "aExample", "bWhen", "bExample", "trap", "wrong", "right", "memory", "answer"]
        .some((k) => pair[k])) return out;
      out.push(pair);
      seenKeys.add(key);
      seenIds.add(id);
      return out;
    }, []);
    return st;
  }

  /* Any saved state — from IndexedDB, from the one-time legacy
     migration, hand-edited or not — becomes a safe full state here:
     defaults underneath, the old-save cleanups the app once applied
     on load, then the wallet/pair normalizers. Pure: callers decide
     where the result is written. */

  Object.assign(VS.store, {
    pairs: () => VS.store._state().pairs || [],
    pairLimit: VS.store._MAX_PAIRS,

    pair(id) {
      return (VS.store._state().pairs || []).find((p) => p.id === id) || null;
    },

    pairFind(a, b) {
      const key = VS.store._pairKey(a, b);
      return (VS.store._state().pairs || []).find((p) => VS.store._pairKey(p.a, p.b) === key) || null;
    },

    /** Create or update one pair. Returns { ok, pair, updated }.
        Async: resolves only once the database holds the pair, so a
        full disk still rolls the change back (the old synchronous
        storage check, now an awaited flush). Callers await it. */
    async pairSave(fields) {
      const f = fields || {};
      const a = pairText(f.a, 60), b = pairText(f.b, 60);
      if (!a || !b || VS.wordKey(a) === VS.wordKey(b)) return { ok: false, error: "words" };
      const list = VS.store._state().pairs || (VS.store._state().pairs = []);
      const found = this.pairFind(a, b);
      const values = {
        difference: pairText(f.difference, 500),
        aWhen: pairText(f.aWhen, 400),
        aExample: pairText(f.aExample, 300),
        bWhen: pairText(f.bWhen, 400),
        bExample: pairText(f.bExample, 300),
        trap: pairText(f.trap, 400),
        wrong: pairText(f.wrong, 300),
        right: pairText(f.right, 300),
        memory: pairText(f.memory, 240),
        answer: String(f.answer || "").slice(0, 16000),
      };
      if (found) {
        const before = Object.assign({}, found);
        // Reversed words are the same pair: show them in the order just typed.
        // The comparison follows the words as just typed, so the labels
        // "first" and "second" never point at the wrong word.
        const reversed = VS.wordKey(a) === VS.wordKey(found.b) && VS.wordKey(b) === VS.wordKey(found.a);
        // A short "ask again" answer often covers one or two sections. The
        // sections it does not mention keep what was already saved instead of
        // disappearing; only a new answer with no labels at all replaces the
        // comparison, because then the raw answer is what the learner pasted.
        const keys = ["difference", "aWhen", "aExample", "bWhen", "bExample", "trap", "wrong", "right", "memory"];
        const parts = ["aWhen", "aExample", "bWhen", "bExample"];
        let kept = 0;
        if (keys.some((k) => values[k])) {
          keys.forEach((k) => {
            if (values[k]) return;
            const swap = reversed && parts.includes(k);
            const source = swap ? k.replace(/^a/, "@").replace(/^b/, "a").replace(/^@/, "b") : k;
            if (found[source]) {
              values[k] = found[source];
              kept += 1;
            }
          });
        }
        found.a = a;
        found.b = b;
        Object.assign(found, values);
        found.updated = VS.todayKey();
        VS.store._save();
        if (!(await VS.store._flush())) {
          Object.keys(found).forEach((k) => { delete found[k]; });
          Object.assign(found, before);
          VS.store._save();
          return { ok: false, error: "storage" };
        }
        return { ok: true, pair: found, updated: true, kept };
      }
      // A full list never drops an old pair to make room: say so instead.
      if (list.length >= VS.store._MAX_PAIRS) return { ok: false, error: "full" };
      const pair = Object.assign({ id: newPairId(list), a, b, added: VS.todayKey() }, values);
      list.push(pair);
      VS.store._save();
      if (!(await VS.store._flush())) {
        const at = list.findIndex((x) => x.id === pair.id);   // by id, not pop(): a concurrent add stays
        if (at >= 0) list.splice(at, 1);
        VS.store._save();
        return { ok: false, error: "storage" };
      }
      return { ok: true, pair, updated: false };
    },

    /** Take one pair out; returns it so a toast can put it back.
        Async, like pairSave: resolves to the pair once the removal
        is in the database, or null (change rolled back) when it is not. */
    async pairRemove(id) {
      const list = VS.store._state().pairs || [];
      const i = list.findIndex((p) => p.id === id);
      if (i < 0) return null;
      const [gone] = list.splice(i, 1);
      VS.store._save();
      if (!(await VS.store._flush())) {
        list.splice(i, 0, gone);
        VS.store._save();
        return null;
      }
      return gone;
    },

    /** Put a removed pair back, unless the same two words are already saved.
        Async: resolves true once the restore is in the database. */
    async pairRestore(pair) {
      if (!pair || !pair.a || !pair.b) return false;
      const list = VS.store._state().pairs || (VS.store._state().pairs = []);
      if (this.pairFind(pair.a, pair.b) || list.length >= VS.store._MAX_PAIRS) return false;
      list.push(Object.assign({}, pair));
      VS.store._normalizePairs(VS.store._state());
      VS.store._save();
      if (!(await VS.store._flush())) {
        const at = (VS.store._state().pairs || []).findIndex((x) => x.id === pair.id);   // take back only this restore
        if (at >= 0) VS.store._state().pairs.splice(at, 1);
        VS.store._save();
        return false;
      }
      return true;
    },

    notesAll: () => VS.store._state().notes,
    /* ── Articles ─────────────────────────────────────────────────
       The reading room keeps one small fact per article: the day it was
       finished. It is not a lesson and carries no schedule — it only lets
       the list say "Read" and pick something new to offer. */
  });
  VS.store._normalizePairs = normalizePairs;
  VS.store._pairKey = pairKey;
  VS.store._MAX_PAIRS = MAX_PAIRS;
})();
