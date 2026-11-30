/* views/word-image.js — a word written on a note and passed to a friend.
   ------------------------------------------------------------------
   "Card image" in the word card opens a native <dialog> over it: a
   Square (1080×1080) or Story (1080×1920) card in Light or Night,
   drawn on Canvas at full size, then downloaded or shared.

   The card is not a poster. It is one sheet of warm paper on a desk,
   composed like a note you would leave with someone: a printed
   stationery header, the word set in Newsreader Italic under one
   highlighter stroke, the CEFR level circled like a teacher's mark,
   the Arabic in Aref Ruqaa on the right, then the sense, meaning and
   example in Newsreader — roman for the dictionary voice, italic for
   the gloss and the example. Tracked-cap labels name each block in the
   same serif. Caveat appears only where a person would actually write
   by hand: "a word for you" at the top and "Keep this word." at the
   close. A real postage-stamp QR and a dated postmark finish it. Paper
   texture, a torn left edge, a cast shadow and the desk are the only
   chrome. The highlighter and the ink-blue signature are the only
   accents. Nothing is boxed; nothing floats.

   Every block is measured before it is painted, so a long word, long
   Arabic, a long definition or a missing field never crosses another.
   Only dictionary fields appear on the image: word, learner-written
   sense, IPA, type, level, Arabic, definition, example. Never context,
   notes, tags, memory, or learner sentences — images leave the app.

   The QR encodes a compact one-word VS.share link so scanning opens
   VocabStudy with the word ready to add (core/share.js).
   ------------------------------------------------------------------ */
