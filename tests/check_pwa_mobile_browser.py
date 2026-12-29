"""Fase 5 · 5E: aviso de atualização e modo offline em celulares emulados (iPhone e Android), sem rolagem lateral."""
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

ROOT = Path(__file__).resolve().parents[1]


def publish(path, text):
    """Writes a new sw.js with a later mtime: the test server answers If-Modified-Since with 1 s precision."""
    path.write_text(text)
    later = path.stat().st_mtime + 10 + publish.count
    publish.count += 10
    os.utime(path, (later, later))


publish.count = 0


def main():
    fixture = json.loads(subprocess.check_output(["node", "--input-type=module", "-e",
        "import {syntheticLedgerState} from './tests/fixtures/entry-ledger.mjs';console.log(JSON.stringify(syntheticLedgerState()));"],
        cwd=ROOT, text=True))
    site = Path(tempfile.mkdtemp(prefix="finly-pwa-mobile-")) / "dist"
    shutil.copytree(ROOT / "dist", site)
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=site))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}"
    worker = (site / "sw.js").read_text()
    old = worker.split('const VERSION = "')[1].split('"')[0]
    checked = []
    try:
        with sync_playwright() as p:
            executable = Path("/usr/bin/chromium")
            browser = p.chromium.launch(executable_path=str(executable) if executable.exists() else None)
            for index, name in enumerate(["iPhone 13", "Pixel 7"]):
                publish(site / "sw.js", worker if index == 0 else worker.replace(old, "versao-celular-a"))
                context = browser.new_context(**p.devices[name], locale="pt-BR", timezone_id="America/Sao_Paulo")
                context.add_init_script(f"if(!localStorage.getItem('finly-v2')) localStorage.setItem('finly-v2',{json.dumps(json.dumps(fixture))});")
                page = after_notification_setup(context.new_page())
                page.goto(url + "/#/visao-geral?competencia=2026-11")
                expect(page.get_by_role("heading", name="Visão geral", exact=True)).to_be_visible()
                page.wait_for_function("() => navigator.serviceWorker.controller !== null", timeout=20000)

                # Offline on the phone.
                context.set_offline(True)
                page.reload()
                expect(page.get_by_role("heading", name="Visão geral", exact=True)).to_be_visible()
                context.set_offline(False)

                # New version: the notice fits the screen and its button is usable.
                publish(site / "sw.js", worker.replace(old, f"versao-celular-{index + 1}b"))
                page.evaluate("() => navigator.serviceWorker.getRegistration().then(r => r.update())")
                notice = page.get_by_role("status").filter(has_text="Nova versão pronta")
                expect(notice).to_be_visible(timeout=20000)
                page.wait_for_timeout(300)
                box, width = notice.bounding_box(), page.viewport_size["width"]
                assert box["x"] >= 0 and box["x"] + box["width"] <= width, (name, box, width)
                assert page.evaluate("document.documentElement.scrollWidth") <= width
                if shots := __import__("os").environ.get("FINLY_PWA_EVIDENCE"):
                    page.screenshot(path=f"{shots}/mobile-{index}.png")
                with page.expect_navigation():
                    notice.get_by_role("button", name="Atualizar agora").tap()
                expect(page.get_by_role("heading", name="Visão geral", exact=True)).to_be_visible()

                # F5: no navegador comum o zoom continua (acessibilidade); duplo toque não amplia.
                pinch = """() => { const e = new Event('gesturestart', { cancelable: true });
                    document.dispatchEvent(e); return e.defaultPrevented; }"""
                viewport = page.locator('meta[name="viewport"]')
                assert "user-scalable" not in viewport.get_attribute("content")
                assert not page.evaluate(pinch)
                assert page.evaluate("getComputedStyle(document.documentElement).touchAction") == "manipulation"
                # No app instalado (tela cheia): viewport travada e pinça bloqueada.
                installed = context.new_page()
                installed.add_init_script("Object.defineProperty(navigator, 'standalone', { value: true })")
                installed.goto(url + "/#/visao-geral?competencia=2026-11")
                expect(installed.get_by_role("heading", name="Visão geral", exact=True)).to_be_visible()
                locked = installed.locator('meta[name="viewport"]').get_attribute("content")
                assert "maximum-scale=1" in locked and "user-scalable=no" in locked, locked
                assert installed.evaluate(pinch)
                installed.close()
                page.goto(url + "/#/lancamentos?competencia=2026-11")
                search = page.get_by_placeholder("Descrição, categoria ou observação")
                expect(search).to_be_visible()
                assert search.evaluate("e => parseFloat(getComputedStyle(e).fontSize)") >= 16
                page.get_by_role("button", name="Novo lançamento", exact=True).tap()
                fields = page.get_by_role("dialog").locator("input:not([type=checkbox]):not([type=radio]):visible, select:visible, textarea:visible")
                expect(fields.first).to_be_visible()
                sizes = fields.evaluate_all("els => els.map(e => parseFloat(getComputedStyle(e).fontSize))")
                assert sizes and min(sizes) >= 16, sizes
                # F7: vidro (backdrop-filter) só no iPhone; Android fica sólido.
                ios = name.startswith("iPhone")
                assert page.evaluate("document.documentElement.dataset.platform") == ("ios" if ios else "android")
                glass = page.locator(".mobile-tabbar").evaluate("e => getComputedStyle(e).backdropFilter || getComputedStyle(e).webkitBackdropFilter || 'none'")
                dialog_glass = page.locator(".entry-dialog").first.evaluate("e => getComputedStyle(e).backdropFilter || 'none'")
                assert ("blur" in glass) == ios and ("blur" in dialog_glass) == ios, (name, glass, dialog_glass)
                top = page.locator(".workspace-top").evaluate("e => getComputedStyle(e).position")
                assert (top == "sticky") == ios, (name, top)
                # F8: no Android a barra encosta embaixo e o "Novo" flutua acima dela.
                bar = page.locator(".mobile-tabbar").bounding_box()
                fab = page.locator(".mobile-tabbar-add").bounding_box()
                height = page.viewport_size["height"]
                if ios:
                    assert height - (bar["y"] + bar["height"]) >= 8, (name, bar)
                else:
                    assert abs(height - (bar["y"] + bar["height"])) <= 1 and bar["x"] == 0, (name, bar)
                    assert fab["y"] + fab["height"] <= bar["y"] - 8, (name, fab, bar)
                    assert page.locator(".mobile-tabbar-add-label").is_visible()
                checked.append(name)
                context.close()
            browser.close()
    finally:
        server.shutdown()
        shutil.rmtree(site.parent, ignore_errors=True)
    print(f"PASS PWA celular: {', '.join(checked)} abrem sem internet e mostram o aviso de atualização dentro da tela.", flush=True)


if __name__ == "__main__":
    main()
