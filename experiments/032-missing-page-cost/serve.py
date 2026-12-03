"""A static host that answers an unknown path the way GitHub Pages does.

Every path the build did not write gets `build/404.html` with status 404, which
is what GitHub Pages does for a site that carries one. The harness asks this
server whether each shape's asset URLs resolve at a given depth.

Run: SITE_ROOT=<checkout>/build python3 serve.py [port]
"""

import http.server
import io
import os
import socketserver
import sys

ROOT = os.environ.get("SITE_ROOT", "/root/tmp/wt-032/build")
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8099


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def send_head(self):
        path = self.translate_path(self.path)
        written = os.path.exists(path)
        if os.path.isdir(path):
            written = os.path.exists(os.path.join(path, "index.html"))
        if not written:
            page = os.path.join(ROOT, "404.html")
            body = b"no 404.html in this build"
            if os.path.exists(page):
                with open(page, "rb") as handle:
                    body = handle.read()
            self.send_response(404)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            return io.BytesIO(body)
        return super().send_head()

    def log_message(self, *args):
        pass


socketserver.TCPServer.allow_reuse_address = True
with socketserver.TCPServer(("127.0.0.1", PORT), Handler) as server:
    server.serve_forever()
