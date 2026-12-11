/* core/store-wallet.js — wallet folders and kept words (VS.store.wallet*).
   Split from core/store.js in the 2026-12-09 reorganization; behaviour is
   pinned by tools/tests/test_store.js. The shared state and save queue stay in
   core/store.js, reached here through the documented internal surface
   (VS.store._state/_save/...) — screens never call those.
   ------------------------------------------------------------------ */
(function () {
  "use strict";

  const folderKey = (name) => String(name || "").toLocaleLowerCase();
  const cleanFolderName = (name) => String(name || "").trim().replace(/\s+/g, " ").slice(0, 40);
  const safeFolderId = (id) => (/^[A-Za-z0-9_-]{1,40}$/.test(String(id || "")) ? String(id) : "");

  function newFolderId(folders) {
    let id;
    do { id = "f" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
    while (folders.some((f) => f.id === id));
    return id;
  }

  function uniqueFolderName(name, seen) {
    let base = cleanFolderName(name) || "Folder";
    if (folderKey(base) === "all") base = "Folder";
    let candidate = base;
    let i = 2;
    while (seen.has(folderKey(candidate))) {
      const suffix = ` ${i++}`;
      candidate = (base.slice(0, Math.max(1, 40 - suffix.length)) + suffix).trim();
    }
    return candidate;
  }

  /** Make a saved wallet safe: built-ins first, then valid unique folders,
      then every entry in a folder that exists (or its kind's default). */
  function normalizeWallet(st) {
    if (!Array.isArray(st.wallet)) st.wallet = [];
    if (!Array.isArray(st.walletFolders)) st.walletFolders = [];
    const folders = [];
    const seenIds = new Set();
    const seenNames = new Set();
    const add = (id, name) => {
      if (!id || !name || seenIds.has(id) || seenNames.has(folderKey(name))) return false;
      folders.push({ id, name });
      seenIds.add(id);
      seenNames.add(folderKey(name));
      return true;
    };
    VS.store._BUILTIN_FOLDERS.forEach((builtin) => {
      const saved = st.walletFolders.find((f) => f && f.id === builtin.id);
      const raw = cleanFolderName(saved && saved.name);
      const name = !raw || folderKey(raw) === "all"
        ? uniqueFolderName(builtin.name, seenNames)
        : uniqueFolderName(raw, seenNames);
      add(builtin.id, name);
    });
    st.walletFolders.forEach((f) => {
      if (!f || f.id === "general" || f.id === "shared") return;
      const id = safeFolderId(f.id);
      const raw = cleanFolderName(f.name);
      if (!id || !raw || folderKey(raw) === "all" || folders.length >= VS.store._MAX_FOLDERS) return;
      add(id, uniqueFolderName(raw, seenNames));
    });
    st.walletFolders = folders;
    const ids = new Set(folders.map((f) => f.id));
    const fallback = (e) => (e && e.kind === "shared" ? "shared" : "general");
    st.wallet = st.wallet.filter((e) => e && e.word).slice(-300).map((e) => {
      const folder = ids.has(e.folder) ? e.folder : fallback(e);
      return e.folder === folder ? e : Object.assign({}, e, { folder });
    });
    return st;
  }

  Object.assign(VS.store, {
    wallet: () => VS.store._state().wallet || [],

    /* Folders: built-ins first, then the learner's. */
    walletFolders: () => VS.store._state().walletFolders || [],
    walletFolder(id) { return (VS.store._state().walletFolders || []).find((f) => f.id === id) || null; },
    walletFolderName(id) {
      const f = (VS.store._state().walletFolders || []).find((x) => x.id === id);
      if (f) return f.name;
      return id === "shared" ? "Shared" : "General";
    },

    /** Make a folder. Returns { ok, folder } or { ok: false, error }. */
    walletFolderCreate(name) {
      const clean = cleanFolderName(name);
      if (!clean) return { ok: false, error: "empty" };
      if (folderKey(clean) === "all") return { ok: false, error: "reserved" };
      const folders = VS.store._state().walletFolders || (VS.store._state().walletFolders = []);
      if (folders.some((f) => folderKey(f.name) === folderKey(clean))) return { ok: false, error: "duplicate" };
      if (folders.length >= VS.store._MAX_FOLDERS) return { ok: false, error: "limit" };
      const folder = { id: newFolderId(folders), name: clean };
      folders.push(folder);
      VS.store._save();
      return { ok: true, folder };
    },

    /** Rename a folder — built-ins too. The id does not change. */
    walletFolderRename(id, name) {
      const folders = VS.store._state().walletFolders || [];
      const folder = folders.find((f) => f.id === id);
      if (!folder) return { ok: false, error: "missing" };
      const clean = cleanFolderName(name);
      if (!clean) return { ok: false, error: "empty" };
      if (folderKey(clean) === "all") return { ok: false, error: "reserved" };
      if (folders.some((f) => f.id !== id && folderKey(f.name) === folderKey(clean))) {
        return { ok: false, error: "duplicate" };
      }
      folder.name = clean;
      VS.store._save();
      return { ok: true, folder };
    },

    /** Delete a learner's folder; its words move to General. Built-ins stay. */
    walletFolderDelete(id) {
      if (id === "general" || id === "shared") return { ok: false, error: "builtin" };
      const folders = VS.store._state().walletFolders || [];
      const i = folders.findIndex((f) => f.id === id);
      if (i < 0) return { ok: false, error: "missing" };
      const [folder] = folders.splice(i, 1);
      let moved = 0;
      (VS.store._state().wallet || []).forEach((e) => { if (e.folder === id) { e.folder = "general"; moved++; } });
      VS.store._save();
      return { ok: true, folder, moved };
    },

    /** Move one wallet word; the toast behind it offers Undo. */
    walletSetFolder(entryId, folderId) {
      const e = (VS.store._state().wallet || []).find((x) => x.id === entryId);
      if (!e) return { ok: false, error: "missing" };
      if (!(VS.store._state().walletFolders || []).some((f) => f.id === folderId)) return { ok: false, error: "folder" };
      if (e.folder === folderId) return { ok: true, entry: e, unchanged: true };
      const from = e.folder;
      e.folder = folderId;
      VS.store._save();
      return { ok: true, entry: e, from };
    },

    /**
     * Keep one word from a sentence. `folder` is optional: a shared word
     * defaults to Shared, everything else to General. Returns:
     *   { ok: true, entry }            newly kept
     *   { ok: true, entry, existed }   already in the wallet
     *   { ok: false, inLibrary }       already one of the learner's words
     */
    walletAdd(word, sentence, source, kind, arabic, folder) {
      const text = String(word || "").trim().replace(/\s+/g, " ").slice(0, 80);
      const id = VS.wordKey(text);
      if (!text || !id) return { ok: false };
      const known = VS.findWord(text);
      if (known) return { ok: false, inLibrary: true, id: known.id };
      const list = VS.store._state().wallet || (VS.store._state().wallet = []);
      const found = list.find((e) => e.id === id);
      if (found) return { ok: true, entry: found, existed: true };
      const fallback = kind === "shared" ? "shared" : "general";
      const folderId = folder && (VS.store._state().walletFolders || []).some((f) => f.id === folder) ? folder : fallback;
      // A headline is the source for an article word: long, but it should
      // reach the wallet whole rather than stopping in the middle of a word.
      const from = String(source || "").trim();
      const entry = {
        id, word: text, folder: folderId,
        sentence: String(sentence || "").trim().slice(0, 300),
        source: from.length > 160 ? from.slice(0, 157).trimEnd() + "…" : from,
        added: VS.todayKey(),
      };
      // Where it was met: a definition, a memory hook, a mistake, a friend,
      // or an article in Articles.
      if (kind === "meaning" || kind === "memory" || kind === "mistake" || kind === "shared" || kind === "article") entry.kind = kind;
      if (arabic) entry.arabic = String(arabic).slice(0, 120);   // the gloss the word card showed, if it had loaded
      list.push(entry);
      if (list.length > 300) list.splice(0, list.length - 300);
      VS.store._save();
      return { ok: true, entry };
    },

    /** Fill in a kept word's Arabic later (looked up after it was kept). */
    walletSetArabic(id, arabic) {
      const e = (VS.store._state().wallet || []).find((x) => x.id === id);
      if (!e || !arabic || e.arabic) return;
      e.arabic = String(arabic).slice(0, 120);
      VS.store._save();
    },

    /** Fill in a kept word's English definition later (looked up after it was kept). */
    walletSetDefinition(id, definition) {
      const e = (VS.store._state().wallet || []).find((x) => x.id === id);
      if (!e || !definition || e.definition) return;
      e.definition = String(definition).slice(0, 500);
      VS.store._save();
    },

    /** Take one word out; returns it so a toast can put it back. */
    walletRemove(id) {
      const list = VS.store._state().wallet || [];
      const i = list.findIndex((e) => e.id === id);
      if (i < 0) return null;
      const [gone] = list.splice(i, 1);
      VS.store._save();
      return gone;
    },

    /** Put kept words back (the Undo behind Remove, Clear and Move). */
    walletRestore(entries) {
      if (!Array.isArray(entries) || !entries.length) return;
      const list = VS.store._state().wallet || (VS.store._state().wallet = []);
      const seen = new Set(list.map((e) => e.id));
      const ids = new Set((VS.store._state().walletFolders || []).map((f) => f.id));
      entries.forEach((e) => {
        if (!e || !e.word || !e.id || seen.has(e.id)) return;
        const fallback = e.kind === "shared" ? "shared" : "general";
        list.push(ids.has(e.folder) ? e : Object.assign({}, e, { folder: fallback }));
        seen.add(e.id);
      });
      VS.store._save();
    },

    /** Empty the wallet, or one folder; returns what was removed, for Undo. */
    walletClear(folderId) {
      const all = VS.store._state().wallet || [];
      if (!folderId) {
        if (!all.length) return [];
        VS.store._state().wallet = [];
        VS.store._save();
        return all;
      }
      const gone = all.filter((e) => e.folder === folderId);
      if (!gone.length) return [];
      VS.store._state().wallet = all.filter((e) => e.folder !== folderId);
      VS.store._save();
      return gone;
    },

    /* ── Confusing pairs ──────────────────────────────────────────
       The two words, the comparison, and the AI's full answer. Save
       again for the same two words (in either order) and the same pair
       is updated: its id, its first day and its place in the list stay. */
  });
  VS.store._normalizeWallet = normalizeWallet;
  VS.store._folderKey = folderKey;
  VS.store._cleanFolderName = cleanFolderName;
  VS.store._uniqueFolderName = uniqueFolderName;
  VS.store._safeFolderId = safeFolderId;
})();
