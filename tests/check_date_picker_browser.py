"""Date selection, keyboard and planning FormData on the production build."""
from notification_test_helpers import after_notification_setup
import json
import subprocess
from datetime import datetime, timezone
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from date_picker_helpers import date_panel, select_date
from pages_headers import PagesHandler

ROOT = Path(__file__).resolve().parents[1]


def main():
    raw = subprocess.check_output(
        ["node", "--input-type=module", "-e",
         "import {syntheticLedgerState} from './tests/fixtures/entry-ledger.mjs';"
         "console.log(JSON.stringify(syntheticLedgerState()))"],
        cwd=ROOT, text=True,
    ).strip()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=ROOT / "dist"))
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as pw:
            chromium = Path("/usr/bin/chromium")
            browser = pw.chromium.launch(executable_path=str(chromium) if chromium.exists() else None)
            for theme, width in (("graphite", 1440), ("dark", 768), ("light", 390)):
                context = browser.new_context(viewport={"width": width, "height": 844}, reduced_motion="reduce")
                context.add_init_script(
                    f"if (!localStorage.getItem('finly-v2')) localStorage.setItem('finly-v2', {json.dumps(raw)});"
                    f"localStorage.setItem('finly-react-theme', '{theme}');"
                )
                page = after_notification_setup(context.new_page())
                page.clock.set_fixed_time(datetime(2027, 12, 31, 12, tzinfo=timezone.utc))
                page.goto(origin + "/#/lancamentos?competencia=2027-12")
                page.get_by_role("button", name="Novo lançamento", exact=True).click()
                composer = page.locator(".entry-dialog")
                field = composer.get_by_label("Data da operação", exact=True)
                field.press("Enter")
                panel = date_panel(field)
                today = panel.get_by_role("button", name="31/12/2027", exact=True)
                expect(today).to_be_focused()
                expect(today).to_have_attribute("aria-current", "date")
                expect(today).to_have_attribute("aria-pressed", "true")
                expect(panel.get_by_role("button", name="Limpar", exact=True)).to_have_count(0)
                today.press("ArrowRight")
                january = panel.get_by_role("button", name="01/01/2028", exact=True)
                expect(january).to_be_focused()
                january.press("PageDown")
                february = panel.get_by_role("button", name="01/02/2028", exact=True)
                expect(february).to_be_focused()
                february.press("Shift+PageUp")
                expect(panel.get_by_role("button", name="29/02/2027", exact=True)).to_have_count(0)
                panel.get_by_role("button", name="Próximo ano", exact=True).click()
                leap = panel.get_by_role("button", name="29/02/2028", exact=True)
                expect(leap).to_be_visible()
                assert panel.evaluate("(node) => {const r=node.getBoundingClientRect(); return r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight}")
                page.evaluate((ROOT / "node_modules/axe-core/axe.min.js").read_text())
                violations = page.evaluate("async () => (await axe.run(document.querySelector('.date-picker:has(.date-panel:popover-open)'))).violations")
                assert not violations, [(v["id"], [n["target"] for n in v["nodes"]]) for v in violations]
                if width != 768:
                    page.screenshot(path=f"/tmp/finly-aj009-{theme}.png")
                leap.click()
                expect(field).to_contain_text("29/02/2028")
                expect(field).to_be_focused()
                expect(panel).to_be_hidden()
                expect(page.get_by_role("button", name="Restaurar rascunho de lançamento")).to_have_count(0)
                field.click()
                expect(leap).to_have_attribute("aria-pressed", "true")
                page.keyboard.press("Escape")
                expect(panel).to_be_hidden()
                expect(field).to_be_focused()
                expect(composer).to_be_visible()
                field.click()
                panel.get_by_role("button", name="Hoje", exact=True).click()
                expect(field).to_contain_text("31/12/2027")
                assert page.evaluate("localStorage.getItem('finly-v2')") == raw
                composer.get_by_role("button", name="Cancelar", exact=True).click()
                discard = page.get_by_role("button", name="Descartar alterações", exact=True)
                if discard.is_visible():
                    discard.click()
                expect(composer).to_be_hidden()
                page.goto(origin + "/#/planejamentos?competencia=2027-12")
                page.get_by_role("button", name="Novo planejamento", exact=True).click()
                form = page.locator(".planning-form")
                form.get_by_label("Nome do objetivo").fill("Meta sintética com data")
                form.get_by_label("Preço estimado", exact=True).fill("100,00")
                deadline = form.get_by_label("Data desejada", exact=True)
                select_date(deadline, "2028-02-29")
                assert form.evaluate("(node) => new FormData(node).get('deadline')") == "2028-02-29"
                select_date(deadline, "")
                assert form.evaluate("(node) => new FormData(node).get('deadline')") == ""
                select_date(deadline, "2028-02-29")
                form.get_by_role("button", name="Salvar planejamento", exact=True).click()
                state = json.loads(page.evaluate("localStorage.getItem('finly-v2')"))
                assert state["planning"]["goals"][-1]["deadline"] == "2028-02-29"
                goal = page.get_by_role("article").filter(has_text="Meta sintética com data")
                # O aviso "Meta criada." pausa com o mouse em cima (Sonner); fecha antes de clicar no que está atrás.
                page.locator(".success-toast").filter(has_text="Meta criada.").get_by_role("button", name="Fechar aviso").click()
                expect(page.locator(".success-toast")).to_have_count(0)
                goal.get_by_role("button", name="Gerenciar cofrinho", exact=True).click()
                movement = page.locator("form.planning-form")
                movement.get_by_label("Valor do aporte ou retirada", exact=True).fill("12,34")
                select_date(movement.get_by_label("Data", exact=True), "2027-12-28")
                assert movement.evaluate("(node) => new FormData(node).get('date')") == "2027-12-28"
                movement.get_by_label("Confirmo que esta movimentação realmente ocorreu").check()
                movement.get_by_role("button", name="Confirmar movimentação", exact=True).click()
                state = json.loads(page.evaluate("localStorage.getItem('finly-v2')"))
                saved = state["planning"]["goals"][-1]["movements"][-1]
                assert saved["date"] == "2027-12-28" and saved["delta"] == 1234
                assert state["entryLedger"] == json.loads(raw)["entryLedger"]
                context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
    print("PASS: data atual, ano bissexto, edição, limpeza, teclado, foco, modal, três temas e FormData")


if __name__ == "__main__":
    main()
