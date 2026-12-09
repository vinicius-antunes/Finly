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

with TemporaryDirectory(prefix="finly-importer-") as directory:
    harness = Path(directory)
    (harness / "index.html").write_text('<!doctype html><html lang="pt-BR"><title>Teste do importador</title>'
                                       '<script type="module" src="./entry.js"></script></html>')
    module = ROOT / "src/finance/importer/index.ts"
    (harness / "entry.js").write_text(f"export {{}}; globalThis.reader = () => import({json.dumps(str(module))});")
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
            browser.close()
        print(f'PASS Worker sob CSP, lote misto, cancelamento, retomada e bases intactas. CSV de 40.000 linhas em {result["elapsed"]} ms.')
        print(f'PASS interpretação em worker e cancelamento durante o processamento. 40.000 candidatos em {result["interpretationMs"]} ms.')
        print("Chunks do ensaio (bytes):", {p.name: p.stat().st_size for p in sorted((dist / "assets").glob("*.js"))})
    finally:
        server.shutdown()
        server.server_close()
