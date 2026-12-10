"""Run the bundled importer on production CSP without mounting a Finly interface."""
from functools import partial
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
from threading import Thread

from playwright.sync_api import sync_playwright

from pages_headers import PagesHandler

ROOT = Path(__file__).resolve().parents[1]


def check_uncoordinated_writers(browser, origin):
    # A disposable context shows the remaining failure of the current protocol.
    # The application's import path is still blocked and is not used to cause the overwrite.
    with browser.new_context() as context:
        manual, payment = context.new_page(), context.new_page()
        for tab in (manual, payment):
            tab.goto(origin)
            tab.wait_for_function("typeof financeStorage === 'function'")
        original = manual.evaluate("""async () => {
          const { syntheticCreditState } = await creditFixture();
          const raw = JSON.stringify(syntheticCreditState());
          localStorage.setItem("finly-v2", raw);
          return raw;
        }""")
        payment.wait_for_function("raw => localStorage.getItem('finly-v2') === raw", arg=original)
        for tab in (manual, payment):
            tab.evaluate("""() => {
              globalThis.writes = [];
              const set = Storage.prototype.setItem;
              Storage.prototype.setItem = function (key, value) {
                set.call(this, key, value);
                if (key === "finly-v2") writes.push(JSON.parse(value));
              };
            }""")
        manual.evaluate("""() => new Promise(acquired => {
          navigator.locks.request("finly-receipts-write", () => new Promise(release => {
            globalThis.releaseTestLock = release;
            acquired();
          }));
        })""")
        payment.evaluate("""async snapshot => {
          const { recordInstallmentPayments } = await financeCommands();
          const { coordinatedSave } = await receiptStorage();
          const state = JSON.parse(snapshot);
          const purchase = state.entryLedger.purchases.find(row => row.id === "synthetic-contract");
          const entryLedger = recordInstallmentPayments(state.entryLedger, {
            id: "parcela-vencedora",
            accountId: "cash-a",
            date: "2026-11-20",
            today: "2026-11-25",
            advance: false,
            rows: [{ operationId: purchase.installmentIds[0], amountCents: 3333 }],
          });
          const get = Storage.prototype.getItem;
          Storage.prototype.getItem = function (key) {
            return key === "finly-v2" ? snapshot : get.call(this, key);
          };
          globalThis.restoreReads = () => { Storage.prototype.getItem = get; };
          globalThis.paymentResult = coordinatedSave(
            { ...state, entryLedger, revision: state.revision + 1 }, [], snapshot, undefined, undefined, "installment",
          );
        }""", original)
        manual.wait_for_function("""async () => (await navigator.locks.query()).pending
          .some(lock => lock.name === "finly-receipts-write")""")
        manual_result = manual.evaluate("""async snapshot => {
          const { save } = await financeStorage();
          const state = JSON.parse(snapshot);
          state.revision++;
          state.entryLedger.operations.push({ id: "lancamento-manual", type: "expense", amountCents: 250,
            description: "Lançamento sintético", accountId: "cash-a", period: "2026-11",
            operationDate: "2026-11-20", cancelled: false });
          return JSON.parse(save(state, snapshot));
        }""", original)
        assert manual.evaluate("writes") == [manual_result]
        assert manual_result["entryLedger"]["operations"][-1]["id"] == "lancamento-manual"
        assert manual_result["entryLedger"]["operations"][-1]["amountCents"] == 250
        assert payment.evaluate("writes") == []
        manual.evaluate("releaseTestLock()")
        payment_result = payment.evaluate("""async () => {
          try { return JSON.parse(await paymentResult); } finally { restoreReads(); }
        }""")
        assert payment.evaluate("writes") == [payment_result]
        before = json.loads(original)
        assert manual_result["revision"] == payment_result["revision"] == before["revision"] + 1
        assert payment_result["entryLedger"]["operations"] == before["entryLedger"]["operations"]
        assert payment_result["planning"] == before["planning"]
        assert payment_result["entryLedger"]["settlements"] == before["entryLedger"]["settlements"]
        payments = payment_result["entryLedger"]["invoicePayments"]
        assert payments[:-1] == before["entryLedger"]["invoicePayments"]
        assert payments[-1]["id"].startswith("parcela-vencedora") and payments[-1]["amountCents"] == 3333
        assert payments[-1]["accountId"] == "cash-a"
        manual.wait_for_function("state => JSON.stringify(JSON.parse(localStorage.getItem('finly-v2'))) === JSON.stringify(state)",
                                 arg=payment_result)
        reopened = context.new_page()
        reopened.goto(origin)
        assert reopened.evaluate("JSON.parse(localStorage.getItem('finly-v2'))") == payment_result


