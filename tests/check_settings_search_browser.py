"""Settings appearance, privacy and keyboard search on the production build."""
from notification_test_helpers import after_notification_setup
import json
import subprocess
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from pages_headers import PagesHandler
from settings_helpers import open_settings_section

ROOT = Path(__file__).resolve().parents[1]


def exercise(page, origin, raw):
    page.goto(origin + "/#/configuracoes/aparencia?competencia=2026-11")
    panel = page.locator(".settings-panel")
    search = page.get_by_role("searchbox", name="Buscar nas configurações")
    results = page.get_by_role("list", name="Resultados da busca")
    html = page.locator("html")
    rays = page.locator(".rays-backdrop")
    sidebar = page.locator('[data-slot="sidebar"]')

    # A busca fica só na página inicial de Configurações.
    def home():
        if page.locator(".settings-back").count():
            page.locator(".settings-back").click()
        page.locator(".settings-home").wait_for()

    def find(query, phrase, tab, keyboard=False):
        home()
        search.fill(query)
        result = results.get_by_role("button").filter(has_text=phrase)
        expect(result).to_contain_text(tab)
        if keyboard:
            search.press("ArrowDown")
            expect(result).to_be_focused()
            result.press("Enter")
        else:
            result.click()
        expect(page.get_by_role("region", name="Configurações: " + tab, exact=True)).to_be_visible()
        expect(page.get_by_role("heading", name=tab, exact=True, level=1)).to_be_visible()
        expect(search).to_have_count(0)
        expect(results).to_have_count(0)

    expect(panel.locator(".theme-sample")).to_have_count(3)
    palettes = panel.locator(".theme-sample").evaluate_all(
        "(items) => items.map(node => getComputedStyle(node).getPropertyValue('--primary').trim())"
    )
    assert len(set(palettes)) == 3
    for theme, name in [("dark", "Escuro Padrão"), ("light", "Claro"), ("graphite", "Dark Aurora")]:
        button = panel.get_by_role("button", name=name, exact=True)
        button.click()
        expect(html).to_have_attribute("data-theme", theme)
        expect(button).to_have_attribute("aria-pressed", "true")
        page.reload()
        expect(html).to_have_attribute("data-theme", theme)
        expect(button).to_have_attribute("aria-pressed", "true")

    light = panel.get_by_role("switch", name="Efeitos de luz", exact=True)
    hover = panel.get_by_role("switch", name="Expandir menu lateral ao passar o mouse", exact=True)
    motion = panel.get_by_role("switch", name="Reduzir animações", exact=True)
    page.emulate_media(reduced_motion="no-preference")
    expect(rays).to_have_attribute("data-animated", "true")
    light.uncheck()
    expect(rays).to_be_hidden()
    hover.uncheck()
    motion.check()
    assert html.evaluate("node => node.hasAttribute('data-finly-reduce-motion')")
    page.reload()
    expect(light).not_to_be_checked()
    expect(hover).not_to_be_checked()
    expect(motion).to_be_checked()
    expect(rays).to_be_hidden()
    page.mouse.move(25, 300)
    expect(sidebar).to_have_attribute("data-state", "collapsed")
    page.keyboard.press("Control+b")
    expect(sidebar).to_have_attribute("data-state", "expanded")
    page.keyboard.press("Control+b")
    expect(sidebar).to_have_attribute("data-state", "collapsed")
    hover.check()
    page.mouse.move(25, 300)
    expect(sidebar).to_have_attribute("data-state", "expanded")
    page.mouse.move(500, 200)
    expect(sidebar).to_have_attribute("data-state", "collapsed")
    light.check()
    expect(rays).to_be_visible()
    expect(rays).to_have_attribute("data-animated", "false")
    assert light.evaluate("node => parseFloat(getComputedStyle(node).transitionDuration) <= 0.001")
    motion.uncheck()
    expect(rays).to_have_attribute("data-animated", "true")
    page.emulate_media(reduced_motion="reduce")
    expect(panel).to_contain_text("O sistema já está reduzindo o movimento")
    expect(rays).to_have_attribute("data-animated", "false")
    expect(motion).not_to_be_checked()

    find("LIGHT rays", "Efeitos de luz", "Aparência", keyboard=True)
    expect(light).to_be_focused()
    find("limite de CREDITO", "Limite de crédito", "Financeiro", keyboard=True)
    expect(panel.get_by_label("Limite de crédito (opcional)", exact=True)).to_be_focused()
    assert panel.locator('summary[data-setting="cards"]').evaluate("(summary) => summary.parentElement.open")
    find("backup exportar criptografado", "Backup criptografado por senha", "Backup e dados")
    expect(panel.get_by_label("Senha para criptografar", exact=True)).to_be_focused()
    find("lembrar de exportar", "Lembrar de exportar", "Backup e dados")
    expect(panel.get_by_role("combobox", name="Lembrar de exportar", exact=True)).to_be_focused()
    find("instalacao e apis", "Instalação e APIs", "Diagnóstico")
    details = panel.locator('[data-setting="diagnostics-installation"]')
    expect(details).to_be_focused()
    assert details.evaluate("(summary) => summary.parentElement.open")
    find("Sobre o Finly", "Sobre o Finly", "Sobre")
    expect(panel.get_by_role("heading", name="Finly", exact=True)).to_be_focused()
    find("privacidade visual", "Modo privacidade", "Privacidade")
    privacy = panel.get_by_role("switch", name="Modo privacidade", exact=True)
    header = page.get_by_role("button", name="Modo privacidade", exact=True)
    expect(privacy).to_be_focused()
    privacy.check()
    expect(header).to_have_attribute("aria-pressed", "true")
    page.reload()
    expect(privacy).to_be_checked()
    header.click()
    expect(privacy).not_to_be_checked()
    header.click()
    find("SALARIO liquido", "Salário líquido", "Financeiro")
    reveal = panel.locator('[data-setting="salary"]').get_by_role("button", name="Revelar valor", exact=True)
    expect(reveal).to_be_focused()
    reveal.click()
    expect(panel.get_by_label("Salário líquido", exact=True)).to_be_visible()
    expect(header).to_have_attribute("aria-pressed", "true")

    home()
    search.fill("Operação sintética privada")
    expect(page.get_by_role("status").filter(has_text="Nenhuma configuração encontrada")).to_be_visible()
    search.press("Escape")
    expect(search).to_have_value("")
    search.fill("backup")
    page.get_by_role("button", name="Limpar busca", exact=True).click()
    expect(search).to_be_focused()
    expect(search).to_have_value("")
    assert page.evaluate("localStorage.getItem('finly-v2')") == raw

    # Com os valores visíveis: a auditoria abaixo olha as telas como a pessoa usa.
    header.click()
    expect(header).to_have_attribute("aria-pressed", "false")
    for theme, width in [("Dark Aurora", 1440), ("Escuro Padrão", 768), ("Claro", 390)]:
        page.set_viewport_size({"width": width, "height": 844})
        open_settings_section(page, "Aparência")
        panel.get_by_role("button", name=theme, exact=True).click()
        def audit():
            # O nome do botão é o título; a frase menor vai como descrição. A regra desligada não aceita essa separação.
            page.evaluate((ROOT / "node_modules/axe-core/axe.min.js").read_text())
            violations = page.evaluate("async () => (await axe.run(document.querySelector('main'), {rules: {'label-content-name-mismatch': {enabled: false}}})).violations")
            assert not violations, [(item["id"], [node["target"] for node in item["nodes"]]) for item in violations]
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        for section in ("Financeiro", "Categorias", "Aparência", "Privacidade", "Notificações", "Backup e dados", "Diagnóstico", "Sobre"):
            open_settings_section(page, section)
            expect(page.get_by_label("Mês de referência", exact=True)).to_have_count(0)
            audit()
        home()
        search.fill("backup")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        audit()
        if width != 768:
            page.screenshot(path=f"/tmp/finly-aj008-5b-{width}.png", full_page=True)
        search.press("Escape")
    assert page.evaluate("localStorage.getItem('finly-v2')") == raw


