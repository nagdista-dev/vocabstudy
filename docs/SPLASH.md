# The boot splash

`app/page.html` + `.boot` in `app/css/shell.css` + `app/css/motion.css`.
This is the splash contract: what plays, how long, what may change, and
why it differs from the design prototype
(`my-screen-vision/VOLISH · Splash screen.html`).

The splash is **a true splash**: automatic, no CTA, no skip, never a
screen you must get through. It is a fixed, opaque overlay above the app.
The first screen renders and lays itself out underneath, and the overlay
uncovers it. The app under the overlay is `inert`, so no click or focus
can reach a screen that is still being prepared.

## Behaviour by launch

| Launch | What plays | Exit |
| --- | --- | --- |
| First open | Full film: tile pop, yellow bar, V, wordmark letters (40ms apart), tagline, review motif, status line | Sweep under "easy", 450ms hold, blue disc from the logo, 160ms fade |
| Warm open (theme mirror exists) | Logo alone, no film | 160ms fade, 300–560ms total |
| `prefers-reduced-motion` | Static logo and the real status line, no loops | One 160ms fade, 500–2500ms |
| Slow store | The same splash; the status line names the real stage | At the cap, hands over to `#appLoading` |
| Boot error | The splash fades; app.js renders the shared error screen | 180ms fade |

"Warm" is detected **before paint** by the existing `volish-theme` /
`volish-accent` localStorage mirrors (written by `app.js` after a
successful boot). No new storage key is added: the storage touch count in
`tools/check.py` stays 4.

## Constants

All of these live in `window.VS_BOOT.config` in `app/page.html`. The
visual beat sheet is the `--boot-*` group in `app/css/tokens.css` and the
`boot-*` keyframes in `app/css/motion.css`.

| Constant | Value | Meaning |
| --- | --- | --- |
| `firstMinMs` | 1800 | Minimum visible time before the exit may start |
| `firstMaxMs` | 3500 | Hard cap; the exit must start early enough to finish inside it |
| `warmMinMs` / `warmMaxMs` | 300 / 560 | Warm logo-only window |
| `reducedMinMs` / `reducedMaxMs` | 500 / 2500 | Reduced-motion window |
| `sweepMs` | 450 | Highlighter sweep under "easy" |
| `holdMs` | 450 | Calm hold after the sweep |
| `discMs` | 500 | Blue disc expansion |
| `fadeMs` | 160 | Overlay fade |
| `warmFadeMs` / `reducedFadeMs` | 160 / 160 | The short exits |
| `statusDwellMs` | 420 | Minimum time a stage line stays before the next |
| `retryAfterMs` | 10000 | When `#appLoading` offers a reload link |
| `days` | `[1, 3, 7, 14, 30, 60]` | The real review days |

The cap is respected by construction:
`maxStartAt = firstMaxMs − (sweepMs + holdMs + discMs + fadeMs)`.
Changing the exit durations automatically moves the deadline; no second
number to keep in sync.

The beat sheet (`tokens.css`): `--boot-tile` 50ms, `--boot-bar` 300ms,
`--boot-v` 520ms, `--boot-word` 680ms (+40ms per letter), `--boot-tagline`
1000ms, `--boot-timeline` 1250ms (+90ms per node), `--boot-status`
1400ms. The status line is in by ~1.75s; the last timeline node lands at
~2.07s, before the content fades at the end of the exit hold, so the 1.8s
floor never cuts the film.

## The timeline is a motif, not progress

The 1·3·7·14·30·60 days come from the scheduler (`WAIT_DAYS`,
`MASTERED_BOX` in `app/js/core/store.js`), not from a decorative list.
Nodes are placed at `log(day) / log(last)` — the same widening gaps the
scheduler uses — and draw once. The rail never fills "by percent loaded",
because the app cannot know that honestly. The only loading indicator is
the status line, which reports real stages:

- `opening` — the inline controller is up, the store is loading
- `words` — `VS.store.ready` resolved and words are being applied
- `plan` — sessions are loading and the first screen is being prepared
- `ready` — the app called `release()`

