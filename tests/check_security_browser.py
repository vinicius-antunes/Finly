"""Exercise legacy recovery and production browser policy with synthetic data."""
from notification_test_helpers import after_notification_setup
import csv
from functools import partial
from http.server import ThreadingHTTPServer
from io import StringIO
import json
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from pages_headers import PagesHandler


ROOT = Path(__file__).resolve().parents[1]
MARKUP = "<b data-synthetic-marker>Texto sintético</b>"


def legacy_fixture():
    return {
        "version": 1,
        "settings": {},
        "entries": [{
            "id": "synthetic-entry",
            "month": "2026-11",
            "kind": "reimbursement",
            "amount": 12,
            "description": "  =1+1",
            "part": MARKUP,
            "parts": 2,
        }],
        "pending": [{"id": "synthetic-pending", "amount": 10, "chargedAt": {"invalid": True}}],
        "invoiceStatuses": {},
    }


def download(page, selector):
    with page.expect_download() as result:
        page.locator(selector).click()
    return Path(result.value.path()).read_bytes()


def expect_policy_violations(page, *directives):
    # Run via DevTools evaluation. Playwright's wait_for_function may itself
    # require unsafe-eval in Chromium, which is prohibited by the tested CSP.
    observed = page.evaluate("""async (expected) => {
        const deadline = performance.now() + 5000;
        while (performance.now() < deadline &&
               !expected.every(directive => policyViolations.includes(directive))) {
            await new Promise(resolve => setTimeout(resolve, 20));
        }
        return policyViolations;
    }""", list(directives))
    assert set(directives) <= set(observed), observed


