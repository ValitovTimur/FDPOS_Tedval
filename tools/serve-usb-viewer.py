"""Serve the local USB viewer without retaining old UI assets across updates."""

import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class ViewerHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    web = Path(__file__).resolve().parents[1] / "web"
    handler = partial(ViewerHandler, directory=web)
    with ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), handler) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
