/* views/word-image.js — the Card studio: a word written on a sheet of paper.
   ------------------------------------------------------------------
   `Card image` in the word card opens `#/image?id=…`, a real screen with a
   large preview and room for more than two choices. The card is still the
   Study Desk's paper note, not a poster: a warm sheet with a torn edge,
   the headword written in Instrument Serif, the Arabic in Aref Ruqaa, and
   Caveat only where a person would actually write by hand. The one colour
   is the highlighter mark under the word (or ink blue, if the learner
   picks it); the logo and the QR keep the app's own blue and ink.

   Two shapes (Square 1080×1080, Story 1080×1920), two papers (Daylight,
   Lamplight) and two focus colours. The preview is a 1× canvas; the file
   is painted again at 2× (2160px wide) so it survives a feed, a print or
   a projector.

   Every block is measured before it is painted, so a long word, long
   Arabic, a long definition or a missing field never crosses another.
   Only dictionary fields appear on the image: word, sense, IPA, type,
   level, Arabic, definition, example. Never context, notes, tags, memory,
/* Split note (2026-12-09): measuring lives in word-image-measure.js
   (VS.wordImageLayout) and painting in word-image-draw.js
   (VS.wordImageDraw.paint); this file keeps the data link, the studio
   screen and its actions. All three load lazily together. */
