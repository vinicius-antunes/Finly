import { authorityEnabled, ensureBackupProfile, experimental, experimentProfile } from "../../experimental/profile.ts";
import { BACKUP_LIMIT } from "../backup.ts";
import { validate } from "../model.ts";
import { allReceipts, digest, TOTAL_LIMIT, verifyBlob, type PendingReceipt, type Receipt } from "../receipts/model.ts";
import type { State } from "../state-types.ts";
import {
  PersistenceError, type AdoptionEvidence, type AdoptionOptions, type AdoptionRecord,
  type CommitKind, type CommitReceipt, type CommitResult, type CommitToken,
  type FinancialPersistence, type FinancialSnapshot, type InitialOrigin, type OperationId, type OperationStatus, type RecoveryPoint,
} from "./contracts.ts";
import { authorityStore, databaseName, filesStore, openDatabase, operationsStore, schemaVersion, sequenceIndex, transact } from "./database.ts";

export { PersistenceError } from "./contracts.ts";
export type { AdoptionRecord, BackupFormat, CommitReceipt, CommitResult, CommitToken, FinancialPersistence, FinancialSnapshot, InitialOrigin, OperationId, OperationStatus, RecoveryPoint, WriteOptions } from "./contracts.ts";

const receiptLimit = 128;
const headKey = "head";
const adoptionKey = "adoption";
const recoveryKey = "recovery";
type StoredFile = { hash: string; blob: Blob };
type StoredRecovery = Omit<RecoveryPoint, "state">;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const sha256 = /^[0-9a-f]{64}$/;
const initial = databaseName + "/initial";
const encoder = new TextEncoder();

type StoredReceipt = CommitReceipt & { fingerprint: string; origin: InitialOrigin };
type Head = StoredReceipt & { raw: string };
type Metadata = { head: Head | null; previous: StoredReceipt | null; adoption?: AdoptionRecord };

function tokenSequence(token: string) {
  if (typeof token !== "string" || token.length > 100) return undefined;
  const [scope, number, id, rest] = token.split("/");
  const sequence = Number(number);
  return scope === databaseName && /^[1-9]\d*$/.test(number ?? "") && Number.isSafeInteger(sequence) &&
    uuid.test(id ?? "") && rest === undefined ? sequence : undefined;
}

function operationBase(id: OperationId): CommitToken | null {
  if (typeof id !== "string" || id.length > 200) throw new PersistenceError("invalid-operation");
  const [base, unique, extra] = id.split("~");
  if (!uuid.test(unique ?? "") || extra !== undefined) throw new PersistenceError("invalid-operation");
  if (base === initial) return null;
  if (tokenSequence(base) === undefined) throw new PersistenceError("invalid-operation");
  return base;
}

export function createOperationId(expected: CommitToken | null): OperationId {
  if (expected !== null && tokenSequence(expected) === undefined) throw new PersistenceError("invalid-operation");
  return (expected ?? initial) + "~" + crypto.randomUUID();
}

function validOrigin(origin: unknown): origin is InitialOrigin {
  return origin === "new-installation" || origin === "existing-v2" || origin === "backup";
}

function checkReceipt(value: unknown): StoredReceipt {
  if (typeof value !== "object" || !value) throw new PersistenceError("invalid-metadata");
  const row = value as StoredReceipt;
  try {
    if (typeof row.token === "string" && row.token.length <= 100 && tokenSequence(row.token) === row.sequence &&
      Number.isSafeInteger(row.sequence) && Number.isSafeInteger(row.revision) &&
      typeof row.fingerprint === "string" && sha256.test(row.fingerprint) && validOrigin(row.origin)) {
      const base = operationBase(row.operationId);
      if (base === null ? row.sequence === 1 && row.kind === "initialize" :
        (row.kind === "update" || row.kind === "restore") && row.sequence === tokenSequence(base)! + 1 && row.token !== base)
        return row;
    }
  } catch { /* Interpret malformed operation IDs in stored records as corruption. */ }
  throw new PersistenceError("invalid-metadata");
}

function publicReceipt({ token, operationId, sequence, revision, kind }: StoredReceipt): CommitReceipt {
  return { token, operationId, sequence, revision, kind };
}

