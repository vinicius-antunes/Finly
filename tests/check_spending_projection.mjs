import assert from "node:assert/strict";
import { empty, validate } from "../src/finance/model.ts";
import { emptyLedgerDraft } from "../src/finance/entry-system/contracts.ts";
import { postOperation, recordInvoicePayment } from "../src/finance/entry-system/commands.ts";
import { registerPurchase } from "../src/finance/entry-system/credit/purchases.ts";
import { changeRecurrence, generateOccurrences, registerRecurrence } from "../src/finance/entry-system/credit/recurrences.ts";
import { spendingProjection } from "../src/finance/planning/spending-projection.ts";

const today = "2026-12-28";
const names = ["Assinaturas", "Transporte", "Internet", "Mercado", "Eletrônicos", "Viagens", "Lazer"];
const id = (name) => "c-" + names.indexOf(name);
const base = () => ({
  ...emptyLedgerDraft(),
  accounts: [
    { id: "bank", name: "Conta sintética", type: "bank", archived: false },
    { id: "credit", name: "Conta do cartão", type: "credit_card", archived: false },
  ],
  cards: [{ id: "card", accountId: "credit", name: "Cartão sintético", closingDay: 20, dueDay: 5, limitCents: 900000, onClosingDay: "next" }],
  categories: names.map((name) => ({ id: id(name), name, types: ["expense", "card"], archived: false })),
});
const state = (ledger, rest = {}) => ({ ...empty(), entryLedger: ledger, ...rest });
const rule = (ledger, key, category, amountCents, startsOn, more = {}) => registerRecurrence(ledger, {
  id: key, description: key, operationType: "expense", amountCents, startsOn, accountId: "bank", categoryId: id(category),
  status: "active", initialStatus: "active", frequency: "monthly", occurrences: [], events: [], ...more,
});
const spend = (ledger, key, category, amountCents, period, more = {}) => postOperation(ledger, {
  id: key, type: "expense", description: key, amountCents, period, operationDate: period + "-10",
  categoryId: id(category), accountId: "bank", cancelled: false, confirmed: true, ...more,
});
const find = (projection, name) => projection.categories.find((category) => category.name === name);

// Vinicius's example: R$ 250,00 a month is R$ 3.000,00 in a year, generated or not.
let ledger = rule(base(), "Vídeo", "Assinaturas", 25000, "2026-10-05");
for (const generated of [ledger, generateOccurrences(ledger, "Vídeo", "2026-10-01", "2027-03-31")]) {
  assert.deepEqual([6, 12, 60].map((length) => spendingProjection(state(generated), today, length).total), [150000, 300000, 1500000]);
}
let projection = spendingProjection(state(ledger), today, 12);
assert.equal(projection.periods[0], "2027-01");
assert.equal(projection.periods.at(-1), "2027-12");
assert.deepEqual(projection.unused, names.filter((name) => name !== "Assinaturas").sort((a, b) => a.localeCompare(b, "pt-BR")));

// Annual charge once a year, amount change, pause, end date and income.
ledger = rule(base(), "Seguro", "Transporte", 180000, "2026-03-10", { frequency: "annual" });
assert.deepEqual([6, 12, 60].map((length) => spendingProjection(state(ledger), today, length).total), [180000, 180000, 900000]);
assert.equal(find(spendingProjection(state(ledger), today, 12), "Transporte").months[2], 180000);
assert.equal(find(spendingProjection(state(ledger), today, 12), "Transporte").perMonth, 0);
ledger = rule(base(), "Rede", "Internet", 10000, "2026-10-05");
ledger = changeRecurrence(ledger, "Rede", { id: "e1", kind: "amount", effectiveOn: "2027-07-01", amountCents: 12000 }, true);
assert.equal(spendingProjection(state(ledger), today, 12).total, 6 * 10000 + 6 * 12000);
assert.equal(find(spendingProjection(state(ledger), today, 12), "Internet").items[0].unit, undefined);
ledger = changeRecurrence(ledger, "Rede", { id: "e2", kind: "cancel", effectiveOn: "2027-09-01" }, true);
assert.equal(spendingProjection(state(ledger), today, 12).total, 6 * 10000 + 2 * 12000);
ledger = rule(base(), "Curso", "Lazer", 5000, "2026-10-05", { endsOn: "2027-04-30" });
ledger = rule(ledger, "Pausada", "Lazer", 7000, "2026-10-05", { status: "paused", initialStatus: "paused" });
ledger = rule(ledger, "Salário", "Lazer", 500000, "2026-10-05", { operationType: "income", categoryId: undefined });
projection = spendingProjection(state(ledger), today, 12);
assert.equal(projection.total, 4 * 5000);
assert.equal(projection.categories[0].items[0].lastPeriod, "2027-04");
// A card subscription counts in the month of the charge.
ledger = rule(base(), "Música", "Assinaturas", 3190, "2026-10-25", { operationType: "card", cardId: "card", accountId: undefined });
assert.equal(spendingProjection(state(ledger), today, 12).total, 12 * 3190);

// Variable spending: average of the last three closed months. The current month stays out.
ledger = base();
for (const [period, amount] of [["2026-08", 999900], ["2026-09", 78000], ["2026-10", 84500], ["2026-11", 81200], ["2026-12", 86900]])
  ledger = spend(ledger, "m" + period, "Mercado", amount, period);
