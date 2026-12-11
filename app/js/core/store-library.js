/* core/store-library.js — the user-word library plus merge/import/export.
   Split from core/store.js in the 2026-12-09 reorganization; behaviour is
   pinned by tools/tests/test_store.js. The shared state and save queue stay in
   core/store.js, reached here through the documented internal surface
   (VS.store._state/_save/...) — screens never call those.
   ------------------------------------------------------------------ */
(function () {
  "use strict";

  Object.assign(VS.store, {
    /**
     * Merge a backup into this device: for every word keep the stronger memory
     * (higher box; on a tie the later due date), add up nothing twice, keep both
     * devices' notes and added words, and the longer history row per day.
     */
    mergeJSON(text) {
      let data;
      try { data = JSON.parse(text); } catch (e) { return false; }
      if (!data || (data.app !== "volish" && data.app !== "vocabstudy") || typeof data.words !== "object") return false;
      VS.sessions?.purgeSessionsOnly?.();   // merging may remap ids: saved rounds no longer name real words
      if (VS.db && VS.db.kvDelPrefix) VS.db.kvDelPrefix("importAiDraft");   // its rows were read against the pre-merge library
      // A word with the same meaning may have another id here (an old backup,
      // or its first meaning was deleted). A word whose meaning is new gets the
      // id it will have in this library — possibly a variant — and its progress
      // follows it there instead of landing on another meaning of the word.
      const remap = {};
      const link = (oldId, id) => { if (!(oldId in remap)) remap[oldId] = id; };
      const incoming = [];
      (data.library || []).forEach((w) => {
        if (!w || !w.word) return;
        const oldId = VS.idOf(w);
        const same = VS.findSameWord(w.word, w.sense, w.arabic);
        if (same) { link(oldId, same.id); return; }
        const base = VS.wordKey(w.word, w.sense);
        const ar = VS.arKey(w.arabic);
        const sameIncoming = incoming.find((x) => VS.wordKey(x.word, x.sense) === base && VS.arKey(x.arabic) === ar);
        if (sameIncoming) { link(oldId, sameIncoming.id); return; }
        const twins = VS.words.filter((x) => VS.wordKey(x.word, x.sense) === base).concat(incoming);
        let variant = String(w.variant || "").trim();
        if (twins.length) {
          if (!ar) return;                       // no Arabic: two meanings can't be told apart
          if (!variant) variant = twins.some((x) => !x.variant) ? ar : "";
          let n = 2;
          const want = variant;
          while (variant && twins.some((x) => x.variant === variant)) variant = want + "-" + n++;
        }
        const id = VS.wordId(w.word, w.sense, variant);
        if (VS.byId[id] || incoming.some((x) => x.id === id)) { link(oldId, id); return; }
        incoming.push(Object.assign({}, w, { variant, id }));
        link(oldId, id);
      });
      Object.entries(data.words).forEach(([id, p]) => {
        const target = remap[id] || id;
        const theirs = VS.store._unpack(p);
        const ours = VS.store._state().words[target] ? VS.store._unpack(VS.store._state().words[target]) : null;
        if (!ours || theirs[0] > ours[0] || (theirs[0] === ours[0] && theirs[1] > ours[1])) {
          VS.store._state().words[target] = [theirs[0], theirs[1], Math.max(theirs[2], ours ? ours[2] : 0), Math.max(theirs[3], ours ? ours[3] : 0)];
        }
      });
      Object.entries(data.notes || {}).forEach(([id, n]) => {
        const target = remap[id] || id;
        if (!VS.store._state().notes[target]) VS.store._state().notes[target] = n;
        else if (VS.store._state().notes[target] !== n && !VS.store._state().notes[target].includes(n)) VS.store._state().notes[target] += " · " + n;
      });
      incoming.forEach((w) => {
        if (VS.byId[w.id]) return;
        VS.store._state().library.push(w);
        VS.words.push(w);
        VS.byId[w.id] = w;
      });
      Object.entries(data.history || {}).forEach(([day, row]) => {
        const mineRow = VS.store._state().history[day];
        if (!mineRow || (row[0] || 0) > (mineRow[0] || 0)) VS.store._state().history[day] = row;
      });
      Object.entries(data.done || {}).forEach(([k, d]) => { if (!VS.store._state().done[k] || d > VS.store._state().done[k]) VS.store._state().done[k] = d; });
      Object.entries(data.best || {}).forEach(([k, ms]) => { if (!VS.store._state().best[k] || ms < VS.store._state().best[k]) VS.store._state().best[k] = ms; });
      Object.entries(data.readArticles || {}).forEach(([id, day]) => {
        if (!VS.store._state().readArticles[id] || day < VS.store._state().readArticles[id]) VS.store._state().readArticles[id] = day;
      });
      if (data.streak && data.streak.last > VS.store._state().streak.last) VS.store._state().streak = data.streak;
      // Pairs join by their two words, not by id: the same comparison saved
      // on two devices is one pair, and the local copy is never overwritten.
      const pairIds = new Set((VS.store._state().pairs || []).map((p) => p.id));
      const pairKeys = new Set((VS.store._state().pairs || []).map((p) => VS.store._pairKey(p.a, p.b)));
      (Array.isArray(data.pairs) ? data.pairs : []).forEach((p) => {
        // The cap stops *new* pairs from joining; it never evicts a local one.
        if (VS.store._state().pairs.length >= VS.store._MAX_PAIRS) return;
        if (!p || !p.a || !p.b || pairIds.has(p.id) || pairKeys.has(VS.store._pairKey(p.a, p.b))) return;
        VS.store._state().pairs.push(Object.assign({}, p));
        pairIds.add(p.id);
        pairKeys.add(VS.store._pairKey(p.a, p.b));
      });
      VS.store._normalizePairs(VS.store._state());
      // Folders first: the same id wins; a new id with the same name joins
      // the local folder; anything else is added. Entries are remapped.
      const folderMap = {};
      const folderById = new Map((VS.store._state().walletFolders || []).map((f) => [f.id, f]));
      const folderByName = new Map((VS.store._state().walletFolders || []).map((f) => [VS.store._folderKey(f.name), f]));
      (Array.isArray(data.walletFolders) ? data.walletFolders : []).forEach((f) => {
        if (!f || !f.id) return;
        const id = VS.store._safeFolderId(f.id);
        const name = VS.store._cleanFolderName(f.name);
        if (!id || !name || VS.store._folderKey(name) === "all") return;
        const local = folderById.get(id) || folderByName.get(VS.store._folderKey(name));
        if (local) { folderMap[id] = local.id; return; }
        if (VS.store._state().walletFolders.length >= VS.store._MAX_FOLDERS) { folderMap[id] = "general"; return; }
        const folder = {
          id,
          name: VS.store._uniqueFolderName(name, new Set(VS.store._state().walletFolders.map((x) => VS.store._folderKey(x.name)))),
        };
        VS.store._state().walletFolders.push(folder);
        folderById.set(folder.id, folder);
        folderByName.set(VS.store._folderKey(folder.name), folder);
        folderMap[id] = folder.id;
      });
      // Both devices' wallets, one entry per word; never a word that is now in
      // the library. An unknown folder falls back by kind.
      const wallet = VS.store._state().wallet || (VS.store._state().wallet = []);
      const kept = new Set(wallet.map((e) => e.id));
      const localFolderIds = new Set(VS.store._state().walletFolders.map((f) => f.id));
      (Array.isArray(data.wallet) ? data.wallet : []).forEach((e) => {
        if (!e || !e.word || !e.id || kept.has(e.id) || VS.findWord(e.word)) return;
        const fallback = e.kind === "shared" ? "shared" : "general";
        const mapped = folderMap[e.folder];
        const folder = mapped && localFolderIds.has(mapped) ? mapped
          : localFolderIds.has(e.folder) ? e.folder : fallback;
        wallet.push(e.folder === folder ? e : Object.assign({}, e, { folder }));
        kept.add(e.id);
      });
      VS.store._normalizeWallet(VS.store._state());
      // Votube joins like folders do: the same list id wins, else a list
      // with the same case-insensitive name joins the local one, else it
      // is added (capped); channels join by id with remapped lists and
      // only empty title/handle fields filled; watched marks union.
      // The video cache is deliberately not merged — it refetches.
      if (typeof VS.store._normalizeVotube === "function" && typeof VS.store.votube === "function" && data.votube) {
        const incomingVotube = { votube: data.votube };
        VS.store._normalizeVotube(incomingVotube);
        const inc = incomingVotube.votube;
        const local = VS.store.votube();
        const listMap = {};
        const localListById = new Map(local.lists.map((l) => [l.id, l]));
        const localListByName = new Map(local.lists.map((l) => [String(l.name || "").toLocaleLowerCase(), l]));
        inc.lists.forEach((l) => {
          const target = localListById.get(l.id) ||
            localListByName.get(String(l.name || "").toLocaleLowerCase());
          if (target) { listMap[l.id] = target.id; return; }
          if (local.lists.length >= 50) { listMap[l.id] = null; return; }
          const list = { id: l.id, name: l.name };
          local.lists.push(list);
          localListById.set(list.id, list);
          localListByName.set(list.name.toLocaleLowerCase(), list);
          listMap[l.id] = list.id;
        });
        inc.channels.forEach((c) => {
          const lists = [];
          (c.lists || []).forEach((lid) => {
            const mapped = listMap[lid];
            if (mapped && !lists.includes(mapped)) lists.push(mapped);
          });
          const existing = local.channels.find((x) => x.id === c.id);
          if (existing) {
            lists.forEach((lid) => { if (!existing.lists.includes(lid)) existing.lists.push(lid); });
            if (!existing.title && c.title) existing.title = c.title;
            if (!existing.handle && c.handle) existing.handle = c.handle;
            if (!existing.avatar && c.avatar) existing.avatar = c.avatar;
            return;
          }
          if (local.channels.length >= 100) return;
          local.channels.push({ id: c.id, title: c.title, handle: c.handle, avatar: c.avatar || "", lists, added: c.added || "" });
        });
        Object.entries(inc.watched).forEach(([vid, day]) => {
          if (!(vid in local.watched)) local.watched[vid] = day;
        });
      }
      VS.store._save();
      VS.celebrate?.reseed?.();
      return true;
    },

    /* Backup marker: current exports use "volish"; the former brand marker is still accepted on merge/import. */
    /** Everything, as a JSON string — for Backup & export — except the
        Votube video cache: cached feeds and fetch stamps refetch on
        demand, so a backup (and the QR codes built from one) stays
        small without losing channels, lists or watched marks. */
    exportJSON() {
      const st = VS.store._state();
      const out = Object.assign({}, st);
      if (st.votube && typeof st.votube === "object") {
        out.votube = Object.assign({}, st.votube, { videos: {}, fetchedAt: {} });
      }
      return JSON.stringify(Object.assign({ app: "volish", version: 1, exported: VS.todayKey() }, out));
    },

    /** Replace progress with a backup. Returns false if the file isn't one. */
    importJSON(text) {
      let data;
      try { data = JSON.parse(text); } catch (e) { return false; }
      if (!data || (data.app !== "volish" && data.app !== "vocabstudy") || typeof data.words !== "object") return false;
      VS.store._setState(Object.assign(JSON.parse(JSON.stringify(VS.store._DEFAULTS)), data, {
        settings: Object.assign({}, VS.store._DEFAULTS.settings, data.settings),
      }));
      delete VS.store._state().app; delete VS.store._state().version; delete VS.store._state().exported;
      VS.store._normalizeWallet(VS.store._state());
      VS.store._normalizePairs(VS.store._state());
      if (typeof VS.store._normalizeVotube === "function") VS.store._normalizeVotube(VS.store._state());
      // Same accent guard as normalizeSaved (core/store.js): a restored backup
      // carrying a removed accent falls back to Ink blue at once, not on reload.
      if (!VS.store._ACCENTS.includes(VS.store._state().settings.accent)) VS.store._state().settings.accent = "blue";
      VS.store._allowDestructiveFlush();   // replacing the state may legitimately empty the library
      VS.store._save();
      VS.sessions?.purgeAll?.();   // the replaced library's sessions/browse/drafts must not survive (decision 16)
      VS.celebrate?.reseed?.();
      return true;
    },

    /* ── Your words ────────────────────────────────────────────────
       VS.store._state().library holds the words you added, as you typed them. They
       join VS.words at start-up (bottom of this file). */
    library: () => VS.store._state().library,

    /** Add words to your library. Words already there are skipped → { added, skipped } */
    saveUserWords(words) {
      const result = VS.addWords(words);
      result.added.forEach((w) => VS.store._state().library.push(VS.store._plain(w)));
      if (result.added.length) VS.store._save();
      return result;
    },

    /**
     * Change one of your words. If the word, its sense or its Arabic meaning
     * changes, its id changes too — progress and note move to the new id, so
     * nothing is lost. The same English word may stay twice only when its
     * Arabic meaning differs.
     * Returns { id }, { error: "duplicate", word } or { error: "needsArabic", word }.
     * The page reloads after edits (views/shared.js).
     */
    editUserWord(id, changes) {
      const i = VS.store._rawIndex(id);
      if (i < 0) return { error: "missing" };
      const prev = VS.store._state().library[i];
      const next = Object.assign({}, prev, changes);
      delete next.check;                 // edited by hand: the learner has checked it
      if ("context" in changes && changes.context !== prev.context) delete next.fromContext;
      if ("mistake" in changes) {
        const mistake = VS.cleanMistake(changes.mistake);
        if (mistake) next.mistake = mistake; else delete next.mistake;
      }
      // One English word, one Arabic meaning. A different Arabic meaning is a
      // second word; no Arabic cannot tell two meanings apart. The sense label
      // names a meaning but never makes the same Arabic a different word.
      const base = VS.wordKey(next.word, next.sense);
      const ar = VS.arKey(next.arabic);
      const sameWord = VS.words.filter((x) => x.id !== id && VS.wordKey(x.word) === VS.wordKey(next.word));
      // Exact duplicate always applies (existing behaviour). The fuzzy
      // sibling check (human sees the error) applies only when the meaning
      // itself changed — otherwise already-stored fuzzy twins (بنك/مصرف
      // saved on purpose, loaded exact-only above) could never be edited
      // again, not even their example or memory hook.
      const meaningChanged = VS.arKey(next.arabic) !== VS.arKey(prev.arabic) ||
        String(next.sense || "").trim().toLowerCase() !== String(prev.sense || "").trim().toLowerCase() ||
        String(next.definition || "").trim().toLowerCase() !== String(prev.definition || "").trim().toLowerCase();
      const same = sameWord.find((x) => {
        if (ar === VS.arKey(x.arabic)) return true;                    // Tier A, always
        if (!meaningChanged || typeof VS.meaningTier !== "function") return false;
        const tier = VS.meaningTier(next, x);
        return tier && tier !== "A";
      });
      if (same) return { error: "duplicate", word: same };
      if (sameWord.length && !ar) return { error: "needsArabic", word: sameWord[0] };
      // The primary word keeps the base id while its headword stays the same;
      // a word taking over another headword (or already a variant) gets one.
      const twins = sameWord.filter((x) => VS.wordKey(x.word, x.sense) === base);
      const headChanged = VS.wordKey(prev.word, prev.sense) !== base;
      next.variant = twins.length && (prev.variant || headChanged) ? ar : "";
      const newId = VS.wordId(next.word, next.sense, next.variant);
      if (newId !== id && VS.byId[newId]) return { error: "duplicate", word: VS.byId[newId] };
      VS.store._state().library[i] = next;
      if (newId !== id) {
        if (VS.store._state().words[id]) { VS.store._state().words[newId] = VS.store._state().words[id]; delete VS.store._state().words[id]; }
        if (VS.store._state().notes[id]) { VS.store._state().notes[newId] = VS.store._state().notes[id]; delete VS.store._state().notes[id]; }
        const learned = VS.store._state().today && VS.store._state().today.learned;
        if (Array.isArray(learned) && learned.includes(id)) {
          VS.store._state().today.learned = [...new Set(learned.map((x) => (x === id ? newId : x)))];
        }
      }
      VS.store._save();
      return { id: newId, variant: next.variant || "" };
    },

    /**
     * Give a word a new headword in place — auto-fill uses it to turn
     * "postponed" into "postpone". Progress and note move with it. Returns
     * the new id, or "" when that word cannot take the spelling (a duplicate).
     */
    renameUserWord(id, word) {
      const w = VS.byId[id];
      if (!w) return "";
      const clean = VS.naturalCase(word, w.example);
      const r = this.editUserWord(id, { word: clean });
      if (r.error) return "";
      delete VS.byId[id];
      w.word = clean;
      w.id = r.id;
      const raw = VS.store._rawOf(r.id);
      w.variant = raw ? raw.variant : "";
      VS.byId[r.id] = w;
      return r.id;
    },

    /**
     * Auto-fill results for one of your words (core/autofill.js). Only empty
     * fields are filled — what you typed is never replaced. `auto` "todo"
     * keeps the word marked for another try (it was added offline).
     */
    fillUserWord(id, fields, auto, opts) {
      const raw = VS.store._rawOf(id);
      const w = VS.byId[id];
      if (!raw || !w) return;
      // What auto-fill wrote is remembered, so a corrected spelling can be filled again from scratch.
      const filled = new Set(raw.filled || []);
      ["ipa", "definition", "example", "type", "level", "arabic"].forEach((k) => {
        if (fields[k] && !raw[k]) { raw[k] = fields[k]; w[k] = fields[k]; filled.add(k); }
      });
      if (fields.audio && !raw.audio) { raw.audio = fields.audio; w.audio = fields.audio; filled.add("audio"); }
      if (fields.goes && fields.goes.length && !(raw.goes && raw.goes.length)) { raw.goes = fields.goes.slice(); w.goes = fields.goes.slice(); filled.add("goes"); }
      if (fields.synonyms && fields.synonyms.length && !(raw.synonyms && raw.synonyms.length)) {
        raw.synonyms = fields.synonyms.slice(); w.synonyms = fields.synonyms.slice(); filled.add("synonyms");
      }
      if (filled.size) raw.filled = [...filled];
      // "Check the spelling" (core/autofill.js).
      if (fields.check) { raw.check = Object.assign({}, fields.check); w.check = raw.check; }
      // A meaning checked by hand (assets/data/overrides.js) is trusted only
      // when its Arabic is the one shown: Arabic the learner typed keeps no badge.
      if (fields.trusted && raw.arabic === fields.arabic) raw.trusted = w.trusted = true;
      if (fields.fromContext) raw.fromContext = w.fromContext = true;     // the meaning came from "Where you met it"
      // "wednesday" → "Wednesday": only the capital changes, so the id stays.
      if (fields.word && VS.wordKey(fields.word) === VS.wordKey(raw.word) && fields.word !== raw.word) {
        raw.word = fields.word; w.word = fields.word;
      }
      // A word filled while Google was down is "partial"; it is tried again
      // (VS.autofill.resume) up to three times, then left as it is.
      if (opts && opts.partial) { raw.partial = w.partial = true; raw.tries = w.tries = (raw.tries || 0) + 1; }
      else if (!auto) { delete raw.partial; delete w.partial; delete raw.tries; delete w.tries; }
      if (raw.tries > 3) auto = "";
      if (auto) raw.auto = w.auto = auto;
      else { delete raw.auto; delete w.auto; }
      VS.store._save();
    },

    /**
     * The learner has looked at a misspelled word ("Keep it"): the
     * "Check spelling" line goes away.
     */
    clearCheck(id) {
      const raw = VS.store._rawOf(id);
      const w = VS.byId[id];
      if (!raw || !raw.check) return;
      delete raw.check;
      if (w) delete w.check;
      VS.store._save();
    },

    /**
     * "recieve" → "receive": rename the word, forget everything auto-fill
     * wrote for the misspelling (what the learner typed stays), and mark it
     * to be filled again. Returns the new id, or "" if the spelling is taken.
     */
    respellUserWord(id, word) {
      const newId = this.renameUserWord(id, word);
      if (!newId) return "";
      this.clearAutoFields(newId);
      const raw = VS.store._rawOf(newId);
      const w = VS.byId[newId];
      if (!raw) return "";
      delete raw.check;
      if (w) delete w.check;
      raw.auto = "todo";
      if (w) w.auto = "todo";
      VS.store._save();
      return newId;
    },

    /**
     * A word filled before its meaning was checked by hand gets the checked one
     * (core/autofill.js migrateChecked): Arabic, definition, example and type
     * change together — only the ones auto-fill wrote; what the learner typed stays.
     */
    upgradeToChecked(id, m, fromContext) {
      const raw = VS.store._rawOf(id);
      const w = VS.byId[id];
      if (!raw || !m) return false;
      const filled = new Set(raw.filled || []);
      if (!filled.has("arabic")) return false;                          // the learner's own Arabic: leave the word alone
      ["arabic", "definition", "example", "type"].forEach((k) => {
        if (!m[k] || (raw[k] && !filled.has(k))) return;
        raw[k] = m[k]; if (w) w[k] = m[k]; filled.add(k);
      });
      raw.filled = [...filled];
      if (raw.goes) { delete raw.goes; if (w) w.goes = []; }            // collocations of the old meaning
      raw.trusted = true; if (w) w.trusted = true;
      if (fromContext) { raw.fromContext = true; if (w) w.fromContext = true; }
      VS.store._save();
      return true;
    },

    /**
     * Use another meaning for a word: its Arabic, definition, example, type
     * and similar words replace the old ones together (never mixed), and the
     * word counts as confirmed. The id stays the same.
     */
    applySense(id, m) {
      const raw = VS.store._rawOf(id);
      const w = VS.byId[id];
      if (!raw || !m) return;
      // "goes" belongs to the old meaning too ("heavy fine" is not "I'm fine"): it goes with it.
      const next = { arabic: m.arabic || "", definition: m.definition || "", example: m.example || "",
                     type: m.type || raw.type || "", synonyms: (m.synonyms || []).slice(0, 3), goes: [] };
      Object.keys(next).forEach((k) => {
        const v = next[k];
        if (v && (!Array.isArray(v) || v.length)) { raw[k] = v; if (w) w[k] = Array.isArray(v) ? v.slice() : v; }
        else { delete raw[k]; if (w) w[k] = Array.isArray(w[k]) ? [] : ""; }
      });
      if (w && !w.type) w.type = /\s/.test(w.word) ? "Phrase" : "Noun";
      raw.confirmed = true; if (w) w.confirmed = true;
      if (m.trusted) { raw.trusted = true; if (w) w.trusted = true; }
      delete raw.check; if (w) delete w.check;
      VS.store._save();
    },

    /** Forget what auto-fill wrote for a word (what the learner typed stays), so it can be filled afresh. */
    clearAutoFields(id) {
      const raw = VS.store._rawOf(id);
      const w = VS.byId[id];
      if (!raw) return;
      (raw.filled || []).forEach((k) => {
        delete raw[k];
        if (w) w[k] = Array.isArray(w[k]) ? [] : "";
      });
      if (w && !w.type) w.type = /\s/.test(w.word) ? "Phrase" : "Noun";
      delete raw.filled;
      VS.store._save();
    },

    /** A sentence the learner wrote with a word ("Use it"): newest first, the last five kept. */
    addSentence(id, text, opts) {
      const raw = VS.store._rawOf(id);
      const w = VS.byId[id];
      const clean = String(text || "").trim().slice(0, 300);
      if (!raw || !w || !clean) return;
      raw.mine = [clean].concat((raw.mine || []).filter((s) => s !== clean)).slice(0, 5);
      w.mine = raw.mine.slice();
      // Kept against a warning: listed in `unsure`, so Recall never shows it as a cue.
      const unsure = (raw.unsure || []).filter((s) => s !== clean && raw.mine.includes(s));
      if (opts && opts.unsure) unsure.push(clean);
      if (unsure.length) raw.unsure = unsure; else delete raw.unsure;
      w.unsure = (raw.unsure || []).slice();
      VS.store._save();
    },
    /** A sentence corrected ("Use the fix"): same place, no longer unsure, so Recall may use it. */
    replaceSentence(id, index, text) {
      const raw = VS.store._rawOf(id);
      const w = VS.byId[id];
      const clean = String(text || "").trim().slice(0, 300);
      if (!raw || !raw.mine || !raw.mine[index] || !clean) return;
      const old = raw.mine[index];
      raw.mine[index] = clean;
      if (raw.unsure) { raw.unsure = raw.unsure.filter((s) => s !== old); if (!raw.unsure.length) delete raw.unsure; }
      if (w) { w.mine = raw.mine.slice(); w.unsure = (raw.unsure || []).slice(); }
      VS.store._save();
    },
    removeSentence(id, index) {
      const raw = VS.store._rawOf(id);
      const w = VS.byId[id];
      if (!raw || !w || !raw.mine) return;
      const [gone] = raw.mine.splice(index, 1);
      if (!raw.mine.length) delete raw.mine;
      w.mine = (raw.mine || []).slice();
      if (raw.unsure) {
        raw.unsure = raw.unsure.filter((s) => s !== gone);
        if (!raw.unsure.length) delete raw.unsure;
        w.unsure = (raw.unsure || []).slice();
      }
      VS.store._save();
    },

    /**
     * Undo for everything that removes or resets (V1.1). `snapshot(ids)` keeps
     * each word as it is now — its library entry, its place in the list, its
     * progress and note; `restore(snap)` puts back exactly that: a deleted
     * word returns where it was, a reset word gets its schedule back, a
     * removed sentence comes back.
     */
    snapshot(ids) {
      return ids.map((id) => {
        const i = VS.store._rawIndex(id);
        return { id, i, raw: i >= 0 ? JSON.parse(JSON.stringify(VS.store._state().library[i])) : null,
                 prog: VS.store._state().words[id] ? VS.store._state().words[id].slice() : null, note: VS.store._state().notes[id] };
      }).filter((x) => x.raw);
    },
    restore(snap) {
      snap.slice().sort((a, b) => a.i - b.i).forEach(({ id, i, raw, prog, note }) => {
        // Whatever is there now (edited since, or gone) is replaced by the word as it was, in its old place —
        // in storage and in the list in memory, so both agree.
        const at = VS.store._rawIndex(id);
        if (at >= 0) VS.store._state().library.splice(at, 1);
        if (VS.byId[id]) VS.removeWords([id]);
        const pos = Math.min(i, VS.store._state().library.length);
        VS.store._state().library.splice(pos, 0, raw);
        const added = VS.addWords([raw]).added[0];
        if (added) {
          VS.words.splice(VS.words.indexOf(added), 1);
          const nextRaw = VS.store._state().library[pos + 1];
          const before = nextRaw && VS.findWord(nextRaw.word, nextRaw.sense);
          const k = before ? VS.words.indexOf(before) : -1;
          VS.words.splice(k >= 0 ? k : VS.words.length, 0, added);
        }
        if (prog) VS.store._state().words[id] = prog.slice(); else delete VS.store._state().words[id];
        if (note) VS.store._state().notes[id] = note; else delete VS.store._state().notes[id];
      });
      VS.store._save();
    },

    /** Delete words from the library, with their progress and notes. */
    deleteUserWords(ids) {
      const gone = new Set(ids.filter((id) => VS.byId[id]));
      if (!gone.size) return 0;
      VS.store._state().library = VS.store._state().library.filter((x) => !gone.has(VS.idOf(x)));
      gone.forEach((id) => { delete VS.store._state().words[id]; delete VS.store._state().notes[id]; });
      VS.removeWords([...gone]);
      VS.store._allowDestructiveFlush();   // deleting the last word(s) is a deliberate library emptying
      VS.store._save();
      return gone.size;
    },

    /** Put words back to "new": their recall schedule starts again. */
    resetWords(ids) {
      ids.forEach((id) => delete VS.store._state().words[id]);
      VS.store._save();
    },

    resetProgress() {
      // Words you added are content, not progress: they survive a reset.
      // The wallet and its folders are content too — words kept and organized,
      // not answers given.
      VS.store._setState(Object.assign(JSON.parse(JSON.stringify(VS.store._DEFAULTS)), {
        settings: VS.store._state().settings,
        library: VS.store._state().library,
        wallet: VS.store._state().wallet,
        walletFolders: VS.store._state().walletFolders,
        pairs: VS.store._state().pairs,
        votube: VS.store._state().votube,
      }));
      VS.store._clearUndo();
      VS.store._save();
      VS.sessions?.purgeSessionsOnly?.();   // progress is gone: saved rounds' answer guards would lie
      VS.celebrate?.reseed?.();
    },
  });
})();
