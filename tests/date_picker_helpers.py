"""Select an ISO date by operating the same controls as the user."""
from playwright.sync_api import expect


def date_panel(field):
    return field.page.get_by_role("dialog", name="Selecionar dia, mês e ano", exact=True)


def select_date(field, value):
    field.click()
    panel = date_panel(field)
    if not value:
        panel.get_by_role("button", name="Limpar", exact=True).click()
    else:
        year, month, day = value.split("-")
        heading = panel.locator("[data-month]")
        for _ in range(120):
            current = heading.get_attribute("data-month")
            if current == f"{year}-{month}":
                break
            if current[:4] != year:
                action = "Próximo ano" if current[:4] < year else "Ano anterior"
            else:
                action = "Próximo mês" if current[5:] < month else "Mês anterior"
            panel.get_by_role("button", name=action, exact=True).click()
        expect(heading).to_have_attribute("data-month", f"{year}-{month}")
        panel.get_by_role("button", name=f"{day}/{month}/{year}", exact=True).click()
    expect(field.locator("..").locator("input[type=date]")).to_have_value(value)
    expect(field).to_be_focused()
