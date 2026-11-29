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
    square: { w: 1080, h: 1080, pad: 64, qr: 220, cta: 210, label: "Square" },
    story:  { w: 1080, h: 1920, pad: 80, qr: 290, cta: 280, label: "Story" },
  };

  /* Bold, friendly, global-app feel — still VocabStudy identity. */
  const THEMES = {
    paper: {
      night: false,
      bg: "#2451D6", bg2: "#1A3FC2", panel: "#F8FAFF", panelLine: "rgba(255,255,255,.18)",
      card: "#FFFFFF", cardLine: "rgba(24,32,51,.07)",
      ink: "#172033", ink2: "#51607A", ink3: "#708099",
      brand: "#2451D6", brandSoft: "#EAF0FF", onBrand: "#FFFFFF",
      accent: "#FFD84D", accentSoft: "#FFF5CC", accentInk: "#5C4300",
      rule: "rgba(24,32,51,.08)",
      cta: "#172033", ctaInk: "#FFFFFF", ctaMuted: "#C9D5E8",
      qr: "#FFFFFF", qrInk: "#172033", qrLine: "rgba(24,32,51,.06)",
      shadow: "rgba(10,24,64,.18)",
    },
    night: {
      night: true,
      bg: "#0E1525", bg2: "#16213A", panel: "#18243D", panelLine: "rgba(255,255,255,.08)",
      card: "#1E2B46", cardLine: "rgba(255,255,255,.08)",
      ink: "#F7FAFF", ink2: "#C9D5E8", ink3: "#95A7C2",
      brand: "#8FAAFF", brandSoft: "#26365A", onBrand: "#0E1525",
      accent: "#FFD84D", accentSoft: "#34405A", accentInk: "#FFE889",
      rule: "rgba(255,255,255,.10)",
      cta: "#0B1220", ctaInk: "#F7FAFF", ctaMuted: "#AFC0D8",
      qr: "#FFFFFF", qrInk: "#0E1525", qrLine: "rgba(255,255,255,.08)",
      shadow: "rgba(0,0,0,.28)",
    },
  };

  const FACE = {
    hero: "'Fredoka', 'Baloo Bhaijaan 2', sans-serif",
    body: "'Atkinson Hyperlegible Next', system-ui, sans-serif",
    display: "'Bricolage Grotesque', 'Atkinson Hyperlegible Next', sans-serif",
    arabic: "'Baloo Bhaijaan 2', 'IBM Plex Sans Arabic', 'Segoe UI', Tahoma, sans-serif",
    arabicUi: "'IBM Plex Sans Arabic', 'Segoe UI', Tahoma, sans-serif",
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

  // Small canvas icons (24x24 grid), drawn as strokes/fills.
  function drawIcon(ctx, name, x, y, size, color, lw) {
    const s = size / 24;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = lw || 2.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    if (name === "book") {
      ctx.moveTo(4, 19.5); ctx.arcTo(4, 17, 6.5, 17, 2.5); ctx.lineTo(20, 17); ctx.lineTo(20, 3); ctx.lineTo(6.5, 3); ctx.arcTo(4, 3, 4, 5.5, 2.5); ctx.closePath(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(4, 19.5); ctx.lineTo(4, 21); ctx.lineTo(20, 21); ctx.stroke();
    } else if (name === "star") {
      ctx.moveTo(12,3); ctx.lineTo(14.8,8.7); ctx.lineTo(21,9.6); ctx.lineTo(16.5,14); ctx.lineTo(17.6,20.2); ctx.lineTo(12,17.3); ctx.lineTo(6.4,20.2); ctx.lineTo(7.5,14); ctx.lineTo(3,9.6); ctx.lineTo(9.2,8.7); ctx.closePath(); ctx.stroke();
    } else if (name === "volume") {
      ctx.moveTo(11,5); ctx.lineTo(6,9); ctx.lineTo(2,9); ctx.lineTo(2,15); ctx.lineTo(6,15); ctx.lineTo(11,19); ctx.closePath(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(15.5,8.5); ctx.arc(12,12,5, -0.7, 0.7, false); ctx.stroke();
    } else if (name === "scan") {
      ctx.strokeRect(3,3,7,7); ctx.strokeRect(14,3,7,7); ctx.strokeRect(3,14,7,7);
      ctx.beginPath(); ctx.moveTo(14,14); ctx.lineTo(17,14); ctx.lineTo(17,17); ctx.lineTo(14,17); ctx.closePath(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(20,14); ctx.lineTo(20,14.01); ctx.moveTo(14,20); ctx.lineTo(14.01,20); ctx.moveTo(17,17); ctx.lineTo(20,17); ctx.lineTo(20,20); ctx.lineTo(17,20); ctx.closePath(); ctx.stroke();
    } else if (name === "spark") {
      ctx.moveTo(12,2); ctx.lineTo(13.5,8.5); ctx.lineTo(20,10); ctx.lineTo(13.5,11.5); ctx.lineTo(12,18); ctx.lineTo(10.5,11.5); ctx.lineTo(4,10); ctx.lineTo(10.5,8.5); ctx.closePath();
      ctx.globalAlpha *= 0.95; ctx.fill();
    }
    ctx.restore();
  }

  function fitHeadline(ctx, text, maxW, maxSize, minSize, maxLines) {
    for (let size = Math.round(maxSize); size >= minSize; size -= 2) {
      ctx.font = `600 ${size}px ${FACE.hero}`;
      ctx.letterSpacing = `${px(-0.015 * size)}px`;
      const lines = wrap(ctx, text, maxW);
      const widths = lines.map((l) => ctx.measureText(l).width);
      const lh = size * (lines.length > 1 ? 1.02 : 1.05);
      if (lines.length <= maxLines && Math.max(...widths, 0) <= maxW) {
        ctx.letterSpacing = "0px";
        return { size, lines, widths, lh };
      }
    }
    ctx.font = `600 ${minSize}px ${FACE.hero}`;
    ctx.letterSpacing = `${px(-0.015 * minSize)}px`;
    const lines = clampLines(ctx, wrap(ctx, text, maxW), maxLines, maxW);
    const widths = lines.map((l) => ctx.measureText(l).width);
    ctx.letterSpacing = "0px";
    return { size: minSize, lines, widths, lh: minSize * 1.02 };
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
    const size = (large ? 24 : 19) * S;
    const parts = [];
    if (data.type) parts.push({ kind: "pill", icon: "book", text: clip(data.type, 24).toUpperCase(), font: `700 ${size}px ${FACE.body}`, track: 1.0 * S });
    if (data.level) parts.push({ kind: "pill", icon: "star", text: clip(data.level, 4).toUpperCase(), font: `700 ${size}px ${FACE.body}`, track: 1.0 * S, accent: true });
    if (data.ipa) parts.push({ kind: "ipa", icon: "volume", text: clip(data.ipa, 64), font: `400 ${(large ? 36 : 29) * S}px ${FACE.ipa}` });
    parts.forEach((p) => {
      ctx.font = p.font;
      ctx.letterSpacing = p.track ? `${px(p.track)}px` : "0px";
      p.w = ctx.measureText(p.text).width;
      ctx.letterSpacing = "0px";
      p.iconSize = p.kind === "pill" ? (large ? 22 : 18) * S : (large ? 24 : 20) * S;
      p.iconGap = p.icon ? 8 * S : 0;
      p.pillW = p.kind === "pill" ? p.w + p.iconSize + p.iconGap + 34 * S : p.w + p.iconSize + p.iconGap + 8 * S;
      p.pillH = p.kind === "pill" ? (large ? 52 : 44) * S : (large ? 44 : 36) * S;
    });
    const gap = 12 * S;
    const rowH = Math.max((large ? 54 : 46) * S, ...parts.map((p) => p.pillH), 0);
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
    const size = (large ? 44 : 34) * S;
    const padX = (large ? 30 : 24) * S;
    const padY = (large ? 22 : 16) * S;
    const label = "بالعربي";
    const labelSize = (large ? 20 : 16) * S;
    ctx.font = `700 ${labelSize}px ${FACE.arabicUi}`;
    const labelW = ctx.measureText(label).width;
    const textW = maxW - padX * 2 - labelW - 36 * S;
    const fit = (start, floor, maxLines) => {
      for (let f = start; f >= floor; f -= 2 * S) {
        ctx.font = `700 ${f}px ${FACE.arabic}`;
        const out = wrap(ctx, text, textW);
        if (out.length <= maxLines) return { f, out };
      }
      ctx.font = `700 ${floor}px ${FACE.arabic}`;
      return { f: floor, out: wrap(ctx, text, textW) };
    };
    let { f: fs, out: lines } = fit(size, size * 0.78, 1);
    if (lines.length > 1) ({ f: fs, out: lines } = fit(size, size * 0.72, 2));
    lines = clampLines(ctx, lines, 2, textW);
    const lh = fs * 1.5;
    const h = Math.max(padY * 2 + lines.length * lh, (large ? 96 : 72) * S);
    return { size: fs, lh, lines, h, padX, label, labelSize, labelW };
  }

  function layout(ctx, data, F, scale) {
    const S = scale;
    const large = big(F);
    const outer = F.pad;
    const panel = {
      x: outer, y: outer + (large ? 112 : 88) * S,
      w: F.w - outer * 2, h: F.h - outer * 2 - (large ? 112 : 88) * S,
      r: (large ? 42 : 34) * S,
    };
    const pad = (large ? 56 : 44) * S;
    const maxW = panel.w - pad * 2;
    const ctaTop = panel.y + panel.h - pad - F.cta;
    const bodyTop = panel.y + pad;
    const avail = ctaTop - (large ? 28 : 22) * S - bodyTop;
    const out = { S, large, maxW, bodyTop, ctaTop, avail, panel, pad };

    out.head = fitHeadline(ctx, data.word, maxW - 8 * S, (large ? 210 : 132) * S, (large ? 90 : 60) * S, 3);

    out.sense = null;
    if (data.sense) {
      const size = (large ? 32 : 26) * S;
      ctx.font = `600 ${size}px ${FACE.body}`;
      const text = clip(data.sense, 60);
      const lines = clampLines(ctx, wrap(ctx, text, maxW), 1, maxW);
      out.sense = { size, text: lines[0], lh: size * 1.35 };
    }

    out.meta = metaRow(ctx, data, S, large, maxW);
    out.ar = data.arabic ? arabicBand(ctx, data.arabic, maxW, S, large) : null;
    out.def = textBlock(ctx, data.definition, maxW, { size: (large ? 46 : 38) * S, lh: 1.45, maxLines: large ? 5 : 3, weight: 500 });
    out.ex = textBlock(ctx, data.example, maxW - 44 * S, { size: (large ? 38 : 32) * S, lh: 1.45, maxLines: large ? 3 : 2, serif: true, italic: true });
    if (out.ex) out.ex.h += 28 * S;

    const headH = out.head.lines.length * out.head.lh + (out.sense ? out.sense.lh + 14 * S : 0);
    out.blocks = [
      { kind: "head", h: headH, gap: 0 },
      { kind: "meta", h: out.meta.h, gap: (large ? 24 : 18) * S },
      { kind: "ar", h: out.ar ? out.ar.h : 0, gap: (large ? 24 : 18) * S },
      { kind: "def", h: out.def ? out.def.h : 0, gap: (large ? 24 : 18) * S },
      { kind: "ex", h: out.ex ? out.ex.h : 0, gap: (large ? 20 : 16) * S },
    ].filter((b) => b.h > 0);
    out.total = out.blocks.reduce((n, b) => n + b.gap + b.h, 0);
    return out;
  }

  /* ── Paint ──────────────────────────────────────────────────────── */

  function drawBackground(ctx, F, C, L) {
    const S = L.S;
    const g = ctx.createLinearGradient(0, 0, F.w * 0.3, F.h);
    g.addColorStop(0, C.bg);
    g.addColorStop(1, C.bg2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, F.w, F.h);

    // Soft glows
    const glow = ctx.createRadialGradient(F.w * 0.82, F.h * 0.1, 0, F.w * 0.82, F.h * 0.1, F.w * 0.65);
    glow.addColorStop(0, C.night ? "rgba(143,170,255,.16)" : "rgba(255,255,255,.22)");
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, F.w, F.h);

    // Decorative shapes - global app feel, subtle and clean.
    ctx.save();
    ctx.globalAlpha = C.night ? 0.10 : 0.12;
    ctx.fillStyle = "#FFFFFF";
    // top-right circle
    ctx.beginPath(); ctx.arc(F.w - 60 * S, 90 * S, 110 * S, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = C.night ? 0.07 : 0.10;
    ctx.beginPath(); ctx.arc(F.w - 160 * S, F.h - 120 * S, 140 * S, 0, Math.PI * 2); ctx.fill();
    // small accent dots
    ctx.globalAlpha = C.night ? 0.18 : 0.22;
    ctx.fillStyle = C.accent;
    [[F.w - 120 * S, 170 * S, 10 * S], [80 * S, F.h - 80 * S, 8 * S], [F.w - 70 * S, F.h * 0.45, 6 * S]].forEach(([x, y, r]) => {
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    });
    // rounded square accent
    ctx.globalAlpha = C.night ? 0.08 : 0.09;
    ctx.fillStyle = "#FFFFFF";
    ctx.save(); ctx.translate(52 * S, F.h * 0.52); ctx.rotate(-0.18);
    rrect(ctx, -36 * S, -36 * S, 72 * S, 72 * S, 18 * S); ctx.fill(); ctx.restore();
    ctx.restore();

    // Main content panel.
    const P = L.panel;
    ctx.save();
    ctx.shadowColor = C.shadow;
    ctx.shadowBlur = 56 * S;
    ctx.shadowOffsetY = 20 * S;
    rrect(ctx, P.x, P.y, P.w, P.h, P.r);
    ctx.fillStyle = C.panel;
    ctx.fill();
    ctx.restore();
    rrect(ctx, P.x, P.y, P.w, P.h, P.r);
    ctx.strokeStyle = C.panelLine;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Top accent bar on panel
    ctx.save();
    rrect(ctx, P.x, P.y, P.w, P.h, P.r);
    ctx.clip();
    const barG = ctx.createLinearGradient(P.x, 0, P.x + P.w, 0);
    barG.addColorStop(0, C.accent);
    barG.addColorStop(0.5, "#FFD84D");
    barG.addColorStop(1, C.night ? "#8FAAFF" : C.brand);
    ctx.fillStyle = barG;
    ctx.fillRect(P.x, P.y, P.w, 6 * S);
    ctx.restore();
  }

  function drawMark(ctx, x, y, size, C, onDark) {
    rrect(ctx, x, y, size, size, size * 0.26);
    ctx.fillStyle = onDark ? "rgba(255,255,255,.18)" : C.brand;
    ctx.fill();
    if (onDark) { ctx.strokeStyle = "rgba(255,255,255,.18)"; ctx.lineWidth = 1; ctx.stroke(); }
    ctx.strokeStyle = C.accent;
    ctx.lineWidth = size * 0.14;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x + size * 0.2, y + size * 0.69);
    ctx.lineTo(x + size * 0.8, y + size * 0.69);
    ctx.stroke();
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = size * 0.095;
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(x + size * 0.29, y + size * 0.28);
    ctx.lineTo(x + size * 0.5, y + size * 0.72);
    ctx.lineTo(x + size * 0.71, y + size * 0.28);
    ctx.stroke();
  }

  function drawTop(ctx, F, C, L) {
    const S = L.S; const large = L.large;
    const y = F.pad + (large ? 4 : 2) * S;
    const mark = (large ? 56 : 46) * S;
    drawMark(ctx, F.pad, y, mark, C, true);
    ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.direction = "ltr";
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `700 ${(large ? 34 : 29) * S}px ${FACE.display}`;
    ctx.letterSpacing = "-0.5px";
    ctx.fillText("VocabStudy", F.pad + mark + 14 * S, y + mark / 2 - 3 * S);
    ctx.letterSpacing = "0px";
    ctx.fillStyle = "rgba(255,255,255,.78)";
    ctx.font = `600 ${(large ? 17 : 14) * S}px ${FACE.body}`;
    ctx.letterSpacing = `${px(1.8 * S)}px`;
    ctx.fillText("LEARN ENGLISH • VOCABULARY CARD", F.pad + mark + 14 * S, y + mark / 2 + (large ? 23 : 19) * S);
    ctx.letterSpacing = "0px";

    // Domain pill
    const dom = "vocabstudy.nagdista.com";
    ctx.font = `600 ${(large ? 20 : 16) * S}px ${FACE.body}`;
    const dw = ctx.measureText(dom).width;
    const px2 = (large ? 18 : 14) * S, py2 = (large ? 12 : 10) * S;
    const bx = F.w - F.pad - dw - px2 * 2, by = y + mark / 2 - py2 - (large ? 10 : 8) * S;
    rrect(ctx, bx, by, dw + px2 * 2, py2 * 2 + (large ? 2 : 1) * S, 999);
    ctx.fillStyle = "rgba(255,255,255,.12)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.14)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(255,255,255,.92)";
    ctx.fillText(dom, bx + px2, y + mark / 2 + 1 * S);
  }

  function drawMeta(ctx, L, F, C, y) {
    const m = L.meta;
    const S = L.S;
    const left = L.panel.x + L.pad;
    m.rows.forEach((row, ri) => {
      const mid = y + ri * (m.rowH + 10 * S) + m.rowH / 2;
      let x = left;
      row.forEach((p, i) => {
        if (i) x += m.gap;
        if (p.kind === "pill") {
          rrect(ctx, x, mid - p.pillH / 2, p.pillW, p.pillH, p.pillH / 2);
          ctx.fillStyle = p.accent ? C.brandSoft : (C.night ? "rgba(255,255,255,.06)" : "#F3F6FC");
          ctx.strokeStyle = p.accent ? "transparent" : C.cardLine;
          ctx.lineWidth = 1.5;
          ctx.fill();
          if (!p.accent) ctx.stroke();
          const iconColor = p.accent ? C.brand : C.ink2;
          if (p.icon) drawIcon(ctx, p.icon, x + 14 * S, mid - p.iconSize / 2, p.iconSize, iconColor, 2.1);
          ctx.font = p.font;
          ctx.letterSpacing = `${px(p.track)}px`;
          ctx.fillStyle = iconColor;
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillText(p.text, x + 14 * S + p.iconSize + p.iconGap, mid + 0.5);
          ctx.letterSpacing = "0px";
          x += p.pillW;
        } else {
          if (p.icon) drawIcon(ctx, p.icon, x, mid - p.iconSize / 2, p.iconSize, C.ink3, 2.0);
          ctx.font = p.font;
          ctx.fillStyle = C.ink2;
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillText(p.text, x + p.iconSize + p.iconGap, mid + 1 * S);
          x += p.pillW;
        }
      });
    });
    ctx.textAlign = "left";
  }

  function drawHead(ctx, L, F, C, y) {
    const S = L.S;
    const left = L.panel.x + L.pad;
    const head = L.head;
    ctx.font = `600 ${head.size}px ${FACE.hero}`;
    ctx.letterSpacing = `${px(-0.015 * head.size)}px`;
    ctx.fillStyle = C.ink;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.direction = "ltr";
    head.lines.forEach((line, i) => {
      const ly = y + head.size * 0.88 + i * head.lh;
      ctx.fillText(line, left, ly);
    });
    // Accent underline
    const last = head.lines.length - 1;
    const uw = Math.min(head.widths[last] || 120 * S, (L.large ? 340 : 240) * S);
    const uy = y + last * head.lh + head.size * 1.0;
    ctx.strokeStyle = C.accent;
    ctx.lineWidth = (L.large ? 8 : 6) * S;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(left, uy);
    ctx.lineTo(left + uw, uy);
    ctx.stroke();
    ctx.letterSpacing = "0px";

    if (L.sense) {
      ctx.font = `600 ${L.sense.size}px ${FACE.body}`;
      ctx.fillStyle = C.ink3;
      const sy = y + head.lines.length * head.lh + L.sense.size * 1.2;
      ctx.fillText(L.sense.text, left, sy);
    }
  }

  function drawArabic(ctx, L, F, C, y) {
    const a = L.ar; const S = L.S; const left = L.panel.x + L.pad; const w = L.maxW;
    rrect(ctx, left, y, w, a.h, 20 * S);
    ctx.fillStyle = C.accentSoft;
    ctx.fill();
    ctx.strokeStyle = C.night ? "rgba(255,216,77,.12)" : "rgba(92,67,0,.06)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Small label chip
    const chipH = a.labelSize * 1.8;
    const chipW = a.labelW + 20 * S;
    const chipX = left + a.padX;
    const chipY = y + (a.h - chipH) / 2;
    rrect(ctx, chipX, chipY, chipW, chipH, chipH / 2);
    ctx.fillStyle = C.night ? "rgba(255,216,77,.16)" : "rgba(255,216,77,.45)";
    ctx.fill();
    ctx.font = `700 ${a.labelSize}px ${FACE.arabicUi}`;
    ctx.fillStyle = C.accentInk;
    ctx.direction = "rtl"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(a.label, chipX + chipW / 2, y + a.h / 2 + 1);
    ctx.direction = "ltr"; ctx.textAlign = "left";

    // Arabic meaning - smaller, cute, clear
    ctx.font = `700 ${a.size}px ${FACE.arabic}`;
    ctx.fillStyle = C.ink;
    ctx.direction = "rtl";
    ctx.textAlign = "right";
    ctx.textBaseline = "alphabetic";
    const start = y + (a.h - a.lines.length * a.lh) / 2;
    a.lines.forEach((line, i) => ctx.fillText(line, left + w - a.padX, start + a.size * 0.84 + i * a.lh));
    ctx.direction = "ltr";
    ctx.textAlign = "left";
  }

  function drawDef(ctx, L, F, C, y) {
    const d = L.def;
    const left = L.panel.x + L.pad;
    ctx.font = d.font;
    ctx.fillStyle = C.ink;
    ctx.direction = d.rtl ? "rtl" : "ltr";
    ctx.textAlign = d.rtl ? "right" : "left";
    ctx.textBaseline = "alphabetic";
    const x = d.rtl ? left + L.maxW : left;
    d.lines.forEach((line, i) => ctx.fillText(line, x, y + d.size * 0.84 + i * d.lh));
    ctx.direction = "ltr"; ctx.textAlign = "left";
  }

  function drawExample(ctx, L, F, C, y) {
    const ex = L.ex; const S = L.S;
    const left = L.panel.x + L.pad;
    // Subtle example container
    ctx.font = ex.font;
    const maxW = L.maxW - 44 * S;
    const lines = clampLines(ctx, wrap(ctx, ex.lines.join(" "), maxW), ex.lines.length, maxW);
    const boxH = lines.length * ex.lh + 28 * S;
    rrect(ctx, left, y, L.maxW, boxH, 18 * S);
    ctx.fillStyle = C.night ? "rgba(255,255,255,.04)" : "rgba(36,81,214,.04)";
    ctx.fill();

    ctx.font = `700 ${(L.large ? 44 : 36) * S}px ${FACE.hero}`;
    ctx.fillStyle = C.accent;
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.fillText("“", left + 16 * S, y + (L.large ? 40 : 32) * S);

    ctx.font = ex.font;
    ctx.fillStyle = C.ink2;
    ctx.direction = ex.rtl ? "rtl" : "ltr";
    ctx.textAlign = ex.rtl ? "right" : "left";
    const x = ex.rtl ? left + L.maxW - 16 * S : left + 42 * S;
    lines.forEach((line, i) => ctx.fillText(line, x, y + 18 * S + ex.size * 0.84 + i * ex.lh));
    ctx.direction = "ltr"; ctx.textAlign = "left";
    // store actual height for layout? layout already used ex.h; small diff ok as we have slack.
  }

  function drawCta(ctx, F, C, L) {
    const S = L.S; const large = L.large;
    const x = L.panel.x + L.pad; const y = L.ctaTop; const w = L.maxW; const h = F.cta;
    rrect(ctx, x, y, w, h, 30 * S);
    ctx.fillStyle = C.cta;
    ctx.fill();

    const qr = F.qr;
    const qrX = x + w - (large ? 24 : 20) * S - qr;
    const qrY = y + (h - qr) / 2;
    drawQr(ctx, L.link, qrX, qrY, qr, C);

    const textW = qrX - x - (large ? 52 : 40) * S;
    const kickerSize = (large ? 17 : 14) * S;
    const titleSize = (large ? 44 : 34) * S;
    const bodySize = (large ? 26 : 21) * S;
    const arSize = (large ? 27 : 22) * S;
    const left = x + (large ? 32 : 26) * S;

    let ty = y + (large ? 38 : 32) * S;
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic"; ctx.direction = "ltr";
    drawIcon(ctx, "scan", left, ty + 1 * S, kickerSize + 4 * S, C.accent, 2);
    ctx.font = `700 ${kickerSize}px ${FACE.body}`;
    ctx.letterSpacing = `${px(2.2 * S)}px`;
    ctx.fillStyle = C.accent;
    ctx.fillText("SCAN & LEARN", left + kickerSize + 10 * S, ty + kickerSize);
    ctx.letterSpacing = "0px";
    ty += kickerSize + (large ? 22 : 16) * S;

    ctx.font = `700 ${titleSize}px ${FACE.display}`;
    ctx.fillStyle = C.ctaInk;
    ctx.fillText("Add this word to VocabStudy", left, ty + titleSize * 0.85);
    ty += titleSize + (large ? 14 : 10) * S;

    ctx.font = `500 ${bodySize}px ${FACE.body}`;
    ctx.fillStyle = C.ctaMuted;
    const body = clampLines(ctx, wrap(ctx, "Scan the QR code and start learning it instantly.", textW), 2, textW);
    body.forEach((line, i) => ctx.fillText(line, left, ty + bodySize * 0.85 + i * bodySize * 1.45));
    ty += body.length * bodySize * 1.45 + (large ? 12 : 9) * S;

    ctx.font = `600 ${arSize}px ${FACE.arabicUi}`;
    ctx.fillStyle = "rgba(255,255,255,.88)";
    ctx.direction = "rtl"; ctx.textAlign = "right";
    ctx.fillText("امسح الكود وأضف الكلمة لتطبيقك", qrX - (large ? 18 : 14) * S, y + h - (large ? 28 : 22) * S);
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

    let L = layout(ctx, data, F, 1);
    L.link = link;
    for (let s = 0.96; L.total > L.avail && s >= 0.64; s -= 0.04) { L = layout(ctx, data, F, s); L.link = link; }
    drawBackground(ctx, F, C, L);
    drawTop(ctx, F, C, L);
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
      "700 100px 'Fredoka'",
      "600 100px 'Fredoka'",
      "500 100px 'Fredoka'",
      "700 100px 'Bricolage Grotesque'",
      "700 100px 'Atkinson Hyperlegible Next'",
      "600 100px 'Atkinson Hyperlegible Next'",
      "500 100px 'Atkinson Hyperlegible Next'",
      "400 100px 'Atkinson Hyperlegible Next'",
      "400 100px 'Charis SIL'",
      "800 100px 'Baloo Bhaijaan 2'",
      "700 100px 'Baloo Bhaijaan 2'",
      "600 100px 'Baloo Bhaijaan 2'",
      "500 100px 'Baloo Bhaijaan 2'",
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
