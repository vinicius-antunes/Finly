import { ensureExperimentOrigin, scopedName } from "../../experimental/profile.ts";

/** What this device keeps about the sync, apart from the financial base. */
export type Connection = {
  /** The secret of the sync, in base64url. Whoever has it can read the copy. */
  secret: string;
  /** Last version this device sent or received. Zero while the first copy was not confirmed. */
  version: number;
  /** Content of that version: the common point to compare changes. */
  base: string | null;
  at: string;
};
export interface ConnectionStore {
  read(): Promise<Connection | undefined>;
  write(connection: Connection): Promise<void>;
  clear(): Promise<void>;
}

const store = "connection", key = "current";

function open() {
  ensureExperimentOrigin();
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(scopedName("finly-sync"), 1);
    request.onupgradeneeded = () => { request.result.createObjectStore(store); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(Error("Feche as outras abas do Finly e tente de novo."));
  });
}

async function run<T>(mode: IDBTransactionMode, work: (rows: IDBObjectStore) => IDBRequest<T>) {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(store, mode);
      const request = work(tx.objectStore(store));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error ?? Error("Não foi possível guardar a conexão neste aparelho."));
    });
  } finally {
    db.close();
  }
}

export const deviceConnection: ConnectionStore = {
  read: () => run<Connection | undefined>("readonly", rows => rows.get(key)),
  write: async connection => { await run("readwrite", rows => rows.put(connection, key)); },
  clear: async () => { await run("readwrite", rows => rows.delete(key)); },
};
