/**
 * Applies the narrow clips to a copy of the built site and re-measures the
 * install through the same harness, so the saving in the write-up is read off a
 * real build rather than subtracted on paper.
 *
 * The copy is of `build/`, not of the source tree: no bundler runs, no file is
 * recompiled, and the only bytes that differ are the 26 clips. That is the
 * shape that would ship — `scripts/make-clips.ts` writes the narrower files and
 * the build copies them through untouched.
 */
import { cpSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const source = "/root/github/aivara-se/keysmash/build";
const target = "/tmp/build-narrow";
const narrow = "/tmp/clips-narrow";

cpSync(source, target, { recursive: true });
for (const name of readdirSync(narrow).filter((file) => file.endsWith(".wav")))
  if (name.startsWith("22050-pcm8-"))
    cpSync(
      join(narrow, name),
      join(target, "clips", name.replace("22050-pcm8-", "")),
    );

/** Reads the precache arrays out of the copied worker. */
const sw = readFileSync(join(target, "service-worker.js"), "utf8");
const paths = [...sw.matchAll(/path:`([^`]*)`/g)].map((m) => m[1]);
let total = 0;
let clips = 0;
let clipCount = 0;
for (const path of paths) {
  const file = join(target, path === "" ? "index.html" : path);
  const bytes = readFileSync(file).byteLength;
  total += bytes;
  if (path.startsWith("clips/")) {
    clips += bytes;
    clipCount++;
  }
}
console.log(`narrow install: ${paths.length} files, ${total} bytes`);
console.log(
  `  clips ${clipCount} files ${clips} bytes (${Math.round((clips / total) * 100)} %)`,
);
console.log(`  shell without clips ${total - clips} bytes`);
writeFileSync(
  new URL("narrow-install.json", import.meta.url),
  JSON.stringify({ files: paths.length, total, clips, clipCount }, null, 2),
);
