/* views/import-text.js — From text for Add words: paste a paragraph, tap
   the words you don't know, each keeps the sentence it came from.
   Split from views/import.js in the 2026-12-09 reorganization; the session
   object (st) and the field helper stay in import.js and are reached via
   VS._importState()/_importField(). */
(function () {
  "use strict";
  const { html, icon } = VS;
  const st = VS._importState();
  const field = (...a) => VS._importField(...a);

  function tokens(text) {
    const out = [];
    const re = /[A-Za-z][A-Za-z'’-]*[A-Za-z]|[A-Za-z]/g;
    let last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) out.push({ text: text.slice(last, m.index) });
      out.push({ text: m[0], word: true, at: m.index });
      last = m.index + m[0].length;
    }
    if (last < text.length) out.push({ text: text.slice(last) });
    return out;
  }

  /** The sentence around a position in a text: the context a word is kept with. */
  function sentenceAt(text, at) {
    const start = Math.max(text.lastIndexOf(". ", at), text.lastIndexOf("? ", at), text.lastIndexOf("! ", at), text.lastIndexOf("\n", at));
    const ends = [". ", "? ", "! ", "\n"].map((e) => text.indexOf(e, at)).filter((i) => i >= 0);
    const end = ends.length ? Math.min(...ends) + 1 : text.length;
    return text.slice(start < 0 ? 0 : start + 1, end).replace(/\s+/g, " ").trim().slice(0, 300);
  }

  /* ── From-text draft (decision 13) ────────────────────────────────
     Shape only here; whether a picked index still names a word is
     decided against tokens(text) in _collectDraftApply, so a draft
     whose text changed loses the picks, never the text. */
  const isPlainObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  function validateCollectData(data) {
    if (!isPlainObj(data) || typeof data.text !== "string") return false;
    const seen = new Set(), picked = [];
    (Array.isArray(data.picked) ? data.picked.slice(0, 5000) : []).forEach((v) => {
      const n = Number(v);
      if (Number.isInteger(n) && n >= 0 && !seen.has(n)) { seen.add(n); picked.push(n); }
    });
    return {
      text: data.text.slice(0, 50000),
      source: typeof data.source === "string" ? data.source.slice(0, 300) : "",
      picked, join: data.join === true,
    };
  }
  function collectDraftData() {
    return {
      text: String(st.collect.text || ""), source: String(st.collect.source || ""),
      picked: [...st.collect.picked].sort((a, b) => a - b), join: st.collect.join === true,
    };
  }
  /** Apply a restored draft; returns the applied data, or false. Bad indices drop. */
  function _collectDraftApply(data) {
    const v = validateCollectData(data);
    if (!v || !v.text) return false;
    const list = tokens(v.text);
    const picked = v.picked.filter((i) => list[i] && list[i].word);
    st.collect.text = v.text;
    st.collect.source = v.source;
    st.collect.picked = new Set(picked);
    st.collect.join = v.join;
    st.collect.done = "";
    if (picked.length) definitionPicked();
    return { text: v.text, source: v.source, picked, join: v.join };
  }

  /* "ran out of" → "run out of": a phrase is learned in its base form. (Single
     words are turned into their base by auto-fill, which can ask a dictionary.) */
  let pastToBase = null;
  function baseOfPhrase(text) {
    const parts = text.split(" ");
    if (parts.length < 2) return text;
    if (!pastToBase) {
      pastToBase = {};
      Object.entries(VS.IRREGULAR).forEach(([base, forms]) => forms.forEach((f) => { if (f !== base) pastToBase[f] = base; }));
    }
    const first = parts[0].toLowerCase();
    const base = pastToBase[first] || (/[^aeiou]ied$/.test(first) ? first.slice(0, -3) + "y" : "");
    return base ? [base].concat(parts.slice(1)).join(" ") : text;
  }

  /** Picked words; neighbours become one phrase ("run" + "out" + "of" → "run out of"). */
  /** Are two picked words next to each other (only a space or hyphen between)? */
  function adjacentPicks() {
    const list = tokens(st.collect.text);
    return [...st.collect.picked].some((i) => st.collect.picked.has(i + 2) && list[i + 1] && /^[\s-]{1,2}$/.test(list[i + 1].text));
  }

  function pickedPhrases() {
    const c = st.collect;
    const list = tokens(c.text);
    const out = [];
    let cur = null;
    list.forEach((t, i) => {
      if (t.word && c.picked.has(i)) {
        // Neighbours become one phrase only when the learner asks ("Join…"): two unknown words side by side stay two.
        if (cur && !c.join) { out.push(cur); cur = null; }
        if (cur) cur.text += cur.gap + t.text; else cur = { text: t.text, at: t.at };
        cur.gap = "";
      } else if (!t.word && cur && /^[\s-]+$/.test(t.text) && t.text.length <= 2) {
        cur.gap = t.text.includes("-") ? "-" : " ";
      } else if (cur) { out.push(cur); cur = null; }
    });
    if (cur) out.push(cur);
    return out.map((p) => ({ word: baseOfPhrase(p.text), context: sentenceAt(c.text, p.at) }));
  }

  /* The English definition of each picked word, before it is added: the
     first sense's definition, cached for the visit in `defs`. Words already
     in the library show the definition (or sense) they have. The first
     sense's Arabic is cached beside it in `arabicData` as silent data only —
     views/import.js collect-save reads it via `pickedArabic()` to tell a
     genuinely new meaning from one already kept, and to carry it into the
     word's data; it is never shown here. */
  const defs = {};
  const arabicData = {};   // silent Arabic data for import.js (see above); never rendered
  const pickedArabic = (word) => arabicData[word] || "";
  async function definitionPicked() {
    if (!VS.autofill.enabled() || !navigator.onLine) return;
    const seen = new Set(), todo = [];
    pickedPhrases().forEach((p) => {
      if (seen.has(p.word) || p.word in defs || VS.findWord(p.word)) return;
      seen.add(p.word); todo.push(p);
    });
    if (!todo.length) return;
    todo.forEach((p) => { defs[p.word] = ""; arabicData[p.word] = ""; });
    for (const p of todo) {
      try {
        const senses = await VS.autofill.senses(p.word, p.context);
        const m = (senses || [])[0] || {};
        defs[p.word] = m.definition || "";
        arabicData[p.word] = m.arabic || "";
      } catch (e) { delete defs[p.word]; delete arabicData[p.word]; }
    }
    const chips = VS.$(".collect-chips");
    if (chips) chips.outerHTML = String(chipsMarkup(pickedPhrases()));
  }
  const chipsMarkup = (phrases) => html`<p class="row collect-chips">${phrases.map((p) => {
    const known = VS.findWord(p.word);
    const def = known ? (known.definition || known.sense) : defs[p.word];
    return html`<span class="${known ? "collect-chip is-known" : "collect-chip"}"><b lang="en">${p.word}</b>${def ? html`<span class="collect-chip-def">${def}</span>` : ""}</span>`;
  })}</p>`;

  function collectPick() {
    const c = st.collect;
    const list = tokens(c.text);
    if (!list.some((t) => t.word)) return "";
    const phrases = pickedPhrases();
    return html`
      <p class="collect-text" lang="en">${list.map((t, i) => {
        if (!t.word) return i > 0 && list[i - 1].word ? t.text.replace(/^[^\s]+/, "") : t.text;   // its leading punctuation went with the word before
        // A word keeps the punctuation right after it ("sick.") on its line.
        const tail = ((list[i + 1] && !list[i + 1].word && list[i + 1].text.match(/^[^\s]+/)) || [""])[0];
        return html`<span class="tok-wrap"><button type="button" class="${VS.findWord(t.text) ? "tok is-known" : "tok"}" data-action="collect-tok" data-i="${i}" aria-pressed="${c.picked.has(i)}">${t.text}</button>${tail}</span>`;
      })}</p>
      ${adjacentPicks() ? html`<label class="check collect-join"><input type="checkbox" data-collect-join ${st.collect.join ? VS.raw("checked") : ""}>
        <span>Join words next to each other into one phrase</span></label>` : ""}
      ${list.some((t) => t.word && VS.findWord(t.text)) ? html`<p class="hint">Dotted words are already in your library.</p>` : ""}
      ${phrases.length ? html`
        <div class="collect-picked">
          ${chipsMarkup(phrases)}
          <label class="form-field"><span>Where you met it (optional)</span>
            <input dir="auto" id="collectSource" value="${c.source}" placeholder="A series, an article, an email…" autocomplete="off"></label>
          <div class="row">
            <button class="btn btn-primary btn-lg" type="button" data-action="collect-save">${icon("plus", "icon-sm")}
              Add ${VS.plural(phrases.filter((p) => !VS.findWord(p.word)).length, "word")}</button>
            <button class="btn btn-quiet" type="button" data-action="collect-clear">Clear picks</button>
          </div>
        </div>` : ""}`;
  }

  /* On a computer: a bookmark that sends the selected words of any page here. */
  function bookmarklet() {
    const app = location.origin + VS.cleanPath();
    if (!/^https?:/.test(app)) return "";
    const code = "javascript:(function(){var g=getSelection(),s=String(g).trim(),n=g.anchorNode,e=n&&(n.nodeType===1?n:n.parentElement),"
      + "b=e&&e.closest('p,li,td,blockquote,h1,h2,h3,span,div'),c=b?b.innerText.trim().slice(0,600):'';"
      + "window.open('" + app + "?share-text='+encodeURIComponent(s)+'&share-context='+encodeURIComponent(c)"
      + "+'&share-title='+encodeURIComponent(document.title)+'&share-url='+encodeURIComponent(location.href),'volish');})()";
    return html`
      <details class="capture-help">
        <summary>${icon("bulb", "icon-sm")} Add words from any website, in one tap</summary>
        <p><b>On a phone:</b> install VOLISH (Settings → Install), then select a word in Chrome or any app and tap <b>Share → VOLISH</b>.</p>
        <p><b>On a computer:</b> drag this button to your bookmarks bar. Select a word on any page — an article, YouTube subtitles, an email — and click it.</p>
        <p><a class="btn btn-tonal bookmarklet" href="${VS.raw(VS.escape(code))}" draggable="true" data-action="bookmarklet-tip">${icon("plus", "icon-sm")} Add to VOLISH</a></p>
      </details>`;
  }

  function textTab() {
    const c = st.collect;
    return html`
      <label class="form-field"><span class="sr-only">English text</span>
        <textarea dir="auto" id="collectText" class="collect-input" rows="${c.text ? 2 : 4}" spellcheck="false" lang="en" placeholder="Paste or type some English here">${c.text}</textarea></label>
      ${c.source ? html`<p class="hint">From <span ${VS.isArabicTyping(c.source) ? VS.raw('lang="ar" dir="rtl"') : ""}>${c.source}</span></p>` : ""}
      <div id="collectPick">${collectPick()}</div>
      ${c.done ? html`<p class="import-done" role="status">${icon("check", "icon-sm")} ${c.done} <a href="#/new/cards">Learn them</a></p>` : ""}
      ${matchMedia("(min-width: 600px)").matches ? bookmarklet() : ""}`;
  }

  /* Text shared to the app (core: VS.capture, read at start-up in app.js):
     a word or two goes to "Type" with its sentence; more goes to "From text". */

  VS.importText = { tokens, sentenceAt, textTab, collectPick, definitionPicked, pickedPhrases, defs, pickedArabic,
                    validateCollectData, _collectDraftApply, collectDraftData };
})();
