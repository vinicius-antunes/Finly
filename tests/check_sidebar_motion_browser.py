"""Menu lateral do PC: abrir e fechar sem barra de rolagem, sem mover os itens e sem cortar os nomes."""
import functools
import http.server
import os
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

from notification_test_helpers import after_notification_setup

ROOT = Path(__file__).resolve().parent.parent
DIST = os.environ.get("FINLY_TEST_DIST", str(ROOT / "dist"))


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args): pass


SAMPLE = """() => {
  window.frames_ = []; window.sampling = true;
  const read = () => {
    const box = document.querySelector('[data-slot=sidebar-container]');
    const content = document.querySelector('[data-slot=sidebar-content]');
    const icons = [...document.querySelectorAll('.finance-sidebar a svg')].map(e => e.getBoundingClientRect());
    const names = [...document.querySelectorAll('.finance-sidebar a > span')];
    frames_.push({
      width: box.getBoundingClientRect().width,
      tops: icons.map(r => r.y), lefts: icons.map(r => r.x),
      bar: content.offsetHeight - content.clientHeight,
      hidden: content.scrollWidth - content.clientWidth,
      page: document.documentElement.scrollWidth - innerWidth,
      cut: names.filter(e => e.scrollWidth > e.clientWidth).map(e => e.textContent),
    });
    if (sampling) requestAnimationFrame(read);
  };
  read();
}"""


def width(page, value):
    page.wait_for_function("n => document.querySelector('[data-slot=sidebar-container]').getBoundingClientRect().width === n", arg=value)


def sample(page, x, target):
    page.evaluate(SAMPLE)
    page.mouse.move(x, 700 if page.viewport_size["height"] > 700 else 400)
    width(page, target)
    page.evaluate("() => { sampling = false }")
    return page.evaluate("() => frames_")


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=DIST))
threading.Thread(target=server.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{server.server_port}/#/visao-geral"

try:
    with sync_playwright() as p:
        # As barras de rolagem ficam escondidas por padrão no modo de teste; aqui elas precisam aparecer.
        browser = p.chromium.launch(executable_path="/usr/bin/chromium", ignore_default_args=["--hide-scrollbars"])
        for theme, height in (("graphite", 900), ("dark", 900), ("light", 900), ("graphite", 560)):
            where = f"{theme} {height}px"
            context = browser.new_context(viewport={"width": 1440, "height": height}, locale="pt-BR")
            context.add_init_script(f"localStorage.setItem('finly-react-theme', '{theme}')")
            page = after_notification_setup(context.new_page())
            page.mouse.move(1100, 300)
            page.goto(url)
            page.locator("main h1").wait_for()
            page.evaluate("document.fonts.ready")
            width(page, 60)
            opening, closing = sample(page, 25, 240), sample(page, 1100, 60)
            for step, frames in (("abrir", opening), ("fechar", closing)):
                assert len(frames) > 3, (where, step, len(frames))
                for frame in frames:
                    assert frame["bar"] == 0 and frame["hidden"] == 0, (where, step, "rolagem horizontal no menu", frame)
                    assert frame["page"] <= 0, (where, step, "rolagem horizontal na página", frame)
                    assert not frame["cut"], (where, step, "nome cortado", frame)
                    assert all(abs(a - b) < .1 for a, b in zip(frame["tops"], frames[0]["tops"])), (where, step, "itens subiram ou desceram", frame)
                lefts = [frame["lefts"][0] for frame in frames]
                ordered = sorted(lefts, reverse=step == "fechar")
                assert all(abs(a - b) < .1 for a, b in zip(lefts, ordered)), (where, step, "ícone foi e voltou", lefts)
            assert closing[-1]["tops"] == opening[0]["tops"], where
            assert opening[0]["tops"][-1] + 19 < height, (where, "último item fora da janela")

            # Um clique rápido abre o item que estava sob o mouse antes de o menu abrir.
            for name, heading in (("Planejamentos", "Meus planejamentos"), ("Cartões", "Cartões")):
                box = page.locator(f'.finance-sidebar a[aria-label="{name}"] svg').bounding_box()
                page.mouse.move(box["x"] + 9, box["y"] + 9)
                page.wait_for_timeout(60)
                page.mouse.down()
                page.mouse.up()
                page.get_by_role("heading", name=heading, exact=True).wait_for()
                page.mouse.move(1100, 300)
                width(page, 60)
            context.close()

        # Movimento reduzido: abre de uma vez, já com os nomes visíveis.
        context = browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
        page = after_notification_setup(context.new_page())
        page.mouse.move(1100, 300)
        page.goto(url)
        page.locator("main h1").wait_for()
        frames = sample(page, 25, 240)
        assert {frame["width"] for frame in frames} <= {60, 240}, [frame["width"] for frame in frames]
        assert page.locator(".finance-sidebar a > span").first.evaluate("e => getComputedStyle(e).opacity") == "1"
        context.close()
        browser.close()
    print("PASS: menu abre e fecha sem barra de rolagem, itens na mesma altura, nomes inteiros, clique rápido certo, janela baixa, movimento reduzido e 3 temas")
finally:
    server.shutdown()
    server.server_close()
