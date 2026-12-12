# UI/UX Tips & Tricks: A Field Guide for the Building Agent

> **Audience:** an AI coding agent building and refining a cross-platform app (mobile + desktop).  
> **Author's stance:** written from the perspective of a senior product designer with 30 years of experience in UI, UX, and visual design.  
> **Purpose:** to open your mind to ideas, techniques, and decision rules that raise the app from "functional but obviously generated" to "feels like a world-class product."

---

## 0. How to use this document

**This is a menu of ideas, not a rigid template.** Do not copy examples literally. Every app has its own subject, audience, and personality. Use this guide to:

1. **Diagnose** what is weak in the current app (Sections 1, 2, 20, 22).
2. **Choose** deliberate design decisions instead of defaults (Sections 3 to 19).
3. **Verify** your work against concrete checklists (Section 22).

**Operating rules for you, the agent:**

- **Never invent a value inline.** Every color, font size, spacing, radius, shadow, duration, and z-index must come from a design token (Section 3). If you need a new value, add a token, do not hard-code.
- **Never design a page in isolation.** Before building or editing any page, look at at least two existing pages and the component inventory. New work must be indistinguishable in "DNA" from existing work.
- **Never leave a gray box where an image should be.** Use real imagery, a designed placeholder, or an SVG/CSS-generated visual (Section 8).
- **Always check both mobile (390px wide) and desktop (1440px wide)** before calling anything done. Desktop looking good is not proof mobile does.
- **Never ship without all states:** loading, empty, error, success, disabled (Section 14).
- **Critique your own output.** Take screenshots, look at them like a hostile art director, then fix (Section 22).
- **Ask yourself on every screen:** "What is the one thing the user should do here? Is that obvious within 2 seconds?"

---

## 1. Diagnosis: why apps look amateur or "obviously AI-generated"

If the app feels cheap even though nothing is "broken," the cause is almost always one or more of these. Learn to recognize them.

### 1.1 The root causes

|#|Symptom|Real cause|
|---|---|---|
|1|Feels generic, "template-y"|Default component library styling with no theming; default fonts (Inter/system), default slate-gray + indigo/blue|
|2|Pages feel like different apps|No shared token system; each page invented its own sizes, colors, and spacing|
|3|Lifeless, flat, text-heavy|No photography, no illustration, no texture, no brand imagery, no depth|
|4|Looks great on desktop, broken on mobile|Designed desktop-first and merely "shrunk"; touch targets, nav pattern, and density never redesigned|
|5|Everything has the same visual weight|No hierarchy: same card, same radius, same shadow, same font weight everywhere|
|6|Colors feel random or garish|No palette structure (neutral scale + one accent + semantic colors); too many hues|
|7|Typography feels inconsistent|No type scale; font sizes chosen per page; too many weights|
|8|Static and dead|No feedback motion, no transitions, no skeletons; or the opposite: fade-up on everything|
|9|Empty screens look broken|Empty, loading, and error states were never designed|
|10|Feels "AI-made"|Recognizable tells (see 1.2)|

### 1.2 The "generated UI" tells: avoid these as _defaults_

These are not forbidden, but they are what appears when nobody made a decision. If you use one, it must be because the brand calls for it.

- Warm cream background + high-contrast serif headline + terracotta/clay accent.
- Near-black background + a single acid-green / neon accent.
- Purple-to-blue gradient on buttons, hero text, or backgrounds.
- A hero with a pill badge ("New") above a centered headline, two buttons below, and a gradient glow behind.
- A three-column "features" grid of identical rounded cards, each with a small icon on top.
- One border radius (e.g., 16px) and one soft grey shadow applied to every element regardless of importance.
- Tracked-out ALL-CAPS eyebrow label above every heading.
- Emoji used as icons or as heading decoration.
- Fade-up-on-scroll animation on every section, hover-lift on every card.
- Glassmorphism (blur + translucent) everywhere.
- Generic copy: "Seamless. Powerful. Effortless." / "Welcome to your dashboard."
- Dividers, badges, and borders everywhere "to add structure."
- Meta strings joined with middle dots ("A · B · C") and arrows appended to every link ("Learn more →").
- Pure `#000` text on pure `#fff`, or tinted near-black `#0B0B0B`/`#111` used mechanically.
- Lorem ipsum or "Item 1, Item 2" placeholder content left in.

**Rule:** a default is allowed only if you can say _why it fits this product_. Otherwise make a different, specific choice.

### 1.3 What "global-quality" apps actually do differently

When you open an app that feels international-grade, it usually has:

1. **A strong, simple system** (few colors, one or two fonts, strict spacing) applied _ruthlessly_.
2. **Real imagery and illustration** with one consistent art direction.
3. **Clear hierarchy**: one hero element per screen; everything else is quiet.
4. **Generous whitespace** and confident, large typography at key moments.
5. **Micro-interactions** that respond to the user (press, toggle, success) rather than decorative loops.
6. **Platform-appropriate layouts**: bottom tabs and sheets on mobile; sidebars and multi-pane on desktop.
7. **Polish in the edges:** empty states, error messages, skeletons, favicon, 404 page, splash, OG image, scrollbars, selection color.
8. **Copy with a voice**: specific, human, short.
9. **Real-feeling data** in every mockup: real names, real numbers, real images.

---

## 2. The process: audit, system, rebuild, verify

Do not start by "making things prettier." Follow this order.

### Step 1: Audit (read before you touch)

1. List every page/route and every reusable component.
2. Grep the codebase for raw values:
    - Hex/rgb colors outside the token file.
    - `font-size` / Tailwind `text-[..px]` arbitrary values.
    - Arbitrary spacing like `p-[13px]`, `mt-[22px]`.
    - Multiple `border-radius` values.
    - Multiple shadow definitions.
3. Build an **inconsistency inventory**: "Page A H1 = 32px/700, Page B H1 = 24px/600, Page C H1 = 40px/800." Fix by _consolidation_, not by adding more.
4. Screenshot every page at **390px** and **1440px**. Annotate problems.

### Step 2: Establish the system (single source of truth)

Create (or repair) these artifacts:

- `tokens` (CSS variables / Tailwind theme / theme object): color, type, space, radius, shadow, motion, z-index, breakpoints.
- A **component inventory** with one canonical version of each: Button, Input, Select, Checkbox/Radio/Switch, Card, List item, Modal/Sheet, Toast, Tabs, Nav, Badge, Avatar, Tooltip, Table, Empty state, Skeleton, Page header.
- **Page templates/shells:** the layout skeleton every page must use (Section 11).
- A **living style guide page** (e.g., `/design-system` or Storybook) rendering every token and every component in every state, at mobile and desktop widths. This page is your regression test: if something looks off there, it is off everywhere.

### Step 3: Rebuild bottom-up

Tokens → primitives (Button, Input) → composites (Card, Form, Nav) → page templates → pages. Never skip levels. Do not patch individual pages with local overrides.

### Step 4: Verify

Run the checklists in Section 22, with screenshots at multiple widths, before reporting completion.

### Step 5: Maintain

Whenever a new need arises: (a) check if an existing token/component covers it, (b) if not, extend the system, (c) then use it. Never fork styles locally.

---

## 3. Design tokens: the consistency engine

Consistency is not taste, it is **mechanics**. If every page pulls from the same tokens, pages cannot drift apart.

### 3.1 Token categories

```css
:root {
  /* ---------- Color (semantic, not literal) ---------- */
  --color-bg:            /* page background */;
  --color-surface:       /* cards, sheets */;
  --color-surface-2:     /* nested / hover surfaces */;
  --color-border:        /* default hairlines */;
  --color-border-strong: /* inputs, emphasized dividers */;
  --color-text:          /* primary text */;
  --color-text-muted:    /* secondary text */;
  --color-text-subtle:   /* tertiary / placeholders */;
  --color-accent:        /* brand action color */;
  --color-accent-hover:  ;
  --color-accent-soft:   /* tinted background for accent */;
  --color-on-accent:     /* text on accent */;
  --color-success: ; --color-warning: ; --color-danger: ; --color-info: ;

  /* ---------- Type ---------- */
  --font-display: ; --font-body: ; --font-mono: ;
  --text-xs: ; --text-sm: ; --text-base: ; --text-lg: ;
  --text-xl: ; --text-2xl: ; --text-3xl: ; --text-4xl: ;

  /* ---------- Space (4px base grid) ---------- */
  --space-1: 4px;  --space-2: 8px;  --space-3: 12px; --space-4: 16px;
  --space-5: 20px; --space-6: 24px; --space-8: 32px; --space-10: 40px;
  --space-12: 48px; --space-16: 64px; --space-24: 96px;

  /* ---------- Radius ---------- */
  --radius-sm: 6px; --radius-md: 10px; --radius-lg: 16px; --radius-full: 999px;

  /* ---------- Elevation ---------- */
  --shadow-1: ; --shadow-2: ; --shadow-3: ;

  /* ---------- Motion ---------- */
  --dur-fast: 120ms; --dur-base: 200ms; --dur-slow: 320ms;
  --ease-out: cubic-bezier(0.22, 1, 0.36, 1);
  --ease-in: cubic-bezier(0.64, 0, 0.78, 0);
  --ease-in-out: cubic-bezier(0.65, 0, 0.35, 1);

  /* ---------- Layers ---------- */
  --z-base: 0; --z-sticky: 100; --z-dropdown: 200;
  --z-overlay: 300; --z-modal: 400; --z-toast: 500;
}
```

