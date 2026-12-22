"""Production build with IndexedDB (FINLY_STABLE_INDEXEDDB) on a loopback stand-in for the new address.

Checks: empty start in IndexedDB, no laboratory keys, address lock, restore of a stable backup
(JSON as exported by the current LocalStorage production) and an importer confirmation afterwards.
Synthetic data only.
"""
import hashlib
import io
import json
import os
import zipfile
import subprocess
import tempfile
from functools import partial
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from backup_helpers import restore_backup
from check_backup_large_browser import synthetic_state
from check_importer_ui_browser import FIXED, authorize, button, fixture, prepare_lab
from check_sync_browser import listen
from pages_headers import PagesHandler

ROOT = Path(__file__).resolve().parents[1]
PORT = 4175
ORIGIN = f"http://127.0.0.1:{PORT}"


def head(page):
    result = page.evaluate("""() => new Promise((resolve, reject) => {
        const request = indexedDB.open('finly-financial-state');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
            const db = request.result;
            const read = db.transaction('authority').objectStore('authority').get('head');
            read.onerror = () => reject(read.error);
            read.onsuccess = () => { db.close(); resolve(read.result); };
        };
    })""")
    result["state"] = json.loads(result["raw"])
    return result


def build(target, **extra):
    env = {k: v for k, v in os.environ.items() if not k.startswith("FINLY_EXPERIMENT")}
    env.update(FINLY_STABLE_INDEXEDDB="1", FINLY_STABLE_AUTHORITY_ORIGIN=ORIGIN, **extra)
    subprocess.run([str(ROOT / "node_modules/.bin/vite"), "build", "--outDir", str(target)],
                   cwd=ROOT, env=env, check=True, capture_output=True)
    bundle = "".join(p.read_text(errors="ignore") for p in Path(target, "assets").glob("*.js"))
    assert "buildSeed" not in bundle and "initializeExperiment" not in bundle, "Seed no artefato estável"
    headers = Path(target, "_headers").read_text()
    opened = "FINLY_STABLE_SYNC" in extra
    assert ("/api/sync/" in bundle, "camera=(self)" in headers, "connect-src 'self' https:" in headers) == (opened,) * 3, "sincronização só com a variável"


