"""End-to-end checks of the explicitly built experimental origin and storage."""
import json
import os
import re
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
LAB = Path(os.environ.get("FINLY_EXPERIMENT_DIST", "/tmp/finly-lab-dist"))
DATE = datetime(2026, 12, 7, 15, tzinfo=timezone.utc)
MONTH = "2026-12"
ORIGIN = "http://127.0.0.1:4174"
PREFIX = "finly-lab-v1:"
KEY = PREFIX + "finly-v2"


def button(scope, name):
    return scope.get_by_role("button", name=name, exact=True)


def go(page, screen, origin=ORIGIN):
    page.goto(f"{origin}/#/{screen}?competencia={MONTH}")
    expect(page.locator("main h1")).to_be_visible()


def state(page):
    return page.evaluate("(key) => JSON.parse(localStorage.getItem(key))", KEY)


def prepare(context, theme="graphite", mocked=True):
    context.add_init_script("""(() => {
      window.initiatedKeys = [];
      window.openedDb = [];
      const get = Storage.prototype.getItem, open = IDBFactory.prototype.open;
      Storage.prototype.getItem = function (key) {
        window.initiatedKeys.push(key); return get.call(this, key);
      };
      IDBFactory.prototype.open = function (name, ...args) {
        window.openedDb.push(name); return open.call(this, name, ...args);
      };
    })();""")
    if mocked:
        context.route("https://api.bcb.gov.br/**", lambda route: route.fulfill(
            status=503, json={}, headers={"Access-Control-Allow-Origin": ORIGIN}))
    context.add_init_script(f"localStorage.setItem('{PREFIX}finly-react-theme', '{theme}')")


def page_for(context):
    page = context.new_page()
    page.clock.set_fixed_time(DATE)
    return page


def capture(page, name):
    if target := os.environ.get("FINLY_34D_EVIDENCE"):
        page.screenshot(path=str(Path(target) / f"{name}.png"), animations="disabled")


