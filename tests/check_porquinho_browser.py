"""Porquinho on the production build, with isolated synthetic records and rates."""
import json
import os
import subprocess
from datetime import datetime, timedelta, timezone
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from notification_test_helpers import after_notification_setup
from pages_headers import PagesHandler

ROOT = Path(__file__).resolve().parents[1]
PERIOD = "2026-12"
FIXED_DATE = datetime(2026, 12, 7, 15, tzinfo=timezone.utc)
ROUTE = f"/#/porquinho?competencia={PERIOD}"


def button(scope, name):
    return scope.get_by_role("button", name=name, exact=True)


def state(page):
    return page.evaluate("JSON.parse(localStorage.getItem('finly-v2'))")


def capture(page, name):
    if folder := os.environ.get("FINLY_PORQUINHO_EVIDENCE"):
        page.screenshot(path=str(Path(folder) / f"{name}.png"), animations="disabled")


def setup(context, url, fixture=None, available=False, theme="graphite"):
    if fixture:
        context.add_init_script(f"if(!localStorage.getItem('finly-v2')) localStorage.setItem('finly-v2',{json.dumps(json.dumps(fixture))});")
    context.add_init_script(f"localStorage.setItem('finly-react-theme','{theme}');")
    if available is not None:
        def rates(route):
            code = "12" if ".sgs.12/" in route.request.url else "4389"
            row = [{"data": "04/12/2026", "valor": "0.04" if code == "12" else "10.60"}]
            route.fulfill(status=200 if available else 503, json=row if available else {},
                          headers={"Access-Control-Allow-Origin": url})
        context.route("https://api.bcb.gov.br/**", rates)
    page = after_notification_setup(context.new_page())
    page.clock.set_fixed_time(FIXED_DATE)
    page.goto(url + ROUTE)
    expect(page.get_by_role("heading", name="Porquinho", exact=True)).to_be_visible()
    expect(button(page, "Novo porquinho")).to_be_visible()
    return page


def create(page, name, cents, percent=None, double=False):
    button(page, "Novo porquinho").click()
    modal = page.get_by_role("dialog", name="Novo porquinho")
    modal.get_by_label("Nome", exact=True).fill(name)
    modal.get_by_label("Instituição financeira", exact=True).fill("Instituição sintética")
    modal.get_by_label("Saldo inicial", exact=True).fill(str(cents))
    if percent is not None:
        modal.get_by_label("Remunerado pelo CDI").check()
        modal.get_by_label("Percentual contratado do CDI").fill(str(percent))
    if double:
        # Two submit events in the same browser turn exercise the synchronous guard.
        modal.locator("form").evaluate("form => { form.requestSubmit(); form.requestSubmit(); }")
    else:
        button(modal, "Salvar").click()
    expect(modal).to_be_hidden()


def track(page, name):
    row = page.get_by_test_id("pig-item").filter(has=page.get_by_role("heading", name=name, exact=True))
    button(row, "Ver histórico").click()
    expect(page.get_by_role("heading", name="Histórico do porquinho")).to_be_focused()
    return row


def movement(page, kind, cents, account=None, origin=None):
    button(page, "Registrar movimentação").click()
    modal = page.get_by_role("dialog", name="Registrar movimentação")
    modal.get_by_label("Tipo de movimentação").select_option(kind)
    modal.get_by_label("Valor da movimentação").fill(str(cents))
    if account:
        modal.get_by_label("Conta de origem" if kind == "deposit" else "Conta de destino").select_option(account)
    if origin:
        modal.get_by_label("Operação relacionada").select_option(origin)
    button(modal, "Salvar").click()
    expect(modal).to_be_hidden()


def backup_roundtrip(browser, page, url):
    expected = state(page)["porquinhos"]
    page.goto(url + "/#/configuracoes/backup")
    with page.expect_download() as event:
        button(page, "Exportar backup JSON").click()
    item = Path(event.value.path()).read_bytes()
    assert json.loads(item)["porquinhos"] == expected
    with browser.new_context() as target:
        other = after_notification_setup(target.new_page())
        other.goto(url + "/#/configuracoes/backup")
        button(other, "Importar backup JSON ou ZIP").click()
        modal = other.get_by_role("dialog")
        modal.get_by_label("Selecionar arquivo JSON ou ZIP").set_input_files({
            "name": "sintetico.json", "mimeType": "application/json", "buffer": item,
        })
        expect(modal.get_by_text("Arquivo válido. Você pode continuar.")).to_be_visible()
        button(modal, "Continuar").click()
        expect(modal.get_by_text("Porquinhos preservados")).to_be_visible()
        button(modal, "Continuar").click()
        button(modal, "Restaurar dados").click()
        expect(modal).to_be_hidden()
        other.goto(url + ROUTE)
        expect(other.get_by_test_id("pig-total")).to_contain_text("2.590,00")
        assert state(other)["porquinhos"] == expected


