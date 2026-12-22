// Etapa 3 da sincronização: milhares de combinações sintéticas, com conferência que não usa o código da junção.
// Outra semente ou quantidade: FINLY_SYNC_SEED=7 FINLY_SYNC_ROUNDS=20000 node tests/check_sync_merge_random.mjs
import assert from "node:assert/strict";
import { accountVariation } from "../src/finance/entry-system/finance.ts";
import { deletableOperation } from "../src/finance/entry-system/commands.ts";
import { validate } from "../src/finance/model.ts";
import { mergeStates } from "../src/finance/sync/merge.ts";
import { act, ledger, syncBase } from "./fixtures/sync-merge.mjs";

const rounds = Number(process.env.FINLY_SYNC_ROUNDS ?? 4000);
let seed = Number(process.env.FINLY_SYNC_SEED ?? 20261222);
const random = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const integer = (min, max) => min + Math.floor(random() * (max - min + 1));
const pick = rows => rows[Math.floor(random() * rows.length)];
let serial = 0;

/** One valid change made by the real commands. Undefined when the chosen one does not apply to this state. */
function change(state, device) {
  const id = `${device}${++serial}`, l = state.entryLedger, cents = integer(1, 40) * 100;
  const cash = l.operations.filter(row => row.type !== "card" && !row.cancelled), cards = l.operations.filter(row => row.type === "card" && !row.cancelled);
  const day = `2026-12-${integer(10, 28)}`;
  const actions = [
    () => act.expense(id, cents, { categoryId: pick([undefined, ...l.categories.map(row => row.id)]) }),
    () => act.settle(id, pick(cash).id, cents),
    () => act.settle(id, pick(cash).id, cents),
    () => act.payInvoice(id, pick(l.invoices).id, cents),
    () => act.payInvoice(id, pick(l.invoices).id, cents),
    () => {
      const row = pick(l.settlements.filter(item => !item.reversesId));
      return act.settle(id, row.operationId, row.amountCents, { reversesId: row.id, accountId: row.accountId, date: "2026-12-28" });
    },
    () => act.purchase(id, cents * 3, integer(1, 4), pick(["2026-12", "2027-01", "2027-06"])),
    () => act.cash(id, cents),
    () => act.reprice(id, pick(cards).id, cents),
    () => act.cancelPurchase(id, pick(l.purchases).id),
    () => act.transfer(id, cents),
    () => act.edit(pick(l.operations).id, { note: "Nota " + id }),
    () => act.edit(pick(l.operations.filter(row => row.type === "expense")).id, { categoryId: pick(l.categories).id }),
    () => act.remove(pick(l.operations.filter(row => deletableOperation(l, row.id))).id),
    () => act.category(id, pick(["Lazer", "Saúde", id])),
    () => act.removeCategory(pick(l.categories).id),
    () => act.occurrences(pick(["2027-02-28", "2027-03-31", "2027-05-31"])),
    () => act.recurrence({ id, kind: pick(["pause", "resume", "cancel"]), effectiveOn: "2026-12-20" }),
    () => act.recurrence({ id, kind: "amount", effectiveOn: "2026-12-20", amountCents: cents }),
    () => act.agreement(id, pick(l.purchases).id, 100),
    () => act.save(id, pick([cents, -cents]), day),
    () => act.month(id, pick(["2026-12", "2027-01"]), cents),
    () => act.buyGoal(id),
    () => act.porquinho(id, pick(["deposit", "withdrawal"]), cents, day),
    () => act.invest(id, pick(["deposit", "withdrawal"]), cents, day),
    () => act.statement(id, cents * 10),
    () => act.setting(pick(["salary", "goal", "dueDay"]), integer(1, 28)),
    () => act.read(pick(["n1", "n2", "n3"])),
    () => act.receipt(id, "operation", pick(l.operations).id),
    () => ledger(value => ({ ...value, accounts: value.accounts.map(row => row.id === "cash-b" ? { ...row, name: "Conta " + id } : row) })),
  ];
  try {
    const next = pick(actions)()(state);
    validate(next);
    return next;
  } catch {
    return undefined;
  }
}
function use(state, device, count) {
  let next = state;
  for (let done = 0, tries = 0; done < count && tries < 60; tries++) {
    const result = change(next, device);
    if (result) [next, done] = [result, done + 1];
  }
  return next;
}

