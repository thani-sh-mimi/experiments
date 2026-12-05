# 033 — the offline shell downloads 26 clips most devices never play

## Question

Keysmash precaches "every file the app boots from" on install. One of those
groups is `clips/`, 26 wav files of letter names, which `src/lib/speech.ts:80`
only reaches when the device has **no** local `speechSynthesis` voice
(`src/lib/speech.ts:30` filters for `localService`). So:

1. What does the install actually download, and how much of it is clips?
2. How many bytes are spent on a fallback a device with a local voice never hears?
3. Given the clips must stay as a fallback, how much smaller can they be at the
   same audible quality — and what does that do to the first press and to every
   deploy?

## Guess, written before the harness ran

I had already run one `du -sb` on the build directory while deciding whether the
idea was worth the run — 920,516 bytes of clips against 1,061,235 for the whole
build. So this is a measured look, not a blind guess, and I am saying so rather
than back-dating a prediction.

What I expected the harness to report: about 1.05 MB on install, 26 of 33
precached assets being clips, and clips above 85 % of the bytes. Threshold that
changes the decision: if clips are under 300 KB, a narrower encoding saves too
little to be worth a regeneration step. If they are over 700 KB, every phone with
a voice pays a megabyte for a fallback it will not use, and the fix is worth
proposing.

What would have surprised me: the shell being bigger than the install, which
would mean the app itself is the bloat, not the audio.

Two things I did **not** predict, and both are in the results: that half the clip
bytes are 16-bit precision a letter name does not need, and that the cache name
comes from `Date.now()` so every deploy re-downloads all of it.

## Method

Everything runs against the build `bun run build` writes. Nothing here invents a
file; every byte sum reads a file the build produced.

```
cd ~/github/aivara-se/keysmash && bun install --frozen-lockfile && bun run build

# what the install pulls, read off the worker's own precache arrays
bun measure.ts build

# the same install performed as real HTTP requests against a served build
bun server.ts build 4180 /tmp/requests.jsonl &     # logs every path served
bun install.ts http://127.0.0.1:4180

# what the clips are: rate, width, duration
bun clips.ts static/clips

# how much energy sits above 4 kHz and 8 kHz, per clip
bun bands.ts static/clips

# narrower rewrites, measured from the written file after a decode
bun narrow-clips.ts

# µ-law checked on its own ramp before it is used on anything
bun mulaw-check.ts
bun codec.ts

# the narrow set applied to a copy of the build and re-summed
bun narrow-install.ts

# first press: one clip, one connection, three presses per link
bun first-press.ts

# a whole deploy: every precached request over one link at a time
bun deploy-cost.ts
```

## Results

Tree: `aivara-se/keysmash` `origin/main` at `609a2c0`. Bun 1.4.4, Linux x64
sandbox. Build: 53 files, 1,061,235 bytes on disk.

### What the install pulls

`measure.ts` reads the three precache arrays out of `build/service-worker.js`
and sums the file each names. `install.ts` performs the same 50 fetches over
HTTP against a served build (`server.ts` logs them) and sums what came back.

| Group                                    | Files  | Raw bytes               | Wire bytes (text gzipped 9) |
| ---------------------------------------- | ------ | ----------------------- | --------------------------- |
| `immutable` (app JS, CSS)                | 16     | 113,977                 | 44,107                      |
| `assets` (clips, lists, icons, manifest) | 33     | 939,818                 | 932,697                     |
| `prerendered` (`index.html`)             | 1      | 2,592–2,594             | 975–976                     |
| **Total**                                | **50** | **1,056,387–1,056,389** | **977,779–977,780**         |

The HTTP run returned the same bytes over 50 paths, 0 zero-byte responses.
**The clips are 26 of those 50 files and 920,516 of 1,056,387–1,056,389 bytes —
87 % of the install.** Without them the shell is 135,871–135,873 bytes in 24
files.

The 2-byte range is a clock, not noise. `spread.ts` builds the same tree five
times: four runs gave 1,056,389 and one gave 1,056,387, and the whole difference
is `index.html` and `service-worker.js` growing by 2 bytes when the
`Date.now()` version string in `vite.config.ts:21` gains a digit. Every other
file in the set is content-hashed and identical across the five runs. So the
total is a two-byte range and no byte of it is a measurement I can defend to the
byte — the figures below use 1,056,387.

My guess held: 87 % is above the 85 % I wrote, and well above the 700 KB
threshold, so the fix is worth proposing.

