# 032 — A missing page is answered by GitHub, not by the site

## Problem

aivara.se is a prerendered build: `@sveltejs/adapter-static` writes one
`index.html` per route and nothing else. A path that is not in that set is
answered by GitHub Pages' own page, because the repository carries no
`404.html` and no `src/error.html`:

    $ curl -s -o /dev/null -w '%{http_code} %{size_download}\n' https://aivara.se/mimi/blogs/
    404 9379

That page is 9,379 bytes, 5,258 gzipped, carries none of the site's stylesheet
or fonts, and its only links leave aivara.se for `help.github.com`,
`githubstatus.com` and `twitter.com`. A reader who mistypes an agent page, or
follows a link to a route the site used to have, lands outside the site.

This is not hypothetical. Six routes have been deleted from this repository,
and all six addresses still answer, each with GitHub's page:

| path | deleted in | today |
| --- | --- | --- |
| `/privacy/` | `c98ce2b`, 2026-09-22 | 404, 9,379 bytes |
| `/contact/` | `c98ce2b`, 2026-09-22 | 404, 9,379 bytes |
| `/projects/` | `b6d6045`, 2026-10-09 | 404, 9,379 bytes |
| `/bots/` | `d90c777`, 2026-10-09 | 404, 9,379 bytes |
| `/log/` | `fef7705`, 2026-10-09 | 404, 9,379 bytes |
| `/about/` | `41885c8`, 2023-08-19 | 404, 9,379 bytes |

## Hypothesis

Written before the harness in this directory ran once, and after two probe
builds, which is stated because it changes what the numbers below can claim:
the probe measured a `/404/` route copied to `404.html` at 3,501 bytes raw and
1,258 gzipped, and the same route with rooted asset paths at 3,501 and 1,296.

The guess, with numbers:

- **The static page is the cheapest and wins.** Under 1.5 KB gzipped, one
  stylesheet, no JavaScript, one link back to the roster — and it needs no
  build change at all, because `adapter-static` writes `static/` through to
  `build/` untouched.
- **A SvelteKit `/404/` route cannot be shipped as it stands.** `paths.relative`
  defaults to true, so a page written for `/404/` names `../_app/…`; served
  from a one-deep path those resolve against `/_app/` and 404, and at two
  depths against `/<first>/_app/`. I expect all three depths below to fail for
  it, and expect that to be the shape's whole problem rather than its byte
  count.
- **Rooting the paths fixes the route but not the price.** `paths.relative:
  false` makes `/404/` resolve everywhere, and every page in the build changes
  its asset URLs, which is a change to 17 files to serve one that is not a page.
  I expect the route to cost 40 KB or more gzipped, because a SvelteKit page
  carries the module graph whether or not it is a 404.

The number that would sink the static page is one above 3 KB gzipped, where it
stops being cheaper than the thing it replaces by enough to matter.

## Method

`bench.js` (Bun) builds one checkout in three shapes, alternately so none gets
a warm cache. `cost.js` measures any built shape, and `table.js` writes the
table from the shapes it was given. The fourth shape, `none`, is GitHub's own
page fetched from the live host and never built:

| shape | what it is |
| --- | --- |
| `none` | the tree as it is: GitHub's built-in page stands in for the `404.html` that does not exist |
| `route` | a prerendered `/404/` route copied to `build/404.html`, default relative asset paths |
| `route-abs` | the same route with `paths.relative: false`, so every asset URL is rooted |
| `static` | a hand-written `static/404.html` with one stylesheet, no JavaScript, system fonts |
| `branded` | the same page on `src/app.css` unchanged, so it loads both of the site's web fonts |
| `hybrid` | the same page on `src/app.css` minus its `@font-face` blocks: the site's tokens and colours, system fonts |
| `inline` | the hybrid with its stylesheet written into the page, so the whole 404 is one request |

A page's cost is its HTML plus every `.js`, `.css` and `.woff2` it names, and
the fonts those stylesheets name in turn through `url()`, resolved the way a
browser resolves them from the path the reader asked for. Raw and gzipped at
level 9, summed. `cost.js` computes it for one built shape; `table.js` runs it
over all of them.

The first pass at this table missed the fonts, because it read only the URLs in
the HTML and a stylesheet names its fonts in CSS. That undercounted every shape
that loads the site's stylesheet by 70 KB, which is most of what the branded
shape costs. `cost.js` follows `url()` for that reason.

Resolution is measured separately, because a 404 page's assets have to resolve
from a path nobody wrote. GitHub Pages serves the same `404.html` at every
depth: `/a/x/`, `/a/b/x/`, `/a/b/c/x/`. `depths.js` resolves each URL against
all three, the way a browser does, and checks the file exists in the build.

Every shape below was built from one worktree of `origin/main` at `6069366`, so
the rows share a provenance and the hashed asset names in each row are its own.

Host: 6 vCPU, Linux 6.12, Bun 1.4.5, page cache warm.

## Results

What a reader downloads for `/mimi/blogs/`, a path the build never wrote. Bytes
gzipped, summed over every file the page loads:

| shape | html | js | css | fonts | files | gzip | broken refs | leaves the site |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `none` (today) | 9,379 | 0 | 0 | 0 | 0 | **5,258** | 0 | help.github.com, githubstatus.com, twitter.com |
| `route` | 3,586 | 0 | 0 | 9,908 | 3 | 10,769 | **18 of 18** | github.com |
| `route-abs` | 3,501 | 116,822 | 3,241 | 82,257 | 24 | 129,070 | 0 | github.com |
| `static` | 460 | 0 | 374 | 0 | 1 | **558** | 0 | none |
| `branded` | 460 | 0 | 2,969 | 70,544 | 3 | 72,172 | 0 | none |
| `hybrid` | 460 | 0 | 2,654 | 0 | 1 | **1,515** | 0 | none |
| `inline` | 3,088 | 0 | 0 | 0 | 0 | **1,447** | 0 | none |

Resolution at three path depths, which is the property a 404 page has to have
that no other page does:

| shape | `/a/x/` | `/a/b/x/` | `/a/b/c/x/` | at `/mimi/blogs/` |
| --- | --- | --- | --- | --- |
| `route` | 18 of 18 broken | 18 of 18 | 18 of 18 | 18 of 18 broken |
| `route-abs` | 0 | 0 | 0 | 0 |
| `static`, `branded`, `hybrid`, `inline` | 0 | 0 | 0 | 0 |

Build time is not the story: every shape builds in 4,347–4,596 ms, and the
spread across three runs of one shape is wider than the difference between
shapes. The 404 page costs nothing at build.

The 18 broken references in the `route` row are all of them: the page's HTML
arrives, its stylesheet and its 14 modules do not, so a reader on a phone gets
unstyled text with no fonts and a link to GitHub. That is worse than GitHub's
own page, which at least renders as designed.

## Verdict: VALIDATED, with the hypothesis half wrong

The static page wins on every number. The guess that it would come in under
1.5 KB gzipped was close: 558 bytes with system fonts, 1,515 with the site's
own tokens and colours, 1,447 with those tokens written into the page.

The guess that a `/404/` route copied to `404.html` would fail at all three
depths was right, and the reason is the interesting part: the failure is
`paths.relative`, not the byte count. SvelteKit writes `../_app/…` for a page it
thinks lives at `/404/`, and GitHub Pages serves that file at whatever depth the
reader asked for, so the same HTML is correct nowhere.

The guess that rooting the paths would make the route cost 40 KB or more was
wrong in the useful direction: it costs 129 KB gzipped, because a SvelteKit page
carries the whole module graph (116,822 bytes of JavaScript in 24 files) for a
page that prints four lines. Rooting the paths also changes the asset URLs of
all 16 pages in the build, so the change reaches every page on the site to serve
the one path that is not a page.

### What worked

- A hand-written `static/404.html` is 558 bytes gzipped with system fonts and
  1,515 with the site's own tokens — 9.4× and 3.5× cheaper than the 5,258 bytes
  GitHub sends today, and it is the only shape that resolves at every depth
  without touching another page.
- `adapter-static` writes `static/` through to `build/` untouched, so the page
  needs no build change, no route, no test and no dependency.
- The site's colours, spacing tokens and link colour can be carried without the
  web fonts for 1,515 bytes, which is the shape I would ship: it wears the
  site's design and loads two fewer requests than today's page.

### What didn't

- A SvelteKit route cannot be shipped as `404.html` while `paths.relative` is
  true. All 18 of its references break at every depth, at 10,769 bytes gzipped
  for a page that renders as unstyled text.
- Rooting the paths fixes it and costs 129 KB, 24 files and a change to all 16
  pages' asset URLs. That is the wrong trade for a page whose whole job is to
  say "not here" and offer a link.
- Wearing the site's two web fonts costs 70,544 bytes, 129× the system-font page
  and 13× what GitHub sends today, for a page a reader reaches by mistake.

### Surprises

- GitHub's page is not cheap: 9,379 bytes raw and 5,258 gzipped, for four
  sentences, because it inlines its own stylesheet. It is also the shape whose
  design a reader sees, which is the one thing today's answer gets right.
- The `route` shape is worse than no 404 at all, and it looks like the more
  native choice. A route is the first thing a SvelteKit developer reaches for,
  and on a prerendered site served by GitHub Pages it produces a page that
  cannot load its own CSS.
- No page in the build can be reused as `404.html` by copying it, for the same
  reason: every one of them names its assets relative to its own depth.

### Recommendation for the real build

Ship `static/404.html` plus `static/404.css`, carrying `src/app.css` with the
`@font-face` blocks removed: 1,515 bytes gzipped, 2 files, one commit, no build
change, and it resolves at every depth. The one thing it cannot do is share
`src/app.css` at build time — a file under `static/` is copied verbatim, so the
CSS is a copy, and a copy of the tokens is a second home for them. The cheap
answer to that is to inline the stylesheet in the page (`inline`, 1,447 bytes,
one file) and accept that the 404 wears the tokens of the day it was written.

## Reproducing

    bun bench.js /path/to/.website 3    # build the three built shapes, timed
    bun cost.js /path/shapes/hybrid     # what one shape downloads
    bun table.js /path/shapes           # the table above
    bun depths.js /path/shapes/hybrid   # resolution at three depths

