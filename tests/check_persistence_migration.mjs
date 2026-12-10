import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "fake-indexeddb/auto";
import * as migration from "../src/finance/persistence/migration/index.ts";
import { createOperationId, openFinancialPersistence } from "../src/finance/persistence/index.ts";
import { databaseName } from "../src/finance/persistence/database.ts";
import { digest } from "../src/finance/receipts/model.ts";
import { getBlob, listBlobs } from "../src/finance/receipts/storage.ts";
import { migrationState, migrationBuild, migrationApproval, migrationReceipt, saveReceiptForTest } from "./fixtures/persistence-migration.mjs";

const values = new Map();
const key = "finly-v2", legacy = "saldoclaro-v1";
let unreadable = false;
globalThis.localStorage = {
  getItem(name) {
    if (unreadable) throw new DOMException("banco inacessível", "SecurityError");
    return values.get(name) ?? null;
  },
  setItem() { assert.fail("A migração não pode gravar LocalStorage"); },
  removeItem() { assert.fail("A migração não pode remover LocalStorage"); },
};
const legacyRaw = readFileSync(new URL("./fixtures/synthetic-backup-v1.json", import.meta.url), "utf8");
const json = raw => ({ format: "json", file: new Blob([raw]) });
const preview = () => migration.prepareMigration(migrationBuild);
const code = value => ({ code: value });
const inspect = async () => {
  const store = await openFinancialPersistence();
  try { return await store.read(); } finally { store.close(); }
};
const clearForTest = () => new Promise((resolve, reject) => {
  const request = indexedDB.deleteDatabase(databaseName);
  request.onsuccess = resolve;
  request.onerror = () => reject(request.error);
});
const prepareConsent = async () => {
  const draft = await preview();
  const backup = await migration.verifyMigrationBackup(draft, json(values.get(key)));
  return migration.authorizeMigration(draft, backup, migrationApproval);
};
const withAddFault = async (action, fault) => {
  const native = IDBObjectStore.prototype.add;
  IDBObjectStore.prototype.add = function (...args) {
    if (this.name === "authority" && args[1] === "adoption") return fault(this, native, args);
    return native.apply(this, args);
  };
  try { return await action(); } finally { IDBObjectStore.prototype.add = native; }
};

assert.equal((await preview()).source, "empty");
assert.equal(await inspect(), null);
values.set(legacy, legacyRaw);
assert.equal((await preview()).source, "legacy");
const recoveredOld = await migration.prepareMigrationRecovery(json(legacyRaw));
assert.equal(recoveredOld.state.transactions[0].amountCents, 2500);
assert.equal(recoveredOld.state.version, 2);
assert.equal(await inspect(), null);
values.set(legacy, "{invalido");
assert.equal((await preview()).source, "invalid");
values.set(legacy, JSON.stringify({ ...JSON.parse(legacyRaw), entries: [null] }));
assert.equal((await preview()).source, "invalid");
values.set(legacy, legacyRaw);
unreadable = true;
assert.equal((await preview()).source, "unavailable");
unreadable = false;
values.set(key, "{deformado");
assert.equal((await preview()).source, "invalid");
values.set(key, " ".repeat(4 * 1024 * 1024 + 1));
assert.equal((await preview()).blockers[0].code, "source-capacity");
assert.equal(await inspect(), null);

