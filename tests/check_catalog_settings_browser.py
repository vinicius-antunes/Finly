"""Settings tabs and catalogue edits in the production build, with synthetic data."""
from notification_test_helpers import after_notification_setup
import json
import re
import subprocess
from datetime import datetime, timezone
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from pages_headers import PagesHandler
from settings_helpers import open_settings_section

ROOT = Path(__file__).resolve().parents[1]


def exercise(page, origin):
    def state():
        return json.loads(page.evaluate("localStorage.getItem('finly-v2')"))

    page.goto(origin + "/#/configuracoes/financeiro?competencia=2026-11")
    body = page.locator(".settings-panel")
    page.locator(".settings-back").click()
    expect(page.locator(".settings-home-card strong")).to_have_text([
        "Financeiro", "Categorias", "Aparência", "Privacidade", "Notificações", "Backup e dados", "Diagnóstico", "Sobre",
    ])
    open_settings_section(page, "Categorias")
    expect(body.get_by_text("Gerenciar contas", exact=True)).to_have_count(0)
    open_settings_section(page, "Privacidade")
    expect(body.get_by_role("checkbox", name="Modo privacidade", exact=True)).to_be_visible()
    expect(body).to_contain_text("sem criptografia")
    open_settings_section(page, "Financeiro")
    expect(body.get_by_text("Gerenciar categorias", exact=True)).to_have_count(0)
    before = state()["entryLedger"]

    body.get_by_text("Gerenciar contas", exact=True).click()
    account = body.get_by_label("Nome da conta", exact=True)
    account.fill("Banco para teste")
    body.get_by_role("button", name="Adicionar conta", exact=True).click()
    bank = next(row for row in state()["entryLedger"]["accounts"] if row["name"] == "Banco para teste")
    new_account = body.get_by_role("group", name="Banco para teste", exact=True)
    new_account.get_by_role("button", name="Editar conta", exact=True).click()
    expect(account).to_be_focused()
    expect(body.get_by_label("Tipo de conta", exact=True)).to_be_disabled()
    account.fill("Banco sintético editado")
    body.get_by_role("button", name="Salvar conta", exact=True).click()
    archived_row = body.get_by_role("group", name="Banco sintético editado", exact=True)
    archived_row.get_by_role("button", name="Arquivar", exact=True).click()
    assert next(row for row in state()["entryLedger"]["accounts"] if row["id"] == bank["id"])["archived"]
    archived_row.get_by_role("button", name="Reativar", exact=True).click()

    body.get_by_text("Gerenciar cartões", exact=True).click()
    body.locator(".entry-catalog").get_by_label("Nome do cartão", exact=True).fill("Cartão sintético novo")
    body.get_by_label("Conta do cartão", exact=True).select_option("card-account")
    body.get_by_role("button", name="Adicionar cartão", exact=True).click()
    created = next(row for row in state()["entryLedger"]["cards"] if row["name"] == "Cartão sintético novo")
    assert "limitCents" not in created
    row = body.get_by_role("group", name="Segundo cartão sintético", exact=True)
    row.get_by_role("button", name="Editar cartão", exact=True).click()
    expect(body.locator(".entry-catalog").get_by_label("Nome do cartão", exact=True)).to_be_focused()
    body.get_by_label("Dia do fechamento", exact=True).fill("12")
    body.locator(".entry-catalog").get_by_label("Dia do vencimento", exact=True).fill("16")
    body.get_by_label("Compra no fechamento", exact=True).select_option("current")
    limit = body.get_by_label("Limite de crédito (opcional)", exact=True)
    limit.press_sequentially("123456")
    expect(limit).to_have_value("R$ 1.234,56")
    body.get_by_role("button", name="Salvar cartão", exact=True).click()
    expect(row).to_contain_text("Melhor dia estimado de compra 13/11/2026")
    changed = next(card for card in state()["entryLedger"]["cards"] if card["id"] == "second-card")
    assert changed["limitCents"] == 123456
    assert changed["onClosingDay"] == "current"
    row.get_by_role("button", name="Arquivar", exact=True).click()
    expect(row).to_contain_text("Arquivado")
    expect(row).not_to_contain_text("Melhor dia estimado de compra")
    row.get_by_role("button", name="Reativar", exact=True).click()
    expect(row).to_contain_text("Melhor dia estimado de compra 13/11/2026")
    page.get_by_role("button", name="Modo privacidade", exact=True).click()
    expect(row).to_contain_text("R$ ••••••")
    expect(row).not_to_contain_text("1.234,56")
    page.get_by_role("button", name="Modo privacidade", exact=True).click()

    open_settings_section(page, "Categorias")
    body.get_by_label("Nova categoria", exact=True).fill("Categoria de teste")
    body.get_by_role("button", name="Adicionar categoria", exact=True).click()
    category = body.get_by_role("group", name="Categoria de teste", exact=True)
    # Fechada, a linha mostra só o nome e os tipos.
    expect(category).to_contain_text("Despesa · Receita · Cartão · Reembolso")
    expect(category.get_by_role("button", name="Excluir", exact=True)).to_be_hidden()
    category.locator("summary").click()
    category.get_by_label("Padrão de Categoria de teste para Despesa", exact=True).select_option("annual")
    modes = category.get_by_role("group", name="Modalidades de lançamento")
    modes.get_by_role("checkbox", name="Cartão", exact=True).uncheck()
    expect(category.get_by_label("Padrão de Categoria de teste para Cartão", exact=True)).to_have_count(0)
    modes.get_by_role("checkbox", name="Cartão", exact=True).check()
    expect(category.get_by_label("Padrão de Categoria de teste para Cartão", exact=True)).to_have_value("single")
    page.once("dialog", lambda dialog: dialog.accept("Categoria renomeada"))
    category.get_by_role("button", name="Renomear", exact=True).click()
    category = body.get_by_role("group", name="Categoria renomeada", exact=True)
    category.get_by_role("button", name="Arquivar", exact=True).click()
    expect(category).to_contain_text("Arquivada")
    category.get_by_role("button", name="Reativar", exact=True).click()
    saved = next(item for item in state()["entryLedger"]["categories"] if item["name"] == "Categoria renomeada")
    assert saved["previousNames"] == ["Categoria de teste"] and not saved["archived"]
    assert saved["defaults"]["expense"]["frequency"] == "annual"

    page.goto(origin + "/#/calendario?competencia=2026-11")
    page.get_by_role("button", name="Lista", exact=True).click()
    page.get_by_role("button", name="Filtros").click()
    page.get_by_label("Tipo", exact=True).select_option("card")
    best = page.locator(".calendar-event").filter(has_text="Segundo cartão sintético").filter(
        has_text="Melhor dia estimado de compra"
    )
    expect(page.locator(".calendar-list>div").filter(has=best).locator("h2")).to_have_text(re.compile("13 de novembro"))
    best.get_by_role("button").click()
    expect(row).to_be_focused()
    row.get_by_role("button", name="Editar cartão", exact=True).click()
    limit.fill("")
    body.get_by_role("button", name="Salvar cartão", exact=True).click()
    assert "limitCents" not in next(card for card in state()["entryLedger"]["cards"] if card["id"] == "second-card")
    for collection in ("operations", "transfers", "invoices", "invoicePayments", "settlements", "purchases", "recurrences"):
        assert state()["entryLedger"][collection] == before[collection]

    for theme, width in (("graphite", 1440), ("dark", 768), ("light", 390)):
        page.set_viewport_size({"width": width, "height": 900})
        page.evaluate("(theme) => document.documentElement.dataset.theme = theme", theme)
        for tab in ("Financeiro", "Categorias"):
            open_settings_section(page, tab)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if theme in ("graphite", "light"):
            page.screenshot(path=f"/tmp/finly-aj008-{theme}.png", full_page=True)
    page.evaluate((ROOT / "node_modules/axe-core/axe.min.js").read_text())
    violations = page.evaluate("async () => (await axe.run(document.querySelector('.entry-catalog'))).violations")
    assert not violations, [(v["id"], [node["target"] for node in v["nodes"]]) for v in violations]


