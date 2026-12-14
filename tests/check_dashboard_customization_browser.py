"""Exercise the widget engine on the production build with disposable records."""
import json
import os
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
KEY = "finly-dashboard-v1"
RAW = subprocess.check_output(["node", "--input-type=module", "-e",
    "import {dashboardFixture} from './tests/fixtures/dashboard.mjs'; console.log(JSON.stringify(dashboardFixture()));"],
    cwd=ROOT, text=True).strip()
EXTRAS = ["Próximos vencimentos", "Notificações", "Planejamentos e metas", "Assinaturas",
          "Utilização dos cartões", "Gastos por categoria", "Receitas × despesas", "Evolução dos saldos registrados", "Porquinho"]


def button(page, name):
    return page.get_by_role("button", name=name, exact=True)


def preference(page):
    return page.evaluate(f"JSON.parse(localStorage.getItem('{KEY}'))")


def evidence(page, name):
    folder = os.environ.get("FINLY_DASHBOARD_EVIDENCE")
    if folder:
        page.screenshot(path=str(Path(folder) / f"{name}.png"), animations="disabled")


def assert_no_overflow(page):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")


def dashboard_page(browser, url, width, height, theme, reduced="reduce", mobile=False):
    context = browser.new_context(viewport={"width": width, "height": height}, reduced_motion=reduced,
                                  locale="pt-BR", has_touch=mobile, is_mobile=mobile)
    context.add_init_script(f"""if (!localStorage.getItem('finly-v2')) localStorage.setItem('finly-v2', {json.dumps(RAW)});
        localStorage.setItem('finly-react-theme', '{theme}');""")
    page = after_notification_setup(context.new_page())
    page.start_scripts = []
    page.on("request", lambda request: page.start_scripts.append(request.url) if request.resource_type == "script" else None)
    page.clock.set_fixed_time(datetime(2026, 12, 1, 12, tzinfo=timezone.utc))
    page.goto(url + "/#/visao-geral?competencia=2026-12")
    return context, page


