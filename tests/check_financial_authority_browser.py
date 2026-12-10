"""Chromium integration for the opted-in IndexedDB laboratory, using synthetic records."""
import json
import os
import subprocess
import tempfile
from time import perf_counter
from datetime import datetime, timezone
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from date_picker_helpers import select_date
from pages_headers import PagesHandler

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = "http://127.0.0.1:4174"
PREFIX = "finly-lab-v1:"
KEY = PREFIX + "finly-v2"
DATE = datetime(2026, 11, 25, 12, tzinfo=timezone.utc)


def route(page, screen="lancamentos"):
    page.goto(f"{ORIGIN}/#/{screen}?competencia=2026-11")


def tab(context):
    page = context.new_page()
    page.clock.set_fixed_time(DATE)
    return page


def head(page):
    result = page.evaluate("""name => new Promise((resolve, reject) => {
        const request = indexedDB.open(name, 2);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
            const db = request.result;
            const read = db.transaction('authority').objectStore('authority').get('head');
            read.onerror = () => reject(read.error);
            read.onsuccess = () => { db.close(); resolve(read.result); };
        };
    })""", PREFIX + "finly-financial-state")
    result["state"] = json.loads(result["raw"])
    return result


def expense(page, label, cents):
    page.get_by_role("button", name="Novo lançamento", exact=True).click()
    dialog = page.get_by_role("dialog")
    dialog.get_by_role("tab", name="Despesa", exact=True).click()
    dialog.get_by_label("Descrição", exact=True).fill(label)
    dialog.get_by_label("Valor (R$)", exact=True).fill(str(cents))
    select_date(dialog.get_by_label("Data da operação", exact=True), "2026-11-20")
    return dialog


def confirm_expense(dialog):
    return dialog.get_by_role("button", name="Salvar lançamento", exact=True)


def payment(page):
    card = page.locator(".contract-card").filter(has_text="Contrato sintético com centavos")
    card.get_by_text("Ver parcelas e detalhes", exact=True).click()
    card.get_by_role("button", name="Pagar parcela", exact=True).first.click()
    dialog = page.get_by_role("dialog", name="Registrar pagamento de parcelas")
    select_date(dialog.get_by_label("Data efetiva do pagamento"), "2026-11-20")
    dialog.get_by_label("Conta utilizada").select_option("cash-a")
    dialog.get_by_label("Valor pago da parcela 1", exact=True).fill("1000")
    return dialog


def open_base(context):
    page = tab(context)
    page.goto(ORIGIN + "/build-info.json")
    page.evaluate("""prefix => localStorage.setItem(prefix + 'finly-notifications-v1', '{"onboarded":true}')""", PREFIX)
    return page


def test_seed(browser):
    with browser.new_context(reduced_motion="reduce", locale="pt-BR") as context:
        page = open_base(context)
        page.evaluate("""() => {
            localStorage.setItem('finly-v2', 'pessoal-sintetico');
            localStorage.setItem('saldoclaro-v1', 'legado-sintetico');
        }""")
        peer = tab(context)
        route(page, "porquinho")
        route(peer, "porquinho")
        expect(page.get_by_test_id("pig-item")).to_have_count(3)
        expect(peer.get_by_test_id("pig-item")).to_have_count(3)
        initial = head(page)
        assert initial["sequence"] == 1 and initial["origin"] == "new-installation"
        assert head(peer)["token"] == initial["token"]
        page.reload()
        expect(page.get_by_test_id("pig-item")).to_have_count(3)
        assert head(page) == initial
        assert page.evaluate("key => localStorage.getItem(key)", KEY) is None
        assert page.evaluate("key => localStorage.getItem(key)", PREFIX + "seed-initialized-v1") == "1"
        assert page.evaluate("localStorage.getItem('finly-v2')") == "pessoal-sintetico"
        assert page.evaluate("localStorage.getItem('saldoclaro-v1')") == "legado-sintetico"
        for width, height in ((1440, 900), (390, 844)):
            page.set_viewport_size({"width": width, "height": height})
            for label, theme in (("Graphite Green", "graphite"), ("Escuro Padrão", "dark"), ("Claro", "light")):
                route(page, "configuracoes/aparencia")
                page.get_by_role("button", name=label, exact=True).click()
                expect(page.locator("html")).to_have_attribute("data-theme", theme)
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert head(page) == initial
    print("Seed transacional único, reabertura e isolamento OK", flush=True)


