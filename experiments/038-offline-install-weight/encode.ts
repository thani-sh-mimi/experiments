// What a re-encode of the one painting saves, and what it costs in pixels.
//
// The painting is drawn ABOVE its own pixels: coverFit() in src/map/terrain.js is
// max(window/1584, window/672) and src/main.js caps the renderer at DPR 2, so at the
// window shapes tests/map.test.ts names it lands at 0.90x to 1.51x of source pixels.
// A candidate is therefore judged twice: against the shipped file decoded (the bytes
// an encoder is asked to keep) and at the draw size (what a screen shows, because
// magnification magnifies the artifacts with it).
//
// PSNR and SSIM are computed from raw RGB, not from `magick compare`: that returned
// SSIM 0.75 for a self-compare, so its numbers are not usable here.
//
// Measured against aivara-se/learn-chess at origin/main b52d418, 2026-12-08.
// Needs ImageMagick built with the webp delegate; this sandbox has no AVIF encoder.
// Raw frames are written one at a time and removed straight after they are read,
// because /tmp here is a 512 MB tmpfs and one 2200x966 RGB frame is 6 MB.
import { $ } from "bun";

const REPO = process.env.CHESS_REPO ?? "/root/github/aivara-se/learn-chess";
const REV = process.env.CHESS_REV ?? "origin/main";
const W = 1584;
const H = 672;
const WORK = process.env.SPIKE038_WORK ?? "/root/tmp/spike038";
await $`mkdir -p ${WORK}`.quiet();

const jpg = await $`git -C ${REPO} show ${REV}:assets/map/world.jpg`.quiet();
await Bun.write(`${WORK}/world.jpg`, jpg.stdout);
const SHIPPED_BYTES = jpg.stdout.byteLength;

const gz = async (path) => Number((await $`sh -c ${`gzip -9 -c ${path} | wc -c`}`.quiet().text()).trim());

// One frame in, one metric out; the frame file is gone before the next one exists.
async function frame(file, width, height, fn) {
  const raw = `${WORK}/frame.rgb`;
  await $`sh -c ${`magick ${file} -filter Lanczos -resize ${width}x${height}! -colorspace sRGB -alpha off rgb:${raw}`}`.quiet();
  const px = new Uint8Array(await Bun.file(raw).arrayBuffer());
  const out = fn(px);
  await $`rm -f ${raw}`.quiet();
  return out;
}

function psnr(a, b) {
  let se = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    se += d * d;
  }
  const mse = se / a.length;
  return mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse);
}

function ssim(a, b, w, h) {
  const C1 = (0.01 * 255) ** 2;
  const C2 = (0.03 * 255) ** 2;
  const win = 8;
  let sum = 0;
  let count = 0;
  for (let y = 0; y + win <= h; y += win) {
    for (let x = 0; x + win <= w; x += win) {
      for (let c = 0; c < 3; c++) {
        const n = win * win;
        let ma = 0;
        let mb = 0;
        for (let dy = 0; dy < win; dy++)
          for (let dx = 0; dx < win; dx++) {
            const i = ((y + dy) * w + (x + dx)) * 3 + c;
            ma += a[i];
            mb += b[i];
          }
        ma /= n;
        mb /= n;
        let va = 0;
        let vb = 0;
        let cov = 0;
        for (let dy = 0; dy < win; dy++)
          for (let dx = 0; dx < win; dx++) {
            const i = ((y + dy) * w + (x + dx)) * 3 + c;
            const da = a[i] - ma;
            const db = b[i] - mb;
            va += da * da;
            vb += db * db;
            cov += da * db;
          }
        va /= n - 1;
        vb /= n - 1;
        cov /= n - 1;
        sum += ((2 * ma * mb + C1) * (2 * cov + C2)) / ((ma * ma + mb * mb + C1) * (va + vb + C2));
        count++;
      }
    }
  }
  return sum / count;
}

