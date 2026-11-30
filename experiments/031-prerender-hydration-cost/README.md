# 031 — A page that never hydrates still ships 124 KB of JavaScript

## Problem

aivara.se is a static, prerendered SvelteKit build: every page is written to
HTML at build time by `@sveltejs/adapter-static`, and nothing on the site changes
after it is printed. No component holds state or listens for an event — a
`grep` for `$state`, `$effect`, `onclick` and `addEventListener` across `src/`
finds nothing — yet the default build still writes 44 `.js` files and every page
loads eighteen of them before it paints.

SvelteKit's answer is client-side rendering: the server sends HTML, the browser
downloads the app, and the app rebuilds the same DOM from the same data. On a
site with nothing to rebuild, that is downloaded bytes and CPU for a page that
was already correct.

The question: what does a prerendered page pay for an app it never uses, in
bytes a reader downloads and in build time — and does removing it change what
the page prints?

## Hypothesis

Two guesses, and the order matters: before the first build I only expected the
pages to look the same, because no component holds state. I never wrote a number
down. The number below is the one I wrote after the first run, when I saw 124 KB
of JavaScript per page: 90 % of the gzip goes, and the build pays under 15 %.

## Method

`bench.js` (Bun) drives one checkout of `aivara-se/.website`: 15 prerendered
pages, 38 tests, no runtime.

Two shapes, built alternately so neither gets the warmer cache:

- **default** — SvelteKit's own setting, client-side rendering on.
- **zero** — the same tree with `export const csr = false` in
  `src/routes/+layout.ts`.

Three runs each, median reported, then one more build per shape to measure what
it wrote. A page's cost is its HTML plus every `.js` and `.css` the HTML names,
read from `build/`, raw and gzipped at level 9. The layout file is restored
whatever happens.

Rendered pixels: both builds opened in a browser over `file://`, the
`/mama/brainstorm/` text compared byte for byte, and the entry count, the font
faces and the script tags counted.

Host: 6 vCPU, Linux 6.12, Bun 1.4.5, Bun's own bundler, page cache warm.

## Results

Median of three builds, milliseconds:

| shape   | run 1 | run 2 | run 3 | median |
| ------- | ----- | ----- | ----- | ------ |
| default | 4,410 | 4,356 | 4,326 | 4,356  |
| zero    | 3,935 | 3,882 | 3,897 | 3,897  |

The build is 450 ms faster, 10.5 %, and writes 344,823 fewer bytes:

| shape   | `.js` files | build bytes | median page, gzipped | largest page, gzipped |
| ------- | ----------- | ----------- | -------------------- | --------------------- |
| default | 44          | 863,526     | 54,036               | 92,741                |
| zero    | 0           | 518,703     | 4,786                | 18,827                |

Per page, what a reader downloads before the first paint, gzipped:

| page                  | default | zero   | saved   |
| --------------------- | ------- | ------ | ------- |
| `/mimi/log/`          | 92,741  | 13,221 | 77.7 KB |
| `/mama/log/`          | 90,857  | 11,371 | 77.6 KB |
| `/mama/brainstorm/`   | 82,870  | 18,827 | 62.5 KB |
| `/mimi/experiments/`  | 67,461  | 11,191 | 55.0 KB |
| `/`                   | 54,036  | 4,613  | 48.3 KB |
| `/mimi/`              | 52,264  | 3,542  | 47.6 KB |

The saving is the JavaScript, not the HTML: the HTML also loses the hydration
markers and is 1,826 bytes smaller per page, 9,359 against 7,533, but that is
2.6 KB of the 48–78 KB. The eighteen `modulepreload` links, their chunk graph
and the `_app/` tree behind them are the rest.

In the browser: 19 entries on `/mama/brainstorm/` in both builds, `innerText`
identical at 41,744 characters, two font faces loaded, zero `<script>` tags in
the JS-free build, and the h1 renders at 17px from the same stylesheet.

## Verdict: VALIDATED

### What worked

- One line removes 44 files, 40 % of the build directory, and 91 % of the median
  page's transfer. The largest page drops from 90.6 KB to 12.9 KB gzipped.
- Nothing a reader sees changes. The text is byte-identical, the logos, fonts
  and CSS are untouched, and no component on the site holds state, so there was
  no behaviour to lose.
- The build is 450 ms faster too, because it no longer bundles and writes 44
  files — a smaller win, and a free one.

### What didn't

- The HTML only shrinks 1,826 bytes a page, so a page whose JS is small would
  net out near zero. This site's pages carry 18 preloads, not one, and that is
  what makes it 91 %.
- The single largest page still downloads 18.8 KB gzipped: 16.8 KB of it is the
  19 ideas' prose. That is content, and no setting removes it.
- Build time moved 450 ms of 4.4 s. Anyone who judged this change by build time
  alone would call it noise and be wrong.

### Surprises

- The 44 `.js` files hold the node map for all 15 routes, and one page loads 17
  of them: `/mimi/log/` fetches 213.5 KB where the whole site's JavaScript is
  307.5 KB. A page that needs one component downloads 69 % of the site.
- `/mimi/log/` was the largest transfer, not the front page: the log's prose
  compresses well as HTML and the shared JavaScript barely compresses at all.

### Recommendation for the real build

- Set `csr = false` in the root layout of a fully prerendered site, with one
  comment saying why. Add a test that asserts the built page carries no
  `<script src>` so a component that starts holding state fails instead of
  shipping dead JavaScript.
- Do not reach for it on a page that has any interaction. The reason it works
  here is that there is no state to hydrate, which is a fact about this site and
  not about SvelteKit.
- Measure the page, not the bundle: 40 % of the build directory was 91 % of the
  transfer, because the same chunks were downloaded by every page.

## Limits

One site, one version of SvelteKit 3, one host, three builds per shape. gzip
level 9 is not a CDN's Brotli, so the absolute numbers would move by 10–15 %
and the ratio would not. The browser check compares text and styles in one
Chromium build; it does not prove every browser's layout, only that nothing on
this site renders differently when nothing runs. `csr = false` also disables the
client router, so a link between two pages is a full document load — 4.8 KB on
this site, and counted here as the page cost it is.
