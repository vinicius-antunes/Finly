"""Notification onboarding, filters, preferences and privacy on a synthetic installation."""
import json
import subprocess
from datetime import datetime, timezone
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import expect, sync_playwright
from pages_headers import PagesHandler

ROOT = Path(__file__).resolve().parents[1]
KEY = "finly-notifications-v1"

def main():
    raw = subprocess.check_output(["node", "--input-type=module", "-e", """
      import { syntheticCreditState } from './tests/fixtures/credit-ledger.mjs';
      const s = syntheticCreditState();
      Object.assign(s.entryLedger.cards.find(c=>c.id==='second-card'), {closingDay: 1, dueDay: 4, onClosingDay:'next', limitCents:11000});
      s.entryLedger.operations.push({id:'near-notification',type:'expense',description:'Despesa sintética do teste',amountCents:12345,dueDate:'2026-12-04',period:'2026-12',cancelled:false});
      console.log(JSON.stringify(s));
    """], cwd=ROOT, text=True).strip()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=ROOT / "dist"))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path="/usr/bin/chromium")
            for width, theme in [(1440, "graphite"), (768, "dark"), (390, "light")]:
                context = browser.new_context(viewport={"width": width, "height": 900}, reduced_motion="reduce")
                context.add_init_script(f"if (!localStorage.getItem('finly-v2')) localStorage.setItem('finly-v2', {json.dumps(raw)});localStorage.setItem('finly-react-theme','{theme}');")
                page = context.new_page()
                page.clock.set_fixed_time(datetime(2026, 12, 1, 12, tzinfo=timezone.utc))
                page.goto(url + "/#/calendario?competencia=2026-12")
                welcome = page.get_by_role("dialog", name="Bem-vindo ao Finly")
                # Base com dados: nenhuma janela, lembretes todos ligados.
                page.wait_for_function(f"() => JSON.parse(localStorage.getItem('{KEY}') ?? 'null')?.onboarded === true")
                expect(welcome).to_have_count(0)
                assert page.evaluate(f"JSON.parse(localStorage.getItem('{KEY}')).preferences.disabled") == []
                page.evaluate(f"""() => {{ const saved = JSON.parse(localStorage.getItem('{KEY}'));
                  saved.preferences.disabled = ['income', 'refund']; localStorage.setItem('{KEY}', JSON.stringify(saved)); }}""")
                page.reload()
                expect(welcome).to_have_count(0)
                assert page.evaluate(f"JSON.parse(localStorage.getItem('{KEY}')).preferences.disabled") == ["income", "refund"]
                bell = page.get_by_role("button", name="Notificações", exact=True)
                bell.click()
                panel = page.get_by_role("dialog", name="Notificações")
                expect(panel.get_by_text("Despesas próximas", exact=True).first).to_be_visible()
                expect(panel.get_by_text("Avisos relacionados", exact=False).first).to_be_visible()
                page.screenshot(path=f"/tmp/finly-notifications-{width}-panel.png")
                related = panel.locator(".notification-item").filter(has_text="Avisos relacionados").first
                related.locator("summary").click()
                related.locator("details li").first.get_by_role("button", name="Marcar como lida").click()
                page.wait_for_function(f"JSON.parse(localStorage.getItem('{KEY}')).history.filter(row => row.read).length === 1")
                related.locator("summary").click()
                panel.get_by_role("combobox", name="Categoria").select_option("Financeiro")
                expect(panel.get_by_text("Despesa sintética do teste", exact=False)).to_be_visible()
                panel.locator(".notification-item").filter(has_text="Despesa sintética do teste").get_by_role("button", name="Marcar como lida", exact=True).click()
                panel.get_by_role("combobox", name="Leitura").select_option("read")
                expect(panel.get_by_text("Despesa sintética do teste", exact=False)).to_be_visible()
                page.keyboard.press("Escape")
                expect(bell).to_be_focused()
                page.get_by_role("button", name="Modo privacidade", exact=True).click()
                bell.click()
                assert not panel.evaluate("node => /R\\$\\s*\\d/.test(node.innerText)")
                expect(panel.get_by_text("R$ ••••••", exact=False).first).to_be_visible()
                expect(panel.get_by_text("Despesa sintética do teste", exact=False)).to_have_count(0)
                panel.get_by_role("button", name="Marcar todas como lidas", exact=True).click()
                expect(page.locator(".notification-count")).to_have_count(0)
                row = panel.locator(".notification-item").filter(has_text="Despesas próximas")
                row.get_by_role("button", name="Abrir origem").click()
                expect(page.get_by_role("heading", name="Editar lançamento", exact=False)).to_be_visible()
                page.keyboard.press("Escape")
                bell.click()
                panel.get_by_role("button", name="Preferências", exact=True).click()
                tab = page.locator(".settings-panel")
                expect(tab.get_by_role("checkbox")).to_have_count(16)
                expect(tab.get_by_role("checkbox", name="Recebimentos previstos", exact=True)).not_to_be_checked()
                tab.get_by_role("checkbox", name="Ativar notificações", exact=True).uncheck()
                tab.get_by_role("button", name="Salvar preferências", exact=True).click()
                page.reload()
                expect(tab.get_by_role("checkbox", name="Ativar notificações", exact=True)).not_to_be_checked()
                search = page.get_by_role("searchbox", name="Buscar nas configurações")
                search.fill("percentuais do limite")
                search.press("Enter")
                expect(tab.get_by_role("textbox", name="Percentuais do limite estimado")).to_be_focused()
                page.screenshot(path=f"/tmp/finly-notifications-{width}-settings.png", full_page=True)
                page.evaluate((ROOT / "node_modules/axe-core/axe.min.js").read_text())
                violations = page.evaluate("async () => (await axe.run(document.querySelector('.settings-panel'))).violations")
                assert not violations, [(v["id"], [n["target"] for n in v["nodes"]]) for v in violations]
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                history = page.evaluate(f"JSON.parse(localStorage.getItem('{KEY}')).history")
                assert len({row["id"] for row in history}) == len(history) and all(row["read"] for row in history)
                assert page.evaluate("localStorage.getItem('finly-v2')") == raw
                context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
    print("PASS: onboarding, privacidade, origem, leitura, histórico, preferências, temas e acessibilidade")

if __name__ == "__main__":
    main()
