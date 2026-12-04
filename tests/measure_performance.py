"""Measure a production build using isolated Chromium profiles and synthetic data."""
import argparse
from functools import partial
import gzip
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
from statistics import median
import subprocess
from threading import Thread
from time import perf_counter

from playwright.sync_api import sync_playwright
from pages_headers import PagesHandler

ROOT = Path(__file__).resolve().parents[1]
PERIOD = "2026-11"
PASSWORD = "senha-sintetica-performance"

PROBE = """() => {
    window.finlyMeasure = {commits: 0};
    window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
        supportsFiber: true, inject: () => 1,
        onCommitFiberRoot: () => window.finlyMeasure.commits++,
        onCommitFiberUnmount: () => {},
    };
    const observer = new MutationObserver(() => {
        const probe = window.finlyMeasure;
        if (!probe.shell && document.querySelector("h1")?.textContent === "Visão geral")
            probe.shell = performance.now();
        if (document.querySelector(".monthly-bars svg.recharts-surface")) {
            probe.chart = performance.now();
            observer.disconnect();
        }
    });
    observer.observe(document, {subtree: true, childList: true});
}"""


def elapsed(start):
    return (perf_counter() - start) * 1000


def viewport_ready(page):
    page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")


def measure(browser, url, fixture):
    result = {}
    context = browser.new_context(locale="pt-BR", reduced_motion="reduce", viewport={"width": 1440, "height": 900})
    context.add_init_script(f"({PROBE})()")
    page = context.new_page()
    page.goto(url + "/build-info.json")
    local = page.evaluate("""data => {
        const start = performance.now();
        localStorage.setItem('finly-v2', data);
        const written = performance.now();
        const raw = localStorage.getItem('finly-v2');
        const read = performance.now();
        return [written - start, read - written, data === raw];
    }""", fixture)
    assert local[2]
    result["localWriteRaw"], result["localReadRaw"] = local[:2]
    page.goto(url + f"/#/visao-geral?competencia={PERIOD}", wait_until="domcontentloaded")
    page.locator(".monthly-bars svg.recharts-surface").first.wait_for()
    viewport_ready(page)
    result.update(page.evaluate("""() => ({
        ...window.finlyMeasure,
        startupJS: performance.getEntriesByType('resource')
            .filter(entry => new URL(entry.name).pathname.endsWith('.js'))
            .reduce((total, entry) => total + entry.decodedBodySize, 0),
    })"""))
    cdp = context.new_cdp_session(page)
    cdp.send("Performance.enable")
    result["heapUsed"] = next(x["value"] for x in cdp.send("Performance.getMetrics")["metrics"] if x["name"] == "JSHeapUsedSize")

    link = page.get_by_role("link", name="Lançamentos", exact=True)
    link.focus()
    start = perf_counter()
    link.press("Enter")
    page.get_by_role("heading", name="Lançamentos", exact=True).wait_for()
    listing = page.locator(".entries-desktop .entry-row")
    listing.first.wait_for()
    viewport_ready(page)
    result["navigation"] = elapsed(start)
    page.get_by_role("button", name="Filtros avançados").click()
    page.get_by_label("Período da listagem").select_option("all")
    search = page.get_by_role("searchbox", name="Buscar lançamentos")
    before = page.evaluate("window.finlyMeasure.commits")
    start = perf_counter()
    search.fill("mérCado")
    listing.first.wait_for()
    viewport_ready(page)
    assert "Mercado" in listing.first.inner_text()
    result["filter"] = elapsed(start)
    result["filterCommits"] = page.evaluate("window.finlyMeasure.commits") - before
    start = perf_counter()
    page.get_by_role("button", name="Próxima página").click()
    viewport_ready(page)
    assert page.get_by_text("Mostrando 51–", exact=False).is_visible()
    result["pagination"] = elapsed(start)

    create = page.get_by_role("button", name="Novo lançamento", exact=True)
    create.focus()
    start = perf_counter()
    create.press("Enter")
    form = page.get_by_role("dialog")
    form.get_by_role("tab", name="Despesa", exact=True).wait_for()
    viewport_ready(page)
    result["entryForm"] = elapsed(start)
    form.get_by_role("button", name="Cancelar", exact=True).click()
    form.wait_for(state="hidden")

    start = perf_counter()
    page.evaluate("(period) => location.hash = '#/planejamentos?competencia=' + period", PERIOD)
    page.get_by_label("Resumo dos planejamentos").wait_for()
    viewport_ready(page)
    result["planning"] = elapsed(start)

    page.goto(url + "/#/configuracoes/backup")
    page.get_by_text("Backup criptografado por senha", exact=True).click()
    page.get_by_label("Senha para criptografar", exact=True).fill(PASSWORD)
    page.get_by_label("Confirme a senha", exact=True).fill(PASSWORD)
    start = perf_counter()
    with page.expect_download() as download:
        page.get_by_role("button", name="Exportar backup criptografado").click()
    result["encryptedExport"] = elapsed(start)
    encrypted = Path(download.value.path()).read_bytes()
    context.close()

    restored_context = browser.new_context(reduced_motion="reduce")
    target = restored_context.new_page()
    target.goto(url + "/#/configuracoes/backup")
    target.get_by_role("button", name="Importar backup JSON ou ZIP").click()
    dialog = target.get_by_role("dialog")
    dialog.get_by_label("Selecionar arquivo JSON ou ZIP").set_input_files({
        "name": "synthetic.finly", "mimeType": "application/octet-stream", "buffer": encrypted,
    })
    dialog.get_by_label("Senha do backup", exact=True).fill(PASSWORD)
    start = perf_counter()
    dialog.get_by_role("button", name="Desbloquear backup").click()
    dialog.get_by_text("Arquivo válido. Você pode continuar.").wait_for()
    result["encryptedPreview"] = elapsed(start)
    for _ in range(2):
        dialog.get_by_role("button", name="Continuar").click()
    start = perf_counter()
    dialog.get_by_role("button", name="Restaurar dados").click()
    dialog.wait_for(state="hidden")
    result["restorationCommit"] = elapsed(start)
    assert json.loads(target.evaluate("localStorage.getItem('finly-v2')")) == json.loads(fixture)
    restored_context.close()
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dist", type=Path)
    parser.add_argument("--repetitions", type=int, default=3)
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=args.dist.resolve()))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}"
    files = list(args.dist.rglob("*"))
    javascript = [f.read_bytes() for f in args.dist.glob("assets/*.js")]
    report = {
        "buildBytes": sum(f.stat().st_size for f in files if f.is_file()),
        "reactJSBytes": sum(map(len, javascript)),
        "reactJSGzipBytes": sum(len(gzip.compress(data, mtime=0)) for data in javascript),
    }
    try:
        with sync_playwright() as tool:
            chromium = Path("/usr/bin/chromium")
            browser = tool.chromium.launch(executable_path=str(chromium) if chromium.exists() else None)
            report["chromium"] = browser.version
            for count in (1000, 10000):
                fixture = subprocess.check_output(
                    ["node", "tests/measure_performance.mjs", str(count), "--fixture"], cwd=ROOT, text=True,
                )
                runs = [measure(browser, url, fixture) for _ in range(args.repetitions)]
                report[count] = {key: round(median(sample[key] for sample in runs), 2) for key in runs[0]}
                print(json.dumps(report, ensure_ascii=False), flush=True)
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
