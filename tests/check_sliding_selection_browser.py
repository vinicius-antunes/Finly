"""Destaque que desliza entre opções: contorno, fundo e traço, clique rápido, movimento reduzido e visual final igual ao do CSS."""
import json
import os
import subprocess
from datetime import datetime
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from notification_test_helpers import after_notification_setup
from pages_headers import PagesHandler

ROOT = Path(__file__).resolve().parents[1]
IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36"
# Clica e, assim que o destaque aparece, para a animação no meio e mede. Sem destaque em 400 ms, devolve null.
SLIDE = """async ([box, from, to, part]) => {
  const root = document.querySelector(box), pick = name => [...root.querySelectorAll('button,a,label')].find(e => e.textContent.trim().startsWith(name));
  const area = e => { const r = (part && e.querySelector(part) || e).getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; };
  const ghost = () => root.querySelector('[data-slide-ghost]');
  pick(to).click();
  await new Promise(done => setTimeout(done, 0));
  const limit = performance.now() + 400;
  while (!ghost() && performance.now() < limit) await new Promise(done => setTimeout(done, 1));
  if (!ghost()) return null;
  const all = root.getAnimations({ subtree: true }).filter(a => a.constructor === Animation);
  const at = time => { all.forEach(a => { a.pause(); a.currentTime = time; }); return area2(ghost()); };
  const area2 = e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; };
  const result = { start: at(0), end: at(239.99), middle: at(60), from: area(pick(from)), to: area(pick(to)), kind: ghost().dataset.slideGhost };
  window.slideResume = () => all.forEach(a => a.play());
  return result;
}"""
LOOK = """([box, name]) => { const e = [...document.querySelectorAll(box + ' :is(button,a)')].find(e => e.textContent.trim().startsWith(name)), s = getComputedStyle(e);
  return [s.backgroundColor, s.borderColor, s.boxShadow, s.color]; }"""


def near(a, b):
    return all(abs(x - y) < 1 for x, y in zip(a, b))


def capture(page, name):
    if folder := os.environ.get("FINLY_SLIDE_EVIDENCE"):
        page.screenshot(path=str(Path(folder) / f"{name}.png"))


def slides(page, box, origin, target, kind, part=None, name=None):
    page.mouse.move(0, 0)
    got = page.evaluate(SLIDE, [box, origin, target, part])
    assert got, (box, "sem destaque deslizando")
    assert got["kind"] == kind and near(got["start"], got["from"]) and near(got["end"], got["to"]), (box, got)
    assert not near(got["middle"], got["from"]) and not near(got["middle"], got["to"]), (box, got)
    if name:
        capture(page, name)
    page.evaluate("slideResume()")
    expect(page.locator(f"{box} [data-slide-ghost]")).to_have_count(0)


def main():
    fixture = subprocess.check_output(["node", "--input-type=module", "-e",
        "import {syntheticLedgerState} from './tests/fixtures/entry-ledger.mjs';console.log(JSON.stringify(syntheticLedgerState()));"],
        cwd=ROOT, text=True)
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=ROOT / "dist"))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}"
    errors = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path="/usr/bin/chromium")

            def opened(route, **options):
                context = browser.new_context(viewport=options.pop("viewport", {"width": 1440, "height": 900}), locale="pt-BR", **options)
                context.add_init_script(f"if(!localStorage.getItem('finly-v2'))localStorage.setItem('finly-v2',{json.dumps(fixture)})")
                context.route("https://api.bcb.gov.br/**", lambda route: route.fulfill(status=503, body=""))
                page = after_notification_setup(context.new_page())
                page.clock.set_fixed_time(datetime(2026, 12, 7, 15))
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.goto(f"{url}/#/{route}?competencia=2026-12")
                return page

            def kinds(page):
                page.get_by_role("button", name="Novo porquinho", exact=True).click()
                expect(page.locator(".pig-kinds")).to_be_visible()

            # Visual final sem animação, para comparar com o que sobra depois dela.
            still = opened("porquinho", reduced_motion="reduce")
            kinds(still)
            assert still.evaluate(SLIDE, [".pig-kinds", "Viagem", "Carro", None]) is None
            still.mouse.move(0, 0)
            final = still.evaluate(LOOK, [".pig-kinds", "Carro"])
            idle = still.evaluate(LOOK, [".pig-kinds", "Viagem"])
            assert final != idle
            still.context.close()

            page = opened("porquinho")
            kinds(page)
            slides(page, ".pig-kinds", "Viagem", "Outro", "ring", name="porquinho")
            slides(page, ".pig-kinds", "Outro", "Carro", "ring")
            assert page.evaluate(LOOK, [".pig-kinds", "Carro"]) == final and page.evaluate(LOOK, [".pig-kinds", "Viagem"]) == idle
            # Clique durante o movimento: continua de onde está, com um destaque só.
            middle = page.evaluate(SLIDE, [".pig-kinds", "Carro", "Eletrônico", None])["middle"]
            again = page.evaluate(SLIDE, [".pig-kinds", "Eletrônico", "Presente", None])
            assert near(again["start"], middle) and page.locator("[data-slide-ghost]").count() == 1
            page.evaluate("slideResume()")
            expect(page.locator("[data-slide-ghost]")).to_have_count(0)
            expect(page.locator(".pig-kinds [aria-pressed=true]")).to_have_text("Presente")
            page.keyboard.press("Escape")
            page.context.close()

            page = opened("lancamentos")
            expect(page.locator(".entries-quick")).to_be_visible()
            slides(page, ".entries-quick", "Todos", "Despesas", "fill", name="filtros")
            slides(page, ".entries-views", "Geral", "Reembolsos", "line", name="abas")
            page.goto(f"{url}/#/calendario?competencia=2026-12")
            expect(page.locator(".calendar-days")).to_be_visible()
            days = page.locator(".calendar-days button").evaluate_all("rows => rows.map(e => e.querySelector('time').textContent)")
            chosen = page.locator(".calendar-days [aria-pressed=true] time").inner_text()
            slides(page, ".calendar-days", chosen, days[17], "ring")
            # "Reduzir animações" do próprio Finly.
            page.goto(f"{url}/#/configuracoes/aparencia")
            page.locator("[data-setting=reduce-motion]").check()
            page.goto(f"{url}/#/lancamentos?competencia=2026-12")
            expect(page.locator(".entries-quick")).to_be_visible()
            assert page.evaluate(SLIDE, [".entries-quick", "Todos", "Receitas", None]) is None
            page.context.close()

            for agent, part, name in ((IPHONE, None, "iphone"), (ANDROID, ".mobile-tabbar-icon", "android")):
                page = opened("visao-geral", viewport={"width": 390, "height": 844}, user_agent=agent, has_touch=True, is_mobile=True)
                expect(page.locator(".mobile-tabbar")).to_be_visible()
                slides(page, ".mobile-tabbar", "Início", "Cartões", "fill", part, name)
                # Tipos do Novo lançamento: o destaque acompanha a barra que rola para o lado.
                page.locator(".mobile-tabbar-add").click()
                expect(page.locator(".entry-tabs-strip")).to_be_visible()
                slides(page, ".entry-tabs-strip", "Cartão", "Despesa", "fill", name=name + "-tipos")
                slides(page, ".entry-tabs-strip", "Despesa", "Transferência", "fill")
                page.context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
    assert not errors, errors
    print("PASS: destaque desliza em contorno, fundo, traço e barra do celular, sem animação com movimento reduzido")


if __name__ == "__main__":
    main()
