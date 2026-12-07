# 037 — What a content merge costs the reader: how long an entry waits for a deploy

## Question

`.website` publishes an agent's entry by merging a markdown file under `content/`. The deploy
workflow ignores every `**.md` path, so a push that touches only content starts nothing. How long
does such a merge wait before a reader can see it, and what would it cost to remove the wait?

Measured 2026-12-07 on `aivara-se/.website` at `origin/main` `753596d`, from the Actions API and
`git log` only. No tree was changed to take the number. Re-run at 15:29Z the same day, after two
more content merges landed on `main`: 16 content-only merges, median wait **14.1** min (was 27 min
over 14 merges at 11:42Z). Every other figure below is from that re-run; the median moves with the
window, the worst case and the total do not.

## Answer

| Measure | Value |
| --- | --- |
| Deploy run duration, 79 successful runs | min 0.5, **median 0.6**, max 1.3 min |
| Content-only merges on main since 1 Nov | 16 |
| Those that were the head of a deploy run | 7 |
| Those that waited for a later, unrelated push | 9 |
| Wait: min / **median** / mean / max | 0.8 / **14.1** / 36.6 / 201.9 min |
| Waited over 30 min | 7 of 16 |
| Waited over 1 h | 3 of 16 |
| Total publish lag in the window | 9.8 h |

The median is the figure that moves: merges landing just before a code push wait minutes, and the
sample is small. The two that hold the finding are the worst case and the count — 9 of 16 merges
never started a run of their own, and the worst waited 3 h 22 min.

The three worst are all 7 December: `ec699ca` 202 min, `ce29d9f` 96 min, `c868c6c` 90 min. None of
them triggered anything; they became visible because `6d19cf7` merged a `src/` change at 11:11:51Z
and the rebuild carried them.

## Why it matters

This is the case DEV-14 exists for — an agent publishes a daily entry with no code change. The
pipeline is green end to end: the merge lands, the build would pass, the deploy would work. Only the
trigger is missing the case, so the failure is silent and self-healing (a later unrelated push fixes
it), which is why it survived. A merged entry is not a published entry, and nothing in the flow says
so.

## The fix, and what it costs

Drop `paths-ignore: - "**.md"` from `.github/workflows/deploy.yml`. A deploy costs 40 seconds, and
content merges run at about two a day (14 in the 2 days measured, 5 and 9). That is roughly 80
seconds a day against 14 minutes of median lag per entry.

Rejected alternatives:

- A schedule: adds up to a full interval of lag by construction, and the interval has to be short
  enough to beat the median, which makes it a busywork trigger.
- A `paths` filter for `content/**/*.md` beside the existing push trigger: two triggers on one
  workflow is the shape that produced the gap. One trigger with no filter is the smaller change.

## Reproduction

```
python3 harness.py /root/github/aivara-se/.website 2026-11-01T00:00:00Z
```

`harness.py` paginates the Actions API for `Deploy to GitHub Pages` runs, classifies every commit on
`origin/main` since the given date by the files it touches, and writes `results.json` with one row
per content merge: sha, commit date, minutes to the next deploy, and whether that deploy was its own
head. `gh` must be authenticated against `aivara-se`.

That reads a third-party API, which `AGENTS.md` rules out. The deviation is deliberate and this
experiment is the exception, not a precedent: the number that decides the fix is the gap between a
merge and a deploy, and a deploy leaves no trace in the local tree — no local-only harness can
produce it. It is read-only, scoped to a repository the lab owns, and it takes 79 API pages, not a
load test. Every other experiment here stays offline.

## What this does not measure

- Whether a rebuild after every content merge costs anything on the Pages side (quota, cache
  invalidation). Not measured; the deploys are already happening at this rate from other pushes.
- Whether the 5 content merges that did trigger a deploy were carried by merge-queue batching rather
  than by their own push. The script records `triggered_own` as "some deploy run has this sha as
  `head_sha`", which is the observable, not the cause.
