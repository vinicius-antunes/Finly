import type { State } from "../../model.ts";
import { digest } from "../../receipts/model.ts";
import { key, rawText } from "../interpretation/normalize.ts";
import type { Candidate, Nature } from "../interpretation/contracts.ts";
import type { ConfirmedFields, Duplicate } from "./contracts.ts";
import type { ImportStamp } from "./history.ts";

const isHash = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const hash = (value: unknown) => digest(new TextEncoder().encode(JSON.stringify(value)));
export type Identity = Pick<ImportStamp, "row" | "bank"> & { fileHash: string };

export async function identify(candidate: Candidate): Promise<Identity> {
  const { file, sheet, record, at } = candidate.source;
  if (!isHash(file.sha256) || !at || !Number.isSafeInteger(at.row) || !Number.isSafeInteger(at.column) ||
    at.row < 1 || at.column < 1) throw Error("A origem não tem identificação verificável. Leia o arquivo novamente.");
  const row = await hash([file.sha256, sheet?.index ?? 0, record ?? at.row, at.column]);
  const external = candidate.externalIds.find(field => field.path?.at(-1) === "FITID");
  const fitid = rawText(external);
  const institution = key(rawText(candidate.original.institution));
  const origin = rawText(candidate.original.account ?? candidate.original.card);
  const sourceType = external?.path?.find(tag => tag === "STMTRS" || tag === "CCSTMTRS");
  if (!fitid || !institution || !origin || !sourceType) return { row, fileHash: file.sha256 };
  const bank: [string, string] = await Promise.all([
    hash([sourceType, institution, origin, fitid.normalize("NFC")]),
    hash([candidate.fields.amountCents.value ?? rawText(candidate.original.amount),
      candidate.fields.postingDate?.value ?? candidate.fields.operationDate.value,
      key(rawText(candidate.original.kind)), candidate.fields.currency.value]),
  ]);
  return { row, fileHash: file.sha256, bank };
}

type Index = Map<string, string[]>;
const indexKey = (parts: unknown[]) => JSON.stringify(parts);
const add = (index: Index, id: string, parts: unknown[]) => {
  const value = indexKey(parts), ids = index.get(value) ?? [];
  if (ids.length < 8 && !ids.includes(id)) ids.push(id);
  index.set(value, ids);
};
const get = (index: Index, parts: unknown[]) => index.get(indexKey(parts)) ?? [];
const movement = (nature: Nature, cents: number | undefined, description: string, period: string | undefined) =>
  [nature, cents, key(description), period];
const effective = (nature: Nature, cents: number | undefined, date: string | undefined, account: string | undefined) =>
  [nature, cents, date, account];

export function duplicateIndex(state: State) {
  const knownRows = new Map<string, string[]>();
  const bank = new Map<string, { original: string; ids: string[] }>();
  const exact = new Map<string, string[]>(), legacy = new Map<string, string[]>(), settlements = new Map<string, string[]>();
  for (const batch of state.importHistory?.batches ?? []) for (const row of batch.rows) {
    if (batch.reversedAt || !row.targets) continue;
    const ids = row.targets.map(target => target.id);
    knownRows.set(row.row, ids);
    if (row.bank) bank.set(row.bank[0], { original: row.bank[1], ids });
  }
  const ledger = state.entryLedger;
  const operations = new Map(ledger?.operations.map(row => [row.id, row]));
  for (const row of ledger?.operations ?? []) add(exact, row.id, [
    ...movement(row.type, row.amountCents, row.description, row.period), row.operationDate ?? null,
    row.cardId ?? row.accountId ?? null, row.type === "card" ? row.installmentNumber ?? 1 : null,
  ]);
  for (const row of state.transactions) add(legacy, row.id, movement(
    row.legacyKind === "out" ? "expense" : row.legacyKind === "credit" ? "card" : row.legacyKind,
    row.amountCents, row.description, row.period));
  for (const row of ledger?.settlements ?? []) {
    const operation = operations.get(row.operationId);
    if (!operation) continue;
    if (row.reversesId) add(settlements, row.id, effective("reversal", row.amountCents, row.date, row.accountId));
    else add(settlements, row.id, [...effective(operation.type, row.amountCents, row.date, row.accountId), key(operation.description)]);
    if (!row.reversesId && operation.type === "reimbursement")
      add(settlements, row.id, [...effective("reimbursement", row.amountCents, row.date, row.accountId), "operation", row.operationId]);
  }
  for (const row of ledger?.invoicePayments ?? []) add(settlements, row.id,
    effective(row.reversesId ? "reversal" : "invoice-payment", row.amountCents, row.date, row.accountId));
  for (const row of ledger?.transfers ?? []) {
    add(settlements, row.id, [...effective("transfer", row.amountCents, row.date, row.fromAccountId), row.toAccountId]);
    add(settlements, row.id, effective("transfer", row.amountCents, row.date, row.fromAccountId));
    add(settlements, row.id, effective("transfer", row.amountCents, row.date, row.toAccountId));
  }
  // Aplicações and resgates already in Investimentos, except those undone by an estorno.
  for (const item of state.investments?.items ?? []) {
    const reversed = new Set(item.movements.flatMap(row => row.kind === "reversal" ? [row.reversesId] : []));
    for (const row of item.movements) if (row.kind !== "reversal" && !reversed.has(row.id))
      add(settlements, row.id, [...effective("investment", row.amountCents, row.date, row.accountId), item.id]);
  }
  return { knownRows, bank, exact, legacy, settlements };
}

