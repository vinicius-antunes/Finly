"""UX U2: primeiro uso com a base vazia. Primeiros passos na Home, aviso de conta no formulário,
categorias prontas já cadastradas, conta nova selecionada sozinha e aviso "Ver na lista" sem sair da Home."""
import json
from datetime import datetime, timezone
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from notification_test_helpers import after_notification_setup
from pages_headers import PagesHandler

ROOT = Path(__file__).resolve().parents[1]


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
            state = lambda: json.loads(page.evaluate("localStorage.getItem('finly-v2')"))
            page.goto(url)

            # Base vazia: Primeiros passos com as três saídas.
            start = page.locator(".home-start")
            expect(start.get_by_role("heading", name="Primeiros passos")).to_be_visible()
            for name in ("Criar primeiro lançamento", "Importar planilha", "Restaurar backup"):
                expect(start.get_by_role("button", name=name, exact=True)).to_be_visible()
            expect(page.get_by_text("Nada para conferir ainda", exact=True)).to_be_visible()

            # Restaurar backup abre o assistente de backup, sem gravar nada.
            before = page.evaluate("localStorage.getItem('finly-v2')")
            start.get_by_role("button", name="Restaurar backup", exact=True).click()
            backup = page.get_by_role("dialog")
            expect(backup).to_be_visible()
            page.keyboard.press("Escape")
            expect(backup).to_have_count(0)
            assert page.evaluate("localStorage.getItem('finly-v2')") == before

            # Formulário sem conta: aviso no topo com "Cadastrar agora".
            start.get_by_role("button", name="Criar primeiro lançamento", exact=True).click()
            dialog = page.get_by_role("dialog")
            dialog.get_by_role("tab", name="Despesa", exact=True).wait_for()
            banner = dialog.locator(".entry-setup-banner")
            expect(banner).to_contain_text("cadastre primeiro a conta")
            banner.get_by_role("button", name="Cadastrar agora", exact=True).click()

            # Base nova já vem com as categorias prontas, sem botão para completar.
            dialog.get_by_text("Gerenciar categorias", exact=True).click()
            expect(dialog.get_by_role("group", name="Mercado", exact=True)).to_be_visible()
            for name in ("Usar categorias prontas", "Adicionar as que faltam"):
                expect(dialog.get_by_role("button", name=name, exact=True)).to_have_count(0)
            names = [c["name"] for c in state()["entryLedger"]["categories"]]
            assert names[:3] == ["Alimentação", "Mercado", "Moradia"] and len(set(names)) == 24, names
            assert next(c for c in state()["entryLedger"]["categories"] if c["name"] == "Salário")["types"] == ["income"]

            # Conta criada no formulário entra selecionada e o aviso some.
            dialog.get_by_label("Nome da conta", exact=True).fill("Conta sintética")
            dialog.get_by_role("button", name="Adicionar conta", exact=True).click()
            expect(banner).to_have_count(0)
            account = next(a for a in state()["entryLedger"]["accounts"] if a["name"] == "Conta sintética")
            expect(dialog.get_by_label("Conta de pagamento", exact=True)).to_have_value(account["id"])

            # Salvar a partir da Home: continua na Home e o aviso oferece "Ver na lista".
            dialog.get_by_label("Descrição", exact=True).fill("Primeira despesa sintética")
            dialog.get_by_label("Valor (R$)", exact=True).fill("45,60")
            dialog.get_by_role("button", name="Salvar lançamento", exact=True).click()
            check = dialog.get_by_label("Conferi os valores, vínculos e o impacto financeiro.")
            if check.count():
                check.check()
                dialog.get_by_role("button", name="Confirmar e salvar", exact=True).click()
            expect(dialog).to_have_count(0)
            toast = page.locator(".success-toast")
            expect(toast).to_contain_text("Lançamento criado.")
            expect(page.get_by_role("heading", name="Visão geral", exact=True)).to_be_visible()
            expect(page.locator(".home-start")).to_have_count(0)
            saved = [o for o in state()["entryLedger"]["operations"] if o["description"] == "Primeira despesa sintética"]
            assert len(saved) == 1 and saved[0]["amountCents"] == 4560 and saved[0]["accountId"] == account["id"], saved
            toast.get_by_role("button", name="Ver na lista", exact=True).click()
            expect(page.locator(".entry-row").filter(has_text="Primeira despesa sintética")).to_be_visible()
            assert not errors, errors
            browser.close()
    finally:
        server.shutdown()
    print("PASS UX U2: Primeiros passos na base vazia, aviso de conta no formulário, categorias prontas na base nova, conta nova selecionada, Home mantida com Ver na lista.")


if __name__ == "__main__":
    main()
