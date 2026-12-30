"""Receipts between a computer and a phone in real pages: photo and PDF, both ways, offline, stopped in the middle,
deleting and changing the key. The file has to open the same on the other side. Synthetic documents only."""
import hashlib
import os
from io import BytesIO
from pathlib import Path

from PIL import Image
from entries_helpers import click_uncovered
from playwright.sync_api import expect

from backup_helpers import restore_backup
from check_sync_auto_browser import SOON, ledger_base
from check_sync_browser import ORIGIN, PANEL, main, stored

SHOTS = os.environ.get("FINLY_SYNC_SHOTS")
ENTRIES = "/#/lancamentos?competencia=2026-12"


def photo(seed, side=700):
    """Noise does not compress, so the file has the size of a real photo and travels in several parts."""
    picture = BytesIO()
    Image.effect_noise((side, side), 80 + seed).convert("RGB").save(picture, "JPEG", quality=95)
    return {"name": f"foto-sintetica-{seed}.jpg", "mimeType": "image/jpeg", "buffer": picture.getvalue()}


def pdf(label):
    return {"name": label + ".pdf", "mimeType": "application/pdf", "buffer": f"%PDF-1.4\n% {label}\n%%EOF\n".encode()}


def files(page):
    """SHA-256 of every file really stored on the device, calculated from its bytes."""
    return page.evaluate("""() => new Promise((resolve, reject) => {
        const request = indexedDB.open('finly-lab-v1:finly-financial-state');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
            const read = request.result.transaction('financial-files').objectStore('financial-files').getAll();
            read.onsuccess = async () => {
                request.result.close();
                resolve(await Promise.all(read.result.map(async row => [...new Uint8Array(
                    await crypto.subtle.digest('SHA-256', await row.blob.arrayBuffer()))].map(n => n.toString(16).padStart(2, '0')).join(''))));
            };
        };
    })""")


def scenario(automation, control, _video):
    chromium = Path("/usr/bin/chromium")
    browser = automation.chromium.launch(executable_path=str(chromium) if chromium.exists() else None)
    errors = []

    def device(**options):
        context = browser.new_context(locale="pt-BR", reduced_motion="reduce", accept_downloads=True, **options)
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

    def until(page, check, what):
        for _ in range(150):
            if check():
                return
            page.wait_for_timeout(200)
        raise AssertionError(f"{what}: {page.evaluate('document.body.innerText')[:1500]}")

    def names(page):
        return sorted(row["name"] for row in stored(page).get("receipts", []))

    def has(page, *expected):
        kept = files(page)
        return names(page) == sorted(row["name"] for row in expected) and all(
            hashlib.sha256(row["buffer"]).hexdigest() in kept for row in expected)

    def receipts(page, entry):
        go(page, ENTRIES)
        # No celular, "Comprovantes" fica no menu "⋯" do card.
        opener = page.get_by_label(f"Mais ações de {entry}", exact=True).locator("visible=true").first
        expect(opener).to_be_visible()
        if page.locator(".entries-mobile").is_visible():
            click_uncovered(opener)
        page.get_by_role("button", name=f"Comprovantes de {entry}", exact=True).locator("visible=true").first.click()
        return page.get_by_role("dialog")

    def attach(page, entry, *documents):
        dialog = receipts(page, entry)
        fields = dialog.locator(".receipt-fields").first
        if fields.get_attribute("open") is None:
            fields.locator("summary").click()
        fields.locator("input[type=file]").set_input_files(list(documents))
        expect(dialog.get_by_text("Validando arquivos…", exact=True)).to_have_count(0)
        return dialog

    def sync(page):
        go(page, PANEL)
        button(page, "Sincronizar agora").click()
        expect(page.locator("[data-sync=status]")).to_contain_text("Atualizado", timeout=SOON)

    pc = device(viewport={"width": 1440, "height": 900})
    phone = device(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
    go(pc, "/#/configuracoes/backup?competencia=2026-12")
    restore_backup(pc, ledger_base())
    first, second = photo(1), pdf("recibo-sintetico")
    save(attach(pc, "Despesa exp", first, second))
    until(pc, lambda: has(pc, first, second), "anexa no PC")

    # The first copy already goes with the receipts, and the phone receives them when it connects.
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
    assert has(phone, first, second)
    kept = control("/dump")
    assert "sintetic" not in kept and hashlib.sha256(first["buffer"]).hexdigest() not in kept, "servidor sem nada legível"
    dialog = receipts(phone, "Despesa exp")
    dialog.get_by_role("button", name=f"Ampliar {first['name']}", exact=True).click()
    expect(dialog.locator(".receipt-large")).to_be_visible()
    if SHOTS:
        phone.screenshot(path=f"{SHOTS}/celular-comprovante.png")
    with phone.expect_download() as download:
        dialog.get_by_role("link", name=f"Baixar {second['name']}", exact=True).click()
    assert Path(download.value.path()).read_bytes() == second["buffer"]
    button(phone, "Concluir").click()
    print("Foto e PDF abrem iguais no celular.", flush=True)

    # Phone to computer, taken without internet.
    phone.context.set_offline(True)
    taken = photo(2)
    save(attach(phone, "Despesa exp-paid", taken))
    until(phone, lambda: has(phone, first, second, taken), "anexa sem internet")
    phone.wait_for_timeout(2500)
    phone.context.set_offline(False)
    sync(phone)
    sync(pc)
    until(pc, lambda: has(pc, first, second, taken), "celular para PC")
    print("Comprovante sem internet chega depois.", flush=True)

    # The connection drops in the middle of a file: nothing arrives in pieces, and it finishes later.
    broken = []

    def drop(route):
        if route.request.method == "PUT" and route.request.url.endswith("/1") and not broken:
            broken.append(1)
            return route.abort()
        return route.continue_()
    pc.context.route("**/api/sync/vaults/*/files/**", drop)
    large = photo(3, 1100)
    save(attach(pc, "Despesa exp-paid", large))
    until(pc, lambda: broken, "envio interrompido")
    sync(phone)
    assert large["name"] not in names(phone)
    sync(pc)
    sync(phone)
    until(phone, lambda: has(phone, first, second, taken, large), "termina o envio")
    print("Envio interrompido continua depois.", flush=True)

    # Removing the phone changes the key: the receipts go to the new copy, and a new device receives all of them.
    go(pc, PANEL)
    pc.get_by_role("button", name="Remover").click()
    button(pc, "Remover aparelho").click()
    expect(pc.locator("[data-sync=recovery-code]")).to_be_visible(timeout=SOON)
    recovery = pc.locator("[data-sync=recovery-code]").inner_text()
    other = device(viewport={"width": 1440, "height": 900})
    go(other, PANEL)
    other.get_by_text("Perdi os outros aparelhos").click()
    other.get_by_label("Código de recuperação").fill(recovery)
    other.get_by_role("button", name="Recuperar dados").click()
    expect(other.locator("[data-sync=status]")).to_contain_text("Atualizado agora", timeout=SOON)
    assert has(other, first, second, taken, large)
    assert errors == [], errors
    browser.close()
    print("PASS: comprovantes nos dois sentidos, sem internet, envio interrompido e troca de chave; documentos sintéticos.")


def save(dialog):
    dialog.get_by_role("button", name="Salvar comprovantes", exact=True).click()


if __name__ == "__main__":
    main(scenario)
