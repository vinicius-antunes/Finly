"""Synthetic Chromium flows for both shell entry points and the importer workers."""
import json
import os
import subprocess
from datetime import datetime, timezone
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from time import perf_counter

from playwright.sync_api import expect, sync_playwright

from pages_headers import PagesHandler
from check_financial_authority_browser import head
from date_picker_helpers import select_date

ROOT = Path(__file__).resolve().parents[1]
FIXED = datetime(2026, 12, 10, 12, tzinfo=timezone.utc)
LAB = os.environ.get("FINLY_IMPORTER_LAB_DIST")
EVIDENCE = os.environ.get("FINLY_IMPORTER_EVIDENCE")
LAB_PREFIX = "finly-lab-v1:"
PREFIX = LAB_PREFIX if LAB else ""
GUIDE = PREFIX + "finly-importer-skip-guide"


def button(scope, name):
    return scope.get_by_role("button", name=name, exact=True)


def fixture():
    return subprocess.check_output(["node", "--input-type=module", "-e",
        "import {syntheticCreditState} from './tests/fixtures/credit-ledger.mjs';"
        "console.log(JSON.stringify(syntheticCreditState()))"], cwd=ROOT, text=True).strip()


def tab(context, origin, area="lancamentos"):
    page = context.new_page()
    page.clock.set_fixed_time(FIXED)
    page.goto(origin + "/#/" + area + "?competencia=2026-11")
    if area == "lancamentos":
        expect(page.get_by_role("heading", name="Lançamentos", exact=True)).to_be_visible(timeout=20000)
    else:
        expect(page.locator("main h1")).to_be_visible(timeout=15000)
    return page


def synthetic_context(browser, *, laboratory=bool(LAB), **kwargs):
    context = browser.new_context(locale="pt-BR", timezone_id="UTC", reduced_motion="reduce", **kwargs)
    prefix = LAB_PREFIX if laboratory else ""
    context.add_init_script(f"localStorage.setItem('{prefix}finly-notifications-v1', '{{\"onboarded\":true}}');")
    if not laboratory:
        raw = json.dumps(fixture())
        context.add_init_script(f"if (!localStorage.getItem('finly-v2')) localStorage.setItem('finly-v2', {raw});")
    return context


def open_importer(page):
    button(page, "Importar").click()
    dialog = page.get_by_role("dialog")
    expect(dialog).to_be_visible()
    return dialog


def screenshot(page, name):
    if EVIDENCE:
        destination = Path(EVIDENCE)
        destination.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(destination / (name + ".png")), animations="disabled")


def csv_payload(account, descriptions, filename="movimentos.csv"):
    header = "Data;Descrição;Valor;Tipo;Conta;Moeda;Status;Vencimento"
    rows = [f"{date};{description};{value};Despesa;{account};BRL;Pendente;{date}" for date, description, value in descriptions]
    return {"name": filename, "mimeType": "text/csv", "buffer": ("\n".join([header, *rows]) + "\n").encode()}


def read(dialog, payloads, *, automatic=False):
    dialog.locator("input[type=file]").set_input_files(payloads)
    button(dialog, "Ler arquivos").click()
    expect(dialog.get_by_role("heading", name="Revisão dos candidatos")).to_be_visible(timeout=20000)
    # Existing scenarios exercise explicit selection and review. The default has its own regression.
    toggle = dialog.get_by_label("Selecionar aptos automaticamente")
    if not automatic and toggle.count():
        toggle.uncheck()


def prepare(dialog):
    button(dialog, "Preparar impacto financeiro").click()
    expect(dialog.get_by_role("heading", name="Conferir impacto financeiro")).to_be_visible(timeout=25000)


def edit(dialog, name):
    row = dialog.get_by_role("row").filter(has_text=name)
    row.get_by_role("button", name="Revisar candidato", exact=False).click()
    expect(dialog.get_by_role("heading", name="Edição da linha")).to_be_visible()


def test_review(browser, origin):
    with synthetic_context(browser, viewport={"width": 1440, "height": 900}) as context:
        page = tab(context, origin)
        stable = page.evaluate("localStorage.getItem('finly-v2')")
        dialog = open_importer(page)
        expect(dialog.get_by_role("heading", name="Antes de importar")).to_be_visible()
        screenshot(page, "01-orientacoes")
        page.keyboard.press("Escape")
        expect(dialog).to_be_hidden()
        expect(button(page, "Importar")).to_be_focused()
        dialog = open_importer(page)
        dialog.get_by_label("Não mostrar novamente", exact=True).check()
        button(dialog, "Continuar para importação").click()
        expect(dialog.get_by_role("heading", name="Selecionar arquivos")).to_be_focused()
        assert page.evaluate("key => localStorage.getItem(key)", GUIDE) == "true"
        dialog.locator("input[type=file]").set_input_files(
            {"name": "formato.txt", "mimeType": "text/plain", "buffer": b"sintetico"})
        expect(dialog.get_by_role("alert")).to_contain_text("Formato incompatível")
        payload = csv_payload("Conta sintética A", [
            ("2024-01-03", "Mercado janeiro", "-12,34"), ("2024-12-13", "Transporte dezembro", "-17,90"),
            ("2025-01-08", "Farmácia janeiro", "-24,33"),
        ])
        read(dialog, payload)
        expect(dialog.get_by_text("3 candidatos reconhecidos", exact=True)).to_be_visible()
        dialog.get_by_text("Períodos reconhecidos", exact=False).click()
        expect(dialog.get_by_text("01/2024, 12/2024", exact=False)).to_be_visible()
        dialog.get_by_text("Mapeamento de tabelas", exact=True).click()
        button(dialog, "Revisar mapeamento").first.click()
        expect(dialog.get_by_role("heading", name="Mapear colunas")).to_be_visible()
        dialog.get_by_label("Ordem da data").select_option("dmy")
        dialog.get_by_label("Separador decimal").select_option("comma")
        button(dialog, "Reprocessar mapeamento").click()
        expect(dialog.get_by_role("status").filter(has_text="Mapeamento atualizado.")).to_be_visible()
        edit(dialog, "Mercado janeiro")
        dialog.get_by_label("Descrição", exact=True).fill("Mercado revisado")
        dialog.get_by_label("Valor", exact=True).fill("20,56")
        select_date(dialog.get_by_label("Data da operação", exact=True), "2024-01-04")
        dialog.get_by_label("Conferi as informações desta linha").check()
        button(dialog, "Salvar revisão").click()
        expect(dialog.get_by_text("Mercado revisado", exact=True)).to_be_visible()
        expect(dialog.get_by_text("04/01/2024", exact=True)).to_be_visible()
        expect(dialog.get_by_text("20,56", exact=False).first).to_be_visible()
        dialog.get_by_label("Ano", exact=True).select_option("2025")
        expect(dialog.get_by_text("1 selecionado(s) · 1 no filtro")).to_be_visible()
        dialog.get_by_label("Buscar por descrição").fill("farmacia")
        expect(dialog.get_by_text("Farmácia janeiro", exact=True)).to_be_visible()
        dialog.get_by_label("Buscar por descrição").fill("ausente")
        expect(dialog.get_by_text("Nenhum candidato corresponde aos filtros.")).to_be_visible()
        button(dialog, "Limpar filtros").click()
        screenshot(page, "02-revisao")
        prepare(dialog)
        expect(dialog.get_by_text("1 selecionado(s) · 1 apto(s) · 0 impedimento(s)")).to_be_visible()
        expect(button(dialog, "Confirmar importação")).to_be_disabled()
        expect(dialog.get_by_text("A confirmação está indisponível", exact=False)).to_be_visible()
        screenshot(page, "03-impacto")
        assert page.evaluate("localStorage.getItem('finly-v2')") == stable
        page.keyboard.press("Escape")
        page.goto(origin + "/#/configuracoes/financeiro?competencia=2026-11")
        button(page, "Iniciar importação").click()
        expect(page.get_by_role("heading", name="Selecionar arquivos")).to_be_visible()
        page.keyboard.press("Escape")
        button(page, "Ver orientações").click()
        expect(page.get_by_role("heading", name="Antes de importar")).to_be_visible()
        page.keyboard.press("Escape")
        for label, theme in (("Dark Aurora", "graphite"), ("Escuro Padrão", "dark"), ("Claro", "light")):
            page.goto(origin + "/#/configuracoes/aparencia?competencia=2026-11")
            button(page, label).click()
            page.goto(origin + "/#/lancamentos?competencia=2026-11")
            page.evaluate("key => localStorage.setItem(key,'true')", GUIDE)
            current = open_importer(page)
            expect(page.locator("html")).to_have_attribute("data-theme", theme)
            expect(current.get_by_role("heading", name="Selecionar arquivos")).to_be_visible()
            page.keyboard.press("Escape")
        button(page, "Modo privacidade").click()
        private = open_importer(page)
        read(private, payload)
        expect(private.get_by_text("Mercado janeiro", exact=True)).to_have_count(0)
        expect(private.get_by_text("R$ ••••••", exact=True)).to_have_count(3)
        expect(private.get_by_label("Buscar por descrição")).to_have_count(0)
        page.keyboard.press("Escape")
        page.goto(origin + "/#/configuracoes/financeiro?competencia=2026-11")
        # "Ver orientações" também serve para voltar a mostrar o passo a passo.
        button(page, "Ver orientações").click()
        page.get_by_label("Não mostrar novamente").uncheck()
        button(page, "Continuar para importação").click()
        expect(page.get_by_role("heading", name="Selecionar arquivos")).to_be_visible()
        page.keyboard.press("Escape")
        button(page, "Iniciar importação").click()
        expect(page.get_by_role("heading", name="Antes de importar")).to_be_visible()
    print("Entradas, orientação, preferência, mapeamento, edição, filtros, persistência da seleção e bloqueio estável OK", flush=True)


