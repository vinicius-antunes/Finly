import { gunzipSync, gzipSync, strFromU8, strToU8 } from "fflate";
import { ensureExperimentOrigin, scopedName } from "../../experimental/profile.ts";
import { forgetReplaced, wasReplaced } from "./replaced.ts";

/** Name and last sending of a connected device. Travels inside the encrypted copy. */
export type Device = { id: string; name: string; at: string };
/** What this device keeps about the sync, apart from the financial base. */
export type Connection = {
  /** The secret of the sync, in base64url. Whoever has it can read the copy. */
  secret: string;
  /** Last version this device sent or received. Zero while the first copy was not confirmed. */
  version: number;
  /** Content of that version: the common point to compare changes. */
  base: string | null;
  /** Last change sent or received. */
  at: string;
  /** This device in `devices`. */
  device?: string;
  devices?: Device[];
  /** Version in which a device replaced everything, by restoring a backup or clearing the data. */
  replacedAt?: number;
  /** This device chose to replace everything and still has to send it. */
  replacing?: true;
  /** New secret, while the key is being changed. */
  next?: string;
  /** Old secret whose copy still has to be deleted from the server. */
  retired?: string;
  /** The server no longer has this copy: it was deleted or its key was changed. */
  gone?: true;
};
/** The base of this device as it was before receiving changes. */
export type SafetyCopy = { key: string; at: string; raw: string };
export interface ConnectionStore {
  read(): Promise<Connection | undefined>;
  write(connection: Connection): Promise<void>;
  clear(): Promise<void>;
  keepCopy(raw: string): Promise<void>;
  copies(): Promise<SafetyCopy[]>;
  wasReplaced(): boolean;
  forgetReplaced(): void;
}

const store = "connection", copies = "copies", key = "current";
const LAST = "last", DAYS = 5;
type StoredCopy = { key: string; at: string; data: Uint8Array };

function open() {
  ensureExperimentOrigin();
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(scopedName("finly-sync"), 2);
    request.onupgradeneeded = () => {
      for (const [name, options] of [[store, undefined], [copies, { keyPath: "key" }]] as const)
        if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name, options);
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(Error("Feche as outras abas do Finly e tente de novo."));
  });
}

async function run<T>(name: string, mode: IDBTransactionMode, work: (rows: IDBObjectStore) => IDBRequest<T>) {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(name, mode);
      const request = work(tx.objectStore(name));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error ?? Error("Não foi possível guardar a conexão neste aparelho."));
    });
  } finally {
    db.close();
  }
}

/** Which copies leave: the first one stays forever, then the first of each of the last days and the most recent one. */
export function outdatedCopies(keys: string[]) {
  const days = keys.filter(name => name !== LAST).sort();
  return days.slice(1, Math.max(1, days.length - DAYS));
}

export const deviceConnection: ConnectionStore = {
  read: () => run<Connection | undefined>(store, "readonly", rows => rows.get(key)),
  write: async connection => { await run(store, "readwrite", rows => rows.put(connection, key)); },
  clear: async () => { await run(store, "readwrite", rows => rows.delete(key)); },
  async keepCopy(raw) {
    const at = new Date().toISOString(), data = gzipSync(strToU8(raw));
    const known = await run(copies, "readonly", rows => rows.getAllKeys()) as string[];
    const day = at.slice(0, 10);
    if (!known.includes(day)) await run(copies, "readwrite", rows => rows.put({ key: day, at, data } satisfies StoredCopy));
    await run(copies, "readwrite", rows => rows.put({ key: LAST, at, data } satisfies StoredCopy));
    for (const old of outdatedCopies([...new Set([...known, day])])) await run(copies, "readwrite", rows => rows.delete(old));
  },
  async copies() {
    const rows = await run<StoredCopy[]>(copies, "readonly", all => all.getAll());
    // The most recent one is also the first of its day when only one was made.
    const seen = new Set<string>();
    return rows.sort((a, b) => a.at < b.at ? 1 : -1).filter(row => !seen.has(row.at) && seen.add(row.at))
      .map(row => ({ key: row.key, at: row.at, raw: strFromU8(gunzipSync(row.data)) }));
  },
  wasReplaced,
  forgetReplaced,
};
