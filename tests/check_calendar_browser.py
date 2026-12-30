"""Calendar navigation, privacy and keyboard on synthetic records."""
from notification_test_helpers import after_notification_setup
import json, subprocess
from datetime import datetime, timezone
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright, expect
from pages_headers import PagesHandler
ROOT=Path(__file__).resolve().parents[1]
SEED="import {buildSeed} from './src/experimental/seed.ts';console.log(JSON.stringify(buildSeed('2026-12-18')))"


def month(browser,url):
    """Mês em 7 colunas, resumo que fecha com a lista, ordem do dia e próximo evento."""
    raw=subprocess.check_output(["node","--input-type=module","-e",SEED],cwd=ROOT,text=True,stderr=subprocess.DEVNULL)
    for width in (1440,390):
        c=browser.new_context(viewport={"width":width,"height":900},reduced_motion="reduce",timezone_id="America/Cuiaba")
        c.add_init_script(f"if(!localStorage.getItem('finly-v2'))localStorage.setItem('finly-v2',{json.dumps(raw)})")
        page=after_notification_setup(c.new_page())
        page.clock.set_fixed_time(datetime(2026,12,18,15,tzinfo=timezone.utc))
        page.goto(url+"/#/calendario?competencia=2026-12")
        days=page.locator(".calendar-days button")
        expect(days).to_have_count(31)
        boxes=days.evaluate_all("rows=>rows.map(e=>{const r=e.getBoundingClientRect();return [Math.round(r.x),Math.round(r.y),r.width,r.height]})")
        assert len({x for x,*_ in boxes})==7 and len({y for _,y,*_ in boxes})==5,boxes
        assert all(w>=40 and h>=44 for *_,w,h in boxes),boxes
        # Controles do topo numa linha só.
        assert len(set(page.locator(".calendar-nav button").evaluate_all("rows=>rows.map(e=>e.getBoundingClientRect().y)")))==1
        panel=page.locator(".calendar-day")
        expect(panel.get_by_role("heading")).to_have_text("Sexta, 18 de dezembroHoje")
        expect(panel).to_contain_text("Nada neste dia.")
        panel.get_by_role("button").click()
        expect(panel.get_by_role("heading")).to_have_text("Sábado, 19 de dezembro")
        page.get_by_role("button",name="Sábado, 5 de dezembro, 5 eventos",exact=True).click()
        # O atrasado vem primeiro.
        expect(panel.locator(".calendar-event").first).to_contain_text("Atrasado")
        if width>1000:
            assert panel.bounding_box()["x"]>page.locator(".calendar-days").bounding_box()["x"]+400
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        summary=[int("".join(filter(str.isdigit,text))) for text in page.locator(".calendar-summary div>dd:nth-child(2)").all_inner_texts()]
        page.get_by_role("button",name="Lista",exact=True).click()
        rows=page.locator(".calendar-event").evaluate_all("""rows=>rows.map(e=>[e.querySelector('small').textContent,Number((e.querySelector('.calendar-value')?.textContent||'').replace(/\\D/g,''))])""")
        cash=[(text.split(" · "),value) for text,value in rows if " · " in text and text.split(" · ")[0] not in ("Meta","Porquinho")]
        total=lambda kinds,states: sum(v for (kind,status),v in cash if (kind in ("Receita","Reembolso"))==kinds and status in states)
        assert summary==[total(False,("Previsto","Atrasado")),total(True,("Previsto","Atrasado")),total(False,("Pago",))],(summary,cash)
        expect(page.locator(".calendar-event").filter(has_text="Salário mensal fictício")).to_contain_text("Receita · Recebido")
        c.close()


