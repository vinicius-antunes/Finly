import type { Card, InvoicePayment, LedgerDraft, Operation, Purchase, Recurrence } from "../entry-system/contracts.ts";
import { emptyLedgerDraft } from "../entry-system/contracts.ts";
import type { ImportBatch } from "../importer/integration/history.ts";
import type { Investment } from "../investments/model.ts";
import type { Goal } from "../planning/data.ts";
import type { Porquinho } from "../porquinho/model.ts";
import { allReceipts } from "../receipts/model.ts";
import type { Receipt } from "../receipts/types.ts";
import type { Settings, State } from "../state-types.ts";

/**
 * A state seen as independent records, so two copies can be compared item by item.
 * Links that the Finly rebuilds (invoice parts, recurrence occurrences) become records of the operation they belong to.
 */
export type RecordKey = string;
export type Records = Map<RecordKey, unknown>;
export type Flat = {
  records: Records;
  /** Pairs that can only be understood together, such as a purchase and its installments. */
  links: [RecordKey, RecordKey][];
};
export const kindOf = (key: RecordKey) => key.slice(0, key.indexOf(":"));
export const idOf = (key: RecordKey) => key.slice(key.indexOf(":") + 1);
export const invoiceKey = (cardId: string, period: string) => `${cardId}:${period}`;

export type InvoiceRecord = { cardId: string; period: string };
export type MemberRecord = { invoice: string };
export type OccurrenceRecord = { recurrenceId: string; scheduledOn: string };
export type PaymentRecord = Omit<InvoicePayment, "invoiceId"> & { invoice: string };
export type RecurrenceRecord = Omit<Recurrence, "occurrences">;

/** Ledger lists copied as they are; the others need the treatment below. */
const plain = {
  account: "accounts", card: "cards", category: "categories", operation: "operations", purchase: "purchases",
  settlement: "settlements", transfer: "transfers", claim: "claims", correction: "corrections",
} as const;
const stateLists = { transaction: "transactions", pending: "pending", legacyAccount: "accounts" } as const;

export function flatten(state: State): Flat {
  const records: Records = new Map();
  const links: Flat["links"] = [];
  for (const [kind, list] of Object.entries(stateLists)) for (const row of state[list]) records.set(`${kind}:${row.id}`, row);
  for (const row of state.transactions) if (row.groupId) links.push([`transaction:${row.id}`, `group:${row.groupId}`]);
  for (const [key, value] of Object.entries(state.settings)) records.set(`setting:${key}`, value);
  for (const [key, value] of Object.entries(state.invoiceStatuses)) records.set(`invoiceStatus:${key}`, value);
  for (const [key, value] of Object.entries(state.notificationReads)) records.set(`read:${key}`, value);
  for (const row of state.planning?.goals ?? []) records.set(`goal:${row.id}`, row);
  for (const row of state.porquinhos?.items ?? []) records.set(`porquinho:${row.id}`, row);
  for (const row of state.investments?.items ?? []) records.set(`investment:${row.id}`, row);
  for (const row of state.importHistory?.batches ?? []) records.set(`batch:${row.id}`, row);
  for (const row of allReceipts(state)) records.set(`receipt:${row.id}`, row);
  if (state.migration) records.set("migration:origin", state.migration);

  const ledger = state.entryLedger;
  if (!ledger) return { records, links };
  records.set("ledger:active", true);
  for (const [kind, list] of Object.entries(plain)) for (const row of ledger[list]) records.set(`${kind}:${row.id}`, row);
  for (const row of ledger.operations) if (row.purchaseId) links.push([`operation:${row.id}`, `purchase:${row.purchaseId}`]);
  for (const row of ledger.settlements) links.push([`settlement:${row.id}`, `operation:${row.operationId}`]);
  for (const row of ledger.corrections) links.push([`correction:${row.id}`, `operation:${row.operationId}`]);
  for (const row of ledger.claims) {
    links.push([`claim:${row.id}`, `operation:${row.operationId}`]);
    if (row.purchaseId) links.push([`claim:${row.id}`, `purchase:${row.purchaseId}`]);
  }
  for (const row of ledger.agreements ?? []) {
    records.set(`agreement:${row.id}`, row);
    if (row.purchaseId) links.push([`agreement:${row.id}`, `purchase:${row.purchaseId}`]);
    for (const id of row.operationIds) links.push([`agreement:${row.id}`, `operation:${id}`]);
  }
  for (const { occurrences, ...row } of ledger.recurrences) {
    records.set(`recurrence:${row.id}`, row satisfies RecurrenceRecord);
    for (const { operationId, scheduledOn } of occurrences) {
      records.set(`occurrence:${operationId}`, { recurrenceId: row.id, scheduledOn } satisfies OccurrenceRecord);
      links.push([`occurrence:${operationId}`, `operation:${operationId}`]);
    }
  }
  const invoices = new Map<string, string>();
  for (const { id, cardId, period, installmentIds } of ledger.invoices) {
    const key = invoiceKey(cardId, period);
    invoices.set(id, key);
    records.set(`invoice:${key}`, { cardId, period } satisfies InvoiceRecord);
    for (const part of installmentIds) {
      records.set(`member:${part}`, { invoice: key } satisfies MemberRecord);
      links.push([`member:${part}`, `operation:${part}`]);
    }
  }
  for (const { invoiceId, ...row } of ledger.invoicePayments) {
    const invoice = invoices.get(invoiceId)!;
    records.set(`payment:${row.id}`, { ...row, invoice } satisfies PaymentRecord);
    links.push([`payment:${row.id}`, `invoice:${invoice}`]);
  }
  return { records, links };
}

