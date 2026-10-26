# Local web server for the game that always serves fresh files (no browser caching).
import http.server, socketserver, sys

class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

port = int(sys.argv[1]) if len(sys.argv) > 1 else 8123
socketserver.TCPServer.allow_reuse_address = True
with socketserver.TCPServer(('', port), NoCache) as httpd:
    print(f'Torfæra Iceland: http://localhost:{port}')
    httpd.serve_forever()
