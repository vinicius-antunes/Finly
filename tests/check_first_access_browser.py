"""Primeiro acesso: tutorial em base nova, gravação única, saídas sem gravar e base com dados sem janela."""
import json
import os
from datetime import datetime, timezone
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from pages_headers import PagesHandler

ROOT = Path(__file__).resolve().parents[1]
SHOTS = os.environ.get("FINLY_FIRST_ACCESS_SHOTS")


def main():
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=ROOT / "dist"))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path="/usr/bin/chromium")
            for width, theme in [(390, "graphite"), (360, "light"), (1366, "dark")]:
                context = browser.new_context(locale="pt-BR", timezone_id="America/Sao_Paulo",
                                              viewport={"width": width, "height": 780}, reduced_motion="reduce")
                context.add_init_script(f"localStorage.setItem('finly-react-theme','{theme}')")
                page = context.new_page()
                page.clock.set_fixed_time(datetime(2026, 12, 7, 15, tzinfo=timezone.utc))
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                state = lambda: json.loads(page.evaluate("localStorage.getItem('finly-v2')"))
                dialog = page.locator("dialog.first-access")
                button = lambda name: dialog.get_by_role("button", name=name, exact=True)

                def shot(name):
                    assert dialog.evaluate("e => e.scrollWidth <= e.clientWidth"), name
                    if SHOTS:
                        page.screenshot(path=f"{SHOTS}/{width}-{name}.png")

                page.goto(url)
                expect(dialog.get_by_role("heading", name="Bem-vindo ao Finly")).to_be_visible()
                before = page.evaluate("localStorage.getItem('finly-v2')")
                shot("1-boas-vindas")
                button("Já uso o Finly em outro aparelho").click()
                expect(button("Restaurar backup")).to_be_visible()
                # Build comum sem sincronização: a conexão não é oferecida.
                expect(button("Conectar ao outro aparelho")).to_have_count(0)
                button("Voltar").click()
                button("Começar").click()

                # Contas: uma é obrigatória; Enter adiciona; nome repetido é recusado.
                button("Continuar").click()
                expect(dialog.get_by_role("alert")).to_have_text("Adicione pelo menos uma conta para continuar.")
                name = dialog.get_by_label("Nome da conta", exact=True)
                name.fill("Conta sintética")
                name.press("Enter")
                expect(button("Remover Conta sintética")).to_be_visible()
                name.fill("conta sintética")
                button("Adicionar outra conta").click()
                expect(dialog.get_by_role("alert")).to_contain_text("esse nome")
                button("Dinheiro").click()
                name.fill("Carteira")
                shot("2-contas")
                button("Continuar").click()

                # Sair com algo preenchido pede confirmação e não grava.
                page.keyboard.press("Escape")
                leave = page.get_by_role("alertdialog")
                expect(leave).to_contain_text("Sair sem salvar?")
                leave.get_by_role("button", name="Cancelar", exact=True).click()
                expect(leave).to_have_count(0)
                assert page.evaluate("localStorage.getItem('finly-v2')") == before

                # Cartão: dia inválido é recusado.
                dialog.get_by_label("Nome do cartão", exact=True).fill("Cartão sintético")
                dialog.get_by_label("Dia que fecha", exact=True).fill("32")
                dialog.get_by_label("Dia que vence", exact=True).fill("17")
                button("Continuar").click()
                expect(dialog.get_by_role("alert")).to_have_text("Use dias de 1 a 31.")
                dialog.get_by_label("Dia que fecha", exact=True).fill("10")
                dialog.get_by_label("Limite (opcional)", exact=True).fill("2500,00")
                dialog.get_by_role("radio", name="Azul", exact=True).check(force=True)
                shot("3-cartao")
                button("Continuar").click()
                dialog.get_by_label("Renda mensal (opcional)", exact=True).fill("2500,50")
                shot("4-renda")
                button("Concluir").click()
                expect(dialog.get_by_role("heading", name="Tudo pronto")).to_be_visible()
                shot("5-pronto")

                saved = state()
                ledger = saved["entryLedger"]
                assert [(a["name"], a["type"]) for a in ledger["accounts"]] == [
                    ("Conta sintética", "bank"), ("Carteira", "cash"), ("Cartão sintético", "credit_card")], ledger["accounts"]
                assert "Alimentação" in [c["name"] for c in ledger["categories"]]
                card, = ledger["cards"]
                assert (card["closingDay"], card["dueDay"], card["limitCents"], card["color"]) == (10, 17, 250000, "azul"), card
                assert saved["settings"]["salary"] == 250050 and ledger["operations"] == []

                # Primeiro gasto abre o formulário; o tutorial não volta ao recarregar.
                button("Lançar meu primeiro gasto").click()
                expect(dialog).to_have_count(0)
                expect(page.get_by_role("dialog").get_by_role("tab", name="Despesa", exact=True)).to_be_visible()
                page.reload()
                expect(page.locator(".home-start")).to_be_visible()
                expect(dialog).to_have_count(0)
                expect(page.get_by_role("button", name="Cadastrar contas e cartão", exact=True)).to_have_count(0)
                assert not errors, errors
                context.close()

            # Pular não grava nada e deixa o caminho de volta nos Primeiros passos.
            context = browser.new_context(locale="pt-BR", viewport={"width": 1366, "height": 768})
            page = context.new_page()
            page.goto(url)
            dialog = page.locator("dialog.first-access")
            before = page.evaluate("localStorage.getItem('finly-v2')")
            dialog.get_by_role("button", name="Pular por agora", exact=True).click()
            expect(dialog).to_have_count(0)
            page.reload()
            again = page.get_by_role("button", name="Cadastrar contas e cartão", exact=True)
            expect(again).to_be_visible()
            expect(dialog).to_have_count(0)
            if SHOTS:
                page.screenshot(path=f"{SHOTS}/home-apos-pular.png")
            assert page.evaluate("localStorage.getItem('finly-v2')") == before
            again.click()
            dialog.get_by_role("button", name="Já uso o Finly em outro aparelho", exact=True).click()
            dialog.get_by_role("button", name="Restaurar backup", exact=True).click()
            expect(dialog).to_have_count(0)
            expect(page.get_by_role("dialog")).to_be_visible()
            context.close()
            browser.close()
    finally:
        server.shutdown()
    print("Primeiro acesso: tutorial, gravação única, saídas e retorno conferidos.")


if __name__ == "__main__":
    main()
