import { syntheticCreditState } from "./credit-ledger.mjs";
import { syntheticPerformanceState } from "./performance.mjs";
import { createOperationId, openFinancialPersistence } from "../../src/finance/persistence/index.ts";
import { confirmedSnapshot, financialAuthority, recoverPendingWrite, saveConfirmed } from "../../src/finance/persistence/runtime.ts";
import { readContent } from "../../src/finance/importer/read.ts";
import { interpret } from "../../src/finance/importer/interpretation/engine.ts";
import { confirmExperimentalImport, confirmImport, prepareImport } from "../../src/finance/importer/integration/index.ts";
import { postOperation, recordInstallmentPayments, recordTransfer } from "../../src/finance/entry-system/commands.ts";
import { move } from "../../src/finance/planning/rules.ts";
import { savePorquinho } from "../../src/finance/porquinho/commands.ts";
import { inspectFile, withReceipts } from "../../src/finance/receipts/model.ts";
import { cleanOrphans, coordinatedSave, listBlobs } from "../../src/finance/receipts/storage.ts";
import { exportZip, importZip } from "../../src/finance/receipts/zip.ts";
import { encryptBackup, decryptBackup } from "../../src/finance/backup-advanced/encryption.ts";
import { prepareBackup } from "../../src/finance/backup.ts";

const day = "2026-11-20";
const clock = day + "T12:00:00.000Z";
const equal = (found, expected) => {
  if (JSON.stringify(found) !== JSON.stringify(expected))
    throw Error("Esperado " + JSON.stringify(expected) + ", obtido " + JSON.stringify(found));
};
const reject = async operation => {
  try { await operation(); } catch { return; }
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

async function importReview(base, label, count = 1) {
  const accounts = base.state.entryLedger.accounts;
  const raw = ["Data;Descrição;Valor;Tipo;Conta;Moeda;Status;Vencimento"];
  for (let i = 0; i < count; i += 1)
    raw.push(`2025-01-03;${label} ${i};-12,34;Despesa;${accounts[0].name};BRL;Pendente;2025-01-03`);
  const bytes = new TextEncoder().encode(raw.join("\n"));
  const { result } = await readContent({ name: "sintetico.csv", index: 1, size: bytes.length }, bytes);
  const interpretation = interpret([result], { catalog: { accounts } });
  const review = await prepareImport({ interpretation, at: clock,
    selection: interpretation.candidates.map(candidate => ({ candidateId: candidate.id, reviewed: true })) });
  if (!review.canConfirm) throw Error("Prévia sintética inválida " + JSON.stringify(review.rows[0]));
  return review;
}

const actions = new Map();
window.authorityTest = {
  async initialize(count) {
    const state = count ? syntheticPerformanceState(count) : syntheticCreditState();
    await (await financialAuthority()).initialize(state, createOperationId(null), "new-installation");
    return (await confirmedSnapshot()).token;
  },
  async prepare(kind, id) {
    const base = await confirmedSnapshot();
    let action;
    const { entryLedger: ledger } = base.state;
    if (kind === "manual") action = () => manual(base, id, 1875);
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
    if (kind === "import") {
      const preview = await importReview(base, id);
      await reject(() => confirmImport(preview, true));
      action = () => confirmExperimentalImport(preview, true);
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
    return (await listBlobs()).length;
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
    try { await reject(() => manual(before, "quota", 123)); }
    finally { IDBObjectStore.prototype.put = put; IDBObjectStore.prototype.add = add; }
    equal((await confirmedSnapshot()).token, before.token);
    const cancelled = new AbortController();
    cancelled.abort();
    await reject(() => write(before, { notificationReads: {} }, { signal: cancelled.signal }));
    equal((await confirmedSnapshot()).token, before.token);
    const read = store.read;
    let reads = 0;
    store.read = () => ++reads === 2 ? Promise.reject(Error("Resposta interrompida")) : read();
    try { await reject(() => manual(before, "confirmacao-interrompida", 87)); }
    finally { store.read = read; }
    const after = await confirmedSnapshot();
    equal(after.sequence, before.sequence + 1);
    // Replaying the committed identity does not advance the head.
    const explicit = await openFinancialPersistence();
    try { equal((await explicit.commit(after.state, after.operationId)).replayed, true); }
    finally { explicit.close(); }
    equal((await confirmedSnapshot()).token, after.token);
    equal(localStorage.getItem("finly-lab-v1:finly-v2"), null);
    return after.operationId;
  },
  async recover(id) {
    const result = await recoverPendingWrite();
    equal(result.status, "confirmed");
    equal(result.receipt.operationId, id);
    return result.receipt.sequence;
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
    const review = await measure("previa25", () => importReview(after, "Lote sintético", 25));
    await measure("gravação25", () => confirmExperimentalImport(review, true));
    const current = await confirmedSnapshot();
    const zip = await measure("backupZIP", () => exportZip(current.state));
    const restored = await measure("préviaZIP", () => importZip(new Blob([zip])));
    await measure("confirmaçãoZIP", () => saveConfirmed(restored.state, current.token, { kind: "restore", receipts: restored.pending }));
    return measured;
  },
};