/** Rebuilds a state. `sources` go from the oldest to the newest and only decide the order and the invoice ids. */
export function assemble(records: Records, sources: readonly State[]): State {
  const flats = sources.map(state => flatten(state).records);
  const order = [...new Set(flats.flatMap(flat => [...flat.keys()]))];
  const byKind = new Map<string, [string, unknown][]>();
  for (const key of order) {
    if (!records.has(key)) continue;
    const kind = kindOf(key), rows = byKind.get(kind) ?? [];
    rows.push([idOf(key), records.get(key)]);
    byKind.set(kind, rows);
  }
  const rows = (kind: string) => byKind.get(kind) ?? [];
  const list = <T>(kind: string) => rows(kind).map(([, value]) => value as T);
  const has = (pick: (state: State) => unknown) => sources.some(state => pick(state) !== undefined);
  const profile = sources.at(-1)!.experimentalProfile;

  const state: State = {
    version: 2,
    revision: Math.max(...sources.map(source => source.revision)) + 1,
    settings: Object.fromEntries(rows("setting")) as Settings,
    transactions: list("transaction"),
    pending: list("pending"),
    accounts: list("legacyAccount"),
    invoiceStatuses: Object.fromEntries(rows("invoiceStatus")) as State["invoiceStatuses"],
    notificationReads: Object.fromEntries(rows("read")) as State["notificationReads"],
    ...(profile ? { experimentalProfile: profile } : {}),
    ...(has(source => source.planning) ? { planning: { version: 1, goals: list<Goal>("goal") } } : {}),
    ...(has(source => source.porquinhos) ? { porquinhos: { version: 1, items: list<Porquinho>("porquinho") } } : {}),
    ...(has(source => source.investments) ? { investments: { version: 1, items: list<Investment>("investment") } } : {}),
    ...(has(source => source.importHistory) ? { importHistory: {
      version: Math.max(...sources.map(source => source.importHistory?.version ?? 1)) as 1 | 2 | 3,
      batches: list<ImportBatch>("batch").sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : 0),
    } } : {}),
    ...(has(source => source.receipts) || rows("receipt").length ? { receipts: list<Receipt>("receipt") } : {}),
    ...(records.has("migration:origin") ? { migration: records.get("migration:origin") as State["migration"] } : {}),
  };
  if (!records.has("ledger:active")) return state;

  const ledger: LedgerDraft = emptyLedgerDraft();
  for (const [kind, key] of Object.entries(plain)) Object.assign(ledger, { [key]: list(kind) });
  if (has(source => source.entryLedger?.agreements)) ledger.agreements = list("agreement");

  const occurrences = new Map<string, Recurrence["occurrences"]>();
  for (const [operationId, value] of rows("occurrence")) {
    const { recurrenceId, scheduledOn } = value as OccurrenceRecord;
    const dates = occurrences.get(recurrenceId) ?? [];
    dates.push({ operationId, scheduledOn });
    occurrences.set(recurrenceId, dates);
  }
  ledger.recurrences = list<RecurrenceRecord>("recurrence").map(row => ({ ...row,
    occurrences: (occurrences.get(row.id) ?? []).sort((a, b) => a.scheduledOn < b.scheduledOn ? -1 : 1) }));

  const members = new Map<string, string[]>();
  for (const [id, value] of rows("member")) {
    const { invoice } = value as MemberRecord;
    const parts = members.get(invoice) ?? [];
    parts.push(id);
    members.set(invoice, parts);
  }
  // Older bases may name the same invoice in different ways: the first known id wins, the same on both devices.
  const ids = new Map<string, string>();
  const [base, ...copies] = sources.map(source => new Map((source.entryLedger?.invoices ?? [])
    .map(row => [invoiceKey(row.cardId, row.period), row.id])));
  const payments = list<PaymentRecord>("payment");
  const keys = new Set([...rows("invoice").map(([key]) => key), ...members.keys(), ...payments.map(row => row.invoice)]);
  for (const key of keys) {
    const split = key.lastIndexOf(":");
    const id = base.get(key) ?? copies.flatMap(copy => copy.get(key) ?? []).sort()[0];
    ids.set(key, id);
    ledger.invoices.push({ id, cardId: key.slice(0, split), period: key.slice(split + 1), installmentIds: members.get(key) ?? [] });
  }
  ledger.invoicePayments = payments.map(({ invoice, ...row }) => ({ ...row, invoiceId: ids.get(invoice)! }));
  return { ...state, entryLedger: ledger };
}