with TemporaryDirectory(prefix="finly-importer-") as directory:
    harness = Path(directory)
    (harness / "index.html").write_text('<!doctype html><html lang="pt-BR"><title>Teste do importador</title>'
                                       '<script type="module" src="./entry.js"></script></html>')
    modules = {"reader": "src/finance/importer/index.ts", "integration": "src/finance/importer/integration/index.ts",
               "model": "src/finance/model.ts", "contracts": "src/finance/entry-system/contracts.ts",
               "financeStorage": "src/finance/storage.ts", "receiptStorage": "src/finance/receipts/storage.ts",
               "financeCommands": "src/finance/entry-system/commands.ts", "creditFixture": "tests/fixtures/credit-ledger.mjs"}
    (harness / "entry.js").write_text("\n".join(
        f"globalThis.{name} = () => import({json.dumps(str(ROOT / path))});"
        for name, path in modules.items()
    ))
    subprocess.run(["node", "--input-type=module", "-e", """
      import { build } from "vite";
      await build({
        root: process.argv[1], configFile: false, publicDir: false, logLevel: "silent",
        worker: { format: "es" },
      });
    """, str(harness)], cwd=ROOT, check=True)
    fixtures = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", """
      import { workbook, bankOfx, cardOfx } from "./tests/fixtures/importer.mjs";
      console.log(JSON.stringify([workbook(), workbook("xls"), bankOfx, cardOfx]
        .map(bytes => Buffer.from(bytes).toString("base64"))));
    """], cwd=ROOT))
    dist = harness / "dist"
    shutil.copy(ROOT / "public/_headers", dist)
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=dist))
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as p:
            chromium = Path("/usr/bin/chromium")
            browser = p.chromium.launch(executable_path=str(chromium) if chromium.exists() else None)
            context = browser.new_context()
            page = context.new_page()
            external = []
            errors = []
            context.on("request", lambda request: external.append(request.url) if not request.url.startswith(origin + "/") else None)
            page.on("pageerror", lambda error: errors.append(str(error)))
            response = page.goto(origin)
            assert "worker-src 'self' blob:" in response.headers["content-security-policy"]
            assert not page.workers
            page.wait_for_function("typeof reader === 'function'")
            result = page.evaluate("""async fixtures => {
              const { readImportBatch, interpretImportBatch } = await reader();
              const fromBase64 = (name, payload) => new File([Uint8Array.from(atob(payload), c => c.charCodeAt(0))], name);
              const before = { ledger: '{"revision":42,"transactions":[]}', legacy: 'legado', lab: 'sintético' };
              const keys = ['finly-v2', 'saldoclaro-v1', 'finly-lab-v1:finly-v2'];
              Object.values(before).forEach((value, i) => localStorage.setItem(keys[i], value));
              const idbBefore = await indexedDB.databases();
              const active = new Set();
              globalThis.Worker = class extends Worker {
                constructor(...args) { super(...args); active.add(this); }
                terminate() { super.terminate(); active.delete(this); }
              };
              const files = [fromBase64("ano.xlsx", fixtures[0]), new File([], "vazio.csv"),
                fromBase64("histórico.xls", fixtures[1]), fromBase64("banco.ofx", fixtures[2]),
                fromBase64("cartão.ofx", fixtures[3]), new File(["a;b\\n3;4"], "lote.csv")];
              const stages = [];
              const read = await readImportBatch(files, { onProgress: e => stages.push([e.file.index, e.stage]) });
              const large = new File(["2024-01-01;música;12,34\\n".repeat(40000)], "extenso.csv");
              const t = performance.now();
              const [big] = await readImportBatch([large]);
              const elapsed = Math.round(performance.now() - t);
              const controller = new AbortController();
              const cancelled = await readImportBatch([large, files[0]], {
                signal: controller.signal,
                onProgress: e => { if (e.stage === "parsing") controller.abort(); },
              });
              const [oversized] = await readImportBatch([new File([new Uint8Array(8*1024*1024 + 1)], "grande.csv")]);
              const [afterCancel] = await readImportBatch([files.at(-1)]);
              const interpretationStages = [];
              const interpretAt = performance.now();
              const interpretation = await interpretImportBatch([big], {
                onProgress: e => interpretationStages.push(e.rowsProcessed),
              });
              const interpretationMs = Math.round(performance.now() - interpretAt);
              const interpretationAbort = new AbortController();
              let abortName, abortAt;
              try {
                await interpretImportBatch([big], {
                  signal: interpretationAbort.signal,
                  onProgress: e => { if (e.rowsProcessed > 0) {
                    abortAt = e.rowsProcessed;
                    interpretationAbort.abort();
                  } },
                });
              } catch (error) { abortName = error.name; }
              const mixed = await interpretImportBatch(read);
              return {
                statuses: read.map(item => [item.file.index, item.status, item.content?.format ?? item.code]),
                dates: [read[0].content?.dateSystem, read[2].content?.dateSystem],
                sheets: [read[0].content?.sheets.length, read[2].content?.sheets.length],
                bank: read[3].content?.statements[0].transactions[0].externalIds[0].value,
                card: read[4].content?.statements[0].kind,
                stages, cancelled: cancelled.map(x => x.status), afterCancel: afterCancel.status,
                sizeCode: oversized.code, largeRows: big.content?.sheets[0].rows.length, elapsed,
                untouched: keys.every((key, i) => localStorage.getItem(key) === Object.values(before)[i]),
                idbUntouched: JSON.stringify(await indexedDB.databases()) === JSON.stringify(idbBefore),
                activeWorkers: active.size,
                interpretationRows: interpretation.counts.rowsRead,
                interpretationCandidates: interpretation.counts.candidates,
                january: interpretation.periods[0]?.period,
                interpretationMs, interpretationStages,
                abortName, abortAt, mixedFiles: mixed.files.length, mixedStatements: mixed.statements.length,
              };
            }""", fixtures)
            assert result["statuses"] == [[1, "read", "xlsx"], [2, "failed", "empty-file"], [3, "read", "xls"],
                                          [4, "read", "ofx"], [5, "read", "ofx"], [6, "read", "csv"]], result
            assert result["dates"] == [1900, 1900] and result["sheets"] == [12, 12]
            assert result["bank"] == "bank-001" and result["card"] == "credit-card"
            assert result["stages"] == [[index, stage] for index in range(1, 7) for stage in ["reading", "parsing", "done"]]
            assert result["cancelled"] == ["cancelled", "cancelled"] and result["afterCancel"] == "read"
            assert result["sizeCode"] == "file-limit" and result["largeRows"] == 40_000
            assert result["interpretationRows"] == 40_000 and result["interpretationCandidates"] == 40_000
            assert result["january"] == "2024-01"
            assert result["interpretationStages"][0] == 0 and result["interpretationStages"][-1] == 40_000
            assert result["abortName"] == "AbortError" and 0 < result["abortAt"] < 40_000
            assert result["mixedFiles"] == 6 and result["mixedStatements"] == 2
            assert result["untouched"] and result["idbUntouched"] and result["activeWorkers"] == 0 and not external and not errors, (result, external, errors)
            original = page.evaluate("""async () => {
              const { empty } = await model();
              const { emptyLedgerDraft } = await contracts();
              const state = empty();
              state.entryLedger = emptyLedgerDraft();
              state.entryLedger.accounts.push({ id: "a", name: "Conta Sintética", type: "bank", archived: false });
              localStorage.setItem("finly-v2", JSON.stringify(state));
              return JSON.stringify(state);
            }""")
            other = context.new_page()
            other.on("pageerror", lambda error: errors.append(str(error)))
            other.goto(origin)
            for tab in (page, other):
                tab.wait_for_function("typeof integration === 'function'")
                assert tab.evaluate("""async () => {
                  const { readImportBatch, interpretImportBatch } = await reader();
                  const { prepareImport } = await integration();
                  const file = new File(["Data;Descrição;Valor;Tipo;Conta;Moeda;Status\\n2025-01-03;Despesa de teste;-1,20;Despesa;Conta Sintética;BRL;Pendente"], "teste.csv");
                  const interpretation = await interpretImportBatch(await readImportBatch([file]), {
                    catalog: {accounts: [{id: "a", name: "Conta Sintética", type: "bank", archived: false}]},
                  });
                  globalThis.preview = await prepareImport({ interpretation, at: "2026-12-25T12:00:00.000Z",
                    selection: interpretation.candidates.map(candidate => ({ candidateId: candidate.id, reviewed: true })) });
                  return [preview.canConfirm, preview.persistence.available, preview.operations.operations.length];
                }""") == [True, False, 1]
            winner = page.evaluate("""() => {
              const state = JSON.parse(localStorage.getItem("finly-v2"));
              state.revision += 1;
              state.entryLedger.operations.push({id: "edicao-manual", type: "expense", description: "Despesa manual",
                amountCents: 250, period: "2025-01", accountId: "a", cancelled: false});
              localStorage.setItem("finly-v2", JSON.stringify(state));
              return JSON.stringify(state);
            }""")
            # Force a stale read and disable both APIs. The write remains unavailable under all three conditions.
            other.evaluate("""original => {
              const get = Storage.prototype.getItem;
              Storage.prototype.getItem = function (key) { return key === "finly-v2" ? original : get.call(this, key); };
              Object.defineProperty(navigator, "locks", { value: undefined });
              Object.defineProperty(globalThis, "indexedDB", { value: undefined });
            }""", original)
            for tab, message in ((page, "A base mudou"), (other, "A confirmação está indisponível")):
                failure, writes = tab.evaluate("""async () => {
                  const { confirmImport } = await integration();
                  let writes = 0;
                  const set = Storage.prototype.setItem;
                  Storage.prototype.setItem = function (...args) { writes++; return set.apply(this, args); };
                  try { await confirmImport(preview, true); return ["", writes]; }
                  catch (error) { return [error.message, writes]; }
                  finally { Storage.prototype.setItem = set; }
                }""")
                assert message in failure and writes == 0, (failure, writes)
            assert page.evaluate('localStorage.getItem("finly-v2")') == winner
            assert page.evaluate('JSON.parse(localStorage.getItem("finly-v2")).entryLedger.operations.map(op => op.id)') == ["edicao-manual"]
            assert page.evaluate('localStorage.getItem("finly-lab-v1:finly-v2")') == "sintético"
            assert not external and not errors, (external, errors)
            context.close()
            check_uncoordinated_writers(browser, origin)
            browser.close()
        print(f'PASS Worker sob CSP, lote misto, cancelamento, retomada e bases intactas. CSV de 40.000 linhas em {result["elapsed"]} ms.')
        print(f'PASS interpretação em worker e cancelamento durante o processamento. 40.000 candidatos em {result["interpretationMs"]} ms.')
        print("PASS duas abas reais, edição manual preservada pelo bloqueio do importador com leitura obsoleta e APIs ausentes.")
        print("IMPEDIMENTO REPRODUZIDO: edição manual e pagamento gravaram a mesma revisão. Apenas o pagamento de 3333 centavos permaneceu.")
        print("Chunks do ensaio (bytes):", {p.name: p.stat().st_size for p in sorted((dist / "assets").glob("*.js"))})
    finally:
        server.shutdown()
        server.server_close()
