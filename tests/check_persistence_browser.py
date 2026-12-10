"""Use disposable Chromium profiles to exercise the isolated financial store."""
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

MODULE = """async (connect = true) => {
  const { openFinancialPersistence, createOperationId } = await persistence();
  if (connect) globalThis.store = await openFinancialPersistence();
  globalThis.operationId = createOperationId;
  globalThis.propose = (current, prefix, size = 1) => {
    const { state } = current;
    const additions = Array.from({ length: size }, (_, position) => ({
      id: prefix + "-" + position, type: "income", description: "Receita sintética",
      amountCents: 1200 + position, period: "2026-11", operationDate: "2026-11-15",
      accountId: state.entryLedger.accounts[0].id, cancelled: false,
    }));
    return { ...state, revision: state.revision + 1,
      entryLedger: { ...state.entryLedger, operations: [...state.entryLedger.operations, ...additions] } };
  };
  globalThis.response = promise => promise.then(value => value, error => ({ error: error.code }));
  globalThis.arm = action => {
    globalThis.pending = new Promise(resolve => {
      const barrier = new BroadcastChannel("finly-teste-de-concorrencia");
      barrier.onmessage = () => { barrier.close(); resolve(response(action())); };
    });
  };
}"""


def page_for(context, url, connect=True):
    page = context.new_page()
    page.goto(url)
    page.wait_for_function("typeof persistence === 'function'")
    page.evaluate(MODULE, connect)
    return page


def release_race(page):
    page.evaluate("""() => {
      const barrier = new BroadcastChannel("finly-teste-de-concorrencia");
      barrier.postMessage("iniciar");
      barrier.close();
    }""")


