"""Novo lançamento no celular: tipos em linha que desliza, sem abreviar, com esmaecido só na ponta com opção escondida.
No PC as cinco opções dividem a barra, sem rolagem."""
import os
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from notification_test_helpers import after_notification_setup
from pages_headers import PagesHandler

ROOT = Path(__file__).resolve().parents[1]
SHOTS = os.environ.get("FINLY_TABS_SHOTS")  # pasta opcional para os prints
NAMES = ["Despesa", "Receita", "Cartão", "Reembolso", "Transferência"]
MEASURE = """e => ({
  scroll: e.scrollLeft, end: e.scrollWidth - e.clientWidth,
  start: parseFloat(e.style.getPropertyValue('--fade-start')), stop: parseFloat(e.style.getPropertyValue('--fade-end')),
  gaps: [...e.children].slice(1).map((b, i) => b.getBoundingClientRect().left - e.children[i].getBoundingClientRect().right),
  tops: new Set([...e.children].map(b => b.offsetTop)).size,
  // Uma palavra atravessa a ponta direita, sinal de que há mais opções.
  hint: [...e.children].some(b => {
    const r = document.createRange(); r.selectNodeContents(b);
    const t = r.getBoundingClientRect(), edge = e.getBoundingClientRect().right;
    return t.left < edge - 10 && t.right > edge + 2;
  }),
  clipped: [...e.children].some(b => b.scrollWidth > b.clientWidth),
})"""


def main():
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=ROOT / "dist"))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as p:
            executable = Path("/usr/bin/chromium")
            browser = p.chromium.launch(executable_path=str(executable) if executable.exists() else None)
            for width, height, route in ((393, 852, ""), (320, 640, ""), (360, 740, ""), (375, 667, ""), (402, 874, ""), (412, 915, ""), (430, 932, ""), (440, 956, ""), (393, 852, "#/lancamentos"), (1440, 900, "")):
                phone = width < 600
                context = browser.new_context(locale="pt-BR", viewport={"width": width, "height": height},
                                              has_touch=phone, is_mobile=phone, device_scale_factor=2, reduced_motion="reduce")
                page = after_notification_setup(context.new_page())
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.goto(f"{url}/{route}")
                if phone:
                    page.locator(".mobile-tabbar-add").click()
                else:
                    page.get_by_role("button", name="Criar primeiro lançamento", exact=True).click()
                dialog = page.get_by_role("dialog")
                strip = dialog.get_by_role("tablist", name="Tipo de lançamento")
                expect(strip.get_by_role("tab")).to_have_text(NAMES)
                page.evaluate("document.fonts.ready")
                where = (width, route)
                m = strip.evaluate(MEASURE)
                assert m["tops"] == 1 and not m["clipped"] and min(m["gaps"]) >= 3.5, (where, m)
                if not phone:
                    assert m["end"] <= 0, (where, m)
                else:
                    assert m["scroll"] == 0 and m["end"] > 28 and m["start"] == 0 and m["stop"] == 28 and m["hint"], (where, m)
                    for name in NAMES:
                        tab = strip.get_by_role("tab", name=name, exact=True)
                        tab.click()
                        expect(tab).to_have_attribute("aria-selected", "true")
                        page.wait_for_function("""() => {
                          const e = document.querySelector('.entry-tabs-strip'), t = e.querySelector('[aria-selected=true]');
                          const a = e.getBoundingClientRect(), b = t.getBoundingClientRect();
                          const f = n => parseFloat(e.style.getPropertyValue(n));
                          return b.left >= a.left + f('--fade-start') - 1 && b.right <= a.right - f('--fade-end') + 1;
                        }""")
                        m = strip.evaluate(MEASURE)
                        assert m["hint"] or m["stop"] < 28, (where, name, m)
                    m = strip.evaluate(MEASURE)
                    assert m["start"] == 28 and m["stop"] <= 1, (where, m)
                    # Teclado: volta para a primeira opção e a barra acompanha.
                    page.keyboard.press("Home")
                    expect(strip.get_by_role("tab", name="Despesa", exact=True)).to_be_focused()
                    page.wait_for_function("() => document.querySelector('.entry-tabs-strip').scrollLeft === 0")
                assert dialog.evaluate("e => e.scrollWidth <= e.clientWidth + 1"), where
                if SHOTS and width in (393, 1440) and not route:
                    for theme in ("graphite", "dark", "light"):
                        page.evaluate("t => document.documentElement.dataset.theme = t", theme)
                        for name in (NAMES if phone and theme == "graphite" else ["Receita", "Cartão"]):
                            strip.get_by_role("tab", name=name, exact=True).click()
                            page.wait_for_timeout(300)
                            page.screenshot(path=f"{SHOTS}/{width}-{theme}-{name}.png")
                assert not errors, errors
                context.close()
            browser.close()
    finally:
        server.shutdown()
    print("PASS tipos de lançamento: celular desliza com esmaecido, PC sem mudança")


if __name__ == "__main__":
    main()
