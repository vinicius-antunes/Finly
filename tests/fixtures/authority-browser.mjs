import { syntheticCreditState } from "./credit-ledger.mjs";
import { syntheticPerformanceState } from "./performance.mjs";
import { createOperationId, openFinancialPersistence } from "../../src/finance/persistence/index.ts";
import { confirmedSnapshot, financialAuthority, recoverPendingWrite, saveConfirmed } from "../../src/finance/persistence/runtime.ts";
import { readContent } from "../../src/finance/importer/read.ts";
import { interpret } from "../../src/finance/importer/interpretation/engine.ts";
import { confirmExperimentalImport, confirmImport, prepareImport } from "../../src/finance/importer/integration/index.ts";
import { confirmReversal, prepareReversal } from "../../src/finance/importer/integration/reversal.ts";
import { postOperation, recordInstallmentPayments, recordTransfer, reverseInvoicePayment } from "../../src/finance/entry-system/commands.ts";
import { move } from "../../src/finance/planning/rules.ts";
import { savePorquinho } from "../../src/finance/porquinho/commands.ts";
import { inspectFile, withReceipts } from "../../src/finance/receipts/model.ts";
import { cleanOrphans, coordinatedSave, listBlobs, restoreAuthorityBackup } from "../../src/finance/receipts/storage.ts";
import { exportZip, importZip } from "../../src/finance/receipts/zip.ts";
import { encryptBackup, decryptBackup } from "../../src/finance/backup-advanced/encryption.ts";
import { prepareBackup } from "../../src/finance/backup.ts";
import { adoptMigration, authorizeMigration, prepareMigration, verifyMigrationBackup } from "../../src/finance/persistence/migration/index.ts";

const day = "2026-11-20";
const clock = day + "T12:00:00.000Z";
// Object keys carry no meaning: a restored backup keeps every value but rebuilds the state in its own key order.
// Lists stay ordered, because there the position is data.
const canonical = value => JSON.stringify(value, (_, item) => item && typeof item === "object" && !Array.isArray(item)
  ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a < b ? -1 : 1)) : item);
const equal = (found, expected) => {
  if (canonical(found) !== canonical(expected))
    throw Error("Esperado " + JSON.stringify(expected) + ", obtido " + JSON.stringify(found));
};
const reject = async (operation, code) => {
  try { await operation(); } catch (error) {
    if (code) equal(error.code, code);
    return;
  }
  throw Error("Operação deveria ter sido recusada");
};
const write = async (base, changes, options) => saveConfirmed(
  { ...base.state, ...changes, revision: base.revision + 1 }, base.token, options,
);

function manual(base, id, amountCents) {
  const { entryLedger: ledger } = base.state;
  return write(base, { entryLedger: postOperation(ledger, {
    id, type: "expense", amountCents, description: id, period: "2026-11", operationDate: day,
    accountId: ledger.accounts[0].id, cancelled: false,
  }) });
}

async function readImport(base, label, count, years = false) {
  const accounts = base.state.entryLedger.accounts;
  const raw = ["Data;Descrição;Valor;Tipo;Conta;Moeda;Status;Vencimento"];
  for (let i = 0; i < count; i += 1) {
    const date = years ? `${2024 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, "0")}-03` : "2025-01-03";
    raw.push(`${date};${label} ${i};-12,34;Despesa;${accounts[0].name};BRL;Pendente;${date}`);
  }
  const bytes = new TextEncoder().encode(raw.join("\n"));
  const { result } = await readContent({ name: "sintetico.csv", index: 1, size: bytes.length }, bytes);
  return interpret([result], { catalog: { accounts } });
}

function reviewImport(interpretation, candidates = interpretation.candidates) {
  return prepareImport({ interpretation, at: clock,
    selection: candidates.map(candidate => ({ candidateId: candidate.id, reviewed: true })) });
}

async function importReview(base, label, count = 1) {
  const review = await reviewImport(await readImport(base, label, count));
  equal(review.persistence.available, true);
  return review;
}

