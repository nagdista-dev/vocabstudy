/* views/shared.js — UI pieces used by more than one screen.
   Each function returns markup built with VS.html (always escaped).
   If two screens need the same piece, it belongs here — never copied.
   Word Edit and the quick AI panel keep per-word drafts in VS.draft
   (core/sessions.js); an edit draft restores only against a word that
   still matches the fingerprint taken when Edit opened. */
(function () {
  "use strict";
  const { html, icon } = VS;

  /* The word card gives every kind of note its own chapter, so each trap
     label needs the Arabic gloss that sits beside it. */
  const TRAP_AR = {
    custom: "غلطة تتجنّبها",
    prep: "حروف الجر",
    mix: "لا تخلط بينهم",
    meaning: "فخ المعنى",
    count: "غير معدود",
    with: "الكلمة اللي معاها",
    grammar: "القواعد",
    tense: "الزمن",
  };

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
      const dlg = cardEl();
      const form = dlg && dlg.querySelector("form.word-edit");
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
      const dlg = cardEl();
      const panel = dlg && dlg.querySelector(".word-ai");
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
          <h2 id="wordCardTitle" tabindex="-1">Edit <span lang="en">“${VS.cap(w.word)}”</span></h2>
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
    const head = body.querySelector(".word-edit-head h2");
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
        <h2 id="wordCardTitle" tabindex="-1">Fill in <span lang="en">“${VS.cap(w.word)}”</span> with AI</h2>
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
    const head = body.querySelector(".word-edit-head h2");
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
            <span class="sense-type">${m.type}${m.arabic ? html` · <bdi lang="ar" dir="rtl">${m.arabic}</bdi>` : ""}</span>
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
                ${m.arabic ? html`<bdi class="meaning-ar" lang="ar" dir="rtl">${m.arabic}</bdi>` : ""}
              </div>
              <p class="meaning-def">${m.definition}</p>
              ${m.example ? html`<p class="meaning-ex">“${m.example}”</p>` : ""}
              <div class="meaning-foot">${current
                ? html`<span class="meaning-this">${icon("check", "icon-sm")} In use</span>`
                : html`<button class="btn btn-tonal meaning-use" type="button" data-action="meaning-use" data-id="${w.id}" data-index="${i}"
                    aria-label="Use this meaning: ${m.arabic || m.definition}">Use this meaning</button>`}</div>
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
  /* ── The word card: a word's whole page, over the list ───────────
     A native <dialog> gives the card its own focus trap, Esc handling,
     a backdrop, and the return of focus to the row that opened it. The
     list behind never moves, so the learner keeps their place. */
  let cardId = null;              // the word shown now
  let cardOpener = null;          // the row button focus goes back to
  let cardNoteAction = null;      // the card note's one action (Undo, Settings)
  const cardEl = () => document.getElementById("wordCard");

  function focusView() {
    const target = VS.$("#view h1") || VS.$("#view");
    if (!target) return;
    if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
  }

  function ensureWordCard() {
    let dlg = cardEl();
    if (dlg) return dlg;
    dlg = document.createElement("dialog");
    dlg.id = "wordCard";
    dlg.className = "word-card";
    dlg.tabIndex = -1;
    dlg.setAttribute("aria-labelledby", "wordCardTitle");
    dlg.addEventListener("click", (e) => { if (e.target === dlg) VS.closeWordCard(); });
    // A modal dialog traps Tab in Chromium, but Shift+Tab from the first
    // control can still land on the page behind it. Close that loop here.
    dlg.addEventListener("keydown", (e) => {
      if (e.key !== "Tab") return;
      const items = [...dlg.querySelectorAll('a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')]
        .filter((el) => el.getClientRects().length);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === dlg || !dlg.contains(active))) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && (active === last || !dlg.contains(active))) {
        e.preventDefault(); first.focus();
      }
    });
    dlg.addEventListener("close", () => {
      document.documentElement.classList.remove("word-card-open");
      closePop();
      const opener = cardOpener;
      cardId = null;
      cardOpener = null;
      dlg.innerHTML = "";
      // Back to the row that asked for the card; if it is gone (deleted),
      // the page heading is the next calm place for the keyboard.
      if (opener && opener.isConnected) opener.focus({ preventScroll: true });
      else focusView();
    });
    // A tag, Share or any other link leaves the card: close it before the
    // new screen is drawn, so the dialog never floats over a different page.
    window.addEventListener("hashchange", () => { if (dlg.open) dlg.close(); });
    document.body.appendChild(dlg);
    return dlg;
  }

  /** Open one word in the card. `opts.opener` is the row button, for focus. */
  VS.openWordCard = (id, opts) => {
    const w = VS.byId[id];
    if (!w) return;
    const dlg = ensureWordCard();
    const rowBtn = VS.$(`.word-row-open[data-id="${CSS.escape(id)}"]`);
    closePop();
    cardId = id;
    cardOpener = (opts && opts.opener) || rowBtn ||
      (document.activeElement && document.activeElement.closest && document.activeElement.closest(".word-row-open")) || null;
    clearCardNote();
    dlg.innerHTML = String(VS.ui.wordCard(w));
    document.documentElement.classList.add("word-card-open");
    if (!dlg.open) dlg.showModal();
    const body = dlg.querySelector(".word-card-body");
    if (body) body.scrollTop = 0;
    dlg.focus({ preventScroll: true });
  };

  /* Take the card note away and cancel its timer, so a later note never
     inherits an old action (or an old timer hiding it early). */
  function clearCardNote() {
    const dlg = cardEl();
    const note = dlg && dlg.querySelector(".word-card-toast");
    if (note) { clearTimeout(note._t); note.hidden = true; }
    cardNoteAction = null;
  }

  VS.closeWordCard = () => {
    clearCardNote();
    const dlg = cardEl();
    if (dlg && dlg.open) dlg.close();
  };

  /* A note inside the open card, in the top layer with it. The global toast
     sits outside a modal dialog and is invisible on a phone; speech errors and
     AI updates need to be seen exactly where they happen. */
  VS.cardNote = (message, action, kind) => {
    const dlg = cardEl();
    const note = dlg && dlg.open && dlg.querySelector(".word-card-toast");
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

  /* The focused control's twin after a redraw (same action, same word). */
  const CARD_FOCUS_KEYS = ["action", "id", "index", "fix"];
  function cardFocusKey(dlg) {
    const el = document.activeElement;
    if (!el || !dlg.contains(el)) return null;
    // The toast is about to be hidden by the redraw; it is not a place to
    // return the keyboard to.
    if (el.closest(".word-card-toast")) return null;
    if (el.id) return "#" + CSS.escape(el.id);
    const parts = CARD_FOCUS_KEYS.filter((k) => el.dataset[k] !== undefined)
      .map((k) => `[data-${k}="${CSS.escape(el.dataset[k])}"]`);
    return parts.length ? el.tagName.toLowerCase() + parts.join("") : null;
  }

  /** Redraw the open card in place, keeping its scroll and the learner's focus. */
  function refreshWordCard(id, focusSel) {
    const dlg = cardEl();
    if (!dlg || !dlg.open || cardId !== id) return false;
    const w = VS.byId[id];
    if (!w) { dlg.close(); return true; }
    clearCardNote();
    const body = dlg.querySelector(".word-card-body");
    const top = body ? body.scrollTop : 0;
    const key = cardFocusKey(dlg);
    closePop();
    dlg.innerHTML = String(VS.ui.wordCard(w));
    const next = dlg.querySelector(".word-card-body");
    if (next) next.scrollTop = top;
    const target = (focusSel && dlg.querySelector(focusSel)) || (key && dlg.querySelector(key)) ||
      dlg.querySelector(".word-card-close") || next || dlg;
    if (!target.hasAttribute("tabindex") && !/^(A|BUTTON|INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
    return true;
  }

  /** Redraw one word: its row in a list, its open card, or the whole activity. */
  function refreshWord(id, focusSel) {
    const w = VS.byId[id];
    if (!w) { if (cardId === id) VS.closeWordCard(); return; }
    const row = VS.$(`.word-row[data-id="${CSS.escape(id)}"]`);
    if (row) row.outerHTML = String(VS.ui.wordRow(w));
    if (cardId === id) refreshWordCard(id, focusSel);
    else if (!row) VS.app.render();
  }

  /* A flagged word (VS.ui.checkLine): fix the spelling, or say it's right. */
  const reopen = (id) => VS.openWordCard(id);
  VS.actions["word-respell"] = (el) => {
    const id = VS.store.respellUserWord(el.dataset.id, el.dataset.fix);
    if (!id) { VS.toast(`“${el.dataset.fix}” is already in your library.`); return; }
    VS.toast(`Changed to “${el.dataset.fix}”. Filling in its meaning…`);
    VS.autofill.fill([id]);
    VS.app.render();
    reopen(id);
  };
  VS.actions["word-check-ok"] = (el) => {
    VS.store.clearCheck(el.dataset.id);
    const box = el.closest(".word-check");
    if (box) box.remove();
    const flag = VS.$(`.word-row[data-id="${CSS.escape(el.dataset.id)}"] .word-row-flag`);
    if (flag) flag.remove();
  };
  /* A word met inside an example or a meaning. A tap opens a small card
     under it with the word's Arabic already on its way, and one choice:
     Keep in wallet. Nothing is kept until the learner asks: a stray tap
     while reading must not fill the wallet. */
  let pop = null, popFor = null, scrim = null, spot = null;
  const arCache = {};
  function closePop(back) {
    if (!pop) return;
    pop.remove(); pop = null;
    // The page comes back: the dim fades out, the lifted word goes back into its line.
    [scrim, spot].forEach((n) => { if (!n) return; n.classList.add("is-leaving"); setTimeout(() => n.remove(), 140); });
    scrim = spot = null;
    if (popFor) { popFor.setAttribute("aria-expanded", "false"); if (back) popFor.focus({ preventScroll: true }); }
    popFor = null;
  }
  function placePop() {
    if (!pop || !popFor) return;
    const r = popFor.getBoundingClientRect();
    // The word scrolled out of sight: the card has nothing to point at.
    if (r.bottom < 0 || r.top > window.innerHeight) { closePop(); return; }
    if (spot) Object.assign(spot.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px", lineHeight: r.height + "px" });
    const w = pop.offsetWidth, h = pop.offsetHeight, gap = 10, edge = 12;
    const left = Math.max(edge, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - edge));
    const below = r.bottom + gap + h <= window.innerHeight - edge || r.top - gap - h < edge;
    pop.style.left = left + "px";
    pop.style.top = (below ? r.bottom + gap : r.top - gap - h) + "px";
    pop.classList.toggle("is-above", !below);
    pop.style.setProperty("--pop-x", Math.max(18, Math.min(w - 18, r.left + r.width / 2 - left)) + "px");
  }
  /** The Arabic for one English word → { main, alts: [{ pos, terms }] }, or null.
      Google first (it also gives the other meanings by part of speech),
      MyMemory when Google is busy. Only the one word is sent. */
  async function arabicWord(word) {
    const k = word.toLowerCase();
    if (arCache[k]) return arCache[k];
    let out = null;
    try {
      const d = await VS.google.json({ sl: "en", tl: "ar", dt: ["t", "bd"], q: k }, 6000);
      const main = (d.sentences || []).map((x) => x.trans || "").join("").trim();
      // Other meanings by part of speech, each Arabic term once: "ريب شك"
      // after "شك" adds nothing, so a term made only of words already shown is dropped.
      const norm = (t) => String(t || "").replace(/[\u064B-\u0652\u0640]/g, "").replace(/[إأآ]/g, "ا").trim();
      const seenWords = new Set(norm(main).split(/\s+/));
      const alts = (d.dict || []).map((x) => ({
        pos: x.pos || "",
        terms: (x.terms || []).filter((t) => {
          const ws = norm(t).split(/\s+/).filter(Boolean);
          if (!ws.length || ws.every((w) => seenWords.has(w))) return false;
          ws.forEach((w) => seenWords.add(w));
          return true;
        }).slice(0, 4),
      })).filter((x) => x.terms.length).slice(0, 3);
      if (main) out = { main, alts };
    } catch (e) {
      try {
        const res = await fetch("https://api.mymemory.translated.net/get?langpair=en|ar&q=" + encodeURIComponent(k));
        const d = res.ok ? await res.json() : {};
        const t = String((d.responseData && d.responseData.translatedText) || "").trim();
        if (/[؀-ۿ]/.test(t)) out = { main: t, alts: [] };
      } catch (e2) { /* both dictionaries are out of reach */ }
    }
    if (out) arCache[k] = out;
    return out;
  }
  /** The wallet uses the same lookup for a word kept by hand (only while Auto-fill is on). */
  VS.arabicWord = async (word) => {
    if (!VS.autofill.enabled() || !navigator.onLine) return "";
    const found = await arabicWord(word);
    return found ? found.main : "";
  };
  /** The meaning panel: waiting, found, not found, or translation switched off. */
  async function fillMeaning(word) {
    const box = pop && pop.querySelector(".word-pop-meaning");
    if (!box) return;
    const say = (body, cls) => { box.className = "word-pop-meaning " + (cls || ""); box.innerHTML = String(body); placePop(); };
    if (!VS.autofill.enabled()) {
      say(html`<p class="word-pop-msg">Translation is off. Turn on <b>Auto-fill</b> in Settings to see the Arabic here.</p>`, "is-msg");
      return;
    }
    if (!navigator.onLine) { say(html`<p class="word-pop-msg">You're offline — the Arabic will show when you're back online.</p>`, "is-msg"); return; }
    const cached = arCache[word.toLowerCase()];
    if (!cached) say(html`<span class="word-pop-skel" aria-hidden="true"><i></i><i></i></span><span class="sr-only">Translating…</span>`, "is-loading");
    const found = cached || await arabicWord(word);
    if (!pop || !box.isConnected) return;
    if (!found) {
      say(html`<p class="word-pop-msg">The dictionary didn't answer.</p>
        <button class="link-btn word-pop-retry" type="button" data-pop="retry">Try again</button>`, "is-msg");
      return;
    }
    say(html`
      <p class="word-pop-ar" lang="ar" dir="rtl">${found.main}</p>
      ${found.alts.length ? html`<dl class="word-pop-senses">${found.alts.map((a) => html`
        <div class="word-pop-sense">
          <dt class="word-pop-pos">${a.pos || "also"}</dt>
          <dd class="word-pop-terms" lang="ar" dir="rtl">${a.terms.map((t) => html`<span class="word-pop-term">${t}</span>`)}</dd>
        </div>`)}</dl>` : ""}`, "is-found");
  }
  VS.actions["word-pop"] = (el) => {
    if (popFor === el) { closePop(true); return; }
    closePop();
    const word = el.dataset.word;
    const known = VS.findWord(word);
    const id = VS.wordKey(word);
    const kept = VS.store.wallet().find((e) => e.id === id);
    // Inside the word card, the pop-up must live in the dialog too: the
    // dialog is in the browser's top layer, and body children stay behind it.
    const host = el.closest("dialog[open]") || document.body;
    pop = document.createElement("div");
    pop.className = "word-pop";
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-modal", "true");
    pop.setAttribute("aria-label", `“${word}”`);
    pop.tabIndex = -1;
    pop.innerHTML = String(html`
      <div class="word-pop-head">
        <p class="word-pop-word" lang="en">${word}</p>
        ${VS.ui.speakButton(word, `Hear “${word}”`)}
      </div>
      <div class="word-pop-meaning" aria-live="polite"></div>
      <div class="word-pop-foot">
        ${known ? html`<p class="word-pop-state">${icon("check", "icon-sm")} Already one of your words</p>`
          : kept ? html`<p class="word-pop-state">${icon("wallet", "icon-sm")} In your wallet · <a href="#/wallet?folder=${encodeURIComponent(kept.folder)}">Open</a></p>`
          : html`<button class="btn btn-tonal word-pop-keep" type="button" data-pop="keep">${icon("wallet", "icon-sm")} Keep in wallet</button>`}
      </div>`);
    // The card's own buttons; "speak" still goes through the app's click handler.
    pop.addEventListener("click", (e) => {
      const b = e.target.closest("[data-pop]");
      if (!b) return;
      e.stopPropagation();
      if (b.dataset.pop === "retry") { fillMeaning(word); return; }
      const line = el.closest("[data-sentence]");
      const r = VS.store.walletAdd(word, line ? line.dataset.sentence : "", line ? line.dataset.source : "", line ? line.dataset.kind : "",
        arCache[word.toLowerCase()] ? arCache[word.toLowerCase()].main : "");
      if (r.inLibrary) { VS.toast(`“${word}” is already one of your words.`); closePop(); return; }
      if (!r.ok) return;
      el.classList.add("is-kept");
      VS.app.bar();
      b.outerHTML = String(html`<p class="word-pop-state is-new">${icon("check", "icon-sm")} Kept in your wallet · <a href="#/wallet?folder=${encodeURIComponent(r.entry.folder)}">Open</a></p>`);
      if (!r.existed) VS.sfx.play("pop");
      const open = pop.querySelector(".word-pop-state a");
      if (open) open.focus({ preventScroll: true });     // the button is gone: focus stays in the card
      placePop();
    });
    pop.addEventListener("keydown", (e) => {
      // Inside the word card, Esc must close this small card only — not the
      // card under it. preventDefault stops the dialog's own cancel.
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closePop(true); return; }
      // Focus stays inside the card while it is open, like any dialog.
      if (e.key !== "Tab") return;
      const f = [...pop.querySelectorAll("button, a[href]")].filter((n) => !n.disabled);
      if (!f.length) { e.preventDefault(); return; }
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === pop)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    // The page behind dims, and the tapped word is lifted above the dim, in
    // its own place and type, so the eye goes from the word to its meaning.
    scrim = document.createElement("div");
    scrim.className = "word-pop-scrim";
    scrim.setAttribute("aria-hidden", "true");
    spot = document.createElement("span");
    spot.className = "word-pop-spot";
    spot.setAttribute("aria-hidden", "true");
    spot.textContent = el.textContent;
    const cs = getComputedStyle(el);
    ["fontFamily", "fontSize", "fontWeight", "fontStyle", "letterSpacing"].forEach((k) => { spot.style[k] = cs[k]; });
    host.append(scrim, spot);
    host.appendChild(pop);
    popFor = el;
    el.setAttribute("aria-expanded", "true");
    fillMeaning(word);
    placePop();
    // Follow the word every frame while open: a card still sliding in, a
    // flip or a late layout shift must not leave the pointer behind.
    let lastTop = NaN, lastLeft = NaN;
    const follow = () => {
      if (!pop || popFor !== el) return;
      const r = el.getBoundingClientRect();
      if (r.top !== lastTop || r.left !== lastLeft) { lastTop = r.top; lastLeft = r.left; placePop(); }
      requestAnimationFrame(follow);
    };
    requestAnimationFrame(follow);
    (pop.querySelector(".word-pop-keep") || pop).focus({ preventScroll: true });
  };
  // A tap anywhere else, Escape, a resize or a new screen closes the card;
  // a scroll carries it along with its word.
  document.addEventListener("pointerdown", (e) => {
    if (pop && !pop.contains(e.target) && !(e.target.closest && e.target.closest(".tap-word") === popFor)) closePop();
  }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && pop) closePop(true); });
  window.addEventListener("scroll", () => placePop(), true);
  window.addEventListener("resize", () => closePop());
  window.addEventListener("hashchange", () => closePop());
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
    // The word's drafts go with it: they describe a word that is gone.
    delWordDrafts(w.id);
    // A row in the list leaves first, so the gap closing is not a jump cut.
    // The word card has no row, so deleting from the card goes straight on.
    const row = el.closest(".word-row");
    if (row && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      row.classList.add("is-removing");
      await new Promise((done) => setTimeout(done, 170));
    }
    // No reload: the card closes, the list redraws, and Undo puts the word
    // back where it was — with its card open again (V1.1).
    const snap = VS.store.snapshot([w.id]);
    VS.closeWordCard();
    VS.store.deleteUserWords([w.id]);
    VS.app.render();
    focusView();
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
          <a href="#/?q=${encodeURIComponent(w.word)}">Show it</a>`) : "";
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
     * Every word in a sentence becomes a button: tap one for a small pop-up
     * that translates it or keeps it in the wallet, with this sentence. `o.tab === false` keeps a card's twenty
     * sentence words out of the tab order; the word page leaves them in.
     * `o.all` also opens the short, common words (a, in, its): an article
     * promises that any word answers, and a word that does nothing reads
     * as broken. Those words wear a quieter rule so the page stays calm.
     */
    tapWords(text, o) {
      const opts = o || {};
      const skip = /^(a|an|the|and|or|but|if|so|to|of|in|on|at|by|for|with|from|as|is|are|was|were|be|been|being|am|do|does|did|have|has|had|will|would|can|could|should|may|might|must|i|you|he|she|it|we|they|me|him|her|us|them|my|your|his|its|our|their|this|that|these|those|there|here|not|no|yes|than|then|too|very)$/i;
      const parts = String(text || "").split(/([A-Za-z0-9][A-Za-z0-9'’]*)/);
      return html`${parts.map((t, i) => {
        if (!/^[A-Za-z]/.test(t) || (t.length === 1 && !/^[ai]$/i.test(t)) || (!opts.all && t.length < 3)) return t;
        const common = skip.test(t);
        if (common && !opts.all) return t;
        /* A word button is an inline boundary, and a browser may break a
           line between it and the comma that follows. Reading text asks for
           punctuation to cling to its word: keep the mark on the word, but
           paint the punctuation inside the same button. */
        let tail = "";
        if (opts.punctuation && i + 1 < parts.length) {
          const m = /^[,.;:!?…%)\]}’”"]+/.exec(parts[i + 1]);
          if (m) { tail = m[0]; parts[i + 1] = parts[i + 1].slice(1); }
        }
        return VS.raw(`<button class="tap-word${common ? " tap-word-common" : ""}" type="button" dir="ltr" data-action="word-pop" aria-haspopup="dialog" aria-expanded="false" data-word="${VS.escape(t)}"${opts.tab === false ? ' tabindex="-1"' : ""}>${VS.escape(t + tail)}</button>`);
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
            <span class="note-ar" lang="ar" dir="rtl">ملاحظتك</span>
          </span>
          <textarea data-note="${w.id}" rows="2" maxlength="500" dir="auto" ${VS.isWhollyArabic(note) ? VS.raw('lang="ar"') : ""} aria-label="My note"
            placeholder="A memory trick: anything that helps you remember it">${note}</textarea>
        </label>`;
    },

    /** Tags as small chips that open the library filtered by that tag. */
    tags: (w) => w.tags.map((t) => html`<a class="tag" href="#/?tag=${encodeURIComponent(t)}">#${t}</a>`),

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
     * One row in a word list: a button that opens the whole word card, and a
     * delete button beside it (never inside it — a row is one action, delete is
     * another). The row reads word, optional sense, one clipped example, one
     * meta line. The sense gets its own line so a long one is readable instead
     * of fighting the headword for the same width.
     */
    wordRow(w) {
      const s = VS.store.status(w.id);
      const state = s === "mastered" ? "Mastered" : s === "learning" ? "Learning" : "New";
      const waiting = VS.autofill.pending(w.id);
      const sense = VS.ui.senseOf(w);
      return html`
        <div class="word-row ${VS.justAdded.has(w.id) ? "just-added" : ""}" data-status="${s}" data-id="${w.id}">
          <button class="word-row-open" type="button" data-action="word-open" data-id="${w.id}" aria-haspopup="dialog">
            <i class="word-row-dot" aria-hidden="true"></i>
            <span class="word-row-text">
              <span class="word-row-head">
                <b lang="en" title="${w.word}">${VS.cap(w.word)}</b>
                ${sense ? html`<span class="sr-only">, meaning </span><span class="sense" title="${sense}">${sense.toLowerCase().replace(/\bi\b/g, "I")}</span>` : ""}
              </span>
              ${w.example ? html`<span class="word-row-ex" dir="auto" title="${w.example}">${w.example}</span>` : ""}
              <span class="word-row-meta">
                ${waiting ? html`<span class="word-row-filling">${navigator.onLine ? "Filling in…" : "Fills in when online"}</span>`
                  : html`<span class="word-row-state" data-s="${s}">${state}</span>`}<span class="word-row-sep" aria-hidden="true">·</span>
                ${w.check && w.check.kind === "spelling" ? "" : html`<span>${w.type}${w.level ? html` · <span class="word-row-level ${VS.levelGroup(w.level)}" title="CEFR level"><span class="sr-only">CEFR level </span>${w.level}</span>` : ""}</span>`}
                ${w.check && w.check.kind === "spelling" ? "" : VS.frequency.band(w) ? html`<span class="word-row-freq"><span class="sr-only">${VS.frequency.band(w).line} </span>${VS.frequency.band(w).label}</span>` : ""}
                ${VS.ui.checkFlag(w)}
                ${VS.store.note(w.id) ? html`<span class="word-row-note" title="You wrote a note on this word">${icon("bulb", "icon-sm")}</span>` : ""}
              </span>
            </span>
          </button>
          ${VS.ui.speakButton(w.word, `Hear “${w.word}”`)}
          <button class="icon-btn word-row-del" type="button" data-action="word-delete" data-id="${w.id}"
            aria-label="Delete “${w.word}”" title="Delete “${w.word}”">${icon("trash", "icon-sm")}</button>
        </div>`;
    },

    /**
     * The word card: every detail of one word, in one reading column. It is
     * built only when opened, so a list of 1,000 rows stays light; the card
     * itself is the dialog VS.openWordCard puts in the top layer.
     */
    wordCard(w) {
      const s = VS.store.status(w.id);
      const e = VS.store.word(w.id);
      const sense = VS.ui.senseOf(w);
      const tips = VS.soundTraps(w);
      const traps = VS.usageTraps(w);
      const mine = w.mine || [];
      const band = VS.frequency.band(w);
      const related = (w.goes && w.goes.length) || (w.synonyms && w.synonyms.length) || (w.antonyms && w.antonyms.length);
      const state = s === "mastered" ? "Mastered" : s === "learning" ? "Learning" : "New";
      // Each kind of note gets its own chapter, in the order the traps come:
      // the mistake written for this meaning first, then grammar, then the rest.
      const trapGroups = [];
      traps.forEach((t) => {
        const g = trapGroups.find((x) => x.kind === t.kind);
        if (g) g.traps.push(t);
        else trapGroups.push({ kind: t.kind, label: t.label, traps: [t] });
      });
      // Every chapter is named twice: the English word the app teaches in,
      // and the Arabic gloss that says the same thing in the learner's head.
      const sec = (key, title, ar, body) => html`
        <section class="word-card-sec" data-sec="${key}">
          <h3 class="word-card-sec-title"><span class="word-card-sec-en">${title}</span><span class="word-card-sec-ar" lang="ar" dir="rtl">${ar}</span></h3>
          ${body}
        </section>`;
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
      return html`
        <div class="word-card-shell">
          <header class="word-card-head">
            <span class="word-card-state" data-s="${s}"><i class="word-card-dot" aria-hidden="true"></i>${state}</span>
            <button class="icon-btn word-card-close" type="button" data-action="word-close" aria-label="Close “${w.word}”" title="Close">${icon("x")}</button>
          </header>
          <div class="word-card-toast" role="status" aria-live="polite" hidden>
            ${icon("info", "icon-sm")}
            <span class="word-card-toast-text"></span>
            <button class="word-card-toast-action" type="button" data-action="card-toast-action" hidden></button>
          </div>
          <div class="word-card-body">
            <div class="word-entry">
              <div class="word-card-hero">
                <div class="word-card-hero-main">
                  <div class="word-card-title-row">
                    <h2 class="word-card-title" id="wordCardTitle"><span lang="en">${VS.cap(w.word)}</span>${sense ? html`<span class="sense">${sense.toLowerCase().replace(/\bi\b/g, "I")}</span>` : ""}</h2>
                    ${VS.ui.speakButton(w.word, `Hear “${w.word}”`)}
                  </div>
                  ${w.ipa ? html`<div class="word-card-sound">${VS.ui.ipa(w)}</div>` : ""}
                  ${(w.type || w.level || band) ? html`
                    <div class="word-card-meta">
                      ${w.type ? html`<span class="word-card-type">${w.type}</span>` : ""}
                      ${w.level ? html`<span class="word-card-level ${VS.levelGroup(w.level)}" title="CEFR level">${w.level}</span>` : ""}
                      ${VS.ui.freq(w)}
                    </div>` : ""}
                </div>
                <div class="word-card-ar">
                  <span class="word-card-ar-label">In Arabic</span>
                  <span class="word-card-ar-dot" aria-hidden="true">·</span>
                  ${w.arabic
                    ? html`<p lang="ar" dir="rtl">${w.arabic}</p>`
                    : html`<p class="word-card-ar-empty">${VS.autofill.pending(w.id) ? (navigator.onLine ? "Filling in…" : "Fills in when online") : "No Arabic meaning yet."}</p>`}
                </div>
                <div class="word-card-hero-foot">
                  ${w.tags.length ? html`<div class="word-tags word-card-tags">${VS.ui.tags(w)}</div>` : ""}
                  ${VS.ui.checkLine(w)}
                  <div class="word-card-actions">
                    <button class="word-card-act word-card-ai" type="button" data-action="word-ai" data-id="${w.id}">${icon("sparkles", "icon-sm")} Fill in with AI</button>
                    <span class="word-card-more">
                      <button class="word-card-act word-card-edit" type="button" data-action="word-edit" data-id="${w.id}">${icon("pen", "icon-sm")} Edit</button>
                      <button class="word-card-act word-card-image" type="button" data-action="word-image" data-id="${w.id}">${icon("image", "icon-sm")} Card image</button>
                      <a class="word-card-act word-card-share" href="#/share?ids=${encodeURIComponent(w.id)}">${icon("share", "icon-sm")} Share</a>
                      <button class="word-card-act word-card-delete" type="button" data-action="word-delete" data-id="${w.id}"
                        aria-label="Delete “${w.word}”" title="Delete “${w.word}”">${icon("trash", "icon-sm")} Delete</button>
                    </span>
                  </div>
                </div>
              </div>

              ${sec("meaning", "Meaning", "المعنى", html`
                ${w.definition
                  ? html`<p class="word-definition" dir="auto">${VS.ui.defTap(w)}</p>`
                  : html`<p class="hint">No definition yet.
                      <button class="link-btn" type="button" data-action="word-edit" data-id="${w.id}">Add a definition</button></p>`}
                ${VS.autofill.enabled() ? html`<button class="word-other" type="button" data-action="meaning-list" data-id="${w.id}" aria-expanded="false">${w.definition ? "Other meanings" : "Find a meaning"}</button>` : ""}
                <div class="meanings" aria-live="polite"></div>`)}

              ${sec("example", "Example", "المثال", example)}

              ${w.context ? sec("context", "In context", "في السياق", VS.ui.context(w)) : ""}

              ${w.memory ? sec("memory", "Memory", "الذاكرة", html`
                <div class="word-memory-hook">
                  ${icon("bulb", "icon-sm")}
                  <div><span>A way to remember</span><p dir="${VS.ui.textDir(w.memory)}"
                    data-sentence="${w.memory}" data-source="${w.word}" data-kind="memory">${VS.ui.mixed(w.memory, { tap: true })}</p></div>
                </div>`) : ""}

              ${sec("recall", "Recall", "التذكّر", html`
                <div class="word-memory">
                  <div class="word-memory-head">
                    <span class="word-memory-label">${s === "new" ? "First recall" : "Next recall"}</span>
                    <b>${s === "new" ? "not yet" : whenText(e.due)}</b>
                  </div>
                  ${VS.ui.ruler(e.box)}
                  ${s === "new" ? html`<p class="word-memory-note">One right answer starts this word's 1 · 3 · 7 · 14 · 30 · 60 path.</p>` : ""}
                  <div class="word-memory-foot">
                    <span class="word-memory-score">${s === "new" ? `added ${VS.ui.dateText(w.added)}` : `${e.right} right · ${e.wrong} wrong`}</span>
                    ${s === "new" ? "" : html`<button class="word-reset" type="button" data-action="forget" data-id="${w.id}" aria-label="Reset “${w.word}” to new" title="Reset to new — start this word's schedule again">${icon("review", "icon-sm")}</button>`}
                  </div>
                </div>`)}

              ${sec("mine", "Your sentences", "جُملك", html`
                ${mine.length ? VS.ui.mine(w, true, false) : html`<p class="hint">No sentences yet — write one and it can come back in Recall.</p>`}
                <a class="word-write" href="#/word/write?id=${encodeURIComponent(w.id)}">${icon("pen", "icon-sm")} ${mine.length ? "Write another sentence" : "Write a sentence"}</a>`)}

              ${trapGroups.map((g) => sec("trap-" + g.kind, g.label, TRAP_AR[g.kind] || "للمعرفة", html`
                <div class="usage">${g.traps.map((t) => VS.ui.usageTrap(w, t, false))}</div>`))}

              ${related ? sec("related", "Related words", "كلمات مرتبطة", html`
                <div class="word-card-rel">${VS.ui.goes(w)}${VS.ui.similar(w)}${VS.ui.opposites(w)}</div>`) : ""}

              ${tips.length ? sec("sound", "Sounds", "النطق", VS.ui.soundTraps(w)) : ""}

              <section class="word-card-sec word-card-note" data-sec="note">
                ${VS.ui.noteBox(w)}
              </section>
            </div>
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
})();
