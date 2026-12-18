"""N1: no celular (até 600 px) a navegação é pela barra de baixo e pela página "Mais".
O menu lateral (botão "Alternar menu") só existe de 601 a 767 px e no PC."""

BAR = {"Visão geral": "Início", "Lançamentos": "Lançamentos", "Cartões": "Cartões"}


def mobile_nav(page, label):
    bar = page.locator(".mobile-tabbar")
    if label in BAR:
        bar.get_by_role("link", name=BAR[label], exact=True).click()
        return
    bar.get_by_role("link", name="Mais", exact=True).click()
    page.locator(".more-screen").get_by_role("link", name=label, exact=True).click()