def test_unavailable_authority(browser):
    with browser.new_context(reduced_motion="reduce", locale="pt-BR") as context:
        page = open_base(context)
        page.add_init_script("""IDBFactory.prototype.open = () => {
            throw new DOMException('Banco indisponível no teste', 'SecurityError');
        };""")
        route(page)
        expect(page.get_by_role("alert")).to_contain_text("O IndexedDB está indisponível")
        assert page.evaluate("key => localStorage.getItem(key)", KEY) is None
        assert page.evaluate("key => localStorage.getItem(key)", PREFIX + "seed-initialized-v1") is None
    print("IndexedDB indisponível: nenhuma inicialização ou gravação de fallback", flush=True)


def test_adoption_and_writes(browser):
    raw = subprocess.check_output(
        ["node", "--input-type=module", "-e",
         "import {syntheticCreditState} from './tests/fixtures/credit-ledger.mjs';"
         "const s=syntheticCreditState();s.experimentalProfile='finly-lab-v1';console.log(JSON.stringify(s))"],
        cwd=ROOT, text=True,
    ).strip()
    with browser.new_context(reduced_motion="reduce", locale="pt-BR") as context:
        page = open_base(context)
        raw = page.evaluate("""async ([key, raw, prefix]) => {
            const state = JSON.parse(raw);
            const blob = new Blob(["%PDF-1.4\\nDado sintético\\n%%EOF\\n"], { type: 'application/pdf' });
            const sha = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
            const hash = Array.from(new Uint8Array(sha), byte => byte.toString(16).padStart(2, '0')).join('');
            state.receipts = [{ id: 'comprovante-de-origem', name: 'origem.pdf', mime: blob.type,
                size: blob.size, sha256: hash, target: { kind: 'operation', id: 'e' } }];
            await new Promise((resolve, reject) => {
                const open = indexedDB.open(prefix + 'finly-receipts', 1);
                open.onupgradeneeded = () => {
                    open.result.createObjectStore('files', { keyPath: 'hash' });
                    open.result.createObjectStore('journal', { keyPath: 'id' });
                };
                open.onerror = () => reject(open.error);
                open.onsuccess = () => {
                    const db = open.result;
                    const tx = db.transaction('files', 'readwrite');
                    tx.objectStore('files').add({ hash, blob });
                    tx.onabort = () => { db.close(); reject(tx.error); };
                    tx.oncomplete = () => { db.close(); resolve(); };
                };
            });
            const serialized = JSON.stringify(state);
            localStorage.setItem(key, serialized);
            return serialized;
        }""", [KEY, raw, PREFIX])
        route(page)
        expect(page.get_by_role("heading", name="Migração do laboratório para IndexedDB")).to_be_visible()
        with page.expect_download() as download:
            page.get_by_role("button", name="Gerar backup da origem").click()
        page.locator("input[type=file]").set_input_files({
            "name": "origem.zip", "mimeType": "application/zip", "buffer": download.value.path().read_bytes(),
        })
        page.get_by_role("button", name="Verificar backup").click()
        expect(page.get_by_text("Backup equivalente à origem")).to_be_visible()
        page.get_by_label("Guardei a cópia verificada").check()
        page.get_by_label("Encerrei as outras abas").check()
        page.get_by_role("button", name="Confirmar migração").click()
        expect(page.get_by_role("heading", name="Lançamentos", exact=True)).to_be_visible()
        initial = head(page)
        assert initial["sequence"] == 1 and initial["state"] == json.loads(raw)
        assert initial["state"]["receipts"][0]["id"] == "comprovante-de-origem"
        assert page.evaluate("key => localStorage.getItem(key)", KEY) == raw
        print("Adoção explícita, ZIP equivalente, comprovante e conteúdo v2 preservados OK", flush=True)

        peer = tab(context)
        route(peer, "parcelas")
        observer = tab(context)
        observer.add_init_script("window.BroadcastChannel = undefined;")
        route(observer)
        expect(observer.get_by_role("heading", name="Lançamentos", exact=True)).to_be_visible()
        pay = payment(peer)
        manual = expense(page, "Concorrência manual", 12345)
        start = perf_counter()
        pay.get_by_role("button", name="Confirmar pagamento").click()
        expect(pay).to_be_hidden()
        paid_after = (perf_counter() - start) * 1000
        expect(page.get_by_role("button", name="Abrir versão atual", include_hidden=True)).to_have_count(1)
        print(f"Pagamento no formulário {paid_after:.1f} ms; sinal em outra aba {(perf_counter() - start) * 1000:.1f} ms", flush=True)
        observer.evaluate("window.dispatchEvent(new Event('focus'))")
        expect(observer.get_by_role("button", name="Abrir versão atual")).to_be_visible()
        confirm_expense(manual).click()
        expect(manual.get_by_role("alert").first).to_be_visible()
        expect(manual.get_by_label("Descrição", exact=True)).to_have_value("Concorrência manual")
        winner = head(page)
        assert winner["sequence"] == 2 and winner["token"] != initial["token"]
        before, after = (item["state"]["entryLedger"] for item in (initial, winner))
        assert before["operations"] == after["operations"]
        assert len(after["invoicePayments"]) == len(before["invoicePayments"]) + 1
        assert after["invoicePayments"][-1]["allocations"][0]["amountCents"] == 1000
        assert page.evaluate("key => localStorage.getItem(key)", KEY) == raw
        assert peer.evaluate("key => localStorage.getItem(key)", KEY) == raw
        print("Rascunho obsoleto e pagamento concorrente: um token, 1.000 centavos, nenhum lançamento duplicado", flush=True)

        manual.get_by_role("button", name="Fechar lançamento", exact=True).click()
        page.get_by_role("button", name="Descartar alterações", exact=True).click()
        expect(page.get_by_role("button", name="Abrir versão atual")).to_be_visible()
        page.get_by_role("button", name="Abrir versão atual").click()
        expect(page.get_by_role("button", name="Abrir versão atual")).to_have_count(0)
        route(page)
        route(peer)
        first = expense(page, "Um único vencedor A", 1420)
        second = expense(peer, "Um único vencedor B", 3510)
        for dialog in (first, second):
            confirm_expense(dialog).evaluate("""element => {
                const gate = new BroadcastChannel('finly-test-release');
                gate.onmessage = () => { gate.close(); element.click(); };
                window.testAuthorityGate = gate;
            }""")
        page.evaluate("""() => {
            const signal = new BroadcastChannel('finly-test-release');
            signal.postMessage(null);
            signal.close();
        }""")
        for contender in (page, peer):
            contender.wait_for_function("""() => {
                const dialog = document.querySelector('.entry-dialog');
                return !dialog || Boolean(dialog.querySelector('[role="alert"]'));
            }""")
        race_head = head(page)
        assert race_head["sequence"] == 3, race_head["sequence"]
        operations = race_head["state"]["entryLedger"]["operations"]
        winners = [op for op in operations if op["description"].startswith("Um único vencedor")]
        assert len(winners) == 1 and (winners[0]["description"], winners[0]["amountCents"]) in {
            ("Um único vencedor A", 1420), ("Um único vencedor B", 3510),
        }
        loser = second if winners[0]["description"].endswith("A") else first
        expect(loser.get_by_role("alert").first).to_be_visible()
        assert head(peer) == race_head

        # Simulate an old build changing the legacy source after a cutover.
        page.evaluate("key => localStorage.setItem(key, 'escritor-legado-sintetico')", KEY)
        peer.reload()
        expect(peer.get_by_role("heading", name="Migração do laboratório para IndexedDB")).to_be_visible()
        expect(peer.get_by_role("alert").first).to_be_visible()
        assert head(peer) == race_head
        assert peer.evaluate("key => localStorage.getItem(key)", KEY) == "escritor-legado-sintetico"
        print("Duas abas, uma gravação; reconciliação e proteção contra escritor antigo OK", flush=True)


