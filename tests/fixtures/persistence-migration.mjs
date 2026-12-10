import { syntheticCreditState } from "./credit-ledger.mjs";
import { validate } from "../../src/finance/model.ts";
import { applyPorquinho } from "../../src/finance/porquinho/commands.ts";
import { inspectFile, withReceipts } from "../../src/finance/receipts/model.ts";

export const migrationBuild = "e62a7f5";
export const migrationApproval = {
  confirmed: true, backupSaved: true, otherTabsClosed: true, transition: "dedicated-session", build: migrationBuild,
};

export function migrationState(years = [2025]) {
  let state = syntheticCreditState();
  for (const year of years) for (let month = 1; month <= 12; month++) {
    const period = year + "-" + String(month).padStart(2, "0");
    for (const [legacyKind, amountCents] of [["income", 120000 + month], ["out", 20000 + month]]) {
      state.transactions.push({
        id: period + ":" + legacyKind, description: "Histórico sintético", period, legacyKind, amountCents,
        accountId: "legacy-cash", category: "Sintética", owner: "self", status: "received", confirmed: true, note: "",
      });
    }
  }
  state = applyPorquinho(state, { type: "create", item: {
    id: "piggy-test", name: "Porquinho sintético", institution: "Instituição sintética", openingCents: 50000,
    referenceDate: "2026-01-01", initialCdiPercent: null,
  } });
  state = applyPorquinho(state, { type: "allocate", id: "piggy-test", goalId: "synthetic-goal", amountCents: 2500 });
  state.importHistory = { version: 1, batches: [{
    id: "lote-sintetico", at: "2026-11-15T12:00:00.000Z", files: ["a".repeat(64)],
    rows: [{ file: 0, row: "b".repeat(64), targets: [{ kind: "operation", id: "i" }] }],
  }] };
  state.migration = { sourceHash: "c".repeat(64), at: "2026-11-15T12:00:00.000Z", original: { synthetic: true } };
  state.revision = 17;
  validate(state);
  return state;
}

export async function migrationReceipt(state) {
  const file = new Blob(["%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n"], { type: "application/pdf" });
  const pending = await inspectFile(file, "comprovante-sintetico.pdf", "application/pdf");
  const receipt = { ...pending.receipt, target: { kind: "settlement", id: "s-i" } };
  return { pending, state: withReceipts(state, [receipt]) };
}

export function saveReceiptForTest(pending) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("finly-receipts", 1);
    open.onupgradeneeded = () => {
      open.result.createObjectStore("files", { keyPath: "hash" });
      open.result.createObjectStore("journal", { keyPath: "id" });
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("files", "readwrite");
      tx.objectStore("files").put({ hash: pending.receipt.sha256, blob: pending.blob });
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}
