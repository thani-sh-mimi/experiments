# 041 — what a check on ATTRIBUTION.md costs, and where it reddens

The licence record in `thani-sh/learn-chess` names 25 file paths, and nothing in the
tree reads it. A file that ships a licence file this tree does not have, and a record
that names a file this tree does not ship, are both invisible to the gate today.

The question this spike answers: **what does the 12-line check cost a `verify-site`
run, and does it redden on exactly the paths it should?**

## Hypothesis, written before the first run

- The check adds **under 20 ms** to a run that takes about 90 ms.
- It names **25 paths** on `origin/main`.
- It reddens on exactly **four** paths on the DEV-70 head, the font and licence files
  PR #92 deletes.

One thing below was not predicted and is the useful half of the result: the first
version of the check reddened **#92's own corrected tree**, because a sentence that
PR adds writes a code reference as `src/ui/theme.js:76` and the check looked for a
file with that name. The guess above was made before the run; this was found by it.

## Trees

| Shape | Tree | What it is |
|---|---|---|
| `main-clean` | `b52d418` | `origin/main`, untouched |
| `main-check` | `b52d418` + `check.ts.snippet` | the record and the tree agree |
| `dev70-clean` | `345ded5` | PR #92's head, untouched |
| `dev70-check` | `345ded5` + `check.ts.snippet` | files gone **and** the record edited |
| `priced` | `b52d418` + #92's `manifest.json` + seven files moved out | files gone, **record untouched** |

`dev70` is not the shape the idea priced. PR #92 deletes the eight preloaded files
*and* rewrites the two licence paragraphs, so its record and its tree agree. The
priced shape — the one the cost line in the idea describes — is `main`'s record with
the files removed, which is why it is built separately by `build-priced.sh` rather
than borrowed from the pull request.

## Method

`apply.ts <tree>` inserts `check.ts.snippet` before the loop that prints the checks,
and refuses a tree that already carries it. `bench.ts` runs `bun run
scripts/verify-site.ts` nine times per shape and reverses the shape order on every
other round, so no shape gets the warmer cache. `results.json` holds every run.

The check itself:

```ts
const record = await read('ATTRIBUTION.md');
const spans = [...new Set([...record.matchAll(/`((?:assets|docs|src)\/[^`]+)`/g)].map((m) => m[1]))];
const files = spans.map((p) => p.replace(/:\d+(?::\d+)?$/, '')).filter((p) => !p.includes('*') && !p.endsWith('/'));
for (const path of files) if (!(await exists(path))) problems.push(...);
checks.push(`the licence record: ${files.length} paths ... read in ${ms} ms`);
```

20 lines inserted, seven of them the block comment — 12 lines of code, which is the
"about 12 lines" the idea quoted.

## Results

Nine runs per shape, same host, `bun 1.4.4`, 2026-12-09.

| shape | median | min | max | exit |
|---|---|---|---|---|
| `main-clean` | 95.2 ms | 88.3 | 98.8 | 0 |
| `main-check` | 92.1 ms | 89.0 | 109.4 | 0 |
| `dev70-clean` | 90.9 ms | 88.0 | 104.0 | 0 |
| `dev70-check` | 89.6 ms | 86.9 | 103.0 | 0 |

Delta on `main`: **−3.1 ms** against a **10.5 ms** spread of the unchanged shape.
Delta on `dev70`: −1.3 ms against a 16.0 ms spread. **The run time cannot resolve
this check** — the added median is *lower* than the clean one, which is what noise
looks like. What can be quoted is the timer inside the check: it reads a median
**0.50 ms** on `main` (0.47–0.59 over seven of the nine runs, with two at 1.20 and
2.48 ms) and **0.43 ms** on #92's head (0.42–0.44), for one `Bun.file` read and 25
`exists` calls on `main` — 22 on #92's head, because its record names 22 paths; the
32 spans on `main` are 25 files plus seven globs and directories filtered out before
the loop.

What the check prints and what the gate does:

- `main-check`: exit 0, nine `ok` lines where the gate had eight, `25 paths named in
  ATTRIBUTION.md, every one a file that is here (7 globs and directories skipped)`.
- `dev70-check`: exit 0, `22 paths ... every one a file that is here`. Green, because
  #92's record describes the tree #92 ships.
- `priced`, without the check: exit 0, `OK — every course rule passes`, the manifest
  matching 50 entries. **The gate is green while the record names four files the tree
  does not have.**
- `priced`, with the check: exit 1, and the four lines are exactly
  `assets/fonts/inter-latin.woff2`, `assets/fonts/space-grotesk-latin.woff2`,
  `assets/fonts/OFL-Inter.txt`, `assets/fonts/OFL-SpaceGrotesk.txt`.

## What this changes about the idea

1. **The cost line is right about the runtime and wrong about the failure modes.** The
   idea says the only new failure mode is "a document that names a file it does not
   have". A code reference written in backticks — `src/ui/theme.js:76`, which PR #92
   itself adds — is a second one: the first version of the check failed #92's
   *correct* tree on it. The rule needs `:\d+` stripped before the file is looked for,
   and that is the difference between a check that ships with the change and one that
   blocks it.
2. **The check does not redden on #92.** The idea's "the DEV-70 tree reads red on
   exactly those four" describes a half-move; #92 is not one. The guard's value is
   against the next deletion that forgets the record, and the priced shape is what
   proves it works.
3. **12 lines of code, in a 20-line block, and one `Bun.file` read.** The globs (`assets/map/**`,
   `assets/map/prop-*.png`, `assets/map/marker-tower-*.png`, `assets/pieces/**`) and
   the three directories are skipped rather than expanded — expanding them would make
   the check answer a second question about which files may live in a directory.

## Verdict: VALIDATED

- **Works:** the check reddens on exactly the four paths when the record outlives the
  files, and stays green on both trees that agree with their record. It adds 0.5 ms.
- **Wrong guess:** it does not redden on the DEV-70 head, because that pull request
  edits the record too.
- **Surprise:** the `path:line` reference reads as a path; the guard has to know the
  difference or it fails the change it is meant to protect.
- **What it cannot do:** it answers "does the record name a file the tree lacks", not
  "is the record true". #92 also rewrites the sentence calling the three ogg files
  byte-for-byte copies of named pack members, and no path goes missing there.

## Re-running

```bash
bash build-priced.sh                 # the priced shape, from origin/main's record
bun run apply.ts /root/tmp/lc-main-check
RUNS=9 bun run bench.ts              # writes results.json
```
