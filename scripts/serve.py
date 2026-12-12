# Serves the game folder on localhost with caching off, so a fresh pull is what the browser loads.
# Usage: pythonw serve.py <folder> <port>
import functools
import http.server
import sys

folder = sys.argv[1]
port = int(sys.argv[2])


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    # Windows can map these wrongly (.mjs as text/plain), and a browser won't run a module sent as text: the Box2D
    # engine (vendor/box2d3-wasm) is a .mjs module with a .wasm beside it
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.js': 'text/javascript',
        '.mjs': 'text/javascript',
        '.wasm': 'application/wasm',
    }

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_message(self, *args):
        pass  # runs without a console: nothing to log to


handler = functools.partial(NoCacheHandler, directory=folder)
http.server.ThreadingHTTPServer(('127.0.0.1', port), handler).serve_forever()