(function () {
  "use strict";
  const { html, icon } = VS;

  /* ── Data / share link ──────────────────────────────────────────── */

  VS.wordImageData = function (w) {
    const ipa = VS.wordImageLayout.clip(VS.ipaText(w), 80);
    const data = {
      word: VS.wordImageLayout.clip(w.word, 80),
      sense: VS.wordImageLayout.clip(w.sense, 60),
      arabic: VS.wordImageLayout.clip(w.arabic, 400),
      definition: VS.wordImageLayout.clip(w.definition, 500),
      example: VS.wordImageLayout.clip(w.example, 300),
      type: VS.wordImageLayout.clip(w.type, 30),
      level: VS.wordImageLayout.clip(w.level, 4),
      ipa: ipa && !/^[/[]/.test(ipa) ? `/${ipa}/` : ipa,
    };
    /* A word saved with only a short sense still deserves a real card.
       Promote the sense to the body instead of sharing a blank page. */
    if (!data.arabic && !data.definition && !data.example && data.sense) {
      data.definition = data.sense;
      data.sense = "";
    }
    return data;
  };

  function shareUrl(payload) {
    if (!/^https?:$/.test(location.protocol)) return "https://vocabstudy.nagdista.com/#/shared?d=" + payload;
    const path = VS.cleanPath ? VS.cleanPath() : location.pathname;
    return location.origin + path + "#/shared?d=" + payload;
  }

  async function makeLink(data) {
    /* The QR opens the word ready to add. It carries the whole
       dictionary entry, including the example: a learner who scans it
       gets the same page the picture shows. The share encoder clips
       each field at its own generous limit, never mid-word here. */
    const word = {
      word: data.word,
      sense: data.sense,
      arabic: data.arabic,
      definition: data.definition,
      example: data.example,
      type: data.type,
      level: data.level,
      ipa: data.ipa,
    };
    return shareUrl(await VS.share.encode({
      title: "", from: "", note: "", keys: "adepli", words: [word],
    }));
  }

  /* ════════════════════════════ STUDIO ═════════════════════════════ */

  const REMEMBER = { format: "square", theme: "paper", accent: "highlighter" };
  const THEME_NAME = { paper: "Daylight", night: "Lamplight" };
  const ACCENT_NAME = { highlighter: "Highlighter", ink: "Ink" };

  let s = null;             // the screen's state
  let root = null;          // the mounted page
  let statusTimer = 0;
  let exportBlob = null;
  let dockObserver = null;
  let exportKey = "";
  let exportState = "idle"; // idle | working | ready | error
  let exportPromise = null;
  let exportPromiseKey = "";
  let lastFocus = null;
  let fonts = null;

  function fresh(id) {
    const w = id ? VS.byId[id] : null;
    return {
      id, w,
      data: w ? VS.wordImageData(w) : null,
      format: REMEMBER.format, theme: REMEMBER.theme, accent: REMEMBER.accent,
      link: "", ready: false, painted: false, error: "", token: 0,
    };
  }

  function fontsReady() {
    if (fonts) return fonts;
    const arabic = "مرحبا بالعالم";
    const ipa = "əˈraɪv ʃ θ ð ŋ";
    const list = [
      ["400 100px 'Instrument Serif'", "Early serendipity"],
      ["italic 400 100px 'Instrument Serif'", "Early serendipity"],
      ["400 100px 'Newsreader'", "the meaning"],
      ["italic 400 100px 'Newsreader'", "a happy accident"],
      ["400 100px 'Newsreader'", ipa],
      ["400 100px 'Charis SIL'", ipa],
      ["italic 400 100px 'Charis SIL'", "as in"],
      ["500 100px 'Caveat'", "a word for you"],
      ["600 100px 'Caveat'", "Keep this word."],
      ["700 100px 'Bricolage Grotesque'", "VocabStudy"],
      ["400 100px 'Atkinson Hyperlegible Next'", "VocabStudy"],
      ["600 100px 'Atkinson Hyperlegible Next'", "VocabStudy"],
      ["400 100px 'Aref Ruqaa'", arabic],
      ["500 100px 'IBM Plex Sans Arabic'", arabic],
      ["400 100px 'IBM Plex Sans Arabic'", arabic],
    ];
    fonts = Promise.all([document.fonts.ready].concat(list.map(([face, text]) => document.fonts.load(face, text).catch(() => null))));
    return fonts;
  }

  async function prepare() {
    const st = s;
    if (!st || !st.data) return;
    const token = ++st.token;
    try {
      await fontsReady();
      await VS.loadScript("assets/vendor/qrcode.js", "qrcode");
      const link = await makeLink(st.data);
      if (s !== st || st.token !== token) return;
      st.link = link;
      st.ready = true;
      st.error = "";
      paintPreview();
      setStatus("Preview ready.");
    } catch (err) {
      if (s !== st || st.token !== token) return;
      st.ready = false;
      st.error = (err && err.message) || "The card couldn't be drawn. Reload the app and try again.";
      showError();
    }
  }

  function currentKey() {
    return s ? [s.format, s.theme, s.accent, s.link].join("|") : "";
  }

  function stageEl(sel) {
    return root ? root.querySelector(sel) : null;
  }

  /* On a phone the download bar belongs to the preview, not to the
     options. It waits until the print has left the screen, so it never
     covers the first choices; once the learner is among the options it
     stays within the thumb's reach. */
  function watchDock() {
    if (dockObserver) { dockObserver.disconnect(); dockObserver = null; }
    const stage = stageEl(".studio-stage");
    const actions = stageEl(".studio-actions");
    const page = stage && stage.closest(".studio-page");
    if (!page) return;
    page.classList.remove("is-dock-ready");
    if (!stage || !("IntersectionObserver" in window)) return;
    let pastPreview = false;
    let actionsSeen = false;
    const update = () => page.classList.toggle("is-dock-ready", pastPreview && !actionsSeen);
    dockObserver = new IntersectionObserver((entries) => {
      pastPreview = !entries[entries.length - 1].isIntersecting;
      update();
    }, { rootMargin: "-40% 0px 0px 0px", threshold: 0 });
    dockObserver.observe(stage);
    if (actions) {
      const actionsObserver = new IntersectionObserver((entries) => {
        actionsSeen = entries[entries.length - 1].isIntersecting;
        update();
      }, { threshold: 0.01 });
      actionsObserver.observe(actions);
      const stageObserver = dockObserver;
      dockObserver = {
        disconnect() { stageObserver.disconnect(); actionsObserver.disconnect(); },
      };
    }
  }

  function syncControls() {
    if (!root || !s) return;
    const F = VS.wordImageLayout.FORMATS[s.format] || VS.wordImageLayout.FORMATS.square;
    root.querySelectorAll('[data-action="studio-format"]').forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.value === s.format));
    });
    root.querySelectorAll('[data-action="studio-theme"]').forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.value === s.theme));
    });
    root.querySelectorAll('[data-action="studio-accent"]').forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.value === s.accent));
    });
    const size = stageEl("[data-studio-size]");
    if (size) size.textContent = `${F.w} × ${F.h}`;
    const summary = stageEl("[data-studio-summary]");
    if (summary) {
      summary.textContent = `${F.label} · ${THEME_NAME[s.theme]} · ${ACCENT_NAME[s.accent]}`;
    }
    const frame = stageEl(".studio-frame");
    if (frame) {
      frame.style.setProperty("--studio-ratio", F.ratio);
      frame.style.setProperty("--studio-ar", String(F.w / F.h));
      frame.style.setProperty("--studio-w", String(F.w));
      frame.style.setProperty("--studio-h", String(F.h));
    }
  }

  /* The two doors stay shut until the sheet is written. A disabled
     download that says why is kinder than a live button that can only
     answer with a toast. */
  function syncActions() {
    if (!root || !s) return;
    const ready = !!(s.ready && s.link);
    root.querySelectorAll('[data-action="studio-download"], [data-action="studio-share"]').forEach((b) => {
      b.disabled = !ready;
      b.setAttribute("aria-busy", String(!ready && !s.error));
    });
    root.querySelectorAll("[data-studio-download-label]").forEach((el) => {
      el.textContent = ready || s.error ? "Download PNG" : "Writing the note…";
    });
    root.querySelectorAll("[data-studio-share-label]").forEach((el) => {
      el.textContent = ready || s.error ? "Share image" : "Preparing…";
    });
  }

  function paintPreview() {
    if (!root || !s || !s.link) return;
    const canvas = stageEl(".studio-canvas");
    const stage = stageEl(".studio-stage");
    if (!canvas || !stage) return;
    const repaint = s.painted;
    VS.wordImageDraw.paint(canvas, s.data, s.link, s.format, s.theme, s.accent, 1);
    if (repaint) {
      canvas.classList.remove("is-repainting");
      void canvas.offsetWidth;
      canvas.classList.add("is-repainting");
    }
    s.painted = true;
    canvas.setAttribute("aria-label",
      `Card for “${s.data.word}”, ${VS.wordImageLayout.FORMATS[s.format].label.toLowerCase()}, ${THEME_NAME[s.theme].toLowerCase()} paper, ${ACCENT_NAME[s.accent].toLowerCase()} mark`);
    stage.classList.add("is-ready");
    stage.classList.remove("has-error");
    stage.setAttribute("aria-busy", "false");
    const page = stage.closest(".studio-page");
    if (page) page.classList.add("is-ready");
    syncControls();
    syncActions();
    syncExportChip();
  }

  function showError() {
    if (!root) return;
    const stage = stageEl(".studio-stage");
    if (!stage) return;
    hideVeil();
    stage.classList.remove("is-ready");
    stage.classList.add("has-error");
    stage.setAttribute("aria-busy", "false");
    const page = stage.closest(".studio-page");
    if (page) page.classList.remove("is-ready");
    const text = stageEl("[data-studio-error-text]");
    if (text) text.textContent = s && s.error ? s.error : "The card couldn't be drawn.";
    syncActions();
    syncExportChip();
  }

  function setStatus(text) {
    if (!root) return;
    const el = stageEl("[data-studio-live]");
    if (!el) return;
    el.textContent = text;
    clearTimeout(statusTimer);
    if (text) statusTimer = setTimeout(() => { if (el) el.textContent = ""; }, 4200);
  }

  function syncExportChip() {
    const el = stageEl("[data-studio-export]");
    if (!el) return;
    const failed = !!(s && s.error);
    const state = failed ? "error" : exportState;
    el.dataset.state = state;
    const F = VS.wordImageLayout.FORMATS[s ? s.format : "square"];
    el.textContent = state === "ready" ? "2× file ready"
      : state === "working" ? "Rendering 2×…"
      : state === "error" ? "2× unavailable"
      : `2× export · ${F.w * 2} px`;
  }

  const nextFrame = () => new Promise((resolve) => {
    let done = false;
    const go = () => { if (!done) { done = true; resolve(); } };
    requestAnimationFrame(() => requestAnimationFrame(go));
    setTimeout(go, 90);
  });

  /* The 2× file is the slow part of the studio: a full sheet is painted
     again and encoded while the main thread is busy. A modal press sheet
     tells the learner the app is working, keeps taps from firing twice,
     and gives the finished file somewhere to land. */
  function setVeilStage(stage) {
    const d = stageEl("[data-studio-veil]");
    if (!d) return;
    const F = VS.wordImageLayout.FORMATS[s ? s.format : "square"];
    const p = stage === "encode" ? 0.68 : stage === "done" ? 1 : 0.16;
    d.style.setProperty("--p", String(p));
    d.dataset.stage = stage;
    const title = d.querySelector("[data-studio-veil-title]");
    const sub = d.querySelector("[data-studio-veil-sub]");
    if (title) {
      title.textContent = stage === "encode" ? "Packing the PNG…"
        : stage === "done" ? "Ready."
        : "Painting the 2× sheet…";
    }
    if (sub) sub.textContent = `${F.w * 2} × ${F.h * 2} · PNG`;
  }

  function showVeil() {
    const d = stageEl("[data-studio-veil]");
    if (!d || typeof d.showModal !== "function") return;
    if (!d.open) {
      lastFocus = document.activeElement;
      try { d.showModal(); } catch (e) { return; }
      document.documentElement.classList.add("studio-busy");
    }
    setVeilStage("paint");
  }

  function hideVeil() {
    const d = stageEl("[data-studio-veil]");
    if (d && d.open) d.close();
    document.documentElement.classList.remove("studio-busy");
    if (lastFocus && document.contains(lastFocus) && typeof lastFocus.focus === "function") {
      try { lastFocus.focus({ preventScroll: true }); } catch (e) { /* gone */ }
    }
    lastFocus = null;
  }

  function ensureExport(stage) {
    if (!s || !s.link) return Promise.resolve(null);
    const key = currentKey();
    const chosen = {
      data: s.data, link: s.link,
      format: s.format, theme: s.theme, accent: s.accent,
    };
    if (exportBlob && exportKey === key) return Promise.resolve({ blob: exportBlob, chosen });
    if (exportPromise && exportPromiseKey === key) return exportPromise;
    /* One press at a time: a second sheet waits for the first rather
       than painting a 2160px canvas on top of it. */
    if (exportPromise) return exportPromise.then(() => ensureExport(stage));

    exportPromiseKey = key;
    exportState = "working";
    syncExportChip();
    const canvas = document.createElement("canvas");
    exportPromise = (async () => {
      if (stage) stage("paint");
      await nextFrame();
      VS.wordImageDraw.paint(canvas, chosen.data, chosen.link, chosen.format, chosen.theme, chosen.accent, 2);
      if (stage) stage("encode");
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) {
        if (s && currentKey() === key) { exportState = "error"; syncExportChip(); }
        return null;
      }
      if (s && currentKey() === key) {
        exportBlob = blob;
        exportKey = key;
        exportState = "ready";
        syncExportChip();
      }
      return { blob, chosen };
    })().catch(() => {
      if (s && currentKey() === key) { exportState = "error"; syncExportChip(); }
      return null;
    }).finally(() => {
      if (exportPromiseKey === key) { exportPromise = null; exportPromiseKey = ""; }
    });
    return exportPromise;
  }

  function exportNow(stage) {
    if (!s || !s.link) return Promise.resolve(null);
    const key = currentKey();
    if (exportBlob && exportKey === key) {
      return Promise.resolve({
        blob: exportBlob,
        chosen: { data: s.data, link: s.link, format: s.format, theme: s.theme, accent: s.accent },
      });
    }
    return ensureExport(stage);
  }

  function choose(kind, value) {
    if (!s) return;
    if (kind === "format") {
      if (!VS.wordImageLayout.FORMATS[value] || s.format === value) return;
      s.format = value;
    } else if (kind === "theme") {
      if (!VS.wordImageLayout.THEMES[value] || s.theme === value) return;
      s.theme = value;
    } else if (kind === "accent") {
      if (!VS.wordImageLayout.ACCENTS[value] || s.accent === value) return;
      s.accent = value;
    } else return;
    REMEMBER[kind] = value;
    exportBlob = null;
    exportKey = "";
    exportState = "idle";
    paintPreview();
    syncControls();
  }

  function slug(v) {
    return String(v || "word").toLowerCase().normalize("NFKD")
      .replace(/[^\w\s-]/g, "").replace(/\s+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "word";
  }

  function filename(chosen) {
    const bits = ["vocabstudy", slug(chosen.data.word), chosen.format];
    if (chosen.theme === "night") bits.push("night");
    if (chosen.accent === "ink") bits.push("ink");
    return bits.join("-") + ".png";
  }

  function save(blob, name) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  async function download() {
    if (!s || !s.ready || !s.link) {
      VS.toast("Still writing the note — one moment.");
      return;
    }
    const cached = !!(exportBlob && exportKey === currentKey());
    if (!cached) {
      showVeil();
      await nextFrame();
    }
    try {
      const out = await exportNow((stage) => setVeilStage(stage));
      if (!out) {
        hideVeil();
        VS.toast("The file couldn't be made. Try again in a moment.");
        return;
      }
      if (!cached) {
        setVeilStage("done");
        await new Promise((resolve) => setTimeout(resolve, 170));
        hideVeil();
      }
      save(out.blob, filename(out.chosen));
      VS.toast(`Saved — ${VS.wordImageLayout.FORMATS[out.chosen.format].w * 2} × ${VS.wordImageLayout.FORMATS[out.chosen.format].h * 2} PNG.`);
    } catch (e) {
      hideVeil();
      VS.toast("The file couldn't be made. Try again in a moment.");
    }
  }

  async function share() {
    if (!s || !s.ready || !s.link) {
      VS.toast("Still writing the note — one moment.");
      return;
    }
    const cached = !!(exportBlob && exportKey === currentKey());
    if (!cached) {
      showVeil();
      await nextFrame();
    }
    let out = null;
    try {
      out = await exportNow((stage) => setVeilStage(stage));
    } finally {
      hideVeil();
    }
    if (!out) {
      VS.toast("The file couldn't be made. Try again in a moment.");
      return;
    }
    const name = filename(out.chosen);
    const file = new File([out.blob], name, { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: "VocabStudy" }); return; }
      catch (e) { if (e && e.name === "AbortError") return; }
    }
    save(out.blob, name);
    VS.toast("Saved — share it from your device.");
  }

  /* ── Markup ─────────────────────────────────────────────────────── */

  const shapeChoice = (v, title, sub) => html`
    <button class="studio-choice" type="button" data-action="studio-format" data-value="${v}"
      aria-pressed="${s.format === v}">
      <span class="studio-glyph studio-glyph-${v}" aria-hidden="true"><i></i></span>
      <span class="studio-choice-copy"><b>${title}</b><small>${sub}</small></span>
      <span class="studio-choice-check" aria-hidden="true">${icon("check", "icon-sm")}</span>
    </button>`;

  const lookChoice = (v, title, sub) => html`
    <button class="studio-choice" type="button" data-action="studio-theme" data-value="${v}"
      aria-pressed="${s.theme === v}">
      <span class="studio-glyph studio-paper-${v}" aria-hidden="true"><i></i></span>
      <span class="studio-choice-copy"><b>${title}</b><small>${sub}</small></span>
      <span class="studio-choice-check" aria-hidden="true">${icon("check", "icon-sm")}</span>
    </button>`;

  const focusChoice = (v, title, color) => html`
    <button class="studio-choice" type="button" data-action="studio-accent" data-value="${v}"
      aria-pressed="${s.accent === v}">
      <span class="studio-marker${v === "ink" ? " is-ink" : ""}" style="--mark:${color}" aria-hidden="true"></span>
      <span class="studio-choice-copy"><b>${title}</b></span>
      <span class="studio-choice-check" aria-hidden="true">${icon("check", "icon-sm")}</span>
    </button>`;

  function block(title, hint, body) {
    return html`
      <section class="studio-block">
        <div class="studio-block-head"><h2>${title}</h2>${hint ? html`<p>${hint}</p>` : ""}</div>
        ${body}
      </section>`;
  }

  function studioMarkup() {
    const w = s.w;
    const F = VS.wordImageLayout.FORMATS[s.format];
    const bits = [s.data.type, s.data.ipa, s.data.level].filter(Boolean);
    const exportText = exportState === "ready" ? "2× file ready"
      : exportState === "working" ? "Rendering 2×…"
      : exportState === "error" ? "2× unavailable"
      : `2× export · ${F.w * 2} px`;
    return html`
      <div class="page studio-page view-enter">
        <header class="page-head studio-head">
          <div class="studio-head-copy">
            <h1 class="studio-title">${VS.cap(w.word)}</h1>
            ${bits.length ? html`
              <p class="studio-facts">
                ${bits.map((b, i) => html`${i ? html`<span aria-hidden="true">·</span>` : ""}<span>${b}</span>`)}
              </p>` : ""}
            <p class="studio-deck">A note for the feed — the word, what it means, and a stamp that keeps it.</p>
          </div>
          <div class="studio-head-actions">
            <a class="btn btn-quiet" href="#/?added=all">${icon("arrow-left", "icon-sm")} All words</a>
          </div>
        </header>

        <div class="studio-grid">
          <section class="studio-stage" aria-labelledby="studioPreviewTitle"
            aria-busy="${!s.ready && !s.error}">
            <div class="studio-stage-head">
              <div class="studio-stage-copy">
                <h2 id="studioPreviewTitle">Preview</h2>
                <p>Scaled for the screen. The file leaves at 2×.</p>
              </div>
              <span class="studio-chip" data-studio-size>${F.w} × ${F.h}</span>
            </div>
            <div class="studio-frame" data-studio-frame
              style="--studio-ratio:${F.ratio};--studio-ar:${F.w / F.h};--studio-w:${F.w};--studio-h:${F.h}">
              <canvas class="studio-canvas" width="${F.w}" height="${F.h}" role="img"
                aria-label="Card preview for “${w.word}”"></canvas>
              <div class="studio-loading" data-studio-loading>
                <div class="studio-loading-inner">
                  <div class="studio-sheet" aria-hidden="true">
                    <span class="studio-sheet-line is-short"></span>
                    <span class="studio-sheet-word"></span>
                    <span class="studio-sheet-line"></span>
                    <span class="studio-sheet-line is-mid"></span>
                    <span class="studio-sheet-stamp"></span>
                  </div>
                  <p>Writing the note…</p>
                  <span>Setting the type, the Arabic and the stamp</span>
                </div>
              </div>
              <div class="studio-error" data-studio-error>
                <div class="studio-error-card">
                  <span class="studio-error-mark" aria-hidden="true">${icon("image", "icon-lg")}</span>
                  <h3>The card couldn't be drawn</h3>
                  <p data-studio-error-text>${s.error || "Reload the app and try again."}</p>
                  <button class="btn btn-primary" type="button" data-action="studio-retry">Try again</button>
                </div>
              </div>
            </div>
            <div class="studio-stage-foot">
              <span class="studio-summary" data-studio-summary>${F.label} · ${THEME_NAME[s.theme]} · ${ACCENT_NAME[s.accent]}</span>
              <span class="studio-export" data-studio-export data-state="${exportState}">${exportText}</span>
            </div>
          </section>

          <aside class="studio-panel" aria-label="Card options">
            ${block("Shape", "Where it will live.", html`
              <div class="studio-choices" role="group" aria-label="Image shape">
                ${shapeChoice("square", "Square", "1:1 · feed")}
                ${shapeChoice("story", "Story", "9:16 · story")}
              </div>`)}

            ${block("Paper", "The sheet under the word.", html`
              <div class="studio-choices" role="group" aria-label="Paper">
                ${lookChoice("paper", "Daylight", "Ivory paper")}
                ${lookChoice("night", "Lamplight", "Dark paper")}
              </div>`)}

            ${block("Focus", "The one colour that is yours.", html`
              <div class="studio-choices" role="group" aria-label="Focus colour">
                ${focusChoice("highlighter", "Highlighter", "#f3cf54")}
                ${focusChoice("ink", "Ink blue", "#0f5fc8")}
              </div>`)}

            <div class="studio-actions">
              <button class="btn btn-primary btn-lg" type="button" data-action="studio-download"
                ${s.ready ? "" : "disabled"}>
                ${icon("download", "icon-sm")} <span data-studio-download-label>${s.ready ? "Download PNG" : "Writing the note…"}</span>
              </button>
              <button class="btn btn-tonal" type="button" data-action="studio-share"
                ${s.ready ? "" : "disabled"}>
                ${icon("share", "icon-sm")} <span data-studio-share-label>${s.ready ? "Share image" : "Preparing…"}</span>
              </button>
            </div>

            <div class="studio-fine">
              <p>${icon("qr", "icon-sm")}<span><b>Scan the stamp</b> to open this word with its meaning, IPA, level and Arabic.</span></p>
              <p>${icon("lock", "icon-sm")}<span>Dictionary fields only — never your notes or progress.</span></p>
            </div>
          </aside>
        </div>

        <p class="sr-only" role="status" aria-live="polite" data-studio-live></p>

        <dialog class="studio-veil" data-studio-veil tabindex="-1"
          aria-labelledby="studioVeilTitle" aria-describedby="studioVeilSub">
          <div class="studio-veil-card">
            <div class="studio-veil-sheet" aria-hidden="true"><i></i></div>
            <p class="studio-veil-title" id="studioVeilTitle" data-studio-veil-title>Painting the 2× sheet…</p>
            <p class="studio-veil-sub" id="studioVeilSub" data-studio-veil-sub>2160 × 2160 · PNG</p>
            <div class="studio-veil-bar" aria-hidden="true"><i></i></div>
            <p class="studio-veil-note">Keep this page open for a moment.</p>
          </div>
        </dialog>

        <div class="studio-dock" aria-hidden="true">
          <div class="studio-dock-inner">
            <button class="btn btn-primary" type="button" data-action="studio-download" tabindex="-1"
              ${s.ready ? "" : "disabled"}>
              ${icon("download", "icon-sm")} <span data-studio-download-label>${s.ready ? "Download PNG" : "Writing the note…"}</span>
            </button>
            <button class="btn" type="button" data-action="studio-share" tabindex="-1" aria-label="Share image"
              ${s.ready ? "" : "disabled"}>
              ${icon("share", "icon-sm")}
            </button>
          </div>
        </div>
      </div>`;
  }

  function emptyMarkup() {
    return html`
      <div class="page studio-page view-enter">
        <header class="page-head studio-head">
          <div class="studio-head-copy">
            <h1 class="studio-title">Make a card</h1>
            <p class="studio-deck">A note for the feed — the word, what it means, and a stamp that keeps it.</p>
          </div>
        </header>
        <div class="empty">
          <h2>That word isn't in your library</h2>
          <p>Open one of your words and choose <b>Card image</b> to start a card.</p>
          <div class="row empty-actions"><a class="btn btn-primary" href="#/">Go to your library</a></div>
        </div>
      </div>`;
  }

  /* ── The screen ────────────────────────────────────────────────── */

  VS.views.image = {
    title: () => (s && s.w ? `Card studio: ${VS.cap(s.w.word)}` : "Card studio"),
    start(params) {
      const id = new URLSearchParams(params.query || "").get("id") || "";
      if (s) s.token++;
      hideVeil();
      clearTimeout(statusTimer);
      s = fresh(id);
      root = null;
      exportBlob = null;
      exportKey = "";
      exportState = "idle";
      if (s.data) prepare();
    },
    render() {
      if (!s) s = fresh("");
      return s && s.w ? studioMarkup() : emptyMarkup();
    },
    mount(el) {
      root = el;
      syncControls();
      syncActions();
      const veil = stageEl("[data-studio-veil]");
      if (veil) veil.addEventListener("cancel", (event) => event.preventDefault());
      if (s && s.ready) {
        paintPreview();
        setStatus("Preview ready.");
      }
      if (s && s.error) showError();
      syncExportChip();
      watchDock();
    },
    leave() {
      if (s) s.token++;
      hideVeil();
      clearTimeout(statusTimer);
      if (dockObserver) { dockObserver.disconnect(); dockObserver = null; }
      root = null;
    },
    actions: {
      "studio-format"(el) { choose("format", el.dataset.value); },
      "studio-theme"(el) { choose("theme", el.dataset.value); },
      "studio-accent"(el) { choose("accent", el.dataset.value); },
      "studio-download"() { download(); },
      "studio-share"() { share(); },
      "studio-retry"() {
        if (!s || !s.data) return;
        hideVeil();
          s.token++;
        s.ready = false;
        s.painted = false;
        s.error = "";
        s.link = "";
        exportBlob = null;
        exportKey = "";
        exportState = "idle";
        if (root) {
          const stage = stageEl(".studio-stage");
          if (stage) {
            stage.classList.remove("is-ready", "has-error");
            stage.setAttribute("aria-busy", "true");
            const page = stage.closest(".studio-page");
            if (page) page.classList.remove("is-ready");
          }
          syncActions();
        }
        prepare();
      },
    },
  };

  /* The card is a screen of its own now, so the word card must close before
     the address changes: a native <dialog> would otherwise stay in the top
     layer over the studio. */
  VS.openWordImage = (id) => {
    if (VS.closeWordCard) VS.closeWordCard();
    location.hash = "#/image?id=" + encodeURIComponent(id);
  };

  VS.actions = VS.actions || {};
  VS.actions["word-image"] = (el) => VS.openWordImage(el.dataset.id);
})();
