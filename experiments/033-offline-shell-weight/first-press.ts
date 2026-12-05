/**
 * Time from the first letter press to the clip being playable, at the two
 * encodings the narrow pass measured: today's 22050 Hz 16-bit clip and the
 * 22050 Hz 8-bit rewrite. One request per press, served at the named rate on
 * one connection — what the single `new Audio()` fetch gets. Nine runs per
 * link per encoding, reported as a median.
 */
import { readFileSync } from "node:fs";

const build = "/root/github/aivara-se/keysmash/build";
const narrow = "/tmp/clips-narrow";
const clips = ["w.wav", "q.wav", "a.wav"];

function serve(rateBitsPerSecond: number, bytes: (name: string) => Buffer) {
  return Bun.serve({
    port: 0,
    async fetch(request) {
      const name = new URL(request.url).pathname.replace(/^\/clips\//, "");
      const body = bytes(name);
      await Bun.sleep(((body.byteLength * 8) / rateBitsPerSecond) * 1000);
      return new Response(body, {
        headers: { "content-length": String(body.byteLength) },
      });
    },
  });
}

const links = [
  { name: "3G 750 kb/s", bps: 750_000 },
  { name: "4G 4 Mb/s", bps: 4_000_000 },
];
const shapes = [
  {
    name: "22050 pcm16",
    bytes: (name: string) => readFileSync(`${build}/clips/${name}`),
  },
  {
    name: "22050 pcm8",
    bytes: (name: string) => readFileSync(`${narrow}/22050-pcm8-${name}`),
  },
];
for (const link of links)
  for (const shape of shapes) {
    const times: number[] = [];
    let size = 0;
    for (const name of clips)
      for (let run = 0; run < 3; run++) {
        const server = serve(link.bps, shape.bytes);
        const started = performance.now();
        const response = await fetch(
          `http://127.0.0.1:${server.port}/clips/${name}`,
        );
        const body = await response.arrayBuffer();
        times.push(performance.now() - started);
        size = body.byteLength;
        server.stop(true);
      }
    times.sort((a, b) => a - b);
    const median = times[Math.floor(times.length / 2)];
    console.log(
      `${link.name.padEnd(13)} ${shape.name.padEnd(13)} ${String(size).padStart(6)} bytes  median ${String(Math.round(median)).padStart(4)} ms  range ${Math.round(times[0])}–${Math.round(times[times.length - 1])}`,
    );
  }
