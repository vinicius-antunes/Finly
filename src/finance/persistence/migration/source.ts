import { ensureBackupProfile, ensureExperimentOrigin, experimentProfile, experimental, profileStorage } from "../../../experimental/profile.ts";
import { BACKUP_LIMIT, backupSummary } from "../../backup.ts";
import { metrics, monthOK, validate, V2_KEY, type State } from "../../model.ts";
import { allReceipts, digest, verifyBlob, type PendingReceipt } from "../../receipts/model.ts";
import { listBlobs, ReceiptDatabaseAbsent } from "../../receipts/storage.ts";
import { MigrationError } from "./contracts.ts";

export const profile = experimental ? experimentProfile : "stable";
const encoder = new TextEncoder();
export const hashSource = (raw: string) => digest(encoder.encode(raw));
export const validBuild = (build: unknown): build is string => typeof build === "string" && /^[0-9a-f]{7,40}$/.test(build);

export function localSource() {
  ensureExperimentOrigin();
  try {
    return { raw: profileStorage.getItem(V2_KEY), legacy: profileStorage.getItem("saldoclaro-v1") };
  } catch {
    throw new MigrationError("source-unavailable");
  }
}

export function assertSource(raw: string) {
  if (localSource().raw !== raw) throw new MigrationError("source-changed");
}

export function v2Source(raw: string | null, legacy: string | null) {
  const input = raw ?? legacy;
  if (input === null) throw new MigrationError("empty-source");
  if (input.length > BACKUP_LIMIT || encoder.encode(input).byteLength > BACKUP_LIMIT) throw new MigrationError("source-capacity");
  try {
    const value: unknown = JSON.parse(input);
    if (!experimental && value && typeof value === "object" && "version" in value && value.version === 1 &&
      "entries" in value && Array.isArray(value.entries) && "settings" in value && value.settings &&
      typeof value.settings === "object" && !Array.isArray(value.settings))
      throw new MigrationError("legacy-source");
    if (raw === null) throw new MigrationError("invalid-source");
    validate(value);
    ensureBackupProfile(value.experimentalProfile);
    return value;
  } catch (error) {
    if (error instanceof MigrationError) throw error;
    throw new MigrationError("invalid-source");
  }
}

// Object key order and JSON formatting do not change a restored record. Arrays keep their order.
export function sameState(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const left = a as Record<string, unknown>, right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every(key => Object.hasOwn(right, key) && sameState(left[key], right[key]));
}

export async function verifySourceReceipts(state: State): Promise<PendingReceipt[]> {
  const rows = allReceipts(state);
  if (!rows.length) return [];
  let blobs: Awaited<ReturnType<typeof listBlobs>>;
  try {
    blobs = await listBlobs(true, true);
  } catch (error) {
    throw new MigrationError(error instanceof ReceiptDatabaseAbsent ? "receipt-integrity" : "receipt-unavailable");
  }
  const byHash = new Map(blobs.map(row => [row.hash, row.blob]));
  const copies: PendingReceipt[] = [];
  for (const row of rows) {
    const blob = byHash.get(row.sha256);
    if (!blob) throw new MigrationError("receipt-integrity");
    try { await verifyBlob(row, blob); }
    catch { throw new MigrationError("receipt-integrity"); }
    copies.push({ receipt: row, blob });
  }
  return copies;
}

export function summarize(state: State) {
  const existing = backupSummary(state);
  const ledger = state.entryLedger;
  const periods = [...new Set([
    ...existing.periods, ...Object.keys(state.invoiceStatuses),
    ...(ledger?.operations.map(row => row.period) ?? []),
    ...(ledger?.invoices.map(row => row.period) ?? []),
    ...(ledger?.transfers.map(row => row.date.slice(0, 7)) ?? []),
    ...(ledger?.settlements.map(row => row.date.slice(0, 7)) ?? []),
    ...(ledger?.invoicePayments.map(row => row.date.slice(0, 7)) ?? []),
    ...(state.planning?.goals.flatMap(goal => goal.movements.map(row => row.period)) ?? []),
    ...(state.porquinhos?.items.flatMap(piggy => piggy.movements.map(row => row.date.slice(0, 7))) ?? []),
    ...(state.investments?.items.flatMap(item => item.movements.map(row => row.date.slice(0, 7))) ?? []),
  ])].filter(monthOK).sort();
  const byPeriod = periods.map(period => {
    const { income, invoice, cash, received, pending } = metrics(state, period);
    if (![income, invoice, cash, received, pending].every(Number.isSafeInteger)) throw new MigrationError("invalid-source");
    return Object.freeze({ period, income, invoice, cash, received, pending });
  });
  return Object.freeze({
    records: existing.entries, accounts: state.accounts.length + (ledger?.accounts.length ?? 0),
    cards: existing.ledgerCards, purchases: existing.ledgerPurchases,
    installments: (ledger?.operations.filter(row => (row.installmentCount ?? 0) > 1).length ?? 0) +
      state.transactions.filter(row => row.legacyKind === "credit" && (row.parts ?? 0) > 1).length,
    invoices: existing.invoices + (ledger?.invoices.length ?? 0), goals: existing.goals,
    piggies: state.porquinhos?.items.length ?? 0, receipts: allReceipts(state).length,
    revision: state.revision, byPeriod: Object.freeze(byPeriod),
  });
}

export type MigrationSummary = ReturnType<typeof summarize>;
