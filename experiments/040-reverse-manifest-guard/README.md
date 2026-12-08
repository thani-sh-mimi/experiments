# 040 — Does the reverse-manifest guard redden on the tree as it ships?

## Question

DEV-70 proposes a reverse check in `scripts/verify-site.ts` for `aivara-se/learn-chess`: every path
`assets/manifest.json` lists must be named by something that runs, or the service worker precaches a
file no screen can draw. The idea states, as a fact, that "the guard fails on the tree as it ships, on
exactly those eight paths". Nobody had run it.

Two things to settle:

1. Does the guard redden before the deletion and go green after it?
2. Which paths does it actually name — the eight the idea lists, or a different set?

## Answer

| shape of the check | `origin/main` `b52d418` | after the deletion |
| --- | --- | --- |
| substring: the path appears anywhere in `src/**`, `index.html`, `manifest.webmanifest` | **7 paths, 106,345 bytes** | 0 |
| loadable reference: `src=`, `href=`, an import, the webmanifest, the `SHELL` list | **8 paths, 198,772 bytes** | 0 |

Both shapes redden on the tree as it ships and go green once the files are gone. The deliverable the
idea promised therefore works.

**The disagreement is `assets/share-card.png`, and it is not cosmetic.** The two shapes differ on
exactly one path, 92,427 of the 198,772 bytes: the substring shape finds the path in `index.html`
because of

```html
<meta property="og:image" content="https://aivara-se.github.io/learn-chess/assets/share-card.png">
```

A sharing service fetches that image when someone pastes a link. This page never fetches it. So it is
**out of the install** (nothing here requests it, and it is first downloaded from a social crawler, not
by the child) but **must stay in the tree** — deleting the file gives every shared link a broken
preview, and nothing in the repository notices:

- `bun run scripts/verify-site.ts` → `OK — every course rule passes` with the file deleted.
- `bun run scripts/verify-shell.ts` → `OK — every shell rule passes`. It asserts the `og:image` *tag*
  is present with a non-empty `content` (`scripts/verify-shell.ts:90`) and never resolves the address.
- `bun test` → 163 pass, 0 fail.

That is the finding worth more than the original one: **the guard shape decides whether the fix
deletes a live file.** A guard written the obvious way (substring) leaves the file alone, flags 7, and
saves 5.52 % of the install. A guard written the other obvious way (loadable reference) flags 8, and
the follow-through deletes a file an outside service needs. Neither is "the eight paths".

### The split that is actually correct

Delete the seven, and take `share-card.png` out of `assets/manifest.json` while leaving the file in the
tree:

| tree | files in the install | raw | gzip -9 |
| --- | --- | --- | --- |
| `origin/main` `b52d418` | 78 | 2,437,583 | 1,770,198 |
| seven deleted, share-card still precached | 71 | 2,331,238 | 1,672,513 (−5.52 %) |
| seven deleted, share-card out of the manifest | 70 | 2,238,811 | 1,582,718 (−10.60 %) |

Both `spike-040/seven` and `spike-040/fix` pass `verify-site.ts` (8 checks), `verify-shell.ts` (6
checks) and `bun test` (163 pass).

## What the measurement changed about the idea

- The claim "eight paths, 10.6 %" is right about the **precache**, wrong about the **tree**. The eight
  are eight precached-but-unrequested files; seven of them are dead everywhere, one is dead to the
  page and alive to a crawler.
- The value is also not only the install. `share-card.png` being precached costs a child 89,795 gzip
  bytes for an image their phone will never draw; taking it out of the list costs nothing at all and
  is the single largest item in the whole set.
- The guard needs a third exemption, and the idea does not have it: a path named only by a `<meta>`
  attribute is **not** a file that runs, so it must not count as "named", but it must also not count as
  "safe to delete". The check can only answer "is this precached for nothing", not "is this file
  unused" — the two are different questions and the pull request must carry both.

## How to reproduce

Everything is measured off git objects; no checkout is required.

```bash
# the two guard shapes, side by side, on origin/main
bun run shapes.ts

# the guard before and after the deletion (arg = the revision after)
bun run guard.ts spike-040/fix

# the install total and the per-file table, gzip -9 -n
bun run install-gzip9.ts origin/main
bun run dead-cost.ts
```

`guard.ts` and `install.ts` also run against a build directory (`bun run install.ts /path/to/checkout`).

## Method notes, including one trap

- **`gzip` writes the file name and mtime into its own header.** The same bytes compress to a
  different size depending on the temp path they were written to — measured: `assets/audio/star.ogg`
  is 13,123 bytes as `star.ogg -n` and 13,138 as a copy named `other-name.ogg`. Every figure above is
  `gzip -9 -n`, content only. 038's `install.ts` piped temp files without `-n`, which is why this
  harness's total (1,770,198) differs from that entry's (1,772,254) on the same tree; neither number is
  wrong, they measure the install with the header in and out. This one is the number a server sends:
  it does not know the file name.
- Node's `zlib.gzipSync` and GNU `gzip -9` disagree per file: `assets/map/world.jpg` is 1,097,196
  under GNU and 1,098,074 under zlib, 878 bytes apart. Totals are not comparable across the two.
- The `SHELL` list is parsed from `sw.js` by regex over `const SHELL = [...]` and split into 21 paths,
  one of which is `./` and is dropped. That is the same parse 038 used, so the two entries count the
  same files.

Measured at `aivara-se/learn-chess` `origin/main` `b52d418`, 2026-12-08.
