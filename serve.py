"""Static server for Sandviz, like `python3 -m http.server`, but without caching.

Without `Cache-Control: no-store` the browser may keep in memory the JavaScript files of a previous
version and mix them with the new ones: the page then stays stuck on the start screen.
"""
import http.server
import socket
import sys


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript'}

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


class DualStack(http.server.ThreadingHTTPServer):
    # IPv6 and IPv4 together, like `python3 -m http.server` (localhost from Windows reaches WSL both ways)
    address_family = socket.AF_INET6

    def server_bind(self):
        try:
            self.socket.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 0)
        except OSError:
            pass
        super().server_bind()


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    try:
        server = DualStack(('::', port), Handler)
    except OSError:
        server = http.server.ThreadingHTTPServer(('0.0.0.0', port), Handler)
    with server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print('\nSandviz stopped.')


if __name__ == '__main__':
    main()
