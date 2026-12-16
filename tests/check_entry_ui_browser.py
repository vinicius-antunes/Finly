from confirm_helpers import confirm_app
from notification_test_helpers import after_notification_setup
from date_picker_helpers import select_date
from month_picker_helpers import select_month
"""Phase 5 real forms and atomic persistence. Synthetic data exclusively."""
import functools,http.server,json,subprocess,threading,re
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from backup_helpers import restore_backup
ROOT=Path(__file__).resolve().parent.parent;ART=ROOT/'docs/new-entry/phase-5-evidence';ART.mkdir(parents=True,exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(ROOT/'dist')));threading.Thread(target=server.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{server.server_port}'
raw=subprocess.check_output(['node','--input-type=module','-e',"import {syntheticReimbursementState} from './tests/fixtures/reimbursement-ledger.mjs';const s=syntheticReimbursementState();s.planning.goals.push({id:'ui-goal',name:'Cofrinho sintético',category:'Casa',target:10000,monthly:1000,deadline:'',note:'',status:'active',months:{},movements:[{id:'ui-aporte',delta:6000,date:'2026-11-01',period:'2026-11',note:'Aporte sintético'}]});console.log(JSON.stringify(s))"],cwd=ROOT,text=True).strip()
try:
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True);ctx=b.new_context(viewport={'width':1440,'height':1000},locale='pt-BR');ctx.add_init_script("localStorage.setItem('saldoclaro-v1','intocado')");page=after_notification_setup(ctx.new_page());errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(url+'/#/lancamentos?competencia=2026-11');page.get_by_role('heading',name='Lançamentos',exact=True).wait_for();before=page.evaluate("localStorage.getItem('finly-v2')");page.get_by_role('button',name='Novo lançamento',exact=True).click();d=page.get_by_role('dialog');d.get_by_role('heading',name='Preparar Novo lançamento').wait_for();assert page.evaluate("localStorage.getItem('finly-v2')")==before
  with page.expect_download():d.get_by_role('button',name='1. Exportar backup de segurança',exact=True).click()
  d.get_by_role('button',name='2. Validar e conferir',exact=True).click();d.get_by_label('Guardei o backup e confirmo a preparação do novo sistema.').check();d.get_by_role('button',name='Ativar novo formulário',exact=True).click();d.get_by_role('tab',name='Despesa',exact=True).wait_for();assert json.loads(page.evaluate("localStorage.getItem('finly-v2')"))['entryLedger']['operations']==[]
  d.get_by_role('button',name='Cancelar',exact=True).click();page.goto(url+'/#/configuracoes/backup?competencia=2026-11');restore_backup(page,raw,'synthetic-ui.json');page.goto(url+'/#/lancamentos?competencia=2026-11')
  def state():return json.loads(page.evaluate("localStorage.getItem('finly-v2')"))
  def open_form(tab='Despesa'):
   page.get_by_role('button',name='Novo lançamento',exact=True).click();di=page.get_by_role('dialog');di.get_by_role('tab',name=tab,exact=True).click();return di
  def basic(di,name,amount='100,01'):
   di.get_by_label('Descrição',exact=True).fill(name);di.get_by_label('Valor (R$)',exact=True).fill(amount + ',00' if amount.isdigit() else amount)
   field=di.get_by_label('Data da compra' if di.get_by_role('tab',name='Cartão',exact=True).get_attribute('aria-selected')=='true' else 'Data prevista' if di.get_by_role('tab',name='Receita',exact=True).get_attribute('aria-selected')=='true' or di.get_by_role('tab',name='Reembolso',exact=True).get_attribute('aria-selected')=='true' else 'Data da operação',exact=True);select_date(field, '2026-11-09')
   if di.get_by_label('Mês de referência',exact=True).count():select_month(di.get_by_label('Mês de referência',exact=True), '2026-11')
  def finish(di,review=True):
   di.get_by_role('button',name='Salvar lançamento',exact=True).click()
   if review and di.get_by_label('Conferi os valores, vínculos e o impacto financeiro.').count():di.get_by_label('Conferi os valores, vínculos e o impacto financeiro.').check();di.get_by_role('button',name='Confirmar e salvar',exact=True).click()
   di.wait_for(state='hidden')
  d=open_form();d.get_by_label('Descrição',exact=True).fill('Campo preservado');d.get_by_label('Valor (R$)',exact=True).fill('12,34');d.get_by_role('tab',name='Receita',exact=True).click();assert d.get_by_label('Descrição',exact=True).input_value()=='Campo preservado';assert '12,34' in d.get_by_label('Valor (R$)',exact=True).input_value();d.get_by_label('Esta receita é salário').check();d.get_by_role('tab',name='Cartão',exact=True).click();confirm_app(page,False,'Trocar o tipo');assert d.get_by_role('tab',name='Receita',exact=True).get_attribute('aria-selected')=='true';d.get_by_role('tab',name='Cartão',exact=True).click();confirm_app(page,True,'Trocar o tipo');assert d.get_by_role('tab',name='Cartão',exact=True).get_attribute('aria-selected')=='true'
  page.keyboard.press('Escape');discard=page.get_by_role('dialog',name='Alterações não salvas');discard.get_by_role('button',name='Continuar editando').click();assert d.is_visible();d.get_by_role('button',name='Fechar lançamento',exact=True).click();discard.get_by_role('button',name='Descartar alterações').click();expect(page.get_by_role('button',name='Novo lançamento',exact=True)).to_be_focused()
  d=open_form();d.get_by_role('button',name='Salvar lançamento',exact=True).click();assert d.get_by_label('Descrição',exact=True).get_attribute('aria-invalid')=='true';page.wait_for_function("document.activeElement?.dataset.field==='description'")
  basic(d,'Despesa do modal');d.get_by_label('Situação',exact=True).select_option('partial');d.get_by_label('Valor já pago / recebido',exact=True).fill('25,01');select_date(d.get_by_label('Data efetiva',exact=True), '2026-11-09');finish(d,False);expense=next(o for o in state()['entryLedger']['operations'] if o['description']=='Despesa do modal');assert expense['amountCents']==10001;assert any(x['operationId']==expense['id'] and x['amountCents']==2501 for x in state()['entryLedger']['settlements']);assert page.locator('.entries-desktop .entry-row').filter(has_text='Despesa do modal').count()==1
  row=page.locator('.entries-desktop .entry-row').filter(has_text='Despesa do modal');row.get_by_role('button',name='Editar Despesa do modal',exact=True).click();d=page.get_by_role('dialog');d.get_by_label('Valor (R$)',exact=True).fill('120,00');d.get_by_label('Motivo da alteração',exact=True).fill('Correção sintética');d.get_by_role('button',name='Revisar alterações',exact=True).click();d.get_by_label('Conferi os valores, vínculos e o impacto financeiro.').check();d.get_by_role('button',name='Confirmar e salvar',exact=True).click();d.wait_for(state='hidden');assert next(o for o in state()['entryLedger']['operations'] if o['id']==expense['id'])['amountCents']==12000;assert state()['entryLedger']['corrections'][-1]['previousOperation']['amountCents']==10001
  row=page.locator('.entries-desktop .entry-row').filter(has_text='Despesa do modal');row.get_by_role('button',name='Editar Despesa do modal',exact=True).click();d=page.get_by_role('dialog');d.get_by_text('Gerenciar pagamentos e histórico',exact=True).click();d.get_by_label('Valor do pagamento / recebimento',exact=True).fill('94,99');page.keyboard.press('Escape');page.get_by_role('dialog',name='Alterações não salvas').get_by_role('button',name='Continuar editando').click();assert d.is_visible();assert d.get_by_label('Valor do pagamento / recebimento',exact=True).input_value()=='R$ 94,99';select_date(d.get_by_label('Data efetiva',exact=True), '2026-11-15');d.get_by_role('button',name='Registrar pagamento',exact=True).click();assert sum(x['amountCents'] for x in state()['entryLedger']['settlements'] if x['operationId']==expense['id'])==12000;d.get_by_role('button',name='Cancelar',exact=True).click()
  d=open_form('Receita');basic(d,'Salário do modal','400');d.get_by_label('Esta receita é salário').check();d.get_by_label('Situação',exact=True).select_option('paid');select_date(d.get_by_label('Data efetiva',exact=True), '2026-11-09');finish(d,False);assert next(o for o in state()['entryLedger']['operations'] if o['description']=='Salário do modal')['salary']
  d=open_form('Cartão');basic(d,'Compra compartilhada do modal','100,00');d.get_by_label('Cartão utilizado',exact=True).select_option('second-card');d.get_by_label('Forma de lançamento',exact=True).select_option('installments');d.get_by_label('Quantidade de parcelas',exact=True).fill('3');d.get_by_label('Valor da entrada (opcional)',exact=True).fill('10,00');select_date(d.get_by_label('Data da entrada',exact=True), '2026-11-09');d.get_by_text('Responsável e reembolso',exact=True).click();d.get_by_label('Responsabilidade da compra',exact=True).select_option('shared');
  for name,amount in [('Pessoa sintética A','40'),('Pessoa sintética B','30')]:
   d.get_by_role('button',name='Adicionar responsável',exact=True).click();d.get_by_label('Nome da pessoa (opcional)',exact=True).last.fill(name);d.get_by_label('Valor devido por esta pessoa',exact=True).last.fill(amount + ',00' if amount.isdigit() else amount)
   select_date(d.get_by_label('Data prevista do reembolso',exact=True).last, '2026-11-20')
   select_month(d.get_by_label('Mês de referência do reembolso',exact=True).last, '2026-11')
  for theme in ['graphite','dark','light']:
   page.evaluate('(t)=>document.documentElement.dataset.theme=t',theme);d.locator('.entry-body').evaluate('(e)=>e.scrollTop=0');page.screenshot(path=str(ART/(theme+'-desktop.png')));page.set_viewport_size({'width':390,'height':844});assert d.evaluate('(e)=>e.scrollWidth<=e.clientWidth+1');d.locator('.entry-body').evaluate('(e)=>e.scrollTop=0');page.screenshot(path=str(ART/(theme+'-mobile.png')));page.set_viewport_size({'width':1440,'height':1000})
  finish(d)
  ledger = state()['entryLedger']
  purchase = ledger['purchases'][-1]
  assert purchase['quote']['installments'] == [3000,3000,3000]
  agreements = [a for a in ledger['agreements'] if a.get('purchaseId') == purchase['id']]
  assert len(agreements) == 2
  contracts = {o['id']: o for o in ledger['operations']}
  assert [contracts[id]['period'] for id in purchase['installmentIds']] == ['2026-12', '2027-01', '2027-02']
  assert page.url.endswith('competencia=2026-12')
  visible_rows = page.locator('.entries-desktop .entry-row').filter(has_text='Compra compartilhada do modal')
  expect(visible_rows).to_have_count(1)
  expect(visible_rows).to_have_attribute('data-entry-id', purchase['installmentIds'][0])
  # The down payment and two agreements belong to November, before the first invoice.
  expected_november = {purchase['downPaymentEntryId'], *(id for a in agreements for id in a['operationIds'])}
  assert {contracts[id]['period'] for id in expected_november} == {'2026-11'}
  assert len(expected_november) == 3
  select_month(page.get_by_label('Mês de referência',exact=True), '2026-11')
  expect(visible_rows).to_have_count(3)
  assert set(visible_rows.evaluate_all("(rows) => rows.map(row => row.dataset.entryId)")) == expected_november
  d=open_form('Reembolso');basic(d,'Reembolso avulso do modal','80');d.get_by_label('Nome da pessoa (opcional)',exact=True).fill('Pessoa sintética C');d.get_by_label('Situação',exact=True).select_option('partial');d.get_by_label('Valor já pago / recebido',exact=True).fill('20,00');select_date(d.get_by_label('Data efetiva',exact=True), '2026-11-09');finish(d,False);a=state()['entryLedger']['agreements'][-1];assert a['origin']=='standalone';assert sum(x['amountCents'] for x in state()['entryLedger']['settlements'] if x['operationId'] in a['operationIds'])==2000
  d=open_form('Transferência');d.get_by_label('Valor (R$)',exact=True).fill('50,00');select_date(d.get_by_label('Data da operação',exact=True), '2026-11-09');d.get_by_label('Conta de destino',exact=True).select_option('cash-a');d.get_by_role('button',name='Salvar lançamento',exact=True).click();assert d.get_by_label('Conta de destino',exact=True).get_attribute('aria-invalid')=='true';d.get_by_label('Conta de destino',exact=True).select_option('cash-b');count=len(state()['entryLedger']['operations']);finish(d);assert len(state()['entryLedger']['operations'])==count;assert state()['entryLedger']['transfers'][-1]['amountCents']==5000
  for frequency in ['monthly','annual']:
   d=open_form('Receita');basic(d,'Recorrência do modal '+frequency,'15');d.get_by_label('Forma de lançamento',exact=True).select_option('recurring');d.get_by_label('Frequência',exact=True).select_option(frequency);d.get_by_text('Configurações complementares',exact=True).click();select_month(d.get_by_label('Gerar previsões até',exact=True), '2027-11');finish(d);assert state()['entryLedger']['recurrences'][-1]['frequency']==frequency
  d=open_form();basic(d,'Compra do cofrinho no modal','100');d.get_by_text('Vincular a planejamento',exact=True).click();d.get_by_label('Cofrinho',exact=True).select_option('ui-goal');d.get_by_label('Valor da reserva a utilizar',exact=True).fill('40,00');d.get_by_label('Confirmo utilizar esta reserva e concluir o planejamento ao salvar.').check();old=page.evaluate("localStorage.getItem('finly-v2')");d.get_by_role('button',name='Salvar lançamento',exact=True).click();assert page.evaluate("localStorage.getItem('finly-v2')")==old;d.get_by_label('Conferi os valores, vínculos e o impacto financeiro.').check();d.get_by_role('button',name='Confirmar e salvar',exact=True).click();d.wait_for(state='hidden');g=next(g for g in state()['planning']['goals'] if g['id']=='ui-goal');assert sum(m['delta'] for m in g['movements'])==2000;assert g['ledgerPurchaseId']
  saved=page.evaluate("localStorage.getItem('finly-v2')");page.reload();page.get_by_role('heading',name='Lançamentos',exact=True).wait_for();assert page.evaluate("localStorage.getItem('finly-v2')")==saved;assert page.evaluate("localStorage.getItem('saldoclaro-v1')")=='intocado';assert not errors,errors;b.close()
 print('PASS: safe activation, direct five tabs/preservation/discard/focus/field errors, real expense/income/salary/card/down/multi-person/refund/transfer/recurrence/goal forms, previews, audited edits, partial settlement management, themes/mobile, primary list, persistence/reload and preserved legacy')
finally:server.shutdown();server.server_close()
