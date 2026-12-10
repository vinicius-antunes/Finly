import { authorityEnabled, profileStorage as localStorage, scopedName } from "../../experimental/profile.ts";
import { recoveryPoint, protectAuthorityReplacement } from "../backup-advanced/local.ts";
import { authorityToken, confirmedSnapshot, financialAuthority, saveConfirmed, type FinancialCommit } from "../persistence/runtime.ts";
import { V2_KEY, validate, type State } from "../model.ts";
import { save } from "../storage.ts";
import {
  allReceipts,
  digest,
  TOTAL_LIMIT,
  verifyBlob,
  type PendingReceipt,
} from "./model.ts";
const DB = scopedName("finly-receipts");
type Journal = {
  id: string;
  hashes: string[];
  at: string;
  status: "prepared";
};
type InstallmentClaim = { id: string; status: "installment-claim" };
const staleWrite = "Os dados mudaram em outra aba. Revise antes de salvar.";
export type StoredBlob = { hash: string; blob: Blob };
export class ReceiptDatabaseAbsent extends Error {}

function database(existingOnly = false): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let absent = false;
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => {
      if (existingOnly) {
        absent = true;
        r.transaction?.abort();
        return;
      }
      r.result.createObjectStore("files", { keyPath: "hash" });
      r.result.createObjectStore("journal", { keyPath: "id" });
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () =>
      reject(
        absent
          ? new ReceiptDatabaseAbsent()
          : Error("IndexedDB indisponível. Permita armazenamento local."),
      );
    r.onblocked = () =>
      reject(Error("Feche outras abas do Finly e tente novamente."));
  });
}
async function transaction<T>(
  stores: string[],
  mode: IDBTransactionMode,
  action: (tx: IDBTransaction, result: (v: T) => void) => void,
  existingOnly = false,
): Promise<T> {
  const db = await database(existingOnly);
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      let value: T;
      tx.oncomplete = () => resolve(value);
      tx.onabort = () =>
        reject(
          Error(
            tx.error?.name === "QuotaExceededError"
              ? "Espaço insuficiente. Exporte um backup e libere espaço."
              : "Falha ao gravar comprovantes. Seus dados financeiros foram preservados.",
          ),
        );
      tx.onerror = () => {};
      try {
        action(tx, (v) => {
          value = v;
        });
      } catch (e) {
        tx.abort();
        reject(
          e instanceof DOMException && e.name === "QuotaExceededError"
            ? Error(
                "Espaço insuficiente para os comprovantes. Exporte um backup e libere espaço; seus dados foram preservados.",
              )
            : e,
        );
      }
    });
  } finally {
    db.close();
  }
}
export const getBlob = (hash: string, existingOnly = false, legacy = false) =>
  authorityEnabled && !legacy ? financialAuthority().then(store => store.receiptFile(hash)) :
    transaction<Blob | undefined>(["files"], "readonly", (tx, done) => {
    const r = tx.objectStore("files").get(hash);
    r.onsuccess = () => done(r.result?.blob);
  }, existingOnly);
export const listBlobs = (existingOnly = false, legacy = false) =>
  authorityEnabled && !legacy ? financialAuthority().then(store => store.receiptFiles()) :
    transaction<StoredBlob[]>(
    ["files"],
    "readonly",
    (tx, done) => {
      const r = tx.objectStore("files").getAll();
      r.onsuccess = () => done(r.result);
    },
    existingOnly,
  );
const journalRows = (existingOnly = false) =>
  transaction<Journal[]>(
    ["journal"],
    "readonly",
    (tx, done) => {
      const r = tx.objectStore("journal").getAll();
      r.onsuccess = () => done(r.result.filter(
        (row: Journal | InstallmentClaim): row is Journal => row.status === "prepared",
      ));
    },
    existingOnly,
  );
async function installmentClaimId(raw: string) {
  const bytes = new TextEncoder().encode(JSON.stringify(JSON.parse(raw)));
  return "installment:" + await digest(bytes);
}

// LocalStorage caches can lag across renderers even after acquiring the Web Lock.
// Claim the snapshot in IndexedDB before committing, while still holding the lock.
async function claimInstallmentSnapshot(raw: string) {
  const id = await installmentClaimId(raw);
  const claimed = await transaction<boolean>(["journal"], "readwrite", (tx, done) => {
    const journal = tx.objectStore("journal");
    const existing = journal.getKey(id);
    existing.onsuccess = () => {
      if (existing.result !== undefined) { done(false); return; }
      journal.add({ id, status: "installment-claim" } satisfies InstallmentClaim);
      done(true);
    };
  });
  if (!claimed) throw Error(staleWrite);
  return id;
}