export type Facts = { provides: Set<string>; requires: Set<string>; excludes: Set<string> };

/** What a group of records offers to the others and what it cannot exist without. */
export function factsOf(records: Records): Facts {
  const provides = new Set<string>(), requires = new Set<string>(), excludes = new Set<string>();
  const need = (kind: string, id: string | undefined) => { if (id !== undefined) requires.add(`${kind}:${id}`); };
  const origin = (row: { accountId?: string; cardId?: string; categoryId?: string }) => {
    need("account", row.accountId);
    need("card", row.cardId);
    need("category", row.categoryId);
  };
  for (const [key, value] of records) {
    provides.add(key);
    switch (kindOf(key)) {
      case "operation": {
        const row = value as Operation;
        origin(row);
        need("recurrence", row.recurrenceId);
        need("event", row.cancelledByRecurrence);
        break;
      }
      case "correction": {
        const row = value as LedgerDraft["corrections"][number];
        need("category", row.previousOperation?.categoryId);
        // A change of recurrence corrects each occurrence with the id of the event that caused it.
        if (records.has(`occurrence:${row.operationId}`) && row.id.endsWith(`:${row.operationId}`) &&
          !/^(recurrence-paid|category):/.test(row.id) && row.reason === "Alteração confirmada da recorrência")
          need("event", row.id.slice(0, -row.operationId.length - 1));
        break;
      }
      case "settlement": need("account", (value as { accountId: string }).accountId); break;
      case "card": need("account", (value as Card).accountId); break;
      case "member": provides.add(`part:${(value as MemberRecord).invoice}:${idOf(key)}`); break;
      case "payment": {
        const row = value as PaymentRecord;
        need("account", row.accountId);
        for (const part of row.allocations ?? []) requires.add(`part:${row.invoice}:${part.operationId}`);
        break;
      }
      case "transfer": {
        const row = value as LedgerDraft["transfers"][number];
        need("account", row.fromAccountId);
        need("account", row.toAccountId);
        break;
      }
      case "recurrence": {
        const row = value as RecurrenceRecord;
        origin(row);
        for (const event of row.events ?? []) provides.add(`event:${event.id}`);
        break;
      }
      case "purchase": {
        const row = value as Purchase;
        if (row.planningCompletionKey === undefined) break;
        const proof = `${row.goalId}:${row.id}:${row.planningCompletionKey}`;
        provides.add(`bought:${proof}`);
        requires.add(`completed:${proof}`);
        break;
      }
      case "goal": {
        const row = value as Goal;
        for (const item of row.movements) need("porquinho", item.porquinhoId);
        if (row.ledgerPurchaseId === undefined) break;
        const proof = `${row.id}:${row.ledgerPurchaseId}:${row.completionKey}`;
        provides.add(`completed:${proof}`);
        requires.add(`bought:${proof}`);
        break;
      }
      case "porquinho": {
        const row = value as Porquinho;
        for (const item of row.movements) if ("accountId" in item) need("account", item.accountId);
        for (const item of row.allocations ?? []) need("goal", item.goalId);
        need("goal", row.goalId);
        break;
      }
      case "investment":
        for (const item of (value as Investment).movements) if ("accountId" in item) need("account", item.accountId);
        break;
      case "receipt": {
        const { target } = value as Receipt;
        need(target.kind === "legacy" ? "transaction" : target.kind === "invoicePayment" ? "payment" : target.kind, target.id);
        break;
      }
      case "batch":
        // An undone import cannot live with the records it removed.
        if ((value as ImportBatch).reversedAt) for (const id of createdBy(value as ImportBatch))
          if (kindOf(id) !== "investment") excludes.add(id);
        break;
    }
  }
  return { provides, requires, excludes };
}

/** Records an import created, by key. Invoices are left out because other purchases share them. */
export function createdBy(batch: ImportBatch): RecordKey[] {
  return batch.rows.flatMap(row => (row.targets ?? []).flatMap(target => {
    if (target.existing || target.kind === "invoice") return [];
    if (target.kind === "investmentMovement") return [`investment:${target.investment}`];
    return [`${target.kind === "invoicePayment" ? "payment" : target.kind}:${target.id}`];
  }));
}
