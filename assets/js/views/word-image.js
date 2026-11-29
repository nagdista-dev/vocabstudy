/* views/word-image.js — a word as a picture worth sharing.
   ------------------------------------------------------------------
   "Card image" in the word card opens a second native dialog on top of
   it: a square (1080×1080) or story (1080×1920) card, in Paper or Night,
   drawn on a Canvas at full size, then downloaded or shared.

   Only what a dictionary teaches goes on it: the word, its sense, IPA,
   type, level, Arabic, definition and example. Never the learner's
   context, notes, tags or sentences — an image leaves the app, and
   those are theirs.

   The QR is the point: it carries a one-word VS.share link, so a scan
   opens VocabStudy with the word ready to add (core/share.js).
   ------------------------------------------------------------------ */
(function () {
  "use strict";
  const { html, icon } = VS;

  /* ── The two shapes ───────────────────────────────────────────────
     1080 is the widest a phone screen and most feeds take. Square is
     the safe post; story is for Stories, Reels covers and statuses. */
  const FORMATS = {
    square: { w: 1080, h: 1080, pad: 72, qr: 260, band: 208, label: "Square" },
    story:  { w: 1080, h: 1920, pad: 96, qr: 360, band: 300, label: "Story" },
  };

  /* ── The two materials ────────────────────────────────────────────
     Paper is the app's own page: warm cream, ink-blue, a yellow
     highlighter. Night is the dark desk. The QR tile is white in both
     so a camera reads it against either page. */
  const THEMES = {
    paper: {
      night: false,
      page: "#f7f2e4", ink: "#141b2d", ink2: "#3f4a60", ink3: "#6c7689",
      brand: "#2b48d6", onBrand: "#ffffff", brandSoft: "#e7ebff",
      mark: "#ffe066", markLine: "#e6c84b", band: "#fbf3d2",
      rule: "rgba(20,27,45,.13)",
      foot: "#141b2d", footInk: "#f4f6fb", footInk2: "#b3bccd",
      qr: "#ffffff", qrInk: "#141b2d", qrLine: "rgba(20,27,45,.10)",
    },
    night: {
      night: true,
      page: "#0f1420", ink: "#eef1f7", ink2: "#c2cad9", ink3: "#94a0b5",
      brand: "#8fa3ff", onBrand: "#0b1020", brandSoft: "#1d2742",
      mark: "#d9bb52", markLine: "#d9bb52", band: "#1a2233",
      rule: "rgba(232,236,244,.15)",
      foot: "#171d2b", footInk: "#eef1f7", footInk2: "#a3aec3",
      qr: "#ffffff", qrInk: "#0f1420", qrLine: "rgba(0,0,0,.08)",
    },
  };

  const FACE = {
    word: "'Atkinson Hyperlegible Next', system-ui, sans-serif",
    display: "'Bricolage Grotesque', 'Atkinson Hyperlegible Next', sans-serif",
    arabic: "'IBM Plex Sans Arabic', 'Segoe UI', Tahoma, sans-serif",
    ipa: "'Charis SIL', 'Doulos SIL', Georgia, serif",
  };

  const px = (n) => Math.round(n * 100) / 100;
  const big = (F) => F.h > 1400;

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

  /** The headword at the largest size that still fits the column. */
  function fitHeadline(ctx, text, maxW, maxSize, maxH, minSize) {
    for (let size = Math.round(maxSize); size >= minSize; size -= 2) {
      ctx.font = `700 ${size}px ${FACE.word}`;
      ctx.letterSpacing = `${px(-0.028 * size)}px`;
      const lines = wrap(ctx, text, maxW);
      const widths = lines.map((l) => ctx.measureText(l).width);
      const lh = size * 1.06;
      if (lines.length <= 2 && Math.max(...widths) <= maxW && lines.length * lh <= maxH) {
        ctx.letterSpacing = "0px";
        return { size, lines, widths, lh };
      }
    }
    ctx.font = `700 ${minSize}px ${FACE.word}`;
    ctx.letterSpacing = `${px(-0.028 * minSize)}px`;
    const lines = wrap(ctx, text, maxW);
    const widths = lines.map((l) => ctx.measureText(l).width);
    ctx.letterSpacing = "0px";
    return { size: minSize, lines, widths, lh: minSize * 1.06 };
  }

  /** A paragraph with its own font, direction and line clamp. */
  function textBlock(ctx, text, maxW, opts) {
    if (!text) return null;
    const rtl = VS.ui.textDir(text) === "rtl";
    const size = rtl ? opts.size * 1.08 : opts.size;
    const font = rtl ? `400 ${size}px ${FACE.arabic}`
      : opts.serif ? `italic 400 ${size}px ${FACE.ipa}`
        : `400 ${size}px ${FACE.word}`;
    ctx.font = font;
    const lh = size * opts.lh;
    const lines = clampLines(ctx, wrap(ctx, text, maxW), opts.maxLines, maxW);
    return { font, size, lh, lines, h: lines.length * lh, rtl };
  }

  /* ── Layout: measure first, then draw ───────────────────────────── */

  function metaRow(ctx, data, S, large, maxW) {
    const size = (large ? 30 : 21) * S;
    const parts = [];
    if (data.ipa) {
      const font = `400 ${(large ? 44 : 31) * S}px ${FACE.ipa}`;
      ctx.font = font;
      parts.push({ kind: "ipa", text: data.ipa, font, w: ctx.measureText(data.ipa).width });
    }
    if (data.type) {
      const font = `700 ${size}px ${FACE.word}`;
      ctx.font = font;
      ctx.letterSpacing = `${px(1.7 * S)}px`;
      const text = String(data.type).toUpperCase();
      const w = ctx.measureText(text).width;
      ctx.letterSpacing = "0px";
      parts.push({ kind: "type", text, font, w, spacing: `${px(1.7 * S)}px` });
    }
    if (data.level) {
      const font = `700 ${size}px ${FACE.word}`;
      ctx.font = font;
      const text = String(data.level).toUpperCase();
      const w = ctx.measureText(text).width;
      parts.push({ kind: "level", text, font, w, pillW: w + 28 * S, pillH: size * 1.62 });
    }
    const gap = 17 * S;
    const rowH = Math.max(size * 1.62, (large ? 44 : 31) * S * 1.2,
      parts.reduce((n, p) => Math.max(n, p.pillH || 0), 0));
    // A long IPA and a long type name may not share one line; wrap the facts
    // instead of running past the margin.
    const rows = [];
    let row = [];
    let x = 0;
    parts.forEach((p) => {
      const w = p.pillW || p.w;
      if (row.length && x + w > maxW) { rows.push(row); row = []; x = 0; }
      row.push(p);
      x += w + gap;
    });
    if (row.length) rows.push(row);
    return { rows, h: rows.length * rowH, rowH, gap };
  }

  function arabicBand(ctx, text, maxW, S, large) {
    const size = (large ? 72 : 48) * S;
    const padX = (large ? 40 : 30) * S;
    const padY = (large ? 28 : 17) * S;
    const labelSize = (large ? 19 : 15) * S;
    ctx.font = `700 ${labelSize}px ${FACE.word}`;
    ctx.letterSpacing = `${px(2.2 * S)}px`;
    const label = "IN ARABIC";
    const labelW = ctx.measureText(label).width;
    ctx.letterSpacing = "0px";
    const textW = maxW - padX * 2 - labelW - 34 * S - 14 * S;
    // A short meaning stays one line at a slightly smaller size; a long one
    // may take two, and only a very long one three. Nothing is cut.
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
    if (lines.length > 2) ({ f: fs, out: lines } = fit(size * 0.62, size * 0.62, 3));
    lines = clampLines(ctx, lines, 3, textW);
    const lh = fs * 1.55;
    const h = Math.max(padY * 2 + lines.length * lh, (large ? 152 : 100) * S);
    return { size: fs, lh, lines, h, padX, label, labelSize };
  }

  function layout(ctx, data, F, scale) {
    const S = scale;
    const large = big(F);
    const maxW = F.w - F.pad * 2;
    const out = { scale: S, maxW };

    out.head = fitHeadline(ctx, data.word, maxW - 10 * S,
      (large ? 250 : 136) * S, (large ? 300 : 160) * S, (large ? 104 : 62) * S);

    out.sense = null;
    if (data.sense) {
      const size = (large ? 42 : 28) * S;
      ctx.font = `500 ${size}px ${FACE.word}`;
      const text = `(${data.sense.toLowerCase()})`;
      const w = ctx.measureText(text).width;
      const lastW = out.head.widths[out.head.widths.length - 1] || 0;
      const inline = lastW + 16 * S + w <= maxW;
      out.sense = { size, text, w, inline, h: inline ? 0 : size * 1.5 };
    }

    out.meta = metaRow(ctx, data, S, large, maxW);
    out.ar = data.arabic ? arabicBand(ctx, data.arabic, maxW, S, large) : null;
    out.def = textBlock(ctx, data.definition, maxW, {
      size: (large ? 54 : 40) * S, lh: 1.46, maxLines: large ? 6 : 3,
    });
    out.ex = textBlock(ctx, data.example, maxW - 34 * S, {
      size: (large ? 48 : 36) * S, lh: 1.45, maxLines: large ? 4 : 2, serif: true,
    });

    const headH = out.head.lines.length * out.head.lh + (out.sense ? out.sense.h : 0);
    out.blocks = [
      { kind: "head", h: headH, gap: 0 },
      { kind: "meta", h: out.meta.rows.length ? out.meta.h : 0, gap: 14 * S },
      { kind: "ar", h: out.ar ? out.ar.h : 0, gap: 20 * S },
      { kind: "def", h: out.def ? out.def.h : 0, gap: 26 * S },
      { kind: "ex", h: out.ex ? out.ex.h : 0, gap: 22 * S },
    ].filter((b) => b.h > 0);
    out.total = out.blocks.reduce((n, b) => n + b.gap + b.h, 0);
    return out;
  }

  function metrics(F) {
    const large = big(F);
    const headTop = Math.round(F.pad * 0.72);
    const mark = large ? 58 : 42;
    const ruleY = headTop + mark + (large ? 30 : 22);
    const bodyTop = ruleY + (large ? 70 : 54);
    const qrY = F.h - (large ? 54 : 38) - F.qr;
    const bodyBottom = qrY - (large ? 50 : 36);
    return { headTop, mark, ruleY, bodyTop, qrY, bodyBottom, avail: bodyBottom - bodyTop };
  }

  /* ── Paint ──────────────────────────────────────────────────────── */

  function drawMark(ctx, x, y, size, C) {
    rrect(ctx, x, y, size, size, size * 0.25);
    ctx.fillStyle = C.brand;
    ctx.fill();

    ctx.strokeStyle = C.mark;
    ctx.lineWidth = size * 0.156;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x + size * 0.188, y + size * 0.672);
    ctx.lineTo(x + size * 0.812, y + size * 0.672);
    ctx.stroke();

    ctx.strokeStyle = C.onBrand;
    ctx.lineWidth = size * 0.1;
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(x + size * 0.297, y + size * 0.266);
    ctx.lineTo(x + size * 0.5, y + size * 0.719);
    ctx.lineTo(x + size * 0.703, y + size * 0.266);
    ctx.stroke();
  }

  function drawHeader(ctx, F, C, M) {
    const large = big(F);
    drawMark(ctx, F.pad, M.headTop, M.mark, C);

    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.direction = "ltr";
    ctx.font = `700 ${large ? 38 : 29}px ${FACE.display}`;
    ctx.letterSpacing = "-0.6px";
    ctx.fillStyle = C.ink;
    ctx.fillText("VocabStudy", F.pad + M.mark + (large ? 16 : 13), M.headTop + M.mark / 2 + 1);
    ctx.letterSpacing = "0px";

    ctx.font = `500 ${large ? 26 : 20}px ${FACE.word}`;
    ctx.fillStyle = C.ink3;
    ctx.textAlign = "right";
    ctx.fillText("vocabstudy.nagdista.com", F.w - F.pad, M.headTop + M.mark / 2 + 1);
    ctx.textAlign = "left";

    ctx.strokeStyle = C.rule;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(F.pad, M.ruleY + 0.5);
    ctx.lineTo(F.w - F.pad, M.ruleY + 0.5);
    ctx.stroke();
  }

  function drawFooter(ctx, F, C, M) {
    const large = big(F);
    const top = F.h - F.band;

    ctx.fillStyle = C.foot;
    ctx.fillRect(0, top, F.w, F.band);
    ctx.fillStyle = C.mark;
    ctx.fillRect(0, top, F.w, 6);

    const qrX = F.w - F.pad - F.qr;
    const textW = qrX - F.pad - (large ? 60 : 46);
    const titleSize = large ? 46 : 30;
    const bodySize = large ? 31 : 22;

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.font = `400 ${bodySize}px ${FACE.word}`;
    const bodyLines = wrap(ctx, "It opens in VocabStudy with the word ready to learn.", textW);
    const bodyLh = bodySize * 1.45;
    const totalH = titleSize * 1.2 + (large ? 14 : 9) + bodyLines.length * bodyLh;
    let y = top + (F.band - totalH) / 2;

    ctx.font = `600 ${titleSize}px ${FACE.word}`;
    ctx.fillStyle = C.footInk;
    ctx.fillText("Scan to add this word", F.pad, y + titleSize * 0.86);
    y += titleSize * 1.2 + (large ? 14 : 9);

    ctx.font = `400 ${bodySize}px ${FACE.word}`;
    ctx.fillStyle = C.footInk2;
    bodyLines.forEach((line, i) => ctx.fillText(line, F.pad, y + bodySize * 0.82 + i * bodyLh));
  }

  function drawQr(ctx, link, x, y, size, C) {
    rrect(ctx, x, y, size, size, size * 0.075);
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
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (qr.isDark(r, c)) ctx.fillRect(ox + c * cell, oy + r * cell, cell, cell);
      }
    }
  }

  function drawHead(ctx, L, F, C, y) {
    const size = L.head.size;
    const lh = L.head.lh;
    const pad = F.pad;

    L.head.lines.forEach((line, i) => {
      const lineW = L.head.widths[i];
      const ly = y + i * lh;
      if (C.night) {
        rrect(ctx, pad - 8, ly + size * 0.06, lineW + 16, size * 0.98, 9);
        ctx.fillStyle = C.mark;
        ctx.fill();
      } else {
        rrect(ctx, pad - 6, ly + size * 0.64, lineW + 12, size * 0.35, 4);
        ctx.fillStyle = C.mark;
        ctx.fill();
      }
    });

    ctx.font = `700 ${size}px ${FACE.word}`;
    ctx.letterSpacing = `${px(-0.028 * size)}px`;
    ctx.fillStyle = C.night ? "#1a1400" : C.ink;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.direction = "ltr";
    L.head.lines.forEach((line, i) => ctx.fillText(line, pad, y + size * 0.84 + i * lh));
    ctx.letterSpacing = "0px";

    if (L.sense) {
      ctx.font = `500 ${L.sense.size}px ${FACE.word}`;
      ctx.fillStyle = C.ink3;
      if (L.sense.inline) {
        const last = L.head.lines.length - 1;
        ctx.fillText(L.sense.text, pad + L.head.widths[last] + 16 * L.scale, y + last * lh + size * 0.84);
      } else {
        ctx.fillText(L.sense.text, pad, y + L.head.lines.length * lh + L.sense.size * 1.05);
      }
    }
  }

  function drawMeta(ctx, L, F, C, y) {
    const m = L.meta;
    m.rows.forEach((row, ri) => {
      const mid = y + ri * m.rowH + m.rowH / 2;
      let x = F.pad;
      row.forEach((p, i) => {
        if (i) {
          ctx.font = `400 ${m.gap * 0.62}px ${FACE.word}`;
          ctx.fillStyle = C.ink3;
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillText("·", x + m.gap / 2 - 3, mid + 1);
          x += m.gap;
        }
        if (p.kind === "level") {
          rrect(ctx, x, mid - p.pillH / 2, p.pillW, p.pillH, p.pillH * 0.28);
          ctx.fillStyle = C.brandSoft;
          ctx.fill();
          ctx.font = p.font;
          ctx.fillStyle = C.brand;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(p.text, x + p.pillW / 2, mid + 1);
          x += p.pillW;
        } else {
          ctx.font = p.font;
          ctx.fillStyle = C.ink2;
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          if (p.spacing) ctx.letterSpacing = p.spacing;
          ctx.fillText(p.text, x, mid + (p.kind === "ipa" ? 2 : 0));
          if (p.spacing) ctx.letterSpacing = "0px";
          x += p.w;
        }
      });
    });
    ctx.textAlign = "left";
  }

  function drawArabic(ctx, L, F, C, y) {
    const a = L.ar;
    const pad = F.pad;
    const w = L.maxW;

    rrect(ctx, pad, y, w, a.h, 16 * L.scale);
    ctx.fillStyle = C.band;
    ctx.fill();

    const barW = 5 * L.scale;
    rrect(ctx, pad + w - 14 * L.scale - barW, y + 16 * L.scale, barW, a.h - 32 * L.scale, barW / 2);
    ctx.fillStyle = C.markLine;
    ctx.fill();

    ctx.font = `700 ${a.labelSize}px ${FACE.word}`;
    ctx.letterSpacing = `${px(2.2 * L.scale)}px`;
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

  function drawText(ctx, L, F, C, y, block, color) {
    ctx.font = block.font;
    ctx.fillStyle = color;
    ctx.direction = block.rtl ? "rtl" : "ltr";
    ctx.textAlign = block.rtl ? "right" : "left";
    ctx.textBaseline = "alphabetic";
    const x = block.rtl ? F.pad + L.maxW : F.pad;
    block.lines.forEach((line, i) => ctx.fillText(line, x, y + block.size * 0.84 + i * block.lh));
    ctx.direction = "ltr";
    ctx.textAlign = "left";
  }

  function drawExample(ctx, L, F, C, y) {
    const ex = L.ex;
    const barW = 3.5 * L.scale;
    const barX = ex.rtl ? F.pad + L.maxW - barW : F.pad;
    rrect(ctx, barX, y + 4 * L.scale, barW, Math.max(barW, ex.h - 8 * L.scale), barW / 2);
    ctx.fillStyle = C.markLine;
    ctx.fill();

    ctx.font = ex.font;
    ctx.fillStyle = C.ink2;
    ctx.direction = ex.rtl ? "rtl" : "ltr";
    ctx.textAlign = ex.rtl ? "right" : "left";
    ctx.textBaseline = "alphabetic";
    const x = ex.rtl ? F.pad + L.maxW - 26 * L.scale : F.pad + 26 * L.scale;
    ex.lines.forEach((line, i) => ctx.fillText(line, x, y + ex.size * 0.84 + i * ex.lh));
    ctx.direction = "ltr";
    ctx.textAlign = "left";
  }

  function drawBody(ctx, L, F, C, M) {
    // Spare room becomes air between the blocks, not one empty band at the
    // bottom. Only what is left after that is centred.
    const nGaps = Math.max(1, L.blocks.length - 1);
    const extra = Math.max(0, M.avail - L.total);
    const add = Math.min(extra / nGaps, (big(F) ? 56 : 34) * L.scale);
    let y = M.bodyTop + Math.max(0, (extra - add * nGaps) / 2);
    L.blocks.forEach((b) => {
      y += b.gap + (b.gap ? add : 0);
      if (b.kind === "head") drawHead(ctx, L, F, C, y);
      else if (b.kind === "meta") drawMeta(ctx, L, F, C, y);
      else if (b.kind === "ar") drawArabic(ctx, L, F, C, y);
      else if (b.kind === "def") drawText(ctx, L, F, C, y, L.def, C.ink);
      else if (b.kind === "ex") drawExample(ctx, L, F, C, y);
      y += b.h;
    });
  }

  function paint(canvas, data, link, format, theme) {
    const F = FORMATS[format];
    const C = THEMES[theme];
    canvas.width = F.w;
    canvas.height = F.h;
    const ctx = canvas.getContext("2d");
    const M = metrics(F);

    ctx.clearRect(0, 0, F.w, F.h);
    ctx.fillStyle = C.page;
    ctx.fillRect(0, 0, F.w, F.h);

    drawHeader(ctx, F, C, M);
    drawFooter(ctx, F, C, M);
    drawQr(ctx, link, F.w - F.pad - F.qr, M.qrY, F.qr, C);

    let L = layout(ctx, data, F, 1);
    for (let s = 0.96; L.total > M.avail && s >= 0.66; s -= 0.04) L = layout(ctx, data, F, s);
    drawBody(ctx, L, F, C, M);
  }

  /* ── What may leave the app ─────────────────────────────────────── */

  /** Only the dictionary's side of a word: no context, notes, tags or sentences. */
  VS.wordImageData = function (w) {
    const clip = (v, n) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, n);
    const ipa = clip(VS.ipaText(w), 80);
    return {
      word: VS.cap(clip(w.word, 80)),
      // Only a sense the learner wrote. A sense guessed from the definition
      // arrives as a fragment ("fact of finding good") and reads as a mistake.
      sense: clip(w.sense, 60),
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

  /** The QR carries the word and its details. A very long entry sheds its
      example (then its definition) rather than becoming too dense to scan. */
  async function makeLink(data) {
    const word = {
      word: data.word,
      sense: data.sense,
      arabic: data.arabic,
      definition: data.definition.slice(0, 160),
      example: data.example.slice(0, 120),
      type: data.type,
      level: data.level,
      ipa: data.ipa,
    };
    let link = "";
    for (const keys of ["adepli", "adpli", "apli"]) {
      link = shareUrl(await VS.share.encode({ title: "", from: "VocabStudy", note: "", keys, words: [word] }));
      if (link.length <= VS.share.LIMITS.qr) return link;
    }
    return link;
  }

  /* ── The dialog ─────────────────────────────────────────────────── */

  let dlg = null;
  let state = null;
  let fonts = null;
  let statusTimer = 0;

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
      // A close() from the previous opening can arrive after a reopen in the
      // same tick; the panel is open again, so it must not clear the new state.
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
            <h2 id="wordImageTitle">Card image</h2>
            <p class="hint">Share “${VS.cap(w.word)}” as a picture — dictionary details only, never your sentences or notes.</p>
          </div>
          <button class="icon-btn" type="button" data-action="word-image-close" aria-label="Close the card image" title="Close">${icon("x")}</button>
        </header>
        <div class="word-image-stage">
          <canvas class="word-image-canvas" role="img" aria-label="Card image being drawn"></canvas>
        </div>
        <div class="word-image-controls">
          <div class="word-image-group">
            <span class="word-image-label" id="wordImageShape">Shape</span>
            <div class="seg" role="group" aria-labelledby="wordImageShape">
              <button type="button" data-image-format="square" aria-pressed="true">Square <small>1:1</small></button>
              <button type="button" data-image-format="story" aria-pressed="false">Story <small>9:16</small></button>
            </div>
          </div>
          <div class="word-image-group">
            <span class="word-image-label" id="wordImageTheme">Theme</span>
            <div class="seg" role="group" aria-labelledby="wordImageTheme">
              <button type="button" data-image-theme="paper" aria-pressed="true">Paper</button>
              <button type="button" data-image-theme="night" aria-pressed="false">Night</button>
            </div>
          </div>
          <p class="word-image-status" role="status" aria-live="polite"></p>
          <div class="word-image-actions">
            <button class="btn btn-primary" type="button" data-action="word-image-download">${icon("download", "icon-sm")} Download PNG</button>
            <button class="btn btn-tonal" type="button" data-action="word-image-share">${icon("share", "icon-sm")} Share image</button>
          </div>
          <p class="word-image-note">${icon("qr", "icon-sm")} The code adds this word to VocabStudy with its details.</p>
        </div>
      </div>`;
  }

  function fontsReady() {
    if (fonts) return fonts;
    const list = [
      "700 100px 'Atkinson Hyperlegible Next'",
      "600 100px 'Atkinson Hyperlegible Next'",
      "500 100px 'Atkinson Hyperlegible Next'",
      "400 100px 'Atkinson Hyperlegible Next'",
      "700 100px 'Bricolage Grotesque'",
      "400 100px 'Charis SIL'",
      "italic 400 100px 'Charis SIL'",
      "600 100px 'IBM Plex Sans Arabic'",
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
    canvas.setAttribute("aria-label",
      `VocabStudy card for “${s.data.word}”, ${FORMATS[s.format].label.toLowerCase()}, ${s.theme} theme`);
    dlg.querySelectorAll("[data-image-format]").forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.imageFormat === s.format)));
    dlg.querySelectorAll("[data-image-theme]").forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.imageTheme === s.theme)));
    s.blob = null;
    const token = (s.render = (s.render || 0) + 1);
    canvas.toBlob((b) => { if (state === s && s.render === token) s.blob = b; }, "image/png");
  }

  function open(id) {
    const w = VS.byId[id];
    if (!w) return;
    const d = ensure();
    clearTimeout(statusTimer);
    state = {
      id, w, data: VS.wordImageData(w), format: "square", theme: "paper",
      link: "", blob: null,
    };
    d.innerHTML = String(shell(w));
    document.documentElement.classList.add("word-image-open");
    if (!d.open) d.showModal();
    d.focus({ preventScroll: true });
    const s = state;
    Promise.all([fontsReady(), VS.loadScript("assets/vendor/qrcode.js", "qrcode")])
      .then(() => makeLink(s.data))
      .then((link) => {
        if (state !== s) return;
        s.link = link;
        render();
      })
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
    const word = String((s && s.w && s.w.word) || "word").toLowerCase()
      .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "word";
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
      try {
        await navigator.share({ files: [file], title: "VocabStudy" });
        return;
      } catch (e) {
        if (e && e.name === "AbortError") return;
      }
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