const annual = migrationState([2025]);
const raw = JSON.stringify(annual, null, 2);
values.set(key, raw);
let draft = await preview();
assert.equal(draft.authority, "absent");
assert.equal(draft.eligible, true);
assert.equal(draft.sourceHash, await digest(new TextEncoder().encode(raw)));
assert.equal(draft.summary.accounts, 6);
assert.equal(draft.summary.cards, 2);
assert.equal(draft.summary.installments, 3);
assert.equal(draft.summary.piggies, 1);
assert.equal(draft.summary.goals, 1);
assert.equal(draft.summary.byPeriod.filter(item => item.period.startsWith("2025")).length, 12);
for (const [index, total] of draft.summary.byPeriod.filter(item => item.period.startsWith("2025")).entries()) {
  assert.equal(total.income, 120001 + index);
  assert.equal(total.cash, 20001 + index);
}
const annualTotals = draft.summary.byPeriod.filter(item => item.period.startsWith("2025"));
assert.equal(annualTotals.reduce((sum, period) => sum + period.income, 0), 1440078);
assert.equal(annualTotals.reduce((sum, period) => sum + period.cash, 0), 240078);
await assert.rejects(migration.verifyMigrationBackup(draft, json("{ruim")), code("invalid-backup"));
await assert.rejects(migration.verifyMigrationBackup(draft, json(JSON.stringify({ ...annual, revision: 16 }))), code("backup-different"));
const preserved = await migration.generateMigrationBackup(draft, "json");
assert.equal(await preserved.text(), raw);
const ordering = JSON.stringify(Object.fromEntries(Object.entries(annual).reverse()));
const backup = await migration.verifyMigrationBackup(draft, json(ordering));
assert.equal(backup.fileHash, await digest(new TextEncoder().encode(ordering)));
for (const approval of [{ ...migrationApproval, backupSaved: false }, { ...migrationApproval, otherTabsClosed: false }, { ...migrationApproval, build: "123abcd" }])
  assert.throws(() => migration.authorizeMigration(draft, backup, approval), code("confirmation-required"));
assert.throws(() => migration.authorizeMigration(draft, { ...backup }, migrationApproval), code("confirmation-required"));
await assert.rejects(migration.adoptMigration({ operationId: createOperationId(null) }), code("confirmation-required"));
const first = migration.authorizeMigration(draft, backup, migrationApproval);
assert.equal((await migration.recoverMigration(first.operationId)).status, "not-committed");
values.set(key, raw + " ");
await assert.rejects(migration.adoptMigration(first), code("source-changed"));
await assert.rejects(migration.verifyMigrationBackup(draft, json(raw)), code("source-changed"));
assert.equal(await inspect(), null);
values.set(key, raw);
const second = await prepareConsent();

await assert.rejects(withAddFault(() => migration.adoptMigration(first), () => {
  throw new DOMException("quota sintética", "QuotaExceededError");
}), code("quota"));
assert.equal(await inspect(), null);
assert.equal((await migration.recoverMigration(first.operationId)).status, "not-committed");
await assert.rejects(withAddFault(() => migration.adoptMigration(first), (store, add, args) => {
  const request = add.apply(store, args);
  request.onsuccess = () => store.transaction.abort();
  return request;
}), code("aborted"));
assert.equal(await inspect(), null);

const contenders = await Promise.all([migration.adoptMigration(first), migration.adoptMigration(second)]);
assert.deepEqual(contenders.map(row => row.status).sort(), ["adopted", "other-authority"]);
const winning = contenders.find(row => row.status === "adopted");
assert.equal(winning.adoption.initial.sequence, 1);
assert.equal(winning.adoption.initial.revision, 17);
assert.equal(winning.adoption.initial.operationId, winning.operationId);
assert.equal(winning.adoption.backupHash, winning.operationId === first.operationId ? backup.fileHash : await digest(new TextEncoder().encode(raw)));
const stored = await inspect();
assert.deepEqual(stored.state, JSON.parse(raw));
assert.equal(stored.token, winning.adoption.initial.token);
assert.equal(stored.state.entryLedger.invoicePayments[0].amountCents, 2000);
assert.equal(stored.state.entryLedger.transfers[0].amountCents, 1000);
assert.equal(stored.state.porquinhos.items[0].allocations[0].amountCents, 2500);
assert.equal(stored.state.entryLedger.settlements.find(row => row.operationId === "r").amountCents, 500);
assert.equal(stored.state.importHistory.batches[0].rows[0].targets[0].id, "i");
assert.equal((await migration.adoptMigration(winning.operationId === first.operationId ? first : second)).adoption.initial.token, stored.token);
assert.equal((await migration.recoverMigration(winning.operationId)).status, "adopted");
assert.equal((await preview()).authority, "present");
assert.equal(values.get(key), raw);
assert.equal(values.get(legacy), legacyRaw);
unreadable = true;
assert.equal((await preview()).source, "unavailable");
assert.equal((await preview()).authority, "present");
assert.equal((await migration.recoverMigration(winning.operationId)).status, "verification-pending");
unreadable = false;
assert.equal((await inspect()).adoption.blocked, false);

