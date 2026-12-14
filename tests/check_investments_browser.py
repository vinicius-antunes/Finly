"""Investimentos on the production build, with synthetic records only."""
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
FIXED_DATE = datetime(2026, 12, 7, 15, tzinfo=timezone.utc)
ROUTE = "/#/investimentos?competencia=2026-12"


def button(scope, name):
    return scope.get_by_role("button", name=name, exact=True)


def state(page):
    return page.evaluate("JSON.parse(localStorage.getItem('finly-v2'))")


def open_page(context, url, fixture):
    context.add_init_script(f"if(!localStorage.getItem('finly-v2')) localStorage.setItem('finly-v2',{json.dumps(json.dumps(fixture))});")
    page = after_notification_setup(context.new_page())
    page.clock.set_fixed_time(FIXED_DATE)
    page.goto(url + ROUTE)
    expect(page.get_by_role("heading", name="Investimentos", exact=True)).to_be_visible()
    return page


def movement(page, kind, cents, account="cash-a", tax=None):
    button(page, "Aplicar" if kind == "deposit" else "Resgatar").click()
    modal = page.get_by_role("dialog", name="Aplicar" if kind == "deposit" else "Resgatar")
    if tax:
        modal.get_by_label("Houve imposto ou taxa no resgate").check()
        modal.get_by_label("Valor bruto do resgate", exact=True).fill(str(cents))
        modal.get_by_label("Imposto retido", exact=True).fill(str(tax))
    else:
        modal.get_by_label("Valor", exact=True).fill(str(cents))
    modal.get_by_label("Conta de origem" if kind == "deposit" else "Conta de destino").select_option(account)
    button(modal, "Conferir").click()
    expect(modal.get_by_text("Não conta como receita nem despesa.")).to_be_visible()
    button(modal, "Confirmar").click()
    expect(modal).to_be_hidden()


def main():
    fixture = json.loads(subprocess.check_output(["node", "--input-type=module", "-e",
        "import {syntheticLedgerState} from './tests/fixtures/entry-ledger.mjs';console.log(JSON.stringify(syntheticLedgerState()));"],
        cwd=ROOT, text=True))
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=ROOT / "dist"))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as p:
            executable = Path("/usr/bin/chromium")
            browser = p.chromium.launch(executable_path=str(executable) if executable.exists() else None)
            context = browser.new_context(locale="pt-BR", timezone_id="America/Sao_Paulo", viewport={"width": 1440, "height": 1000})
            page = open_page(context, url, fixture)
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))

            # Sidebar item right below Porquinho.
            names = page.locator("a[aria-label]").evaluate_all("links => links.map(link => link.getAttribute('aria-label'))")
            assert names.index("Investimentos") == names.index("Porquinho") + 1, names
            expect(page.get_by_text("Cadastre um investimento", exact=False)).to_be_visible()

            before = state(page)
            button(page, "Novo investimento").click()
            modal = page.get_by_role("dialog", name="Novo investimento")
            modal.get_by_label("Nome", exact=True).fill("CDB sintético")
            modal.get_by_label("Instituição financeira", exact=True).fill("Banco sintético")
            modal.get_by_label("Produto").select_option("cdb")
            modal.get_by_label("Percentual do CDI", exact=True).fill("102")
            button(modal, "Salvar").click()
            expect(modal).to_be_hidden()
            saved = state(page)["investments"]["items"][0]
            assert saved["product"] == "cdb" and saved["index"] == {"kind": "cdi", "percent": 102}
            assert saved["tax"] == "ir-regressivo" and saved["startDate"] == "2026-12-07"
            expect(page.get_by_test_id("investment-item")).to_have_count(1)

            button(page, "Ver histórico").click()
            movement(page, "deposit", 100000)
            expect(page.get_by_test_id("investments-total")).to_have_text("R$ 1.000,00")
            expect(page.get_by_text("Sem extrato · valor aplicado", exact=False)).to_be_visible()

            button(page, "Registrar saldo do extrato").click()
            modal = page.get_by_role("dialog", name="Registrar saldo do extrato")
            modal.get_by_label("Saldo informado pela instituição", exact=True).fill("101234")
            button(modal, "Salvar").click()
            expect(modal).to_be_hidden()
            expect(page.get_by_test_id("investments-total")).to_have_text("R$ 1.012,34")
            expect(page.get_by_text("Extrato de 07/12/2026", exact=False)).to_be_visible()

            movement(page, "withdrawal", 50000, tax=300)
            expect(page.get_by_test_id("investments-total")).to_have_text("R$ 512,34")
            after = state(page)
            # Account leg: -1.000,00 + 497,00; ledger operations untouched (no income or expense created).
            assert after["entryLedger"]["operations"] == before["entryLedger"]["operations"]
            rows = after["investments"]["items"][0]["movements"]
            assert [r["kind"] for r in rows] == ["deposit", "withdrawal"] and rows[1]["withholding"]["taxCents"] == 300

            # Withdrawal above the informed balance is refused.
            button(page, "Resgatar").click()
            modal = page.get_by_role("dialog", name="Resgatar")
            modal.get_by_label("Valor", exact=True).fill("99999999")
            modal.get_by_label("Conta de destino").select_option("cash-a")
            button(modal, "Conferir").click()
            button(modal, "Confirmar").click()
            expect(modal.get_by_role("alert")).to_contain_text("maior que o saldo")
            button(modal, "Voltar à edição").click()
            button(modal, "Cancelar").click()

            if shots := __import__("os").environ.get("FINLY_INVESTMENTS_EVIDENCE"):
                page.screenshot(path=shots + "/desktop.png", full_page=True)
            # Reload keeps everything.
            page.reload()
            expect(page.get_by_test_id("investments-total")).to_have_text("R$ 512,34")
            assert not errors, errors

            # Mobile layout: page usable without horizontal overflow.
            mobile = browser.new_context(locale="pt-BR", timezone_id="America/Sao_Paulo", viewport={"width": 390, "height": 844})
            phone = open_page(mobile, url, fixture)
            expect(button(phone, "Novo investimento")).to_be_visible()
            width = phone.evaluate("document.documentElement.scrollWidth")
            if shots:
                phone.screenshot(path=shots + "/mobile.png", full_page=True)
            assert width <= 390, width
            browser.close()
    finally:
        server.shutdown()
    print("PASS Investimentos: barra lateral, cadastro, aplicação, extrato, resgate com IR, recusa acima do saldo e celular.")


if __name__ == "__main__":
    main()
