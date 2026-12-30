"""Entries presentation, accessibility, and read-only behavior in Chromium."""
from notification_test_helpers import after_notification_setup
from csv import DictReader
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import json
import re
import subprocess

from entries_helpers import filters_button
from month_picker_helpers import expect_month, select_month
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SIZES = [(1440, 900), (1366, 768), (768, 1024), (390, 844)]
THEMES = ('graphite', 'dark', 'light')


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def load_fixtures():
    source = """
      import {entriesRefinementState} from './tests/fixtures/entries-refinement.mjs';
      import {empty} from './src/finance/model.ts';
      const ledger = {extraStatuses:true};
      console.log(JSON.stringify({
        normal:JSON.stringify(entriesRefinementState(ledger)),
        many:JSON.stringify(entriesRefinementState({...ledger,extraRecords:55})),
        empty:JSON.stringify(empty()),
      }));
    """
    return json.loads(subprocess.check_output(
        ['node', '--input-type=module', '-e', source], cwd=ROOT, text=True))


def seed(context, fixture, theme):
    context.add_init_script("""
      localStorage.setItem('finly-v2', %s);
      localStorage.setItem('saldoclaro-v1', 'registro-legado-sintetico');
      localStorage.setItem('finly-react-theme', %s);
      window.financialWrites = [];
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        if (['finly-v2','saldoclaro-v1'].includes(key)) financialWrites.push(key);
        return write.call(this,key,value);
      };
    """ % (json.dumps(fixture), json.dumps(theme)))


def unchanged(page, fixture):
    assert page.evaluate("localStorage.getItem('finly-v2')") == fixture
    assert page.evaluate("localStorage.getItem('saldoclaro-v1')") == 'registro-legado-sintetico'
    assert page.evaluate('financialWrites') == []


def within(element, container):
    return element.evaluate("""(e, parent) => {
      const range = document.createRange();
      range.selectNodeContents(e);
      const text = range.getBoundingClientRect(), box = parent.getBoundingClientRect();
      return text.right <= box.right+1 && text.left >= box.left-1;
    }""", container.element_handle())


def inspect_accessibility(page):
    page.add_script_tag(path=str(ROOT/'node_modules/axe-core/axe.min.js'))
    return page.evaluate("""async () => (await axe.run(document,{
      runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}
    })).violations.map(v=>({rule:v.id, nodes:v.nodes.map(n=>n.target)}))""")


def check_layout(browser, url, theme, w, h, fixture):
    touch = w <= 768
    context = browser.new_context(
        viewport={'width':w,'height':h}, has_touch=touch, is_mobile=touch, locale='pt-BR',
        reduced_motion='reduce',
    )
    try:
        seed(context, fixture, theme)
        page = after_notification_setup(context.new_page())
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(url)
        expect(page.locator('html')).to_have_attribute('data-theme', theme)
        expect(page.get_by_role('heading', name='Lançamentos', exact=True)).to_be_visible()
        page.evaluate('document.fonts.ready')
        listing = page.locator('.entries-mobile' if touch else '.entries-desktop')
        for entry_id,label in (
            ('e','Parcialmente paga'),
            ('c','Confirmada'),
            ('forecast-synthetic','Prevista'),
            ('cancelled-synthetic','Cancelada'),
            ('synthetic-schedule','Parcialmente recebido'),
            ('purchase:synthetic-goal-purchase:cash','Paga'),
        ):
            expect(listing.locator(f'[data-entry-id="{entry_id}"] .entry-status')).to_have_text(label)
        long_entry = listing.locator('[data-entry-id="expense-long-visual"]')
        expect(long_entry.locator('time')).to_have_text(re.compile(r'^21/11(/2026)?$') if touch else '21/11/2026')
        assert within(long_entry.locator('.entry-value'), long_entry), (theme,w,'valor')
        assert within(long_entry.locator('strong').first, long_entry), (theme,w,'descrição')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), (theme,w)
        if w == 390:
            assert listing.locator('.entry-card').first.bounding_box()['y'] < h - 80
            details = page.locator('.entries-indicators article p').first
            expect(details).to_be_hidden()
            page.get_by_role('button',name='Detalhar totais').tap()
            expect(details).to_be_visible()
            page.get_by_role('button',name='Ocultar detalhes').tap()
            expect(details).to_be_hidden()
        assert page.locator('.light-rays__canvas').count() == 0
        filters = filters_button(page)
        export = page.get_by_role('button', name='Exportar CSV', exact=True)
        expect(export).to_be_visible()
        if touch:
            filters.tap()
            # F3 (18/12): alvo de toque mínimo de 40 px no celular, aprovado no facelift.
            assert filters.bounding_box()['height'] >= 40
        else:
            filters.focus()
            page.keyboard.press('Enter')
        category = page.get_by_label('Categoria',exact=True)
        category.select_option('Casa e manutenção')
        expect(filters).to_have_accessible_name('Filtros (1)')
        filters.click()
        expect(category).to_be_hidden()
        chip = page.get_by_role('button', name='Remover filtro Casa e manutenção', exact=True)
        chip.focus()
        page.keyboard.press('Enter')
        expect(filters).to_be_focused()
        expect(chip).to_have_count(0)
        expect_month(page.get_by_label('Mês de referência', exact=True), '2026-11')
        search = page.get_by_label('Buscar lançamentos',exact=True)
        search.fill('sem correspondência sintética')
        expect(page.get_by_role('heading', name='Nenhum lançamento encontrado')).to_be_visible()
        page.get_by_role('button', name='Limpar filtros', exact=True).click()
        expect(search).to_be_focused()
        expect(search).to_have_value('')
        assert not inspect_accessibility(page), (theme,w,'listagem')
        new_entry = page.get_by_role('button', name='Novo lançamento', exact=True)
        if touch:
            new_entry.tap()
        else:
            new_entry.focus()
            page.keyboard.press('Enter')
        dialog = page.get_by_role('dialog', name='Novo lançamento')
        expect(dialog.get_by_role('tab')).to_have_count(5)
        assert dialog.evaluate('e => e.scrollWidth <= e.clientWidth + 1')
        if touch:
            assert dialog.get_by_role('tab',name='Reembolso').bounding_box()['height'] >= 44
        dialog.get_by_role('button', name='Salvar lançamento').click()
        description = dialog.get_by_label('Descrição', exact=True)
        expect(description).to_be_focused()
        expect(description).to_have_attribute('aria-invalid','true')
        error = description.get_attribute('aria-describedby')
        assert dialog.locator(f'[id="{error}"]').inner_text() == 'Informe a descrição.'
        assert not inspect_accessibility(page), (theme,w,'validação')
        page.keyboard.press('Escape')
        expect(dialog).to_be_hidden()
        expect(new_entry).to_be_focused()
        unchanged(page, fixture)
        assert not errors, errors
    finally:
        context.close()


