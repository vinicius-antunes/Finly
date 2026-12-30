"""Planning/piggy banks using only synthetic money in real Chromium."""
from confirm_helpers import confirm_app
from notification_test_helpers import after_notification_setup
import functools,http.server,json,threading,subprocess
from pathlib import Path
from playwright.sync_api import expect,sync_playwright
from backup_helpers import restore_backup
ROOT=Path(__file__).resolve().parent.parent;ART=ROOT/'docs/planning/evidence';ART.mkdir(parents=True,exist_ok=True)
raw=subprocess.check_output(['node','--input-type=module','-e',"import {empty} from './src/finance/model.ts';const s=empty();s.settings.salary=500000;console.log(JSON.stringify(s))"],cwd=ROOT,text=True).strip()
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
s=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(ROOT/'dist')));threading.Thread(target=s.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{s.server_port}'
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True);ctx=b.new_context(viewport={'width':1440,'height':1000});ctx.add_init_script(f"if(!localStorage.getItem('finly-v2'))localStorage.setItem('finly-v2',{json.dumps(raw)});localStorage.setItem('saldoclaro-v1','intocado')");page=after_notification_setup(ctx.new_page());errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.goto(url+'/#/planejamentos?competencia=2026-11');page.get_by_role('heading',name='Planejamentos').wait_for()
  def state():return json.loads(page.evaluate("localStorage.getItem('finly-v2')"))
  def create(name,initial):
   page.get_by_role('button',name='Nova meta',exact=True).click();page.get_by_label('Nome da meta').fill(name);page.get_by_label('Preço estimado',exact=True).fill('3000,00');page.get_by_label('Aporte mensal',exact=True).fill('150,00');page.get_by_label('Valor inicial',exact=True).fill(f"{initial},00")
   if initial:page.get_by_label('O dinheiro inicial já foi separado').check()
   page.get_by_role('button',name='Salvar meta',exact=True).click()
  expect(page.get_by_role('status').filter(has_text='Nenhuma meta ainda')).to_be_visible()
  create('Objetivo sintético A',200);create('Objetivo sintético B',0);assert len(state()['planning']['goals'])==2;page.screenshot(path=str(ART/'goals-desktop.png'),full_page=True);page.get_by_role('button',name='Guardar ou retirar').first.click()
  expect(page.get_by_role('heading',name='Cofrinho',exact=True)).to_be_focused()
  original=state()
  expect(page.locator('.planning-month')).to_contain_text('Aporte de novembro de 2026')
  save_tab,buy_tab=page.get_by_role('tab',name='Guardar e retirar'),page.get_by_role('tab',name='Simular compra')
  save_tab.press('ArrowRight');expect(buy_tab).to_be_focused();expect(page.get_by_role('heading',name='Simular compra')).to_be_visible();expect(page.get_by_role('heading',name='Cofrinho',exact=True)).to_be_hidden()
  buy_tab.press('ArrowLeft');expect(save_tab).to_have_attribute('aria-selected','true')
  assert state()==original

  def movement(kind,value):
   page.get_by_label('Operação',exact=True).select_option(kind);page.get_by_label('Valor',exact=True).fill(f"{value},00");page.locator('.planning-form [name=confirmed]').check();page.get_by_role('button',name='Confirmar',exact=True).click()
  movement('monthly',150);assert len(state()['planning']['goals'][0]['movements'])==2;before=state();movement('monthly',150);assert state()==before;movement('withdraw',400);assert state()==before;movement('withdraw',50);assert sum(m['delta'] for m in state()['planning']['goals'][0]['movements'])==30000
  page.get_by_role('button',name='Desfazer',exact=True).first.click();confirm_app(page,True,'Desfazer');assert sum(m['delta'] for m in state()['planning']['goals'][0]['movements'])==35000
  buy_tab.click();page.get_by_label('Modalidade',exact=True).select_option('cash');page.get_by_label('Preço total no cartão',exact=True).fill('300,00');before=state();page.get_by_label('Modalidade',exact=True).select_option('credit');page.get_by_label('Número de parcelas',exact=True).fill('3');page.get_by_label('Juros simples mensais (%)',exact=True).fill('1');page.get_by_label('Modalidade',exact=True).select_option('down');page.get_by_label('Entrada reservada',exact=True).fill('100,00');assert state()==before;assert page.get_by_role('table',name='Comparação das modalidades').locator('tbody tr').count()==3;page.screenshot(path=str(ART/'simulation-desktop.png'),full_page=True)
  page.get_by_label('Criar também os lançamentos desta compra').check();page.get_by_role('button',name='Já fiz esta compra',exact=True).click();confirm_app(page,True,'Confirmar compra');assert len(state()['transactions'])==4;assert page.get_by_role('button',name='Já fiz esta compra',exact=True).is_disabled();page.reload();page.get_by_role('heading',name='Planejamentos').wait_for();assert len(state()['planning']['goals'][0]['movements'])==5
  page.get_by_role('button',name='Guardar ou retirar',exact=True).click();page.get_by_role('button',name='Adiar',exact=True).click();assert state()['planning']['goals'][1]['months']['2026-11']['status']=='deferred';page.get_by_label('Situação',exact=True).select_option('paused');confirm_app(page,True,'Alterar situação');page.get_by_label('Situação',exact=True).select_option('active');confirm_app(page,True,'Alterar situação');page.get_by_role('button',name='Metas',exact=True).click()
  goal=page.get_by_role('article').filter(has_text='Objetivo sintético B')
  expect(goal.get_by_role('progressbar',name='Progresso de Objetivo sintético B')).to_be_visible()
  before=state()
  goal.get_by_role('button',name='Simular compra',exact=True).press('Enter')
  expect(page.get_by_role('heading',name='Simular compra')).to_be_focused()
  assert state()==before
  save_tab.click();expect(page.get_by_text('Nenhum aporte ou retirada registrado.')).to_be_visible()
  page.get_by_role('button',name='Editar meta',exact=True).click()
  expect(page.get_by_role('heading',name='Editar meta')).to_be_focused()
  name=page.get_by_label('Nome da meta')
  name.fill('Edição descartada')
  page.get_by_role('button',name='Cancelar',exact=True).click()
  assert state()==before
  page.get_by_role('button',name='Editar meta',exact=True).click()
  name.fill('Objetivo sintético B editado')
  page.get_by_role('button',name='Salvar meta',exact=True).click()
  expect(page.get_by_role('heading',name='Objetivo sintético B editado')).to_be_focused()
  assert state()['planning']['goals'][1]=={**before['planning']['goals'][1],'name':'Objetivo sintético B editado'}
  before=state()
  for step,status in enumerate(['cancelled','archived'],start=1):
   page.get_by_label('Situação',exact=True).select_option(status)
   confirm_app(page,True,'Alterar situação')
   assert state()=={**before,'revision':before['revision']+step,'planning':{**before['planning'],'goals':[before['planning']['goals'][0],{**before['planning']['goals'][1],'status':status}]}}
  page.get_by_role('button',name='Metas',exact=True).click()
  expect(page.get_by_role('heading',name='Metas',exact=True)).to_be_focused()
  expect(page.get_by_role('status').filter(has_text='Nenhuma meta nesse filtro')).to_be_visible()
  page.get_by_label('Situação das metas').select_option('all')
  expect(page.get_by_role('heading',name='Objetivo sintético B editado')).to_be_visible()
  for theme in ['graphite','dark','light']:
   page.evaluate('(t)=>document.documentElement.dataset.theme=t',theme)
   for w,h in [(1440,1000),(768,1024),(390,844)]:
    page.set_viewport_size({'width':w,'height':h});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    if w==390:page.screenshot(path=str(ART/(theme+'-mobile.png')),full_page=True)
  page.goto(url+'/#/configuracoes/backup?competencia=2026-11');page.get_by_role('heading',name='Salvar meus dados').wait_for()
  saved=state()
  with page.expect_download() as dl:page.get_by_role('button',name='Exportar backup JSON',exact=True).click()
  backup=Path(dl.value.path()).read_text();assert json.loads(backup)['planning']==saved['planning'];restore_backup(page,backup,'synthetic-goals.json');assert state()['planning']==saved['planning']
  assert page.evaluate("localStorage.getItem('saldoclaro-v1')")=='intocado';assert not errors,errors;b.close()
 print('PASS: multiple goals/initial confirmation, monthly dedupe, withdrawals/overdraft/reversal/history, cash/interest/down comparisons without writes, separately authorized purchase/linked rows/reload, navigation focus, edit/cancel, defer/pause/resume/archive, empty states, themes/three sizes and preserved legacy')
finally:s.shutdown();s.server_close()
