/* views/word-image-measure.js — the Card studio's measuring half:
   formats, papers, focus colours, text wrapping and the sheet layout
   (every block measured before it is painted). Split from
   views/word-image.js in the 2026-12-09 reorganization; the drawing
   half is word-image-draw.js and the screen itself stays in
   word-image.js. Loaded lazily with the studio (see app.js LAZY). */
(function () {
  "use strict";
  const { html, icon } = VS;

  const FORMATS = {
    square: {
      w: 1080, h: 1080, ratio: "1 / 1", label: "Square", large: false,
      desk: 44, pad: 62,
      headerMark: 36, headerName: 23, headerGap: 11,
      noteSize: 28, ruleGap: 14, heroGap: 32,
      wordMax: 132, wordMin: 54, wordLines: 3, wordLh: 1.08,
      accentGap: 12, accentMin: 180, accentMax: 880,
      metaSize: 16, metaGap: 14, ipaSize: 22, metaDot: 8,
      levelSize: 16, levelW: 58, levelH: 38,
      senseSize: 44, senseLh: 1.28, senseLines: 2, senseGap: 8,
      heroBodyGap: 34,
      arMax: 88, arLines: 3, arLh: 1.55, arLabelSize: 22,
      defSize: 40, defLines: 4, defLh: 1.4, defLabelSize: 22,
      exSize: 36, exLines: 3, exLh: 1.4, exLabelSize: 22, exQuote: 46,
      bodyGapAr: 28, bodyGapDef: 22, bodyScaleMin: 0.74,
      bodyMax: { 1: 1.36, 2: 1.28, 3: 1.22 },
      footerH: 172, stamp: 172, qr: 136,
      ctaSize: 46, subSize: 17, domainSize: 16,
      ctaGap: 7, subGap: 6, footerTextGap: 32,
      postmark: 46,
    },
    story: {
      w: 1080, h: 1920, ratio: "9 / 16", label: "Story", large: true,
      desk: 52, pad: 80,
      headerMark: 46, headerName: 29, headerGap: 13,
      noteSize: 36, ruleGap: 18, heroGap: 48,
      wordMax: 204, wordMin: 74, wordLines: 4, wordLh: 1.06,
      accentGap: 16, accentMin: 280, accentMax: 960,
      metaSize: 21, metaGap: 18, ipaSize: 28, metaDot: 10,
      levelSize: 20, levelW: 70, levelH: 46,
      senseSize: 68, senseLh: 1.24, senseLines: 2, senseGap: 10,
      heroBodyGap: 42,
      arMax: 126, arLines: 4, arLh: 1.6, arLabelSize: 30,
      defSize: 52, defLines: 6, defLh: 1.4, defLabelSize: 28,
      exSize: 48, exLines: 4, exLh: 1.4, exLabelSize: 28, exQuote: 58,
      bodyGapAr: 44, bodyGapDef: 34, bodyScaleMin: 0.76,
      bodyMax: { 1: 1.75, 2: 1.65, 3: 1.52 },
      footerH: 234, stamp: 234, qr: 186,
      ctaSize: 60, subSize: 21, domainSize: 18,
      ctaGap: 9, subGap: 8, footerTextGap: 48,
      postmark: 68,
    },
  };

  /* A sheet of paper is the material in both themes. Light is warm ivory
     on a linen desk; Night is a dark notebook page under a lamp, with an
     ivory stamp that reads as a real sticker. The theme is deliberately
     quiet: one accent (the marker) does the expressive work. */
  const THEMES = {
    paper: {
      night: false,
      desk: "#d7d1c4",
      deskLight: "rgba(255,255,255,.10)",
      deskDark: "rgba(74,62,40,.12)",
      deskVignette: "rgba(48,39,20,.18)",
      shadow: "rgba(38,30,16,.30)",
      paper: "#fbf7ed",
      paperHigh: "#fffdf6",
      paperLow: "#f4eee0",
      edge: "rgba(40,32,18,.18)",
      laid: "rgba(62,50,30,.020)",
      grainDark: "rgba(62,50,30,.06)",
      grainLight: "rgba(255,255,255,.34)",
      ink: "#1c2433",
      ink2: "#4c5565",
      ink3: "#5a616e",
      labelInk: "#565d6a",
      hair: "#d8cfbd",
      brand: "#2b48d6",
      logoTile: "#2b48d6",
      logoMark: "#ffe066",
      logoOn: "#ffffff",
      postmark: "rgba(40,48,62,.50)",
      stamp: "#fffdf6",
      stampEdge: "rgba(28,36,51,.20)",
      qrInk: "#141b2d",
    },
    night: {
      night: true,
      desk: "#0b0f17",
      deskLight: "rgba(255,255,255,.025)",
      deskDark: "rgba(0,0,0,.22)",
      deskVignette: "rgba(0,0,0,.38)",
      shadow: "rgba(0,0,0,.55)",
      paper: "#1b2230",
      paperHigh: "#202838",
      paperLow: "#161c29",
      edge: "rgba(0,0,0,.46)",
      laid: "rgba(238,233,220,.022)",
      grainDark: "rgba(0,0,0,.10)",
      grainLight: "rgba(255,255,255,.045)",
      ink: "#f1ecdf",
      ink2: "#c6ccd8",
      ink3: "#9aa2b1",
      labelInk: "#aeb6c4",
      hair: "#384254",
      brand: "#9aabff",
      logoTile: "#3d5bf0",
      logoMark: "#ffe066",
      logoOn: "#ffffff",
      postmark: "rgba(226,231,241,.43)",
      stamp: "#f2ecdc",
      stampEdge: "rgba(0,0,0,.24)",
      qrInk: "#10151f",
    },
  };

  const ACCENTS = {
    highlighter: { paper: "#f5d94f", night: "#f7d76b" },
    ink: { paper: "#0f5fc8", night: "#9aabff" },
  };

  /* Instrument Serif is the written word: a broad-nib hand with the
     elegance of a book plate. Newsreader is the reading voice — the
     definition, the sense, the labels and the example. Caveat writes
     only the two asides a person would add by hand; Aref Ruqaa writes
     the Arabic; Bricolage is the printed wordmark; Atkinson is kept for
     the rubber postmark. */
  const FACE = {
    written: "'Instrument Serif', 'Newsreader', 'Charis SIL', Georgia, serif",
    body: "'Newsreader', 'Charis SIL', 'Doulos SIL', Georgia, serif",
    hand: "'Caveat', 'Instrument Serif', 'Charis SIL', cursive",
    arabic: "'Aref Ruqaa', 'IBM Plex Sans Arabic', 'Segoe UI', Tahoma, sans-serif",
    label: "'Newsreader', 'Charis SIL', Georgia, serif",
    ipa: "'Charis SIL', 'Doulos SIL', 'Noto Serif', Georgia, serif",
    display: "'Bricolage Grotesque', 'Atkinson Hyperlegible Next', 'Segoe UI', system-ui, sans-serif",
    mark: "'Atkinson Hyperlegible Next', 'Atkinson Hyperlegible', 'Segoe UI', system-ui, sans-serif",
  };

  const px = (n) => Math.round(n * 100) / 100;
  const clip = (v, n) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, n);

  /* Aref Ruqaa is a pen hand: dense harakat stack into a knot above a
     word, the way a hurried note would not write them. The image is a
     note, so it sets the bare consonants; the app keeps every vowel and
     the QR payload still carries the exact entry. */
  const bareArabic = (v) => String(v == null ? "" : v)
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  /* Direction follows the letters that carry the sentence, not the
     first Arabic word inside an English example. A field is RTL only
     when Arabic letters outnumber Latin ones, so "I said مرحبا" keeps
     its LTR reading while a pure translation is set RTL. */
  const ARABIC_RE = /[\u0590-\u08FF]/;
  const rtl = (t) => {
    const s = String(t || "");
    let ar = 0;
    let la = 0;
    for (const ch of s) {
      if (ARABIC_RE.test(ch)) ar++;
      else if (/[A-Za-z]/.test(ch)) la++;
    }
    if (ar || la) return ar > la;
    return !!(VS.ui && VS.ui.textDir && VS.ui.textDir(s) === "rtl");
  };

  /* Typographic baseline inside a line box, from the font's own
     metrics. Centring the ink this way keeps one-line headings and
     multi-line paragraphs on the same optical rhythm. */
  function baseline(ctx, size, lh) {
    const m = ctx.measureText("Hxgy");
    const a = m.fontBoundingBoxAscent;
    const d = m.fontBoundingBoxDescent;
    if (a && d != null) return (lh - (a + d)) / 2 + a;
    return lh ? lh * 0.5 + size * 0.34 : size * 0.86;
  }
  const WEAK_BREAK = new Set(["a", "an", "the", "and", "or", "but", "for", "of", "to", "in", "on", "at", "by", "with", "without", "from", "as", "until", "than", "that", "this", "these", "those", "is", "are", "was", "were", "be", "been", "being", "it", "its", "his", "her", "their", "our", "your", "my"]);
  const WEAK_START = new Set(["and", "or", "but", "nor", "yet", "so"]);

  /* A stable grain: the same note must look the same on every redraw,
     and paper noise must never flicker when the learner changes theme. */
  function rng(seed) {
    let s = seed;
    return function () {
      s |= 0; s = s + 0x6D2B79F5 | 0;
      let t = Math.imul(s ^ s >>> 15, 1 | s);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function themeColors(theme, accent) {
    const base = THEMES[theme] || THEMES.paper;
    const chosen = ACCENTS[accent] || ACCENTS.highlighter;
    return Object.assign({}, base, { accent: chosen[theme] || chosen.paper, accentName: accent });
  }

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

  /* A single word on the last line is a widow, and a note should not
     end on one. Borrow the last word of the previous line when it fits;
     the line count never changes, the paragraph just ends with weight. */
  function keepLastLine(ctx, lines, maxW) {
    if (lines.length < 2) return lines;
    const last = lines[lines.length - 1];
    if (last.includes(" ")) return lines;
    const prev = lines[lines.length - 2].split(" ");
    if (prev.length < 2) return lines;
    const moved = prev[prev.length - 1] + " " + last;
    if (ctx.measureText(moved).width > maxW) return lines;
    prev.pop();
    return lines.slice(0, -2).concat([prev.join(" "), moved]);
  }

  /* ── Measurement ───────────────────────────────────────────────── */

  function wordOptions(ctx, text, F, maxW, maxH) {
    const out = [];
    const track = (size) => px(-0.013 * size);
    const metrics = (lines, size, lh) => {
      const base = baseline(ctx, size, lh);
      const last = ctx.measureText(lines[lines.length - 1] || "");
      const inkDescent = Math.max(0, last.actualBoundingBoxDescent || 0);
      return {
        baseline: base,
        inkDescent,
        h: base + (lines.length - 1) * lh + inkDescent + F.accentGap,
      };
    };
    for (let size = F.wordMax; size >= F.wordMin; size -= 2) {
      ctx.font = `italic 400 ${size}px ${FACE.written}`;
      ctx.letterSpacing = `${track(size)}px`;
      const lines = wrap(ctx, text, maxW);
      const widths = lines.map((l) => ctx.measureText(l).width);
      const lh = size * F.wordLh;
      const m = metrics(lines, size, lh);
      if (lines.length <= F.wordLines
        && Math.max(...widths, 0) <= maxW + 0.5
        && m.h <= maxH + 0.5) {
        out.push({ size, lines, widths, lh, ...m });
      }
    }
    ctx.letterSpacing = "0px";

    if (!out.length) {
      const size = F.wordMin;
      ctx.font = `italic 400 ${size}px ${FACE.written}`;
      ctx.letterSpacing = `${track(size)}px`;
      const lines = clampLines(ctx, wrap(ctx, text, maxW), F.wordLines, maxW);
      const widths = lines.map((l) => ctx.measureText(l).width);
      const lh = size * F.wordLh;
      const m = metrics(lines, size, lh);
      ctx.letterSpacing = "0px";
      out.push({ size, lines, widths, lh, ...m });
    }
    return out;
  }

  function chooseWord(ctx, text, F, maxW, maxH) {
    /* Options run from largest to smallest. A long phrase gains
       presence from the largest setting that fits, but not at the cost
       of a stub line or a broken two-word phrase. */
    const options = wordOptions(ctx, text, F, maxW, maxH);
    const fits = options.filter((o) => o.h <= maxH + 0.5);
    if (!fits.length) return options[options.length - 1];

    const words = String(text || "").trim().split(/\s+/).filter(Boolean).length;
    if (words <= 2) {
      const oneLine = fits.find((o) => o.lines.length === 1);
      if (oneLine) return oneLine;
    }
    if (words === 1) {
      const minLines = Math.min(...fits.map((o) => o.lines.length));
      return fits.find((o) => o.lines.length === minLines) || fits[0];
    }

    /* A line carrying less than half the measure reads as a stub:
       "Take something for granted" should stay on two lines rather
       than earn a third that holds only "for" or "granted". */
    const roomy = fits.filter((o) => o.lines.length === 1
      || Math.min(...o.widths) >= maxW * 0.42);
    return (roomy.length ? roomy : fits)[0];
  }

  function measureLines(ctx, text, maxW, size, lh, maxLines, font, weight) {
    if (!text) return null;
    const dir = rtl(text);
    const useFont = dir ? FACE.arabic : font;
    const useWeight = dir ? 400 : weight;
    let s = dir ? size * 1.06 : size;
    let fontSpec = `${useWeight} ${s}px ${useFont}`;
    ctx.font = fontSpec;
    let raw = wrap(ctx, text, maxW);
    let lines = clampLines(ctx, raw, maxLines, maxW);
    const clipped = raw.length > maxLines;
    if (!clipped && !raw.some((l) => /-$/.test(l))) lines = keepLastLine(ctx, lines, maxW);

    /* A three-line paragraph whose opening line is half empty reads
       as a broken rag. A setting a few percent smaller often lets the
       first line carry its full share, so try that before accepting. */
    if (!dir && maxLines >= 3 && lines.length === 3 && !raw.some((l) => /-$/.test(l))) {
      if (ctx.measureText(lines[0]).width < maxW * 0.55) {
        for (const k of [0.96, 0.92, 0.88]) {
          const s2 = Math.round(s * k * 100) / 100;
          const f2 = `${useWeight} ${s2}px ${useFont}`;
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
    const lhPx = s * lh;
    const base = baseline(ctx, s, lhPx);
    return { text, lines, size: s, lh: lhPx, baseline: base, h: lines.length * lhPx, font: fontSpec, rtl: dir, clipped };
  }

  function measureMeta(ctx, data, F, maxW) {
    const parts = [];
    if (data.type) parts.push({ kind: "type", text: clip(data.type, 24).toLowerCase() });
    if (data.ipa) parts.push({ kind: "ipa", text: clip(data.ipa, 64) });
    if (!parts.length) return null;

    const measure = (list) => {
      let total = 0;
      list.forEach((p, i) => {
        if (p.kind === "type") {
          p.font = `400 ${F.metaSize + 2}px ${FACE.body}`;
          ctx.font = p.font;
          ctx.letterSpacing = `${px(0.045 * F.metaSize)}px`;
          p.w = ctx.measureText(p.text).width;
        } else {
          p.font = `400 ${F.ipaSize}px ${FACE.ipa}`;
          ctx.font = p.font;
          ctx.letterSpacing = "0px";
          p.w = ctx.measureText(p.text).width;
        }
        if (i) total += F.metaDot * 2;
        total += p.w;
      });
      ctx.letterSpacing = "0px";
      return total;
    };

    let list = parts.slice();
    let total = measure(list);
    if (total > maxW && list.length > 1) {
      list = [list[0]];
      total = measure(list);
    }
    if (!list.length) return null;

    let x = 0;
    list.forEach((p, i) => {
      if (i) x += F.metaDot * 2;
      p.x = x;
      x += p.w;
    });
    const h = Math.max(F.metaSize * 1.45, F.ipaSize * 1.3);
    return { parts: list, w: total, h, dot: "·", dotGap: F.metaDot };
  }

  function measureArabic(ctx, text, maxW, F, scale) {
    const label = "in Arabic";
    const note = bareArabic(text);
    const labelSize = F.arLabelSize;
    const labelFont = `italic 400 ${labelSize}px ${FACE.label}`;
    ctx.font = labelFont;
    const labelW = ctx.measureText(label).width;
    const labelGapX = Math.round(labelSize * 1.5);
    /* The label is a margin note on the same line as the word, not a
       heading above it: the Arabic keeps the right edge, the English
       label keeps the left one, and the row belongs to both. */
    const textMaxW = Math.max(Math.round(maxW * 0.5), maxW - labelW - labelGapX);

    let size = F.arMax * scale;
    let raw = [];
    for (; size >= F.arMax * scale * 0.68; size -= 1) {
      ctx.font = `400 ${size}px ${FACE.arabic}`;
      raw = wrap(ctx, note, textMaxW);
      if (raw.length <= F.arLines) break;
    }
    ctx.font = `400 ${size}px ${FACE.arabic}`;
    if (!raw.length) raw = wrap(ctx, note, textMaxW);

    const clipped = raw.length > F.arLines;
    const lines = clampLines(ctx, raw, F.arLines, textMaxW);
    const lh = size * F.arLh;
    let ascent = 0;
    let descent = 0;
    lines.forEach((line) => {
      const m = ctx.measureText(line);
      ascent = Math.max(ascent, m.actualBoundingBoxAscent || size * 0.78);
      descent = Math.max(descent, m.actualBoundingBoxDescent || size * 0.22);
    });
    /* Measure the ink, not the line boxes: Arabic diacritics sit far
       above the nominal line height. */
    const textH = ascent + descent + Math.max(0, lines.length - 1) * lh;
    return {
      text, lines, size, lh, ascent, descent, textH,
      label, labelSize, labelW, labelGapX,
      textTop: 0,
      h: textH,
      textMaxW, clipped, rtl: true, inlineLabel: true,
    };
  }

  function attachLabel(block, label, labelSize) {
    if (!block) return block;
    const labelH = Math.round(labelSize * 1.35);
    const labelGap = Math.round(labelSize * 0.5);
    block.label = label;
    block.labelSize = labelSize;
    block.labelH = labelH;
    block.labelGap = labelGap;
    block.textTop = labelH + labelGap;
    block.textH = block.h;
    block.h = block.textTop + block.h;
    return block;
  }

  /* ── Layout: one sheet, a written hero, a reading body, a stamped close ── */

  function contentBox(F) {
    const inset = F.desk + F.pad;
    return {
      x: inset, y: inset,
      w: F.w - inset * 2, h: F.h - inset * 2,
      right: F.w - inset, bottom: F.h - inset,
    };
  }

  function layoutHeader(ctx, data, F) {
    const box = contentBox(F);
    const brandH = Math.max(F.headerMark, F.headerName * 1.3);
    const ruleY = box.y + brandH + F.ruleGap;
    const heroY = ruleY + F.heroGap;
    return { box, brandH, brandY: box.y, ruleY, heroY };
  }

  function layoutHero(ctx, data, F, box, heroY, footerY) {
    const empty = !data.arabic && !data.definition && !data.example;
    const room = Math.max(0, footerY - heroY - (empty ? 54 : 96));
    const cap = F.wordMax * F.wordLh + F.accentGap;
    const maxWordH = Math.max(
      F.wordMin * F.wordLh + F.accentGap,
      Math.min(cap, room * (empty ? 0.7 : 0.46)),
    );
    const word = chooseWord(ctx, data.word, F, box.w, maxWordH);
    const sense = data.sense
      ? measureLines(ctx, data.sense, box.w, F.senseSize, F.senseLh, F.senseLines, FACE.written, "italic 400")
      : null;
    const levelText = data.level ? clip(data.level, 4).toUpperCase() : "";
    const levelW = levelText ? F.levelW : 0;
    const meta = measureMeta(ctx, data, F, box.w - (levelW ? levelW + 28 : 0));
    const senseH = sense ? F.senseGap + sense.h : 0;
    const metaH = meta ? F.metaGap + meta.h : (levelW ? F.metaGap + F.levelH : 0);
    const h = word.h + senseH + metaH;

    const top = heroY;
    const wordY = top;
    const senseY = wordY + word.h + (sense ? F.senseGap : 0);
    const metaY = wordY + word.h + senseH + (meta || levelW ? F.metaGap : 0);
    /* The level sits at the end of the facts line, circled by hand, not
       pushed to the far edge of the sheet. */
    const levelX = box.x + (meta ? meta.w + F.levelSize * 1.5 : 0);
    return { word, sense, meta, levelText, levelW, levelX, levelH: F.levelH, h, top, wordY, senseY, metaY };
  }

  function measureBody(ctx, data, F, scale, includeExample) {
    const box = contentBox(F);
    const ar = data.arabic ? measureArabic(ctx, data.arabic, box.w, F, scale) : null;
    const measureW = Math.round(box.w);
    const def = attachLabel(
      data.definition
        ? measureLines(ctx, data.definition, measureW, F.defSize * scale, F.defLh, F.defLines, FACE.body, 400)
        : null,
      "the meaning", F.defLabelSize || F.exLabelSize,
    );

    let ex = null;
    if (includeExample && data.example) {
      const quote = F.exQuote * scale;
      const quoteFont = `italic 400 ${Math.round(quote)}px ${FACE.body}`;
      ctx.font = quoteFont;
      const quoteW = ctx.measureText("“").width;
      const sample = String(data.example).trim();
      const quoted = /^[“"']/.test(sample) || /[”"']$/.test(sample);
      /* The opening quote hangs in the margin; the closing one is
         measured with the last line, so it can never be orphaned. */
      const closeW = quoted || rtl(sample) ? 0 : ctx.measureText("”").width + quote * 0.02;
      ex = measureLines(ctx, data.example, measureW - closeW, F.exSize * scale, F.exLh, F.exLines, FACE.body, "italic 400");
      if (ex) {
        ex.quote = quoted || rtl(sample) ? 0 : quote;
        ex.quoteW = quoteW;
        ex.quoteClose = !quoted && !rtl(sample);
        attachLabel(ex, "as in", F.exLabelSize);
      }
    }

    const blocks = [];
    if (ar) blocks.push({ kind: "ar", ...ar });
    if (def) blocks.push({ kind: "def", ...def });
    if (ex) blocks.push({ kind: "ex", ...ex });
    const gaps = [];
    for (let i = 0; i < blocks.length - 1; i++) {
      gaps.push(blocks[i].kind === "ar" ? F.bodyGapAr * scale : F.bodyGapDef * scale);
    }
    const h = blocks.reduce((n, b) => n + b.h, 0) + gaps.reduce((n, g) => n + g, 0);
    return { scale, ar, def, ex, blocks, gaps, h };
  }

  function layoutBody(ctx, data, F, available, includeExample) {
    const count = (data.arabic ? 1 : 0) + (data.definition ? 1 : 0) + (includeExample && data.example ? 1 : 0);
    /* Story is a page, not a taller Square: when the sheet has room,
       the body is allowed to grow until it fills it, instead of leaving
       a quiet void above the closing. */
    const maxScale = (F.bodyMax && F.bodyMax[count]) || (F.bodyMax && F.bodyMax[3]) || 1.1;
    /* The sense is the deck under the headword. The body may grow to fill
       a tall sheet, but it never grows past the line that introduces it. */
    const senseCap = data.sense ? (F.senseSize / F.defSize) : maxScale;
    const bodyCap = Math.min(maxScale, senseCap);
    let best = null;
    let smallest = null;
    for (let scale = bodyCap; scale >= F.bodyScaleMin - 0.001; scale -= 0.04) {
      const cand = measureBody(ctx, data, F, scale, includeExample);
      smallest = cand;
      const clipped = [cand.ar, cand.def, cand.ex].some((b) => b && b.clipped);
      if (clipped) continue;
      best = cand;
      if (cand.h <= available + 0.5) break;
    }
    if (!best) best = smallest || measureBody(ctx, data, F, F.bodyScaleMin, includeExample);

    if (best.h > available + 0.5 && includeExample) {
      return layoutBody(ctx, data, F, available, false);
    }

    if (best.h > available + 0.5) {
      /* Even the smallest setting is too tall. Keep the whole meaning
         rather than an ellipsis: one fewer line of Arabic and English. */
      const scale = F.bodyScaleMin;
      const box = contentBox(F);
      const ar = data.arabic
        ? measureArabic(ctx, data.arabic, box.w, { ...F, arLines: Math.max(1, F.arLines - 1) }, scale)
        : null;
      const def = attachLabel(
        data.definition
          ? measureLines(ctx, data.definition, Math.round(box.w), F.defSize * scale, F.defLh, Math.max(1, F.defLines - 1), FACE.body, 400)
          : null,
        "the meaning", F.defLabelSize || F.exLabelSize,
      );
      const blocks = [];
      if (ar) blocks.push({ kind: "ar", ...ar });
      if (def) blocks.push({ kind: "def", ...def });
      const gaps = blocks.length > 1 ? [F.bodyGapAr * scale] : [];
      best = {
        scale, ar, def, ex: null, blocks, gaps,
        h: blocks.reduce((n, b) => n + b.h, 0) + gaps.reduce((n, g) => n + g, 0),
      };
    }

    best.offset = 0;
    return best;
  }

  function layoutFooter(ctx, F) {
    const box = contentBox(F);
    const stamp = F.stamp;
    const sx = box.right - stamp;
    const sy = box.bottom - stamp;
    /* The postmark sits in the gutter between the closing and the
       stamp, never over a module. It is the second half of the mailing
       idea: the stamp carries the code, the postmark carries the day. */
    const pmR = F.postmark;
    const pmX = sx - pmR - (F.large ? 16 : 10);
    const pmY = sy + stamp * 0.5;
    const textW = Math.min(
      sx - box.x - F.footerTextGap,
      (pmX - pmR) - box.x - (F.large ? 26 : 20),
    );

    const ctaText = "Keep this word.";
    let ctaSize = F.ctaSize;
    let ctaFont = `600 ${ctaSize}px ${FACE.hand}`;
    ctx.font = ctaFont;
    while (ctaSize > F.ctaSize * 0.8 && ctx.measureText(ctaText).width > textW) {
      ctaSize -= 1;
      ctaFont = `600 ${ctaSize}px ${FACE.hand}`;
      ctx.font = ctaFont;
    }
    const ctaH = ctaSize * 1.08;
    const cta = { text: ctaText, size: ctaSize, h: ctaH, font: ctaFont, w: ctx.measureText(ctaText).width };

    const sub1 = "Scan the stamp to keep it.";
    let subSize = F.subSize;
    ctx.font = `400 ${subSize}px ${FACE.body}`;
    const longSub = ctx.measureText(sub1).width;
    if (longSub > textW) subSize = Math.max(11, Math.floor(subSize * textW / longSub));
    const subFont = `400 ${subSize}px ${FACE.body}`;
    const subLh = subSize * 1.4;
    const domainText = "vocabstudy.nagdista.com";
    const domainFont = `400 ${F.domainSize}px ${FACE.body}`;
    const domainH = F.domainSize * 1.35;

    const blockH = ctaH + F.ctaGap + subLh + F.subGap + domainH;
    const top = box.bottom - blockH;

    ctx.font = ctaFont;
    const ctaBase = top + baseline(ctx, ctaSize, ctaH);
    ctx.font = subFont;
    const sub1Top = top + ctaH + F.ctaGap;
    const sub1Base = sub1Top + baseline(ctx, subSize, subLh);
    const domainBase = box.bottom - (domainH - F.domainSize) / 2;

    return {
      stamp, sx, sy, stampTop: sy, textX: box.x, textW,
      cta, ctaBase, sub1, subSize, subFont, subLh, sub1Base,
      domainText, domainFont, domainBase,
      pmX, pmY, pmR,
    };
  }

  function layoutCard(ctx, data, F, link) {
    const box = contentBox(F);
    const header = layoutHeader(ctx, data, F);
    const footer = layoutFooter(ctx, F);
    const hero = layoutHero(ctx, data, F, box, header.heroY, footer.sy - (F.large ? 40 : 24));
    const baseTop = hero.top + hero.h + F.heroBodyGap;
    const footTop = footer.sy - (F.large ? 30 : 18);
    const available = Math.max(0, footTop - baseTop);
    const body = layoutBody(ctx, data, F, available, true);
    const blocks = body.blocks.length;
    const joined = body.gaps.length;

    /* The paper is a page, not a column: the spare height is shared
       between the space after the word and the space between the
       voices, so a short note opens up instead of dropping one hole
       above the closing. */
    const free = Math.max(0, available - body.h);
    const capAfter = F.large ? 430 : 64;
    const capBetween = F.large ? 280 : 40;
    const extraHero = blocks ? Math.min(free * 0.52, capAfter) : 0;
    const extraBetween = joined ? Math.min(free * 0.4, capBetween) : 0;
    const perGap = joined ? extraBetween / joined : 0;

    if (!blocks) {
      /* Only a word: let the hero sit in the optical middle instead of
         hanging from the rule with the whole page empty below it. */
      const emptyRoom = Math.max(0, footTop - (hero.top + hero.h));
      const shift = Math.min(emptyRoom * 0.42, F.large ? 430 : 138);
      hero.top += shift;
      hero.wordY += shift;
      hero.senseY += shift;
      hero.metaY += shift;
    }

    const bodyTop = hero.top + hero.h + F.heroBodyGap + extraHero;
    let y = bodyTop;
    body.blocks.forEach((b, i) => {
      b.y = y;
      y += b.h;
      if (i < body.blocks.length - 1) y += (body.gaps[i] || 0) + perGap;
    });

    return { w: F.w, h: F.h, box, header, hero, body, bodyTop, footer, link, available, free, extraHero };
  }

  VS.wordImageLayout = { FORMATS, THEMES, ACCENTS, FACE, px, clip, baseline, rng, rrect, themeColors, layoutCard };
})();
