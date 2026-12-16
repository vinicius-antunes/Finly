// UX U7: desfazer de exclusão simples regrava a operação na mesma posição; recusa se o vínculo sumiu. Dados sintéticos.
import assert from "node:assert/strict";
import { syntheticLedgerState } from "./fixtures/entry-ledger.mjs";
import { deleteOperation, restoreOperation } from "../src/finance/entry-system/commands.ts";

const state = syntheticLedgerState();
const base = state.entryLedger;
const template = base.operations.find((o) => o.id === "e");
const ledger = { ...base, operations: [...base.operations, { ...template, id: "free", description: "Despesa avulsa" }] };
const index = ledger.operations.findIndex((o) => o.id === "free");
const removed = ledger.operations[index];

// 1. Exclui e desfaz: volta igual e no mesmo lugar.
const deleted = deleteOperation(ledger, "free");
assert.equal(deleted.operations.some((o) => o.id === "free"), false);
const restored = restoreOperation(deleted, removed, index);
assert.deepEqual(restored.operations, ledger.operations);

// 2. Desfazer duas vezes é recusado (não duplica).
assert.throws(() => restoreOperation(restored, removed, index), /já voltou/);

// 3. Se a conta, o cartão ou a categoria sumiu depois, o desfazer é recusado.
if (removed.accountId) assert.throws(() => restoreOperation({ ...deleted, accounts: deleted.accounts.filter((a) => a.id !== removed.accountId) }, removed, index), /conta/);
if (removed.categoryId) assert.throws(() => restoreOperation({ ...deleted, categories: deleted.categories.filter((c) => c.id !== removed.categoryId) }, removed, index), /categoria/);
const onCard = { ...removed, accountId: undefined, cardId: "cartao-sumiu" };
assert.throws(() => restoreOperation(deleted, onCard, index), /cartão/);

// 4. Outra operação criada depois da exclusão continua lá após o desfazer.
const later = { ...deleted, operations: [...deleted.operations, { ...template, id: "later", description: "Depois" }] };
const kept = restoreOperation(later, removed, index);
assert.ok(kept.operations.some((o) => o.id === "later") && kept.operations.some((o) => o.id === "free"));

console.log("PASS desfazer exclusão simples: mesma posição, sem duplicar, recusa sem conta/cartão/categoria, preserva o que veio depois");
