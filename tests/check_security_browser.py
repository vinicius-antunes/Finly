"""Exercise the production browser policy with synthetic data."""
from notification_test_helpers import after_notification_setup
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from pages_headers import PagesHandler


ROOT = Path(__file__).resolve().parents[1]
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
            page.evaluate("document.body.append(Object.assign(document.createElement('iframe'), {src: '/'}))")
            expect_policy_violations(page, "frame-src")
            expect(page.frame_locator("iframe").locator("#root")).to_have_count(0)

            # The old HTML app is not published: only the React app runs on this origin.
            for path in ("/legacy/", "/legacy/index.html", "/legacy/assets/theme.js"):
                assert page.request.get(url + path).status == 404, path

            # After the deliberate violations above, a fresh load of the app must not trigger any.
            page.goto(url + "/?nova-carga#/visao-geral")
            expect(page.locator("main h1")).to_have_text("Visão geral")
            assert page.evaluate("policyViolations") == [], page.evaluate("policyViolations")
            assert not errors, errors
            context.close()
            browser.close()
        print("PASS: CSP, cabeçalhos, rotas locais, cotação simulada e legado fora da publicação")
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    run()