def run():
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=str(ROOT / "dist")))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as pw:
            chromium = Path("/usr/bin/chromium")
            browser = pw.chromium.launch(executable_path=str(chromium) if chromium.exists() else None)
            context = browser.new_context()
            # The app asks the Banco Central for quotes as soon as it opens. Answer every SGS request
            # before the first navigation, so neither the app nor this test ever reaches the real service.
            context.route("https://api.bcb.gov.br/**", lambda route: route.fulfill(
                json=[{"data": "04/12/2026", "valor": "0.04"}],
                headers={"Access-Control-Allow-Origin": url},
            ))
            context.add_init_script("""
                window.policyViolations = [];
                window.addEventListener('securitypolicyviolation', e => policyViolations.push(e.effectiveDirective));
            """)
            page = after_notification_setup(context.new_page())
            errors = []
            page.on("pageerror", lambda err: errors.append(str(err)))

            # Malformed/deceptive fragments stay local and never prevent startup.
            response = page.goto(url + "/#//[")
            expect(page.locator("main h1")).to_have_text("Visão geral")
            assert response.headers["x-content-type-options"] == "nosniff"
            assert response.headers["referrer-policy"] == "no-referrer"
            assert response.headers["x-frame-options"] == "DENY"
            assert "camera=()" in response.headers["permissions-policy"]
            assert page.evaluate("policyViolations") == []
            page.evaluate("location.hash = '#/\\t//['")
            expect(page.locator("main h1")).to_have_text("Visão geral")
            page.goto(url + "/#/lancamentos?competencia=invalid")
            expect(page.locator("main h1")).to_have_text("Lançamentos")

            # Public SGS requests are allowed with CORS. The same-origin request
            # below must still be blocked by the deployed policy.
            for code in (12, 4389):
                endpoint = f"https://api.bcb.gov.br/dados/serie/bcdata.sgs.{code}/dados/ultimos/1?formato=json"
                quote = page.evaluate("""async endpoint => {
                    const res = await fetch(endpoint, {
                        credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store',
                    });
                    return res.json();
                }""", endpoint)
                assert quote == [{"data": "04/12/2026", "valor": "0.04"}], quote
            assert page.evaluate("policyViolations") == []

            # An inline test script, a network request, and framing are blocked.
            page.evaluate("""() => {
                const script = document.createElement('script');
                script.textContent = 'window.inlineScriptRan = true';
                document.body.append(script);
                window.testRequest = fetch('/build-info.json').then(() => false, () => true);
            }""")
            assert page.evaluate("testRequest")
            expect_policy_violations(page, "script-src-elem", "connect-src")
            assert page.evaluate("window.inlineScriptRan !== true")
            page.evaluate("document.body.append(Object.assign(document.createElement('iframe'), {src: '/legacy/'}))")
            expect_policy_violations(page, "frame-src")
            expect(page.frame_locator("iframe").locator("#view-root")).to_have_count(0)

            # Recovery keeps the original corrupt bytes and exports them verbatim.
            invalid = "{backup-corrompido"
            page.evaluate("(raw) => localStorage.setItem('saldoclaro-v1', raw)", invalid)
            page.goto(url + "/legacy/")
            expect(page.locator("#toast")).to_contain_text("Dados legados indisponíveis")
            assert page.evaluate("localStorage.getItem('saldoclaro-v1')") == invalid
            page.locator('[data-view="settings"]').first.click()
            assert download(page, '[data-action="export-json"]').decode() == invalid
            page.locator("#s-salary").fill("500")
            page.locator("#settings-form button[type=submit]").click()
            expect(page.locator("#toast")).to_contain_text("Exporte os dados legados brutos")
            assert page.evaluate("localStorage.getItem('saldoclaro-v1')") == invalid

            page.on("dialog", lambda dialog: dialog.accept())
            def import_legacy(data, name="sintetico.json"):
                page.locator("#import-file").set_input_files({
                    "name": name, "mimeType": "application/json",
                    "buffer": json.dumps(data).encode(),
                })

            backup = legacy_fixture()
            import_legacy(backup, "sintetico.txt")
            expect(page.locator("#toast")).to_contain_text("Selecione um arquivo JSON")
            assert page.evaluate("localStorage.getItem('saldoclaro-v1')") == invalid
            import_legacy(backup)
            expect(page.locator("#toast")).to_contain_text("Backup importado com sucesso")
            saved = page.evaluate("localStorage.getItem('saldoclaro-v1')")
            assert json.loads(saved) == backup

            # The exact same value is rendered as text in both legacy views.
            page.locator('[data-view="entries"]').first.click()
            page.locator("#filter-period").select_option("all")
            expect(page.locator("#view-root")).to_contain_text(MARKUP)
            expect(page.locator("[data-synthetic-marker]")).to_have_count(0)
            exported = download(page, '[data-action="export-csv"]').decode("utf-8-sig")
            row, = list(csv.DictReader(StringIO(exported), delimiter=";"))
            assert row["Descricao"] == "'  =1+1" and row["Valor"] == "12,00"
            page.locator('[data-view="installments"]').first.click()
            expect(page.locator("#view-root")).to_contain_text(MARKUP)
            expect(page.locator("[data-synthetic-marker]")).to_have_count(0)

            # Simulate the storage changing before the browser delivers a cross-tab event.
            newer_raw = json.dumps({**backup, "noticeDismissed": True}, indent=2)
            page.evaluate("(raw) => localStorage.setItem('saldoclaro-v1', raw)", newer_raw)
            page.locator('[data-view="settings"]').first.click()
            import_legacy({**backup, "entries": []})
            expect(page.locator("#toast")).to_contain_text("mudou")
            assert page.evaluate("localStorage.getItem('saldoclaro-v1')") == newer_raw
            page.reload()
            expect(page.locator("#view-root")).to_contain_text("Mais clareza hoje.")
            assert page.evaluate("localStorage.getItem('saldoclaro-v1')") == newer_raw

            # A failed write rolls back the in-memory state and never reports success.
            page.evaluate("""() => {
                const write = Storage.prototype.setItem;
                Storage.prototype.setItem = function(key, value) {
                    if (key === 'saldoclaro-v1') throw new DOMException('quota', 'QuotaExceededError');
                    return write.call(this, key, value);
                };
            }""")
            page.locator('[data-view="settings"]').first.click()
            import_legacy({**backup, "entries": []})
            expect(page.locator("#toast")).to_contain_text("Não foi possível salvar")
            assert page.evaluate("localStorage.getItem('saldoclaro-v1')") == newer_raw
            raw_export = json.loads(download(page, '[data-action="export-json"]'))
            assert raw_export["entries"] == backup["entries"]
            assert page.evaluate("policyViolations") == []
            assert not errors, errors
            context.close()
            browser.close()
        print("PASS: CSP, rotas locais, recuperação legada bruta, HTML inerte, CSV, conflito de gravação e falha de quota")
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    run()
