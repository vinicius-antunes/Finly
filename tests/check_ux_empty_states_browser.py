"""UX U3: estados vazios com ação (gráfico, Planejamentos, Porquinho, Investimentos) e esqueleto enquanto as telas carregam. Base vazia sintética."""
import time
from datetime import datetime, timezone
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from notification_test_helpers import after_notification_setup
from pages_headers import PagesHandler

ROOT = Path(__file__).resolve().parents[1]


def slow(route):
    time.sleep(1.2)
    route.continue_()


def main():
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=ROOT / "dist"))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as p:
            executable = Path("/usr/bin/chromium")
            browser = p.chromium.launch(executable_path=str(executable) if executable.exists() else None)
            context = browser.new_context(locale="pt-BR", timezone_id="America/Sao_Paulo", viewport={"width": 1440, "height": 1000})
            page = after_notification_setup(context.new_page())
            page.clock.set_fixed_time(datetime(2026, 12, 7, 15, tzinfo=timezone.utc))
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))

            # Gráfico demora a chegar: esqueleto no lugar do texto solto, depois o estado vazio.
            page.route("**/assets/MonthlySpendingChart-*.js", slow)
            page.goto(url)
            chart = page.locator(".home-primary-grid")
            expect(chart.locator(".panel-skeleton")).to_be_visible()
            expect(chart.get_by_role("status").filter(has_text="Carregando gráfico")).to_have_count(1)
            spending = page.locator(".monthly-spending")
            expect(spending.get_by_text("Nenhuma despesa nos últimos seis meses", exact=True)).to_be_visible()
            expect(spending.locator(".monthly-bars")).to_have_count(0)
            expect(chart.locator(".panel-skeleton")).to_have_count(0)

            # Modo privacidade mantém o card do gráfico.
            page.get_by_role("button", name="Modo privacidade").click()
            expect(spending.get_by_text("Gráfico oculto pelo modo privacidade.", exact=True)).to_be_visible()
            page.get_by_role("button", name="Modo privacidade").click()

            # Planejamentos: estado vazio com botão que abre o formulário.
            page.goto(url + "/#/planejamentos?competencia=2026-12")
            empty = page.locator(".planning-empty")
            expect(empty).to_contain_text("Nenhum planejamento")
            empty.get_by_role("button", name="Criar primeira meta", exact=True).click()
            expect(page.locator(".planning-form").get_by_label("Nome do objetivo")).to_be_visible()

            # Porquinho: esqueleto enquanto a tela carrega e estado vazio com ação.
            page.route("**/assets/PorquinhoPage-*.js", slow)
            page.goto(url + "/#/porquinho?competencia=2026-12")
            expect(page.locator(".panel-skeleton").filter(has_text="Carregando Porquinho")).to_have_count(1)
            pig = page.locator('[data-slot="empty"]')
            expect(pig).to_contain_text("Nenhum porquinho cadastrado")
            pig.get_by_role("button", name="Criar primeiro porquinho", exact=True).click()
            expect(page.get_by_role("dialog")).to_be_visible()
            page.keyboard.press("Escape")

            # Investimentos: estado vazio com ação.
            page.goto(url + "/#/investimentos?competencia=2026-12")
            invest = page.locator('[data-slot="empty"]')
            expect(invest).to_contain_text("Nenhum investimento cadastrado")
            invest.get_by_role("button", name="Criar primeiro investimento", exact=True).click()
            expect(page.get_by_role("dialog")).to_be_visible()
            assert not errors, errors
            browser.close()
    finally:
        server.shutdown()
    print("PASS UX U3: esqueleto no gráfico e no Porquinho enquanto carregam; estados vazios com ação no gráfico, Planejamentos, Porquinho e Investimentos; privacidade mantém o card.")


if __name__ == "__main__":
    main()
