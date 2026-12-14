"""Diagnostics on the production build with CSP, using only synthetic data."""
from notification_test_helpers import after_notification_setup
from functools import partial
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import subprocess
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from pages_headers import PagesHandler

ROOT = Path(__file__).resolve().parents[1]
raw = subprocess.check_output(
    ["node", "--input-type=module", "-e",
     "import { syntheticReimbursementState } from './tests/fixtures/reimbursement-ledger.mjs';"
     "const s=syntheticReimbursementState(); s.transactions.push({id:'private-synthetic-id',description:'private-synthetic-text',note:'private-synthetic-note',category:'',owner:'self',status:'planned',confirmed:true,amountCents:7182579,period:'2026-11',legacyKind:'out',accountId:'legacy-cash'});"
     "s.receipts=[{id:'private-synthetic-file',target:{kind:'legacy',id:'private-synthetic-id'},name:'private-synthetic.pdf',mime:'application/pdf',size:42,sha256:'a'.repeat(64)}]; console.log(JSON.stringify(s))"],
    cwd=ROOT, text=True,
).strip()


def exported(page):
    with page.expect_download() as result:
        page.get_by_role("button", name="Exportar relatório JSON").click()
    return json.loads(Path(result.value.path()).read_text())


def run():
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=ROOT / "dist"))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}"
    chromium = Path("/usr/bin/chromium")
    try:
        with sync_playwright() as tools:
            browser = tools.chromium.launch(executable_path=str(chromium) if chromium.exists() else None)
            for theme, width in [("graphite", 1440), ("dark", 390), ("light", 390)]:
                context = browser.new_context(viewport={"width": width, "height": 880})
                context.add_init_script(f"""
                    localStorage.setItem('finly-v2', {json.dumps(raw)});
                    localStorage.setItem('finly-react-theme', '{theme}');
                    localStorage.setItem('finly-notifications-v1', JSON.stringify({{
                      started: new Date().toLocaleDateString('sv-SE'), onboarded: true,
                      preferences: {{enabled: false, disabled: [], days: {{}}, limits: [80, 90, 100], backupDays: 7}},
                      history: []
                    }}));
                    window.finlyWrites = [];
                    window.cspErrors = [];
                    const write = Storage.prototype.setItem;
                    Storage.prototype.setItem = function (key, value) {{
                      if (key !== 'finly-react-theme') finlyWrites.push(key);
                      return write.call(this, key, value);
                    }};
                    document.addEventListener('securitypolicyviolation', e => cspErrors.push(e.effectiveDirective));
                """)
                page = context.new_page()
                page.goto(url + "/#/configuracoes/sobre?competencia=2026-11")
                tab = page.get_by_role("tab", name="Sobre", exact=True)
                tab.press("ArrowLeft")
                expect(page.get_by_role("tab", name="Diagnóstico")).to_be_focused()
                expect(page.get_by_role("heading", name="Diagnóstico")).to_be_visible()
                expect(page.get_by_role("button", name="Exportar relatório JSON")).to_be_disabled()
                assert page.get_by_text("Não verificado", exact=True).count() == 6
                page.get_by_role("button", name="Executar verificações").click()
                expect(page.get_by_role("status").filter(has_text="Verificações concluídas.")).to_be_visible()
                report = exported(page)
                identity = json.loads((ROOT / "dist/build-info.json").read_text())
                assert all(report["installation"][key] == value for key, value in identity.items())
                assert report["installation"]["secureContext"] and not report["installation"]["https"]
                assert report["checks"]["localStorage"]["status"] == "Operacional"
                assert report["checks"]["financialIntegrity"]["status"] == "Operacional"
                assert report["checks"]["indexedDB"]["status"] == "Atenção"
                assert report["checks"]["offline"]["status"] in ("Operacional", "Indisponível")
                assert report["checks"]["persistence"]["status"] in ("Operacional", "Atenção", "Indisponível")
                assert report["receipts"]["missing"] == 1
                assert report["records"]["receipts"] == 1
                assert not page.evaluate("async () => (await indexedDB.databases()).some(db => db.name === 'finly-receipts')")
                assert "private-synthetic" not in json.dumps(report) and "7182579" not in json.dumps(report)
                if theme == "graphite":
                    context.grant_permissions(["clipboard-read", "clipboard-write"])
                    page.get_by_role("button", name="Copiar relatório").click()
                    expect(page.get_by_role("status").filter(has_text="Relatório copiado.")).to_be_visible()
                    assert json.loads(page.evaluate("navigator.clipboard.readText()")) == report
                    # Prepare one synthetic orphan in the real database; the report must leave it in place.
                    create_orphan = """async () => {
                        const db = await new Promise((resolve, reject) => {
                          const open = indexedDB.open('finly-receipts', 1);
                          open.onupgradeneeded = () => {
                            open.result.createObjectStore('files', {keyPath: 'hash'});
                            open.result.createObjectStore('journal', {keyPath: 'id'});
                          };
                          open.onsuccess = () => resolve(open.result);
                          open.onerror = () => reject(open.error);
                        });
                        const tx = db.transaction('files', 'readwrite');
                        tx.objectStore('files').put({hash: 'b'.repeat(64), blob: new Blob(['synthetic orphan'])});
                        await new Promise((resolve, reject) => {
                          tx.oncomplete = resolve;
                          tx.onabort = reject;
                        });
                        db.close();
                    }"""
                    page.evaluate(create_orphan)
                    page.get_by_role("button", name="Verificar novamente").click()
                    expect(page.get_by_role("button", name="Exportar relatório JSON")).to_be_enabled()
                    report = exported(page)
                    assert report["receipts"]["orphans"] == 1
                    assert report["receipts"]["missing"] == 1
                    assert "synthetic orphan" not in json.dumps(report)
                assert page.evaluate("finlyWrites") == []
                assert page.evaluate("cspErrors") == []
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                assert page.evaluate("localStorage.getItem('finly-v2')") == raw
                context.close()

            context = browser.new_context()
            context.add_init_script("""
                localStorage.setItem('finly-v2', '{private-synthetic-bad');
                indexedDB.open = () => { throw Error('private-synthetic-idb'); };
                Object.defineProperty(navigator.storage, 'estimate', {
                    value: () => Promise.reject(Error('private-synthetic-quota')),
                });
            """)
            page = after_notification_setup(context.new_page())
            page.goto(url + "/#/configuracoes/diagnostico")
            expect(page.get_by_role("heading", name="Não foi possível abrir seus dados")).to_be_visible()
            page.get_by_text("Diagnóstico técnico", exact=True).click()
            page.get_by_role("button", name="Executar verificações").click()
            expect(page.get_by_role("button", name="Exportar relatório JSON")).to_be_enabled()
            report = exported(page)
            assert report["checks"]["financialIntegrity"]["status"] == "Erro"
            assert report["checks"]["indexedDB"]["status"] == "Erro"
            assert report["checks"]["quota"]["status"] == "Indisponível"
            assert report["records"] is None and report["storage"] is None
            assert "private-synthetic" not in json.dumps(report)
            assert page.evaluate("localStorage.getItem('finly-v2')") == "{private-synthetic-bad"
            context.close()

            context = browser.new_context()
            context.add_init_script("""Object.defineProperty(window, 'localStorage', {
                get() { throw Error('private-synthetic-storage'); }
            });""")
            page = after_notification_setup(context.new_page())
            page.goto(url + "/#/configuracoes/diagnostico")
            page.get_by_text("Diagnóstico técnico", exact=True).click()
            page.locator('meta[name="finly-build"]').evaluate("node => node.remove()")
            page.get_by_role("button", name="Executar verificações").click()
            expect(page.get_by_role("button", name="Exportar relatório JSON")).to_be_enabled()
            report = exported(page)
            assert report["checks"]["localStorage"]["status"] == "Indisponível"
            assert report["checks"]["financialIntegrity"]["status"] == "Não verificado"
            assert report["installation"]["commit"] is None
            assert report["installation"]["version"] is None
            assert "private-synthetic" not in json.dumps(report)
            context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    run()
    print("PASS: metadata/CSP, themes, keyboard, absent database, invalid state, aggregate diagnostics and sanitized JSON")
