"""Depois de Ctrl + Shift + R a página abre sem o service worker: a faixa de versão nova precisa aparecer do mesmo jeito."""
import shutil
import tempfile
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from check_pwa_update_browser import ROOT, VERSION, open_app, publish
from pages_headers import PagesHandler


def main():
    folder = Path(tempfile.mkdtemp(prefix="finly-pwa-hard-"))
    site = folder / "dist"
    shutil.copytree(ROOT / "dist", site)
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=site))
    Thread(target=server.serve_forever, daemon=True).start()
    worker = (site / "sw.js").read_text()
    old = worker.split('const VERSION = "')[1].split('"')[0]
    try:
        with sync_playwright() as p:
            executable = Path("/usr/bin/chromium")
            browser = p.chromium.launch(executable_path=str(executable) if executable.exists() else None)
            context = browser.new_context(locale="pt-BR", viewport={"width": 1280, "height": 900}, reduced_motion="reduce")
            page = open_app(context, f"http://127.0.0.1:{server.server_port}")
            context.new_cdp_session(page).send("Page.reload", {"ignoreCache": True})
            page.wait_for_function("() => navigator.serviceWorker.controller === null && document.querySelector('main h1')", timeout=20000)
            # Same version: nothing to offer.
            page.wait_for_timeout(1000)
            expect(page.locator(".update-strip")).to_have_count(0)

            publish(site / "sw.js", worker.replace(old, "versao-nova-sintetica"))
            # Coming back to the window is enough: no reload and no manual check.
            page.evaluate("() => window.dispatchEvent(new Event('focus'))")
            expect(page.locator(".update-strip")).to_contain_text("Nova versão pronta", timeout=15000)
            page.get_by_role("button", name="Atualizar agora").click()
            page.wait_for_function("() => navigator.serviceWorker.controller !== null", timeout=20000)
            expect(page.get_by_role("heading", name="Visão geral", exact=True)).to_be_visible()
            assert page.evaluate(VERSION) == "versao-nova-sintetica"
            expect(page.locator(".update-strip")).to_have_count(0)
            browser.close()
    finally:
        server.shutdown()
        shutil.rmtree(folder, ignore_errors=True)
    print("PASS PWA após Ctrl + Shift + R: a faixa aparece ao voltar para a janela e a troca funciona.")


if __name__ == "__main__":
    main()
