import { authorityEnabled, ensureBackupProfile } from "../../../experimental/profile.ts";
import { validate, type State } from "../../model.ts";
import { authorityReadyToWrite, confirmedSnapshot, saveConfirmed } from "../../persistence/runtime.ts";
import type { CommitToken } from "../../persistence/contracts.ts";
import { digest } from "../../receipts/model.ts";
import { verifyBackupCapacity } from "./capacity.ts";
import type { ImportPreview } from "./contracts.ts";
import { importTimestamp, type ImportBatch, type ImportTarget } from "./history.ts";
import { compareImpact } from "./impact.ts";

const collections = {
  operation: "operations", settlement: "settlements", transfer: "transfers", purchase: "purchases",
  invoice: "invoices", invoicePayment: "invoicePayments", claim: "claims", agreement: "agreements",
} as const;
const changed = "Os registros ou vínculos da importação mudaram. Confira as movimentações de origem.";
const dependent = "Há pagamentos, comprovantes ou outros registros que dependem desta importação.";
const blocked = "A reversão exige o laboratório local isolado com IndexedDB e uma gravação disponível.";

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value)
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, child]) => [key, canonical(child)]));
  return value;
}

export function batchTargets(batch: ImportBatch) {
  const targets = new Map<string, ImportTarget>();
  for (const row of batch.rows) for (const target of row.targets ?? []) {
    const key = target.kind + ":" + target.id;
    if (!targets.has(key) || !target.existing) targets.set(key, target);
  }
  return [...targets.values()];
}

export async function reversalFingerprint(ledger: NonNullable<State["entryLedger"]>, batch: ImportBatch, investments?: State["investments"]) {
  const targets = batchTargets(batch);
  const maps = Object.fromEntries(Object.values(collections).map(key => [key, new Map((ledger[key] ?? []).map(row => [row.id, row]))]));
  const holdings = new Map((investments?.items ?? []).map(item => [item.id, item]));
  const records = targets.map(target => {
    const record = target.kind === "investmentMovement"
      ? holdings.get(target.investment!)?.movements.find(row => row.id === target.id)
      : maps[collections[target.kind]].get(target.id);
    if (!record) throw Error(changed);
    return [target.kind, target.id, !target.existing, record];
  });
  const invoiceIds = new Set(targets.filter(t => t.kind === "invoice").map(t => t.id));
  const operationIds = new Set(targets.filter(t => t.kind === "operation").map(t => t.id));
  const settlementIds = new Set(targets.filter(t => t.kind === "settlement").map(t => t.id));
  const paymentIds = new Set(targets.filter(t => t.kind === "invoicePayment").map(t => t.id));
  for (const row of ledger.settlements) if (settlementIds.has(row.id)) operationIds.add(row.operationId);
  for (const row of ledger.invoicePayments) if (paymentIds.has(row.id)) invoiceIds.add(row.invoiceId);
  return digest(new TextEncoder().encode(JSON.stringify(canonical([
    batch.id, batch.rows, records,
    ledger.invoices.filter(row => invoiceIds.has(row.id)),
    ledger.settlements.filter(row => operationIds.has(row.operationId)),
    ledger.invoicePayments.filter(row => invoiceIds.has(row.invoiceId)),
  ]))));
}

function references(value: unknown, ids: ReadonlySet<string>): boolean {
  if (typeof value === "string") return ids.has(value);
  if (Array.isArray(value)) return value.some(row => references(row, ids));
  if (!value || typeof value !== "object") return false;
  return Object.entries(value).some(([key, child]) => ids.has(key) || references(child, ids));
}

