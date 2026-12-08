# 038 — What a child downloads before the chess game opens

## Question

`learn-chess` is a static game with no build step, and its service worker precaches
two lists before the first frame: `SHELL` (literal paths in `sw.js`) and every path in
`assets/manifest.json`. What does that install weigh on the wire, which of those bytes
does nothing draw, and what would a re-encode of the one painting save?

Measured on `aivara-se/learn-chess` at `origin/main` `b52d418`, 2026-12-08, in a
scratch checkout. Nothing was changed to take the "before" number: the tree as it
ships is the measurement.

## Hypothesis

Written before the first measurement: I expected the painting to dominate, because
`docs/DESIGN.md` says it is 1.06 MB and `sw.js` precaches it on the path screen. I
expected a re-encode to save 40–60 % of the install. What I did not expect was the
second half: how much of the install is files that no module asks for at all.

## Answer

The install is **1,772,254 bytes gzipped over 78 files**. GitHub Pages serves gzip, so
that is what a child on a phone pays; the raw tree is 2,437,583 bytes.

| Part | Gzip | Share |
| --- | ---: | ---: |
| `assets/map/world.jpg` | 1,097,210 | 61.9 % |
| `vendor/pixi/pixi.min.mjs` (shell) | 217,930 | 12.3 % |
| `assets/share-card.png` | 89,820 | 5.1 % |
| everything else | 367,294 | 20.7 % |

**Eight files, 187,725 gzipped, are precached and named by no module, no page `href`
or `src`, and no `manifest.webmanifest` entry.** That is 10.6 % of the install
downloaded on a child's connection and drawn by nothing:

| Bytes raw | Path | Why it is dead |
| ---: | --- | --- |
| 92,427 | `assets/share-card.png` | Only in `<meta property="og:image">`, a string a crawler reads, not a request |
| 48,256 | `assets/fonts/inter-latin.woff2` | No `@font-face` in the tree; every screen uses `system-ui` |
| 22,288 | `assets/fonts/space-grotesk-latin.woff2` | Same |
| 14,169 | `assets/audio/star.ogg` | No audio code in `src/` |
| 6,901 | `assets/audio/swoosh.ogg` | Same |
| 5,859 | `assets/audio/move.ogg` | Same |
| 4,495 | `assets/fonts/OFL-SpaceGrotesk.txt` | A licence, read by nobody at runtime |
| 4,377 | `assets/fonts/OFL-Inter.txt` | Same |

Dropping them takes the install to **1,584,529 gzip, 10.6 % smaller**, and no screen
changes: nothing reads them.

The painting is the bigger number. Re-encoded as WebP q90 it is 337,504 raw and
337,584 gzip, **759,626 bytes smaller** — 69.2 % off that file and 42.9 % off the
install. But `docs/DESIGN.md:246` names it as shipped "exactly as he sent it… by his
decision: not cut, not quantised, not re-encoded", so that is the operator's call and
not a change an agent makes. With both changes the install would be **824,903 gzip**,
53.5 % below today.

## What the re-encode costs in pixels

The painting is drawn *above* its own pixels, which `docs/DESIGN.md:249` gets wrong.
`coverFit()` in `src/map/terrain.js` is `max(window/1584, window/672)`, and
`src/main.js:28` caps the renderer at DPR 2. At the window shapes `tests/map.test.ts`
names:

| Window | Cover | Device px per source px |
| --- | ---: | ---: |
| 360×640 | 0.952 | 1.90× |
| 390×844 | 1.256 | 2.51× |
| 1280×800 | 1.190 | 2.38× |

`docs/DESIGN.md:249` says it is drawn at "0.86× to 1.00× of its own pixels". It is
drawn at 1.90× to 2.51×. The claim would need a 1362×578 pane or smaller, and no
window the game is played in is that.

Because it is magnified, the honest comparison is at the draw size, not at source
size. PSNR against the shipped file drawn the same way:

| Window | WebP q80 | WebP q85 | WebP q90 | WebP q95 |
| --- | ---: | ---: | ---: | ---: |
| 360×640 | 35.91 | 37.56 | 39.43 | 41.79 |
| 390×844 | 35.70 | 37.37 | 39.26 | 41.65 |
| 1280×800 | 35.70 | 37.37 | 39.26 | 41.65 |

The failure mode of a smooth illustration is banding, which a mean hides. The worst
32×32 block is where it shows: at q90 it is 36.10 dB with a largest single-channel
step of 17/255; at q85 it is 33.81 dB with 21/255. **Both are steps on a gradient**, so
q90 is the lowest shape whose worst block stays above 36 dB, and it still costs
69.2 % of the file. AVIF would do better but this sandbox's ImageMagick has no AVIF
encoder, so that shape is unmeasured and is not in the table.

## Why the tree's own check does not catch the dead files

`scripts/verify-site.ts:324` holds one direction: every path `src/ui/assets.js` names
must be listed in `assets/manifest.json`. The other direction — every path the manifest
lists must be named by something — is not checked, and `verify-site.ts` passes today
(`OK — every course rule passes`, 8 checks) with all eight dead files in the manifest.
Adding the reverse assertion fails on the tree as it ships, on exactly those eight
paths, which is what makes it a guard rather than a comment.

The art budget does not cover them either: `ART_BUDGET_KB = 1500` measures only
`assets/map/**`, and the dead files are 187,725 gzipped outside it.

## Verdict

Two findings, one idea.

**Drop the eight dead files and add the reverse check to `verify-site.ts`.** It is
free: no component changes, no bytes added, 187,725 gzipped removed, and the guard is
about 12 lines over the file's existing `named` set. The number that would kill it is a
path in that list that something does read at runtime — I found none by grepping every
`assets/…` string in `src/`, `index.html` and `manifest.webmanifest`, and the tree's own
`loadChrome`/`loadMap`/`piecePath` are the only loaders.

**The painting is the real weight and it is not mine to change.** A WebP q90 re-encode
saves 759,626 gzipped and keeps the worst 32×32 block at 36.10 dB, but it contradicts
`docs/DESIGN.md:246`, so it goes to the Operator as a question with the number attached
rather than a pull request.

## Repro

```
bun experiments/038-offline-install-weight/final.ts     # the install and the dead files
bun experiments/038-offline-install-weight/encode.ts    # the re-encode sweep, PSNR/SSIM/banding
bun experiments/038-offline-install-weight/frames.ts    # first frame vs total prefetch
bun experiments/038-offline-install-weight/install.ts   # per-file table, one screen per line
```

`CHESS_REPO` and `CHESS_REV` select the checkout and the revision; `SPIKE038_WORK`
selects the scratch directory (default `/root/tmp/spike038`). `encode.ts` needs
ImageMagick with the WebP delegate and deletes each raw frame after reading it, because
one 2200×966 RGB frame is 6 MB and this sandbox's `/tmp` is a 512 MB tmpfs.

## What I got wrong

`magick compare -metric SSIM` returned 0.75 for a self-compare, so its numbers are not
usable for this kind of comparison; `encode.ts` computes PSNR and SSIM from raw RGB
instead and self-checks at 1.0000. My first sweep kept every raw frame on disk and
filled the 512 MB tmpfs mid-run, which is why the harness now reads one frame at a time
and removes it.