def race_and_recovery(browser, origin):
    with browser.new_context() as context:
        a = page_for(context, origin + "/stable/")
        b = page_for(context, origin + "/stable/")
        original = a.evaluate("""async () => {
          const { syntheticCreditState } = await credit();
          const serialized = JSON.stringify(syntheticCreditState());
          localStorage.setItem("finly-v2", serialized);
          localStorage.setItem("saldoclaro-v1", '{"version":1}');
          localStorage.setItem("finly-lab-v1:finly-v2", "laboratório fictício");
          return serialized;
        }""")
        before = json.loads(original)
        for tab in (a, b):
            tab.evaluate("""() => {
              globalThis.notices = 0;
              store.subscribe(() => { notices++; });
              // A write can complete without Web Locks and without accessing LocalStorage.
              Object.defineProperty(navigator, "locks", { value: undefined });
              const set = Storage.prototype.setItem;
              Storage.prototype.setItem = function (key, value) {
                if (key === "finly-v2" || key === "saldoclaro-v1" || key === "finly-lab-v1:finly-v2")
                  throw Error("A camada IndexedDB tentou gravar LocalStorage.");
                return set.call(this, key, value);
              };
            }""")
        ids = [tab.evaluate("operationId(null)") for tab in (a, b)]
        for tab, op in zip((a, b), ids):
            tab.evaluate("""([raw, id]) => {
              arm(() => store.initialize(JSON.parse(raw), id, "existing-v2"));
            }""", [original, op])
        release_race(a)
        outcomes = [tab.evaluate("pending") for tab in (a, b)]
        winners = [outcome["receipt"] for outcome in outcomes if "receipt" in outcome]
        assert len(winners) == 1 and {"error": "conflict"} in outcomes, outcomes
        init = winners[0]
        assert init["sequence"] == 1 and init["revision"] == before["revision"] and init["operationId"] in ids
        assert a.evaluate("async () => (await store.read()).state") == before
        for tab in (a, b):
            tab.wait_for_function("notices === 1")
            tab.evaluate("async () => { globalThis.base = await store.read(); }")
        races = [tab.evaluate("operationId(base.token)") for tab in (a, b)]
        for tab, op, name in zip((a, b), races, ("alfa", "beta")):
            tab.evaluate("""([id, name]) => {
              globalThis.candidate = propose(base, name);
              arm(() => store.commit(candidate, id));
            }""", [op, name])
        release_race(a)
        outcomes = [tab.evaluate("pending") for tab in (a, b)]
        winners = [i for i, outcome in enumerate(outcomes) if "receipt" in outcome]
        assert len(winners) == 1 and outcomes[1 - winners[0]] == {"error": "conflict"}
        who = winners[0]
        receipt = outcomes[who]["receipt"]
        assert receipt["sequence"] == 2 and receipt["revision"] == before["revision"] + 1
        assert receipt["operationId"] == races[who] and receipt["token"] != init["token"]
        saved = a.evaluate("store.read()")
        op = saved["state"]["entryLedger"]["operations"][-1]
        assert op["id"] == ("alfa-0" if who == 0 else "beta-0") and op["amountCents"] == 1200
        assert saved["state"]["entryLedger"]["operations"][:-1] == before["entryLedger"]["operations"]
        assert saved["state"]["entryLedger"]["invoicePayments"] == before["entryLedger"]["invoicePayments"]
        assert saved["state"]["entryLedger"]["settlements"] == before["entryLedger"]["settlements"]
        assert saved["state"]["planning"] == before["planning"]
        assert b.evaluate("id => store.operationStatus(id)", races[1 - who]) == {"status": "not-committed"}
        for tab in (a, b):
            tab.wait_for_function("notices === 2")
        replay = b.evaluate("([id, state]) => store.commit(state, id)", [races[who], saved["state"]])
        assert replay == {"receipt": receipt, "replayed": True}

        failing = b.evaluate("""async () => {
          const current = await store.read();
          globalThis.next = propose(current, "interrompida");
          globalThis.interrupted = operationId(current.token);
          const add = IDBObjectStore.prototype.add;
          IDBObjectStore.prototype.add = function (...args) {
            const request = add.apply(this, args);
            if (this.name === "operations") request.onsuccess = () => this.transaction.abort();
            return request;
          };
          try { return await response(store.commit(next, interrupted)); }
          finally { IDBObjectStore.prototype.add = add; }
        }""")
        assert failing == {"error": "aborted"}
        interrupted = b.evaluate("interrupted")
        assert a.evaluate("store.read()") == saved
        assert a.evaluate("id => store.operationStatus(id)", interrupted) == {"status": "unconfirmed"}

        assert b.evaluate("""() => {
          BroadcastChannel.prototype.postMessage = () => { throw Error("Notificação interrompida"); };
          void store.commit(next, interrupted);
          return interrupted;
        }""") == interrupted
        # wait_for_function treats a Promise as truthy before its result is available.
        observed = a.evaluate("""async id => {
          const deadline = performance.now() + 10000;
          let outcome;
          do {
            outcome = await store.operationStatus(id);
            if (outcome.status === 'confirmed') return outcome;
            await new Promise(resolve => setTimeout(resolve, 25));
          } while (performance.now() < deadline);
          return outcome;
        }""", interrupted)
        assert observed["status"] == "confirmed", observed
        b.close()
        reopened = page_for(context, origin + "/stable/")
        recovered = reopened.evaluate("id => store.operationStatus(id)", interrupted)
        assert recovered["receipt"]["sequence"] == 3 and recovered["receipt"]["operationId"] == interrupted
        recovered_state = reopened.evaluate("store.read()")
        assert recovered_state["state"]["entryLedger"]["operations"][-1]["id"] == "interrompida-0"
        assert recovered_state["state"]["entryLedger"]["operations"][-1]["amountCents"] == 1200
        assert reopened.evaluate("([state, id]) => store.commit(state, id)", [recovered_state["state"], interrupted])["replayed"]
        assert (reopened.evaluate("store.read()"))["sequence"] == 3
        changed = reopened.evaluate("""async state => {
          const current = await store.read();
          const first = await store.commit(state, operationId(current.token), { kind: "restore" });
          const second = await store.commit(state, operationId(first.receipt.token), { kind: "restore" });
          return [first.receipt, second.receipt];
        }""", before)
        assert [item["sequence"] for item in changed] == [4, 5]
        assert changed[0]["revision"] == changed[1]["revision"] == before["revision"]
        assert len({init["token"], changed[0]["token"], changed[1]["token"]}) == 3
        assert reopened.evaluate("""async token => response(store.commit(
          propose(await store.read(), "aba"), operationId(token)))""", init["token"]) == {"error": "conflict"}
        assert reopened.evaluate("async () => (await store.read()).state") == before

        lab = page_for(context, origin + "/lab/")
        assert lab.evaluate("store.read()") is None
        assert lab.evaluate("(id) => response(store.operationStatus(id))", interrupted) == {"error": "invalid-operation"}
        assert lab.evaluate("state => response(store.initialize(state, operationId(null), 'existing-v2'))", before) == {"error": "invalid-state"}
        a.wait_for_function("notices === 4")
        a.evaluate("globalThis.beforeLab = notices")
        lab_receipt = lab.evaluate("""async () => {
          const { syntheticCreditState } = await credit();
          const state = syntheticCreditState();
          return (await store.initialize(state, operationId(null), "new-installation")).receipt;
        }""")
        assert lab_receipt["sequence"] == 1 and lab_receipt["token"].startswith("finly-lab-v1:")
        assert a.evaluate("id => response(store.operationStatus(id))", lab_receipt["operationId"]) == {"error": "invalid-operation"}
        assert a.evaluate("async () => (await store.read()).token") == changed[1]["token"]
        assert lab.evaluate("async () => (await store.read()).state.experimentalProfile") == "finly-lab-v1"
        assert a.evaluate("notices === beforeLab")
        assert a.evaluate("JSON.parse(localStorage.getItem('finly-v2'))") == before
        assert a.evaluate("localStorage.getItem('saldoclaro-v1')") == '{"version":1}'
        assert a.evaluate("localStorage.getItem('finly-lab-v1:finly-v2')") == "laboratório fictício"

        names = a.evaluate("async () => (await indexedDB.databases()).map(item => item.name).sort()")
        assert names == ["finly-financial-state", "finly-lab-v1:finly-financial-state"]

        recorded_ids = a.evaluate("""() => new Promise((resolve, reject) => {
          const open = indexedDB.open("finly-financial-state", 1);
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const db = open.result;
            const tx = db.transaction("operations", "readonly");
            const ids = tx.objectStore("operations").getAllKeys();
            tx.oncomplete = () => { db.close(); resolve(ids.result); };
            tx.onabort = () => { db.close(); reject(tx.error); };
          };
        })""")
        assert len(recorded_ids) == 5
        assert set(recorded_ids) == {init["operationId"], receipt["operationId"], interrupted,
                                     changed[0]["operationId"], changed[1]["operationId"]}

        # Hold a real native connection, then request an upgrade from a separate tab.
        # Redirect only the requested version so the first-release opener exercises its blocked handler.
        a.evaluate("""() => new Promise(resolve => {
          const request = indexedDB.open("finly-financial-state", 1);
          request.onsuccess = () => { globalThis.hold = request.result; resolve(); };
        })""")
        assert reopened.evaluate("""async () => {
          const { openFinancialPersistence } = await persistence();
          const open = IDBFactory.prototype.open;
          IDBFactory.prototype.open = function (name, version) { return open.call(this, name, version + 1); };
          try { return await response(openFinancialPersistence()); }
          finally { IDBFactory.prototype.open = open; }
        }""") == {"error": "blocked"}
        a.evaluate("hold.close()")
        last = page_for(context, origin + "/stable/")
        assert last.evaluate("async () => (await store.read()).token") == changed[1]["token"]


