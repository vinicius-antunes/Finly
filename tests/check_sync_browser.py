"""Connect a computer and a phone through the real sync server, reading the QR code with a simulated camera.

Checks: off by default, activation, unreadable copy on the server, QR and typed codes, single use, expiry,
replacement with recovery point, recovery code, offline and leaving. Synthetic data only.
"""
import json
import os
import subprocess
import tempfile
from functools import partial
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from threading import Thread
from time import sleep
from urllib.request import urlopen

from PIL import Image
from playwright.sync_api import expect, sync_playwright

from backup_helpers import restore_backup
from pages_headers import PagesHandler

ROOT = Path(__file__).resolve().parents[1]
PORT = 4174
ORIGIN = f"http://127.0.0.1:{PORT}"
PANEL = "/#/configuracoes/sincronizacao?competencia=2026-12"
SHOTS = os.environ.get("FINLY_SYNC_SHOTS")


def handler(api):
    class Site(PagesHandler):
        """Static files and /api on the same address, as in Cloudflare Pages."""
        def relay(self):
            if not self.path.startswith("/api/"):
                return super().do_GET()
            size = int(self.headers.get("Content-Length") or 0)
            link = HTTPConnection("127.0.0.1", api)
            link.request(self.command, self.path, self.rfile.read(size) if size else None,
                         {k: v for k, v in self.headers.items() if k.lower() in ("authorization", "x-finly-activation")})
            answer = link.getresponse()
            body = answer.read()
            self.send_response(answer.status)
            self.send_header("Content-Type", answer.getheader("Content-Type"))
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        do_GET = do_POST = do_PUT = do_DELETE = relay
    return Site


def base(*descriptions):
    entry = {"period": "2026-12", "legacyKind": "out", "accountId": "legacy-cash", "category": "", "owner": "self",
             "status": "planned", "confirmed": True, "note": ""}
    script = "import {empty} from './src/finance/model.ts'; console.log(JSON.stringify(empty()))"
    state = json.loads(subprocess.run(["node", "--input-type=module", "-e", script], cwd=ROOT, check=True,
                                      capture_output=True, text=True).stdout)
    state["experimentalProfile"] = "finly-lab-v1"
    state["transactions"] = [{**entry, "id": f"sintetico-{i}", "description": text, "amountCents": 1000 + i}
                             for i, text in enumerate(descriptions)]
    return json.dumps(state)


def stored(page):
    return page.evaluate("""() => new Promise((resolve, reject) => {
        const request = indexedDB.open('finly-lab-v1:finly-financial-state');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
            const read = request.result.transaction('authority').objectStore('authority').get('head');
            read.onsuccess = () => { request.result.close(); resolve(JSON.parse(read.result.raw)); };
        };
    })""")


def names(page):
    return [entry["description"] for entry in stored(page)["transactions"]]


def camera(path, code):
    """A video of a wall with the QR code on it, slightly tilted, as a phone would see."""
    scene = Image.new("L", (640, 480), 120)
    picture = Image.open(BytesIO(code)).convert("L").resize((300, 300), Image.BICUBIC)
    scene.paste(picture.rotate(7, Image.BICUBIC, expand=True, fillcolor=120), (150, 60))
    frame = b"FRAME\n" + scene.tobytes() + bytes([128]) * (320 * 240 * 2)
    Path(path).write_bytes(b"YUV4MPEG2 W640 H480 F10:1 Ip A1:1 C420jpeg\n" + frame * 3)


def listen(site):
    """The laboratory only accepts this port, so two suites at the same time take turns."""
    for _ in range(300):
        try:
            return ThreadingHTTPServer(("127.0.0.1", PORT), site)
        except OSError:
            sleep(1)
    raise RuntimeError("Porta 4174 ocupada.")