def run(browser, url, fixture):
    with browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce", timezone_id="UTC") as context:
        page = setup(context, url)
        expect(page.get_by_text("Banco Central indisponível", exact=False)).to_be_visible()
        create(page, "Reserva A", 100000, double=True)
        create(page, "Reserva B", 50000)
        expect(page.get_by_test_id("pig-total")).to_contain_text("1.500,00")
        assert len(state(page)["porquinhos"]["items"]) == 2

    with browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce", timezone_id="UTC") as context:
        page = setup(context, url, fixture=fixture, available=True)
        expect(page.get_by_text("0,04% ao dia", exact=False)).to_be_visible()
        pattern = "https://api.bcb.gov.br/**"
        page.route(pattern, lambda route: route.abort())
        page.clock.set_fixed_time(FIXED_DATE + timedelta(minutes=2))
        button(page, "Atualizar CDI").click()
        expect(page.get_by_text("Última cotação desatualizada", exact=False)).to_be_visible()
        expect(page.get_by_text("0,04% ao dia", exact=False)).to_be_visible()
        page.unroute(pattern)
        page.clock.set_fixed_time(FIXED_DATE + timedelta(minutes=4))
        button(page, "Atualizar CDI").click()
        expect(page.get_by_text("Última cotação desatualizada", exact=False)).to_have_count(0)
        create(page, "Reserva mensal", 250000, 110)
        track(page, "Reserva mensal")
        movement(page, "deposit", 30000, "cash-a")
        movement(page, "withdrawal", 15000)
        movement(page, "yield-gross", 2500)
        origin = next(row for row in state(page)["porquinhos"]["items"][0]["movements"] if row["kind"] == "yield-gross")["id"]
        movement(page, "tax", 500, origin=origin)
        expect(page.get_by_test_id("pig-total")).to_contain_text("2.670,00")
        original = state(page)
        button(page, "Conciliar saldo").click()
        modal = page.get_by_role("dialog", name="Conciliar saldo")
        modal.get_by_label("Saldo informado pela instituição").fill("269000")
        modal.get_by_label("Classificação da diferença").select_option("adjustment-credit")
        modal.get_by_label("Justificativa ou observação").fill("Conferência sintética")
        button(modal, "Conferir diferença").click()
        expect(modal.get_by_role("region", name="Prévia da movimentação")).to_contain_text("20,00")
        assert state(page) == original
        capture(page, "conciliacao-desktop")
        button(modal, "Confirmar movimentação").click()
        expect(modal).to_be_hidden()
        expect(page.get_by_test_id("pig-total")).to_contain_text("2.690,00")

        # Simulate an actual storage event in a second tab and keep the draft.
        button(page, "Editar cadastro").click()
        modal = page.get_by_role("dialog", name="Editar porquinho")
        modal.get_by_label("Nome", exact=True).fill("Reserva editada")
        peer = context.new_page()
        peer.goto(url)
        peer.evaluate("""() => { const s = JSON.parse(localStorage.getItem('finly-v2'));
            s.revision++; localStorage.setItem('finly-v2', JSON.stringify(s)); }""")
        expect(modal.get_by_role("alert")).to_contain_text("Seu formulário foi mantido")
        expect(modal.get_by_label("Nome", exact=True)).to_have_value("Reserva editada")
        expect(button(modal, "Salvar")).to_be_disabled()
        button(modal, "Usar dados atualizados e revisar").click()
        button(modal, "Salvar").click()
        expect(modal).to_be_hidden()
        peer.close()
        expect(page.get_by_test_id("pig-total")).to_contain_text("2.690,00")

        button(page, "Registrar movimentação").click()
        modal = page.get_by_role("dialog", name="Registrar movimentação")
        modal.get_by_label("Tipo de movimentação").select_option("withdrawal")
        modal.get_by_label("Conta de destino").select_option("cash-a")
        modal.get_by_label("Houve retenção no resgate").check()
        modal.get_by_label("Valor bruto do resgate").fill("10000")
        modal.get_by_label("Imposto retido").fill("800")
        modal.get_by_label("Taxa retida").fill("200")
        button(modal, "Salvar").click()
        expect(modal.get_by_role("region", name="Prévia da movimentação")).to_contain_text("90,00")
        button(modal, "Confirmar movimentação").click()
        expect(modal).to_be_hidden()
        expect(page.get_by_test_id("pig-total")).to_contain_text("2.590,00")
        page.goto(url + f"/#/visao-geral?competencia={PERIOD}")
        expect(page.locator(".home-balance-bottom").first).to_contain_text("210,00")
        page.goto(url + ROUTE)
        row = track(page, "Reserva editada")
        page.get_by_text("Evolução confirmada", exact=True).click()
        expect(page.get_by_role("region", name="Histórico de saldo, capital e rendimento confirmado")).to_be_visible()
        capture(page, "historico-desktop")
        baseline = state(page)
        button(page, "Simular e comparar").click()
        page.get_by_label("Fonte da taxa").select_option("hypothetical")
        page.get_by_label("Taxa diária hipotética (%)").fill("0")
        page.get_by_label("Prazo em meses").fill("6")
        page.get_by_label("Aporte mensal").fill("30000")
        button(page, "Calcular projeção").click()
        expect(page.get_by_role("row", name="Saldo final estimado", exact=False)).to_contain_text("4.390,00")
        assert state(page) == baseline
        chart = page.get_by_role("region", name="Projeção estimada por mês")
        expect(chart).to_be_visible()
        chart.scroll_into_view_if_needed()
        capture(page, "simulacao-desktop")
        button(page, "Modo privacidade").click()
        expect(page.get_by_text("Gráfico oculto pelo modo privacidade.")).to_be_visible()
        assert not page.locator(".pig-page").evaluate(r"e => /R\$\s*[-−]?\s*\d/.test(e.innerText)")
        button(page, "Modo privacidade").click()
        button(page, "Voltar aos porquinhos").click()
        button(row, "Arquivar").click()
        modal = page.get_by_role("dialog", name="Arquivar porquinho")
        button(modal, "Arquivar porquinho").click()
        expect(modal).to_be_hidden()
        page.reload()
        expect(page.get_by_test_id("pig-total")).to_contain_text("2.590,00")
        row = track(page, "Reserva editada")
        expect(row.get_by_text("Arquivado", exact=False)).to_be_visible()
        assert len(state(page)["porquinhos"]["items"][0]["movements"]) == 6
        saved = state(page)
        backup_roundtrip(browser, page, url)

    with browser.new_context(viewport={"width": 1280, "height": 900}, timezone_id="UTC") as context:
        page = setup(context, url, fixture=saved, available=True)
        row = track(page, "Reserva editada")
        button(row, "Reativar").click()
        modal = page.get_by_role("dialog", name="Reativar porquinho")
        button(modal, "Reativar porquinho").click()
        expect(modal).to_be_hidden()
        button(page, "Alterar remuneração").click()
        modal = page.get_by_role("dialog", name="Alterar remuneração")
        modal.get_by_label("Remunerado pelo CDI").check()
        modal.get_by_label("Percentual contratado do CDI").fill("120")
        button(modal, "Salvar").click()
        expect(modal).to_be_hidden()
        expect(row.get_by_text("120% do CDI", exact=True)).to_be_visible()
        page.get_by_label("Tipo no histórico").select_option("adjustment-credit")
        button(page.get_by_role("row", name="Ajuste de crédito", exact=False), "Estornar").click()
        modal = page.get_by_role("dialog", name="Estornar movimentação")
        button(modal, "Confirmar estorno").click()
        expect(modal).to_be_hidden()
        expect(page.get_by_test_id("pig-total")).to_contain_text("2.570,00")
        page.get_by_label("Tipo no histórico").select_option("reversal")
        expect(page.get_by_role("row", name="Estorno de ajuste de crédito", exact=False)).to_be_visible()
    return saved


