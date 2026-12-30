"""Tela Cartões (etapas A a D): seleção de cartão, fatura com crédito e pagamento, limite,
próximas faturas, filtros, privacidade, endereço antigo #/fatura e base sem cartão. Dados sintéticos."""
import json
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

# Contrato sintético: R$ 100,00 em 3 parcelas no "Segundo cartão sintético" (nov, dez, jan).
# Dezembro: parcela 33,33, crédito 15,00, pagamento 10,00 → total 18,33, pendente 8,33.
# Parcelas 33,33 + 33,33 + 33,34 (o centavo extra fica na última).
# Limite usado = pendentes de nov (33,33) + dez (8,33) + jan (33,34) = 75,00; limite 500,00 → disponível 425,00.
FIXTURE = (
    "import {syntheticCreditState} from './tests/fixtures/credit-ledger.mjs';"
    "import {registerCardCredit} from './src/finance/entry-system/credit/credits.ts';"
    "import {recordInvoicePayment} from './src/finance/entry-system/commands.ts';"
    "const s=syntheticCreditState();let l=s.entryLedger;"
    "l={...l,cards:l.cards.map(c=>c.id==='second-card'?{...c,limitCents:50000}:c)};"
    "l=registerCardCredit(l,{id:'estorno',cardId:'second-card',description:'Estorno loja',amountCents:1500,operationDate:'2026-11-20',period:'2026-12'});"
    "const dec=l.invoices.find(i=>i.cardId==='second-card'&&i.period==='2026-12');"
    "l=recordInvoicePayment(l,{id:'pag-dez',invoiceId:dec.id,accountId:'cash-a',amountCents:1000,date:'2026-12-05',method:'pix',note:''});"
    "s.entryLedger=l;console.log(JSON.stringify(s));"
)


