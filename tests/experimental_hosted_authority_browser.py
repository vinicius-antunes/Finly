"""Verify a dedicated Pages deployment using disposable profiles and synthetic data."""
import argparse
import json
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from backup_helpers import restore_backup
from check_financial_authority_browser import (
    KEY, ORIGIN, head, route, test_empty_without_seed, test_unavailable_authority,
)
from check_importer_ui_browser import fixture, test_reversal

HOST = "finly-lab-indexeddb.pages.dev"
HTTPS = f"https://{HOST}"
BRANCH = "codex/finly-evolution"


def verify_deployment(automation, origin, commit):
    request = automation.request.new_context()
    try:
        metadata = request.get(origin + "/build-info.json", max_redirects=0)
        assert metadata.ok, f"Metadados indisponíveis: HTTP {metadata.status}"
        build = metadata.json()
        assert build["commit"] == commit and build["branch"] == BRANCH, "Deploy diferente do esperado."
        assert build["environment"] == "experimental"
        html = request.get(origin + "/", max_redirects=0)
        assert html.ok and "content-security-policy" in html.headers
        for path in ("/legacy/index.html", "/theme-init.js"):
            asset = request.get(origin + path, max_redirects=0)
            assert asset.status == 404 or (asset.ok and asset.body() == html.body()), path
    finally:
        request.dispose()


def restore_synthetic_backup(page, origin):
    state = json.loads(fixture())
    state["experimentalProfile"] = "finly-lab-v1"
    initialized = head(page)
    route(page, "configuracoes/backup", origin)
    restore_backup(page, json.dumps(state))
    restored = head(page)
    assert restored["sequence"] == initialized["sequence"] + 1
    assert restored["state"]["entryLedger"] == state["entryLedger"]
    with page.expect_download() as download:
        page.get_by_role("button", name="Exportar backup JSON", exact=True).click()
    exported = json.loads(download.value.path().read_bytes())
    assert exported == restored["state"]
    route(page, origin=origin)
    expect(page.get_by_role("heading", name="Lançamentos", exact=True)).to_be_visible()
    assert head(page) == restored
    assert page.evaluate("key => localStorage.getItem(key)", KEY) is None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--origin", choices=(HTTPS, ORIGIN), default=HTTPS)
    parser.add_argument("--commit", required=True, help="Full SHA of the expected deployment")
    parser.add_argument("--alias", help="Pages deployment alias serving the same deployment")
    args = parser.parse_args()
    if not re.fullmatch(r"[0-9a-f]{40}", args.commit):
        parser.error("--commit deve ser um SHA completo.")
    if args.origin == HTTPS:
        if not args.alias or not re.fullmatch(r"https://[a-z0-9-]+\." + re.escape(HOST), args.alias):
            parser.error("Informe --alias com a URL de deploy do mesmo projeto Pages.")
    elif args.alias and args.alias != "http://localhost:4174":
        parser.error("O ensaio local aceita somente http://localhost:4174 como alias.")

    with sync_playwright() as automation:
        verify_deployment(automation, args.origin, args.commit)
        if args.alias:
            verify_deployment(automation, args.alias, args.commit)
        chromium = Path("/usr/bin/chromium")
        with automation.chromium.launch(executable_path=str(chromium) if chromium.exists() else None) as browser:
            test_empty_without_seed(browser, args.origin, args.alias)
            test_unavailable_authority(browser, args.origin)
            test_reversal(browser, args.origin, lambda page: restore_synthetic_backup(page, args.origin))
    print(f"Homologação automatizada em {args.origin}: inicialização, isolamento, backup e Importador OK.")


if __name__ == "__main__":
    main()
