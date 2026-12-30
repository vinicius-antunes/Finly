"""Help tips and visible fields of Referências financeiras on the production build."""
import json
import os
import subprocess
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from notification_test_helpers import after_notification_setup
from pages_headers import PagesHandler

ROOT = Path(__file__).resolve().parents[1]
SHOTS = os.environ.get("FINLY_SHOTS")
LABELS = ["Salário líquido", "Reserva protegida", "Margem de segurança", "Teto mensal de parcelas",
          "Incluir reembolsos previstos nas projeções"]


def fixture(script):
    return subprocess.check_output(["node", "--input-type=module", "-e", script], cwd=ROOT, text=True).strip()


def main():
    raw = fixture("import {syntheticLedgerState} from './tests/fixtures/entry-ledger.mjs';"
                  "const s=syntheticLedgerState();s.transactions=s.transactions.filter(x=>x.legacyKind!=='credit');"
                  "Object.assign(s.settings,{goal:123400,dueDay:17,cardLabel:'Cartão sintético'});"
                  "console.log(JSON.stringify(s))")
    legacy = (ROOT / "tests/fixtures/synthetic-backup-v2.json").read_text()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=ROOT / "dist"))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}/#/configuracoes/financeiro?competencia=2026-11"
    errors = []
    try:
        with sync_playwright() as pw:
            chromium = Path("/usr/bin/chromium")
            browser = pw.chromium.launch(executable_path=str(chromium) if chromium.exists() else None)

            def open_page(state, **options):
                context = browser.new_context(**options)
                context.set_default_timeout(8000)
                context.add_init_script(f"if (!localStorage.getItem('finly-v2')) localStorage.setItem('finly-v2', {json.dumps(state)});")
                page = after_notification_setup(context.new_page())
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.goto(url)
                expect(page.get_by_role("heading", name="Referências do mês")).to_be_visible()
                return page

            def tip(page):
                return page.locator(".help-tip-content")

            def help_of(page, label):
                return page.get_by_role("button", name="Ajuda: " + label, exact=True)

            def shot(page, name):
                if SHOTS:
                    page.wait_for_timeout(300)
                    page.screenshot(path=f"{SHOTS}/{name}.png")

            def settings(page):
                return json.loads(page.evaluate("localStorage.getItem('finly-v2')"))["settings"]

            # Computer: mouse over opens, a click does not close, leaving closes.
            pc = open_page(raw, viewport={"width": 1440, "height": 900})
            form = pc.locator(".settings-references")
            expect(form.locator(".finance-field")).to_have_count(5)
            for label in LABELS:
                expect(form.get_by_label(label, exact=True)).to_be_visible()
                # A person keeps moving the mouse; one single move can land while the page is still settling.
                for _ in range(5):
                    help_of(pc, label).hover()
                    try:
                        expect(tip(pc)).to_have_count(1, timeout=1000)
                        break
                    except AssertionError:
                        pc.mouse.move(5, 5)
                expect(tip(pc)).to_have_count(1)
                expect(tip(pc)).to_be_visible()
                expect(help_of(pc, label)).to_have_accessible_description(pc.locator("[role=tooltip]").first.text_content())
                help_of(pc, label).click()
                expect(tip(pc)).to_be_visible()
                if label == "Margem de segurança":
                    expect(tip(pc)).to_contain_text("folga para imprevistos")
                    shot(pc, "pc")
                pc.mouse.move(1000, 60, steps=8)  # longe do menu lateral, que abre com o mouse
                expect(tip(pc)).to_have_count(0)
            # Keyboard: focus opens, Escape closes.
            form.get_by_label("Salário líquido", exact=True).focus()
            pc.keyboard.press("Shift+Tab")
            expect(help_of(pc, "Salário líquido")).to_be_focused()
            expect(tip(pc)).to_be_visible()
            pc.keyboard.press("Escape")
            expect(tip(pc)).to_have_count(0)
            # Hidden fields keep what was saved; help buttons never submit the form.
            assert settings(pc)["cushion"] != 20000
            form.get_by_label("Margem de segurança", exact=True).fill("20000")
            pc.get_by_role("button", name="Salvar", exact=True).click()
            pc.wait_for_function("() => JSON.parse(localStorage.getItem('finly-v2')).settings.cushion === 20000")
            saved = settings(pc)
            assert (saved["goal"], saved["dueDay"], saved["cardLabel"]) == (123400, 17, "Cartão sintético"), saved
            # The settings search focuses the field, not its help button.
            pc.locator(".settings-back").click()
            pc.get_by_role("searchbox", name="Buscar nas configurações").fill("margem pessoal")
            pc.keyboard.press("Enter")
            expect(form.get_by_label("Margem de segurança", exact=True)).to_be_focused()

            # Phone: tap opens, second tap closes, tap elsewhere closes, one at a time.
            for theme in ("graphite", "dark", "light"):
                phone = open_page(raw, viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True, device_scale_factor=2)
                phone.evaluate("theme => document.documentElement.dataset.theme = theme", theme)
                for label in LABELS:
                    button = help_of(phone, label)
                    button.scroll_into_view_if_needed()
                    button.tap()
                    expect(tip(phone)).to_be_visible()
                    phone.wait_for_timeout(250)
                    box = tip(phone).bounding_box()
                    assert box["x"] >= 0 and box["x"] + box["width"] <= 390, (label, box)
                    if label == "Teto mensal de parcelas":
                        shot(phone, "celular-" + theme)
                    button.tap()
                    expect(tip(phone)).to_have_count(0)
                help_of(phone, LABELS[0]).tap()
                expect(tip(phone)).to_contain_text("Quanto você recebe")
                help_of(phone, LABELS[1]).tap()
                expect(tip(phone)).to_have_count(1)
                expect(tip(phone)).to_contain_text("Dinheiro guardado")
                phone.get_by_role("heading", name="Referências do mês").tap()
                expect(tip(phone)).to_have_count(0)
                assert phone.evaluate("document.documentElement.scrollWidth <= innerWidth")
                phone.evaluate((ROOT / "node_modules/axe-core/axe.min.js").read_text())
                found = phone.evaluate("async () => (await axe.run(document.querySelector('.settings-references'))).violations")
                assert not found, [(item["id"], [node["target"] for node in item["nodes"]]) for item in found]
                phone.context.close()

            # Card purchases in the old format still use the day and the name.
            old = open_page(legacy, viewport={"width": 1440, "height": 900})
            form = old.locator(".settings-references")
            expect(form.locator(".finance-field")).to_have_count(7)
            form.get_by_label("Dia de vencimento", exact=True).fill("12")
            form.get_by_label("Nome do cartão", exact=True).fill("Cartão antigo")
            old.get_by_role("button", name="Salvar", exact=True).click()
            old.wait_for_function("() => JSON.parse(localStorage.getItem('finly-v2')).settings.dueDay === 12")
            assert settings(old)["cardLabel"] == "Cartão antigo"
            assert not errors, errors
            browser.close()
    finally:
        server.shutdown()
    print("PASS: ajuda por mouse, teclado e toque; campos sem uso ocultos sem perder o que estava salvo")


if __name__ == "__main__":
    main()