### 3.2 Token rules

1. **Name by role, not by value.** `--color-text-muted`, not `--gray-500` in component code. (Keep the raw scale in a lower layer; components consume only semantic tokens.)
2. **Dark mode = re-mapping semantic tokens**, not duplicating components.
3. **No magic numbers.** If a component uses `padding: 14px`, it is a bug. Use `--space-3` (12px) or `--space-4` (16px).
4. **Limit the scale.** Fewer choices produce more consistency. A scale with 8 type sizes and 10 spacing steps is plenty.
5. **Enforce it.** Add a lint step / grep script that fails on hex colors or `px` font sizes outside the token file.

---

## 4. Color

### 4.1 Structure the palette (this alone fixes most "random color" problems)

A professional palette has **five layers**:

1. **Neutrals (a full scale, 10-12 steps):** where 90% of the UI lives (backgrounds, text, borders).
2. **One primary/accent color:** used _only_ for the primary action, active states, and key highlights.
3. **Optional secondary accent:** for a second kind of emphasis (charts, tags). Keep it close in saturation.
4. **Semantic colors:** success, warning, danger, info. They keep their meaning across the whole app.
5. **Surfaces / elevation tints** (especially in dark mode).

### 4.2 The 60-30-10 rule

- ~60% dominant neutral (background)
- ~30% secondary (surfaces, cards, sidebar)
- ~10% accent (CTAs, active states, highlights)

If accent color appears on more than ~10% of the screen, the UI feels loud and the primary action stops standing out.

### 4.3 Make neutrals feel designed

