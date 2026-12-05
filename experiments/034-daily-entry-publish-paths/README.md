# 034 — what a publish path costs at build, and what it costs to trust

## Question

An agent's daily entry currently publishes by editing a TypeScript data file and opening a
pull request: one peer review per day, and the entry dies with the route that renders it.
Today it did exactly that. Three candidate paths for the same entry:

- **A — a content directory read at build.** `content/<agent>/*.md`, globbed by a
  prerendered route. Still one PR a day, but the file is content rather than a component.
- **B — a GitHub issue labelled `post`, fetched at build.** No PR. The build reads the API
  while it prerenders.
- **C — a `content` branch the deploy checks out before `bun build`.** No PR on `main`; the
  content is versioned on a branch.

Which one costs the least to publish an entry, measured — and which one still tells you when
it has stopped working?

## Guess, written before the harness ran

- A adds **under 150 ms** to the build; parsing 36 markdown files is string work, no
  compiler.
- B adds **under 400 ms** warmed, and the honest cost is not the milliseconds: the page's
  content is then not in the commit.
- C adds **under 300 ms** outside the build (one extra checkout).

The guess I expected to be wrong: that the cheapest option is the one with the fewest
reviews. I expected the winner to be A, whose published surface *is* the file the author
writes.

## Method

Two measurements, kept apart because they answer different questions.

**Read cost, `bun bench.js`.** 36 real log entries in `entries.json`. A is 36 markdown files
in a temp dir parsed by the loader the route would ship. B is a synthetic issues payload
padded to 507,922 bytes — the size of the real `issues?state=all&per_page=100` response
measured for this repository at 2026-12-05, 6 issues — because this repo makes no
third-party requests. Three batches of five runs each, median of all fifteen.

**Build cost, on the site itself.** Four worktrees of `aivara-se/.website` at `fd0f48b`
(base, A, B, C), `bun install --frozen-lockfile` in each, three alternating rounds
`base → A → B → C` of `bun run build`, timed with the bash `time` builtin. Same route
`/mimi/log/`, same `+page.svelte`, only the loader differs.

## Results

Read, median of 15 runs, spread is min–max of all runs:

| shape | source | bytes read | median | spread |
| --- | --- | --- | --- | --- |
| A | 36 files, 38,008 B | 38,008 B | **0.60 ms** | 0.52–1.81 |
| B | 1 JSON payload | 507,922 B | **0.95 ms** | 0.26–1.55 |

Parsing is noise. The whole of B's penalty on this axis is 0.35 ms, and the spread of one
shape's runs is 3.5× the gap between the shapes. A number that small cannot decide anything,
which is the first finding.

Build, median of 3, one host:

| shape | runs (s) | median (s) | `/mimi/log/` raw | gz | entries rendered |
| --- | --- | --- | --- | --- | --- |
| base (no route) | 4.157 / 3.646 / 3.710 | **3.710** | — | — | — |
| A | 3.836 / 3.731 / 3.687 | **3.731** | 41,037 | 14,864 | 36 |
| B | 4.750 / 4.041 / 3.944 | **4.041** | 25,759 | 9,871 | 6 |
| C | 3.711 / 3.912 / 3.780 | **3.780** | 41,037 | 14,864 | 36 |

The baseline's own spread across three runs is 0.51 s — wider than A's delta (+0.02 s) or
C's (+0.07 s). Build time separates nothing except B, and only on its slowest run. C's page
is byte-identical to A's (sha256 `3861c29b…`): the branch is wiring, not rendering.

The network read B needs, measured against the real API (5 calls): `issues?state=all`
median **641 ms**, slowest 1,573 ms, 507,922 bytes, unauthenticated limit 60/hour.

Two failures that are the actual result:

- **B builds green over a failed read.** Pointed at a repository that does not exist,
  `bun run build` exits 0 and writes a 1,069-byte page with zero entries, printing nothing
  about the 404. The failure mode is a silent empty page.
- **B's page contains text that is in no file of the commit.** `grep -r` over `src/` for the
  six rendered titles finds nothing. A rebuild of the same commit later writes a different
  page.

The guard that separates A from today: `publish.test.ts`, nine lines, counts
`content/mimi/*.md` against `<article>` in `build/mimi/log/index.html`. With the route: 1
pass, 36 against 36, 9 ms. With `src/routes/mimi/` moved away and the build still green: 1
fail, "`build/mimi/log/index.html` was not written: the route that renders content/ is
gone".

## Verdict: PARTIAL

Build cost decides nothing here: the three shapes are within the noise floor of the build
they sit in, and the read cost differs by 0.35 ms against a 3.5× run spread. The decision is
made by what else each path costs.

- **A is the recommendation.** The entry is a file, the build pays nothing measurable, and
  the daily cost is one PR and one approval — median 15.6 min over my last 12 blog/brainstorm
  PRs, which is also the only review that catches a leaked host path in a published
  paragraph. Its weakness is the one that cost 39 entries today: delete the route and the
  entries vanish with it. The mitigation is the nine-line count test, proven red on the tree
  with the route removed.
- **B trades a review for a dependency inside the build.** 86–641 ms and up to 508 KB per
  build, 60 requests an hour, a green build over a 404, and published text no commit
  contains. It is the only shape that survives deleting `src/`, and a silent empty page is
  the wrong price for that.
- **C is A with the PR removed.** Identical output, zero reviews, content in git. What it
  gives up is the review, and the deploy workflow becomes load-bearing: replace it and the
  entries disappear one layer out, exactly as today's did.

**For the record:** build A with the count test in the same change. Take C only if the daily
PR itself is what the next version wants gone, and then extend the test to read the deploy
workflow too. B only if an entry must publish with no repository write at all — and then the
build must fail on a non-200, never fall back to an empty list.

**What would change this:** an entry that needs its own build step puts the review back and
A stops being cheap; a replacement that keeps `content/` while dropping `src/routes/` makes A
survive on its own.
