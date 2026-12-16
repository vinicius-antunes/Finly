"""UX U6: confirmação de exclusão no visual do Finly (AlertDialog) sobre outro diálogo modal.
Foco começa em Cancelar, Esc cancela sem fechar o diálogo de baixo, confirmar exclui. Dados sintéticos."""
import io
import json
import subprocess
from datetime import datetime, timezone
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from PIL import Image
from playwright.sync_api import expect, sync_playwright
from confirm_helpers import confirm_app
from notification_test_helpers import after_notification_setup
from pages_headers import PagesHandler

ROOT = Path(__file__).resolve().parents[1]

# Nenhuma confirmação nativa do navegador sobra no código do app (U6 parte 2).
import re
native = [
    f"{f.relative_to(ROOT)}:{n}"
    for f in (ROOT / "src").rglob("*.ts*")
    for n, line in enumerate(f.read_text(encoding="utf-8").splitlines(), 1)
    if re.search(r"(?<![\w.])confirm\(", line) and "function confirm" not in line and "void confirm" not in line and not line.lstrip().startswith("//")
]
assert not native, native


def png():
    data = io.BytesIO()
    Image.new("RGB", (48, 48), (24, 150, 80)).save(data, "PNG")
    return {"name": "recibo-sintetico.png", "mimeType": "image/png", "buffer": data.getvalue()}


def main():
    fixture = subprocess.check_output(["node", "--input-type=module", "-e",
        "import {syntheticLedgerState} from './tests/fixtures/entry-ledger.mjs';console.log(JSON.stringify(syntheticLedgerState()));"],
        cwd=ROOT, text=True).strip()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=ROOT / "dist"))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as p:
            executable = Path("/usr/bin/chromium")
            browser = p.chromium.launch(executable_path=str(executable) if executable.exists() else None)
            context = browser.new_context(locale="pt-BR", timezone_id="America/Sao_Paulo", viewport={"width": 1440, "height": 1000})
            context.add_init_script(f"if(!localStorage.getItem('finly-v2')) localStorage.setItem('finly-v2',{json.dumps(fixture)});")
            page = after_notification_setup(context.new_page())
            page.clock.set_fixed_time(datetime(2026, 12, 7, 15, tzinfo=timezone.utc))
            errors, native = [], []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.on("dialog", lambda dialog: (native.append(dialog.message), dialog.dismiss()))
            state = lambda: json.loads(page.evaluate("localStorage.getItem('finly-v2')"))
            page.goto(url + "/#/lancamentos?competencia=2026-12")
            page.locator("main h1").wait_for()

            # Lançamento com um comprovante.
            page.get_by_role("button", name="Novo lançamento", exact=True).click()
            form = page.get_by_role("dialog")
            form.get_by_label("Descrição", exact=True).fill("Despesa com recibo U6")
            form.get_by_label("Valor (R$)", exact=True).fill("30,00")
            fields = form.locator(".receipt-fields").first
            if fields.get_attribute("open") is None:
                fields.locator("summary").click()
            fields.locator("input[type=file]").set_input_files(png())
            expect(fields.locator(".receipt-list li")).to_have_count(1)
            expect(fields.get_by_text("Validando arquivos…", exact=True)).to_have_count(0)
            form.get_by_role("button", name="Salvar lançamento", exact=True).click()
            check = form.get_by_label("Conferi os valores, vínculos e o impacto financeiro.")
            if check.count():
                check.check()
                form.get_by_role("button", name="Confirmar e salvar", exact=True).click()
            expect(form).to_have_count(0)
            assert len(state()["receipts"]) == 1

            # Excluir o comprovante dentro do diálogo modal de comprovantes.
            row = page.locator(".entries-desktop .entry-row").filter(has_text="Despesa com recibo U6")
            row.get_by_role("button", name="Comprovantes de Despesa com recibo U6", exact=True).click()
            manager = page.get_by_role("dialog")
            remove = manager.get_by_role("button", name="Excluir comprovante recibo-sintetico.png", exact=True)
            remove.click()
            confirm = page.get_by_role("alertdialog")
            expect(confirm).to_contain_text("Excluir o comprovante recibo-sintetico.png?")
            expect(confirm.get_by_role("button", name="Cancelar", exact=True)).to_be_focused()
            page.keyboard.press("Escape")
            expect(confirm).to_have_count(0)
            expect(manager).to_be_visible()
            assert len(state()["receipts"]) == 1

            remove.click()
            # Clique fora da confirmação não fecha nada.
            page.mouse.click(8, 8)
            page.wait_for_timeout(300)
            expect(page.get_by_role("alertdialog")).to_be_visible()
            expect(page.locator(".entry-dialog")).to_have_count(1)
            confirm_app(page, contains="O arquivo compartilhado será preservado")
            expect(manager.get_by_role("button", name="Excluir comprovante recibo-sintetico.png", exact=True)).to_have_count(0)
            assert len(state()["receipts"]) == 0
            assert not native, native
            assert not errors, errors
            browser.close()
    finally:
        server.shutdown()
    print("PASS UX U6: confirmação do Finly sobre diálogo modal, foco em Cancelar, Esc cancela, confirmar exclui, sem confirm() do navegador.")


if __name__ == "__main__":
    main()