projection = spendingProjection(state(ledger), today, 12);
assert.deepEqual(projection.historyPeriods, ["2026-09", "2026-10", "2026-11"]);
assert.equal(projection.total, 81233 * 12);
assert.equal(projection.variable, projection.total);
assert.deepEqual(find(projection, "Mercado").history, [78000, 84500, 81200]);
// A future expense already registered raises its month only when it is above the average.
assert.equal(spendingProjection(state(spend(ledger, "f1", "Mercado", 50000, "2027-01")), today, 12).total, 81233 * 12);
assert.equal(spendingProjection(state(spend(ledger, "f2", "Mercado", 100000, "2027-01")), today, 12).total, 81233 * 11 + 100000);
assert.equal(spendingProjection(state(spend(ledger, "f3", "Viagens", 40000, "2027-02")), today, 12).total, 81233 * 12 + 40000);

// Less history: only the months that exist. A new base uses the current month and says so.
ledger = spend(spend(base(), "n1", "Mercado", 30000, "2026-11"), "n2", "Mercado", 90000, "2026-12");
projection = spendingProjection(state(ledger), today, 6);
assert.deepEqual([projection.historyPeriods, projection.partialHistory, projection.total], [["2026-11"], false, 180000]);
projection = spendingProjection(state(spend(base(), "n3", "Mercado", 20000, "2026-12")), today, 6);
assert.deepEqual([projection.historyPeriods, projection.partialHistory, projection.total], [["2026-12"], true, 120000]);
// A credit on the card reduces the average and never makes it negative.
const card = { type: "card", cardId: "card", accountId: "credit" };
ledger = spend(spend(base(), "k1", "Mercado", 30000, "2026-11", card), "k2", "Mercado", 12000, "2026-11", { ...card, credit: true });
assert.equal(spendingProjection(state(ledger), today, 6).total, 18000 * 6);
ledger = spend(ledger, "k3", "Mercado", 50000, "2026-11", { ...card, credit: true });
assert.equal(spendingProjection(state(ledger), today, 6).total, 0);
ledger = spend(base(), "k4", "Mercado", 30000, "2026-11", { ...card, confirmed: false });
assert.equal(spendingProjection(state(ledger), today, 6).total, 0);

// Installments: only the ones left, never repeated and never in the average.
ledger = registerPurchase(base(), { id: "notebook", cardId: "card", description: "Notebook",
  operationDate: "2026-07-01", confirmed: true, quote: { mode: "total", valueCents: 320000, count: 10 } });
ledger = { ...ledger, operations: ledger.operations.map((operation) => ({ ...operation, categoryId: id("Eletrônicos") })) };
const periods = ledger.operations.map((operation) => operation.period);
assert.deepEqual([periods[0], periods.at(-1)], ["2026-08", "2027-05"]);
for (const length of [6, 12, 60]) assert.equal(spendingProjection(state(ledger), today, length).total, 5 * 32000);
projection = spendingProjection(state(ledger), today, 12);
assert.deepEqual([projection.installments, projection.variable, projection.fixed], [160000, 0, 0]);
assert.equal(projection.categories[0].name, "Eletrônicos");
assert.deepEqual([projection.categories[0].items[0].count, projection.categories[0].items[0].lastPeriod], [5, "2027-05"]);
const invoice = ledger.invoices.find((row) => row.period === "2027-01");
const paid = recordInvoicePayment(ledger, { id: "p1", invoiceId: invoice.id, amountCents: 32000, accountId: "bank", date: today, method: "Pix", note: "" });
assert.equal(spendingProjection(state(paid), today, 12).total, 4 * 32000);

// Older entries join the category of the same name.
const old = (key, period, more = {}) => ({ id: key, description: key, amountCents: 3000, period, legacyKind: "out", accountId: "legacy-cash",
  category: "MERCADO", owner: "self", status: "planned", confirmed: true, note: "", ...more });
ledger = spend(base(), "l1", "Mercado", 9000, "2026-11");
const mixed = state(ledger, { transactions: [old("o1", "2026-11"), old("o2", "2026-11", { legacyKind: "income" }),
  old("o3", "2027-01", { legacyKind: "credit", groupId: "g", part: 2, parts: 3 }), old("o4", "2027-02", { legacyKind: "credit", groupId: "g", part: 3, parts: 3 }),
  old("o5", "2026-11", { category: "" })] });
validate(mixed);
const raw = JSON.stringify(mixed);
projection = spendingProjection(mixed, today, 6);
assert.equal(find(projection, "Mercado").total, 12000 * 6 + 6000);
assert.equal(find(projection, "Sem categoria").total, 3000 * 6);
assert.equal(projection.categories.length, 2);
assert.equal(JSON.stringify(mixed), raw);
// The parts always add up to the total.
for (const length of [6, 12, 60]) {
  const row = spendingProjection(mixed, today, length);
  assert.equal(row.fixed + row.variable + row.installments, row.total);
  assert.equal(row.categories.flatMap((category) => category.months).reduce((sum, value) => sum + value, 0), row.total);
}
assert.equal(spendingProjection(empty(), today, 60).total, 0);
console.log("PASS: projeção de gastos por categoria (fixos, anuais, média, parcelas, histórico curto e registros antigos)");
