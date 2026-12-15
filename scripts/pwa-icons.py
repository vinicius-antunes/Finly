"""Gera os ícones PNG da PWA a partir do favicon.svg (mesma marca). Uso: python3 scripts/pwa-icons.py"""
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BRAND = ROOT / "public" / "brand"
svg = (BRAND / "favicon.svg").read_text()
logo = svg.split('<g transform="translate(0 0) scale(1)">')[1].split("</g>")[0]
# Maskable: Android may crop to a circle, so the mark stays inside the central 80%.
maskable = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><rect width="256" height="256" fill="#1A1B1E"/>'
            f'<g transform="translate(38.4 38.4) scale(0.7)">{logo}</g></svg>')
(BRAND / "icon-maskable.svg").write_text(maskable + "\n")
icons = [("icon-192.png", svg, 192), ("icon-512.png", svg, 512), ("icon-maskable-512.png", maskable, 512),
         ("apple-touch-icon.png", svg, 180)]

executable = Path("/usr/bin/chromium")
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=str(executable) if executable.exists() else None)
    for name, source, size in icons:
        page = browser.new_page(viewport={"width": size, "height": size}, device_scale_factor=1)
        page.set_content(f'<style>html,body{{margin:0}}svg{{display:block;width:{size}px;height:{size}px}}</style>{source}')
        page.screenshot(path=str(BRAND / name), omit_background=False)
        page.close()
    browser.close()
print("ícones gerados:", ", ".join(name for name, _, _ in icons))
