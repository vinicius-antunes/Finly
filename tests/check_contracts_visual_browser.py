"""Revisão de Parcelas, Recorrências e Reembolsos: à vista só no filtro, o que falta, receitas do mês e reembolso sem repetição. Dados sintéticos."""
import json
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
NOW = datetime(2026, 12, 18, 15, tzinfo=timezone.utc)
SEED = """import { buildSeed } from './src/experimental/seed.ts';
const s = buildSeed('2026-12-18');
const legacy = (id, description, status) => ({ id, description, amountCents: 1000, period: '2026-12', legacyKind: 'reimbursement',
  accountId: 'legacy-cash', category: 'Casa', owner: 'self', status, confirmed: true, note: '' });
s.transactions.push(legacy('old-open', 'Reembolso antigo aberto', 'planned'), legacy('old-done', 'Reembolso antigo recebido', 'received'));
console.log(JSON.stringify(s));"""


def main():
    data = json.dumps(subprocess.check_output(["node", "--input-type=module", "-e", SEED], cwd=ROOT, text=True,
                                              stderr=subprocess.DEVNULL).strip())
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=ROOT / "dist"))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as p:
            executable = Path("/usr/bin/chromium")
            browser = p.chromium.launch(executable_path=str(executable) if executable.exists() else None)
            for width, height in ((1440, 900), (390, 844)):
                context = browser.new_context(locale="pt-BR", timezone_id="America/Sao_Paulo", viewport={"width": width, "height": height})
                context.add_init_script(f"if(!localStorage.getItem('finly-v2')) localStorage.setItem('finly-v2',{data});")
                page = after_notification_setup(context.new_page())
                page.clock.set_fixed_time(NOW)
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                cards = page.locator(".contract-card")
                totals = page.locator(".contract-indicators strong")
                fits = lambda: page.evaluate("document.documentElement.scrollWidth<=innerWidth")

                page.goto(f"{url}/#/parcelas?competencia=2026-12")
                expect(cards).to_have_count(2)
                expect(page.locator(".workspace-top .breadcrumbs")).to_have_text("Finly" if width < 769 else "")
                expect(totals).to_have_text(["2", "4", re.compile(r"^R\$\s420,04$")])
                expect(cards.first.locator(".contract-summary")).to_have_text(re.compile(r"^2 de 3 pagas · Falta R\$\s98,52 · Próxima em dezembro de 2026$"))
                search, status = page.get_by_label("Pesquisar compra", exact=True).bounding_box(), page.get_by_label("Situação", exact=True).bounding_box()
                assert abs(search["y"] - status["y"]) < 6, (search, status)
                arrow = page.get_by_label("Situação", exact=True).evaluate("e => [getComputedStyle(e).appearance, getComputedStyle(e).backgroundImage.slice(0, 9)]")
                assert arrow == ["none", 'url("data'], arrow
                page.get_by_label("Situação", exact=True).select_option("single")
                expect(cards).to_have_count(9)
                expect(cards.locator(".contract-summary").filter(has_text="À vista")).to_have_count(9)
                expect(totals.nth(2)).to_have_text(re.compile("420,04"))
                assert fits()

                page.goto(f"{url}/#/recorrencias?competencia=2026-12")
                expect(cards).to_have_count(3)
                expect(totals).to_have_text(["3", re.compile("1.025,90"), re.compile("3.500,00")])
                salary = cards.filter(has_text="Salário mensal")
                expect(salary.locator("header strong")).to_have_text(re.compile(r"^\+ R\$\s3\.500,00$"))
                expect(salary.locator(".contract-summary b")).to_have_text("Próxima: 01/01/2027")
                assert fits()

                page.goto(f"{url}/#/reembolsos?competencia=2026-12")
                expect(cards).to_have_count(5)
                for name in ("Reembolso de ingresso", "Curso compartilhado", "Reembolso de transporte"):
                    expect(page.get_by_text(name, exact=True)).to_have_count(1)
                expect(totals).to_have_text([re.compile("390,00"), re.compile("290,00")])
                course = cards.filter(has_text="Curso compartilhado")
                expect(course.locator("header strong")).to_have_text(re.compile(r"^R\$\s180,00\s*de R\$\s300,00$"))
                course.get_by_text("Histórico", exact=True).click()
                history = course.locator("details").inner_text()
                assert "Recebimento" in history and not re.search(r"\bID\b|Obrigação", history), history
                expect(cards.filter(has_text="Reembolso de transporte").get_by_role("button")).to_have_text(["Ver recebimentos", "Editar", "Cancelar"])
                assert fits()
                # Registro antigo troca a situação no botão e muda de grupo; o do ledger abre a edição.
                old = cards.filter(has_text="Reembolso antigo aberto")
                expect(cards.filter(has_text="Reembolso antigo recebido").get_by_role("button", name="Desfazer recebimento")).to_be_visible()
                old.get_by_role("button", name="Marcar recebido").click()
                expect(old.get_by_role("button", name="Desfazer recebimento")).to_be_visible()
                expect(totals).to_have_text([re.compile("380,00"), re.compile("300,00")])
                before = page.evaluate("localStorage.getItem('finly-v2')")
                course.get_by_role("button", name="Registrar recebimento").click()
                expect(page.get_by_role("dialog").get_by_label("Descrição", exact=True)).to_have_value("Curso compartilhado")
                assert page.evaluate("localStorage.getItem('finly-v2')") == before
                assert not errors, errors
                context.close()
            browser.close()
        print("PASS: à vista só no filtro, o que falta, receitas do mês, reembolso sem repetição e ações antigas preservadas, PC e celular")
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
