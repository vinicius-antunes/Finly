import assert from "node:assert/strict";
import { syntheticCreditState } from "./fixtures/credit-ledger.mjs";
import { prepareBackup } from "../src/finance/backup.ts";
import { exportZip, importZip } from "../src/finance/receipts/zip.ts";
import { configureAccount, configureCategory } from "../src/finance/entry-system/catalog.ts";
import { configureCard, nextBestPurchaseDay } from "../src/finance/entry-system/credit/dates.ts";
import { financialEvents } from "../src/finance/calendar/events.ts";

const original = syntheticCreditState();
original.entryLedger.categories.push({ id: "synthetic-category", name: "Categoria sintética", types: ["expense"], archived: false });
original.entryLedger.operations.find(item => item.type === "expense").categoryId = "synthetic-category";
const originalRaw = JSON.stringify(original);
const card = original.entryLedger.cards.find(item => item.id === "second-card");
const account = original.entryLedger.accounts.find(item => item.id === "cash-a");
const category = original.entryLedger.categories[0];
const relevantHistory = [
  "invoices", "invoicePayments", "operations", "purchases", "settlements",
  "transfers", "recurrences", "agreements",
];
const invoice = original.entryLedger.invoices.find(item => item.cardId === card.id && item.period === "2026-12");
const oldDates = financialEvents(original, "2026-11-08");
const dueDate = oldDates.find(event => event.id === "invoice:" + invoice.id).date;
let ledger = configureAccount(original.entryLedger, { ...account, name: "Conta editada", archived: true });
ledger = configureCategory(ledger, { ...category, name: "Categoria sintética editada", archived: true });
ledger = configureCard(ledger, {
  ...card, name: "Cartão editado", dueDay: 16, closingDay: 12, onClosingDay: "current", limitCents: 123456,
});
const updated = { ...original, entryLedger: ledger };
for (const key of relevantHistory) assert.deepEqual(ledger[key], original.entryLedger[key]);
assert.equal(JSON.stringify(original), originalRaw);
assert.equal(nextBestPurchaseDay(ledger.cards.find(item => item.id === card.id), "2026-11-08"), "2026-11-13");
const range = { start: "2026-11-08", end: "2026-12-31" };
const events = financialEvents(updated, range.start, range);
assert.equal(events.find(event => event.id === "invoice:" + invoice.id).date, dueDate);
assert.ok(!events.some(event => event.source.id === card.id && event.cardDate === "due" && event.date.startsWith("2026-12")));
for (const limitCents of [-1, 1.1, Number.MAX_SAFE_INTEGER + 1, "100", null]) {
  assert.throws(() => configureCard(ledger, { ...card, limitCents }), /Limite de cartão inválido/);
}
assert.deepEqual(await prepareBackup(originalRaw), JSON.parse(originalRaw));
const updatedRaw = JSON.stringify(updated);
assert.deepEqual(await prepareBackup(updatedRaw), JSON.parse(updatedRaw));
assert.deepEqual((await importZip(new Blob([await exportZip(updated)]))).state, JSON.parse(updatedRaw));
console.log("PASS: catálogo, limite inteiro opcional, JSON, ZIP e preservação do histórico e das datas");