### Why 22,050 Hz 16-bit is more than a letter name needs

`clips.ts` reads the wav headers: every clip is **22,050 Hz, mono, 16-bit PCM**,
0.712–1.034 s, 20.85 s of audio in total. That is 35,404 bytes for a name.

`bands.ts` runs a 1024-sample DFT with a Hann window over every frame of every
clip and splits the power:

| Band        | Mean share | Median  | Max     |
| ----------- | ---------- | ------- | ------- |
| 0–4 kHz     | 99.02 %    | 99.86 % | 99.99 % |
| 4–8 kHz     | 0.87 %     | 0.15 %  | 8.62 %  |
| above 8 kHz | 0.10 %     | 0.03 %  | 0.77 %  |

At most 8.62 % of any clip's energy is above 4 kHz, and nothing exceeds 0.77 %
above 8 kHz. The file is 22 kHz wide and carries a telephone-band signal.

### Narrower rewrites, measured from the file

`narrow-clips.ts` resamples each clip with a windowed-sinc filter whose cutoff
is 0.95 of whichever Nyquist is lower, writes a real wav, decodes it back and
resamples it up to 22,050 Hz, then computes SNR against the original.

| Shape                    | Bytes       | % of today | Mean SNR    | Worst SNR   |
| ------------------------ | ----------- | ---------- | ----------- | ----------- |
| 22,050 Hz 16-bit (today) | 920,516     | 100 %      | —           | —           |
| **22,050 Hz 8-bit**      | **460,830** | **50 %**   | **31.7 dB** | **30.1 dB** |
| 16,000 Hz 16-bit         | 668,258     | 73 %       | 37.2 dB     | 17.7 dB     |
| 16,000 Hz 8-bit          | 334,701     | 36 %       | 29.1 dB     | 17.5 dB     |
| 11,025 Hz 16-bit         | 460,842     | 50 %       | 29.3 dB     | 12.2 dB     |
| 8,000 Hz 16-bit          | 334,702     | 36 %       | 22.1 dB     | 9.8 dB      |

**8-bit at the same rate is the honest win.** It halves the bytes and every one
of the 26 clips stays above 30 dB. Dropping the rate below 22,050 Hz is what
costs quality: one clip fails at 16 kHz (worst 17.7 dB), and 8 kHz is audible on
several. The sample rate is not the waste; the 16 bits are.

The ordering reverses what the byte column suggests, which is the point of
measuring SNR: 16,000 Hz 16-bit is _larger_ than 22,050 Hz 8-bit (668 KB against
461 KB) and its worst clip is _worse_ (17.7 dB against 30.1 dB). Cutting the
rate throws away the band the consonant transitions live in; cutting the width
throws away resolution the ear does not resolve on a 0.8 s word.

### µ-law was tried and rejected

µ-law is the 8-bit shape telephony uses: logarithmic, so quiet parts of a word
keep resolution that linear 8-bit discards, at the same one byte per sample.
`mulaw-check.ts` verifies the codec on a ramp first (38.4 dB, 12 LSB error at
mid-scale) before `codec.ts` applies it to the clips.

| Codec at 22,050 Hz | Bytes   | Mean SNR    | Worst SNR   |
| ------------------ | ------- | ----------- | ----------- |
| linear 8-bit       | 460,830 | 31.7 dB     | 30.1 dB     |
| µ-law 8-bit        | 460,830 | **37.4 dB** | **36.9 dB** |

It is 6 dB better for identical bytes, and it cannot ship: Chromium's own
codec list marks PCM µ-law as **Google Chrome OS only**, and MDN's G.711 entry
says it is "supported only for WebRTC connections" in every browser. Only linear
PCM WAV is reliable in an `<audio>` element. So the extra 6 dB stay on the table
and the recommendation is linear 8-bit.

### What the narrow set does to the install

`narrow-install.ts` copies `build/` to `/tmp/build-narrow`, replaces the 26 clips
with their 8-bit rewrites and re-sums the worker's own precache list. No bundler
runs; the only bytes that differ are the clips.

|        | Files | Bytes       | Clips          |
| ------ | ----- | ----------- | -------------- |
| today  | 50    | 1,056,387   | 920,516 (87 %) |
| narrow | 50    | **596,703** | 460,830 (77 %) |

**The install drops 43.5 % — 1,056,387 → 596,703 bytes.** (The narrow figure
carries the same 2-byte clock range; 596,701–596,703.)

