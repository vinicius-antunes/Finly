import { authorityEnabled, ensureExperimentOrigin, scopedName } from "../../experimental/profile.ts";
import { PersistenceError } from "./contracts.ts";

export const schemaVersion = authorityEnabled ? 2 : 1;
export const databaseName = scopedName("finly-financial-state");
export const authorityStore = "authority";
export const operationsStore = "operations";
export const sequenceIndex = "sequence";
export const filesStore = "financial-files";

function hasExpectedSchema(db: IDBDatabase) {
  try {
    const tx = db.transaction(stores, "readonly");
    const authority = tx.objectStore(authorityStore);
    const operations = tx.objectStore(operationsStore);
    const index = operations.index(sequenceIndex);
    return authority.keyPath === null && !authority.autoIncrement &&
      operations.keyPath === "operationId" && !operations.autoIncrement &&
      index.keyPath === "sequence" && index.unique && !index.multiEntry &&
      (!authorityEnabled || tx.objectStore(filesStore).keyPath === "hash");
  } catch {
    return false;
  }
}

function storageError(error: unknown, fallback: "unavailable" | "aborted") {
  if (error instanceof PersistenceError) return error;
  if (error instanceof DOMException) {
    if (error.name === "QuotaExceededError") return new PersistenceError("quota");
    if (error.name === "VersionError") return new PersistenceError("incompatible-schema");
    if (error.name === "InvalidStateError") return new PersistenceError("closed");
    if (error.name === "AbortError") return new PersistenceError("aborted");
  }
  return new PersistenceError(fallback);
}

export function openDatabase(): Promise<IDBDatabase> {
  ensureExperimentOrigin();
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      if (!globalThis.indexedDB) throw new PersistenceError("unavailable");
      request = indexedDB.open(databaseName, schemaVersion);
    } catch (error) {
      reject(storageError(error, "unavailable"));
      return;
    }
    let abandoned = false;
    let schemaError: PersistenceError | undefined;
    request.onblocked = () => {
      abandoned = true;
      reject(new PersistenceError("blocked"));
    };
    request.onupgradeneeded = event => {
      if (abandoned || (event.oldVersion !== 0 && !(authorityEnabled && event.oldVersion === 1)) ||
        event.newVersion !== schemaVersion) {
        schemaError = new PersistenceError("incompatible-schema");
        request.transaction!.abort();
        return;
      }
      if (event.oldVersion === 0) {
        request.result.createObjectStore(authorityStore);
        request.result.createObjectStore(operationsStore, { keyPath: "operationId" })
          .createIndex(sequenceIndex, "sequence", { unique: true });
      }
      if (authorityEnabled) request.result.createObjectStore(filesStore, { keyPath: "hash" });
    };
    request.onerror = () => reject(schemaError ?? storageError(request.error, "unavailable"));
    request.onsuccess = () => {
      const db = request.result;
      if (abandoned) db.close();
      else if (!hasExpectedSchema(db)) {
        db.close();
        reject(new PersistenceError("invalid-metadata"));
      } else resolve(db);
    };
  });
}

type TransactionWork<T> = (tx: IDBTransaction, read: <R>(request: IDBRequest<R>, accept: (value: R) => void) => void,
  done: (value: T) => void) => void;
const stores = authorityEnabled ? [authorityStore, operationsStore, filesStore] : [authorityStore, operationsStore];

// Queue requests inside transaction callbacks so no async validation can outlive the transaction.
export function transact<T>(db: IDBDatabase, mode: "readonly" | "readwrite", work: TransactionWork<T>, signal?: AbortSignal) {
  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted) { reject(new PersistenceError("aborted")); return; }
    let tx: IDBTransaction;
    try {
      tx = db.transaction(stores, mode, mode === "readwrite" ? { durability: "strict" } : undefined);
    } catch (error) {
      reject(storageError(error, "unavailable"));
      return;
    }
    let failure: unknown;
    let outcome: { value: T } | undefined;
    const abort = () => {
      try { tx.abort(); }
      catch { /* If already complete, its result still wins. */ }
    };
    const attempt = (callback: () => void) => {
      try { callback(); } catch (error) { failure = error; abort(); }
    };
    tx.oncomplete = () => {
      signal?.removeEventListener("abort", abort);
      if (outcome) resolve(outcome.value);
      else reject(new PersistenceError("invalid-metadata"));
    };
    tx.onabort = () => {
      signal?.removeEventListener("abort", abort);
      reject(storageError(failure ?? tx.error, "aborted"));
    };
    signal?.addEventListener("abort", abort, { once: true });
    attempt(() => work(tx, (request, accept) => {
      request.onsuccess = () => attempt(() => accept(request.result));
    }, value => { outcome = { value }; }));
  });
}
