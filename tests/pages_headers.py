"""Serve Vite output with the global headers from the Cloudflare Pages build."""
from functools import cached_property
from http.server import SimpleHTTPRequestHandler
from pathlib import Path


class PagesHandler(SimpleHTTPRequestHandler):
    @cached_property
    def deployment_headers(self):
        lines = (Path(self.directory) / "_headers").read_text().splitlines()
        assert lines[0] == "/*" and all(line.startswith("  ") for line in lines[1:])
        return [line.strip().split(": ", 1) for line in lines[1:]]

    def end_headers(self):
        for name, value in self.deployment_headers:
            self.send_header(name, value)
        super().end_headers()

    def log_message(self, *args):
        pass
