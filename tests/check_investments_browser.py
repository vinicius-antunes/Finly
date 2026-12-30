"""Investimentos on the production build, with synthetic records only."""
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
FIXED_DATE = datetime(2026, 12, 7, 15, tzinfo=timezone.utc)
ROUTE = "/#/investimentos?competencia=2026-12"


def button(scope, name):
    return scope.get_by_role("button", name=name, exact=True)


def state(page):
    return page.evaluate("JSON.parse(localStorage.getItem('finly-v2'))")


def rates(context, url, available=True):
    values = {"12": "0.05", "4389": "13.40", "11": "0.05", "432": "13.75", "433": "0.40", "195": "0.60"}

    def answer(route):
        code = route.request.url.split("bcdata.sgs.")[1].split("/")[0]
        route.fulfill(status=200 if available else 503, json=[{"data": "04/12/2026", "valor": values[code]}] if available else {},
                      headers={"Access-Control-Allow-Origin": url})
    context.route("https://api.bcb.gov.br/**", answer)


def open_page(context, url, fixture, available=True):
    rates(context, url, available)
    context.add_init_script(f"if(!localStorage.getItem('finly-v2')) localStorage.setItem('finly-v2',{json.dumps(json.dumps(fixture))});")
    page = after_notification_setup(context.new_page())
    page.clock.set_fixed_time(FIXED_DATE)
    page.goto(url + ROUTE)
    expect(page.get_by_role("heading", name="Investimentos", exact=True)).to_be_visible()
    return page


def movement(page, kind, cents, account="cash-a", tax=None):
    button(page, "Aplicar" if kind == "deposit" else "Resgatar").click()
    modal = page.get_by_role("dialog", name="Aplicar" if kind == "deposit" else "Resgatar")
    if tax:
        modal.get_by_label("Houve imposto ou taxa no resgate").check()
        modal.get_by_label("Valor bruto do resgate", exact=True).fill(str(cents))
        modal.get_by_label("Imposto retido", exact=True).fill(str(tax))
    else:
        modal.get_by_label("Valor", exact=True).fill(str(cents))
    modal.get_by_label("Conta de origem" if kind == "deposit" else "Conta de destino").select_option(account)
    button(modal, "Conferir").click()
    expect(modal.get_by_text("Não conta como receita nem despesa.")).to_be_visible()
    button(modal, "Confirmar").click()
    expect(modal).to_be_hidden()


