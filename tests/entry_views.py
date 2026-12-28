"""Parcelas, Recorrências e Reembolsos são abas dentro de Lançamentos, fora do menu."""

VIEWS = ("Geral", "Parcelas", "Recorrências", "Reembolsos")


def entry_view(page, label):
    """Com Lançamentos aberto, troca de aba e espera a aba ficar marcada."""
    views = page.get_by_role("navigation", name="Partes de Lançamentos", exact=True)
    views.get_by_role("link", name=label, exact=True).click()
    current_view(page, label)


def current_view(page, label):
    page.locator(".entries-views [aria-current=page]").get_by_text(label, exact=True).wait_for()
