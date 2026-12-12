/* views/shared.js — UI pieces used by more than one screen.
   Each function returns markup built with VS.html (always escaped).
   If two screens need the same piece, it belongs here — never copied.
   Word Edit and the quick AI panel keep per-word drafts in VS.draft
   (core/sessions.js); an edit draft restores only against a word that
   still matches the fingerprint taken when Edit opened. */
(function () {
  "use strict";
  const { html, icon } = VS;

  /** "2026-11-18" → "in 3 days" / "today" / "tomorrow" */
  function whenText(date) {
    const days = Math.round((new Date(date + "T12:00:00") - new Date(VS.todayKey() + "T12:00:00")) / 864e5);
    if (days <= 0) return "today";
    if (days === 1) return "tomorrow";
    return "in " + days + " days";
  }

  /* Edit / delete your own words (global actions, so they work in every list). */
  const EDIT_FIELDS = [["word", "Word"], ["sense", "Sense (to tell two meanings apart)"], ["arabic", "Arabic"],
                       ["definition", "Definition"], ["example", "Example"],
                       ["type", "Type"], ["level", "Level"], ["ipa", "IPA"],
                       ["tags", "Tags"], ["synonyms", "Similar words"], ["antonyms", "Opposite words"],
                       ["goes", "Goes with (word partners)"], ["memory", "Memory hook"],
                       ["context", "Where you met it (the sentence)"], ["source", "Source (a series, a book, work…)"]];
  const LONG_FIELDS = ["definition", "example", "context", "memory"];
  const LIST_FIELDS = ["tags", "synonyms", "antonyms", "goes"];       // edited as "a, b, c"
  const MISTAKE_FIELDS = [["mistakeWrong", "Wrong", "What a learner may say or write"],
                          ["mistakeRight", "Right", "What a native speaker says"],
                          ["mistakeWhy", "Why", "One short line — the rule, in English"]];
  /* Per-word drafts (session persistence, decisions 14–15): an unfinished
     Edit or a pasted quick-AI answer survives a refresh or a closed card,
     held in VS.draft only. An edit draft restores only while the word
     still matches the fingerprint taken when Edit opened (base); save,
     cancel, delete and a quick AI update clear the drafts they supersede.
     The card itself is never auto-reopened — the draft waits inside it. */
  const EDIT_DRAFT_FIELDS = EDIT_FIELDS.map(([k]) => k).concat(MISTAKE_FIELDS.map(([k]) => k));
  let editWordId = null, editBase = "";   // the word whose Edit form is open, and its fingerprint then
  const editDraftKey = (id) => "wordEditDraft:" + id;
  const wordAiDraftKey = (id) => "wordAiDraft:" + id;
  const isPlainObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  /* The live word as the Edit form shows it (lists joined, the mistake
     trio spelled out), in a fixed field order — the base a draft is
     checked against, so any later change to the word invalidates it. */
  function editFingerprint(w) {
    if (!w) return "";
    const pick = {};
    EDIT_FIELDS.forEach(([k]) => {
      pick[k] = LIST_FIELDS.includes(k)
        ? (Array.isArray(w[k]) ? w[k].join(", ") : String(w[k] || ""))
        : String(w[k] || "");
    });
    pick.mistakeWrong = (w.mistake && w.mistake.wrong) || "";
    pick.mistakeRight = (w.mistake && w.mistake.right) || "";
    pick.mistakeWhy = (w.mistake && w.mistake.why) || "";
    return JSON.stringify(pick);
  }
  /* What the form holds right now — the same fields word-save collects,
     mistake trio included. */
  function collectEditDraftFields(form) {
    const fields = {};
    EDIT_DRAFT_FIELDS.forEach((k) => {
      const el = form && form.elements && form.elements[k];
      fields[k] = el ? String(el.value || "") : "";
    });
    return fields;
  }
  function saveEditDraft(form) {
    if (!VS.draft || !form) return;
    const id = String((form.dataset && form.dataset.editId) || editWordId || "");
    if (!id) return;
    const key = editDraftKey(id);
    VS.draft.touch(key);
    const ai = form.querySelector && form.querySelector("[data-ai-answer]");
    VS.draft.set(key, {
      id,
      fields: collectEditDraftFields(form),
      aiAnswer: ai ? String(ai.value || "") : "",
      base: editWordId === id && editBase ? editBase : editFingerprint(VS.byId && VS.byId[id]),
    });
  }
  function delEditDraft(id) { if (VS.draft && id) VS.draft.del(editDraftKey(id)); }
  function delWordAiDraft(id) { if (VS.draft && id) VS.draft.del(wordAiDraftKey(id)); }
  function delWordDrafts(id) { delEditDraft(id); delWordAiDraft(id); }
  /* A draft is usable only for the word it describes, unchanged since
     Edit opened: any other shape refuses (VS.draft then deletes it).
     Field text is capped at 2000 chars; a field the draft does not
     carry restores as "". */
  function validateEditDraft(data) {
    if (!isPlainObj(data) || typeof data.id !== "string" || !data.id) return false;
    if (!isPlainObj(data.fields)) return false;
    if (typeof data.base !== "string" || !data.base) return false;
    const live = VS.byId && VS.byId[data.id];
    if (!live || data.base !== editFingerprint(live)) return false;
    const fields = {};
    for (const k of EDIT_DRAFT_FIELDS) {
      const v = data.fields[k];
      if (v === undefined || v === null) fields[k] = "";
      else if (typeof v === "string") fields[k] = v.slice(0, 2000);
      else if (typeof v === "number") fields[k] = String(v).slice(0, 2000);
      else return false;
    }
    if (data.aiAnswer !== undefined && data.aiAnswer !== null && typeof data.aiAnswer !== "string") return false;
    return { id: data.id, fields, aiAnswer: String(data.aiAnswer || "").slice(0, 20000), base: data.base };
  }
  function validateWordAiDraft(data) {
    if (!isPlainObj(data) || typeof data.id !== "string" || !data.id) return false;
    if (typeof data.answer !== "string") return false;
    if (!VS.byId || !VS.byId[data.id]) return false;
    return { id: data.id, answer: data.answer.slice(0, 20000) };
  }
  /* Restore a saved Edit into the already-open form: patch values only
     (no re-render — scroll and focus stay put), and only while this card
     still shows this word's Edit form. load() resolves null when typing
     beat it; the fingerprint check runs inside validateEditDraft. */
  function loadEditDraft(id) {
    if (!VS.draft || !id) return;
    const key = editDraftKey(id);
    VS.draft.load(key, validateEditDraft).then((data) => {
      if (!data || VS.draft.wasTouched(key)) return;
      if (String(cardId) !== String(id) || editWordId !== String(id)) return;
      const root = cardEl();
      const form = root && root.querySelector("form.word-edit");
      if (!form || !form.dataset || String(form.dataset.editId) !== String(id)) return;
      EDIT_DRAFT_FIELDS.forEach((k) => {
        const el = form.elements && form.elements[k];
        if (el) el.value = data.fields[k] || "";
      });
      const ai = form.querySelector && form.querySelector("[data-ai-answer]");
      if (ai) {
        ai.value = data.aiAnswer || "";
        refreshAiFillStatus(form, ai);
      }
    });
  }
  /* The quick panel's pasted answer, restored the same way: only into
     the still-open panel for this word, refreshing its status line —
     nothing reaches the word until Update word is pressed. */
  function loadWordAiDraft(id) {
    if (!VS.draft || !id) return;
    const key = wordAiDraftKey(id);
    VS.draft.load(key, validateWordAiDraft).then((data) => {
      if (!data || VS.draft.wasTouched(key)) return;
      if (String(cardId) !== String(id)) return;
      const root = cardEl();
      const panel = root && root.querySelector(".word-ai");
      const box = panel && panel.querySelector("[data-ai-quick]");
      const btn = panel && panel.querySelector('[data-action="word-ai-apply"]');
      if (!box || !btn || String(btn.dataset.id) !== String(id)) return;
      box.value = data.answer || "";
      const { labels } = VS.aiQuickChanges(VS.parseAiWord(box.value, { deriveSense: false }));
      VS.aiQuickStatus(panel, labels, !!box.value.trim());
    });
  }
  VS.actions = VS.actions || {};
  VS.actions["word-open"] = (el) => VS.openWordCard(el.dataset.id, { opener: el });
  // One home for leaving a word: VS.closeWordCard backOr's to wherever the
  // learner came from (the Back row and the card head's X both land here).
  VS.actions["word-close"] = () => VS.closeWordCard();
  VS.actions["word-edit"] = (el) => {
    const w = VS.byId[el.dataset.id];
    const body = el.closest(".word-card-body");
    if (!w || !body) return;
    clearCardNote();
    // The draft baseline is the word as it stands now, before any typing.
    editWordId = String(w.id);
    editBase = editFingerprint(w);
    body.innerHTML = String(html`
      <div class="word-edit-wrap">
        <div class="word-edit-head">
          <h1 id="wordCardTitle" tabindex="-1">Edit <span lang="en">“${VS.cap(w.word)}”</span></h1>
          <p class="hint">Nothing changes until you press Save.</p>
        </div>
        <form class="word-edit" data-edit-id="${w.id}">
          ${VS.aiFill({ action: "ai-copy", id: w.id, paste: "data-ai-answer", done: "Save changes", wide: true })}
          ${EDIT_FIELDS.map(([k, label]) => html`
            <label class="form-field ${LONG_FIELDS.includes(k) ? "is-wide" : ""}"><span>${label}</span>
              ${k === "type" ? html`<select name="type">${VS.importer.TYPES.map((t) => html`<option ${t === w.type ? VS.raw("selected") : ""}>${t}</option>`)}</select>`
                : k === "level" ? html`<select name="level"><option value="">—</option>${VS.importer.LEVELS.map((l) => html`<option ${l === w.level ? VS.raw("selected") : ""}>${l}</option>`)}</select>`
                : k === "tags" ? html`<input dir="auto" name="tags" value="${w.tags.join(", ")}" placeholder="IELTS, work" list="tagList">`
                : k === "synonyms" ? html`<input dir="auto" name="synonyms" value="${w.synonyms.join(", ")}" placeholder="delay, put off">`
                : k === "antonyms" ? html`<input dir="auto" name="antonyms" value="${w.antonyms.join(", ")}" placeholder="hurry, rush">`
                : k === "goes" ? html`<input dir="auto" name="goes" value="${w.goes.join(", ")}" placeholder="heavy rain, light rain">`
                : LONG_FIELDS.includes(k) ? html`<textarea name="${k}" rows="2" dir="auto" ${k === "memory" ? VS.raw('placeholder="A short memory hook in English"') : ""}>${w[k] || ""}</textarea>`
                : html`<input name="${k}" value="${w[k] || ""}" ${k === "arabic" ? VS.raw('lang="ar" dir="rtl"') : ""}>`}
            </label>`)}
          <fieldset class="word-edit-mistake is-wide">
            <legend>Mistake to avoid <span class="hint">— optional; the AI often writes one</span></legend>
            <div class="word-edit-mistake-grid">
              ${MISTAKE_FIELDS.map(([k, label, hint], i) => html`
                <label class="form-field ${i === 2 ? "is-wide" : ""}"><span>${label}</span>
                  <input name="${k}" dir="auto" value="${(w.mistake && w.mistake[k === "mistakeWrong" ? "wrong" : k === "mistakeRight" ? "right" : "why"]) || ""}" placeholder="${hint}"></label>`)}
            </div>
          </fieldset>
          ${VS.ui.tagList()}
          ${VS.autofill.enabled() ? html`<div class="sense-pick is-wide">
            <button class="btn btn-tonal" type="button" data-action="word-senses" data-id="${w.id}">${icon("book", "icon-sm")} Other meanings</button>
            <div class="sense-list" aria-live="polite"></div>
          </div>` : ""}
          <div class="row is-wide">
            <button class="btn btn-primary" type="button" data-action="word-save" data-id="${w.id}">Save changes</button>
            <button class="btn btn-quiet" type="button" data-action="word-cancel" data-id="${w.id}">Cancel</button>
          </div>
        </form>
      </div>`);
    // The Edit button just vanished: keep the keyboard at the form's heading, not on <body>.
    const head = body.querySelector(".word-edit-head h1, .word-edit-head h2");
    if (head) head.focus({ preventScroll: true });
    loadEditDraft(w.id);
  };
  /* ── Fill it in with AI (no key, no account) ──────────────────────
     The learner copies a prompt into any AI chat and pastes the answer
     back. We read "key: value" lines (or JSON), keep only fields that pass
     the same checks as typing, and fill the form — nothing is saved until
     they press Save. */
  /**
   * "Fill it in with AI" — one component for Add word and Edit word.
   *   ① Copy the prompt (the button says "Copied" for a moment)
   *   ② Paste the AI's answer → the fields fill in
   * A result line says what filled in; nothing is saved until the learner's own button.
   */
  /**
   * Copy text the reliable way: the Clipboard API when the browser allows it,
   * the old selection trick when it doesn't, and an honest manual sheet when
   * both are blocked. Nothing is ever written into the learner's answer box.
   */
  VS.copyText = async function (text) {
    const value = String(text == null ? "" : text);
    if (!value) return false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(value);
        return true;
      }
    } catch (e) { /* permission denied, insecure context, or an old browser */ }
    try {
      const box = document.createElement("textarea");
      box.value = value;
      box.setAttribute("readonly", "");
      box.style.cssText = "position:fixed;top:0;left:-9999px;width:1px;height:1px;opacity:0";
      document.body.appendChild(box);
      box.focus();
      box.select();
      box.setSelectionRange(0, value.length);
      const ok = document.execCommand("copy");
      box.remove();
      return !!ok;
    } catch (e) {
      return false;
    }
  };

  /** The calm last resort: show the prompt, already selected, and let the learner copy it. */
  VS.copySheet = function (text, title) {
    let dlg = document.getElementById("copySheet");
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.id = "copySheet";
      dlg.className = "sheet copy-sheet";
      dlg.setAttribute("aria-labelledby", "copyTitle");
      dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
      document.body.appendChild(dlg);
    }
    dlg.innerHTML = String(html`
      <div class="sheet-head"><h2 id="copyTitle">${title || "Copy the prompt"}</h2>
        <button class="icon-btn" type="button" data-action="copy-close" aria-label="Close">${icon("x")}</button></div>
      <div class="sheet-body copy-sheet-body">
        <p class="hint">Your browser didn't let the button copy it. The text is selected already — press <kbd>Ctrl</kbd>+<kbd>C</kbd> (or <kbd>⌘</kbd>+<kbd>C</kbd> on a Mac), or long-press it and choose Copy.</p>
        <textarea class="copy-text" readonly rows="8" dir="auto" aria-label="The text to copy"></textarea>
        <div class="row">
          <button class="btn btn-tonal" type="button" data-action="copy-retry">${icon("copy", "icon-sm")} Try again</button>
          <button class="btn btn-quiet" type="button" data-action="copy-close">Close</button>
        </div>
      </div>`);
    const box = dlg.querySelector(".copy-text");
    box.value = String(text == null ? "" : text);
    if (!dlg.open) dlg.showModal();
    requestAnimationFrame(() => {
      box.focus({ preventScroll: true });
      box.select();
      box.setSelectionRange(0, box.value.length);
    });
  };

  /** One decision for every copy button: copy, say so, or show the manual sheet. */
  VS.copyWithFeedback = async function (text, btn, title) {
    const ok = await VS.copyText(text);
    if (ok) { VS.aiCopied(btn); return true; }
    VS.copySheet(text, title);
    return false;
  };

  /* ── Share the app itself ───────────────────────────────────────
     A learner's own Arabic, not a translated slogan. Seven ways of saying
     the same simple thing, so the message sounds like the person sending it;
     every dialect in the app maps to one of them. The link is always the
     public app; nothing about the learner travels with it. */
  const APP_SHARE_URL = "https://volish.nagdista.com/";
  const APP_SHARE_AR = {
    msa: "إذا كنت تتعلم الإنجليزية، جرّب فوليش. تطبيق مجاني يحفظ الكلمات التي تصادفك، ويعيدها إليك في الأيام التي تحتاجها. بلا حساب، ويعمل بلا إنترنت. جرّبه من هنا:",
    eg: "لو بتتعلم إنجليزي، جرّب فوليش. مجاني، من غير حساب، وبيشتغل من غير نت. بيحفظ الكلمات اللي بتقابلك، ويرجّعهالك في الأيام اللي بتنساها. جرّبه من هنا:",
    gulf: "إذا تتعلم إنجليزي، جرّب فوليش. مجاني، بدون حساب، ويشتغل بدون إنترنت. يحفظ الكلمات اللي تقابلك، ويرجّعها لك في الأيام اللي تحتاجها. جرّبه من هنا:",
    lev: "إذا عم تتعلم إنجليزي، جرّب فوليش. مجاني، بلا حساب، وبيشتغل بلا إنترنت. بيحفظ الكلمات اللي بتقابلك، وبيارجعلك ياها بالأيام اللي بتنساها. جرّبه من هنا:",
    iq: "إذا تتعلم إنجليزي، جرّب فوليش. مجاني، بلا حساب، ويشتغل بلا إنترنت. يحفظ الكلمات اللي تصادفك، ويرجّعها لك بالأيام اللي تحتاجها. جرّبه من هنا:",
    sd: "إذا بتتعلم إنجليزي، جرّب فوليش. مجاني، بدون حساب، وبيشتغل بدون إنترنت. بيحفظ الكلمات اللي بتقابلك، ويرجّعها ليك في الأيام اللي بتنساها. جرّبه من هنا:",
    mag: "إذا راك تتعلم إنجليزي، جرّب فوليش. مجاني، بلا حساب، ويخدم بلا إنترنت. يحفظ الكلمات اللي تلاقيها، ويرجّعها لك في الأيام اللي تحتاجها. جرّبه من هنا:",
  };
  const APP_SHARE_REGION = {
    eg: "eg",
    sa: "gulf", ae: "gulf", kw: "gulf", qa: "gulf", bh: "gulf", om: "gulf", ye: "gulf",
    iq: "iq",
    sy: "lev", lb: "lev", jo: "lev", ps: "lev",
    sd: "sd",
    ly: "mag", tn: "mag", dz: "mag", ma: "mag",
    mr: "msa", so: "msa", dj: "msa", km: "msa",   // these are taught in simple MSA
  };
  /** The message the learner sends: their dialect, one breath, the link. */
  VS.appShare = function () {
    const d = VS.myDialect();
    const key = APP_SHARE_REGION[(d && d[0]) || "msa"] || "msa";
    const body = APP_SHARE_AR[key];
    return { body, text: body + " " + APP_SHARE_URL, url: APP_SHARE_URL, dialect: d };
  };
  /** A plain link for one channel; the URL is always the app, never the learner. */
  VS.appShareLink = function (channel) {
    const s = VS.appShare();
    const enc = encodeURIComponent;
    if (channel === "whatsapp") return "https://wa.me/?text=" + enc(s.text);
    if (channel === "telegram") return "https://t.me/share/url?url=" + enc(s.url) + "&text=" + enc(s.body);
    if (channel === "x") return "https://twitter.com/intent/tweet?text=" + enc(s.body) + "&url=" + enc(s.url);
    if (channel === "facebook") return "https://www.facebook.com/sharer/sharer.php?u=" + enc(s.url) + "&quote=" + enc(s.body);
    if (channel === "linkedin") return "https://www.linkedin.com/sharing/share-offsite/?url=" + enc(s.url);
    if (channel === "email") return "mailto:?subject=" + enc("فوليش — تعلّم الإنجليزية كلمة كلمة") + "&body=" + enc(s.text);
    if (channel === "sms") return "sms:?&body=" + enc(s.text);
    return s.url;
  };

  /** The sheet: the message in the learner's Arabic, then every way to send it. */
  VS.openAppShare = function () {
    let dlg = document.getElementById("appShare");
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.id = "appShare";
      dlg.className = "sheet app-share-sheet";
      dlg.setAttribute("aria-labelledby", "appShareTitle");
      dlg.addEventListener("click", (e) => {
        if (e.target === dlg) dlg.close();
        if (e.target.closest("[data-app-share]")) setTimeout(() => dlg.close(), 80);
      });
      document.body.appendChild(dlg);
    }
    const s = VS.appShare();
    const channels = [
      ["whatsapp", "WhatsApp", "whatsapp"],
      ["telegram", "Telegram", "telegram"],
      ["x", "X", "xbrand"],
      ["facebook", "Facebook", "facebook"],
      ["linkedin", "LinkedIn", "linkedin"],
      ["email", "Email", "mail"],
      ["sms", "SMS", "chat"],
    ];
    dlg.innerHTML = String(html`
      <div class="sheet-head"><h2 id="appShareTitle">Share VOLISH</h2>
        <button class="icon-btn" type="button" data-action="app-share-close" aria-label="Close">${icon("x")}</button></div>
      <div class="sheet-body app-share-body">
        <p class="hint">Send it to a friend in your own Arabic — the message is written the way you speak.</p>
        <blockquote class="app-share-preview" lang="ar" dir="rtl">${s.body}
          <bdi class="app-share-url" dir="ltr">${s.url}</bdi></blockquote>
        ${navigator.share ? html`<button class="btn btn-primary btn-lg app-share-native" type="button" data-action="app-share-native">
          ${icon("share", "icon-sm")} Share with the apps on this phone</button>` : ""}
        <div class="app-share-grid" role="group" aria-label="Send on another app">
          ${channels.map(([ch, label, ico]) => html`<a class="app-share-channel is-${ch}" data-app-share href="${VS.appShareLink(ch)}"
            ${ch === "email" || ch === "sms" ? "" : VS.raw('target="_blank" rel="noopener"')}>${icon(ico)}<span>${label}</span></a>`)}
        </div>
        <div class="app-share-copy-row">
          <button class="btn btn-tonal" type="button" data-action="app-share-copy">${icon("copy", "icon-sm")} Copy the message</button>
          <button class="btn btn-quiet" type="button" data-action="app-share-link">${icon("link", "icon-sm")} Copy the link</button>
        </div>
        <p class="hint app-share-community"><a href="${VS.COMMUNITY_URL}" target="_blank" rel="noopener">${icon("whatsapp", "icon-sm")} Join the VOLISH community</a></p>
        <p class="hint app-share-free">Free, no account, and it works offline. The link is only the app — nothing about you.</p>
      </div>`);
    if (!dlg.open) dlg.showModal();
  };
  VS.actions["app-share-close"] = () => { const dlg = document.getElementById("appShare"); if (dlg) dlg.close(); };
  VS.actions["app-share-native"] = async () => {
    const s = VS.appShare();
    try {
      await navigator.share({ title: "VOLISH", text: s.text, url: s.url });
      VS.actions["app-share-close"]();
    } catch (e) {
      if (e && e.name === "AbortError") return;
      VS.copySheet(s.text, "Share VOLISH");
    }
  };
  VS.actions["app-share-copy"] = async () => {
    const s = VS.appShare();
    if (await VS.copyText(s.text)) VS.toast("Message copied — paste it in any app.");
    else VS.copySheet(s.text, "Share VOLISH");
  };
  VS.actions["app-share-link"] = async () => {
    const s = VS.appShare();
    if (await VS.copyText(s.url)) VS.toast("Link copied.");
    else VS.copySheet(s.url, "The link");
  };

  /**
   * Opens ChatGPT or Claude in a new tab with the prompt already typed.
   * The clipboard write starts while the click still has focus, and the tab
   * opens in the same turn (awaiting first would lose the tap and let a popup
   * blocker eat it). The manual sheet is only for the one case that needs it:
   * a prompt too long for the URL whose copy also failed. A prompt that is
   * already in the chat never hides behind a "Your prompt" dialog.
   */
  VS.aiOpen = (to, text) => {
    const base = to === "claude" ? "https://claude.ai/new" : "https://chatgpt.com/";
    /* Measure the URL as sent, not the raw text: Arabic prompts triple in
       length once percent-encoded, and a prompt judged "fitting" on raw
       characters could arrive truncated by the chat's own URL cap with no
       copy fallback. Over the limit, the copy path below takes over. */
    const fits = (base + "?q=" + encodeURIComponent(text)).length < 6000;
    const url = fits ? base + "?q=" + encodeURIComponent(text) : base;
    let copying = null;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) copying = navigator.clipboard.writeText(text);
    } catch (e) { /* an old browser: the URL still carries the prompt */ }
    const win = window.open(url, "_blank");
    if (win) win.opener = null;
    const copied = (ok) => {
      if (!win) {
        if (ok) VS.toast("Your browser blocked the new tab — the prompt is copied. Open the chat and paste it.");
        else VS.copySheet(text, "Your prompt");
        return;
      }
      if (fits) return;                                  // the prompt is in the chat: nothing else to say
      if (ok) VS.toast("The prompt is long, so it's copied too — paste it in the chat.");
      else VS.copySheet(text, "Your prompt");
    };
    if (fits && win) {
      if (copying) copying.catch(() => {});         // a blocked copy is harmless here
      VS.toast("Opened with your prompt — send it, then paste the answer back here.");
      return;
    }
    if (copying) copying.then(copied, () => copied(false));
    else copied(false);
  };
  /**
   * The three ways to ask an AI — one row everywhere (Add words with AI and
   * the "Fill it in with AI" panel): ChatGPT, Claude and Copy. On a phone
   * they stack in two balanced rows; on a computer they sit side by side.
   */
  VS.aiAsk = ({ openAction, copyAction, id, disabled, title }) => {
    const more = id ? VS.raw(' data-id="' + VS.escape(id) + '"') : "";
    const off = disabled ? VS.raw(" disabled") : "";
    const t = (fallback) => title || fallback;
    return html`
      <div class="ai-ask" role="group" aria-label="Ask an AI">
        <button class="btn ai-provider is-chatgpt" type="button" data-action="${openAction}" data-to="chatgpt"${more}${off} title="${t("Open ChatGPT with the prompt ready")}">
          <span class="ai-provider-ico">${icon("openai", "icon-brand")}</span>
          <span class="ai-provider-copy"><b>ChatGPT</b><small>Open with the prompt</small></span>
          ${icon("external", "icon-sm ai-provider-go")}
        </button>
        <button class="btn ai-provider is-claude" type="button" data-action="${openAction}" data-to="claude"${more}${off} title="${t("Open Claude with the prompt ready")}">
          <span class="ai-provider-ico">${icon("claude", "icon-brand")}</span>
          <span class="ai-provider-copy"><b>Claude</b><small>Open with the prompt</small></span>
          ${icon("external", "icon-sm ai-provider-go")}
        </button>
        <button class="btn ai-provider is-copy" type="button" data-action="${copyAction}"${more}${off} title="${t("Copy the prompt for Gemini or any chat")}">
          <span class="ai-provider-ico">${icon("copy", "icon-sm")}</span>
          <span class="ai-provider-copy"><b data-copy-label>Copy prompt</b><small>For Gemini or any chat</small></span>
        </button>
      </div>`;
  };
  VS.aiFill = ({ action, id, paste, done, wide }) => html`
    <details class="ai-fill ${wide ? "is-wide" : ""}">
      <summary>
        <span class="ai-fill-ico">${icon("sparkles", "icon-sm")}</span>
        <span class="ai-fill-title"><b>Fill it in with AI</b><small>Free with ChatGPT, Claude or Gemini</small></span>
        ${icon("chevron-right", "icon-sm ai-fill-chev")}
      </summary>
      <div class="ai-fill-body">
        ${VS.levelPick()}
        <div class="ai-step">
          <span class="ai-step-n" aria-hidden="true">1</span>
          <div class="ai-step-copy"><b>Ask the AI</b><span>Open a chat with the prompt already typed — or copy it for Gemini.</span></div>
        </div>
        ${VS.aiAsk({ openAction: "ai-fill-open", copyAction: action, id })}
        <div class="ai-step">
          <span class="ai-step-n" aria-hidden="true">2</span>
          <div class="ai-step-copy"><b>Paste its answer</b><span>The fields fill in by themselves.</span></div>
        </div>
        <textarea class="ai-fill-input" rows="3" dir="auto" ${VS.raw(paste)} aria-label="The AI's answer"
          placeholder="arabic: …&#10;definition: …&#10;example: …"></textarea>
        <p class="ai-fill-status" aria-live="polite" hidden></p>
        <p class="ai-fill-foot">Nothing is saved until you press <b>${done}</b>.</p>
      </div>
    </details>`;
  /** The result line under the paste box, and the brief "Copied" on the button. */
  VS.aiFillStatus = (box, filled, hasText) => {
    const status = box && box.querySelector(".ai-fill-status");
    if (!status) return;
    status.hidden = !hasText;
    status.classList.toggle("is-ok", filled.length > 0);
    status.innerHTML = filled.length
      ? String(html`${icon("check", "icon-sm")}<span><b>${VS.plural(filled.length, "field")} filled in</b> — ${filled.join(", ")}. Check them below.</span>`)
      : "Nothing usable yet — paste the whole answer.";
  };
  VS.aiCopied = (btn) => {
    if (!btn) return;
    const label = btn.querySelector("[data-copy-label]") || btn.querySelector("span");
    btn.classList.add("is-done");
    if (label) {
      if (!label.dataset.rest) label.dataset.rest = label.textContent;
      label.textContent = "Copied";
    }
    clearTimeout(btn._t);
    btn._t = setTimeout(() => {
      btn.classList.remove("is-done");
      if (label && label.dataset.rest) label.textContent = label.dataset.rest;
    }, 2200);
  };
  /* The quick AI refresh from the card: same prompt and paste as Edit, but it
     writes the answer straight back to the word instead of filling a form.
     The panel stays one calm column; the button says exactly what happens. */
  const AI_QUICK_LABELS = {
    word: "word", sense: "sense", arabic: "Arabic", definition: "definition",
    example: "example", type: "type", level: "level", ipa: "IPA",
    tags: "tags", synonyms: "similar words", antonyms: "opposites",
    goes: "word partners", memory: "memory hook", context: "where you met it",
    source: "source", mistakeWrong: "the mistake", mistakeRight: "the mistake", mistakeWhy: "the mistake",
  };
  VS.aiQuickChanges = (found) => {
    const changes = {};
    const labels = [];
    const seen = new Set();
    Object.keys(found).forEach((k) => {
      const label = AI_QUICK_LABELS[k];
      if (!label) return;
      if (k !== "mistakeWrong" && k !== "mistakeRight" && k !== "mistakeWhy") {
        changes[k] = LIST_FIELDS.includes(k) ? VS.parseTags(found[k]) : found[k];
      }
      if (!seen.has(label)) { seen.add(label); labels.push(label); }
    });
    const mistake = VS.cleanMistake({ wrong: found.mistakeWrong, right: found.mistakeRight, why: found.mistakeWhy });
    if (mistake) changes.mistake = mistake;
    return { changes, labels };
  };
  VS.aiQuickStatus = (panel, labels, hasText) => {
    const status = panel && panel.querySelector(".ai-fill-status");
    const btn = panel && panel.querySelector('[data-action="word-ai-apply"]');
    if (status) {
      status.hidden = !hasText;
      status.classList.toggle("is-ok", labels.length > 0);
      status.innerHTML = labels.length
        ? String(html`${icon("check", "icon-sm")}<span><b>${VS.plural(labels.length, "field")} ready</b> — ${labels.join(", ")}. Press Update word to apply.</span>`)
        : "Nothing usable yet — paste the whole answer.";
    }
    if (btn) btn.disabled = !labels.length;
  };
  VS.aiQuick = (w) => html`
    <div class="word-ai-wrap">
      <div class="word-edit-head">
        <h1 id="wordCardTitle" tabindex="-1">Fill in <span lang="en">“${VS.cap(w.word)}”</span> with AI</h1>
        <p class="hint">Ask an AI, paste its answer, and this word updates. Nothing changes until you press Update.</p>
      </div>
      <div class="word-ai">
        ${VS.levelPick()}
        <div class="ai-step">
          <span class="ai-step-n" aria-hidden="true">1</span>
          <div class="ai-step-copy"><b>Ask the AI</b><span>Open a chat with the prompt already typed — or copy it for Gemini.</span></div>
        </div>
        ${VS.aiAsk({ openAction: "ai-fill-open", copyAction: "ai-copy", id: w.id })}
        <div class="ai-step">
          <span class="ai-step-n" aria-hidden="true">2</span>
          <div class="ai-step-copy"><b>Paste its answer</b><span>We read it and show what will change.</span></div>
        </div>
        <textarea class="ai-fill-input" rows="4" dir="auto" data-ai-quick aria-label="The AI's answer"
          placeholder="arabic: …&#10;definition: …&#10;example: …"></textarea>
        <p class="ai-fill-status" aria-live="polite" hidden></p>
        <p class="ai-fill-foot">Nothing is saved until you press <b>Update word</b>.</p>
        <div class="row">
          <button class="btn btn-primary" type="button" data-action="word-ai-apply" data-id="${w.id}" disabled>Update word</button>
          <button class="btn btn-quiet" type="button" data-action="word-ai-cancel" data-id="${w.id}">Cancel</button>
        </div>
      </div>
    </div>`;

  /**
   * The moment a word joins the library (every way of adding ends in
   * views/import.js save()): a small card with a check that draws itself, the
   * word, and what happens next — and the new rows glow with the highlighter
   * for a moment. Quiet for reduced motion; replaces the plain "Added" toast.
   */
  VS.justAdded = new Set();
  let addedTimer = null;
  VS.celebrateAdded = (words) => {
    if (!words || !words.length) return;
    words.forEach((w) => VS.justAdded.add(w.id));
    setTimeout(() => words.forEach((w) => VS.justAdded.delete(w.id)), 2600);
    const one = words.length === 1;
    const filling = words.some((w) => !w.arabic);        // the meaning itself still on its way
    let pop = document.getElementById("addedPop");
    if (!pop) {
      pop = document.createElement("div");
      pop.id = "addedPop";
      pop.className = "added-pop";
      pop.setAttribute("role", "status");
      document.body.appendChild(pop);
    }
    pop.innerHTML = String(html`
      <svg class="added-check" viewBox="0 0 36 36" aria-hidden="true">
        <circle cx="18" cy="18" r="16"/><path d="M11 18.5l5 5 9-10"/>
      </svg>
      <span class="added-copy">
        <b>${one ? html`Added <span class="added-word" lang="en">${VS.cap(words[0].word)}</span>` : "Added " + words.length + " words"}</b>
        <small>${filling ? (one ? "Its meaning is filling in — then it's ready in Learn." : "Their meanings are filling in — then they're ready in Learn.")
          : one ? "It's waiting for you in Learn." : "They're waiting for you in Learn."}</small>
      </span>`);
    pop.classList.remove("is-on");
    void pop.offsetWidth;                        // restart the animation for a second add in a row
    pop.classList.add("is-on");
    clearTimeout(addedTimer);
    addedTimer = setTimeout(() => pop.classList.remove("is-on"), 2400);
  };

  VS.actions["ai-fill-open"] = (el) => {
    const w = VS.byId[el.dataset.id];
    if (!w) return;
    if (!VS.profileSet()) { VS.openProfile(true); return; }
    VS.aiOpen(el.dataset.to, VS.aiPrompt(w, { intent: "refresh" }));
  };
  VS.actions["ai-copy"] = async (el) => {
    const w = VS.byId[el.dataset.id];
    if (!w) return;
    if (!VS.profileSet()) { VS.openProfile(true); return; }
    await VS.copyWithFeedback(VS.aiPrompt(w, { intent: "refresh" }), el, "Your prompt");
  };
  VS.actions["copy-close"] = () => {
    const dlg = document.getElementById("copySheet");
    if (dlg && dlg.open) dlg.close();
  };
  VS.actions["copy-retry"] = async (el) => {
    const dlg = el.closest("dialog");
    const box = dlg && dlg.querySelector(".copy-text");
    if (!box) return;
    if (await VS.copyText(box.value)) {
      dlg.close();
      VS.toast("Copied. Paste it in the chat.");
    } else {
      VS.toast("Still blocked — the text is selected; press Ctrl+C (⌘C on a Mac).");
      box.focus();
      box.select();
      box.setSelectionRange(0, box.value.length);
    }
  };
  const FIELD_NAMES = {
    synonyms: "similar words", antonyms: "opposites", goes: "word partners", memory: "memory hook",
    sense: "sense", ipa: "IPA", mistakeWrong: "the mistake", mistakeRight: "the fix", mistakeWhy: "the reason",
  };
  /* The labels an AI answer would fill (the handler below applies them).
     Shared with draft restore, which refreshes the status line from the
     restored answer without re-filling the fields it just restored. */
  function aiFillLabels(form, found) {
    const filled = [];
    Object.keys(found).forEach((k) => {
      const f = form && form.elements[k];
      if (!f) return;
      if (k === "word" && f.value.trim().toLowerCase() === found[k].toLowerCase()) return;
      filled.push(FIELD_NAMES[k] || k);
    });
    return filled;
  }
  function refreshAiFillStatus(form, box) {
    const panel = box && box.closest && box.closest(".ai-fill");
    if (!panel || !VS.parseAiWord) return;
    VS.aiFillStatus(panel, aiFillLabels(form, VS.parseAiWord(box.value)), !!String(box.value || "").trim());
  }
  document.addEventListener("input", (e) => {
    if (!e.target.matches || !e.target.matches("[data-ai-answer]")) return;
    const form = e.target.closest("form.word-edit");
    const found = VS.parseAiWord(e.target.value);
    const filled = aiFillLabels(form, found);
    Object.keys(found).forEach((k) => {
      const f = form && form.elements[k];
      if (!f) return;
      if (k === "word" && f.value.trim().toLowerCase() === found[k].toLowerCase()) return;
      f.value = found[k];
      f.classList.add("is-filled");
    });
    const panel = e.target.closest(".ai-fill");
    VS.aiFillStatus(panel, filled, !!e.target.value.trim());
    // The fill above happens in code, not typing — no input event reaches
    // the filled fields — so the draft is saved from the form as it stands.
    if (form) saveEditDraft(form);
    // In Edit, a complete answer closes the panel: the learner sees the
    // filled fields and Save in one look, instead of a closed drawer over them.
    if (form && filled.length && panel && panel.tagName === "DETAILS") {
      panel.open = false;
      VS.toast(`${VS.plural(filled.length, "field")} filled in — check them, then Save.`);
      const first = form.querySelector(".is-filled");
      if (first) requestAnimationFrame(() => first.focus({ preventScroll: true }));
    }
  });
  // The card's quick AI panel has no form to fill: it shows what is ready and
  // waits for the learner's own Update. The status line is the only feedback.
  document.addEventListener("input", (e) => {
    if (!e.target.matches || !e.target.matches("[data-ai-quick]")) return;
    const panel = e.target.closest(".word-ai");
    const { labels } = VS.aiQuickChanges(VS.parseAiWord(e.target.value, { deriveSense: false }));
    VS.aiQuickStatus(panel, labels, !!e.target.value.trim());
    // The pasted answer is draft until Update word: keep it across a
    // refresh or a closed card (applying it, or deleting the word,
    // clears it — closing the card or cancelling this panel does not).
    if (VS.draft && panel) {
      const btn = panel.querySelector('[data-action="word-ai-apply"]');
      const id = btn && btn.dataset && btn.dataset.id;
      if (id) {
        const key = wordAiDraftKey(id);
        VS.draft.touch(key);
        VS.draft.set(key, { id: String(id), answer: String(e.target.value || "").slice(0, 20000) });
      }
    }
  });
  // Every keystroke in the Edit form is draft-kept (VS.draft debounces):
  // the fields and mistake trio as they stand, plus whatever sits in the
  // AI box. Registered after the AI-fill handler above, so an answer
  // pasted into the box is collected with the fields it just filled.
  document.addEventListener("input", (e) => {
    const t = e.target;
    if (!t || !t.closest) return;
    const form = t.closest("form.word-edit");
    if (form) saveEditDraft(form);
  });

  VS.actions["word-save"] = (el) => {
    const form = el.closest("form");
    const changes = {};
    EDIT_FIELDS.forEach(([k]) => { changes[k] = form.elements[k].value.trim(); });
    LIST_FIELDS.forEach((k) => { changes[k] = VS.parseTags(changes[k]); });
    changes.mistake = VS.cleanMistake({
      wrong: form.elements.mistakeWrong.value,
      right: form.elements.mistakeRight.value,
      why: form.elements.mistakeWhy.value,
    });
    if (!changes.word || !changes.arabic) { VS.toast("The word and its Arabic meaning are needed."); return; }
    const result = VS.store.editUserWord(el.dataset.id, changes);
    if (result.error === "duplicate") { VS.cardNote("“" + result.word.word + "” with that Arabic meaning is already in your library.") || VS.toast("“" + result.word.word + "” with that Arabic meaning is already in your library."); return; }
    if (result.error === "needsArabic") { VS.cardNote("“" + result.word.word + "” is already in your library — add this meaning's Arabic to keep a second word.") || VS.toast("“" + result.word.word + "” is already in your library — add this meaning's Arabic to keep a second word."); return; }
    if (result.error) { VS.cardNote("That word is no longer in your library.") || VS.toast("That word is no longer in your library."); return; }
    // Saved: the draft goes now, before the reload, so it cannot
    // resurrect these values over the saved word. (On the error paths
    // above it stays — nothing was saved, the typing is still theirs.)
    delEditDraft(el.dataset.id || (form.dataset && form.dataset.editId));
    // An edit that renames the word changes its id (editUserWord returns
    // it): point the address at the new id before the reload, or the word
    // page would reopen on the gone state. Replace, never push.
    if (result.id && String(result.id) !== String(el.dataset.id) && onWordPage()) {
      retargetWordAddress(result.id);
    }
    VS.store.flush().then((ok) => {   // rebuild every list with the new version
      if (!ok) VS.cardNote("Couldn't save that change on this device.") || VS.toast("Couldn't save that change on this device.");
      setTimeout(() => location.reload(), ok ? 0 : 6000);
    });
  };
  // Cancel goes back to the word card, with the keyboard on Edit where it was.
  // Cancelling discards the edit draft with the edits (the quick AI
  // panel's draft is a separate surface and is left alone).
  VS.actions["word-cancel"] = (el) => {
    const id = el.dataset.id;
    delEditDraft(id);
    if (id) refreshWord(id, '[data-action="word-edit"]');
    else VS.app.render();
  };
  /* The quick AI refresh: open the panel in the card, read the pasted answer,
     and write it back to the word in place. No edit form, no page reload. */
  VS.actions["word-ai"] = (el) => {
    const w = VS.byId[el.dataset.id];
    const body = el.closest(".word-card-body");
    if (!w || !body) return;
    clearCardNote();
    body.innerHTML = String(VS.aiQuick(w));
    const head = body.querySelector(".word-edit-head h1, .word-edit-head h2");
    if (head) head.focus({ preventScroll: true });
    loadWordAiDraft(w.id);
  };
  VS.actions["word-ai-cancel"] = (el) => {
    const id = el.dataset.id;
    if (id) refreshWord(id, '[data-action="word-ai"]');
    else VS.closeWordCard();
  };
  VS.actions["word-ai-apply"] = (el) => {
    const w = VS.byId[el.dataset.id];
    const panel = el.closest(".word-ai");
    const box = panel && panel.querySelector("[data-ai-quick]");
    if (!w || !box) return;
    const { changes } = VS.aiQuickChanges(VS.parseAiWord(box.value, { deriveSense: false }));
    if (!Object.keys(changes).length) { VS.cardNote("Paste the AI's answer first.") || VS.toast("Paste the AI's answer first."); return; }
    // A partial answer is allowed: keep what the learner already has.
    if (!changes.word) changes.word = w.word;
    if (!changes.arabic) changes.arabic = w.arabic;
    const snap = VS.store.snapshot([w.id]);
    const result = VS.store.editUserWord(w.id, changes);
    if (result.error === "duplicate") { VS.cardNote("“" + result.word.word + "” with that Arabic meaning is already in your library."); return; }
    if (result.error === "needsArabic") { VS.cardNote("“" + result.word.word + "” is already in your library — add this meaning's Arabic to keep a second word."); return; }
    if (result.error) { VS.cardNote("That word is no longer in your library."); return; }
    // Applied: neither draft may outlive the word it described — the
    // quick answer is used up, and any edit draft's base no longer
    // matches the updated word (on the reload path below, this delete
    // lands before the flush, exactly like word-save).
    delWordDrafts(w.id);
    if (result.id !== w.id) {
      // The update renamed the word, so its id changed: swap the address to
      // the new id before the reload lands (replaceState — no extra history
      // entry, no hashchange), or the word page would reopen on the gone
      // state.
      retargetWordAddress(result.id);
      VS.store.flush().then((ok) => {
        if (!ok) VS.cardNote("Couldn't save that change on this device.") || VS.toast("Couldn't save that change on this device.");
        setTimeout(() => location.reload(), ok ? 0 : 6000);
      });
      return;
    }
    // Same word, same meaning: update the live card and row at once. Mirror
    // what editUserWord did to the stored copy (context, mistake, variant).
    const prevContext = w.context;
    const live = VS.byId[w.id];
    if (live) {
      Object.assign(live, changes);
      delete live.check;
      if ("context" in changes && changes.context !== prevContext) delete live.fromContext;
      if ("mistake" in changes) {
        const m = VS.cleanMistake(changes.mistake);
        if (m) live.mistake = m; else delete live.mistake;
      }
      if (result.variant !== undefined) live.variant = result.variant;
    }
    refreshWord(w.id, '[data-action="word-ai"]');
    VS.cardNote("Updated with AI — check the card.", { label: "Undo", run: () => { VS.store.restore(snap); refreshWord(w.id); } });
  };
  VS.actions["sentence-fix"] = (el) => {
    const id = el.dataset.id, i = Number(el.dataset.index);
    const w = VS.byId[id];
    const m = w && w.mine[i];
    const trap = m && VS.findUsageMistakes(m)[0];
    const fixed = trap && VS.fixSentence(m, trap);
    if (!fixed) return;
    const snap = VS.store.snapshot([id]);
    VS.store.replaceSentence(id, i, fixed);
    refreshWord(id);
    VS.cardNote("Sentence fixed — it can come back in Recall now.", { label: "Undo", run: () => { VS.store.restore(snap); refreshWord(id); } }) || VS.toast("Sentence fixed — it can come back in Recall now.", { label: "Undo", run: () => { VS.store.restore(snap); refreshWord(id); } });
  };
  /* More examples: one word in several real sentences builds more ways back to it.
     Tatoeba (tatoeba.org, free, no account) is a collection of sentences written
     by people; only the word is sent, and only when the learner taps. Its Arabic
     translations are left out: they're volunteer work and too uneven to teach from. */
  const exampleCache = {};
  VS.actions["word-examples"] = async (el) => {
    const w = VS.byId[el.dataset.id];
    const box = el.parentElement.querySelector(".more-ex-list");
    if (!w || !box) return;
    if (!navigator.onLine) { box.innerHTML = String(html`<p class="hint">More examples need the internet.</p>`); return; }
    let c = exampleCache[w.id];
    if (!c) {
      el.disabled = true;
      box.innerHTML = String(html`<p class="hint">Finding sentences with “${w.word}”…</p>`);
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 12000);      // Tatoeba can be slow; never hang
      try {
        const res = await fetch("https://api.tatoeba.org/unstable/sentences?lang=eng&sort=relevance&limit=40&q=" + encodeURIComponent(w.word), { signal: ctrl.signal });
        const data = res.ok ? await res.json() : {};
        const known = new Set([w.example, w.context].concat(w.mine).filter(Boolean).map(VS.normalise));
        const list = (data.data || []).map((x) => String(x.text || "").trim())
          .filter((t) => { const n = t.split(/\s+/).length; return n >= 4 && n <= 18 && VS.findIn(w, t) && !known.has(VS.normalise(t)); });
        c = exampleCache[w.id] = { list: [...new Set(list)], at: 0 };
      } catch (e) {
        c = null;
      }
      clearTimeout(timer);
      el.disabled = false;
      if (!c) { box.innerHTML = String(html`<p class="hint">The sentence library didn't answer. Try again in a moment.</p>`); return; }
    }
    if (!c.list.length) { box.innerHTML = String(html`<p class="hint">No more sentences found for “${w.word}”.</p>`); return; }
    const shown = c.list.slice(c.at, c.at + 3);
    c.at = c.at + 3 >= c.list.length ? 0 : c.at + 3;
    el.textContent = c.list.length > 3 ? "Other examples" : "More examples";
    box.innerHTML = String(html`
      <ul class="more-ex-items">${shown.map((t) => {
        const hit = VS.findIn(w, t, true);
        return html`<li><span class="more-ex-text tap-line" data-sentence="${t}" data-source="${w.word}">${hit
          ? html`${VS.ui.tapWords(hit.before)}<mark class="mark">${hit.answer}</mark>${VS.ui.tapWords(hit.after)}`
          : VS.ui.tapWords(t)}</span>${VS.ui.speakButton(t, "Hear this sentence")}</li>`;
      })}</ul>
      <p class="hint more-ex-credit">Sentences from <a href="https://tatoeba.org" target="_blank" rel="noopener">Tatoeba</a> (CC BY 2.0 FR).</p>`);
  };

  VS.actions["sentence-remove"] = async (el) => {
    const id = el.dataset.id;
    const yes = await VS.confirm({
      title: "Remove this sentence?",
      body: "It's one of your own sentences with this word. You can undo it right after.",
      confirmLabel: "Remove",
    });
    if (!yes) return;
    const snap = VS.store.snapshot([id]);
    VS.store.removeSentence(id, Number(el.dataset.index));
    refreshWord(id);
    VS.cardNote("Sentence removed.", { label: "Undo", run: () => { VS.store.restore(snap); refreshWord(id); } }) || VS.toast("Sentence removed.", { label: "Undo", run: () => { VS.store.restore(snap); refreshWord(id); } });
  };

  /* Other meanings: a word has many senses, and the dictionary's first one may
     not be the one the learner met. List them all; one tap picks and saves. */
  let senses = [];
  VS.actions["word-senses"] = async (el) => {
    const w = VS.byId[el.dataset.id];
    const box = el.parentElement.querySelector(".sense-list");
    if (!w || !box) return;
    el.disabled = true;
    box.innerHTML = String(html`<p class="hint">Looking up “${w.word}”…</p>`);
    try { senses = await VS.autofill.senses(w.word); } catch (e) { senses = []; }
    el.disabled = false;
    box.innerHTML = String(senses.length
      ? html`<ol class="senses">${senses.slice(0, 8).map((m, i) => html`
          <li><button type="button" class="sense-opt" data-action="word-sense-pick" data-index="${i}" aria-pressed="false">
            <span class="sense-type">${m.type}</span>
            <b>${m.definition || "(no definition)"}</b>
            ${m.example ? html`<i>“${m.example}”</i>` : ""}
          </button></li>`)}</ol>`
      : html`<p class="hint">${navigator.onLine ? "No other meanings found." : "You're offline — try again when you're online."}</p>`);
  };
  VS.actions["word-sense-pick"] = async (el) => {
    const m = senses[Number(el.dataset.index)];
    const form = el.closest("form");
    if (!m || !form) return;
    // A meaning without Arabic gets its own now — the old Arabic belongs to the old meaning.
    if (!m.arabic) {
      el.disabled = true;
      m.arabic = await VS.autofill.arabicOf(m);
      el.disabled = false;
      if (!m.arabic) form.elements.arabic.value = "";
    }
    const set = (name, value) => { if (form.elements[name] && value) form.elements[name].value = value; };
    // A sense replaces everything it describes: definition, example, type, Arabic, similar words.
    form.elements.example.value = m.example || "";
    set("definition", m.definition);
    set("type", m.type);
    set("arabic", m.arabic);
    form.elements.synonyms.value = (m.synonyms || []).join(", ");
    VS.$$(".sense-opt", form).forEach((b) => b.setAttribute("aria-pressed", String(b === el)));
    // Filled in code, like the AI fill: draft it first, so a refused
    // save keeps the pick (a successful save deletes the draft again).
    saveEditDraft(form);
    // One tap is the choice: save it (with any other change made in the form).
    VS.actions["word-save"](form.querySelector('[data-action="word-save"]'));
  };
  /* ── The meanings of a word, inline (V0.5 / V2.4) ────────────────
     "Other meanings" on the word page opens a short list right where the
     learner is — never the 13-field Edit form. The meaning shown now is
     marked "This one"; any other is one tap: "Use this meaning"
     (VS.store.applySense). */
  const meaningLists = {};
  const meaningBox = (el) => {
    const host = el.closest(".word-entry");
    return host && host.querySelector(".meanings");
  };
  const same = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
  VS.actions["meaning-list"] = async (el) => {
    const w = VS.byId[el.dataset.id];
    const box = meaningBox(el);
    if (!w || !box) return;
    const opener = el.classList.contains("word-other") ? el : null;
    if (box.dataset.open === "1") {                                                        // a second tap closes it
      box.innerHTML = ""; box.dataset.open = "";
      if (opener) { opener.setAttribute("aria-expanded", "false"); opener.textContent = w.definition ? "Other meanings" : "Find a meaning"; }
      return;
    }
    box.dataset.open = "1";
    if (opener) { opener.setAttribute("aria-expanded", "true"); opener.textContent = "Hide meanings"; }
    box.innerHTML = String(html`<p class="hint">Looking up “${w.word}”…</p>`);
    let list = [];
    try { list = await VS.autofill.senses(w.word, w.context); } catch (e) { list = []; }
    // The same meaning can come from two dictionaries: keep the first of each definition.
    const seen = new Set();
    list = list.filter((m) => m.definition && !seen.has(m.definition.toLowerCase()) && seen.add(m.definition.toLowerCase())).slice(0, 6);
    // Checked meanings first; then at most three from the dictionary, apart, so a learner who met
    // another meaning still finds it — without the dictionary's rarest ones (a duel…) on top.
    if (list.some((m) => m.trusted)) list = list.filter((m) => m.trusted).concat(list.filter((m) => !m.trusted).slice(0, 3));
    meaningLists[w.id] = list;
    // Only the meaning already shown: say so, instead of listing it again.
    if (list.length === 1 && same(list[0].definition, w.definition)) {
      box.innerHTML = String(html`<p class="hint">That's the only meaning we found for “${w.word}”.</p>`);
      return;
    }
    box.innerHTML = String(list.length
      ? html`<ol class="meaning-list" aria-label="Meanings of “${w.word}”">${list.map((m, i) => {
          const current = same(m.definition, w.definition);
          const firstFromDictionary = !m.trusted && i > 0 && list[i - 1].trusted;
          return html`${firstFromDictionary ? html`<li class="meaning-group" aria-hidden="true">From the dictionary</li>` : ""}<li class="meaning-item ${current ? "is-current" : ""}">
            <span class="meaning-n" aria-hidden="true">${i + 1}</span>
            <div class="meaning-body">
              <div class="meaning-head">
                ${m.type ? html`<span class="meaning-type">${m.type}</span>` : ""}
              </div>
              <p class="meaning-def">${m.definition}</p>
              ${m.example ? html`<p class="meaning-ex">“${m.example}”</p>` : ""}
              <div class="meaning-foot">${current
                ? html`<span class="meaning-this">${icon("check", "icon-sm")} In use</span>`
                : html`<button class="btn btn-tonal meaning-use" type="button" data-action="meaning-use" data-id="${w.id}" data-index="${i}"
                    aria-label="Use this meaning: ${m.definition}">Use this meaning</button>`}</div>
            </div>
          </li>`;
        })}</ol>`
      : html`<p class="hint">${navigator.onLine ? "No other meanings found." : "You're offline — try again when you're online."}</p>`);
  };
  VS.actions["meaning-use"] = async (el) => {
    const id = el.dataset.id;
    const m = (meaningLists[id] || [])[Number(el.dataset.index)];
    if (!m) return;
    el.disabled = true;
    // A meaning without Arabic gets its own now — the old Arabic belongs to the old meaning.
    if (!m.arabic) m.arabic = await VS.autofill.arabicOf(m);
    const snap = VS.store.snapshot([id]);
    VS.store.applySense(id, m);
    refreshWord(id, ".word-definition");
    VS.cardNote("Meaning changed.", { label: "Undo", run: () => { VS.store.restore(snap); refreshWord(id); } }) || VS.toast("Meaning changed.", { label: "Undo", run: () => { VS.store.restore(snap); refreshWord(id); } });
  };
  /* ── The word page: one word, its own screen (#/word?id=…) ─────────
     VS.ui.wordCard's markup is the page now: no dialog, no focus trap, no
     backdrop, no scroll lock — the window scrolls and Back (VS.backOr,
     owned by app.js) returns to wherever the learner came from.
     VS.openWordCard is a navigation shim so every old caller (library
     rows, pairs, the word/selection lookups) keeps working unchanged;
     cardId still names the word on screen for refreshWord below. */
  let cardId = null;              // the word shown now (the word page's id)
  let cardNoteAction = null;      // the card note's one action (Undo, Settings)
  let wordEntered = false;        // the word view has landed focus on its title
  const cardEl = () => document.querySelector("#view .word-page");
  let wordNavIds = null;          // the list the learner came from (Previous/Next), captured at open
  let wordSpyObs = null;          // the aside's scrollspy observer
  let wordMiniObs = null;         // the sticky mini header's observer
  let wordChromeDoc = false;      // the word menus' document listeners are bound

  /* Are we standing on the word page? Router state first (app.js); the
     page element is the fallback before the first route has landed. */
  function onWordPage() {
    try {
      const cur = VS.app && VS.app.current && VS.app.current();
      if (cur) return cur === "word";
    } catch (e) { /* fall through to the DOM check */ }
    return !!cardEl();
  }

  /* Previous/Next follow the list the learner actually came from. The
     capture happens at open, in memory only (like _wordReturnFocusId — no
     new storage): from the Library it is the filtered list on screen, from
     Home the Recently added four. At render, a captured list that no longer
     holds this word falls back to the Library list the sessions remember,
     then to the whole library in the order words were added. */
  function captureWordNav() {
    try {
      const cur = VS.app && VS.app.current && VS.app.current();
      if (cur === "library") {
        const ids = VS.filters.apply(VS.allWords(), VS.filters.parse((location.hash.split("?")[1] || ""))).map((x) => x.id);
        if (ids.length) return ids;
      }
      if (cur === "home") {
        return VS.allWords().slice()
          .sort((a, b) => (a.added < b.added ? -1 : a.added > b.added ? 1 : 0)).slice(-4).reverse()
          .map((x) => x.id);
      }
    } catch (e) { /* no capture: the render-time fallbacks below still stand */ }
    return null;
  }
  function wordNavFor(w) {
    const lists = [wordNavIds];
    try {
      const last = VS.sessions && VS.sessions.lastUrl && VS.sessions.lastUrl("library");
      if (last) lists.push(VS.filters.apply(VS.allWords(), VS.filters.parse((String(last).split("?")[1] || ""))).map((x) => x.id));
    } catch (e) { /* the whole-library order below still stands */ }
    lists.push(VS.allWords().map((x) => x.id));
    for (const ids of lists) { if (ids && ids.includes(w.id)) return ids; }
    return lists[lists.length - 1];
  }

  /* Point the address at a renamed word's new id before the reload that
     follows an edit. VS.replaceAddress uses replaceState, which Chrome
     refuses on file:// (vs.js) — verify the hash actually landed and fall
     back to a plain assignment (one extra history entry beats reopening
     the gone state for a word that was just saved). */
  function retargetWordAddress(newId) {
    const target = "#/word?id=" + encodeURIComponent(newId);
    if (VS.replaceAddress) VS.replaceAddress(target);
    if (location.hash !== target) location.hash = target;
  }

  /* The id in #/word?id=… (the query string the router hands the view).
     With params in hand an absent id is honestly absent (the gone state);
     the cardId fallback is only for param-less calls (a bare title()). */
  function wordIdFrom(params) {
    if (!params) return cardId ? String(cardId) : "";
    if (params.query) {
      const id = new URLSearchParams(params.query || "").get("id");
      if (id) return id;
    }
    if (params.id) return String(params.id);
    return "";
  }

  /* The word page's inner markup: the Back row, then the card itself.
     Shared by the view's render and by refreshWordCard's redraws. */
  function wordPageInner(w) {
    return html`
      <div class="word-card">
        <div class="word-back-row">
          <button class="word-back" type="button" data-action="word-close">${icon("arrow-left", "icon-sm")} Back</button>
        </div>
        ${VS.ui.wordCard(w)}
      </div>`;
  }

  function focusView() {
    const target = VS.$("#view h1") || VS.$("#view");
    if (!target) return;
    if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
  }

  /** Open one word's page. `opts.opener` (the row/button that asked) is
      accepted for old callers, but return focus now travels by word id:
      VS._wordReturnFocusId is left here and consumed once by the library
      and pairs mounts (their row/button for this id takes the keyboard). */
  VS.openWordCard = (id, opts) => {
    const w = VS.byId[id];
    if (!w) return;
    // No closeWordPop here: navigating supersedes the popup, and on the
    // lookup page that shim would backOr() first — a double navigation
    // racing this hash assignment (history.back vs fragment push).
    cardId = String(id);
    VS._wordReturnFocusId = String(id);
    // Stepping Previous/Next inside the word page keeps the list it was
    // opened from; a fresh arrival always re-captures (null clears a stale
    // list from an earlier visit, so an old filter can never be followed
    // into a word opened from somewhere else).
    if (!onWordPage()) wordNavIds = captureWordNav();
    clearCardNote();
    const target = "#/word?id=" + encodeURIComponent(id);
    if (location.hash === target) refreshWordCard(id);   // already here: redraw in place
    else location.hash = target;
  };

  /* Take the card note away and cancel its timer, so a later note never
     inherits an old action (or an old timer hiding it early). */
  function clearCardNote() {
    const root = cardEl();
    const note = root && root.querySelector(".word-card-toast");
    if (note) { clearTimeout(note._t); note.hidden = true; }
    cardNoteAction = null;
  }

  /* Leave the word page: back to wherever the learner came from (VS.backOr
     is owned by app.js), or home when there is no history to return to.
     Off the word page this is a no-op, so old callers that close "just in
     case" (the studio handoff, a cancelled panel) stay safe. */
  VS.closeWordCard = () => {
    clearCardNote();
    if (!onWordPage()) return;
    if (VS.backOr) VS.backOr("#/");
    else location.hash = "#/";
  };

  /* A note on the word page itself: speech errors and AI updates need to be
     seen exactly where they happen, above the tab bar. Off the word page
     it returns false and the caller falls back to the global toast. */
  VS.cardNote = (message, action, kind) => {
    const root = onWordPage() && cardEl();
    const note = root && root.querySelector(".word-card-toast");
    if (!note) return false;
    const text = note.querySelector(".word-card-toast-text");
    if (text) text.textContent = message;
    const btn = note.querySelector(".word-card-toast-action");
    cardNoteAction = action || null;
    note.dataset.kind = kind || "";
    if (btn) {
      btn.hidden = !action;
      if (action) btn.textContent = action.label;
    }
    note.hidden = false;
    clearTimeout(note._t);
    note._t = setTimeout(() => { note.hidden = true; cardNoteAction = null; }, action ? 10000 : 7000);
    return true;
  };
  VS.actions["card-toast-action"] = () => {
    const action = cardNoteAction;
    cardNoteAction = null;
    if (action && action.run) action.run();
  };

  /* The focused control's twin after a redraw (same action, same word).
     The mini header clones the speak/Practise controls, so the twin also
     carries its zone (.word-mini or .word-sheet) — otherwise the first
     match in DOM order wins, and the mini's copy is inert while the hero
     is showing. The note textarea twins by its data-note id. */
  const CARD_FOCUS_KEYS = ["action", "id", "index", "fix", "note"];
  function cardFocusKey(root) {
    const el = document.activeElement;
    if (!el || !root.contains(el)) return null;
    // The toast is about to be hidden by the redraw; it is not a place to
    // return the keyboard to.
    if (el.closest(".word-card-toast")) return null;
    // Back's class is its twin key: a redraw keeps the keyboard on it.
    if (el.classList.contains("word-back")) return ".word-back";
    if (el.id) return "#" + CSS.escape(el.id);
    const parts = CARD_FOCUS_KEYS.filter((k) => el.dataset[k] !== undefined)
      .map((k) => `[data-${k}="${CSS.escape(el.dataset[k])}"]`);
    if (!parts.length) return null;
    const zone = el.closest(".word-mini") ? ".word-mini " : el.closest(".word-sheet") ? ".word-sheet " : "";
    return zone + el.tagName.toLowerCase() + parts.join("");
  }

  /** Redraw the word page in place. The window is the scroller now, so its
      place is captured before the swap and restored after (a window scroll,
      not a body's); the keyboard keeps its twin, via cardFocusKey. */
  function refreshWordCard(id, focusSel) {
    const root = cardEl();
    if (!root || String(cardId) !== String(id)) return false;
    const w = VS.byId[id];
    if (!w) { VS.closeWordCard(); return true; }
    clearCardNote();
    const y = window.scrollY;
    const key = cardFocusKey(root);
    root.innerHTML = String(wordPageInner(w));
    window.scrollTo(0, y);
    const target = (focusSel && root.querySelector(focusSel)) || (key && root.querySelector(key)) ||
      root.querySelector(".word-card-title") || root.querySelector(".word-card-body") || root;
    if (!target.hasAttribute("tabindex") && !/^(A|BUTTON|INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
    // The redraw replaced every observer's element: re-arm the page chrome
    // (scrollspy, mini header, menus) on the fresh DOM, in place.
    armWordChrome();
    return true;
  }

  /** Redraw one word: its row in a list, its word page, or the whole screen. */
  function refreshWord(id, focusSel) {
    const w = VS.byId[id];
    if (!w) { if (String(cardId) === String(id)) VS.closeWordCard(); return; }
    const row = VS.$(`.word-row[data-id="${CSS.escape(id)}"], .lib-row[data-id="${CSS.escape(id)}"]`);
    if (row) row.outerHTML = String(row.classList.contains("lib-row") ? VS.ui.libraryWordRow(w) : VS.ui.wordRow(w));
    if (String(cardId) === String(id)) refreshWordCard(id, focusSel);
    // On the word page for a different word, a render would only redraw the
    // word already shown: navigate to this word's page instead.
    else if (onWordPage()) location.hash = "#/word?id=" + encodeURIComponent(id);
    else if (!row) VS.app.render();
  }

  /* ── Word-page chrome: the aside scrollspy, the sticky mini header and
     the two hero menus. (Re)armed after every in-place redraw (mount's
     once-guard cannot see those — refreshWordCard swaps innerHTML without
     calling mount), and torn down in the view's leave(). The document
     listeners are bound once and read the live DOM, so redraws never stack
     them; the per-menu toggle listeners bind per node in armWordChrome. ── */
  function setWordMini(mini, on) {
    mini.classList.toggle("is-on", on);
    if (on) { mini.removeAttribute("aria-hidden"); mini.removeAttribute("inert"); }
    else {
      // Focus inside the bar must not be dropped to <body> by inert:
      // hand it to the hero's own hear button first.
      const ae = document.activeElement;
      if (ae && mini.contains(ae)) {
        const heroBtn = document.querySelector(".word-hero .speak-btn");
        if (heroBtn) heroBtn.focus({ preventScroll: true });
      }
      const open = mini.querySelector("details.word-menu[open]");
      if (open) open.open = false;
      mini.setAttribute("aria-hidden", "true");
      mini.setAttribute("inert", "");
    }
  }
  function closeWordMenus(root, except) {
    root.querySelectorAll("details.word-menu[open]").forEach((d) => { if (d !== except) d.open = false; });
  }
  function onWordChromeClick(e) {
    const root = cardEl();
    if (!root || !root.contains(e.target)) return;
    if (!root.querySelector("details.word-menu[open]")) return;
    if (!e.target.closest("details.word-menu")) closeWordMenus(root);
  }
  function onWordChromeKey(e) {
    if (e.key !== "Escape") return;
    const root = cardEl();
    const open = root && root.querySelector("details.word-menu[open]");
    if (!open) return;
    open.open = false;
    const summary = open.querySelector(":scope > summary");
    if (summary) summary.focus();
  }
  function onWordAsideClick(e) {
    const a = e.target.closest && e.target.closest("a[data-spy]");
    if (!a) return;
    const t = document.getElementById(a.dataset.spy);
    if (!t) return;
    // Never set the hash: the router would read it as a route. The scroll
    // is ours, smooth only while motion is allowed.
    e.preventDefault();
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    t.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
  }
  function onWordTagKey(e) {
    if (e.key !== "Enter" || !e.target.classList || !e.target.classList.contains("word-tag-input")) return;
    const form = e.target.closest(".word-tag-form");
    const btn = form && form.querySelector('[data-action="word-tag-add-confirm"]');
    if (btn) { e.preventDefault(); btn.click(); }
  }
  function toggleTagForm() {
    const form = document.getElementById("wordTagForm");
    const btn = document.querySelector(".word-tag-add-btn");
    if (!form) return;
    const open = form.hidden;
    form.hidden = !open;
    if (btn) btn.setAttribute("aria-expanded", String(open));
    if (open) { const i = form.querySelector("input[name=tag]"); if (i) i.focus(); }
  }
  function hideTagForm() {
    const form = document.getElementById("wordTagForm");
    const btn = document.querySelector(".word-tag-add-btn");
    if (form) form.hidden = true;
    if (btn) { btn.setAttribute("aria-expanded", "false"); btn.focus(); }
  }
  function armWordChrome() {
    const root = cardEl();
    if (!root) return;
    if (wordSpyObs) { wordSpyObs.disconnect(); wordSpyObs = null; }
    if (wordMiniObs) { wordMiniObs.disconnect(); wordMiniObs = null; }
    if (!wordChromeDoc) {
      wordChromeDoc = true;
      document.addEventListener("click", onWordChromeClick);
      document.addEventListener("keydown", onWordChromeKey);
      root.addEventListener("keydown", onWordTagKey);
    }
    root.querySelectorAll("details.word-menu").forEach((d) => {
      if (d._menuBound) return;
      d._menuBound = true;
      d.addEventListener("toggle", () => {
        const summary = d.querySelector(":scope > summary");
        if (summary) summary.setAttribute("aria-expanded", d.open ? "true" : "false");
        if (d.open) closeWordMenus(document, d);
      });
    });
    const aside = root.querySelector(".word-aside");
    if (aside && !aside._spyBound) { aside._spyBound = true; aside.addEventListener("click", onWordAsideClick); }
    if (!("IntersectionObserver" in window)) return;
    const mini = root.querySelector(".word-mini");
    const hero = root.querySelector(".word-hero");
    if (mini && hero) {
      wordMiniObs = new IntersectionObserver((entries) => {
        entries.forEach((en) => {
          const bar = document.querySelector(".app-bar");
          const line = (bar ? bar.offsetHeight : 64) + 8;
          setWordMini(mini, en.boundingClientRect.bottom <= line);
        });
      }, { threshold: 0 });
      wordMiniObs.observe(hero);
    }
    if (aside) {
      const byKey = {};
      aside.querySelectorAll("a[data-spy]").forEach((a) => { byKey[a.dataset.spy] = a; });
      const spySections = [...root.querySelectorAll(".word-sheet [data-spy]")];
      // The observer only wakes the page up; the choice itself reads the
      // sections' places against a line 45% down the viewport (the first
      // section stands until another crosses it), so the top of the page —
      // where the hero pushes Meaning below the observer's band — still
      // lights Meaning instead of leaving the last section lit.
      const updateSpy = () => {
        if (!spySections.length || !root.isConnected) return;
        const line = window.innerHeight * 0.45;
        let current = spySections[0];
        spySections.forEach((el) => { if (el.getBoundingClientRect().top <= line) current = el; });
        aside.querySelectorAll("a[data-spy].is-active").forEach((a) => { a.classList.remove("is-active"); a.removeAttribute("aria-current"); });
        const link = byKey[current.dataset.spy];
        if (link) { link.classList.add("is-active"); link.setAttribute("aria-current", "location"); }
      };
      wordSpyObs = new IntersectionObserver(updateSpy, { rootMargin: "-35% 0px -55% 0px", threshold: 0 });
      spySections.forEach((el) => wordSpyObs.observe(el));
      // First paint already carries the rendered active link; measuring
      // the sections synchronously here would force a full layout inside
      // mount (the click's critical path). One frame later is free.
      requestAnimationFrame(updateSpy);
    }
  }
  function disarmWordChrome() {
    if (wordSpyObs) { wordSpyObs.disconnect(); wordSpyObs = null; }
    if (wordMiniObs) { wordMiniObs.disconnect(); wordMiniObs = null; }
    if (wordChromeDoc) {
      wordChromeDoc = false;
      document.removeEventListener("click", onWordChromeClick);
      document.removeEventListener("keydown", onWordChromeKey);
      const root = cardEl();
      if (root) root.removeEventListener("keydown", onWordTagKey);
    }
  }

  /* A flagged word (VS.ui.checkLine): fix the spelling, or say it's right. */
  const reopen = (id) => VS.openWordCard(id);
  VS.actions["word-respell"] = (el) => {
    const id = VS.store.respellUserWord(el.dataset.id, el.dataset.fix);
    if (!id) { VS.toast(`“${el.dataset.fix}” is already in your library.`); return; }
    VS.toast(`Changed to “${el.dataset.fix}”. Filling in its meaning…`);
    VS.autofill.fill([id]);
    // No render first: the address still names the old id, so rendering here
    // would flash the gone state. The shim navigates straight to the new id.
    reopen(id);
  };
  VS.actions["word-check-ok"] = (el) => {
    VS.store.clearCheck(el.dataset.id);
    const box = el.closest(".word-check");
    if (box) box.remove();
    const flag = VS.$(`.word-row[data-id="${CSS.escape(el.dataset.id)}"] .word-row-flag`);
    if (flag) flag.remove();
  };
  /* A word met inside an example or a meaning: tap opens the lookup page
     (views/word-pop.js, D-019; #/lookup since the pop became a page).
     This adapter only translates the tapped button into an anchor; the
     shim guards graded faces and builds the address. */
  VS.actions["word-pop"] = (el) => {
    if (!VS.openWordPop) return;
    const line = el.closest ? el.closest("[data-sentence]") : null;
    VS.openWordPop({ mode: "tap", phrase: el.dataset.word, rawText: el.dataset.word,
      spotEl: el,
      sentence: line ? line.dataset.sentence : "", source: line ? line.dataset.source : "",
      kind: line ? line.dataset.kind : "" });
  };
  VS.actions["word-delete"] = async (el) => {
    const w = VS.byId[el.dataset.id];
    if (!w) return;
    // Always asked first (the learner's rule: nothing is deleted without a yes);
    // Undo still brings it all back right after.
    const yes = await VS.confirm({
      title: `Delete “${w.word}”?`,
      body: "Its progress, note and your sentences go too. You can undo it right after.",
      confirmLabel: "Delete",
    });
    if (!yes) return;
    // Snapshot first; then the word's drafts go with it — they describe a
    // word that is gone.
    const snap = VS.store.snapshot([w.id]);
    delWordDrafts(w.id);
    // A row in the list leaves first, so the gap closing is not a jump cut.
    // The word page has no row, so deleting from there goes straight on.
    const row = el.closest(".word-row");
    if (row && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      row.classList.add("is-removing");
      await new Promise((done) => setTimeout(done, 170));
    }
    // No reload. The word goes first; only then does the address leave the
    // word page — any render before the navigation would draw the deleted
    // word's page. Undo puts the word back and reopens its page (V1.1).
    VS.store.deleteUserWords([w.id]);
    if (onWordPage()) {
      cardId = null;
      clearCardNote();
      location.hash = "#/";
    } else {
      VS.app.render();
      focusView();
    }
    VS.toast(`“${w.word}” deleted, with its progress and notes.`, { label: "Undo", run: () => { VS.store.restore(snap); VS.app.render(); VS.openWordCard(w.id); } });
  };
  /* "Reset to new" on one word: its schedule starts again; Undo gives it back. ("Start over" is
     only the whole app's, #/reset.) */
  VS.actions["forget"] = async (el) => {
    const id = el.dataset.id;
    const w = VS.byId[id];
    if (!w) return;
    const yes = await VS.confirm({
      title: `Reset “${w.word}” to new?`,
      body: "Its recall schedule starts again from the first day. Notes and sentences are kept.",
      confirmLabel: "Reset to new",
    });
    if (!yes) return;
    const snap = VS.store.snapshot([id]);
    VS.store.forget(id);
    refreshWord(id);
    VS.toast(`“${w.word}” reset to new.`, { label: "Undo", run: () => { VS.store.restore(snap); refreshWord(id); } });
  };

  /* Arabic keyboard left on: the most common "mistake" that isn't one. */
  const ARABIC = /[؀-ۿ]/;
  VS.isArabicTyping = (text) => ARABIC.test(text || "");
  /* Wholly Arabic free text (a note, a difference, a trap written in Arabic):
     Arabic script present and no Latin letters at all. Only then does the
     value take lang="ar" — mixed values keep dir="auto" alone, so an English
     run inside them is not announced (or set) as Arabic. */
  VS.isWhollyArabic = (text) => {
    const t = String(text || "");
    return ARABIC.test(t) && !/[A-Za-z]/.test(t);
  };

  /* The keyboard was left on Arabic (V2.18): the learner pressed the right keys,
     the phone wrote Arabic letters. "شؤفعشممغ" is "actually" on the standard
     Arabic layout (Windows/Mac 101, the one Arab phones copy). Mapped back
     key by key, so the answer counts and the learner learns why it looked odd. */
  const AR_KEYS = { "ض": "q", "ص": "w", "ث": "e", "ق": "r", "ف": "t", "غ": "y", "ع": "u", "ه": "i", "خ": "o", "ح": "p",
    "ج": "[", "د": "]", "ش": "a", "س": "s", "ي": "d", "ب": "f", "ل": "g", "ا": "h", "ت": "j", "ن": "k", "م": "l",
    "ك": ";", "ط": "'", "ئ": "z", "ء": "x", "ؤ": "c", "ر": "v", "ى": "n", "ة": "m", "و": ",", "ز": ".", "ظ": "/" };
  VS.fromArabicKeys = (text) => String(text || "").replace(/لا/g, "b")
    .replace(/[\u0600-\u06FF]/g, (ch) => AR_KEYS[ch] || ch).replace(/[[\];',./]/g, "");

  VS.ui = {
    whenText,

    /**
     * Watch an English input: Arabic letters show a calm note under it
     * ("Your keyboard is in Arabic") instead of letting the answer fail.
     * Returns a function that tells whether the current text is Arabic.
     */
    watchKeyboard(input, opts) {
      if (!input) return () => false;
      input.setAttribute("lang", "en");
      let note = input.closest("label, form, .field-wrap");
      note = input.closest(".add-line") ? input.closest(".add-line").parentElement.querySelector(":scope > .kb-warn")
        : note && note.parentElement && note.parentElement.querySelector(".kb-warn");
      if (!note) {
        note = document.createElement("p");
        note.className = "kb-warn";
        note.setAttribute("role", "status");
        // Under the whole add line, not inside the field: inside, it covered what was typed.
        (input.closest(".add-line") || input.closest("label") || input).insertAdjacentElement("afterend", note);
      }
      const update = () => {
        const on = ARABIC.test(input.value);
        // In an add box Arabic is a way in: the button finds the English word (core/spelling.js).
        const verb = opts && typeof opts.lookup === "string" ? opts.lookup : "Add";
        note.textContent = !on ? ""
          : opts && opts.lookup && VS.autofill.enabled() ? "Arabic? Press " + verb + " and pick the English word."
          : "Your keyboard is in Arabic — switch it to English to type this word.";
        note.hidden = !on;
      };
      input.addEventListener("input", update);
      update();
      return () => ARABIC.test(input.value);
    },

    /**
     * The highlighter under an add field grows with exactly what is typed
     * (canvas measures the text). Arabic draws from the right, in its own face.
     */
    watchMark(input) {
      if (!input) return () => {};
      const ctx = document.createElement("canvas").getContext("2d");
      const draw = () => {
        const cs = getComputedStyle(input);
        ctx.font = cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
        const w = input.value ? ctx.measureText(input.value).width + 8 : 0;
        input.style.setProperty("--mark-w", Math.min(w, input.clientWidth) + "px");
        input.style.backgroundPosition = cs.direction === "rtl"
          ? "right " + Math.max(0, parseFloat(cs.paddingRight) - 4) + "px top 0"
          : (parseFloat(cs.paddingLeft) - 4) + "px 0";
      };
      input.addEventListener("input", draw);
      draw();
      return draw;
    },

    /**
     * Watch an "add a word" input: a word already in the library is named
     * while you type, before you press Add — with a link to it. In wallet
     * mode the note says the word needs no saving here, because it is
     * already learned.
     */
    watchDuplicate(input, after, opts) {
      if (!input || !after) return;
      const note = document.createElement("p");
      note.className = "dup-note";
      note.setAttribute("role", "status");
      note.hidden = true;
      after.insertAdjacentElement("afterend", note);
      const update = () => {
        const twins = VS.words.filter((w) => VS.wordKey(w.word) === VS.wordKey(input.value) && input.value.trim());
        const w = twins[0];
        note.hidden = !w;
        note.innerHTML = w ? String(html`${icon("check", "icon-sm")} <span>“${w.word}” is already in your library${twins.length > 1 ? " (" + twins.length + " meanings)" : ""}. ${
            opts && opts.wallet ? "You don't need it in your wallet." : "Add a different Arabic meaning to keep another one."}</span>
          <a href="#/library?q=${encodeURIComponent(w.word)}">Show it</a>`) : "";
      };
      input.addEventListener("input", update);
      update();
    },

    /** "2026-11-16" → "today" / "yesterday" / "16 Nov" / "16 Nov 2025" */
    dateText(iso) {
      if (!iso) return "";
      if (iso === VS.todayKey()) return "today";
      if (iso === VS.yesterdayKey()) return "yesterday";
      const d = new Date(iso + "T12:00:00");
      const sameYear = d.getFullYear() === new Date().getFullYear();
      return d.toLocaleDateString("en-GB", sameYear ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
    },

    /** Suggestions for tag inputs: every tag already in the library. */
    tagList: () => html`<datalist id="tagList">${VS.allTags().map((t) => html`<option value="${t.tag}">`)}</datalist>`,

    /**
     * The ruler (V4.2): where a word stands on the spaced days 1·3·7·14·30·60 —
     * the same six days the first run promises. Days already reached wear the
     * highlighter (memory); the day the word is on now is solid. `compact`
     * drops the numbers for a one-line list (the end of Recall).
     */
    ruler(box, compact) {
      const days = [1, 3, 7, 14, 30, 60];
      const at = Math.max(0, Math.min(6, box || 0));
      const label = at ? "On the ruler: day " + days[at - 1] + " of 1, 3, 7, 14, 30, 60" : "Not on the ruler yet";
      return html`<ol class="ruler-mini ${compact ? "is-compact" : ""}" role="img" aria-label="${label}">${days.map((d, i) => {
        const cls = i + 1 === at ? "is-now" : i + 1 < at ? "is-past" : "";
        return html`<li class="${cls}">${compact ? "" : html`<b>${d}</b>`}</li>`;
      })}</ol>`;
    },
    levelBadge: (w) => (w.level ? html`<span class="badge ${VS.levelGroup(w.level)}" title="CEFR level">${w.level}</span>` : ""),

    speakButton: (text, label) =>
      html`<button class="speak-btn" type="button" data-action="speak" data-say="${text}" aria-label="${label || "Hear " + text}">${icon("volume", "icon-sm")}</button>`,

    /** The short sense that tells two meanings apart. The AI writes one; for
        older or hand-typed words, the first phrase of the definition stands in
        so the headword is never bare. */
    senseOf: (w) => String(w.sense || VS.senseFrom(w.definition || "") || "").trim(),

    /** One line of a definition: up to its first ";" or about 70 characters,
        trailing full stop trimmed (callers add their own). Shared by Quiz
        feedback and Match status/SR lines. */
    shortDef(t) {
      if (!t) return "";
      const one = String(t).split(/;\s/)[0];
      const cut = one.length > 72 ? one.slice(0, 70).replace(/\s+\S*$/, "") + "…" : one;
      return cut.replace(/[.…]+$/, "");
    },

    /** One of the two places an app-fetched Arabic translation is shown
        (D-019): the word card's "In Arabic" field — the other is the
        lookup page's primary line in views/word-pop.js. */
    arabicLine: (w) => (w && w.arabic ? html`<p lang="ar" dir="rtl">${w.arabic}</p>` : ""),

    /** Pronunciation tips for Arabic speakers (core/sound-traps.js): P/B, V/F, silent letters… */
    soundTraps(w, cls) {
      const tips = VS.soundTraps(w);
      if (!tips.length) return "";
      return html`<ul class="traps ${cls || ""}" aria-label="Pronunciation tips">
        ${tips.map((t) => html`<li>${icon("volume", "icon-sm")}<span><b>${t.title}.</b> ${t.text}</span></li>`)}</ul>`;
    },

    /** The example sentence with the word highlighted when we can find it. */
    example(w) {
      const hit = VS.findInExample(w, true);
      if (!hit) return html`${w.example}`;
      // The highlighter takes the word's preposition with it ("depend on", "afraid of")
      // when the word's usage trap is about that preposition: that pair is the lesson.
      const prep = VS.ui.prepOf(w);
      const m = prep && new RegExp("^(\\s+" + prep + ")\\b", "i").exec(hit.after);
      return m
        ? html`${hit.before}<mark class="mark">${hit.answer}${m[1]}</mark>${hit.after.slice(m[1].length)}`
        : html`${hit.before}<mark class="mark">${hit.answer}</mark>${hit.after}`;
    },

    /** The preposition a word's usage trap teaches ("depend" → "on"), or "". */
    prepOf(w) {
      const t = VS.usageTraps(w).find((x) => x.kind === "prep");
      if (!t) return "";
      const hit = VS.findIn(w, t.right, true);
      const m = hit && /^\s+(on|in|at|to|of|for|with|about|from|by|into)\b/i.exec(hit.after);
      return m ? m[1].toLowerCase() : "";
    },

    /** The example in quotes — or nothing at all when the word has none yet. */
    quote: (w) => (w.example ? html`“${VS.ui.example(w)}”` : ""),

    /**
     * Every word in a sentence becomes a button: tap one to look it up
     * (#/lookup) or keep it in the wallet, with this sentence. `o.tab === false` keeps a card's twenty
     * sentence words out of the tab order; the word page leaves them in.
     * `o.all` also opens the short, common words (in, its): an article
     * promises that any word answers, and a word that does nothing reads
     * as broken. Those words wear a quieter rule so the page stays calm.
     */
    tapWords(text, o) {
      const opts = o || {};
      const skip = /^(a|an|the|and|or|but|if|so|to|of|in|on|at|by|for|with|from|as|is|are|was|were|be|been|being|am|do|does|did|have|has|had|will|would|can|could|should|may|might|must|i|you|he|she|it|we|they|me|him|her|us|them|my|your|his|its|our|their|this|that|these|those|there|here|not|no|yes|than|then|too|very)$/i;
      const parts = String(text || "").split(/([A-Za-z0-9][A-Za-z0-9'’]*)/);
      return html`${parts.map((t, i) => {
        /* Every Latin token is eligible — a one-letter "B"/"A"/"I" or a
           two-letter "up" must answer when tapped (the B1 complaint).
           Multi-letter skip-list words stay plain in default mode and
           open quietly with {all:true}; one-letter words are never plain,
           because a tap that does nothing reads as broken. */
        if (!/^[A-Za-z]/.test(t)) return t;
        const common = skip.test(t);
        if (common && !opts.all && t.length > 1) return t;
        /* A word button is an inline boundary, and a browser may break a
           line between it and the comma that follows. Reading text asks for
           punctuation to cling to its word: keep the mark on the word, but
           paint the punctuation inside the same button. */
        let tail = "";
        if (opts.punctuation && i + 1 < parts.length) {
          const m = /^[,.;:!?…%)\]}’”"]+/.exec(parts[i + 1]);
          if (m) { tail = m[0]; parts[i + 1] = parts[i + 1].slice(1); }
        }
        return VS.raw(`<button class="tap-word${common ? " tap-word-common" : ""}${t.length === 1 ? " is-single" : ""}" type="button" dir="ltr" data-action="word-pop" data-word="${VS.escape(t)}"${opts.tab === false ? ' tabindex="-1"' : ""}>${VS.escape(t + tail)}</button>`);
      })}`;
    },

    /** The English meaning, every word tappable, kept with the meaning as its sentence. */
    defTap(w, o) {
      if (!w.definition) return "";
      return html`<span class="tap-line" data-sentence="${w.definition}" data-source="${w.word}" data-kind="meaning">${VS.ui.tapWords(w.definition, o)}</span>`;
    },

    /** The example with its headword highlighted and every other word tappable. */
    exampleTap(w, o) {
      if (!w.example) return "";
      const hit = VS.findInExample(w, true);
      if (!hit) return html`${w.example}`;
      // The highlighter takes the word's preposition with it ("depend on", "afraid of").
      const prep = VS.ui.prepOf(w);
      const m = prep && new RegExp("^(\\s+" + prep + ")\\b", "i").exec(hit.after);
      const tail = m ? m[1] : "";
      return html`<span class="tap-line" data-sentence="${w.example}" data-source="${w.word}">${VS.ui.tapWords(hit.before, o)}<mark class="mark">${hit.answer}${tail}</mark>${VS.ui.tapWords(hit.after.slice(tail.length), o)}</span>`;
    },

    /** English text that may quote Arabic («يعتمد على»): each Arabic run is isolated,
        so the line reads in the right order in both directions. In an Arabic
        sentence, the English words are isolated too — otherwise the Arabic
        isolates make the bidi algorithm lay the English runs out in the
        wrong order (first word left, second word right). */
    mixed(text, o) {
      const opts = o || {};
      const raw = String(text || "");
      const rtl = this.textDir(raw) === "rtl";
      const AR = "\\u0600-\\u06FF\\u0750-\\u077F\\u08A0-\\u08FF\\uFB50-\\uFDFF\\uFE70-\\uFEFF";
      const JOIN = AR + "\\u064B-\\u065F\\u0670\\u06D6-\\u06ED\\s،؛؟٪ـ-";
      const run = new RegExp("«?([" + AR + "](?:[" + JOIN + "]*[" + AR + "])?)»?", "g");
      // Split keeps the captured Arabic runs at the odd indices.
      const parts = raw.split(run);
      const english = (s) => {
        let out = "", last = 0, m;
        const words = /[A-Za-z][A-Za-z0-9'’\-]*(?:[ \t]+[A-Za-z][A-Za-z0-9'’\-]*)*/g;
        while ((m = words.exec(s))) {
          out += VS.escape(s.slice(last, m.index)) + '<bdi dir="ltr">' + VS.escape(m[0]) + "</bdi>";
          last = m.index + m[0].length;
        }
        return out + VS.escape(s.slice(last));
      };
      const html = parts.map((s, i) => i % 2
        ? '<bdi class="ar-chip" lang="ar" dir="rtl">' + VS.escape(s) + "</bdi>"
        : opts.tap
          ? (rtl ? '<bdi dir="ltr">' + String(this.tapWords(s, opts)) + "</bdi>" : String(this.tapWords(s, opts)))
          : rtl ? english(s) : VS.escape(s)).join("");
      return VS.raw(html);
    },

    /** The direction a mixed line should read: its first letter decides.
        `dir="auto"` cannot do this job once the Arabic runs are wrapped in
        `<bdi dir="rtl">` — the parent skips them and finds the English word
        first, laying an Arabic sentence out left to right. */
    textDir(text) {
      const first = String(text || "").match(/[A-Za-z\u0600-\u06FF]/);
      return first && /[\u0600-\u06FF]/.test(first[0]) ? "rtl" : "ltr";
    },

    /** How common the word is (core/frequency.js): a quiet label, no meter.
        `line` adds the teacher's sentence about what that means. */
    freq(w, line) {
      const b = VS.frequency.band(w);
      if (!b) return "";
      const meter = html`<span class="freq" data-level="${b.level}" title="${b.line}">
        <span class="freq-label">${b.label}</span></span>`;
      return line ? html`<p class="freq-row">${meter}<span class="hint">${b.line}</span></p>` : meter;
    },

    /** The IPA, with the stress drawn as a teacher would: o O o o. */
    ipa(w) {
      if (!w.ipa) return "";
      const st = VS.stress(w.ipa);
      // Dictionaries write the English r two ways (/ɹ/ and /r/): learners see one.
      return html`<span class="ipa">${VS.ipaText(w)}</span>${st ? html`
        <span class="stress" role="img" title="Say the big one louder and longer"
          aria-label="Stress on syllable ${st.stressed + 1} of ${st.count}">${Array.from({ length: st.count }, (_, i) =>
            html`<i class="${i === st.stressed ? "is-on" : ""}"></i>`)}</span>` : ""}`;
    },

    /**
     * What Arab learners get wrong with this word (core/usage-traps.js):
     * the mistake, the fix, and why. `limit` keeps a card short.
     */
    usage(w, limit, cls) {
      const traps = VS.usageTraps(w).slice(0, limit || 3);
      if (!traps.length) return "";
      return html`
        <div class="usage ${cls || ""}" aria-label="What Arab learners often get wrong">
          ${traps.map((t) => VS.ui.usageTrap(w, t))}
        </div>`;
    },

    /** One trap on its own. The word card titles the chapter with its label,
        so `showKind` is off there and on in Recall, Write and Quiz. */
    usageTrap(w, t, showKind) {
      return html`
        <div class="usage-trap">
          ${showKind === false ? "" : html`<p class="usage-kind">${t.label}</p>`}
          ${t.wrong ? html`<p class="usage-wrong">${icon("x", "icon-sm")}<span>${t.wrong}</span></p>` : ""}
          ${t.right ? html`<p class="usage-right">${icon("check", "icon-sm")}<span>${t.right}</span></p>` : ""}
          ${t.why ? html`<p class="usage-why" dir="${VS.ui.textDir(t.why)}"
            data-sentence="${t.why}" data-source="${w.word}" data-kind="mistake">${VS.ui.mixed(t.why, { tap: true })}</p>` : ""}
        </div>`;
    },

    /** Where the learner met the word: their own sentence, the strongest cue there is. */
    context(w, cls) {
      if (!w.context) return "";
      const hit = VS.findIn(w, w.context, true);
      return html`
        <figure class="met ${cls || ""}">
          <figcaption>${icon("book", "icon-sm")}<span>Where you met it${w.source ? html`, <span class="met-source" ${VS.isArabicTyping(w.source) ? VS.raw('lang="ar" dir="rtl"') : ""}>${w.source}</span>` : ""}</span></figcaption>
          <blockquote dir="auto">${hit ? html`${hit.before}<mark class="mark">${hit.answer}</mark>${hit.after}` : w.context}</blockquote>
        </figure>`;
    },

    /** Sentences the learner wrote with the word (Use it). `withHead` off
        when the section already says "Your sentences". */
    mine(w, removable, withHead) {
      if (!w.mine || !w.mine.length) return "";
      return html`
        <div class="mine">
          ${withHead === false ? "" : html`<p class="mine-head">Your sentences</p>`}
          <ul>${w.mine.map((m, i) => {
            const hit = VS.findIn(w, m, true);
            const unsure = VS.sentenceUnsure(w, m);
            // Kept against a warning: show the teacher's red pen on the mistake and the fix, one tap away.
            const trap = unsure ? VS.findUsageMistakes(m)[0] : null;
            const fixed = trap ? VS.fixSentence(m, trap) : "";
            const found = trap && trap.bad.exec(" " + m + " ");
            const bad = found ? found[0].trim() : "";
            const at = bad ? m.indexOf(bad) : -1;
            const body = unsure && at >= 0
              ? html`${m.slice(0, at)}<del class="pen-wrong">${bad}</del>${m.slice(at + bad.length)}`
              : hit ? html`${hit.before}<mark class="mark">${hit.answer}</mark>${hit.after}` : m;
            return html`<li class="${unsure ? "is-unsure" : ""}" dir="auto"><span>${body}${unsure
                ? html`<small class="mine-unsure" dir="${fixed ? "ltr" : trap ? VS.ui.textDir(trap.why) : "ltr"}">${fixed
                    ? html`One thing to fix: <b>${fixed}</b>`
                    : trap ? html`${VS.ui.mixed(trap.why)}` : "May have a mistake — not used in Recall"}</small>
                  ${fixed && removable ? html`<button class="link-btn mine-fix" type="button" data-action="sentence-fix" data-id="${w.id}" data-index="${i}">Use the fix</button>` : ""}` : ""}</span>
              ${removable ? html`<button class="icon-btn mine-del" type="button" data-action="sentence-remove" data-id="${w.id}" data-index="${i}" aria-label="Remove this sentence">${icon("x", "icon-sm")}</button>` : ""}</li>`;
          })}</ul>
        </div>`;
    },

    /** "More examples": real sentences from Tatoeba, fetched only when the learner asks. */
    moreExamples: (w) => html`
      <div class="more-ex">
        <button class="link-btn" type="button" data-action="word-examples" data-id="${w.id}">More examples</button>
        <div class="more-ex-list" aria-live="polite"></div>
      </div>`,

    /** The words it goes with ("heavy rain", "subtle difference"): English puts words together its own way. */
    goes: (w, cls) => (w.goes && w.goes.length
      ? html`<div class="rel ${cls || ""}"><span class="rel-label">Goes with</span><span class="rel-chips">${w.goes.map((g) => html`<span class="rel-chip">${g}</span>`)}</span></div>` : ""),

    /** Similar words: another way in to the same meaning. */
    similar: (w, cls) => (w.synonyms && w.synonyms.length
      ? html`<div class="rel ${cls || ""}"><span class="rel-label">Similar</span><span class="rel-chips">${w.synonyms.map((g) => html`<span class="rel-chip">${g}</span>`)}</span></div>` : ""),

    /** Opposites: the other end of the same idea, a second hook in memory. */
    opposites: (w, cls) => (w.antonyms && w.antonyms.length
      ? html`<div class="rel ${cls || ""}"><span class="rel-label">Opposite</span><span class="rel-chips">${w.antonyms.map((g) => html`<span class="rel-chip">${g}</span>`)}</span></div>` : ""),

    /** Your note for a word, editable in place. Saved when you leave the box. */
    noteBox(w) {
      const note = VS.store.note(w.id);
      return html`
        <label class="note">
          <span class="note-head">
            <span class="note-label">${icon("bulb", "icon-sm")} My note</span>
          </span>
          <textarea data-note="${w.id}" rows="2" maxlength="500" dir="auto" ${VS.isWhollyArabic(note) ? VS.raw('lang="ar"') : ""} aria-label="My note"
            placeholder="A memory trick: anything that helps you remember it">${note}</textarea>
        </label>`;
    },

    /** Tags as small chips that open the library filtered by that tag. */
    tags: (w) => w.tags.map((t) => html`<a class="tag" href="#/library?tag=${encodeURIComponent(t)}">#${t}</a>`),

    /** The small tag on a word row whose spelling looks wrong. */
    checkFlag(w) {
      return w.check && w.check.kind === "spelling" ? html`<span class="word-row-flag">Check spelling</span>` : "";
    },

    /**
     * The line at the top of a word whose spelling looks wrong (core/autofill.js
     * sets the flag): a probable typo with its fix. Everything the app teaches
     * is built on this word, so it asks first.
     */
    checkLine(w) {
      const c = w.check;
      if (!c || c.kind !== "spelling") return "";
      return html`
        <div class="word-check" role="note">
          ${c.fix
            ? html`<span>${icon("bulb", "icon-sm")} No dictionary knows “${w.word}”. Did you mean <b>${c.fix}</b>?</span>
                   <button class="btn btn-primary" type="button" data-action="word-respell" data-id="${w.id}" data-fix="${c.fix}">Change to “${c.fix}”</button>`
            : html`<span>${icon("bulb", "icon-sm")} No dictionary knows “${w.word}”. Check the spelling before you learn it.</span>
                   <button class="btn btn-tonal" type="button" data-action="word-edit" data-id="${w.id}">Edit</button>`}
          <button class="btn btn-quiet" type="button" data-action="word-check-ok" data-id="${w.id}">It's right</button>
        </div>`;
    },

    /**
     * One row in a word list: a button that opens the whole word card, and
     * the hear button beside it (never inside it — a row is one action,
     hearing is another; deletion lives in the card and bulk menus).
     * The row reads word, optional sense and one clipped example
     * in the text column, with the facts (status, type, level, frequency,
     * note) in their own column beside it — a second row under the text on
     * narrow screens, a right-aligned stack from 1024px. The sense gets
     * its own line so a long one is readable instead of fighting the
     * headword for the same width. The type/level separator is a
     * `.word-row-sep` element so the desktop stack can hide it — a
     * text-node middot could not be hidden by CSS.
     */
    wordRow(w) {
      const s = VS.store.status(w.id);
      const state = s === "mastered" ? "Mastered" : s === "learning" ? "Learning" : "New";
      const waiting = VS.autofill.pending(w.id);
      const sense = VS.ui.senseOf(w);
      return html`
        <div class="word-row ${VS.justAdded.has(w.id) ? "just-added" : ""}" data-status="${s}" data-id="${w.id}">
          <button class="word-row-open" type="button" data-action="word-open" data-id="${w.id}">
            <i class="word-row-dot" aria-hidden="true"></i>
            <span class="word-row-text">
              <span class="word-row-head">
                <b lang="en" title="${w.word}">${VS.cap(w.word)}</b>
                ${sense ? html`<span class="sr-only">, meaning </span><span class="sense" title="${sense}">${sense.toLowerCase().replace(/\bi\b/g, "I")}</span>` : ""}
              </span>
              ${w.example ? html`<span class="word-row-ex" dir="auto" title="${w.example}">${w.example}</span>` : ""}
            </span>
            <span class="word-row-meta word-row-facts">
              ${waiting ? html`<span class="word-row-filling">${navigator.onLine ? "Filling in…" : "Fills in when online"}</span>`
                : html`<span class="word-row-state" data-s="${s}">${state}</span>`}<span class="word-row-sep" aria-hidden="true">·</span>
              ${w.check && w.check.kind === "spelling" ? "" : html`<span class="word-row-type">${w.type}${w.level ? html`<span class="word-row-sep" aria-hidden="true">·</span><span class="word-row-level ${VS.levelGroup(w.level)}" title="CEFR level"><span class="sr-only">CEFR level </span>${w.level}</span>` : ""}</span>`}
              ${w.check && w.check.kind === "spelling" ? "" : VS.frequency.band(w) ? html`<span class="word-row-freq"><span class="sr-only">${VS.frequency.band(w).line} </span>${VS.frequency.band(w).label}</span>` : ""}
              ${VS.ui.checkFlag(w)}
              ${VS.store.note(w.id) ? html`<span class="word-row-note" title="You wrote a note on this word">${icon("bulb", "icon-sm")}</span>` : ""}
            </span>
          </button>
          ${VS.ui.speakButton(w.word, `Hear “${w.word}”`)}
        </div>`;
    },

    /**
     * One row in the Library's table. The same word data as wordRow, laid
     * out as columns (word · meaning and example · level · type ·
     * frequency · status) from 1024px, and as a two-line card below it.
     * The row stays one button; hearing the word is its own button beside.
     */
    libraryWordRow(w) {
      const s = VS.store.status(w.id);
      const state = s === "mastered" ? "Mastered" : s === "learning" ? "Learning" : "New";
      const waiting = VS.autofill.pending(w.id);
      const sense = VS.ui.senseOf(w);
      const band = VS.frequency.band(w);
      const awaiting = w.check && w.check.kind === "spelling";
      return html`
        <div class="lib-row ${VS.justAdded.has(w.id) ? "just-added" : ""}" data-status="${s}" data-id="${w.id}">
          <button class="lib-row-open" type="button" data-action="word-open" data-id="${w.id}">
            <span class="lib-word">
              <b lang="en" title="${w.word}">${VS.cap(w.word)}</b>
              ${VS.ui.checkFlag(w)}
            </span>
            <span class="lib-meaning">
              ${sense ? html`<span class="lib-sense" title="${sense}">${sense.toLowerCase().replace(/\bi\b/g, "I")}</span>` : ""}
              ${w.example ? html`<span class="lib-ex" dir="auto" title="${w.example}">${w.example}</span>` : ""}
            </span>
            <span class="lib-level">${w.level ? html`<span class="word-row-level ${VS.levelGroup(w.level)}" title="CEFR level"><span class="sr-only">CEFR level </span>${w.level}</span>` : ""}</span>
            <span class="lib-type">${awaiting ? "" : (w.type || "")}</span>
            <span class="lib-freq">${awaiting || !band ? "" : html`<span class="sr-only">${band.line} </span>${band.label}`}</span>
            <span class="lib-status" data-s="${s}">${waiting ? "Filling in…" : html`<i aria-hidden="true"></i>${state}`}</span>
          </button>
          ${VS.ui.speakButton(w.word, `Hear “${w.word}”`)}
        </div>`;
    },

    /**
     * The word page (#/word?id=…): one word as a dictionary entry on a single
     * sheet (docs/DESIGN.md → The word page). Built only for this page, so a
     * list of 1,000 rows stays light; VS.openWordCard navigates there.
     * The sheet keeps its two old hooks (.word-card-body inside .word-entry):
     * Edit, Fill in with AI and the meanings list all find the word through
     * them, and the title keeps its class for mount's landing focus.
     */
    wordCard(w) {
      const s = VS.store.status(w.id);
      const e = VS.store.word(w.id);
      const sense = VS.ui.senseOf(w);
      const tips = VS.soundTraps(w);
      const traps = VS.usageTraps(w);
      const mine = w.mine || [];
      const band = VS.frequency.band(w);
      const state = s === "mastered" ? "Mastered" : s === "learning" ? "Learning" : "New";
      // Tricky is the store's own gate (trickyWords): 3+ wrong, more wrong
      // than half the right ones, not yet mastered.
      const tricky = e.wrong >= 3 && e.wrong > e.right / 2 && e.box < 4;
      const missing = !(w.definition && w.example && w.arabic && w.ipa);
      // The word's forms by type — mirrors formsHint in core/practice.js
      // (private there): verbs inflect, a single noun takes its plural,
      // anything else has nothing honest to list.
      const formsFor = () => {
        const clean = String(w.word || "").trim();
        const headRaw = clean.split(/\s+/)[0] || "";
        const head = headRaw.toLowerCase();
        const rest = clean.slice(headRaw.length);
        if (/verb/i.test(w.type || "")) {
          const irr = (VS.IRREGULAR && VS.IRREGULAR[head]) || [];
          if (irr.length) return [headRaw + rest].concat(irr.slice(0, 2).map((f) => f + rest));
          // Regular endings spelled as they are really spelled (study →
          // studies/studied, die → dying, stop → stopped): the same rules
          // VS.wordForms judges answers by, minus its extra candidates.
          const third = /(s|x|z|ch|sh|o)$/.test(head) ? head + "es" : /[^aeiou]y$/.test(head) ? head.slice(0, -1) + "ies" : head + "s";
          const doubles = /^[^aeiou]*[aeiou][bdgklmnprt]$/.test(head) || (/[^aeiou][aeiou][bdgmnprt]$/.test(head) && head.length <= 4);
          const past = /e$/.test(head) ? head + "d" : /[^aeiou]y$/.test(head) ? head.slice(0, -1) + "ied"
            : doubles ? head + head.slice(-1) + "ed" : head + "ed";
          const ing = /ie$/.test(head) ? head.slice(0, -2) + "ying"
            : /e$/.test(head) && !/ee$/.test(head) ? head.slice(0, -1) + "ing"
            : doubles ? head + head.slice(-1) + "ing" : head + "ing";
          return [headRaw + rest, third + rest, past + rest, ing + rest];
        }
        if (w.type === "Noun" && !/\s/.test(clean)) {
          return [headRaw, /(s|x|z|ch|sh)$/.test(head) ? head + "es" : /[^aeiou]y$/.test(head) ? head.slice(0, -1) + "ies" : head + "s"];
        }
        return [];
      };
      const around = [
        ["Goes with", w.goes || []],
        ["Similar", w.synonyms || []],
        ["Opposite", w.antonyms || []],
        ["Word forms", formsFor()],
      ].filter((g) => g[1].length);
      // One line of facts under the headword: IPA and stress first, then
      // type, level and frequency as plain text (no chips), Tricky last.
      const metaParts = [];
      if (w.type) metaParts.push(html`<span>${w.type}</span>`);
      if (w.level) metaParts.push(html`<b class="word-meta-level ${VS.levelGroup(w.level)}">${w.level}</b>`);
      if (band) metaParts.push(html`<span>${band.label}</span>`);
      if (tricky) metaParts.push(html`<span>Tricky</span>`);
      const dot = () => html`<span aria-hidden="true"> · </span>`;
      // Every trap source on one part of the sheet: AVOID struck through,
      // SAY in ink, the why aligned with the sentences. No icons, no tiles.
      const mistakesBody = html`<div class="word-mistakes">${traps.map((t) => html`
        <div class="word-mistake">
          ${t.wrong ? html`<b class="word-mistake-lab is-avoid">AVOID</b><span class="pen-wrong">${t.wrong}</span>` : ""}
          ${t.right ? html`<b class="word-mistake-lab is-say">SAY</b><span class="word-mistake-right">${t.right}</span>` : ""}
          ${t.why ? html`<p class="word-mistake-why" dir="${VS.ui.textDir(t.why)}" data-sentence="${t.why}" data-source="${w.word}" data-kind="mistake">${VS.ui.mixed(t.why, { tap: true })}</p>` : ""}
        </div>`)}</div>`;
      // The hook's own headword wears the mark, as in the example and the
      // learner's sentences; the rest stays tappable word by word.
      const memoryHit = w.memory ? VS.findIn(w, w.memory, true) : null;
      const memoryBody = w.memory ? html`<p class="word-remember-text" dir="${VS.ui.textDir(w.memory)}"
          data-sentence="${w.memory}" data-source="${w.word}" data-kind="memory">${memoryHit
            ? html`${VS.ui.mixed(memoryHit.before, { tap: true })}<mark class="mark">${memoryHit.answer}</mark>${VS.ui.mixed(memoryHit.after, { tap: true })}`
            : VS.ui.mixed(w.memory, { tap: true })}</p>` : "";
      const phraseBtn = (p) => html`<button class="tap-word" type="button" data-action="word-pop" data-word="${p}" data-sentence="${p}" data-source="${w.word}" dir="ltr">${p}</button>`;
      const aroundBody = html`<dl class="word-around">${around.map(([label, list]) => html`
        <div class="word-around-row"><dt>${label}</dt><dd>${list.map((p, i) => html`${i ? " · " : ""}${phraseBtn(p)}`)}</dd></div>`)}</dl>`;
      const soundsBody = html`${tips.map((t) => html`<p class="word-sound-line"><b>${t.title}.</b> ${t.text}</p>`)}`;
      const metHit = w.context ? VS.findIn(w, w.context, true) : null;
      const whereBody = w.context ? html`
        <blockquote class="word-met-quote" dir="auto">${metHit ? html`${metHit.before}<mark class="mark">${metHit.answer}</mark>${metHit.after}` : w.context}</blockquote>
        ${w.source ? html`<p class="word-met-source">From <span class="met-source"${VS.isArabicTyping(w.source) ? VS.raw(' lang="ar" dir="rtl"') : ""}>${w.source}</span></p>` : ""}`
        : html`<p class="word-band-note">Add the sentence where you first saw this word. It becomes your first cue in Recall.</p>
          <button class="btn btn-tonal" type="button" data-action="word-edit" data-id="${w.id}">Add where you met it</button>`;
      const mineBody = html`
        ${mine.length ? VS.ui.mine(w, true, false) : html`<p class="word-band-note">No sentences yet — write one and it can come back in Recall.</p>`}
        <a class="btn btn-tonal word-write" href="#/word/write?id=${encodeURIComponent(w.id)}">${icon("pen", "icon-sm")} ${mine.length ? "Write another sentence" : "Write a sentence"}</a>`;
      const recallBody = html`
        <div class="word-recall-head">
          <span>${s === "new" ? "First recall" : "Next recall"}</span>
          <b>${s === "new" ? "not yet" : whenText(e.due)}</b>
        </div>
        ${VS.ui.ruler(e.box)}
        ${s === "new" ? html`<p class="word-band-note word-recall-note">One right answer starts this word's 1 · 3 · 7 · 14 · 30 · 60 path.</p>` : ""}
        <div class="word-recall-foot">
          <span class="word-recall-score">${s === "new" ? `added ${VS.ui.dateText(w.added)}` : `${e.right} right · ${e.wrong} wrong`}</span>
          ${s === "new" ? "" : html`<button class="link-btn word-reset-btn" type="button" data-action="forget" data-id="${w.id}">Reset progress</button>`}
        </div>`;
      const noteBody = html`
        ${VS.ui.noteBox(w)}
        <div class="word-tags-line">
          <span class="word-tags-label">Tags</span>
          ${w.tags.length ? html`<span class="word-tags-list">${VS.ui.tags(w)}</span>` : ""}
          <button class="link-btn word-tag-add-btn" type="button" data-action="word-tag-add" aria-expanded="false" aria-controls="wordTagForm">+ Add tag</button>
        </div>
        <div class="word-tag-form" id="wordTagForm" hidden>
          <input class="word-tag-input" name="tag" type="text" maxlength="40" autocomplete="off" placeholder="New tag" aria-label="New tag">
          <button class="btn btn-tonal" type="button" data-action="word-tag-add-confirm" data-id="${w.id}">Add tag</button>
          <button class="btn btn-quiet" type="button" data-action="word-tag-add-cancel">Cancel</button>
        </div>`;
      const meaningBody = html`
        ${w.definition
          ? html`<p class="word-definition" dir="auto">${VS.ui.defTap(w)}</p>`
          : html`<p class="word-band-note">No definition yet.
              <button class="link-btn" type="button" data-action="word-edit" data-id="${w.id}">Add a definition</button></p>`}
        ${VS.autofill.enabled() ? html`<button class="link-btn word-other" type="button" data-action="meaning-list" data-id="${w.id}" aria-expanded="false">${w.definition ? "Other meanings" : "Find a meaning"}</button>` : ""}
        <div class="meanings" aria-live="polite"></div>`;
      const example = w.example
        ? html`
          <figure class="word-example">
            <blockquote dir="auto">“${VS.ui.exampleTap(w)}”</blockquote>
          </figure>
          <div class="word-ex-tools">
            <button class="word-hear" type="button" data-action="speak" data-say="${w.example}" aria-label="Hear the sentence">${icon("volume", "icon-sm")}<span>Hear it</span></button>
            ${VS.ui.moreExamples(w)}
          </div>`
        : html`<p class="hint word-no-ex">No example yet.
            <button class="link-btn" type="button" data-action="word-edit" data-id="${w.id}">Add an example</button></p>`;
      // The Practise menu, word-scoped: the same five doors as the Library's
      // menu over this one word. Match needs two words, so it stays out;
      // Recall rides the cards door (there is no word-scoped recall route).
      const modes = [["write", "Use it", "In a sentence", "pen"], ["spell", "Spell", "Hear it, type it", "spell"]]
        .concat(VS.listen && VS.listen.supported ? [["speak", "Speak", "Say it aloud", "mic"]] : [])
        .concat([["quiz", "Quiz", "Pick the answer", "quiz"], ["cards", "Recall", "Flip and recall", "cards"]]);
      const practiseMenu = (cls) => html`
        <details class="word-menu word-practise ${cls}">
          <summary class="btn btn-primary word-practise-btn" aria-expanded="false">${icon("play", "icon-sm")} Practise this word ${icon("chevron-down", "icon-sm word-chev")}</summary>
          <div class="word-menu-panel word-practise-panel">
            ${modes.map(([m, l, hint, ico]) => html`<a class="word-menu-item" href="#/word/${m}?id=${encodeURIComponent(w.id)}">
              <span class="word-menu-ico">${icon(ico, "icon-sm")}</span><span class="word-menu-text"><b>${l}</b><small>${hint}</small></span></a>`)}
          </div>
        </details>`;
      const moreMenu = html`
        <details class="word-menu word-more">
          <summary class="icon-btn word-more-btn" aria-expanded="false" aria-label="More actions" title="More actions">${icon("more")}</summary>
          <div class="word-menu-panel word-more-panel">
            <button class="btn btn-quiet word-menu-item" type="button" data-action="word-image" data-id="${w.id}"><span class="word-menu-ico">${icon("image", "icon-sm")}</span><span class="word-menu-text">Card image</span></button>
            <a class="btn btn-quiet word-menu-item" href="#/share?ids=${encodeURIComponent(w.id)}"><span class="word-menu-ico">${icon("share", "icon-sm")}</span><span class="word-menu-text">Share</span></a>
            <button class="btn btn-danger-quiet word-menu-item word-menu-danger" type="button" data-action="word-delete" data-id="${w.id}" aria-label="Delete “${w.word}”"><span class="word-menu-ico">${icon("trash", "icon-sm")}</span><span class="word-menu-text">Delete</span></button>
          </div>
        </details>`;
      const hero = html`
        <header class="word-hero">
          <div class="word-hero-grid">
            <div class="word-hero-main">
              <p class="word-status" data-s="${s}"><i class="word-status-dot" aria-hidden="true"></i>${state}</p>
              <div class="word-title-row">
                <h1 class="word-card-title word-hero-word" id="wordCardTitle" tabindex="-1"><mark class="mark" lang="en">${VS.cap(w.word)}</mark></h1>
                ${VS.ui.speakButton(w.word, `Hear “${w.word}”`)}
                <button class="link-btn word-slow" type="button" data-action="speak" data-say="${w.word}" data-rate="0.7" aria-label="Hear “${w.word}” slowly">Slow</button>
              </div>
              ${sense ? html`<p class="word-sense">${sense.toLowerCase().replace(/\bi\b/g, "I")}</p>` : ""}
              ${(w.ipa || metaParts.length) ? html`<p class="word-meta">${w.ipa ? VS.ui.ipa(w) : ""}${w.ipa && metaParts.length ? dot() : ""}${metaParts.map((p, i) => html`${i ? dot() : ""}${p}`)}</p>` : ""}
            </div>
            <div class="word-hero-ar">
              <p class="word-ar-label">In Arabic</p>
              ${VS.ui.arabicLine(w) || html`<p class="word-ar-empty">${VS.autofill.pending(w.id) ? (navigator.onLine ? "Filling in…" : "Fills in when online") : "No Arabic meaning yet."}</p>`}
            </div>
          </div>
          <div class="word-hero-actions">
            ${practiseMenu("word-practise-hero")}
            <button class="btn btn-tonal" type="button" data-action="word-edit" data-id="${w.id}">Edit</button>
            ${missing ? html`<button class="link-btn word-ai-btn" type="button" data-action="word-ai" data-id="${w.id}">${icon("sparkles", "icon-sm")} Fill in with AI</button>` : ""}
            ${moreMenu}
          </div>
          ${VS.ui.checkLine(w)}
        </header>`;
      const row = (key, title, body, opts) => html`
        <section class="word-row${opts && opts.tight ? " word-row-tight" : ""}" id="word-${key}" data-spy="${(opts && opts.spy) || "word-" + key}">
          <h2 class="word-row-label">${title}</h2>
          <div class="word-row-body">${body}</div>
        </section>`;
      const navIds = wordNavFor(w);
      const at = navIds.indexOf(w.id);
      const prevW = at > 0 ? VS.byId[navIds[at - 1]] : null;
      const nextW = at >= 0 && at < navIds.length - 1 ? VS.byId[navIds[at + 1]] : null;
      const asideItems = [
        ["word-meaning", "Meaning"],
        ["word-example", "Example"],
        traps.length ? ["word-mistakes", "Mistakes to avoid"] : null,
        w.memory ? ["word-remember", "Remember"] : null,
        around.length ? ["word-around", "Words around it"] : null,
        tips.length ? ["word-sounds", "Sounds"] : null,
        ["word-memory", "Your memory"],
      ].filter(Boolean);
      return html`
        <div class="word-layout-root">
          <div class="word-mini" aria-hidden="true" inert>
            <div class="word-mini-bar">
              <span class="word-mini-word" lang="en">${VS.cap(w.word)}</span>
              ${VS.ui.speakButton(w.word, `Hear “${w.word}”`)}
              <span class="word-mini-practise">${practiseMenu("word-practise-mini")}</span>
            </div>
          </div>
          <div class="word-grid">
            <div class="word-main">
              <div class="word-sheet">
                <div class="word-card-toast" role="status" aria-live="polite" hidden>
                  ${icon("info", "icon-sm")}
                  <span class="word-card-toast-text"></span>
                  <button class="word-card-toast-action" type="button" data-action="card-toast-action" hidden></button>
                </div>
                <div class="word-card-body">
                  <div class="word-entry">
                    ${hero}
                    ${row("meaning", "Meaning", meaningBody, { tight: true })}
                    ${row("example", "Example", example, { tight: true })}
                    ${traps.length ? row("mistakes", "Mistakes to avoid", mistakesBody) : ""}
                    ${w.memory ? row("remember", "Remember", memoryBody) : ""}
                    ${around.length ? row("around", "Words around it", aroundBody) : ""}
                    ${tips.length ? row("sounds", "Sounds", soundsBody) : ""}
                    <div class="word-band" id="word-memory" data-spy="word-memory">Your memory of this word</div>
                    ${row("where", "Where you met it", whereBody, { spy: "word-memory" })}
                    ${row("mine", "Your sentences", mineBody, { spy: "word-memory" })}
                    ${row("recall", "Recall", recallBody, { spy: "word-memory" })}
                    ${row("note", "Note and tags", noteBody, { spy: "word-memory" })}
                  </div>
                </div>
              </div>
              ${prevW || nextW ? html`<nav class="word-prevnext" aria-label="More words">
                ${prevW ? html`<a class="btn btn-tonal word-prev" href="#/word?id=${encodeURIComponent(prevW.id)}" aria-label="Previous word: ${prevW.word}">${icon("chevron-right", "icon-sm word-chev-prev")} Previous word</a>` : ""}
                ${nextW ? html`<a class="btn btn-tonal word-next" href="#/word?id=${encodeURIComponent(nextW.id)}" aria-label="Next word: ${nextW.word}">Next word ${icon("chevron-right", "icon-sm")}</a>` : ""}
              </nav>` : ""}
              <p class="word-shortcuts">H hear · P practise · E edit · ← → previous or next word</p>
            </div>
            <aside class="word-aside">
              <nav aria-label="On this page">
                <p class="word-aside-label">On this page</p>
                ${asideItems.map(([id, label], i) => html`<a class="word-aside-link${i === 0 ? " is-active" : ""}" href="#${id}" data-spy="${id}"${i === 0 ? VS.raw(' aria-current="location"') : ""}><span class="word-aside-dot" aria-hidden="true"></span><span>${label}</span></a>`)}
              </nav>
            </aside>
          </div>
        </div>`;
    },

    /**
     * The correct spelling, letter by letter: green for letters you wrote in
     * the right order, red (underlined) for letters you missed or got wrong.
     * Uses the longest common subsequence, so one missing letter in the middle
     * doesn't turn every letter after it red ("recieve" vs "receive").
     */
    letters(typed, answer) {
      const a = [...answer.toLowerCase()];
      const t = [...typed.toLowerCase()];
      const L = Array.from({ length: a.length + 1 }, () => new Array(t.length + 1).fill(0));
      for (let i = a.length - 1; i >= 0; i--)
        for (let j = t.length - 1; j >= 0; j--)
          L[i][j] = a[i] === t[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
      const hit = new Set();
      for (let i = 0, j = 0; i < a.length && j < t.length;) {
        if (a[i] === t[j]) { hit.add(i); i++; j++; }
        else if (L[i + 1][j] >= L[i][j + 1]) i++;
        else j++;
      }
      return [...answer].map((ch, i) =>
        ch === " " ? html`<span class="ch-space"> </span>` : html`<span class="${hit.has(i) ? "ch-ok" : "ch-bad"}">${ch}</span>`);
    },

    /** Top of every activity: one exit, a short title with its scope, and
        the round's progress. `undo`: show "Undo" — takes back a mis-tap.
        `sub`: the quiet scope line ("Whole library", "Due today"). */
    /**
     * One counter for every activity (V2.2): `total` is the words in the round and
     * never grows; a word coming back is counted in `again` ("3 of 8 · 2 to try
     * again"), and the bar only moves forward.
     */
    activityHead({ back, title, sub, index, total, combo, undo, again }) {
      const bump = combo !== VS.ui.lastCombo;   // pulse only when the streak just changed
      if (bump && combo >= 3) setTimeout(() => VS.sfx.play("combo", combo), 160);
      VS.ui.lastCombo = combo;
      const pos = Math.min(index, total);
      const pct = total ? Math.round((pos / total) * 100) : 0;
      const chunk = total > 20 ? Math.ceil(total / 20) : 1;
      const nseg = total > 0 ? Math.ceil(total / chunk) : 0;
      const segs = Array.from({ length: nseg }, (_, k) => {
        const start = k * chunk, end = Math.min(total, start + chunk);
        const cls = end <= pos ? "is-done" : (pos >= start && pos < end) ? "is-now" : "";
        return html`<i class="${cls}"></i>`;
      });
      return html`
        <header class="activity-head">
          <div class="row">
            <a class="icon-btn" href="${back}" aria-label="Leave this activity">${icon("x")}</a>
            <div class="activity-title">
              <h1>${title}</h1>
              ${sub ? html`<p class="activity-sub">${sub}</p>` : ""}
            </div>
            ${combo >= 2 ? html`<span class="combo ${bump ? "bump" : ""}" title="Right answers in a row">${icon("flame", "icon-sm")} <b>${combo}</b><span class="combo-word" aria-hidden="true"> in a row</span><span class="sr-only">${combo} right answers in a row</span></span>` : ""}
            ${undo ? html`<button class="btn btn-quiet btn-undo" type="button" data-action="undo" title="Take back the last answer (U)" aria-label="Undo the last answer">${icon("undo", "icon-sm")}<span>Undo</span></button>` : ""}
            <span class="count" aria-live="polite">${index >= total && again ? html`Once more` : html`${Math.min(index + 1, total)} of ${total}`}${again ? html`<span class="count-again"><span class="count-long"> · ${again} to try again</span><span class="count-short" aria-hidden="true"> · +${again}</span></span>` : ""}</span>
          </div>
          <div class="progress" role="progressbar" aria-label="${title} progress" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${pos}">
            <i style="--value:${pct / 100}"></i>
            <div class="activity-segments" aria-hidden="true">${segs}</div>
          </div>
        </header>`;
    },

    /**
     * Highlighter-strip rain, by tier: 1 = sfx only (no rain), 2 = sfx + 84
     * pieces in 2 sub-waves of 42 staggered 0/600ms, gone by ~3.9s; 3 = sfx +
     * 3 waves of 45 pieces (135 total) staggered 0/500/1000ms, last gone
     * ~4.3s after this call. Pieces are depth-driven (near = bigger, faster,
     * more opaque, wider sway) and evenly spread across the whole width
     * with 2.3-3.2s falls pre-populated via negative delays (the screen is
     * already filled with rain at the first frame). No argument =
     * tier 1 (back-compat for older callers).
     * Reduced motion stops the rain; the sfx still plays (sfx.js itself
     * honours the effects setting). Celebrations switched off in Settings
     * stop everything here too — no sfx, no rain.
     */
    celebrate(tier) {
      if (VS.celebrate && VS.celebrate.enabled() === false) return;
      VS.sfx.play("perfect");
      const tn = Number(tier);
      const t = tier == null || !Number.isFinite(tn) ? 1 : tn >= 3 ? 3 : tn <= 1 ? 1 : 2;
      if (t === 1) return;
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const rain = (count, cls, removeMs, sizeMin, sizeMax) => {
        const box = document.createElement("div");
        box.className = cls;
        box.setAttribute("aria-hidden", "true");
        for (let i = 0; i < count; i++) {
          const piece = document.createElement("i");
          const depth = Math.random();
          const w = sizeMin + depth * (sizeMax - sizeMin);
          const dur = 3200 - depth * 900;
          const swayAmp = 10 + depth * 20;
          const sway = swayAmp * (Math.random() < 0.5 ? -1 : 1);
          const slot = (i + 0.5) / count * 100;
          const jitter = Math.random() * 3 - 1.5;
          const vwPx = window.innerWidth || 390;
          const minL = Math.abs(sway) / vwPx * 100;
          const maxL = Math.max(minL, 100 - (w + Math.abs(sway)) / vwPx * 100);
          const leftPct = Math.min(maxL, Math.max(minL, slot + jitter));
          piece.style.left = leftPct + "vw";
          piece.style.setProperty("--d", Math.round(dur) + "ms");
          // Negative delay: screen already filled with rain at first frame,
          // keeps falling — distributed over the whole screen.
          piece.style.animationDelay = Math.round(-(Math.random() * dur * 0.85)) + "ms";
          piece.style.setProperty("--sway", Math.round(sway) + "px");
          piece.style.setProperty("--o", (0.35 + depth * 0.5).toFixed(2));
          piece.style.setProperty("--rot-dir", Math.random() < 0.5 ? "-1" : "1");
          piece.style.width = w.toFixed(1) + "px";
          piece.style.height = ((i % 4 === 3 || i % 5 === 4) ? w : w * 1.6).toFixed(1) + "px";
          box.appendChild(piece);
        }
        document.body.appendChild(box);
        setTimeout(() => box.remove(), removeMs);
      };
      if (t === 3) {
        // Each wave lives 3300ms from its own creation, so the last box
        // (created at +1000ms) is gone ~4.3s after the call.
        [0, 500, 1000].forEach((d) => setTimeout(() => rain(45, "confetti", 3300, 7, 11), d));
        return;
      }
      [0, 600].forEach((d) => setTimeout(() => rain(42, "confetti", 3300, 6, 10), d));
    },

    /** End-of-session screen. `stats` = [{ value, label, tone }], `words` = mistakes to show. */
    summary({ title, message, stats, words, actions, back, moved, teacher }) {
      // Always a way out: "Next: Quiz" is a suggestion, "Done" is a choice.
      actions = actions.filter(Boolean);
      if (!actions.some((a) => a.label === "Done")) actions.push({ href: back || "#/", label: "Done" });
      VS.sfx.play("done");
      // Results are a new screen. Start at the top even if the smooth scroll
      // from the last answer is still running (it would otherwise leave the
      // summary 40–50px down the page).
      requestAnimationFrame(() => {
        if (document.querySelector(".summary")) window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      });
      // A milestone reached in this session (100, 500, 1000… mastered) is celebrated once.
      const reached = VS.milestones.claim();
      const celOn = !VS.celebrate || VS.celebrate.enabled() !== false;
      const firstWord = reached === 1 ? VS.milestones.firstWord() : "";
      // No mastered milestone: one queued session event fills the same kind
      // of block instead (box 6 / first Learn / perfect). Normally claimSession
      // is only called here, so a mastered milestone never consumes the queue;
      // the one exception is celebrations off, below, where the queue is
      // consumed silently instead of being left to retro-fire on re-enable.
      let sessionBlocks = [];
      if (reached) {
        const mapped = { 1: 2, 5: 1, 10: 1, 25: 2, 50: 2 }[reached];
        if (celOn) {
          setTimeout(() => VS.ui.celebrate(mapped == null ? (reached >= 100 ? 3 : 2) : mapped), 250);
        } else {
          VS.celebrate?.claimSession?.();
        }
      } else {
        const ev = VS.celebrate?.claimSession?.() || null;
        if (ev) {
          setTimeout(() => VS.ui.celebrate(ev.tier), 250);
          const lines = Array.isArray(ev.lines) && ev.lines.length ? ev.lines : ev.kind ? [ev] : [];
          sessionBlocks = lines.map((line) => {
            const kind = String(line.kind || line.type || "").toLowerCase().replace(/[-_]/g, "");
            const wordRaw = line.word || (Array.isArray(line.words) ? line.words[0] : "");
            const word = wordRaw && typeof wordRaw === "object" ? (wordRaw.word || "") : wordRaw || "";
            const count = line.count != null ? line.count : line.n != null ? line.n
              : Array.isArray(line.words) ? line.words.length : word ? 1 : 0;
            let iconName = "check";
            let title = "";
            let sub = "";
            if (kind === "box6") {
              iconName = "star";
              if (count === 1 && word) {
                title = html`“${word}” held after 60 days.`;
                sub = "It came back after two months — it is yours now.";
              } else {
                title = count === 1 ? "One word held after 60 days." : html`${count} words held after 60 days.`;
                if (count === 1) sub = "It came back after two months — it is yours now.";
                else sub = "They came back after two months — they are yours now.";
              }
            } else if (kind === "firstlearn") {
              iconName = "sparkles";
              title = "Your first session is done.";
              sub = "Tomorrow one of these words comes back on its own — that is the real moment.";
            } else if (kind === "perfect") {
              iconName = "check";
              title = count ? html`Perfect round — ${count} in a row.` : "Perfect round.";
              sub = "Nothing missed. That one goes in today's bank.";
            } else {
              return null;
            }
            return html`
              <div class="milestone-hit">
                ${icon(iconName, "icon-lg")}
                <p><b>${title}</b>${sub ? html`<span>${sub}</span>` : ""}</p>
              </div>`;
          }).filter(Boolean);
        }
      }
      return html`
        <section class="summary view-enter" aria-live="polite">
          ${reached ? html`
            <div class="milestone-hit">
              ${icon("trophy", "icon-lg")}
              <p><b>${reached === 1 ? (firstWord ? "“" + firstWord + "” is yours now." : "Your first word mastered.") : reached.toLocaleString("en-GB") + " words mastered."}</b>
                <span>${reached === 1 ? "You remembered it after a week or more."
                  : reached.toLocaleString("en-GB") + " words you remembered after a week or more — they're yours now."}</span></p>
            </div>` : ""}
          ${sessionBlocks}
          <header class="summary-head">
            <p class="summary-kicker">Round finished</p>
            <h1 class="summary-title"><span class="mark">${title}</span></h1>
            <p class="summary-lead">${message}</p>
          </header>
          ${teacher ? html`<p class="summary-teacher">${teacher}</p>` : ""}
          <div class="summary-tally">
            ${stats.map((s) => html`<div class="summary-stat ${s.tone ? "is-" + s.tone : ""}"><b>${s.value}</b><span>${s.label}</span></div>`)}
          </div>
          ${moved && moved.length ? html`
            <div class="summary-moved">
              <h2 class="summary-sub">Moving forward</h2>
              <ul>${moved.slice(0, 8).map((m) => html`<li><mark class="mark" lang="en">${VS.cap(m.word)}</mark>${VS.ui.ruler(m.box, true)}<span>comes back ${m.when}</span></li>`)}</ul>
              ${moved.length > 8 ? html`<p class="hint">and ${moved.length - 8} more</p>` : ""}
            </div>` : ""}
          <div class="summary-actions">
            ${actions.filter(Boolean).map((a) =>
              a.href
                ? html`<a class="btn btn-lg ${a.primary ? "btn-primary" : ""}" href="${a.href}">${a.label}</a>`
                : html`<button class="btn btn-lg ${a.primary ? "btn-primary" : ""}" type="button" data-action="${a.action}">${a.label}</button>`
            )}
          </div>
          ${words && words.length
            ? html`<h2 class="summary-sub">Words to look at again</h2>
                   <div class="word-list">${words.map(VS.ui.wordRow)}</div>`
            : ""}
        </section>`;
    },

    /** Shown when an activity has no words to work with. */
    emptyActivity(back, text, label) {
      return html`
        <div class="activity view-enter">
          <div class="empty">
            <h1>Nothing to practise here yet</h1>
            <p>${text}</p>
            <a class="btn btn-primary" href="${back}">${label || "Go back"}</a>
          </div>
        </div>`;
    },
  };

  /* ── The word page (#/word?id=…, browse mode) ──────────────────────
     The card markup in page flow, under one Back row. start() resets the
     entry focus: mount lands on the word's title (the page's h1) once, so
     a screen reader starts there as on every screen; re-renders of the
     same screen leave focus to the router's twin-restore. A deleted or
     mistyped id gets the shared system-state anatomy, never a dead end. */
  VS.views.word = {
    title(params) {
      const id = wordIdFrom(params);
      const w = id ? VS.byId[id] : null;
      return w ? VS.cap(w.word) : "Word";
    },

    start(params) {
      const id = wordIdFrom(params);
      cardId = id || null;
      // Returning to the list should land on the word on screen now, even
      // when it was reached by stepping Previous/Next (plain anchors that
      // never pass through openWordCard's one-shot token).
      if (id) VS._wordReturnFocusId = id;
      wordEntered = false;
      clearCardNote();
    },

    render(params) {
      const id = wordIdFrom(params);
      if (id) cardId = id;
      const w = id ? VS.byId[id] : null;
      if (!w) return html`
        <div class="page view-enter"><div class="empty system-state">
          <h1 tabindex="-1">That word is gone</h1>
          <p>This word is no longer in your library.</p>
          <div class="empty-actions">
            <a class="btn btn-primary" href="#/library">Go to your library</a>
            <a class="btn btn-tonal" href="#/add">Add a word</a>
          </div>
        </div></div>`;
      return html`<div class="page word-page view-enter">${wordPageInner(w)}</div>`;
    },

    mount(root) {
      armWordChrome();
      if (wordEntered) return;
      wordEntered = true;
      const h = root.querySelector(".word-card-title") || root.querySelector("h1");
      if (h) {
        if (!h.hasAttribute("tabindex")) h.setAttribute("tabindex", "-1");
        h.focus({ preventScroll: true });
      }
    },

    leave() { disarmWordChrome(); clearCardNote(); },

    /* Page-local actions the global registry cannot know: the Slow rate
       (data-rate on the button, the settings rate everywhere else), and
       the inline Add-tag form in the Note and tags row. */
    actions: {
      speak(el) { VS.speech.say(el.dataset.say, el, el.dataset.rate ? parseFloat(el.dataset.rate) : undefined); },
      "word-tag-add"() { toggleTagForm(); },
      "word-tag-add-cancel"() { hideTagForm(); },
      "word-tag-add-confirm"(el) {
        const w = VS.byId[el.dataset.id];
        const form = el.closest(".word-tag-form");
        const input = form && form.querySelector("input[name=tag]");
        if (!w || !input) return;
        const wanted = VS.parseTags(input.value);
        if (!wanted.length) { hideTagForm(); return; }
        // Say why when the new tag cannot land (already there, or the
        // 12-tag cap parseTags enforces) instead of just closing the form.
        if (wanted.every((t) => w.tags.includes(t))) { VS.toast("That tag is already on this word."); return; }
        const tags = VS.parseTags(w.tags.concat(input.value).join(", "));
        if (tags.length === w.tags.length && tags.every((t, i) => t === w.tags[i])) { VS.toast("A word can have up to 12 tags."); return; }
        const r = VS.store.editUserWord(w.id, { tags });
        if (r.error) { VS.toast("That tag didn't save. Try again in Edit."); return; }
        if (r.id !== w.id) { VS.openWordCard(r.id); return; }
        w.tags = tags;
        refreshWordCard(w.id, ".word-tag-add-btn");
        VS.toast("Tag added.");
      },
    },

    /* H hear, P practise, E edit, ←/→ previous/next word. The dispatcher
       (app.js) already keeps these out of fields and modified keys; while
       Edit or Fill in with AI is open they stay off, so a stray letter can
       never navigate away from a draft. */
    keys(e) {
      const root = cardEl();
      if (!root || root.querySelector(".word-edit-wrap, .word-ai-wrap")) return;
      // A modal confirm (Delete/Reset/Remove) owns the keyboard while open.
      if (document.querySelector("dialog[open]")) return;
      const k = e.key;
      if (k === "h" || k === "H") {
        const b = root.querySelector(".word-mini.is-on .speak-btn") || root.querySelector(".word-hero .speak-btn");
        if (b) b.click();
      } else if (k === "p" || k === "P") {
        const s = root.querySelector(".word-practise-hero > summary");
        if (s) s.click();
      } else if (k === "e" || k === "E") {
        const b = root.querySelector('[data-action="word-edit"]');
        if (b) b.click();
      } else if (k === "ArrowLeft" || k === "ArrowRight") {
        if (root.querySelector("details.word-menu[open]")) return;
        const a = root.querySelector(k === "ArrowLeft" ? ".word-prevnext .word-prev" : ".word-prevnext .word-next");
        if (a) { e.preventDefault(); location.hash = a.getAttribute("href"); }
      }
    },
  };
})();
