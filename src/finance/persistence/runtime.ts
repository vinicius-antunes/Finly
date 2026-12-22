import { authorityEnabled, ensureExperimentOrigin, profileStorage, scopedName } from "../../experimental/profile.ts";
import { V2_KEY, type State } from "../model.ts";
import { allReceipts, digest, verifyBlob } from "../receipts/model.ts";
import {
  createOperationId, openFinancialPersistence, PersistenceError,
  type CommitReceipt, type CommitToken, type FinancialSnapshot, type OperationStatus, type WriteOptions,
} from "./index.ts";
import { markReplaced } from "../sync/replaced.ts";

const observed = new WeakMap<State, Pick<FinancialSnapshot, "token" | "sequence"> & { refreshRequired?: boolean }>();
const pendingKey = scopedName("financial-operation-pending");
let connection: ReturnType<typeof openFinancialPersistence> | undefined;
let writing = false;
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

export function authorityReadyToWrite() {
  try { return authorityEnabled && !writing && sessionStorage.getItem(pendingKey) === null; }
  catch { return false; }
}

function sourceRaw() {
  try { return profileStorage.getItem(V2_KEY); }
  catch { throw new PersistenceError("source-unavailable"); }
}

export async function confirmedSnapshot(): Promise<FinancialSnapshot | null> {
  const store = await financialAuthority();
  const snapshot = await store.read();
  if (!snapshot) return null;
  if (snapshot.adoption?.blocked) throw new PersistenceError("source-changed");
  const raw = sourceRaw();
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

function forgetPending() {
  try { sessionStorage.removeItem(pendingKey); } catch { /* The receipt remains queryable. */ }
}

export type ConfirmedWrite = FinancialSnapshot & { receipt: CommitReceipt };

/** Confirm only a state derived from the observed token, including explicit restores. */
export async function saveConfirmed(state: State, expected: CommitToken, options: WriteOptions = {}): Promise<ConfirmedWrite> {
  if (writing) throw new PersistenceError("conflict");
  writing = true;
  try {
    if (sessionStorage.getItem(pendingKey)) throw new PersistenceError("outcome-unknown");
    const store = await financialAuthority();
    const current = await confirmedSnapshot();
    if (!current || current.token !== expected) throw new PersistenceError("conflict");
    const previousSource = current.adoption ? checkedSource!.raw : null;
    const proposed = structuredClone(state);
    const undoMark = options.kind === "restore" || options.recovery ? markReplaced() : undefined;
    const operationId = createOperationId(expected);
    sessionStorage.setItem(pendingKey, operationId);
    let receipt: CommitReceipt;
    try {
      ({ receipt } = await store.commit(proposed, operationId, {
        ...options, sourceIsCurrent: () => sourceRaw() === previousSource,
      }));
    } catch (error) {
      let status: OperationStatus;
      try { status = await store.operationStatus(operationId); }
      catch { throw new PersistenceError("outcome-unknown"); }
      if (status.status === "unknown") throw new PersistenceError("outcome-unknown");
      if (status.status === "confirmed") receipt = status.receipt;
      else {
        forgetPending();
        undoMark?.();
        throw error;
      }
    }
    try {
      const latest = await confirmedSnapshot();
      if (latest && (latest.token === receipt.token || latest.sequence > receipt.sequence)) {
        forgetPending();
        return { ...latest, receipt };
      }
    } catch { /* The receipt already confirmed the write. Keep it for startup recovery. */ }
    finally {
      if (options.recovery && typeof window !== "undefined") window.dispatchEvent(new Event("finly-backup-updated"));
    }
    observed.set(proposed, { token: receipt.token, sequence: receipt.sequence, refreshRequired: true });
    return { ...current, ...receipt, state: proposed, receipt };
  } finally {
    writing = false;
  }
}

export async function recoverPendingWrite() {
  const id = sessionStorage.getItem(pendingKey);
  if (!id) return undefined;
  const result = await (await financialAuthority()).operationStatus(id);
  if (result.status === "unknown") throw new PersistenceError("outcome-unknown");
  forgetPending();
  return result;
}

export async function assertCompleteSnapshot(current: FinancialSnapshot) {
  if (!allReceipts(current.state).length) return;
  const files = new Map((await (await financialAuthority()).receiptFiles()).map(row => [row.hash, row.blob]));
  const verified = new Set<string>();
  for (const receipt of allReceipts(current.state)) {
    const file = files.get(receipt.sha256);
    if (!file) throw new PersistenceError("receipt-missing");
    if (file.size !== receipt.size) throw new PersistenceError("receipt-corrupt");
    const signature = `${receipt.sha256}:${receipt.mime}`;
    if (verified.has(signature)) continue;
    try { await verifyBlob(receipt, file); }
    catch { throw new PersistenceError("receipt-corrupt"); }
    verified.add(signature);
  }
}
