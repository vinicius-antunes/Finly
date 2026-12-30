"""Publicação pela metade: o app não guarda arquivos de duas versões, e uma instalação que já ficou em branco volta na abertura seguinte.

O navegador roda sem ferramenta de depuração, como em check_pwa_open_update_browser.py. A página relata cada
abertura; a cada relato o servidor passa para a etapa seguinte da publicação.
"""
import json
import re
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
DRIVER = """
localStorage.setItem('finly-notifications-v1', '{"onboarded":true}');
const errors = [];
addEventListener('error', (event) => errors.push(event.message || event.target.src), true);
addEventListener('unhandledrejection', (event) => errors.push(String(event.reason)));
const nap = (ms) => new Promise((done) => setTimeout(done, ms));
const tell = (data) => new Promise((done) => {
  const image = new Image();
  image.onload = image.onerror = done;
  image.src = '/api/test?' + encodeURIComponent(JSON.stringify(data));
});
(async () => {
  while (!navigator.serviceWorker.controller) await nap(30);
  const opened = () => [...document.querySelectorAll('h1')].some((h) => h.textContent === 'Visão geral');
  for (let i = 0; i < 80 && !opened(); i++) await nap(100);
  const version = await new Promise((done) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = (event) => done(event.data.version);
    navigator.serviceWorker.controller.postMessage({ type: 'finly-version' }, [channel.port2]);
  });
  // The browser can hold the old version while this page opens and only then change it: this page is still the old
  // one, so what counts is the next opening.
  const held = await navigator.serviceWorker.getRegistration('/');
  if (held.waiting || (version !== 'antiga') !== !!document.querySelector('script[src*="index-novo"]')) {
    await nap(500);
    location.reload();
    return;
  }
  await tell({ version, opened: opened(), text: document.body.innerText.slice(0, 200), errors });
  const registration = await navigator.serviceWorker.getRegistration('/');
  await registration.update().catch(() => undefined);
  while (registration.installing) await nap(50);
  await nap(500);
  location.reload();
})();
"""
# The worker as it was before the check, to reproduce the blank screen.
UNSAFE = """self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: "reload" })))));
});
"""


def scenario(executable, stages, expected):
    """stages: (sw.js, site) for each step of the deploy. Files missing in a site get the page, like Cloudflare Pages."""
    reports, step = Queue(), [0]

    class Site(PagesHandler):
        def do_GET(self):
            url = urlsplit(self.path)
            worker, site = stages[min(step[0], len(stages) - 1)]
            if url.path == "/api/test":
                step[0] += 1
                reports.put(json.loads(unquote(url.query)))
                self.send_response(204)
                self.end_headers()
                return
            if url.path == "/sw.js":
                body, kind = worker.encode(), "text/javascript"
            elif url.path in ("/", "/index.html") or not (site / url.path.lstrip("/")).is_file():
                body, kind = (site / "index.html").read_bytes(), "text/html; charset=utf-8"
            else:
                self.directory = str(site)
                super().do_GET()
                return
            self.send_response(200)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Site, directory=stages[0][1]))
    Thread(target=server.serve_forever, daemon=True).start()
    profile = tempfile.mkdtemp(prefix="finly-pwa-mix-")
    browser = subprocess.Popen([executable, "--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run",
        "--force-prefers-reduced-motion", f"--user-data-dir={profile}",
        f"http://127.0.0.1:{server.server_port}/#/visao-geral?competencia=2026-11"],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for number, wanted in enumerate(expected):
            try:
                report = reports.get(timeout=60)
            except Empty:
                raise AssertionError(f"abertura {number}: sem resposta") from None
            assert (report["version"], report["opened"]) == wanted, (number, report, wanted)
    finally:
        browser.terminate()
        browser.wait(timeout=10)
        server.shutdown()
        server.server_close()
        shutil.rmtree(profile, ignore_errors=True)


def main():
    folder = Path(tempfile.mkdtemp(prefix="finly-pwa-sites-"))
    try:
        old, new = folder / "old", folder / "new"
        shutil.copytree(ROOT / "dist", old)
        (old / "driver.js").write_text(DRIVER)
        page = (old / "index.html").read_text().replace("<head>", '<head><script src="/driver.js"></script>', 1)
        (old / "index.html").write_text(page)
        shutil.copytree(old, new)
        entry = re.search(r'src="/assets/(index-[^"]+\.js)"', page)[1]
        shutil.move(new / "assets" / entry, new / "assets" / "index-novo.js")
        for file in new.rglob("*"):
            if file.suffix in (".js", ".html"):
                file.write_text(file.read_text().replace(entry, "index-novo.js"))
        # The new page is already there, but its main file still gets the page as answer.
        partial_site = folder / "partial"
        shutil.copytree(new, partial_site)
        (partial_site / "assets" / "index-novo.js").unlink()
        safe = {}
        for name, site in (("antiga", old), ("nova", new)):
            text = (site / "sw.js").read_text()
            safe[name] = re.sub(r'const VERSION = "[^"]+"', f'const VERSION = "{name}"', text, count=1)
        start, end = (safe["nova"].index(mark) for mark in ('self.addEventListener("install"', 'self.addEventListener("activate"'))
        unsafe = (safe["nova"][:start] + UNSAFE + safe["nova"][end:]).replace('VERSION = "nova"', 'VERSION = "misturada"')

        executable = "/usr/bin/chromium"
        if not Path(executable).exists():
            with sync_playwright() as p:
                executable = p.chromium.executable_path
        scenario(executable, [(safe["antiga"], old), (safe["nova"], old), (safe["nova"], partial_site), (safe["nova"], new)],
                 [("antiga", True), ("antiga", True), ("antiga", True), ("nova", True)])
        print("PASS publicação pela metade: a versão em uso continua abrindo e a nova entra quando está completa.", flush=True)
        scenario(executable, [(safe["antiga"], old), (unsafe, partial_site), (safe["nova"], new)],
                 [("antiga", True), ("misturada", False), ("nova", True)])
        print("PASS instalação em branco: a versão seguinte entra sem clique e a próxima abertura funciona.", flush=True)
    finally:
        shutil.rmtree(folder, ignore_errors=True)


if __name__ == "__main__":
    main()
