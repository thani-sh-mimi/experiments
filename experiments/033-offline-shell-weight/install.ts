/**
 * Performs the install the service worker performs: read the precache array out
 * of the built worker, then fetch every path in it over HTTP and sum what came
 * back. Same fetches as `cache.addAll`, no cache layer, so the byte count is
 * what a device pulls before `skipWaiting()` resolves.
 */
import { readFileSync } from "node:fs";

const base = process.argv[2] ?? "http://127.0.0.1:4180";
const sw = readFileSync(
  "/root/github/aivara-se/keysmash/build/service-worker.js",
  "utf8",
);

/** Every `path:` literal in the built worker, in the order it precaches them. */
const paths = [...sw.matchAll(/path:`([^`]*)`/g)].map((m) => m[1]);

const rows: { path: string; bytes: number }[] = [];
const started = performance.now();
await Promise.all(
  paths.map(async (path) => {
    const response = await fetch(`${base}/${path}`);
    const body = await response.arrayBuffer();
    rows.push({ path, bytes: body.byteLength });
  }),
);
const elapsed = Math.round(performance.now() - started);
const total = rows.reduce((sum, row) => sum + row.bytes, 0);
const clips = rows.filter((row) => row.path.startsWith("clips/"));
const clipBytes = clips.reduce((sum, row) => sum + row.bytes, 0);
const missing = rows.filter((row) => row.bytes === 0);
console.log(`fetched ${rows.length} paths in ${elapsed} ms`);
console.log(`total ${total} bytes`);
console.log(
  `clips ${clips.length} files ${clipBytes} bytes (${Math.round((clipBytes / total) * 100)} %)`,
);
console.log(`zero-byte responses: ${missing.length}`);
console.log(
  `without clips: ${total - clipBytes} bytes, ${rows.length - clips.length} files`,
);
