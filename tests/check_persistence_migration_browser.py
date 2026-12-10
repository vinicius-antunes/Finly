"""Exercise migration in isolated Chromium contexts and measure the real IndexedDB path."""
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

SETUP = """async () => {
  globalThis.flow = await migration();
  globalThis.fixtures = await migrationFixture();
  globalThis.response = promise => promise.then(value => value, error => ({error: error.code}));
  globalThis.getAuthority = async () => {
    const { openFinancialPersistence } = await persistence();
    const store = await openFinancialPersistence();
    try { return await store.read(); } finally { store.close(); }
  };
  globalThis.prepare = async (format = "json") => {
    globalThis.draft = await flow.prepareMigration(fixtures.migrationBuild);
    const file = await flow.generateMigrationBackup(draft, format);
    const backup = await flow.verifyMigrationBackup(draft, {format, file});
    globalThis.job = flow.authorizeMigration(draft, backup, fixtures.migrationApproval);
    return job.operationId;
  };
  globalThis.arm = () => {
    globalThis.pending = new Promise(resolve => {
      const channel = new BroadcastChannel("migration-test-barrier");
      channel.onmessage = () => { channel.close(); resolve(response(flow.adoptMigration(job))); };
    });
  };
}"""


def page_for(context, url):
    page = context.new_page()
    page.goto(url)
    page.wait_for_function("typeof migration === 'function'")
    page.evaluate(SETUP)
    return page


def initialize_source(page, with_receipt=False):
    return page.evaluate("""async withReceipt => {
      let state = fixtures.migrationState([2024, 2025, 2026]);
      if (withReceipt) {
        const data = await fixtures.migrationReceipt(state);
        await fixtures.saveReceiptForTest(data.pending);
        state = data.state;
      }
      const source = JSON.stringify(state, null, 2);
      localStorage.setItem("finly-v2", source);
      localStorage.setItem("saldoclaro-v1", "legado sintético preservado");
      localStorage.setItem("finly-lab-v1:finly-v2", "laboratório sintético");
      return source;
    }""", with_receipt)


def release_barrier(page):
    page.evaluate("""() => {
      const channel = new BroadcastChannel("migration-test-barrier");
      channel.postMessage("iniciar");
      channel.close();
    }""")


def test_concurrent_and_legacy(browser, origin):
    with browser.new_context() as context:
        a, b = (page_for(context, origin + "/stable/") for _ in range(2))
        raw = initialize_source(a, with_receipt=True)
        b.wait_for_function("value => localStorage.getItem('finly-v2') === value", arg=raw)
        initial = [tab.evaluate("() => prepare('zip')") for tab in (a, b)]
        for tab in (a, b):
            assert tab.evaluate("getAuthority()") is None
            tab.evaluate("arm()")
        release_barrier(a)
        results = [tab.evaluate("pending") for tab in (a, b)]
        assert [row["status"] for row in results].count("adopted") == 1, results
        assert [row["status"] for row in results].count("other-authority") == 1, results
        winner = next(row for row in results if row["status"] == "adopted")
        winning_id = winner["operationId"]
        assert winning_id in initial
        saved = a.evaluate("getAuthority()")
        assert saved["sequence"] == 1 and saved["revision"] == 17
        assert saved["token"] == winner["adoption"]["initial"]["token"] and saved["operationId"] == winning_id
        assert saved["state"] == json.loads(raw)
        assert saved["state"]["entryLedger"]["invoicePayments"][0]["amountCents"] == 2000
        assert saved["state"]["porquinhos"]["items"][0]["allocations"][0]["amountCents"] == 2500
        assert len(saved["state"]["receipts"]) == 1
        assert a.evaluate("localStorage.getItem('finly-v2')") == raw
        assert a.evaluate("localStorage.getItem('saldoclaro-v1')") == "legado sintético preservado"
        assert a.evaluate("localStorage.getItem('finly-lab-v1:finly-v2')") == "laboratório sintético"
        recorded = a.evaluate("""() => new Promise((resolve, reject) => {
          const request = indexedDB.open("finly-financial-state", 1);
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const db = request.result;
            const tx = db.transaction("operations", "readonly"), ids = tx.objectStore("operations").getAllKeys();
            tx.oncomplete = () => { db.close(); resolve(ids.result); };
            tx.onabort = () => { db.close(); reject(tx.error); };
          };
        })""")
        assert recorded == [winning_id]
        a.close()
        reopened = page_for(context, origin + "/stable/")
        assert reopened.evaluate("id => flow.recoverMigration(id)", winning_id)["status"] == "adopted"

        # The build's old writer still uses LocalStorage and does not participate in the IndexedDB transaction.
        legacy_raw = b.evaluate("""async raw => {
          const { save } = await legacyWriter();
          const next = JSON.parse(raw);
          next.settings.salary += 789;
          next.revision++;
          return save(next, raw);
        }""", raw)
        divergent = reopened.evaluate("id => flow.recoverMigration(id)", winning_id)
        assert divergent["status"] == "divergent" and divergent["adoption"]["blocked"]
        assert reopened.evaluate("getAuthority()")["state"] == saved["state"]
        assert reopened.evaluate("localStorage.getItem('finly-v2')") == legacy_raw
        assert reopened.evaluate("() => flow.prepareMigration(fixtures.migrationBuild)")["authority"] == "divergent"


