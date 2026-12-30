"""Revisão da Visão geral: vencimentos na Atenção do mês, ordem no celular, valores do gráfico e do orçamento. Dados sintéticos."""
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
SEED = """
import { buildSeed } from './src/experimental/seed.ts';
const s = buildSeed('2026-12-18');
if (process.argv[1] === 'sem-vencimento') {
  delete s.entryLedger.cards.find(c => c.id === 'seed-card-b').dueDay;
  const ids = new Set(s.entryLedger.invoices.filter(i => i.cardId === 'seed-card-b').flatMap(i => i.installmentIds));
  for (const o of s.entryLedger.operations) if (ids.has(o.id)) delete o.dueDate;
}
console.log(JSON.stringify(s));
"""


def seed(variant=""):
    return json.dumps(subprocess.check_output(
        ["node", "--input-type=module", "-e", SEED, variant], cwd=ROOT, text=True, stderr=subprocess.DEVNULL).strip())


def open_home(browser, url, data, width=1440, height=900, period="2026-12"):
    context = browser.new_context(locale="pt-BR", timezone_id="America/Sao_Paulo", viewport={"width": width, "height": height})
    context.add_init_script(f"if(!localStorage.getItem('finly-v2')) localStorage.setItem('finly-v2',{data});")
    page = after_notification_setup(context.new_page())
    page.clock.set_fixed_time(NOW)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(f"{url}/#/visao-geral?competencia={period}")
    expect(page.get_by_role("heading", name="Atenção do mês")).to_be_visible()
    return context, page, errors


def texts(locator):
    return [re.sub(r"\s+", " ", t).strip() for t in locator.all_inner_texts()]


def main():
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=ROOT / "dist"))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}"
    base = seed()
    try:
        with sync_playwright() as p:
            executable = Path("/usr/bin/chromium")
            browser = p.chromium.launch(executable_path=str(executable) if executable.exists() else None)

            # PC: atrasados primeiro, com data e valor; o restante vai para o calendário.
            context, page, errors = open_home(browser, url, base)
            rows = page.locator(".home-attention li")
            assert texts(rows) == ["Feira e mercado Venceu em 04/12 R$ 43,35", "Fatura Horizonte Venceu em 05/12 R$ 192,60",
                                   "Ver mais 3 deste mês"], texts(rows)
            expect(page.locator(".home-attention")).not_to_contain_text("reembolso")
            expect(page.locator(".budget-amount > span")).to_have_text(re.compile(r"^68% de R\$\s3\.680,00$"))
            assert texts(page.locator(".home-budget-parts dd")) == ["R$ 398,29", "R$ 1.605,65", "R$ 500,00"]
            expect(page.locator(".spending-now")).to_be_visible()
            assert texts(page.locator(".spending-now")) == ["R$ 2.003,94 8% menos que nov."], texts(page.locator(".spending-now"))
            expect(page.locator(".home-indicator").filter(has_text="Reembolsos a receber").locator("small")).to_have_text("1 pendente")
            tops = page.locator(".home-indicator button").evaluate_all("es => es.map(e => Math.round(e.getBoundingClientRect().top))")
            assert len(set(tops)) == 1, tops

            # Privacidade: nem nome, nem data, nem valor.
            page.get_by_role("button", name="Modo privacidade").click()
            expect(page.locator(".home-attention")).not_to_contain_text(re.compile("Feira|Horizonte|Vence|192,60"))
            expect(page.locator(".home-attention li").filter(has_text="Compromisso financeiro")).to_have_count(2)
            expect(page.locator(".home-overview")).not_to_contain_text(re.compile(r"3\.680|398,29|68%"))
            page.get_by_role("button", name="Modo privacidade").click()

            # Links levam à origem e ao calendário.
            rows.filter(has_text="Ver mais").get_by_role("button").click()
            expect(page).to_have_url(re.compile("#/calendario"))
            page.go_back()
            rows.filter(has_text="Fatura Horizonte").get_by_role("button").click()
            expect(page).not_to_have_url(re.compile("visao-geral"))
            assert not errors, errors
            context.close()

            # Mês além dos próximos 30 dias: a fatura continua avisada, sem data inventada.
            context, page, errors = open_home(browser, url, base, period="2027-02")
            expect(page.locator(".home-attention")).to_contain_text("Fatura em aberto ou a confirmar")
            assert not errors, errors
            context.close()

            # Cartão sem dia de vencimento: o aviso geral cobre a fatura que não tem data.
            context, page, errors = open_home(browser, url, seed("sem-vencimento"))
            expect(page.locator(".home-attention")).to_contain_text("Fatura em aberto ou a confirmar")
            expect(page.locator(".home-attention")).to_contain_text("Fatura Horizonte")
            assert not errors, errors
            context.close()

            # Celular: Atenção logo depois do saldo, gráfico e reserva no fim, sem rolagem lateral.
            for width in (390, 320):
                context, page, errors = open_home(browser, url, base, width, 780)
                expect(page.locator(".monthly-bars .recharts-bar")).to_be_visible()
                order = texts(page.locator(".home-overview .magic-card h2"))
                assert order == ["Saldo projetado", "Atenção do mês", "Comprometimento do orçamento", "Gastos mensais", "Reserva protegida"], order
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
                assert not errors, errors
                context.close()
            browser.close()
    finally:
        server.shutdown()
    print("Atenção do mês, ordem no celular e valores da Visão geral verificados.")


if __name__ == "__main__":
    main()
