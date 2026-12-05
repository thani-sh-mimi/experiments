/**
 * Serves a built site and appends one line per request, so what an install of
 * the offline shell actually downloads is read off the wire rather than
 * inferred from the precache array.
 */
import {
  appendFileSync,
  existsSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

const build = process.argv[2] ?? "/root/github/aivara-se/keysmash/build";
const port = Number(process.argv[3] ?? 4180);
const logPath = process.argv[4] ?? "/tmp/requests.jsonl";
writeFileSync(logPath, "");

const types: Record<string, string> = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".wav": "audio/wav",
  ".png": "image/png",
  ".html": "text/html",
};

Bun.serve({
  port,
  fetch(request) {
    const url = new URL(request.url);
    let path = decodeURIComponent(url.pathname).replace(/^\//, "");
    if (path === "" || path.endsWith("/")) path += "index.html";
    const file = join(build, path);
    if (!existsSync(file)) return new Response("not found", { status: 404 });
    const body = readFileSync(file);
    const ext = path.slice(path.lastIndexOf("."));
    appendFileSync(logPath, `${url.pathname} ${body.byteLength}\n`);
    return new Response(body, {
      headers: {
        "content-type": types[ext] ?? "application/octet-stream",
        "service-worker-allowed": "/",
      },
    });
  },
});
console.log(`serving ${build} on ${port}, logging to ${logPath}`);
