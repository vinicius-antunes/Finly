"""Refresh gallery WebP files from reviewed official assets and local demos."""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import re
import socket
import subprocess
import tempfile
import time
from urllib.error import URLError
from urllib.parse import urlencode, urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener, urlopen

from PIL import Image, ImageOps
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "src/data/gallery-images.json"
IMAGE_DIR = ROOT / "public/gallery"
MAX_BYTES = 10 * 1024**2
SOURCES = dict(shadcn="shadcn/ui", magicui="Magic UI", recharts="Recharts", tweakcn="TweakCN")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def fetch_image(url):
    parsed = urlparse(url)
    if parsed.scheme != "https" or parsed.netloc != "raw.githubusercontent.com":
        raise ValueError("Use um arquivo público com revisão fixa no repositório oficial.")
    if not re.fullmatch(r"/[\w.-]+/[\w.-]+/[a-f0-9]{40}/.+", parsed.path):
        raise ValueError("O ativo oficial precisa estar fixado a um commit.")
    with build_opener(NoRedirect).open(Request(url, headers={"User-Agent": "Finly-UI-Lab-Gallery/1.0"}), timeout=20) as response:
        content = response.read(MAX_BYTES + 1)
    if len(content) > MAX_BYTES:
        raise ValueError("Imagem acima de 10 MB.")
    return content


def write_preview(entry, data, metadata):
    if entry["id"] != f'{entry["source"]}:{entry["originalId"]}' and not entry["id"].startswith("recharts:model:"):
        raise ValueError("Identificador do catálogo inconsistente.")
    with Image.open(io.BytesIO(data)) as original:
        if original.format not in {"PNG", "JPEG", "WEBP", "GIF"} or original.width * original.height > 40_000_000:
            raise ValueError("Formato ou dimensões de imagem não suportados.")
        image = ImageOps.exif_transpose(original).convert("RGBA")
    # A stable path derived from the exact ID keeps registry variants independent.
    slug = re.sub(r"[^a-z0-9]+", "-", entry["id"].lower()).strip("-")[:80]
    token = hashlib.sha256(entry["id"].encode()).hexdigest()[:12]
    paths = {}
    for key, size in [("thumbnail", 480), ("path", 960)]:
        output = image.copy()
        output.thumbnail((size, size), Image.Resampling.LANCZOS)
        filename = f"{slug}-{token}-{size}.webp"
        temporary = IMAGE_DIR / (filename + ".tmp")
        output.save(temporary, format="WEBP", quality=84 if size == 480 else 89, method=6)
        temporary.replace(IMAGE_DIR / filename)
        paths[key] = f"/gallery/{filename}"
        if key == "path":
            paths.update(width=output.width, height=output.height)
    return {"originalId": entry["originalId"], "source": entry["source"], **metadata, **paths}


