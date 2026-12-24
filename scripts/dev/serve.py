"""Threaded no-cache static server for web/ (development only). usage: python3 scripts/dev/serve.py [port]"""
import sys, functools
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
class S(ThreadingHTTPServer):
    request_queue_size = 256; daemon_threads = True
class H(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
    def log_message(self, *a): pass
port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
print(f"http://localhost:{port}", flush=True)
S(("127.0.0.1", port), functools.partial(H, directory=str(Path(__file__).resolve().parents[2] / "web"))).serve_forever()
