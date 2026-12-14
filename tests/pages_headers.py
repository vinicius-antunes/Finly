"""Serve Vite output with the headers from the Cloudflare Pages `_headers` file.

Rules apply in file order: a path is either exact or ends in `*`; a repeated header is joined with ", "
and `! Name` detaches what earlier rules added, as documented by Cloudflare Pages.
"""
from functools import cached_property
from http.server import SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlsplit


class PagesHandler(SimpleHTTPRequestHandler):
    @cached_property
    def deployment_rules(self):
        rules, current = [], None
        for line in (Path(self.directory) / "_headers").read_text().splitlines():
            if not line.strip():
                continue
            if not line.startswith(" "):
                current = (line.strip(), [])
                rules.append(current)
                continue
            assert current, "header antes de um caminho"
            entry = line.strip()
            current[1].append(("!", entry[2:].strip()) if entry.startswith("! ") else tuple(entry.split(": ", 1)))
        assert rules and rules[0][0] == "/*"
        return rules

    def headers_for(self, path):
        result = {}
        for pattern, entries in self.deployment_rules:
            if not (path == pattern or (pattern.endswith("*") and path.startswith(pattern[:-1]))):
                continue
            for name, value in entries:
                if name == "!":
                    result.pop(value.lower(), None)
                else:
                    old = result.get(name.lower())
                    result[name.lower()] = (name, f"{old[1]}, {value}" if old else value)
        return list(result.values())

    def end_headers(self):
        for name, value in self.headers_for(urlsplit(self.path).path):
            self.send_header(name, value)
        super().end_headers()

    def log_message(self, *args):
        pass
