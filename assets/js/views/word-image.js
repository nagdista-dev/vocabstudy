/* views/word-image.js — a word as a finished social card.
   ------------------------------------------------------------------
   "Card image" in the word card opens a native <dialog> over it: a
   Square (1080×1080) or Story (1080×1920) card in Light or Night,
   drawn on Canvas at full size, then downloaded or shared.

   Editorial Learning Cards, in the app's own Study Desk language: an
   ink field for the word, cool paper for the learning, and an ink clasp
   at the bottom-right holding the scan window. The highlighter yellow
   marks only the word; ink blue carries the action. The body labels its
   Arabic meaning and its example in the small-label voice, never in
   plaques. The system is a measured grid; every block is sized before
   it is painted, so a long word, a long definition, or a missing field
   can never push one block over another.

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
      w: 1080, h: 1080, split: 540,
      padX: 64, padTop: 56, padBottom: 40,
      brandMark: 34, brandName: 26, brandGap: 11,
      levelH: 30, levelPad: 11, levelSize: 14,
      gapBrand: 52, gapMeta: 14, gapSense: 16,
      wordMax: 252, wordMin: 62, wordLines: 3, wordLh: 1.06,
      metaSize: 15, ipaSize: 21, metaH: 25, metaGap: 11, metaRule: 18,
      senseSize: 29, senseLines: 2, senseLh: 1.35,
      accentH: 10, accentGap: 14, accentMin: 96, accentMax: 168,
      arMax: 56, arLines: 3, arLh: 1.45, arRuleW: 28, arRuleH: 4, arRuleGap: 10,
      labelSize: 14, labelTrack: 0.14, labelH: 16, labelGap: 8, exLabelGap: 4,
      defSize: 29, defLines: 3, defLh: 1.48,
      exSize: 25, exLines: 2, exLh: 1.5, exRule: 3, exGap: 16,
      bodyPadTop: 34, bodyGapFooter: 28, bodyGapAr: 30, bodyGapDef: 10, bodyGapMax: 48,
      bodyScale: 1, bodyScaleMin: 0.74,
      footerH: 232, plateW: 232, plateH: 232, qr: 184, qrTile: 208,
      ctaSize: 52, subSize: 16, brandSize: 17, domainSize: 14, markSize: 20,
      ctaGap: 14, colGap: 7,
      large: false,
      label: "Square",
    },
    story: {
      w: 1080, h: 1920, split: 1000,
      padX: 80, padTop: 72, padBottom: 56,
      brandMark: 46, brandName: 33, brandGap: 16,
      levelH: 38, levelPad: 14, levelSize: 17,
      gapBrand: 96, gapMeta: 17, gapSense: 19,
      wordMax: 372, wordMin: 96, wordLines: 4, wordLh: 1.06,
      metaSize: 17, ipaSize: 25, metaH: 30, metaGap: 13, metaRule: 22,
      senseSize: 34, senseLines: 2, senseLh: 1.35,
      accentH: 14, accentGap: 20, accentMin: 132, accentMax: 232,
      arMax: 84, arLines: 4, arLh: 1.45, arRuleW: 36, arRuleH: 5, arRuleGap: 13,
      labelSize: 17, labelTrack: 0.14, labelH: 20, labelGap: 10, exLabelGap: 5,
      defSize: 42, defLines: 4, defLh: 1.5,
      exSize: 34, exLines: 3, exLh: 1.5, exRule: 4, exGap: 22,
      bodyPadTop: 58, bodyGapFooter: 36, bodyGapAr: 40, bodyGapDef: 14, bodyGapMax: 68,
      bodyScale: 1, bodyScaleMin: 0.76,
      footerH: 312, plateW: 300, plateH: 312, qr: 244, qrTile: 276,
      ctaSize: 64, subSize: 18, brandSize: 19, domainSize: 16, markSize: 24,
      ctaGap: 18, colGap: 8,
      large: true,
      label: "Story",
    },
  };

  /* Two materials of the same poster, both built from tokens.css:
     Light is the ink field over cool paper; Night is the raised navy
     surface over the night desk. Green stays out: it means correct. */
  const THEMES = {
    paper: {
      night: false,
      top: "#141b2d",
      topInk: "#ffffff",
      topMuted: "#b9c2d3",
      topLine: "rgba(255,255,255,.22)",
      accent: "#ffe066",
      bottom: "#f3f5f9",
      clasp: "#141b2d",
      claspLine: null,
      ink: "#141b2d",
      ink2: "#465066",
      ink3: "#56617a",
      rule: "#d9dfe9",
      brand: "#2b48d6",
      levelInk: "#e8ecf4",
      qrTile: "#ffffff",
      qrInk: "#141b2d",
    },
    night: {
      night: true,
      top: "#171d2b",
      topInk: "#e8ecf4",
      topMuted: "#9aa4b8",
      topLine: "rgba(232,236,244,.18)",
      accent: "#d9bb52",
      bottom: "#0f1420",
      clasp: "#1b2333",
      claspLine: "rgba(232,236,244,.10)",
      ink: "#e8ecf4",
      ink2: "#b7c0d1",
      ink3: "#9aa4b8",
      rule: "#2c3546",
      brand: "#8fa3ff",
      levelInk: "#e8ecf4",
      qrTile: "#e8ecf4",
      qrInk: "#0f1420",
    },
  };

  /* The product's own faces. The word is set in the learning face —
     Atkinson Hyperlegible Next — not a fashionable stand-in; the
     wordmark and the one footer line use Bricolage Grotesque; the
     dictionary and the body keep their established faces. */
  const FACE = {
    hero: "'Atkinson Hyperlegible Next', 'Atkinson Hyperlegible', 'Segoe UI', system-ui, sans-serif",
    display: "'Bricolage Grotesque', 'Atkinson Hyperlegible Next', 'Segoe UI', system-ui, sans-serif",
    body: "'Atkinson Hyperlegible Next', 'Atkinson Hyperlegible', 'Segoe UI', system-ui, sans-serif",
    arabic: "'IBM Plex Sans Arabic', 'Segoe UI', Tahoma, sans-serif",
    ipa: "'Charis SIL', 'Doulos SIL', 'Noto Serif', Georgia, serif",
  };

  const px = (n) => Math.round(n * 100) / 100;
  const clip = (v, n) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, n);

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
    const track = (size) => px(-0.02 * size);
    const metrics = (lines, size, lh) => {
      const base = baseline(ctx, size, lh);
      const last = ctx.measureText(lines[lines.length - 1] || "");
      const inkDescent = Math.max(0, last.actualBoundingBoxDescent || 0);
      return {
        baseline: base,
        inkDescent,
        h: base + (lines.length - 1) * lh + inkDescent + F.accentGap + F.accentH,
      };
    };
    for (let size = F.wordMax; size >= F.wordMin; size -= 2) {
      ctx.font = `700 ${size}px ${FACE.hero}`;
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
      ctx.font = `700 ${size}px ${FACE.hero}`;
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
    return { text, lines, size: s, lh: lhPx, baseline: base, h: lines.length * lhPx, font: fontSpec, rtl: dir, clipped: raw.length > maxLines };
  }

  function measureMeta(ctx, data, F, maxW) {
    const parts = [];
    if (data.type) parts.push({ kind: "type", text: clip(data.type, 24).toUpperCase() });
    if (data.ipa) parts.push({ kind: "ipa", text: clip(data.ipa, 64) });
    if (!parts.length) return null;

    const gap = F.metaGap;
    const ruleW = 1;
    const measure = (list) => {
      let total = 0;
      list.forEach((p, i) => {
        if (p.kind === "type") {
          ctx.font = `600 ${F.metaSize}px ${FACE.body}`;
          ctx.letterSpacing = `${px(0.14 * F.metaSize)}px`;
          p.textW = ctx.measureText(p.text).width;
          p.w = p.textW;
        } else {
          ctx.font = `400 ${F.ipaSize}px ${FACE.ipa}`;
          ctx.letterSpacing = "0px";
          p.textW = ctx.measureText(p.text).width;
          p.w = p.textW;
        }
        total += p.w + (i ? gap * 2 + (list.length > 1 ? ruleW : 0) : 0);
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
      if (i) x += gap * 2 + ruleW;
      p.x = x;
      x += p.w;
    });

    const h = Math.max(F.metaH, F.ipaSize * 1.2);
    return { parts: list, w: total, h, gap, ruleW, ruleH: F.metaRule };
  }

  function measureArabic(ctx, text, maxW, F, scale) {
    let size = F.arMax * scale;
    let raw = [];
    for (; size >= F.arMax * scale * 0.68; size -= 1) {
      ctx.font = `600 ${size}px ${FACE.arabic}`;
      raw = wrap(ctx, text, maxW);
      if (raw.length <= F.arLines) break;
    }
    ctx.font = `600 ${size}px ${FACE.arabic}`;
    if (!raw.length) raw = wrap(ctx, text, maxW);

    const clipped = raw.length > F.arLines;
    const lines = clampLines(ctx, raw, F.arLines, maxW);
    const lh = size * F.arLh;
    let ascent = 0;
    let descent = 0;
    lines.forEach((line) => {
      const m = ctx.measureText(line);
      ascent = Math.max(ascent, m.actualBoundingBoxAscent || size * 0.78);
      descent = Math.max(descent, m.actualBoundingBoxDescent || size * 0.22);
    });
    /* Measure the ink, not the line boxes: Arabic diacritics sit far
       above the nominal line height, and a line-box block leaves the
       blue rule floating well above the letters. */
    const inkH = ascent + descent + Math.max(0, lines.length - 1) * lh;
    const textH = inkH + size * 0.04;

    /* The eyebrow names the block in the card's small-label voice; the
       short blue rule rides beside it, so the label costs no more height
       than the hairline it replaces. */
    const label = "ARABIC MEANING";
    ctx.font = `600 ${F.labelSize}px ${FACE.body}`;
    ctx.letterSpacing = `${px(F.labelTrack * F.labelSize)}px`;
    const labelW = ctx.measureText(label).width;
    ctx.letterSpacing = "0px";
    const ruleH = Math.max(3, F.arRuleH * scale);
    const eyebrowH = Math.max(F.labelH, ruleH);

    return {
      text, lines, size, lh, ascent, descent, textH,
      label, labelW, eyebrowH, ruleH,
      ruleW: F.arRuleW, ruleGap: F.arRuleGap,
      labelGap: F.labelGap * Math.min(1.3, scale),
      /* rule + label sit on one line; only the label's descent and the
         gap below it add height. */
      h: eyebrowH + F.labelGap * Math.min(1.3, scale) + textH,
      clipped, rtl: true,
    };
  }

  /* ── Layout: hero, learning field, scan footer ─────────────────── */

  function layoutHeader(ctx, data, F, C) {
    const x = F.padX;
    const maxW = F.w - F.padX * 2;
    const levelText = data.level ? clip(data.level, 4).toUpperCase() : "";
    let levelW = 0;
    if (levelText) {
      ctx.font = `700 ${F.levelSize}px ${FACE.body}`;
      levelW = Math.max(F.levelH + 14, Math.ceil(ctx.measureText(levelText).width) + F.levelPad * 2);
    }
    const levelH = levelText ? F.levelH : 0;
    const brandH = Math.max(F.brandMark, F.brandName * 1.2, levelH);
    const brandY = F.padTop;

    const meta = measureMeta(ctx, data, F, maxW);
    const sense = data.sense
      ? measureLines(ctx, data.sense, maxW, F.senseSize, F.senseLh, F.senseLines, FACE.body, 400)
      : null;
    const metaH = meta ? meta.h : 0;
    const senseH = sense ? sense.h : 0;

    const chrome = F.padTop + brandH + F.gapBrand
      + (meta ? metaH + F.gapMeta : 0)
      + (sense ? F.gapSense + senseH : 0)
      + F.padBottom;
    const maxWordH = Math.max(F.wordMin * F.wordLh, F.split - chrome);
    const word = chooseWord(ctx, data.word, F, maxW, maxWordH);

    const groupH = (meta ? metaH + F.gapMeta : 0)
      + word.h
      + (sense ? F.gapSense + senseH : 0);

    /* The entry block sits optically centred between the brand row and
       the split, but never closer to either edge than the field's
       padding. On a full card it locks to the paddings; on a short one
       the air above and below stays even instead of pooling in one
       dead band. */
    const free = Math.max(0, F.split - (brandY + brandH) - groupH);
    const gapBrand = Math.min(
      Math.max(0, free - F.padBottom),
      Math.max(F.gapBrand, free / 2),
    );
    const extra = Math.max(0, free - gapBrand);
    const contentH = F.padTop + brandH + gapBrand + groupH;

    const metaY = brandY + brandH + gapBrand;
    const wordY = metaY + (meta ? metaH + F.gapMeta : 0);
    const accentY = wordY + word.h - F.accentH;
    const senseY = wordY + word.h + F.gapSense;
    const accentW = Math.min(maxW, Math.max(F.accentMin,
      Math.min(F.accentMax, Math.round(Math.max(...word.widths, 0) * 0.44))));

    return {
      h: F.split, x, maxW, brandH, brandY, levelText, levelW, levelH,
      levelX: F.w - F.padX - levelW,
      levelY: brandY + (brandH - levelH) / 2,
      meta, sense, word, metaY, wordY, accentY, accentW, senseY,
      contentH, extra, gapBrand,
    };
  }

  function bodyRhythm(blocks, F, scale) {
    const arGap = F.bodyGapAr * scale;
    const defGap = F.bodyGapDef * scale;
    const gaps = [];
    for (let i = 0; i < blocks.length - 1; i++) {
      gaps.push(blocks[i].kind === "ar" ? arGap : defGap);
    }
    const h = blocks.reduce((n, b) => n + b.h, 0) + gaps.reduce((n, g) => n + g, 0);
    return { gap: arGap, arGap, defGap, gaps, h };
  }

  function measureBody(ctx, data, F, scale, includeExample) {
    const maxW = F.w - F.padX * 2;
    const defMaxW = Math.round(maxW * (F.large ? 0.86 : 0.9));
    const exMaxW = Math.max(120, defMaxW - (F.exRule + F.exGap) * scale);
    const ar = data.arabic ? measureArabic(ctx, data.arabic, maxW, F, scale) : null;
    const def = data.definition
      ? measureLines(ctx, data.definition, defMaxW, F.defSize * scale, F.defLh, F.defLines, FACE.body, 400)
      : null;
    const ex = includeExample && data.example
      ? measureLines(ctx, data.example, exMaxW, F.exSize * scale, F.exLh, F.exLines, FACE.body, 400)
      : null;
    const blocks = [];
    if (ar) blocks.push({ kind: "ar", ...ar });
    if (def) blocks.push({ kind: "def", ...def });
    if (ex) {
      /* The label is the divider above the quote; measuring it with the
         example keeps the block honest instead of letting it overlap
         the definition on a tight card. */
      ex.textH = ex.h;
      ex.labelH = F.labelH;
      ex.labelGap = F.exLabelGap * Math.min(1.4, scale);
      ex.h = ex.labelH + ex.labelGap + ex.textH;
      blocks.push({ kind: "ex", ...ex, rule: F.exRule, gap: F.exGap * scale });
    }
    const rhythm = bodyRhythm(blocks, F, scale);
    return { scale, ar, def, ex, blocks, ...rhythm, maxW, defMaxW, exMaxW };
  }

  function layoutBody(ctx, data, F, C, available, includeExample) {
    const count = (data.arabic ? 1 : 0) + (data.definition ? 1 : 0) + (includeExample && data.example ? 1 : 0);
    const onlyArabic = count === 1 && data.arabic;
    const maxScale = F.bodyScale * (count <= 1 ? (onlyArabic ? 1.45 : 1.25) : count === 2 ? 1.08 : 1);
    const hasClip = (c) => [c.ar, c.def, c.ex].some((b) => b && b.clipped);

    let best = null;
    for (let scale = maxScale; scale >= F.bodyScaleMin; scale -= 0.04) {
      const candidate = measureBody(ctx, data, F, scale, includeExample);
      if (hasClip(candidate)) continue;
      best = candidate;
      if (candidate.h <= available + 0.5) break;
    }
    if (!best) best = measureBody(ctx, data, F, F.bodyScaleMin, includeExample);

    if (best.h > available + 0.5 && includeExample) {
      return layoutBody(ctx, data, F, C, available, false);
    }

    /* When the entry is simply too long for the card, keep the whole
       meaning rather than an ellipsis: drop the example, allow one
       fewer line for Arabic and English, and let the scale settle. */
    if (best.h > available + 0.5) {
      const scale = F.bodyScaleMin;
      const maxW = F.w - F.padX * 2;
      const defMaxW = Math.round(maxW * (F.large ? 0.86 : 0.9));
      const ar = data.arabic
        ? measureArabic(ctx, data.arabic, maxW, { ...F, arLines: Math.max(1, F.arLines - 1) }, scale)
        : null;
      const def = data.definition
        ? measureLines(ctx, data.definition, defMaxW, F.defSize * scale, F.defLh, Math.max(1, F.defLines - 1), FACE.body, 400)
        : null;
      const blocks = [];
      if (ar) blocks.push({ kind: "ar", ...ar });
      if (def) blocks.push({ kind: "def", ...def });
      const rhythm = bodyRhythm(blocks, F, scale);
      best = { scale, ar, def, ex: null, blocks, ...rhythm, maxW, defMaxW, exMaxW: defMaxW };
    }

    /* A card with only a translation should read as a translation
       card, not one small line floating in an empty page. Grow the
       Arabic to a deliberate share of the field, then centre it. */
    if (best.blocks.length === 1 && best.blocks[0].kind === "ar" && best.ar) {
      const target = Math.min(available * (F.large ? 0.62 : 0.58), F.large ? 430 : 250);
      if (target > best.ar.h + 1) {
        let grown = null;
        for (let s = best.scale * 1.9; s > best.scale; s -= 0.06) {
          const cand = measureArabic(ctx, data.arabic, F.w - F.padX * 2, F, s);
          if (!cand.clipped && cand.h <= target) { grown = cand; break; }
        }
        if (grown && grown.size > best.ar.size) {
          best.ar = grown;
          best.blocks = [{ kind: "ar", ...grown }];
          best.h = grown.h;
          best.gaps = [];
        }
      }
    }

    /* A definition-only card gets the same courtesy: a little more
       type, still inside the field's quiet measure. */
    if (best.blocks.length === 1 && best.blocks[0].kind === "def" && best.def) {
      const target = Math.min(available * (F.large ? 0.52 : 0.48), F.large ? 340 : 190);
      if (target > best.def.h + 1) {
        let grown = null;
        for (let s = best.scale * 1.7; s > best.scale; s -= 0.05) {
          const cand = measureLines(ctx, data.definition, best.defMaxW, F.defSize * s, F.defLh, F.defLines, FACE.body, 400);
          if (!cand.clipped && cand.h <= target) { grown = cand; break; }
        }
        if (grown && grown.size > best.def.size) {
          best.def = grown;
          best.blocks = [{ kind: "def", ...grown }];
          best.h = grown.h;
          best.gaps = [];
        }
      }
    }

    /* Spare height opens the gap after the Arabic first; whatever is
       left centres the cluster. The footer stays where it is. */
    const extra = Math.max(0, available - best.h);
    const grows = best.blocks.length > 1 && best.blocks[0].kind === "ar";
    const cap = F.bodyGapMax * best.scale;
    const extraGap = grows ? Math.min(extra, Math.max(0, cap - best.gaps[0])) : 0;
    best.extraGap = extraGap;
    best.top = Math.max(0, (available - best.h - extraGap) / 2);
    return best;
  }

  function layoutFooter(ctx, F, C) {
    const footerY = F.h - F.footerH;
    const plateW = F.plateW;
    const plateH = F.plateH;
    const plateX = F.w - plateW;
    const plateY = F.h - plateH;
    const qr = F.qr;
    const tile = F.qrTile;
    const qrX = plateX + (plateW - qr) / 2;
    const qrY = plateY + (plateH - qr) / 2;
    const textX = F.padX;
    const textW = plateX - (F.large ? 72 : 56) - textX;

    const ctaText = "Keep this word.";
    let ctaSize = F.ctaSize;
    let ctaFont = `600 ${ctaSize}px ${FACE.display}`;
    ctx.font = ctaFont;
    while (ctaSize > F.ctaSize * 0.78 && ctx.measureText(ctaText).width > textW) {
      ctaSize -= 1;
      ctaFont = `600 ${ctaSize}px ${FACE.display}`;
      ctx.font = ctaFont;
    }
    const ctaLh = ctaSize * 1.16;
    const cta = { text: ctaText, size: ctaSize, lh: ctaLh, h: ctaLh, font: ctaFont };
    const ctaBaseOffset = baseline(ctx, cta.size, cta.h);

    const subText = "Scan to add it. Free, no account, works offline.";
    let subSize = F.subSize;
    let subFont = `400 ${subSize}px ${FACE.body}`;
    ctx.font = subFont;
    while (subSize > F.subSize * 0.82 && ctx.measureText(subText).width > textW) {
      subSize -= 1;
      subFont = `400 ${subSize}px ${FACE.body}`;
      ctx.font = subFont;
    }
    const subLh = subSize * 1.35;
    const sub = { text: subText, size: subSize, lh: subLh, h: subLh, font: subFont };
    const subBaseOffset = baseline(ctx, sub.size, sub.h);

    const brandText = "VocabStudy";
    const domainText = "vocabstudy.nagdista.com";
    const sepText = " · ";
    ctx.font = `600 ${F.brandSize}px ${FACE.body}`;
    const brandW = ctx.measureText(brandText).width;
    ctx.font = `400 ${F.domainSize}px ${FACE.body}`;
    const domainW = ctx.measureText(domainText).width;
    const sepW = ctx.measureText(sepText).width;
    const colH = Math.max(F.markSize, F.brandSize * 1.3, F.domainSize * 1.3);
    const col = {
      markSize: F.markSize, brandText, brandSize: F.brandSize, brandW,
      domainText, domainSize: F.domainSize, domainW, sepText, sepW,
      h: colH, gap: F.colGap,
    };

    /* The copy is anchored to the scan window, not to the band: the
       colophon starts on the code's top edge, the CTA baseline sits
       just above its bottom edge. The air between them is the pause. */
    const qrTop = qrY;
    const qrBottom = qrY + qr;
    const ctaBase = qrBottom - (F.large ? 20 : 16);
    const subBase = ctaBase - ctaBaseOffset - F.ctaGap - sub.h + subBaseOffset;
    const colTop = qrTop;

    return {
      y: footerY, h: F.footerH, plateW, plateH, plateX, plateY,
      tile, tileX: plateX + (plateW - tile) / 2, tileY: plateY + (plateH - tile) / 2,
      qr, qrX, qrY, textX, textW, cta, sub, col,
      ctaBase, subBase, colTop,
    };
  }

  function layoutCard(ctx, data, F, C, link) {
    const header = layoutHeader(ctx, data, F, C);
    const footer = layoutFooter(ctx, F, C);
    const bodyTop = F.split;
    const footerY = footer.y;
    const available = Math.max(0, footerY - bodyTop - F.bodyPadTop - F.bodyGapFooter);
    const body = layoutBody(ctx, data, F, C, available, true);

    let y = bodyTop + F.bodyPadTop + body.top;
    body.blocks.forEach((b, i) => {
      b.y = y;
      y += b.h;
      if (i < body.blocks.length - 1) y += (body.gaps[i] || 0) + (i === 0 ? body.extraGap : 0);
    });

    return {
      w: F.w, h: F.h, split: F.split,
      header, body, bodyTop, bodyH: footerY - bodyTop,
      footerY, footer, link,
    };
  }

  /* ── Drawing ───────────────────────────────────────────────────── */

  function drawHeader(ctx, F, C, L) {
    const h = L.header;
    const markY = h.brandY + (h.brandH - F.brandMark) / 2;
    drawMark(ctx, h.x, markY, F.brandMark, C.topInk, C.accent, 3.4);

    const tx = h.x + F.brandMark + F.brandGap;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.direction = "ltr";
    ctx.fillStyle = C.topInk;
    ctx.font = `700 ${F.brandName}px ${FACE.display}`;
    ctx.letterSpacing = `${px(-0.02 * F.brandName)}px`;
    const brandLh = F.brandName * 1.16;
    ctx.fillText("VocabStudy", tx, h.brandY + (h.brandH - brandLh) / 2 + baseline(ctx, F.brandName, brandLh));
    ctx.letterSpacing = "0px";

    if (h.levelText) {
      rrect(ctx, h.levelX + 0.5, h.levelY + 0.5, h.levelW - 1, h.levelH - 1, 2);
      ctx.strokeStyle = C.topLine;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.font = `700 ${F.levelSize}px ${FACE.body}`;
      ctx.letterSpacing = `${px(0.08 * F.levelSize)}px`;
      ctx.fillStyle = C.levelInk;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(h.levelText, h.levelX + h.levelW / 2, h.levelY + h.levelH / 2 + 1);
      ctx.letterSpacing = "0px";
      ctx.textAlign = "left";
    }

    if (h.meta) {
      const my = h.metaY + h.meta.h / 2 + 1;
      h.meta.parts.forEach((p) => {
        if (p.kind === "type") {
          ctx.font = `600 ${F.metaSize}px ${FACE.body}`;
          ctx.letterSpacing = `${px(0.14 * F.metaSize)}px`;
          ctx.fillStyle = C.topInk;
        } else {
          ctx.font = `400 ${F.ipaSize}px ${FACE.ipa}`;
          ctx.letterSpacing = "0px";
          ctx.fillStyle = C.topMuted;
        }
        ctx.textBaseline = "middle";
        ctx.fillText(p.text, h.x + p.x, my);
      });
      ctx.letterSpacing = "0px";
      if (h.meta.parts.length > 1) {
        const first = h.meta.parts[0];
        const ruleX = h.x + first.x + first.w + h.meta.gap;
        ctx.fillStyle = C.topLine;
        ctx.fillRect(ruleX, my - h.meta.ruleH / 2, h.meta.ruleW, h.meta.ruleH);
      }
    }

    const word = h.word;
    ctx.font = `700 ${word.size}px ${FACE.hero}`;
    ctx.letterSpacing = `${px(-0.02 * word.size)}px`;
    ctx.fillStyle = C.topInk;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.direction = "ltr";
    word.lines.forEach((line, i) => {
      ctx.fillText(line, h.x, h.wordY + word.baseline + i * word.lh);
    });
    ctx.letterSpacing = "0px";

    ctx.fillStyle = C.accent;
    ctx.fillRect(h.x, h.accentY, h.accentW, F.accentH);

    if (h.sense) {
      ctx.font = h.sense.font;
      ctx.fillStyle = C.topMuted;
      ctx.textAlign = h.sense.rtl ? "right" : "left";
      ctx.textBaseline = "alphabetic";
      ctx.direction = h.sense.rtl ? "rtl" : "ltr";
      const tx2 = h.sense.rtl ? h.x + h.maxW : h.x;
      h.sense.lines.forEach((line, i) => {
        ctx.fillText(line, tx2, h.senseY + h.sense.baseline + i * h.sense.lh);
      });
      ctx.direction = "ltr";
      ctx.textAlign = "left";
    }
  }

  function drawText(ctx, b, x, maxW, color) {
    ctx.font = b.font;
    ctx.fillStyle = color;
    ctx.direction = b.rtl ? "rtl" : "ltr";
    ctx.textAlign = b.rtl ? "right" : "left";
    ctx.textBaseline = "alphabetic";
    const tx = b.rtl ? x + maxW : x;
    b.lines.forEach((line, i) => ctx.fillText(line, tx, b.y + b.baseline + i * b.lh));
    ctx.direction = "ltr";
    ctx.textAlign = "left";
  }

  function drawArabic(ctx, F, b, x, maxW, C) {
    const right = x + maxW;
    const labelY = b.y + b.eyebrowH / 2;
    ctx.fillStyle = C.brand;
    ctx.fillRect(right - b.labelW - b.ruleGap - b.ruleW, labelY - b.ruleH / 2, b.ruleW, b.ruleH);

    ctx.font = `600 ${F.labelSize}px ${FACE.body}`;
    ctx.letterSpacing = `${px(F.labelTrack * F.labelSize)}px`;
    ctx.fillStyle = C.ink3;
    ctx.direction = "ltr";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(b.label, right, labelY + 1);
    ctx.letterSpacing = "0px";

    ctx.font = `600 ${b.size}px ${FACE.arabic}`;
    ctx.fillStyle = C.ink;
    ctx.direction = "rtl";
    ctx.textAlign = "right";
    ctx.textBaseline = "alphabetic";

    /* Centre the ink, not the line boxes. Arabic ascenders and
       diacritics sit well above the nominal line height, so a
       line-box centre leaves the word visibly high. */
    const textTop = b.y + b.eyebrowH + b.labelGap;
    const inkH = b.ascent + b.descent + Math.max(0, b.lines.length - 1) * b.lh;
    const top = textTop + (b.textH - inkH) / 2;
    const baseline = top + b.ascent;
    b.lines.forEach((line, i) => ctx.fillText(line, right, baseline + i * b.lh));
    ctx.direction = "ltr";
    ctx.textAlign = "left";
  }

  function drawExample(ctx, F, b, x, maxW, C) {
    const ruleX = b.rtl ? x + maxW - b.rule : x;
    ctx.fillStyle = C.rule;
    ctx.fillRect(ruleX, b.y, b.rule, b.h);

    const tx = b.rtl ? x + maxW - b.rule - b.gap : x + b.rule + b.gap;
    ctx.font = `600 ${F.labelSize}px ${FACE.body}`;
    ctx.letterSpacing = `${px(F.labelTrack * F.labelSize)}px`;
    ctx.fillStyle = C.ink3;
    ctx.direction = "ltr";
    ctx.textAlign = b.rtl ? "right" : "left";
    ctx.textBaseline = "middle";
    ctx.fillText("EXAMPLE", tx, b.y + b.labelH / 2 + 1);
    ctx.letterSpacing = "0px";

    ctx.font = b.font;
    ctx.fillStyle = C.ink2;
    ctx.direction = b.rtl ? "rtl" : "ltr";
    ctx.textAlign = b.rtl ? "right" : "left";
    ctx.textBaseline = "alphabetic";
    const textTop = b.y + b.labelH + b.labelGap;
    b.lines.forEach((line, i) => ctx.fillText(line, tx, textTop + b.baseline + i * b.lh));
    ctx.direction = "ltr";
    ctx.textAlign = "left";
  }

  function drawBody(ctx, F, C, L) {
    const { body } = L;
    if (!body.blocks.length) return;
    const x = F.padX;
    const maxW = F.w - F.padX * 2;
    body.blocks.forEach((b) => {
      if (b.kind === "ar") drawArabic(ctx, F, b, x, maxW, C);
      else if (b.kind === "def") drawText(ctx, b, x, maxW, C.ink);
      else if (b.kind === "ex") drawExample(ctx, F, b, x, maxW, C);
    });
  }

  function drawFooter(ctx, F, C, L) {
    const f = L.footer;

    /* The clasp is the card's second ink field: a corner plate cut by
       the trim, holding one white scan window. No band, no full-width
       rule; Night adds a 1px keyline so the plate keeps its edge. */
    ctx.fillStyle = C.clasp;
    ctx.fillRect(f.plateX, f.plateY, f.plateW, f.plateH);
    if (C.claspLine) {
      ctx.fillStyle = C.claspLine;
      ctx.fillRect(f.plateX, f.plateY, f.plateW, 1);
      ctx.fillRect(f.plateX, f.plateY, 1, f.plateH);
    }
    ctx.fillStyle = C.qrTile;
    ctx.fillRect(f.tileX, f.tileY, f.tile, f.tile);

    drawQr(ctx, L.link, f.qrX, f.qrY, f.qr, C);

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.direction = "ltr";

    const col = f.col;
    const markY = f.colTop + (col.h - col.markSize) / 2;
    drawMark(ctx, f.textX, markY, col.markSize, C.ink, C.accent, 3.4);
    const tx = f.textX + col.markSize + col.gap;
    ctx.font = `600 ${col.brandSize}px ${FACE.body}`;
    const brandLh = col.brandSize * 1.3;
    const brandBase = f.colTop + (col.h - brandLh) / 2 + baseline(ctx, col.brandSize, brandLh);
    ctx.fillStyle = C.ink2;
    ctx.fillText(col.brandText, tx, brandBase);

    ctx.font = `400 ${col.domainSize}px ${FACE.body}`;
    const domainLh = col.domainSize * 1.3;
    const domainBase = f.colTop + (col.h - domainLh) / 2 + baseline(ctx, col.domainSize, domainLh);
    const sepX = tx + col.brandW;
    ctx.fillStyle = C.ink3;
    ctx.fillText(col.sepText, sepX, domainBase);
    ctx.fillText(col.domainText, sepX + col.sepW, domainBase);

    ctx.font = f.sub.font;
    ctx.fillStyle = C.ink2;
    ctx.fillText(f.sub.text, f.textX, f.subBase);

    ctx.font = f.cta.font;
    ctx.letterSpacing = `${px(-0.015 * f.cta.size)}px`;
    ctx.fillStyle = C.brand;
    ctx.fillText(f.cta.text, f.textX - (F.large ? 3 : 2), f.ctaBase);
    ctx.letterSpacing = "0px";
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

    /* The white window is the quiet zone: the code is centred inside
       it with at least four modules of light on every side. */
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
    const base = FORMATS[format];
    const blank = !data.arabic && !data.definition && !data.example;
    const F = blank ? { ...base, split: base.h - base.footerH } : base;
    const C = THEMES[theme];
    canvas.width = F.w;
    canvas.height = F.h;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, F.w, F.h);

    ctx.fillStyle = C.top;
    ctx.fillRect(0, 0, F.w, F.split);
    ctx.fillStyle = C.bottom;
    ctx.fillRect(0, F.split, F.w, F.h - F.split);

    const L = layoutCard(ctx, data, F, C, link);
    drawHeader(ctx, F, C, L);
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
    const arabic = "مرحبا بالعالم";
    const ipa = "əˈraɪv ʃ θ ð ŋ";
    const list = [
      ["700 100px 'Atkinson Hyperlegible Next'", "VocabStudy"],
      ["500 100px 'Atkinson Hyperlegible Next'", "VocabStudy"],
      ["400 100px 'Atkinson Hyperlegible Next'", "VocabStudy"],
      ["700 100px 'Bricolage Grotesque'", "VocabStudy"],
      ["600 100px 'Bricolage Grotesque'", "Keep this word."],
      ["400 100px 'Charis SIL'", ipa],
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