function sameReceipt(a: StoredReceipt, b: StoredReceipt) {
  return a.operationId === b.operationId && a.token === b.token && a.sequence === b.sequence &&
    a.revision === b.revision && a.kind === b.kind && a.origin === b.origin && a.fingerprint === b.fingerprint;
}

function evidenceOf(value: AdoptionEvidence): AdoptionEvidence {
  if (!value || value.version !== 1 || value.profile !== (experimental ? experimentProfile : "stable") ||
    typeof value.sourceHash !== "string" || !sha256.test(value.sourceHash) ||
    typeof value.backupHash !== "string" || !sha256.test(value.backupHash) ||
    (value.backupFormat !== "json" && value.backupFormat !== "zip" && value.backupFormat !== "finly") ||
    typeof value.build !== "string" || !/^[0-9a-f]{7,40}$/.test(value.build) || value.transition !== "dedicated-session")
    throw new PersistenceError("invalid-metadata");
  const { version, profile, sourceHash, backupHash, backupFormat, build, transition } = value;
  return { version, profile, sourceHash, backupHash, backupFormat, build, transition };
}

function adoptionOf(value: AdoptionRecord | undefined, head: Head | null) {
  if (value === undefined) return undefined;
  const evidence = evidenceOf(value);
  const initial = checkReceipt({ ...value.initial, fingerprint: value.stateHash, origin: "existing-v2" });
  if (!head || head.origin !== "existing-v2" || initial.kind !== "initialize" || typeof value.blocked !== "boolean" ||
    (head.sequence === 1 && !sameReceipt(initial, head)))
    throw new PersistenceError("invalid-metadata");
  return { ...evidence, initial: publicReceipt(initial), stateHash: initial.fingerprint, blocked: value.blocked };
}

function confirmedReceipt(value: unknown, head: Head | null) {
  const receipt = checkReceipt(value);
  if (!head || receipt.sequence > head.sequence || receipt.sequence <= head.sequence - receiptLimit ||
    receipt.origin !== head.origin || (receipt.sequence === head.sequence && !sameReceipt(receipt, head)))
    throw new PersistenceError("invalid-metadata");
  return receipt;
}

function metadata(db: IDBDatabase, operationId?: OperationId) {
  return transact<Metadata>(db, "readonly", (tx, read, done) => {
    const operations = tx.objectStore(operationsStore);
    const authority = tx.objectStore(authorityStore);
    read(authority.get(headKey), value => {
      if (value === undefined) {
        read(operations.count(), count => {
          if (count) throw new PersistenceError("invalid-metadata");
          read(authority.get(adoptionKey), adoption => {
            if (adoption !== undefined) throw new PersistenceError("invalid-metadata");
            done({ head: null, previous: null });
          });
        });
        return;
      }
      const head = checkReceipt(value) as Head;
      if (typeof head.raw !== "string") throw new PersistenceError("invalid-metadata");
      function finish(previous: StoredReceipt | null) {
        read(authority.get(adoptionKey), value => done({ head, previous, adoption: adoptionOf(value, head) }));
      }
      read(operations.count(), count => {
        if (count !== Math.min(head.sequence, receiptLimit)) throw new PersistenceError("invalid-metadata");
        read(operations.get(head.operationId), value => {
          const last = confirmedReceipt(value, head);
          if (last.sequence !== head.sequence) throw new PersistenceError("invalid-metadata");
          if (!operationId || operationId === last.operationId) {
            finish(operationId ? last : null);
            return;
          }
          read(operations.get(operationId), value => {
            const previous = value === undefined ? null : confirmedReceipt(value, head);
            finish(previous);
          });
        });
      });
    });
  });
}

async function validState(raw: string, persisted = false) {
  try {
    if (raw.length > BACKUP_LIMIT) throw new PersistenceError("capacity");
    const bytes = encoder.encode(raw);
    if (bytes.length > BACKUP_LIMIT) throw new PersistenceError("capacity");
    const state: unknown = JSON.parse(raw);
    validate(state);
    ensureBackupProfile(state.experimentalProfile);
    return { state, fingerprint: await digest(bytes) };
  } catch (error) {
    if (persisted) throw new PersistenceError("invalid-metadata");
    if (error instanceof PersistenceError) throw error;
    throw new PersistenceError("invalid-state");
  }
}

