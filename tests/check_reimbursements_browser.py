"""Phase 4 read-only integration and complete JSON roundtrip, synthetic data only."""
from notification_test_helpers import after_notification_setup
import functools,http.server,json,subprocess,threading
from pathlib import Path
from playwright.sync_api import expect, sync_playwright
from backup_helpers import restore_backup
ROOT=Path(__file__).resolve().parent.parent;ART=ROOT/'docs/new-entry/phase-4-evidence';ART.mkdir(parents=True,exist_ok=True)
raw=subprocess.check_output(['node','--input-type=module','-e',"import {syntheticReimbursementState} from './tests/fixtures/reimbursement-ledger.mjs';console.log(JSON.stringify(syntheticReimbursementState()))"],cwd=ROOT,text=True).strip()
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(ROOT/'dist')));threading.Thread(target=server.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{server.server_port}'
try:
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True);ctx=b.new_context(viewport={'width':1440,'height':1000});ctx.add_init_script("localStorage.setItem('saldoclaro-v1','intocado')");page=after_notification_setup(ctx.new_page());errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.goto(url+'/#/configuracoes/backup?competencia=2026-11');restore_backup(page,raw,'synthetic-credit.json');saved=page.evaluate("localStorage.getItem('finly-v2')");page.goto(url+'/#/reembolsos?competencia=2026-11');page.get_by_role('heading',name='Acordos de reembolso').wait_for();page.get_by_text('Cronograma e histórico do acordo',exact=True).click();assert page.locator('.agreement-card').filter(has=page.get_by_role('heading',name='Acordo sintético compartilhado',exact=True)).get_by_text('Pessoa sintética',exact=False).is_visible();assert page.get_by_text('Parcialmente recebido',exact=False).first.is_visible();assert page.get_by_text('Recebimento sintético parcial',exact=False).first.is_visible();summary=page.locator('section').filter(has=page.get_by_role('heading',name='Resumo de reembolsos',exact=True)).last;assert summary.get_by_text('Total a receber',exact=True).is_visible();assert summary.locator('dd').first.inner_text().endswith('50,00');page.screenshot(path=str(ART/'agreements.png'),full_page=True)
  for theme in ['graphite','dark','light']:
   page.evaluate('(t)=>document.documentElement.dataset.theme=t',theme);page.goto(url+'/#/reembolsos?competencia=2026-11');page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');page.screenshot(path=str(ART/(theme+'-mobile.png')),full_page=True);page.set_viewport_size({'width':1440,'height':1000})
  page.goto(url+'/#/planejamentos?competencia=2026-11');page.get_by_label('Mostrar objetivos').select_option('all')
  for in_details in (False, True):
   if in_details:
    page.get_by_role('button',name='Gerenciar cofrinho',exact=True).click()
   purchase = page.get_by_role('button',name='Compra planejada sintética',exact=True)
   purchase.click()
   dialog = page.get_by_role('dialog')
   expect(dialog.get_by_label('Descrição',exact=True)).to_have_value('Compra planejada sintética')
   expect(dialog.get_by_label('Valor (R$)',exact=True)).to_have_value('R$\u00a050,00')
   assert page.url.endswith('#/planejamentos?competencia=2026-11')
   dialog.get_by_role('button',name='Cancelar',exact=True).click()
   expect(dialog).to_be_hidden()
   expect(purchase).to_be_focused()
   assert page.evaluate("localStorage.getItem('finly-v2')")==saved
  page.goto(url+'/#/configuracoes/backup?competencia=2026-11')
  with page.expect_download() as dl:page.get_by_role('button',name='Exportar backup JSON',exact=True).click()
  exported=Path(dl.value.path()).read_text();assert json.loads(exported)['entryLedger']==json.loads(raw)['entryLedger'];assert json.loads(exported)['planning']==json.loads(raw)['planning'];page.reload();page.get_by_role('heading',name='Salvar meus dados').wait_for();assert page.evaluate("localStorage.getItem('finly-v2')")==saved;assert page.evaluate("localStorage.getItem('saldoclaro-v1')")=='intocado';assert not errors,errors;b.close()
 print('PASS: partial agreement/person/history, three themes/mobile, full ledger and goal purchase links roundtrip, reload and untouched legacy')
finally:server.shutdown();server.server_close()
