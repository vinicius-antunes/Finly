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
from entry_views import current_view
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
    expect(page.get_by_role("heading", name="Investimentos", exact=True)).to_be_visible()
    current_view(page, "Porquinhos")
    expect(button(page, "Novo porquinho")).to_be_visible()
    return page


def create(page, name, cents, percent=None, double=False, target=None):
    button(page, "Novo porquinho").click()
    modal = page.locator(".pig-quick")
    modal.get_by_label("Nome do porquinho", exact=True).fill(name)
    # O contorno de foco cabe no formulário (que corta o excesso) e o formulário rola em tela baixa.
    assert modal.get_by_label("Nome do porquinho", exact=True).evaluate("""e => {
      const form = e.closest('form'), style = getComputedStyle(e), out = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
      const field = e.getBoundingClientRect(), box = form.getBoundingClientRect();
      return style.outlineStyle === 'solid' && field.left - out >= box.left && field.right + out <= box.right
        && getComputedStyle(form).overflowY === 'auto';
    }""")
    button(modal, "Continuar").click()
    if target:
        modal.get_by_label("Meta (opcional)", exact=True).fill(str(target))
        modal.get_by_label("Quanto quer guardar por mês? (opcional)", exact=True).fill("50000")
    button(modal, "Continuar").click()
    modal.get_by_label("Banco ou lugar", exact=True).fill("Instituição sintética")
    modal.get_by_label("Já tem quanto lá? (opcional)", exact=True).fill(str(cents))
    if percent is None:
        modal.get_by_label("Rendimento", exact=True).select_option("none")
    else:
        modal.get_by_label("Rendimento", exact=True).select_option("other")
        modal.get_by_label("Percentual do CDI", exact=True).fill(str(percent))
    if double:
        # Two submit events in the same browser turn exercise the synchronous guard.
        modal.locator("form").evaluate("form => { form.requestSubmit(); form.requestSubmit(); }")
    else:
        button(modal, "Criar porquinho").click()
    expect(modal).to_be_hidden()


def option(page, name):
    """Ações menos usadas ficam em "Mais opções", no detalhe do porquinho."""
    if not page.locator(".pig-more").evaluate("e => e.open"):
        page.locator(".pig-more > summary").click()
    button(page.locator(".pig-detail"), name).click()


def track(page, name):
    row = page.get_by_test_id("pig-item").filter(has=page.get_by_text(name, exact=True))
    row.get_by_role("button").click()
    expect(page.locator("#pig-detail-heading")).to_be_focused()
    option(page, "Histórico completo")
    expect(page.get_by_role("heading", name="Histórico do porquinho")).to_be_focused()
    return row


