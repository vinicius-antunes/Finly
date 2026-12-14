// Travas do cartão (14/12): fatura antes da compra, parcelas no mesmo mês e exclusão rápida. Dados sintéticos.
import assert from "node:assert/strict";
import { syntheticCreditState } from "./fixtures/credit-ledger.mjs";
import { firstInvoice, invoiceBeforePurchase } from "../src/finance/entry-system/credit/dates.ts";
import { previewInstallments } from "../src/finance/entry-system/credit/purchases.ts";
import { deletableOperation, deleteOperation } from "../src/finance/entry-system/commands.ts";

const card = { id: "c", accountId: "a", name: "Cartão", closingDay: 6, dueDay: 12, onClosingDay: "next" };

// 1. Primeira fatura manual anterior ao mês da compra é recusada; igual ou posterior passa.
assert.throws(() => firstInvoice(card, "2026-12-09", "2026-11"), { message: invoiceBeforePurchase });
assert.equal(firstInvoice(card, "2026-12-09", "2026-12").period, "2026-12");
assert.equal(firstInvoice(card, "2026-12-09", "2027-02").period, "2027-02");
// Regra automática do cartão do exemplo: 06/11 no fechamento vai para dezembro; 09/11 também; 09/12 vai para janeiro.
assert.equal(firstInvoice(card, "2026-11-06").period, "2026-12");
assert.equal(firstInvoice(card, "2026-11-09").period, "2026-12");
assert.equal(firstInvoice(card, "2026-12-09").period, "2027-01");

// 2. Parcelas: compra de 13/11 em 3x (11, 12 e 01).
const ledger = syntheticCreditState().entryLedger;
const [p1, p2, p3] = ledger.purchases[0].installmentIds;
const sameMonth = /mês diferente e em ordem/;
assert.throws(() => previewInstallments(ledger, p1, "one", { firstPeriod: "2026-12" }), sameMonth);
assert.throws(() => previewInstallments(ledger, p3, "one", { firstPeriod: "2026-12" }), sameMonth);
assert.throws(() => previewInstallments(ledger, p1, "one", { firstPeriod: "2026-10" }), { message: invoiceBeforePurchase });
assert.deepEqual(previewInstallments(ledger, p1, "all", { firstPeriod: "2026-12" }).changes.map(c => c.period), ["2026-12", "2027-01", "2027-02"]);
assert.deepEqual(previewInstallments(ledger, p2, "following", { firstPeriod: "2027-01" }).changes.map(c => c.period), ["2027-01", "2027-02"]);
assert.ok(previewInstallments(ledger, p1, "one", { amountCents: 100, firstPeriod: "2026-11" }), "valor sem mudar mês");

// Compra salva antes da trava (1/2 e 2/2 no mesmo mês) continua editável e é corrigida com Toda a compra.
const broken = structuredClone(ledger);
broken.operations.find(o => o.id === p1).period = "2026-12";
assert.ok(previewInstallments(broken, p2, "one", { amountCents: 100, firstPeriod: "2026-12" }), "edição sem mudar mês");
assert.deepEqual(previewInstallments(broken, p1, "all", { firstPeriod: "2026-12" }).changes.map(c => c.period), ["2026-12", "2027-01", "2027-02"]);

// 3. Exclusão rápida: só registros sem vínculos.
assert.equal(deletableOperation(ledger, p1), false);
const withFree = structuredClone(ledger);
const free = { ...withFree.operations.find(o => o.id === "e"), id: "free", description: "Despesa avulsa" };
withFree.operations.push(free);
assert.equal(deletableOperation(withFree, "free"), true);
assert.equal(deletableOperation(ledger, "e"), false, "despesa com pagamento");
assert.ok(!deleteOperation(withFree, "free").operations.some(o => o.id === "free"));
assert.throws(() => deleteOperation(ledger, p1), /vínculos/);

console.log("PASS travas do cartão: fatura antes da compra, parcelas no mesmo mês, compra antiga editável e exclusão rápida.");
