"""Revisão de Lançamentos: ordem por data, card compacto que abre a edição, entradas, atrasadas e exportação. Dados sintéticos."""
import json
import re
import subprocess
from datetime import datetime, timezone
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from entries_helpers import filters_button
from notification_test_helpers import after_notification_setup
from pages_headers import PagesHandler

ROOT = Path(__file__).resolve().parents[1]
NOW = datetime(2026, 12, 18, 15, tzinfo=timezone.utc)
SEED = "import { buildSeed } from './src/experimental/seed.ts'; console.log(JSON.stringify(buildSeed('2026-12-18')));"
ORDER = ["Conta de energia", "Roupas de inverno", "Farmácia", "Curso de idiomas", "Cinema e livros", "Assinatura de vídeo",
         "Reembolso de ingresso", "Acessórios de informática", "Renda extra fictícia", "Transporte urbano",
         "Aluguel do apartamento", "Feira e mercado", "Salário mensal fictício", "Mercado no cartão",
         "Acessórios de informática", "Estacionamento avulso"]


def open_list(browser, url, data, width, height, touch=False):
    context = browser.new_context(locale="pt-BR", timezone_id="America/Sao_Paulo", has_touch=touch, is_mobile=touch,
                                  viewport={"width": width, "height": height}, accept_downloads=True)
    context.add_init_script(f"if(!localStorage.getItem('finly-v2')) localStorage.setItem('finly-v2',{data});")
    page = after_notification_setup(context.new_page())
    page.clock.set_fixed_time(NOW)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(f"{url}/#/lancamentos?competencia=2026-12")
    expect(page.get_by_role("heading", name="Lançamentos", exact=True)).to_be_visible()
    return context, page, errors


def flat(text):
    return re.sub(r"\s+", " ", text).strip()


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

            context, page, errors = open_list(browser, url, data, 1440, 900)
            rows = page.locator(".entries-desktop .entry-row")
            assert rows.locator("td > strong").all_inner_texts() == ORDER, rows.locator("td > strong").all_inner_texts()
            row = lambda name: rows.filter(has_text=name).first
            expect(row("Salário mensal").locator(".entry-value")).to_have_text(re.compile(r"^\+ R\$\s3\.500,00$"))
            expect(row("Reembolso de ingresso").locator(".entry-value")).to_have_text(re.compile(r"^R\$"))
            expect(row("Feira e mercado").locator(".entry-status")).to_have_text("Atrasada")
            expect(row("Conta de energia").locator(".entry-status")).to_have_text("Pendente")
            expect(row("Mercado no cartão").locator(".entry-kind")).to_have_text("Cartão Horizonte")
            expect(row("Aluguel").locator(".entry-kind")).to_have_text("Despesa")
            expect(row("Aluguel").locator(".entry-details")).to_have_text("Moradia · 05/12/2026")
            expect(row("Reembolso de ingresso").locator(".entry-details")).to_have_text("Previsão 08/12/2026")
            expect(row("Renda extra").locator(".entry-details")).to_have_text("07/12/2026")
            filters_button(page).click()
            page.get_by_label("Ordenação", exact=True).select_option("description")
            expect(rows.first.locator("td > strong")).to_have_text("Acessórios de informática")
            page.get_by_label("Período da listagem", exact=True).select_option("all")
            expect(page.locator(".entry-group th").first).to_contain_text(re.compile(r"^\S+ de 20\d\d · \d+ registros"))
            assert not errors, errors
            context.close()

            for width in (390, 320):
                context, page, errors = open_list(browser, url, data, width, 780, touch=True)
                cards = page.locator(".entry-card")
                assert cards.locator(".entry-card-head > strong").all_inner_texts() == ORDER
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
                card = cards.filter(has_text="Farmácia")
                assert flat(card.inner_text()) == "Farmácia Saúde · 16/12 R$ 92,55 Paga", flat(card.inner_text())
                assert card.bounding_box()["height"] <= 80, card.bounding_box()
                search, toggle = page.get_by_label("Buscar lançamentos", exact=True).bounding_box(), filters_button(page).bounding_box()
                assert abs(search["y"] - toggle["y"]) <= 2, (search, toggle)

                # O menu continua com as mesmas ações e não abre a edição por engano.
                card.locator("summary").tap()
                menu = card.locator(".entry-menu > div")
                expect(menu).to_be_visible()
                # O menu ganha a posição logo depois de abrir.
                expect(menu).to_have_attribute("style", re.compile("top"))
                assert menu.evaluate("""e => [...e.querySelectorAll('button')].every(b => {
                    const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })""")
                expect(page.get_by_role("dialog")).to_have_count(0)
                assert menu.locator("button").all_inner_texts() == ["Editar lançamento", "Comprovantes", "Gerenciar registro",
                    "Duplicar lançamento", "Cancelar / regularizar obrigação"], menu.locator("button").all_inner_texts()
                menu.get_by_role("button", name="Comprovantes de Farmácia", exact=True).tap()
                expect(page.get_by_role("dialog")).to_be_visible()
                page.keyboard.press("Escape")
                expect(page.get_by_role("dialog")).to_have_count(0)

                # Tocar no valor, longe do nome, também abre a edição.
                card.scroll_into_view_if_needed()
                box = card.locator(".entry-value").bounding_box()
                page.touchscreen.tap(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
                expect(page.get_by_role("dialog").get_by_label("Descrição", exact=True)).to_have_value("Farmácia")
                page.keyboard.press("Escape")
                expect(page.get_by_role("dialog")).to_have_count(0)
                with page.expect_download() as download:
                    page.get_by_role("button", name="Exportar CSV", exact=True).tap()
                assert len(Path(download.value.path()).read_text(encoding="utf-8-sig").splitlines()) == len(ORDER) + 1
                assert not errors, errors
                context.close()
            browser.close()
    finally:
        server.shutdown()
    print("Ordem, cards compactos, entradas, atrasadas e exportação de Lançamentos verificados.")


if __name__ == "__main__":
    main()