def test_commit_boundary(browser, origin):
    with browser.new_context() as context:
        a = page_for(context, origin + "/stable/")
        raw = initialize_source(a)
        op = a.evaluate("prepare()")
        # Change the origin on the native request immediately before the synchronous precommit guard.
        rejected = a.evaluate("""async () => {
          const { save } = await legacyWriter();
          const get = IDBObjectStore.prototype.get;
          let changed = false;
          IDBObjectStore.prototype.get = function (key) {
            if (!changed && this.transaction.mode === "readwrite" && this.name === "operations") {
              changed = true;
              const previous = localStorage.getItem("finly-v2");
              const next = JSON.parse(previous); next.revision++; next.settings.salary += 13;
              save(next, previous);
            }
            return get.call(this, key);
          };
          try { return await response(flow.adoptMigration(job)); }
          finally { IDBObjectStore.prototype.get = get; }
        }""")
        assert rejected == {"error": "source-changed"}
        assert a.evaluate("getAuthority()") is None
        assert a.evaluate("id => flow.recoverMigration(id)", op)["status"] == "not-committed"
        assert json.loads(a.evaluate("localStorage.getItem('finly-v2')"))["settings"]["salary"] == json.loads(raw)["settings"]["salary"] + 13
        op = a.evaluate("prepare()")

        # Force a write from the prior code after the guard and before the native transaction commits.
        after = a.evaluate("""async () => {
          const { save } = await legacyWriter();
          const add = IDBObjectStore.prototype.add;
          IDBObjectStore.prototype.add = function (...args) {
            if (this.name === "authority" && args[1] === "adoption") {
              const previous = localStorage.getItem("finly-v2"), next = JSON.parse(previous);
              next.revision++; next.settings.salary += 7; save(next, previous);
            }
            return add.apply(this, args);
          };
          try { return await flow.adoptMigration(job); }
          finally { IDBObjectStore.prototype.add = add; }
        }""")
        assert after["status"] == "divergent" and after["adoption"]["blocked"]
        assert after["adoption"]["initial"]["sequence"] == 1
        assert a.evaluate("id => flow.recoverMigration(id)", op)["status"] == "divergent"
        assert a.evaluate("getAuthority()")["state"]["settings"]["salary"] == json.loads(raw)["settings"]["salary"] + 13
        assert json.loads(a.evaluate("localStorage.getItem('finly-v2')"))["settings"]["salary"] == json.loads(raw)["settings"]["salary"] + 20


