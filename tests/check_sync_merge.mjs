// Etapa 3 da sincronização: junção das mudanças de dois aparelhos. Dados sintéticos.
import assert from "node:assert/strict";
import { readContent } from "../src/finance/importer/read.ts";
import { interpret } from "../src/finance/importer/interpretation/engine.ts";
import { simulateImport } from "../src/finance/importer/integration/prepare.ts";
import { simulateReversal } from "../src/finance/importer/integration/reversal.ts";
import { accountVariation, settled } from "../src/finance/entry-system/finance.ts";
import { porquinhoBalance } from "../src/finance/porquinho/model.ts";
import { balance } from "../src/finance/planning/data.ts";
import { validate } from "../src/finance/model.ts";
import { mergeStates } from "../src/finance/sync/merge.ts";
import { act, december, remaining, run, syncBase } from "./fixtures/sync-merge.mjs";

const freeze = value => {
  if (value && typeof value === "object" && !Object.isFrozen(value)) Object.values(Object.freeze(value)).forEach(freeze);
  return value;
};
const base = freeze(syncBase());
const device = (...actions) => freeze(run(base, ...actions));
const op = (state, id) => state.entryLedger.operations.find(row => row.id === id);
const ready = (local, remote, extra = {}) => {
  const result = mergeStates({ base, local, remote, ...extra });
  assert.equal(result.status, "ready", JSON.stringify(result.conflicts?.map(row => [row.reason, row.items.map(item => item.key)])));
  validate(result.state);
  return result;
};
const asks = (local, remote, reason, keys, options = ["local", "remote"]) => {
  const result = mergeStates({ base, local, remote });
  assert.equal(result.status, "choose");
  assert.equal(result.conflicts.length, 1);
  const [conflict] = result.conflicts;
  assert.equal(conflict.reason, reason);
  assert.deepEqual(conflict.items.map(item => item.key).sort(), [...keys].sort());
  assert.deepEqual(conflict.options, options);
  return choice => ready(local, remote, { choices: { [conflict.id]: choice } }).state;
};