def measure(browser, url, count):
    with browser.new_context() as context:
        page = page_for(context, url, connect=False)
        return page.evaluate("""async count => {
          const { openFinancialPersistence } = await persistence();
          const { syntheticPerformanceState } = await performanceFixture();
          const { validate } = await model();
          const timings = {};
          async function timed(name, action) {
            const start = performance.now();
            const value = await action();
            (timings[name] ??= []).push(performance.now() - start);
            return value;
          }
          const state = syntheticPerformanceState(count);
          const writer = await timed("open", openFinancialPersistence);
          await timed("initialize", () => writer.initialize(state, operationId(null), "existing-v2"));
          const other = await openFinancialPersistence();
          for (let i = 0; i < 3; i++) {
            let current = await timed("read", () => writer.read());
            if (i === 0 && current.state.entryLedger.operations.length + current.state.transactions.length !== count) throw Error("Quantidade da fixture");
            let next = propose(current, "single-" + i);
            await timed("validate", () => validate(next));
            await timed("single", () => writer.commit(next, operationId(current.token)));
            current = await writer.read();
            next = propose(current, "batch-" + i, 25);
            await timed("batch25", () => writer.commit(next, operationId(current.token)));
            current = await writer.read();
            const candidates = [propose(current, "race-a-" + i), propose(current, "race-b-" + i)];
            const ids = [operationId(current.token), operationId(current.token)];
            const attempts = await timed("race", () => Promise.allSettled([
              writer.commit(candidates[0], ids[0]), other.commit(candidates[1], ids[1]),
            ]));
            const winner = attempts.find(attempt => attempt.status === "fulfilled");
            if (attempts.filter(attempt => attempt.status === "fulfilled").length !== 1) throw Error("Corrida inesperada");
            await timed("recover", async () => {
              const connection = await openFinancialPersistence();
              try {
                const result = await connection.operationStatus(winner.value.receipt.operationId);
                if (result.status !== "confirmed") throw Error("Recibo ausente");
              } finally { connection.close(); }
            });
          }
          const result = await writer.read();
          if (result.sequence !== 10) throw Error("Quantidade de commits");
          writer.close();
          other.close();
          return Object.fromEntries(Object.entries(timings).map(([name, times]) => [name,
            Number(times.sort((a, b) => a - b)[Math.floor(times.length / 2)].toFixed(2))]));
        }""", count)