(function () {
  "use strict";
  const { html, icon } = VS;

  const FORMATS = {
    square: {
      w: 1080, h: 1080, label: "Square", large: false,
      desk: 46, pad: 68,
      headerMark: 40, headerName: 23, headerGap: 11,
      noteSize: 22, ruleGap: 16, heroGap: 26,
      wordMax: 176, wordMin: 58, wordLines: 3, wordLh: 1.08,
      accentGap: 10, accentMin: 160, accentMax: 900,
      metaSize: 14, metaGap: 12, ipaSize: 19, metaDot: 6,
      levelSize: 15, levelW: 54, levelH: 34,
      senseSize: 28, senseLh: 1.28, senseLines: 2, senseGap: 4,
      heroBodyGap: 24,
      arMax: 44, arLines: 3, arLh: 1.55, arLabelSize: 14, arLabelGap: 8,
      defSize: 31, defLines: 4, defLh: 1.46, defLabelSize: 14,
      exSize: 29, exLines: 3, exLh: 1.46, exLabelSize: 14, exQuote: 34,
      bodyGapAr: 20, bodyGapDef: 16, bodyScaleMin: 0.76,
      footerH: 164, stamp: 160, qr: 120,
      ctaSize: 46, subSize: 15, domainSize: 13,
      ctaGap: 9, subGap: 8, footerTextGap: 40,
    },
    story: {
      w: 1080, h: 1920, label: "Story", large: true,
      desk: 58, pad: 88,
      headerMark: 48, headerName: 30, headerGap: 13,
      noteSize: 26, ruleGap: 22, heroGap: 38,
      wordMax: 288, wordMin: 88, wordLines: 4, wordLh: 1.08,
      accentGap: 16, accentMin: 240, accentMax: 940,
      metaSize: 17, metaGap: 18, ipaSize: 24, metaDot: 8,
      levelSize: 18, levelW: 66, levelH: 42,
      senseSize: 36, senseLh: 1.28, senseLines: 2, senseGap: 6,
      heroBodyGap: 36,
      arMax: 62, arLines: 4, arLh: 1.65, arLabelSize: 16, arLabelGap: 9,
      defSize: 40, defLines: 6, defLh: 1.46, defLabelSize: 16,
      exSize: 38, exLines: 4, exLh: 1.46, exLabelSize: 16, exQuote: 44,
      bodyGapAr: 32, bodyGapDef: 26, bodyScaleMin: 0.76,
      footerH: 230, stamp: 224, qr: 168,
      ctaSize: 58, subSize: 18, domainSize: 15,
      ctaGap: 12, subGap: 10, footerTextGap: 52,
    },
  };

  /* A sheet of paper is the material in both themes. Light is warm
     ivory on a linen desk; Night is a dark notebook page under a lamp,
     with an ivory stamp that reads as a real sticker on the paper. The
     palette keeps the app's ink, highlighter and ink-blue signature. */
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
      ink3: "#6f7683",
      hair: "#d8cfbd",
      accent: "#f4d45c",
      accentSoft: "rgba(244,212,92,.62)",
      brand: "#2b48d6",
      labelInk: "#2b48d6",
      logoTile: "#2b48d6",
      logoMark: "#ffe066",
      logoOn: "#ffffff",
      postmark: "rgba(43,72,214,.52)",
      stamp: "#fffdf6",
      stampEdge: "rgba(28,36,51,.20)",
      qrInk: "#141b2d",
    },
    night: {
      night: true,
      desk: "#0c1018",
      deskLight: "rgba(255,255,255,.025)",
      deskDark: "rgba(0,0,0,.22)",
      deskVignette: "rgba(0,0,0,.38)",
      shadow: "rgba(0,0,0,.55)",
      paper: "#1a2130",
      paperHigh: "#1e2636",
      paperLow: "#161c29",
      edge: "rgba(0,0,0,.46)",
      laid: "rgba(238,233,220,.022)",
      grainDark: "rgba(0,0,0,.10)",
      grainLight: "rgba(255,255,255,.045)",
      ink: "#eee9dc",
      ink2: "#b9c0cd",
      ink3: "#929bab",
      hair: "#343e50",
      accent: "#f7d76b",
      accentSoft: "rgba(247,215,107,.55)",
      brand: "#9aabff",
      labelInk: "#dbe3ff",
      logoTile: "#3d5bf0",
      logoMark: "#ffe066",
      logoOn: "#ffffff",
      postmark: "rgba(154,171,255,.60)",
      stamp: "#f2ecdc",
      stampEdge: "rgba(0,0,0,.24)",
      qrInk: "#10151f",
    },
  };

  /* The note has three voices. Newsreader carries every English word
     that is read: the headword and example in italic, the sense, the
     meaning and the IPA in roman or italic, and the small printed
     labels in tracked caps. One family keeps the page calm; size,
     weight and italic do the work. Caveat writes only the two asides a
     person would add by hand — the note beside the logo and the
     closing line. Aref Ruqaa writes the Arabic like a pen: a Ruq'ah
     hand, the everyday handwriting of the Arab world, not a UI sans.
     Bricolage is the printed wordmark; Atkinson is kept for the rubber
     postmark. */
  const FACE = {
    written: "'Newsreader', 'Charis SIL', Georgia, serif",
    hand: "'Caveat', 'Instrument Serif', 'Charis SIL', cursive",
    body: "'Newsreader', 'Charis SIL', 'Doulos SIL', Georgia, serif",
    arabic: "'Aref Ruqaa', 'IBM Plex Sans Arabic', 'Segoe UI', Tahoma, sans-serif",
    label: "'Atkinson Hyperlegible Next', 'Atkinson Hyperlegible', 'Segoe UI', system-ui, sans-serif",
    display: "'Bricolage Grotesque', 'Atkinson Hyperlegible Next', 'Segoe UI', system-ui, sans-serif",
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

  /* The compact QR link trims long fields. Cutting inside a word leaves
     the shared page with half an Arabic word; cut at the last space and
     say so instead, falling back to a hard cut only for a single very
     long token. */
  const clipWords = (v, n) => {
    if (!n) return "";
    const s = String(v == null ? "" : v).replace(/\s+/g, " ").trim();
    if (s.length <= n) return s;
    const cut = s.slice(0, n);
    const at = cut.lastIndexOf(" ");
    const head = at >= Math.floor(n * 0.55) ? cut.slice(0, at) : cut;
    return head.replace(/[\s،,;:.!?]+$/u, "") + "…";
  };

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
    const track = (size) => px(-0.012 * size);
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
    const useWeight = dir ? 500 : weight;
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
    if (data.type) parts.push({ kind: "type", text: clip(data.type, 24).toUpperCase() });
    if (data.ipa) parts.push({ kind: "ipa", text: clip(data.ipa, 64) });
    if (!parts.length) return null;

    const measure = (list) => {
      let total = 0;
      list.forEach((p, i) => {
        if (p.kind === "type") {
          p.font = `400 ${F.metaSize + 2}px ${FACE.body}`;
          ctx.font = p.font;
          ctx.letterSpacing = `${px(0.12 * F.metaSize)}px`;
          p.w = ctx.measureText(p.text).width;
        } else {
          p.font = `italic 400 ${F.ipaSize}px ${FACE.body}`;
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
    const labelH = Math.round(labelSize * 1.3);
    const labelGap = Math.round(labelSize * 0.55);
    const textMaxW = maxW;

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
      label, labelSize, labelH, labelGap,
      textTop: labelH + labelGap,
      h: labelH + labelGap + textH,
      textMaxW, clipped, rtl: true,
    };
  }

  function attachLabel(block, label, labelSize) {
    if (!block) return block;
    const labelH = Math.round(labelSize * 1.3);
    const labelGap = Math.round(labelSize * 0.55);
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
    const room = Math.max(0, footerY - heroY - 80);
    const maxWordH = Math.max(
      F.wordMin * F.wordLh + F.accentGap,
      Math.floor(room * (empty ? 0.72 : F.large ? 0.46 : 0.50)),
    );
    const word = chooseWord(ctx, data.word, F, box.w, maxWordH);
    const sense = data.sense
      ? measureLines(ctx, data.sense, box.w, F.senseSize, F.senseLh, F.senseLines, FACE.body, "italic 400")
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
    const levelX = box.x + (meta ? meta.w + F.levelSize * 1.15 : 0);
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
      /* The quote hangs in the margin, so every written line starts on
         the same left edge as "as in" and the meaning. */
      const exMaxW = measureW;
      /* The example is a line written on the note, not a dictionary
         citation: it belongs to a quicker hand than the headline, the
         way the sentence you add to a note is smaller than the word. */
      ex = measureLines(ctx, data.example, exMaxW, F.exSize * scale, F.exLh, F.exLines, FACE.body, "italic 400");
      if (ex) {
        ex.quote = quote;
        ex.quoteW = quoteW;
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
    const maxScale = F.large
      ? (count <= 1 ? 1.55 : count === 2 ? 1.28 : 1.16)
      : (count <= 1 ? 1.5 : count === 2 ? 1.08 : 1);
    let best = null;
    let smallest = null;
    for (let scale = maxScale; scale >= F.bodyScaleMin - 0.001; scale -= 0.04) {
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
    const pmR = F.large ? 68 : 52;
    const pmX = sx - pmR - (F.large ? 14 : 10);
    const pmY = sy + stamp * 0.5;
    const textW = Math.min(
      sx - box.x - F.footerTextGap,
      pmX - pmR - box.x - (F.large ? 34 : 24),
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
      stamp, sx, sy, textX: box.x, textW,
      cta, ctaBase, sub1, subSize, subFont, subLh, sub1Base,
      domainText, domainFont, domainBase,
      pmX, pmY, pmR,
    };
  }

  function layoutCard(ctx, data, F, C, link) {
    const box = contentBox(F);
    const header = layoutHeader(ctx, data, F);
    const footer = layoutFooter(ctx, F);
    const hero = layoutHero(ctx, data, F, box, header.heroY, footer.sy - 10);
    const bodyTop0 = hero.top + hero.h + F.heroBodyGap;
    const available = Math.max(0, footer.sy - 10 - bodyTop0);
    const body = layoutBody(ctx, data, F, available, true);

    /* A short note should not cling to the header, but a full note
       should read straight down from it. Only a sparse card floats
       toward the optical middle; a full one takes a small breath and
       gives the rest of the spare height back to its own leading. */
    const spare = Math.max(0, available - body.h);
    const full = body.blocks.length >= 2;
    const shift = Math.min(
      spare * (full ? (F.large ? 0.22 : 0.18) : (F.large ? 0.4 : 0.3)),
      full ? (F.large ? 84 : 34) : (F.large ? 340 : 100),
    );
    if (shift > 0.5) {
      hero.top += shift;
      hero.wordY += shift;
      hero.senseY += shift;
      hero.metaY += shift;
    }

    /* Spread what is left through the page: a little more air after the
       word, a little more between the voices, rather than one hole above
       the closing. */
    const leftover = Math.max(0, available - body.h - shift);
    const extraHero = Math.min(leftover * (F.large ? 0.18 : 0.16), F.heroBodyGap * (F.large ? 1.3 : 0.9));
    body.gaps = body.gaps.map((g) =>
      g + Math.min(leftover * (F.large ? 0.22 : 0.12), F.large ? 72 : 20));

    const bodyTop = hero.top + hero.h + F.heroBodyGap + extraHero;
    let y = bodyTop;
    body.blocks.forEach((b, i) => {
      b.y = y;
      y += b.h;
      if (i < body.blocks.length - 1) y += body.gaps[i] || 0;
    });

    /* A sign-off follows the writing. When the last line leaves more
       than a comfortable pause before the stamp — a short word, a short
       example, a sparse note — the footer rises to meet it instead of
       leaving one dead band of paper above the closing. Full notes keep
       the footer on the page edge. */
    const last = body.blocks[body.blocks.length - 1];
    const lastEnd = last ? last.y + last.h : bodyTop;
    const pause = F.large ? 160 : 130;
    const lift = Math.min(
      F.large ? 100 : 96,
      Math.max(0, footer.sy - lastEnd - pause) * (F.large ? 0.85 : 0.8),
    );
    if (lift > 0.5) {
      footer.sy -= lift;
      footer.pmY -= lift;
      footer.ctaBase -= lift;
      footer.sub1Base -= lift;
      footer.domainBase -= lift;
      footer.lift = lift;
    }

    return { w: F.w, h: F.h, box, header, hero, body, bodyTop, footer, link, available, spare, shift, extraHero };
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

  /* The note is not a poster: it is a sheet cut from a larger book.
     Three edges are trimmed straight, the left edge keeps the bite marks
     of the tear, and a sliver of the pages beneath it shows at the
     bottom-right. The path is seeded so the same entry always tears the
     same way. */
  function paperPath(ctx, F, seed = 41, dx = 0, dy = 0) {
    const x0 = F.desk + dx;
    const y0 = F.desk + dy;
    const x1 = F.w - F.desk + dx;
    const y1 = F.h - F.desk + dy;
    const r = rng(seed);
    ctx.beginPath();
    ctx.moveTo(x0 + 7, y0 + 1);
    for (let x = x0 + 7; x < x1 - 6; x += 24) {
      ctx.lineTo(x, y0 + 0.5 + (r() - 0.5) * 0.6);
    }
    ctx.lineTo(x1 - 2, y0 + 0.5);
    for (let y = y0 + 10; y < y1 - 6; y += 26) {
      ctx.lineTo(x1 + (r() - 0.5) * 1.2, y);
    }
    ctx.lineTo(x1, y1 - 2);
    for (let x = x1 - 10; x > x0 + 8; x -= 22) {
      ctx.lineTo(x, y1 + (r() - 0.5) * 1.8);
    }
    ctx.lineTo(x0 + 5, y1);
    for (let y = y1 - 2; y > y0 + 4; y -= 11) {
      const bite = 2 + r() * 6;
      ctx.lineTo(x0 + bite, y);
      if (y - 5 > y0) ctx.lineTo(x0 + 1 + r() * 2.2, y - 5);
    }
    ctx.lineTo(x0 + 7, y0 + 1);
    ctx.closePath();
  }

  function drawPageStack(ctx, F, C) {
    for (let i = 2; i >= 1; i--) {
      const dx = 4 + i * 4;
      const dy = 6 + i * 5;
      ctx.save();
      ctx.shadowColor = C.shadow;
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;
      ctx.fillStyle = i === 2 ? C.paperLow : C.paper;
      paperPath(ctx, F, 41, dx, dy);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = C.edge;
      ctx.lineWidth = 0.8;
      paperPath(ctx, F, 41, dx, dy);
      ctx.stroke();
    }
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
    for (let i = 0; i < 3000; i++) {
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
    ctx.restore();

    ctx.strokeStyle = C.edge;
    ctx.lineWidth = 1;
    paperPath(ctx, F);
    ctx.stroke();

    /* Paper fibres along the tear: short, pale, mostly outside the
       sheet, the way a torn edge keeps a little fuzz. */
    const fib = rng(991);
    ctx.save();
    ctx.strokeStyle = C.night ? C.paperLow : C.paperHigh;
    ctx.lineWidth = 0.8;
    for (let yy = y + 8; yy < y + h - 8; yy += 6) {
      if (fib() < 0.45) continue;
      ctx.globalAlpha = 0.20 + fib() * 0.30;
      const sx = x + 1 + fib() * 8;
      ctx.beginPath();
      ctx.moveTo(sx, yy);
      ctx.lineTo(sx + 3 + fib() * 6, yy + (fib() - 0.5) * 3);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawMarker(ctx, x, y, w, h, color, seed, night) {
    const r = rng(seed);
    const width = Math.max(24, w);
    ctx.save();

    /* A highlighter on a dark page cannot be a wash: any translucent
       yellow over navy turns olive and reads as a stain. Under the lamp
       the mark becomes a narrow gilt line, laid just under the baseline
       and softened at both ends — the same memory mark, spoken in ink. */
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
      glow.addColorStop(0, "rgba(255,214,94,0)");
      glow.addColorStop(0.38, "rgba(255,214,94,.16)");
      glow.addColorStop(0.52, "rgba(255,214,94,.30)");
      glow.addColorStop(1, "rgba(255,214,94,0)");
      ctx.fillStyle = glow;
      ctx.save();
      ctx.translate(0, 0);
      ctx.scale(1, 1);
      path();
      ctx.fill();
      ctx.restore();

      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "rgba(255,218,104,.60)";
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

    /* On paper the marker deepens what is already there: two passes,
       both tapered, so the stroke has the blunt chisel of a highlighter
       instead of the edge of a rectangle. */
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = color;
    const passes = [
      { dx: 0, dy: 0, len: 1, alpha: 0.27, tilt: (r() - 0.5) * 1.8 },
      { dx: width * 0.03, dy: 1.5, len: 0.9, alpha: 0.11, tilt: (r() - 0.5) * 1.4 },
    ];
    passes.forEach((p) => {
      const x0 = x + p.dx + (r() - 0.5) * 1.4;
      const x1 = x0 + width * p.len;
      const midY = y + h * 0.5 + p.dy;
      const n = 16;
      const top = [];
      const bot = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const xx = x0 + (x1 - x0) * t;
        const env = Math.sin(Math.PI * t);
        const half = h * 0.5 * (0.14 + 0.86 * Math.pow(env, 0.5));
        const mid = midY + p.tilt * (t - 0.5) + (r() - 0.5) * 0.7;
        top.push([xx, mid - half]);
        bot.push([xx, mid + half]);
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

  function drawLabel(ctx, b, x, C) {
    if (!b.label) return;
    ctx.save();
    ctx.font = `400 ${b.labelSize}px ${FACE.body}`;
    ctx.letterSpacing = `${px(0.13 * b.labelSize)}px`;
    ctx.fillStyle = C.labelInk || C.brand;
    ctx.globalAlpha = C.night ? 0.95 : 0.8;
    ctx.textAlign = b.labelAlign === "right" ? "right" : "left";
    ctx.textBaseline = "alphabetic";
    ctx.direction = "ltr";
    ctx.fillText(b.label.toUpperCase(), x, b.y + baseline(ctx, b.labelSize, b.labelH));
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

    /* A highlighter is laid down first, under the ink, across the lower
       third of the last line: the stroke sits inside the word, so it
       reads as marked paper rather than a yellow underline. */
    const lastW = word.widths[word.widths.length - 1] || 0;
    const lineTop = h.wordY + (word.lines.length - 1) * word.lh;
    const markX = box.x + word.size * 0.02;
    const markY = lineTop + word.baseline - word.size * 0.105;
    drawMarker(
      ctx, markX, markY,
      Math.min(F.accentMax, lastW - word.size * 0.04),
      word.size * 0.145,
      C.accent, 17, C.night,
    );

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.direction = "ltr";
    ctx.fillStyle = C.ink;
    ctx.font = `italic 400 ${word.size}px ${FACE.written}`;
    ctx.letterSpacing = `${px(-0.012 * word.size)}px`;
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
        ctx.letterSpacing = p.kind === "type" ? `${px(0.12 * F.metaSize)}px` : "0px";
        ctx.fillText(p.text, box.x + p.x, base);
        if (i) {
          ctx.font = `400 ${F.metaSize + 2}px ${FACE.body}`;
          ctx.fillStyle = C.ink3;
          ctx.letterSpacing = "0px";
          ctx.textAlign = "center";
          ctx.fillText(h.meta.dot, box.x + p.x - F.metaDot + 1, base);
          ctx.textAlign = "left";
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
    drawLabel(ctx, b, box.x, C);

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
    ctx.save();
    ctx.font = `italic 400 ${Math.round(b.quote)}px ${FACE.body}`;
    ctx.fillStyle = C.brand;
    ctx.globalAlpha = C.night ? 0.78 : 0.66;
    ctx.textAlign = "right";
    ctx.textBaseline = "alphabetic";
    ctx.direction = "ltr";
    ctx.fillText("“", box.x - 6, textTop + b.baseline);
    ctx.restore();

    ctx.font = b.font;
    ctx.fillStyle = C.ink;
    ctx.direction = b.rtl ? "rtl" : "ltr";
    ctx.textAlign = b.rtl ? "right" : "left";
    const baseX = b.rtl ? box.x + box.w : box.x;
    b.lines.forEach((line, i) => ctx.fillText(line, baseX, textTop + b.baseline + i * b.lh));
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

    ctx.font = `600 ${Math.round(r * 0.16)}px ${FACE.label}`;
    ctx.letterSpacing = `${px(r * 0.01)}px`;
    arcText(ctx, "VOCABSTUDY", r * 0.90, -Math.PI / 2, r * 0.16);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `600 ${Math.round(r * 0.34)}px ${FACE.label}`;
    ctx.letterSpacing = `${px(-0.01 * r * 0.34)}px`;
    ctx.fillText(day, 0, -r * 0.04);

    ctx.globalAlpha = 0.78;
    ctx.font = `400 ${Math.round(r * 0.24)}px ${FACE.label}`;
    ctx.letterSpacing = `${px(0.08 * r * 0.24)}px`;
    ctx.fillText(year, 0, r * 0.26);

    ctx.globalAlpha = 0.7;
    ctx.font = `600 ${Math.round(r * 0.115)}px ${FACE.label}`;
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
    if (!link) return;

    /* M is the default. A long entry can push the QR past the point
       where a module is three pixels wide; only then drop to L, which
       keeps a dense code readable when the card is shown smaller.
       makeLink trims the payload before this fallback is needed. */
    const make = (level) => {
      const qr = window.qrcode(0, level);
      qr.addData(link, "Byte");
      qr.make();
      return qr;
    };
    let qr = make("M");
    let n = qr.getModuleCount();
    if (Math.floor(size / n) < 3) {
      qr = make("L");
      n = qr.getModuleCount();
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

  function paint(canvas, data, link, format, theme) {
    const F = FORMATS[format];
    const C = THEMES[theme];
    canvas.width = F.w;
    canvas.height = F.h;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, F.w, F.h);

    drawGround(ctx, F, C);
    drawPaper(ctx, F, C);

    const L = layoutCard(ctx, data, F, C, link);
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

  function qrFits(link, size) {
    if (!window.qrcode) return link.length <= 340;
    for (const level of ["M", "L"]) {
      try {
        const qr = window.qrcode(0, level);
        qr.addData(link, "Byte");
        qr.make();
        if (Math.floor(size / qr.getModuleCount()) >= 3) return true;
      } catch (e) { /* try the next correction level */ }
    }
    return false;
  }

  async function makeLink(data) {
    /* The QR opens the word ready to add. It carries the dictionary
       core, not the learner's notes, and it leaves the example on the
       card: a shorter payload keeps every module at least 3px wide.
       The fullest variant that still scans wins. When even the full
       dictionary will not hold 3px, the definition and then IPA stay
       on the card instead of shrinking the code. */
    const variants = [
      { sense: 60, arabic: 180, definition: 200 },
      { sense: 48, arabic: 140, definition: 150 },
      { sense: 40, arabic: 100, definition: 110 },
      { sense: 36, arabic: 80, definition: 80 },
      { sense: 36, arabic: 80, definition: 0 },
      { sense: 0, arabic: 60, definition: 0, ipa: false },
    ];
    let fallback = "";
    for (const v of variants) {
      const word = {
        word: data.word,
        sense: clipWords(data.sense, v.sense),
        arabic: clipWords(data.arabic, v.arabic),
        definition: clipWords(data.definition, v.definition),
        type: data.type,
        level: data.level,
        ipa: v.ipa === false ? "" : data.ipa,
      };
      const link = shareUrl(await VS.share.encode({
        title: "", from: "VocabStudy", note: "", keys: "adpli", words: [word],
      }));
      /* The last variant is the shortest: if even that cannot keep a
         3px module, the compact link is still the better scan. */
      fallback = link;
      if (qrFits(link, FORMATS.square.qr)) return link;
    }
    return fallback;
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
            <h2 id="wordImageTitle">Pass this word on</h2>
            <p class="hint">A note you can send. Word details only — never your sentences or notes.</p>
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
    const arabic = "مرحبا بالعالم";
    const ipa = "əˈraɪv ʃ θ ð ŋ";
    const list = [
      ["400 100px 'Atkinson Hyperlegible Next'", "VocabStudy"],
      ["600 100px 'Atkinson Hyperlegible Next'", "VocabStudy"],
      ["700 100px 'Bricolage Grotesque'", "VocabStudy"],
      ["500 100px 'Caveat'", "a word for you"],
      ["600 100px 'Caveat'", "Keep this word."],
      ["400 100px 'Newsreader'", "the meaning"],
      ["italic 400 100px 'Newsreader'", "a happy accident"],
      ["400 100px 'Newsreader'", ipa],
      ["400 100px 'Charis SIL'", ipa],
      ["italic 400 100px 'Charis SIL'", "as in"],
      ["400 100px 'Aref Ruqaa'", arabic],
      ["700 100px 'IBM Plex Sans Arabic'", arabic],
      ["600 100px 'IBM Plex Sans Arabic'", arabic],
      ["500 100px 'IBM Plex Sans Arabic'", arabic],
      ["400 100px 'IBM Plex Sans Arabic'", arabic],
    ];
    fonts = Promise.all([document.fonts.ready].concat(list.map(([face, text]) => document.fonts.load(face, text).catch(() => null))));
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
      .catch((err) => {
        if (state !== s) return;
        const stage = d.querySelector(".word-image-stage");
        if (stage) stage.innerHTML = String(html`<p class="word-image-error">${err && err.message ? err.message : "The card couldn't be drawn. Reload the app and try again."}</p>`);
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