export async function openFinancialPersistence(): Promise<FinancialPersistence> {
  const db = await openDatabase();
  const listeners = new Set<() => void>();
  let closed = false;
  let channel: BroadcastChannel | undefined;
  let validated: { raw: string; fingerprint: string; revision: number } | undefined;

  async function snapshot(head: Head | null, adoption?: AdoptionRecord): Promise<FinancialSnapshot | null> {
    if (head === null) return null;
    let state: State;
    if (validated?.raw === head.raw && validated.fingerprint === head.fingerprint && validated.revision === head.revision) {
      // Exact bytes were validated on this connection. Each reader still receives its own object.
      state = JSON.parse(head.raw) as State;
    } else {
      const checked = await validState(head.raw, true);
      if (checked.state.revision !== head.revision || checked.fingerprint !== head.fingerprint)
        throw new PersistenceError("invalid-metadata");
      state = checked.state;
      validated = { raw: head.raw, fingerprint: checked.fingerprint, revision: head.revision };
    }
    return { ...publicReceipt(head), state, origin: head.origin, ...(adoption ? { adoption } : {}) };
  }

  function close() {
    if (closed) return;
    closed = true;
    listeners.clear();
    channel?.close();
    db.close();
  }
  db.onversionchange = close;
  db.onclose = close;
  const requireOpen = () => {
    if (closed) throw new PersistenceError("closed");
  };
  function notify() {
    for (const listener of [...listeners]) {
      try { listener(); } catch { /* A consumer cannot invalidate a confirmed write. */ }
    }
  }
  function events() {
    if (!channel && typeof BroadcastChannel === "function" && !closed) {
      try {
        channel = new BroadcastChannel(databaseName + "/commits");
        channel.onmessage = event => { if (event.data === "committed") notify(); };
      } catch { /* Consumers can always read the authoritative snapshot. */ }
    }
    return channel;
  }

  async function write(next: State, operationId: OperationId, kind: CommitKind, origin?: InitialOrigin, signal?: AbortSignal, options?: AdoptionOptions,
    pending: PendingReceipt[] = [], recovery?: RecoveryPoint, sourceIsCurrent?: () => boolean) {
    requireOpen();
    if (signal?.aborted) throw new PersistenceError("aborted");
    const expected = operationBase(operationId);
    if (kind === "initialize" ? expected !== null || !validOrigin(origin) : expected === null || (kind !== "update" && kind !== "restore"))
      throw new PersistenceError("invalid-operation");
    if (options && (kind !== "initialize" || origin !== "existing-v2" || typeof options.sourceIsCurrent !== "function"))
      throw new PersistenceError("invalid-operation");
    const evidence = options && evidenceOf(options.evidence);
    let raw: string;
    try { raw = JSON.stringify(next); } catch { throw new PersistenceError("invalid-state"); }
    const { state, fingerprint } = await validState(raw);
    const targets = new Map<string, Receipt>();
    function addTargets(value: State) {
      for (const receipt of allReceipts(value)) {
        const known = targets.get(receipt.sha256);
        if (known && (known.size !== receipt.size || known.mime !== receipt.mime))
          throw new PersistenceError("invalid-state");
        targets.set(receipt.sha256, receipt);
      }
    }
    addTargets(state);
    const attachments = new Map<string, Blob>();
    const protectedPoint = recovery && { raw: recovery.raw, reason: recovery.reason, at: recovery.at };
    if (protectedPoint && JSON.stringify(protectedPoint).length * 2 > 768 * 1024) throw new PersistenceError("capacity");
    if (recovery) {
      const previous: unknown = JSON.parse(recovery.raw);
      validate(previous);
      ensureBackupProfile(previous.experimentalProfile);
      addTargets(previous);
    }
    for (const entry of pending) {
      const target = targets.get(entry.receipt.sha256);
      if (!target || !authorityEnabled) throw new PersistenceError("invalid-state");
      await verifyBlob(target, entry.blob);
      attachments.set(target.sha256, entry.blob);
    }
    const { head } = await metadata(db);
    await snapshot(head);
    requireOpen();

    const result = await transact<CommitResult>(db, "readwrite", (tx, read, done) => {
      const authority = tx.objectStore(authorityStore), operations = tx.objectStore(operationsStore);
      read(authority.get(headKey), (current: Head | undefined) => {
        read(authority.get(adoptionKey), value => {
          const adoption = adoptionOf(value, current ?? null);
          if (kind !== "initialize" && adoption?.blocked) throw new PersistenceError("source-changed");
          read(operations.get(operationId), record => apply(current, adoption, record));
        });
      });

      function apply(current: Head | undefined, adoption: AdoptionRecord | undefined, record: unknown) {
        if (record !== undefined) {
          if (current) checkReceipt(current);
          const receipt = confirmedReceipt(record, current ?? null);
          if (receipt.fingerprint !== fingerprint || kind !== receipt.kind || (origin !== undefined && origin !== receipt.origin))
            throw new PersistenceError("reused");
          if (kind === "initialize" && JSON.stringify(evidence) !==
            JSON.stringify(adoption?.initial.operationId === operationId ? evidenceOf(adoption) : undefined))
            throw new PersistenceError("reused");
          done({ receipt: publicReceipt(receipt), replayed: true });
          return;
        }
        if ((current?.token ?? null) !== expected) throw new PersistenceError("conflict");
        // The verified payload may have changed between validation and the write transaction.
        if (head ? !current || !sameReceipt(checkReceipt(current), head) || current.raw !== head.raw : current !== undefined)
          throw new PersistenceError("conflict");
        if (kind === "update" && head && state.revision < head.revision) throw new PersistenceError("invalid-revision");
        const sequence = (head?.sequence ?? 0) + 1;
        if (!Number.isSafeInteger(sequence)) throw new PersistenceError("invalid-metadata");
        const receipt: StoredReceipt = {
          token: databaseName + "/" + sequence + "/" + crypto.randomUUID(), sequence, operationId, kind,
          revision: state.revision, origin: head?.origin ?? origin!, fingerprint,
        };
        if (protectedPoint && !evidence && current?.raw !== protectedPoint.raw) throw new PersistenceError("conflict");
        function persist() {
          const checkSource = options?.sourceIsCurrent ?? sourceIsCurrent;
          if (checkSource && !checkSource()) throw new PersistenceError("source-changed");
          authority.put({ ...receipt, raw } satisfies Head, headKey);
          if (evidence) authority.add({ ...evidence, initial: publicReceipt(receipt), stateHash: fingerprint, blocked: false } satisfies AdoptionRecord, adoptionKey);
          if (protectedPoint) authority.put(protectedPoint, recoveryKey);
          operations.add(receipt);
          if (sequence > receiptLimit) {
            read(operations.index(sequenceIndex).getKey(sequence - receiptLimit), expired => {
              if (expired === undefined) throw new PersistenceError("invalid-metadata");
              operations.delete(expired);
              done({ receipt: publicReceipt(receipt), replayed: false });
            });
          } else done({ receipt: publicReceipt(receipt), replayed: false });
        }
        if (!authorityEnabled || (!targets.size && !attachments.size)) { persist(); return; }
        const files = tx.objectStore(filesStore);
        read(files.getAll(), (rows: StoredFile[]) => {
          const byHash = new Map(rows.map(row => [row.hash, row.blob]));
          let total = rows.reduce((sum, row) => sum + row.blob.size, 0);
          for (const [hash, blob] of attachments) {
            total += blob.size - (byHash.get(hash)?.size ?? 0);
            byHash.set(hash, blob);
            // A verified backup can repair an existing blob at the same content address.
            files.put({ hash, blob });
          }
          if (total > TOTAL_LIMIT) throw new PersistenceError("quota");
          for (const [hash, target] of targets)
            if (byHash.get(hash)?.size !== target.size) throw new PersistenceError("invalid-state");
          persist();
        });
      }
    }, signal);

    if (!result.replayed) {
      validated = { raw, fingerprint, revision: state.revision };
      try { events()?.postMessage("committed"); } catch { /* The transaction has already committed. */ }
      notify();
    }
    return result;
  }

  const read = async () => {
    requireOpen();
    const { head, adoption } = await metadata(db);
    return snapshot(head, adoption);
  };
  return {
    read,
    initialize: (state, id, origin, signal, options) =>
      write(state, id, "initialize", origin, signal, options, options?.receipts, options?.recovery),
    blockAdoption(token) {
      requireOpen();
      return transact<void>(db, "readwrite", (tx, read, done) => {
        const authority = tx.objectStore(authorityStore);
        read(authority.get(headKey), raw => {
          const head = checkReceipt(raw) as Head;
          read(authority.get(adoptionKey), value => {
            const adoption = adoptionOf(value, head);
            if (!adoption || adoption.initial.token !== token) throw new PersistenceError("conflict");
            if (!adoption.blocked) authority.put({ ...adoption, blocked: true }, adoptionKey);
            done();
          });
        });
      });
    },
    commit: (state, id, { kind = "update", signal, receipts, recovery, sourceIsCurrent } = {}) =>
      write(state, id, kind, undefined, signal, undefined, receipts, recovery, sourceIsCurrent),
    receiptFiles() {
      requireOpen();
      return transact<StoredFile[]>(db, "readonly", (tx, read, done) => read(tx.objectStore(filesStore).getAll(), done));
    },
    receiptFile(hash) {
      requireOpen();
      return transact<Blob | undefined>(db, "readonly", (tx, read, done) =>
        read(tx.objectStore(filesStore).get(hash), (row: StoredFile | undefined) => done(row?.blob)));
    },
    recoveryPoint() {
      requireOpen();
      return transact<RecoveryPoint | null>(db, "readonly", (tx, read, done) => {
        read(tx.objectStore(authorityStore).get(recoveryKey), (point: StoredRecovery | undefined) => {
          if (!point) { done(null); return; }
          const state: unknown = JSON.parse(point.raw);
          validate(state);
          ensureBackupProfile(state.experimentalProfile);
          done({ ...point, state });
        });
      });
    },
    async cleanOrphans(expected) {
      requireOpen();
      const checked = await metadata(db);
      const verified = await snapshot(checked.head, checked.adoption);
      if (!verified || verified.token !== expected || verified.adoption?.blocked) throw new PersistenceError("conflict");
      const protectedHashes = new Set(allReceipts(verified.state).map(row => row.sha256));
      await transact<void>(db, "readwrite", (tx, read, done) => {
        const authority = tx.objectStore(authorityStore);
        read(authority.get(headKey), (head: Head | undefined) => {
          if (!head || head.token !== expected || head.raw !== checked.head?.raw) throw new PersistenceError("conflict");
          read(authority.get(adoptionKey), adoption => {
            if (adoptionOf(adoption, head)?.blocked) throw new PersistenceError("source-changed");
            read(authority.get(recoveryKey), (point: StoredRecovery | undefined) => {
              if (point) {
                const previous: unknown = JSON.parse(point.raw);
                validate(previous);
                for (const row of allReceipts(previous)) protectedHashes.add(row.sha256);
              }
              const files = tx.objectStore(filesStore);
              read(files.getAllKeys(), hashes => {
                for (const hash of hashes) if (typeof hash === "string" && !protectedHashes.has(hash)) files.delete(hash);
                done();
              });
            });
          });
        });
      });
    },
    async operationStatus(id): Promise<OperationStatus> {
      requireOpen();
      const expected = operationBase(id);
      const { head, previous } = await metadata(db, id);
      if (previous) return { status: "confirmed", receipt: publicReceipt(previous) };
      if ((head?.token ?? null) === expected) return { status: "unconfirmed" };
      const sequence = expected === null ? 1 : tokenSequence(expected)! + 1;
      return { status: head && sequence <= head.sequence && sequence > head.sequence - receiptLimit ? "not-committed" : "unknown" };
    },
    async diagnostics() {
      const current = await read();
      return { schemaVersion, status: current ? "ready" : "empty", sequence: current?.sequence ?? 0 };
    },
    subscribe(listener) {
      requireOpen();
      events();
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    close,
  };
}