def main(scenario):
    with tempfile.TemporaryDirectory() as temp:
        dist = Path(os.environ.get("FINLY_SYNC_DIST") or Path(temp) / "lab")
        if "FINLY_SYNC_DIST" not in os.environ:
            subprocess.run([str(ROOT / "node_modules/.bin/vite"), "build", "--mode", "experimental", "--outDir", str(dist)], cwd=ROOT,
                           env={**os.environ, "FINLY_EXPERIMENT_ORIGIN": ORIGIN, "FINLY_EXPERIMENT_INDEXEDDB": "1",
                                "FINLY_EXPERIMENT_SEED": "0", "FINLY_EXPERIMENT_SYNC": "1"}, check=True, capture_output=True)
        api = subprocess.Popen(["node", str(ROOT / "tests/sync_local_server.mjs")], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
        port = int(api.stdout.readline())
        control = lambda path: urlopen(f"http://127.0.0.1:{port}{path}").read().decode()
        server = listen(partial(handler(port), directory=str(dist)))
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as automation:
                scenario(automation, control, Path(temp) / "camera.y4m")
        finally:
            server.shutdown()
            api.kill()


def scenario(automation, control, video):
    chromium = Path("/usr/bin/chromium")
    executable = str(chromium) if chromium.exists() else None
    errors = []

    def device(browser, **options):
        context = browser.new_context(locale="pt-BR", reduced_motion="reduce", **options)
        context.route("https://api.bcb.gov.br/**", lambda route: route.fulfill(json=[], headers={"Access-Control-Allow-Origin": "*"}))
        context.add_init_script("localStorage.setItem('finly-lab-v1:finly-notifications-v1', '{\"onboarded\":true}');"
                                "localStorage.setItem('finly-notifications-v1', '{\"onboarded\":true}');")
        page = context.new_page()
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("console", lambda line: errors.append(line.text) if "Content Security Policy" in line.text else None)
        return page

    def opened(page):
        page.goto(ORIGIN + PANEL)
        expect(page.get_by_role("heading", name="Sincronização entre aparelhos")).to_be_visible(timeout=20000)

    def restore(page, raw):
        page.goto(ORIGIN + "/#/configuracoes/backup?competencia=2026-12")
        restore_backup(page, raw)

    def shot(page, name):
        if SHOTS:
            page.screenshot(path=f"{SHOTS}/{name}.png", full_page=True)

    def button(page, name):
        return page.get_by_role("button", name=name, exact=True)

    def offered(page):
        """On the computer the QR code comes first and the text is one click away."""
        page.get_by_text("A câmera não funciona? Ver o código").click()
        return page.locator("[data-sync=pairing-code]").inner_text()

    def join(page, code):
        field = page.get_by_label("Código de conexão")
        if not field.is_visible():
            page.get_by_text("A câmera não funciona? Digite o código").click()
        field.fill(code)
        button(page, "Conectar").click()

    browser = automation.chromium.launch(executable_path=executable)
    phone_view = {"viewport": {"width": 390, "height": 844}, "has_touch": True, "is_mobile": True}
    pc = device(browser, viewport={"width": 1440, "height": 900})
    calls = []
    pc.on("request", lambda request: calls.append(request.url) if "/api/" in request.url else None)
    opened(pc)
    restore(pc, base("Mercado sintético", "Aluguel sintético"))
    assert names(pc) == ["Mercado sintético", "Aluguel sintético"]
    opened(pc)
    shot(pc, "pc-desligada")
    assert calls == [], "desligada, nada sai do aparelho"

    pc.get_by_label("Código de ativação").fill("errado")
    button(pc, "Ligar sincronização").click()
    expect(pc.get_by_role("alert")).to_contain_text("Código de ativação incorreto")
    pc.get_by_label("Código de ativação").fill("codigo-sintetico")
    button(pc, "Ligar sincronização").click()
    recovery = pc.locator("[data-sync=recovery-code]").inner_text()
    assert len(recovery) == 44, recovery
    shot(pc, "pc-codigo-de-recuperacao")
    button(pc, "Já guardei o código").click()
    button(pc, "Conectar outro aparelho").click()
    expect(pc.locator(".sync-qr")).to_be_visible()
    expect(pc.locator("[data-sync=pairing-code]")).to_be_hidden()
    code = offered(pc)
    shot(pc, "pc-qr")
    kept = control("/dump")
    for readable in ("sintético", "Mercado", "transactions", recovery, code, code.replace("-", "")):
        assert readable not in kept, "texto legível no servidor"
    print("PC ligado; servidor sem texto legível.", flush=True)

    camera(video, pc.locator(".sync-qr").screenshot())
    lens = automation.chromium.launch(executable_path=executable, args=[
        "--use-fake-device-for-media-stream", f"--use-file-for-fake-video-capture={video}"])
    blocked = device(lens, **phone_view)
    blocked.add_init_script("navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('x', 'NotAllowedError'))")
    opened(blocked)
    button(blocked, "Ler QR code").click()
    expect(blocked.get_by_text("A câmera está bloqueada para o Finly.")).to_be_visible()
    shot(blocked, "celular-camera-bloqueada")
    phone = device(lens, permissions=["camera"], **phone_view)
    opened(phone)
    shot(phone, "celular-desligada")
    assert phone.evaluate("document.documentElement.scrollWidth <= innerWidth"), "rolagem lateral no celular"
    button(phone, "Ler QR code").click()
    expect(phone.locator("[data-sync=status]")).to_contain_text("Ligada neste aparelho", timeout=20000)
    shot(phone, "celular-conectado")
    assert names(phone) == ["Mercado sintético", "Aluguel sintético"]
    assert phone.locator("video").count() == 0
    expect(pc.get_by_text("Código usado.")).to_be_visible(timeout=10000)
    phone.reload()
    expect(phone.locator("[data-sync=status]")).to_be_visible(timeout=20000)
    print("Celular conectado pela câmera, sem conta e sem arquivo.", flush=True)

    # The other way: the phone shows the code and the computer only types it, with no camera option.
    computer = device(browser, viewport={"width": 1440, "height": 900})
    opened(computer)
    assert button(computer, "Ler QR code").count() == 0
    shot(computer, "pc-digitar-codigo")
    button(phone, "Conectar outro aparelho").click()
    expect(phone.locator("[data-sync=pairing-code]")).to_be_visible()
    expect(phone.locator(".sync-qr")).to_be_hidden()
    shot(phone, "celular-mostra-codigo")
    join(computer, phone.locator("[data-sync=pairing-code]").inner_text())
    expect(computer.locator("[data-sync=status]")).to_contain_text("Ligada neste aparelho", timeout=20000)
    assert names(computer) == ["Mercado sintético", "Aluguel sintético"]
    print("PC conectado só com o código do celular.", flush=True)

    # Used, expired and typed codes, on a device that already has data.
    tablet = device(browser, **phone_view)
    opened(tablet)
    restore(tablet, base("Só deste aparelho"))
    opened(tablet)
    join(tablet, code)
    expect(tablet.get_by_role("alert")).to_contain_text("já usado ou vencido")
    button(pc, "Conectar outro aparelho").click()
    expired = offered(pc)
    control("/advance?ms=300000")
    join(tablet, expired)
    expect(tablet.get_by_role("alert")).to_contain_text("já usado ou vencido")
    if button(pc, "Fechar").count():
        button(pc, "Fechar").click()
    button(pc, "Conectar outro aparelho").click()
    join(tablet, offered(pc).lower())
    expect(tablet.get_by_role("heading", name="Este aparelho já tem dados")).to_be_visible(timeout=20000)
    shot(tablet, "celular-ja-tem-dados")
    assert names(tablet) == ["Só deste aparelho"], "nada muda antes da confirmação"
    with tablet.expect_download() as backup:
        button(tablet, "Baixar backup").click()
    assert backup.value.suggested_filename == "Finly-v2-backup.zip"
    button(tablet, "Substituir e conectar").click()
    expect(tablet.locator("[data-sync=status]")).to_be_visible(timeout=20000)
    assert names(tablet) == ["Mercado sintético", "Aluguel sintético"]
    tablet.goto(ORIGIN + "/#/configuracoes/backup?competencia=2026-12")
    expect(tablet.locator("[data-setting=backup-recovery]")).to_be_visible()
    print("Código usado e vencido recusados; dados antigos guardados antes da troca.", flush=True)

    # Offline: a clear message and nothing lost.
    tablet.context.set_offline(True)
    tablet.goto(ORIGIN + PANEL)
    button(tablet, "Conectar outro aparelho").click()
    expect(tablet.get_by_role("alert").first).to_contain_text("Seus dados continuam neste aparelho", timeout=40000)
    tablet.context.set_offline(False)

    # Every device lost: only the recovery code brings the copy back.
    rescue = device(browser, **phone_view)
    opened(rescue)
    rescue.get_by_text("Perdi os outros aparelhos").click()
    rescue.get_by_label("Código de recuperação").fill(recovery.lower())
    button(rescue, "Recuperar dados").click()
    expect(rescue.locator("[data-sync=status]")).to_be_visible(timeout=20000)
    assert names(rescue) == ["Mercado sintético", "Aluguel sintético"]

    button(rescue, "Desconectar este aparelho").click()
    button(rescue, "Desconectar").click()
    expect(button(rescue, "Ligar sincronização")).to_be_visible()
    assert names(rescue) == ["Mercado sintético", "Aluguel sintético"]
    if button(pc, "Fechar").count():
        button(pc, "Fechar").click()
    button(pc, "Apagar a cópia do servidor").click()
    button(pc, "Apagar cópia").click()
    expect(button(pc, "Ligar sincronização")).to_be_visible(timeout=20000)
    assert json.loads(control("/dump"))[0] == [], "cofre apagado"
    assert names(pc) == ["Mercado sintético", "Aluguel sintético"]
    assert errors == [], errors
    lens.close()
    browser.close()
    print("PASS: conexão por câmera e código, recuperação, sem internet, desconexão e apagamento; dados sintéticos.")


if __name__ == "__main__":
    main(scenario)