def main():
    raw=subprocess.check_output(["node","tests/measure_performance.mjs","1000","--fixture"],cwd=ROOT,text=True)
    state = json.loads(raw)
    ledger = state["entryLedger"]
    ledger["accounts"].append({"id": "calendar-card-account", "name": "Crédito sintético",
                                "type": "credit_card", "archived": False})
    ledger["cards"].extend([
        {"id": "calendar-preview", "accountId": "calendar-card-account", "name": "Cartão sintético sem compras",
         "closingDay": 15, "dueDay": 26, "onClosingDay": "current"},
        {"id": "calendar-archived", "accountId": "calendar-card-account", "name": "Cartão arquivado sintético",
         "closingDay": 15, "dueDay": 26, "onClosingDay": "next", "archived": True},
    ])
    raw = json.dumps(state, ensure_ascii=False, separators=(",", ":"))
    server=ThreadingHTTPServer(("127.0.0.1",0),partial(PagesHandler,directory=ROOT/"dist"))
    Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as p:
            b=p.chromium.launch(executable_path="/usr/bin/chromium")
            for theme,width in [("graphite",1440),("dark",768),("light",390)]:
                c=b.new_context(viewport={"width":width,"height":900},reduced_motion="reduce")
                c.add_init_script(f"if(!localStorage.getItem('finly-v2'))localStorage.setItem('finly-v2',{json.dumps(raw)});localStorage.setItem('finly-react-theme','{theme}')")
                page=after_notification_setup(c.new_page())
                page.clock.set_fixed_time(datetime(2026, 11, 8, 12, tzinfo=timezone.utc))
                page.goto(f"http://127.0.0.1:{server.server_port}/#/calendario?competencia=2026-11")
                expect(page.get_by_role("heading",name="Calendário financeiro",exact=True)).to_be_visible()
                page.get_by_role("button",name="Lista",exact=True).click()
                page.get_by_role("button",name="Filtros").click()
                events=page.locator(".calendar-event")
                expect(events.first).to_be_visible()
                page.get_by_label("Tipo",exact=True).select_option("income")
                assert all("Receita" in text for text in events.all_text_contents())
                page.get_by_label("Tipo",exact=True).select_option("all")
                page.get_by_role("button",name="Modo privacidade").click()
                assert "R$ ••••••" in events.first.inner_text()
                assert not page.locator(".calendar-page").evaluate("root => /R\\$\\s*\\d/.test(root.textContent)")
                page.get_by_label("Tipo", exact=True).select_option("card")
                page.get_by_label("Situação", exact=True).select_option("informational")
                expect(events).to_have_count(3)
                days=page.locator(".calendar-list>div")
                expect(days.filter(has_text="Fechamento da fatura").locator("h2")).to_have_text("Domingo, 15 de novembro")
                expect(days.filter(has_text="Melhor dia estimado de compra").locator("h2")).to_have_text("Segunda, 16 de novembro")
                expect(days.filter(has_text="Vencimento sem saldo pendente").locator("h2")).to_have_text("Quinta, 26 de novembro")
                assert all("Cartão sintético sem compras" in text and "R$" not in text
                           for text in events.all_text_contents())
                page.evaluate((ROOT/"node_modules/axe-core/axe.min.js").read_text())
                violations = page.evaluate("async () => (await axe.run(document.querySelector('main'))).violations")
                assert not violations, [(v["id"], v["help"]) for v in violations]
                if theme in ("graphite", "light"):
                    page.screenshot(path=f"/tmp/finly-aj007-{theme}.png")
                events.first.get_by_role("button").press("Enter")
                source = page.get_by_role("group", name="Cartão sintético sem compras", exact=True)
                expect(source).to_be_focused()
                expect(source).to_contain_text("fechamento 15 · vencimento 26")
                page.go_back()
                expect(page.get_by_role("heading",name="Calendário financeiro",exact=True)).to_be_visible()
                page.get_by_role("button",name="Semana",exact=True).click()
                assert page.locator(".calendar-days button").count()==7
                page.get_by_role("button",name="Próximo período").click()
                page.get_by_role("button",name="Hoje",exact=True).click()
                page.evaluate((ROOT/"node_modules/axe-core/axe.min.js").read_text())
                violations=page.evaluate("async () => (await axe.run(document.querySelector('main'))).violations")
                assert not violations, [(v["id"],v["help"]) for v in violations]
                assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
                assert page.evaluate("localStorage.getItem('finly-v2')")==raw
                c.close()
            month(b,f"http://127.0.0.1:{server.server_port}")
            b.close()
    finally: server.shutdown();server.server_close()
    print("PASS: calendário mensal/semanal/lista, filtros, navegação, três temas, responsividade e privacidade")
if __name__=="__main__":main()
