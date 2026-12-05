/**
 * Per-file diagnostics for the narrow shapes, so an aggregate that hides one
 * bad clip cannot be published. Prints every clip's SNR at 16000 pcm16 and at
 * 22050 pcm8, sorted worst first.
 *
 * Each file is decoded by the width its own header declares, which is the bug
 * the first pass had: it read the 8-bit file as 16-bit and every row was
 * garbage.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const out = "/tmp/clips-narrow";
const src = "/root/github/aivara-se/keysmash/static/clips";
const files = readdirSync(src)
  .filter((name) => name.endsWith(".wav"))
  .sort();

/** Reads a mono wav, decoding by the bit depth in its header. */
function readWav(path: string) {
  const buffer = readFileSync(path);
  const rate = buffer.readUInt32LE(24);
  const bits = buffer.readUInt16LE(34);
  const data = buffer.subarray(44);
  const count = bits === 16 ? data.byteLength / 2 : data.byteLength;
  const samples = new Float64Array(count);
  for (let i = 0; i < count; i++)
    samples[i] =
      bits === 16
        ? data.readInt16LE(i * 2) / 32768
        : (data.readUInt8(i) - 128) / 127;
  return { rate, bits, samples };
}

/** Linear interpolation to `to`, used only to line two signals up. */
function stretch(samples: Float64Array, from: number, to: number) {
  const length = Math.round((samples.length * to) / from);
  const result = new Float64Array(length);
  for (let n = 0; n < length; n++) {
    const position = (n * from) / to;
    const i = Math.floor(position);
    const f = position - i;
    result[n] =
      (samples[i] ?? 0) * (1 - f) + (samples[i + 1] ?? samples[i] ?? 0) * f;
  }
  return result;
}

/** Signal-to-noise ratio in dB. */
function snr(a: Float64Array, b: Float64Array) {
  const length = Math.min(a.length, b.length);
  let signal = 0;
  let noise = 0;
  for (let i = 0; i < length; i++) {
    signal += a[i] ** 2;
    noise += (a[i] - b[i]) ** 2;
  }
  return noise === 0 ? Infinity : 10 * Math.log10(signal / noise);
}

const rows = files.map((name) => {
  const original = readWav(join(src, name));
  const wide = readWav(join(out, `16000-pcm16-${name}`));
  const narrow = readWav(join(out, `22050-pcm8-${name}`));
  let peak = 0;
  for (const value of original.samples) peak = Math.max(peak, Math.abs(value));
  return {
    name: name.replace(".wav", ""),
    duration: original.samples.length / original.rate,
    peak,
    wide: snr(
      original.samples,
      stretch(wide.samples, wide.rate, original.rate),
    ),
    narrow: snr(
      original.samples,
      stretch(narrow.samples, narrow.rate, original.rate),
    ),
  };
});
rows.sort((x, y) => x.wide - y.wide);
console.log("clip  seconds  peak   16k pcm16 dB   22.05k pcm8 dB");
for (const row of rows)
  console.log(
    `${row.name.padEnd(5)} ${row.duration.toFixed(3)}  ${row.peak.toFixed(3)} ${row.wide.toFixed(1).padStart(8)} ${row.narrow.toFixed(1).padStart(10)}`,
  );
