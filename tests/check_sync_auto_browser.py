"""Automatic sync between a computer and a phone in real pages: both ways, offline, someone typing, two tabs,
the question when both changed the same item, safety copy and removing a lost phone. Synthetic data only."""
import json
import os
import subprocess
from pathlib import Path

from playwright.sync_api import expect

from backup_helpers import restore_backup
from check_sync_browser import ORIGIN, PANEL, ROOT, main, stored

SHOTS = os.environ.get("FINLY_SYNC_SHOTS")
SOON = 20000


def ledger_base():
    script = ("import {syncBase} from './tests/fixtures/sync-merge.mjs';"
              "console.log(JSON.stringify({...syncBase(), experimentalProfile: 'finly-lab-v1'}))")
    return subprocess.run(["node", "--input-type=module", "-e", script], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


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

    def shot(page, name):
        if SHOTS:
            page.screenshot(path=f"{SHOTS}/{name}.png", full_page=True)

    def button(page, name):
        return page.get_by_role("button", name=name, exact=True)

    def go(page, path):
        page.goto(ORIGIN + path)
        expect(page.locator("main h1")).to_be_visible(timeout=SOON)

    def operations(page):
        return {row["id"]: row for row in stored(page)["entryLedger"]["operations"]}

    def until(page, check, what):
        for _ in range(100):
            if check():
                return
            page.wait_for_timeout(200)
        raise AssertionError(f"{what}: {page.evaluate('document.body.innerText')[:1500]}")

    def goal(page, value):
        """A change made on the screen: the installment cap in Settings."""
        go(page, "/#/configuracoes/financeiro?competencia=2026-12")
        field = page.get_by_label("Teto mensal de parcelas", exact=True)
        field.fill(value)
        return field

    def has_goal(page, cents):
        return stored(page)["settings"]["installmentCap"] == cents

    pc = device(viewport={"width": 1440, "height": 900})
    phone = device(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
    go(pc, "/#/configuracoes/backup?competencia=2026-12")
    restore_backup(pc, ledger_base())
    expect(pc.locator(".home-local-status")).to_have_text("Armazenamento local")
    go(pc, PANEL)
    pc.get_by_label("Código de ativação").fill("codigo-sintetico")
    button(pc, "Ligar sincronização").click()
    button(pc, "Já guardei o código").click()
    pc.get_by_text("A câmera não funciona? Ver o código").click()
    code = pc.locator("[data-sync=pairing-code]").inner_text()
    go(phone, PANEL)
    phone.get_by_text("A câmera não funciona? Digite o código").click()
    phone.get_by_label("Código de conexão").fill(code)
    button(phone, "Conectar").click()
    expect(phone.locator("[data-sync=status]")).to_contain_text("Atualizado agora", timeout=SOON)
    expect(phone.locator("[data-sync=devices] li")).to_have_count(2, timeout=SOON)
    assert operations(phone).keys() == operations(pc).keys()
    print("Conectados.", flush=True)

    # Computer to phone and back, without touching anything on the other side.
    goal(pc, "111100")
    button(pc, "Salvar ajustes").click()
    expect(pc.locator(".home-local-status")).to_contain_text("Atualizado")
    pc.wait_for_timeout(3000)
    go(phone, "/#/visao-geral?competencia=2026-12")
    phone.reload()
    until(phone, lambda: has_goal(phone, 111100), "PC para celular")
    expect(phone.get_by_text("Dados recebidos de outro aparelho.")).to_be_visible()
    goal(phone, "222200")
    button(phone, "Salvar ajustes").click()
    phone.wait_for_timeout(3000)
    go(pc, PANEL)
    button(pc, "Sincronizar agora").click()
    until(pc, lambda: has_goal(pc, 222200), "celular para PC")
    print("Mudanças passam sozinhas nos dois sentidos.", flush=True)

    # Someone typing on the computer: the change waits, the typed value stays and saving works.
    field = goal(pc, "333300")
    field.blur()
    goal(phone, "222200")
    phone.get_by_label("Margem de segurança", exact=True).fill("7700")
    button(phone, "Salvar ajustes").click()
    phone.wait_for_timeout(3500)
    pc.evaluate("window.dispatchEvent(new Event('online'))")
    expect(pc.locator(".home-local-status")).to_have_text("Novidades de outro aparelho", timeout=SOON)
    assert "3.333,00" in field.input_value()
    assert stored(pc)["settings"]["cushion"] != 7700
    button(pc, "Salvar ajustes").click()
    until(pc, lambda: stored(pc)["settings"]["cushion"] == 7700 and has_goal(pc, 333300), "junta depois de salvar")
    print("Quem está digitando não é interrompido.", flush=True)

    # Offline: works as usual and sends when the internet comes back.
    go(phone, "/#/configuracoes/financeiro?competencia=2026-12")
    until(phone, lambda: phone.evaluate("window.dispatchEvent(new Event('online'))") or has_goal(phone, 333300), "celular em dia")
    phone.context.set_offline(True)
    phone.get_by_label("Reserva protegida", exact=True).fill("55500")
    button(phone, "Salvar ajustes").click()
    until(phone, lambda: stored(phone)["settings"]["reserve"] == 55500, "grava sem internet")
    phone.wait_for_timeout(3000)
    phone.context.set_offline(False)
    phone.evaluate("window.dispatchEvent(new Event('online'))")
    phone.wait_for_timeout(2500)
    go(pc, PANEL)
    button(pc, "Sincronizar agora").click()
    until(pc, lambda: stored(pc)["settings"]["reserve"] == 55500, "envia quando a internet volta")
    print("Sem internet: grava e envia depois.", flush=True)

    # Two tabs on the computer: only one sends, and the other warns as it already did.
    second = pc.context.new_page()
    second.on("pageerror", lambda error: errors.append(str(error)))
    go(second, "/#/visao-geral?competencia=2026-12")
    second.wait_for_timeout(3000)
    versions = lambda: json.loads(control("/dump"))[1][-1]
    quiet = versions()
    pc.wait_for_timeout(3000)
    assert versions() == quiet, "duas abas paradas não enviam nada"
    second.close()

    # The same item on both: the question appears, the answer is worth for both.
    phone.context.set_offline(True)
    goal(phone, "444400")
    button(phone, "Salvar ajustes").click()
    until(phone, lambda: has_goal(phone, 444400), "muda no celular")
    goal(pc, "555500")
    button(pc, "Salvar ajustes").click()
    pc.wait_for_timeout(3500)
    phone.context.set_offline(False)
    phone.evaluate("window.dispatchEvent(new Event('online'))")
    banner = phone.locator(".sync-banner")
    expect(banner).to_contain_text("Um item mudou", timeout=SOON)
    button(phone, "Escolher").click()
    questions = phone.locator(".sync-questions")
    expect(questions).to_contain_text("Ajuste: Teto mensal de parcelas")
    expect(questions).to_contain_text("Teto mensal de parcelas: R$ 4.444,00")
    expect(questions).to_contain_text("Teto mensal de parcelas: R$ 5.555,00")
    expect(button(phone, "Falta 1 escolha")).to_be_disabled()
    shot(phone, "celular-escolha")
    assert phone.evaluate("document.documentElement.scrollWidth <= innerWidth"), "rolagem lateral no celular"
    phone.get_by_label("No outro aparelho").check()
    phone.wait_for_timeout(1000)
    button(phone, "Aplicar escolhas").click()
    until(phone, lambda: has_goal(phone, 555500), "escolha aplicada")
    expect(banner).to_have_count(0)
    print("Pergunta quando o mesmo item mudou nos dois.", flush=True)

    # Safety copy: goes back to what was here, and only spreads after a clear choice.
    phone.get_by_text("Cópias de segurança deste aparelho").click()
    shot(phone, "celular-ligada")
    phone.locator("[data-sync=copies]").get_by_role("button", name="Restaurar").first.click()
    modal = phone.get_by_role("dialog")
    for _ in range(3):
        if modal.get_by_role("button", name="Restaurar dados", exact=True).count():
            break
        modal.get_by_role("button", name="Continuar", exact=True).click()
        phone.wait_for_timeout(300)
    if modal.get_by_role("checkbox").count():
        modal.get_by_role("checkbox").check()
    modal.get_by_role("button", name="Restaurar dados", exact=True).click()
    until(phone, lambda: has_goal(phone, 444400), "cópia restaurada")
    expect(phone.locator(".sync-questions")).to_contain_text("Todos os dados", timeout=SOON)
    assert has_goal(pc, 555500)
    phone.get_by_label("Neste aparelho").check()
    button(phone, "Aplicar escolhas").click()
    phone.wait_for_timeout(1500)
    go(pc, PANEL)
    button(pc, "Sincronizar agora").click()
    until(pc, lambda: has_goal(pc, 444400), "cópia escolhida vale para os dois")
    print("Cópia de segurança restaurada.", flush=True)

    # Lost phone.
    shot(pc, "pc-ligada")
    pc.get_by_role("button", name="Remover").click()
    button(pc, "Remover aparelho").click()
    expect(pc.locator("[data-sync=recovery-code]")).to_be_visible(timeout=SOON)
    button(pc, "Já guardei o código").click()
    expect(pc.locator("[data-sync=devices] li")).to_have_count(1)
    button(phone, "Sincronizar agora").click()
    expect(phone.get_by_text("Este aparelho foi desconectado")).to_be_visible(timeout=SOON)
    shot(phone, "celular-removido")
    assert has_goal(phone, 444400), "os dados continuam no celular"
    goal(pc, "666600")
    button(pc, "Salvar ajustes").click()
    expect(pc.locator(".home-local-status")).to_contain_text("Atualizado")
    until(pc, lambda: has_goal(pc, 666600), "PC continua")
    assert len(json.loads(control("/dump"))[0]) == 1, "só o cofre novo existe"
    assert errors == [], errors
    browser.close()
    print("PASS: atualização automática, espera, sem internet, duas abas, escolhas, cópia de segurança e remoção; dados sintéticos.")


if __name__ == "__main__":
    main(scenario)
