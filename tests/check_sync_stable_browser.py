"""Production build with the sync (FINLY_STABLE_SYNC=1), over a base that already existed in the build without it.

Checks: the base stays the same after the update, sync is off until the person turns it on, computer and phone connect
and update each other, and nothing uses the names of the laboratory. Synthetic data only.
"""
import os
import subprocess
import tempfile
from functools import partial
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from backup_helpers import restore_backup
from check_stable_indexeddb_browser import ORIGIN, PORT, build, head
from check_sync_browser import PANEL, ROOT, handler, listen

SOON = 20000


def main():
    with tempfile.TemporaryDirectory() as temp:
        before, after = Path(temp, "before"), Path(temp, "after")
        build(before)
        build(after, FINLY_STABLE_SYNC="1")
        published = Path(temp, "site")
        published.symlink_to(before)
        base = subprocess.run(["node", "--input-type=module", "-e",
                               "import {syncBase} from './tests/fixtures/sync-merge.mjs'; console.log(JSON.stringify(syncBase()))"],
                              cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()
        api = subprocess.Popen(["node", str(ROOT / "tests/sync_local_server.mjs")], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
        server = listen(partial(handler(int(api.stdout.readline())), directory=str(published)), PORT)
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as automation:
                scenario(automation, base, lambda: (published.unlink(), published.symlink_to(after)))
        finally:
            server.shutdown()
            server.server_close()
            api.kill()


def scenario(automation, base, update):
    chromium = Path("/usr/bin/chromium")
    browser = automation.chromium.launch(executable_path=str(chromium) if chromium.exists() else None)
    errors, called = [], []

    def device(**options):
        # The offline copy of the app would keep the first build open.
        context = browser.new_context(locale="pt-BR", reduced_motion="reduce", service_workers="block", **options)
        context.route("https://api.bcb.gov.br/**", lambda route: route.fulfill(json=[], headers={"Access-Control-Allow-Origin": "*"}))
        context.add_init_script("localStorage.setItem('finly-notifications-v1', '{\"onboarded\":true}');")
        page = context.new_page()
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("request", lambda request: called.append(request.url) if "/api/" in request.url else None)
        return page

    def button(page, name):
        return page.get_by_role("button", name=name, exact=True)

    def go(page, path):
        page.goto(ORIGIN + path)
        page.reload()
        expect(page.locator("main h1")).to_be_visible(timeout=SOON)

    def until(page, check, what):
        for _ in range(150):
            if check():
                return
            page.wait_for_timeout(200)
        raise AssertionError(f"{what}: {page.evaluate('document.body.innerText')[:1500]}")

    def goal(page, value):
        go(page, "/#/configuracoes/financeiro?competencia=2026-12")
        page.get_by_label("Teto mensal de parcelas", exact=True).fill(value)
        button(page, "Salvar ajustes").click()

    pc = device(viewport={"width": 1440, "height": 900})
    go(pc, "/#/configuracoes/backup?competencia=2026-12")
    restore_backup(pc, base)
    go(pc, "/#/configuracoes?competencia=2026-12")
    expect(pc.get_by_text("Sincronização", exact=True)).to_have_count(0)
    known = head(pc)["raw"]

    update()
    go(pc, "/#/visao-geral?competencia=2026-12")
    expect(pc.locator(".home-local-status")).to_have_text("Armazenamento local")
    pc.wait_for_timeout(3000)
    assert head(pc)["raw"] == known, "a base continua igual depois da atualização"
    assert called == [], "desligada, a sincronização não chama o servidor"
    print("Atualização: base igual e sincronização desligada.", flush=True)

    go(pc, PANEL)
    pc.get_by_label("Código de ativação").fill("codigo-sintetico")
    button(pc, "Ligar sincronização").click()
    button(pc, "Já guardei o código").click()
    pc.get_by_text("A câmera não funciona? Ver o código").click()
    code = pc.locator("[data-sync=pairing-code]").inner_text()
    phone = device(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
    go(phone, PANEL)
    phone.get_by_text("A câmera não funciona? Digite o código").click()
    phone.get_by_label("Código de conexão").fill(code)
    button(phone, "Conectar").click()
    expect(phone.locator("[data-sync=status]")).to_contain_text("Atualizado agora", timeout=SOON)
    ledger = lambda page: head(page)["state"]["entryLedger"]
    assert ledger(phone) == ledger(pc)
    goal(pc, "111100")
    pc.wait_for_timeout(3000)
    go(phone, "/#/visao-geral?competencia=2026-12")
    until(phone, lambda: head(phone)["state"]["settings"]["installmentCap"] == 111100, "PC para celular")
    goal(phone, "222200")
    phone.wait_for_timeout(3000)
    go(pc, "/#/visao-geral?competencia=2026-12")
    until(pc, lambda: head(pc)["state"]["settings"]["installmentCap"] == 222200, "celular para PC")
    for page in (pc, phone):
        names = page.evaluate("indexedDB.databases().then(rows => [...rows.map(row => row.name), ...Object.keys(localStorage)])")
        assert "finly-sync" in names and not [name for name in names if "lab" in name], names
        assert "experimentalProfile" not in head(page)["state"]
    assert errors == [], errors
    browser.close()
    print("PASS: sincronização na versão de produção, com a base anterior preservada; dados sintéticos.")


if __name__ == "__main__":
    main()
