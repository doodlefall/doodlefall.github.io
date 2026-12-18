# Serves the game on localhost for working on it: caching off, so an edited module is what the browser loads,
# and the level editor may write a campaign level back to its file in levels/ (PUT /levels/<id>.json), and the
# level AI a level's solution to levels/solutions/ (PUT /levels/solutions/<id>.json).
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
SOLUTION_PATH = re.compile(r'^/levels/solutions/([a-z0-9][a-z0-9-]{0,63})\.json$')
# js/dev/holelab.js keeps its fingerprint baseline and screenshots here: POST /__out/<name>, GET /__lab/<name>
LAB = os.path.join(ROOT, 'dev', 'lab')
LAB_PATH = re.compile(r'^/__(?:out|lab)/([A-Za-z0-9][A-Za-z0-9._-]{0,99})$')
MAX_BYTES = 8 * 1024 * 1024
port = int(sys.argv[1]) if len(sys.argv) > 1 else 8137


class DevHandler(http.server.SimpleHTTPRequestHandler):
    # Connections kept open (HTTP/1.1): the page asks for a few hundred modules at once, and a connection for each one
    # used up the browser's local ports, so some module requests failed (timed out, or address in use). Every reply
    # here gives its length or has no body; send_error closes its connection.
    protocol_version = 'HTTP/1.1'

    # Windows can map these wrongly (.mjs as text/plain), and a browser won't run a module sent as text
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.js': 'text/javascript',
        '.mjs': 'text/javascript',
        '.wasm': 'application/wasm',
        '.json': 'application/json',
    }

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        # The JS Self-Profiling API (new Profiler(...)): js/dev/firespeed.js samples where a step's time goes
        self.send_header('Document-Policy', 'js-profiling')
        super().end_headers()

    def log_message(self, format, *args):
        # Started without a console (pythonw, as scripts/play-dev.ps1 does) there is nowhere to log to: writing to
        # it would fail every request before its answer is sent
        if sys.stderr is not None:
            super().log_message(format, *args)

    def from_localhost(self):
        # Only this machine's own pages: a page elsewhere can't name this server as its host
        host = (self.headers.get('Host') or '').rsplit(':', 1)[0]
        return host in ('localhost', '127.0.0.1', '[::1]')

    def do_GET(self):
        match = LAB_PATH.match(self.path)
        if not match or not self.path.startswith('/__lab/'):
            return super().do_GET()
        target = os.path.join(LAB, match.group(1))
        if not os.path.isfile(target):
            return self.send_error(404, 'Not in dev/lab')
        with open(target, 'rb') as f:
            body = f.read()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json' if target.endswith('.json') else 'application/octet-stream')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        match = LAB_PATH.match(self.path)
        if not self.from_localhost():
            return self.send_error(403, 'Only from localhost')
        if not match or not self.path.startswith('/__out/'):
            return self.send_error(404, 'Only /__out/<name> takes posts')
        length = int(self.headers.get('Content-Length') or 0)
        if length <= 0 or length > MAX_BYTES * 4:
            return self.send_error(413, 'Empty or too big')
        body = self.rfile.read(length)
        os.makedirs(LAB, exist_ok=True)
        with open(os.path.join(LAB, match.group(1)), 'wb') as f:
            f.write(body)
        self.send_response(204)
        self.end_headers()

    def do_PUT(self):
        if not self.from_localhost():
            return self.send_error(403, 'Only from localhost')
        solution = SOLUTION_PATH.match(self.path)
        if solution:
            return self.put_solution(solution.group(1))
        match = LEVEL_PATH.match(self.path)
        if not match:
            return self.send_error(403, 'Only levels/<id>.json and levels/solutions/<id>.json can be written')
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

    # A solution the level AI found or recorded (js/dev/levelai/solution.js): { level: <id>, actions: [...] }
    def put_solution(self, level_id):
        length = int(self.headers.get('Content-Length') or 0)
        if length <= 0 or length > MAX_BYTES:
            return self.send_error(413, 'Empty or too big')
        body = self.rfile.read(length)
        try:
            solution = json.loads(body)
        except ValueError:
            return self.send_error(400, 'Not JSON')
        if not isinstance(solution, dict) or solution.get('level') != level_id or not isinstance(solution.get('actions'), list):
            return self.send_error(400, 'Not a solution for this level')
        folder = os.path.join(LEVELS, 'solutions')
        os.makedirs(folder, exist_ok=True)
        target = os.path.join(folder, level_id + '.json')
        temp = target + '.tmp'
        with open(temp, 'wb') as f:
            f.write(body)
        os.replace(temp, target)
        self.send_response(204)
        self.end_headers()


handler = functools.partial(DevHandler, directory=ROOT)
print(f'Gravity Sketch on http://localhost:{port}/ (level files are writable)')

http.server.ThreadingHTTPServer(('127.0.0.1', port), handler).serve_forever()