def probe(context):
    page = tab(context)
    page.goto(ORIGIN + "/probe/index.html")
    page.wait_for_function("() => window.authorityTest !== undefined")
    return page


def test_transactions(browser):
    for left, right in (("transfer", "transfer"), ("plan", "pig"), ("import", "manual"),
                        ("import", "payment"), ("restore", "manual"), ("receipt", "clean")):
        with browser.new_context() as context:
            a, b = probe(context), probe(context)
            token = a.evaluate("authorityTest.initialize()")
            initial = head(a)
            assert a.evaluate("([kind, id]) => authorityTest.prepare(kind, id)", [left, "proposta-A"]) == token
            assert b.evaluate("([kind, id]) => authorityTest.prepare(kind, id)", [right, "proposta-B"]) == token

            # IDB serializes writes; broadcast releases both renderers from their original token.
            for page, proposal in ((a, "proposta-A"), (b, "proposta-B")):
                page.evaluate("""id => {
                    const gate = new BroadcastChannel('finly-probe-race');
                    gate.onmessage = async () => { gate.close(); window.outcome = await authorityTest.run(id); };
                    window.probeGate = gate;
                }""", proposal)
            a.evaluate("""() => {
                const channel = new BroadcastChannel('finly-probe-race');
                channel.postMessage(null);
                channel.close();
            }""")
            for page in (a, b):
                page.wait_for_function("() => window.outcome !== undefined")
            outcomes = [page.evaluate("window.outcome") for page in (a, b)]
            current = head(a)
            # Receipt cleanup does not advance the financial revision. Its successful result
            # can precede the attachment, or lose to the attachment's newer token.
            assert current["sequence"] == 2 and current["token"] != token, outcomes
            if right == "clean":
                assert outcomes[0] is True
                receipt = current["state"]["receipts"][0]
                assert receipt["target"]["id"] == initial["state"]["entryLedger"]["operations"][0]["id"]
                assert a.evaluate("authorityTest.backup()") == 1
            else:
                assert sum(result is True for result in outcomes) == 1, outcomes
                assert "mudou" in next(result for result in outcomes if result is not True), outcomes
                winner = left if outcomes[0] is True else right
                winner_id = "proposta-A" if outcomes[0] is True else "proposta-B"
                before = initial["state"]["entryLedger"]
                ledger = current["state"]["entryLedger"]
                if winner == "transfer":
                    assert len(ledger["transfers"]) == len(before["transfers"]) + 1
                    assert (ledger["transfers"][-1]["id"], ledger["transfers"][-1]["amountCents"]) == (winner_id, 312)
                if winner == "plan":
                    movement = current["state"]["planning"]["goals"][0]["movements"][-1]
                    assert (movement["note"], movement["delta"]) == (winner_id, 444)
                if winner == "pig":
                    pig = current["state"]["porquinhos"]["items"][0]
                    assert (pig["id"], pig["openingCents"]) == (winner_id, 2222)
                if winner == "import":
                    assert len(ledger["operations"]) == len(before["operations"]) + 1
                    assert (ledger["operations"][-1]["description"], ledger["operations"][-1]["amountCents"]) == (
                        winner_id + " 0", 1234,
                    )
                    assert len(current["state"]["importHistory"]["batches"]) == 1
                if winner == "manual":
                    assert len(ledger["operations"]) == len(before["operations"]) + 1
                    assert (ledger["operations"][-1]["id"], ledger["operations"][-1]["amountCents"]) == (winner_id, 1875)
                if winner == "payment":
                    assert len(ledger["invoicePayments"]) == len(before["invoicePayments"]) + 1
                    assert ledger["invoicePayments"][-1]["id"].startswith(winner_id + ":")
                    assert ledger["invoicePayments"][-1]["allocations"][0]["amountCents"] == 50
                if winner == "restore":
                    assert current["state"] == initial["state"] and current["revision"] == initial["revision"]
            assert a.evaluate("key => localStorage.getItem(key)", KEY) is None
            print(f"{left} × {right} confirmado: {outcomes}", flush=True)

    with browser.new_context() as context:
        page = probe(context)
        page.evaluate("authorityTest.initialize()")
        operation = page.evaluate("authorityTest.failures()")
        page.reload()
        page.wait_for_function("() => window.authorityTest !== undefined")
        assert page.evaluate("id => authorityTest.recover(id)", operation) == 2
        assert head(page)["operationId"] == operation
        print("Quota, aborto, resposta interrompida, repetição e recuperação após recarregar OK", flush=True)


