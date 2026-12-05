/**
 * Reads the wav header of every clip so the bytes can be attributed to a rate
 * and a width rather than guessed. Prints the sample rate, channels, bit depth,
 * duration and bytes per second, then what the same 26 clips would weigh at the
 * narrower settings a name of one letter does not need.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2] ?? "static/clips";
const files = readdirSync(dir)
  .filter((name) => name.endsWith(".wav"))
  .sort();
const rows = files.map((name) => {
  const buffer = readFileSync(join(dir, name));
  const rate = buffer.readUInt32LE(24);
  const channels = buffer.readUInt16LE(22);
  const bits = buffer.readUInt16LE(34);
  const bytesPerSecond = rate * channels * (bits / 8);
  const seconds = (statSync(join(dir, name)).size - 44) / bytesPerSecond;
  return { name, rate, channels, bits, bytesPerSecond, seconds };
});
const total = rows.reduce(
  (sum, row) => ({
    raw: sum.raw + (row.bytesPerSecond * row.seconds + 44),
    seconds: sum.seconds + row.seconds,
  }),
  { raw: 0, seconds: 0 },
);
const shape = new Set(
  rows.map((row) => `${row.rate} Hz, ${row.channels} ch, ${row.bits}-bit`),
);
console.log(`format: ${[...shape].join(" / ")}`);
console.log(`files: ${rows.length}`);
console.log(
  `total: ${Math.round(total.raw)} bytes for ${total.seconds.toFixed(2)} s of audio`,
);
console.log(
  `per clip: mean ${(total.seconds / rows.length).toFixed(3)} s, ${Math.round(total.raw / rows.length)} bytes`,
);
for (const [rate, bits] of [
  [16000, 16],
  [16000, 8],
  [8000, 16],
  [8000, 8],
] as const) {
  const bytes = total.seconds * rate * 1 * (bits / 8) + 44 * rows.length;
  console.log(
    `  mono ${rate} Hz ${bits}-bit: ${Math.round(bytes)} bytes (${Math.round((bytes / total.raw) * 100)} % of today)`,
  );
}
