"""Dados fictícios só por escolha no site de testes, e nenhum sinal deles no build oficial."""
import os
import re
import subprocess
import tempfile
from datetime import datetime, timezone
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from check_financial_authority_browser import head
from pages_headers import PagesHandler

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = "http://127.0.0.1:4174"
SHOTS = os.environ.get("FINLY_DEMO_SHOTS")
LAB = {"FINLY_EXPERIMENT_ORIGIN": ORIGIN, "FINLY_EXPERIMENT_INDEXEDDB": "1", "FINLY_EXPERIMENT_SEED": "0"}
STABLE = {"FINLY_STABLE_INDEXEDDB": "1", "FINLY_STABLE_AUTHORITY_ORIGIN": "https://finly-app.pages.dev"}
LOAD = "Carregar dados fictícios"
DATES = """
import { buildDemo } from './src/experimental/demo.ts';
for (const day of ['2026-12-30', '2026-12-31', '2027-01-01', '2027-02-28', '2028-02-29', '2027-05-15']) {
  const s = buildDemo(day);
  if (s.investments.items.length !== 3) throw Error(day);
}
"""


def build(folder, mode, extra):
    clean = {k: v for k, v in os.environ.items() if not k.startswith(("FINLY_EXPERIMENT", "FINLY_STABLE", "CF_PAGES"))}
    subprocess.run([str(ROOT / "node_modules/.bin/vite"), "build", "--mode", mode, "--outDir", str(folder), "--emptyOutDir"],
                   cwd=ROOT, check=True, env={**clean, **extra}, stdout=subprocess.DEVNULL)
    return "\n".join(p.read_text() for p in folder.rglob("*.js"))


def device(browser, errors, clock, **options):
    context = browser.new_context(locale="pt-BR", timezone_id="America/Cuiaba", reduced_motion="reduce", **options)
    context.route("https://api.bcb.gov.br/**", lambda route: route.fulfill(json=[], headers={"Access-Control-Allow-Origin": "*"}))
    context.add_init_script("localStorage.setItem('finly-lab-v1:finly-notifications-v1', '{\"onboarded\":true}');")
    page = context.new_page()
    page.clock.set_fixed_time(clock)
    page.on("pageerror", lambda error: errors.append(str(error)))
    return page


def go(page, path):
    page.goto(f"{ORIGIN}/#/{path}?competencia=2026-12")
    expect(page.locator("main h1")).to_be_visible(timeout=20000)


def opening(page):
    """Com a máquina cheia, a tela aparece antes da primeira gravação da base nova."""
    for _ in range(50):
        try:
            return head(page)
        except TypeError:
            page.wait_for_timeout(100)
    raise AssertionError("A base nova não foi gravada.")


def main():
    subprocess.run(["node", "--input-type=module", "-e", DATES], cwd=ROOT, check=True, stderr=subprocess.DEVNULL)
    with tempfile.TemporaryDirectory(prefix="finly-demo-") as output:
        lab = Path(output) / "lab"
        assert LOAD in build(lab, "experimental", LAB)
        for name, extra in (("comum", {}), ("oficial", STABLE)):
            code = build(Path(output) / name, "production", extra)
            assert LOAD not in code and "seed-bank" not in code and "Trocar pelos fictícios" not in code, name
        server = ThreadingHTTPServer(("127.0.0.1", 4174), partial(PagesHandler, directory=lab))
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as p:
                executable = Path("/usr/bin/chromium")
                browser = p.chromium.launch(executable_path=str(executable) if executable.exists() else None)
                errors, clock = [], datetime(2026, 12, 30, 15, tzinfo=timezone.utc)
                phone = {key: value for key, value in p.devices["iPhone 13"].items() if key != "default_browser_type"}
                for name, options in (("pc", {"viewport": {"width": 1440, "height": 900}}), ("celular", phone)):
                    page = device(browser, errors, clock, **options)
                    go(page, "visao-geral")
                    opening(page)
                    assert not (head(page)["state"].get("entryLedger") or {}).get("operations"), "O site de testes deve abrir vazio."
                    page.get_by_role("button", name=LOAD, exact=True).click()
                    expect(page.get_by_text("Primeiros passos")).to_have_count(0)
                    expect(page.get_by_role("alertdialog")).to_have_count(0)
                    expect(page.locator(".home-attention")).to_contain_text(re.compile("Vence|Venceu"))
                    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), name
                    if SHOTS:
                        page.wait_for_timeout(5000)
                        page.screenshot(path=f"{SHOTS}/{name}.png", full_page=True)
                    loaded = head(page)["state"]
                    assert loaded["experimentalProfile"] == "finly-lab-v1"
                    for path in ("lancamentos", "parcelas", "recorrencias", "reembolsos", "fatura", "planejamentos", "investimentos", "porquinho", "calendario"):
                        go(page, path)
                        if SHOTS:
                            page.wait_for_timeout(500)
                            page.screenshot(path=f"{SHOTS}/{name}-{path}.png")
                    page.reload()
                    expect(page.locator("main h1")).to_be_visible(timeout=20000)
                    assert head(page)["state"] == loaded

                    # Com dados na base: cancelar não troca nada; confirmar guarda a cópia anterior.
                    go(page, "configuracoes/backup")
                    page.get_by_role("button", name=LOAD, exact=True).click()
                    page.get_by_role("alertdialog").get_by_role("button", name="Cancelar").click()
                    assert head(page)["state"] == loaded
                    before = head(page)["sequence"]
                    page.get_by_role("button", name=LOAD, exact=True).click()
                    page.get_by_role("alertdialog").get_by_role("button", name="Trocar pelos fictícios").click()
                    expect(page.get_by_text("Dados fictícios carregados.").first).to_be_visible()
                    assert head(page)["sequence"] == before + 1
                    page.context.close()
                assert not errors, errors
                browser.close()
        finally:
            server.shutdown()
            server.server_close()
    print("Dados fictícios: carga no PC e no celular, confirmação, reabertura e ausência no build oficial verificadas.")


if __name__ == "__main__":
    main()
