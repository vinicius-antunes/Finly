// Primeiro acesso: o que o tutorial grava. Dados sintéticos.
import assert from "node:assert/strict";
import { empty, metrics, validate } from "../src/finance/model.ts";
import { firstInvoice } from "../src/finance/entry-system/credit/dates.ts";
import { applySetup, isNewBase, parseDay, sameName } from "../src/finance/first-access/setup.ts";

const base = empty();
assert.equal(isNewBase(base, null), true);
const before = structuredClone(base);
const next = await applySetup(base, {
  accounts: [{ id: "a", name: "Conta sintética", type: "bank" }, { id: "b", name: "Carteira", type: "cash" }],
  cards: [
    { id: "c", name: "Cartão completo", closingDay: 10, dueDay: 17, limitCents: 250_000, color: "azul" },
    { id: "d", name: "Cartão sem dias" },
  ],
  salaryCents: 250_050,
}, null);
assert.deepEqual(base, before, "não altera a base recebida");
validate(JSON.parse(JSON.stringify(next)));
assert.deepEqual(next.entryLedger.accounts.map(a => [a.name, a.type]), [
  ["Conta sintética", "bank"], ["Carteira", "cash"], ["Cartão completo", "credit_card"], ["Cartão sem dias", "credit_card"],
]);
for (const card of next.entryLedger.cards)
  assert.equal(next.entryLedger.accounts.find(a => a.id === card.accountId).name, card.name);
assert.equal(next.settings.salary, 250_050);
assert.ok(next.entryLedger.categories.some(c => c.name === "Alimentação"), "categorias prontas entram junto");
assert.equal(next.entryLedger.operations.length + next.transactions.length, 0, "não cria lançamentos");
// A renda entra na previsão em centavos exatos.
assert.equal(metrics(next, "2026-12").available - metrics(base, "2026-12").available, 250_050);
// Compra no dia do fechamento vai para a fatura seguinte; sem os dias, o mês é pedido.
const [complete, incomplete] = next.entryLedger.cards;
assert.equal(firstInvoice(complete, "2026-12-09").period, "2026-12");
assert.equal(firstInvoice(complete, "2026-12-10").period, "2027-01");
assert.throws(() => firstInvoice(incomplete, "2026-12-09"));
assert.equal(firstInvoice(incomplete, "2026-12-09", "2026-12").period, "2026-12");

// Só abre em base nova: conta, renda ou categoria apenas.
assert.equal(isNewBase(next, null), false);
assert.equal(isNewBase({ ...base, settings: { ...base.settings, salary: 1 } }, null), false);
assert.equal(isNewBase(base, "{}"), false, "dados do Finly antigo pedem a preparação protegida");
await assert.rejects(applySetup(base, { accounts: [], cards: [], salaryCents: 0 }, "{}"));
const withCategory = await applySetup(base, { accounts: [], cards: [], salaryCents: 0 }, null);
assert.ok(withCategory.entryLedger.categories.length);
assert.equal(isNewBase(withCategory, null), true, "categorias prontas não contam");
// Renda em branco preserva o que havia.
assert.deepEqual(withCategory.settings, base.settings);

assert.equal(parseDay(" "), undefined);
assert.equal(parseDay("31"), 31);
for (const bad of ["0", "32", "1a", "-1"]) assert.throws(() => parseDay(bad), /1 a 31/);
assert.equal(sameName(" Conta ", "conta"), true);
console.log("Primeiro acesso: contas, cartões, renda e base nova conferidos.");