// The worst 32x32 block, which is where a smooth gradient bands: the mean can be
// fine while one region steps visibly.
function worstBlock(a, b, w, h) {
  const B = 32;
  let worst = Infinity;
  let at = [0, 0];
  let maxErr = 0;
  for (let by = 0; by + B <= h; by += B) {
    for (let bx = 0; bx + B <= w; bx += B) {
      let se = 0;
      let local = 0;
      for (let y = 0; y < B; y++)
        for (let x = 0; x < B; x++) {
          const i = ((by + y) * w + (bx + x)) * 3;
          for (let c = 0; c < 3; c++) {
            const d = a[i + c] - b[i + c];
            se += d * d;
            if (Math.abs(d) > local) local = Math.abs(d);
          }
        }
      const mse = se / (B * B * 3);
      const p = mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse);
      if (p < worst) {
        worst = p;
        at = [bx, by];
        maxErr = local;
      }
    }
  }
  return { psnr: worst, at, maxErr };
}

// The draw sizes the repository's own test names, times the DPR cap in src/main.js.
const WORLD = { width: 1584, height: 672 };
const SHAPES = [
  ["360x640", 360, 640],
  ["390x844", 390, 844],
  ["1280x800", 1280, 800],
];
const DPR = 2;
const sizes = SHAPES.map(([label, w, h]) => {
  const scale = Math.max(w / WORLD.width, h / WORLD.height);
  return { label, scale, res: DPR, width: Math.ceil(WORLD.width * scale), height: Math.ceil(WORLD.height * scale) };
});

const refAt = {};
for (const s of sizes) {
  refAt[s.label] = await frame(`${WORK}/world.jpg`, s.width, s.height, (px) => px);
}
// The source-size reference, separate from the drawn ones.
const refSource = await frame(`${WORK}/world.jpg`, W, H, (px) => px);

const shapes = [
  ...[80, 85, 90, 95].map((q) => ({ name: `webp q${q}`, ext: "webp", cmd: (o) => `magick ${WORK}/world.jpg -quality ${q} ${o}` })),
  ...[85, 90, 95].map((q) => ({ name: `jpeg 4:4:4 q${q}`, ext: "jpg", cmd: (o) => `magick ${WORK}/world.jpg -sampling-factor 1x1 -quality ${q} ${o}` })),
];

const rows = [];
for (const s of shapes) {
  const out = `${WORK}/${s.ext}-${s.name.replaceAll(" ", "")}.${s.ext}`;
  await $`sh -c ${s.cmd(out)}`.quiet();
  const bytes = (await Bun.file(out).arrayBuffer()).byteLength;
  const gzBytes = await gz(out);
  const source = await frame(out, W, H, (px) => ({
    psnr: psnr(refSource, px),
    ssim: ssim(refSource, px, W, H),
    worst: worstBlock(refSource, px, W, H),
  }));
  const drawn = {};
  for (const sz of sizes) {
    drawn[sz.label] = await frame(out, sz.width, sz.height, (px) => psnr(refAt[sz.label], px));
  }
  rows.push({ name: s.name, bytes, gzBytes, ...source, drawn });
}

await Bun.write(`${WORK}/results.json`, JSON.stringify({ shippedBytes: SHIPPED_BYTES, rows, sizes }, null, 2));

const fmt = (n) => (n === Infinity ? "inf" : n.toFixed(2));
console.log(`shipped: ${SHIPPED_BYTES.toLocaleString()} raw, ${(await gz(`${WORK}/world.jpg`)).toLocaleString()} gzip\n`);
console.log("shape              raw       gzip     vs raw   PSNR    SSIM    worst-32px  maxErr");
for (const r of rows) {
  const pct = ((1 - r.bytes / SHIPPED_BYTES) * 100).toFixed(1);
  console.log(
    `${r.name.padEnd(17)} ${String(r.bytes).padStart(8)} ${String(r.gzBytes).padStart(9)} ${String(pct).padStart(7)}% ${fmt(r.psnr).padStart(7)} ${r.ssim.toFixed(4)} ${fmt(r.worst.psnr).padStart(10)} ${String(r.worst.maxErr).padStart(7)}`,
  );
}
console.log("\ndrawn frame PSNR against the shipped file drawn the same way:");
console.log("shape        cover  px/src   webp q80   webp q85   webp q90   webp q95");
for (const sz of sizes) {
  const pick = (n) => rows.find((r) => r.name === n).drawn[sz.label];
  console.log(
    `${sz.label.padEnd(12)} ${sz.scale.toFixed(3)}  ${(sz.scale * sz.res).toFixed(2)}x    ${pick("webp q80").toFixed(2).padStart(8)}   ${pick("webp q85").toFixed(2).padStart(8)}   ${pick("webp q90").toFixed(2).padStart(8)}   ${pick("webp q95").toFixed(2)}`,
  );
}