def test_isolation(browser, origin):
    with browser.new_context() as context:
        stable, lab = (page_for(context, origin + path) for path in ("/stable/", "/lab/"))
        stable_raw = initialize_source(stable)
        assert lab.evaluate("() => flow.prepareMigration(fixtures.migrationBuild)")["source"] == "invalid"
        lab_raw = lab.evaluate("""() => {
          const raw = JSON.stringify(fixtures.migrationState());
          localStorage.setItem("finly-lab-v1:finly-v2", raw);
          return raw;
        }""")
        stable_id = stable.evaluate("prepare()")
        lab_id = lab.evaluate("prepare()")
        assert "finly-lab-v1:" in lab_id and "finly-lab-v1:" not in stable_id
        assert lab.evaluate("""raw => response(flow.verifyMigrationBackup(draft, {
          format: "json", file: new Blob([raw]),
        }))""", stable_raw) == {"error": "invalid-backup"}
        assert lab.evaluate("() => flow.adoptMigration(job)")["status"] == "adopted"
        assert stable.evaluate("getAuthority()") is None
        assert stable.evaluate("() => flow.adoptMigration(job)")["status"] == "adopted"
        assert lab.evaluate("id => flow.recoverMigration(id)", stable_id) == {
            "status": "unknown", "operationId": stable_id, "storageError": "invalid-operation",
        }
        assert stable.evaluate("localStorage.getItem('finly-v2')") == stable_raw
        assert lab.evaluate("localStorage.getItem('finly-lab-v1:finly-v2')") == lab_raw


def test_reopen_without_result(browser, origin):
    with browser.new_context() as context:
        origin_url = origin + "/stable/"
        a, b = (page_for(context, origin_url) for _ in range(2))
        raw = initialize_source(a)
        op = a.evaluate("prepare()")
        a.evaluate("""() => {
          BroadcastChannel.prototype.postMessage = () => { throw Error("consumidor indisponível"); };
          const transaction = IDBDatabase.prototype.transaction;
          IDBDatabase.prototype.transaction = function (...args) {
            const tx = transaction.apply(this, args);
            if (this.name === "finly-financial-state" && args[1] === "readwrite")
              tx.addEventListener("complete", () => { window.migrationTransactionCompleted = true; }, { once: true });
            return tx;
          };
          void flow.adoptMigration(job);
        }""")
        a.wait_for_function("() => window.migrationTransactionCompleted === true")
        a.close()
        recovered = b.evaluate("id => flow.recoverMigration(id)", op)
        assert recovered["status"] == "adopted" and recovered["adoption"]["initial"]["sequence"] == 1, recovered
        assert recovered["adoption"]["initial"]["operationId"] == op
        assert b.evaluate("getAuthority()")["state"] == json.loads(raw)


def test_regular_app(browser, url):
    with browser.new_context() as context:
        page = context.new_page()
        page.goto(url)
        page.wait_for_function("localStorage.getItem('finly-v2') !== null")
        assert page.evaluate("""async () => !(await indexedDB.databases())
          .some(db => db.name === "finly-financial-state")""")


