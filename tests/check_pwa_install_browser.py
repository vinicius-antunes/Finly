"""Fase 5 · 5B: Finly instalável (manifesto, ícones, meta tags do iPhone e CSP) no build público."""
import json
import struct
import tempfile
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright
from pages_headers import PagesHandler

ROOT = Path(__file__).resolve().parents[1]


def png_size(data):
    assert data[:8] == b"\x89PNG\r\n\x1a\n", "não é PNG"
    return struct.unpack(">II", data[16:24])


def main():
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=ROOT / "dist"))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as p:
            executable = Path("/usr/bin/chromium")
            # A persistent profile: Chromium never offers installation in an incognito context.
            profile = tempfile.mkdtemp(prefix="finly-pwa-")
            browser = p.chromium.launch_persistent_context(profile, executable_path=str(executable) if executable.exists() else None)
            page = browser.pages[0] if browser.pages else browser.new_page()
            violations = []
            page.on("console", lambda m: violations.append(m.text) if "Content Security Policy" in m.text else None)
            page.goto(url + "/")
            page.wait_for_selector("#root *")

            href = page.locator('link[rel="manifest"]').get_attribute("href")
            assert href == "/manifest.webmanifest", href
            response = page.request.get(url + href)
            assert response.ok and "manifest+json" in response.headers["content-type"], response.headers
            manifest = response.json()
            assert manifest["short_name"] == "Finly" and manifest["display"] == "standalone"
            assert manifest["start_url"] == "/" and manifest["scope"] == "/" and manifest["lang"] == "pt-BR"
            sizes = {}
            for icon in manifest["icons"]:
                body = page.request.get(url + icon["src"])
                assert body.ok, icon
                if icon["type"] == "image/png":
                    width, height = png_size(body.body())
                    assert f"{width}x{height}" == icon["sizes"], icon
                sizes[(icon["sizes"], icon["purpose"])] = True
            assert ("192x192", "any") in sizes and ("512x512", "any") in sizes and ("512x512", "maskable") in sizes, sizes

            # iPhone: Safari reads the apple-touch-icon and the meta tags, not the manifest icons.
            apple = page.locator('link[rel="apple-touch-icon"]').get_attribute("href")
            assert png_size(page.request.get(url + apple).body()) == (180, 180)
            meta = lambda name: page.locator(f'meta[name="{name}"]').get_attribute("content")
            assert meta("apple-mobile-web-app-capable") == "yes" and meta("apple-mobile-web-app-title") == "Finly"

            # Chromium's own installability check and the CSP must not block the manifest.
            cdp = page.context.new_cdp_session(page)
            errors = cdp.send("Page.getInstallabilityErrors")["installabilityErrors"]
            app = cdp.send("Page.getAppManifest")
            assert not app.get("errors"), app.get("errors")
            print("installability:", [e["errorId"] for e in errors] or "sem erros", flush=True)
            assert not [e for e in errors if e["errorId"] != "no-matching-service-worker"], errors
            assert not violations, violations
            browser.close()
    finally:
        server.shutdown()
    print("PASS PWA instalável: manifesto, ícones 192/512/maskable, ícone do iPhone 180, meta tags e CSP sem bloqueio.", flush=True)


if __name__ == "__main__":
    main()