def exercise(page):
    grid = page.locator(".dashboard-grid")
    trigger = button(page, "Personalizar dashboard")
    expect(page.locator(".home-primary-grid")).to_be_visible()
    expect(page.locator(".executive-dashboard .magic-card")).to_have_count(9)
    assert preference(page) is None
    assert not any("/WidgetGrid-" in url for url in page.start_scripts)
    trigger.focus()
    expect(page.get_by_role("tooltip")).to_have_text("Personalizar dashboard")
    trigger.press("Enter")
    expect(grid.locator("[data-widget]")).to_have_count(9)
    expect(grid.locator("[data-jiggle=true]")).to_have_count(9)
    assert preference(page) is None
    balance = grid.locator('[data-widget="balance"]')
    card = grid.get_by_role("group", name="Mover ou redimensionar Saldo projetado")
    expect(grid.locator(".widget-grip")).to_have_count(0)
    expect(balance.locator(".widget-tools button")).to_have_count(1)
    old = balance.bounding_box()
    card.press("Shift+ArrowRight")
    expect(card).to_be_focused()
    page.wait_for_function("w => document.querySelector('[data-widget=balance]').getBoundingClientRect().width > w + 2", arg=old["width"])
    button(page, "Desfazer").click()
    page.wait_for_function("w => Math.abs(document.querySelector('[data-widget=balance]').getBoundingClientRect().width - w) < 2", arg=old["width"])
    button(page, "Refazer").click()
    page.wait_for_function("w => document.querySelector('[data-widget=balance]').getBoundingClientRect().width > w + 2", arg=old["width"])
    card.press("ArrowDown")
    expect(card).to_be_focused()
    page.wait_for_function("y => document.querySelector('[data-widget=balance]').getBoundingClientRect().y > y + 2", arg=old["y"])
    button(page, "Desfazer").click()
    # Real pointer drag across other widgets invokes RGL's collision handling.
    balance.hover(position={"x": 24, "y": 22})
    box = card.bounding_box()
    target = grid.locator('[data-widget="spending"]').bounding_box()
    assert page.evaluate("([x,y]) => getComputedStyle(document.elementFromPoint(x,y)).cursor",
                         [box["x"] + 24, box["y"] + 22]) == "grab"
    page.mouse.move(box["x"] + 24, box["y"] + 22)
    page.mouse.down()
    page.mouse.move(target["x"] + 24, target["y"] + 28, steps=12)
    placeholder = grid.locator(".react-grid-placeholder")
    expect(placeholder).to_be_visible()
    expect(balance).to_have_css("cursor", "grabbing")
    expect(balance.locator("[data-jiggle]")).to_have_attribute("data-jiggle", "false")
    evidence(page, "encaixe")
    page.mouse.up()
    expect(placeholder).to_have_count(0)
    expect(button(page, "Refazer")).to_be_disabled()
    assert preference(page) is None

    # Resize through the RGL handle, in addition to the keyboard shortcut.
    handle = balance.locator(".react-resizable-handle-se")
    handle.hover()
    box = handle.bounding_box()
    height = balance.bounding_box()["height"]
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    page.mouse.down()
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2 + 55, steps=10)
    page.mouse.up()
    page.wait_for_function("h => document.querySelector('[data-widget=balance]').getBoundingClientRect().height > h + 20", arg=height)
    assert preference(page) is None

    def gallery():
        button(page, "Adicionar widgets").click()
        return page.get_by_role("dialog", name="Galeria de widgets")

    dialog = gallery()
    expect(dialog.locator("li")).to_have_count(18)
    for title in EXTRAS:
        button(dialog, f"Adicionar: {title}").click()
        expect(button(dialog, f"Adicionado: {title}")).to_have_attribute("aria-disabled", "true")
    button(dialog, "Adicionado: Próximos vencimentos").press("Enter")
    evidence(page, "galeria-1440")
    page.keyboard.press("Escape")
    expect(button(page, "Adicionar widgets")).to_be_focused()
    expect(grid.locator("[data-widget]")).to_have_count(18)
    expect(grid.get_by_text("Despesa sintética de dezembro", exact=True).first).to_be_visible()
    expect(grid.locator('[data-widget="subscriptions"]')).to_contain_text("Recorrência sintética mensal")
    expect(grid.locator('[data-widget="categories"] .recharts-surface')).to_be_visible()
    button(grid, "Ocultar Reserva protegida").click()
    expect(grid.locator('[data-widget="reserve"]')).to_have_count(0)
    button(page, "Desfazer").click()
    expect(grid.locator('[data-widget="reserve"]')).to_have_count(1)
    button(page, "Salvar alterações").click()
    expect(trigger).to_be_focused()
    expect(grid.locator(".widget-tools")).to_have_count(0)
    saved = preference(page)
    assert len(saved["visible"]) == 18
    for rows in saved["layouts"].values():
        for i, a in enumerate(rows):
            assert 0 <= a["x"] and a["x"] + a["w"] <= 12
            for b in rows[i+1:]:
                assert a["x"] + a["w"] <= b["x"] or b["x"] + b["w"] <= a["x"] or a["y"] + a["h"] <= b["y"] or b["y"] + b["h"] <= a["y"]
    page.reload()
    expect(grid.locator("[data-widget]")).to_have_count(18)
    expect(grid.locator('[data-widget="history"] .recharts-surface')).to_be_visible()
    assert preference(page) == saved
    box = balance.bounding_box()
    expect(balance).not_to_have_css("cursor", "grab")
    page.mouse.move(box["x"] + 24, box["y"] + 22)
    page.mouse.down()
    page.mouse.move(box["x"] + 24, box["y"] + 110, steps=8)
    expect(grid.locator(".react-grid-placeholder")).to_have_count(0)
    page.mouse.up()
    assert balance.bounding_box() == box and preference(page) == saved
    assert_no_overflow(page)
    page.evaluate("window.scrollTo(0, 0)")
    evidence(page, "personalizado-1440")

    button(page, "Modo privacidade").click()
    expect(grid.locator(".recharts-surface")).to_have_count(0)
    assert not grid.evaluate(r"""root => /R\$\s*[-−]?\s*\d/.test(root.textContent + root.innerHTML)""")
    expect(grid.get_by_text("Despesa sintética de dezembro", exact=True)).to_have_count(0)
    trigger.click()
    dialog = gallery()
    assert not dialog.evaluate(r"""root => /R\$\s*\d/.test(root.textContent)""")
    page.keyboard.press("Escape")
    button(page, "Restaurar layout original").click()
    reset = page.get_by_role("dialog", name="Restaurar layout original?")
    button(reset, "Restaurar na prévia").click()
    expect(grid.locator("[data-widget]")).to_have_count(9)
    button(page, "Cancelar").click()
    expect(grid.locator("[data-widget]")).to_have_count(18)
    assert preference(page) == saved
    trigger.click()
    button(page, "Restaurar layout original").click()
    button(page, "Restaurar na prévia").click()
    button(page, "Salvar alterações").click()
    expect(page.locator(".home-primary-grid")).to_be_visible()
    assert len(preference(page)["visible"]) == 9
    assert page.evaluate("localStorage.getItem('finly-v2')") == RAW

    page.emulate_media(reduced_motion="reduce")
    trigger.click()
    control = button(grid, "Conferir entradas")
    control.hover()
    box = control.bounding_box()
    page.mouse.down()
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] + 60, steps=8)
    expect(grid.locator(".react-grid-placeholder")).to_have_count(0)
    page.mouse.up()
    expect(button(page, "Desfazer")).to_be_disabled()
    control.click()
    expect(page.get_by_role("heading", name="Lançamentos", exact=True)).to_be_visible()