Stages are coalesced by a 420ms dwell so a fast boot does not flicker
copy. If a stage arrives after release, it is ignored.

## Exit and handover

On release the controller measures the logo's real position and sets
`--boot-ox` / `--boot-oy`; the disc grows from there. The app underneath
is inert until `finish()`, which removes the overlay, restores the app,
sets `aria-hidden` on the splash and moves focus to `#view`.

If the store is not ready by the cap, `beginExit("timeout")` runs the
same exit but reveals `#appLoading` first. Its retry link appears after
`retryAfterMs`. The splash is never the place a learner waits forever.

A script error calls `VS_BOOT.fail()`: the overlay fades, the app renders
its error screen, focus lands on `#view`. Slow startup is not an error;
it is a handover.

## Accessibility

- The splash status is `role="status" aria-live="polite" aria-atomic="true"`.
  Stage changes are announced; they do not interrupt.
- The logo SVG is `role="img"` with `aria-label="VOLISH"`. The wordmark,
  tagline, timeline, dots, rings and disc are `aria-hidden` or hidden —
  decorative.
- No focusable control lives in the splash, so there is no trap and no
  focus target to lose. `#view` and the chrome are `inert` until release.
- Focus moves to `#view` (`tabindex="-1"`) only if the document has focus.
- Reduced motion removes the film, the loops and the disc; the logo and
  the honest stage line remain. All splash text meets WCAG AA in both
  themes (measured: status `--ink-2` 7.4:1 on paper, 9.6:1 at night;
  timeline labels `--ink-3` 5.7:1 / 7.3:1, and they are decorative).
- `noscript` hides the splash and shows the real no-JS fallback instead of
  an overlay nothing could dismiss.

## Performance

The splash does not own a loader, a framework or a network request. It is
inline controller + inline critical CSS (paper background, tile, centring)
so a slow stylesheet shows the tile and never unstyled copy. Everything
animated is `transform` or `opacity`, except the two one-shot SVG stroke
draws and the static radial glow. The rings/dots loops stop when the
overlay is done. Timers and the stage queue are cleared in `finish()`.

Measurements below are **Chrome DevTools CPU/network throttling on a
Linux desktop**, not a physical low-end phone. No device was attached
(`adb devices` empty), so they are a proxy and are labelled as such.

| Scenario | First screen rendered | App interactive / splash gone |
| --- | --- | --- |
| Old splash, local cold | ~0.20s store ready | ~4.27s |
| Old splash, warm | ~0.09–0.35s store ready | ~4.25s |
| Old splash, 3G + 4× CPU | ~4.21s DCL | ~4.39s |
| New splash, local cold | ~0.48s | ~3.22s interactive, ~3.42s hidden |
| New splash, local 4× CPU | ~1.17s | ~3.24s interactive, ~3.44s hidden |
| New splash, warm | ~0.29s | ~0.49s interactive, ~0.65s hidden |
| New splash, reduced motion | ~1.3–1.6s | ~1.6–2.0s hidden |
| New splash, 1.6Mbps + 150ms | ~2.64s | ~3.37s interactive, ~3.57s hidden (full exit) |
| New splash, 1.6Mbps, no latency, 10s store | app loading at ~3.0s | splash hidden ~3.41s (late-start fade); first screen ~10.3s, no trap |

The first-launch sequence starts its reveal at the 1.8s floor and its
exit budget is 1.56s, so the cap holds. Warm is capped at 560ms from the
controller start; the test harness's controller start (100–400ms after
navigation) explains the 0.68–0.89s `hidden` readings in some runs — the
visual fade itself ends at 300–460ms after the controller starts.

The cap is measured from the controller, and 26 render-blocking
stylesheets can delay that controller on a very slow connection. When it
starts after the exit deadline (`lateStart`), the full film is skipped:
the overlay takes the 160ms fade instead of sweep + hold + disc, so a
first paint at ~3.0s still hands over by ~3.4s. The full exit is for
boots that arrive with time to play it.

