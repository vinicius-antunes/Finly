"""Fase 5 · 5D: versão nova só entra no clique em "Atualizar"; outras abas pedem para recarregar; dados intactos."""
import json
import os
import shutil
import subprocess
import tempfile
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from notification_test_helpers import after_notification_setup
from pages_headers import PagesHandler
from settings_helpers import open_settings_section

ROOT = Path(__file__).resolve().parents[1]


def publish(path, text):
    """Writes a new sw.js with a later mtime: the test server answers If-Modified-Since with 1 s precision."""
    path.write_text(text)
    later = path.stat().st_mtime + 10 + publish.count
    publish.count += 10
    os.utime(path, (later, later))


publish.count = 0
VERSION = """() => new Promise(resolve => {
    const channel = new MessageChannel();
    channel.port1.onmessage = event => resolve(event.data.version);
    navigator.serviceWorker.controller.postMessage({ type: 'finly-version' }, [channel.port2]);
})"""


def open_app(context, url):
    page = after_notification_setup(context.new_page())
    page.goto(url + "/#/visao-geral?competencia=2026-11")
    expect(page.get_by_role("heading", name="Visão geral", exact=True)).to_be_visible()
    page.wait_for_function("() => navigator.serviceWorker.controller !== null", timeout=20000)
    return page


def main():
    fixture = json.loads(subprocess.check_output(["node", "--input-type=module", "-e",
        "import {syntheticLedgerState} from './tests/fixtures/entry-ledger.mjs';console.log(JSON.stringify(syntheticLedgerState()));"],
        cwd=ROOT, text=True))
    site = Path(tempfile.mkdtemp(prefix="finly-pwa-site-")) / "dist"
    shutil.copytree(ROOT / "dist", site)
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=site))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}"
    worker = (site / "sw.js").read_text()
    old = worker.split('const VERSION = "')[1].split('"')[0]
    try:
        with sync_playwright() as p:
            executable = Path("/usr/bin/chromium")
            browser = p.chromium.launch(executable_path=str(executable) if executable.exists() else None)
            context = browser.new_context(locale="pt-BR", timezone_id="America/Sao_Paulo", viewport={"width": 1280, "height": 900})
            context.add_init_script(f"if(!localStorage.getItem('finly-v2')) localStorage.setItem('finly-v2',{json.dumps(json.dumps(fixture))});")
            first = open_app(context, url)
            second = open_app(context, url)
            assert first.evaluate(VERSION) == old
            # First install shows no notice.
            expect(first.get_by_text("Nova versão disponível")).to_have_count(0)
            stored = first.evaluate("localStorage.getItem('finly-v2')")

            # A new version is published while both tabs are open.
            publish(site / "sw.js", worker.replace(old, "versao-nova-sintetica"))
            first.evaluate("() => navigator.serviceWorker.getRegistration().then(r => r.update())")
            notice = first.get_by_role("status").filter(has_text="Nova versão disponível")
            expect(notice).to_be_visible(timeout=20000)
            expect(second.get_by_text("Nova versão disponível")).to_be_visible(timeout=20000)
            if shots := __import__("os").environ.get("FINLY_PWA_EVIDENCE"):
                first.screenshot(path=shots + "/update.png")
            # Nothing changes before the click.
            first.wait_for_timeout(500)
            assert first.evaluate(VERSION) == old and second.evaluate(VERSION) == old

            with first.expect_navigation():
                notice.get_by_role("button", name="Atualizar").click()
            expect(first.get_by_role("heading", name="Visão geral", exact=True)).to_be_visible()
            first.wait_for_function("() => navigator.serviceWorker.controller !== null")
            assert first.evaluate(VERSION) == "versao-nova-sintetica"
            expect(first.get_by_text("Nova versão disponível")).to_have_count(0)
            other = second.get_by_role("status").filter(has_text="Finly atualizado em outra aba")
            expect(other).to_be_visible(timeout=20000)
            with second.expect_navigation():
                other.get_by_role("button", name="Recarregar").click()
            expect(second.get_by_role("heading", name="Visão geral", exact=True)).to_be_visible()
            assert second.evaluate(VERSION) == "versao-nova-sintetica"
            keys = first.evaluate("() => caches.keys()")
            assert keys == ["finly-app-versao-nova-sintetica"], keys
            assert first.evaluate("localStorage.getItem('finly-v2')") == stored, "a atualização alterou os dados"

            # Diagnóstico mostra o modo offline e o armazenamento persistente.
            first.goto(url + "/#/configuracoes/sobre?competencia=2026-11")
            open_settings_section(first, "Diagnóstico")
            first.get_by_role("button", name="Executar verificações").click()
            offline = first.locator("dt", has_text="Abrir sem internet").locator("xpath=following-sibling::dd[1]")
            expect(offline).to_contain_text("Operacional")
            persistence = first.locator("dt", has_text="Armazenamento persistente").locator("xpath=following-sibling::dd[1]")
            expect(persistence).to_contain_text("O navegador")
            browser.close()
    finally:
        server.shutdown()
        shutil.rmtree(site.parent, ignore_errors=True)
    print("PASS PWA atualização: aviso nas duas abas, nada muda antes do clique, troca com recarga, outra aba pede para recarregar, cache antigo removido, Diagnóstico e dados intactos.", flush=True)


if __name__ == "__main__":
    main()