const plain = value => JSON.stringify(value, (_, item) => item && typeof item === "object" && !Array.isArray(item)
  ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a < b ? -1 : 1)) : item);
const lists = ["accounts", "cards", "operations", "purchases", "settlements", "transfers", "claims", "corrections", "agreements", "invoicePayments"];
const byId = rows => new Map((rows ?? []).map(row => [row.id, plain(row)]));
/** Same content whatever the order of the lists. */
const normal = ({ revision: _, ...state }) => plain({ ...state, receipts: [...byId(state.receipts)].sort(), transactions: [...byId(state.transactions)].sort(),
  entryLedger: Object.fromEntries(Object.entries(state.entryLedger).map(([key, rows]) => [key, Array.isArray(rows)
    ? [...byId(key === "invoices" ? rows.map(row => ({ ...row, installmentIds: [...row.installmentIds].sort() })) : rows)].sort() : rows])) });
const accounts = ["cash-a", "cash-b"];
const balances = state => accounts.map(id => accountVariation(state.entryLedger, id, undefined, state.porquinhos, state.investments));
const histories = state => [...state.planning.goals, ...state.porquinhos.items, ...state.investments.items].flatMap(row => row.movements.map(item => item.id));

/** Categories joined by name change ids, so those references are compared by name. */
const byName = state => {
  const names = new Map(state.entryLedger.categories.map(row => [row.id, row.name]));
  return JSON.parse(JSON.stringify(state), (key, value) => key === "categoryId" ? names.get(value) ?? value : value);
};

/** Without questions, nothing may be missing, repeated or different from what the devices had. */
function checkAutomatic(base, a, b, merged) {
  const [B, L, R, M] = [base, a, b, merged].map(byName);
  for (const list of lists) {
    const [before, left, right, result] = [B, L, R, M].map(state => byId(state.entryLedger[list]));
    assert.equal(result.size, (M.entryLedger[list] ?? []).length, "registro repetido em " + list);
    for (const id of new Set([...before.keys(), ...left.keys(), ...right.keys(), ...result.keys()])) {
      const [x, l, r, m] = [before, left, right, result].map(map => map.get(id));
      const expected = l === x ? r : r === x || l === r ? l : assert.fail(`${list} ${id} mudou nos dois e não perguntou`);
      assert.equal(m, expected, `${list} ${id}`);
    }
  }
  const [zero, left, right, result] = [base, a, b, merged].map(balances);
  accounts.forEach((id, index) => assert.equal(result[index] - zero[index], left[index] - zero[index] + right[index] - zero[index], "saldo de " + id));
  const moved = histories(merged);
  assert.equal(new Set(moved).size, moved.length);
  assert.deepEqual(new Set(moved), new Set([...histories(a), ...histories(b)]));
  // Every card part is in exactly one invoice, and the invoice belongs to its month.
  const parts = merged.entryLedger.invoices.flatMap(row => row.installmentIds);
  assert.deepEqual([...parts].sort(), merged.entryLedger.operations.filter(row => row.type === "card").map(row => row.id).sort());
  const dates = merged.entryLedger.recurrences.flatMap(row => row.occurrences.map(item => item.operationId));
  assert.deepEqual([...dates].sort(), merged.entryLedger.operations.filter(row => row.recurrenceId).map(row => row.id).sort());
}

const count = { automatic: 0, asked: 0, both: 0, whole: 0, questions: 0 };
const reasons = {};
/** Answers until the merge is ready. `answer` receives the question and returns the option. */
function settle(input, answer) {
  const choices = {};
  for (let turn = 0; turn < 3; turn++) {
    const result = mergeStates({ ...input, choices });
    if (result.status === "ready") return result;
    for (const row of result.conflicts) if (!(row.id in choices)) {
      choices[row.id] = answer(row);
      if (row.reason === "whole") count.whole++;
    }
  }
  assert.fail("a junção não terminou");
}

