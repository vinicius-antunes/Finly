"""Revisão de Planejamentos: total guardado com o Porquinho, previsão, aviso de prazo, menu e privacidade."""
import functools, http.server, json, re, subprocess, threading
from datetime import datetime
from pathlib import Path
from playwright.sync_api import expect, sync_playwright
from notification_test_helpers import after_notification_setup

ROOT = Path(__file__).resolve().parent.parent
RAW = subprocess.check_output(["node", "--input-type=module", "-e", """
import { buildSeed } from './src/experimental/seed.ts';
const state = buildSeed('2026-12-18');
const base = state.planning.goals[0];
const goal = (id, name, more) => ({ ...base, id, name, movements: [], months: {}, ...more });
state.planning.goals.push(
  goal('late', 'Prazo vencido', { target: 50000, monthly: 10000, deadline: '2026-10-10' }),
  goal('month', 'Prazo neste mês', { target: 50000, monthly: 10000, deadline: '2026-12-30' }),
  goal('fine', 'Dentro do prazo', { target: 50000, monthly: 10000, deadline: '2027-05-10' }),
  goal('open', 'Sem aporte', { target: 50000, monthly: 0, deadline: '' }),
  goal('bought', 'Já comprado', { target: 70000, status: 'purchased', purchaseIds: [] }));
console.log(JSON.stringify(state));
"""], cwd=ROOT, text=True).strip()


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT / "dist")))
threading.Thread(target=server.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{server.server_port}/#/planejamentos?competencia=2026-12"


def text(locator):
    return " ".join(locator.inner_text().replace("\u00a0", " ").split())


try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path="/usr/bin/chromium", headless=True)
        errors = []

        def opened(width, height):
            context = browser.new_context(viewport={"width": width, "height": height}, timezone_id="America/Cuiaba", locale="pt-BR")
            context.add_init_script(f"if(!localStorage.getItem('finly-v2'))localStorage.setItem('finly-v2',{json.dumps(RAW)})")
            page = after_notification_setup(context.new_page())
            page.clock.set_fixed_time(datetime(2026, 12, 18, 16))
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(url)
            page.get_by_role("heading", name="Planejamentos", exact=True).wait_for()
            return page

        page = opened(1440, 1000)
        saved = page.evaluate("localStorage.getItem('finly-v2')")
        goal = lambda name: page.locator(".planning-goal").filter(has_text=name)
        # Só uma parte do porquinho é da meta: ela conta no total e na previsão (1.150 a 200 por mês são 6 meses).
        trip = text(goal("Viagem de férias"))
        for part in ("R$ 1.450,00 de R$ 2.600,00", "56%", "No Porquinho", "Falta R$ 1.150,00", "Previsão jun/2027",
                     "Para chegar no prazo, guarde R$ 383,34 por mês."):
            assert part in trip, (part, trip)
        assert "R$ 120,00 no cofrinho · R$ 1.450,00 no Porquinho" in text(goal("Computador de estudos"))
        assert "O prazo desta meta já passou." in text(goal("Prazo vencido"))
        assert "Para chegar no prazo, guarde R$ 500,00 neste mês." in text(goal("Prazo neste mês"))
        expect(goal("Dentro do prazo").locator(".planning-late")).to_have_count(0)
        assert "Previsão A definir" in text(goal("Sem aporte"))
        summary = text(page.get_by_label("Resumo das metas"))
        assert "Guardado nas metas R$ 3.020,00" in summary, summary

        # O menu fica dentro da janela, fecha com Esc e ao tocar fora.
        opener = page.get_by_label("Mais ações de Viagem de férias")
        opener.click()
        bring = goal("Viagem de férias").get_by_role("button", name="Levar para um porquinho")
        expect(bring).to_be_visible()
        expect(goal("Viagem de férias").locator(".entry-menu > div")).to_have_attribute("style", re.compile("top"))
        box = bring.bounding_box()
        assert box["x"] >= 0 and box["x"] + box["width"] <= 1440
        page.keyboard.press("Escape")
        expect(bring).to_be_hidden()
        opener.click()
        page.mouse.click(1300, 700)
        expect(bring).to_be_hidden()

        page.get_by_label("Situação das metas").select_option("purchased")
        bought = text(goal("Já comprado"))
        assert "R$ 700,00 Compra realizada" in bought and "Falta" not in bought, bought
        page.get_by_label("Situação das metas").select_option("active")

        # Trocar de aba não perde o que foi digitado; o histórico não mostra código.
        goal("Computador de estudos").get_by_role("button", name="Guardar ou retirar").click()
        expect(page.locator(".planning-summary")).to_have_count(0)
        assert "seed-goal-deposit" not in text(page.locator(".planning-history"))
        page.get_by_label("Observação").fill("rascunho")
        page.get_by_role("tab", name="Simular compra").click()
        expect(page.get_by_label("Observação")).to_be_hidden()
        expect(page.locator(".planning-impact .recharts-bar-rectangle").first).to_be_visible()
        expect(page.get_by_role("table").filter(has_text="Teto do cartão")).to_be_hidden()
        page.get_by_text("Ver mês a mês").click()
        expect(page.get_by_role("table").filter(has_text="Teto do cartão")).to_be_visible()
        page.get_by_role("tab", name="Guardar e retirar").click()
        expect(page.get_by_label("Observação")).to_have_value("rascunho")

        # No celular nada passa da largura, e a privacidade esconde valores e proporção.
        phone = opened(360, 740)
        assert phone.evaluate("document.documentElement.scrollWidth <= innerWidth")
        phone.get_by_role("tab", name="Projeção de gastos").click()
        assert "%" in text(phone.locator(".projection-rows"))
        phone.evaluate("localStorage.setItem('finly-visual-privacy', 'true')")
        phone.reload()
        assert not any(part in text(phone.locator(".planning-goals")) for part in ("%", "1.450", "383"))
        phone.get_by_role("tab", name="Projeção de gastos").click()
        assert "%" not in text(phone.locator(".projection-rows"))
        assert phone.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert page.evaluate("localStorage.getItem('finly-v2')") == saved
        assert not errors, errors
        browser.close()
    print("PASS: metas com total guardado, previsão com o Porquinho, prazo, menu, abas, celular e privacidade")
finally:
    server.shutdown()
    server.server_close()