def main():
    raw = subprocess.check_output(
        ["node", "--input-type=module", "-e",
         "import {syntheticCreditState} from './tests/fixtures/credit-ledger.mjs';"
         "console.log(JSON.stringify(syntheticCreditState()))"],
        cwd=ROOT, text=True,
    ).strip()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=ROOT / "dist"))
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as automation:
            browser = automation.chromium.launch(executable_path="/usr/bin/chromium")
            context = browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
            context.add_init_script(f"if (!localStorage.getItem('finly-v2')) localStorage.setItem('finly-v2', {json.dumps(raw)});")
            page = after_notification_setup(context.new_page())
            page.clock.set_fixed_time(datetime(2026, 11, 8, 12, tzinfo=timezone.utc))
            exercise(page, origin)
            context.close()
            page = after_notification_setup(browser.new_page(reduced_motion="reduce"))
            page.goto(origin + "/#/configuracoes/categorias?competencia=2026-11")
            # Base sem dados antigos: os cadastros ativam sozinhos, sem o passo do backup.
            expect(page.get_by_role("button", name="Adicionar categoria", exact=True)).to_be_visible()
            expect(page.get_by_role("button", name="Preparar cadastros", exact=True)).to_have_count(0)
            ledger = json.loads(page.evaluate("localStorage.getItem('finly-v2')"))["entryLedger"]
            assert ledger["accounts"] == ledger["operations"] == [] and len(ledger["categories"]) == 24

            # Excluída, a categoria pronta só volta pelo botão, e as outras não mudam.
            missing = page.get_by_role("button", name="Adicionar as que faltam", exact=True)
            expect(missing).to_have_count(0)
            page.get_by_role("group", name="Viagens", exact=True).locator("summary").click()
            page.get_by_role("group", name="Viagens", exact=True).get_by_role("button", name="Excluir", exact=True).click()
            page.get_by_role("alertdialog").get_by_role("button", name="Excluir", exact=True).click()
            expect(page.get_by_text("Categorias prontas que você ainda não tem: Viagens. As suas não mudam.")).to_be_visible()
            page.reload()
            expect(missing).to_be_visible()
            expect(page.get_by_role("group", name="Viagens", exact=True)).to_have_count(0)
            missing.click()
            expect(missing).to_have_count(0)
            rows = json.loads(page.evaluate("localStorage.getItem('finly-v2')"))["entryLedger"]["categories"]
            assert sorted(map(json.dumps, rows)) == sorted(map(json.dumps, ledger["categories"])), rows

            # Referências e planejamentos não são dados antigos: ativa sozinho e preserva tudo.
            def seeded(patch):
                base = json.loads(page.evaluate("localStorage.getItem('finly-v2')"))
                base.pop("entryLedger")
                base.update(patch)
                ctx = browser.new_context(reduced_motion="reduce")
                ctx.add_init_script(f"if (!localStorage.getItem('finly-v2')) localStorage.setItem('finly-v2', {json.dumps(json.dumps(base))});")
                return ctx, after_notification_setup(ctx.new_page())
            goal = {"id": "g", "name": "Meta sintética", "category": "", "target": 1000, "monthly": 0, "deadline": "",
                    "note": "", "status": "active", "movements": [], "months": {}}
            settings = {**json.loads(page.evaluate("localStorage.getItem('finly-v2')"))["settings"], "reserve": 90000}
            ctx, other = seeded({"settings": settings, "planning": {"version": 1, "goals": [goal]}})
            other.goto(origin + "/#/configuracoes/financeiro?competencia=2026-11")
            other.get_by_text("Gerenciar cartões", exact=True).click()
            expect(other.get_by_role("button", name="Adicionar cartão", exact=True)).to_be_visible()
            saved = json.loads(other.evaluate("localStorage.getItem('finly-v2')"))
            assert saved["entryLedger"]["cards"] == [] and saved["settings"]["reserve"] == 90000
            assert saved["planning"]["goals"][0]["name"] == "Meta sintética"
            ctx.close()

            # Lançamento do formato antigo: continua exigindo backup antes de ativar.
            legacy = {"id": "old", "description": "Antigo sintético", "amountCents": 1000, "period": "2026-11",
                      "legacyKind": "out", "accountId": "legacy-cash", "category": "", "owner": "unknown",
                      "status": "planned", "confirmed": True, "note": ""}
            ctx, other = seeded({"transactions": [legacy]})
            other.goto(origin + "/#/configuracoes/financeiro?competencia=2026-11")
            expect(other.get_by_role("button", name="Preparar cadastros", exact=True)).to_be_visible()
            other.wait_for_timeout(500)
            assert "entryLedger" not in json.loads(other.evaluate("localStorage.getItem('finly-v2')"))
            ctx.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
    print("PASS: subabas, cadastros, limite, categorias, calendário, privacidade e responsividade")


if __name__ == "__main__":
    main()
