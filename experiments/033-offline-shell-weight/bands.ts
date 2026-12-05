/**
 * How much of each clip's energy sits above the band an 8 kHz or 16 kHz
 * resample would keep. A name of one letter is a vowel and a consonant; the
 * high band decides whether the narrower sample rate loses anything a child
 * could hear.
 *
 * A plain DFT over 1024-sample frames with a Hann window, summed by band. This
 * is a measurement of the files on disk, not of what a listener hears.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2] ?? "static/clips";
const files = readdirSync(dir)
  .filter((name) => name.endsWith(".wav"))
  .sort();

/** The samples of a mono 16-bit PCM wav, past its 44-byte header. */
function samplesOf(buffer: Buffer): Int16Array {
  const frames = (buffer.byteLength - 44) / 2;
  const out = new Int16Array(frames);
  for (let i = 0; i < frames; i++) out[i] = buffer.readInt16LE(44 + i * 2);
  return out;
}

const FRAME = 1024;
const bandShare: Record<string, number[]> = {
  "0-4k": [],
  "4-8k": [],
  "8k+": [],
};
for (const name of files) {
  const buffer = readFileSync(join(dir, name));
  const rate = buffer.readUInt32LE(24);
  const samples = samplesOf(buffer);
  const totals = { "0-4k": 0, "4-8k": 0, "8k+": 0 };
  for (let start = 0; start + FRAME <= samples.length; start += FRAME) {
    let all = 0;
    for (let k = 1; k < FRAME / 2; k++) {
      const hz = (k * rate) / FRAME;
      let re = 0;
      let im = 0;
      for (let n = 0; n < FRAME; n++) {
        const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / (FRAME - 1));
        const value = samples[start + n] * window;
        re += value * Math.cos((2 * Math.PI * k * n) / FRAME);
        im -= value * Math.sin((2 * Math.PI * k * n) / FRAME);
      }
      const power = re * re + im * im;
      all += power;
      if (hz < 4000) totals["0-4k"] += power;
      else if (hz < 8000) totals["4-8k"] += power;
      else totals["8k+"] += power;
    }
    if (all === 0) continue;
  }
  const sum = totals["0-4k"] + totals["4-8k"] + totals["8k+"];
  for (const band of Object.keys(totals))
    bandShare[band].push(
      sum === 0 ? 0 : totals[band as keyof typeof totals] / sum,
    );
}

const mean = (values: number[]) =>
  values.reduce((a, b) => a + b, 0) / Math.max(values.length, 1);
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};
console.log(`files: ${files.length}, ${FRAME}-sample frames, Hann window, DFT`);
for (const [band, shares] of Object.entries(bandShare))
  console.log(
    `  ${band.padEnd(5)} mean ${(mean(shares) * 100).toFixed(2)} %  median ${(median(shares) * 100).toFixed(2)} %  max ${(Math.max(...shares) * 100).toFixed(2)} %`,
  );
const above8k = bandShare["8k+"].concat(bandShare["4-8k"]);
console.log(
  `  above 4 kHz, all clips: max ${(Math.max(...above8k) * 100).toFixed(2)} %`,
);