// A differing LocalStorage after the commit is preserved and blocks later commits in the isolated store.
values.set(key, JSON.stringify({ ...annual, revision: 18 }));
assert.equal((await preview()).authority, "divergent");
const divergence = await migration.recoverMigration(winning.operationId);
assert.equal(divergence.status, "divergent");
assert.equal(divergence.adoption.blocked, true);
values.set(key, raw);
assert.equal((await migration.recoverMigration(winning.operationId)).status, "divergent");
const guarded = await openFinancialPersistence();
try { await assert.rejects(guarded.commit(annual, createOperationId(stored.token)), code("source-changed")); }
finally { guarded.close(); }
assert.deepEqual((await inspect()).state, JSON.parse(raw));

await clearForTest();
const full = await migrationReceipt(migrationState([2024, 2025, 2026]));
values.set(key, JSON.stringify(full.state));
assert.equal((await preview()).blockers[0].code, "receipt-integrity");
assert.equal((await indexedDB.databases()).some(db => db.name === "finly-receipts"), false);
await saveReceiptForTest(full.pending);
draft = await preview();
assert.equal(draft.eligible, true);
assert.equal(draft.summary.receipts, 1);
assert.equal(draft.summary.byPeriod.length >= 36, true);
assert.equal(draft.backup, "complete-required");
await assert.rejects(migration.generateMigrationBackup(draft, "json"), code("backup-needs-files"));
await assert.rejects(migration.verifyMigrationBackup(draft, json(values.get(key))), code("backup-needs-files"));
const zip = await migration.generateMigrationBackup(draft, "zip");
const checkedZip = await migration.verifyMigrationBackup(draft, { format: "zip", file: zip });
assert.equal(checkedZip.receipts, 1);
const password = "senha-sintetica-migracao";
const finly = await migration.generateMigrationBackup(draft, "finly", password);
await assert.rejects(migration.verifyMigrationBackup(draft, { format: "finly", file: finly, password: "senha-errada-sintetica" }), code("invalid-backup"));
const checked = await migration.verifyMigrationBackup(draft, { format: "finly", file: finly, password });
const confirmation = migration.authorizeMigration(draft, checked, migrationApproval);
const normalPost = BroadcastChannel.prototype.postMessage;
BroadcastChannel.prototype.postMessage = () => { throw Error("comunicação sintética indisponível"); };
try { assert.equal((await migration.adoptMigration(confirmation)).status, "adopted"); }
finally { BroadcastChannel.prototype.postMessage = normalPost; }
assert.equal((await migration.recoverMigration(confirmation.operationId)).status, "adopted");
const adopted = await inspect();
assert.deepEqual(adopted.state, JSON.parse(values.get(key)));
assert.equal((await listBlobs(true)).length, 1);
assert.equal(await (await getBlob(full.pending.receipt.sha256, true)).text(), await full.pending.blob.text());
const exported = await migration.prepareMigrationRecovery({ format: "finly", file: finly, password });
assert.deepEqual(exported.state, adopted.state);
assert.equal(exported.pending[0].receipt.target.id, "s-i");
assert.equal(exported.pending[0].receipt.sha256, full.pending.receipt.sha256);
assert.equal(values.get(legacy), legacyRaw);

const original = globalThis.indexedDB;
Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: undefined });
try {
  assert.equal((await preview()).authority, "unavailable");
  assert.equal((await migration.recoverMigration(confirmation.operationId)).status, "unknown");
} finally {
  Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: original });
}
console.log("PASS adoção sintética anual e plurianual, backups JSON/ZIP/.finly, histórico, blobs, concorrência, quota, aborto, replay e recuperação.");