const start = syncBase();
let base = start;
for (let round = 0; round < rounds; round++) {
  if (round % 8 === 0) base = use(start, "b", integer(0, 6));
  const local = use(base, "p", integer(1, 5)), remote = use(base, "c", integer(1, 5));
  const frozen = [base, local, remote].map(row => JSON.stringify(row));
  const context = `rodada ${round}`;
  try {
    const result = mergeStates({ base, local, remote }), mirror = mergeStates({ base, local: remote, remote: local });
    assert.equal(result.status, mirror.status);
    if (result.status === "ready") {
      count.automatic++;
      validate(result.state);
      checkAutomatic(base, local, remote, result.state);
      assert.equal(normal(result.state), normal(mirror.state), "os dois aparelhos chegam ao mesmo resultado");
    } else {
      count.asked++;
      count.questions += result.conflicts.length;
      for (const row of result.conflicts) reasons[row.reason] = (reasons[row.reason] ?? 0) + 1;
      assert.deepEqual(result.conflicts.map(row => row.items.map(item => item.key)).sort(), mirror.conflicts.map(row => row.items.map(item => item.key)).sort());
      const opposite = { local: "remote", remote: "local", both: "both" };
      const answers = new Map();
      const chosen = settle({ base, local, remote }, row => {
        const option = pick(row.options);
        if (option === "both") count.both++;
        answers.set(row.items.map(item => item.key).join(), option);
        return option;
      });
      validate(chosen.state);
      const reflected = settle({ base, local: remote, remote: local }, row => opposite[answers.get(row.items.map(item => item.key).join())]);
      assert.equal(normal(chosen.state), normal(reflected.state), "a mesma escolha dá o mesmo resultado nos dois aparelhos");
      // What was not part of any question keeps the change of whoever made it.
      const asked = new Set(result.conflicts.flatMap(row => row.items.flatMap(item => [...item.base.keys(), ...item.local.keys(), ...item.remote.keys()])));
      const [before, left, right, final] = [base, local, remote, chosen.state].map(byName).map(state => byId(state.entryLedger.operations));
      if (chosen.from === "merged") for (const id of new Set([...left.keys(), ...right.keys()])) if (!asked.has("operation:" + id))
        assert.equal(final.get(id), left.get(id) === before.get(id) ? right.get(id) : left.get(id), "operação fora da pergunta: " + id);
    }
    assert.deepEqual([base, local, remote].map(row => JSON.stringify(row)), frozen, "as cópias de entrada não mudam");
  } catch (error) {
    console.error(context, `FINLY_SYNC_SEED=${process.env.FINLY_SYNC_SEED ?? 20261222}`);
    throw error;
  }
}
assert.ok(count.automatic > rounds / 10 && count.asked > rounds / 10, JSON.stringify(count));
assert.equal(count.whole, 0, "as perguntas por item bastam: nenhuma combinação precisou trocar a base inteira");
console.log(`PASS ${rounds} combinações: ${count.automatic} juntaram sozinhas com saldos em centavos conferidos; ${count.asked} perguntaram (${count.questions} perguntas).`);
console.log("     motivos " + JSON.stringify(reasons) + `; ficou com os dois ${count.both}; cópia inteira ${count.whole}.`);

// Two devices taking turns with one cloud copy, as in real use.
let cloud = start;
const devices = ["p", "c"].map(name => ({ name, base: start, state: start }));
for (let turn = 0; turn < 60; turn++) {
  const device = pick(devices);
  device.state = use(device.state, device.name, integer(0, 3));
  if (random() < 0.4) continue; // Without internet.
  const result = settle({ base: device.base, local: device.state, remote: cloud }, row => pick(row.options));
  cloud = device.base = device.state = result.state;
}
for (const device of [...devices, ...devices]) cloud = device.base = device.state =
  settle({ base: device.base, local: device.state, remote: cloud }, row => pick(row.options)).state;
assert.equal(normal(devices[0].state), normal(devices[1].state));
assert.equal(devices[0].state.revision, devices[1].state.revision);
validate(cloud);
console.log("PASS 60 trocas alternadas, com períodos sem internet: os dois aparelhos terminam iguais.");
