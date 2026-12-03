"""Actions shared by existing financial regressions after Entries UX changes."""
def new_entry(page, kind='credit'):
    page.get_by_role('button',name='Novo lançamento',exact=True).click()
    page.get_by_role('button',name='Continuar no cadastro anterior',exact=True).click()
    page.get_by_role('dialog').get_by_label('Tipo',exact=True).select_option(kind)
def advanced_entries(page):
    toggle = page.get_by_role('button', name='Filtros avançados')
    if toggle.get_attribute('aria-expanded') == 'false':
        toggle.click()