def matrix(browser, url, state_fixture):
    artifacts = {(1440, "graphite"): "lista-desktop", (768, "dark"): "lista-tablet-escuro", (390, "light"): "lista-celular-claro"}
    for width, height in [(1440, 900), (768, 1024), (390, 844)]:
        for theme in ["graphite", "dark", "light"]:
            with browser.new_context(viewport={"width": width, "height": height}, reduced_motion="reduce",
                                     has_touch=width < 800, timezone_id="UTC") as context:
                page = setup(context, url, fixture=state_fixture, available=True, theme=theme)
                expect(page.locator("html")).to_have_attribute("data-theme", theme)
                expect(page.get_by_test_id("pig-total")).to_contain_text("2.590,00")
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                if name := artifacts.get((width, theme)):
                    expect(page.get_by_text("0,04% ao dia", exact=False)).to_be_visible()
                    if width == 390 and os.environ.get("FINLY_PORQUINHO_EVIDENCE"):
                        page.screenshot(path=str(Path(os.environ["FINLY_PORQUINHO_EVIDENCE"]) / f"{name}.png"), full_page=True, animations="disabled")
                    else:
                        capture(page, name)
                    page.evaluate((ROOT / "node_modules/axe-core/axe.min.js").read_text())
                    violations = page.evaluate("async () => (await axe.run(document.querySelector('.pig-page'))).violations")
                    assert not violations, [(v["id"], [n["target"] for n in v["nodes"]]) for v in violations]
                opener = button(page, "Novo porquinho")
                opener.press("Enter")
                dialog = page.get_by_role("dialog", name="Novo porquinho")
                expect(dialog).to_be_visible()
                page.keyboard.press("Tab")
                assert dialog.evaluate("element => element.contains(document.activeElement)")
                page.keyboard.press("Escape")
                expect(opener).to_be_focused()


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
            saved = run(browser, url, fixture)
            matrix(browser, url, saved)
            if os.environ.get("FINLY_PORQUINHO_LIVE"):
                with browser.new_context() as context:
                    page = setup(context, url, available=None)
                    page.wait_for_function("!document.querySelector('.pig-cdi button:disabled')")
                    print("SGS ao vivo:", page.locator(".pig-cdi [role=status]").inner_text())
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
    print("PASS: Porquinho, saldos, conflitos, retenção líquida, conciliação, simulação, backup, privacidade, teclado e 9 combinações visuais")


if __name__ == "__main__":
    main()
