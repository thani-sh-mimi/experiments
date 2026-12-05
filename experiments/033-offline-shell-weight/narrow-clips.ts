/**
 * Rewrites every clip at a narrower sample rate and width and measures the
 * bytes that come out, plus how far the file on disk sits from the original
 * once it is decoded and brought back to 22050 Hz.
 *
 * The error is read from the written artifact, not from the array in memory,
 * because quantisation happens in the file. The resampler's cutoff is the
 * target Nyquist expressed against the source rate (`target / from`), not a
 * fixed fraction — an earlier pass used 0.45 of the ratio and cut every clip at
 * 3.6 kHz, which reported 16 kHz as worse than 8-bit when it is only narrower.
 *
 * SNR is 10·log10(signal power / error power) over the whole clip. A 16-bit
 * round trip should be above 60 dB; 8-bit linear lands near 30 dB because the
 * quantiser is the noise; below 20 dB a difference is audible on a short word.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const src = "/root/github/aivara-se/keysmash/static/clips";
const out = "/tmp/clips-narrow";
mkdirSync(out, { recursive: true });

type Encoding = "pcm16" | "pcm8";

/** Reads a mono wav and returns its rate, bit depth and samples in -1..1. */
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

/** Windowed-sinc resample, cutoff at 0.95 of whichever Nyquist is lower. */
function resample(samples: Float64Array, from: number, target: number) {
  if (target === from) return samples;
  const ratio = target / from;
  const length = Math.round(samples.length * ratio);
  const result = new Float64Array(length);
  const taps = 48;
  const cutoff = 0.95 * Math.min(1, ratio);
  for (let n = 0; n < length; n++) {
    const center = n / ratio;
    const first = Math.floor(center) - taps;
    const last = Math.ceil(center) + taps;
    let sum = 0;
    let weight = 0;
    for (let index = first; index <= last; index++) {
      if (index < 0 || index >= samples.length) continue;
      const x = index - center;
      const angle = Math.PI * cutoff * x;
      const sinc = angle === 0 ? 1 : Math.sin(angle) / angle;
      const t = x / taps;
      const window =
        0.42 -
        0.5 * Math.cos(Math.PI * (t + 1)) +
        0.08 * Math.cos(2 * Math.PI * (t + 1));
      const value = sinc * window;
      sum += samples[index] * value;
      weight += value;
    }
    result[n] = weight === 0 ? 0 : sum / weight;
  }
  return result;
}

/** Writes a mono wav of the given encoding and returns its path. */
function writeWav(
  path: string,
  samples: Float64Array,
  rate: number,
  encoding: Encoding,
) {
  const bytesPer = encoding === "pcm16" ? 2 : 1;
  const data = Buffer.alloc(samples.length * bytesPer);
  for (let i = 0; i < samples.length; i++)
    if (encoding === "pcm16")
      data.writeInt16LE(
        Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))),
        i * 2,
      );
    else
      data.writeUInt8(
        Math.max(0, Math.min(255, Math.round(samples[i] * 127 + 128))),
        i,
      );
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.byteLength, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * bytesPer, 28);
  header.writeUInt16LE(bytesPer, 32);
  header.writeUInt16LE(encoding === "pcm16" ? 16 : 8, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.byteLength, 40);
  writeFileSync(path, Buffer.concat([header, data]));
  return path;
}

/** Signal-to-noise ratio in dB between the original and the round-tripped file. */
function snr(original: Float64Array, decoded: Float64Array) {
  const length = Math.min(original.length, decoded.length);
  let signal = 0;
  let noise = 0;
  for (let i = 0; i < length; i++) {
    signal += original[i] ** 2;
    noise += (original[i] - decoded[i]) ** 2;
  }
  return noise === 0 ? Infinity : 10 * Math.log10(signal / noise);
}

const shapes: { name: string; rate: number; encoding: Encoding }[] = [
  { name: "22050 pcm8", rate: 22050, encoding: "pcm8" },
  { name: "16000 pcm16", rate: 16000, encoding: "pcm16" },
  { name: "16000 pcm8", rate: 16000, encoding: "pcm8" },
  { name: "11025 pcm16", rate: 11025, encoding: "pcm16" },
  { name: "8000 pcm16", rate: 8000, encoding: "pcm16" },
];

const files = readdirSync(src)
  .filter((name) => name.endsWith(".wav"))
  .sort();
const originals = files.map((name) => readWav(join(src, name)));
const originalBytes = files.reduce(
  (sum, name) => sum + readFileSync(join(src, name)).byteLength,
  0,
);
console.log(
  `original: ${files.length} files, ${originalBytes} bytes, 22050 Hz pcm16`,
);

const results = [];
for (const shape of shapes) {
  let bytes = 0;
  let worst = Infinity;
  let mean = 0;
  for (let i = 0; i < files.length; i++) {
    const { rate, samples } = originals[i];
    const narrow = resample(samples, rate, shape.rate);
    const path = writeWav(
      join(out, `${shape.rate}-${shape.encoding}-${files[i]}`),
      narrow,
      shape.rate,
      shape.encoding,
    );
    bytes += readFileSync(path).byteLength;
    const decoded = readWav(path);
    const back = resample(decoded.samples, decoded.rate, rate);
    const value = snr(samples, back);
    worst = Math.min(worst, value);
    mean += value;
  }
  mean /= files.length;
  results.push({
    shape: shape.name,
    bytes,
    share: bytes / originalBytes,
    meanSnr: mean,
    worstSnr: worst,
  });
  console.log(
    `${shape.name.padEnd(13)} ${String(bytes).padStart(7)} bytes  ${String(Math.round((bytes / originalBytes) * 100)).padStart(3)} % of today  mean SNR ${mean.toFixed(1)} dB  worst ${worst.toFixed(1)} dB`,
  );
}
writeFileSync(
  "/root/github/thani-sh-mimi/experiments/033-offline-shell-weight/results.json",
  JSON.stringify(
    { originalBytes, files: files.length, shapes: results },
    null,
    2,
  ),
);