def test_formats_and_cancel(browser, origin):
    with synthetic_context(browser, viewport={"width": 390, "height": 844}) as context:
        page = tab(context, origin)
        page.evaluate("key => localStorage.setItem(key,'true')", GUIDE)
        dialog = open_importer(page)
        files = subprocess.check_output(["node", "--input-type=module", "-e",
            "import {workbook, bankOfx} from './tests/fixtures/importer.mjs';"
            "console.log(JSON.stringify([workbook('xlsx'),workbook('xls'),bankOfx].map(v=>Array.from(v))))"],
            cwd=ROOT, text=True)
        payloads = [{"name": name, "mimeType": "application/octet-stream", "buffer": bytes(data)}
                    for name, data in zip(("ano.xlsx", "ano.xls", "extrato.ofx"), json.loads(files))]
        payloads.append({"name": "arquivo-corrompido.xlsx", "mimeType": "application/octet-stream", "buffer": b"invalido"})
        dialog.locator("input[type=file]").set_input_files(payloads)
        dialog.get_by_role("button", name="Remover arquivo 3", exact=True).click()
        dialog.locator("input[type=file]").set_input_files(payloads[2:3])
        button(dialog, "Ler arquivos").click()
        expect(dialog.get_by_role("heading", name="Revisão dos candidatos")).to_be_visible(timeout=25000)
        expect(dialog.get_by_text("4 arquivo(s) · 24 aba(s) · 1 com falha")).to_be_visible()
        summary = dialog.get_by_role("region", name="Resumo do reconhecimento")
        expect(summary.get_by_text("extrato.ofx", exact=True)).to_be_visible()
        expect(summary.get_by_text("arquivo-corrompido.xlsx", exact=True)).to_be_visible()
        expect(dialog.get_by_text("Mapeamento de tabelas")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        screenshot(page, "04-mobile")
        page.keyboard.press("Escape")
        page.evaluate("""() => { window.Worker = class {
          postMessage() { window.workerStarted = true; }
          terminate() { window.workerCancelled = true; }
        }; }""")
        dialog = open_importer(page)
        dialog.locator("input[type=file]").set_input_files(payloads[:1])
        button(dialog, "Ler arquivos").click()
        page.wait_for_function("() => window.workerStarted === true")
        button(dialog, "Cancelar processamento").click()
        expect(dialog.get_by_role("status").filter(has_text="Processamento cancelado.")).to_be_visible()
        assert page.evaluate("window.workerCancelled === true")
        expect(dialog.get_by_role("heading", name="Selecionar arquivos")).to_be_visible()
    print("XLSX, XLS, OFX, seleção múltipla, remoção, erro estrutural, mobile e cancelamento com encerramento de worker OK", flush=True)


def encoded_rows(rows):
    header = ["Data", "Descrição", "Valor", "Tipo", "Conta", "Moeda", "Status", "Data de pagamento",
              "Cartão", "Mês da fatura", "Parcela", "Total de parcelas"]
    return {"name": "movimentacoes.csv", "mimeType": "text/csv",
            "buffer": ("\n".join(";".join(row) for row in [header, *rows]) + "\n").encode()}


def close_dialog(page, dialog):
    page.keyboard.press("Escape")
    expect(dialog).to_be_hidden()


def test_financial_review(browser, origin):
    with synthetic_context(browser) as context:
        page = tab(context, origin)
        page.evaluate("key => localStorage.setItem(key,'true')", GUIDE)
        rows = [
            ["2025-03-01", "Transferência enviada", "-50,00", "Transferência", "Conta sintética A", "BRL", "Pago", "2025-03-02"],
            ["2025-03-01", "Transferência recebida", "50,00", "Transferência", "Conta sintética B", "BRL", "Pago", "2025-03-02"],
        ]
        dialog = open_importer(page)
        read(dialog, encoded_rows(rows))
        edit(dialog, "Transferência enviada")
        peer = dialog.get_by_label("Outro lado da transferência", exact=True)
        peer.select_option(value=peer.get_by_role("option", name="Transferência recebida", exact=False).get_attribute("value"))
        dialog.get_by_label("Conferi as informações desta linha").check()
        button(dialog, "Salvar revisão").click()
        edit(dialog, "Transferência recebida")
        dialog.get_by_label("Conferi as informações desta linha").check()
        button(dialog, "Salvar revisão").click()
        prepare(dialog)
        expect(dialog.get_by_text("2 selecionado(s) · 2 apto(s) · 0 impedimento(s)")).to_be_visible()
        expect(dialog.get_by_text("1 transferência(s) · 0 pagamento(s) de fatura", exact=False)).to_be_visible()
        close_dialog(page, dialog)

        dialog = open_importer(page)
        read(dialog, encoded_rows([["2026-05-10", "Compra sintética parcela 1/2", "100,01", "Compra no cartão",
                                   "", "BRL", "", "", "Segundo cartão sintético", "2026-06", "1", "2"]]))
        edit(dialog, "Compra sintética parcela 1/2")
        dialog.get_by_label("Compra no cartão", exact=True).select_option("true")
        dialog.get_by_label("Referência comum às parcelas", exact=True).fill("contrato-sintetico")
        dialog.get_by_label("Valor original da compra", exact=True).fill("200,01")
        dialog.get_by_label("Confirmo o mês e o vencimento indicados pela origem").check()
        dialog.get_by_label("Conferi as informações desta linha").check()
        button(dialog, "Salvar revisão").click()
        prepare(dialog)
        expect(dialog.get_by_text("1 selecionado(s) · 0 apto(s) · 1 impedimento(s)")).to_be_visible()
        expect(dialog.locator("option").filter(has_text="parcelamento").first).to_be_attached()
        close_dialog(page, dialog)

        dialog = open_importer(page)
        read(dialog, encoded_rows([["2026-11-25", "Pagamento sintético da fatura", "-25,00", "Pagamento de fatura",
                                   "Conta sintética A", "BRL", "Pago", "2026-11-25", "Cartão sintético", "2026-11"]]))
        edit(dialog, "Pagamento sintético da fatura")
        dialog.get_by_label("Tipo", exact=True).select_option("invoice-payment")
        dialog.get_by_label("Fatura existente", exact=True).select_option("invoice-a")
        dialog.get_by_label("Conferi as informações desta linha").check()
        button(dialog, "Salvar revisão").click()
        prepare(dialog)
        expect(dialog.get_by_text("0 transferência(s) · 1 pagamento(s) de fatura", exact=False)).to_be_visible()
        close_dialog(page, dialog)

        page.evaluate("""() => {
            const state = JSON.parse(localStorage.getItem('finly-v2'));
            state.entryLedger.operations.push({id:'similar-sintetico', description:'Compra semelhante sintética',
                type:'expense', amountCents:10000, period:'2026-11', operationDate:'2026-11-13',
                accountId:'cash-a', cancelled:false});
            localStorage.setItem('finly-v2', JSON.stringify(state));
        }""")
        dialog = open_importer(page)
        read(dialog, csv_payload("Conta sintética A", [("2026-11-13", "Compra semelhante sintética", "-100,00")]))
        dialog.get_by_role("checkbox", name="Selecionar candidato 1", exact=True).check()
        prepare(dialog)
        button(dialog, "Voltar à revisão").click()
        expect(dialog.get_by_role("row").filter(has_text="Compra semelhante sintética")
               .get_by_text("Possível duplicidade", exact=True)).to_be_visible()
        edit(dialog, "Compra semelhante sintética")
        dialog.get_by_label("Confirmei que é uma movimentação diferente da existente").check()
        dialog.get_by_label("Conferi as informações desta linha").check()
        button(dialog, "Salvar revisão").click()
        prepare(dialog)
        expect(dialog.get_by_text("1 selecionado(s) · 1 apto(s) · 0 impedimento(s)")).to_be_visible()
        close_dialog(page, dialog)

        dialog = open_importer(page)
        read(dialog, lab_payload("Conta sintética A", "Limite de capacidade sintético"))
        edit(dialog, "Limite de capacidade sintético")
        dialog.get_by_label("Conferi as informações desta linha").check()
        button(dialog, "Salvar revisão").click()
        page.evaluate("""() => {
            const state = JSON.parse(localStorage.getItem('finly-v2'));
            state.transactions.push({id:'sintetico-limite',description:'Limite',amountCents:0,
                period:'2025-01',legacyKind:'out',accountId:'legacy-cash',category:'',owner:'',
                status:'planned',confirmed:false,note:'x'.repeat(4*1024*1024)});
            localStorage.setItem('finly-v2',JSON.stringify(state));
        }""")
        prepare(dialog)
        expect(dialog.get_by_text("Confira os impedimentos", exact=False)).to_be_visible()
        expect(dialog.locator("option").filter(has_text="4 MiB").first).to_be_attached()
        expect(button(dialog, "Confirmar importação")).to_be_disabled()
    print("Pareamento de transferências, fatura existente, parcela incompleta e capacidade financeira revisados pela interface OK", flush=True)


def settings_dialog(page, origin, name):
    page.goto(origin + "/#/configuracoes/financeiro?competencia=2026-11")
    button(page, name).click()
    dialog = page.get_by_role("dialog", name=name)
    expect(dialog).to_be_visible()
    return dialog


def test_preferences_and_history(browser, origin):
    with synthetic_context(browser, viewport={"width": 390, "height": 844}) as context:
        page = tab(context, origin)
        page.evaluate("key => localStorage.setItem(key,'true')", GUIDE)
        page.evaluate("""() => {
          const base = JSON.parse(localStorage.getItem('finly-v2'));
          base.importHistory = {version:1,batches:[{id:'sessao-anterior',at:'2026-11-03T12:00:00.000Z',files:['a'.repeat(64)],
            rows:[{file:0,row:'b'.repeat(64),targets:[{kind:'operation',id:'e',existing:true}]}]}]};
          localStorage.setItem('finly-v2', JSON.stringify(base));
        }""")
        page.reload()
        history = settings_dialog(page, origin, "Histórico de importações")
        history.get_by_label("Buscar sessão ou data").fill("sem resultados")
        expect(history.get_by_text("Nenhuma importação corresponde aos filtros.")).to_be_visible()
        history.get_by_label("Buscar sessão ou data").fill("sessao-anterior")
        button(history, "Detalhes da sessão sessao-anterior").click()
        expect(history.get_by_text("Períodos não registrados")).to_be_visible()
        expect(button(history, "Preparar reversão")).to_have_count(0)
        page.keyboard.press("Escape")
        prefs = settings_dialog(page, origin, "Modelos e aprendizado")
        prefs.get_by_label("Ativar aprendizado local").check()
        page.keyboard.press("Escape")
        payload = csv_payload("Conta sintética A", [("2026-11-20", "Mercado fictício recorrente", "-8,52")])
        page.goto(origin + "/#/lancamentos?competencia=2026-11")
        dialog = open_importer(page)
        read(dialog, payload)
        dialog.get_by_text("Mapeamento de tabelas", exact=True).click()
        button(dialog, "Revisar mapeamento").first.click()
        dialog.get_by_text("Modelos de importação", exact=True).click()
        dialog.get_by_label("Nome do novo modelo").fill("Extrato sintético")
        button(dialog, "Salvar como modelo").click()
        expect(dialog.get_by_text("Modelo salvo.")).to_be_visible()
        dialog.get_by_label("Lembrar este modelo para tabelas compatíveis").check()
        button(dialog, "Aplicar modelo").click()
        expect(dialog.get_by_text("Mapeamento atualizado.")).to_be_visible()
        edit(dialog, "Mercado fictício recorrente")
        dialog.get_by_label("Conta", exact=True).select_option("cash-b")
        dialog.get_by_label("Conferi as informações desta linha").check()
        dialog.get_by_label("Aprender com minhas correções", exact=False).check()
        button(dialog, "Salvar revisão").click()
        expect(dialog.get_by_role("heading", name="Revisão dos candidatos")).to_be_visible()
        page.keyboard.press("Escape")
        page.reload()
        dialog = open_importer(page)
        read(dialog, payload)
        dialog.get_by_text("Mapeamento de tabelas", exact=True).click()
        button(dialog, "Revisar mapeamento").first.click()
        dialog.get_by_text("Modelos de importação", exact=True).click()
        expect(dialog.get_by_text("Modelo sugerido pelo uso anterior nesta origem.")).to_be_visible()
        model = dialog.get_by_role("combobox", name="Modelo", exact=True)
        assert model.evaluate("select => select.selectedOptions[0].label") == "Extrato sintético"
        button(dialog, "Voltar à revisão").click()
        edit(dialog, "Mercado fictício recorrente")
        button(dialog, "Preencher sugestões locais").click()
        expect(dialog.get_by_label("Conta", exact=True)).to_have_value("cash-b")
        expect(dialog.get_by_label("Conferi as informações desta linha")).not_to_be_checked()
        dialog.get_by_label("Conta", exact=True).select_option("cash-a")
        dialog.get_by_label("Conferi as informações desta linha").check()
        button(dialog, "Salvar revisão").click()
        edit(dialog, "Mercado fictício recorrente")
        expect(dialog.get_by_label("Conta", exact=True)).to_have_value("cash-a")
        expect(button(dialog, "Preencher sugestões locais")).to_have_count(0)
        page.keyboard.press("Escape")
        prefs = settings_dialog(page, origin, "Modelos e aprendizado")
        button(prefs, "Editar Extrato sintético").click()
        prefs.get_by_label("Nome", exact=True).fill("Modelo revisado")
        prefs.get_by_label("Conta sugerida").select_option("cash-a")
        button(prefs, "Salvar preferências").click()
        button(prefs, "Editar Regra 1").click()
        prefs.get_by_label("Regra ativa").uncheck()
        button(prefs, "Salvar preferências").click()
        expect(prefs.get_by_text("Regra 1 · Desativada")).to_be_visible()
        assert not page.evaluate("localStorage.getItem('finly-importer-preferences')").count("Mercado fictício recorrente")
        button(prefs, "Excluir Regra 1").click()
        button(prefs, "Confirmar exclusão").click()
        button(prefs, "Excluir Modelo revisado").click()
        button(prefs, "Confirmar exclusão").click()
        expect(prefs.get_by_text("Nenhum modelo salvo.")).to_be_visible()
        expect(prefs.get_by_text("Nenhuma regra aprendida.")).to_be_visible()
    print("Histórico legado e filtros, modelo criado/aplicado/editado/excluído, aprendizado explícito e persistente OK", flush=True)


def lab_payload(account, label):
    return csv_payload(account, [("2026-11-20", label, "-12,34")])


def prepare_lab(page, account, label):
    dialog = open_importer(page)
    read(dialog, lab_payload(account, label))
    edit(dialog, label)
    dialog.get_by_label("Conferi as informações desta linha").check()
    button(dialog, "Salvar revisão").click()
    prepare(dialog)
    expect(dialog.get_by_text("1 selecionado(s) · 1 apto(s) · 0 impedimento(s)")).to_be_visible()
    return dialog


def authorize(dialog):
    dialog.get_by_label("Autorizo a gravação deste lote na minha base financeira").check()
    button(dialog, "Confirmar importação").click()


def hide_committed_receipt(page):
    page.evaluate("""() => {
        const transaction = IDBDatabase.prototype.transaction;
        let hidden = false;
        IDBDatabase.prototype.transaction = function (...args) {
            if (!this.name.endsWith(':finly-financial-state')) return transaction.apply(this, args);
            if (hidden) throw new DOMException('Recibo sintético indisponível', 'InvalidStateError');
            const tx = transaction.apply(this, args);
            if (args[1] === 'readwrite') tx.addEventListener('complete', event => {
                hidden = true;
                event.stopImmediatePropagation();
                tx.onabort?.call(tx);
            }, { capture: true, once: true });
            return tx;
        };
        window.undoDisconnect = () => { IDBDatabase.prototype.transaction = transaction; };
    }""")


def test_commit(browser, origin):
    with synthetic_context(browser, viewport={"width": 1440, "height": 900}) as context:
        page = tab(context, origin)
        assert page.evaluate("localStorage.getItem('finly-v2')") is None
        page.evaluate("key => localStorage.setItem(key,'true')", GUIDE)
        initial = head(page)
        account = next(item["name"] for item in initial["state"]["entryLedger"]["accounts"]
                       if item["type"] != "credit_card" and not item["archived"])
        dialog = prepare_lab(page, account, "Compra sintética importada")
        expect(button(dialog, "Confirmar importação")).to_be_disabled()
        start = perf_counter()
        authorize(dialog)
        expect(dialog.get_by_role("heading", name="Importação confirmada")).to_be_visible()
        print("Confirmação sintética (ms)", round((perf_counter() - start) * 1000), flush=True)
        finished = head(page)
        assert finished["sequence"] == initial["sequence"] + 1
        rows = [row for row in finished["state"]["entryLedger"]["operations"] if row["description"] == "Compra sintética importada"]
        assert len(rows) == 1 and rows[0]["amountCents"] == 1234 and rows[0]["period"] == "2026-11"
        batches = finished["state"]["importHistory"]["batches"]
        assert len(batches) == 1 and rows[0]["id"].startswith(f"imp:{batches[0]['id']}:")
        expect(dialog.get_by_text("Sessão " + batches[0]["id"], exact=False)).to_be_visible()
        screenshot(page, "05-recibo")
        button(dialog, "Voltar aos Lançamentos").click()
        expect(dialog).to_be_hidden()
        expect(page.get_by_text("Compra sintética importada", exact=True).first).to_be_visible()
        assert page.evaluate("key => localStorage.getItem(key)", PREFIX + "finly-v2") is None

        repeated = open_importer(page)
        read(repeated, lab_payload(account, "Compra sintética importada"))
        repeated.get_by_role("checkbox", name="Selecionar candidato 1", exact=True).check()
        prepare(repeated)
        expect(repeated.get_by_text("1 selecionado(s) · 0 apto(s) · 1 impedimento(s)")).to_be_visible()
        button(repeated, "Voltar à revisão").click()
        duplicate = repeated.get_by_role("checkbox", name="Selecionar candidato 1", exact=True)
        duplicate.uncheck()
        expect(duplicate).to_be_disabled()
        expect(repeated.get_by_role("row").filter(has_text="Compra sintética importada")
               .get_by_text("Duplicidade comprovada", exact=True)).to_be_visible()
        edit(repeated, "Compra sintética importada")
        expect(button(repeated, "Salvar revisão")).to_be_disabled()
        button(repeated, "Voltar à lista").click()
        expect(duplicate).not_to_be_checked()
        expect(button(repeated, "Preparar impacto financeiro")).to_be_disabled()
        page.keyboard.press("Escape")
        assert head(page) == finished

        old = prepare_lab(page, account, "Prévia concorrente")
        other = tab(context, origin)
        peer = prepare_lab(other, account, "Importação da outra aba")
        authorize(peer)
        expect(peer.get_by_role("heading", name="Importação confirmada")).to_be_visible()
        authorize(old)
        expect(old.get_by_role("alert")).to_contain_text("mudou desde a prévia")
        expect(old.get_by_role("checkbox", name="Selecionar candidato 1", exact=True)).to_be_checked()
        assert head(page)["sequence"] == finished["sequence"] + 1
        page.keyboard.press("Escape")

        quota = prepare_lab(page, account, "Tentativa de quota")
        page.evaluate("""() => {
            const add = IDBObjectStore.prototype.add;
            IDBObjectStore.prototype.add = function (...args) {
                if (this.name === 'operations' && this.transaction.db.name.endsWith(':finly-financial-state'))
                    throw new DOMException('Quota sintética', 'QuotaExceededError');
                return add.apply(this, args);
            };
            window.undoQuota = () => { IDBObjectStore.prototype.add = add; };
        }""")
        authorize(quota)
        expect(quota.get_by_role("alert")).to_contain_text("Espaço insuficiente")
        expect(quota.get_by_role("checkbox", name="Selecionar candidato 1", exact=True)).to_be_checked()
        page.evaluate("window.undoQuota()")
        assert head(page)["sequence"] == finished["sequence"] + 1
        page.keyboard.press("Escape")

        uncertain = prepare_lab(page, account, "Confirmação persistida sem resposta")
        hide_committed_receipt(page)
        authorize(uncertain)
        expect(uncertain.get_by_role("alert")).to_contain_text("ainda precisa ser conferida")
        expect(button(uncertain, "Preparar impacto financeiro")).to_be_disabled()
        page.evaluate("window.undoDisconnect()")
        pending = head(page)
        assert pending["sequence"] == finished["sequence"] + 2
        button(uncertain, "Reabrir para conferir o recibo").click()
        expect(page.get_by_text("A última operação foi confirmada", exact=False)).to_be_visible()
        assert head(page) == pending
        assert len([row for row in pending["state"]["entryLedger"]["operations"]
                    if row["description"] == "Confirmação persistida sem resposta"]) == 1
        partial_rows = csv_payload(account, [("2026-11-21", "Seleção parcial A", "-140,07"),
                                            ("2026-11-22", "Seleção parcial B", "-150,08")])
        for label in ("Seleção parcial A", "Seleção parcial B"):
            partial_import = open_importer(page)
            read(partial_import, partial_rows)
            edit(partial_import, label)
            partial_import.get_by_label("Conferi as informações desta linha").check()
            button(partial_import, "Salvar revisão").click()
            prepare(partial_import)
            authorize(partial_import)
            expect(partial_import.get_by_role("heading", name="Importação confirmada")).to_be_visible()
            button(partial_import, "Voltar aos Lançamentos").click()
        partial_final = head(page)
        assert partial_final["sequence"] == pending["sequence"] + 2
        selected_rows = [row for row in partial_final["state"]["entryLedger"]["operations"]
                         if row["description"].startswith("Seleção parcial")]
        assert [(row["description"], row["amountCents"]) for row in selected_rows] == [
            ("Seleção parcial A", 14007), ("Seleção parcial B", 15008)]
    print("Recibo, IDs e centavos persistidos; atualização da tela, duplicidade, conflito, quota, resultado incerto e isolamento OK", flush=True)


def test_reversal(browser, origin, initialize=None):
    with synthetic_context(browser, laboratory=True) as context:
        page = tab(context, origin)
        if initialize:
            initialize(page)
        page.evaluate("key => localStorage.setItem(key,'true')", LAB_PREFIX + "finly-importer-skip-guide")
        initial = head(page)
        account = next(item["name"] for item in initial["state"]["entryLedger"]["accounts"]
                       if item["type"] != "credit_card" and not item["archived"])
        imported = prepare_lab(page, account, "Despesa sintética reversível")
        authorize(imported)
        expect(imported.get_by_role("heading", name="Importação confirmada")).to_be_visible()
        button(imported, "Voltar aos Lançamentos").click()
        committed = head(page)
        batch = committed["state"]["importHistory"]["batches"][0]

        def preview(tab):
            history = settings_dialog(tab, origin, "Histórico de importações")
            button(history, "Detalhes da sessão " + batch["id"]).click()
            button(history, "Preparar reversão").click()
            expect(history.get_by_role("heading", name="Impacto de desfazer a importação")).to_be_visible()
            expect(button(history, "Confirmar reversão")).to_be_disabled()
            expect(history.get_by_role("region", name="Impacto anual").get_by_text("−R$ 12,34", exact=True)).to_be_visible()
            history.get_by_label("Autorizo desfazer esta importação").check()
            return history

        first = preview(page)
        page.evaluate("""() => {
            const add = IDBObjectStore.prototype.add;
            IDBObjectStore.prototype.add = function (...args) {
                if (this.name === 'operations' && this.transaction.db.name.endsWith(':finly-financial-state'))
                    throw new DOMException('Quota sintética', 'QuotaExceededError');
                return add.apply(this, args);
            };
            window.undoQuota = () => { IDBObjectStore.prototype.add = add; };
        }""")
        button(first, "Confirmar reversão").click()
        expect(first.get_by_role("alert")).to_contain_text("Espaço insuficiente")
        page.evaluate("window.undoQuota()")
        assert head(page) == committed
        close_dialog(page, first)
        stale = preview(page)
        other = tab(context, origin)
        winner = preview(other)
        button(winner, "Confirmar reversão").click()
        expect(winner.get_by_role("status")).to_contain_text("Importação desfeita")
        button(stale, "Confirmar reversão").click()
        expect(stale.get_by_role("alert")).to_contain_text("mudou desde a prévia")
        reversed = head(page)
        assert reversed["sequence"] == committed["sequence"] + 1
        assert reversed["state"]["entryLedger"] == initial["state"]["entryLedger"]
        assert reversed["state"]["importHistory"]["batches"][0]["reversedAt"]
        winner.get_by_label("Situação").select_option("reversed")
        expect(winner.get_by_role("cell", name="Desfeita")).to_be_visible()
        close_dialog(other, winner)
        other.goto(origin + "/#/lancamentos?competencia=2026-11")
        reread = prepare_lab(other, account, "Despesa sintética reversível")
        authorize(reread)
        expect(reread.get_by_role("heading", name="Importação confirmada")).to_be_visible()
        final = head(other)
        rows = [row for row in final["state"]["entryLedger"]["operations"] if row["description"] == "Despesa sintética reversível"]
        assert len(rows) == 1 and rows[0]["amountCents"] == 1234 and rows[0]["period"] == "2026-11"
        button(reread, "Voltar aos Lançamentos").click()
        batch = final["state"]["importHistory"]["batches"][-1]
        uncertain = preview(other)
        hide_committed_receipt(other)
        button(uncertain, "Confirmar reversão").click()
        expect(uncertain.get_by_role("alert")).to_contain_text("ainda precisa ser conferida")
        expect(button(uncertain, "Preparar reversão")).to_be_disabled()
        other.evaluate("window.undoDisconnect()")
        pending = head(other)
        assert pending["sequence"] == final["sequence"] + 1
        assert pending["state"]["entryLedger"] == initial["state"]["entryLedger"]
        button(uncertain, "Reabrir para conferir a gravação").click()
        expect(other.get_by_text("A última operação foi confirmada", exact=False)).to_be_visible()
        assert head(other) == pending
    print("Reversão por recibo, quota, conflito, recuperação sem repetição, preservação e reimportação com 1.234 centavos OK", flush=True)


def test_mixed_commit(browser, origin):
    with synthetic_context(browser, viewport={"width": 1440, "height": 900}) as context:
        page = tab(context, origin)
        page.evaluate("key => localStorage.setItem(key,'true')", GUIDE)
        initial = head(page)
        account = next(item for item in initial["state"]["entryLedger"]["accounts"]
                       if item["type"] != "credit_card" and not item["archived"])
        files = json.loads(subprocess.check_output(["node", "--input-type=module", "-e",
            "import {financialImportFiles} from './tests/fixtures/importer.mjs';"
            "console.log(JSON.stringify(financialImportFiles(process.argv[1]).map(([name, data]) => [name, Array.from(data)])));",
            account["name"]], cwd=ROOT, text=True))
        dialog = open_importer(page)
        read(dialog, [{"name": name, "mimeType": "application/octet-stream", "buffer": bytes(data)} for name, data in files])
        expect(dialog.get_by_text("5 candidatos reconhecidos")).to_be_visible()
        dialog.get_by_text("Mais filtros", exact=True).click()
        dialog.get_by_label("Arquivo", exact=True).select_option("4")
        dialog.get_by_role("button", name="Revisar candidato", exact=False).click()
        dialog.get_by_label("Conta", exact=True).select_option(account["id"])
        dialog.get_by_label("Situação", exact=True).select_option("settled")
        select_date(dialog.get_by_label("Data efetiva da liquidação", exact=True), "2024-01-04")
        dialog.get_by_label("Conferi as informações desta linha").check()
        button(dialog, "Salvar revisão").click()
        for label in ("Revisão XLSX janeiro", "Revisão XLSX fevereiro", "Revisão XLS março", "Revisão CSV novembro"):
            edit(dialog, label)
            dialog.get_by_label("Conferi as informações desta linha").check()
            button(dialog, "Salvar revisão").click()
        prepare(dialog)
        expect(dialog.get_by_text("5 selecionado(s) · 5 apto(s) · 0 impedimento(s)")).to_be_visible()
        screenshot(page, "impacto-lote-misto")
        authorize(dialog)
        expect(dialog.get_by_role("heading", name="Importação confirmada")).to_be_visible()
        expect(dialog.get_by_text("5 linha(s) importada(s)")).to_be_visible()
        after = head(page)
        assert after["sequence"] == initial["sequence"] + 1
        old_ids = {row["id"] for row in initial["state"]["entryLedger"]["operations"]}
        rows = [row for row in after["state"]["entryLedger"]["operations"] if row["id"] not in old_ids]
        assert sorted((row["period"], row["amountCents"]) for row in rows) == [
            ("2024-01", 1050), ("2025-01", 1234), ("2025-02", 2345), ("2026-03", 3456), ("2026-11", 4567)]
        assert len({row["id"] for row in rows}) == 5
        assert after["state"]["importHistory"]["batches"][-1]["proof"]["files"] == 4
    print("Lote misto XLSX, XLS, CSV e OFX confirmou 5 operações em 5 meses e 12.652 centavos", flush=True)


def test_performance(browser, origin):
    data = []
    counts = tuple(int(value) for value in os.environ.get("FINLY_IMPORTER_PERFORMANCE_COUNTS", "100,1000,10000,40000").split(","))
    for count in counts:
        with synthetic_context(browser, viewport={"width": 1440, "height": 900}) as context:
            page = tab(context, origin)
            account = next(row["name"] for row in json.loads(page.evaluate("localStorage.getItem('finly-v2')"))["entryLedger"]["accounts"]
                           if not row["archived"] and row["type"] != "credit_card")
            page.evaluate("key => localStorage.setItem(key,'true')", GUIDE)
            start = perf_counter()
            dialog = open_importer(page)
            expect(dialog.get_by_role("heading", name="Selecionar arquivos")).to_be_visible()
            opened = perf_counter()
            # Eight columns with a registered account make the rows eligible, as in a real statement.
            payload = csv_payload(account, [("2025-01-10", f"Documento sintético {row:05d}", "-12,34") for row in range(count)], "lote.csv")
            dialog.locator("input[type=file]").set_input_files(payload)
            start_processing = perf_counter()
            page.evaluate("""() => {
                const Original = window.Worker;
                window.importTiming = [];
                window.Worker = class extends Original {
                    constructor(...args) {
                        super(...args);
                        const start = performance.now();
                        this.addEventListener('message', ({data}) => {
                            if (data.stage === 'done' || data.type === 'result')
                                window.importTiming.push([data.stage === 'done' ? 'ler' : 'interpretar', performance.now() - start]);
                        });
                    }
                };
            }""")
            button(dialog, "Ler arquivos").click()
            expect(dialog.get_by_role("heading", name="Revisão dos candidatos")).to_be_visible(timeout=35000)
            expect(dialog.get_by_role("row")).to_have_count(26)
            interpreted = perf_counter()
            devtools = context.new_cdp_session(page)
            heap = round(devtools.send("Runtime.getHeapUsage")["usedSize"] / 1048576, 1)
            devtools.detach()
            expect(dialog.get_by_text(f"{count} candidatos reconhecidos", exact=True)).to_be_visible()
            search = dialog.get_by_label("Buscar por descrição")
            search.fill(f"{count - 1:05d}")
            expect(dialog.get_by_role("row")).to_have_count(2)
            searched = perf_counter()
            button(dialog, "Limpar filtros").click()
            dialog.get_by_label("Ano", exact=True).select_option("2025")
            expect(dialog.get_by_role("row")).to_have_count(26)
            filtered = perf_counter()
            automatic = dialog.get_by_label("Selecionar aptos automaticamente")
            if automatic.count():
                automatic.uncheck()
            button(dialog, "Selecionar registros filtrados").click()
            expect(dialog.get_by_role("status").filter(has_text=f"{count} selecionado(s)")).to_be_visible()
            selected = perf_counter()
            edit(dialog, "Documento sintético 00000")
            expect(dialog.get_by_label("Descrição", exact=True)).to_have_value("Documento sintético 00000")
            button(dialog, "Voltar à lista").click()
            edited = perf_counter()
            prepare(dialog)
            prepared = perf_counter()
            assert dialog.get_by_role("row").count() <= 26
            expect(dialog.get_by_text(f"{count} selecionado(s) · {count} apto(s) · 0 impedimento(s)")).to_be_visible()
            worker = {step: round(ms) for step, ms in page.evaluate("window.importTiming")}
            data.append({"candidatos": count, "heapRevisaoMiB": heap, "abrir": round((opened-start)*1000), **worker,
                         "ler_interpretar_renderizar": round((interpreted-start_processing)*1000),
                         "buscar": round((searched-interpreted)*1000), "filtrar": round((filtered-searched)*1000),
                         "selecionar": round((selected-filtered)*1000), "editar": round((edited-selected)*1000),
                         "preparar": round((prepared-edited)*1000)})
    print("Medições Chromium (ms)", json.dumps(data, ensure_ascii=False), flush=True)


def test_guided_corrections(browser, origin):
    with synthetic_context(browser, viewport={"width": 390, "height": 844}) as context:
        page = tab(context, origin)
        initial = head(page) if LAB else page.evaluate("localStorage.getItem('finly-v2')")
        page.evaluate("key => localStorage.setItem(key,'true')", GUIDE)
        dialog = open_importer(page)
        header = "Data;Descrição;Valor;Tipo;Conta;Moeda;Status;Categoria"
        rows = [f"2026-11-20;Despesa sintética {n:03};-12,34;Despesa;Conta ainda não cadastrada;BRL;Liquidada;Categoria não cadastrada"
                for n in range(1, 115)]
        read(dialog, {"name": "revisao.csv", "mimeType": "text/csv", "buffer": ("\n".join([header, *rows])).encode()})
        expect(dialog.get_by_text("114 candidatos reconhecidos", exact=True)).to_be_visible()
        dialog.get_by_text("Inconsistências e avisos", exact=False).click()
        problems = dialog.get_by_label("Problema", exact=True)
        problems.select_option(label="Impedimento · Escolha uma conta de caixa ativa. (114)")
        issue = dialog.locator('.importer-issue[data-severity="blocked"]')
        button(issue, "Próxima").click()
        expect(issue.get_by_text("Página 2 de 5")).to_be_visible()
        issue.get_by_role("listitem").first.get_by_role("button").click()
        expect(dialog.get_by_label("Descrição", exact=True)).to_have_value("Despesa sintética 026")
        account = dialog.get_by_label("Conta", exact=True)
        settlement = button(dialog, "Data efetiva da liquidação")
        expect(account).to_have_attribute("aria-invalid", "true")
        expect(settlement).to_have_attribute("aria-invalid", "true")
        theme = page.locator("html").get_attribute("data-theme")
        for name in ("graphite", "dark", "light"):
            page.locator("html").evaluate("(root, name) => root.dataset.theme = name", name)
            assert account.evaluate("""field => {
              const sample = document.createElement('span');
              sample.style.color = 'var(--destructive)';
              field.parentElement.append(sample);
              const matches = getComputedStyle(sample).color === getComputedStyle(field).borderTopColor;
              sample.remove();
              return matches && document.documentElement.scrollWidth <= innerWidth;
            }""")
        page.locator("html").evaluate("(root, name) => root.dataset.theme = name", theme)
        screenshot(page, "revisao-pendencias-mobile")
        dialog.get_by_label("Descrição", exact=True).fill("Despesa corrigida")
        copy = button(dialog, "Copiar data da operação para a liquidação")
        page.once("dialog", lambda prompt: prompt.dismiss())
        copy.click()
        expect(settlement).to_have_attribute("aria-invalid", "true")
        page.once("dialog", lambda prompt: prompt.accept())
        copy.click()
        expect(settlement).to_contain_text("20/11/2026")
        expect(settlement).not_to_have_attribute("aria-invalid", "true")
        expect(copy).to_have_count(0)
        category = dialog.get_by_label("Categoria", exact=True)
        if LAB:
            button(dialog, "Cadastrar conta").click()
            expect(dialog.get_by_label("Nome da conta")).to_be_focused()
            dialog.get_by_label("Nome da conta").fill("Conta sintética criada")
            button(dialog, "Adicionar conta").click()
            expect(dialog.get_by_role("heading", name="Nova conta", exact=True)).to_have_count(0)
            expect(account.locator("option:checked")).to_have_text("Conta sintética criada")
            expect(account).not_to_have_attribute("aria-invalid", "true")
            button(dialog, "Cadastrar categoria").click()
            dialog.get_by_label("Nova categoria", exact=True).fill("Categoria sintética criada")
            button(dialog, "Adicionar categoria").click()
            expect(category.locator("option:checked")).to_have_text("Categoria sintética criada")
            catalog = head(page)
            assert catalog["sequence"] == initial["sequence"] + 2
            assert catalog["state"]["entryLedger"]["operations"] == initial["state"]["entryLedger"]["operations"]
        else:
            expect(button(dialog, "Cadastrar conta")).to_have_count(0)
            expect(button(dialog, "Cadastrar categoria")).to_have_count(0)
            account.select_option(label="Conta sintética A")
            category.select_option("none")
        expect(dialog.get_by_label("Descrição", exact=True)).to_have_value("Despesa corrigida")
        expect(settlement).to_contain_text("20/11/2026")
        expect(dialog.get_by_text("Informe a data efetiva da liquidação.", exact=True)).to_have_count(0)
        screenshot(page, "revisao-assistida-mobile")
        dialog.get_by_label("Conferi as informações desta linha").check()
        button(dialog, "Salvar revisão").click()
        expect(dialog.get_by_text("Despesa corrigida", exact=True)).to_be_visible()
        prepare(dialog)
        expect(dialog.get_by_text("1 selecionado(s) · 1 apto(s) · 0 impedimento(s)")).to_be_visible()
        if LAB:
            authorize(dialog)
            expect(dialog.get_by_role("heading", name="Importação confirmada")).to_be_visible()
            final = head(page)
            assert final["sequence"] == catalog["sequence"] + 1
            ledger = final["state"]["entryLedger"]
            posted = [item for item in ledger["operations"] if item["description"] == "Despesa corrigida"]
            assert len(posted) == 1 and posted[0]["amountCents"] == 1234
            assert [item["date"] for item in ledger["settlements"] if item["operationId"] == posted[0]["id"]] == ["2026-11-20"]
        else:
            expect(button(dialog, "Confirmar importação")).to_be_disabled()
            assert page.evaluate("localStorage.getItem('finly-v2')") == initial
    print("Revisão de 114 linhas, campos revalidados e liquidação explícita conferidas.", flush=True)


def test_bulk_review(browser, origin):
    with synthetic_context(browser, viewport={"width": 390, "height": 844}) as context:
        page = tab(context, origin)
        initial = head(page) if LAB else page.evaluate("localStorage.getItem('finly-v2')")
        ledger = initial["state"]["entryLedger"] if LAB else json.loads(initial)["entryLedger"]
        accounts = [item for item in ledger["accounts"] if item["type"] != "credit_card" and not item["archived"]]
        first, second = accounts[:2]
        page.evaluate("key => localStorage.setItem(key,'true')", GUIDE)
        dialog = open_importer(page)
        rows = [("2026-11-20", f"Despesa coletiva {n:03}", "-12,34") for n in range(1, 115)]
        read(dialog, csv_payload("", rows, "edicao-coletiva.csv"))
        expect(dialog.get_by_text("114 candidatos reconhecidos", exact=True)).to_be_visible()

        edit(dialog, "Despesa coletiva 001")
        dialog.get_by_label("Conta", exact=True).select_option(second["id"])
        dialog.get_by_label("Descrição", exact=True).fill("Correção manual preservada")
        dialog.get_by_label("Conferi as informações desta linha").check()
        button(dialog, "Salvar revisão").click()

        button(dialog, "Configurar por origem").click()
        expect(dialog.get_by_label("Arquivo, planilha ou região")).to_have_count(0)
        expect(dialog.get_by_role("region", name="Edição em massa").get_by_text("edicao-coletiva.csv", exact=True)).to_be_visible()
        dialog.get_by_label("Conta para todas as linhas").select_option(first["id"])
        button(dialog, "Revisar edição coletiva").click()
        preview = dialog.get_by_role("region", name="Prévia da edição coletiva")
        expect(preview).to_contain_text("113 alterado(s) · 1 preservado(s) · 0 ignorado(s)")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        screenshot(page, "edicao-coletiva-mobile")
        button(dialog, "Cancelar edição coletiva").click()
        expect(button(dialog, "Configurar por origem")).to_be_focused()

        dialog.get_by_text("Inconsistências e avisos", exact=False).click()
        problems = dialog.get_by_label("Problema", exact=True)
        problems.select_option(label="Impedimento · Escolha uma conta de caixa ativa. (113)")
        button(dialog, "Editar candidatos deste problema").click()
        dialog.get_by_label("Conta para todas as linhas").select_option(first["id"])
        button(dialog, "Revisar edição coletiva").click()
        expect(preview).to_contain_text("113 alterado(s) · 0 preservado(s) · 0 ignorado(s)")
        button(dialog, "Aplicar ao rascunho").click()
        expect(problems.locator("option").filter(has_text="Escolha uma conta de caixa ativa.")).to_have_count(0)
        button(dialog, "Desfazer última edição coletiva").click()
        expect(problems.locator("option").filter(has_text="Escolha uma conta de caixa ativa. (113)")).to_have_count(1)

        dialog.get_by_label("Buscar por descrição").fill("026")
        expect(dialog.get_by_text("1 no filtro", exact=False)).to_be_visible()
        button(dialog, "Editar resultados do filtro").click()
        expect(dialog.get_by_text("Resultados do filtro", exact=True)).to_be_visible()
        expect(dialog.get_by_text("Resultados do filtro", exact=True).locator("..")).to_contain_text("1 candidato(s)")
        button(dialog, "Cancelar edição coletiva").click()
        expect(dialog.get_by_label("Buscar por descrição")).to_have_value("026")
        button(dialog, "Editar resultados do filtro").click()
        dialog.get_by_label("Conta para todas as linhas").select_option(first["id"])
        button(dialog, "Revisar edição coletiva").click()
        expect(preview).to_contain_text("1 alterado(s) · 0 preservado(s) · 0 ignorado(s)")
        button(dialog, "Aplicar ao rascunho").click()
        expect(dialog.get_by_label("Buscar por descrição")).to_have_value("026")
        button(dialog, "Desfazer última edição coletiva").click()
        expect(dialog.get_by_label("Buscar por descrição")).to_have_value("026")
        button(dialog, "Limpar filtros").click()

        pages = dialog.get_by_role("navigation", name="Páginas dos candidatos")
        button(pages, "Próxima").click()
        dialog.get_by_role("checkbox", name="Selecionar candidato 26", exact=True).check()
        button(dialog, "Editar selecionados").click()
        dialog.get_by_label("Conta para todas as linhas").select_option(first["id"])
        dialog.get_by_label("Conferi as evidências e autorizo marcar como revisadas as linhas elegíveis").check()
        button(dialog, "Revisar edição coletiva").click()
        expect(preview).to_contain_text("1 alterado(s) · 1 preservado(s) · 0 ignorado(s)")
        expect(preview).to_contain_text("1 revisão(ões) confirmável(is) · 0 linha(s) exigem revisão individual")
        button(dialog, "Aplicar ao rascunho").click()
        prepare(dialog)
        expect(dialog.get_by_text("2 selecionado(s) · 2 apto(s) · 0 impedimento(s)")).to_be_visible()
        assert (head(page) if LAB else page.evaluate("localStorage.getItem('finly-v2')")) == initial
        if LAB:
            other = tab(context, origin)
            winner = prepare_lab(other, first["name"], "Escrita concorrente à edição coletiva")
            authorize(winner)
            expect(winner.get_by_role("heading", name="Importação confirmada")).to_be_visible()
            authorize(dialog)
            expect(dialog.get_by_role("alert")).to_contain_text("mudou desde a prévia")
            assert head(page)["sequence"] == initial["sequence"] + 1
            expect(dialog.get_by_role("status").filter(has_text="2 selecionado(s)")).to_be_visible()
        else:
            expect(button(dialog, "Confirmar importação")).to_be_disabled()
    print("Edição coletiva em 114 candidatos, escopos, cancelamento, desfazer, evidências e concorrência OK", flush=True)



BULK_LONG_SOURCE = "Extrato de caixa sintético de operações domésticas com identificação extensa para conferir a quebra de linha"


def bulk_mapping_file():
    lines = [
        "Data;Descrição;Valor;Tipo;Conta;Moeda;Status;Vencimento;Categoria",
        f"2026-11-20;Compra de alimentos;-12,34;Despesa;{BULK_LONG_SOURCE};BRL;Pendente;2026-11-20;Alimentação na origem",
        "2026-11-21;Compra de material;-23,45;Despesa;Caixa de origem B;BRL;Pendente;2026-11-21;Material na origem",
        "2026-11-22;Compra estrangeira;-34,56;Despesa;Caixa de origem B;EUR;Pendente;2026-11-22;Material na origem",
    ]
    return {"name": "associacoes.csv", "mimeType": "text/csv", "buffer": "\n".join(lines).encode()}


def test_multiple_bulk_associations(browser, origin):
    with synthetic_context(browser, viewport={"width": 390, "height": 844}, has_touch=True) as context:
        page = tab(context, origin)
        initial = head(page) if LAB else page.evaluate("localStorage.getItem('finly-v2')")
        ledger = initial["state"]["entryLedger"] if LAB else json.loads(initial)["entryLedger"]
        accounts = [row for row in ledger["accounts"] if not row["archived"] and row["type"] != "credit_card"]
        assert len(accounts) >= 2
        page.evaluate("key => localStorage.setItem(key,'true')", GUIDE)
        dialog = open_importer(page)
        read(dialog, bulk_mapping_file(), automatic=True)
        counts = dialog.get_by_role("status").filter(has_text="com ressalva(s)")
        expect(counts).to_have_text("0 apto(s) · 0 com ressalva(s) · 3 bloqueado(s)")
        button(dialog, "Configurar por origem").tap()
        bulk = dialog.get_by_role("region", name="Edição em massa")
        expect(bulk.get_by_label("Arquivo, planilha ou região")).to_have_count(0)
        expect(bulk.get_by_text("associacoes.csv", exact=True)).to_be_visible()
        for label in ("Cartão na origem", "Moeda padrão", "Situação financeira pendente de revisão", "Regra da data efetiva",
                      "Conferi as evidências e autorizo marcar como revisadas as linhas elegíveis"):
            expect(bulk.get_by_label(label, exact=True)).to_have_count(0)

        # Each value found in the file has its own destination. Choosing two destinations for one value is no longer possible.
        for label in ("Conta na origem", "Adicionar associação de conta", "Escolher identificação"):
            expect(bulk.get_by_label(label, exact=True)).to_have_count(0)
        bulk.get_by_label("Conta · " + BULK_LONG_SOURCE, exact=True).select_option(accounts[0]["id"])
        bulk.get_by_label("Conta · Caixa de origem B", exact=True).select_option(accounts[1]["id"])
        bulk.get_by_label("Categoria · Alimentação na origem", exact=True).select_option("none")
        bulk.get_by_label("Categoria · Material na origem", exact=True).select_option("none")
        preview = bulk.get_by_role("region", name="Prévia da edição coletiva")
        button(bulk, "Revisar edição coletiva").tap()
        expect(preview).to_contain_text("2 alterado(s) · 0 preservado(s) · 1 ignorado(s) por incompatibilidade")
        rule_rows = preview.get_by_role("list", name="Movimentações afetadas por regra").get_by_role("listitem")
        expect(rule_rows).to_have_count(4)
        for name in (BULK_LONG_SOURCE, "Caixa de origem B", "Alimentação na origem", "Material na origem"):
            expect(rule_rows.filter(has_text=name)).to_contain_text("1 movimentação(ões)")
        button(bulk, "Aplicar ao rascunho").tap()
        expect(counts).to_have_text("2 apto(s) · 0 com ressalva(s) · 1 bloqueado(s)")
        button(dialog, "Desfazer última edição coletiva").tap()
        expect(counts).to_have_text("0 apto(s) · 0 com ressalva(s) · 3 bloqueado(s)")

        # Reapply a subset. The other pending lines must stay outside the financial preview.
        button(dialog, "Configurar por origem").tap()
        bulk.get_by_label("Conta · " + BULK_LONG_SOURCE, exact=True).select_option(accounts[0]["id"])
        bulk.get_by_label("Categoria · Alimentação na origem", exact=True).select_option("none")
        button(bulk, "Revisar edição coletiva").tap()
        expect(preview).to_contain_text("1 alterado(s)")
        button(bulk, "Aplicar ao rascunho").tap()
        expect(counts).to_have_text("1 apto(s) · 0 com ressalva(s) · 2 bloqueado(s)")
        prepare(dialog)
        expect(dialog.get_by_text("1 selecionado(s) · 1 apto(s) · 0 impedimento(s)", exact=True)).to_be_visible()
        expect(button(dialog, "Confirmar importação")).to_be_disabled()
        assert (head(page) if LAB else page.evaluate("localStorage.getItem('finly-v2')")) == initial
        if LAB:
            authorize(dialog)
            expect(dialog.get_by_role("heading", name="Importação confirmada")).to_be_visible()
            final = head(page)
            assert final["sequence"] == initial["sequence"] + 1
            created = final["state"]["entryLedger"]["operations"][len(ledger["operations"]):]
            assert [(row["description"], row["amountCents"], row["accountId"]) for row in created] == [
                ("Compra de alimentos", 1234, accounts[0]["id"]),
            ]
    print("Associações por valor da planilha, quatro contagens, desfazer e importação parcial conferidos.", flush=True)


def test_bulk_select_layout(browser, origin):
    for theme, label in (("graphite", "Dark Aurora"), ("dark", "Escuro Padrão"), ("light", "Claro")):
        for width, height in ((1440, 900), (390, 844)):
            with synthetic_context(browser, viewport={"width": width, "height": height}, has_touch=width == 390) as context:
                page = tab(context, origin, "configuracoes/aparencia")
                button(page, label).click()
                page.goto(origin + "/#/lancamentos?competencia=2026-11")
                expect(page.locator("html")).to_have_attribute("data-theme", theme)
                page.evaluate("key => localStorage.setItem(key,'true')", GUIDE)
                dialog = open_importer(page)
                second = csv_payload("Outra origem", [("2026-11-24", "Outra compra", "-9,00")], "outra-tabela.csv")
                read(dialog, [bulk_mapping_file(), second], automatic=True)
                expect(dialog.get_by_role("status").filter(has_text="com ressalva(s)")).to_be_visible()
                button(dialog, "Configurar por origem").click()
                bulk = dialog.get_by_role("region", name="Edição em massa")
                source = bulk.get_by_label("Arquivo, planilha ou região", exact=True)
                expect(source.locator("option")).to_have_count(3)
                expect(source).to_have_value("")
                source.select_option(label="associacoes.csv · 3 candidato(s)")
                field = bulk.get_by_label("Conta · " + BULK_LONG_SOURCE, exact=True)
                field.focus()
                shown = bulk.locator("p").filter(has_text=BULK_LONG_SOURCE)
                expect(shown).to_be_visible()
                assert shown.evaluate("(element) => element.scrollWidth <= element.clientWidth && element.clientHeight > 40")
                assert dialog.evaluate("(element) => element.scrollWidth <= element.clientWidth")
                page.evaluate((ROOT / "node_modules/axe-core/axe.min.js").read_text(encoding="utf-8"))
                issues = bulk.evaluate("""async el => (await axe.run(el, {runOnly: {type: 'tag',
                    values: ['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})).violations.map(item => item.id)""")
                assert not issues, (theme, width, issues)
                screenshot(page, f"associacoes-{theme}-{width}")
    print("Controles com texto extenso, teclado e axe nos três temas em 1440 e 390 px OK.", flush=True)


def test_bulk_volumes(browser, origin):
    for count in (1000, 10000):
        with synthetic_context(browser) as context:
            page = tab(context, origin)
            initial = page.evaluate("localStorage.getItem('finly-v2')")
            account = json.loads(initial)["entryLedger"]["accounts"][0]["id"]
            page.evaluate("key => localStorage.setItem(key,'true')", GUIDE)
            dialog = open_importer(page)
            rows = [("2026-11-20", f"{'Lote A' if i % 2 == 0 else 'Lote B'} {i:05}", "-12,34")
                    for i in range(count)]
            read(dialog, csv_payload("", rows, f"lote-{count}.csv"))
            expect(dialog.get_by_text(f"{count} candidatos reconhecidos", exact=True)).to_be_visible()
            dialog.get_by_label("Buscar por descrição").fill("lote a")
            expect(dialog.get_by_text(f"{count // 2} no filtro", exact=False)).to_be_visible()
            pages = dialog.get_by_role("navigation", name="Páginas dos candidatos")
            button(pages, "Próxima").click()
            expect(pages.get_by_text(f"Página 2 de {count // 50}", exact=True)).to_be_visible()
            button(dialog, "Editar resultados do filtro").click()
            dialog.get_by_label("Conta para todas as linhas").select_option(account)
            start = perf_counter()
            button(dialog, "Revisar edição coletiva").click()
            preview = dialog.get_by_role("region", name="Prévia da edição coletiva")
            expect(preview).to_contain_text(f"{count // 2} alterado(s) · 0 preservado(s) · 0 ignorado(s)")
            finished = perf_counter()
            button(dialog, "Aplicar ao rascunho").click()
            expect(dialog.get_by_label("Buscar por descrição")).to_have_value("lote a")
            expect(pages.get_by_text(f"Página 2 de {count // 50}", exact=True)).to_be_visible()
            button(dialog, "Desfazer última edição coletiva").click()
            expect(dialog.get_by_text(f"{count // 2} linha(s) restaurada(s).", exact=False)).to_be_visible()
            assert page.evaluate("localStorage.getItem('finly-v2')") == initial
            print(f"{count} candidatos no Chromium; prévia de {count // 2} alterações em {round((finished - start) * 1000)} ms.", flush=True)


def test_automation(browser, origin):
    with synthetic_context(browser, viewport={"width": 390, "height": 844}) as context:
        page = tab(context, origin)
        initial = head(page) if LAB else page.evaluate("localStorage.getItem('finly-v2')")
        ledger = initial["state"]["entryLedger"] if LAB else json.loads(initial)["entryLedger"]
        account = next(row["name"] for row in ledger["accounts"] if not row["archived"] and row["type"] != "credit_card")
        card = next(row for row in ledger["cards"] if row.get("closingDay") and row.get("dueDay") and not row.get("archived"))
        period = "2024-03" if card["dueDay"] <= card["closingDay"] else "2024-02"
        page.evaluate("key => localStorage.setItem(key,'true')", GUIDE)
        dialog = open_importer(page)
        text = "\n".join([
            "Data da transação;Histórico do lançamento;Valor;Tipo;Conta;Moeda;Situação financeira;Data efetiva da liquidação;Cartão;Mês da fatura",
            f"2024-02-01;Despesa com liquidação comprovada;-12,34;Despesa;{account};BRL;;2024-02-04;;",
            f"2024-02-01;Compra comprovada;-25,01;Compra no cartão;;BRL;Confirmada;;{card['name']};{period}",
            f"2024-02-01;Compra ainda ambígua;-13,78;Compra no cartão;;BRL;Pendente;;{card['name']};{period}",
        ])
        read(dialog, {"name": "automacao.csv", "mimeType": "text/csv", "buffer": text.encode()})
        rows = dialog.get_by_role("row")
        expect(rows.filter(has_text="Despesa com liquidação comprovada")).to_contain_text("Liquidada")
        expect(rows.filter(has_text="Compra comprovada")).to_contain_text("Compra confirmada")
        expect(rows.filter(has_text="Compra ainda ambígua")).not_to_contain_text("Compra prevista")

        dialog.get_by_text("Mapeamento de tabelas", exact=True).click()
        button(dialog, "Revisar mapeamento").first.click()
        dialog.get_by_text("Modelos de importação", exact=True).click()
        dialog.get_by_label("Nome do novo modelo").fill("Modelo de teste da automação")
        button(dialog, "Salvar como modelo").click()
        expect(dialog.get_by_text("1 modelo(s) compatível(is) com esta tabela.", exact=True)).to_be_visible()
        button(dialog, "Voltar à revisão").click()

        button(dialog, "Editar resultados do filtro").click()
        dialog.get_by_label("Conferi as evidências e autorizo marcar como revisadas as linhas elegíveis").check()
        button(dialog, "Revisar edição coletiva").click()
        preview = dialog.get_by_role("region", name="Prévia da edição coletiva")
        expect(preview).to_contain_text("2 revisão(ões) confirmável(is) · 1 linha(s) exigem revisão individual")
        button(dialog, "Aplicar ao rascunho").click()
        button(dialog, "Selecionar aptos do filtro").click()
        expect(dialog.get_by_text("2 selecionado(s) · 3 no filtro", exact=True)).to_be_visible()
        prepare(dialog)
        expect(dialog.get_by_text("2 selecionado(s) · 2 apto(s) · 0 impedimento(s)", exact=True)).to_be_visible()
        assert (head(page) if LAB else page.evaluate("localStorage.getItem('finly-v2')")) == initial
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        screenshot(page, "automacao-previa-mobile")
        if LAB:
            authorize(dialog)
            expect(dialog.get_by_role("heading", name="Importação confirmada")).to_be_visible()
            final = head(page)
            assert final["sequence"] == initial["sequence"] + 1
            ops = final["state"]["entryLedger"]["operations"]
            purchase = next(row for row in ops if row["description"] == "Compra comprovada")
            assert purchase["type"] == "card" and purchase["confirmed"] and purchase["amountCents"] == 2501
            settlements = final["state"]["entryLedger"]["settlements"]
            expense = next(row for row in ops if row["description"] == "Despesa com liquidação comprovada")
            assert [(row["amountCents"], row["date"]) for row in settlements
                    if row["operationId"] == expense["id"]] == [(1234, "2024-02-04")]
            assert not any(row["operationId"] == purchase["id"] for row in settlements)
        else:
            expect(button(dialog, "Confirmar importação")).to_be_disabled()
    print("Reconhecimento de liquidação e compra, modelo compatível e revisão coletiva com exceção OK", flush=True)



def test_bulk_memory(browser, origin):
    with synthetic_context(browser, viewport={"width": 1440, "height": 900}) as context:
        page = tab(context, origin)
        page.evaluate("key => localStorage.setItem(key,'true')", GUIDE)
        prefs = settings_dialog(page, origin, "Modelos e aprendizado")
        prefs.get_by_label("Ativar aprendizado local").check()
        page.keyboard.press("Escape")
        page.goto(origin + "/#/lancamentos?competencia=2026-11")
        initial = page.evaluate("localStorage.getItem('finly-v2')")
        payload = csv_payload("Origem de caixa fictícia", [("2026-11-21", "Compra de material", "-17,51")])
        key = "finly-importer-preferences"
        dialog = open_importer(page)
        read(dialog, payload, automatic=True)
        expect(dialog.get_by_text("0 apto(s) · 0 com ressalva(s) · 1 bloqueado(s)", exact=True)).to_be_visible()

        for cancelled in [True, False]:
            button(dialog, "Editar resultados do filtro").click()
            dialog.get_by_label("Conta · Origem de caixa fictícia").select_option("cash-a")
            dialog.get_by_label("Memorizar associações identificadas e moeda para origens compatíveis").check()
            button(dialog, "Revisar edição coletiva").click()
            expect(dialog.get_by_role("region", name="Prévia da edição coletiva")).to_contain_text("1 alterado(s)")
            assert page.evaluate("key => JSON.parse(localStorage.getItem(key)).rules", key) == []
            if cancelled:
                button(dialog, "Cancelar edição coletiva").click()
            else:
                button(dialog, "Aplicar ao rascunho").click()
        expect(dialog.get_by_text("Configurações autorizadas salvas para origens compatíveis.", exact=False)).to_be_visible()
        rules = page.evaluate("key => JSON.parse(localStorage.getItem(key)).rules", key)
        assert len(rules) == 1 and rules[0]["defaults"] == {"accountId": "cash-a"}
        assert "Origem de caixa fictícia" not in json.dumps(rules)
        page.keyboard.press("Escape")
        page.reload()
        dialog = open_importer(page)
        read(dialog, payload, automatic=True)
        expect(dialog.get_by_text("1 apto(s) · 0 com ressalva(s) · 0 bloqueado(s)", exact=True)).to_be_visible()
        expect(dialog.get_by_role("row").filter(has_text="Compra de material").get_by_role("checkbox")).to_be_checked()
        page.keyboard.press("Escape")

        prefs = settings_dialog(page, origin, "Modelos e aprendizado")
        button(prefs, "Editar Configuração coletiva 1").click()
        prefs.get_by_label("Regra ativa").uncheck()
        button(prefs, "Salvar preferências").click()
        expect(prefs.get_by_text("Configuração coletiva 1 · Desativada · Conta")).to_be_visible()
        page.keyboard.press("Escape")
        page.goto(origin + "/#/lancamentos?competencia=2026-11")
        dialog = open_importer(page)
        read(dialog, payload, automatic=True)
        expect(dialog.get_by_text("0 apto(s) · 0 com ressalva(s) · 1 bloqueado(s)", exact=True)).to_be_visible()
        assert page.evaluate("localStorage.getItem('finly-v2')") == initial
    print("Memória coletiva mediante autorização, reabertura, desativação e isolamento financeiro conferidos.", flush=True)


def test_exception_review(browser, origin):
    with synthetic_context(browser, viewport={"width": 390, "height": 844}, has_touch=True) as context:
        page = tab(context, origin)
        initial = head(page) if LAB else page.evaluate("localStorage.getItem('finly-v2')")
        ledger = initial["state"]["entryLedger"] if LAB else json.loads(initial)["entryLedger"]
        account = next(row["name"] for row in ledger["accounts"] if not row["archived"] and row["type"] != "credit_card")
        page.evaluate("key => localStorage.setItem(key,'true')", GUIDE)
        dialog = open_importer(page)
        text = "\n".join([
            "Data;Descrição;Valor;Tipo;Conta;Moeda;Status;Vencimento;Categoria",
            f"2026-11-20;Despesa apta;-12,34;Despesa;{account};BRL;Pendente;2026-11-20;",
            f"2026-11-21;Despesa com ressalva;-23,45;Despesa;{account};BRL;Pendente;2026-11-21;Categoria sem cadastro",
            f"2026-11-22;Despesa em outra moeda;-34,56;Despesa;{account};EUR;Pendente;2026-11-22;",
        ])
        read(dialog, {"name": "excecoes.csv", "mimeType": "text/csv", "buffer": text.encode()}, automatic=True)
        counts = dialog.get_by_role("status").filter(has_text="com ressalva(s)")
        # Simplificação: categoria da planilha sem cadastro não segura a linha; ela entra sem categoria.
        expect(counts).to_have_text("2 apto(s) · 0 com ressalva(s) · 1 bloqueado(s)")
        rows = dialog.get_by_role("row")
        selected = rows.filter(has_text="Despesa apta").get_by_role("checkbox")
        caution = rows.filter(has_text="Despesa com ressalva").get_by_role("checkbox")
        foreign = rows.filter(has_text="Despesa em outra moeda").get_by_role("checkbox")
        expect(selected).to_be_checked()
        expect(caution).to_be_checked()
        expect(foreign).not_to_be_checked()
        expect(dialog.get_by_text("Categorias da planilha que não existem no Finly (opcional)")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        screenshot(page, "revisao-por-excecao-mobile")
        selected.focus()
        page.keyboard.press("Space")
        expect(selected).not_to_be_checked()
        expect(caution).to_be_checked()
        expect(foreign).not_to_be_checked()
        prepare(dialog)
        expect(dialog.get_by_text("1 selecionado(s) · 1 apto(s) · 0 impedimento(s)", exact=True)).to_be_visible()
        expect(button(dialog, "Confirmar importação")).to_be_disabled()
        assert (head(page) if LAB else page.evaluate("localStorage.getItem('finly-v2')")) == initial
        if LAB:
            authorize(dialog)
            expect(dialog.get_by_role("heading", name="Importação confirmada")).to_be_visible()
            current = head(page)
            assert current["sequence"] == initial["sequence"] + 1
            added = current["state"]["entryLedger"]["operations"][len(ledger["operations"]):]
            assert [(row["description"], row["amountCents"]) for row in added] == [("Despesa com ressalva", 2345)]
    print("Revisão por exceção, categoria sem cadastro opcional, exclusão manual e prévia parcial conferidos.", flush=True)


def test_manual_homologation_fixes(browser, origin):
    with synthetic_context(browser, viewport={"width": 390, "height": 844}) as context:
        page = tab(context, origin)
        initial = head(page) if LAB else page.evaluate("localStorage.getItem('finly-v2')")
        ledger = initial["state"]["entryLedger"] if LAB else json.loads(initial)["entryLedger"]
        card = next(row for row in ledger["cards"] if row.get("closingDay") and row.get("dueDay") and not row.get("archived"))
        page.evaluate("key => localStorage.setItem(key,'true')", GUIDE)
        dialog = open_importer(page)
        lines = [
            "Data;Descrição;Valor;Tipo;Conta;Moeda;Status;Forma de pagamento",
            f"2024-02-15;Combustível de teste;-22,10;Despesa;{card['name']};BRL;Pago;Crédito",
            f"2024-02-16;Compra de teste;-32,10;Despesa;{card['name']};BRL;Pendente;Crédito",
            f"2024-02-17;Compra em EUR;-12,10;Despesa;{card['name']};EUR;Pago;Crédito",
        ]
        payload = {"name": "homologacao.csv", "mimeType": "text/csv", "buffer": "\n".join(lines).encode()}
        read(dialog, payload, automatic=True)
        counts = dialog.get_by_role("status").filter(has_text="com ressalva(s)")
        expect(counts).to_have_text("0 apto(s) · 0 com ressalva(s) · 3 bloqueado(s)")
        expect(button(dialog, "Preparar impacto financeiro")).to_be_disabled()
        expect(button(dialog, "Selecionar registros filtrados")).to_be_disabled()
        dialog.get_by_text("Inconsistências e avisos", exact=False).click()
        problems = dialog.get_by_label("Problema", exact=True)
        problems.select_option(label="Impedimento · O arquivo indica moeda incompatível. Inclua somente valores comprovados em reais. (1)")
        expect(dialog.get_by_text("Este impedimento não tem uma ação coletiva aplicável.", exact=False)).to_be_visible()
        expect(button(dialog, "Editar candidatos deste problema")).to_have_count(0)
        option = problems.locator("option").filter(has_text="Impedimento · Confirme a situação da compra no cartão.")
        problems.select_option(option.get_attribute("value"))
        button(dialog, "Editar candidatos deste problema").click()
        bulk = dialog.get_by_role("region", name="Edição em massa")
        expect(bulk.get_by_label("Conta para todas as linhas", exact=True)).to_have_count(0)
        bulk.get_by_label("Situação da compra", exact=True).select_option("true")
        expect(button(bulk, "Revisar edição coletiva")).to_be_disabled()
        bulk.get_by_label("Confirmei a situação indicada", exact=False).check()
        button(bulk, "Revisar edição coletiva").click()
        expect(bulk.get_by_role("region", name="Prévia da edição coletiva")).to_contain_text("Situação da compra · 2 movimentação(ões)")
        button(bulk, "Aplicar ao rascunho").click()
        expect(counts).to_have_text("2 apto(s) · 0 com ressalva(s) · 1 bloqueado(s)")
        prepare(dialog)
        expect(dialog.get_by_text("2 selecionado(s) · 2 apto(s) · 0 impedimento(s)")).to_be_visible()
        expect(dialog.get_by_text("0 transferência(s) · 0 pagamento(s) de fatura · 0 liquidação(ões)")).to_be_visible()
        if LAB:
            authorize(dialog)
            expect(dialog.get_by_role("heading", name="Importação confirmada")).to_be_visible()
            final = head(page)
            assert final["state"]["entryLedger"]["invoicePayments"] == ledger["invoicePayments"]
            assert final["state"]["entryLedger"]["settlements"] == ledger["settlements"]
            button(dialog, "Voltar aos Lançamentos").click()
            repeated = open_importer(page)
            read(repeated, payload, automatic=True)
            expect(repeated.get_by_role("status").filter(has_text="com ressalva(s)")).to_have_text(
                "0 apto(s) · 0 com ressalva(s) · 3 bloqueado(s)")
            expect(repeated.get_by_role("row").get_by_text("Duplicidade comprovada", exact=True)).to_have_count(2)
            expect(button(repeated, "Preparar impacto financeiro")).to_be_disabled()
        else:
            assert page.evaluate("localStorage.getItem('finly-v2')") == initial
    print("Homologação de cartão: impedimento contextual, consentimento, impacto sem quitação e seleção vazia OK.", flush=True)


def test_importer_needs_catalog(browser, origin):
    with synthetic_context(browser) as context:
        page = tab(context, origin)
        page.evaluate("""() => {
            const state = JSON.parse(localStorage.getItem("finly-v2"));
            delete state.entryLedger;
            // Um lançamento do formato antigo mantém a preparação protegida (com backup).
            state.transactions = [{ id: "old", description: "Antigo sintético", amountCents: 1000, period: "2026-11",
              legacyKind: "out", accountId: "legacy-cash", category: "", owner: "unknown", status: "planned",
              confirmed: true, note: "" }];
            localStorage.setItem("finly-v2", JSON.stringify(state));
        }""")
        page.reload()
        page.evaluate("key => localStorage.setItem(key,'true')", GUIDE)
        dialog = open_importer(page)
        expect(button(dialog, "Preparar cadastros")).to_be_visible()
        read(dialog, csv_payload("Conta sintética A", [("2026-11-21", "Motor desativado", "-9,00")]), automatic=True)
        expect(button(dialog, "Preparar impacto financeiro")).to_be_disabled()
        expect(dialog.get_by_role("checkbox", name="Selecionar candidato 1")).to_be_disabled()
        button(dialog, "Preparar cadastros").click()
        expect(page.get_by_role("dialog", name="Preparar cadastros")).to_be_visible()
        assert not page.evaluate('JSON.parse(localStorage.getItem("finly-v2")).entryLedger')
    print("Motor desativado: acesso à preparação existente de cadastros, sem ativar nem preparar lote.", flush=True)


def test_investment_review(browser, origin):
    """Aplicação reconhecida; com dois investimentos, "Falta só escolher" pergunta qual, e a prévia mostra Investimentos."""
    with synthetic_context(browser) as context:
        page = tab(context, origin)
        page.evaluate("""() => {
            const state = JSON.parse(localStorage.getItem("finly-v2"));
            const item = (id, name) => ({ id, name, institution: "Banco sintético", product: "cdb", index: { kind: "cdi", percent: 100 },
              startDate: "2026-11-01", liquidity: "diaria", tax: "ir-regressivo", archived: false, movements: [], statements: [] });
            state.investments = { version: 1, items: [item("inv-sint", "CDB sintético"), item("inv-outro", "Outro CDB")] };
            localStorage.setItem("finly-v2", JSON.stringify(state));
        }""")
        page.reload()
        page.evaluate("key => localStorage.setItem(key,'true')", GUIDE)
        dialog = open_importer(page)
        read(dialog, csv_payload("Conta sintética A", [("2026-11-21", "Aplicação CDB", "-300,00")]))
        expect(dialog.get_by_role("row").filter(has_text="Aplicação CDB")).to_contain_text("Aplicação ou resgate")
        edit(dialog, "Aplicação CDB")
        expect(dialog.get_by_label("Investimento", exact=True)).to_be_visible()
        expect(dialog.get_by_label("Aplicação ou resgate", exact=True)).to_have_value("deposit")
        expect(dialog.get_by_label("Situação", exact=True)).to_have_count(0)
        expect(dialog.get_by_text("Escolha o investimento desta aplicação ou resgate.", exact=True)).to_be_visible()
        button(dialog, "Voltar à lista").click()
        quick = dialog.get_by_role("region", name="Escolhas que faltam")
        expect(quick).to_contain_text("Falta só escolher")
        quick.get_by_label("Investimento das aplicações e resgates").select_option("inv-sint")
        expect(quick).to_have_count(0)
        prepare(dialog)
        expect(dialog.get_by_test_id("impact-investments")).to_contain_text("Investimentos: +R$")
        expect(dialog.get_by_test_id("impact-investments")).to_contain_text("300,00")
    print("Investimentos: pergunta em Falta só escolher, sem Conferi por linha; prévia com Investimentos +R$ 300,00.", flush=True)

def test_any_spreadsheet(browser, origin):
    """Planilha sem coluna de tipo e com conta desconhecida: duas perguntas no próprio aviso e tudo fica apto."""
    with synthetic_context(browser) as context:
        page = tab(context, origin)
        page.evaluate("key => localStorage.setItem(key,'true')", GUIDE)
        dialog = open_importer(page)
        text = "\n".join(["Data;Descrição;Valor;Conta",
                          "10/11/2026;Freela sintético;500,00;Conta Nova Sintética",
                          "11/11/2026;Mercado sintético;-80,00;Conta Nova Sintética"])
        read(dialog, {"name": "qualquer.csv", "mimeType": "text/csv", "buffer": text.encode()}, automatic=True)
        quick = dialog.get_by_role("region", name="Escolhas que faltam")
        expect(quick).to_contain_text("O que são as 1 linha(s) de entrada (ex.: Freela sintético)?")
        quick.get_by_label("Tipo das linhas de entrada").select_option("income")
        expect(quick).to_contain_text("Qual conta é “Conta Nova Sintética”? · 2 linha(s)")
        accounts = quick.get_by_label("Conta para Conta Nova Sintética")
        if LAB:
            accounts.select_option(label="Criar conta “Conta Nova Sintética” no Finly")
        else:
            expect(accounts.locator("option", has_text="Criar conta")).to_have_count(0)
            accounts.select_option(index=1)
        expect(quick).to_have_count(0)
        counts = dialog.get_by_role("status").filter(has_text="com ressalva(s)")
        expect(counts).to_have_text("2 apto(s) · 0 com ressalva(s) · 0 bloqueado(s)")
        expect(dialog.get_by_role("row").filter(has_text="Mercado sintético")).to_contain_text("Liquidada")
        if LAB:
            names = [row["name"] for row in head(page)["state"]["entryLedger"]["accounts"]]
            assert "Conta Nova Sintética" in names, names
    print("Qualquer planilha: tipo e conta perguntados no aviso" + (", conta criada ali mesmo" if LAB else "") + "; 2 aptos.", flush=True)

def test_unnamed_account(browser, origin):
    """Linhas sem conta na planilha: no laboratório, a pessoa dá o nome e a conta é criada no próprio aviso."""
    with synthetic_context(browser) as context:
        page = tab(context, origin)
        page.evaluate("key => localStorage.setItem(key,'true')", GUIDE)
        dialog = open_importer(page)
        text = "\n".join(["Data;Descrição;Valor", "10/11/2026;Padaria sintética;-12,00", "11/11/2026;Feira sintética;-30,00"])
        read(dialog, {"name": "sem-conta.csv", "mimeType": "text/csv", "buffer": text.encode()}, automatic=True)
        quick = dialog.get_by_role("region", name="Escolhas que faltam")
        expect(quick).to_contain_text("De qual conta são as linhas sem conta? · 2 linha(s)")
        name = quick.get_by_label("Nome da nova conta")
        if not LAB:
            expect(name).to_have_count(0)
            return
        create = quick.get_by_role("button", name="Criar conta e usar")
        expect(create).to_be_disabled()
        name.fill("Conta Sem Nome Sintética")
        create.click()
        expect(quick).to_have_count(0)
        counts = dialog.get_by_role("status").filter(has_text="com ressalva(s)")
        expect(counts).to_have_text("2 apto(s) · 0 com ressalva(s) · 0 bloqueado(s)")
        names = [row["name"] for row in head(page)["state"]["entryLedger"]["accounts"]]
        assert "Conta Sem Nome Sintética" in names, names
    print("Linhas sem conta: conta criada pelo nome no aviso; 2 aptos.", flush=True)

def main():
    dest = Path(LAB) if LAB else ROOT / "dist"
    with ThreadingHTTPServer(("127.0.0.1", 4174 if LAB else 0), partial(PagesHandler, directory=dest)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as automation:
                chromium = Path("/usr/bin/chromium")
                browser = automation.chromium.launch(executable_path=str(chromium) if chromium.exists() else None)
                origin = "http://127.0.0.1:" + str(server.server_port)
                if LAB:
                    test_manual_homologation_fixes(browser, origin)
                    test_any_spreadsheet(browser, origin)
                    test_unnamed_account(browser, origin)
                    test_exception_review(browser, origin)
                    test_automation(browser, origin)
                    test_bulk_review(browser, origin)
                    test_multiple_bulk_associations(browser, origin)
                    test_guided_corrections(browser, origin)
                    test_commit(browser, origin)
                    test_reversal(browser, origin)
                    test_mixed_commit(browser, origin)
                elif os.environ.get("FINLY_IMPORTER_BULK_VOLUMES"):
                    test_bulk_volumes(browser, origin)
                elif os.environ.get("FINLY_IMPORTER_PERFORMANCE"):
                    test_performance(browser, origin)
                else:
                    test_manual_homologation_fixes(browser, origin)
                    test_importer_needs_catalog(browser, origin)
                    test_investment_review(browser, origin)
                    test_any_spreadsheet(browser, origin)
                    test_unnamed_account(browser, origin)
                    test_exception_review(browser, origin)
                    test_automation(browser, origin)
                    test_bulk_review(browser, origin)
                    test_multiple_bulk_associations(browser, origin)
                    test_guided_corrections(browser, origin)
                    test_review(browser, origin)
                    test_formats_and_cancel(browser, origin)
                    test_financial_review(browser, origin)
                    test_preferences_and_history(browser, origin)
                    test_bulk_memory(browser, origin)
                    test_bulk_select_layout(browser, origin)
                browser.close()
        finally:
            server.shutdown()


if __name__ == "__main__":
    main()