export function duplicateFor(index: ReturnType<typeof duplicateIndex>, identity: Identity, fields: ConfirmedFields,
  part?: number): Duplicate {
  const old = identity.bank && index.bank.get(identity.bank[0]);
  if (old && old.original !== identity.bank![1])
    return { status: "conflict", reason: "O identificador bancário já existe com dados de origem diferentes.", ids: old.ids };
  const ids = index.knownRows.get(identity.row) ?? old?.ids;
  if (ids) return { status: "proven", reason: "A linha ou o identificador bancário já foi importado.", ids };
  const { nature = "unknown", operationDate, settlementDate, accountId, destinationId, cardId, description = "", period, invoicePeriod } = fields;
  const cents = fields.amountCents === undefined ? undefined : Math.abs(fields.amountCents);
  const basic = movement(nature, cents, description, nature === "card" ? invoicePeriod : period);
  const live = [
    ...get(index.exact, [...basic, operationDate ?? null, cardId ?? accountId ?? null, nature === "card" ? part ?? 1 : null]),
    ...get(index.legacy, basic),
  ];
  if (nature === "income" || nature === "expense" || nature === "reimbursement") {
    if (settlementDate) live.push(...get(index.settlements,
      [...effective(nature, cents, settlementDate, accountId), key(description)]));
    if (fields.reimbursementOperationId) live.push(...get(index.settlements,
      [...effective(nature, cents, settlementDate, accountId), "operation", fields.reimbursementOperationId]));
  } else if (nature === "transfer") {
    const date = settlementDate ?? operationDate;
    const exactTransfer = effective(nature, cents, date, accountId);
    live.push(...get(index.settlements, destinationId ? [...exactTransfer, destinationId] : exactTransfer));
  } else if (nature === "reversal" || nature === "invoice-payment") {
    live.push(...get(index.settlements, effective(nature, cents, settlementDate ?? operationDate, accountId)));
  } else if (nature === "investment" && fields.investmentId) {
    live.push(...get(index.settlements, [...effective(nature, cents, settlementDate ?? operationDate, accountId), fields.investmentId]));
  }
  return live.length ? { status: "possible", reason: "Há registros financeiros semelhantes. Confira se a movimentação é outra.", ids: [...new Set(live)] }
    : { status: "new" };
}

export function reserveInPreview(index: ReturnType<typeof duplicateIndex>, identity: Identity, fields: ConfirmedFields, id: string, part?: number) {
  index.knownRows.set(identity.row, [id]);
  if (identity.bank) index.bank.set(identity.bank[0], { original: identity.bank[1], ids: [id] });
  const { nature = "unknown", operationDate, settlementDate, accountId, destinationId, cardId, description = "", period, invoicePeriod } = fields;
  const cents = fields.amountCents === undefined ? undefined : Math.abs(fields.amountCents);
  if (fields.reimbursementOperationId) add(index.settlements, id,
    [...effective(nature, cents, settlementDate, accountId), "operation", fields.reimbursementOperationId]);
  if (nature === "transfer") add(index.settlements, id, [...effective(nature, cents, settlementDate ?? operationDate, accountId), destinationId]);
  else if (nature === "invoice-payment" || nature === "reversal") add(index.settlements, id, effective(nature, cents, settlementDate ?? operationDate, accountId));
  else if (nature === "investment") add(index.settlements, id, [...effective(nature, cents, settlementDate ?? operationDate, accountId), fields.investmentId ?? null]);
  else add(index.exact, id, [...movement(nature, cents, description, nature === "card" ? invoicePeriod : period),
    operationDate ?? null, cardId ?? accountId ?? null, nature === "card" ? part ?? 1 : null]);
}
