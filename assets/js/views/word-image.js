/* views/word-image.js — the Card studio: a word written on a sheet of paper.
   ------------------------------------------------------------------
   `Card image` in the word card opens `#/image?id=…`, a real screen with a
   large preview and room for more than two choices. The card is still the
   Study Desk's paper note, not a poster: a warm sheet with a torn edge,
   the headword written in Instrument Serif, the Arabic in Aref Ruqaa, and
   Caveat only where a person would actually write by hand. The one colour
   is the highlighter mark under the word (or ink blue, if the learner
   picks it); the logo and the QR keep the app's own blue and ink.

   Two shapes (Square 1080×1080, Story 1080×1920), two papers (Daylight,
   Lamplight) and two focus colours. The preview is a 1× canvas; the file
   is painted again at 2× (2160px wide) so it survives a feed, a print or
   a projector.

   Every block is measured before it is painted, so a long word, long
   Arabic, a long definition or a missing field never crosses another.
   Only dictionary fields appear on the image: word, sense, IPA, type,
   level, Arabic, definition, example. Never context, notes, tags, memory,
   or learner sentences — images leave the app.

   The QR carries the whole dictionary entry — word, sense, type, IPA,
   level, Arabic, definition, example — as the same compact VS.share link
   the Share screen uses, so scanning opens the word ready to add.
   ------------------------------------------------------------------ */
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

  /* The app mark, without its blue tile: an ivory V over the yellow
     highlighter. It reads on the navy field and in print. */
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
    const r = rng(91);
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
    const r = rng(seed);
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
    const r = rng(seed + 7);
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
    const r = rng(1201);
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

    const r = rng(4127);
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
    const r = rng(seed);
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
    ctx.font = `italic 400 ${b.labelSize}px ${FACE.label}`;
    ctx.letterSpacing = `${px(0.015 * b.labelSize)}px`;
    ctx.fillStyle = C.ink2;
    ctx.globalAlpha = C.night ? 0.88 : 0.92;
    ctx.textAlign = align === "right" ? "right" : "left";
    ctx.textBaseline = "alphabetic";
    ctx.direction = "ltr";
    const y = atBaseline == null
      ? b.y + baseline(ctx, b.labelSize, b.labelH)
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
    ctx.font = `400 ${F.levelSize}px ${FACE.body}`;
    ctx.letterSpacing = `${px(0.06 * F.levelSize)}px`;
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
    rrect(ctx, 0, 0, 32, 32, 8);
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
    ctx.font = `700 ${F.headerName}px ${FACE.display}`;
    ctx.letterSpacing = `${px(-0.015 * F.headerName)}px`;
    const brandLh = F.headerName * 1.2;
    ctx.fillText("VocabStudy", box.x + F.headerMark + F.headerGap,
      h.brandY + (h.brandH - brandLh) / 2 + baseline(ctx, F.headerName, brandLh));
    ctx.letterSpacing = "0px";

    ctx.font = `500 ${F.noteSize}px ${FACE.hand}`;
    ctx.fillStyle = C.ink2;
    ctx.textAlign = "right";
    const noteLh = F.noteSize * 1.2;
    ctx.fillText("a word for you", box.right,
      h.brandY + (h.brandH - noteLh) / 2 + baseline(ctx, F.noteSize, noteLh));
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
    ctx.font = `italic 400 ${word.size}px ${FACE.written}`;
    ctx.letterSpacing = `${px(-0.013 * word.size)}px`;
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
        ctx.letterSpacing = p.kind === "type" ? `${px(0.045 * F.metaSize)}px` : "0px";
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

    ctx.font = `400 ${b.size}px ${FACE.arabic}`;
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
      ctx.font = `italic 400 ${Math.round(b.quote)}px ${FACE.body}`;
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
      ctx.font = `italic 400 ${Math.round(b.quote)}px ${FACE.body}`;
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

    ctx.font = `600 ${Math.round(r * 0.16)}px ${FACE.mark}`;
    ctx.letterSpacing = `${px(r * 0.01)}px`;
    arcText(ctx, "VOCABSTUDY", r * 0.90, -Math.PI / 2, r * 0.16);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `600 ${Math.round(r * 0.34)}px ${FACE.mark}`;
    ctx.letterSpacing = `${px(-0.01 * r * 0.34)}px`;
    ctx.fillText(day, 0, -r * 0.04);

    ctx.globalAlpha = 0.9;
    ctx.font = `400 ${Math.round(r * 0.24)}px ${FACE.mark}`;
    ctx.letterSpacing = `${px(0.08 * r * 0.24)}px`;
    ctx.fillText(year, 0, r * 0.26);

    ctx.globalAlpha = 0.82;
    ctx.font = `600 ${Math.round(r * 0.115)}px ${FACE.mark}`;
    ctx.letterSpacing = `${px(0.1 * r * 0.115)}px`;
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
    const base = FORMATS[format] || FORMATS.square;
    const F = Object.assign({}, base, { scale: scale || 1 });
    const C = themeColors(theme, accent);
    canvas.width = Math.round(F.w * F.scale);
    canvas.height = Math.round(F.h * F.scale);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(F.scale, 0, 0, F.scale, 0, 0);
    ctx.clearRect(0, 0, F.w, F.h);

    drawGround(ctx, F, C);
    drawPaper(ctx, F, C);

    const L = layoutCard(ctx, data, F, link);
    drawHeader(ctx, F, C, L);
    drawHero(ctx, F, C, L);
    drawBody(ctx, F, C, L);
    drawFooter(ctx, F, C, L);
    canvas.__vsLayout = L;
    return L;
  }

  /* ── Data / share link ──────────────────────────────────────────── */

  VS.wordImageData = function (w) {
    const ipa = clip(VS.ipaText(w), 80);
    const data = {
      word: clip(w.word, 80),
      sense: clip(w.sense, 60),
      arabic: clip(w.arabic, 400),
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
    /* The QR opens the word ready to add. It carries the whole
       dictionary entry, including the example: a learner who scans it
       gets the same page the picture shows. The share encoder clips
       each field at its own generous limit, never mid-word here. */
    const word = {
      word: data.word,
      sense: data.sense,
      arabic: data.arabic,
      definition: data.definition,
      example: data.example,
      type: data.type,
      level: data.level,
      ipa: data.ipa,
    };
    return shareUrl(await VS.share.encode({
      title: "", from: "", note: "", keys: "adepli", words: [word],
    }));
  }

  /* ════════════════════════════ STUDIO ═════════════════════════════ */

  const REMEMBER = { format: "square", theme: "paper", accent: "highlighter" };
  const THEME_NAME = { paper: "Daylight", night: "Lamplight" };
  const ACCENT_NAME = { highlighter: "Highlighter", ink: "Ink" };

  let s = null;             // the screen's state
  let root = null;          // the mounted page
  let statusTimer = 0;
  let exportBlob = null;
  let dockObserver = null;
  let exportKey = "";
  let exportState = "idle"; // idle | working | ready | error
  let exportPromise = null;
  let exportPromiseKey = "";
  let lastFocus = null;
  let fonts = null;

  function fresh(id) {
    const w = id ? VS.byId[id] : null;
    return {
      id, w,
      data: w ? VS.wordImageData(w) : null,
      format: REMEMBER.format, theme: REMEMBER.theme, accent: REMEMBER.accent,
      link: "", ready: false, painted: false, error: "", token: 0,
    };
  }

  function fontsReady() {
    if (fonts) return fonts;
    const arabic = "مرحبا بالعالم";
    const ipa = "əˈraɪv ʃ θ ð ŋ";
    const list = [
      ["400 100px 'Instrument Serif'", "Early serendipity"],
      ["italic 400 100px 'Instrument Serif'", "Early serendipity"],
      ["400 100px 'Newsreader'", "the meaning"],
      ["italic 400 100px 'Newsreader'", "a happy accident"],
      ["400 100px 'Newsreader'", ipa],
      ["400 100px 'Charis SIL'", ipa],
      ["italic 400 100px 'Charis SIL'", "as in"],
      ["500 100px 'Caveat'", "a word for you"],
      ["600 100px 'Caveat'", "Keep this word."],
      ["700 100px 'Bricolage Grotesque'", "VocabStudy"],
      ["400 100px 'Atkinson Hyperlegible Next'", "VocabStudy"],
      ["600 100px 'Atkinson Hyperlegible Next'", "VocabStudy"],
      ["400 100px 'Aref Ruqaa'", arabic],
      ["500 100px 'IBM Plex Sans Arabic'", arabic],
      ["400 100px 'IBM Plex Sans Arabic'", arabic],
    ];
    fonts = Promise.all([document.fonts.ready].concat(list.map(([face, text]) => document.fonts.load(face, text).catch(() => null))));
    return fonts;
  }

  async function prepare() {
    const st = s;
    if (!st || !st.data) return;
    const token = ++st.token;
    try {
      await fontsReady();
      await VS.loadScript("assets/vendor/qrcode.js", "qrcode");
      const link = await makeLink(st.data);
      if (s !== st || st.token !== token) return;
      st.link = link;
      st.ready = true;
      st.error = "";
      paintPreview();
      setStatus("Preview ready.");
    } catch (err) {
      if (s !== st || st.token !== token) return;
      st.ready = false;
      st.error = (err && err.message) || "The card couldn't be drawn. Reload the app and try again.";
      showError();
    }
  }

  function currentKey() {
    return s ? [s.format, s.theme, s.accent, s.link].join("|") : "";
  }

  function stageEl(sel) {
    return root ? root.querySelector(sel) : null;
  }

  /* On a phone the download bar belongs to the preview, not to the
     options. It waits until the print has left the screen, so it never
     covers the first choices; once the learner is among the options it
     stays within the thumb's reach. */
  function watchDock() {
    if (dockObserver) { dockObserver.disconnect(); dockObserver = null; }
    const stage = stageEl(".studio-stage");
    const actions = stageEl(".studio-actions");
    const page = stage && stage.closest(".studio-page");
    if (!page) return;
    page.classList.remove("is-dock-ready");
    if (!stage || !("IntersectionObserver" in window)) return;
    let pastPreview = false;
    let actionsSeen = false;
    const update = () => page.classList.toggle("is-dock-ready", pastPreview && !actionsSeen);
    dockObserver = new IntersectionObserver((entries) => {
      pastPreview = !entries[entries.length - 1].isIntersecting;
      update();
    }, { rootMargin: "-40% 0px 0px 0px", threshold: 0 });
    dockObserver.observe(stage);
    if (actions) {
      const actionsObserver = new IntersectionObserver((entries) => {
        actionsSeen = entries[entries.length - 1].isIntersecting;
        update();
      }, { threshold: 0.01 });
      actionsObserver.observe(actions);
      const stageObserver = dockObserver;
      dockObserver = {
        disconnect() { stageObserver.disconnect(); actionsObserver.disconnect(); },
      };
    }
  }

  function syncControls() {
    if (!root || !s) return;
    const F = FORMATS[s.format] || FORMATS.square;
    root.querySelectorAll('[data-action="studio-format"]').forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.value === s.format));
    });
    root.querySelectorAll('[data-action="studio-theme"]').forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.value === s.theme));
    });
    root.querySelectorAll('[data-action="studio-accent"]').forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.value === s.accent));
    });
    const size = stageEl("[data-studio-size]");
    if (size) size.textContent = `${F.w} × ${F.h}`;
    const summary = stageEl("[data-studio-summary]");
    if (summary) {
      summary.textContent = `${F.label} · ${THEME_NAME[s.theme]} · ${ACCENT_NAME[s.accent]}`;
    }
    const frame = stageEl(".studio-frame");
    if (frame) {
      frame.style.setProperty("--studio-ratio", F.ratio);
      frame.style.setProperty("--studio-ar", String(F.w / F.h));
      frame.style.setProperty("--studio-w", String(F.w));
      frame.style.setProperty("--studio-h", String(F.h));
    }
  }

  /* The two doors stay shut until the sheet is written. A disabled
     download that says why is kinder than a live button that can only
     answer with a toast. */
  function syncActions() {
    if (!root || !s) return;
    const ready = !!(s.ready && s.link);
    root.querySelectorAll('[data-action="studio-download"], [data-action="studio-share"]').forEach((b) => {
      b.disabled = !ready;
      b.setAttribute("aria-busy", String(!ready && !s.error));
    });
    root.querySelectorAll("[data-studio-download-label]").forEach((el) => {
      el.textContent = ready || s.error ? "Download PNG" : "Writing the note…";
    });
    root.querySelectorAll("[data-studio-share-label]").forEach((el) => {
      el.textContent = ready || s.error ? "Share image" : "Preparing…";
    });
  }

  function paintPreview() {
    if (!root || !s || !s.link) return;
    const canvas = stageEl(".studio-canvas");
    const stage = stageEl(".studio-stage");
    if (!canvas || !stage) return;
    const repaint = s.painted;
    paint(canvas, s.data, s.link, s.format, s.theme, s.accent, 1);
    if (repaint) {
      canvas.classList.remove("is-repainting");
      void canvas.offsetWidth;
      canvas.classList.add("is-repainting");
    }
    s.painted = true;
    canvas.setAttribute("aria-label",
      `Card for “${s.data.word}”, ${FORMATS[s.format].label.toLowerCase()}, ${THEME_NAME[s.theme].toLowerCase()} paper, ${ACCENT_NAME[s.accent].toLowerCase()} mark`);
    stage.classList.add("is-ready");
    stage.classList.remove("has-error");
    stage.setAttribute("aria-busy", "false");
    const page = stage.closest(".studio-page");
    if (page) page.classList.add("is-ready");
    syncControls();
    syncActions();
    syncExportChip();
  }

  function showError() {
    if (!root) return;
    const stage = stageEl(".studio-stage");
    if (!stage) return;
    hideVeil();
    stage.classList.remove("is-ready");
    stage.classList.add("has-error");
    stage.setAttribute("aria-busy", "false");
    const page = stage.closest(".studio-page");
    if (page) page.classList.remove("is-ready");
    const text = stageEl("[data-studio-error-text]");
    if (text) text.textContent = s && s.error ? s.error : "The card couldn't be drawn.";
    syncActions();
    syncExportChip();
  }

  function setStatus(text) {
    if (!root) return;
    const el = stageEl("[data-studio-live]");
    if (!el) return;
    el.textContent = text;
    clearTimeout(statusTimer);
    if (text) statusTimer = setTimeout(() => { if (el) el.textContent = ""; }, 4200);
  }

  function syncExportChip() {
    const el = stageEl("[data-studio-export]");
    if (!el) return;
    const failed = !!(s && s.error);
    const state = failed ? "error" : exportState;
    el.dataset.state = state;
    const F = FORMATS[s ? s.format : "square"];
    el.textContent = state === "ready" ? "2× file ready"
      : state === "working" ? "Rendering 2×…"
      : state === "error" ? "2× unavailable"
      : `2× export · ${F.w * 2} px`;
  }

  const nextFrame = () => new Promise((resolve) => {
    let done = false;
    const go = () => { if (!done) { done = true; resolve(); } };
    requestAnimationFrame(() => requestAnimationFrame(go));
    setTimeout(go, 90);
  });

  /* The 2× file is the slow part of the studio: a full sheet is painted
     again and encoded while the main thread is busy. A modal press sheet
     tells the learner the app is working, keeps taps from firing twice,
     and gives the finished file somewhere to land. */
  function setVeilStage(stage) {
    const d = stageEl("[data-studio-veil]");
    if (!d) return;
    const F = FORMATS[s ? s.format : "square"];
    const p = stage === "encode" ? 0.68 : stage === "done" ? 1 : 0.16;
    d.style.setProperty("--p", String(p));
    d.dataset.stage = stage;
    const title = d.querySelector("[data-studio-veil-title]");
    const sub = d.querySelector("[data-studio-veil-sub]");
    if (title) {
      title.textContent = stage === "encode" ? "Packing the PNG…"
        : stage === "done" ? "Ready."
        : "Painting the 2× sheet…";
    }
    if (sub) sub.textContent = `${F.w * 2} × ${F.h * 2} · PNG`;
  }

  function showVeil() {
    const d = stageEl("[data-studio-veil]");
    if (!d || typeof d.showModal !== "function") return;
    if (!d.open) {
      lastFocus = document.activeElement;
      try { d.showModal(); } catch (e) { return; }
      document.documentElement.classList.add("studio-busy");
    }
    setVeilStage("paint");
  }

  function hideVeil() {
    const d = stageEl("[data-studio-veil]");
    if (d && d.open) d.close();
    document.documentElement.classList.remove("studio-busy");
    if (lastFocus && document.contains(lastFocus) && typeof lastFocus.focus === "function") {
      try { lastFocus.focus({ preventScroll: true }); } catch (e) { /* gone */ }
    }
    lastFocus = null;
  }

  function ensureExport(stage) {
    if (!s || !s.link) return Promise.resolve(null);
    const key = currentKey();
    const chosen = {
      data: s.data, link: s.link,
      format: s.format, theme: s.theme, accent: s.accent,
    };
    if (exportBlob && exportKey === key) return Promise.resolve({ blob: exportBlob, chosen });
    if (exportPromise && exportPromiseKey === key) return exportPromise;
    /* One press at a time: a second sheet waits for the first rather
       than painting a 2160px canvas on top of it. */
    if (exportPromise) return exportPromise.then(() => ensureExport(stage));

    exportPromiseKey = key;
    exportState = "working";
    syncExportChip();
    const canvas = document.createElement("canvas");
    exportPromise = (async () => {
      if (stage) stage("paint");
      await nextFrame();
      paint(canvas, chosen.data, chosen.link, chosen.format, chosen.theme, chosen.accent, 2);
      if (stage) stage("encode");
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) {
        if (s && currentKey() === key) { exportState = "error"; syncExportChip(); }
        return null;
      }
      if (s && currentKey() === key) {
        exportBlob = blob;
        exportKey = key;
        exportState = "ready";
        syncExportChip();
      }
      return { blob, chosen };
    })().catch(() => {
      if (s && currentKey() === key) { exportState = "error"; syncExportChip(); }
      return null;
    }).finally(() => {
      if (exportPromiseKey === key) { exportPromise = null; exportPromiseKey = ""; }
    });
    return exportPromise;
  }

  function exportNow(stage) {
    if (!s || !s.link) return Promise.resolve(null);
    const key = currentKey();
    if (exportBlob && exportKey === key) {
      return Promise.resolve({
        blob: exportBlob,
        chosen: { data: s.data, link: s.link, format: s.format, theme: s.theme, accent: s.accent },
      });
    }
    return ensureExport(stage);
  }

  function choose(kind, value) {
    if (!s) return;
    if (kind === "format") {
      if (!FORMATS[value] || s.format === value) return;
      s.format = value;
    } else if (kind === "theme") {
      if (!THEMES[value] || s.theme === value) return;
      s.theme = value;
    } else if (kind === "accent") {
      if (!ACCENTS[value] || s.accent === value) return;
      s.accent = value;
    } else return;
    REMEMBER[kind] = value;
    exportBlob = null;
    exportKey = "";
    exportState = "idle";
    paintPreview();
    syncControls();
  }

  function slug(v) {
    return String(v || "word").toLowerCase().normalize("NFKD")
      .replace(/[^\w\s-]/g, "").replace(/\s+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "word";
  }

  function filename(chosen) {
    const bits = ["vocabstudy", slug(chosen.data.word), chosen.format];
    if (chosen.theme === "night") bits.push("night");
    if (chosen.accent === "ink") bits.push("ink");
    return bits.join("-") + ".png";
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
    if (!s || !s.ready || !s.link) {
      VS.toast("Still writing the note — one moment.");
      return;
    }
    const cached = !!(exportBlob && exportKey === currentKey());
    if (!cached) {
      showVeil();
      await nextFrame();
    }
    try {
      const out = await exportNow((stage) => setVeilStage(stage));
      if (!out) {
        hideVeil();
        VS.toast("The file couldn't be made. Try again in a moment.");
        return;
      }
      if (!cached) {
        setVeilStage("done");
        await new Promise((resolve) => setTimeout(resolve, 170));
        hideVeil();
      }
      save(out.blob, filename(out.chosen));
      VS.toast(`Saved — ${FORMATS[out.chosen.format].w * 2} × ${FORMATS[out.chosen.format].h * 2} PNG.`);
    } catch (e) {
      hideVeil();
      VS.toast("The file couldn't be made. Try again in a moment.");
    }
  }

  async function share() {
    if (!s || !s.ready || !s.link) {
      VS.toast("Still writing the note — one moment.");
      return;
    }
    const cached = !!(exportBlob && exportKey === currentKey());
    if (!cached) {
      showVeil();
      await nextFrame();
    }
    let out = null;
    try {
      out = await exportNow((stage) => setVeilStage(stage));
    } finally {
      hideVeil();
    }
    if (!out) {
      VS.toast("The file couldn't be made. Try again in a moment.");
      return;
    }
    const name = filename(out.chosen);
    const file = new File([out.blob], name, { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: "VocabStudy" }); return; }
      catch (e) { if (e && e.name === "AbortError") return; }
    }
    save(out.blob, name);
    VS.toast("Saved — share it from your device.");
  }

  /* ── Markup ─────────────────────────────────────────────────────── */

  const shapeChoice = (v, title, sub) => html`
    <button class="studio-choice" type="button" data-action="studio-format" data-value="${v}"
      aria-pressed="${s.format === v}">
      <span class="studio-glyph studio-glyph-${v}" aria-hidden="true"><i></i></span>
      <span class="studio-choice-copy"><b>${title}</b><small>${sub}</small></span>
      <span class="studio-choice-check" aria-hidden="true">${icon("check", "icon-sm")}</span>
    </button>`;

  const lookChoice = (v, title, sub) => html`
    <button class="studio-choice" type="button" data-action="studio-theme" data-value="${v}"
      aria-pressed="${s.theme === v}">
      <span class="studio-glyph studio-paper-${v}" aria-hidden="true"><i></i></span>
      <span class="studio-choice-copy"><b>${title}</b><small>${sub}</small></span>
      <span class="studio-choice-check" aria-hidden="true">${icon("check", "icon-sm")}</span>
    </button>`;

  const focusChoice = (v, title, color) => html`
    <button class="studio-choice studio-choice-focus" type="button" data-action="studio-accent" data-value="${v}"
      aria-pressed="${s.accent === v}">
      <span class="studio-marker${v === "ink" ? " is-ink" : ""}" style="--mark:${color}" aria-hidden="true"></span>
      <span class="studio-choice-copy"><b>${title}</b></span>
      <span class="studio-choice-check" aria-hidden="true">${icon("check", "icon-sm")}</span>
    </button>`;

  function block(title, hint, body) {
    return html`
      <section class="studio-block">
        <div class="studio-block-head"><h2>${title}</h2>${hint ? html`<p>${hint}</p>` : ""}</div>
        ${body}
      </section>`;
  }

  function studioMarkup() {
    const w = s.w;
    const F = FORMATS[s.format];
    const bits = [s.data.type, s.data.ipa, s.data.level].filter(Boolean);
    const exportText = exportState === "ready" ? "2× file ready"
      : exportState === "working" ? "Rendering 2×…"
      : exportState === "error" ? "2× unavailable"
      : `2× export · ${F.w * 2} px`;
    return html`
      <div class="page studio-page view-enter">
        <header class="page-head studio-head">
          <div class="studio-head-copy">
            <h1 class="studio-title">${VS.cap(w.word)}</h1>
            ${bits.length ? html`
              <p class="studio-facts">
                ${bits.map((b, i) => html`${i ? html`<span aria-hidden="true">·</span>` : ""}<span>${b}</span>`)}
              </p>` : ""}
            <p class="studio-deck">A note for the feed — the word, what it means, and a stamp that keeps it.</p>
          </div>
          <div class="studio-head-actions">
            <a class="btn btn-quiet" href="#/words">${icon("arrow-left", "icon-sm")} All words</a>
          </div>
        </header>

        <div class="studio-grid">
          <section class="studio-stage" aria-labelledby="studioPreviewTitle"
            aria-busy="${!s.ready && !s.error}">
            <div class="studio-stage-head">
              <div class="studio-stage-copy">
                <h2 id="studioPreviewTitle">Preview</h2>
                <p>Scaled for the screen. The file leaves at 2×.</p>
              </div>
              <span class="studio-chip" data-studio-size>${F.w} × ${F.h}</span>
            </div>
            <div class="studio-frame" data-studio-frame
              style="--studio-ratio:${F.ratio};--studio-ar:${F.w / F.h};--studio-w:${F.w};--studio-h:${F.h}">
              <canvas class="studio-canvas" width="${F.w}" height="${F.h}" role="img"
                aria-label="Card preview for “${w.word}”"></canvas>
              <div class="studio-loading" data-studio-loading>
                <div class="studio-loading-inner">
                  <div class="studio-sheet" aria-hidden="true">
                    <span class="studio-sheet-line is-short"></span>
                    <span class="studio-sheet-word"></span>
                    <span class="studio-sheet-line"></span>
                    <span class="studio-sheet-line is-mid"></span>
                    <span class="studio-sheet-stamp"></span>
                  </div>
                  <p>Writing the note…</p>
                  <span>Setting the type, the Arabic and the stamp</span>
                </div>
              </div>
              <div class="studio-error" data-studio-error>
                <div class="studio-error-card">
                  <span class="studio-error-mark" aria-hidden="true">${icon("image", "icon-lg")}</span>
                  <h3>The card couldn't be drawn</h3>
                  <p data-studio-error-text>${s.error || "Reload the app and try again."}</p>
                  <button class="btn btn-primary" type="button" data-action="studio-retry">Try again</button>
                </div>
              </div>
            </div>
            <div class="studio-stage-foot">
              <span class="studio-summary" data-studio-summary>${F.label} · ${THEME_NAME[s.theme]} · ${ACCENT_NAME[s.accent]}</span>
              <span class="studio-export" data-studio-export data-state="${exportState}">${exportText}</span>
            </div>
          </section>

          <aside class="studio-panel" aria-label="Card options">
            ${block("Shape", "Where it will live.", html`
              <div class="studio-choices" role="group" aria-label="Image shape">
                ${shapeChoice("square", "Square", "1:1 · feed")}
                ${shapeChoice("story", "Story", "9:16 · story")}
              </div>`)}

            ${block("Paper", "The sheet under the word.", html`
              <div class="studio-choices" role="group" aria-label="Paper">
                ${lookChoice("paper", "Daylight", "Ivory paper")}
                ${lookChoice("night", "Lamplight", "Dark paper")}
              </div>`)}

            ${block("Focus", "The one colour that is yours.", html`
              <div class="studio-choices" role="group" aria-label="Focus colour">
                ${focusChoice("highlighter", "Highlighter", "#f3cf54")}
                ${focusChoice("ink", "Ink blue", "#0f5fc8")}
              </div>`)}

            <div class="studio-actions">
              <button class="btn btn-primary btn-lg" type="button" data-action="studio-download"
                ${s.ready ? "" : "disabled"}>
                ${icon("download", "icon-sm")} <span data-studio-download-label>${s.ready ? "Download PNG" : "Writing the note…"}</span>
              </button>
              <button class="btn btn-tonal" type="button" data-action="studio-share"
                ${s.ready ? "" : "disabled"}>
                ${icon("share", "icon-sm")} <span data-studio-share-label>${s.ready ? "Share image" : "Preparing…"}</span>
              </button>
            </div>

            <div class="studio-fine">
              <p>${icon("qr", "icon-sm")}<span><b>Scan the stamp</b> to open this word with its meaning, IPA, level and Arabic.</span></p>
              <p>${icon("lock", "icon-sm")}<span>Dictionary fields only — never your notes or progress.</span></p>
            </div>
          </aside>
        </div>

        <p class="sr-only" role="status" aria-live="polite" data-studio-live></p>

        <dialog class="studio-veil" data-studio-veil tabindex="-1"
          aria-labelledby="studioVeilTitle" aria-describedby="studioVeilSub">
          <div class="studio-veil-card">
            <div class="studio-veil-sheet" aria-hidden="true"><i></i></div>
            <p class="studio-veil-title" id="studioVeilTitle" data-studio-veil-title>Painting the 2× sheet…</p>
            <p class="studio-veil-sub" id="studioVeilSub" data-studio-veil-sub>2160 × 2160 · PNG</p>
            <div class="studio-veil-bar" aria-hidden="true"><i></i></div>
            <p class="studio-veil-note">Keep this page open for a moment.</p>
          </div>
        </dialog>

        <div class="studio-dock" aria-hidden="true">
          <div class="studio-dock-inner">
            <button class="btn btn-primary" type="button" data-action="studio-download" tabindex="-1"
              ${s.ready ? "" : "disabled"}>
              ${icon("download", "icon-sm")} <span data-studio-download-label>${s.ready ? "Download PNG" : "Writing the note…"}</span>
            </button>
            <button class="btn" type="button" data-action="studio-share" tabindex="-1" aria-label="Share image"
              ${s.ready ? "" : "disabled"}>
              ${icon("share", "icon-sm")}
            </button>
          </div>
        </div>
      </div>`;
  }

  function emptyMarkup() {
    return html`
      <div class="page studio-page view-enter">
        <header class="page-head studio-head">
          <div class="studio-head-copy">
            <h1 class="studio-title">Make a card</h1>
            <p class="studio-deck">A note for the feed — the word, what it means, and a stamp that keeps it.</p>
          </div>
        </header>
        <div class="empty">
          <h2>That word isn't in your library</h2>
          <p>Open one of your words and choose <b>Card image</b> to start a card.</p>
          <div class="row empty-actions"><a class="btn btn-primary" href="#/words">Go to Your words</a></div>
        </div>
      </div>`;
  }

  /* ── The screen ────────────────────────────────────────────────── */

  VS.views.image = {
    title: () => (s && s.w ? `Card studio: ${VS.cap(s.w.word)}` : "Card studio"),
    crumbs: () => [{ label: "Card studio" }],
    start(params) {
      const id = new URLSearchParams(params.query || "").get("id") || "";
      if (s) s.token++;
      hideVeil();
      clearTimeout(statusTimer);
      s = fresh(id);
      root = null;
      exportBlob = null;
      exportKey = "";
      exportState = "idle";
      if (s.data) prepare();
    },
    render() {
      if (!s) s = fresh("");
      return s && s.w ? studioMarkup() : emptyMarkup();
    },
    mount(el) {
      root = el;
      syncControls();
      syncActions();
      const veil = stageEl("[data-studio-veil]");
      if (veil) veil.addEventListener("cancel", (event) => event.preventDefault());
      if (s && s.ready) {
        paintPreview();
        setStatus("Preview ready.");
      }
      if (s && s.error) showError();
      syncExportChip();
      watchDock();
    },
    leave() {
      if (s) s.token++;
      hideVeil();
      clearTimeout(statusTimer);
      if (dockObserver) { dockObserver.disconnect(); dockObserver = null; }
      root = null;
    },
    actions: {
      "studio-format"(el) { choose("format", el.dataset.value); },
      "studio-theme"(el) { choose("theme", el.dataset.value); },
      "studio-accent"(el) { choose("accent", el.dataset.value); },
      "studio-download"() { download(); },
      "studio-share"() { share(); },
      "studio-retry"() {
        if (!s || !s.data) return;
        hideVeil();
          s.token++;
        s.ready = false;
        s.painted = false;
        s.error = "";
        s.link = "";
        exportBlob = null;
        exportKey = "";
        exportState = "idle";
        if (root) {
          const stage = stageEl(".studio-stage");
          if (stage) {
            stage.classList.remove("is-ready", "has-error");
            stage.setAttribute("aria-busy", "true");
            const page = stage.closest(".studio-page");
            if (page) page.classList.remove("is-ready");
          }
          syncActions();
        }
        prepare();
      },
    },
  };

  /* The card is a screen of its own now, so the word card must close before
     the address changes: a native <dialog> would otherwise stay in the top
     layer over the studio. */
  VS.openWordImage = (id) => {
    if (VS.closeWordCard) VS.closeWordCard();
    location.hash = "#/image?id=" + encodeURIComponent(id);
  };

  VS.actions = VS.actions || {};
  VS.actions["word-image"] = (el) => VS.openWordImage(el.dataset.id);
})();
