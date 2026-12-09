"""Exercise the installment payment controls on the production build."""
from notification_test_helpers import after_notification_setup
from date_picker_helpers import date_panel, select_date
from backup_helpers import restore_backup
from datetime import datetime, timezone
import functools
import json
import subprocess
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from pages_headers import PagesHandler

ROOT = Path(__file__).resolve().parents[1]
raw = subprocess.check_output(
    ["node", "--input-type=module", "-e",
     "import {syntheticCreditState} from './tests/fixtures/credit-ledger.mjs';"
     "console.log(JSON.stringify(syntheticCreditState()))"],
    cwd=ROOT, text=True,
).strip()
server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(PagesHandler, directory=ROOT / "dist"))
threading.Thread(target=server.serve_forever, daemon=True).start()

try:
    with sync_playwright() as automation:
        chromium = Path("/usr/bin/chromium")
        browser = automation.chromium.launch(executable_path=str(chromium) if chromium.exists() else None)
        context = browser.new_context(viewport={"width": 390, "height": 844}, reduced_motion="reduce", locale="pt-BR")
        context.add_init_script(f"if(!localStorage.getItem('finly-v2'))localStorage.setItem('finly-v2',{json.dumps(raw)});")
        page = after_notification_setup(context.new_page())
        page.clock.set_fixed_time(datetime(2026, 11, 25, 12, tzinfo=timezone.utc))
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(f"http://127.0.0.1:{server.server_port}/#/parcelas?competencia=2026-11")

        def ledger():
            return json.loads(page.evaluate("localStorage.getItem('finly-v2')"))["entryLedger"]

        initial = ledger()
        card = page.locator(".contract-card").filter(has_text="Contrato sintético com centavos")
        card.get_by_text("Ver parcelas e detalhes", exact=True).click()
        card.get_by_role("button", name="Pagar parcela", exact=True).first.press("Enter")
        dialog = page.get_by_role("dialog", name="Registrar pagamento de parcelas")
        date = dialog.get_by_label("Data efetiva do pagamento")
        date.click()
        panel = date_panel(date)
        expect(panel.get_by_role("button", name="26/11/2026", exact=True)).to_be_disabled()
        expect(panel.get_by_role("button", name="Próximo mês", exact=True)).to_be_disabled()
        expect(panel.get_by_role("button", name="Limpar", exact=True)).to_have_count(0)
        page.keyboard.press("Escape")
        expect(date).to_be_focused()
        select_date(date, "2026-11-20")
        dialog.get_by_label("Conta utilizada").select_option("cash-a")
        dialog.get_by_label("Valor pago da parcela 1", exact=True).fill("1000")
        initial_raw = page.evaluate("localStorage.getItem('finly-v2')")
        page.evaluate("""() => {
            const set = Storage.prototype.setItem;
            Storage.prototype.setItem = function(key, value) {
                if (key === 'finly-v2') throw new DOMException('quota', 'QuotaExceededError');
                set.call(this, key, value);
            };
            window.restoreFinanceWrites = () => { Storage.prototype.setItem = set; };
        }""")
        dialog.get_by_role("button", name="Confirmar pagamento").click()
        expect(dialog.get_by_role("alert")).to_contain_text("Não foi possível salvar")
        assert page.evaluate("localStorage.getItem('finly-v2')") == initial_raw
        page.evaluate("window.restoreFinanceWrites()")
        dialog.get_by_role("button", name="Confirmar pagamento").click()
        expect(dialog).to_be_hidden()
        expect(card.get_by_role("cell", name="Situação: Parcial", exact=True)).to_be_visible()
        assert ledger()["invoicePayments"][-1]["allocations"][0]["amountCents"] == 1000

        card.get_by_label("Selecionar parcela 2").check()
        card.get_by_label("Selecionar parcela 3").check()
        card.get_by_role("button", name="Pagar parcelas selecionadas").click()
        select_date(dialog.get_by_label("Data efetiva do pagamento"), "2026-11-20")
        dialog.get_by_label("Conta utilizada").select_option("cash-a")
        dialog.get_by_label("Antecipação efetivada").check()
        for theme in ("graphite", "dark", "light"):
            page.evaluate("(theme) => document.documentElement.dataset.theme = theme", theme)
            assert dialog.evaluate("element => element.scrollWidth <= element.clientWidth + 1")
        page.screenshot(path="/tmp/finly-aj011-mobile.png")
        page.set_viewport_size({"width": 1440, "height": 900})
        page.evaluate("document.documentElement.dataset.theme = 'graphite'")
        assert dialog.evaluate("element => element.scrollWidth <= element.clientWidth + 1")
        page.screenshot(path="/tmp/finly-aj011-desktop.png")
        page.set_viewport_size({"width": 390, "height": 844})
        dialog.get_by_role("button", name="Confirmar pagamento").click()
        expect(dialog).to_be_hidden()
        expect(card.get_by_text("2 de 3 parcelas pagas")).to_be_visible()
        assert len(ledger()["invoicePayments"]) == len(initial["invoicePayments"]) + 3
        assert all(payment["advance"] for payment in ledger()["invoicePayments"][-2:])

        card.get_by_role("button", name="Estornar pagamento").first.click()
        reversal = page.get_by_role("dialog", name="Estornar pagamento")
        select_date(reversal.get_by_label("Data efetiva do estorno"), "2026-11-21")
        reversal.get_by_role("button", name="Confirmar estorno").click()
        expect(reversal).to_be_hidden()
        assert ledger()["invoicePayments"][-1]["reversesId"]
        assert ledger()["settlements"] == initial["settlements"]

        page.get_by_role("button", name="Modo privacidade").click()
        card.get_by_role("button", name="Pagar parcela", exact=True).first.click()
        expect(dialog.get_by_role("button", name="Revelar valor")).to_be_visible()
        expect(dialog.get_by_label("Valor pago da parcela 1", exact=True)).to_have_count(0)
        cancel = dialog.get_by_role("button", name="Cancelar")
        cancel.press("Escape")
        expect(dialog).to_be_hidden()
        expect(card.get_by_role("button", name="Pagar parcela", exact=True).first).to_be_focused()
        page.get_by_role("button", name="Modo privacidade").click()

        # Both tabs prepare the same remaining payment before the shared lock is released.
        other = after_notification_setup(context.new_page())
        other.clock.set_fixed_time(datetime(2026, 11, 25, 12, tzinfo=timezone.utc))
        other.on("pageerror", lambda error: errors.append(str(error)))
        other.goto(page.url)
        other_card = other.locator(".contract-card").filter(has_text="Contrato sintético com centavos")
        other_card.get_by_text("Ver parcelas e detalhes", exact=True).click()
        for tab, contract in ((page, card), (other, other_card)):
            contract.get_by_role("button", name="Pagar parcela", exact=True).first.click()
            payment_dialog = tab.get_by_role("dialog", name="Registrar pagamento de parcelas")
            select_date(payment_dialog.get_by_label("Data efetiva do pagamento"), "2026-11-22")
            payment_dialog.get_by_label("Conta utilizada").select_option("cash-a")
        page.evaluate("""() => new Promise(acquired => navigator.locks.request(
            'finly-receipts-write', () => new Promise(release => {
                window.releaseTestLock = release;
                acquired();
            })))""")
        snapshot = page.evaluate("localStorage.getItem('finly-v2')")
        before_race = json.loads(snapshot)
        for tab in (page, other):
            assert tab.evaluate("localStorage.getItem('finly-v2')") == snapshot
            tab.evaluate("""() => {
                const set = Storage.prototype.setItem;
                window.financeWrites = [];
                Storage.prototype.setItem = function(key, value) {
                    set.call(this, key, value);
                    if (key === 'finly-v2') financeWrites.push(value);
                };
            }""")
        # Keep the second renderer's read stale through both CAS checks. This reproduces
        # the cache lag without relying on CPU load or the timing of StorageEvent.
        other.evaluate("""raw => {
            const get = Storage.prototype.getItem;
            Storage.prototype.getItem = function(key) {
                return key === 'finly-v2' ? raw : get.call(this, key);
            };
            window.restoreFinanceReads = () => { Storage.prototype.getItem = get; };
        }""", snapshot)
        pending_writes = """async count => (await navigator.locks.query()).pending
            .filter(lock => lock.name === 'finly-receipts-write').length === count"""
        dialog.get_by_role("button", name="Confirmar pagamento").press("Enter")
        page.wait_for_function(pending_writes, arg=1)
        other_dialog = other.get_by_role("dialog", name="Registrar pagamento de parcelas")
        other_dialog.get_by_role("button", name="Confirmar pagamento").press("Enter")
        page.wait_for_function(pending_writes, arg=2)
        assert page.evaluate("localStorage.getItem('finly-v2')") == snapshot
        page.evaluate("window.releaseTestLock()")
        expect(dialog).to_be_hidden()
        expect(other_dialog.get_by_role("alert")).to_contain_text("mudaram em outra aba")
        expect(other_dialog.get_by_label("Conta utilizada")).to_have_value("cash-a")
        other.evaluate("window.restoreFinanceReads()")
        writes = page.evaluate("window.financeWrites")
        assert len(writes) == 1 and other.evaluate("window.financeWrites") == []
        winner = writes[0]
        other.wait_for_function("raw => localStorage.getItem('finly-v2') === raw", arg=winner)
        assert page.evaluate("localStorage.getItem('finly-v2')") == winner
        saved = json.loads(winner)
        assert saved["revision"] == before_race["revision"] + 1
        old_payments = before_race["entryLedger"]["invoicePayments"]
        payments = saved["entryLedger"]["invoicePayments"]
        assert payments[:-1] == old_payments
        payment = payments[-1]
        assert payment["amountCents"] == 3333 and payment["accountId"] == "cash-a"
        assert payment["date"] == "2026-11-22" and payment["allocations"][0]["amountCents"] == 3333
        assert saved["entryLedger"]["settlements"] == before_race["entryLedger"]["settlements"]

        # An explicit restore can make a consumed snapshot current again.
        other.close()
        installments_url = page.url
        page.goto(f"http://127.0.0.1:{server.server_port}/#/configuracoes/backup")
        restore_backup(page, snapshot)
        assert json.loads(page.evaluate("localStorage.getItem('finly-v2')")) == before_race
        page.goto(installments_url)
        card.get_by_text("Ver parcelas e detalhes", exact=True).click()
        card.get_by_role("button", name="Pagar parcela", exact=True).first.click()
        select_date(dialog.get_by_label("Data efetiva do pagamento"), "2026-11-22")
        dialog.get_by_label("Conta utilizada").select_option("cash-a")
        dialog.get_by_role("button", name="Confirmar pagamento").click()
        expect(dialog).to_be_hidden()
        restored_payments = ledger()["invoicePayments"]
        assert restored_payments[:-1] == old_payments
        assert restored_payments[-1]["amountCents"] == 3333
        assert restored_payments[-1]["id"] != payment["id"]
        assert not errors, errors
        browser.close()
finally:
    server.shutdown()
    server.server_close()
print("PASS: parcela parcial, lote, antecipação, estorno, teclado, privacidade, três temas e uma única gravação sob leitura concorrente atrasada")