const releaseInstallmentClaim = (id: string, existingOnly = false) =>
  transaction<void>(["journal"], "readwrite", (tx) => {
    tx.objectStore("journal").delete(id);
  }, existingOnly);

async function forgetRestoredSnapshot(raw: string) {
  try {
    // A user-confirmed restore may intentionally reinstate a previously spent snapshot.
    await releaseInstallmentClaim(await installmentClaimId(raw), true);
  } catch {
    // The restore is already committed. Failure to reset the claim must not invite a retry.
  }
}
/** Preserve the actual raw CAS token, including whitespace/property order in older stored JSON. */
export function currentSnapshot(s: State): string {
  if (authorityEnabled) return authorityToken(s);
  const raw = localStorage.getItem(V2_KEY);
  try {
    if (raw !== null && JSON.stringify(JSON.parse(raw)) === JSON.stringify(s))
      return raw;
  } catch {
    /* report stale/invalid storage below */
  }
  throw Error(
    "Os dados mudaram em outra aba ou não podem ser lidos. Revise antes de salvar.",
  );
}
/** Every writer of binary data and garbage collector shares this origin-wide lock. Fail closed when unavailable. */
export async function receiptLock<T>(fn: () => Promise<T>): Promise<T> {
  if (!navigator.locks)
    return Promise.reject(
      Error(
        "Este navegador precisa oferecer Web Locks para salvar comprovantes com segurança. Use uma versão atual em HTTPS.",
      ),
    );
  return await navigator.locks.request(scopedName("finly-receipts-write"), fn);
}
export async function storageHealth(s: State, existingOnly = false) {
  const rows = allReceipts(s),
    blobs = await listBlobs(existingOnly),
    referenced = new Set(rows.map((r) => r.sha256));
  const problems: string[] = [];
  let missing = 0;
  for (const r of rows) {
    const b = blobs.find((b) => b.hash === r.sha256);
    try {
      if (!b) {
        missing++;
        throw Error("Arquivo ausente");
      }
      await verifyBlob(r, b.blob);
    } catch (e) {
      problems.push(
        `${r.name}: ${e instanceof Error ? e.message : "indisponível"}`,
      );
    }
  }
  const journals = authorityEnabled ? [] : await journalRows(existingOnly);
  return {
    count: rows.length,
    physicalCount: blobs.length,
    bytes: blobs.reduce((n, b) => n + b.blob.size, 0),
    orphans: blobs.filter((b) => !referenced.has(b.hash)),
    problems,
    missing,
    recovered: journals
      .filter((j) => j.status === "prepared")
      .map((j) => ({
        id: j.id,
        committed: j.hashes.every((h) => referenced.has(h)),
      })),
  };
}
export async function restoreAuthorityBackup(next: State, pending: PendingReceipt[], expected: string | null) {
  const current = await confirmedSnapshot();
  if (!current || current.token !== expected) throw Error(staleWrite);
  const files = new Map(pending.map(file => [file.receipt.sha256, file]));
  const missing = allReceipts(next).filter(receipt => !files.has(receipt.sha256));
  if (missing.length) {
    const local = new Map((await listBlobs()).map(file => [file.hash, file.blob]));
    for (const receipt of missing) {
      const blob = local.get(receipt.sha256);
      if (!blob) throw Error("Há comprovantes ausentes. Selecione um backup ZIP ou .finly com os arquivos.");
      files.set(receipt.sha256, { receipt, blob });
    }
  }
  const recovery = protectAuthorityReplacement(current.state, "restauração");
  return saveConfirmed(next, current.token, { kind: "restore", receipts: [...files.values()], recovery });
}

type ReceiptCommit = FinancialCommit | ((s: State) => boolean);

export function coordinatedSave(next: State, pending: PendingReceipt[], expected: string | null,
  commit?: undefined, beforeSave?: () => void, intent?: "installment" | "restore"): Promise<string>;
export function coordinatedSave(next: State, pending: PendingReceipt[], expected: string | null,
  commit: ReceiptCommit, beforeSave?: () => void, intent?: "installment" | "restore"): Promise<void>;
