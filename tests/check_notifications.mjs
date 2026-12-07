import assert from "node:assert/strict";
import { syntheticCreditState } from "./fixtures/credit-ledger.mjs";
import { recordSettlement } from "../src/finance/entry-system/commands.ts";
import { defaults, generateNotices, typeIds } from "../src/finance/notifications/rules.ts";
import { groupNotices, parseNumbers, readLocal, reconcile } from "../src/finance/notifications/storage.ts";

const state = syntheticCreditState();
const ledger = state.entryLedger;
const today = "2026-12-01", backupSince = "2026-11-20";
const card = ledger.cards.find(c => c.id === "second-card");
Object.assign(card, { closingDay: 1, dueDay: 4, onClosingDay: "next", limitCents: 11000 });
const rows = [
  ["near", "expense", "2026-12-04"],
  ["late", "expense", "2026-11-30"],
  ["expected", "income", "2026-12-02"],
  ["refund-due", "reimbursement", today],
  ["recurring", "expense", "2026-12-04", "synthetic-rec"],
];
for (const [id, type, dueDate, recurrenceId] of rows) ledger.operations.push({
  id, type, period: dueDate.slice(0, 7), description: id, amountCents: 1000,
  dueDate, recurrenceId, cancelled: false, accountId: "cash-a",
});
state.planning.goals[0].deadline = "2026-12-08";
const raw = JSON.stringify(state);
const active = generateNotices(state, today, defaults, backupSince);
assert.deepEqual(new Set(active.map(n => n.type)), new Set(typeIds.filter(id => !id.startsWith("pig_"))));
assert.equal(active.filter(n => n.source.id === "near").length, 1);
assert.equal(JSON.stringify(state), raw);
assert.equal(generateNotices(state, today, { ...defaults, enabled: false }, backupSince).length, 0);
assert.ok(!generateNotices(state, today, { ...defaults, disabled: ["closing"], days: { expense: [1] }, limits: [100], backupDays: 30 }, backupSince)
  .some(n => ["closing", "expense", "limit", "backup"].includes(n.type)));
assert.ok(!active.some(n => n.source.id === "undated"));
const marked = reconcile([], active, today).map(n => ({ ...n, read: true }));
assert.deepEqual(reconcile(marked, active, today), marked);
assert.ok(groupNotices(marked, active).some(group => group.siblings.length >= 2));
assert.ok(marked.every(n => !Object.hasOwn(n, "text") && !Object.hasOwn(n, "cents")));
const payment = { id: "settlement", operationId: "near", accountId: "cash-a", date: today, amountCents: 1000, method: "Pix", note: "" };
const paid = recordSettlement(ledger, payment);
assert.ok(!generateNotices({ ...state, entryLedger: paid }, today, defaults, backupSince).some(n => n.source.id === "near"));
const reversed = recordSettlement(paid, { ...payment, id: "reversal", reversesId: payment.id });
assert.ok(generateNotices({ ...state, entryLedger: reversed }, today, defaults, backupSince).some(n => n.source.id === "near"));
assert.equal(parseNumbers("7, 3, 3, 0", 0, 90).join(","), "0,3,7");
assert.equal(parseNumbers("101", 1, 100), undefined);
globalThis.localStorage = { getItem: () => '{"preferences":{"backupDays":-1,"limits":[200]},"history":[null]}' };
assert.deepEqual(readLocal(today), { started: today, onboarded: false, preferences: defaults, history: [] });
console.log("PASS: 12 tipos, preferências, agrupamento, persistência, pagamentos e estornos");
