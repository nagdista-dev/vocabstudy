/* views/word-image-draw.js — the Card studio's painting half: paper,
   torn edges, marker, labels and the final sheet (paint). Split from
   views/word-image.js in the 2026-12-09 reorganization; it paints from
   the layout in VS.wordImageLayout (word-image-measure.js). Loaded
   lazily with the studio (see app.js LAZY). */
(function () {
  "use strict";
  const { html, icon } = VS;

  /* ── Drawing ───────────────────────────────────────────────────── */

  function drawGround(ctx, F, C) {
    ctx.fillStyle = C.desk;
    ctx.fillRect(0, 0, F.w, F.h);

    const glow = ctx.createRadialGradient(F.w * 0.5, F.h * 0.34, 0, F.w * 0.5, F.h * 0.5, F.h * 0.8);
    glow.addColorStop(0, C.deskLight);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, F.w, F.h);

    const vig = ctx.createRadialGradient(F.w * 0.5, F.h * 0.44, F.h * 0.18, F.w * 0.5, F.h * 0.5, F.h * 0.84);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, C.deskVignette);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, F.w, F.h);

    /* Linen: a quiet weave under the sheet, only felt at full size. */
    const r = VS.wordImageLayout.rng(91);
    ctx.save();
    for (let i = 0; i < 2200; i++) {
      ctx.fillStyle = i % 2 ? C.deskLight : C.deskDark;
      ctx.globalAlpha = 0.18 + r() * 0.34;
      ctx.fillRect(r() * F.w, r() * F.h, 1, 1);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = C.deskLight;
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.12;
    for (let x = 0; x < F.w; x += 8) {
      ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, F.h); ctx.stroke();
    }
    for (let y = 0; y < F.h; y += 8) {
      ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(F.w, y + 0.5); ctx.stroke();
    }
    ctx.restore();
  }

  /* The note is not a poster: it is a sheet torn from a larger book.
     Three edges are trimmed straight, the left edge keeps the rag of the
     tear, and the pages beneath show as a thin stack at the bottom-right.
     The path is seeded so the same entry always tears the same way. */

  function tearPoints(F, seed, dx, dy) {
    const x0 = F.desk + dx;
    const y0 = F.desk + dy;
    const y1 = F.h - F.desk + dy;
    const r = VS.wordImageLayout.rng(seed);
    const pts = [];
    const amp = F.large ? 1.12 : 0.96;
    let y = y0 + 3;
    while (y < y1 - 3) {
      /* Three scales of damage: the slow drift of the tear, a medium
         wander, and the grain of the fibre itself. The fine spacing is
         what separates a tear from a decorative sawtooth. */
      const slow = 3.6
        + 4.2 * Math.sin(y * 0.0062 + 1.1)
        + 2.6 * Math.sin(y * 0.021 + 4.2);
      const fine = (r() - 0.5) * 1.7;
      let bite = (slow + fine + Math.pow(r(), 3) * 4.6) * amp;
      if (r() < 0.018) bite += (6 + r() * 11) * amp;
      pts.push([x0 + bite, y]);
      y += (2.4 + r() * 3.4) * amp;
    }
    return pts;
  }

  function paperPath(ctx, F, seed = 41, dx = 0, dy = 0) {
    const x0 = F.desk + dx;
    const y0 = F.desk + dy;
    const x1 = F.w - F.desk + dx;
    const y1 = F.h - F.desk + dy;
    const r = VS.wordImageLayout.rng(seed + 7);
    const pts = tearPoints(F, seed, dx, dy);
    ctx.beginPath();
    ctx.moveTo(x0 + 13, y0 + 0.6);
    for (let x = x0 + 13; x < x1 - 8; x += 22) {
      ctx.lineTo(x, y0 + 0.6 + (r() - 0.5) * 0.7);
    }
    ctx.lineTo(x1 - 2, y0 + 0.5);
    for (let y = y0 + 12; y < y1 - 8; y += 24) {
      ctx.lineTo(x1 + (r() - 0.5) * 1.0, y);
    }
    ctx.lineTo(x1, y1 - 2);
    for (let x = x1 - 10; x > x0 + 14; x -= 20) {
      ctx.lineTo(x, y1 + (r() - 0.5) * 1.8);
    }
    ctx.lineTo(x0 + 12, y1);
    for (let i = pts.length - 1; i >= 0; i--) {
      ctx.lineTo(pts[i][0], pts[i][1]);
    }
    ctx.closePath();
  }

  function drawPageStack(ctx, F, C) {
    /* Three sheets under the note: enough to read as a small pile, not
       a deck of cards. The deepest one is the darkest so the edges
       separate without another shadow. */
    for (let i = 3; i >= 1; i--) {
      const dx = 5 + i * 5;
      const dy = 7 + i * 7;
      ctx.save();
      ctx.shadowColor = C.shadow;
      ctx.shadowBlur = 7;
      ctx.shadowOffsetY = 3;
      ctx.fillStyle = i === 1 ? C.paper : C.paperLow;
      paperPath(ctx, F, 41, dx, dy);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = C.edge;
      ctx.lineWidth = 0.75;
      paperPath(ctx, F, 41, dx, dy);
      ctx.stroke();
    }
  }

  function drawTearFibres(ctx, F, C) {
    const pts = tearPoints(F, 41, 0, 0);
    const r = VS.wordImageLayout.rng(1201);
    const fibre = C.night ? "rgba(196,205,222,.5)" : C.paperHigh;
    ctx.save();
    ctx.lineCap = "round";
    for (let i = 0; i < pts.length; i++) {
      if (r() < 0.42) continue;
      const [ex, ey] = pts[i];
      const len = 1.1 + r() * 5.4;
      ctx.globalAlpha = 0.12 + r() * 0.34;
      ctx.strokeStyle = i % 3 === 0 ? C.edge : fibre;
      ctx.lineWidth = 0.55 + r() * 0.85;
      ctx.beginPath();
      ctx.moveTo(ex + 0.4, ey);
      ctx.lineTo(ex - len, ey + (r() - 0.5) * 5.5);
      ctx.stroke();
    }
    /* A few crumbs caught on the desk, the way a fresh tear leaves
       them. They sit outside the sheet, never on the writing. */
    for (let i = 0; i < 14; i++) {
      const p = pts[Math.floor(r() * pts.length)];
      if (!p) break;
      ctx.globalAlpha = 0.12 + r() * 0.22;
      ctx.fillStyle = fibre;
      ctx.fillRect(p[0] - 3 - r() * 9, p[1] + (r() - 0.5) * 10, 0.8 + r() * 1.2, 0.8 + r() * 1.2);
    }
    ctx.restore();
  }

  function drawPaper(ctx, F, C) {
    const x = F.desk;
    const y = F.desk;
    const w = F.w - F.desk * 2;
    const h = F.h - F.desk * 2;

    drawPageStack(ctx, F, C);

    /* A cast shadow off the desk and a tight contact shadow where the
       sheet meets it: one reads as a drop shadow, two read as weight. */
    ctx.save();
    ctx.shadowColor = C.shadow;
    ctx.shadowBlur = F.large ? 38 : 32;
    ctx.shadowOffsetY = F.large ? 20 : 16;
    ctx.fillStyle = C.paper;
    paperPath(ctx, F);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.shadowColor = C.shadow;
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = C.paper;
    paperPath(ctx, F);
    ctx.fill();
    ctx.restore();

    ctx.save();
    paperPath(ctx, F);
    ctx.clip();

    const wash = ctx.createLinearGradient(x, y, x, y + h);
    wash.addColorStop(0, C.paperHigh);
    wash.addColorStop(0.45, C.paper);
    wash.addColorStop(1, C.paperLow);
    ctx.fillStyle = wash;
    ctx.fillRect(x, y, w, h);

    /* The top edge catches the light; the torn edge gets its own
       slight darkening so the fibres read. */
    const topLight = ctx.createLinearGradient(0, y, 0, y + 26);
    topLight.addColorStop(0, C.night ? "rgba(255,255,255,.05)" : "rgba(255,255,255,.26)");
    topLight.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = topLight;
    ctx.fillRect(x, y, w, 26);

    /* Laid paper: the faint horizontal grain you feel before you see. */
    ctx.fillStyle = C.laid;
    for (let yy = y + 2; yy < y + h; yy += 7) ctx.fillRect(x, yy, w, 1);

    const r = VS.wordImageLayout.rng(4127);
    const dots = (F.scale || 1) > 1 ? 6000 : 3000;
    for (let i = 0; i < dots; i++) {
      ctx.fillStyle = i % 2 ? C.grainDark : C.grainLight;
      ctx.globalAlpha = 0.22 + r() * 0.5;
      ctx.fillRect(x + r() * w, y + r() * h, 1, 1);
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = C.grainDark;
      ctx.globalAlpha = 0.18 + r() * 0.28;
      ctx.fillRect(x + r() * w, y + r() * h, 2 + r() * 7, 1);
    }
    ctx.globalAlpha = 1;

    /* The deckle: a pale lip just inside the tear, then a soft shade
       that makes the rag look lifted from the page below. Both follow
       the same seed as the path, so the light sits on the tear. */
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 2, y, 34, h);
    ctx.clip();
    /* The ragged edge has no hard border. A soft shadow sinks inward
       from the tear (two wide, faint passes), and a single fibre-light
       line sits on the edge itself. */
    ctx.strokeStyle = C.night ? "rgba(0,0,0,.10)" : "rgba(74,54,28,.032)";
    ctx.lineWidth = 20;
    paperPath(ctx, F, 41, 8, 0);
    ctx.stroke();
    ctx.strokeStyle = C.night ? "rgba(255,255,255,.09)" : "rgba(255,255,255,.40)";
    ctx.lineWidth = 1.3;
    paperPath(ctx, F, 41, 0.25, 0);
    ctx.stroke();
    ctx.restore();

    ctx.restore();

    ctx.strokeStyle = C.edge;
    ctx.lineWidth = 1;
    paperPath(ctx, F);
    ctx.stroke();

    drawTearFibres(ctx, F, C);
  }

  function drawMarker(ctx, x, y, w, h, color, seed, night, ink) {
    const r = VS.wordImageLayout.rng(seed);
    const width = Math.max(24, w);
    ctx.save();

    /* A highlighter on a dark page cannot be a wash: any translucent
       colour over navy turns muddy. Under the lamp the mark becomes a
       narrow gilt line, laid just under the baseline and softened at
       both ends — the same memory mark, spoken in ink. */
    if (night) {
      const midY = y + h * 0.86;
      const half = Math.max(2.1, h * 0.13);
      const slope = (r() - 0.5) * 2.4;
      const n = 20;
      const top = [];
      const bot = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const xx = x + width * t;
        const env = Math.sin(Math.PI * t);
        const thick = half * (0.3 + 0.7 * Math.pow(env, 0.42));
        const mid = midY + slope * (t - 0.5) + (r() - 0.5) * 0.5;
        top.push([xx, mid - thick]);
        bot.push([xx, mid + thick]);
      }
      const path = () => {
        ctx.beginPath();
        ctx.moveTo(top[0][0], top[0][1]);
        for (let i = 1; i < top.length; i++) ctx.lineTo(top[i][0], top[i][1]);
        for (let i = bot.length - 1; i >= 0; i--) ctx.lineTo(bot[i][0], bot[i][1]);
        ctx.closePath();
      };
      const glow = ctx.createLinearGradient(0, midY - half * 4, 0, midY + half * 4);
      const halo = ink ? "154,171,255" : "255,214,94";
      glow.addColorStop(0, `rgba(${halo},0)`);
      glow.addColorStop(0.38, `rgba(${halo},${ink ? ".20" : ".16"})`);
      glow.addColorStop(0.52, `rgba(${halo},${ink ? ".38" : ".30"})`);
      glow.addColorStop(1, `rgba(${halo},0)`);
      ctx.fillStyle = glow;
      path();
      ctx.fill();

      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = color;
      ctx.globalAlpha = ink ? 0.8 : 0.62;
      ctx.beginPath();
      ctx.moveTo(top[0][0], midY);
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        ctx.lineTo(x + width * t, midY + slope * (t - 0.5));
      }
      for (let i = n; i >= 0; i--) {
        const t = i / n;
        const env = Math.sin(Math.PI * t);
        ctx.lineTo(x + width * t, midY + slope * (t - 0.5) + half * 0.62 * env);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }

    /* Ink is a pen, not a highlighter. The same colour laid wide enough
       for a wash reads as a blue slab behind the word, so the blue mark
       becomes the gesture a pen actually makes: a drawn rule under the
       baseline — heavier through the middle, lifting off at both ends. */
    if (ink) {
      const midY = y + h * 0.94;
      const half = Math.max(1.8, h * 0.085);
      const slope = (r() - 0.5) * Math.min(7, width * 0.024);
      const arc = h * 0.085 * (r() * 0.6 + 0.7);
      const lift = h * 0.13;
      const n = 48;
      const top = [];
      const bot = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const xx = x + width * t;
        /* A nib lands, presses through the middle and lifts off at the
           last moment: full weight only while the hand is moving. */
        const env = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.96)), 0.62);
        const press = 0.86 + 0.14 * Math.sin(t * Math.PI * 2.2 + 0.9);
        const thick = half * env * press;
        const leave = t > 0.9 ? Math.pow((t - 0.9) / 0.1, 2) : 0;
        const mid = midY + slope * (t - 0.5) + Math.sin(t * Math.PI) * arc
          + (r() - 0.5) * 0.35 - leave * lift;
        top.push([xx, mid - thick]);
        bot.push([xx, mid + thick]);
      }
      ctx.globalCompositeOperation = "multiply";
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.moveTo(top[0][0], top[0][1]);
      for (let i = 1; i < top.length; i++) ctx.lineTo(top[i][0], top[i][1]);
      for (let i = bot.length - 1; i >= 0; i--) ctx.lineTo(bot[i][0], bot[i][1]);
      ctx.closePath();
      ctx.fill();
      /* The ink pools where the nib rested: a short second pass just
         under the first, so the line has weight rather than a flat edge. */
      ctx.globalAlpha = 0.2;
      ctx.beginPath();
      const p0 = Math.floor(n * 0.2);
      const p1 = Math.floor(n * 0.68);
      ctx.moveTo(top[p0][0], top[p0][1] + half * 0.55);
      for (let i = p0 + 1; i <= p1; i++) ctx.lineTo(top[i][0], top[i][1] + half * 0.55);
      for (let i = p1; i >= p0; i--) ctx.lineTo(bot[i][0], bot[i][1]);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }

    /* On paper the marker deepens what is already there: three passes,
       nearly blunt at the ends, with a slight lean. */
    const strength = { first: 0.48, second: 0.18, third: 0.08 };
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = color;
    const cx = x + width * 0.5;
    const cy = y + h * 0.5;
    ctx.translate(cx, cy);
    ctx.rotate(-0.012);
    ctx.translate(-cx, -cy);
    const passes = [
      { dx: 0, dy: 0, len: 1.02, alpha: strength.first, scale: 1, tilt: (r() - 0.5) * Math.min(11, width * 0.045) },
      { dx: width * 0.028, dy: 1.8, len: 0.94, alpha: strength.second, scale: 0.94, tilt: (r() - 0.5) * Math.min(8, width * 0.035) },
      { dx: -width * 0.014, dy: -2.2, len: 0.97, alpha: strength.third, scale: 0.52, tilt: (r() - 0.5) * Math.min(5, width * 0.022) },
    ];
    passes.forEach((p) => {
      const x0 = x + p.dx + (r() - 0.5) * 1.2;
      const x1 = x0 + width * p.len;
      const span = x1 - x0;
      const midY = y + h * 0.5 + p.dy;
      const n = 36;
      const top = [];
      const bot = [];
      /* The chisel tip is a slanted edge, not a vertical cut: the top
         of the stroke runs a little ahead of the bottom at both ends. */
      const cap = h * 0.10 * p.scale;
      /* A slow, shallow arc is what a wrist does across a long word. */
      const wave = h * 0.026 * (r() - 0.5);
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const xx = x0 + span * t;
        const mid = midY + p.tilt * (t - 0.5)
          + Math.sin(t * Math.PI) * wave
          + (r() - 0.5) * 0.6;
        const edge = 0.05;
        const fall = t < edge ? t / edge : t > 1 - edge ? (1 - t) / edge : 1;
        const ease = fall * fall * (3 - 2 * fall);
        const half = h * 0.5 * p.scale * (0.76 + 0.24 * ease);
        top.push([xx + cap, mid - half + (r() - 0.5) * 1.15]);
        bot.push([xx - cap, mid + half + (r() - 0.5) * 1.15]);
      }
      ctx.globalAlpha = p.alpha;
      ctx.beginPath();
      ctx.moveTo(top[0][0], top[0][1]);
      for (let i = 1; i < top.length; i++) ctx.lineTo(top[i][0], top[i][1]);
      for (let i = bot.length - 1; i >= 0; i--) ctx.lineTo(bot[i][0], bot[i][1]);
      ctx.closePath();
      ctx.fill();
    });
    ctx.restore();
  }

  function drawLabel(ctx, b, x, C, align, atBaseline) {
    if (!b.label) return;
    ctx.save();
    ctx.font = `italic 400 ${b.labelSize}px ${VS.wordImageLayout.FACE.label}`;
    ctx.letterSpacing = `${VS.wordImageLayout.px(0.015 * b.labelSize)}px`;
    ctx.fillStyle = C.ink2;
    ctx.globalAlpha = C.night ? 0.88 : 0.92;
    ctx.textAlign = align === "right" ? "right" : "left";
    ctx.textBaseline = "alphabetic";
    ctx.direction = "ltr";
    const y = atBaseline == null
      ? b.y + VS.wordImageLayout.baseline(ctx, b.labelSize, b.labelH)
      : atBaseline;
    ctx.fillText(b.label, x, y);
    ctx.restore();
  }

  function drawText(ctx, b, x, maxW, color) {
    ctx.font = b.font;
    ctx.fillStyle = color;
    ctx.direction = b.rtl ? "rtl" : "ltr";
    ctx.textAlign = b.rtl ? "right" : "left";
    ctx.textBaseline = "alphabetic";
    const tx = b.rtl ? x + maxW : x;
    const top = b.y + (b.textTop || 0);
    b.lines.forEach((line, i) => ctx.fillText(line, tx, top + b.baseline + i * b.lh));
    ctx.direction = "ltr";
    ctx.textAlign = "left";
  }

  function drawLevel(ctx, F, C, x, y, text) {
    if (!text) return;
    const w = F.levelW;
    const h = F.levelH;
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    /* Two passes of the pen, the second lighter and a touch off:
       a circled note in the margin, not a printed badge. */
    for (let pass = 0; pass < 2; pass++) {
      ctx.save();
      ctx.rotate(-0.055 + pass * 0.045);
      ctx.globalAlpha = pass ? 0.36 : 0.88;
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = pass ? 1 : 1.5;
      const dx = pass ? 0.9 : -0.4;
      const dy = pass ? -0.7 : 0.3;
      ctx.beginPath();
      ctx.ellipse(dx, dy, w / 2 - 2.2, h / 2 - 2.2, 0, 0.10 * Math.PI, 2.03 * Math.PI);
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = C.ink;
    ctx.font = `400 ${F.levelSize}px ${VS.wordImageLayout.FACE.body}`;
    ctx.letterSpacing = `${VS.wordImageLayout.px(0.06 * F.levelSize)}px`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 0, 1);
    ctx.restore();
  }

  /* The app's own mark, drawn from the same geometry as favicon.svg:
     a brand-blue tile, the highlighter line, the white V. On a note it
     reads as a small printed seal, not a second logo invented for the
     card. */
  function drawLogo(ctx, x, y, size, C) {
    const s = size / 32;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fillStyle = C.logoTile;
    VS.wordImageLayout.rrect(ctx, 0, 0, 32, 32, 8);
    ctx.fill();
    ctx.strokeStyle = C.logoMark;
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(6, 21.5);
    ctx.lineTo(26, 21.5);
    ctx.stroke();
    ctx.strokeStyle = C.logoOn;
    ctx.lineWidth = 3.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(9.5, 8.5);
    ctx.lineTo(16, 23);
    ctx.lineTo(22.5, 8.5);
    ctx.stroke();
    ctx.restore();
  }

  function drawHeader(ctx, F, C, L) {
    const h = L.header;
    const box = h.box;
    const markY = h.brandY + (h.brandH - F.headerMark) / 2;
    drawLogo(ctx, box.x, markY, F.headerMark, C);

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.direction = "ltr";
    ctx.fillStyle = C.ink;
    ctx.font = `700 ${F.headerName}px ${VS.wordImageLayout.FACE.display}`;
    ctx.letterSpacing = `${VS.wordImageLayout.px(-0.015 * F.headerName)}px`;
    const brandLh = F.headerName * 1.2;
    ctx.fillText("VocabStudy", box.x + F.headerMark + F.headerGap,
      h.brandY + (h.brandH - brandLh) / 2 + VS.wordImageLayout.baseline(ctx, F.headerName, brandLh));
    ctx.letterSpacing = "0px";

    ctx.font = `500 ${F.noteSize}px ${VS.wordImageLayout.FACE.hand}`;
    ctx.fillStyle = C.ink2;
    ctx.textAlign = "right";
    const noteLh = F.noteSize * 1.2;
    ctx.fillText("a word for you", box.right,
      h.brandY + (h.brandH - noteLh) / 2 + VS.wordImageLayout.baseline(ctx, F.noteSize, noteLh));
    ctx.textAlign = "left";

    ctx.fillStyle = C.hair;
    ctx.fillRect(box.x, h.ruleY, box.w, 1);
  }

  function drawHero(ctx, F, C, L) {
    const h = L.hero;
    const box = L.box;
    const word = h.word;
    const lastW = word.widths[word.widths.length - 1] || 0;
    const lineTop = h.wordY + (word.lines.length - 1) * word.lh;

    /* Under the lamp the mark is a narrow gilt line, laid just below
       the baseline; a wide wash would turn olive on navy. On paper it
       is a broad marker stroke laid first, so the ink stays crisp on
       top of the colour. */
    if (C.night) {
      drawMarker(
        ctx, box.x + word.size * 0.02, lineTop + word.baseline - word.size * 0.13,
        Math.min(F.accentMax, lastW - word.size * 0.04),
        word.size * 0.18,
        C.accent, 17, true, C.accentName === "ink",
      );
    } else {
      drawMarker(
        ctx, box.x - word.size * 0.025,
        lineTop + word.baseline - word.size * 0.395,
        Math.min(F.accentMax, lastW + word.size * 0.10),
        word.size * 0.50,
        C.accent, 17, false, C.accentName === "ink",
      );
    }

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.direction = "ltr";
    ctx.fillStyle = C.ink;
    ctx.font = `italic 400 ${word.size}px ${VS.wordImageLayout.FACE.written}`;
    ctx.letterSpacing = `${VS.wordImageLayout.px(-0.013 * word.size)}px`;
    word.lines.forEach((line, i) => ctx.fillText(line, box.x, h.wordY + word.baseline + i * word.lh));
    ctx.letterSpacing = "0px";

    if (h.sense) {
      drawText(ctx, { ...h.sense, y: h.senseY }, box.x, box.w, C.ink2);
    }

    if (h.meta) {
      const base = h.metaY + h.meta.h / 2 + 1;
      h.meta.parts.forEach((p, i) => {
        ctx.font = p.font;
        ctx.fillStyle = p.kind === "type" ? C.ink2 : C.ink3;
        ctx.textBaseline = "middle";
        ctx.letterSpacing = p.kind === "type" ? `${VS.wordImageLayout.px(0.045 * F.metaSize)}px` : "0px";
        ctx.fillText(p.text, box.x + p.x, base);
        if (i) {
          ctx.fillStyle = C.ink3;
          ctx.letterSpacing = "0px";
          ctx.beginPath();
          ctx.arc(box.x + p.x - F.metaDot, base - 1, Math.max(2.2, F.metaSize * 0.15), 0, Math.PI * 2);
          ctx.fill();
        }
      });
      ctx.letterSpacing = "0px";
      ctx.textBaseline = "alphabetic";
    }

    if (h.levelW) {
      const lx = h.levelX;
      const rowH = h.meta ? h.meta.h : F.levelH;
      const ly = h.metaY + (rowH - F.levelH) / 2;
      drawLevel(ctx, F, C, lx, ly, h.levelText);
    }
  }

  function drawArabic(ctx, F, C, b, box) {
    /* The label is a margin note centred against the word, not set on its
       baseline: at 90–180px the Arabic would leave a caption at its feet. */
    drawLabel(ctx, b, box.x, C, "left", b.y + b.textH * 0.5 + b.labelSize * 0.34);

    ctx.font = `400 ${b.size}px ${VS.wordImageLayout.FACE.arabic}`;
    ctx.fillStyle = C.ink;
    ctx.direction = "rtl";
    ctx.textAlign = "right";
    ctx.textBaseline = "alphabetic";
    const top = b.y + b.textTop + b.ascent;
    b.lines.forEach((line, i) => ctx.fillText(line, box.right, top + i * b.lh));
    ctx.direction = "ltr";
    ctx.textAlign = "left";
  }

  function drawExample(ctx, F, C, b, box) {
    drawLabel(ctx, b, box.x, C);

    const textTop = b.y + b.textTop;
    const lastBase = textTop + b.baseline + (b.lines.length - 1) * b.lh;
    if (b.quote) {
      ctx.save();
      ctx.font = `italic 400 ${Math.round(b.quote)}px ${VS.wordImageLayout.FACE.body}`;
      ctx.fillStyle = C.ink;
      ctx.globalAlpha = C.night ? 0.76 : 0.7;
      ctx.textAlign = "right";
      ctx.textBaseline = "alphabetic";
      ctx.direction = "ltr";
      ctx.fillText("“", box.x - 7, textTop + b.baseline);
      ctx.restore();
    }

    ctx.font = b.font;
    ctx.fillStyle = C.ink;
    ctx.direction = b.rtl ? "rtl" : "ltr";
    ctx.textAlign = b.rtl ? "right" : "left";
    const baseX = b.rtl ? box.x + box.w : box.x;
    b.lines.forEach((line, i) => ctx.fillText(line, baseX, textTop + b.baseline + i * b.lh));

    if (b.quoteClose) {
      const last = b.lines[b.lines.length - 1] || "";
      const lastW = ctx.measureText(last).width;
      ctx.save();
      ctx.font = `italic 400 ${Math.round(b.quote)}px ${VS.wordImageLayout.FACE.body}`;
      ctx.fillStyle = C.ink;
      ctx.globalAlpha = C.night ? 0.76 : 0.7;
      ctx.textAlign = "left";
      ctx.direction = "ltr";
      ctx.fillText("”", box.x + lastW + b.quote * 0.02, lastBase);
      ctx.restore();
    }

    ctx.direction = "ltr";
    ctx.textAlign = "left";
  }

  function drawBody(ctx, F, C, L) {
    const { body, box } = L;
    body.blocks.forEach((b) => {
      if (b.kind === "ar") drawArabic(ctx, F, C, b, box);
      else if (b.kind === "def") {
        drawLabel(ctx, b, box.x, C);
        drawText(ctx, b, box.x, box.w, C.ink);
      } else if (b.kind === "ex") drawExample(ctx, F, C, b, box);
    });
  }

  function drawStamp(ctx, F, C, x, y, link) {
    const s = F.stamp;

    ctx.save();
    ctx.shadowColor = C.shadow;
    ctx.shadowBlur = F.large ? 18 : 14;
    ctx.shadowOffsetY = F.large ? 7 : 5;
    ctx.fillStyle = C.stamp;
    ctx.fillRect(x, y, s, s);
    ctx.restore();

    /* Perforations: half-circles cut from the edge, showing the paper
       under the stamp. The code keeps its full quiet zone inside. */
    ctx.fillStyle = C.paper;
    const r = F.large ? 5 : 4;
    const step = F.large ? 28 : 22;
    for (let d = step / 2; d < s; d += step) {
      ctx.beginPath(); ctx.arc(x + d, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + d, y + s, r, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x, y + d, r, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + s, y + d, r, 0, Math.PI * 2); ctx.fill();
    }

    ctx.strokeStyle = C.stampEdge;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 9.5, y + 9.5, s - 19, s - 19);

    const qr = F.qr;
    drawQr(ctx, link, x + (s - qr) / 2, y + (s - qr) / 2, qr, C);
  }

  function arcText(ctx, text, radius, center, size) {
    const chars = Array.from(text);
    const gap = size * 0.14;
    const widths = chars.map((ch) => ctx.measureText(ch).width + gap);
    const total = widths.reduce((n, w) => n + w, 0);
    let angle = center - total / (2 * radius);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    chars.forEach((ch, i) => {
      angle += widths[i] / (2 * radius);
      ctx.save();
      ctx.rotate(angle);
      ctx.translate(0, -radius);
      ctx.fillText(ch, 0, 0);
      ctx.restore();
      angle += widths[i] / (2 * radius);
    });
  }

  /* A rubber postmark, set by hand a little off the square: the ring
     names what the card is for, the middle carries the day it was
     sent. It gives the stamp a partner and the footer a date. */
  function drawPostmark(ctx, F, C, x, y, r) {
    const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN",
      "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
    const now = new Date();
    const day = `${now.getDate()} ${months[now.getMonth()]}`;
    const year = String(now.getFullYear());

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.10);
    ctx.strokeStyle = C.postmark;
    ctx.fillStyle = C.postmark;

    ctx.lineWidth = Math.max(1.2, r * 0.026);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalAlpha = 0.72;
    ctx.lineWidth = Math.max(1, r * 0.018);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.83, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.font = `600 ${Math.round(r * 0.16)}px ${VS.wordImageLayout.FACE.mark}`;
    ctx.letterSpacing = `${VS.wordImageLayout.px(r * 0.01)}px`;
    arcText(ctx, "VOCABSTUDY", r * 0.90, -Math.PI / 2, r * 0.16);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `600 ${Math.round(r * 0.34)}px ${VS.wordImageLayout.FACE.mark}`;
    ctx.letterSpacing = `${VS.wordImageLayout.px(-0.01 * r * 0.34)}px`;
    ctx.fillText(day, 0, -r * 0.04);

    ctx.globalAlpha = 0.9;
    ctx.font = `400 ${Math.round(r * 0.24)}px ${VS.wordImageLayout.FACE.mark}`;
    ctx.letterSpacing = `${VS.wordImageLayout.px(0.08 * r * 0.24)}px`;
    ctx.fillText(year, 0, r * 0.26);

    ctx.globalAlpha = 0.82;
    ctx.font = `600 ${Math.round(r * 0.115)}px ${VS.wordImageLayout.FACE.mark}`;
    ctx.letterSpacing = `${VS.wordImageLayout.px(0.1 * r * 0.115)}px`;
    ctx.fillText("PASS IT ON", 0, r * 0.52);

    ctx.globalAlpha = 1;
    ctx.letterSpacing = "0px";
    ctx.restore();
  }

  function drawFooter(ctx, F, C, L) {
    const f = L.footer;
    drawStamp(ctx, F, C, f.sx, f.sy, L.link);
    drawPostmark(ctx, F, C, f.pmX, f.pmY, f.pmR);

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.direction = "ltr";

    ctx.font = f.cta.font;
    ctx.letterSpacing = "0px";
    ctx.fillStyle = C.ink;
    ctx.fillText(f.cta.text, f.textX - 2, f.ctaBase);

    ctx.font = f.subFont;
    ctx.fillStyle = C.ink2;
    ctx.fillText(f.sub1, f.textX, f.sub1Base);

    ctx.font = f.domainFont;
    ctx.fillStyle = C.ink3;
    ctx.fillText(f.domainText, f.textX, f.domainBase);
  }

  function drawQr(ctx, link, x, y, size, C) {
    if (!link || !window.qrcode) return;

    /* M is the default. A long entry can push the QR past the point
       where a module is two logical pixels wide; only then drop to L,
       which keeps a dense code readable when the card is shown smaller. */
    const make = (level) => {
      const qr = window.qrcode(0, level);
      qr.addData(link, "Byte");
      qr.make();
      return qr;
    };
    let qr;
    try { qr = make("M"); } catch (e) { return; }
    let n = qr.getModuleCount();
    if (Math.floor(size / n) < 2) {
      try {
        const lighter = make("L");
        if (lighter.getModuleCount() <= n) { qr = lighter; n = lighter.getModuleCount(); }
      } catch (e) { /* keep M */ }
    }

    /* The stamp is the quiet zone: the code is centred inside it with
       at least four modules of light on every side. */
    const cell = Math.max(1, Math.floor(size / n));
    const drawn = cell * n;
    const ox = Math.round(x + (size - drawn) / 2);
    const oy = Math.round(y + (size - drawn) / 2);
    ctx.fillStyle = C.qrInk;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (qr.isDark(r, c)) ctx.fillRect(ox + c * cell, oy + r * cell, cell, cell);
      }
    }
  }

  function paint(canvas, data, link, format, theme, accent, scale) {
    const base = VS.wordImageLayout.FORMATS[format] || VS.wordImageLayout.FORMATS.square;
    const F = Object.assign({}, base, { scale: scale || 1 });
    const C = VS.wordImageLayout.themeColors(theme, accent);
    canvas.width = Math.round(F.w * F.scale);
    canvas.height = Math.round(F.h * F.scale);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(F.scale, 0, 0, F.scale, 0, 0);
    ctx.clearRect(0, 0, F.w, F.h);

    drawGround(ctx, F, C);
    drawPaper(ctx, F, C);

    const L = VS.wordImageLayout.layoutCard(ctx, data, F, link);
    drawHeader(ctx, F, C, L);
    drawHero(ctx, F, C, L);
    drawBody(ctx, F, C, L);
    drawFooter(ctx, F, C, L);
    canvas.__vsLayout = L;
    return L;
  }

  VS.wordImageDraw = { paint };
})();
