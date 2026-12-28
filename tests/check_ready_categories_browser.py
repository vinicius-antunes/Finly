"""Ready categories on a computer and a phone: a new base starts with them, both devices create them before talking
to each other, both complete the list without internet, and nothing is duplicated. Synthetic data only."""
import os
from pathlib import Path

from playwright.sync_api import expect

from check_sync_browser import ORIGIN, PANEL, main, stored

SHOTS = os.environ.get("FINLY_READY_SHOTS")
CATEGORIES = "/#/configuracoes/categorias?competencia=2026-12"
SOON = 20000


def scenario(automation, control, _video):
    chromium = Path("/usr/bin/chromium")
    browser = automation.chromium.launch(executable_path=str(chromium) if chromium.exists() else None)
    errors = []

    def device(**options):
        context = browser.new_context(locale="pt-BR", reduced_motion="reduce", **options)
        context.route("https://api.bcb.gov.br/**", lambda route: route.fulfill(json=[], headers={"Access-Control-Allow-Origin": "*"}))
        context.add_init_script("localStorage.setItem('finly-lab-v1:finly-notifications-v1', '{\"onboarded\":true}');")
        page = context.new_page()
        page.on("pageerror", lambda error: errors.append(str(error)))
        return page

    def button(page, name):
        return page.get_by_role("button", name=name, exact=True)

    def go(page, path):
        page.goto(ORIGIN + path)
        expect(page.locator("main h1")).to_be_visible(timeout=SOON)

    def names(page):
        return sorted(row["name"] for row in (stored(page).get("entryLedger") or {"categories": []})["categories"])

    def common(page):
        """Names in the last copy this device sent or received."""
        base = page.evaluate("""() => new Promise((resolve, reject) => {
            const request = indexedDB.open('finly-lab-v1:finly-sync');
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                const read = request.result.transaction('connection').objectStore('connection').get('current');
                read.onsuccess = () => { request.result.close(); resolve(JSON.parse(read.result.base)); };
            };
        })""")
        return sorted(row["name"] for row in (base.get("entryLedger") or {"categories": []})["categories"])

    def until(page, check, what):
        for _ in range(100):
            if check():
                return
            page.wait_for_timeout(200)
        raise AssertionError(f"{what}: {page.evaluate('document.body.innerText')[:1500]}")

    def join(page):
        go(pc, PANEL)
        button(pc, "Conectar outro aparelho").click()
        pc.get_by_text("A câmera não funciona? Ver o código").click()
        code = pc.locator("[data-sync=pairing-code]").inner_text()
        go(page, PANEL)
        page.get_by_text("A câmera não funciona? Digite o código").click()
        page.get_by_label("Código de conexão").fill(code)
        button(page, "Conectar").click()

    def synced(count, *pages):
        """Waits until every device has the same list here and in its common copy: the status may still show the previous sync."""
        for page in pages:
            go(page, PANEL)
        for _ in range(40):
            found = [rows for page in pages for rows in (names(page), common(page))]
            if all(rows == found[0] and len(rows) == count for rows in found):
                return
            for page in pages:
                if button(page, "Sincronizar agora").is_enabled():
                    button(page, "Sincronizar agora").click()
                page.wait_for_timeout(300)
        raise AssertionError(f"esperado {count}: {found}")

    def remove(page, name):
        page.get_by_role("group", name=name, exact=True).locator("summary").click()
        page.get_by_role("group", name=name, exact=True).get_by_role("button", name="Excluir", exact=True).click()
        page.get_by_role("alertdialog").get_by_role("button", name="Excluir", exact=True).click()
        expect(page.get_by_role("group", name=name, exact=True)).to_have_count(0)

    phone_view = {"viewport": {"width": 390, "height": 844}, "has_touch": True, "is_mobile": True}
    pc, phone = device(viewport={"width": 1440, "height": 900}), device(**phone_view)

    # Connected while both are still empty; then each one creates the ready categories without internet.
    go(pc, PANEL)
    pc.get_by_label("Código de ativação").fill("codigo-sintetico")
    button(pc, "Ligar sincronização").click()
    button(pc, "Já guardei o código").click()
    expect(pc.get_by_text("A câmera não funciona? Ver o código")).to_be_visible(timeout=SOON)
    go(pc, "/#/visao-geral?competencia=2026-12")
    pc.reload()
    join(phone)
    expect(phone.locator("[data-sync=status]")).to_contain_text("Atualizado agora", timeout=SOON)
    assert names(pc) == names(phone) == []
    for page in (pc, phone):
        page.context.set_offline(True)
        page.evaluate("location.hash = '#/configuracoes/categorias?competencia=2026-12'")
        until(page, lambda: len(names(page)) == 24, "base nova")
    for page in (pc, phone):
        page.context.set_offline(False)
    synced(24, pc, phone)
    print("Criadas nos dois sem internet: 24, sem duplicar.", flush=True)

    # Removed on one device, completed by the button on both without internet.
    go(pc, CATEGORIES)
    remove(pc, "Viagens")
    remove(pc, "Mercado")
    synced(22, pc, phone)
    for page in (pc, phone):
        go(page, CATEGORIES)
        expect(button(page, "Adicionar as que faltam")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if SHOTS:
            for theme in ("graphite", "dark", "light"):
                page.evaluate("theme => document.documentElement.dataset.theme = theme", theme)
                page.wait_for_timeout(300)
                page.locator(".category-item").nth(2).evaluate("(item, open) => { item.open = open; }", theme != "light")
                page.screenshot(path=f"{SHOTS}/{'pc' if page is pc else 'celular'}-{theme}.png")
        page.context.set_offline(True)
        button(page, "Adicionar as que faltam").click()
        until(page, lambda: len(names(page)) == 24, "completar")
    for page in (pc, phone):
        page.context.set_offline(False)
    synced(24, pc, phone)
    assert names(pc).count("Mercado") == 1, names(pc)
    print("Completadas nos dois sem internet: 24, sem duplicar.", flush=True)

    # A device that already had its own ready categories receives the copy instead of adding to it.
    third = device(**phone_view)
    go(third, CATEGORIES)
    until(third, lambda: len(names(third)) == 24, "terceiro aparelho")
    join(third)
    expect(third.get_by_text("Este aparelho já tem dados")).to_be_visible(timeout=SOON)
    button(third, "Substituir e conectar").click()
    expect(third.locator("[data-sync=status]")).to_contain_text("Atualizado agora", timeout=SOON)
    synced(24, pc, phone, third)
    assert errors == [], errors
    browser.close()
    print("PASS: categorias prontas em base nova, completar pelo botão e três aparelhos sem duplicar; dados sintéticos.")


if __name__ == "__main__":
    main(scenario)
