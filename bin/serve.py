"""Serve the built site locally.

Python's http.server takes MIME types from the Windows registry, which can map .mjs to text/plain.
Browsers refuse to run a module script with that type, and the page stays empty, so set the types here.
"""

import argparse
import functools
import http.server
import mimetypes
from pathlib import Path


parser = argparse.ArgumentParser(description="Serve the built songbook")
parser.add_argument("--port", default=8000, type=int, help="Port to serve on")
parser.add_argument("--directory", default=Path(__file__).resolve().parent.parent / "dist", type=Path, help="Directory to serve")


def main(args):
    mimetypes.add_type("text/javascript", ".js")
    mimetypes.add_type("text/javascript", ".mjs")
    mimetypes.add_type("application/manifest+json", ".webmanifest")
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(args.directory))
    with http.server.ThreadingHTTPServer(("", args.port), handler) as server:
        print(f"Serving {args.directory} at http://localhost:{args.port} ...")
        server.serve_forever()


if __name__ == "__main__":
    main(parser.parse_args())
