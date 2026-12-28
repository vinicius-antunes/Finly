"""Projeção de gastos dentro de Planejamentos: valores, detalhe, privacidade, teclado e celular, com dados sintéticos."""
import functools
import http.server
import json
import subprocess
import threading
from datetime import datetime
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from notification_test_helpers import after_notification_setup

ROOT = Path(__file__).resolve().parent.parent
FIXTURE = """
import { empty } from './src/finance/model.ts';
import { emptyLedgerDraft } from './src/finance/entry-system/contracts.ts';
import { postOperation } from './src/finance/entry-system/commands.ts';
import { registerPurchase } from './src/finance/entry-system/credit/purchases.ts';
import { registerRecurrence } from './src/finance/entry-system/credit/recurrences.ts';
let l = { ...emptyLedgerDraft(),
  accounts: [{ id: 'bank', name: 'Conta sintética', type: 'bank', archived: false }, { id: 'credit', name: 'Conta do cartão', type: 'credit_card', archived: false }],
  cards: [{ id: 'card', accountId: 'credit', name: 'Cartão sintético', closingDay: 20, dueDay: 5, limitCents: 900000, onClosingDay: 'next' }],
  categories: ['Assinaturas', 'Mercado', 'Eletrônicos', 'Viagens'].map((name, i) => ({ id: 'c' + i, name, types: ['expense', 'card'], archived: false })) };
l = registerRecurrence(l, { id: 'r', description: 'Pacote de vídeo', operationType: 'expense', amountCents: 25000, startsOn: '2026-10-05', accountId: 'bank',
  categoryId: 'c0', status: 'active', initialStatus: 'active', frequency: 'monthly', occurrences: [], events: [] });
for (const period of ['2026-09', '2026-10', '2026-11']) l = postOperation(l, { id: 'm' + period, type: 'expense', description: 'Feira', amountCents: 40000,
  period, operationDate: period + '-10', categoryId: 'c1', accountId: 'bank', cancelled: false, confirmed: true });
l = registerPurchase(l, { id: 'p', cardId: 'card', description: 'Notebook', operationDate: '2026-07-01', confirmed: true,
  quote: { mode: 'total', valueCents: 320000, count: 10 } });
l = { ...l, operations: l.operations.map((row) => row.purchaseId === 'p' ? { ...row, categoryId: 'c2' } : row) };
console.log(JSON.stringify({ filled: { ...empty(), entryLedger: l }, blank: empty() }));
"""
fixtures = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", FIXTURE], cwd=ROOT, text=True))


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT / "dist")))
threading.Thread(target=server.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{server.server_port}/#/planejamentos?competencia=2026-12"
AXE = (ROOT / "node_modules/axe-core/axe.min.js").read_text(encoding="utf-8")


def text(locator):
    return locator.inner_text().replace("\u00a0", " ")


try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path="/usr/bin/chromium", headless=True)
        errors = []

        def opened(data, width, height):
            context = browser.new_context(viewport={"width": width, "height": height}, timezone_id="America/Cuiaba", locale="pt-BR")
            context.add_init_script(f"if(!localStorage.getItem('finly-v2'))localStorage.setItem('finly-v2',{json.dumps(json.dumps(data))})")
            page = after_notification_setup(context.new_page())
            page.clock.set_fixed_time(datetime(2026, 12, 28, 16))
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(url)
            page.get_by_role("heading", name="Meus planejamentos").wait_for()
            return page

        page = opened(fixtures["filled"], 1440, 1000)
        saved = page.evaluate("localStorage.getItem('finly-v2')")
        goals, tab = page.get_by_role("tab", name="Metas"), page.get_by_role("tab", name="Projeção de gastos")
        expect(goals).to_have_attribute("aria-selected", "true")
        expect(page.get_by_text("Junte dinheiro para algo que você quer")).to_be_visible()
        goals.press("ArrowRight")
        expect(tab).to_be_focused()
        expect(tab).to_have_attribute("aria-selected", "true")
        expect(page.get_by_label("Resumo dos planejamentos")).to_have_count(0)

        total = page.get_by_test_id("projection-total")
        listing, detail = page.get_by_role("region", name="Todas as categorias"), page.locator(".projection-category")
        # 250 fixos + 400 de média por mês; cinco parcelas de 320.
        for name, value in [("6 meses", "R$ 5.500,00"), ("5 anos", "R$ 40.600,00"), ("1 ano", "R$ 9.400,00")]:
            page.get_by_role("button", name=name, exact=True).click()
            assert text(total) == value, (name, text(total))
        names = listing.locator(".projection-name").all_inner_texts()
        assert names == ["Mercado", "Assinaturas", "Eletrônicos"], names
        listing.get_by_role("button", name="Assinaturas").click()
        expect(detail.get_by_role("heading", name="Assinaturas")).to_be_visible()
        assert "R$ 3.000,00" in text(detail) and "12 meses de R$ 250,00." in text(detail)
        expect(listing).to_be_visible()
        expect(detail.locator(".projection-chart")).to_have_count(0)
        listing.get_by_role("button", name="Eletrônicos").click()
        assert "5 parcelas de R$ 320,00. Última parcela no período: maio de 2027." in text(detail)
        expect(detail.locator(".projection-chart")).to_be_visible()
        listing.get_by_role("button", name="Mercado").click()
        assert "Estimativa: média de R$ 400,00 por mês. Setembro de 2026 R$ 400,00" in text(detail)
        listing.get_by_role("button", name="Mostrar 1 categoria sem gastos").click()
        expect(listing.get_by_text("Viagens", exact=True)).to_be_visible()
        listing.get_by_role("button", name="Eletrônicos").click()
        for theme in ("graphite", "dark", "light"):
            page.evaluate("(theme) => document.documentElement.dataset.theme = theme", theme)
            page.wait_for_timeout(300)
            page.evaluate(AXE)
            violations = page.evaluate("async () => (await axe.run('.planning-page', {runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']}})).violations.map(v => v.id + ' ' + v.nodes.map(n => n.target).join())")
            assert not violations, (theme, violations)
        # A privacidade esconde valores e as barras, que mostrariam a proporção.
        page.evaluate("localStorage.setItem('finly-visual-privacy', 'true')")
        page.reload()
        page.get_by_role("tab", name="Projeção de gastos").click()
        assert "••" in text(total)
        assert not any(value in text(page.locator(".projection")) for value in ("320", "9.400", "250,00"))
        expect(page.locator(".projection-track, .projection-chart")).to_have_count(0)
        assert page.evaluate("localStorage.getItem('finly-v2')") == saved

        phone = opened(fixtures["filled"], 360, 740)
        phone.get_by_role("tab", name="Projeção de gastos").click()
        listing, detail = phone.locator(".projection-list"), phone.locator(".projection-category")
        expect(detail).to_be_hidden()
        listing.get_by_role("button", name="Eletrônicos").click()
        expect(listing).to_be_hidden()
        expect(detail.get_by_role("heading", name="Eletrônicos")).to_be_focused()
        assert phone.evaluate("document.documentElement.scrollWidth <= innerWidth")
        phone.get_by_role("button", name="Voltar para todas as categorias").click()
        expect(listing.get_by_role("button", name="Eletrônicos")).to_be_focused()
        listing.get_by_role("button", name="Mercado").click()
        phone.keyboard.press("Escape")
        expect(listing).to_be_visible()
        assert phone.evaluate("document.documentElement.scrollWidth <= innerWidth")

        blank = opened(fixtures["blank"], 390, 844)
        blank.get_by_role("tab", name="Projeção de gastos").click()
        expect(blank.get_by_role("status").filter(has_text="Nenhum gasto para projetar")).to_be_visible()
        blank.get_by_role("tab", name="Metas").click()
        blank.get_by_role("button", name="Novo planejamento", exact=True).click()
        expect(blank.get_by_role("tab")).to_have_count(0)
        assert not errors, errors
        browser.close()
    print("PASS: projeção de gastos em Planejamentos (períodos, detalhe, teclado, três temas, privacidade, celular, base vazia, só leitura)")
finally:
    server.shutdown()
    server.server_close()
