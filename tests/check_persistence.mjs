import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "fake-indexeddb/auto";
import { createOperationId, openFinancialPersistence } from "../src/finance/persistence/index.ts";
import { authorityStore, databaseName, operationsStore, schemaVersion } from "../src/finance/persistence/database.ts";
import { prepareBackup } from "../src/finance/backup.ts";
import { syntheticCreditState } from "./fixtures/credit-ledger.mjs";

const code = value => ({ name: "PersistenceError", code: value });
const openRaw = (version, upgrade) => new Promise((resolve, reject) => {
  const request = indexedDB.open(databaseName, version);
  request.onupgradeneeded = () => upgrade?.(request.result);
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
const table = (db, stores, mode, action) => new Promise((resolve, reject) => {
  const tx = db.transaction(stores, mode);
  const result = action(tx);
  tx.onabort = () => reject(tx.error);
  tx.oncomplete = () => resolve(result?.result);
});
const before = syntheticCreditState();
const original = JSON.stringify(before);
const income = (state, id, cents) => ({
  ...state,
  revision: state.revision + 1,
  entryLedger: {
    ...state.entryLedger,
    operations: [...state.entryLedger.operations, {
      id, type: "income", description: "Receita sintética", amountCents: cents, period: "2026-11",
      operationDate: "2026-11-20", accountId: "cash-a", cancelled: false,
    }],
  },
});

// The API never reads or changes either LocalStorage key.
const keys = new Map([["finly-v2", original], ["saldoclaro-v1", '{"version":1}']]);
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
  getItem() { assert.fail("Leitura de LocalStorage pela nova persistência"); },
  setItem() { assert.fail("Gravação de LocalStorage pela nova persistência"); },
  removeItem() { assert.fail("Remoção de LocalStorage pela nova persistência"); },
} });
const opened = [];
const open = async () => {
  const store = await openFinancialPersistence();
  opened.push(store);
  return store;
};
let store = await open();
const peer = await open();
let rawDatabase;
try {
  assert.equal(await store.read(), null);
  assert.deepEqual(await store.diagnostics(), { schemaVersion, status: "empty", sequence: 0 });
  const initial = createOperationId(null);
  assert.deepEqual(await store.operationStatus(initial), { status: "unconfirmed" });
  const legacyV2 = await prepareBackup(original);
  const otherInitial = createOperationId(null);
  const contenders = await Promise.allSettled([store.initialize(legacyV2, initial, "existing-v2"),
    peer.initialize(income(before, "init-loser", 543), otherInitial, "backup")]);
  const winner = contenders.findIndex(result => result.status === "fulfilled");
  assert.notEqual(winner, -1);
  assert.equal(contenders[1 - winner].reason.code, "conflict");
  const first = await store.read();
  const winningState = winner === 0 ? before : income(before, "init-loser", 543);
  const initId = winner === 0 ? initial : otherInitial;
  assert.deepEqual(first.state, JSON.parse(JSON.stringify(winningState)));
  assert.equal(first.sequence, 1);
  assert.equal(first.operationId, initId);
  assert.equal(first.origin, winner === 0 ? "existing-v2" : "backup");
  assert.equal((await store.initialize(winningState, initId, first.origin)).replayed, true);
  await assert.rejects(store.initialize(winningState, initId, "new-installation"), code("reused"));

  const alpha = income(first.state, "alpha", 12345);
  const beta = income(first.state, "beta", 98765);
  const ids = [createOperationId(first.token), createOperationId(first.token)];
  const race = await Promise.allSettled([store.commit(alpha, ids[0]), peer.commit(beta, ids[1])]);
  const win = race.findIndex(result => result.status === "fulfilled");
  assert.notEqual(win, -1);
  assert.equal(race[1 - win].reason.code, "conflict");
  const expected = win === 0 ? alpha : beta;
  const saved = await store.read();
  assert.equal(saved.token, race[win].value.receipt.token);
  assert.notEqual(saved.token, first.token);
  assert.equal(saved.operationId, ids[win]);
  assert.equal(saved.sequence, 2);
  assert.deepEqual(saved.state, expected);
  assert.equal(saved.state.entryLedger.operations.at(-1).amountCents, win === 0 ? 12345 : 98765);
  assert.deepEqual(saved.state.entryLedger.settlements, first.state.entryLedger.settlements);
  assert.deepEqual(await peer.operationStatus(ids[1 - win]), { status: "not-committed" });
  assert.equal((await peer.commit(expected, ids[win])).replayed, true);
  await assert.rejects(peer.commit(win === 0 ? beta : alpha, ids[win]), code("reused"));
  assert.equal((await peer.read()).sequence, 2);

  const next = income(saved.state, "after-recovery", 1);
  const rejected = createOperationId(saved.token);
  await assert.rejects(store.commit({ ...next, version: 99 }, rejected), code("invalid-state"));
  await assert.rejects(store.commit({ ...next, unknown: "é".repeat(2 * 1024 * 1024) }, rejected), code("capacity"));
  await assert.rejects(store.commit({ ...next, experimentalProfile: "finly-lab-v1" }, rejected), code("invalid-state"));
  assert.equal((await store.operationStatus(rejected)).status, "unconfirmed");

  // Inject quota after the authority put was queued. Both stores must roll back.
  const add = IDBObjectStore.prototype.add;
  IDBObjectStore.prototype.add = function (...args) {
    if (this.name === operationsStore) throw new DOMException("quota", "QuotaExceededError");
    return add.apply(this, args);
  };
  try { await assert.rejects(store.commit(next, rejected), code("quota")); }
  finally { IDBObjectStore.prototype.add = add; }
  assert.deepEqual(await store.read(), saved);
  assert.equal((await store.operationStatus(rejected)).status, "unconfirmed");

  // Abort after the final request succeeded, before the transaction's complete event.
  IDBObjectStore.prototype.add = function (...args) {
    const req = add.apply(this, args);
    if (this.name === operationsStore) req.onsuccess = () => this.transaction.abort();
    return req;
  };
  try { await assert.rejects(store.commit(next, rejected), code("aborted")); }
  finally { IDBObjectStore.prototype.add = add; }
  assert.deepEqual(await peer.read(), saved);
  assert.deepEqual(await peer.operationStatus(rejected), { status: "unconfirmed" });
  const stopped = new AbortController();
  stopped.abort();
  await assert.rejects(store.commit(next, rejected, { signal: stopped.signal }), code("aborted"));

  // A post-commit communication failure must not change the result or retry.
  const stopListening = store.subscribe(() => { throw Error("Consumidor indisponível"); });
  const post = BroadcastChannel.prototype.postMessage;
  BroadcastChannel.prototype.postMessage = () => { throw Error("Canal indisponível"); };
  let acknowledged;
  try {
    const results = await Promise.all([store.commit(next, rejected), peer.commit(next, rejected)]);
    assert.equal(results.filter(result => result.replayed).length, 1);
    assert.deepEqual(results[0].receipt, results[1].receipt);
    acknowledged = results.find(result => !result.replayed);
  }
  finally {
    stopListening();
    BroadcastChannel.prototype.postMessage = post;
  }
  assert.equal(acknowledged.replayed, false);
  assert.equal(acknowledged.receipt.sequence, 3);
  store.close();
  await assert.rejects(store.read(), code("closed"));
  store = await open();
  assert.deepEqual(await store.operationStatus(rejected), { status: "confirmed", receipt: acknowledged.receipt });
  assert.deepEqual((await store.read()).state, next);
  assert.equal((await store.commit(next, rejected)).replayed, true);

  const legacyState = await prepareBackup(readFileSync(new URL("./fixtures/synthetic-backup-v1.json", import.meta.url), "utf8"));
  const restore = createOperationId(acknowledged.receipt.token);
  await assert.rejects(store.commit(legacyState, restore), code("invalid-revision"));
  const restored = (await store.commit(legacyState, restore, { kind: "restore" })).receipt;
  assert.equal(restored.revision, legacyState.revision);
  assert.notEqual(restored.token, first.token);
  assert.deepEqual((await store.read()).state, legacyState);
  assert.equal((await store.read()).state.transactions[0].amountCents, 2500);
  const identical = (await store.commit(legacyState, createOperationId(restored.token), { kind: "restore" })).receipt;
  assert.equal(identical.revision, restored.revision);
  assert.notEqual(identical.token, restored.token);
  await assert.rejects(store.commit(expected, createOperationId(first.token)), code("conflict"));
  assert.equal((await store.read()).sequence, 5);
  assert.equal(JSON.stringify(await prepareBackup(JSON.stringify((await store.read()).state))), JSON.stringify(legacyState));

  // At most 128 successful receipts survive. Expired IDs cannot acquire a new base.
  let last = identical;
  for (let i = 0; i < 127; i++) {
    last = (await store.commit(first.state, createOperationId(last.token), { kind: "restore" })).receipt;
  }
  assert.equal(last.sequence, 132);
  assert.deepEqual(await store.operationStatus(initId), { status: "unknown" });
  await assert.rejects(store.initialize(winningState, initId, first.origin), code("conflict"));
  assert.deepEqual(await store.operationStatus(ids[win]), { status: "unknown" });
  await assert.rejects(store.commit(expected, ids[win]), code("conflict"));
  rawDatabase = await openRaw(schemaVersion);
  assert.equal(await table(rawDatabase, operationsStore, "readonly", tx => tx.objectStore(operationsStore).count()), 128);

  const head = await table(rawDatabase, authorityStore, "readonly", tx => tx.objectStore(authorityStore).get("head"));
  const meta = await table(rawDatabase, operationsStore, "readonly", tx => tx.objectStore(operationsStore).get(last.operationId));
  const previous = await table(rawDatabase, operationsStore, "readonly", tx => tx.objectStore(operationsStore).index("sequence").get(131));
  await table(rawDatabase, operationsStore, "readwrite", tx => tx.objectStore(operationsStore).delete(previous.operationId));
  await assert.rejects(store.operationStatus(previous.operationId), code("invalid-metadata"));
  await table(rawDatabase, operationsStore, "readwrite", tx => tx.objectStore(operationsStore).put(previous));
  const future = createOperationId(last.token);
  await table(rawDatabase, operationsStore, "readwrite", tx => {
    const operations = tx.objectStore(operationsStore);
    operations.delete(previous.operationId);
    operations.put({ ...meta, operationId: future, token: databaseName + "/133/" + crypto.randomUUID(), sequence: 133 });
  });
  await assert.rejects(store.operationStatus(future), code("invalid-metadata"));
  await assert.rejects(store.commit(first.state, future, { kind: "restore" }), code("invalid-metadata"));
  assert.equal((await store.read()).token, last.token);
  await table(rawDatabase, operationsStore, "readwrite", tx => {
    const operations = tx.objectStore(operationsStore);
    operations.delete(future);
    operations.put(previous);
  });
  await table(rawDatabase, operationsStore, "readwrite", tx => tx.objectStore(operationsStore).put({ ...meta, revision: 27 }));
  await assert.rejects(store.read(), code("invalid-metadata"));
  await assert.rejects(store.commit(first.state, createOperationId(last.token)), code("invalid-metadata"));
  await table(rawDatabase, operationsStore, "readwrite", tx => tx.objectStore(operationsStore).put(meta));
  await table(rawDatabase, authorityStore, "readwrite", tx => tx.objectStore(authorityStore).put({ ...head, raw: original + " " }, "head"));
  await assert.rejects(store.read(), code("invalid-metadata"));
  await table(rawDatabase, authorityStore, "readwrite", tx => tx.objectStore(authorityStore).delete("head"));
  await assert.rejects(store.initialize(winningState, createOperationId(null), "backup"), code("invalid-metadata"));
  await table(rawDatabase, authorityStore, "readwrite", tx => tx.objectStore(authorityStore).put(head, "head"));

  // A newer schema must close current connections, preserve rows, and fail closed for this build.
  rawDatabase.close();
  rawDatabase = await openRaw(schemaVersion + 1, db => db.createObjectStore("future"));
  await assert.rejects(store.read(), code("closed"));
  await assert.rejects(openFinancialPersistence(), code("incompatible-schema"));
  const retained = await table(rawDatabase, authorityStore, "readonly", tx => tx.objectStore(authorityStore).get("head"));
  assert.equal(retained.token, last.token);
  assert.deepEqual(JSON.parse(retained.raw), first.state);
} finally {
  rawDatabase?.close();
  opened.forEach(connection => connection.close());
}

const idb = globalThis.indexedDB;
const factoryOpen = idb.open;
Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: undefined });
try { await assert.rejects(openFinancialPersistence(), code("unavailable")); }
finally { Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: idb }); }
idb.open = () => { throw new DOMException("armazenamento bloqueado", "SecurityError"); };
try { await assert.rejects(openFinancialPersistence(), code("unavailable")); }
finally { idb.open = factoryOpen; }
assert.deepEqual([...keys], [["finly-v2", original], ["saldoclaro-v1", '{"version":1}']]);
await new Promise((resolve, reject) => {
  const request = indexedDB.deleteDatabase(databaseName);
  request.onsuccess = resolve;
  request.onerror = () => reject(request.error);
});
const malformed = await openRaw(schemaVersion, db => {
  db.createObjectStore(authorityStore);
  db.createObjectStore(operationsStore, { keyPath: "operationId" });
});
try { await assert.rejects(openFinancialPersistence(), code("invalid-metadata")); }
finally { malformed.close(); }
console.log("PASS persistência IndexedDB, revisões, ABA, idempotência e retenção, falhas, recuperação, schema e backup v2.");
