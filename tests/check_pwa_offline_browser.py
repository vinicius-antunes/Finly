"""Fase 5 · 5C: o Finly abre e navega sem internet depois da primeira visita, sem tocar nos dados."""
import json
import subprocess
from datetime import datetime, timezone
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from notification_test_helpers import after_notification_setup
from pages_headers import PagesHandler

ROOT = Path(__file__).resolve().parents[1]


def main():
    fixture = json.loads(subprocess.check_output(["node", "--input-type=module", "-e",
        "import {syntheticLedgerState} from './tests/fixtures/entry-ledger.mjs';console.log(JSON.stringify(syntheticLedgerState()));"],
        cwd=ROOT, text=True))
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=ROOT / "dist"))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}"
    files = json.loads((ROOT / "dist/sw.js").read_text().split("const FILES = ")[1].split(";\n")[0])
    try:
        with sync_playwright() as p:
            executable = Path("/usr/bin/chromium")
            browser = p.chromium.launch(executable_path=str(executable) if executable.exists() else None)
            context = browser.new_context(locale="pt-BR", timezone_id="America/Sao_Paulo", viewport={"width": 1280, "height": 900})
            context.add_init_script(f"if(!localStorage.getItem('finly-v2')) localStorage.setItem('finly-v2',{json.dumps(json.dumps(fixture))});")
            page = after_notification_setup(context.new_page())
            page.clock.set_fixed_time(datetime(2026, 12, 7, 15, tzinfo=timezone.utc))
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(url + "/#/visao-geral?competencia=2026-11")
            expect(page.get_by_role("heading", name="Visão geral", exact=True)).to_be_visible()

            # The worker installs, takes control and keeps every file of this build.
            page.wait_for_function("() => navigator.serviceWorker.controller !== null", timeout=20000)
            cached = page.evaluate("""async () => {
                const keys = (await caches.keys()).filter(k => k.startsWith('finly-app-'));
                const cache = await caches.open(keys[0]);
                return { keys, urls: (await cache.keys()).map(r => new URL(r.url).pathname) };
            }""")
            assert len(cached["keys"]) == 1, cached["keys"]
            assert sorted(cached["urls"]) == sorted(files), set(files) ^ set(cached["urls"])
            assert "/index.html" not in files and "/" in files and "/legacy/" in files
            sw = page.request.get(url + "/sw.js")
            assert "connect-src 'self'" in sw.headers["content-security-policy"], sw.headers
            assert "api.bcb" not in sw.headers["content-security-policy"]
            assert sw.headers["cache-control"] == "no-cache"
            stored = page.evaluate("localStorage.getItem('finly-v2')")

            # Offline: reload and open screens whose code is loaded on demand.
            context.set_offline(True)
            page.reload()
            expect(page.get_by_role("heading", name="Visão geral", exact=True)).to_be_visible()
            for route, heading in [("lancamentos", "Lançamentos"), ("investimentos", "Investimentos"), ("configuracoes", "Configurações")]:
                page.goto(url + f"/#/{route}?competencia=2026-11")
                expect(page.get_by_role("heading", name=heading, exact=True)).to_be_visible()
            assert page.evaluate("localStorage.getItem('finly-v2')") == stored, "o service worker alterou os dados"
            legacy = context.new_page()
            legacy.goto(url + "/legacy/")
            assert legacy.title(), "legado não abriu sem internet"
            legacy.close()

            # A brand-new tab, still offline, also opens.
            fresh = after_notification_setup(context.new_page())
            fresh.goto(url + "/#/visao-geral?competencia=2026-11")
            expect(fresh.get_by_role("heading", name="Visão geral", exact=True)).to_be_visible()
            assert not errors, errors
            browser.close()
    finally:
        server.shutdown()
    print(f"PASS PWA offline: {len(files)} arquivos no cache, Visão geral, Lançamentos, Investimentos, Configurações e legado sem internet; dados intactos.", flush=True)


if __name__ == "__main__":
    main()