def measure(browser):
    attempts = []
    for count in (100, 1000, 10000):
        with browser.new_context(reduced_motion="reduce", locale="pt-BR") as context:
            page = probe(context)
            page.evaluate("prefix => localStorage.setItem(prefix + 'finly-notifications-v1', '{\"onboarded\":true}')", PREFIX)
            page.evaluate("count => authorityTest.initialize(count)", count)
            stats = {}
            start = perf_counter()
            route(page)
            expect(page.get_by_role("heading", name="Lançamentos", exact=True)).to_be_visible()
            stats["inicialização"] = round((perf_counter() - start) * 1000, 1)
            start = perf_counter()
            route(page, "parcelas")
            expect(page.get_by_role("heading", name="Parcelas e recorrências", exact=True)).to_be_visible()
            stats["navegação"] = round((perf_counter() - start) * 1000, 1)
            devtools = context.new_cdp_session(page)
            stats["heapMiB"] = round(devtools.send("Runtime.getHeapUsage")["usedSize"] / 1048576, 1)
            devtools.detach()
            page.goto(ORIGIN + "/probe/index.html")
            page.wait_for_function("() => window.authorityTest !== undefined")
            stats.update(page.evaluate("authorityTest.benchmark()"))
            attempts.append([count, stats])
    print("Medições Chromium (ms, memória em MiB) " + json.dumps(attempts, ensure_ascii=False), flush=True)


