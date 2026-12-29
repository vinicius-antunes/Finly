"""Abrir ou recarregar a única aba traz a versão nova já baixada, sem clique e com os dados iguais.

O navegador roda sem ferramenta de depuração: com o Playwright anexado ao service worker, a troca de versão
pode ficar parada, o que não acontece no uso normal. A própria página conduz as rodadas e avisa o servidor.
"""
import json
import shutil
import subprocess
import tempfile
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from queue import Empty, Queue
from threading import Thread
from urllib.parse import unquote, urlsplit

from playwright.sync_api import sync_playwright
from pages_headers import PagesHandler

ROOT = Path(__file__).resolve().parents[1]
ROUNDS = 5
DRIVER = """
if (!localStorage.getItem('finly-v2')) localStorage.setItem('finly-v2', __STATE__);
localStorage.setItem('finly-notifications-v1', '{"onboarded":true}');
const tell = (data) => new Promise((done) => {
  const image = new Image();
  image.onload = image.onerror = done;
  image.src = '/api/test?' + encodeURIComponent(JSON.stringify(data));
});
const nap = (ms) => new Promise((done) => setTimeout(done, ms));
const until = async (check) => { while (!check()) await nap(30); };
(async () => {
  const loads = Number(sessionStorage.getItem('test-loads') || 0) + 1;
  sessionStorage.setItem('test-loads', loads);
  await until(() => navigator.serviceWorker.controller);
  const registration = await navigator.serviceWorker.getRegistration('/');
  await until(() => [...document.querySelectorAll('h1')].some((h) => h.textContent === 'Visão geral'));
  const version = await new Promise((done) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = (event) => done(event.data.version);
    navigator.serviceWorker.controller.postMessage({ type: 'finly-version' }, [channel.port2]);
  });
  await tell({ version, loads, strip: !!document.querySelector('.update-strip'), same: localStorage.getItem('finly-v2') === __STATE__ });
  await nap(400);
  await registration.update();
  await until(() => registration.waiting && document.querySelector('.update-strip'));
  sessionStorage.setItem('test-loads', 0);
  location.reload();
})();
"""


def main():
    state = subprocess.check_output(["node", "--input-type=module", "-e",
        "import {syntheticLedgerState} from './tests/fixtures/entry-ledger.mjs';console.log(JSON.stringify(syntheticLedgerState()));"],
        cwd=ROOT, text=True).strip()
    folder = Path(tempfile.mkdtemp(prefix="finly-pwa-open-"))
    site = folder / "dist"
    shutil.copytree(ROOT / "dist", site)
    (site / "driver.js").write_text(DRIVER.replace("__STATE__", json.dumps(state)))
    index = site / "index.html"
    index.write_text(index.read_text().replace("<head>", '<head><script src="/driver.js"></script>', 1))
    worker = (site / "sw.js").read_text()
    old = worker.split('const VERSION = "')[1].split('"')[0]
    reports, published = Queue(), [0]

    class Site(PagesHandler):
        def do_GET(self):
            url = urlsplit(self.path)
            if url.path == "/api/test":
                published[0] += 1
                reports.put(json.loads(unquote(url.query)))
                self.send_response(204)
                self.end_headers()
            elif url.path == "/sw.js":
                body = worker.replace(old, f"versao-{published[0]}").encode()
                self.send_response(200)
                self.send_header("Content-Type", "text/javascript")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            else:
                super().do_GET()

    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Site, directory=site))
    Thread(target=server.serve_forever, daemon=True).start()
    executable = Path("/usr/bin/chromium")
    if not executable.exists():
        with sync_playwright() as p:
            executable = Path(p.chromium.executable_path)
    # Reduced motion: without a GPU, the animated background starves the browser's background work.
    browser = subprocess.Popen([str(executable), "--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run",
        "--force-prefers-reduced-motion", f"--user-data-dir={folder / 'profile'}",
        f"http://127.0.0.1:{server.server_port}/#/visao-geral?competencia=2026-11"],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for number in range(ROUNDS + 1):
            try:
                report = reports.get(timeout=30)
            except Empty:
                raise AssertionError(f"rodada {number}: o Finly não voltou a abrir") from None
            assert report["version"] == f"versao-{number}", (number, report)
            assert report["same"], "a atualização alterou os dados"
            assert not report["strip"], "a faixa continuou depois da troca"
            # The person's reload, the change and at most one more reload when the browser holds the old version.
            assert number == 0 or report["loads"] in (2, 3), (number, report)
    finally:
        browser.terminate()
        browser.wait(timeout=10)
        server.shutdown()
        shutil.rmtree(folder, ignore_errors=True)
    print(f"PASS PWA ao abrir: {ROUNDS} versões novas entraram ao recarregar a única aba, sem clique e com os dados iguais.", flush=True)


if __name__ == "__main__":
    main()
