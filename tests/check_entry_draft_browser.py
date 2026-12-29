"""Draft and direct-save regression with synthetic data."""
from confirm_helpers import confirm_app
from notification_test_helpers import after_notification_setup
from date_picker_helpers import select_date
import functools, json, subprocess, threading
from io import BytesIO
from PIL import Image
from http.server import ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from pages_headers import PagesHandler
ROOT = Path(__file__).resolve().parents[1]
raw = subprocess.check_output(["node","--input-type=module","-e","import {syntheticLedgerState} from './tests/fixtures/entry-ledger.mjs'; console.log(JSON.stringify(syntheticLedgerState()))"],cwd=ROOT,text=True).strip()
def main():
    server = ThreadingHTTPServer(("127.0.0.1",0),functools.partial(PagesHandler,directory=ROOT/"dist"))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path="/usr/bin/chromium")
            ctx=browser.new_context(viewport={"width":1440,"height":900},reduced_motion="reduce")
            ctx.add_init_script(f"if(!localStorage.getItem('finly-v2'))localStorage.setItem('finly-v2',{json.dumps(raw)});")
            page=after_notification_setup(ctx.new_page())
            page.goto(f"http://127.0.0.1:{server.server_port}/#/lancamentos?competencia=2026-11")
            page.get_by_role("button",name="Novo lançamento",exact=True).click()
            d=page.get_by_role("dialog")
            d.get_by_label("Descrição",exact=True).fill("Rascunho sintético")
            value=d.get_by_label("Valor (R$)",exact=True)
            value.press_sequentially("12345")
            expect(value).to_have_value("R$ 123,45")
            d.locator(".receipt-fields > summary").click()
            picture=BytesIO()
            Image.new("RGB",(8,8),(40,120,90)).save(picture,format="PNG")
            d.locator("input[type=file]").set_input_files({"name":"teste.png","mimeType":"image/png","buffer":picture.getvalue()})
            expect(d.get_by_text("teste.png",exact=False)).to_be_visible()
            baseline=page.evaluate("localStorage.getItem('finly-v2')")
            minimize=d.get_by_role("button",name="Minimizar lançamento")
            minimize.focus()
            minimize.press("Enter")
            expect(page.get_by_role("button",name="Restaurar rascunho de lançamento")).to_be_visible()
            assert page.evaluate("localStorage.getItem('finly-v2')")==baseline
            overview=page.get_by_role("link",name="Visão geral",exact=True)
            overview.focus()
            overview.press("Enter")
            expect(page.get_by_role("heading",name="Visão geral",exact=True)).to_be_visible()
            page.get_by_role("button",name="Modo privacidade").click()
            page.get_by_role("button",name="Novo lançamento",exact=True).click()
            expect(d.get_by_role("button",name="Revelar valor",exact=True).first).to_be_visible()
            d.get_by_role("button",name="Revelar valor",exact=True).first.click()
            expect(d.get_by_label("Valor (R$)",exact=True)).to_have_value("R$ 123,45")
            expect(d.get_by_label("Descrição",exact=True)).to_have_value("Rascunho sintético")
            expect(d.get_by_text("teste.png",exact=False)).to_be_visible()
            d.get_by_role("button",name="Maximizar lançamento").click()
            expect(d.get_by_role("button",name="Restaurar tamanho")).to_have_attribute("aria-pressed","true")
            page.screenshot(path="/tmp/finly-aj2-maximized.png")
            d.get_by_role("button",name="Restaurar tamanho").click()
            for theme in ("graphite", "dark", "light"):
                page.evaluate("(theme) => document.documentElement.dataset.theme = theme", theme)
                page.set_viewport_size({"width":390,"height":844})
                assert d.evaluate("e => e.scrollWidth <= e.clientWidth + 1")
            page.screenshot(path="/tmp/finly-aj2-mobile.png")
            page.set_viewport_size({"width":1440,"height":900})
            page.locator(".entry-overlay").click(position={"x":5,"y":5})
            page.get_by_role("button",name="Restaurar rascunho de lançamento").click()
            expect(d.get_by_label("Descrição",exact=True)).to_have_value("Rascunho sintético")
            d.get_by_role("button",name="Fechar lançamento").click()
            confirmation=page.get_by_role("alertdialog",name="Descartar as alterações não salvas?")
            expect(confirmation.get_by_role("button")).to_have_text(["Continuar editando","Descartar"])
            page.screenshot(path="/tmp/finly-aviso-fechar-pc.png")
            confirm_app(page,False)
            expect(d.get_by_role("button",name="Fechar lançamento")).to_be_focused()
            expect(d.get_by_label("Descrição",exact=True)).to_have_value("Rascunho sintético")
            select_date(d.get_by_label("Data da operação",exact=True), "2026-11-10")
            d.get_by_role("button",name="Salvar lançamento",exact=True).click()
            expect(page.get_by_role("button",name="Restaurar rascunho de lançamento")).to_have_count(0)
            expect(d).to_have_count(0)
            state=json.loads(page.evaluate("localStorage.getItem('finly-v2')"))
            assert len([o for o in state["entryLedger"]["operations"] if o["description"]=="Rascunho sintético"])==1
            assert len(state["receipts"])==1
            # Sem nada preenchido, trocar de tipo não conta como alteração: o X fecha direto.
            # Com uma conta só, ela entra sozinha e também não conta.
            for single in (False, True):
                if single:
                    state["entryLedger"]["accounts"]=[{**a,"archived":a["id"]!=cash[0]["id"]} if a["type"]!="credit_card" else a for a in state["entryLedger"]["accounts"]]
                    page.evaluate("(s)=>localStorage.setItem('finly-v2',s)",json.dumps(state))
                    page.reload()
                cash=[a for a in state["entryLedger"]["accounts"] if a["type"]!="credit_card" and not a.get("archived")]
                for kinds in (["Receita"],["Cartão","Reembolso"],["Transferência"]):
                    page.get_by_role("button",name="Novo lançamento",exact=True).click()
                    for kind in kinds: d.get_by_role("tab",name=kind,exact=True).click()
                    expect(d.get_by_role("tab",name=kinds[-1],exact=True)).to_have_attribute("aria-selected","true")
                    d.get_by_role("button",name="Fechar lançamento").click()
                    expect(d).to_have_count(0)
                    expect(page.get_by_role("alertdialog")).to_have_count(0)
            # Um valor digitado antes da troca continua protegido, e apagar volta a fechar direto.
            page.set_viewport_size({"width":390,"height":844})
            page.get_by_role("button",name="Novo lançamento",exact=True).click()
            d.get_by_label("Descrição",exact=True).fill("Digitado")
            d.get_by_role("tab",name="Receita",exact=True).click()
            page.keyboard.press("Escape")
            page.screenshot(path="/tmp/finly-aviso-fechar-celular.png")
            confirm_app(page,False)
            expect(d.get_by_label("Descrição",exact=True)).to_have_value("Digitado")
            d.get_by_label("Descrição",exact=True).fill("")
            d.get_by_role("button",name="Cancelar",exact=True).click()
            expect(d).to_have_count(0)
            page.get_by_role("button",name="Novo lançamento",exact=True).click()
            d.get_by_label("Descrição",exact=True).fill("Jogado fora")
            d.get_by_role("button",name="Fechar lançamento").click()
            confirm_app(page,True)
            expect(d).to_have_count(0)
            assert "Jogado fora" not in page.evaluate("localStorage.getItem('finly-v2')")
            ctx.close(); browser.close()
    finally: server.shutdown(); server.server_close()
    print("PASS: rascunho, arquivo, navegação, maximização, descarte e gravação única")
if __name__=="__main__":main()