def check_quota(browser, origin):
    with browser.new_context() as context:
        page = page_for(context, origin + "/stable/")
        before = page.evaluate("""async () => {
          const { syntheticCreditState } = await credit();
          await store.initialize(syntheticCreditState(), operationId(null), "new-installation");
          globalThis.base = await store.read();
          globalThis.failedId = operationId(base.token);
          return base;
        }""")
        result = page.evaluate("""async () => {
          const add = IDBObjectStore.prototype.add;
          IDBObjectStore.prototype.add = function (...args) {
            if (this.name === "operations") throw new DOMException("quota sintética", "QuotaExceededError");
            return add.apply(this, args);
          };
          try { return await response(store.commit(propose(base, "quota"), failedId)); }
          finally { IDBObjectStore.prototype.add = add; }
        }""")
        assert result == {"error": "quota"}
        assert page.evaluate("store.read()") == before
        assert page.evaluate("store.operationStatus(failedId)") == {"status": "unconfirmed"}
        page.close()
        reopened = page_for(context, origin + "/stable/")
        assert reopened.evaluate("store.read()") == before


def main():
    with TemporaryDirectory(prefix="finly-financial-idb-") as directory:
        harness = Path(directory)
        dist = harness / "dist"
        dist.mkdir()
        server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=dist))
        Thread(target=server.serve_forever, daemon=True).start()
        origin = f"http://127.0.0.1:{server.server_port}"
        try:
            modules = {
                "persistence": "src/finance/persistence/index.ts", "model": "src/finance/model.ts",
                "credit": "tests/fixtures/credit-ledger.mjs", "performanceFixture": "tests/fixtures/performance.mjs",
            }
            (harness / "index.html").write_text('<!doctype html><html lang="pt-BR"><title>Persistência sintética</title>'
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
            with sync_playwright() as p:
                chromium = Path("/usr/bin/chromium")
                browser = p.chromium.launch(executable_path=str(chromium) if chromium.exists() else None)
                race_and_recovery(browser, origin)
                check_quota(browser, origin)
                print("PASS IndexedDB Chromium em duas abas, corrida, recuperação, quota, isolamento, atualização bloqueada e LocalStorage íntegro.")
                print("IndexedDB Chromium (ms):", json.dumps({
                    count: measure(browser, origin + "/stable/", count) for count in (100, 1000, 10000)
                }, sort_keys=True))
                browser.close()
        finally:
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    main()
