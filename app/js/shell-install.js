/* shell-install.js — the installable app: service-worker registration,
   the new-version bar, and the quiet install invitation. Extracted from
   app.js in the 2026-12-09 reorganization; app.js keeps routing and calls
   VS.installNudgeSync() after each render. The current route is read
   via VS.app.current(). */
(function () {
  "use strict";
  const { html, icon } = VS;

  /* ── Installable app (PWA) ─────────────────────────────────────
     The service worker only runs over http(s) — opened as a file the
     app still works, just without install and offline caching. */
  let installPrompt = null;
  const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));   // iPadOS reports a Mac
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js")
      .then((reg) => reg.update().catch(() => {}))
      .catch(() => {}));
    // A long-lived tab checks again when it comes back, so a deploy is
    // offered without waiting for the next cold load.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible") return;
      navigator.serviceWorker.getRegistration().then((reg) => reg && reg.update().catch(() => {})).catch(() => {});
    });
    // A new version was published: the new service worker takes over, and we
    // offer a reload instead of switching code under the learner's feet.
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController) return;                 // first install, nothing to announce
      /* The studio is a task with a file at the end. A reload offer
         over the export buttons can only lose the sheet the learner
         is working on; the new version can wait for the next screen. */
      if (VS.app && VS.app.current && VS.app.current() === "image") return;
      if (document.querySelector(".update-bar:not(.storage-bar)")) return;
      const bar = document.createElement("div");
      bar.className = "update-bar";
      bar.setAttribute("role", "status");
      bar.innerHTML = String(html`<span>A new version is ready.</span>
        <button class="btn btn-primary" type="button" data-action="reload">Update now</button>`);
      document.body.appendChild(bar);
    });
  }
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; });
  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    installedNow = true;
    hideNudge();
    VS.toast("VOLISH is installed.");
  });

  /* ── A quiet invitation to install ─────────────────────────────
     Phones and tablets only. It is not a one-off: while the app is open in
     a browser, every visit gets the card after the screen settles. "Not
     now" hides it for this visit, and the next launch asks again — only
     installing it (or opening it standalone) ends the invitation. It is a
     modal dialog: the page behind it dims and waits, so the one decision on
     screen is whether to install. It stays out of an activity or an open
     sheet. */
  let nudgeShown = false;       // at most one appearance per visit
  let nudgeTimer = 0;
  let installedNow = false;
  const phoneOnly = () => matchMedia("(max-width: 599px), ((pointer: coarse) and (max-width: 1023px))").matches;

  function nudgeWanted() {
    const typing = document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    // The guided AI add is a task in progress: a modal that steals focus
    // between steps is the opposite of help. It can wait for a later visit.
    const flow = document.querySelector("#aiFlow");
    const aiBusy = !!flow && Number(flow.dataset.aiStep) > 1;
    // The card studio is a task with a file at the end: an install sheet
    // that lands over the export buttons is the opposite of help. It waits
    // for another screen, where the invitation is not in the way.
    const studio = VS.app.current() === "image";
    // Reading is the task — and watching a video is the same kind of
    // task. A sheet that lands over the paragraph (or the player) three
    // seconds in interrupts the one thing the screen exists for; the
    // invitation can wait for the list or any other screen.
    const reading = VS.app.current() === "article" || VS.app.current() === "votubeWatch";
    // Adding a word is a capture, not browsing: the invitation must never
    // stand between the learner and the box (or over the AI steps).
    const adding = VS.app.current() === "import";
    // Settings, the word page and lookup are quiet tasks of their own:
    // a modal invitation over them is an interruption, not a suggestion.
    const quietPage = ["settings", "word", "lookup"].includes(VS.app.current());
    return !isStandalone() && !installedNow && phoneOnly() && !typing && !aiBusy
      && VS.app.current() && VS.app.current() !== "start" && !studio && !reading && !adding && !quietPage
      && document.body.dataset.mode !== "activity"
      && !document.querySelector("dialog[open]:not(#installNudge), .update-bar, .toast.is-on");
  }

  function removeNudge() {
    const el = VS.$("#installNudge");
    if (!el) return;
    if (el.open) el.close();
    el.remove();
  }

  function hideNudge() {
    const el = VS.$("#installNudge");
    if (!el) return;
    el.classList.add("is-off");
    setTimeout(removeNudge, 200);
  }

  function nudgeMarkup() {
    const native = !!installPrompt && !isIOS;
    const title = isIOS ? "Add it to your Home Screen" : native ? "Keep it on your home screen" : "Keep it one tap away";
    const text = native
      ? "Your words open full screen and still work offline. Free, no account."
      : isIOS
        ? "Tap Share, then Add to Home Screen. It opens full screen and still works offline."
        : "Use your browser menu → Install app / Add to Home screen. It opens full screen and still works offline.";
    return html`
      <div class="install-nudge-top">
        <span class="install-nudge-ico" aria-hidden="true">${VS.brandMark}</span>
        <div class="install-nudge-copy">
          <p class="install-nudge-kicker">VOLISH · free</p>
          <p class="install-nudge-title" id="installNudgeTitle">${title}</p>
        </div>
      </div>
      <p class="install-nudge-text" id="installNudgeText">${text}</p>
      <div class="install-nudge-actions">
        <button class="btn btn-primary" type="button" data-action="${native ? "install-now" : "install-got-it"}">${native ? "Install app" : "Got it"}</button>
        <button class="btn btn-quiet" type="button" data-action="install-later">Not now</button>
      </div>`;
  }

  // A card that appears under a moving finger steals the tap meant for the page.
  let lastTouch = 0;
  document.addEventListener("pointerdown", () => { lastTouch = Date.now(); }, { capture: true, passive: true });
  document.addEventListener("scroll", () => { lastTouch = Date.now(); }, { capture: true, passive: true });

  function showNudge() {
    if (!nudgeWanted() || document.visibilityState === "hidden" || VS.$("#installNudge")) return;
    if (Date.now() - lastTouch < 2500) { nudgeTimer = setTimeout(() => { nudgeTimer = 0; showNudge(); }, 2500); return; }
    nudgeShown = true;
    const el = document.createElement("dialog");
    el.id = "installNudge";
    el.className = "install-nudge";
    el.setAttribute("aria-labelledby", "installNudgeTitle");
    el.setAttribute("aria-describedby", "installNudgeText");
    el.innerHTML = String(nudgeMarkup());
    // A tap on the dimmed page puts the invitation away, like every native sheet.
    el.addEventListener("click", (e) => {
      const r = el.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) hideNudge();
    });
    el.addEventListener("cancel", (e) => { e.preventDefault(); hideNudge(); });
    document.body.appendChild(el);
    el.showModal();
  }

  function syncInstallNudge() {
    if (VS.$("#installNudge")) {
      // A sheet that was already open must not follow the learner into a
      // screen where the invitation is not wanted (the card studio, an
      // activity): it is modal, so it would sit over the whole task.
      if (!nudgeWanted()) hideNudge();
      return;                                   // already on screen (or fading)
    }
    clearTimeout(nudgeTimer);
    nudgeTimer = 0;
    if (!nudgeWanted()) { removeNudge(); return; }
    if (nudgeShown) return;
    // Let the screen settle first: a suggestion that jumps out with the page
    // reads as an ad. Three seconds in, the learner is already reading.
    nudgeTimer = setTimeout(() => { nudgeTimer = 0; showNudge(); }, 3500);
  }

  window.addEventListener("resize", () => {
    clearTimeout(syncInstallNudge.timer);
    syncInstallNudge.timer = setTimeout(syncInstallNudge, 250);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") syncInstallNudge();
  });

  function installMarkup() {
    if (isStandalone()) return html`<p class="hint">${icon("check", "icon-sm")} Installed — you're using the app.</p>`;
    if (installPrompt) return html`<button class="btn btn-primary" type="button" data-action="install">Install VOLISH</button>
      <p class="hint">Opens like an app from your home screen and works offline.</p>`;
    if (isIOS) return html`<p class="hint">On iPhone/iPad: tap <b>Share</b>, then <b>Add to Home Screen</b>.</p>`;
    if (location.protocol === "file:") return html`<p class="hint">Open the online version (GitHub Pages) to install it as an app.</p>`;
    return html`<p class="hint">Use your browser menu → <b>Install app</b> / <b>Add to Home screen</b>.</p>`;
  }

  VS.installMarkup = installMarkup;
  VS.installNudgeSync = syncInstallNudge;
  VS.installNudgeHide = hideNudge;
  VS.actions = VS.actions || {};
  Object.assign(VS.actions, {
    install() {
      if (!installPrompt) return;
      installPrompt.prompt();
      installPrompt.userChoice.then((choice) => {
        installPrompt = null;
        if (choice && choice.outcome === "accepted") installedNow = true;
        hideNudge();
        if (VS.app.current() === "settings") VS.app.redrawSettings();
      }).catch(() => {
        installPrompt = null;
        hideNudge();
        if (VS.app.current() === "settings") VS.app.redrawSettings();
      });
    },
    "install-now"(el) {
      if (!installPrompt) { hideNudge(); return; }
      const prompt = installPrompt;
      el.disabled = true;
      prompt.prompt();
      prompt.userChoice.then((choice) => {
        installPrompt = null;
        if (choice && choice.outcome === "accepted") installedNow = true;
        hideNudge();                               // either way, this visit is done
      }).catch(() => {
        installPrompt = null;
        hideNudge();
      });
    },
    "install-got-it"() {
      hideNudge();
    },
    "install-later"() {
      hideNudge();
    },
  });
})();
