"""Category suggestions and manual overrides with a synthetic ledger."""
from notification_test_helpers import after_notification_setup
import functools,json,subprocess,threading
from http.server import ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from pages_headers import PagesHandler
ROOT=Path(__file__).resolve().parents[1]
raw=subprocess.check_output(["node","--input-type=module","-e","import {syntheticLedgerState} from './tests/fixtures/entry-ledger.mjs';console.log(JSON.stringify(syntheticLedgerState()))"],cwd=ROOT,text=True).strip()
server=ThreadingHTTPServer(("127.0.0.1",0),functools.partial(PagesHandler,directory=ROOT/"dist"))
threading.Thread(target=server.serve_forever,daemon=True).start()
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path="/usr/bin/chromium")
  context=browser.new_context(viewport={"width":390,"height":844},reduced_motion="reduce")
  context.add_init_script(f"if(!localStorage.getItem('finly-v2'))localStorage.setItem('finly-v2',{json.dumps(raw)})")
  page=after_notification_setup(context.new_page());page.goto(f"http://127.0.0.1:{server.server_port}/#/lancamentos?competencia=2026-11")
  page.get_by_role("button",name="Novo lançamento",exact=True).click();dialog=page.get_by_role("dialog")
  field=dialog.get_by_role("combobox",name="Categoria (opcional)")
  field.fill("Aluguel")
  dialog.get_by_role("option",name="Aluguel",exact=True).click()
  expect(dialog.get_by_label("Forma de lançamento",exact=True)).to_have_value("recurring")
  expect(dialog.get_by_label("Frequência",exact=True)).to_have_value("monthly")
  state=json.loads(page.evaluate("localStorage.getItem('finly-v2')"))
  assert len([c for c in state["entryLedger"]["categories"] if c["name"]=="Aluguel"])==1
  before=len(state["entryLedger"]["settlements"])
  dialog.get_by_label("Forma de lançamento",exact=True).select_option("single")
  field.fill("Internet");dialog.get_by_role("option",name="Internet",exact=True).click()
  expect(dialog.get_by_label("Forma de lançamento",exact=True)).to_have_value("single")
  assert len(json.loads(page.evaluate("localStorage.getItem('finly-v2')"))["entryLedger"]["settlements"])==before
  dialog.get_by_role("button",name="Minimizar lançamento").click()
  page.get_by_role("button",name="Restaurar rascunho de lançamento").click()
  expect(dialog.get_by_label("Forma de lançamento",exact=True)).to_have_value("single")
  assert dialog.evaluate("e => e.scrollWidth <= e.clientWidth + 1")
  page.screenshot(path="/tmp/finly-aj3b.png")
  dialog.get_by_role("button",name="Cadastrar contas e cartões").click()
  dialog.get_by_text("Gerenciar categorias",exact=True).click()
  dialog.get_by_role("group",name="Aluguel",exact=True).locator("summary").click()
  dialog.get_by_label("Padrão de Aluguel para Despesa").select_option("annual")
  state=json.loads(page.evaluate("localStorage.getItem('finly-v2')"))
  saved=next(c for c in state["entryLedger"]["categories"] if c["name"]=="Aluguel")
  assert saved["defaults"]["expense"]["frequency"]=="annual"
  dialog.get_by_role("button",name="Fechar lançamento").click()
  page.get_by_role("dialog",name="Alterações não salvas").get_by_role("button",name="Descartar alterações").click()
  page.get_by_role("button",name="Novo lançamento",exact=True).click()
  dialog=page.get_by_role("dialog")
  field=dialog.get_by_role("combobox",name="Categoria (opcional)")
  field.fill("Aluguel");dialog.get_by_role("option",name="Aluguel",exact=True).click()
  expect(dialog.get_by_label("Frequência",exact=True)).to_have_value("annual")
  state=json.loads(page.evaluate("localStorage.getItem('finly-v2')"))
  assert [c["id"] for c in state["entryLedger"]["categories"] if c["name"]=="Aluguel"]==[saved["id"]]
  dialog.get_by_role("button",name="Fechar lançamento").click()
  page.get_by_role("dialog",name="Alterações não salvas").get_by_role("button",name="Descartar alterações").click()
  page.get_by_role("button",name="Novo lançamento",exact=True).click()
  dialog=page.get_by_role("dialog")
  dialog.get_by_role("tab",name="Receita",exact=True).click()
  field=dialog.get_by_role("combobox",name="Categoria (opcional)")
  field.fill("Salário");dialog.get_by_role("option",name="Salário",exact=True).click()
  expect(dialog.get_by_label("Esta receita é salário")).to_be_checked()
  expect(dialog.get_by_label("Forma de lançamento",exact=True)).to_have_value("recurring")
  for theme in ("graphite","dark","light"):
   page.evaluate("(theme) => document.documentElement.dataset.theme=theme",theme)
   assert dialog.evaluate("e => e.scrollWidth<=e.clientWidth+1")
  context.close()
  seeded=json.loads(raw)
  seeded["entryLedger"]["categories"]=[
    {"id":"preserved-internet","name":"Internet","types":["income"],"archived":False},
    {"id":"archived-rent","name":"Aluguel","types":["expense"],"archived":True},
  ]
  c2=browser.new_context()
  c2.add_init_script(f"if(!localStorage.getItem('finly-v2'))localStorage.setItem('finly-v2',{json.dumps(json.dumps(seeded))})")
  p2=after_notification_setup(c2.new_page());p2.goto(f"http://127.0.0.1:{server.server_port}/#/lancamentos?competencia=2026-11")
  p2.get_by_role("button",name="Novo lançamento",exact=True).click()
  d2=p2.get_by_role("dialog")
  picker=d2.get_by_role("combobox",name="Categoria (opcional)")
  picker.fill("Aluguel")
  expect(d2.get_by_role("option",name="Aluguel",exact=True)).to_have_count(0)
  picker.fill("Internet");d2.get_by_role("option",name="Internet",exact=True).click()
  persisted=json.loads(p2.evaluate("localStorage.getItem('finly-v2')"))["entryLedger"]["categories"]
  assert len(persisted)==2
  assert next(c for c in persisted if c["id"]=="preserved-internet")["types"]==["income","expense"]
  assert next(c for c in persisted if c["id"]=="archived-rent")["archived"]
  browser.close()
finally:server.shutdown();server.server_close()
print("PASS: sugestões, recorrência mensal, escolha manual, rascunho e ausência de pagamentos")
