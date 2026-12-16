"""UX U1: avisos de exclusão e de planejamento, saldo negativo em destaque e barra do orçamento por faixa. Dados sintéticos."""
import json
import re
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
NOW = datetime(2026, 12, 7, 15, tzinfo=timezone.utc)


def fixture():
    return json.loads(subprocess.check_output(["node", "--input-type=module", "-e",
        "import {syntheticLedgerState} from './tests/fixtures/entry-ledger.mjs';const s=syntheticLedgerState();"
        "const e=s.entryLedger.operations.find(o=>o.id==='e');"
        "s.entryLedger.operations.push({...e,id:'free',description:'Despesa avulsa'});console.log(JSON.stringify(s));"],
        cwd=ROOT, text=True))


def open_page(browser, url, data, path):
    context = browser.new_context(locale="pt-BR", timezone_id="America/Sao_Paulo", viewport={"width": 1440, "height": 1000})
    context.add_init_script(f"if(!localStorage.getItem('finly-v2')) localStorage.setItem('finly-v2',{json.dumps(json.dumps(data))});")
    page = after_notification_setup(context.new_page())
    page.clock.set_fixed_time(NOW)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(url + path)
    return context, page, errors


def cents(text):
    digits = re.sub(r"[^0-9,-]", "", text).replace(",", ".")
    return round(float(digits) * 100)


def bar_class(page):
    return page.get_by_role("progressbar", name="Comprometimento do orçamento").locator("div div").get_attribute("class")


def main():
    base = fixture()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=ROOT / "dist"))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as p:
            executable = Path("/usr/bin/chromium")
            browser = p.chromium.launch(executable_path=str(executable) if executable.exists() else None)

            # Excluir pelo menu da linha mostra aviso.
            context, page, errors = open_page(browser, url, base, "/#/lancamentos?competencia=2026-11")
            row = page.locator('.entry-row[data-entry-id="free"]')
            expect(row).to_be_visible()
            row.locator("summary").click()
            row.get_by_role("button", name="Excluir lançamento", exact=True).click()
            confirm_app(page, contains="Despesa avulsa")
            expect(row).to_have_count(0)
            expect(page.locator(".success-toast").filter(has_text="Lançamento excluído: Despesa avulsa.")).to_have_count(1)

            # Meta criada e aporte confirmado mostram aviso.
            page.goto(url + "/#/planejamentos?competencia=2026-11")
            page.get_by_role("button", name="Novo planejamento", exact=True).click()
            form = page.locator(".planning-form")
            form.get_by_label("Nome do objetivo").fill("Meta sintética U1")
            form.get_by_label("Preço estimado", exact=True).fill("100,00")
            form.get_by_role("button", name="Salvar planejamento", exact=True).click()
            expect(page.locator(".success-toast").filter(has_text="Meta criada.")).to_have_count(1)
            goal = page.get_by_role("article").filter(has_text="Meta sintética U1")
            goal.get_by_role("button", name="Gerenciar cofrinho", exact=True).click()
            movement = page.locator("form.planning-form")
            movement.get_by_label("Valor do aporte ou retirada", exact=True).fill("12,34")
            movement.get_by_label("Confirmo que esta movimentação realmente ocorreu").check()
            movement.get_by_role("button", name="Confirmar movimentação", exact=True).click()
            expect(page.locator(".success-toast").filter(has_text="Aporte de R$")).to_have_count(1)
            expect(page.locator(".success-toast").filter(has_text="12,34 registrado.")).to_have_count(1)
            assert not errors, errors
            context.close()

            # Base: lê receita e comprometimento exibidos para montar os cenários.
            context, page, errors = open_page(browser, url, base, "/#/visao-geral?competencia=2026-11")
            commitment = cents(page.locator(".budget-amount strong").inner_text())
            revenue = cents(page.locator(".home-balance > strong").inner_text()) + commitment
            assert revenue > 0 and commitment < revenue * 0.8, (revenue, commitment)
            expect(page.locator(".home-balance > strong")).to_have_class(re.compile("tone-positive"))
            assert "--primary" in bar_class(page), bar_class(page)
            assert not errors, errors
            context.close()
            cushion = base["settings"]["cushion"]

            # Comprometimento acima da receita: saldo negativo na cor de alerta e barra em vermelho.
            low = json.loads(json.dumps(base))
            low["settings"]["cushion"] = cushion + revenue
            context, page, errors = open_page(browser, url, low, "/#/visao-geral?competencia=2026-11")
            balance = page.locator(".home-balance > strong")
            expect(balance).to_have_class(re.compile("home-negative"))
            destructive = page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--destructive').trim()")
            color = balance.evaluate("(node) => getComputedStyle(node).color")
            probe = page.evaluate("(value) => { const n = document.createElement('i'); n.style.color = value; document.body.append(n); const c = getComputedStyle(n).color; n.remove(); return c; }", destructive)
            assert color == probe, (color, probe)
            assert "--destructive" in bar_class(page), bar_class(page)
            assert not errors, errors
            context.close()

            # Comprometimento em 90% da receita: barra em amarelo, saldo ainda positivo.
            near = json.loads(json.dumps(base))
            near["settings"]["cushion"] = cushion + round(revenue * 0.9) - commitment
            context, page, errors = open_page(browser, url, near, "/#/visao-geral?competencia=2026-11")
            expect(page.get_by_role("progressbar", name="Comprometimento do orçamento")).to_be_visible()
            assert "--warning" in bar_class(page), bar_class(page)
            expect(page.locator(".home-balance > strong")).to_have_class(re.compile("tone-positive"))
            assert not errors, errors
            context.close()
            browser.close()
    finally:
        server.shutdown()
    print("PASS UX U1: aviso ao excluir pela lista, ao criar meta e ao registrar aporte; saldo negativo na cor de alerta; barra do orçamento muda acima de 80% e de 100%.")


if __name__ == "__main__":
    main()