/** Use a single write authority. The legacy journal remains isolated below the active branch. */
export function coordinatedSave(
  next: State,
  pending: PendingReceipt[],
  expected: string | null,
  commit?: ReceiptCommit,
  beforeSave?: () => void,
  intent?: "installment" | "restore",
): Promise<string | void> {
  if (authorityEnabled) return (async () => {
    if (!expected) throw Error(staleWrite);
    beforeSave?.();
    if (commit) {
      if (!await commit(next, { receipts: pending, expected })) throw Error("Não foi possível salvar os dados.");
      return;
    }
    if (intent === "restore") return (await restoreAuthorityBackup(next, pending, expected)).receipt.token;
    return (await saveConfirmed(next, expected, { receipts: pending })).receipt.token;
  })();
  return receiptLock(async () => {
    validate(next);
    if (localStorage.getItem(V2_KEY) !== expected)
      throw Error(staleWrite);
    if (!pending.length) {
      const claim = intent === "installment" && expected !== null
        ? await claimInstallmentSnapshot(expected) : undefined;
      try {
        if (localStorage.getItem(V2_KEY) !== expected) throw Error(staleWrite);
        beforeSave?.();
        let raw: string;
        if (commit) {
          if (!await commit(next)) throw Error("Não foi possível salvar os dados.");
          raw = localStorage.getItem(V2_KEY)!;
        } else raw = save(next, expected);
        if (intent === "restore") await forgetRestoredSnapshot(raw);
        return raw;
      } catch (error) {
        try {
          if (claim && localStorage.getItem(V2_KEY) === expected) await releaseInstallmentClaim(claim);
        } catch {
          // Keep the original error. A failed cleanup leaves the snapshot protected.
        }
        throw error;
      }
    }
    const current = await listBlobs(),
      additions = new Map(pending.map((p) => [p.receipt.sha256, p]));
    for (const p of additions.values()) {
      const meta = allReceipts(next).find((r) => r.sha256 === p.receipt.sha256);
      if (!meta) throw Error("Arquivo sem vínculo financeiro.");
      await verifyBlob(meta, p.blob);
    }
    const total =
      current.reduce((n, b) => n + b.blob.size, 0) +
      [...additions]
        .filter(([h]) => !current.some((b) => b.hash === h))
        .reduce((n, [, p]) => n + p.blob.size, 0);
    if (total > TOTAL_LIMIT)
      throw Error(
        "O armazenamento de comprovantes ultrapassaria 100 MiB. Verifique os órfãos em Configurações.",
      );
    const job: Journal = {
      id: crypto.randomUUID(),
      hashes: [...additions.keys()],
      at: new Date().toISOString(),
      status: "prepared",
    };
    await transaction<void>(["files", "journal"], "readwrite", (tx) => {
      for (const [hash, p] of additions)
        tx.objectStore("files").put({ hash, blob: p.blob });
      tx.objectStore("journal").put(job);
    });
    for (const [hash, p] of additions) {
      const b = await getBlob(hash);
      if (!b) throw Error("Não foi possível confirmar a gravação do arquivo.");
      await verifyBlob({ ...p.receipt, target: { kind: "legacy", id: "" } }, b);
    }
    beforeSave?.();
    // No await between CAS callback and financial persistence. Non-receipt writers retain their own synchronous CAS.
    let raw: string;
    if (commit) {
      if (localStorage.getItem(V2_KEY) !== expected || !await commit(next))
        throw Error(
          "Não foi possível salvar. Seus arquivos selecionados foram preservados; revise o armazenamento e outras abas.",
        );
      raw = localStorage.getItem(V2_KEY)!;
    } else raw = save(next, expected);
    if (intent === "restore") await forgetRestoredSnapshot(raw);
    // Financial commit already succeeded: a journal cleanup failure must never turn success into a retry of a payment.
    try {
      await transaction<void>(["journal"], "readwrite", (tx) =>
        tx.objectStore("journal").delete(job.id),
      );
    } catch {
      /* recovered on inspection */
    }
    return raw;
  });
}
export function cleanOrphans(expected: string) {
  if (authorityEnabled) return (async () => {
    if ((await confirmedSnapshot())?.token !== expected) throw Error(staleWrite);
    await (await financialAuthority()).cleanOrphans(expected);
  })();
  return receiptLock(async () => {
    const s: unknown = JSON.parse(expected);
    validate(s);
    const point = recoveryPoint();
    const protectedFiles = point ? allReceipts(point.state) : [];
    const refs = new Set(
        [...allReceipts(s), ...protectedFiles].map((r) => r.sha256),
      ),
      files = await listBlobs();
    if (localStorage.getItem(V2_KEY) !== expected)
      throw Error("Dados alterados em outra aba. Verifique novamente.");
    await transaction<void>(["files", "journal"], "readwrite", (tx) => {
      // A competing receipt writer cannot enter until this transaction completes.
      for (const f of files)
        if (!refs.has(f.hash)) tx.objectStore("files").delete(f.hash);
      const journal = tx.objectStore("journal").openCursor();
      journal.onsuccess = () => {
        const cursor = journal.result;
        if (!cursor) return;
        if (cursor.value.status === "prepared") cursor.delete();
        cursor.continue();
      };
    });
  });
}