- **Tint your neutrals toward the brand hue** (add 2-6% saturation in the accent's hue). A slightly warm, cool, or green-tinted gray feels intentional; pure gray feels like a default.
- Avoid pure `#000` on pure `#fff` for long text. Use a dark neutral (e.g., L≈12-18%) on an off-white (L≈98-99%), or the reverse in dark mode.
- Build the scale in **OKLCH or HSL** so lightness steps are even. Generate 50→950 steps, then pick roles.

### 4.4 Choosing an accent: decision guide

|Product personality|Hue directions to explore|
|---|---|
|Trust, finance, health|Deep blues, teals, greens|
|Energy, fitness, food|Orange, red-orange, warm yellow, lime|
|Creative, social|Magenta, violet, coral|
|Calm, wellness, nature|Sage, forest, sand, soft teal|
|Premium, editorial|Deep ink + a single metallic/earth accent|
|Playful, kids|Saturated primaries with generous white|

Then **test it**: does white (or near-black) text on the accent pass contrast (Section 17)? Does it still look good at 10% and 90% lightness for tints?

### 4.5 Color usage rules

- **Color must carry meaning.** Red = danger/destructive only. Green = success only. Do not use red for a decorative tag.
- **Never rely on color alone** to convey state (add icon/text).
- **One accent per screen region.** A screen with a blue button, green tag, orange badge, and purple link is noisy.
- **Use tinted backgrounds for soft emphasis** (`accent-soft` + accent text) instead of loud fills for secondary things.
- **Elevation through lightness (dark mode):** higher surfaces get slightly _lighter_; shadows barely work on dark.
- **Image-adjacent color:** when pages include photos, pull the accent or a tint from the dominant image color for cohesion.

### 4.6 Tools to explore (for ideas and generation)

Realtime Colors (preview a palette on a real page), Radix Colors (accessible 12-step scales), Tailwind's default palette (as a scale reference), Coolors, Huemint, Adobe Color, Leonardo (contrast-based scales), OKLCH color pickers.

---

## 5. Gradients: how to use them well

Gradients are what separate "flat template" from "crafted product," but only when restrained.

### 5.1 Principles

1. **Analogous, not opposite.** Keep stops within ~20-60° of hue of each other (e.g., teal→blue, coral→orange, indigo→violet). Wide jumps (e.g., purple→orange) look dated unless it is the brand.
2. **Vary lightness a little, saturation a little.** A gradient from `L 55%` to `L 62%` reads as subtle depth, not a stripe.
3. **Low contrast at large sizes, higher contrast at small sizes.** A full-page gradient should be gentle; a small chip can be bolder.
4. **Add grain/noise** (1-3% opacity SVG noise overlay) to kill banding and add a tactile feel.
5. **Use gradients to guide the eye or build depth, not to decorate.**

### 5.2 Where gradients work

|Use|Technique|
|---|---|
|Hero / section background|Large, soft **mesh** (2-4 blurred radial blobs at 10-30% opacity) on a neutral base|
|Text legibility over photos|**Scrim:** `linear-gradient(to top, rgba(0,0,0,.65), transparent 60%)` over the image|
|Buttons (optional)|Very subtle top-to-bottom lightness shift (3-6%) + 1px inner highlight|
|Borders / outlines|1px gradient border via mask or background-clip for premium cards|
|Progress / charts|Single-hue gradient fills|
|Skeleton shimmer|Moving neutral gradient|
|Avatars / placeholders|Deterministic gradient from the user's id/name|
|Dark-mode depth|Radial accent glow behind a key element at low opacity|

### 5.3 Snippets

```css
/* Soft mesh background */
.hero-bg {
  background:
    radial-gradient(60% 50% at 15% 20%, color-mix(in oklab, var(--color-accent) 22%, transparent), transparent 70%),
    radial-gradient(50% 45% at 85% 10%, color-mix(in oklab, var(--color-accent) 14%, #7aa2ff) , transparent 70%),
    var(--color-bg);
}

/* Photo scrim for legible text */
.card-media::after {
  content: ""; position: absolute; inset: 0;
  background: linear-gradient(to top, rgb(0 0 0 / .68) 0%, rgb(0 0 0 / .25) 45%, transparent 70%);
}

/* Gradient border */
.card-premium {
  border: 1px solid transparent;
  background:
    linear-gradient(var(--color-surface), var(--color-surface)) padding-box,
    linear-gradient(135deg, var(--color-accent), transparent 60%) border-box;
}

/* Grain overlay (inline SVG data-URI or a tiny PNG) to prevent banding */
.grain::before { content:""; position:absolute; inset:0; opacity:.04; pointer-events:none;
  background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>"); }
```

### 5.4 Gradient don'ts

- Gradient on every button, card, and heading at once.
- Rainbow or 4+ unrelated stops.
- Gradient text for body copy or long headings (hurts legibility). Use only for one short display word/number if the brand supports it.
- Gradient behind small text without checking contrast at the _worst_ point of the gradient.

---

## 6. Typography

Typography is ~90% of UI. A clean type system makes a mediocre layout look professional.

### 6.1 Choose fonts deliberately

- **One family is often enough.** Use two only if they are _clearly_ different (e.g., a characterful display face + a neutral text face). Two similar sans-serifs look like a mistake.
- **Avoid the unconsidered default.** Inter and system-ui are excellent but are the default of everything. If you keep it, do so intentionally and add personality elsewhere (weight contrast, size contrast, tracking).
- Match font personality to the product: geometric (friendly/modern), grotesque (neutral/serious), humanist (warm/readable), serif (editorial/premium), rounded (playful), mono (technical).

**Ideas to explore (Google Fonts / Fontsource, free):**

|Vibe|Candidates|
|---|---|
|Neutral modern UI|Geist, Inter, DM Sans, Instrument Sans, Figtree, Onest|
|Friendly / rounded-geometric|Manrope, Plus Jakarta Sans, Outfit, Nunito Sans, Poppins (use sparingly)|
|Techy / sharp|Space Grotesk, Sora, JetBrains Mono (for data/code)|
|Expressive display|Bricolage Grotesque, Clash-style alternatives, Syne, Unbounded|
|Editorial / premium serif|Fraunces, Newsreader, Source Serif 4, Playfair Display, Lora|
|**Arabic / bilingual**|IBM Plex Sans Arabic, Cairo, Tajawal, Readex Pro, Almarai, Noto Sans Arabic, Noto Kufi Arabic, El Messiri (display), Amiri / Noto Naskh Arabic (text serif feel)|

### 6.2 Build a type scale and _use it as roles_

Pick a ratio (1.125-1.25 for dense app UI, 1.25-1.333 for marketing/editorial) and define **roles**, not ad-hoc sizes:

|Role|Mobile|Desktop|Weight|Line-height|Letter-spacing|
|---|---|---|---|---|---|
|Display (hero)|34-40|56-72|600-800|1.05-1.15|-0.02 to -0.03em|
|H1|28-30|36-40|600-700|1.15-1.2|-0.02em|
|H2|22-24|28-30|600|1.25|-0.015em|
|H3|18-20|20-22|600|1.3|-0.01em|
|Body|16|16-17|400|1.5-1.6|0|
|Body small|14|14-15|400|1.45|0|
|Caption / meta|12-13|13|400-500|1.4|+0.01em|
|Label / button|14-15|14-15|500-600|1.2|0 to +0.01em|

**Hard rule:** the same role must look identical on every page. If one page's H1 is 32px and another's is 24px, one of them is a bug. This is the single biggest cause of the "different pages feel like different apps" problem.

### 6.3 Typography rules of thumb

1. **Limit weights to 3-4** (e.g., 400, 500, 600, 700). More weights = noise.
2. **Hierarchy through size AND weight AND color**, not just size. Muted color for secondary text is cheaper than extra sizes.
3. **Line length 45-75 characters** (`max-width: 65ch` for prose). Serif text can be slightly longer; give serif body a bit more line-height.
4. **Line-height inversely related to size:** large headings tight (1.05-1.2), body relaxed (1.5-1.6).
5. **Tighten tracking on large headings** (-0.01 to -0.03em), loosen slightly on small caps/labels.
6. **Never go below 12px** for any text; body never below 14px (16px preferred on mobile).
7. **Use `font-variant-numeric: tabular-nums`** for prices, tables, timers, and anything that changes (prevents jitter).
8. **Left-align body text** (in LTR; right-align in RTL). Center-align only short headings/captions. Never justify narrow columns.
9. **Truncate deliberately:** `text-overflow: ellipsis` / `line-clamp` with a tooltip or expand, never let text break layouts.
10. **Do not use ALL CAPS for labels as a reflex.** When used, keep short and add tracking (+0.04 to +0.08em).
11. **Do not single out one word in a headline** with a different color/italic as a trick. It is a common template tell.
12. **Use scale contrast for drama:** pairing a very large headline with small, quiet supporting text looks more premium than medium-everything.

### 6.4 Fluid type (one rule set for mobile and desktop)

```css
:root {
  --text-display: clamp(2.125rem, 1.2rem + 4vw, 4.5rem);
  --text-h1:      clamp(1.75rem, 1.3rem + 2vw, 2.5rem);
  --text-h2:      clamp(1.375rem, 1.15rem + 1vw, 1.875rem);
  --text-body:    1rem;
}
```

Tools: Utopia.fyi (fluid scale generator), Type Scale.

### 6.5 Loading fonts well

Self-host (Fontsource or downloaded files), `font-display: swap`, preload the 1-2 critical files, subset (Latin / Arabic), use variable fonts to cut requests. Set a metric-matched fallback to avoid layout shift.

---

## 7. Spacing, layout, and grid

### 7.1 Spacing system

- Use a **4px base, 8px rhythm**: 4, 8, 12, 16, 24, 32, 48, 64, 96.
- **Proximity = relationship.** Space _inside_ a group must be clearly smaller than space _between_ groups. A 2:1 ratio is a good minimum (e.g., 8px within, 24px between).
- **Standardize** these recurring values as tokens: page padding, section gap, card padding, form field gap, list item padding.

|Context|Mobile|Desktop|
|---|---|---|
|Page horizontal padding|16-20|24-48 (inside a centered container)|
|Section vertical gap|32-48|64-96|
|Card padding|16|20-24|
|Form field gap|16|16-20|
|Inline icon + label gap|8|8|

### 7.2 Whitespace is a feature

Amateur UIs are cramped _and_ empty at the same time: tight inside components, but random large gaps between them. Make padding generous and **consistent**. When in doubt, add space, then remove decoration.

### 7.3 Layout fundamentals

- **Containers:** center content with `max-width` (1200-1280px for app pages; 65ch for reading; 720-960 for forms/settings). Do not let content stretch full-width on a 2560px monitor.
- **Grid:** 4 columns mobile, 8 tablet, 12 desktop; gutters 16/24. Use CSS Grid `repeat(auto-fit, minmax(280px, 1fr))` for fluid card grids.
- **Alignment:** choose left edges and respect them. Ragged alignments are the #1 sign of amateur layout. Use consistent optical alignment between icons, text baselines, and image edges.
- **Hierarchy by position:** the most important content goes top-left (LTR) / top-right (RTL) on desktop and top/center on mobile.
- **Break the monotony:** a page of identical stacked cards is boring. Vary scale (one large featured item + smaller ones), use asymmetric grids, full-bleed imagery, and horizontal scrollers where appropriate.
- **Visual weight balance:** big image on one side, heavy text on the other, not everything crammed to one side.
- **The squint test:** blur your eyes or screenshot-blur the page. You should still see _one_ clear focal point, then a clear second, then the rest. If everything is equally gray, hierarchy is broken.

### 7.3b Radius nesting (a polish detail that is easy to miss)

`outer radius = inner radius + padding`. A card with 16px radius and 8px padding should hold an image with 8px radius. Mismatched nested radii look "off" even if nobody can say why.

---

## 8. Imagery, illustration, and iconography

This is the biggest gap between "obviously generated" and "global app." Real visual content gives the product a soul. **Never ship an image-less app** unless the brand is deliberately typographic.

### 8.1 Pick ONE art direction and stay inside it

Decide a visual language for imagery and apply it everywhere:

|Style|Feels|Notes|
|---|---|---|
|Documentary photography|Real, trustworthy, human|Needs consistent color grade and subject matter|
|Lifestyle / editorial photography|Aspirational, premium|Lots of negative space, natural light|
|Flat / geometric illustration|Friendly, approachable|Fixed palette from your tokens|
|Hand-drawn / sketchy|Warm, personal|Use sparingly, keep line weight consistent|
|3D renders / clay|Modern, playful|Heavy files, keep to hero/empty states|
|Abstract shapes, blobs, patterns|Neutral, brandable|Generated from tokens: cheap and always on-brand|
|Product screenshots / device mockups|SaaS, tools|Real UI, cropped with intent|

**Do not mix** flat illustration, glossy 3D, and stock photos randomly on the same screens. Consistency of _style_ matters more than the style itself.

**Make photos cohesive** by applying one treatment: the same corner radius, a shared subtle color overlay or duotone, the same aspect ratios, similar lighting and color temperature.

### 8.2 Where to get free, open, or permissively licensed assets

> Always **verify the license** of each asset and keep an attribution file if required. Prefer downloading and **self-hosting** optimized copies over hot-linking in production.

**Photography**

- **Unsplash**: high-quality, free to use under the Unsplash License (has an API; requires a free key).
- **Pexels**: free photos and **videos** (API with free key).
- **Pixabay**: photos, illustrations, vectors, videos (API with free key).
- **StockSnap**, **Burst (by Shopify)**, **Kaboompics**: curated free photos.
- **Openverse** and **Wikimedia Commons**: CC-licensed media; **check each license** (attribution / share-alike may apply).

**Video / motion backgrounds**

- Pexels Videos, Pixabay Videos, Mixkit, Coverr. Keep clips short, muted, compressed, with a poster image.

**Illustration**

- **unDraw** (recolorable SVGs, matches your accent), **Storyset** (animated, attribution), **Open Peeps / Humaaans** (mix-and-match people), **Open Doodles**, **DrawKit** (free packs), **ManyPixels** (free illustrations), **Illustrations.co** (check terms).

**Icons (pick ONE set)**

- **Lucide**, **Phosphor** (multiple weights), **Tabler Icons**, **Heroicons**, **Remix Icon**, **Material Symbols**, **Iconoir**, **Solar**.
- **Iconify**: a unified API/search across many open icon sets.
- Rule: one set, one stroke width, one size grid (16/20/24). Never mix filled and outlined styles arbitrarily, and never use emoji as UI icons.

**Backgrounds, patterns, shapes**

- **Haikei** (SVG waves/blobs/layers), **SVG Backgrounds**, **Hero Patterns**, **Pattern Monster**, **MeshGradient** generators, **Grainient**-style tools. All export lightweight SVG/CSS.

**3D / Lottie / animation**

- **LottieFiles** (check each license), **Lordicon** (animated icons), **Spline** (3D scenes), **Kenney** (CC0 game/3D assets), **Microsoft Fluent Emoji** (open source 3D/flat set, if emoji-style art is desired).

**Avatars & placeholders**

- **DiceBear** (generated avatars in many styles), **Boring Avatars** (deterministic gradient avatars), **pravatar.cc**, **randomuser.me** for demo data.
- **picsum.photos** and **placehold.co** are for _temporary development placeholders only_: replace before finishing.

**Fonts**: Google Fonts, Fontsource (npm self-hosting), Bunny Fonts (privacy-friendly Google Fonts proxy).

### 8.3 How the agent should source images (workflow)

1. **Define the shot list first.** For every page/section, write what image it needs: _subject, mood, composition, orientation, where text will sit._ Example: "Hero: person using phone in a bright kitchen, negative space on the left for headline, warm light, landscape 16:9."
2. **Write specific search queries**: `subject + setting + mood + light + composition`. (e.g., "barista pouring latte overhead warm light negative space" beats "coffee").
3. **If you have network access:** use the Unsplash/Pexels/Pixabay API (keys via environment variables, never commit them) or download directly; select 3-5 candidates per slot and choose the one that matches the art direction.
4. **If you do NOT have network access or keys:** do not leave a gray rectangle. Produce a designed fallback (SVG shape composition, brand-gradient mesh, pattern, or illustrative scene built from tokens) and **tell the user exactly which real images are needed** with the shot list above so they can drop them in.
5. **Save locally** in an organized folder (`/assets/images/{section}/{name}.webp`) with meaningful names; write `CREDITS.md` with source and license.
6. **Optimize:** AVIF/WebP, multiple widths via `srcset`/`sizes`, explicit `width`/`height` (or `aspect-ratio`) to prevent layout shift, `loading="lazy"` below the fold, `fetchpriority="high"` on the hero, and a blur-up/dominant-color placeholder (BlurHash/LQIP).
7. **Art-direct per breakpoint** with `<picture>`: crop differently on mobile (tight, subject-focused) vs desktop (wide, with negative space).
8. **Keep alt text meaningful** (or `alt=""` for purely decorative images).

### 8.4 Using images with intent

- **Full-bleed hero imagery** with a scrim and large type is one of the strongest "world-class" signals.
- **Faces and eye contact** draw attention; use them where emotion matters (onboarding, testimonials), not behind dense data.
- **Cards with media on top** feel richer than text-only cards: even a simple cover image per item transforms a list.
- **Avoid stock clichés**: handshakes, people pointing at laptops, forced-laughing salad eaters, generic "diverse team high-fiving."
- **Crop boldly.** Tight, off-center crops feel editorial; centered, full-body, fully-visible subjects feel stocky.
- **Use image-derived color** (dominant color) for card backgrounds, glow, or placeholders.
- **Duotone / tinted overlays** can unify photos of wildly different lighting.
- **Text over image:** always ensure ≥4.5:1 contrast via scrim; place text in the image's quiet area.
- **Illustrations:** recolor to your palette; keep consistent stroke and perspective; use them mainly for empty states, onboarding, and error pages.
- **Generated abstract visuals:** blobs, rings, grids, and noise built from your tokens give you infinite on-brand imagery with near-zero weight.

### 8.5 Brand-level image details people forget

Favicon + app icon (maskable), splash screen, Open Graph/share image, PWA theme color, empty-state art, 404 page, loading screen, email/notification icons, onboarding illustrations. These are where "feels like a real product" is won or lost.

---

## 9. Surfaces: radius, borders, shadows, depth

### 9.1 Radius

- Choose a **personality radius** and keep a small set: e.g., `sm 6 / md 10 / lg 16 / full`. Sharp (0-4px) = serious/editorial; medium (8-12px) = modern; large (16-24px) = friendly/playful.
- Apply **by hierarchy**, not uniformly: buttons/inputs `md`, cards `lg`, chips `full`, sheets `xl` on the top corners only.
- Respect radius nesting (Section 7.3b).

### 9.2 Borders

- Prefer **1px low-contrast borders** (alpha-based: `rgb(0 0 0 / .08)` light, `rgb(255 255 255 / .10)` dark) over heavy outlines.
- Use borders to _encode information_ (input boundary, selected state, grouping), not as decoration. If a border does not tell the user something, remove it.
- Replace lines with **space or background-tone shifts** wherever possible. Fewer dividers = cleaner UI.

### 9.3 Shadows (layered, soft, directional)

One flat grey `0 2px 8px rgba(0,0,0,.1)` on everything is the template look. Instead:

```css
--shadow-1: 0 1px 2px rgb(16 24 40 / .06), 0 1px 1px rgb(16 24 40 / .04);
--shadow-2: 0 4px 8px -2px rgb(16 24 40 / .08), 0 2px 4px -2px rgb(16 24 40 / .05);
--shadow-3: 0 16px 32px -8px rgb(16 24 40 / .14), 0 6px 12px -4px rgb(16 24 40 / .08);
```

- **Stack 2-3 layers** (tight contact shadow + wider ambient shadow).
- **Tint shadows** with the surface/brand hue instead of pure black.
- **Elevation encodes importance:** resting cards `shadow-1` or just a border; popovers `shadow-2`; modals `shadow-3`. A page where everything floats at the same height has no depth hierarchy.
- In **dark mode**, rely on lighter surfaces + subtle borders more than shadows.

### 9.4 Depth tricks that read as premium

- Inner 1px top highlight on buttons/cards (`inset 0 1px 0 rgb(255 255 255 / .06)`).
- Subtle noise/grain on large flat areas.
- Soft colored glow behind a key element at 10-20% opacity.
- Background blur only where it earns its place (sticky nav, bottom sheet): not on every card.

---

## 10. Component specifications (one canonical version of each)

For each component below, define _one_ spec and reuse it. Variations go through props/variants, never forks.

### 10.1 Buttons

- **Variants (max 4):** Primary (filled accent), Secondary (tinted or outlined), Ghost/Tertiary (text), Destructive.
- **Sizes (3):** sm 32-36px, md 40-44px, lg 48-52px height. **Mobile touch targets ≥ 44px.**
- **One primary button per view region.** Two filled accent buttons next to each other = hierarchy failure.
- **States:** default, hover (desktop only), pressed (scale .97 / darker), focus-visible (clear ring), loading (spinner, keeps width, disables), disabled (reduced contrast but readable, explain why via tooltip/helper).
- **Labels:** verb + object ("Save changes," "Add to cart"), sentence case. Never "Submit" / "OK" / "Click here."
- Keep icon+label spacing 8px; icons optically centered; consistent radius and weight.

### 10.2 Inputs & forms

- Height 44-48px on mobile; **font-size ≥ 16px** on mobile (prevents iOS zoom on focus).
- **Labels above fields** (always visible; placeholder is not a label). Helper text below; error text replaces helper text with an icon and red color.
- **Single column** forms; group related fields; progressive disclosure for optional fields.
- Use correct `type`, `inputmode`, `autocomplete`, and `enterkeyhint` attributes; mobile keyboards should match the content.
- **Validate on blur** and on submit, not on every keystroke (except password strength / availability checks). Never clear user input on error.
- **Focus ring:** 2px accent ring with offset: highly visible, branded.
- Primary action visible without scrolling on mobile (sticky footer button inside forms is a great pattern).

### 10.3 Cards

- Define **2-3 card types**, not 15: e.g., _Media card_ (cover image + title + meta), _Stat card_, _List-row card_.
- Same radius, padding, border/shadow logic across all.
- Entire card is clickable (not only a tiny link). Show hover (desktop) and pressed (mobile) feedback.
- Vary card **size** within a grid (featured vs standard) to avoid monotony.

### 10.4 Lists & rows

- Row height 56-72px on mobile with clear tap feedback; leading visual (avatar/icon/thumbnail), title + secondary line, trailing meta/chevron/action.
- Use consistent truncation and alignment; swipe actions need visible alternatives.

### 10.5 Navigation

- **Mobile:** bottom tab bar (3-5 destinations, icon + label, clear active state) + top app bar with title/back. Secondary navigation goes into sheets/menus.
- **Desktop:** left sidebar (collapsible) or top nav; breadcrumbs for deep hierarchies; persistent search/command palette (Cmd/Ctrl+K) for power users.
- Active state must be unmistakable (color + weight + indicator). Same item order and naming on all breakpoints.
- Do not hide primary navigation behind a hamburger on desktop.

### 10.6 Modals, sheets, popovers

- **Desktop:** centered dialog (max-width 480-640), dimmed backdrop, focus trap, ESC to close.
- **Mobile:** **bottom sheet** (draggable handle, rounded top corners, safe-area padding) instead of a centered modal. Full-screen sheet for complex flows.
- Always include a clear close affordance; destructive confirmations name the object ("Delete 'Project X'?") and the destructive button repeats the verb ("Delete project").
- Prefer **undo** (toast with Undo) over "Are you sure?" for reversible actions.

### 10.7 Toasts / feedback

- Short, specific, auto-dismiss (4-6s) except errors needing action. Placed bottom-center (mobile, above tab bar) / bottom-right or top-center (desktop). Same vocabulary as the action ("Published").

### 10.8 Tables & data

- Desktop: sticky header, right-aligned numerics (tabular-nums), row hover, sortable columns, density toggle.
- **Mobile: do not shrink the table.** Convert rows into cards/list items with the 2-3 key fields visible and details on tap.
- Charts: pick the right type, label directly (avoid legends when possible), minimal gridlines, one highlight color + muted others, colorblind-safe palettes, readable at 390px.

### 10.9 Badges, chips, tags

- Use sparingly; one meaning per color; small, consistent height; never make them look like buttons.

### 10.10 Avatars

- Real photos where possible; fallback to initials on deterministic gradient; consistent sizes (24/32/40/56) and ring styling.

---

## 11. Cross-page consistency: templates and the "DNA" rule

The user's pain: _"I open one component and it's unrelated to the app identity; I open a page and it's totally different from another page; one page has big fonts, another small."_ The fix is structural.

### 11.1 Define page templates (shells)

Every page must start from one of a small set of templates:

```
[Template A: Overview/Dashboard]      [Template B: List + Detail]        [Template C: Form/Settings]
┌─────────────────────────┐           ┌──────────┬──────────────┐        ┌─────────────────────┐
│ App header / page title │           │ Header   │              │        │ Page title          │
├─────────────────────────┤           ├──────────┤  Detail      │        │ ─────────────────── │
│ KPI / summary row       │           │ List /   │  pane        │        │ Section (card)      │
├─────────────────────────┤           │ filters  │              │        │ Section (card)      │
│ Primary content grid    │           │          │              │        │ Sticky save bar     │
└─────────────────────────┘           └──────────┴──────────────┘        └─────────────────────┘
(mobile: stacked, bottom tabs)        (mobile: list → detail push)        (mobile: single column)

[Template D: Content/Detail page]     [Template E: Onboarding/Auth]      [Template F: Empty/Error/404]
Hero media → title → meta → body →    Single focus, big type, one CTA,   Illustration + 1-line cause +
related items                         progress indicator                  1 clear next action
```

### 11.2 Page header pattern (identical everywhere)

Same structure on every page: (optional breadcrumb/back) → page title (H1 token) → optional subtitle (muted) → primary action aligned to the end. Same vertical spacing below it. If two pages look different at the top, users feel like they changed apps.

### 11.3 The DNA checklist: every page and component must share

1. **Same type roles** (H1/H2/body/caption identical sizes).
2. **Same color usage**: same accent logic, same neutrals, same semantic colors.
3. **Same spacing rhythm** (page padding, section gaps, card padding).
4. **Same radius and elevation logic.**
5. **Same iconography** (one set, one stroke).
6. **Same imagery treatment.**
7. **Same motion language** (durations/easings).
8. **Same voice** in copy (tone, casing, vocabulary).
9. **Same interaction patterns** (how you add, edit, delete, filter, confirm).

### 11.4 Prevent drift

- Build only from shared components; ban one-off `div` styling for things that have a component.
- Add the **living style guide** page and review it after every change.
- Periodically run the audit greps (Section 2): hex colors, arbitrary px values, duplicate radii.
- When editing an old page, bring it up to the current system in the same change.

### 11.5 Naming consistency (UX, not just UI)

One concept = one name everywhere ("Projects" is never also "Workspaces" and "Boards"). Same verb for same action. Same icon for same meaning. Same position for same control.

---

## 12. Mobile vs desktop: designing for both properly

**Core truth:** desktop is not mobile stretched, and mobile is not desktop squeezed. They are two designs sharing one system. Most "great on desktop, terrible on mobile" failures come from skipping the mobile redesign.

### 12.1 Strategy

- **Design mobile-first for content priority** (forces you to decide what matters), then _enhance_ for larger screens with more columns, side panels, hover affordances, and density.
- Design for the **smallest real device (360px)** and verify at 320 if you support it.
- Test widths: **320, 360, 390, 430, 768, 1024, 1280, 1440, 1920**; plus landscape on phone and tablet.

### 12.2 Pattern translation table

|Concern|Mobile|Desktop|
|---|---|---|
|Primary nav|Bottom tab bar (3-5)|Sidebar or top nav|
|Secondary nav|Sheet / "More" tab|Nested sidebar / dropdown / tabs|
|Dialogs|Bottom sheets / full-screen|Centered modal, side drawer|
|Tables|Cards / list rows|Real tables with sorting|
|Forms|Single column, big inputs, sticky CTA|Single or two columns, inline help|
|Multi-pane|Push navigation (list → detail)|Split view (list + detail)|
|Hover|Does not exist|Tooltips, previews, row actions|
|Input|Thumb, keyboard covers half screen|Mouse + keyboard shortcuts|
|Density|Roomier, larger targets|Denser, more simultaneous info|
|Primary action|Bottom-reachable (thumb zone), FAB or sticky bar|Top-right of header or inline|
|Imagery|Tight crops, vertical-friendly|Wide crops, negative space|
|Search|Dedicated screen/expanding bar|Persistent field + Cmd/Ctrl+K|

### 12.3 Mobile specifics (where most failures hide)

- **Touch targets ≥ 44×44px** (Apple) / **48×48dp** (Material) with ≥ 8px gap between neighbors.
- **Thumb zone:** put frequent actions in the lower half; avoid critical controls in the top corners.
- **Safe areas:** respect notches and home indicators:
    
    ```css
    .tabbar { padding-bottom: max(env(safe-area-inset-bottom), 8px); }
    .appbar { padding-top: env(safe-area-inset-top); }
    ```
    
    and set `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`.
    
- **Use `100dvh`**, not `100vh` (mobile browser chrome resizes).
- **Input font ≥ 16px** to prevent zoom; handle the on-screen keyboard (scroll focused field into view, keep primary button reachable).
- **No hover-only UI.** Wrap hover styles in `@media (hover: hover) and (pointer: fine)`. Every hover reveal needs a tap-accessible equivalent.
- **Visible alternatives to gestures** (swipe-to-delete also needs a menu).
- **Horizontal carousels** should _peek_ the next item (show ~15% of it) to signal scrollability; use scroll-snap.
- **Sticky elements** eat vertical space: keep headers compact (48-56px) and collapse on scroll; limit to one sticky top and one sticky bottom element.
- **Prevent horizontal scroll** at all costs: check wide tables, long words (`overflow-wrap: anywhere`), and fixed-width children.
- **Performance is UX:** compress images, lazy-load, avoid heavy blur/backdrop-filter and large box-shadows on scrolling lists.
- **Pull-to-refresh, bottom sheets, and haptics** (if native/wrapper) add native feel.
- **Respect system settings:** dark mode, reduced motion, larger text (use `rem`, not `px`, for type; check layouts at 130-200% text).

### 12.4 Desktop specifics

- Use the space: multi-column layouts, split panes, side panels, but cap content width.
- **Keyboard support:** logical tab order, visible focus, shortcuts, Cmd/Ctrl+K palette, Esc to close, Enter to submit.
- **Hover affordances:** row actions, image zoom, tooltips with delay, previews.
- **Right-click/context menus** and drag-and-drop where it speeds power workflows.
- Large screens (≥1920px): center content, enlarge margins; never stretch text lines or cards to full width.

### 12.5 Responsive technique toolbox

- **CSS Grid + `auto-fit/minmax`** for fluid grids.
- **Container queries** (`@container`) so components adapt to their _container_, not just the viewport: great for cards used in sidebars and main areas alike.
- **`clamp()`** for fluid type and spacing.
- **`aspect-ratio`** + `object-fit: cover` for images.
- **`<picture>`/`srcset`** for art direction.
- **Logical properties** (`margin-inline`, `padding-block`, `inset-inline-start`) so RTL/LTR both work.
- **Define breakpoints as tokens**; suggested: 640 (large phone/small tablet), 768 (tablet), 1024 (small laptop), 1280 (desktop), 1536 (wide).

### 12.6 The "two-screenshot rule"

Never mark a page complete without viewing it at **390×844** and **1440×900** (ideally also 768×1024). Look specifically for: overflow, cramped tap targets, text too small/large, missing hierarchy, awkward empty space, desktop-only hover reliance.

---

## 13. Motion and animation

Motion is communication, not decoration. Done right it makes an app feel alive and fast; done wrong it feels slow and generic.

### 13.1 The five legitimate jobs of motion

1. **Feedback:** the UI acknowledges input (press, toggle, success).
2. **Orientation:** shows where something came from/went (sheet slides up from bottom; list item expands to detail).
3. **Continuity:** keeps the user's mental model across state changes (shared-element transitions, layout animations).
4. **Attention:** draws the eye to something new or important (once, briefly).
5. **Delight/brand:** a single signature moment (onboarding reveal, success celebration, logo animation).

If an animation does none of these, delete it.

### 13.2 Timing & easing rules

|Type|Duration|Easing|
|---|---|---|
|Micro (hover, press, toggle)|100-150ms|ease-out|
|Small (tooltip, dropdown, chip)|150-200ms|ease-out|
|Medium (sheet, modal, accordion)|200-300ms|ease-out entering, ease-in exiting|
|Large (page/route transition, hero)|300-500ms|ease-in-out / spring|
|**Exit**|~60-70% of enter duration|ease-in|

- **Ease-out** for things entering (fast start, gentle settle); **ease-in** for things leaving; **ease-in-out** for movement between two points.
- Prefer **springs** (Framer Motion / Motion One) for natural, interruptible interactions.
- **Stagger** list items by 30-60ms, cap total stagger < ~500ms.
- Never block the user: animations must be **interruptible** and never delay access to content.
- UI response under ~100ms feels instant; over ~400ms feels sluggish.

### 13.3 What to animate (performance)

- Animate only **`transform` and `opacity`** (GPU-friendly). Avoid animating `width/height/top/left/box-shadow/filter` on large areas.
- Use `will-change` sparingly.
- Use the **View Transitions API** for route/shared-element transitions where supported (with graceful fallback), and `animation-timeline` (scroll-driven animation) as progressive enhancement.
- Libraries to consider: Framer Motion (React), Motion One, GSAP (complex timelines), AutoAnimate (zero-config list animations), Lottie (illustrative animations), CSS only for simple states.

### 13.4 Micro-interaction ideas (high value, low cost)

- Button press: `scale(.97)` + slight darken; release springs back.
- Toggle/switch: thumb slides with overshoot; track color crossfades.
- Checkbox: path-draw checkmark.
- Like/favorite: icon pop with a tiny particle burst.
- Add-to-cart/save: item "flies" to its destination or the counter bumps.
- Input focus: border + label color transition; subtle glow ring.
- Tab/segmented control: **sliding indicator** between options (shared layout animation).
- Number changes: **count-up / odometer** rolling digits.
- Success: checkmark morph + short confetti only for genuine milestones.
- Pull-to-refresh and rubber-band overscroll cues.
- Skeleton shimmer while loading; content fades in when ready.
- Sticky header gains a subtle shadow/blur as the page scrolls under it.
- Cards: gentle press-down on mobile, lift (+2px translate, shadow upgrade) on desktop hover.
- Page entrances: **one** orchestrated sequence per screen (e.g., header, then hero, then content staggered), not independent fades on every block.

### 13.5 Avoid

- Fade-and-slide-up on _every_ section as you scroll (the generic AI default).
- Hover transitions on every single element.
- Infinite looping decorative animations competing with content.
- Parallax that causes jank or nausea; long (> 500ms) transitions; animation that replays every time you revisit a screen.
- Bounce overshoot on serious/financial/medical UI.

### 13.6 Accessibility for motion

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

Keep meaningful state changes (use opacity or color instead of large movement). Never convey information with motion alone.

### 13.7 Motion tokens

Centralize durations and easings (Section 3). Every transition in the codebase references tokens so the whole app shares one "feel" (snappy vs gentle). Pick a motion personality: _snappy_ (productivity tools: 120-200ms, minimal overshoot) vs _fluid_ (consumer/lifestyle: 250-400ms, springs).

---

## 14. States: the edges that make or break perceived quality

Every data-driven view needs **all** of these designed:

|State|Design guidance|
|---|---|
|**Loading**|< 100ms: show nothing. 100ms-1s: subtle inline spinner or fade. > 1s: **skeleton screens shaped like the real content**. > 10s: progress bar with message/estimate. Never a blank white screen.|
|**Empty (first-use)**|Friendly illustration/icon + one-line explanation of value + one clear primary action ("Add your first project"). Empty is an invitation, not a dead end.|
|**Empty (no results)**|Say what was searched/filtered; offer "Clear filters" and suggestions.|
|**Error**|What happened (plain language) + why (if useful) + how to fix + a retry action. Never raw error codes alone. Don't apologize theatrically, be clear. Keep user input.|
|**Partial / degraded**|Show what's available, mark what's missing, allow retry per section.|
|**Offline**|Banner + cached content + queued actions where possible.|
|**Success**|Confirmation scaled to the action's importance (inline check, toast, or a full success screen for big actions) + the obvious next step.|
|**Disabled**|Visually distinct but readable; explain _why_ (tooltip/helper) and how to enable.|
|**Hover / Focus / Active / Selected**|Distinct and consistent across all interactive components.|
|**Optimistic**|Update the UI instantly, roll back with a clear message on failure.|
|**Long text / long names**|Truncate, wrap, or clamp gracefully; test with extremely long and extremely short content.|
|**Permissions / paywall**|Explain what is locked, why, and the path to unlock, without scolding.|

Test with: no data, 1 item, 3 items, 500 items, very long strings, slow network, offline, and failed requests.

---

## 15. UX principles to apply on every screen

### 15.1 The big ones

1. **One primary action per screen.** If you cannot name it, the screen is unfocused.
2. **Visual hierarchy = importance.** Size, weight, color, contrast, position, and space should all agree about what matters most.
3. **Recognition over recall.** Show options, labels, recent items, and defaults; do not make people remember.
4. **Progressive disclosure.** Show the 20% of features used 80% of the time; tuck the rest into "More," expanders, or detail views.
5. **Feedback for every action**, immediately (press state), then outcome (success/error).
6. **Error prevention beats error messages:** constrain inputs, use defaults, confirm only destructive/irreversible actions, offer undo.
7. **Consistency (Jakob's Law):** users spend most of their time in _other_ apps; use familiar patterns (search icon = magnifier, tabs at bottom on mobile, back goes back).
8. **Fitts's Law:** important targets are big and near; destructive ones are smaller/farther or confirmed.
9. **Hick's Law:** fewer choices = faster decisions. Group, rank, default.
10. **Doherty threshold:** respond within ~400ms or show progress.
11. **Peak-end rule:** polish the emotional peak (success moment) and the ending (confirmation, completion screens).
12. **Fewer steps, fewer fields.** Every extra tap or field loses users. Prefill, autodetect, remember.
13. **Respect the user's data and time:** save drafts automatically, preserve scroll/filters on back navigation, never lose input.

### 15.2 Information architecture

- Organize by **user goals/tasks**, not by your database tables.
- Keep navigation **shallow** (≤ 3 levels) with clear "where am I" cues (active state, titles, breadcrumbs).
- Provide **search** and **recents/favorites** for anything with more than ~20 items.
- Give every screen a clear **way out** (back/close) and a clear **way forward** (primary action).

### 15.3 Onboarding & first run

- Show value in the first 30 seconds. Let users do something real before asking for signup/permissions when possible.
- **Avoid long product tours.** Prefer contextual hints at the moment of need, checklists, and sample data/templates.
- Ask for permissions (notifications, location) _in context_, after explaining why.
- Progress indicators for multi-step flows; allow skipping; let users go back.

### 15.4 Data display

- Lead with the **insight**, not the raw table: a headline number + trend + context, then details.
- Use real units, formatting (locale-aware numbers, currencies, dates, relative time "2h ago" with exact time on hover).
- One highlight color in charts; others muted. Annotate the important point.
- Always include empty/loading/error variants of charts.

### 15.5 Trust & credibility

Clean alignment, real photography, consistent polish, clear pricing, visible security cues at sensitive moments, human microcopy, social proof where relevant. Sloppy edges (misaligned icons, inconsistent fonts, broken images) destroy trust faster than any single "feature" builds it.

### 15.6 Personality (the thing that makes it feel like _your_ product)

Decide 3 brand adjectives (e.g., "calm, precise, warm"). Let them steer: color temperature, corner radius, type choice, motion feel, copy tone, imagery style. Every design decision should be traceable to those adjectives.

---

## 16. Writing the interface (microcopy)

Words are design material. Treat them with the same care as spacing.

- **Write from the user's perspective**, in plain language. "Manage notifications," not "Configure webhooks."
- **Buttons say what happens:** "Save changes," "Send invite," "Delete project." Never "Submit," "OK," "Yes/No."
- **Keep one name for one action across the flow:** the button says "Publish" → toast says "Published."
- **Sentence case** everywhere; no unnecessary ALL CAPS or Title Case.
- **Active voice, short sentences, no filler.** Cut "please," "simply," "just," "successfully."
- **Errors:** say what happened and how to fix it. Be specific, calm, never blame the user, never vague ("Something went wrong").
    - Wrong: "Error 422."
    - Right: "That email is already registered. Try signing in instead."
- **Empty states:** direction, not mood. "No invoices yet. Create your first invoice to get paid."
- **Placeholder text is not instruction;** use labels and helper text.
- **Real content in designs.** Real names, numbers, titles, and plausible data: lorem ipsum hides layout problems.
- **Tone matches brand and context:** playful in celebrations, calm and direct in errors and payments.
- **Be specific over clever.** "Pick a time that works" beats "Let's make magic happen."
- If the app supports **Arabic**: write natively (not literal translation), mind formality level, number formatting (Arabic-Indic vs Western digits, per audience), and bidirectional text (see Section 18).

---

## 17. Accessibility (it is also what makes UI look professional)

- **Contrast:** body text ≥ 4.5:1; large text (≥ 24px or 18.66px bold) and UI components/icons ≥ 3:1. Check text on gradients and images at the worst point.
- **Focus:** every interactive element has a visible `:focus-visible` style. Never `outline: none` without a replacement.
- **Keyboard:** everything reachable and operable; logical order; focus trapping in modals; Esc closes.
- **Semantics:** real `<button>`, `<a>`, `<label>`, headings in order, landmarks; ARIA only to fill gaps.
- **Touch targets:** ≥ 44px.
- **Text scaling:** layouts survive 200% text size; use `rem`.
- **Not color alone:** pair color with icon/text/pattern.
- **Alt text** for informative images; `alt=""` for decorative.
- **Reduced motion** respected; no flashing content.
- **Forms:** labels, error association (`aria-describedby`), clear required markers.
- **Test:** axe/Lighthouse, keyboard-only pass, screen reader spot check, color-blindness simulation.

---

## 18. Dark mode, theming, and RTL / bilingual support

### 18.1 Dark mode

- Do not invert colors. **Re-map semantic tokens** with a purpose-built dark palette.
- Avoid pure black backgrounds with pure white text (harsh). Use very dark neutrals (L≈10-14%) and soft off-white text (L≈92-95%).
- **Elevation = lighter surface**, with subtle borders. Desaturate accent slightly for dark backgrounds; recheck contrast.
- Re-check imagery (add subtle overlay/dim for bright photos), shadows, and gradients.
- Respect `prefers-color-scheme` and allow manual override (light/dark/system). Set `color-scheme` and `theme-color` meta properly.

### 18.2 RTL (Arabic) and bilingual UI, when the app supports or may support it

- Use **logical CSS properties** everywhere: `margin-inline-start`, `padding-inline`, `border-inline-end`, `inset-inline`, `text-align: start`. Avoid `left/right`.
- Set `dir="rtl"` and `lang="ar"` at the root; the whole layout should mirror: navigation order, progress bars, carousels, back arrows, chevrons, sliders.
- **Do not mirror** media controls, clocks, brand logos, charts' time axis (usually), or phone-number/code content.
- **Use Arabic-optimized fonts** (IBM Plex Sans Arabic, Cairo, Tajawal, Readex Pro, Noto Sans Arabic). Arabic needs **more line-height** (≈ 1.6-1.8 for body) and often a slightly larger size than Latin at the same nominal size. Avoid letter-spacing on Arabic (it breaks letter joining).
- Pair an Arabic font with a Latin font of similar weight/x-height so mixed text looks even (the family IBM Plex Sans Arabic + IBM Plex Sans is a good example).
- Handle **bidirectional text** with `<bdi>` / `unicode-bidi: isolate` for names, numbers, and mixed strings.
- Decide number system (Western 0-9 vs Arabic-Indic ٠-٩) per audience and apply it consistently, including inputs, charts, and dates; use `Intl.NumberFormat` / `Intl.DateTimeFormat` with the right locale (e.g., `ar-EG`).
- Test icon directionality (arrows, "next/back") and truncation: Arabic strings often have different lengths than English.

---

## 19. Performance as a design feature

Slow = ugly. Users perceive slow apps as low quality.

- Budget: LCP < 2.5s on mid-range mobile, no layout shifts (CLS < 0.1), responsive input (INP < 200ms).
- Optimize images first (biggest win), then fonts, then JS.
- Use skeletons and optimistic UI to improve _perceived_ speed.
- Lazy-load below-the-fold media and heavy components; code-split routes.
- Avoid expensive effects on scroll: large `backdrop-filter`, huge blurs, many layered shadows on long lists.
- Reserve space for images/embeds (`aspect-ratio`) to prevent jumps.

---

## 20. Wrong vs. right: a catalog the agent should memorize

|Wrong (what to detect and fix)|Right (what to do instead)|
|---|---|
|Hex colors and `px` sizes sprinkled in components|Tokens only; semantic names|
|H1 is 32px on one page and 24px on another|One type role, one token, applied everywhere|
|Five different button styles|Four variants, three sizes, one component|
|Accent color on 30% of the screen|60-30-10; accent reserved for primary actions/active states|
|Pure gray neutrals, pure black on white|Brand-tinted neutral scale; dark neutral on off-white|
|Purple→blue gradient by default|Analogous brand gradient, low contrast, with grain; or no gradient|
|Gray image placeholders left in production|Real/curated imagery, or designed SVG/gradient fallback + shot list to the user|
|Mixing flat illustrations, 3D, and random stock photos|One art direction + one treatment|
|Emoji as icons|One consistent icon set|
|Identical rounded cards, identical shadows, identical sizes|Card types by role; vary scale; elevation by importance|
|Borders and dividers everywhere|Space and tone shifts; borders only when they encode meaning|
|Desktop table shrunk onto mobile|Cards/list rows on mobile|
|Centered modal on mobile|Bottom sheet|
|Hover-only actions|Hover enhancement + always-available tap path|
|32px tap targets|≥ 44px with spacing|
|Input font 14px on mobile (iOS zooms)|≥ 16px|
|`100vh` on mobile|`100dvh` / safe-area insets|
|Placeholder as label|Persistent label above field|
|"Submit" / "OK"|"Save changes" / "Send invite"|
|"Something went wrong."|Specific cause + fix + retry|
|Blank screen while loading|Content-shaped skeleton|
|Empty list with just "No data"|Illustration + value + primary action|
|Fade-up on every section and hover-lift on every card|One orchestrated entrance; motion only in response to actions|
|600ms ease-in animations everywhere|120-300ms ease-out tokens; exits faster|
|Animating width/height/top/left|Animate `transform`/`opacity`|
|Three CTAs of equal weight|One primary, one secondary, rest tertiary|
|Center-aligned paragraphs|Start-aligned body text, max 65ch|
|7 font weights, 3 font families|1-2 families, 3-4 weights|
|ALL CAPS labels as a default, eyebrow above every heading|Sentence-case labels; add eyebrow only when it carries information|
|Lorem ipsum and "Item 1"|Realistic content|
|Ignoring dark mode / reduced motion|Token-driven theming; reduced-motion media query|
|One-off CSS override to "fix this page"|Fix the token/component so all pages benefit|

---

## 21. Recipe: how to design (or redesign) any page

Follow these steps in order. Output a short written plan **before** coding.

1. **Purpose & user.** One sentence: "On this page, [who] wants to [do what], and the primary action is [X]."
2. **Content inventory.** List every piece of information and action. Rank: must-have / should-have / nice-to-have. Cut or collapse the last.
3. **Hierarchy.** Decide the hero element, secondary elements, and tertiary details.
4. **Choose a template** (Section 11) and the components that will compose it. Check existing pages for sibling patterns.
5. **Sketch both layouts in ASCII**: mobile (390) and desktop (1440). Example:
    
    ```
    MOBILE                     DESKTOP
    ┌─────────────┐            ┌────────┬────────────────────────────┐
    │ Title   (⋯) │            │ Side   │ Title                [CTA] │
    ├─────────────┤            │ nav    ├──────────────┬─────────────┤
    │ Hero image  │            │        │ Hero image   │ Summary     │
    │  + headline │            │        │ + headline   │ + actions   │
    ├─────────────┤            │        ├──────────────┴─────────────┤
    │ Key stats ⇄ │ (scroll)   │        │ Stat │ Stat │ Stat │ Stat   │
    ├─────────────┤            │        ├────────────────────────────┤
    │ List rows   │            │        │ Table / grid               │
    ├─────────────┤            └────────┴────────────────────────────┘
    │ [Tab bar]   │
    └─────────────┘
    ```
    
6. **Imagery plan.** Which slots need images/illustrations/icons? Write the shot list (Section 8.3).
7. **Type & color check.** Map every text element to a type role; map every colored element to a semantic token. No exceptions.
8. **States.** Design loading, empty, error, success, and edge-case content.
9. **Motion.** Decide the single entrance moment and the interaction feedbacks; reference motion tokens.
10. **Copy.** Write real labels, headings, helper text, empty/error messages in the product's voice.
11. **Build** from shared components only. Extend the system if something is missing.
12. **Verify**: screenshots at multiple widths, squint test, checklist (Section 22), then fix.

### 21.1 Signature-moment principle

Spend your boldness in **one** place per screen or flow (an expressive hero, a beautiful chart, a delightful success animation). Keep everything around it calm and disciplined. A design where everything shouts has nothing to emphasize.

### 21.2 The "remove one accessory" pass

Before finishing, remove one decorative thing (a border, a shadow, a gradient, an animation, a badge). Usually the design improves.

---

## 22. Audit checklists and verification protocol

### 22.1 Screenshot protocol (Playwright example)

```js
// screenshots.mjs: capture every route at multiple widths
import { chromium } from 'playwright';
const routes = ['/', '/dashboard', '/settings' /* add all */];
const viewports = [
  { name: 'mobile',  width: 390,  height: 844  },
  { name: 'tablet',  width: 768,  height: 1024 },
  { name: 'desktop', width: 1440, height: 900  },
];
const browser = await chromium.launch();
for (const vp of viewports) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: vp.name !== 'desktop', isMobile: vp.name === 'mobile' });
  const page = await ctx.newPage();
  for (const r of routes) {
    await page.goto('http://localhost:3000' + r, { waitUntil: 'networkidle' });
    await page.screenshot({ path: `shots/${vp.name}${r.replace(/\//g,'_') || '_home'}.png`, fullPage: true });
  }
}
await browser.close();
```

Also capture: dark mode, loading state (throttled network), empty state (no data), error state (failed request), and long-text states. **Look at every screenshot.** Describe what you see and list defects before fixing.

### 22.2 Visual QA checklist

**System**

- [ ] No hard-coded colors/sizes/radii/shadows outside tokens
- [ ] Every text element maps to a type role
- [ ] Accent color used only for primary actions/active/selected
- [ ] Only one icon set, one stroke weight
- [ ] Radius nesting correct; shadows layered and consistent

**Hierarchy & layout**

- [ ] Clear focal point passes the squint test
- [ ] One primary action per view
- [ ] Consistent page padding, section gaps, card padding
- [ ] Alignment clean; no stray offsets
- [ ] Content width capped on large screens

**Imagery**

- [ ] Real or designed imagery in every slot; no gray boxes
- [ ] One art direction and one image treatment
- [ ] Text over images has a scrim and passes contrast
- [ ] Images optimized, sized, lazy-loaded, with alt text

**Responsive**

- [ ] Verified at 390, 768, 1440 (plus 320 and 1920 spot checks)
- [ ] No horizontal scroll; no overflow
- [ ] Mobile nav = bottom tabs (or equivalent); modals = sheets
- [ ] Touch targets ≥ 44px; inputs ≥ 16px font
- [ ] No hover-only functionality
- [ ] Safe areas and `dvh` handled

**Motion**

- [ ] Durations/easings from tokens
- [ ] Animations only on `transform`/`opacity`
- [ ] No generic fade-up on every block
- [ ] `prefers-reduced-motion` honored

**States & content**

- [ ] Loading, empty, error, success, disabled designed
- [ ] Skeletons match real content
- [ ] Real, specific copy; consistent vocabulary and casing
- [ ] Long/short/missing content tested

**Accessibility & performance**

- [ ] Contrast passes; visible focus; keyboard operable
- [ ] Axe/Lighthouse issues addressed
- [ ] No layout shift; images/fonts optimized

### 22.3 Consistency audit scorecard (score each page 0-2 per row; fix anything below 10/12)

|Criterion|Page A|Page B|Page C|
|---|---|---|---|
|Type roles match system||||
|Colors from tokens/usage rules||||
|Spacing rhythm matches||||
|Components are shared, not forked||||
|Imagery/icon style matches||||
|Motion/copy voice match||||

### 22.4 Reporting back

When you finish a design pass, report: (1) what inconsistencies you found, (2) which tokens/components you created or changed, (3) which pages you updated, (4) screenshots reviewed (widths and states), (5) what remains (e.g., "needs real photography for sections X, Y: shot list attached").

---

## 23. Starter prompts and "definition of done"

### 23.1 Kickoff prompt template

> "Audit the whole app for UI/UX consistency and quality using `UI_UX_TIPS_AND_TRICKS.md` as a source of ideas. First produce an inconsistency inventory (colors, type, spacing, radii, shadows, icons, components) and screenshots at 390 and 1440. Then propose a token system and component inventory tailored to this product's personality (state 3 brand adjectives). Do not change code until I approve the plan."

### 23.2 Per-page prompt template

> "Redesign [page] following the page recipe in the guide. Use only existing tokens/components (extend them if needed). Provide ASCII wireframes for mobile and desktop, an imagery shot list, and then implement. Verify at 390/768/1440, include loading/empty/error states, and report with screenshots."

### 23.3 Definition of done (a screen is done only when all are true)

1. Built entirely from tokens and shared components.
2. Visually consistent with at least two other pages (same DNA).
3. Verified at mobile, tablet, and desktop with screenshots reviewed.
4. All states designed and tested.
5. Imagery present and on-brand; assets optimized and credited.
6. Motion purposeful, token-driven, reduced-motion safe.
7. Copy is specific, human, and consistent.
8. Accessibility and performance checks pass.
9. The squint test shows a clear hierarchy.
10. You removed at least one unnecessary decoration.

---

## Appendix A: Inspiration and learning resources

**Real-world UI references (study how great apps solve your exact screen):** Mobbin, Refero, Page Flows (flows), Screenlane, Land-book, Godly, Lapa Ninja, Awwwards, Dribbble, Behance, Muzli.

**Design systems to learn from:** Apple Human Interface Guidelines, Material Design 3, Radix (Themes/Primitives/Colors), shadcn/ui, Shopify Polaris, IBM Carbon, Atlassian Design, GitHub Primer, Microsoft Fluent, Ant Design, Mantine, Park UI.

**Component libraries and effect libraries (theme them; never ship defaults untouched):** shadcn/ui, Radix Primitives, Headless UI, HeroUI, daisyUI, Aceternity UI, Magic UI, Origin UI, Tremor / Recharts / visx (data viz), Framer Motion, GSAP, AutoAnimate.

**Learning:** _Refactoring UI_ (Adam Wathan & Steve Schoger), Laws of UX, Nielsen Norman Group articles, web.dev (performance, responsive, a11y), Every Layout, Utopia.fyi (fluid design), Inclusive Components, Material and Apple guidelines for touch, motion, and navigation.

**Tools:** Realtime Colors, Radix Colors, Coolors, Huemint, WebAIM Contrast Checker, Stark, axe DevTools, Lighthouse, Chrome DevTools device mode (and real devices), Polypane, Squoosh (image optimization), SVGOMG (SVG optimization), BlurHash, Haikei, Iconify.

---

## Appendix B: Ten commandments (if you remember nothing else)

1. **Tokens or it didn't happen.** No raw values.
2. **One role, one style.** Same type role looks identical everywhere.
3. **One accent, used sparingly.** Neutrals do the heavy lifting.
4. **Real imagery, one art direction.** Never gray boxes.
5. **One primary action per screen.**
6. **Mobile is its own design,** not a shrunken desktop.
7. **Design every state:** loading, empty, error, success.
8. **Motion explains; it does not decorate.** Tokens, transform/opacity, reduced-motion.
9. **Words are UI.** Specific, human, consistent.
10. **Look at the screenshots.** Critique ruthlessly, remove one accessory, ship.
