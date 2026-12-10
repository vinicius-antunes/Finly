import { authorityEnabled, ensureExperimentOrigin, profileStorage, scopedName } from "../../experimental/profile.ts";
import { V2_KEY, type State } from "../model.ts";
import { allReceipts, digest, verifyBlob } from "../receipts/model.ts";
import {
  createOperationId, openFinancialPersistence, PersistenceError,
  type CommitToken, type FinancialSnapshot, type OperationId, type WriteOptions,
} from "./index.ts";

const observed = new WeakMap<State, Pick<FinancialSnapshot, "token" | "sequence">>();
const pendingKey = scopedName("financial-operation-pending");
let connection: ReturnType<typeof openFinancialPersistence> | undefined;
let writing = false;
let attempt: { expected: CommitToken; raw: string; kind: WriteOptions["kind"]; id: OperationId } | undefined;
let checkedSource: { expected: string; raw: string } | undefined;

export type FinancialCommit = (next: State, options?: WriteOptions & { expected?: CommitToken }) => Promise<boolean>;

export function financialAuthority() {
  if (!authorityEnabled) throw new PersistenceError("unavailable");
  ensureExperimentOrigin();
  return connection ??= openFinancialPersistence().catch(error => {
    connection = undefined;
    throw error;
  });
}

export function authorityRevision(state: State) {
  const revision = observed.get(state);
  if (!revision) throw new PersistenceError("conflict");
  return revision;
}

export const authorityToken = (state: State) => authorityRevision(state).token;

export async function confirmedSnapshot(): Promise<FinancialSnapshot | null> {
  const store = await financialAuthority();
  const snapshot = await store.read();
  if (!snapshot) return null;
  if (snapshot.adoption?.blocked) throw new PersistenceError("source-changed");
  let raw: string | null;
  try { raw = profileStorage.getItem(V2_KEY); }
  catch { throw new PersistenceError("source-unavailable"); }
  const expected = snapshot.adoption?.sourceHash;
  if (expected) {
    if (!raw || (checkedSource?.raw !== raw || checkedSource.expected !== expected) &&
      await digest(new TextEncoder().encode(raw)) !== expected) {
      await store.blockAdoption(snapshot.adoption!.initial.token);
      throw new PersistenceError("source-changed");
    }
    checkedSource = { expected, raw };
  } else if (raw !== null) {
    throw new PersistenceError("source-changed");
  }
  observed.set(snapshot.state, { token: snapshot.token, sequence: snapshot.sequence });
  return snapshot;
}

/** Confirm only a state derived from the observed token, including explicit restores. */
export async function saveConfirmed(state: State, expected: CommitToken, options: WriteOptions = {}) {
  if (writing) throw new PersistenceError("conflict");
  writing = true;
  try {
    const store = await financialAuthority();
    const current = await confirmedSnapshot();
    if (!current || current.token !== expected) throw new PersistenceError("conflict");
    const raw = JSON.stringify(state);
    const kind = options.kind ?? "update";
    if (attempt && (attempt.expected !== expected || attempt.raw !== raw || attempt.kind !== kind)) {
      if ((await store.operationStatus(attempt.id)).status === "unknown")
        throw new PersistenceError("closed");
      attempt = undefined;
    }
    const operation = attempt ??= { expected, raw, kind, id: createOperationId(expected) };
    // Persist only the ID, so a lost response can be resolved after a reload.
    sessionStorage.setItem(pendingKey, operation.id);
    await store.commit(state, operation.id, options);
    const latest = await confirmedSnapshot();
    if (!latest) throw new PersistenceError("invalid-metadata");
    attempt = undefined;
    try { sessionStorage.removeItem(pendingKey); } catch { /* The receipt remains queryable. */ }
    if (options.recovery && typeof window !== "undefined") window.dispatchEvent(new Event("finly-backup-updated"));
    return latest;
  } finally {
    writing = false;
  }
}

export async function recoverPendingWrite() {
  const id = sessionStorage.getItem(pendingKey);
  if (!id) return undefined;
  const result = await (await financialAuthority()).operationStatus(id);
  if (result.status === "unknown") throw new PersistenceError("closed");
  sessionStorage.removeItem(pendingKey);
  return result;
}

export async function assertCompleteSnapshot(current: FinancialSnapshot) {
  if (!allReceipts(current.state).length) return;
  const files = new Map((await (await financialAuthority()).receiptFiles()).map(row => [row.hash, row.blob]));
  const verified = new Set<string>();
  for (const receipt of allReceipts(current.state)) {
    const file = files.get(receipt.sha256);
    if (!file || file.size !== receipt.size) throw new PersistenceError("invalid-metadata");
    if (verified.has(receipt.sha256)) continue;
    await verifyBlob(receipt, file);
    verified.add(receipt.sha256);
  }
}
