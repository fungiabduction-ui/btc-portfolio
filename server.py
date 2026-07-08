import http.server
import json
import os
import sys
from datetime import datetime
from pathlib import Path

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8888
BASE = Path(__file__).parent
BACKUP_DIR = BASE / 'btcportfolio_backup'


class Handler(http.server.SimpleHTTPRequestHandler):

    def do_OPTIONS(self):
        self._cors()
        self.end_headers()

    def do_POST(self):
        if self.path == '/save-backup':
            length = int(self.headers.get('Content-Length', 0))
            body = self.rfile.read(length)
            BACKUP_DIR.mkdir(exist_ok=True)
            filename = 'btc-portfolio-' + datetime.now().strftime('%Y-%m-%d') + '.json'
            (BACKUP_DIR / filename).write_bytes(body)
            self._cors()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({'ok': True, 'file': filename}).encode())
        else:
            self.send_response(404)
            self.end_headers()

    def _cors(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')

    def log_message(self, fmt, *args):
        if self.path == '/save-backup':
            print(f'[backup] {args[0]}')


with http.server.HTTPServer(('', PORT), Handler) as httpd:
    print(f'BTC Portfolio en http://localhost:{PORT}')
    print(f'Backups en: {BACKUP_DIR}')
    httpd.serve_forever()