def measure(browser, url, count):
    with browser.new_context() as context:
        page = page_for(context, url)
        return page.evaluate("""async count => {
          const { syntheticPerformanceState } = await performanceFixture();
          const { localSource, v2Source } = await sourceReader();
          const raw = JSON.stringify(syntheticPerformanceState(count));
          localStorage.setItem("finly-v2", raw);
          const marks = {};
          const totalAt = performance.now(), heapAt = performance.memory?.usedJSHeapSize;
          const timed = async (name, action) => {
            const at = performance.now(), result = await action();
            marks[name] = +(performance.now() - at).toFixed(2);
            return result;
          };
          const source = await timed("read", localSource);
          await timed("validation", () => v2Source(source.raw, source.legacy));
          const draft = await timed("prepare", () => flow.prepareMigration(fixtures.migrationBuild));
          if (draft.summary.records !== count) throw Error("Contagem sintética inesperada");
          const file = await timed("generate", () => flow.generateMigrationBackup(draft, "json"));
          const backup = await timed("verify", () => flow.verifyMigrationBackup(draft, { format: "json", file }));
          const confirm = flow.authorizeMigration(draft, backup, fixtures.migrationApproval);
          const transaction = IDBDatabase.prototype.transaction;
          IDBDatabase.prototype.transaction = function (...args) {
            const tx = transaction.apply(this, args);
            if (this.name === "finly-financial-state" && args[1] === "readwrite") {
              const at = performance.now();
              tx.addEventListener("complete", () => { marks.transaction = +(performance.now() - at).toFixed(2); });
            }
            return tx;
          };
          try {
            const result = await timed("adoptWithVerification", () => flow.adoptMigration(confirm));
            if (result.status !== "adopted") throw Error("Adoção sintética não confirmada");
          } finally {
            IDBDatabase.prototype.transaction = transaction;
          }
          marks.total = +(performance.now() - totalAt - marks.read - marks.validation).toFixed(2);
          const recovered = await timed("postCheck", () => flow.recoverMigration(confirm.operationId));
          if (recovered.status !== "adopted") throw Error("Recibo sintético ausente");
          marks.heapDeltaMiB = typeof heapAt === "number" ?
            +((performance.memory.usedJSHeapSize - heapAt) / 1048576).toFixed(2) : null;
          return marks;
        }""", count)


def serve(dist):
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=dist))
    Thread(target=server.serve_forever, daemon=True).start()
    return server, f"http://127.0.0.1:{server.server_port}"


def main():
    with TemporaryDirectory(prefix="finly-idb-migration-") as directory:
        harness = Path(directory)
        dist = harness / "dist"
        dist.mkdir()
        server, origin = serve(dist)
        active, active_origin = serve(ROOT / "dist")
        try:
            modules = {
                "migration": "src/finance/persistence/migration/index.ts", "persistence": "src/finance/persistence/index.ts",
                "legacyWriter": "src/finance/storage.ts", "migrationFixture": "tests/fixtures/persistence-migration.mjs",
                "performanceFixture": "tests/fixtures/performance.mjs", "sourceReader": "src/finance/persistence/migration/source.ts",
            }
            (harness / "index.html").write_text('<!doctype html><html lang="pt-BR"><title>Migração sintética</title>'
                                                '<script type="module" src="./entry.js"></script></html>')
            (harness / "entry.js").write_text("\n".join(
                f"globalThis.{name} = () => import({json.dumps(str(ROOT / path))});" for name, path in modules.items()
            ))
            subprocess.run(["node", "--input-type=module", "-e", """
              import { build } from "vite";
              const [root, origin] = process.argv.slice(1);
              for (const profile of ["stable", "lab"]) await build({
                root, base: "/" + profile + "/", configFile: false, publicDir: false, logLevel: "silent",
                define: { __FINLY_EXPERIMENT_ORIGIN__: JSON.stringify(profile === "lab" ? origin : "") },
                build: { outDir: root + "/dist/" + profile },
              });
            """, str(harness), origin], cwd=ROOT, check=True)
            shutil.copy(ROOT / "public/_headers", dist)
            with sync_playwright() as automation:
                executable = Path("/usr/bin/chromium")
                browser = automation.chromium.launch(executable_path=str(executable) if executable.exists() else None)
                test_concurrent_and_legacy(browser, origin)
                test_commit_boundary(browser, origin)
                test_isolation(browser, origin)
                test_reopen_without_result(browser, origin)
                test_regular_app(browser, active_origin)
                print("PASS Chromium: concorrência, limite entre guard e commit, recuperação, ZIP e isolamento. Aplicativo normal sem adoção.")
                print("Migração Chromium (ms):", json.dumps({
                    count: measure(browser, origin + "/stable/", count) for count in (100, 1000, 10000)
                }, sort_keys=True))
                browser.close()
        finally:
            for service in (server, active):
                service.shutdown()
                service.server_close()


if __name__ == "__main__":
    main()