def check_pagination(browser, url, fixture):
    context = browser.new_context(viewport={'width':1366,'height':768}, locale='pt-BR', accept_downloads=True)
    try:
        seed(context, fixture, 'graphite')
        page = after_notification_setup(context.new_page())
        page.goto(url)
        rows = page.locator('.entries-desktop .entry-row')
        expect(rows).to_have_count(50)
        visible_ids = set(rows.evaluate_all('(es)=>es.map(x=>x.dataset.entryId)'))
        page.get_by_role('button',name='Próxima página',exact=True).click()
        remaining = set(rows.evaluate_all('(es)=>es.map(x=>x.dataset.entryId)'))
        assert remaining and not (remaining & visible_ids)
        export = page.get_by_role('button',name='Exportar CSV',exact=True)
        with page.expect_download() as result:
            export.click()
        csv_file = Path(result.value.path())
        with csv_file.open(encoding='utf-8-sig',newline='') as stream:
            records = list(DictReader(stream, delimiter=';'))
        assert {x['ID'] for x in records} == visible_ids | remaining
        assert all(x['Competência']=='2026-11' for x in records)
        assert {f'refinement-page-{i}' for i in range(55)} <= visible_ids | remaining
        filters = filters_button(page)
        filters.click()
        listing_period = page.get_by_label('Período da listagem')
        listing_period.select_option('all')
        expect(page.locator('.entries-desktop .entry-group th').filter(has_text='novembro de 2026')).to_have_text(
            f'novembro de 2026 · {len(records)} registros'
        )
        listing_period.select_option('current')
        page.get_by_label('Valor mínimo').fill('20,00')
        page.get_by_label('Valor máximo').fill('10,00')
        expect(page.get_by_role('alert')).to_contain_text('O valor mínimo não pode ser maior')
        expect(page.get_by_role('heading',name='Nenhum lançamento encontrado')).to_have_count(0)
        expect(export).to_be_disabled()
        page.get_by_role('button',name='Remover filtro Máximo R$ 10,00',exact=True).click()
        expect(export).to_be_enabled()
        page.get_by_label('Período da listagem').select_option('all')
        page.get_by_role('button',name='Remover filtro Todos os meses').click()
        expect(page.get_by_label('Período da listagem')).to_have_value('current')
        expect_month(page.get_by_label('Mês de referência',exact=True),'2026-11')
        select_month(page.get_by_label('Mês de referência',exact=True), '2026-12')
        expect_month(page.get_by_label('Mês de referência',exact=True),'2026-12')
        expect(page.locator('.entries-context')).to_contain_text('dezembro de 2026')
        unchanged(page, fixture)
    finally:
        context.close()


def check_empty(browser, url, fixture):
    context = browser.new_context(viewport={'width':390,'height':844},has_touch=True)
    try:
        seed(context, fixture, 'graphite')
        page = after_notification_setup(context.new_page())
        page.goto(url)
        expect(page.get_by_role('heading',name='Nenhum lançamento cadastrado')).to_be_visible()
        expect(page.get_by_role('button',name='Cadastrar primeiro lançamento')).to_be_visible()
        expect(page.get_by_role('heading',name='Nenhum lançamento encontrado')).to_have_count(0)
        unchanged(page, fixture)
    finally:
        context.close()


def main():
    fixtures = load_fixtures()
    server = ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(ROOT/'dist')))
    Thread(target=server.serve_forever,daemon=True).start()
    url = f'http://127.0.0.1:{server.server_port}/#/lancamentos?competencia=2026-11'
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path='/usr/bin/chromium')
            for theme in THEMES:
                for w,h in SIZES:
                    check_layout(browser,url,theme,w,h,fixtures['normal'])
            check_pagination(browser,url,fixtures['many'])
            check_empty(browser,url,fixtures['empty'])
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
    print('PASS: 12 theme/viewports and 24 axe audits, statuses, full text and amounts, focus/touch/reduced motion, empty/error, 50-row paging/full CSV, period and unchanged finances')


if __name__ == '__main__':
    main()
