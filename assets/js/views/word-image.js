/* views/word-image.js — a word as a shareable social card.
   ------------------------------------------------------------------
   "Card image" in the word card opens a native <dialog> over it: a
   Square (1080×1080) or Story (1080×1920) card in Light or Night,
   drawn on Canvas at full size, then downloaded or shared.

   Only dictionary fields appear on the image: word, learner-written
   sense, IPA, type, level, Arabic, definition, example. Never context,
   notes, tags, memory, or learner sentences — images leave the app.

   The QR encodes a one-word VS.share link so scanning opens VocabStudy
   with the word ready to add (core/share.js).
   ------------------------------------------------------------------ */
(function () {
  "use strict";
  const { html, icon } = VS;

  const FORMATS = {
    square: { w: 1080, h: 1080, pad: 72, qr: 224, cta: 214, label: "Square" },
    story:  { w: 1080, h: 1920, pad: 88, qr: 300, cta: 286, label: "Story" },
  };

  /* Two materials: warm editorial light and calm night desk. QR stays white. */
  const THEMES = {
    paper: {
      night: false,
      bg: "#F7F4EE", bg2: "#EFE8DA", card: "#FFFDFC", cardLine: "rgba(24,32,51,.08)",
      ink: "#182033", ink2: "#556277", ink3: "#7A8699",
      brand: "#2451D6", brandSoft: "#E8EEFF", onBrand: "#FFFFFF",
      accent: "#DDBB52", accentSoft: "#FFF4CC", accentInk: "#5A4300",
      rule: "rgba(24,32,51,.10)",
      cta: "#182033", ctaInk: "#F7F9FD", ctaMuted: "#C3CDDC",
      qr: "#FFFFFF", qrInk: "#182033", qrLine: "rgba(24,32,51,.08)",
      shadow: "rgba(24,32,51,.08)",
    },
    night: {
      night: true,
      bg: "#101726", bg2: "#18243A", card: "#182235", cardLine: "rgba(232,238,247,.10)",
      ink: "#F5F7FB", ink2: "#C6D0E1", ink3: "#97A5BC",
      brand: "#91A8FF", brandSoft: "#24314F", onBrand: "#101726",
      accent: "#E4C76A", accentSoft: "#2C3547", accentInk: "#F3E2A0",
      rule: "rgba(232,238,247,.14)",
      cta: "#0D1524", ctaInk: "#F5F7FB", ctaMuted: "#AEBBD2",
      qr: "#FFFFFF", qrInk: "#101726", qrLine: "rgba(255,255,255,.08)",
      shadow: "rgba(0,0,0,.22)",
    },
  };

  const FACE = {
    hero: "'Instrument Serif', 'Charis SIL', Georgia, serif",
    body: "'Atkinson Hyperlegible Next', system-ui, sans-serif",
    display: "'Bricolage Grotesque', 'Atkinson Hyperlegible Next', sans-serif",
    arabic: "'IBM Plex Sans Arabic', 'Segoe UI', Tahoma, sans-serif",
    ipa: "'Charis SIL', 'Doulos SIL', Georgia, serif",
  };

  const px = (n) => Math.round(n * 100) / 100;
  const big = (F) => F.h > 1400;
  const clip = (v, n) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, n);

  /* ── Canvas helpers ─────────────────────────────────────────────── */

  function rrect(ctx, x, y, w, h, r) {
    const rr = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function wrap(ctx, text, maxW) {
    const words = String(text || "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
    const lines = [];
    let line = "";
    for (const word of words) {
      const next = line ? line + " " + word : word;
      if (line && ctx.measureText(next).width > maxW) { lines.push(line); line = word; }
      else line = next;
    }
    if (line) lines.push(line);
    return lines.length ? lines : [""];
  }

  function clampLines(ctx, lines, maxLines, maxW) {
    if (lines.length <= maxLines) return lines;
    const kept = lines.slice(0, maxLines);
    let last = kept[kept.length - 1];
    while (last.length > 1 && ctx.measureText(last + "…").width > maxW) last = last.slice(0, -1);
    kept[kept.length - 1] = last.replace(/[\s,;:.!?—–-]+$/, "") + "…";
    return kept;
  }

  function fitHeadline(ctx, text, maxW, maxSize, minSize, maxLines) {
    for (let size = Math.round(maxSize); size >= minSize; size -= 2) {
      ctx.font = `400 ${size}px ${FACE.hero}`;
      ctx.letterSpacing = `${px(-0.022 * size)}px`;
      const lines = wrap(ctx, text, maxW);
      const widths = lines.map((l) => ctx.measureText(l).width);
      const lh = size * (lines.length > 1 ? 0.98 : 1.0);
      if (lines.length <= maxLines && Math.max(...widths, 0) <= maxW) {
        ctx.letterSpacing = "0px";
        return { size, lines, widths, lh };
      }
    }
    ctx.font = `400 ${minSize}px ${FACE.hero}`;
    ctx.letterSpacing = `${px(-0.022 * minSize)}px`;
    const lines = clampLines(ctx, wrap(ctx, text, maxW), maxLines, maxW);
    const widths = lines.map((l) => ctx.measureText(l).width);
    ctx.letterSpacing = "0px";
    return { size: minSize, lines, widths, lh: minSize * 0.98 };
  }

  function textBlock(ctx, text, maxW, opts) {
    if (!text) return null;
    const rtl = VS.ui.textDir(text) === "rtl";
    const size = rtl ? opts.size * 1.08 : opts.size;
    const weight = opts.weight || 400;
    const style = opts.italic ? "italic " : "";
    const font = rtl ? `${weight} ${size}px ${FACE.arabic}`
      : `${style}${weight} ${size}px ${opts.serif ? FACE.hero : FACE.body}`;
    ctx.font = font;
    const lh = size * opts.lh;
    const lines = clampLines(ctx, wrap(ctx, text, maxW), opts.maxLines, maxW);
    return { font, size, lh, lines, h: lines.length * lh, rtl };
  }

  function metaRow(ctx, data, S, large, maxW) {
    const size = (large ? 25 : 20) * S;
    const parts = [];
    if (data.type) parts.push({ kind: "pill", text: clip(data.type, 24).toUpperCase(), font: `700 ${size}px ${FACE.body}`, track: 1.2 * S });
    if (data.level) parts.push({ kind: "pill", text: clip(data.level, 4).toUpperCase(), font: `700 ${size}px ${FACE.body}`, track: 1.1 * S, accent: true });
    if (data.ipa) parts.push({ kind: "ipa", text: clip(data.ipa, 64), font: `400 ${(large ? 39 : 31) * S}px ${FACE.ipa}` });
    parts.forEach((p) => {
      ctx.font = p.font;
      ctx.letterSpacing = p.track ? `${px(p.track)}px` : "0px";
      p.w = ctx.measureText(p.text).width;
      ctx.letterSpacing = "0px";
      p.pillW = p.kind === "pill" ? p.w + 30 * S : p.w;
      p.pillH = p.kind === "pill" ? size * 1.9 : (large ? 39 : 31) * S * 1.2;
    });
    const gap = 12 * S;
    const rowH = Math.max(size * 2.1, ...parts.map((p) => p.pillH), 0);
    const rows = [];
    let row = []; let x = 0;
    parts.forEach((p) => {
      const w = p.pillW;
      if (row.length && x + w > maxW) { rows.push(row); row = []; x = 0; }
      row.push(p);
      x += w + gap;
    });
    if (row.length) rows.push(row);
    return { rows, h: rows.length ? rows.length * rowH + (rows.length - 1) * 10 * S : 0, rowH, gap };
  }

  function arabicBand(ctx, text, maxW, S, large) {
    const size = (large ? 66 : 50) * S;
    const padX = (large ? 34 : 28) * S;
    const padY = (large ? 28 : 20) * S;
    const label = "IN ARABIC";
    const labelSize = (large ? 16 : 14) * S;
    ctx.font = `700 ${labelSize}px ${FACE.body}`;
    ctx.letterSpacing = `${px(2.1 * S)}px`;
    const labelW = ctx.measureText(label).width;
    ctx.letterSpacing = "0px";
    const textW = maxW - padX * 2 - labelW - 34 * S;
    const fit = (start, floor, maxLines) => {
      for (let f = start; f >= floor; f -= 2 * S) {
        ctx.font = `600 ${f}px ${FACE.arabic}`;
        const out = wrap(ctx, text, textW);
        if (out.length <= maxLines) return { f, out };
      }
      ctx.font = `600 ${floor}px ${FACE.arabic}`;
      return { f: floor, out: wrap(ctx, text, textW) };
    };
    let { f: fs, out: lines } = fit(size, size * 0.72, 1);
    if (lines.length > 1) ({ f: fs, out: lines } = fit(size, size * 0.62, 2));
    if (lines.length > 2) ({ f: fs, out: lines } = fit(size * 0.62, size * 0.60, 3));
    lines = clampLines(ctx, lines, 3, textW);
    const lh = fs * 1.5;
    const h = Math.max(padY * 2 + lines.length * lh, (large ? 148 : 106) * S);
    return { size: fs, lh, lines, h, padX, label, labelSize, labelW };
  }

  function layout(ctx, data, F, scale) {
    const S = scale;
    const large = big(F);
    const maxW = F.w - F.pad * 2;
    const ctaTop = F.h - F.pad - F.cta;
    const bodyTop = F.pad + (large ? 86 : 72) * S;
    const avail = ctaTop - (large ? 34 : 28) * S - bodyTop;
    const out = { S, large, maxW, bodyTop, ctaTop, avail };

    out.head = fitHeadline(ctx, data.word, maxW - 8 * S, (large ? 214 : 138) * S, (large ? 92 : 62) * S, 3);

    out.sense = null;
    if (data.sense) {
      const size = (large ? 34 : 27) * S;
      ctx.font = `600 ${size}px ${FACE.body}`;
      const text = clip(data.sense, 60);
      const lines = clampLines(ctx, wrap(ctx, text, maxW), 1, maxW);
      out.sense = { size, text: lines[0], lh: size * 1.35 };
    }

    out.meta = metaRow(ctx, data, S, large, maxW);
    out.ar = data.arabic ? arabicBand(ctx, data.arabic, maxW, S, large) : null;
    out.def = textBlock(ctx, data.definition, maxW, { size: (large ? 48 : 39) * S, lh: 1.45, maxLines: large ? 5 : 3, weight: 500 });
    out.ex = textBlock(ctx, data.example, maxW - 30 * S, { size: (large ? 41 : 34) * S, lh: 1.45, maxLines: large ? 3 : 2, serif: true, italic: true });

    const headH = out.head.lines.length * out.head.lh + (out.sense ? out.sense.lh + 14 * S : 0);
    out.blocks = [
      { kind: "head", h: headH, gap: 0 },
      { kind: "meta", h: out.meta.h, gap: (large ? 26 : 20) * S },
      { kind: "ar", h: out.ar ? out.ar.h : 0, gap: (large ? 26 : 20) * S },
      { kind: "def", h: out.def ? out.def.h : 0, gap: (large ? 28 : 22) * S },
      { kind: "ex", h: out.ex ? out.ex.h : 0, gap: (large ? 22 : 18) * S },
    ].filter((b) => b.h > 0);
    out.total = out.blocks.reduce((n, b) => n + b.gap + b.h, 0);
    return out;
  }

  /* ── Paint ──────────────────────────────────────────────────────── */

  function drawBackground(ctx, F, C) {
    const g = ctx.createLinearGradient(0, 0, 0, F.h);
    g.addColorStop(0, C.bg);
    g.addColorStop(1, C.bg2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, F.w, F.h);

    // Subtle editorial glow, not AI blobs.
    const glow = ctx.createRadialGradient(F.w * 0.82, F.h * 0.12, 10, F.w * 0.82, F.h * 0.12, F.w * 0.55);
    glow.addColorStop(0, C.night ? "rgba(145,168,255,.10)" : "rgba(36,81,214,.07)");
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, F.w, F.h);

    // Tiny paper grain.
    ctx.save();
    ctx.globalAlpha = C.night ? 0.045 : 0.035;
    ctx.fillStyle = C.night ? "#FFFFFF" : "#182033";
    for (let y = 0; y < F.h; y += 24) {
      for (let x = (y / 24) % 2 ? 12 : 0; x < F.w; x += 24) ctx.fillRect(x, y, 1, 1);
    }
    ctx.restore();
  }

  function drawMark(ctx, x, y, size, C) {
    rrect(ctx, x, y, size, size, size * 0.24);
    ctx.fillStyle = C.brand;
    ctx.fill();
    ctx.strokeStyle = C.accent;
    ctx.lineWidth = size * 0.145;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x + size * 0.19, y + size * 0.68);
    ctx.lineTo(x + size * 0.81, y + size * 0.68);
    ctx.stroke();
    ctx.strokeStyle = C.onBrand;
    ctx.lineWidth = size * 0.095;
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(x + size * 0.29, y + size * 0.27);
    ctx.lineTo(x + size * 0.5, y + size * 0.72);
    ctx.lineTo(x + size * 0.71, y + size * 0.27);
    ctx.stroke();
  }

  function drawTop(ctx, F, C, S) {
    const large = big(F);
    const y = F.pad - (large ? 10 : 8) * S;
    const mark = (large ? 54 : 44) * S;
    drawMark(ctx, F.pad, y, mark, C);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.direction = "ltr";
    ctx.fillStyle = C.ink;
    ctx.font = `700 ${(large ? 34 : 28) * S}px ${FACE.display}`;
    ctx.letterSpacing = "-0.5px";
    ctx.fillText("VocabStudy", F.pad + mark + 14 * S, y + mark / 2 - 2 * S);
    ctx.letterSpacing = "0px";
    ctx.fillStyle = C.ink3;
    ctx.font = `600 ${(large ? 20 : 16) * S}px ${FACE.body}`;
    ctx.fillText("ENGLISH VOCABULARY CARD", F.pad + mark + 14 * S, y + mark / 2 + (large ? 24 : 20) * S);

    ctx.textAlign = "right";
    ctx.fillStyle = C.ink3;
    ctx.font = `500 ${(large ? 22 : 18) * S}px ${FACE.body}`;
    ctx.fillText("vocabstudy.nagdista.com", F.w - F.pad, y + mark / 2 + 2 * S);
    ctx.textAlign = "left";
  }

  function drawMeta(ctx, L, F, C, y) {
    const m = L.meta;
    const S = L.S;
    m.rows.forEach((row, ri) => {
      const mid = y + ri * (m.rowH + 10 * S) + m.rowH / 2;
      let x = F.pad;
      row.forEach((p, i) => {
        if (i) x += m.gap;
        if (p.kind === "pill") {
          rrect(ctx, x, mid - p.pillH / 2, p.pillW, p.pillH, p.pillH / 2);
          ctx.fillStyle = p.accent ? C.brandSoft : C.card;
          ctx.strokeStyle = p.accent ? "transparent" : C.cardLine;
          ctx.lineWidth = 1.5;
          ctx.fill();
          if (!p.accent) ctx.stroke();
          ctx.font = p.font;
          ctx.letterSpacing = `${px(p.track)}px`;
          ctx.fillStyle = p.accent ? C.brand : C.ink2;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(p.text, x + p.pillW / 2, mid + 0.5);
          ctx.letterSpacing = "0px";
          ctx.textAlign = "left";
          x += p.pillW;
        } else {
          ctx.font = p.font;
          ctx.fillStyle = C.ink2;
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillText(p.text, x, mid + 2 * S);
          x += p.w;
        }
      });
    });
    ctx.textAlign = "left";
  }

  function drawHead(ctx, L, F, C, y) {
    const S = L.S;
    const pad = F.pad;
    const head = L.head;
    ctx.font = `400 ${head.size}px ${FACE.hero}`;
    ctx.letterSpacing = `${px(-0.022 * head.size)}px`;
    ctx.fillStyle = C.ink;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.direction = "ltr";
    head.lines.forEach((line, i) => {
      const ly = y + head.size * 0.86 + i * head.lh;
      ctx.fillText(line, pad, ly);
    });
    // Refined accent underline under last line.
    const last = head.lines.length - 1;
    const uw = Math.min(head.widths[last] || 120 * S, (L.large ? 360 : 260) * S);
    const uy = y + last * head.lh + head.size * 0.96;
    ctx.strokeStyle = C.accent;
    ctx.lineWidth = (L.large ? 7 : 5.5) * S;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(pad, uy);
    ctx.lineTo(pad + uw, uy);
    ctx.stroke();
    ctx.letterSpacing = "0px";

    if (L.sense) {
      ctx.font = `600 ${L.sense.size}px ${FACE.body}`;
      ctx.fillStyle = C.ink3;
      const sy = y + head.lines.length * head.lh + L.sense.size * 1.2;
      ctx.fillText(L.sense.text, pad, sy);
    }
  }

  function drawArabic(ctx, L, F, C, y) {
    const a = L.ar; const S = L.S; const pad = F.pad; const w = L.maxW;
    rrect(ctx, pad, y, w, a.h, 22 * S);
    ctx.fillStyle = C.card;
    ctx.fill();
    ctx.strokeStyle = C.cardLine;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Accent edge.
    rrect(ctx, pad + w - 7 * S, y + 16 * S, 4 * S, a.h - 32 * S, 2 * S);
    ctx.fillStyle = C.accent;
    ctx.fill();

    ctx.font = `700 ${a.labelSize}px ${FACE.body}`;
    ctx.letterSpacing = `${px(2.1 * S)}px`;
    ctx.fillStyle = C.ink3;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(a.label, pad + a.padX, y + a.h / 2 + 1);
    ctx.letterSpacing = "0px";

    ctx.font = `600 ${a.size}px ${FACE.arabic}`;
    ctx.fillStyle = C.ink;
    ctx.direction = "rtl";
    ctx.textAlign = "right";
    ctx.textBaseline = "alphabetic";
    const start = y + (a.h - a.lines.length * a.lh) / 2;
    a.lines.forEach((line, i) => ctx.fillText(line, pad + w - a.padX, start + a.size * 0.86 + i * a.lh));
    ctx.direction = "ltr";
    ctx.textAlign = "left";
  }

  function drawDef(ctx, L, F, C, y) {
    const d = L.def;
    ctx.font = d.font;
    ctx.fillStyle = C.ink;
    ctx.direction = d.rtl ? "rtl" : "ltr";
    ctx.textAlign = d.rtl ? "right" : "left";
    ctx.textBaseline = "alphabetic";
    const x = d.rtl ? F.pad + L.maxW : F.pad;
    d.lines.forEach((line, i) => ctx.fillText(line, x, y + d.size * 0.84 + i * d.lh));
    ctx.direction = "ltr"; ctx.textAlign = "left";
  }

  function drawExample(ctx, L, F, C, y) {
    const ex = L.ex; const S = L.S;
    ctx.font = `400 ${(L.large ? 54 : 44) * S}px ${FACE.hero}`;
    ctx.fillStyle = C.accent;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText("“", F.pad, y + (L.large ? 42 : 34) * S);
    ctx.font = ex.font;
    ctx.fillStyle = C.ink2;
    ctx.direction = ex.rtl ? "rtl" : "ltr";
    ctx.textAlign = ex.rtl ? "right" : "left";
    const x = ex.rtl ? F.pad + L.maxW : F.pad + 28 * S;
    const maxW = L.maxW - 28 * S;
    // Rewrap for quote indent.
    ctx.font = ex.font;
    const lines = clampLines(ctx, wrap(ctx, ex.lines.join(" "), maxW), ex.lines.length, maxW);
    lines.forEach((line, i) => ctx.fillText(line, x, y + ex.size * 0.84 + i * ex.lh));
    ctx.direction = "ltr"; ctx.textAlign = "left";
  }

  function drawCta(ctx, F, C, L) {
    const S = L.S; const large = L.large;
    const x = F.pad; const y = L.ctaTop; const w = L.maxW; const h = F.cta;
    rrect(ctx, x, y, w, h, 28 * S);
    ctx.fillStyle = C.cta;
    ctx.fill();
    // subtle top line
    ctx.strokeStyle = C.night ? "rgba(255,255,255,.08)" : "rgba(255,255,255,.06)";
    ctx.lineWidth = 1;
    ctx.stroke();

    const qr = F.qr;
    const qrX = x + w - (large ? 28 : 22) * S - qr;
    const qrY = y + (h - qr) / 2;
    drawQr(ctx, L.link, qrX, qrY, qr, C);

    const textW = qrX - x - (large ? 56 : 42) * S;
    const kickerSize = (large ? 18 : 15) * S;
    const titleSize = (large ? 46 : 34) * S;
    const bodySize = (large ? 28 : 22) * S;
    const arSize = (large ? 28 : 22) * S;

    let ty = y + (large ? 42 : 34) * S;
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic"; ctx.direction = "ltr";
    ctx.font = `700 ${kickerSize}px ${FACE.body}`;
    ctx.letterSpacing = `${px(2.2 * S)}px`;
    ctx.fillStyle = C.accent;
    ctx.fillText("LEARN IT IN VOCABSTUDY", x + (large ? 34 : 28) * S, ty + kickerSize);
    ctx.letterSpacing = "0px";
    ty += kickerSize + (large ? 24 : 18) * S;

    ctx.font = `700 ${titleSize}px ${FACE.display}`;
    ctx.fillStyle = C.ctaInk;
    const title = "Scan to add this word";
    ctx.fillText(title, x + (large ? 34 : 28) * S, ty + titleSize * 0.85);
    ty += titleSize + (large ? 16 : 12) * S;

    ctx.font = `400 ${bodySize}px ${FACE.body}`;
    ctx.fillStyle = C.ctaMuted;
    const body = clampLines(ctx, wrap(ctx, "Open the word in VocabStudy with its meaning and details ready to learn.", textW), 2, textW);
    body.forEach((line, i) => ctx.fillText(line, x + (large ? 34 : 28) * S, ty + bodySize * 0.85 + i * bodySize * 1.45));
    ty += body.length * bodySize * 1.45 + (large ? 14 : 10) * S;

    ctx.font = `500 ${arSize}px ${FACE.arabic}`;
    ctx.fillStyle = C.ctaMuted;
    ctx.direction = "rtl";
    ctx.textAlign = "right";
    ctx.fillText("امسح الكود وأضف الكلمة إلى VocabStudy", qrX - (large ? 22 : 16) * S, y + h - (large ? 30 : 24) * S);
    ctx.direction = "ltr"; ctx.textAlign = "left";
  }

  function drawQr(ctx, link, x, y, size, C) {
    rrect(ctx, x, y, size, size, 22 * (size / 224));
    ctx.fillStyle = C.qr;
    ctx.fill();
    ctx.strokeStyle = C.qrLine;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const qr = window.qrcode(0, "M");
    qr.addData(link, "Byte");
    qr.make();
    const n = qr.getModuleCount();
    const cell = Math.max(1, Math.floor(size / (n + 8)));
    const drawn = cell * n;
    const ox = Math.round(x + (size - drawn) / 2);
    const oy = Math.round(y + (size - drawn) / 2);
    ctx.fillStyle = C.qrInk;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) ctx.fillRect(ox + c * cell, oy + r * cell, cell, cell);
  }

  function drawBody(ctx, L, F, C) {
    let y = L.bodyTop;
    const nGaps = Math.max(1, L.blocks.length - 1);
    const extra = Math.max(0, L.avail - L.total);
    const add = Math.min(extra / nGaps, (L.large ? 44 : 28) * L.S);
    y += Math.max(0, (extra - add * nGaps) / 2);
    L.blocks.forEach((b) => {
      y += b.gap + (b.gap ? add : 0);
      if (b.kind === "head") drawHead(ctx, L, F, C, y);
      else if (b.kind === "meta") drawMeta(ctx, L, F, C, y);
      else if (b.kind === "ar") drawArabic(ctx, L, F, C, y);
      else if (b.kind === "def") drawDef(ctx, L, F, C, y);
      else if (b.kind === "ex") drawExample(ctx, L, F, C, y);
      y += b.h;
    });
  }

  function paint(canvas, data, link, format, theme) {
    const F = FORMATS[format];
    const C = THEMES[theme];
    canvas.width = F.w; canvas.height = F.h;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, F.w, F.h);
    drawBackground(ctx, F, C);

    let L = layout(ctx, data, F, 1);
    L.link = link;
    for (let s = 0.96; L.total > L.avail && s >= 0.64; s -= 0.04) { L = layout(ctx, data, F, s); L.link = link; }
    drawTop(ctx, F, C, L.S);
    drawBody(ctx, L, F, C);
    drawCta(ctx, F, C, L);
  }

  /* ── Data / share link ──────────────────────────────────────────── */

  VS.wordImageData = function (w) {
    const ipa = clip(VS.ipaText(w), 80);
    return {
      word: VS.cap(clip(w.word, 80)),
      sense: clip(w.sense, 60), // only learner-written sense
      arabic: clip(w.arabic, 300),
      definition: clip(w.definition, 500),
      example: clip(w.example, 300),
      type: clip(w.type, 30),
      level: clip(w.level, 4),
      ipa: ipa && !/^[/[]/.test(ipa) ? `/${ipa}/` : ipa,
    };
  };

  function shareUrl(payload) {
    if (!/^https?:$/.test(location.protocol)) return "https://vocabstudy.nagdista.com/#/shared?d=" + payload;
    const path = VS.cleanPath ? VS.cleanPath() : location.pathname;
    return location.origin + path + "#/shared?d=" + payload;
  }

  async function makeLink(data) {
    const word = {
      word: data.word, sense: data.sense, arabic: data.arabic,
      definition: data.definition.slice(0, 160), example: data.example.slice(0, 120),
      type: data.type, level: data.level, ipa: data.ipa,
    };
    let link = "";
    for (const keys of ["adepli", "adpli", "apli"]) {
      link = shareUrl(await VS.share.encode({ title: "", from: "VocabStudy", note: "", keys, words: [word] }));
      if (link.length <= VS.share.LIMITS.qr) return link;
    }
    return link;
  }

  /* ── Dialog ─────────────────────────────────────────────────────── */

  let dlg = null; let state = null; let fonts = null; let statusTimer = 0;

  function ensure() {
    if (dlg) return dlg;
    dlg = document.createElement("dialog");
    dlg.className = "word-image";
    dlg.setAttribute("aria-labelledby", "wordImageTitle");
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg) { dlg.close(); return; }
      const f = e.target.closest("[data-image-format]");
      if (f && state) { state.format = f.dataset.imageFormat; render(); return; }
      const t = e.target.closest("[data-image-theme]");
      if (t && state) { state.theme = t.dataset.imageTheme; render(); }
    });
    dlg.addEventListener("close", () => {
      if (dlg.open) return;
      clearTimeout(statusTimer);
      state = null;
      document.documentElement.classList.remove("word-image-open");
    });
    document.body.appendChild(dlg);
    return dlg;
  }

  function shell(w) {
    return html`
      <div class="word-image-shell">
        <header class="word-image-head">
          <div class="word-image-head-copy">
            <h2 id="wordImageTitle">Share card</h2>
            <p class="hint">A polished image for “${VS.cap(w.word)}”. Dictionary details only — never your sentences or notes.</p>
          </div>
          <button class="icon-btn" type="button" data-action="word-image-close" aria-label="Close share card" title="Close">${icon("x")}</button>
        </header>
        <div class="word-image-stage">
          <canvas class="word-image-canvas" role="img" aria-label="Card image being drawn"></canvas>
        </div>
        <div class="word-image-controls">
          <div class="word-image-group">
            <span class="word-image-label" id="wordImageShape">Format</span>
            <div class="seg" role="group" aria-labelledby="wordImageShape">
              <button type="button" data-image-format="square" aria-pressed="true">Square <small>1:1</small></button>
              <button type="button" data-image-format="story" aria-pressed="false">Story <small>9:16</small></button>
            </div>
          </div>
          <div class="word-image-group">
            <span class="word-image-label" id="wordImageTheme">Style</span>
            <div class="seg" role="group" aria-labelledby="wordImageTheme">
              <button type="button" data-image-theme="paper" aria-pressed="true">Light</button>
              <button type="button" data-image-theme="night" aria-pressed="false">Night</button>
            </div>
          </div>
          <p class="word-image-status" role="status" aria-live="polite"></p>
          <div class="word-image-actions">
            <button class="btn btn-primary" type="button" data-action="word-image-download">${icon("download", "icon-sm")} Download PNG</button>
            <button class="btn btn-tonal" type="button" data-action="word-image-share">${icon("share", "icon-sm")} Share image</button>
          </div>
          <p class="word-image-note">${icon("qr", "icon-sm")} QR opens this word in VocabStudy, ready to add.</p>
        </div>
      </div>`;
  }

  function fontsReady() {
    if (fonts) return fonts;
    const list = [
      "400 100px 'Instrument Serif'",
      "italic 400 100px 'Instrument Serif'",
      "700 100px 'Bricolage Grotesque'",
      "700 100px 'Atkinson Hyperlegible Next'",
      "600 100px 'Atkinson Hyperlegible Next'",
      "500 100px 'Atkinson Hyperlegible Next'",
      "400 100px 'Atkinson Hyperlegible Next'",
      "400 100px 'Charis SIL'",
      "italic 400 100px 'Charis SIL'",
      "700 100px 'IBM Plex Sans Arabic'",
      "600 100px 'IBM Plex Sans Arabic'",
      "500 100px 'IBM Plex Sans Arabic'",
    ];
    fonts = Promise.all([document.fonts.ready].concat(list.map((f) => document.fonts.load(f).catch(() => null))));
    return fonts;
  }

  function setStatus(text) {
    const el = dlg && dlg.querySelector(".word-image-status");
    if (!el) return;
    el.textContent = text;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { if (el) el.textContent = ""; }, 4200);
  }

  function render() {
    const s = state;
    if (!s || !s.link) return;
    const canvas = dlg.querySelector(".word-image-canvas");
    if (!canvas) return;
    paint(canvas, s.data, s.link, s.format, s.theme);
    canvas.setAttribute("aria-label", `VocabStudy card for “${s.data.word}”, ${FORMATS[s.format].label.toLowerCase()}, ${s.theme} theme`);
    dlg.querySelectorAll("[data-image-format]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.imageFormat === s.format)));
    dlg.querySelectorAll("[data-image-theme]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.imageTheme === s.theme)));
    s.blob = null;
    const token = (s.render = (s.render || 0) + 1);
    canvas.toBlob((b) => { if (state === s && s.render === token) s.blob = b; }, "image/png");
  }

  function open(id) {
    const w = VS.byId[id];
    if (!w) return;
    const d = ensure();
    clearTimeout(statusTimer);
    state = { id, w, data: VS.wordImageData(w), format: "square", theme: "paper", link: "", blob: null };
    d.innerHTML = String(shell(w));
    document.documentElement.classList.add("word-image-open");
    if (!d.open) d.showModal();
    d.focus({ preventScroll: true });
    const s = state;
    Promise.all([fontsReady(), VS.loadScript("assets/vendor/qrcode.js", "qrcode")])
      .then(() => makeLink(s.data))
      .then((link) => { if (state !== s) return; s.link = link; render(); })
      .catch(() => {
        if (state !== s) return;
        const stage = d.querySelector(".word-image-stage");
        if (stage) stage.innerHTML = String(html`<p class="word-image-error">The card couldn't be drawn. Reload the app and try again.</p>`);
      });
  }

  function toBlob() {
    const canvas = dlg && dlg.querySelector(".word-image-canvas");
    if (!canvas) return Promise.resolve(null);
    return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  }

  function filename(s) {
    const word = String((s && s.w && s.w.word) || "word").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "word";
    return `vocabstudy-${word}-${s.format}.png`;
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
    const s = state;
    if (!s) return;
    const b = s.blob || await toBlob();
    if (!b) { setStatus("The image isn't ready yet. Try again in a moment."); return; }
    save(b, filename(s));
    setStatus("Saved to your downloads.");
  }

  async function share() {
    const s = state;
    if (!s) return;
    const b = s.blob || await toBlob();
    if (!b) { setStatus("The image isn't ready yet. Try again in a moment."); return; }
    const name = filename(s);
    const file = new File([b], name, { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: "VocabStudy" }); return; }
      catch (e) { if (e && e.name === "AbortError") return; }
    }
    save(b, name);
    setStatus("Saved — share it from your photos.");
  }

  VS.openWordImage = open;
  VS.wordImageClose = () => { if (dlg) dlg.close(); };

  VS.actions = VS.actions || {};
  VS.actions["word-image"] = (el) => open(el.dataset.id);
  VS.actions["word-image-close"] = () => { if (dlg) dlg.close(); };
  VS.actions["word-image-download"] = () => { download(); };
  VS.actions["word-image-share"] = () => { share(); };
})();
