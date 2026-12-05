/**
 * G.711 µ-law at 22050 Hz against linear 8-bit at the same rate: same bytes,
 * and the question is which keeps more of the word. Both write real files, both
 * are decoded by the same reader, and the SNR is read off the round trip.
 *
 * The codec is the one `mulaw-check.ts` verified on a ramp (38.4 dB, 12 LSB
 * error at mid-scale) rather than a second implementation that might disagree
 * with it.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const src = "/root/github/aivara-se/keysmash/static/clips";
const out = "/tmp/clips-narrow";
const BIAS = 0x84;
const CLIP = 32635;

/** Encodes one 16-bit sample to a µ-law byte. */
function encode(sample: number) {
  const sign = sample < 0 ? 0x80 : 0;
  const magnitude = Math.min(Math.abs(sample), CLIP) + BIAS;
  let exponent = 7;
  for (let mask = 0x4000; exponent > 0 && (magnitude & mask) === 0; mask >>= 1)
    exponent--;
  const mantissa = (magnitude >> (exponent + 3)) & 0x0f;
  return ~(sign | (exponent << 4) | mantissa) & 0xff;
}

/** Decodes one µ-law byte back to a 16-bit sample. */
function decode(byte: number) {
  const value = ~byte & 0xff;
  let magnitude = ((value & 0x0f) << 3) + BIAS;
  magnitude <<= (value & 0x70) >> 4;
  return value & 0x80 ? BIAS - magnitude : magnitude - BIAS;
}

/** Reads a mono wav of 16-bit or 8-bit PCM into samples in -1..1. */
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
  return { rate, samples };
}

/** Writes a mono wav at 8-bit, ether linear PCM or µ-law. */
function write8(
  path: string,
  samples: Float64Array,
  rate: number,
  codec: "linear" | "mulaw",
) {
  const data = Buffer.alloc(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const value = Math.max(-1, Math.min(1, samples[i]));
    if (codec === "linear")
      data.writeUInt8(
        Math.max(0, Math.min(255, Math.round(value * 127 + 128))),
        i,
      );
    else data.writeUInt8(encode(Math.round(value * 32767)), i);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.byteLength, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(codec === "mulaw" ? 7 : 1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate, 28);
  header.writeUInt16LE(1, 32);
  header.writeUInt16LE(8, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.byteLength, 40);
  writeFileSync(path, Buffer.concat([header, data]));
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

const files = readdirSync(src)
  .filter((name) => name.endsWith(".wav"))
  .sort();
const rows: { codec: string; mean: number; worst: number; bytes: number }[] =
  [];
for (const codec of ["linear", "mulaw"] as const) {
  let mean = 0;
  let worst = Infinity;
  let bytes = 0;
  for (const name of files) {
    const original = readWav(join(src, name));
    const path = join(out, `22050-${codec}-${name}`);
    write8(path, original.samples, original.rate, codec);
    const fileBytes = readFileSync(path).byteLength;
    bytes += fileBytes;
    const decoded = new Float64Array(fileBytes - 44);
    const data = readFileSync(path).subarray(44);
    for (let i = 0; i < decoded.length; i++)
      decoded[i] =
        codec === "linear"
          ? (data.readUInt8(i) - 128) / 127
          : decode(data.readUInt8(i)) / 32768;
    const value = snr(original.samples, decoded);
    worst = Math.min(worst, value);
    mean += value;
  }
  mean /= files.length;
  rows.push({ codec, mean, worst, bytes });
  console.log(
    `${codec.padEnd(7)} ${String(bytes).padStart(7)} bytes  mean SNR ${mean.toFixed(1)} dB  worst ${worst.toFixed(1)} dB`,
  );
}
writeFileSync(
  join(out, "codec-results.json"),
  JSON.stringify({ files: files.length, rows }, null, 2),
);
