/* views/word-image.js — a word as a finished social card.
   ------------------------------------------------------------------
   "Card image" in the word card opens a native <dialog> over it: a
   Square (1080×1080) or Story (1080×1920) card in Light or Night,
   drawn on Canvas at full size, then downloaded or shared.

   The card is a small poster in three measured zones: the brand header
   (word, highlighter, type, level), the learning body (Arabic meaning,
   definition, example), and the scan footer (QR, promise, trust line).
   Every zone is measured before it is drawn, so a long word, a long
   definition or a missing field can never push one block over another.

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
    square: {
      w: 1080, h: 1080, margin: 36, radius: 26, large: false,
      headerMin: 356, headerMax: 400, headerPad: 36,
      gapBrand: 24, gapSense: 10, gapMeta: 14,
      wordMax: 128, wordMin: 48, wordLines: 3,
      brandMark: 42, brandName: 28, brandTag: 14,
      levelH: 40, levelPad: 14, levelSize: 18,
      senseSize: 24, metaSize: 15, metaH: 36, metaGap: 10, ipaSize: 24,
      footer: 256, footerPad: 40, ctaGap: 24, qr: 208,
      ctaKicker: 13, ctaTitle: 32, ctaBody: 17, ctaTrust: 13,
      bodyPad: 40, bodyGap: 20, bodyGapMax: 34, bodyScale: 1.1,
      arMax: 42, arLines: 2, arPadX: 24, arPadY: 18, arLabel: 12, arGap: 16, arMinH: 90,
      defSize: 34, defLines: 2, defLh: 1.38,
      exSize: 30, exLines: 2, exLh: 1.45,
      labelSize: 13, labelGap: 8,
      label: "Square",
    },
    story: {
      w: 1080, h: 1920, margin: 48, radius: 32, large: true,
      headerMin: 740, headerMax: 820, headerPad: 60,
      gapBrand: 52, gapSense: 18, gapMeta: 22,
      wordMax: 210, wordMin: 72, wordLines: 4,
      brandMark: 48, brandName: 34, brandTag: 17,
      levelH: 52, levelPad: 18, levelSize: 22,
      senseSize: 30, metaSize: 18, metaH: 44, metaGap: 12, ipaSize: 30,
      footer: 328, footerPad: 60, ctaGap: 32, qr: 280,
      ctaKicker: 16, ctaTitle: 40, ctaBody: 20, ctaTrust: 16,
      bodyPad: 60, bodyGap: 28, bodyGapMax: 44, bodyScale: 1.3,
      arMax: 54, arLines: 3, arPadX: 30, arPadY: 24, arLabel: 15, arGap: 20, arMinH: 118,
      defSize: 44, defLines: 3, defLh: 1.38,
      exSize: 38, exLines: 2, exLh: 1.45,
      labelSize: 17, labelGap: 10,
      label: "Story",
    },
  };

  /* One desk, two lights. The card is paper; the header is the brand;
     the footer is the action. The highlighter never changes. */
  const THEMES = {
    paper: {
      night: false,
      desk: "#0A142B", desk2: "#12244A", glow: "rgba(74,116,255,.22)",
      grid: "rgba(255,255,255,.045)", vignette: "rgba(0,0,0,.32)",
      card: "#FAF9F5", card2: "#F3EFE4", cardLine: "rgba(255,255,255,.16)",
      header: "#2451D6", header2: "#1B3FC0",
      headerInk: "#FFFFFF", headerMuted: "rgba(255,255,255,.74)",
      ink: "#111A2E", ink2: "#465066", ink3: "#6B7688",
      mark: "#FFD84D", markInk: "#111A2E",
      band: "#FFF3C8", bandLine: "#F0DFA0", bandInk: "#111A2E", bandLabel: "#7A6420",
      footer: "#0E1729", footerInk: "#FFFFFF", footerMuted: "rgba(255,255,255,.68)", footerLine: "rgba(255,255,255,.10)",
      qr: "#FFFFFF", qrInk: "#0E1729",
      shadow: "rgba(0,0,0,.44)",
      chip: "rgba(255,255,255,.14)", chipLine: "rgba(255,255,255,.20)", chipInk: "#FFFFFF",
    },
    night: {
      night: true,
      desk: "#04070E", desk2: "#0A1222", glow: "rgba(60,100,220,.18)",
      grid: "rgba(255,255,255,.032)", vignette: "rgba(0,0,0,.46)",
      card: "#0E1524", card2: "#0A111E", cardLine: "rgba(255,255,255,.08)",
      header: "#1B3168", header2: "#152552",
      headerInk: "#F7FAFF", headerMuted: "rgba(247,250,255,.66)",
      ink: "#F2F6FF", ink2: "#B9C6DB", ink3: "#8FA0BA",
      mark: "#FFD84D", markInk: "#111A2E",
      band: "#332A12", bandLine: "#55471D", bandInk: "#FFE08A", bandLabel: "#D8C070",
      footer: "#080D18", footerInk: "#FFFFFF", footerMuted: "rgba(255,255,255,.66)", footerLine: "rgba(255,255,255,.08)",
      qr: "#FFFFFF", qrInk: "#080D18",
      shadow: "rgba(0,0,0,.58)",
      chip: "rgba(255,255,255,.08)", chipLine: "rgba(255,255,255,.12)", chipInk: "#F7FAFF",
    },
  };

  const FACE = {
    hero: "'Fredoka', 'Baloo Bhaijaan 2', sans-serif",
    display: "'Bricolage Grotesque', 'Atkinson Hyperlegible Next', sans-serif",
    body: "'Atkinson Hyperlegible Next', system-ui, sans-serif",
    arabic: "'Baloo Bhaijaan 2', 'IBM Plex Sans Arabic', 'Segoe UI', Tahoma, sans-serif",
    ipa: "'Charis SIL', 'Doulos SIL', Georgia, serif",
  };

  const px = (n) => Math.round(n * 100) / 100;
  const clip = (v, n) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, n);
  const rtl = (t) => (VS.ui && VS.ui.textDir ? VS.ui.textDir(t) === "rtl" : /[\u0590-\u08FF]/.test(String(t || "")));
  const WEAK_BREAK = new Set(["a", "an", "the", "and", "or", "but", "for", "of", "to", "in", "on", "at", "by", "with", "without", "from", "as", "until", "than", "that", "this", "these", "those", "is", "are", "was", "were", "be", "been", "being", "it", "its", "his", "her", "their", "our", "your", "my"]);
  const WEAK_START = new Set(["and", "or", "but", "nor", "yet", "so"]);

  /* ── Canvas primitives ─────────────────────────────────────────── */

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
    const arabic = rtl(text);
    let line = "";
    let hyphenated = false;
    for (const word of words) {
      const next = line ? line + " " + word : word;
      if (line && ctx.measureText(next).width > maxW) { lines.push(line); line = word; }
      else line = next;

      /* A single word wider than the column is broken with a hyphen
         instead of being cut off with an ellipsis. Arabic is never
         broken: its letters join and change shape. */
      if (!arabic && line.indexOf(" ") === -1 && ctx.measureText(line).width > maxW) {
        while (line.length > 2 && ctx.measureText(line).width > maxW) {
          let cut = line.length - 1;
          while (cut > 1 && ctx.measureText(line.slice(0, cut) + "-").width > maxW) cut--;
          if (cut < 2) break;
          lines.push(line.slice(0, cut) + "-");
          line = line.slice(cut);
          hyphenated = true;
        }
      }
    }
    if (line) lines.push(line);
    if (!lines.length) return [""];

    /* Short paragraphs read better when their lines are close in width:
       "end of a" / "journey." is a lonely last line, "end of" /
       "a journey." is not. Two and three line settings are cheap enough
       to try every break. */
    if (!hyphenated && lines.length >= 2 && lines.length <= 3 && words.length > lines.length) {
      const balanced = balanceWrap(ctx, words, maxW, lines.length, arabic);
      if (balanced) return balanced;
    }
    return lines;
  }

  function balanceWrap(ctx, words, maxW, count, arabic) {
    const n = words.length;
    if (count < 2 || n <= count) return null;
    if (count === 3 && n > 24) return null;
    let best = null;
    let bestScore = Infinity;
    const consider = (cuts) => {
      const parts = [];
      let start = 0;
      for (const cut of cuts) {
        parts.push(words.slice(start, cut).join(" "));
        start = cut;
      }
      parts.push(words.slice(start).join(" "));
      const widths = parts.map((p) => ctx.measureText(p).width);
      if (widths.some((w) => w > maxW + 0.5)) return;
      let weak = 0;
      for (const cut of cuts) {
        if (arabic) continue;
        if (WEAK_BREAK.has(words[cut - 1].toLowerCase())) weak++;
        /* "happy / or useful" is a broken coordination even though
           the line does not end on the conjunction. */
        if (WEAK_START.has(words[cut].toLowerCase())) weak++;
      }

      /* A short first line is a broken opening, not a stylish rag; a
         short last line is ordinary. Penalise the opening harder than
         the spread so "The chance / occurrence of a happy / …" loses
         to a setting whose first line carries its weight. */
      const firstShort = Math.max(0, maxW * 0.55 - widths[0]);
      const lastShort = Math.max(0, maxW * 0.22 - widths[widths.length - 1]) * 0.5;
      const score = Math.max(...widths) - Math.min(...widths)
        + weak * maxW * 0.2 + firstShort * 1.5 + lastShort;
      if (score < bestScore) { bestScore = score; best = parts; }
    };
    if (count === 2) {
      for (let a = 1; a < n; a++) consider([a]);
    } else {
      for (let a = 1; a < n - 1; a++) {
        for (let b = a + 1; b < n; b++) consider([a, b]);
      }
    }
    return best;
  }

  function clampLines(ctx, lines, maxLines, maxW) {
    if (lines.length <= maxLines) return lines;
    const kept = lines.slice(0, maxLines);
    let last = kept[kept.length - 1];
    while (last.length > 1 && ctx.measureText(last + "…").width > maxW) last = last.slice(0, -1);
    kept[kept.length - 1] = last.replace(/[\s,;:.!?—–-]+$/, "") + "…";
    return kept;
  }

  /* The app mark, without its blue tile: a white V over the yellow
     highlighter. It reads on the blue header and in print. */
  function drawMark(ctx, x, y, size, color, underline, lw) {
    const s = size / 24;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.strokeStyle = color;
    ctx.lineWidth = lw || 3.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(3, 3);
    ctx.lineTo(12, 19);
    ctx.lineTo(21, 3);
    ctx.stroke();
    ctx.strokeStyle = underline;
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(1.5, 23);
    ctx.lineTo(22.5, 23);
    ctx.stroke();
    ctx.restore();
  }

  /* ── Measurement ───────────────────────────────────────────────── */

  function wordOptions(ctx, text, maxW, maxSize, minSize, maxLines) {
    const out = [];
    for (let size = maxSize; size >= minSize; size -= 2) {
      ctx.font = `600 ${size}px ${FACE.hero}`;
      ctx.letterSpacing = `${px(-0.02 * size)}px`;
      const lines = wrap(ctx, text, maxW);
      const widths = lines.map((l) => ctx.measureText(l).width);
      if (lines.length <= maxLines && Math.max(...widths, 0) <= maxW + 0.5) {
        out.push({ size, lines, widths, lh: size * 1.04 });
      }
    }
    ctx.letterSpacing = "0px";
    if (!out.length) {
      const size = minSize;
      ctx.font = `600 ${size}px ${FACE.hero}`;
      ctx.letterSpacing = `${px(-0.02 * size)}px`;
      const lines = clampLines(ctx, wrap(ctx, text, maxW), maxLines, maxW);
      const widths = lines.map((l) => ctx.measureText(l).width);
      ctx.letterSpacing = "0px";
      out.push({ size, lines, widths, lh: size * 1.04 });
    }
    return out;
  }

  function measureLines(ctx, text, maxW, size, lh, maxLines, font, weight, italic) {
    if (!text) return null;
    const dir = rtl(text);
    let s = dir ? size * 1.06 : size;
    const useFont = dir ? FACE.arabic : font;
    const useWeight = dir ? 500 : weight;
    let fontSpec = `${italic && !dir ? "italic " : ""}${useWeight} ${s}px ${useFont}`;
    ctx.font = fontSpec;
    let raw = wrap(ctx, text, maxW);
    let lines = clampLines(ctx, raw, maxLines, maxW);

    /* A three-line paragraph whose opening line is half empty reads
       as a broken rag. A setting a few percent smaller often lets the
       first line carry its full share, so try that before accepting. */
    if (!dir && maxLines >= 3 && lines.length === 3 && !raw.some((l) => /-$/.test(l))) {
      if (ctx.measureText(lines[0]).width < maxW * 0.55) {
        for (const k of [0.96, 0.92, 0.88]) {
          const s2 = Math.round(s * k * 100) / 100;
          const f2 = `${italic ? "italic " : ""}${useWeight} ${s2}px ${useFont}`;
          ctx.font = f2;
          const raw2 = wrap(ctx, text, maxW);
          if (raw2.length === 3 && ctx.measureText(raw2[0]).width >= maxW * 0.55) {
            s = s2; fontSpec = f2; raw = raw2; lines = raw2;
            break;
          }
        }
        ctx.font = fontSpec;
      }
    }
    return { text, lines, size: s, lh: s * lh, h: lines.length * s * lh, font: fontSpec, rtl: dir, clipped: raw.length > maxLines };
  }

  function measureMeta(ctx, data, F, maxW) {
    const parts = [];
    if (data.type) parts.push({ kind: "chip", text: VS.cap(clip(data.type, 24)), accent: false });
    if (data.ipa) parts.push({ kind: "ipa", text: clip(data.ipa, 64) });
    if (!parts.length) return null;

    const gap = F.metaGap;
    const measure = (list) => {
      let total = 0;
      list.forEach((p, i) => {
        if (p.kind === "chip") {
          ctx.font = `600 ${F.metaSize}px ${FACE.body}`;
          p.textW = ctx.measureText(p.text).width;
          p.w = p.textW + F.metaSize * 1.6;
          p.h = F.metaH;
        } else {
          ctx.font = `400 ${F.ipaSize}px ${FACE.ipa}`;
          p.textW = ctx.measureText(p.text).width;
          p.w = p.textW;
          p.h = F.ipaSize * 1.2;
        }
        total += p.w + (i ? gap : 0);
      });
      return total;
    };

    let list = parts.slice();
    let total = measure(list);
    if (total > maxW && list.length > 1) {
      list = list.filter((p) => p.kind !== "ipa");
      total = measure(list);
    }
    if (total > maxW && list.length > 1) {
      list = list.slice(0, 1);
      total = measure(list);
    }
    if (!list.length) return null;

    const h = Math.max(...list.map((p) => p.h));
    let x = 0;
    list.forEach((p, i) => {
      if (i) x += gap;
      p.x = x;
      x += p.w;
    });
    return { parts: list, w: total, h, gap };
  }

  function measureArabic(ctx, text, maxW, F, scale, maxLines) {
    const label = "IN ARABIC";
    const labelSize = F.arLabel * scale;
    const labelTrack = 0.12 * labelSize;
    ctx.font = `600 ${labelSize}px ${FACE.body}`;
    ctx.letterSpacing = `${labelTrack}px`;
    const labelW = ctx.measureText(label).width;
    ctx.letterSpacing = "0px";
    const padX = F.arPadX * scale;
    const padY = F.arPadY * scale;
    const gap = F.arGap * scale;
    const textW = maxW - padX * 2 - labelW - gap;
    const base = F.arMax * scale * 1.06;

    let size = base;
    let raw = [];
    for (; size >= base * 0.78; size -= 1) {
      ctx.font = `700 ${size}px ${FACE.arabic}`;
      raw = wrap(ctx, text, textW);
      if (raw.length <= maxLines) break;
    }
    ctx.font = `700 ${size}px ${FACE.arabic}`;
    if (!raw.length) raw = wrap(ctx, text, textW);
    const clipped = raw.length > maxLines;
    const lines = clampLines(ctx, raw, maxLines, textW);
    const lh = size * 1.3;
    const h = Math.max(F.arMinH * scale, lines.length * lh + padY * 2);
    return { label, labelSize, labelTrack, labelW, padX, padY, gap, textW, size, lines, lh, h, clipped };
  }

  /* ── Layout: header, body, footer ──────────────────────────────── */

  function layoutHeader(ctx, data, F, C, card) {
    const x = card.x + F.headerPad;
    const maxW = card.w - F.headerPad * 2;
    const levelText = data.level ? clip(data.level, 4).toUpperCase() : "";
    let levelW = 0;
    if (levelText) {
      ctx.font = `700 ${F.levelSize}px ${FACE.body}`;
      levelW = Math.max(F.levelH, Math.ceil(ctx.measureText(levelText).width) + F.levelPad * 2);
    }
    const levelH = levelText ? F.levelH : 0;
    const brandH = Math.max(F.brandMark, F.brandName + F.brandTag + 6, levelH);
    const brandY = card.y + F.headerPad;
    const levelX = card.x + card.w - F.headerPad - levelW;
    const levelY = brandY + (brandH - levelH) / 2;

    const sense = data.sense ? measureLines(ctx, data.sense, maxW, F.senseSize, 1.3, 1, FACE.body, 600, false) : null;
    const meta = measureMeta(ctx, data, F, maxW);
    const options = wordOptions(ctx, data.word, maxW, F.wordMax, F.wordMin, F.wordLines);
    const fits = options.map((w) => {
      const wordH = w.lines.length * w.lh;
      const contentH = F.headerPad * 2 + brandH + F.gapBrand + wordH
        + (sense ? F.gapSense + sense.h : 0)
        + (meta ? F.gapMeta + meta.h : 0);
      return { w, contentH };
    }).filter((c) => c.contentH <= F.headerMax + 0.5);

    /* A phrase can be set at 150px on three lines or 120px on two.
       Two lines is the better poster; only accept the extra line when
       the smaller setting would shrink the word too far. */
    const strong = fits.filter((c) => c.w.size >= F.wordMax * 0.55);
    const pool = strong.length ? strong : (fits.length ? fits : options.map((w) => ({ w, contentH: 0 })));
    const minLines = Math.min(...pool.map((c) => c.w.lines.length));
    const chosen = pool.find((c) => c.w.lines.length === minLines) || pool[0];
    const word = chosen.w;
    const contentH = chosen.contentH;

    const headerH = Math.max(F.headerMin, Math.min(F.headerMax, contentH));
    const extra = Math.max(0, headerH - contentH);
    const gapBrand = F.gapBrand + extra / 2;
    const wordY = brandY + brandH + gapBrand;
    const wordH = word.lines.length * word.lh;
    const wordBottom = wordY + wordH;
    const senseY = wordBottom + F.gapSense;
    const metaY = (sense ? senseY + sense.h : wordBottom) + F.gapMeta;
    const bottom = meta ? metaY + meta.h : (sense ? senseY + sense.h : wordBottom);
    const bottomGap = card.y + headerH - bottom;

    return {
      h: headerH, x, maxW, brandH, brandY, levelText, levelW, levelH, levelX, levelY,
      word, sense, meta, wordY, wordH, senseY, metaY, contentH, extra, bottomGap,
    };
  }

  function withLabel(b, label, F, scale) {
    if (!b) return null;
    const labelScale = Math.min(scale, 1.6);
    const labelSize = F.labelSize * labelScale;
    const labelH = labelSize * 1.2;
    const labelGap = F.labelGap * labelScale;
    b.label = label;
    b.labelSize = labelSize;
    b.labelH = labelH;
    b.labelGap = labelGap;
    b.textH = b.h;
    b.h = labelH + labelGap + b.textH;
    return b;
  }

  function measureBody(ctx, data, F, C, scale, includeExample) {
    const maxW = F.w - F.margin * 2 - F.bodyPad * 2;
    const ar = data.arabic ? measureArabic(ctx, data.arabic, maxW, F, scale, F.arLines) : null;
    const def = data.definition
      ? withLabel(measureLines(ctx, data.definition, maxW, F.defSize * scale, F.defLh, F.defLines, FACE.body, 400, false), "DEFINITION", F, scale)
      : null;
    const exW = maxW - 20 * scale;
    const ex = includeExample && data.example
      ? withLabel(measureLines(ctx, data.example, exW, F.exSize * scale, F.exLh, F.exLines, FACE.ipa, 400, true), "EXAMPLE", F, scale)
      : null;
    const blocks = [];
    if (ar) blocks.push({ kind: "ar", ...ar });
    if (def) blocks.push({ kind: "def", ...def });
    if (ex) blocks.push({ kind: "ex", ...ex });
    const gap = F.bodyGap * scale;
    const h = blocks.reduce((n, b) => n + b.h, 0) + Math.max(0, blocks.length - 1) * gap;
    return { scale, ar, def, ex, blocks, gap, h };
  }

  function layoutBody(ctx, data, F, C, available, includeExample) {
    let best = null;
    const count = (data.arabic ? 1 : 0) + (data.definition ? 1 : 0) + (includeExample && data.example ? 1 : 0);
    const onlyArabic = count === 1 && data.arabic;
    const maxScale = F.bodyScale * (count <= 1 ? (onlyArabic ? 1.55 : 2.35) : count === 2 ? 1.25 : 1);
    const hasClip = (c) => [c.ar, c.def, c.ex].some((b) => b && b.clipped);
    for (let scale = maxScale; scale >= 0.8; scale -= 0.04) {
      const candidate = measureBody(ctx, data, F, C, scale, includeExample);
      if (hasClip(candidate)) continue;
      best = candidate;
      if (candidate.h <= available + 0.5) break;
    }
    if (!best) best = measureBody(ctx, data, F, C, 0.8, includeExample);
    if (best.h > available + 0.5 && includeExample) {
      return layoutBody(ctx, data, F, C, available, false);
    }
    if (best.h > available + 0.5) {
      const scale = 0.8;
      const maxW = F.w - F.margin * 2 - F.bodyPad * 2;
      const ar = data.arabic ? measureArabic(ctx, data.arabic, maxW, F, scale, 1) : null;
      const def = data.definition
        ? withLabel(measureLines(ctx, data.definition, maxW, F.defSize * scale, F.defLh, 1, FACE.body, 400, false), "DEFINITION", F, scale)
        : null;
      const blocks = [];
      if (ar) blocks.push({ kind: "ar", ...ar });
      if (def) blocks.push({ kind: "def", ...def });
      const gap = F.bodyGap * scale;
      const h = blocks.reduce((n, b) => n + b.h, 0) + Math.max(0, blocks.length - 1) * gap;
      best = { scale, ar, def, ex: null, blocks, gap, h };
    }

    /* A card with only a translation should read as a translation card,
       not one small band floating in an empty page. Grow the band and
       its type to a deliberate share of the body, then centre it. */
    if (best.blocks.length === 1 && best.blocks[0].kind === "ar" && best.ar) {
      const target = Math.min(available * (F.large ? 0.58 : 0.62), F.large ? 430 : 250);
      if (target > best.ar.h + 1) {
        const maxW = F.w - F.margin * 2 - F.bodyPad * 2;
        let grown = null;
        for (let s = best.scale * 2.2; s > best.scale; s -= 0.06) {
          const cand = measureArabic(ctx, data.arabic, maxW, F, s, F.arLines);
          if (!cand.clipped && cand.h <= target) { grown = cand; break; }
        }
        if (grown && grown.size > best.ar.size) {
          grown.labelSize = Math.min(grown.labelSize, F.arLabel * 1.35);
          grown.labelTrack = px(0.12 * grown.labelSize);
          grown.h = target;
          best.ar = grown;
          best.blocks = [{ kind: "ar", ...grown }];
          best.h = target;
        }
      }
    }

    const extra = Math.max(0, available - best.h);
    const n = Math.max(0, best.blocks.length - 1);
    const cap = F.bodyGapMax * best.scale;
    const extraGap = n ? Math.min(extra / n, cap) : 0;
    best.extraGap = extraGap;
    best.extraUsed = extraGap * n;
    best.top = (available - best.h - best.extraUsed) / 2;
    return best;
  }

  function layoutFooter(ctx, F, C, card, footerY) {
    const qr = F.qr;
    const qrX = card.x + card.w - F.footerPad - qr;
    const qrY = footerY + (F.footer - qr) / 2;
    const textX = card.x + F.footerPad;
    const textW = qrX - F.ctaGap - textX;

    const kicker = "SCAN TO ADD";
    const kickerFont = `700 ${F.ctaKicker}px ${FACE.body}`;
    const kickerTrack = px(0.14 * F.ctaKicker);
    const kickerH = F.ctaKicker * 1.2;

    const titleText = "Add it to VocabStudy";
    let titleSize = F.ctaTitle;
    ctx.font = `700 ${titleSize}px ${FACE.display}`;
    while (titleSize > F.ctaTitle - 8 && ctx.measureText(titleText).width > textW) {
      titleSize -= 2;
      ctx.font = `700 ${titleSize}px ${FACE.display}`;
    }
    const title = { text: titleText, size: titleSize, h: titleSize * 1.1, font: `700 ${titleSize}px ${FACE.display}` };

    const body = measureLines(ctx, "Scan the code. The word opens ready to add.", textW, F.ctaBody, 1.35, 2, FACE.body, 400, false);
    const trust = { text: "Free. No account. Works offline.", size: F.ctaTrust, h: F.ctaTrust * 1.25, font: `500 ${F.ctaTrust}px ${FACE.body}` };
    const gap1 = 6; const gap2 = 6; const gap3 = 10;
    const textH = kickerH + gap1 + title.h + gap2 + body.h + gap3 + trust.h;
    const textY = footerY + (F.footer - textH) / 2;

    return { y: footerY, h: F.footer, qr, qrX, qrY, textX, textW, kicker, kickerFont, kickerTrack, kickerH, title, body, trust, textH, textY, gap1, gap2, gap3 };
  }

  function layoutCard(ctx, data, F, C, link) {
    const card = { x: F.margin, y: F.margin, w: F.w - F.margin * 2, h: F.h - F.margin * 2, r: F.radius };
    const footerY = card.y + card.h - F.footer;
    const header = layoutHeader(ctx, data, F, C, card);
    const bodyTop = card.y + header.h;
    const bodyH = footerY - bodyTop;
    const bodyAvail = Math.max(0, bodyH - F.bodyPad * 2);

    let body = layoutBody(ctx, data, F, C, bodyAvail, false);
    if (data.example) {
      const withEx = layoutBody(ctx, data, F, C, bodyAvail, true);
      if (withEx.h <= bodyAvail + 0.5 && (F.large || withEx.scale >= 0.92)) body = withEx;
    }

    let y = bodyTop + F.bodyPad + body.top;
    body.blocks.forEach((b, i) => {
      b.y = y;
      if (b.label) b.textY = b.y + b.labelH + b.labelGap;
      y += b.h;
      if (i < body.blocks.length - 1) y += body.gap + body.extraGap;
    });

    const footer = layoutFooter(ctx, F, C, card, footerY);
    return { card, header, body, bodyTop, bodyH, footerY, footer, link };
  }

  /* ── Drawing ───────────────────────────────────────────────────── */

  function drawDesk(ctx, F, C) {
    const g = ctx.createLinearGradient(0, 0, F.w * 0.2, F.h);
    g.addColorStop(0, C.desk);
    g.addColorStop(1, C.desk2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, F.w, F.h);

    const glow = ctx.createRadialGradient(F.w * 0.52, -F.h * 0.08, 0, F.w * 0.52, -F.h * 0.08, F.w * 0.85);
    glow.addColorStop(0, C.glow);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, F.w, F.h);

    ctx.save();
    ctx.strokeStyle = C.grid;
    ctx.lineWidth = 1;
    const step = F.large ? 64 : 54;
    for (let x = 0; x <= F.w; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, F.h); ctx.stroke(); }
    for (let y = 0; y <= F.h; y += step) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(F.w, y); ctx.stroke(); }
    ctx.restore();

    const vig = ctx.createRadialGradient(F.w / 2, F.h / 2, F.w * 0.2, F.w / 2, F.h / 2, F.w * 0.75);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, C.vignette);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, F.w, F.h);
  }

  function drawCard(ctx, F, C, L) {
    const { card, header, footer } = L;

    ctx.save();
    ctx.shadowColor = C.shadow;
    ctx.shadowBlur = F.large ? 72 : 56;
    ctx.shadowOffsetY = F.large ? 30 : 22;
    rrect(ctx, card.x, card.y, card.w, card.h, card.r);
    ctx.fillStyle = C.card;
    ctx.fill();
    ctx.restore();

    ctx.save();
    rrect(ctx, card.x, card.y, card.w, card.h, card.r);
    ctx.clip();

    const hg = ctx.createLinearGradient(card.x, card.y, card.x + card.w, card.y + header.h);
    hg.addColorStop(0, C.header);
    hg.addColorStop(1, C.header2);
    ctx.fillStyle = hg;
    ctx.fillRect(card.x, card.y, card.w, header.h);

    const hl = ctx.createRadialGradient(card.x + card.w * 0.15, card.y, 0, card.x + card.w * 0.15, card.y, card.w * 0.75);
    hl.addColorStop(0, C.night ? "rgba(120,160,255,.10)" : "rgba(255,255,255,.12)");
    hl.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = hl;
    ctx.fillRect(card.x, card.y, card.w, header.h);

    /* A contained ghost mark, low enough to read as texture, never a
       clipped shape at the card edge. */
    const ghost = F.large ? 190 : 120;
    drawMark(
      ctx,
      card.x + card.w - F.headerPad - ghost,
      card.y + header.h - F.headerPad - ghost,
      ghost,
      "rgba(255,255,255,.05)",
      "rgba(255,216,77,.10)",
      3.2
    );

    /* A barely-there paper fall-off keeps the body from reading as a
       flat rectangle beside the lit header and the dark footer. */
    const pg = ctx.createLinearGradient(0, card.y + header.h, 0, footer.y);
    pg.addColorStop(0, C.card);
    pg.addColorStop(1, C.card2);
    ctx.fillStyle = pg;
    ctx.fillRect(card.x, card.y + header.h, card.w, footer.y - card.y - header.h);

    ctx.fillStyle = C.footer;
    ctx.fillRect(card.x, footer.y, card.w, footer.h);
    ctx.strokeStyle = C.footerLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(card.x, footer.y + 0.5);
    ctx.lineTo(card.x + card.w, footer.y + 0.5);
    ctx.stroke();

    drawHeader(ctx, F, C, L);
    drawBody(ctx, F, C, L);
    drawFooter(ctx, F, C, L);

    ctx.restore();

    rrect(ctx, card.x, card.y, card.w, card.h, card.r);
    ctx.strokeStyle = C.cardLine;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function drawHeader(ctx, F, C, L) {
    const h = L.header;

    const markY = h.brandY + (h.brandH - F.brandMark) / 2;
    drawMark(ctx, h.x, markY, F.brandMark, C.headerInk, C.mark, 3.4);
    const tx = h.x + F.brandMark + F.brandMark * 0.28;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.direction = "ltr";
    ctx.fillStyle = C.headerInk;
    ctx.font = `700 ${F.brandName}px ${FACE.display}`;
    ctx.letterSpacing = "-0.02em";
    ctx.fillText("VocabStudy", tx, h.brandY + F.brandName * 0.82);
    ctx.letterSpacing = "0px";
    ctx.fillStyle = C.headerMuted;
    ctx.font = `500 ${F.brandTag}px ${FACE.body}`;
    ctx.fillText("Words that stay.", tx, h.brandY + F.brandName * 0.82 + F.brandTag * 1.55);

    if (h.levelText) {
      rrect(ctx, h.levelX, h.levelY, h.levelW, h.levelH, Math.min(12, h.levelH * 0.28));
      ctx.fillStyle = C.chip;
      ctx.fill();
      ctx.strokeStyle = C.chipLine;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.font = `700 ${F.levelSize}px ${FACE.body}`;
      ctx.fillStyle = C.mark;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(h.levelText, h.levelX + h.levelW / 2, h.levelY + h.levelH / 2 + 1);
      ctx.textAlign = "left";
    }

    const word = h.word;
    ctx.font = `600 ${word.size}px ${FACE.hero}`;
    ctx.letterSpacing = `${px(-0.02 * word.size)}px`;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.direction = "ltr";
    word.lines.forEach((line, i) => {
      const lineTop = h.wordY + i * word.lh;
      const bandX = h.x - word.size * 0.12;
      const bandY = lineTop + word.size * 0.04;
      const bandW = word.widths[i] + word.size * 0.24;
      const bandH = word.size * 0.96;
      rrect(ctx, bandX, bandY, bandW, bandH, 4);
      ctx.fillStyle = C.mark;
      ctx.fill();
      ctx.fillStyle = C.markInk;
      ctx.fillText(line, h.x, lineTop + word.size * 0.86);
    });
    ctx.letterSpacing = "0px";

    if (h.sense) {
      ctx.font = h.sense.font;
      ctx.fillStyle = C.headerMuted;
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.direction = h.sense.rtl ? "rtl" : "ltr";
      ctx.fillText(h.sense.lines[0], h.sense.rtl ? h.x + h.maxW : h.x, h.senseY + h.sense.size * 0.82);
      ctx.direction = "ltr";
    }

    if (h.meta) {
      h.meta.parts.forEach((p) => {
        const bx = h.x + p.x;
        if (p.kind === "chip") {
          rrect(ctx, bx, h.metaY + (h.meta.h - p.h) / 2, p.w, p.h, 8);
          ctx.fillStyle = p.accent ? "rgba(255,216,77,.16)" : C.chip;
          ctx.fill();
          ctx.strokeStyle = p.accent ? "rgba(255,216,77,.30)" : C.chipLine;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.font = `600 ${F.metaSize}px ${FACE.body}`;
          ctx.fillStyle = p.accent ? C.mark : C.chipInk;
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillText(p.text, bx + F.metaSize * 0.8, h.metaY + h.meta.h / 2 + 1);
        } else {
          ctx.font = `400 ${F.ipaSize}px ${FACE.ipa}`;
          ctx.fillStyle = C.headerMuted;
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillText(p.text, bx, h.metaY + h.meta.h / 2 + 1);
        }
      });
    }
  }

  function drawBody(ctx, F, C, L) {
    const { body, card, bodyTop, bodyH } = L;
    if (!body.blocks.length) {
      ctx.font = `600 ${F.large ? 44 : 32}px ${FACE.display}`;
      ctx.fillStyle = C.ink3;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Words that stay.", card.x + card.w / 2, bodyTop + bodyH / 2);
      return;
    }
    const x = card.x + F.bodyPad;
    const maxW = card.w - F.bodyPad * 2;
    body.blocks.forEach((b) => {
      if (b.kind === "ar") drawArabic(ctx, b, x, maxW, C);
      else if (b.kind === "def") drawText(ctx, b, x, maxW, C.ink, C);
      else if (b.kind === "ex") drawExample(ctx, b, x, maxW, C);
    });
  }

  function drawText(ctx, b, x, maxW, color, C) {
    if (b.label) {
      ctx.font = `600 ${b.labelSize}px ${FACE.body}`;
      ctx.letterSpacing = `${px(0.12 * b.labelSize)}px`;
      ctx.fillStyle = C.ink3;
      ctx.direction = "ltr";
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(b.label, x, b.y + b.labelSize * 0.92);
      ctx.letterSpacing = "0px";
    }
    const textY = b.label ? b.y + b.labelH + b.labelGap : b.y;
    ctx.font = b.font;
    ctx.fillStyle = color;
    ctx.direction = b.rtl ? "rtl" : "ltr";
    ctx.textAlign = b.rtl ? "right" : "left";
    ctx.textBaseline = "alphabetic";
    const tx = b.rtl ? x + maxW : x;
    b.lines.forEach((line, i) => ctx.fillText(line, tx, textY + b.size * 0.82 + i * b.lh));
    ctx.direction = "ltr";
    ctx.textAlign = "left";
  }

  function drawArabic(ctx, b, x, maxW, C) {
    rrect(ctx, x, b.y, maxW, b.h, 12);
    ctx.fillStyle = C.band;
    ctx.fill();
    ctx.strokeStyle = C.bandLine;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = `600 ${b.labelSize}px ${FACE.body}`;
    ctx.letterSpacing = `${px(b.labelTrack)}px`;
    ctx.fillStyle = C.bandLabel;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.direction = "ltr";
    const labelY = b.h > 220 ? b.y + b.padY + b.labelSize * 0.8 : b.y + b.h / 2 + 1;
    ctx.fillText(b.label, x + b.padX, labelY);
    ctx.letterSpacing = "0px";

    ctx.font = `700 ${b.size}px ${FACE.arabic}`;
    ctx.fillStyle = C.bandInk;
    ctx.direction = "rtl";
    ctx.textAlign = "right";
    ctx.textBaseline = "alphabetic";

    /* Centre the ink, not the line boxes. Arabic ascenders and
       diacritics sit well above the nominal line height, so a
       line-box centre leaves the word visibly high in the band. */
    let ascent = 0;
    let descent = 0;
    b.lines.forEach((line) => {
      const m = ctx.measureText(line);
      ascent = Math.max(ascent, m.actualBoundingBoxAscent || b.size * 0.8);
      descent = Math.max(descent, m.actualBoundingBoxDescent || b.size * 0.2);
    });
    const ink = ascent + descent + Math.max(0, b.lines.length - 1) * b.lh;
    const top = b.y + (b.h - ink) / 2;
    b.lines.forEach((line, i) => ctx.fillText(line, x + maxW - b.padX, top + ascent + i * b.lh));
    ctx.direction = "ltr";
    ctx.textAlign = "left";
  }

  function drawExample(ctx, b, x, maxW, C) {
    const ruleW = 3;
    const gap = 18;
    const textY = b.label ? b.y + b.labelH + b.labelGap : b.y;
    if (b.label) {
      ctx.font = `600 ${b.labelSize}px ${FACE.body}`;
      ctx.letterSpacing = `${px(0.12 * b.labelSize)}px`;
      ctx.fillStyle = C.ink3;
      ctx.direction = "ltr";
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(b.label, x, b.y + b.labelSize * 0.92);
      ctx.letterSpacing = "0px";
    }
    const ruleX = b.rtl ? x + maxW - ruleW : x;
    ctx.fillStyle = C.mark;
    rrect(ctx, ruleX, textY + b.size * 0.12, ruleW, b.textH - b.size * 0.2, 2);
    ctx.fill();

    ctx.font = b.font;
    ctx.fillStyle = C.ink2;
    ctx.direction = b.rtl ? "rtl" : "ltr";
    ctx.textAlign = b.rtl ? "right" : "left";
    ctx.textBaseline = "alphabetic";
    const tx = b.rtl ? x + maxW - gap : x + gap;
    b.lines.forEach((line, i) => ctx.fillText(line, tx, textY + b.size * 0.82 + i * b.lh));
    ctx.direction = "ltr";
    ctx.textAlign = "left";
  }

  function drawFooter(ctx, F, C, L) {
    const f = L.footer;

    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,.28)";
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 8;
    rrect(ctx, f.qrX, f.qrY, f.qr, f.qr, 14);
    ctx.fillStyle = C.qr;
    ctx.fill();
    ctx.restore();
    drawQr(ctx, L.link, f.qrX, f.qrY, f.qr, C);

    let y = f.textY;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.direction = "ltr";
    ctx.font = f.kickerFont;
    ctx.letterSpacing = `${f.kickerTrack}px`;
    ctx.fillStyle = C.mark;
    ctx.fillText(f.kicker, f.textX, y + F.ctaKicker * 0.9);
    ctx.letterSpacing = "0px";
    y += f.kickerH + f.gap1;

    ctx.font = f.title.font;
    ctx.fillStyle = C.footerInk;
    ctx.fillText(f.title.text, f.textX, y + f.title.size * 0.82);
    y += f.title.h + f.gap2;

    ctx.font = f.body.font;
    ctx.fillStyle = C.footerMuted;
    f.body.lines.forEach((line, i) => ctx.fillText(line, f.textX, y + f.body.size * 0.82 + i * f.body.lh));
    y += f.body.h + f.gap3;

    ctx.font = f.trust.font;
    ctx.fillStyle = C.footerMuted;
    ctx.globalAlpha = 0.82;
    ctx.fillText(f.trust.text, f.textX, y + f.trust.size * 0.82);
    ctx.globalAlpha = 1;
  }

  function drawQr(ctx, link, x, y, size, C) {
    if (!link) return;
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

  function paint(canvas, data, link, format, theme) {
    const F = FORMATS[format];
    const C = THEMES[theme];
    canvas.width = F.w;
    canvas.height = F.h;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, F.w, F.h);
    const L = layoutCard(ctx, data, F, C, link);
    drawDesk(ctx, F, C);
    drawCard(ctx, F, C, L);
    canvas.__vsLayout = L;
    return L;
  }

  /* ── Data / share link ──────────────────────────────────────────── */

  VS.wordImageData = function (w) {
    const ipa = clip(VS.ipaText(w), 80);
    const data = {
      word: VS.cap(clip(w.word, 80)),
      sense: clip(w.sense, 60),
      arabic: clip(w.arabic, 300),
      definition: clip(w.definition, 500),
      example: clip(w.example, 300),
      type: clip(w.type, 30),
      level: clip(w.level, 4),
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
            <h2 id="wordImageTitle">Share this word</h2>
            <p class="hint">A finished card for “${VS.cap(w.word)}”. Word details only — never your sentences or notes.</p>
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
      "600 100px 'Bricolage Grotesque'",
      "700 100px 'Atkinson Hyperlegible Next'",
      "600 100px 'Atkinson Hyperlegible Next'",
      "500 100px 'Atkinson Hyperlegible Next'",
      "400 100px 'Atkinson Hyperlegible Next'",
      "400 100px 'Charis SIL'",
      "italic 400 100px 'Charis SIL'",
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