def main():
    with tempfile.TemporaryDirectory() as temp:
        dist = Path(os.environ.get("FINLY_STABLE_DIST") or Path(temp) / "stable")
        if "FINLY_STABLE_DIST" not in os.environ:
            build(dist)
        with listen(partial(PagesHandler, directory=dist), PORT) as server:
            Thread(target=server.serve_forever, daemon=True).start()
            with sync_playwright() as automation:
                chromium = Path("/usr/bin/chromium")
                browser = automation.chromium.launch(executable_path=str(chromium) if chromium.exists() else None)
                context = browser.new_context(locale="pt-BR", timezone_id="UTC", reduced_motion="reduce",
                                              viewport={"width": 1440, "height": 900})
                context.add_init_script("localStorage.setItem('finly-notifications-v1', '{\"onboarded\":true}');")
                page = context.new_page()
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                asked = []
                page.on("dialog", lambda dialog: (asked.append(dialog.message), dialog.accept()))
                page.clock.set_fixed_time(FIXED)

                # Address lock: same bundle on another host name is refused.
                page.goto(f"http://localhost:{PORT}/")
                expect(page.get_by_role("alert")).to_contain_text("endereço aprovado")
                print("Trava de endereço: outro host recusado.", flush=True)

                page.goto(ORIGIN + "/#/lancamentos?competencia=2026-11")
                expect(page.get_by_role("heading", name="Lançamentos", exact=True)).to_be_visible(timeout=20000)
                initial = head(page)
                assert initial["state"]["transactions"] == [] and initial["sequence"] == 1
                keys = page.evaluate("Object.keys(localStorage)")
                assert "finly-v2" not in keys and not any(k.startswith("finly-lab-v1:") for k in keys), keys
                print("Início vazio no IndexedDB, sem LocalStorage financeiro nem chaves de laboratório.", flush=True)

                raw = fixture()
                assert "experimentalProfile" not in json.loads(raw)
                page.goto(ORIGIN + "/#/configuracoes/backup?competencia=2026-11")
                restore_backup(page, raw, "finly-producao.json")
                restored = head(page)
                expected = json.loads(raw)
                assert restored["sequence"] > initial["sequence"]
                assert restored["state"]["entryLedger"]["accounts"] == expected["entryLedger"]["accounts"]
                assert page.evaluate("localStorage.getItem('finly-v2')") is None
                print("Backup da produção atual restaurado no IndexedDB.", flush=True)

                page.goto(ORIGIN + "/#/lancamentos?competencia=2026-11")
                expect(page.get_by_role("heading", name="Lançamentos", exact=True)).to_be_visible(timeout=20000)
                page.evaluate("localStorage.setItem('finly-importer-skip-guide','true')")
                account = next(item["name"] for item in restored["state"]["entryLedger"]["accounts"]
                               if item["type"] != "credit_card" and not item["archived"])
                dialog = prepare_lab(page, account, "Compra sintética estável")
                authorize(dialog)
                expect(dialog.get_by_role("heading", name="Importação confirmada")).to_be_visible(timeout=20000)
                finished = head(page)
                assert finished["sequence"] == restored["sequence"] + 1
                rows = [r for r in finished["state"]["entryLedger"]["operations"] if r["description"] == "Compra sintética estável"]
                assert len(rows) == 1 and rows[0]["amountCents"] == 1234
                button(dialog, "Voltar aos Lançamentos").click()
                print("Importação confirmada depois da restauração.", flush=True)

                page.reload()
                expect(page.get_by_role("heading", name="Lançamentos", exact=True)).to_be_visible(timeout=20000)
                assert head(page)["sequence"] == finished["sequence"]

                # Largest base the LocalStorage production can hold (under 4 MiB) and one past it, via ZIP.
                for count, label in ((15000, "json"), (19000, "zip")):
                    raw = synthetic_state(count)
                    if label == "zip":  # legacy transactions stop at 20 mil; longer notes push the base past 8 MiB
                        state = json.loads(raw)
                        for row in state["transactions"]:
                            if row["id"].startswith("volume-"):
                                row["note"] = ("Observação sintética longa " + row["id"] + ". ") * 8
                        raw = json.dumps(state, ensure_ascii=False, separators=(",", ":"))
                    size = len(raw.encode())
                    if label == "json":
                        assert size < 4 * 1024 * 1024
                        content, name = raw, "finly-producao-grande.json"
                    else:
                        assert size > 8 * 1024 * 1024
                        buffer = io.BytesIO()
                        data = raw.encode()
                        manifest = {"version": 1, "exportedAt": "2026-12-10T12:00:00.000Z",
                                    "backupSha256": hashlib.sha256(data).hexdigest(), "count": 0,
                                    "totalBytes": 0, "attachments": []}
                        with zipfile.ZipFile(buffer, "w") as archive:
                            archive.writestr("backup.json", data, compress_type=zipfile.ZIP_DEFLATED)
                            archive.writestr("manifest.json", json.dumps(manifest), compress_type=zipfile.ZIP_STORED)
                        content, name = buffer.getvalue(), "finly-grande.zip"
                    page.goto(ORIGIN + "/#/configuracoes/backup?competencia=2026-11")
                    page.get_by_role("button", name="Importar backup JSON ou ZIP", exact=True).click()
                    modal = page.get_by_role("dialog")
                    modal.get_by_label("Selecionar arquivo JSON ou ZIP", exact=True).set_input_files(
                        {"name": name, "mimeType": "application/zip" if label == "zip" else "application/json",
                         "buffer": content if isinstance(content, bytes) else content.encode()})
                    expect(modal.get_by_text("Arquivo válido. Você pode continuar.", exact=True)).to_be_visible(timeout=60000)
                    modal.get_by_role("button", name="Continuar", exact=True).click()
                    modal.get_by_role("heading", name="Confira os dados do backup", exact=True).wait_for()
                    modal.get_by_role("button", name="Continuar", exact=True).click()
                    if modal.get_by_role("checkbox").count():
                        modal.get_by_role("checkbox").check()
                    # Above 768 KiB the local recovery point does not fit; the app asks for an external backup first.
                    modal.get_by_role("button", name="Restaurar dados", exact=True).click()
                    modal.wait_for(state="hidden", timeout=120000)
                    stored = head(page)
                    assert len(stored["state"]["transactions"]) == len(json.loads(raw)["transactions"])
                    print(f"Restauração {label.upper()} de {size / 1048576:.1f} MiB no IndexedDB.", flush=True)

                assert len(asked) == 1 and "backup externo" in asked[0], asked
                assert not errors, errors
                browser.close()
            server.shutdown()
    print("PASS: build estável com IndexedDB, trava de endereço, restauração e importação.")


if __name__ == "__main__":
    main()
