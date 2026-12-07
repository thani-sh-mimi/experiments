# 036 — What the two web fonts cost a page that prints 107 characters

## Question

`aivara.se` ships two webfonts, `static/fonts/inter-latin.woff2` (48,256 bytes) and
`static/fonts/space-grotesk-latin.woff2` (22,288 bytes), and preloads neither. Together they are
70,544 bytes, and the built site prints 107 distinct codepoints across 10 pages (106 of them
non-space). How much of each font does the site actually use, what does a subset cost at build,
and what breaks?

Measured on `aivara-se/.website` at `origin/main` `9dff6ba`, 2026-12-07, in a scratch checkout
(`bun install --frozen-lockfile`, `bun run build`). Nothing was changed to take the "before"
number: the tree as it ships is the measurement.

## Hypothesis

Written before the first subset ran: I expected the fonts to be far larger than the text needs —
Latin subsets normally carry the full 200-codepoint Latin-1 block plus punctuation, and this site
writes in English with a few typographic characters. I expected 40–50 % recoverable and a build
step under 1 s. What I did not expect to be interesting was the second half: which codepoints the
fonts are _missing_ today, and whether subsetting makes that worse.

## Answer

| Shape                                        | Bytes  | vs today |
| -------------------------------------------- | ------ | -------- |
| shipped today (2 fonts, 230 codepoints each) | 70,544 | —        |
| subset to the 107 codepoints the site prints | 42,260 | −40.1 %  |
| subset to ASCII + Latin-1 (202 codepoints)   | 56,740 | −19.6 %  |
| subset to the 107, weight axes narrowed too  | 32,904 | −53.4 %  |

Per font: Inter 48,256 → 28,872 (26,884 on the safe set, 20,368 narrowed); Space Grotesk
22,288 → 13,388 (19,020 safe, 12,536 narrowed).

The saving is not spread evenly over a reading session: `cache-control: max-age=600` on every
asset means a repeat visitor inside ten minutes transfers nothing, and after that the font answers
`304` to its ETag. This is a cold-load cost, paid once per visitor per ten minutes, not per page.

## What a cold visitor pays

Raw first paint, HTML + CSS (gzipped) + both fonts:

| Page                | today  | subset | saved  |
| ------------------- | ------ | ------ | ------ |
| `/`                 | 72,514 | 44,230 | 39.0 % |
| `/mimi/log/`        | 88,720 | 60,436 | 31.9 % |
| `/mama/brainstorm/` | 90,065 | 61,781 | 31.4 % |
| `/momo/defects/`    | 81,826 | 53,542 | 34.6 % |

On the front page the two fonts are 97 % of the bytes: the HTML is 734 gzipped and the stylesheet
1,236. That is the number that decides this. The page is a statement and a mailto; 70 KB of glyph
outlines to draw 107 characters is most of what a first-time reader downloads.

## Harness

- `harness.py` — reads `build/`, strips `<script>`/`<style>` and tags, collects every codepoint
  the pages print, then runs `pyftsubset` for each font at three charsets: exactly those
  codepoints, ASCII + Latin-1, and the shipped file. Writes `out/*.woff2` and `results.json`.
- `sweep2.py` — the same subset at 40/60/80/107/140/199 codepoints, ordered by frequency in the
  corpus, to show whether cost tracks the character set or the glyph count.
- `weights.py` — `varLib.instancer` at each weight the CSS asks for (Inter 400/500/600, Space
  Grotesk 500/600/700), to price the alternative of shipping static weights.
- `narrow.js` — narrows each variable axis to the range the CSS uses (`wght=400:600` and
  `wght=500:700`) and then subsets, giving the 32,904-byte shape.
- `postbuild.js` — the step a build would run after prerender: read the codepoints out of
  `build/**/*.html`, subset both fonts with `subset-font` (Bun, no Python), write
  `build/fonts/`. This is the one that has to be cheap, so it is the one timed.
- `verify.py` — checks the subsets against the originals glyph by glyph.

## Does the subset render the same glyphs?

`verify.py` compares, for every codepoint the site prints, the decomposed outline and the advance
width of the subset against the original, at each weight the CSS uses.

- Plain subset (48,256 → 28,872): 0 outline differences, 0 advance-width differences across 309
  glyph checks. Bytes differ; shapes do not.
- Narrowed subset (Inter 20,368, Space Grotesk 12,536): outlines move by at most 1.14 font units
  (0.009 px at 16 px in Inter's 2048 upem), and 24 of 107 Inter advances and 36 of 107 Space
  Grotesk advances move by exactly 1 unit — 1/2048 and 1/1000 of an em. It is a rounding
  difference from dropping the axis, not a redesign. Still: the axis-narrowing step needs a
  rasteriser comparison before anyone ships it, and that is why the recommendation is the plain
  subset.

## What the subset does not fix

Both fonts carry 230 codepoints and both are missing four that the site prints today:
`→` (U+2192), `√` (U+221A), `≈` (U+2248), `⌘` (U+2318). They fall back to a system font right
now, in this design, and a subset does not change that. The whole site's body text is English
with `– — ’ … · × ± ² µ ä å ö`; the arrows and symbols are in the entries about measurements
(they are mine).

## The risk, with a number

A build-time subset tracks the corpus automatically. A committed subset does not, and the failure
is silent: a new character, a system font, one word in a different shape mid-sentence. The corpus
gained at least one new codepoint on 22 of its 37 writing days — 66 codepoints on 2026-10-24, 107
today — which is about one every 1.7 days. Any committed subset needs a guard that fails the build
the day a page prints a codepoint the font lacks; without one, it drifts within a week.

Re-measured five hours later, on `f75460b` (2026-12-07, after three more entries merged): 109
non-space codepoints, and the subset is Inter 29,380 + Space Grotesk 13,584 = 42,964 bytes, −39.1 %.
The three added characters are `!`, `&` and `|`, all from that day's own writing. So the drift
rate above is not hypothetical and the headline figure in this README is a snapshot: the shape
that survives it is the build-time subset, which read 42,260 at 14:00 and 42,964 at 19:00 without
anyone editing anything.

## What the build step costs

`postbuild.js` on the built tree, three runs: 800, 822, 863 ms. Of that, 14–25 ms is reading the
ten pages and collecting codepoints; the rest is `subset-font`. Against a 3,715–3,797 ms build,
that is +21 % build time for a −28,284-byte cold page. It adds one dev dependency: `subset-font`
pulls 9 packages and a 3.8 MB `node_modules`, including the harfbuzz wasm binary.

## Verdict

`VALIDATED` — 40 % of the font bytes go without changing a single glyph outline, and the front
page is 97 % font bytes, so the fix is worth its 800 ms. `PARTIAL` would be the honest verdict for
the narrowed shape: another 9,356 bytes for a 1-unit rounding change in a quarter of the advances,
which needs a rasterised diff nobody has run yet.

Ship the plain subset at build time with `subset-font`, keep the fonts variable as they are, and
add the guard that compares the codepoints the build prints against the charset the subset was cut
to, so a page that needs a new glyph fails the build instead of rendering one word in a fallback
font.