def main():
    fixture = json.loads(subprocess.check_output(["node", "--input-type=module", "-e",
        "import {syntheticLedgerState} from './tests/fixtures/entry-ledger.mjs';console.log(JSON.stringify(syntheticLedgerState()));"],
        cwd=ROOT, text=True))
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=ROOT / "dist"))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as p:
            executable = Path("/usr/bin/chromium")
            browser = p.chromium.launch(executable_path=str(executable) if executable.exists() else None)
            context = browser.new_context(locale="pt-BR", timezone_id="America/Sao_Paulo", viewport={"width": 1440, "height": 1000})
            page = open_page(context, url, fixture)
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))

            # Porquinhos e Aplicações são abas de Investimentos; o menu tem um item só.
            names = page.locator("a[aria-label]").evaluate_all("links => links.map(link => link.getAttribute('aria-label'))")
            assert names.count("Investimentos") == 1 and "Porquinho" not in names, names
            expect(page.get_by_text("Cadastre um investimento", exact=False)).to_be_visible()

            before = state(page)
            button(page, "Novo investimento").click()
            modal = page.get_by_role("dialog", name="Novo investimento")
            modal.get_by_label("Nome", exact=True).fill("CDB sintético")
            modal.get_by_label("Instituição financeira", exact=True).fill("Banco sintético")
            modal.get_by_label("Produto").select_option("cdb")
            modal.get_by_label("Percentual do CDI", exact=True).fill("102")
            button(modal, "Salvar").click()
            expect(modal).to_be_hidden()
            saved = state(page)["investments"]["items"][0]
            assert saved["product"] == "cdb" and saved["index"] == {"kind": "cdi", "percent": 102}
            assert saved["tax"] == "ir-regressivo" and saved["startDate"] == "2026-12-07"
            expect(page.get_by_test_id("investment-item")).to_have_count(1)

            detail = page.locator(".pig-detail")
            expect(detail.get_by_role("heading", name="CDB sintético")).to_be_visible()
            movement(page, "deposit", 100000)
            expect(page.get_by_test_id("investments-total")).to_have_text("R$ 1.000,00")
            expect(detail.get_by_text("Valor aplicado, ainda sem extrato")).to_be_visible()

            button(page, "Atualizar saldo").click()
            modal = page.get_by_role("dialog", name="Atualizar saldo")
            modal.get_by_label("Saldo informado pela instituição", exact=True).fill("101234")
            button(modal, "Salvar").click()
            expect(modal).to_be_hidden()
            expect(page.get_by_test_id("investments-total")).to_have_text("R$ 1.012,34")
            expect(detail.get_by_text("Pelo extrato de 07/12/2026")).to_be_visible()

            movement(page, "withdrawal", 50000, tax=300)
            expect(page.get_by_test_id("investments-total")).to_have_text("R$ 512,34")
            breakdown = page.get_by_test_id("investment-breakdown")
            expect(breakdown).to_contain_text("índice de 04/12/2026")
            expect(breakdown).to_contain_text("Imposto de renda (22,5%)")
            # A conta fecha: aplicado + rendimento - descontos = você recebe.
            cents = breakdown.locator("dl > div").evaluate_all(r"""rows => rows.map(row => {
              const value = row.querySelector('dd').textContent;
              return (/^\s*[-−]/.test(value) ? -1 : 1) * Number(value.replace(/\D/g, ''));
            })""")
            assert sum(cents[:-1]) == cents[-1] and cents[0] == 50000, cents
            expect(detail.locator(".pig-latest li")).to_have_count(2)
            expect(detail.locator(".pig-latest li").first).to_contain_text("Resgate")
            expect(page.get_by_test_id("investments-estimate")).to_be_visible()
            after = state(page)
            # Account leg: -1.000,00 + 497,00; ledger operations untouched (no income or expense created).
            assert after["entryLedger"]["operations"] == before["entryLedger"]["operations"]
            rows = after["investments"]["items"][0]["movements"]
            assert [r["kind"] for r in rows] == ["deposit", "withdrawal"] and rows[1]["withholding"]["taxCents"] == 300

            # Withdrawal above the informed balance is refused.
            button(page, "Resgatar").click()
            modal = page.get_by_role("dialog", name="Resgatar")
            modal.get_by_label("Valor", exact=True).fill("99999999")
            modal.get_by_label("Conta de destino").select_option("cash-a")
            button(modal, "Conferir").click()
            button(modal, "Confirmar").click()
            expect(modal.get_by_role("alert")).to_contain_text("maior que o saldo")
            button(modal, "Voltar à edição").click()
            button(modal, "Cancelar").click()

            if shots := __import__("os").environ.get("FINLY_INVESTMENTS_EVIDENCE"):
                page.screenshot(path=shots + "/desktop.png", full_page=True)
            # Reload keeps everything.
            page.reload()
            expect(page.get_by_test_id("investments-total")).to_have_text("R$ 512,34")

            # Simulator: same rules as the estimate, nothing saved.
            stored = state(page)
            button(page, "Simular e comparar").click()
            sim = page.get_by_role("region", name="Simular e comparar investimentos")
            sim.get_by_label("Valor inicial", exact=True).fill("1000000")
            sim.get_by_label("Prazo em meses", exact=True).fill("12")
            button(sim, "Comparar").click()
            rows = sim.get_by_test_id("simulation-row")
            expect(rows).to_have_count(4)
            # CDI 0,05% a.d.: LCI 90% isenta rende mais que CDB 100% com IR 17,5%; poupança fica por último.
            expect(rows.first).to_contain_text(re.compile("LCI/LCA 90% do CDI.*Melhor resultado"))
            expect(rows.last).to_contain_text("Poupança")
            expect(sim.get_by_text("Índices de 04/12/2026", exact=False)).to_be_visible()
            sim.get_by_text("Incluir Tesouro Prefixado e IPCA+").click()
            sim.get_by_label("Tesouro Prefixado (% ao ano)").fill("12,5")
            button(sim, "Comparar").click()
            expect(rows).to_have_count(5)
            expect(sim.get_by_text("Tesouro Prefixado 12,5% a.a.")).to_be_visible()
            sim.get_by_label("Prazo em meses", exact=True).fill("0")
            sim.get_by_label("Prazo em meses", exact=True).evaluate("input => input.form.noValidate = true")
            button(sim, "Comparar").click()
            expect(sim.get_by_role("alert")).to_have_text("Informe um prazo de 1 a 600 meses.")
            assert state(page) == stored
            if shots := __import__("os").environ.get("FINLY_INVESTMENTS_EVIDENCE"):
                page.screenshot(path=shots + "/simulator.png", full_page=True)
            page.locator(".pig-return").click()
            expect(page.get_by_test_id("investment-item")).to_have_count(1)

            # Visão geral: total informado dos investimentos no cartão da reserva.
            page.goto(url + "/#/visao-geral?competencia=2026-12")
            expect(page.get_by_test_id("home-investments")).to_have_text("R$ 512,34")
            page.goto(url + ROUTE)
            expect(page.get_by_test_id("investments-total")).to_have_text("R$ 512,34")
            assert not errors, errors

            # Mobile layout: page usable without horizontal overflow.
            mobile = browser.new_context(locale="pt-BR", timezone_id="America/Sao_Paulo", viewport={"width": 390, "height": 844})
            phone = open_page(mobile, url, json.loads(json.dumps(after)), available=False)
            expect(button(phone, "Novo investimento")).to_be_visible()
            # No celular a lista vem primeiro; abrir e voltar mostra uma parte de cada vez.
            detail, total = phone.locator(".pig-detail"), phone.get_by_test_id("investments-total")
            expect(detail).to_be_hidden()
            phone.get_by_test_id("investment-item").get_by_role("button").click()
            expect(detail.get_by_role("heading", name="CDB sintético")).to_be_focused()
            expect(total).to_be_hidden()
            expect(button(detail, "Estornar")).to_have_count(2)
            # Offline without cache: no invented estimate.
            expect(phone.get_by_text("Estimativa indisponível · CDI indisponível")).to_be_visible()
            expect(phone.get_by_test_id("investments-estimate")).to_have_count(0)
            width = phone.evaluate("document.documentElement.scrollWidth")
            box = button(detail, "Estornar").first.bounding_box()
            assert box["x"] >= 0 and box["x"] + box["width"] <= 390, box
            button(phone, "Voltar aos investimentos").click()
            expect(phone.get_by_test_id("investment-item").get_by_role("button")).to_be_focused()
            expect(total).to_be_visible()
            if shots:
                phone.screenshot(path=shots + "/mobile.png", full_page=True)
            assert width <= 390, width
            # Simulator on the phone, offline: CDI-based rows say unavailable, prefixado still compares.
            button(phone, "Simular e comparar").click()
            sim = phone.get_by_role("region", name="Simular e comparar investimentos")
            sim.get_by_label("Aporte mensal", exact=True).fill("50000")
            sim.get_by_text("Incluir Tesouro Prefixado e IPCA+").click()
            sim.get_by_label("Tesouro Prefixado (% ao ano)").fill("12")
            button(sim, "Comparar").click()
            expect(sim.get_by_test_id("simulation-row")).to_have_count(5)
            expect(sim.get_by_text("CDI indisponível", exact=True)).to_have_count(2)
            expect(sim.get_by_test_id("simulation-row").first).to_contain_text(re.compile("Tesouro Prefixado 12% a.a..*Melhor resultado"))
            width = phone.evaluate("document.documentElement.scrollWidth")
            if shots:
                phone.screenshot(path=shots + "/simulator-mobile.png", full_page=True)
            assert width <= 390, width
            browser.close()
    finally:
        server.shutdown()
    print("PASS Investimentos: barra lateral, cadastro, aplicação, extrato, resgate com IR, recusa acima do saldo, simulador, Visão geral e celular.")


if __name__ == "__main__":
    main()