export async function simulateReversal(base: State, id: string, at: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  validate(base);
  ensureBackupProfile(base.experimentalProfile);
  const ledger = base.entryLedger;
  const history = base.importHistory;
  const batch = history?.batches.find(row => row.id === id);
  if (!ledger || !batch?.proof) throw Error("Esta importação não tem evidências suficientes para desfazer.");
  if (batch.reversedAt) throw Error("Esta importação já foi desfeita.");
  if (!importTimestamp(at) || at < batch.at) throw Error("Confira o relógio do dispositivo antes de desfazer.");
  if (await reversalFingerprint(ledger, batch, base.investments) !== batch.proof.hash) throw Error(changed);
  const created = batchTargets(batch).filter(target => !target.existing);
  const prefix = "imp:" + id + ":";
  if (!created.length || created.some(target => target.kind !== "invoice" && !target.id.startsWith(prefix))) throw Error(changed);

  const removed = (kind: ImportTarget["kind"]) => new Set(created.filter(row => row.kind === kind).map(row => row.id));
  const assignments = removed("operation");
  const invoices = removed("invoice");
  const deleted = new Set(created.map(row => row.id));
  if (ledger.invoices.some(row => invoices.has(row.id) &&
    (row.id !== "invoice:" + row.cardId + ":" + row.period || !row.installmentIds.length || !row.installmentIds.every(part => assignments.has(part)))))
    throw Error(changed);
  if (history!.batches.some(other => other.id !== id && !other.reversedAt && batchTargets(other).some(target => deleted.has(target.id))))
    throw Error(dependent);

  // Only a previously evidenced invoice can have its imported installment links detached.
  const evidencedInvoices = new Set(batchTargets(batch).filter(target => target.kind === "invoice").map(target => target.id));
  const retainedInvoices = ledger.invoices.filter(row => !invoices.has(row.id)).map(row =>
    evidencedInvoices.has(row.id) && row.installmentIds.some(part => assignments.has(part))
      ? { ...row, installmentIds: row.installmentIds.filter(part => !assignments.has(part)) } : row);
  const removedSettlements = removed("settlement"), removedTransfers = removed("transfer");
  const removedPurchases = removed("purchase"), removedPayments = removed("invoicePayment"), removedClaims = removed("claim");
  const removedAgreements = removed("agreement");
  const investmentTargets = created.filter(row => row.kind === "investmentMovement");
  const removedMovements = new Set(investmentTargets.map(row => row.id));
  const touched = new Set(investmentTargets.map(row => row.investment!));
  const holdings = base.investments?.items ?? [];
  // Removing is exact only while the imported movements are still the last ones and no statement counts them.
  for (const item of holdings) if (touched.has(item.id)) {
    const first = item.movements.findIndex(row => removedMovements.has(row.id));
    if (first < 0) throw Error(changed);
    if (item.movements.slice(first).some(row => !removedMovements.has(row.id)) ||
        item.statements.some(row => row.movements > first))
      throw Error("Há movimentações ou saldo do extrato registrados em " + item.name +
        " depois desta importação. Remova esses registros antes de desfazer.");
  }
  const nextLedger = {
    ...ledger,
    operations: ledger.operations.filter(row => !assignments.has(row.id)),
    settlements: ledger.settlements.filter(row => !removedSettlements.has(row.id)),
    transfers: ledger.transfers.filter(row => !removedTransfers.has(row.id)),
    purchases: ledger.purchases.filter(row => !removedPurchases.has(row.id)),
    invoicePayments: ledger.invoicePayments.filter(row => !removedPayments.has(row.id)),
    claims: ledger.claims.filter(row => !removedClaims.has(row.id)),
    ...(ledger.agreements ? { agreements: ledger.agreements.filter(row => !removedAgreements.has(row.id)) } : {}),
    invoices: retainedInvoices,
  };
  const next: State = { ...base, revision: base.revision + 1, entryLedger: nextLedger,
    ...(touched.size ? { investments: { ...base.investments!, items: holdings.map(item => touched.has(item.id)
      ? { ...item, movements: item.movements.filter(row => !removedMovements.has(row.id)) } : item) } } : {}),
    importHistory: { version: history!.version === 3 ? 3 : 2, batches: history!.batches.map(row => row.id === id ? { ...row, reversedAt: at } : row) } };
  const { importHistory: _, ...financial } = next;
  if (references(financial, deleted)) throw Error(dependent);
  validate(next);
  await verifyBackupCapacity(next, JSON.stringify(next));
  signal?.throwIfAborted();
  const affected = {
    operations: ledger.operations.filter(row => assignments.has(row.id)),
    settlements: ledger.settlements.filter(row => removedSettlements.has(row.id)),
    transfers: ledger.transfers.filter(row => removedTransfers.has(row.id)),
    purchases: ledger.purchases.filter(row => removedPurchases.has(row.id)),
    invoicePayments: ledger.invoicePayments.filter(row => removedPayments.has(row.id)),
    invoices: ledger.invoices.filter(row => evidencedInvoices.has(row.id)),
    claims: ledger.claims.filter(row => removedClaims.has(row.id)),
    agreements: (ledger.agreements ?? []).filter(row => removedAgreements.has(row.id)),
    investments: holdings.flatMap(item => item.movements.flatMap(movement => removedMovements.has(movement.id) && movement.kind !== "reversal"
      ? [{ investmentId: item.id, movement }] : [])),
  };
  return { next, impact: compareImpact(base, next, affected, -1), operations: affected, count: created.length };
}

export type ReversalPreview = Pick<ImportPreview, "impact" | "operations"> & { count: number };
const prepared = new WeakMap<ReversalPreview, { token: CommitToken; id: string; at: string }>();

export async function prepareReversal(id: string, signal?: AbortSignal): Promise<ReversalPreview> {
  if (!authorityEnabled || !authorityReadyToWrite()) throw Error(blocked);
  const snapshot = await confirmedSnapshot();
  if (!snapshot || snapshot.adoption) throw Error(blocked);
  const at = new Date().toISOString();
  const { impact, operations, count } = await simulateReversal(snapshot.state, id, at, signal);
  const preview = { impact, operations, count };
  prepared.set(preview, { token: snapshot.token, id, at });
  return preview;
}

export async function confirmReversal(preview: ReversalPreview, approved: boolean, signal?: AbortSignal) {
  const review = prepared.get(preview);
  if (!authorityEnabled || !authorityReadyToWrite()) throw Error(blocked);
  if (!review || approved !== true) throw Error("Prepare e autorize a reversão.");
  const snapshot = await confirmedSnapshot();
  if (!snapshot || snapshot.adoption || snapshot.token !== review.token)
    throw Error("A base mudou desde a prévia. Prepare a reversão novamente.");
  const { next } = await simulateReversal(snapshot.state, review.id, review.at, signal);
  return (await saveConfirmed(next, review.token, { signal })).receipt;
}
