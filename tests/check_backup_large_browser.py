"""4.1G.4B: a JSON export above 4 MiB switches to a compressed ZIP with the same synthetic state."""
import functools
import http.server
import io
import json
import subprocess
import threading
import zipfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from notification_test_helpers import after_notification_setup

ROOT = Path(__file__).resolve().parents[1]
LIMIT = 4 * 1024 * 1024


def synthetic_state(count):
    script = (
        "import {syntheticCreditState} from './tests/fixtures/credit-ledger.mjs';"
        "const s = syntheticCreditState();"
        "for (let i = 0; i < Number(process.argv[1]); i += 1) s.transactions.push({id: 'volume-' + i,"
        " description: 'Despesa sintética de volume ' + i, amountCents: 1234, period: '2025-01', legacyKind: 'out',"
        " accountId: 'cash-a', category: '', owner: '', status: 'planned', confirmed: false, note: ''});"
        "console.log(JSON.stringify(s));"
    )
    return subprocess.check_output(["node", "--input-type=module", "-e", script, str(count)], cwd=ROOT, text=True).strip()


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def export(page):
    page.get_by_role("heading", name="Salvar meus dados").wait_for()
    with page.expect_download() as download:
        page.get_by_role("button", name="Exportar backup JSON", exact=True).click()
    return download.value


def main():
    small, large = synthetic_state(10), synthetic_state(15_000)
    assert len(large.encode()) < LIMIT < len(json.dumps(json.loads(large), indent=2).encode())
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT / "dist")))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as automation:
            chromium = Path("/usr/bin/chromium")
            browser = automation.chromium.launch(executable_path=str(chromium) if chromium.exists() else None)
            for raw, expected in ((small, ".json"), (large, ".zip")):
                context = browser.new_context(locale="pt-BR", timezone_id="UTC", accept_downloads=True)
                context.add_init_script(f"if (!localStorage.getItem('finly-v2')) localStorage.setItem('finly-v2', {json.dumps(raw)});")
                page = after_notification_setup(context.new_page())
                page.goto(f"http://127.0.0.1:{server.server_port}/#/configuracoes/backup?competencia=2026-11")
                file = export(page)
                stored = page.evaluate("localStorage.getItem('finly-v2')")
                assert file.suggested_filename.endswith(expected), file.suggested_filename
                content = Path(file.path()).read_bytes()
                if expected == ".json":
                    assert json.loads(content) == json.loads(stored)
                    expect(page.get_by_text("O backup foi gerado em ZIP comprimido", exact=False)).to_have_count(0)
                else:
                    archive = zipfile.ZipFile(io.BytesIO(content))
                    entry = archive.getinfo("backup.json")
                    assert entry.compress_type == zipfile.ZIP_DEFLATED
                    assert json.loads(archive.read("backup.json")) == json.loads(stored)
                    assert len(content) < entry.file_size / 5
                    expect(page.get_by_text("A base passou de 4 MiB. O backup foi gerado em ZIP comprimido.", exact=True)).to_be_visible()
                    # The exported ZIP must pass the existing restore validation, including the compression ratio guard.
                    page.get_by_role("button", name="Importar backup JSON ou ZIP", exact=True).click()
                    dialog = page.get_by_role("dialog")
                    dialog.get_by_label("Selecionar arquivo JSON ou ZIP", exact=True).set_input_files(
                        {"name": "Finly-v2-backup.zip", "mimeType": "application/zip", "buffer": content})
                    dialog.get_by_text("Arquivo válido. Você pode continuar.", exact=True).wait_for(timeout=30000)
                    dialog.get_by_role("button", name="Cancelar", exact=True).click()
                    print(f"ZIP automático: estado de {entry.file_size} bytes exportado em {len(content)} bytes.", flush=True)
                assert json.loads(stored)["transactions"] == json.loads(raw)["transactions"]
                context.close()
            browser.close()
    finally:
        server.shutdown()
    print("PASS backup JSON até 4 MiB e ZIP comprimido automático acima do limite, sem alterar a base.")


if __name__ == "__main__":
    main()
