"""Recurrence defaults and manual override using synthetic data."""
from notification_test_helpers import after_notification_setup
from date_picker_helpers import select_date
import functools,json,subprocess,threading
from http.server import ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from pages_headers import PagesHandler
from month_picker_helpers import select_month
ROOT=Path(__file__).resolve().parents[1]
raw=subprocess.check_output(["node","--input-type=module","-e","import {syntheticLedgerState} from './tests/fixtures/entry-ledger.mjs';console.log(JSON.stringify(syntheticLedgerState()))"],cwd=ROOT,text=True).strip()
server=ThreadingHTTPServer(("127.0.0.1",0),functools.partial(PagesHandler,directory=ROOT/"dist"))
threading.Thread(target=server.serve_forever,daemon=True).start()
try:
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path="/usr/bin/chromium")
  c=b.new_context(viewport={"width":390,"height":844},reduced_motion="reduce")
  c.add_init_script(f"if(!localStorage.getItem('finly-v2'))localStorage.setItem('finly-v2',{json.dumps(raw)})")
  page=after_notification_setup(c.new_page());page.goto(f"http://127.0.0.1:{server.server_port}/#/lancamentos?competencia=2026-11")
  page.get_by_role("button",name="Novo lançamento",exact=True).click();d=page.get_by_role("dialog")
  d.get_by_label("Descrição",exact=True).fill("Recorrência sintética sem término")
  d.get_by_label("Valor (R$)",exact=True).fill("1234")
  select_date(d.get_by_label("Data da operação",exact=True), "2028-02-29")
  d.get_by_label("Forma de lançamento",exact=True).select_option("recurring")
  expect(d.get_by_label("Frequência",exact=True)).to_have_value("monthly")
  d.get_by_text("Configurações complementares",exact=True).click()
  expect(d.get_by_label("Data de término (opcional)",exact=True)).to_contain_text("Selecionar data")
  horizon=d.get_by_label("Gerar previsões até",exact=True)
  expect(horizon).to_contain_text("Julho de 2028")
  select_month(horizon,"2028-10")
  select_date(d.get_by_label("Data da operação",exact=True), "2028-03-31")
  expect(horizon).to_contain_text("Outubro de 2028")
  horizon.scroll_into_view_if_needed()
  page.screenshot(path="/tmp/finly-aj3a-mobile.png")
  d.get_by_role("button",name="Salvar lançamento",exact=True).click()
  expect(d).to_be_hidden()
  state=json.loads(page.evaluate("localStorage.getItem('finly-v2')"))
  rec=state["entryLedger"]["recurrences"][-1]
  assert rec["startsOn"]=="2028-03-31" and rec["frequency"]=="monthly" and "endsOn" not in rec
  assert len(rec["occurrences"])==8 and len({x["scheduledOn"] for x in rec["occurrences"]})==8
  assert not any(x["operationId"] in {o["operationId"] for o in rec["occurrences"]} for x in state["entryLedger"]["settlements"])
  b.close()
finally:server.shutdown();server.server_close()
print("PASS: data, horizonte automático e manual, mensal, término opcional e previsões sem pagamento")
