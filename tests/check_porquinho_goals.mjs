// Porquinho com meta: um valor só para a meta, cofrinho levado numa gravação única, desfazer e sincronização.
import assert from "node:assert/strict";
import { validate } from "../src/finance/model.ts";
import { prepareBackup } from "../src/finance/backup.ts";
import { accountVariation } from "../src/finance/entry-system/finance.ts";
import { goalsReading } from "../src/finance/dashboard/readings.ts";
import { defaults, generateNotices } from "../src/finance/notifications/rules.ts";
import { balance } from "../src/finance/planning/data.ts";
import { forecast, move, planningTotals, undo } from "../src/finance/planning/rules.ts";
import { applyPorquinho } from "../src/finance/porquinho/commands.ts";
import { goalProgress, linkedSavings, monthlyNeeded } from "../src/finance/porquinho/integrations.ts";
import { porquinhoBalance, totalPorquinhos } from "../src/finance/porquinho/model.ts";
import { mergeHistory } from "../src/finance/sync/histories.ts";
import { factsOf, flatten } from "../src/finance/sync/records.ts";
import { syntheticCreditState } from "./fixtures/credit-ledger.mjs";

const day = "2026-12-10", period = "2026-12";
const base = JSON.parse(JSON.stringify(syntheticCreditState()));
const account = base.entryLedger.accounts.find(row => row.type !== "credit_card" && !row.archived).id;
const blank = { ledgerPurchaseId: undefined, completionKey: undefined };
let goal = { id: "goal-phone", name: "Celular", category: "Eletrônicos", target: 260000, monthly: 20000, deadline: "", note: "", status: "active", movements: [], months: {} };
goal = move(move(goal, 20000, "2026-11-05", "2026-11", "a"), 12000, day, period, "b");
base.planning = { version: 1, goals: [JSON.parse(JSON.stringify({ ...goal, ...blank }))] };
validate(base);
const cash = state => accountVariation(state.entryLedger, account, undefined, state.porquinhos, state.investments);
const goalNow = state => state.planning.goals.find(row => row.id === "goal-phone");
const totals = (state, month = period) => planningTotals(state, month);
const free = [totals(base).free, totals(base, "2026-11").free];
const bring = extra => ({ type: "bring", goalId: "goal-phone", movementId: "arrival",
  item: { id: "pig-phone", icon: "device", institution: "Banco", referenceDate: day, initialCdiPercent: null }, ...extra });

// Ainda na conta: o dinheiro sai da conta e do cofrinho, e entra uma vez só no porquinho.
const fromAccount = applyPorquinho(base, bring({ accountId: account }));
assert.equal(balance(goalNow(fromAccount)), 0);
assert.equal(totalPorquinhos(fromAccount.porquinhos), 32000);
assert.equal(cash(fromAccount), cash(base) - 32000);
assert.equal(goalProgress(fromAccount, goalNow(fromAccount)), 32000n);
assert.deepEqual([totals(fromAccount).free, totals(fromAccount, "2026-11").free], free, "a disponibilidade do mês não muda");
assert.equal(totals(fromAccount).reserved + totals(fromAccount).linked, 32000);
// Já guardado fora: nenhuma conta muda.
const elsewhere = applyPorquinho(base, bring());
assert.equal(cash(elsewhere), cash(base));
assert.equal(porquinhoBalance(elsewhere.porquinhos.items[0]), 32000);
assert.deepEqual([totals(elsewhere).free, totals(elsewhere, "2026-11").free], free);
assert.throws(() => applyPorquinho(fromAccount, bring({ item: { ...bring().item, id: "again" }, movementId: "again-2" })), /já tem um porquinho/);
assert.throws(() => applyPorquinho(base, bring({ accountId: "missing" })), /conta financeira ativa/);
const moved = goalNow(fromAccount).movements.at(-1);
assert.throws(() => undo(goalNow(fromAccount), moved.id, day, period), /já desfeita/);
assert.throws(() => validate({ ...fromAccount, planning: { version: 1, goals: [{ ...goalNow(fromAccount), movements: [...goalNow(fromAccount).movements,
  { id: "back", delta: 32000, date: day, period, note: "x", reversalOf: moved.id }] }] } }));