const actions = new Map();
window.authorityTest = {
  async importVolume(count) {
    const stages = {};
    async function measure(label, work) {
      const start = performance.now();
      const result = await work();
      stages[label] = Math.round(performance.now() - start);
      return result;
    }
    const before = await confirmedSnapshot();
    const interpreted = await measure("lerInterpretar", () => readImport(before, "Volume sintético", count));
    equal(interpreted.candidates.length, count);
    const review = await measure("preparar", () => reviewImport(interpreted));
    if (!review.canConfirm) {
      equal((await confirmedSnapshot()).token, before.token);
      return { ...stages, capacidade: review.capacity?.jsonBytes, impedimentos: review.issues };
    }
    equal(review.impact.years[0].expenses, String(count * 1234));
    const confirmed = await measure("confirmar", () => confirmImport(review, true));
    const after = (await confirmedSnapshot()).state;
    const added = after.entryLedger.operations.slice(before.state.entryLedger.operations.length);
    equal(added.length, count);
    equal(new Set(added.map(row => row.id)).size, count);
    equal(added.reduce((sum, row) => sum + row.amountCents, 0), count * 1234);
    equal(confirmed.sequence, before.sequence + 1);
    const undo = await measure("prepararReversao", () => prepareReversal(review.sessionId));
    equal(undo.impact.years[0].expenses, String(-count * 1234));
    const reversed = await measure("reverter", () => confirmReversal(undo, true));
    const final = await confirmedSnapshot();
    equal(reversed.sequence, confirmed.sequence + 1);
    equal(final.state.entryLedger, before.state.entryLedger);
    equal(!!final.state.importHistory.batches[0].reversedAt, true);
    return { ...stages, capacidade: review.capacity.jsonBytes, gravados: count };
  },
  /** Same flow as importVolume, one stage per call, so the suite can sample the live heap between stages. */
  async importStage(stage, count) {
    const run = window.importRun ??= {};
    if (stage === "read") {
      run.before = await confirmedSnapshot();
      run.interpreted = await readImport(run.before, "Volume sintético", count);
    } else if (stage === "review") run.review = await reviewImport(run.interpreted);
    else if (stage === "confirm") run.confirmed = await confirmImport(run.review, true);
    else if (stage === "undo") {
      run.undo = await prepareReversal(run.review.sessionId);
      await confirmReversal(run.undo, true);
    } else if (stage === "release") window.importRun = undefined;
    return stage;
  },
  async initialize(count) {
    const state = count ? syntheticPerformanceState(count) : syntheticCreditState();
    if (count) {
      const cards = syntheticCreditState().entryLedger;
      for (const [field, rows] of Object.entries(cards))
        if (Array.isArray(rows)) state.entryLedger[field] = [...(state.entryLedger[field] ?? []), ...rows];
    }
    await (await financialAuthority()).initialize(state, createOperationId(null), "new-installation");
    return (await confirmedSnapshot()).token;
  },
  async initializeSchemaOne(legacyBackup = false) {
    const base = syntheticCreditState();
    let state = base;
    if (legacyBackup) {
      const blob = new Blob(["%PDF-1.4\nArquivo da origem anterior\n%%EOF\n"], { type: "application/pdf" });
      const pending = await inspectFile(blob, "origem-antiga.pdf", blob.type);
      state = withReceipts(base, [{ ...pending.receipt, target: { kind: "operation", id: base.entryLedger.operations[0].id } }]);
      await coordinatedSave(state, [pending], null);
    }
    if (legacyBackup) {
      const zip = await exportZip(state);
      const build = "80733e0";
      const draft = await prepareMigration(build);
      const backup = await verifyMigrationBackup(draft, { format: "zip", file: new Blob([zip]) });
      const result = await adoptMigration(authorizeMigration(draft, backup, {
        confirmed: true, backupSaved: true, otherTabsClosed: true, transition: "dedicated-session", build,
      }));
      equal(result.status, "adopted");
      return { receipt: result.adoption.initial, state: JSON.parse(JSON.stringify(state)), zip: Array.from(zip) };
    }
    const store = await openFinancialPersistence();
    try {
      const receipt = (await store.initialize(state, createOperationId(null), "new-installation")).receipt;
      return { receipt, state: JSON.parse(JSON.stringify(state)) };
    } finally { store.close(); }
  },
  async prepare(kind, id) {
    const base = await confirmedSnapshot();
    let action;
    const { entryLedger: ledger } = base.state;
    if (kind === "manual") action = () => manual(base, id, 1875);
    if (kind === "account") action = () => write(base, { entryLedger: { ...ledger, accounts: ledger.accounts.map(
      (account, index) => index === 0 ? { ...account, name: id } : account,
    ) } });
    if (kind === "transfer") action = () => write(base, { entryLedger: recordTransfer(ledger, {
      id, amountCents: 312, date: day, confirmed: true, fromAccountId: "cash-a", toAccountId: "cash-b",
      period: "2026-11", note: "",
    }) });
    if (kind === "plan") action = () => {
      const plan = base.state.planning;
      return write(base, { planning: { ...plan, goals: [
        move(plan.goals[0], 444, day, "2026-11", id),
      ] } });
    };
    if (kind === "pig") action = () => savePorquinho(base.token, { type: "create", item: {
      id, name: "Porquinho sintético", institution: "Banco de teste", openingCents: 2222,
      referenceDate: day, initialCdiPercent: null,
    } }, base.state);
    if (kind === "payment") action = () => {
      const invoice = ledger.invoices.find(item => item.cardId === "second-card" && item.period === "2026-11");
      return write(base, { entryLedger: recordInstallmentPayments(ledger, {
        id, date: day, today: day, accountId: "cash-a", advance: false,
        rows: [{ operationId: invoice.installmentIds[0], amountCents: 50 }],
      }) });
    };
    if (kind === "reversal") action = () => write(base, { entryLedger:
      reverseInvoicePayment(ledger, ledger.invoicePayments[0], id, day, "Estorno sintético"),
    });
    if (kind === "import") {
      const preview = await importReview(base, id);
      await reject(() => confirmImport(preview, false));
      action = () => confirmImport(preview, true);
    }
    if (kind === "restore") {
      const restored = await prepareBackup(JSON.stringify(base.state));
      action = () => coordinatedSave(restored, [], base.token, undefined, undefined, "restore");
    }
    if (kind === "receipt") {
      const blob = new Blob(["%PDF-1.4\nDocumento sintético\n%%EOF\n"], { type: "application/pdf" });
      const pending = await inspectFile(blob, "sintetico.pdf", blob.type);
      const row = { ...pending.receipt, target: { kind: "operation", id: ledger.operations[0].id } };
      action = () => write(base, withReceipts(base.state, [row]), { receipts: [pending] });
    }
    if (kind === "clean") action = () => cleanOrphans(base.token);
    if (!action) throw Error("Ação de teste desconhecida " + kind);
    actions.set(id, action);
    return base.token;
  },
  async run(id) {
    try { await actions.get(id)(); return true; }
    catch (error) { return error.message; }
  },
  async backup() {
    const current = await confirmedSnapshot();
    const json = await prepareBackup(JSON.stringify(current.state));
    equal(json, current.state);
    const zip = await exportZip(current.state);
    const password = "senha sintética do teste";
    const encrypted = await encryptBackup(zip, password);
    await reject(() => decryptBackup(encrypted, "senha incorreta"));
    const result = await importZip(new Blob([await decryptBackup(encrypted, password)]));
    equal(result.state, current.state);
    equal(result.pending.length, current.state.receipts?.length ?? 0);
    await coordinatedSave(result.state, result.pending, current.token, undefined, undefined, "restore");
    const store = await financialAuthority();
    equal((await store.recoveryPoint()).state, current.state);
    const next = await confirmedSnapshot();
    equal(next.sequence, current.sequence + 1);
    equal(next.revision, current.revision);
    if (next.token === current.token) throw Error("Restauração reutilizou token");
    const withoutFiles = await restoreAuthorityBackup(withReceipts(next.state, []), [], next.token);
    await cleanOrphans(withoutFiles.token);
    const point = await store.recoveryPoint();
    equal(point.state, current.state);
    equal((await listBlobs()).length, 1);
    await restoreAuthorityBackup(await prepareBackup(point.raw), [], withoutFiles.token);
    equal((await confirmedSnapshot()).state, current.state);
    return (await listBlobs()).length;
  },
  async refusesCorruptLocalRestore() {
    const before = await confirmedSnapshot();
    await reject(() => restoreAuthorityBackup(before.state, [], before.token));
    equal((await confirmedSnapshot()).token, before.token);
  },
  async restoreArchive(bytes) {
    const before = await confirmedSnapshot();
    const restored = await importZip(new Blob([Uint8Array.from(bytes)]));
    return (await restoreAuthorityBackup(restored.state, restored.pending, before.token)).receipt;
  },
  async importHistory() {
    const base = await confirmedSnapshot();
    const interpretation = await readImport(base, "Registro multianual", 24, true);
    const first = await confirmImport(await reviewImport(interpretation, interpretation.candidates.slice(0, 12)), true);
    equal(first.sequence, base.sequence + 1);
    const partiallyRepeated = await reviewImport(interpretation);
    equal(partiallyRepeated.canConfirm, false);
    equal(partiallyRepeated.rows.filter(row => row.duplicate.status === "proven").length, 12);
    const second = await confirmExperimentalImport(await reviewImport(interpretation, interpretation.candidates.slice(12)), true);
    equal(second.sequence, first.sequence + 1);
    const repeated = await reviewImport(interpretation);
    equal(repeated.rows.filter(row => row.duplicate.status === "proven").length, 24);
    await reject(() => confirmImport(repeated, true));
    const current = await confirmedSnapshot();
    equal(current.token, second.token);
    const imported = current.state.entryLedger.operations.filter(row => row.description.startsWith("Registro multianual"));
    equal(imported.length, 24);
    for (const year of ["2024", "2025"]) {
      const rows = imported.filter(row => row.period.startsWith(year));
      equal(new Set(rows.map(row => row.period)).size, 12);
      equal(rows.reduce((sum, row) => sum + row.amountCents, 0), 14808);
    }
    equal(current.state.importHistory.batches.length, 2);
    const zip = await exportZip(current.state);
    const restored = await importZip(new Blob([zip]));
    await restoreAuthorityBackup(restored.state, restored.pending, current.token);
    equal((await confirmedSnapshot()).state, current.state);
  },
  async adoptedImportIsBlocked() {
    const before = await confirmedSnapshot();
    const review = await reviewImport(await readImport(before, "Importação na origem antiga", 1));
    equal(review.canConfirm, true);
    equal(review.persistence.available, false);
    await reject(() => confirmImport(review, true));
    await reject(() => confirmExperimentalImport(review, true));
    equal((await confirmedSnapshot()).token, before.token);
  },
  async failures() {
    const store = await financialAuthority();
    const before = await confirmedSnapshot();
    const put = IDBObjectStore.prototype.put;
    const add = IDBObjectStore.prototype.add;
    const quota = function (original, ...args) {
      if (this.name === "operations") throw new DOMException("quota", "QuotaExceededError");
      return original.apply(this, args);
    };
    IDBObjectStore.prototype.put = function (...args) { return quota.call(this, put, ...args); };
    IDBObjectStore.prototype.add = function (...args) { return quota.call(this, add, ...args); };
    try { await reject(() => manual(before, "quota", 123), "quota"); }
    finally { IDBObjectStore.prototype.put = put; IDBObjectStore.prototype.add = add; }
    equal((await confirmedSnapshot()).token, before.token);
    const cancelled = new AbortController();
    cancelled.abort();
    await reject(() => write(before, { notificationReads: {} }, { signal: cancelled.signal }), "aborted");
    equal((await confirmedSnapshot()).token, before.token);
    const read = store.read;
    let reads = 0;
    store.read = () => ++reads === 2 ? Promise.reject(Error("Resposta interrompida")) : read();
    let saved;
    try { saved = await manual(before, "confirmacao-interrompida", 87); }
    finally { store.read = read; }
    const after = await confirmedSnapshot();
    equal(after.sequence, before.sequence + 1);
    equal(saved.receipt.operationId, after.operationId);
    await reject(() => manual(after, "tentativa-incerta", 87), "outcome-unknown");
    // Replaying the committed identity does not advance the head.
    const explicit = await openFinancialPersistence();
    try { equal((await explicit.commit(after.state, after.operationId)).replayed, true); }
    finally { explicit.close(); }
    equal((await confirmedSnapshot()).token, after.token);
    equal(localStorage.getItem("finly-lab-v1:finly-v2"), null);
    return after.operationId;
  },
  async responseLost(withPeer) {
    const store = await financialAuthority();
    const before = await confirmedSnapshot();
    const commit = store.commit;
    store.commit = async (...args) => {
      await commit(...args);
      if (withPeer) {
        const channel = new BroadcastChannel("authority-receipt-test");
        await new Promise((resolve, reject) => {
          channel.onmessage = event => event.data === true ? resolve() : reject(Error(String(event.data)));
          channel.postMessage("committed");
        }).finally(() => channel.close());
      }
      throw Error("Resposta ao commit interrompida");
    };
    let result;
    try { result = await manual(before, "recibo-confirmado", 2345); }
    finally { store.commit = commit; }
    equal(result.receipt.sequence, before.sequence + 1);
    equal(result.sequence, before.sequence + (withPeer ? 2 : 1));
    equal(result.state.entryLedger.operations.filter(row => row.id === "recibo-confirmado").length, 1);
    return [result.receipt.operationId, result.operationId];
  },
  armSecondWrite() {
    const channel = new BroadcastChannel("authority-receipt-test");
    channel.onmessage = async () => {
      try {
        await manual(await confirmedSnapshot(), "segunda-operacao-legitima", 110);
        channel.postMessage(true);
      } catch (error) { channel.postMessage(error.message); }
      finally { channel.close(); }
    };
    window.secondWriteChannel = channel;
  },
  async recover(id) {
    const result = await recoverPendingWrite();
    equal(result.status, "confirmed");
    equal(result.receipt.operationId, id);
    return result.receipt.sequence;
  },
  async uncertainImport() {
    const store = await financialAuthority();
    const before = await confirmedSnapshot();
    const review = await importReview(before, "Importação incerta");
    const commit = store.commit, status = store.operationStatus;
    store.commit = async (...args) => {
      await commit(...args);
      throw Error("Resposta à importação interrompida");
    };
    store.operationStatus = () => Promise.reject(Error("Recibo temporariamente indisponível"));
    try { await reject(() => confirmImport(review, true), "outcome-unknown"); }
    finally { store.commit = commit; store.operationStatus = status; }
    const after = await confirmedSnapshot();
    equal(after.sequence, before.sequence + 1);
    equal(after.state.importHistory.batches.length, 1);
    equal(after.state.entryLedger.operations.filter(row => row.description === "Importação incerta 0").length, 1);
    const pendingReview = await reviewImport(await readImport(after, "Outra importação ainda bloqueada", 1));
    equal(pendingReview.canConfirm, true);
    equal(pendingReview.persistence.available, false);
    await reject(() => confirmImport(pendingReview, true), "outcome-unknown");
    equal((await confirmedSnapshot()).token, after.token);
    return after.operationId;
  },
  async watchNext() {
    const store = await financialAuthority();
    const now = await confirmedSnapshot();
    const stop = store.subscribe(async () => {
      const snapshot = await confirmedSnapshot();
      if (snapshot.sequence <= now.sequence) return;
      window.nextObserved = snapshot.token;
      stop();
    });
  },
  async measurePropagation() {
    const base = await confirmedSnapshot();
    return (await manual(base, "benchmark-sincronizacao", 99)).receipt.token;
  },
  async benchmark() {
    const measured = {};
    async function measure(name, action) {
      const start = performance.now();
      const result = await action();
      measured[name] = Math.round((performance.now() - start) * 10) / 10;
      return result;
    }
    const state = await measure("leitura", confirmedSnapshot);
    const after = await measure("cadastro", () => manual(state, "individual-benchmark", 12345));
    const ledger = after.state.entryLedger;
    const invoice = ledger.invoices.find(row => row.cardId === "second-card" && row.period === "2026-11");
    const paid = await measure("pagamento", () => write(after, { entryLedger: recordInstallmentPayments(ledger, {
      id: "bench-pagamento", date: day, today: day, accountId: "cash-a", advance: false,
      rows: [{ operationId: invoice.installmentIds[0], amountCents: 50 }],
    }) }));
    const review = await measure("previa25", () => importReview(paid, "Lote sintético", 25));
    await measure("gravação25", () => confirmExperimentalImport(review, true));
    const current = await confirmedSnapshot();
    const zip = await measure("backupZIP", () => exportZip(current.state));
    const restored = await measure("préviaZIP", () => importZip(new Blob([zip])));
    await measure("confirmaçãoZIP", () => saveConfirmed(restored.state, current.token, { kind: "restore", receipts: restored.pending }));
    return measured;
  },
};