def movement(page, kind, cents, account=None, origin=None):
    option(page, "Registrar movimentação")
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
        button(page, "Simular e comparar").click()
        expect(page.get_by_text("CDI indisponível no momento")).to_be_visible()
        page.locator(".pig-return").click()
        create(page, "Reserva A", 100000, double=True)
        create(page, "Reserva B", 50000)
        expect(page.get_by_test_id("pig-total")).to_contain_text("1.500,00")
        assert len(state(page)["porquinhos"]["items"]) == 2

    with browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce", timezone_id="UTC") as context:
        page = setup(context, url, fixture=fixture, available=True)
        button(page, "Simular e comparar").click()
        expect(page.get_by_text("% ao ano, em", exact=False)).to_be_visible()
        pattern = "https://api.bcb.gov.br/**"
        page.route(pattern, lambda route: route.abort())
        page.clock.set_fixed_time(FIXED_DATE + timedelta(minutes=2))
        page.get_by_role("button", name="Atualizar CDI").click()
        expect(page.get_by_text("(desatualizado)", exact=False)).to_be_visible()
        expect(page.get_by_text("% ao ano, em", exact=False)).to_be_visible()
        page.unroute(pattern)
        page.clock.set_fixed_time(FIXED_DATE + timedelta(minutes=4))
        page.get_by_role("button", name="Atualizar CDI").click()
        expect(page.get_by_text("(desatualizado)", exact=False)).to_have_count(0)
        page.locator(".pig-return").click()
        create(page, "Reserva mensal", 250000, 110)
        track(page, "Reserva mensal")
        movement(page, "deposit", 30000, "cash-a")
        movement(page, "withdrawal", 15000)
        movement(page, "yield-gross", 2500)
        origin = next(row for row in state(page)["porquinhos"]["items"][0]["movements"] if row["kind"] == "yield-gross")["id"]
        movement(page, "tax", 500, origin=origin)
        expect(page.get_by_test_id("pig-total")).to_contain_text("2.670,00")
        original = state(page)
        option(page, "Conciliar saldo")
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
        option(page, "Editar cadastro")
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

        option(page, "Registrar movimentação")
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
        page.locator(".pig-form summary").click()
        page.get_by_label("Fonte da taxa").select_option("hypothetical")
        page.get_by_label("Taxa diária (%)").fill("0")
        page.get_by_label("Prazo em meses").fill("6")
        page.get_by_label("Aporte mensal").fill("30000")
        button(page, "Comparar").click()
        expect(page.locator(".sim-pair strong").first).to_contain_text("4.390,00")
        expect(page.get_by_text("As duas rendem o mesmo.")).to_be_visible()
        assert state(page) == baseline
        chart = page.get_by_role("region", name="Rendimento acumulado por mês")
        expect(chart).to_be_visible()
        chart.scroll_into_view_if_needed()
        capture(page, "simulacao-desktop")
        button(page, "Modo privacidade").click()
        expect(page.get_by_text("Gráfico oculto pelo modo privacidade.")).to_be_visible()
        assert not page.locator(".pig-page").evaluate(r"e => /R\$\s*[-−]?\s*\d/.test(e.innerText)")
        button(page, "Modo privacidade").click()
        page.locator(".pig-return").click()
        option(page, "Arquivar")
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
        option(page, "Reativar")
        modal = page.get_by_role("dialog", name="Reativar porquinho")
        button(modal, "Reativar porquinho").click()
        expect(modal).to_be_hidden()
        option(page, "Alterar remuneração")
        modal = page.get_by_role("dialog", name="Alterar remuneração")
        modal.get_by_label("Remunerado pelo CDI").check()
        modal.get_by_label("Percentual contratado do CDI").fill("120")
        button(modal, "Salvar").click()
        expect(modal).to_be_hidden()
        expect(page.locator(".pig-detail-head").get_by_text("120% do CDI", exact=False)).to_be_visible()
        page.get_by_label("Tipo no histórico").select_option("adjustment-credit")
        button(page.get_by_role("row", name="Ajuste de crédito", exact=False), "Estornar").click()
        modal = page.get_by_role("dialog", name="Estornar movimentação")
        button(modal, "Confirmar estorno").click()
        expect(modal).to_be_hidden()
        expect(page.get_by_test_id("pig-total")).to_contain_text("2.570,00")
        page.get_by_label("Tipo no histórico").select_option("reversal")
        expect(page.get_by_role("row", name="Estorno de ajuste de crédito", exact=False)).to_be_visible()
    return saved