def matrix(browser, url):
    for width, height in [(1440, 900), (1366, 768), (768, 1024), (390, 844)]:
        for theme in ["graphite", "dark", "light"]:
            context, page = dashboard_page(browser, url, width, height, theme, mobile=width == 390)
            assert_no_overflow(page)
            expect(page.locator("html")).to_have_attribute("data-theme", theme)
            if width == 1366 and theme == "graphite":
                page.locator(".monthly-bars .recharts-surface").wait_for()
                evidence(page, "padrao-1366")
            button(page, "Personalizar dashboard").click()
            grid = page.locator(".dashboard-grid")
            first = grid.locator("[data-widget]").first
            expect(first).to_be_visible()
            expect(first.locator("[data-jiggle]")).to_have_attribute("data-jiggle", "false")
            assert first.locator("[data-jiggle]").evaluate("e => getComputedStyle(e).animationName") == "none"
            assert_no_overflow(page)
            if (width, theme) in [(768, "dark"), (390, "light")]:
                evidence(page, f"editor-{width}-{theme}")
                page.evaluate((ROOT / "node_modules/axe-core/axe.min.js").read_text())
                violations = page.evaluate("async () => (await axe.run(document.querySelector('.executive-dashboard'))).violations")
                assert not violations, [(v["id"], [n["target"] for n in v["nodes"]]) for v in violations]
            if width == 390 and theme == "graphite":
                spending = grid.locator("[data-widget=spending]")
                expect(spending.locator(".widget-month-total")).to_be_visible()
                expect(spending.locator(".monthly-bars")).to_be_hidden()
                spending.get_by_role("group", name="Mover ou redimensionar Gastos mensais").press("Shift+ArrowDown")
                expect(spending.locator(".monthly-bars")).to_be_visible()
                button(page, "Adicionar widgets").tap()
                button(page, "Adicionar: Próximos vencimentos").tap()
                page.get_by_role("dialog").get_by_role("button", name="Fechar").tap()
                expect(grid.locator("[data-widget=due]")).to_have_count(1)
                button(page, "Salvar alterações").tap()
                saved = preference(page)
                button(page, "Personalizar dashboard").tap()
                card = grid.get_by_role("group", name="Mover ou redimensionar Saldo projetado")
                card.evaluate("element => element.scrollIntoView({block: 'start'})")
                box = card.bounding_box()
                cdp = context.new_cdp_session(page)
                x, y = box["x"] + 18, box["y"] + 18
                cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]})
                for delta in range(15, round(box["height"]) + 131, 25):
                    cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x, "y": y + delta}]})
                expect(grid.locator(".react-grid-placeholder")).to_be_visible()
                cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
                expect(grid.locator(".react-grid-placeholder")).to_have_count(0)
                button(page, "Salvar alterações").tap()
                assert preference(page)["layouts"]["desktop"] == saved["layouts"]["desktop"]
                assert preference(page)["layouts"]["tablet"] == saved["layouts"]["tablet"]
                moved = preference(page)
                assert moved["layouts"]["mobile"] != saved["layouts"]["mobile"]
                page.reload()
                expect(grid.locator("[data-widget=balance]")).to_be_visible()
                assert preference(page) == moved
            assert page.evaluate("localStorage.getItem('finly-v2')") == RAW
            context.close()


def main():
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=ROOT / "dist"))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p:
            executable = Path("/usr/bin/chromium")
            browser = p.chromium.launch(executable_path=str(executable) if executable.exists() else None)
            url = f"http://127.0.0.1:{server.server_port}"
            context, page = dashboard_page(browser, url, 1440, 900, "graphite", reduced="no-preference")
            exercise(page)
            context.close()
            matrix(browser, url)
            context, page = dashboard_page(browser, url, 1366, 768, "graphite", reduced="no-preference")
            page.evaluate("localStorage.setItem('finly-react-appearance', JSON.stringify({reduceMotion:true}))")
            page.reload()
            button(page, "Personalizar dashboard").click()
            expect(page.locator("[data-widget=balance] [data-jiggle]")).to_have_attribute("data-jiggle", "false")
            page.evaluate("""() => {
                const save = Storage.prototype.setItem;
                Storage.prototype.setItem = function (key, value) {
                    if (key === 'finly-dashboard-v1') throw new DOMException('quota sintética', 'QuotaExceededError');
                    return save.call(this, key, value);
                };
            }""")
            button(page, "Salvar alterações").click()
            expect(page.get_by_role("alert")).to_contain_text("Não foi possível salvar o layout")
            expect(page.locator(".dashboard-editor")).to_be_visible()
            assert preference(page) is None
            assert page.evaluate("localStorage.getItem('finly-v2')") == RAW
            context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
    print("PASS: 18 widgets, arraste, colisões, teclado, redimensionamento, histórico, persistência, temas, privacidade e integridade")


if __name__ == "__main__":
    main()