## Deviations from the prototype, and why

1. **Official brand tokens, not the brief's hexes.** `#2b48d6` blue,
   `#ffe066` yellow, `#f3f5f9` paper, `#0a0c11` night, `#141b2d` ink —
   the repo's canonical logo tokens. The prototype's `#2d4bd8`,
   `#ffe07a`, `#f4f5f9`, `#0c1129`, `#111a33` are close but would make
   the app logo differ from `favicon.svg` / the installed icon.
2. **Atkinson Hyperlegible Next, self-hosted.** The prototype uses Work
   Sans from Google Fonts. The repo already ships its own font (privacy,
   no third-party font server, no extra connection); the splash uses it.
3. **No fake progress.** The brief itself forbids faking progress, so the
   prototype's filling timeline becomes a one-shot brand motif built from
   the real review days, and the status line reports real stages. The
   rail is not a progress bar.
4. **The blue disc exit, not a Continue button or a fake home screen.**
   A true splash must dismiss itself into the real first screen. The
   first screen is already rendered underneath, so the disc uncovers it.
5. **No animated blur.** The prototype blurs the tagline in; the repo
   forbids animated blur (paint-heavy, janky on low-end phones). The
   tagline settles with opacity and 8px translate instead.
6. **Warm detection uses the existing theme mirror, not a new flag.**
   Adding a storage key would break the enforced storage touch count and
   write on every boot; the theme mirror is already written and read
   before paint for the night flash fix.
7. **Status copy follows real stages, with a dwell.** The prototype's
   fixed status timings would lie on a fast or slow boot. The line is
   late/early only because the app is late/early — that is the point.
8. **Reduced motion is a different, shorter composition.** The prototype
   has no reduced-motion branch; WCAG 2.2 and the repo's motion rule
   require one. Static logo + status + fade, no loops.
9. **The timeline labels are generated from config.** `1d…60d` come from
   `cfg.days`; changing the scheduler's intervals means changing one
   array, not six labels in markup. Node positions are log-spaced.

## How to tweak

- **Pacing / floors / caps / copy / days**: `VS_BOOT.config` in
  `app/page.html`. Keep `firstMaxMs` larger than the exit budget; the
  controller computes the start deadline itself.
- **The film's beat sheet**: `--boot-*` in `app/css/tokens.css`
  (`--boot-tile`, `--boot-bar`, `--boot-v`, `--boot-word`,
  `--boot-tagline`, `--boot-timeline`, `--boot-status`, steps and draw
  durations). The keyframes are in `app/css/motion.css`.
- **The logo size / timeline width**: `.boot-mark-wrap`, `.boot-timeline`
  in `app/css/shell.css`, all container-relative (`cqmin`, `cqw`), no
  fixed pixel layout. `--boot-node-edge` is the room reserved for the
  first/last `1d`/`60d` labels; do not set it to 0.
- **Reusing the logo animation** (empty states, manual refresh): wrap any
  `VS.brandMark` output in `.logo-anim`. It runs the same pop + bar/V
  draw once and respects reduced motion.
- **After changing timings**, rebuild (`python3 tools/build.py`) and
  re-run the capture harness; check the first-launch reveal still starts
  at the floor and the overlay is gone inside the cap.

## Files

- `app/page.html` — markup, inline theme/warm detection, inline
  `VS_BOOT`, critical CSS, `#appLoading`, no-JS fallback.
- `app/css/tokens.css` — `--boot-*` timing and geometry.
- `app/css/shell.css` — `.boot` layout, `.app-loading`.
- `app/css/motion.css` — every `boot-*` keyframe, warm/reduced branches,
  `.logo-anim`.
- `app/js/app.js` — `bootStage()` / `bootRelease()` / `boot.fail()`, the
  first `go()` under the overlay.
- `app/js/core/icons.js` — `VS.brandMark`, the animatable stroke classes.
- `tools/check.py` — storage touch count (4) and the token/class gates.