def capture_local(entries):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    base = f"http://127.0.0.1:{port}"
    with tempfile.TemporaryFile() as log:
        server = subprocess.Popen(
            [str(ROOT / "node_modules/.bin/vite"), "--host", "127.0.0.1", "--port", str(port), "--strictPort"],
            cwd=ROOT, stdout=log, stderr=log,
        )
        try:
            for _ in range(80):
                if server.poll() is not None:
                    log.seek(0)
                    raise RuntimeError(log.read().decode())
                try:
                    with urlopen(base + "/scripts/gallery-capture.html", timeout=1):
                        break
                except URLError:
                    time.sleep(.25)
            else:
                raise RuntimeError("Servidor de captura não iniciou.")
            with sync_playwright() as playwright:
                chromium = Path("/usr/bin/chromium")
                browser = playwright.chromium.launch(executable_path=str(chromium) if chromium.exists() else None)
                page = browser.new_page(viewport={"width": 1000, "height": 700}, reduced_motion="no-preference")
                page.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base + "/") else route.abort())
                for entry in entries:
                    try:
                        page.goto(f"{base}/scripts/gallery-capture.html?{urlencode({'id': entry['id']})}")
                        capture = page.locator("[data-capture-id]")
                        capture.wait_for(timeout=5000)
                        if capture.get_attribute("data-capture-id") != entry["id"]:
                            raise ValueError("A demonstração carregada tem outro identificador.")
                        page.evaluate("document.fonts.ready")
                        if entry["component"] and entry["component"].startswith("chart-"):
                            capture.locator(".recharts-surface").first.wait_for(timeout=5000)
                            page.wait_for_timeout(1500)
                        elif entry["component"] == "magic-card":
                            capture.locator(".magic-demo").hover(position={"x": 42, "y": 48})
                            page.wait_for_timeout(450)
                        if capture.get_by_role("alert").count():
                            raise ValueError("A demonstração exibiu um erro.")
                        yield entry, capture.screenshot(animations="disabled", timeout=8000), None
                    except Exception as error:
                        yield entry, None, error
                browser.close()
        finally:
            server.terminate()
            try:
                server.wait(timeout=5)
            except subprocess.TimeoutExpired:
                server.kill()
                server.wait()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    only = parser.add_mutually_exclusive_group()
    only.add_argument("--official-only", action="store_true")
    only.add_argument("--local-only", action="store_true")
    parser.add_argument("--id", action="append", help="Atualize somente este ID. Pode ser repetido.")
    args = parser.parse_args()
    catalog = json.loads((ROOT / "src/data/catalog.json").read_text())
    entries = {entry["id"]: entry for entry in catalog}
    if args.id:
        unknown = set(args.id) - entries.keys()
        if unknown:
            parser.error("IDs ausentes no catálogo: " + ", ".join(sorted(unknown)))

    manifest = json.loads(MANIFEST.read_text())
    IMAGE_DIR.mkdir(parents=True, exist_ok=True)
    updated = 0
    failures = []

    def save(entry, data, metadata):
        nonlocal updated
        manifest[entry["id"]] = write_preview(entry, data, metadata)
        updated += 1

    if not args.local_only:
        official = json.loads((ROOT / "scripts/gallery-official.json").read_text())
        for entry_id, asset in official.items():
            if entry_id not in entries or (args.id and entry_id not in args.id):
                continue
            try:
                save(entries[entry_id], fetch_image(asset["url"]), {
                    "status": "official", "origin": asset["url"], "attribution": asset["attribution"],
                    "license": asset["license"], "licenseUrl": asset["licenseUrl"], "context": asset["context"],
                })
            except Exception as error:
                failures.append(f"{entry_id}: {error}")
    if not args.official_only:
        local = [entry for entry in catalog
                 if (entry["component"] or entry["source"] == "tweakcn")
                 and (not args.id or entry["id"] in args.id)]
        try:
            for entry, data, error in capture_local(local):
                try:
                    if error:
                        raise error
                    save(entry, data, {
                        "status": "demo-capture" if entry["component"] else "theme-capture",
                        "origin": entry["demo"], "attribution": f'{SOURCES[entry["source"]]} · amostra do Finly UI Lab',
                        "license": entry["license"],
                    })
                except Exception as failure:
                    failures.append(f'{entry["id"]}: {failure}')
        except Exception as failure:
            failures.append(f"Capturas locais: {failure}")
    temporary = MANIFEST.with_suffix(".tmp")
    temporary.write_text(json.dumps(manifest, ensure_ascii=False, indent=2, sort_keys=True) + "\n")
    os.replace(temporary, MANIFEST)
    subprocess.run(["node", "scripts/sync-catalog.mjs", "--gallery-report"], cwd=ROOT, check=True)
    print(f"{updated} prévias atualizadas. {len(failures)} falhas. Capturas anteriores preservadas.")
    for failure in failures:
        print(failure)
    return int(bool(failures))


if __name__ == "__main__":
    raise SystemExit(main())
