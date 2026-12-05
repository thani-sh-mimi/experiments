/**
 * What a returning device pays at each deploy. The worker names its cache after
 * `Date.now()` from `vite.config.ts:21`, so a new build is a new cache, and the
 * install handler fetches every precached request with `cache: "reload"`
 * (`src/service-worker/index.ts:29`), which bypasses the HTTP cache by design.
 *
 * Each row serves its own tree: today's `build/`, and the copy under
 * `/tmp/build-narrow` that `narrow-install.ts` made. One row built from a second
 * checkout would report assets the other row's build never wrote.
 *
 * The link is one serialised queue at a fixed byte rate, shared by all the
 * requests in the install. A token bucket was tried first and was wrong: 50
 * concurrent requests each drew from it in the same tick, so 1,056,389 bytes
 * crossed a 750 kb/s link in 491 ms. A queue cannot be overdrawn — the whole
 * install takes total bytes over the link rate, which is what a phone actually
 * gets however many requests it opens.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Every `path:` literal a built worker precaches. */
function pathsOf(build: string) {
  const sw = readFileSync(join(build, "service-worker.js"), "utf8");
  return [...sw.matchAll(/path:`([^`]*)`/g)].map((m) => m[1]);
}

/** Serves one file at a time at `bytesPerSecond`, queueing the rest. */
function serve(build: string, bytesPerSecond: number) {
  let tail: Promise<void> = Promise.resolve();
  let queued = 0;
  return Bun.serve({
    port: 0,
    fetch(request) {
      const path = decodeURIComponent(new URL(request.url).pathname).replace(
        /^\//,
        "",
      );
      const file = join(build, path === "" ? "index.html" : path);
      if (!existsSync(file)) return new Response("missing", { status: 404 });
      const body = readFileSync(file);
      queued++;
      const turn = tail.then(async () => {
        await Bun.sleep((body.byteLength / bytesPerSecond) * 1000);
      });
      tail = turn;
      return turn.then(
        () =>
          new Response(body, {
            headers: { "content-length": String(body.byteLength) },
          }),
      );
    },
  });
}

const rows = [
  { name: "today, 22.05k/16", build: "/root/github/aivara-se/keysmash/build" },
  { name: "narrow, 22.05k/8", build: "/tmp/build-narrow" },
];
const links = [
  { name: "3G 750 kb/s", bps: 93_750 },
  { name: "4G 4 Mb/s", bps: 500_000 },
];

const out: string[] = [];
for (const link of links)
  for (const row of rows) {
    const paths = pathsOf(row.build);
    const runs: number[] = [];
    let bytes = 0;
    for (let run = 0; run < 3; run++) {
      const server = serve(row.build, link.bps);
      const base = `http://127.0.0.1:${server.port}`;
      const started = performance.now();
      bytes = 0;
      await Promise.all(
        paths.map(async (path) => {
          const response = await fetch(`${base}/${path}`);
          bytes += (await response.arrayBuffer()).byteLength;
        }),
      );
      runs.push(performance.now() - started);
      server.stop(true);
    }
    runs.sort((a, b) => a - b);
    const median = runs[Math.floor(runs.length / 2)];
    out.push(
      `${link.name.padEnd(13)} ${row.name.padEnd(20)} ${String(bytes).padStart(8)} bytes  median ${String(Math.round(median)).padStart(5)} ms  expected ${Math.round((bytes / link.bps) * 1000)} ms  (${runs.map((r) => Math.round(r)).join(", ")})`,
    );
  }
for (const line of out) console.log(line);
