# Serves the game on localhost for working on it: caching off, so an edited module is what the browser loads,
# and the level editor may write a campaign level back to its file in levels/ (PUT /levels/<id>.json).
# Usage: python dev/serve.py [port]   (default 8137), then open http://localhost:<port>/
import functools
import http.server
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LEVELS = os.path.join(ROOT, 'levels')
LEVEL_PATH = re.compile(r'^/levels/([a-z0-9][a-z0-9-]{0,63})\.json$')
MAX_BYTES = 8 * 1024 * 1024
port = int(sys.argv[1]) if len(sys.argv) > 1 else 8137


class DevHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def do_PUT(self):
        # Only this machine's own pages: a page elsewhere can't name this server as its host
        host = (self.headers.get('Host') or '').rsplit(':', 1)[0]
        if host not in ('localhost', '127.0.0.1', '[::1]'):
            return self.send_error(403, 'Only from localhost')
        match = LEVEL_PATH.match(self.path)
        if not match:
            return self.send_error(403, 'Only levels/<id>.json can be written')
        length = int(self.headers.get('Content-Length') or 0)
        if length <= 0 or length > MAX_BYTES:
            return self.send_error(413, 'Empty or too big')
        body = self.rfile.read(length)
        try:
            level = json.loads(body)
        except ValueError:
            return self.send_error(400, 'Not JSON')
        if not isinstance(level, dict) or not isinstance(level.get('bodies'), list) or not isinstance(level.get('level'), dict):
            return self.send_error(400, 'Not a level')
        if level['level'].get('id') != match.group(1):
            return self.send_error(400, "The level's id doesn't match the file name")
        os.makedirs(LEVELS, exist_ok=True)
        target = os.path.join(LEVELS, match.group(1) + '.json')
        temp = target + '.tmp'
        with open(temp, 'wb') as f:
            f.write(body)
        os.replace(temp, target)
        self.send_response(204)
        self.end_headers()


handler = functools.partial(DevHandler, directory=ROOT)
print(f'Gravity Sketch on http://localhost:{port}/ (level files are writable)')
http.server.ThreadingHTTPServer(('127.0.0.1', port), handler).serve_forever()
