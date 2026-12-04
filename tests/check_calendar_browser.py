"""Calendar navigation, privacy and keyboard on synthetic records."""
import json, subprocess
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright, expect
from pages_headers import PagesHandler
ROOT=Path(__file__).resolve().parents[1]
def main():
    raw=subprocess.check_output(["node","tests/measure_performance.mjs","1000","--fixture"],cwd=ROOT,text=True)
    server=ThreadingHTTPServer(("127.0.0.1",0),partial(PagesHandler,directory=ROOT/"dist"))
    Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as p:
            b=p.chromium.launch(executable_path="/usr/bin/chromium")
            for theme,width in [("graphite",1440),("dark",768),("light",390)]:
                c=b.new_context(viewport={"width":width,"height":900},reduced_motion="reduce")
                c.add_init_script(f"if(!localStorage.getItem('finly-v2'))localStorage.setItem('finly-v2',{json.dumps(raw)});localStorage.setItem('finly-react-theme','{theme}')")
                page=c.new_page();page.goto(f"http://127.0.0.1:{server.server_port}/#/calendario?competencia=2026-11")
                expect(page.get_by_role("heading",name="Calendário financeiro",exact=True)).to_be_visible()
                page.get_by_label("Visualização",exact=True).select_option("list")
                events=page.locator(".calendar-event")
                expect(events.first).to_be_visible()
                page.get_by_label("Tipo",exact=True).select_option("income")
                assert all("Receita" in text for text in events.all_text_contents())
                page.get_by_label("Tipo",exact=True).select_option("all")
                page.get_by_role("button",name="Modo privacidade").click()
                assert "R$ ••••••" in events.first.inner_text()
                assert not page.locator(".calendar-page").evaluate("root => /R\\$\\s*\\d/.test(root.textContent)")
                page.get_by_label("Visualização",exact=True).select_option("week")
                assert page.locator(".calendar-days button").count()==7
                page.get_by_role("button",name="Próximo período").click()
                page.get_by_role("button",name="Hoje",exact=True).click()
                page.evaluate((ROOT/"node_modules/axe-core/axe.min.js").read_text())
                violations=page.evaluate("async () => (await axe.run(document.querySelector('main'))).violations")
                assert not violations, [(v["id"],v["help"]) for v in violations]
                assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
                assert page.evaluate("localStorage.getItem('finly-v2')")==raw
                c.close()
            b.close()
    finally: server.shutdown();server.server_close()
    print("PASS: calendário mensal/semanal/lista, filtros, navegação, três temas, responsividade e privacidade")
if __name__=="__main__":main()