def main():
    raw = subprocess.check_output(
        ["node", "--input-type=module", "-e",
         "import {syntheticLedgerState} from './tests/fixtures/entry-ledger.mjs';"
         "console.log(JSON.stringify(syntheticLedgerState()))"],
        cwd=ROOT, text=True,
    ).strip()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=ROOT / "dist"))
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as pw:
            chromium = Path("/usr/bin/chromium")
            browser = pw.chromium.launch(executable_path=str(chromium) if chromium.exists() else None)
            context = browser.new_context(viewport={"width": 1440, "height": 900})
            context.add_init_script(f"if (!localStorage.getItem('finly-v2')) localStorage.setItem('finly-v2', {json.dumps(raw)});")
            exercise(after_notification_setup(context.new_page()), origin, raw)
            context.close()
            context = browser.new_context(viewport={"width": 700, "height": 844}, has_touch=True, is_mobile=True)
            page = after_notification_setup(context.new_page())
            page.goto(origin + "/#/configuracoes/privacidade?competencia=2026-11")
            page.get_by_role("button", name="Alternar menu", exact=True).tap()
            expect(page.get_by_role("link", name="Visão geral", exact=True)).to_be_visible()
            page.keyboard.press("Escape")
            expect(page.get_by_role("region", name="Configurações: Privacidade", exact=True)).to_be_visible()
            context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
    print("PASS: temas, persistência, Light Rays, sidebar, movimento, privacidade, busca, foco e responsividade")


if __name__ == "__main__":
    main()
