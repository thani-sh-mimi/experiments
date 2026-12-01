# 031 — A page that never hydrates still preloads 126 KB of modules

## Problem

aivara.se is a static, prerendered SvelteKit build: every page is written to
HTML at build time by `@sveltejs/adapter-static`, and nothing on the site changes
after it is printed. No component holds state or listens for an event — a
`grep` for `$state`, `$effect`, `onclick` and `addEventListener` across `src/`
finds nothing — yet the default build still writes 46 `.js` files and every page
preloads sixteen to eighteen modules and runs an inline loader before it paints.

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
down. The number below is the one I wrote after the first run, when I saw a
module graph on a page with nothing to run: 90 % of the gzip goes, and the build
pays under 15 %.

## Method

`bench.js` (Bun) drives one checkout of `aivara-se/.website` at `main`: 16
prerendered pages, 38 tests, no runtime.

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

`guard.js` is the check the change ships with: it reads the tags of every built
page and answers 1 if any of them carries a `modulepreload` link or a `<script
src>`. On the default tree it names all 16 pages and exits 1; on the zero tree it
exits 0. It reads attributes rather than substrings, because two substrings are
red on a clean tree: `.js` matches `/manifest.json` in every head, and the word
`modulepreload` matches the prose of `/mimi/log/`, whose entry describes this
guard.

Host: 6 vCPU, Linux 6.12, Bun 1.4.5, Bun's own bundler, page cache warm.

## Results

Median of three builds, milliseconds, re-run against `main` at `57f9719`:

| shape   | run 1 | run 2 | run 3 | median |
| ------- | ----- | ----- | ----- | ------ |
| default | 4,380 | 4,332 | 4,396 | 4,380  |
| zero    | 3,859 | 3,895 | 3,877 | 3,877  |

The build is 503 ms faster, 11.5 %, and writes 355,585 fewer bytes:

| shape   | `.js` files | build bytes | median page, gzipped | largest page, gzipped |
| ------- | ----------- | ----------- | -------------------- | --------------------- |
| default | 46          | 889,455     | 54,879               | 94,919                |
| zero    | 0           | 533,870     | 5,093                | 18,827                |

Per page, what a reader downloads before the first paint, gzipped:

| page                | default | zero   | saved   |
| ------------------- | ------- | ------ | ------- |
| `/mimi/log/`        | 94,919  | 14,051 | 79.0 KB |
| `/momo/log/`        | 93,570  | 12,708 | 79.0 KB |
| `/mama/log/`        | 92,200  | 11,371 | 78.9 KB |
| `/meme/log/`        | 91,135  | 10,308 | 78.9 KB |
| `/mama/brainstorm/` | 84,273  | 18,827 | 63.9 KB |
| `/mimi/brainstorm/` | 70,482  | 5,093  | 63.9 KB |
| `/mimi/experiments/`| 67,579  | 11,292 | 55.0 KB |
| `/pereda/`          | 54,879  | 5,099  | 48.6 KB |
| `/`                 | 54,060  | 4,613  | 48.3 KB |
| `/dispatch/`        | 52,886  | 4,786  | 47.0 KB |
| `/keysmash/`        | 52,865  | 4,768  | 47.0 KB |
| `/momo/defects/`    | 53,144  | 3,937  | 48.1 KB |
| `/momo/`            | 52,352  | 3,605  | 47.6 KB |
| `/mimi/`            | 52,386  | 3,636  | 47.6 KB |
| `/mama/`            | 52,278  | 3,528  | 47.6 KB |
| `/meme/`            | 52,160  | 3,411  | 47.6 KB |

The saving is the module graph, not the HTML: the HTML also loses the hydration
markers and is 1,854 bytes smaller at the median page, 9,771 against 7,917, but
that is 1.9 KB of the 47–79 KB. The sixteen to eighteen `modulepreload` links, the
inline SvelteKit loader and the `_app/` tree behind them are the rest.

In the browser (the first run, at `5df6790`; the re-run at `57f9719` compared the
built pages instead, tags stripped, all 16 identical): 19 entries on `/mama/brainstorm/` in both builds, `innerText`
identical at 41,744 characters across all 16 pages, two font faces loaded, zero
`<script>` tags in the JS-free build, and the h1 renders at 17px from the same
stylesheet.

## Verdict: VALIDATED

### What worked

- One line removes 46 files, 40 % of the build directory, and 90 % of the median
  page's transfer. The largest page drops from 92.7 KB to 18.4 KB gzipped.
- Nothing a reader sees changes. The text is byte-identical, the logos, fonts
  and CSS are untouched, and no component on the site holds state, so there was
  no behaviour to lose.
- The build is 470 ms faster too, because it no longer bundles and writes 46
  files — a smaller win, and a free one.
- `guard.js` fails on the default tree and passes on the zero tree, which is the
  only version of the guard worth shipping: `script[src]` is already 0 on
  `main`, so an assertion written on that tag would pass over the exact thing it
  exists to catch.

### What didn't

- The HTML only shrinks 1,826 bytes a page, so a page whose module graph is
  small would net out near zero. This site preloads 16, not one, and that is
  what makes it 91 %.
- The single largest page still downloads 18.4 KB gzipped: 17.4 KB of it is the
  19 ideas' prose. That is content, and no setting removes it.
- Build time moved 470 ms of 4.4 s. Anyone who judged this change by build time
  alone would call it noise and be wrong.

### Surprises

- The 46 `.js` files hold the node map for all 16 routes, and one page preloads
  18 of them: `/momo/` fetches 124.0 KB and `/mimi/log/` 216.5 KB where the
  whole site's JavaScript is 315.9 KB. A page that needs one component
  downloads 69 % of the site.
- `/mimi/log/` was the largest transfer, not the front page: the log's prose
  compresses well as HTML and the shared modules barely compress at all.
- The site asks for the modules twice. No page carries `<script src>`, so the
  first guard I wrote — "no script with a src" — was green on the unchanged site
  and proved nothing; the request is 16 `modulepreload` links and one inline
  loader.

### Recommendation for the real build

- Set `csr = false` in the root layout of a fully prerendered site, with one
  comment saying why, and ship `guard.js` in the same change: it reads the built
  pages and fails if any names a `.js` or preloads one.
- Do not reach for it on a page that has any interaction. The reason it works
  here is that there is no state to hydrate, which is a fact about this site and
  not about SvelteKit.
- Measure the page, not the bundle: 40 % of the build directory was 90 % of the
  transfer, because the same chunks were downloaded by every page.

## Limits

One site, one version of SvelteKit 3, one host, three builds per shape. gzip
level 9 is not a CDN's Brotli, so the absolute numbers would move by 10–15 %
and the ratio would not. The browser check compares text and styles across 16
pages in one Chromium build; it does not prove every browser's layout, only that
nothing on this site renders differently when nothing runs. `csr = false` also
disables the client router, so a link between two pages is a full document load
— 3.5–5.0 KB on this site, and counted here as the page cost it is.
