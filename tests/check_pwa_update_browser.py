"""Fase 5 · 5D: versão nova entra no clique em "Atualizar agora"; nada digitado se perde. A troca ao abrir tem teste próprio."""
import json
import os
import re
import shutil
import subprocess
import tempfile
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from notification_test_helpers import after_notification_setup
from confirm_helpers import confirm_app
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
            expect(first.get_by_text("Nova versão pronta")).to_have_count(0)
            stored = first.evaluate("localStorage.getItem('finly-v2')")

            # A new version is published while both tabs are open.
            publish(site / "sw.js", worker.replace(old, "versao-nova-sintetica"))
            first.evaluate("() => navigator.serviceWorker.getRegistration().then(r => r.update())")
            notice = first.get_by_role("status").filter(has_text="Nova versão pronta")
            expect(notice).to_be_visible(timeout=20000)
            expect(second.get_by_text("Nova versão pronta")).to_be_visible(timeout=20000)
            if shots := __import__("os").environ.get("FINLY_PWA_EVIDENCE"):
                first.screenshot(path=shots + "/update.png")
            # The strip stays in view while the page scrolls.
            second.mouse.move(700, 600)
            second.mouse.wheel(0, 700)
            second.wait_for_timeout(300)
            expect(second.get_by_role("button", name="Atualizar agora")).to_be_in_viewport()
            # Reloading with another tab open keeps the old version and the notice.
            first.reload()
            expect(notice).to_be_visible(timeout=20000)
            # Nothing changes before the click.
            first.wait_for_timeout(500)
            assert first.evaluate(VERSION) == old and second.evaluate(VERSION) == old

            with first.expect_navigation():
                notice.get_by_role("button", name="Atualizar agora").click()
            expect(first.get_by_role("heading", name="Visão geral", exact=True)).to_be_visible()
            first.wait_for_function("() => navigator.serviceWorker.controller !== null")
            assert first.evaluate(VERSION) == "versao-nova-sintetica"
            expect(first.get_by_text("Nova versão pronta")).to_have_count(0)
            other = second.get_by_role("status").filter(has_text="Finly atualizado em outra aba")
            expect(other).to_be_visible(timeout=20000)
            with second.expect_navigation():
                other.get_by_role("button", name="Recarregar").click()
            expect(second.get_by_role("heading", name="Visão geral", exact=True)).to_be_visible()
            assert second.evaluate(VERSION) == "versao-nova-sintetica"
            keys = first.evaluate("() => caches.keys()")
            assert keys == ["finly-app-versao-nova-sintetica"], keys
            assert first.evaluate("localStorage.getItem('finly-v2')") == stored, "a atualização alterou os dados"

            # An open entry comes before the update, and nothing typed is lost.
            second.close()
            publish(site / "sw.js", worker.replace(old, "versao-tres"))
            first.evaluate("() => navigator.serviceWorker.getRegistration().then(r => r.update())")
            expect(notice).to_be_visible(timeout=20000)
            first.get_by_role("button", name="Novo lançamento", exact=True).click()
            first.get_by_label("Descrição", exact=True).fill("Mercado sintético")
            first.get_by_role("button", name="Minimizar lançamento").click()
            expect(notice).to_contain_text("Termine o lançamento aberto para atualizar.")
            expect(notice.get_by_role("button", name="Atualizar agora")).to_have_count(0)
            notice.get_by_role("button", name="Abrir lançamento").click()
            expect(first.get_by_label("Descrição", exact=True)).to_have_value("Mercado sintético")
            first.get_by_role("button", name="Fechar lançamento").click()
            first.get_by_role("button", name="Descartar alterações").click()
            expect(notice.get_by_role("button", name="Atualizar agora")).to_be_visible()

            # A field typed on the page itself asks before updating.
            first.goto(url + "/#/configuracoes/financeiro?competencia=2026-11")
            field = first.locator(".settings-references input:visible").first
            field.fill("123,45")
            notice.get_by_role("button", name="Atualizar agora").click()
            confirm_app(first, accept=False, contains="não foram salvos")
            assert first.evaluate(VERSION) == "versao-nova-sintetica"
            expect(field).to_have_value(re.compile("123,45"))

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
    print("PASS PWA atualização: aviso nas duas abas, nada muda antes do clique, lançamento aberto e campo digitado protegidos, troca com recarga, outra aba pede para recarregar, cache antigo removido, Diagnóstico e dados intactos.", flush=True)


if __name__ == "__main__":
    main()