def financial_browser(browser):
    with browser.new_context(viewport={"width": 1440, "height": 900}, timezone_id="UTC", reduced_motion="reduce") as context:
        prepare(context)
        init = page_for(context)
        init.goto(ORIGIN + "/build-info.json")
        personal = subprocess.check_output(["node", "--input-type=module", "-e",
            "import {empty} from './src/finance/model.ts';const s=empty();s.settings.salary=12345;console.log(JSON.stringify(s));"],
            cwd=ROOT, text=True).strip()
        init.evaluate("""personal => { localStorage.setItem('finly-v2', personal);
          localStorage.setItem('saldoclaro-v1', 'legado-sintetico-intacto');
          localStorage.setItem('finly-react-theme', 'light');
          localStorage.setItem('finly-notifications-v1', '{"personal":true}');
          localStorage.setItem('finly-backup-recovery-v1', '{"personal":true}');
          indexedDB.open('finly-receipts', 1); }""", personal)
        peer = page_for(context)
        route = ORIGIN + f"/#/porquinho?competencia={MONTH}"
        init.goto(route, wait_until="commit")
        peer.goto(route, wait_until="commit")
        expect(init.get_by_test_id("pig-item")).to_have_count(3)
        expect(peer.get_by_test_id("pig-item")).to_have_count(3)
        assert state(init) == state(peer)
        seed = state(init)
        assert seed["experimentalProfile"] == "finly-lab-v1"
        assert len(seed["entryLedger"]["operations"]) == 117
        assert len(seed["entryLedger"]["invoices"]) == 14
        assert init.locator("html").get_attribute("data-theme") == "graphite"
        assert init.evaluate("!initiatedKeys.includes('saldoclaro-v1') && !initiatedKeys.includes('finly-v2')")
        assert init.evaluate("(key) => localStorage.getItem(key)", PREFIX + "seed-initialized-v1") == "1"
        init.reload()
        expect(init.get_by_test_id("pig-item")).to_have_count(3)
        assert state(init) == seed
        expect(init.get_by_role("dialog", name="Bem-vindo ao Finly")).to_have_count(0)
        goal = init.get_by_test_id("pig-item").filter(has_text="Viagem e lazer")
        goal.get_by_role("button").click()
        init.locator(".pig-more > summary").click()
        expect(init.locator(".pig-split")).to_contain_text("1.450,00")
        expect(init.locator(".pig-goal").filter(has_text="Plano de dezembro")).to_contain_text("600,00")
        button(init, "Destinar a metas").click()
        modal = init.get_by_role("dialog", name="Destinar a uma meta")
        modal.get_by_label("Meta financeira").select_option("seed-travel")
        modal.get_by_label("Total destinado à meta").fill("150000")
        button(modal, "Salvar").click()
        expect(modal).to_be_hidden()
        expect(init.locator(".pig-split")).to_contain_text("1.500,00")
        button(init, "Planejar contribuição").click()
        modal = init.get_by_role("dialog", name="Planejar contribuição")
        modal.get_by_label("Referência da contribuição").select_option("declared")
        modal.get_by_label("Percentual do salário", exact=True).fill("20")
        modal.get_by_label("Dia planejado").fill("8")
        button(modal, "Salvar").click()
        expect(modal).to_be_hidden()
        expect(init.locator(".pig-goal").filter(has_text="Plano de dezembro")).to_contain_text("700,00")
        button(init, "Editar cadastro").click()
        modal = init.get_by_role("dialog", name="Editar porquinho")
        modal.get_by_label("Nome", exact=True).fill("Viagem fictícia revisada")
        button(modal, "Salvar").click()
        expect(modal).to_be_hidden()
        init.reload()
        expect(init.get_by_test_id("pig-item").filter(has_text="Viagem fictícia revisada")).to_be_visible()

        go(init, "planejamentos")
        expect(init.get_by_text("no Porquinho", exact=False).first).to_be_visible()
        go(init, "calendario")
        button(init, "Lista").click()
        button(init, "Filtros").click()
        init.get_by_label("Tipo", exact=True).select_option("porquinho")
        rows = init.locator(".calendar-event")
        expect(rows).to_have_count(3)
        expect(rows.first).to_contain_text("Guardado em parte")
        rows.first.get_by_role("button").click()
        expect(init.locator(".pig-detail")).to_be_visible()
        button(init, "Notificações").click()
        notices = init.get_by_role("dialog", name="Notificações")
        expect(notices.get_by_text("Contribuições do Porquinho", exact=True).first).to_be_visible()
        init.keyboard.press("Escape")

        go(init, "visao-geral")
        chart = init.locator(".monthly-bars .recharts-surface")
        expect(chart).to_be_visible()
        assert chart.locator(".recharts-bar-rectangle").count() >= 6
        assert init.locator("[data-widget=porquinho]").count() == 0
        button(init, "Personalizar dashboard").click()
        button(init, "Adicionar widgets").click()
        dialog = init.get_by_role("dialog", name="Galeria de widgets")
        expect(dialog.locator("li")).to_have_count(18)
        button(dialog, "Adicionar: Porquinho").click()
        init.keyboard.press("Escape")
        card = init.get_by_role("group", name="Mover ou redimensionar Porquinho", exact=True)
        for _ in range(4):
            card.press("Shift+ArrowDown")
        button(init, "Salvar alterações").click()
        widget = init.get_by_test_id("pig-widget-total")
        expect(widget).to_be_visible()
        value = widget.inner_text()
        chart = init.get_by_role("region", name="Evolução registrada do Porquinho")
        expect(chart).to_be_visible()
        chart.scroll_into_view_if_needed()
        capture(init, "widget-porquinho")
        go(init, "porquinho")
        expect(init.get_by_test_id("pig-total")).to_have_text(value)

        go(init, "lancamentos")
        expect(init.get_by_label("Buscar lançamentos")).to_be_visible()
        rows = init.locator(".entry-row")
        assert rows.count() >= 5
        init.get_by_label("Buscar lançamentos").fill("Estacionamento avulso")
        entry = init.locator('[data-entry-id="seed-manual-note"]:visible')
        expect(entry).to_be_visible()
        entry.locator("summary").click()
        button(entry, "Excluir lançamento").click()
        init.get_by_role("alertdialog").get_by_role("button", name=re.compile("^Excluir")).click()
        expect(entry).to_have_count(0)
        init.reload()
        assert not any(row["id"] == "seed-manual-note" for row in state(init)["transactions"])
        assert len(state(init)["entryLedger"]["operations"]) == 117

        go(init, "configuracoes/backup")
        button(init, "Verificar integridade").click()
        init.wait_for_function("(name) => openedDb.includes(name)", arg=PREFIX + "finly-receipts")
        with init.expect_download() as download:
            button(init, "Exportar backup JSON").click()
        exported = Path(download.value.path()).read_bytes()
        assert json.loads(exported) == state(init)
        button(init, "Importar backup JSON ou ZIP").click()
        dialog = init.get_by_role("dialog")
        dialog.get_by_label("Selecionar arquivo JSON ou ZIP").set_input_files({
             "name": "pessoal.json", "mimeType": "application/json",
             "buffer": subprocess.check_output(["node", "--input-type=module", "-e",
                 "import {empty} from './src/finance/model.ts';console.log(JSON.stringify(empty()));"], cwd=ROOT),
        })
        expect(dialog.get_by_text("Este backup pertence a outro perfil do Finly.", exact=False)).to_be_visible()
        assert init.evaluate("localStorage.getItem('finly-v2')") == personal
        assert init.evaluate("localStorage.getItem('saldoclaro-v1')") == "legado-sintetico-intacto"
        assert init.evaluate("localStorage.getItem('finly-react-theme')") == "light"
        assert init.evaluate("localStorage.getItem('finly-notifications-v1')") == '{"personal":true}'
        assert init.evaluate("localStorage.getItem('finly-backup-recovery-v1')") == '{"personal":true}'
        assert init.evaluate("!openedDb.includes('finly-receipts')")
        return exported