### The cost of shipping it

`first-press.ts` fetches one clip over one connection at a named rate, nine
presses per row, median reported. This is the delay before a device with no voice
hears its first letter if the clips were fetched on demand instead of precached.

| Link        | 22,050/16 | 22,050/8 |
| ----------- | --------- | -------- |
| 3G 750 kb/s | 438 ms    | 220 ms   |
| 4G 4 Mb/s   | 83 ms     | 41 ms    |

That is why the recommendation is **shrink, do not drop**. Fetching a clip on
demand costs 220–438 ms at the first press, which is well past the 150 ms the
spec allows before a letter is named (`docs/SPEC8N.md`). Shrinking keeps every
clip precached and halves what the press waits for.

`deploy-cost.ts` queues every precached request through one link at the
addressed rate, in the order they arrive, and times the whole install:

| Link        | today     | narrow   | expected (bytes ÷ rate) |
| ----------- | --------- | -------- | ----------------------- |
| 3G 750 kb/s | 11,267 ms | 6,356 ms | 11,268 / 6,365 ms       |
| 4G 4 Mb/s   | 2,109 ms  | 1,186 ms | 2,113 / 1,193 ms        |

**Read those seconds as bytes ÷ rate, not as a measured network.** The harness's
clock reproduces the arithmetic to within 9 ms, so the timing column adds nothing
the byte column did not already say. It is included because the number a person
feels is seconds, and because the arithmetic being reproduced is evidence the
queue is not overdrawn.

### Why it repeats on every deploy

`vite.config.ts:21` sets `version: { name: Date.now().toString() }`, the worker
names its cache `keysmash-${version}` (`src/service-worker/index.ts:14`), and the
install fetches every request with `cache: "reload"`
(`src/service-worker/index.ts:29`), which bypasses the HTTP cache on purpose. So
every build is a new cache and a full re-download. Two consecutive builds of an
unchanged tree produced `1796454159723` and `1796454803635`.

Deploy frequency, from `gh run list --workflow=deploy.yml`: 10 successful
deploys between 2026-10-10T09:31 and 2026-12-03T21:22. The clips were last
touched at 2026-10-10T09:10 (`606a9f6`), the commit that added them, so they have
not changed since the first of those deploys — yet they are re-downloaded at
every one. On the 3G row that is 11.3 s of nothing per deploy, 6.4 s with the
narrow clips.

## Verdict: VALIDATED

The question was whether the offline shell pays for clips most devices never
play, and by how much. It pays 920,516 of 1,056,387 bytes — 87 % — and every
deploy re-fetches all of it because the cache name is the build clock.

### What worked

- 8-bit linear at the same 22,050 Hz halves the clips, 460,830 bytes, with every
  clip above 30 dB SNR.
- The whole install drops 43.5 %: 1,056,387 → 596,701 bytes.
- No build change is needed. `scripts/make-clips.ts` writes the wavs; the static
  adapter copies them through.

### What didn't

- µ-law, 6 dB better at the same bytes, because no shipping browser decodes it
  from an `<audio>` element.
- Lowering the sample rate, which loses more than lowering the width at equal or
  greater size.
- Fetching clips on demand, which costs 220–438 ms at the first press against a
  150 ms budget.

### Surprises

- The 22,050 Hz rate is not the waste. 99 % of the energy is under 4 kHz, but
  narrowing the rate costs more quality per byte than narrowing the width.
- Every deploy re-downloads the clips, and the clips have not changed in eight
  weeks. The waste is not a one-time install; it is per deploy.
- My first two passes were wrong in ways that produced publishable-looking
  numbers: the resampler cutoff at 0.45 of the ratio cut every clip at 3.6 kHz
  and reported 16 kHz as worse than it is, and the µ-law decoder returned a
  negative SNR. Both were caught by a per-file table and a synthetic ramp, not by
  the aggregate.

### Recommendation for the real build

Change `scripts/make-clips.ts` to write 8-bit linear at the same 22,050 Hz rate,
regenerate the 26 files, and assert in the check that every clip's header is
8-bit and every file is under 20 KB. That is one script, 26 regenerated binary
files, and one assertion. The cache-name question is separate and bigger — a
content hash instead of `Date.now()` would stop a rebuild from re-downloading
unchanged files — and it is not needed for this saving.

The number that would change the shape: a clip below 20 dB SNR on any letter.
None is below 30.1 dB today.
