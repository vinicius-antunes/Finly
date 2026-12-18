"""N2: Configurações tem página inicial com cartões por categoria; cada seção tem "Voltar"."""


def open_settings_section(page, name):
    """Abre uma seção de Configurações a partir da página atual de Configurações."""
    back = page.locator(".settings-back")
    if back.count() and back.is_visible():
        back.click()
    page.locator(".settings-home").wait_for()
    page.get_by_role("link", name=name, exact=True).click()
    page.locator(".settings-back").wait_for()