def main():
    fixture = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", FIXTURE],
                                                 cwd=ROOT, text=True, stderr=subprocess.DEVNULL))
    empty = json.loads(json.dumps(fixture))
    empty["entryLedger"]["cards"] = []
    empty["entryLedger"]["invoices"] = []
    empty["entryLedger"]["invoicePayments"] = []
    empty["entryLedger"]["purchases"] = []
    empty["entryLedger"]["operations"] = [o for o in empty["entryLedger"]["operations"] if o.get("type") != "card"]
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=ROOT / "dist"))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as p:
            executable = Path("/usr/bin/chromium")
            browser = p.chromium.launch(executable_path=str(executable) if executable.exists() else None)

            def open_page(state, width=1440, extra="", **options):
                context = browser.new_context(locale="pt-BR", timezone_id="America/Sao_Paulo",
                                              viewport={"width": width, "height": 1000}, **options)
                if extra:
                    context.add_init_script(extra)
                context.add_init_script(
                    f"if(!localStorage.getItem('finly-v2')) localStorage.setItem('finly-v2',{json.dumps(json.dumps(state))});")
                page = after_notification_setup(context.new_page())
                page.clock.set_fixed_time(datetime(2026, 12, 7, 15, tzinfo=timezone.utc))
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                return page, errors

            page, errors = open_page(fixture)
            saved = None

            # Endereço antigo abre a tela Cartões e o menu mostra o novo nome.
            page.goto(url + "/#/fatura?competencia=2026-12")
            page.get_by_role("heading", name="Cartões", exact=True).wait_for()
            saved = page.evaluate("localStorage.getItem('finly-v2')")
            picker = page.get_by_role("group", name="Cartões")
            expect(picker.get_by_role("button")).to_have_count(2)
            expect(picker.get_by_role("button", name="Cartão sintético", exact=True)).to_have_attribute("aria-pressed", "true")

            # Troca de cartão: a escolha vai para o endereço e sobrevive ao recarregar.
            picker.get_by_role("button", name="Segundo cartão sintético", exact=True).click()
            expect(page).to_have_url(f"{url}/#/cartoes?competencia=2026-12&cartao=second-card")
            page.reload()
            # Etapa B: cartões desenhados em CSS, o escolhido em destaque e com limite no próprio cartão.
            expect(page.locator(".finly-card")).to_have_count(2)
            chosen = picker.get_by_role("button", name="Segundo cartão sintético", exact=True)
            expect(chosen).to_contain_text("Fecha 25 · vence 5")
            expect(chosen).to_contain_text("R$ 425,00")
            expect(picker.get_by_role("button", name="Cartão sintético", exact=True)).not_to_contain_text("Disponível")
            sizes = page.evaluate("[...document.querySelectorAll('.card-slot')].map(b=>b.getBoundingClientRect().width)")
            assert sizes[1] > sizes[0], sizes
            # Setas do teclado trocam o cartão.
            chosen.focus()
            page.keyboard.press("ArrowLeft")
            expect(picker.get_by_role("button", name="Cartão sintético", exact=True)).to_have_attribute("aria-pressed", "true")
            page.keyboard.press("ArrowRight")
            expect(chosen).to_have_attribute("aria-pressed", "true")
            panel = page.locator(".invoice-panel")
            expect(panel.get_by_role("heading", name="Segundo cartão sintético · fatura de dezembro de 2026")).to_be_visible()
            # Situação da fatura, o que falta em destaque e o resto em uma linha.
            expect(panel.locator("[data-late]")).to_have_text("Venceu em 05/12/2026")
            expect(panel.locator(".cards-invoice-now > strong")).to_have_text("R$ 8,33")
            expect(panel.locator(".cards-invoice-now > p")).to_have_text("Total R$ 18,33 · Créditos -R$ 15,00 · Pago R$ 10,00")
            limit = page.locator(".cards-limit")
            expect(limit).to_contain_text("15%")
            expect(limit.locator(".cards-limit-values")).to_have_text("R$ 75,00 de R$ 500,00")
            nxt = page.locator(".cards-next li")
            expect(nxt).to_have_count(4)
            expect(nxt.nth(0)).to_contain_text("dez/2026")
            expect(nxt.nth(0)).to_contain_text("R$ 18,33")
            expect(nxt.nth(1)).to_contain_text("R$ 33,34")
            expect(nxt.nth(2)).to_contain_text("Sem compras")
            # Tocar em um mês abre a fatura dele, sem a lista andar.
            nxt.nth(1).get_by_role("button", name="Abrir fatura de janeiro de 2027").click()
            expect(page).to_have_url(f"{url}/#/cartoes?competencia=2027-01&cartao=second-card")
            expect(panel.locator(".cards-invoice-head")).to_contain_text("Vence em 05/01/2027")
            expect(nxt.nth(0)).to_contain_text("dez/2026")
            expect(page.get_by_role("group", name="Filtrar lançamentos")).to_have_count(0)
            nxt.nth(0).get_by_role("button").click()

            # Lançamentos e filtros.
            rows = panel.locator(".cards-row")
            expect(rows).to_have_count(3)
            expect(rows.filter(has_text="Estorno loja")).to_contain_text("Crédito na fatura")
            expect(rows.filter(has_text="Estorno loja").locator("strong")).to_have_text("-R$ 15,00")
            expect(rows.filter(has_text="Contrato sintético com centavos")).to_contain_text("Parcela 2 de 3")
            expect(rows.filter(has_text="Pagamento da fatura")).to_contain_text("-R$ 10,00")
            filters = page.get_by_role("group", name="Filtrar lançamentos")
            filters.get_by_role("button", name="Parcelas", exact=True).click()
            expect(rows).to_have_count(1)
            expect(rows).to_contain_text("Contrato sintético com centavos")
            filters.get_by_role("button", name="Créditos e pagamentos", exact=True).click()
            expect(rows).to_have_count(2)
            expect(filters.get_by_role("button")).to_have_text(["Todos", "Parcelas", "Créditos e pagamentos"])
            filters.get_by_role("button", name="Todos", exact=True).click()

            # Mês sem fatura: o cartão continua escolhido.
            page.goto(url + "/#/cartoes?competencia=2027-03&cartao=second-card")
            expect(panel).to_contain_text("Nenhum lançamento neste cartão em março de 2027.")
            expect(panel.locator(".cards-invoice-now button")).to_have_count(0)

            # Pagamentos abrem o mesmo diálogo de antes.
            page.goto(url + "/#/cartoes?competencia=2026-12&cartao=second-card")
            panel.get_by_role("button", name="Pagar fatura", exact=True).click()
            dialog = page.get_by_role("dialog")
            expect(dialog).to_be_visible()
            dialog.get_by_role("button", name="Concluir", exact=True).click()
            expect(dialog).to_have_count(0)

            # Modo privacidade esconde os valores da tela.
            page.get_by_role("button", name="Modo privacidade", exact=True).click()
            expect(page.locator("main")).not_to_contain_text("R$ 425,00")
            expect(page.locator("main")).not_to_contain_text("R$ 18,33")
            page.get_by_role("button", name="Modo privacidade", exact=True).click()

            # Só leitura: nada foi gravado.
            assert page.evaluate("localStorage.getItem('finly-v2')") == saved
            assert not errors, errors

            # Etapa C: efeito reflexivo só no cartão escolhido, em tela larga com mouse.
            page, errors = open_page(fixture)
            page.goto(url + "/#/cartoes?competencia=2026-12&cartao=second-card")
            card = page.locator('.card-slot[aria-pressed="true"] .finly-card')
            expect(card).to_have_attribute("data-reflective", "on")
            expect(page.locator(".finly-card-plate")).to_have_count(1)
            box = card.bounding_box()
            page.mouse.move(box["x"] + box["width"] * 0.85, box["y"] + box["height"] * 0.2)
            page.wait_for_function("() => Math.abs(parseFloat(document.querySelector('.finly-card[data-reflective]').style.getPropertyValue('--rc-rotate-y'))) > 1")
            page.mouse.move(5, 5)
            page.wait_for_function("() => Math.abs(parseFloat(document.querySelector('.finly-card[data-reflective]').style.getPropertyValue('--rc-rotate-y'))) < 0.05")
            # Trocar de cartão leva o efeito junto; continua um só canvas.
            page.get_by_role("group", name="Cartões").get_by_role("button", name="Cartão sintético", exact=True).click()
            expect(page.locator(".finly-card-plate")).to_have_count(1)
            expect(page.locator('.card-slot[aria-pressed="true"] .finly-card-plate')).to_have_count(1)
            assert not errors, errors

            # Sem efeito: reduzir movimento, sem WebGL2 e celular ficam com o cartão em CSS.
            for label, page_errors in [
                ("reduzir movimento", open_page(fixture, reduced_motion="reduce")),
                ("sem WebGL2", open_page(fixture, extra="delete window.WebGL2RenderingContext;")),
                ("celular", open_page(fixture, width=390, has_touch=True, is_mobile=True)),
            ]:
                page, errors = page_errors
                page.goto(url + "/#/cartoes?competencia=2026-12&cartao=second-card")
                expect(page.locator(".finly-card")).to_have_count(2)
                page.wait_for_timeout(300)
                assert page.locator(".finly-card-plate").count() == 0, label
                if label == "celular":  # Tocar em qualquer ponto do lançamento abre a edição.
                    page.locator(".cards-row").filter(has_text="Contrato sintético").locator("strong").click(force=True)
                    expect(page.get_by_role("dialog")).to_be_visible()
                assert not errors, (label, errors)

            # Etapa D: editar cor e dados do cartão pela própria tela.
            page, errors = open_page(fixture)
            page.goto(url + "/#/cartoes?competencia=2026-12&cartao=second-card")
            page.get_by_role("button", name="Editar cartão", exact=True).click()
            dialog = page.get_by_role("dialog", name="Editar cartão")
            expect(dialog.get_by_role("radio", name="Automática", exact=True)).to_be_checked()
            dialog.get_by_text("Vinho", exact=True).click()
            dialog.get_by_label("Limite de crédito (opcional)", exact=True).fill("600,00")
            dialog.get_by_role("button", name="Salvar cartão", exact=True).click()
            expect(dialog).to_have_count(0)
            card = page.locator('.card-slot[aria-pressed="true"] .finly-card')
            expect(card).to_have_attribute("style", "--card-tint: #7a3e52;")
            expect(card).to_contain_text("R$ 525,00")
            expect(page.locator(".cards-limit")).to_contain_text("de R$ 600,00")
            stored = json.loads(page.evaluate("localStorage.getItem('finly-v2')"))
            saved_card = next(c for c in stored["entryLedger"]["cards"] if c["id"] == "second-card")
            assert saved_card["color"] == "vinho" and saved_card["limitCents"] == 60000, saved_card
            assert len(stored["entryLedger"]["operations"]) == len(fixture["entryLedger"]["operations"])
            page.reload()
            expect(card).to_have_attribute("style", "--card-tint: #7a3e52;")
            # Gerenciar cartões mostra a mesma cor e volta para automática.
            page.goto(url + "/#/configuracoes/financeiro?competencia=2026-12")
            page.locator('summary[data-setting="cards"]').click()
            page.get_by_role("group", name="Segundo cartão sintético").get_by_role("button", name="Editar cartão").click()
            colors = page.get_by_role("group", name="Cor do cartão")
            expect(colors.get_by_role("radio", name="Vinho", exact=True)).to_be_checked()
            colors.get_by_text("Automática", exact=True).click()
            page.get_by_role("button", name="Salvar cartão", exact=True).click()
            page.wait_for_function("() => !JSON.parse(localStorage.getItem('finly-v2')).entryLedger.cards.find(c => c.id === 'second-card').color")
            assert not errors, errors

            # "Novo cartão" na tela Cartões abre o cadastro com o nome em foco.
            page.goto(url + "/#/cartoes?competencia=2026-12")
            page.get_by_role("button", name="Novo cartão", exact=True).click()
            page.get_by_role("heading", name="Configurações", exact=True).wait_for()
            expect(page.locator('summary[data-setting="cards"]').locator("xpath=..")).to_have_attribute("open", "")
            expect(page.locator("details:has(> summary[data-setting=cards])").get_by_label("Nome do cartão", exact=True)).to_be_focused()
            assert "cartao=novo" in page.url

            # Base sem cartão: aviso com atalho para cadastrar.
            page, errors = open_page(empty, width=390)
            page.goto(url + "/#/cartoes?competencia=2026-12")
            page.get_by_role("heading", name="Nenhum cartão cadastrado").wait_for()
            page.get_by_role("button", name="Cadastrar cartão", exact=True).click()
            page.get_by_role("heading", name="Configurações", exact=True).wait_for()
            expect(page.locator("details:has(> summary[data-setting=cards])").get_by_label("Nome do cartão", exact=True)).to_be_focused()
            assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "tela larga demais no celular"
            assert not errors, errors
        print("PASS tela Cartões: seleção, fatura, limite, próximas faturas, filtros, privacidade, efeito reflexivo e reservas, cor e edição, #/fatura e base vazia.")
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