// 1. Só um lado mudou, nada mudou ou os dois fizeram igual.
{
  const changed = device(act.expense("a"));
  assert.equal(ready(changed, base).from, "local");
  assert.equal(ready(base, changed).from, "remote");
  assert.equal(ready(base, base).from, "same");
  assert.deepEqual(ready(base, changed).state.entryLedger, changed.entryLedger);
  console.log("PASS um lado: a mudança é usada como está.");
}
// 2. Lançamentos novos nos dois.
{
  const { state, notices } = ready(device(act.expense("a", 1000), act.settle("sa", "a", 1000)), device(act.expense("b", 2000), act.purchase("c", 3000)));
  assert.ok(op(state, "a") && op(state, "b") && op(state, "purchase:c:part:1"));
  assert.equal(accountVariation(state.entryLedger, "cash-a") - accountVariation(base.entryLedger, "cash-a"), -1000);
  assert.equal(remaining(state), remaining(base) + 1000);
  assert.deepEqual(notices, []);
  const twin = ready(device(act.expense("a", 1000, { description: "Café" })), device(act.expense("b", 1000, { description: "Café" })));
  assert.deepEqual(twin.notices, [{ type: "possibleDuplicate", local: "a", remote: "b" }]);
  assert.ok(op(twin.state, "a") && op(twin.state, "b"));
  console.log("PASS novos nos dois: todos ficam; lançamentos iguais ficam e geram aviso.");
}
// 3. O mesmo item mudou nos dois.
{
  const choose = asks(device(act.edit("exp", { amountCents: 11000 })), device(act.edit("exp", { amountCents: 12000 })), "edited", ["operation:exp"]);
  assert.equal(op(choose("local"), "exp").amountCents, 11000);
  assert.equal(op(choose("remote"), "exp").amountCents, 12000);
  const stale = mergeStates({ base, local: device(act.edit("exp", { amountCents: 11000 })), remote: device(act.edit("exp", { amountCents: 13000 })),
    choices: Object.fromEntries(mergeStates({ base, local: device(act.edit("exp", { amountCents: 11000 })),
      remote: device(act.edit("exp", { amountCents: 12000 })) }).conflicts.map(row => [row.id, "remote"])) });
  assert.equal(stale.status, "choose", "uma escolha antiga não vale para uma versão nova");
  asks(device(act.setting("salary", 1)), device(act.setting("salary", 2)), "edited", ["setting:salary"]);
  const both = ready(device(act.setting("salary", 1)), device(act.setting("goal", 2))).state;
  assert.deepEqual([both.settings.salary, both.settings.goal], [1, 2]);
  console.log("PASS mesmo item: pergunta, usa a escolha e refaz a pergunta se a versão mudou.");
}
// 4. Um apagou e o outro editou ou usou.
{
  const choose = asks(device(act.remove("exp")), device(act.settle("s", "exp", 4000)), "deleted", ["operation:exp"]);
  assert.equal(op(choose("local"), "exp"), undefined);
  assert.equal(settled(choose("remote").entryLedger, "exp"), 4000);
  const receipt = asks(device(act.remove("exp")), device(act.receipt("r", "operation", "exp")), "linked", ["operation:exp", "receipt:r"]);
  assert.equal(receipt("local").receipts?.length ?? 0, 0);
  assert.ok(op(receipt("remote"), "exp"));
  assert.equal(op(ready(device(act.remove("exp")), device(act.expense("x"))).state, "exp"), undefined);
  const kept = ready(device(act.removeCategory("cat-free")), device(act.expense("x", 100, { categoryId: "cat-free" })));
  assert.ok(kept.state.entryLedger.categories.some(row => row.id === "cat-free"));
  assert.deepEqual(kept.notices, [{ type: "kept", keys: ["category:cat-free"] }]);
  console.log("PASS apagado: pergunta antes de apagar; categoria usada no outro aparelho continua.");
}
// 5. Pagamento de um lado, mudança da compra do outro.
{
  const pay = device(act.payInvoice("p", december, 3000));
  const choose = asks(pay, device(act.reprice("fix", "purchase:buy:part:1", 1000)), "linked", [december, "purchase:buy"]);
  assert.equal(remaining(choose("local")), 0);
  assert.equal(remaining(choose("remote")), 1000);
  asks(pay, device(act.reprice("fix", "purchase:buy:part:1", 4000)), "linked", [december, "purchase:buy"], ["local", "remote", "both"]);
  const other = ready(pay, device(act.purchase("new", 3000))).state;
  assert.equal(remaining(other), 1000);
  ready(pay, device(act.edit("purchase:buy:part:1", { note: "Só observação" })));
  console.log("PASS parcela paga e compra alterada: vira uma pergunta só; compra nova na mesma fatura entra sozinha.");
}
// 6. A mesma conta paga nos dois.
{
  asks(device(act.payInvoice("p1", december, 3000)), device(act.payInvoice("p2", december, 3000)), "edited", [december]);
  const choose = asks(device(act.payInvoice("p1", december, 1000)), device(act.payInvoice("p2", december, 500)), "edited", [december], ["local", "remote", "both"]);
  assert.equal(remaining(choose("both")), 1500);
  assert.equal(remaining(choose("local")), 2000);
  asks(device(act.settle("s1", "exp", 10000)), device(act.settle("s2", "exp", 10000)), "edited", ["operation:exp"]);
  console.log("PASS paga nos dois: nunca soma sozinho; oferece ficar com os dois só quando cabem no valor.");
}
// 7. Fatura e recorrência geradas nos dois.
{
  const { state } = ready(device(act.occurrences("2027-03-31"), act.purchase("a", 500, 1, "2027-06")), device(act.occurrences("2027-04-30"), act.purchase("b", 700, 1, "2027-06")));
  const rec = state.entryLedger.recurrences[0];
  assert.deepEqual(rec.occurrences.map(row => row.scheduledOn), ["2026-12-05", "2027-01-05", "2027-02-05", "2027-03-05", "2027-04-05"]);
  assert.equal(state.entryLedger.invoices.filter(row => row.period === "2027-06").length, 1);
  assert.equal(remaining(state, "invoice:card-b:2027-06"), 1200);
  const cancel = act.recurrence({ id: "stop", kind: "cancel", effectiveOn: "2026-12-20" });
  asks(device(cancel), device(act.occurrences("2027-02-28")), "linked",
    ["recurrence:rec", "operation:recurrence:rec:2027-01-05", "operation:recurrence:rec:2027-02-05"], ["local", "remote", "both"]);
  const paid = asks(device(cancel), device(act.settle("s", "recurrence:rec:2027-01-05", 2500)), "edited", ["operation:recurrence:rec:2027-01-05"]);
  assert.equal(paid("local").entryLedger.recurrences[0].status, "cancelled");
  console.log("PASS geradas nos dois: uma fatura e uma ocorrência por data; recorrência encerrada pergunta.");
}
// 8. A mesma planilha nos dois.
{
  const at = "2026-12-20T12:00:00.000Z";
  const bytes = new TextEncoder().encode(["data;competencia;descricao;tipo;valor;conta", "2026-12-12;2026-12;Padaria;despesa;-30,00;Conta sintética A",
    "2026-12-13;2026-12;Farmácia;despesa;-45,00;Conta sintética A"].join("\n"));
  const { result } = await readContent({ name: "planilha.csv", index: 1, size: bytes.length }, bytes);
  const catalog = { accounts: base.entryLedger.accounts, cards: base.entryLedger.cards, categories: base.entryLedger.categories };
  const file = interpret([result], { catalog });
  const load = async (state, id, rows = file.candidates) => {
    const selection = rows.map(row => ({ candidateId: row.id, reviewed: true, fields: { nature: "expense", accountId: "cash-a" } }));
    const { preview, next } = await simulateImport(state, { interpretation: file, at, selection }, { at, id });
    assert.ok(next, JSON.stringify(preview.rows.map(row => row.issues)));
    return freeze(next);
  };
  const [one, two] = ["00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000002"];
  const a = await load(base, one), b = await load(run(base, act.expense("extra")), two);
  const repeated = mergeStates({ base, local: a, remote: b });
  assert.equal(repeated.status, "choose");
  assert.equal(repeated.conflicts.length, 1);
  const [conflict] = repeated.conflicts;
  assert.equal(conflict.reason, "import");
  assert.deepEqual(conflict.options, ["local", "remote", "both"]);
  const count = choice => ready(a, b, { choices: { [conflict.id]: choice } }).state;
  const bakery = state => state.entryLedger.operations.filter(row => row.description === "Padaria").length;
  assert.deepEqual(["local", "remote", "both"].map(choice => bakery(count(choice))), [1, 1, 2]);
  assert.ok(op(count("local"), "extra"), "o que não veio da planilha continua");
  assert.equal(count("local").importHistory.batches.length, 1);
  // Linhas diferentes do mesmo arquivo não são duplicidade.
  const [first, second] = [await load(base, one, [file.candidates[0]]), await load(base, two, [file.candidates[1]])];
  assert.equal(ready(first, second).state.importHistory.batches.length, 2);
  // Importação desfeita em um aparelho e paga ou editada no outro.
  const imported = a, id = imported.entryLedger.operations.find(row => row.description === "Padaria").id;
  const undone = freeze((await simulateReversal(imported, one, "2026-12-21T12:00:00.000Z")).next);
  const edited = freeze(run(imported, act.edit(id, { note: "Conferido" })));
  const undo = mergeStates({ base: imported, local: undone, remote: edited });
  assert.equal(undo.status, "choose");
  assert.equal(undo.conflicts.length, 1);
  assert.ok(undo.conflicts[0].items.some(item => item.kind === "batch"));
  for (const choice of ["local", "remote"]) {
    const { state } = ready(undone, edited, { base: imported, choices: { [undo.conflicts[0].id]: choice } });
    assert.equal(bakery(state), choice === "local" ? 0 : 1);
    assert.equal(!!state.importHistory.batches[0].reversedAt, choice === "local");
  }
  console.log("PASS planilha: avisa a duplicidade; desfazer em um e editar no outro vira uma pergunta sobre a importação.");
}
// 9. Backup restaurado e avisos lidos.
{
  const old = device(act.remove("exp")), now = device(act.expense("new"));
  const asked = mergeStates({ base, local: old, remote: now, restored: "local" });
  assert.equal(asked.conflicts[0].reason, "restored");
  const { state } = ready(old, now, { restored: "local", choices: { [asked.conflicts[0].id]: "remote" } });
  assert.ok(op(state, "exp") && op(state, "new"));
  const reads = ready(device(act.read("a")), device(act.read("b"), act.read("c"))).state.notificationReads;
  assert.deepEqual(reads, { a: true, b: true, c: true });
  assert.equal(ready(device(act.read("a", true)), device(act.read("a", false))).state.notificationReads.a, true);
  console.log("PASS backup restaurado pergunta pela base inteira; avisos lidos juntam sozinhos.");
}
// 10. Metas, Porquinho e investimentos.
{
  const { state } = ready(
    device(act.save("g1", 300), act.porquinho("d1", "deposit", 1000, "2026-12-12"), act.invest("i1", "deposit", 500)),
    device(act.save("g2", -200), act.porquinho("d2", "withdrawal", 400, "2026-12-11"), act.invest("i2", "withdrawal", 700)));
  assert.equal(balance(state.planning.goals[0]), 5100);
  assert.equal(porquinhoBalance(state.porquinhos.items[0]), 10600);
  assert.deepEqual(state.porquinhos.items[0].movements.map(row => row.id), ["d2", "d1"]);
  assert.equal(accountVariation(state.entryLedger, "cash-a", undefined, state.porquinhos, state.investments) -
    accountVariation(base.entryLedger, "cash-a", undefined, base.porquinhos, base.investments), -1000 + 400 - 500 + 700);
  asks(device(act.porquinho("d1", "withdrawal", 8000)), device(act.porquinho("d2", "withdrawal", 8000)), "edited", ["porquinho:pig"]);
  asks(device(act.month("m1", "2026-12")), device(act.month("m2", "2026-12")), "edited", ["goal:goal"]);
  asks(device(act.statement("st", 21000)), device(act.invest("i1", "deposit", 500)), "edited", ["investment:cdb"]);
  const bought = asks(device(act.buyGoal("dream")), device(act.save("g1", 300)), "linked", ["goal:goal", "purchase:dream"]);
  assert.equal(bought("local").planning.goals[0].status, "purchased");
  assert.equal(bought("remote").entryLedger.purchases.some(row => row.id === "dream"), false);
  console.log("PASS metas, Porquinho e investimentos: soma por data; saldo negativo, mês repetido e extrato perguntam.");
}
// 11. Categoria de mesmo nome criada nos dois.
{
  const { state, notices } = ready(device(act.category("z", "Lazer"), act.expense("a", 1, { categoryId: "z" })),
    device(act.category("k", "lazer ", ["card"]), act.expense("b", 2, { categoryId: "k" })));
  const same = state.entryLedger.categories.filter(row => /lazer/i.test(row.name));
  assert.equal(same.length, 1);
  assert.deepEqual([op(state, "a").categoryId, op(state, "b").categoryId], ["k", "k"]);
  assert.deepEqual([...same[0].types].sort(), ["card", "expense"]);
  assert.equal(notices[0].type, "sameCategory");
  console.log("PASS categoria repetida: vira uma só, sem perder lançamentos.");
}
// 12. Bases que não podem ser juntadas.
{
  const broken = structuredClone(base);
  broken.entryLedger.settlements[0].amountCents = -1;
  assert.throws(() => mergeStates({ base, local: base, remote: broken }));
  assert.throws(() => mergeStates({ base, local: base, remote: { ...base, experimentalProfile: "finly-lab-v1" } }), /perfis diferentes/);
  // O total de dois acréscimos válidos pode passar do limite seguro: nada é gravado e a pessoa escolhe uma cópia inteira.
  const huge = Number.MAX_SAFE_INTEGER - 10_000_000;
  const asked = mergeStates({ base, local: device(act.expense("a", huge)), remote: device(act.expense("b", huge)) });
  assert.equal(asked.conflicts[0].reason, "whole");
  console.log("PASS proteção: cópia inválida é recusada e resultado reprovado na validação não é usado.");
}