def stable(browser, origin, exported):
    with browser.new_context() as context:
        page = after_notification_setup(context.new_page())
        go(page, "porquinho", origin)
        expect(page.get_by_text("Cadastre um porquinho", exact=False)).to_be_visible()
        assert state(page) is None
        raw = page.evaluate("JSON.parse(localStorage.getItem('finly-v2'))")
        assert raw["transactions"] == [] and "entryLedger" not in raw
        go(page, "configuracoes/backup", origin)
        button(page, "Importar backup JSON ou ZIP").click()
        modal = page.get_by_role("dialog")
        modal.get_by_label("Selecionar arquivo JSON ou ZIP").set_input_files({
            "name": "experimental.json", "mimeType": "application/json", "buffer": exported,
        })
        expect(modal.get_by_text("Este backup pertence a outro perfil do Finly.", exact=False)).to_be_visible()


def matrix(browser):
    for width, height in [(1440, 900), (768, 1024), (390, 844)]:
        for theme in ["graphite", "dark", "light"]:
            with browser.new_context(viewport={"width": width, "height": height}, reduced_motion="reduce", timezone_id="UTC") as context:
                prepare(context, theme)
                page = page_for(context)
                go(page, "porquinho")
                expect(page.get_by_test_id("pig-item")).to_have_count(3)
                expect(page.locator("html")).to_have_attribute("data-theme", theme)
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                if (width, theme) in [(1440, "graphite"), (768, "dark"), (390, "light")]:
                    capture(page, f"porquinho-{width}-{theme}")
                    page.evaluate((ROOT / "node_modules/axe-core/axe.min.js").read_text())
                    failures = page.evaluate("async () => (await axe.run(document.querySelector('.pig-page'))).violations")
                    assert not failures, [(row["id"], [node["target"] for node in row["nodes"]]) for row in failures]
                    if width == 1440:
                        for view in ["visao-geral", "lancamentos", "planejamentos", "fatura", "calendario"]:
                            go(page, view)
                            capture(page, view)
                        button(page, "Notificações").click()
                        expect(page.get_by_role("dialog", name="Notificações")).to_be_visible()
                        capture(page, "notificacoes")


def serve(root, port=0):
    server = ThreadingHTTPServer(("127.0.0.1", port), partial(PagesHandler, directory=root))
    Thread(target=server.serve_forever, daemon=True).start()
    return server


def main():
    assert not (LAB / "legacy").exists()
    lab, baseline, wrong = serve(LAB, 4174), serve(ROOT / "dist"), serve(LAB)
    try:
        with sync_playwright() as p:
            executable = Path("/usr/bin/chromium")
            browser = p.chromium.launch(executable_path=str(executable) if executable.exists() else None)
            result = financial_browser(browser)
            stable(browser, f"http://127.0.0.1:{baseline.server_port}", result)
            with browser.new_context() as context:
                invalid = context.new_page()
                invalid.goto(f"http://127.0.0.1:{wrong.server_port}")
                expect(invalid.get_by_role("alert")).to_contain_text("origem de testes configurada")
                assert invalid.evaluate("localStorage.length") == 0
            matrix(browser)
            if os.environ.get("FINLY_34D_LIVE"):
                with browser.new_context() as context:
                    prepare(context, mocked=False)
                    page = page_for(context)
                    go(page, "porquinho")
                    button(page, "Simular e comparar").click()
                    refresh = page.get_by_role("button", name="Atualizar CDI")
                    expect(refresh).to_be_enabled(timeout=15000)
                    print("SGS ao vivo:", refresh.inner_text())
            browser.close()
    finally:
        for server in (lab, baseline, wrong):
            server.shutdown()
            server.server_close()
    print("PASS: seed estável/experimental, isolamento, concorrência, edição, exclusão, backup, widget, eventos, alertas e nove combinações visuais")


if __name__ == "__main__":
    main()
