/* views/data.js — "Backup & move": your data, in your hands.
   ------------------------------------------------------------------
   Everything lives in this browser, so this screen makes it easy to
   keep a copy, move to another device, or take your words elsewhere:

     Full backup (.json)   choose where to save: progress, settings, notes, words
     Restore               replace everything, or merge with this device
     Move to another       the QR transfer card (views/transfer.js),
       device              loaded lazily and embedded below
     Export words          CSV for Excel / Sheets, with your progress
     Copy as table         tab-separated, ready to paste into a sheet

   #/backup is the canonical route; app.js rewrites the old #/data and
   #/transfer addresses here, and VS.views.data stays as an alias.
   ------------------------------------------------------------------ */
(function () {
  "use strict";
  const { html, icon } = VS;

  // The columns read back by Add words (word … tags), then your progress.
  const COLUMNS = ["word", "sense", "type", "level", "ipa", "definition", "example", "arabic", "tags", "synonyms", "context", "source",
                   "added", "status", "box", "next_recall", "right", "wrong", "note"];
  const exportOpts = { which: "all" };

  const wordsFor = (which) => (which === "studied" ? VS.allWords().filter((w) => VS.store.status(w.id) !== "new") : VS.allWords());

  function rows(words) {
    return words.map((w) => {
      const e = VS.store.word(w.id);
      return [w.word, w.sense, w.type, w.level, w.ipa, w.definition, w.example, w.arabic, w.tags.join(", "),
              w.synonyms.join(", "), w.context, w.source, w.added, VS.store.status(w.id), e.box, e.due, e.right, e.wrong, VS.store.note(w.id)];
    });
  }

  const csvCell = (v) => { const s = String(v == null ? "" : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const tsvCell = (v) => String(v == null ? "" : v).replace(/[\t\n]/g, " ");

  function download(name, text, type) {
    // A BOM makes Excel open the Arabic text as UTF-8.
    const blob = new Blob([type === "text/csv" ? "﻿" + text : text], { type: type + ";charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /** Download any list of words as CSV — the library uses it for "Export these". */
  VS.exportCSV = function (words, name) {
    const lines = [COLUMNS.join(",")].concat(rows(words).map((r) => r.map(csvCell).join(",")));
    download("volish-" + (name || "words") + "-" + VS.todayKey() + ".csv", lines.join("\r\n"), "text/csv");
  };

  function lastBackupText() {
    const last = VS.store.lastBackup();
    if (!last) return html`<b class="never-backed">Never backed up on this device.</b> If this browser's data is cleared, your words go with it.`;
    const days = Math.round((new Date(VS.todayKey()) - new Date(last)) / 864e5);
    return "Last backup: " + (days === 0 ? "today" : days === 1 ? "yesterday" : days + " days ago") + ".";
  }

  // The embedded QR transfer (views/transfer.js), loaded on first
  // mount: started once per entry, mounted on every render, left on
  // the way out — the same lifecycle the standalone page runs.
  let transferReady = false;
  let transferStarted = false;
  let moveFocused = false;

  const transferActions = {};
  ["qr-send", "qr-receive", "qr-speed", "qr-stop", "qr-merge", "qr-replace"].forEach((name) => {
    transferActions[name] = (el, e) => {
      if (VS.transfer && VS.transfer.actions[name]) VS.transfer.actions[name](el, e);
    };
  });

  VS.views.backup = {
    title: () => "Backup & move",

    start() { transferStarted = false; moveFocused = false; },

    render() {
      const t = VS.store.totals();
      const notes = Object.keys(VS.store.notesAll()).length;
      return html`
        <div class="page data-page view-enter">
          <header class="page-head"><div>
            <h1>Backup &amp; move</h1>
            <p class="hint">${VS.plural(VS.allWords().length, "word")} · ${VS.plural(notes, "note")} · ${t.started} studied. ${lastBackupText()}</p>
          </div></header>

          <section class="card file-card" aria-labelledby="backup-title">
            <div class="file-head">
              <span class="file-type" aria-hidden="true">${icon("download")}</span>
              <div class="file-copy">
                <h2 id="backup-title">Full backup</h2>
                <p class="file-name">${VS.backup.fileName()}</p>
              </div>
              <button class="btn btn-primary" type="button" data-action="data-backup">Save backup file</button>
            </div>
            <p class="file-meta">Recall schedule, notes, history and settings — one file, opened on any device.</p>
          </section>

          <section class="card data-list" aria-label="Restore and export">
            <div class="data-row">
              <div class="data-row-head">
                <h2>Restore a backup</h2>
                <p><b>Merge</b> keeps the stronger memory of each word from both. <b>Replace</b> erases what's on this device and puts the file's words in their place.</p>
              </div>
              <div class="row data-actions">
                <button class="btn" type="button" data-pick="merge">Merge with this device</button>
                <input type="file" accept=".json,application/json" data-restore="merge" hidden>
                <button class="btn btn-danger-quiet" type="button" data-pick="replace">Replace everything</button>
                <input type="file" accept=".json,application/json" data-restore="replace" hidden>
              </div>
            </div>

            <div class="data-row">
              <div class="data-row-head">
                <h2>Import words</h2>
                <p>A <code>.csv</code> or <code>.tsv</code> from this app, Excel, Google Sheets or Notion. Only the word is required — the Arabic, definition and example fill in.</p>
              </div>
              <div class="row data-actions">
                <button class="btn" type="button" id="importWordsBtn" data-pick="import">Choose a file</button>
                <input type="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain" data-import-words hidden>
                <a class="btn btn-quiet" href="assets/sample-import.tsv" download>Sample table</a>
              </div>
            </div>

            <div class="data-row">
              <div class="data-row-head">
                <h2>Export words</h2>
                <p>A spreadsheet with status, place on the ruler, next recall, right and wrong answers, and your notes.</p>
              </div>
              <div class="row data-actions">
                <div class="seg" role="group" aria-label="Which words">
                  ${[["all", "All words"], ["studied", "Studied"]].map(([v, l]) =>
                    html`<button type="button" data-action="data-which" data-value="${v}" aria-pressed="${exportOpts.which === v}">${l}</button>`)}
                </div>
                <button class="btn" type="button" data-action="data-csv">Download CSV</button>
                <button class="btn btn-quiet" type="button" data-action="data-copy">Copy as table</button>
              </div>
              <p class="hint data-count">${VS.plural(wordsFor(exportOpts.which).length, "word")} · any filtered list can be exported from the <a href="#/library">library</a> too</p>
            </div>
          </section>

          <section class="backup-move" aria-labelledby="backup-move-title">
            <div class="data-row-head">
              <h2 id="backup-move-title" tabindex="-1">Move to another device</h2>
              <p>Show a moving QR code here, read it on the other device. No internet, no account.</p>
            </div>
            ${typeof VS.transferCard === "function"
              ? VS.transferCard()
              : html`<p class="hint">Loading the QR transfer…</p>`}
          </section>

          <section class="data-start" aria-labelledby="start-over-title">
            <div>
              <h2 id="start-over-title">Start over</h2>
              <p>Delete every word, note and answer on this device and go back to the first day. You'll save a backup first.</p>
            </div>
            <a class="btn btn-danger-quiet" href="#/reset">Start over…</a>
          </section>

          <p class="hint data-foot">Use <b>Import words</b> above to bring a CSV export back.
            Word sheets and PDFs: <a href="#/print/pick">Print &amp; PDF</a>.</p>
        </div>`;
    },

    mount(root, params) {
      // The QR card: load its script once, start it once per entry, and
      // mount it on every render (its send loop and camera re-arm here).
      if (!transferReady) {
        VS.loadView("assets/js/views/transfer.js").then(() => {
          transferReady = true;
          if (VS.app.current() === "backup") VS.app.render();
        }).catch(() => { /* the placeholder stays; the backup jobs still work */ });
      } else if (VS.transfer) {
        if (!transferStarted) { VS.transfer.start(); transferStarted = true; }
        VS.transfer.mount(root);
      }
      // #/backup?section=move (where #/transfer lands): land on the
      // move heading, once per entry, the settings-jump way. The
      // router hands mount the raw query, so the section is read from
      // it (a parsed params.section would win the same way).
      const moveSection = params && (params.section || new URLSearchParams(params.query || "").get("section"));
      if (moveSection === "move" && !moveFocused) {
        const heading = VS.$("#backup-move-title", root);
        if (heading) {
          moveFocused = true;
          const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          heading.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
          heading.focus({ preventScroll: true });
        }
      }
      // The visible buttons open the hidden pickers: a hidden input inside a
      // label cannot take keyboard focus, so Tab would skip the whole action.
      VS.$$("[data-pick]", root).forEach((btn) => btn.addEventListener("click", () => {
        const input = btn.dataset.pick === "import"
          ? VS.$("[data-import-words]", root)
          : VS.$(`[data-restore="${btn.dataset.pick}"]`, root);
        if (input) input.click();
      }));
      const importWords = VS.$("[data-import-words]", root);
      if (importWords) importWords.addEventListener("change", async () => {
        const file = importWords.files[0];
        importWords.value = "";                    // the same file can be chosen again
        if (!file) return;
        let text = "";
        try { text = await file.text(); } catch (e) { VS.toast("That file could not be read."); return; }
        const parsed = VS.importer.parse(text).rows;
        const bad = parsed.filter((r) => !r.word || r.issues.some((i) => i.kind === "error")).length;
        const rows = parsed
          .filter((r) => r.word && !r.issues.some((i) => i.kind === "error"))
          .map((r) => { const w = Object.assign({}, r); delete w.issues; delete w.line; return w; });
        if (!rows.length) { VS.notify({kind:"warning", title:"No words added", body:"Add a word column first."}); return; }
        // Pre-filter same-meaning rows (exact or probable paraphrase) against
        // the library and earlier kept rows, counted with the other dupes.
        // Tiers follow the fields each row carries: Arabic tiers (A–C)
        // always apply; a paraphrase (D) needs definition or sense evidence.
        const keptRows = [];
        let filteredDupes = 0;
        rows.forEach((r) => {
          // Headword first (wordKey equality, like every other gate):
          // meaningTier would return null on a mismatch anyway, but asking
          // it about every library word for every row tokenises needlessly.
          const sameMeaning = (x) => VS.wordKey(x.word) === VS.wordKey(r.word) &&
            typeof VS.meaningTier === "function" && VS.meaningTier(r, x);
          const hit = (VS.words || []).some(sameMeaning) || keptRows.some(sameMeaning);
          if (hit) filteredDupes++;
          else keptRows.push(r);
        });
        const result = VS.saveWords(keptRows);
        const added = result.added.length;
        const dupes = result.skipped.length + filteredDupes;
        const needAr = result.needsArabic.length;
        if (!added) {
          if (dupes) VS.toast("Those words are already in your library.");
          else if (needAr) VS.toast("Add an Arabic meaning to tell those words apart.");
          else VS.toast("No words could be imported from that file.");
          return;
        }
        const tail = [
          dupes ? `${dupes} already here` : "",
          needAr ? `${needAr} need${needAr === 1 ? "s" : ""} Arabic` : "",
          bad ? `${bad} skipped` : "",
        ].filter(Boolean);
        VS.sfx.play("done");
        VS.toast(`Added ${VS.plural(added, "word")}${tail.length ? " — " + tail.join(", ") : ""}.`);
        VS.app.render();
        const pick = VS.$("#importWordsBtn");      // keep the keyboard where the import began
        if (pick) pick.focus({ preventScroll: true });
      });
      VS.$$("[data-restore]", root).forEach((input) => input.addEventListener("change", async () => {
        const file = input.files[0];
        if (!file) return;
        const mode = input.dataset.restore;
        if (mode === "replace") {
          const yes = await VS.confirm({
            title: "Replace everything on this device?",
            body: "Words and progress here that the backup doesn't have will be lost. This can't be undone.",
            confirmLabel: "Replace",
          });
          if (!yes) { input.value = ""; return; }
        }
        file.text().then((text) => {
          const ok = mode === "merge" ? VS.store.mergeJSON(text) : VS.store.importJSON(text);
          if (!ok) { VS.toast("That file is not a VOLISH backup."); return; }
          VS.toast(mode === "merge" ? "Backup merged." : "Backup restored.");
          // Reload so added words and settings apply everywhere — but only
          // once the database holds them (writes are async now, core/db.js).
          // A failed flush reloads back to the last saved state instead:
          // that is coherent, and the toast says the restore didn't stick.
          VS.store.flush().then(async (ok) => {
            if (!ok) VS.toast("Couldn't save on this device — that restore didn't stick. Try again.");
            // The merge/replace purge (core/store-library.js) started the
            // deletes; await it again so they land before the reload can
            // cut the page off mid-transaction. Idempotent. Merges purge
            // sessions only (decision 16); only a replace purges all.
            if (mode === "merge") {
              if (VS.sessions && VS.sessions.purgeSessionsOnly) await VS.sessions.purgeSessionsOnly();
            } else if (VS.sessions && VS.sessions.purgeAll) await VS.sessions.purgeAll();
            setTimeout(() => location.reload(), ok ? 0 : 6000);
          });
        });
      }));
    },

    leave() { if (VS.transfer) VS.transfer.leave(); },

    actions: Object.assign({
      "data-backup"(el) {
        const label = el.textContent;
        el.disabled = true;
        el.textContent = "Saving…";
        VS.backup.save().then((how) => {
          VS.toast(how === "saved" ? "Backup saved." : "Backup saved to your downloads.");
          VS.app.render();
        }).catch((err) => {
          el.disabled = false;
          el.textContent = label;
          if (err && err.name === "AbortError") return;     // the learner closed the save dialog
          VS.toast(VS.backup.errorText(err));
        });
      },
      "data-which"(el) { exportOpts.which = el.dataset.value; VS.app.render(); },
      "data-csv"() { VS.exportCSV(wordsFor(exportOpts.which)); },
      "data-copy"() {
        const lines = [COLUMNS.join("\t")].concat(rows(wordsFor(exportOpts.which)).map((r) => r.map(tsvCell).join("\t")));
        navigator.clipboard.writeText(lines.join("\n"))
          .then(() => VS.toast("Copied — paste it into Google Sheets or Excel."))
          .catch(() => VS.toast("Copying isn't allowed here — use Download CSV."));
      },
    }, transferActions),
  };

  // The old door, kept registered: #/data rewrites to #/backup in the
  // router before it can land here, but nothing breaks if it does.
  VS.views.data = VS.views.backup;
})();
