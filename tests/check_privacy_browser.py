"""Exercise visual masking on the production build with a disposable fixture."""
from notification_test_helpers import after_notification_setup
from functools import partial
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import subprocess
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from pages_headers import PagesHandler
from visual_helpers import go

ROOT = Path(__file__).resolve().parents[1]

def main():
    fixture = subprocess.check_output(
        ["node", "tests/measure_performance.mjs", "1000", "--fixture"], cwd=ROOT, text=True,
    )
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=ROOT / "dist"))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            executable = Path("/usr/bin/chromium")
            browser = pw.chromium.launch(executable_path=str(executable) if executable.exists() else None)
            context = browser.new_context(reduced_motion="reduce")
            context.add_init_script(f"""if (!localStorage.getItem('finly-v2'))
              localStorage.setItem('finly-v2', {json.dumps(fixture)});""")
            page = after_notification_setup(context.new_page())
            page.goto(f"http://127.0.0.1:{server.server_port}/#/visao-geral?competencia=2026-11")
            toggle = page.get_by_role("button", name="Modo privacidade")
            chart = page.get_by_role("region", name="Gastos dos últimos seis meses de referência")
            expect(chart).to_be_visible()
            toggle.focus()
            toggle.press("Enter")
            expect(toggle).to_have_attribute("aria-pressed", "true")
            expect(chart).to_have_count(0)
            expect(page.get_by_role("progressbar")).to_have_count(0)
            expect(page.get_by_text("Gráfico oculto pelo modo privacidade.")).to_be_visible()
            page.reload()
            expect(toggle).to_have_attribute("aria-pressed", "true")
            for route in ("visao-geral", "lancamentos", "fatura", "parcelas", "reembolsos", "planejamentos", "configuracoes"):
                go(page, route)
                leaks = page.locator(".finance-app").evaluate("""root => {
                    const currency = /R\\$\\s*[-−]?\\s*\\d/;
                    const attributes = ['title','aria-label','aria-valuetext','aria-description','placeholder'];
                    return currency.test(root.textContent) || [...root.querySelectorAll('*')]
                        .some(el => attributes.some(name => currency.test(el.getAttribute(name) ?? '')));
                }""")
                assert not leaks, route
            go(page, "lancamentos")
            page.get_by_role("button", name="Novo lançamento", exact=True).click()
            dialog = page.get_by_role("dialog")
            for tab, description in [
                ("Despesa", "Registre gastos e pagamentos realizados ou previstos."),
                ("Receita", "Registre salários, recebimentos e outras entradas de dinheiro."),
                ("Cartão", "Registre compras à vista, parceladas ou recorrentes no cartão de crédito."),
                ("Reembolso", "Registre valores que você tem a receber de terceiros."),
                ("Transferência", "Movimente dinheiro entre suas contas sem alterar suas receitas e despesas."),
            ]:
                dialog.get_by_role("tab", name=tab, exact=True).click()
                expect(dialog.get_by_text(description, exact=True)).to_be_visible()
            dialog.get_by_role("tab", name="Despesa", exact=True).click()
            currency_field = dialog.get_by_label("Valor (R$)", exact=True)
            expect(currency_field).to_have_count(0)
            dialog.get_by_role("button", name="Revelar valor", exact=True).first.press("Enter")
            expect(currency_field).to_be_focused()
            currency_field.press_sequentially("1200")
            currency_field.press("Tab")
            expect(currency_field).to_have_value("R$ 12,00")
            dialog.get_by_role("button", name="Ocultar valor", exact=True).click()
            expect(currency_field).to_have_count(0)
            page.reload()
            go(page, "visao-geral")
            toggle.click()
            expect(toggle).to_have_attribute("aria-pressed", "false")
            expect(chart).to_be_visible()
            assert page.evaluate("localStorage.getItem('finly-v2')") == fixture
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
    print("PASS: máscara, navegação, gráfico, teclado, preferência, formulário e persistência financeira")

if __name__ == "__main__":
    main()
