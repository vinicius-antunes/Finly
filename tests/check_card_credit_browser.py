"""Crédito na fatura (item 10B): Lançamentos, Fatura do cartão e Visão geral abatem o crédito. Dados sintéticos."""
import json
import subprocess
from datetime import datetime, timezone
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from confirm_helpers import confirm_app
from notification_test_helpers import after_notification_setup
from pages_headers import PagesHandler

ROOT = Path(__file__).resolve().parents[1]


def main():
    fixture = json.loads(subprocess.check_output(["node", "--input-type=module", "-e",
        "import {syntheticCreditState} from './tests/fixtures/credit-ledger.mjs';"
        "import {registerCardCredit} from './src/finance/entry-system/credit/credits.ts';"
        "const s=syntheticCreditState();s.entryLedger=registerCardCredit(s.entryLedger,{id:'estorno',cardId:'second-card',"
        "description:'Estorno loja',amountCents:1500,operationDate:'2026-11-20',period:'2026-12'});console.log(JSON.stringify(s));"],
        cwd=ROOT, text=True, stderr=subprocess.DEVNULL))
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=ROOT / "dist"))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as p:
            executable = Path("/usr/bin/chromium")
            browser = p.chromium.launch(executable_path=str(executable) if executable.exists() else None)
            context = browser.new_context(locale="pt-BR", timezone_id="America/Sao_Paulo", viewport={"width": 1440, "height": 1000})
            context.add_init_script(f"if(!localStorage.getItem('finly-v2')) localStorage.setItem('finly-v2',{json.dumps(json.dumps(fixture))});")
            page = after_notification_setup(context.new_page())
            page.clock.set_fixed_time(datetime(2026, 12, 7, 15, tzinfo=timezone.utc))
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))

            # Lançamentos: linha negativa, tipo próprio, sem "Editar" (corrige excluindo e lançando de novo).
            page.goto(url + "/#/lancamentos?competencia=2026-12")
            row = page.locator('.entry-row[data-entry-id="estorno"]')
            expect(row).to_contain_text("Crédito no cartão")
            expect(row).to_contain_text("-R$ 15,00")
            expect(row.get_by_role("button", name="Editar Estorno loja")).to_have_count(0)
            expect(page.get_by_text("Compras no cartão", exact=True).locator("..")).to_contain_text("R$ 18,33")

            # Tela Cartões: total já abatido e linha marcada como crédito.
            page.goto(url + "/#/fatura?competencia=2026-12&cartao=second-card")
            expect(page.locator(".cards-row").filter(has_text="Estorno loja").locator("strong")).to_have_text("-R$ 15,00")
            expect(page.locator("main")).to_contain_text("R$ 18,33")

            # Visão geral: fatura do mês com o crédito abatido.
            page.goto(url + "/#/visao-geral?competencia=2026-12")
            expect(page.get_by_text("Abrir fatura").locator("xpath=ancestor::*[contains(., 'Fatura do cartão')][1]")).to_contain_text("R$ 18,33")

            # Excluir o crédito pelo menu devolve o valor à fatura.
            page.goto(url + "/#/lancamentos?competencia=2026-12")
            row = page.locator('.entry-row[data-entry-id="estorno"]')
            row.locator("summary").click()
            row.get_by_role("button", name="Excluir lançamento", exact=True).click()
            confirm_app(page, accept=True)
            expect(row).to_have_count(0)
            expect(page.get_by_text("Compras no cartão", exact=True).locator("..")).to_contain_text("R$ 33,33")
            assert not errors, errors
        print("PASS crédito na fatura no navegador: Lançamentos, Fatura, Visão geral e exclusão.")
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
