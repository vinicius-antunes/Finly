"""Exclusão rápida no menu da linha e aviso de data travada na edição de compra no cartão. Dados sintéticos."""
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


def state(page):
    return page.evaluate("JSON.parse(localStorage.getItem('finly-v2'))")


def menu(page, entry_id):
    row = page.locator(f'.entry-row[data-entry-id="{entry_id}"]')
    row.locator("summary").click()
    return row


def main():
    fixture = json.loads(subprocess.check_output(["node", "--input-type=module", "-e",
        "import {syntheticLedgerState} from './tests/fixtures/entry-ledger.mjs';const s=syntheticLedgerState();"
        "const e=s.entryLedger.operations.find(o=>o.id==='e');"
        "s.entryLedger.operations.push({...e,id:'free',description:'Despesa avulsa'});console.log(JSON.stringify(s));"],
        cwd=ROOT, text=True))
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
            page.goto(url + "/#/lancamentos?competencia=2026-11")
            expect(page.locator('.entry-row[data-entry-id="free"]')).to_be_visible()

            # Record with links keeps the protected flow.
            linked = menu(page, "e")
            expect(linked.get_by_role("button", name="Cancelar / regularizar obrigação")).to_be_visible()
            page.keyboard.press("Escape")

            # Dismissed confirmation keeps the record.
            menu(page, "free").get_by_role("button", name="Excluir lançamento", exact=True).click()
            confirm_app(page, accept=False)
            expect(page.locator('.entry-row[data-entry-id="free"]')).to_be_visible()
            assert any(o["id"] == "free" for o in state(page)["entryLedger"]["operations"])

            # Accepted confirmation deletes it at once, without opening the form.
            menu(page, "free").get_by_role("button", name="Excluir lançamento", exact=True).click()
            messages = [confirm_app(page)]
            expect(page.locator('.entry-row[data-entry-id="free"]')).to_have_count(0)
            assert "desfazer" in messages[0], messages
            assert not any(o["id"] == "free" for o in state(page)["entryLedger"]["operations"])
            expect(page.get_by_role("dialog")).to_have_count(0)

            # U7: "Desfazer" no aviso regrava o lançamento igual, na mesma posição, como nova gravação.
            before = state(page)
            toast = page.locator(".success-toast").filter(has_text="Lançamento excluído: Despesa avulsa.")
            toast.get_by_role("button", name="Desfazer", exact=True).click()
            expect(page.locator('.entry-row[data-entry-id="free"]')).to_be_visible()
            expect(page.locator(".success-toast").filter(has_text="Lançamento restaurado: Despesa avulsa.")).to_be_visible()
            after = state(page)
            assert after["revision"] == before["revision"] + 1, (before["revision"], after["revision"])
            assert after["entryLedger"]["operations"] == fixture["entryLedger"]["operations"]
            # Desfazer de novo não duplica: o botão some com o aviso.
            expect(toast).to_have_count(0)

            # Exclui outra vez e deixa o aviso passar: segue excluído.
            menu(page, "free").get_by_role("button", name="Excluir lançamento", exact=True).click()
            confirm_app(page)
            expect(page.locator('.entry-row[data-entry-id="free"]')).to_have_count(0)

            # Editing a card purchase explains that the purchase date stays.
            page.locator('.entry-row[data-entry-id="c"]').get_by_role("button", name="Editar").click()
            expect(page.get_by_text("A data da compra não muda na edição.", exact=False)).to_be_visible()
            assert not errors, errors

            # Card purchase: one "Excluir compra" button cancels the whole purchase, kept as history.
            credit = json.loads(subprocess.check_output(["node", "--input-type=module", "-e",
                "import {syntheticCreditState} from './tests/fixtures/credit-ledger.mjs';console.log(JSON.stringify(syntheticCreditState()));"],
                cwd=ROOT, text=True))
            part = credit["entryLedger"]["purchases"][0]["installmentIds"][0]
            other = browser.new_context(locale="pt-BR", timezone_id="America/Sao_Paulo", viewport={"width": 1440, "height": 1000})
            other.add_init_script(f"if(!localStorage.getItem('finly-v2')) localStorage.setItem('finly-v2',{json.dumps(json.dumps(credit))});")
            card = after_notification_setup(other.new_page())
            card.clock.set_fixed_time(datetime(2026, 12, 7, 15, tzinfo=timezone.utc))
            card.goto(url + "/#/lancamentos?competencia=2026-11")
            card.locator(f'.entry-row[data-entry-id="{part}"]').get_by_role("button", name="Editar").click()
            dialog = card.get_by_role("dialog")
            dialog.get_by_text("Excluir", exact=True).click()
            expect(dialog.get_by_text("Exclui a compra inteira (3 parcelas)", exact=False)).to_be_visible()
            dialog.get_by_role("button", name="Excluir compra", exact=True).click()
            confirm_app(card)
            expect(dialog).to_be_hidden()
            saved = state(card)["entryLedger"]
            assert saved["purchases"][0]["cancelled"] is True
            assert all(o["cancelled"] for o in saved["operations"] if o["id"] in saved["purchases"][0]["installmentIds"])
            browser.close()
    finally:
        server.shutdown()
    print("PASS exclusão rápida: registro sem vínculos sai pelo menu com confirmação; com vínculos segue protegido; aviso de data na edição do cartão; Excluir compra cancela a compra inteira.")


if __name__ == "__main__":
    main()