// Guardar conta para o mês da meta; estornar volta atrás.
const post = (state, id, kind, amountCents) => applyPorquinho(state, { type: "post", id: "pig-phone", movement: { id, kind, date: day, amountCents, accountId: account } });
const notices = state => generateNotices(state, day, defaults, day).filter(row => row.text?.includes("Celular") || row.title?.includes?.("Celular"));
assert.equal(totals(fromAccount).planned, 20000);
const some = post(fromAccount, "d1", "deposit", 15000);
assert.equal(totals(some).planned, 5000);
assert.equal(totals(some).free, free[0] - 15000);
assert.equal(goalProgress(some, goalNow(some)), 47000n);
const all = post(some, "d2", "deposit", 5000);
assert.equal(totals(all).planned, 0);
assert.ok(notices(all).length <= notices(some).length);
const reversed = applyPorquinho(some, { type: "reverse", id: "pig-phone", movementId: "r1", reversesId: "d1", date: day });
assert.equal(totals(reversed).free, free[0]);
assert.equal(cash(reversed), cash(fromAccount));
assert.equal(goalsReading(some, period).active[0].saved, 47000);
assert.equal(goalsReading(some, period).reserved, 47000);
assert.equal(forecast(goalNow(some), period, 47000).months, 11);

// Uma meta inteira não aceita destinação parcial junto.
assert.throws(() => applyPorquinho(some, { type: "allocate", id: "pig-phone", goalId: "goal-phone", amountCents: 100 }), /conta inteiro/);
assert.throws(() => validate({ ...some, porquinhos: { version: 1, items: [{ ...some.porquinhos.items[0], allocations: [{ goalId: "goal-phone", amountCents: 1 }] }] } }), /destinações/);
assert.throws(() => validate({ ...some, porquinhos: { version: 1, items: [{ ...some.porquinhos.items[0], goalId: "nope" }] } }), /meta indisponível/);
assert.throws(() => validate({ ...some, porquinhos: { version: 1, items: [{ ...some.porquinhos.items[0], icon: "<b>" }] } }), /ícone/);

// Criar já com meta, editar nome e valor, tirar a meta e desfazer.
const draft = { id: "goal-trip", category: "Viagem", target: 600000, monthly: 50000, deadline: "2027-12-31" };
const item = { id: "pig-trip", name: "Viagem", icon: "travel", institution: "Banco", openingCents: 1000, referenceDate: day, initialCdiPercent: 100 };
const created = applyPorquinho(base, { type: "create", item, goal: draft });
assert.equal(created.planning.goals.length, 2);
assert.equal(linkedSavings(created, "goal-trip"), 1000);
const edited = applyPorquinho(created, { type: "edit", id: "pig-trip", name: "Praia", institution: "Outro", goal: { ...draft, target: 700000 } });
assert.deepEqual([edited.planning.goals[1].name, edited.planning.goals[1].target], ["Praia", 700000]);
const without = applyPorquinho(edited, { type: "edit", id: "pig-trip", name: "Praia", institution: "Outro", goal: null });
assert.equal(without.porquinhos.items[0].goalId, undefined);
assert.equal(without.planning.goals[1].status, "archived");
assert.equal(porquinhoBalance(without.porquinhos.items[0]), 1000);
const slices = state => ({ ...(state.porquinhos ? { porquinhos: state.porquinhos } : {}), ...(state.planning ? { planning: state.planning } : {}) });
const restored = applyPorquinho(fromAccount, { type: "restore", before: slices(base), after: slices(fromAccount) });
assert.deepEqual({ ...restored, revision: 0 }, { ...base, revision: 0 });
assert.throws(() => applyPorquinho(some, { type: "restore", before: slices(base), after: slices(fromAccount) }), /mudaram/);
assert.equal(monthlyNeeded(1200000, "2026-12", "2027-12"), 100000);
assert.equal(monthlyNeeded(-5, "2026-12", "2027-12"), 0);

// Backup e sincronização preservam o vínculo, e os dois registros viajam juntos.
assert.deepEqual(await prepareBackup(JSON.stringify(some)), JSON.parse(JSON.stringify(some)));
const pig = fromAccount.porquinhos.items[0];
const add = id => ({ ...pig, movements: [...pig.movements, { id, kind: "deposit", date: day, amountCents: 100 }] });
assert.equal(mergeHistory("porquinho", pig, add("x"), add("y"), base.entryLedger.accounts).movements.length, 3);
const records = flatten(fromAccount).records;
assert.ok(factsOf(new Map([["porquinho:pig-phone", records.get("porquinho:pig-phone")]])).requires.has("goal:goal-phone"));
assert.ok(factsOf(new Map([["goal:goal-phone", records.get("goal:goal-phone")]])).requires.has("porquinho:pig-phone"));
console.log("PASS porquinho com meta: cofrinho levado sem duplicar, conta e disponibilidade corretas, estorno, edição, desfazer, backup e sincronização.");
