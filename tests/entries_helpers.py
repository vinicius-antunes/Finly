"""Actions shared by existing financial regressions after Entries UX changes."""
import re


def filters_button(page):
    return page.get_by_role('button', name=re.compile(r'^Filtros( \(\d+\))?$'))


def new_entry(page, kind='credit'):
    page.get_by_role('button',name='Novo lançamento',exact=True).click()
    page.get_by_role('button',name='Continuar no cadastro anterior',exact=True).click()
    page.get_by_role('dialog').get_by_label('Tipo',exact=True).select_option(kind)
def advanced_entries(page):
    toggle = filters_button(page)
    if toggle.get_attribute('aria-expanded') == 'false':
        toggle.click()


def click_uncovered(target):
    """Click once nothing covers the target and scrolling has settled.

    When a notice covers the target, Playwright scrolls and clicks in the same instant. The row menu closes on
    any scroll, so that late scroll event would close the menu the click has just opened.
    """
    page = target.page
    target.evaluate("element => element.scrollIntoView({ block: 'center', behavior: 'instant' })")
    page.evaluate("new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")
    # Resting the pointer on a notice keeps it open.
    page.mouse.move(page.viewport_size["width"] / 2, 2)
    page.wait_for_function("""element => {
        const box = element.getBoundingClientRect();
        return element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    }""", arg=target.element_handle())
    target.click()
