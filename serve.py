"""Server statico per Sandviz, come `python3 -m http.server`, ma senza cache.

Senza `Cache-Control: no-store` il browser può tenere in memoria i file JavaScript di una versione
precedente e mescolarli con quelli nuovi: la pagina allora resta ferma alla schermata iniziale.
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
    # IPv6 e IPv4 insieme, come `python3 -m http.server` (localhost da Windows arriva in WSL in tutti e due i modi)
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
            print('\nSandviz fermato.')


if __name__ == '__main__':
    main()