def goals(browser, url, fixture):
    """Guardar, resgatar, atualizar saldo, meta em Planejamentos, cofrinho levado e Desfazer."""
    with browser.new_context(viewport={"width": 1280, "height": 900}, reduced_motion="reduce", timezone_id="UTC") as context:
        page = setup(context, url, fixture=fixture, available=True)
        create(page, "Viagem sintética", 100000, target=600000)
        total, detail = page.get_by_test_id("pig-total"), page.locator(".pig-detail")
        expect(detail).to_contain_text("Faltam R$ 5.000,00")
        button(detail, "Guardar").click()
        modal = page.locator(".pig-quick")
        button(modal, "Registrar").click()
        expect(modal.get_by_role("alert")).to_contain_text("maior que zero")
        button(modal, "+ R$ 100").click()
        button(modal, "+ R$ 50").click()
        expect(modal.locator(".pig-effect")).to_contain_text("1.150,00")
        button(modal, "Registrar").click()
        expect(modal).to_be_hidden()
        expect(total).to_contain_text("1.150,00")
        button(page.locator(".success-toast").filter(has_text="guardados em"), "Desfazer").click()
        expect(total).to_contain_text("1.000,00")
        button(detail, "Resgatar").click()
        modal.get_by_label("Quanto você resgatou?", exact=True).fill("999999")
        button(modal, "Registrar resgate").click()
        expect(modal.get_by_role("alert")).to_contain_text("O porquinho tem R$ 1.000,00")
        modal.get_by_label("Quanto você resgatou?", exact=True).fill("20000")
        button(modal, "Registrar resgate").click()
        expect(total).to_contain_text("800,00")
        button(detail, "Atualizar saldo").click()
        modal.get_by_label("Quanto o banco mostra agora?", exact=True).fill("81234")
        expect(modal.locator(".pig-effect")).to_contain_text("12,34")
        button(modal, "Atualizar").click()
        expect(detail).to_contain_text("Rendeu R$ 12,34")
        assert state(page)["porquinhos"]["items"][0]["movements"][-1]["kind"] == "yield-net"

        # A meta aparece em Planejamentos com o mesmo dinheiro; a outra ainda está no cofrinho.
        page.goto(url + f"/#/planejamentos?competencia={PERIOD}")
        card = page.locator(".planning-goal").filter(has_text="Viagem sintética")
        expect(card).to_contain_text("812,34")
        button(page, "Nova meta").click()
        page.get_by_label("Nome da meta").fill("Celular sintético")
        page.get_by_label("Preço estimado").fill("260000")
        page.get_by_label("Valor inicial").fill("32000")
        page.get_by_label("O dinheiro inicial já foi", exact=False).check()
        button(page, "Salvar meta").click()
        phone = page.locator(".planning-goal").filter(has_text="Celular sintético")
        free = page.locator(".planning-stat").filter(has_text="Livre no mês").locator("dd").inner_text()
        phone.get_by_label("Mais ações de Celular sintético").click()
        button(phone, "Levar para um porquinho").click()
        modal.get_by_label("Banco ou lugar", exact=True).fill("Banco sintético")
        button(modal, "Levar R$ 320,00").click()
        expect(modal).to_be_hidden()
        expect(total).to_contain_text("1.132,34")
        saved = state(page)
        moved = next(row for row in saved["planning"]["goals"] if row["name"] == "Celular sintético")
        assert sum(row["delta"] for row in moved["movements"]) == 0
        page.goto(url + f"/#/planejamentos?competencia={PERIOD}")
        expect(phone).to_contain_text("320,00")
        assert page.locator(".planning-stat").filter(has_text="Livre no mês").locator("dd").inner_text() == free
        button(phone, "Abrir porquinho").click()
        expect(detail.get_by_role("heading", name="Celular sintético")).to_be_visible()
        page.goto(url + f"/#/visao-geral?competencia={PERIOD}")
        expect(page.get_by_test_id("home-porquinhos")).to_contain_text("1.132,34")
        page.locator(".finance-sidebar").get_by_role("link", name="Investimentos", exact=True).press("Enter")
        current_view(page, "Porquinhos")
        page.get_by_role("link", name="Aplicações", exact=True).click()
        current_view(page, "Aplicações")
        expect(button(page, "Novo investimento")).to_be_visible()

        page.set_viewport_size({"width": 390, "height": 844})
        page.goto(url + ROUTE)
        expect(detail).to_be_hidden()
        page.get_by_test_id("pig-item").first.get_by_role("button").click()
        expect(detail).to_be_visible()
        expect(total).to_be_hidden()
        button(page, "Voltar aos porquinhos").click()
        expect(total).to_be_visible()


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
                    if width == 390 and os.environ.get("FINLY_PORQUINHO_EVIDENCE"):
                        page.screenshot(path=str(Path(os.environ["FINLY_PORQUINHO_EVIDENCE"]) / f"{name}.png"), full_page=True, animations="disabled")
                    else:
                        capture(page, name)
                    page.evaluate((ROOT / "node_modules/axe-core/axe.min.js").read_text())
                    violations = page.evaluate("async () => (await axe.run(document.querySelector('.pig-page'))).violations")
                    assert not violations, [(v["id"], [n["target"] for n in v["nodes"]]) for v in violations]
                opener = button(page, "Novo porquinho")
                opener.press("Enter")
                dialog = page.get_by_role("dialog", name="Para que você quer guardar?")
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
            goals(browser, url, fixture)
            matrix(browser, url, saved)
            if os.environ.get("FINLY_PORQUINHO_LIVE"):
                with browser.new_context() as context:
                    page = setup(context, url, available=None)
                    button(page, "Simular e comparar").click()
                    page.wait_for_function("!document.querySelector('.inv-index:disabled')")
                    print("SGS ao vivo:", page.locator(".inv-index").inner_text())
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
    print("PASS: Porquinho, saldos, conflitos, retenção líquida, conciliação, simulação, backup, privacidade, teclado e 9 combinações visuais")


if __name__ == "__main__":
    main()
