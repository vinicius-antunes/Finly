// Crédito e estorno na fatura (item 10A): abate a fatura, o limite e o gasto da categoria. Dados sintéticos.
import assert from "node:assert/strict";
import { emptyLedgerDraft } from "../src/finance/entry-system/contracts.ts";
import { configureAccount } from "../src/finance/entry-system/catalog.ts";
import { configureCard } from "../src/finance/entry-system/credit/dates.ts";
import { registerPurchase } from "../src/finance/entry-system/credit/purchases.ts";
import { registerCardCredit } from "../src/finance/entry-system/credit/credits.ts";
import { cardCommitted, invoiceBalance, ledgerProjection, validateFinancialLedger } from "../src/finance/entry-system/finance.ts";
import { deletableOperation, deleteOperation, recordInvoicePayment, restoreOperation } from "../src/finance/entry-system/commands.ts";
import { validateLedgerDraft } from "../src/finance/entry-system/schema.ts";
import { entryViews } from "../src/finance/entry-system/ui/views.ts";
import { empty } from "../src/finance/model.ts";

let l = emptyLedgerDraft();
l = configureAccount(l, { id: "conta", name: "Conta Teste", type: "bank", archived: false });
l = configureAccount(l, { id: "acc-azul", name: "Cartão Azul", type: "credit_card", archived: false });
l = configureCard(l, { id: "azul", accountId: "acc-azul", name: "Cartão Azul", closingDay: 6, dueDay: 15, onClosingDay: "next", limitCents: 100000 });
l.categories.push({ id: "roupas", name: "Roupas", types: ["card", "expense"], archived: false });
l = registerPurchase(l, { id: "camisa", description: "Camisa", cardId: "azul", operationDate: "2026-11-10", confirmed: true,
  firstPeriod: "2026-12", quote: { mode: "total", valueCents: 10000, count: 1 } });
l.operations.find(o => o.purchaseId === "camisa").categoryId = "roupas";
const invoice = () => l.invoices.find(i => i.cardId === "azul" && i.period === "2026-12");

// 1. Estorno parcial abate a fatura, o limite usado e a projeção do mês.
l = registerCardCredit(l, { id: "estorno", cardId: "azul", description: "Estorno camisa", amountCents: 3000,
  operationDate: "2026-11-20", period: "2026-12", categoryId: "roupas" });
assert.deepEqual([invoiceBalance(l, invoice().id).total, invoiceBalance(l, invoice().id).charges], [7000, 10000]);
assert.equal(cardCommitted(l, "azul"), 7000);
assert.equal(ledgerProjection(l, "2026-12").invoice, 7000);

// 2. Gasto da categoria: a linha do crédito entra negativa, então Roupas soma 70,00.
const state = { ...empty(), entryLedger: l };
const roupas = entryViews(state).filter(row => row.category === "Roupas");
assert.equal(roupas.reduce((sum, row) => sum + row.amountCents, 0), 7000);
assert.match(roupas.find(row => row.id === "estorno").note, /Crédito na fatura/);

// 3. Pagar mais que o que sobrou é recusado; pagar o que sobrou quita.
const payment = (id, amountCents) => ({ id, invoiceId: invoice().id, accountId: "conta", amountCents, date: "2026-12-15", method: "Pix", note: "" });
assert.throws(() => recordInvoicePayment(l, payment("p0", 10000)), /excede/);
let paid = recordInvoicePayment(l, payment("p1", 7000));
assert.equal(invoiceBalance(paid, invoice().id).status, "paid");

// 4. Estorno depois do pagamento: a fatura fica com saldo a favor e nada vai sozinho para a próxima.
paid = registerCardCredit(paid, { id: "estorno2", cardId: "azul", description: "Ajuste", amountCents: 2000, operationDate: "2026-12-16", period: "2026-12" });
const favour = invoiceBalance(paid, invoice().id);
assert.deepEqual([favour.remaining, favour.status], [-2000, "paid"]);
assert.equal(cardCommitted(paid, "azul"), 0);
assert.equal(paid.invoices.find(i => i.period === "2027-01"), undefined);

// 5. Crédito maior que a fatura inteira também vale.
const big = registerCardCredit(l, { id: "grande", cardId: "azul", description: "Cancelamento", amountCents: 20000, operationDate: "2026-11-21", period: "2026-12" });
assert.deepEqual([invoiceBalance(big, invoice().id).total, invoiceBalance(big, invoice().id).status], [-13000, "paid"]);

// 6. Regras: crédito não vira parcela, não recebe pagamento associado e não entra antes da própria data.
const linked = structuredClone(l);
linked.operations.find(o => o.id === "estorno").purchaseId = "camisa";
assert.throws(() => validateLedgerDraft(linked), /Crédito na fatura inválido/);
assert.throws(() => recordInvoicePayment(l, { ...payment("p2", 1000), allocations: [{ operationId: "estorno", amountCents: 1000 }] }), /Crédito na fatura não recebe pagamento/);
assert.throws(() => registerCardCredit(l, { id: "x", cardId: "azul", description: "Antes", amountCents: 100, operationDate: "2026-12-20", period: "2026-11" }), /anterior/);
assert.throws(() => registerCardCredit(l, { id: "y", cardId: "azul", description: "Zero", amountCents: 0, operationDate: "2026-12-20", period: "2026-12" }), /valor/);

// 7. Excluir o crédito devolve o valor à fatura; desfazer recoloca.
assert.equal(deletableOperation(l, "estorno"), true);
const removed = deleteOperation(l, "estorno");
assert.equal(invoiceBalance(removed, invoice().id).total, 10000);
const index = l.operations.findIndex(o => o.id === "estorno");
const back = restoreOperation(removed, l.operations[index], index);
assert.equal(invoiceBalance(back, invoice().id).total, 7000);
validateFinancialLedger(back);

console.log("PASS crédito na fatura: abate fatura, limite e categoria; saldo a favor; regras; excluir e desfazer.");
