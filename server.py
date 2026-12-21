#!/usr/bin/env python3
"""
TitledTracker Local Server
Serves the dashboard app locally and automatically opens your web browser.
"""

import http.server
import socketserver
import webbrowser
import os
import sys

PORT = 3000
DIRECTORY = os.path.dirname(os.path.abspath(__file__))

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIRECTORY, **kwargs)

    def end_headers(self):
        # Enable CORS and caching headers for local development
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Cache-Control', 'no-cache, must-revalidate')
        super().end_headers()

    def log_message(self, format, *args):
        # Keep console output clean
        sys.stdout.write(f"[Server] {self.address_string()} - {format % args}\n")

def run():
    os.chdir(DIRECTORY)
    
    # Try preferred port 3000, fallback to 3001..3005 if in use
    global PORT
    for p in range(PORT, PORT + 10):
        try:
            with socketserver.ThreadingTCPServer(("127.0.0.1", p), Handler) as httpd:
                PORT = p
                url = f"http://localhost:{PORT}"
                print("=" * 60)
                print("  ♟️  TitledTracker - Chess.com Titled Games Dashboard")
                print("=" * 60)
                print(f"  Server running at: {url}")
                print(f"  Root directory:    {DIRECTORY}")
                print("  Opening default web browser...")
                print("  Press Ctrl+C to stop server.")
                print("=" * 60)
                
                # Open browser
                webbrowser.open(url)
                
                # Start serving requests
                httpd.serve_forever()
                break
        except OSError as e:
            if "Address already in use" in str(e) or e.errno == 10048:
                continue
            else:
                raise e

if __name__ == "__main__":
    try:
        run()
    except KeyboardInterrupt:
        print("\n[Server] Stopped by user. Goodbye!")
        sys.exit(0)
