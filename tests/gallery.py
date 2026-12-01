"""Image integrity, failure states, real local persistence and responsive gallery."""
import functools
import http.server
import json
from pathlib import Path
import threading

import re

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
IMAGES = json.loads((ROOT / "src/data/gallery-images.json").read_text())
EVIDENCE = ROOT / "docs/evidence"


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def test_gallery(url):
    with sync_playwright() as playwright:
        chromium = Path("/usr/bin/chromium")
        browser = playwright.chromium.launch(executable_path=str(chromium) if chromium.exists() else None)
        context = browser.new_context(viewport={"width": 1440, "height": 960}, reduced_motion="reduce")
        page = context.new_page()
        page.set_default_timeout(8000)
        errors = []
        external_images = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("request", lambda request: external_images.append(request.url)
                if request.resource_type == "image" and not request.url.startswith((url, "blob:")) else None)
        page.goto(url + "/#library")
        cards = page.locator(".catalog-tile")
        expect(cards).to_have_count(24)
        expect(cards.first.locator("img")).to_have_attribute("loading", "lazy")
        expect(cards.first.locator("img")).to_have_js_property("complete", True)
        assert cards.first.locator("img").evaluate("(img) => img.naturalWidth > 0")
        for card in cards.all():
            entry_id = card.get_attribute("data-catalog-id")
            expect(card.locator("img")).to_have_attribute("src", IMAGES[entry_id]["thumbnail"])
        page.screenshot(path=str(EVIDENCE / "gallery-desktop.png"))
        availability = page.get_by_role("combobox", name="Disponibilidade")
        availability.select_option("with-preview")
        expect(page.locator(".section-caption")).to_contain_text(f"{len(IMAGES)} componentes")
        availability.select_option("all")
        first_id = cards.first.get_attribute("data-catalog-id")
        page.get_by_role("button", name="Próxima").click()
        expect(cards).to_have_count(24)
        assert cards.first.get_attribute("data-catalog-id") != first_id

        search = page.get_by_role("textbox", name="Buscar componentes")
        search.fill("magic-card")
        page.get_by_role("combobox", name="Biblioteca", exact=True).select_option("magicui")
        tile = page.locator('[data-catalog-id="magicui:magic-card"]')
        tile.get_by_role("button", name="Comparar", exact=True).click()
        expect(page.locator(".comparison img")).to_have_attribute("src", IMAGES["magicui:magic-card"]["thumbnail"])
        page.locator(".comparison").get_by_role("button", name="Fechar", exact=True).click()
        tile.get_by_role("button", name="Favoritar Magic Card").click()
        opener = tile.get_by_role("button", name="Ampliar Magic Card")
        opener.focus()
        page.keyboard.press("Enter")
        dialog = page.get_by_role("dialog", name="Magic Card")
        expect(dialog).to_be_visible()
        expect(dialog.locator("img")).to_have_attribute("src", IMAGES["magicui:magic-card"]["path"])
        expect(dialog.get_by_text("Licença do componente · MIT")).to_be_visible()
        page.add_script_tag(path=str(ROOT / "node_modules/axe-core/axe.min.js"))
        violations = page.evaluate("""async () => (await axe.run('.gallery-detail', {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
        })).violations.map(entry => entry.id)""")
        assert not violations, violations
        expect(dialog.get_by_role("link", name="Demo oficial")).to_have_attribute("href", "https://magicui.design/docs/components/magic-card")
        dialog.get_by_role("button", name="Adicionar ao playground").click()
        page.keyboard.press("Escape")
        expect(opener).to_be_focused()

        photo = dialog.locator("input[type=file]")
        opener.click()
        photo.set_input_files({"name": "broken.png", "mimeType": "image/png", "buffer": b"not an image"})
        expect(dialog.get_by_role("alert")).to_have_text("Não foi possível abrir esta imagem.")
        photo.set_input_files(str(ROOT / "public" / IMAGES["shadcn:button"]["thumbnail"].lstrip("/")))
        expect(dialog.get_by_role("status")).to_have_text("Imagem salva neste navegador.")
        expect(dialog.locator("img")).to_have_attribute("src", re.compile(r"^blob:"))
        expect(dialog.locator("img")).to_have_attribute("data-origin", "personal")
        page.keyboard.press("Escape")
        expect(tile.locator("img")).to_have_attribute("data-origin", "personal")
        page.reload()
        search.fill("magic-card")
        expect(tile.locator("img")).to_have_attribute("data-origin", "personal")
        expect(page.locator('[data-catalog-id^="magicui:magic-card-demo"] img[data-origin="personal"]')).to_have_count(0)
        opener.click()
        dialog.get_by_role("button", name="Remover imagem personalizada").click()
        expect(dialog.get_by_role("status")).to_have_text("Imagem personalizada removida.")
        expect(dialog.locator("img")).to_have_attribute("src", IMAGES["magicui:magic-card"]["path"])
        page.keyboard.press("Escape")

        for width in (768, 390, 360):
            page.set_viewport_size({"width": width, "height": 844})
            opener.click()
            expect(dialog).to_be_visible()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            assert dialog.evaluate("(e) => {const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && e.scrollWidth <= e.clientWidth + 1;}")
            if width == 390:
                page.screenshot(path=str(EVIDENCE / "gallery-detail-mobile.png"))
            page.keyboard.press("Escape")

        page.route("**/gallery/*.webp", lambda route: route.abort())
        page.reload()
        search.fill("magic-card")
        expect(tile.get_by_text("Prévia indisponível")).to_be_visible()
        opener.click()
        expect(dialog.get_by_text("Prévia indisponível")).to_be_visible()
        expect(dialog.get_by_role("link", name="Demo oficial")).to_be_visible()
        page.keyboard.press("Escape")
        search.fill("lightrays")
        page.get_by_role("combobox", name="Biblioteca", exact=True).select_option("reactbits")
        expect(cards.first.get_by_text("Prévia indisponível")).to_be_visible()
        expect(cards.first.locator("img")).to_have_count(0)

        page.goto(url + "/#playground")
        assert page.locator(".play-item").count() == 5
        assert not external_images, external_images
        assert not errors, errors
        browser.close()


if __name__ == "__main__":
    server = http.server.ThreadingHTTPServer(
        ("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT / "dist"))
    )
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        test_gallery(f"http://127.0.0.1:{server.server_port}")
        print("PASS: gallery IDs, lazy loading, pagination, enlarged preview, image failures, upload/removal/reload, keyboard, playground and mobile.")
    finally:
        server.shutdown()
        server.server_close()