def build_probe(directory):
    code = """
        import { build } from "vite";
        await build({ configFile: false,
          define: { __FINLY_EXPERIMENT_ORIGIN__: JSON.stringify(process.argv[2]), __FINLY_INDEXEDDB__: "true" },
          build: { outDir: process.argv[1], emptyOutDir: true, lib: { entry: "tests/fixtures/authority-browser.mjs",
            formats: ["es"], fileName: () => "index.js" } } });
    """
    subprocess.run(["node", "--input-type=module", "-e", code, str(directory), ORIGIN],
                   cwd=ROOT, check=True, stdout=subprocess.DEVNULL)
    (directory / "index.html").write_text('<meta charset="utf-8"><script type="module" src="./index.js"></script>')

def main():
    with tempfile.TemporaryDirectory(prefix="finly-authority-") as output:
        dist = Path(os.environ.get("FINLY_AUTHORITY_DIST", output))
        if "FINLY_AUTHORITY_DIST" not in os.environ:
            subprocess.run(
                [str(ROOT / "node_modules/.bin/vite"), "build", "--mode", "experimental", "--outDir", str(dist)],
                cwd=ROOT, check=True,
                env={**os.environ, "FINLY_EXPERIMENT_ORIGIN": ORIGIN, "FINLY_EXPERIMENT_INDEXEDDB": "1"},
                stdout=subprocess.DEVNULL,
            )
        if "FINLY_AUTHORITY_DIST" in os.environ:
            from shutil import copytree
            dist = Path(output) / "lab"
            copytree(os.environ["FINLY_AUTHORITY_DIST"], dist)
        build_probe(dist / "probe")
        with ThreadingHTTPServer(("127.0.0.1", 4174), partial(PagesHandler, directory=dist)) as server:
            Thread(target=server.serve_forever, daemon=True).start()
            try:
                with sync_playwright() as playwright:
                    chromium = Path("/usr/bin/chromium")
                    browser = playwright.chromium.launch(executable_path=str(chromium) if chromium.exists() else None)
                    suites = {"app": (test_seed, test_unavailable_authority, test_adoption_and_writes),
                              "transactions": (test_transactions,), "measure": (measure,)}
                    selected = os.environ.get("FINLY_AUTHORITY_SUITE")
                    for suite in suites[selected] if selected else (check for group in suites.values() for check in group):
                        suite(browser)
                    browser.close()
            finally:
                server.shutdown()


if __name__ == "__main__":
    main()
