// Categorias prontas: lista única, base nova, "Adicionar as que faltam" e junção sem duplicar. Dados sintéticos.
import assert from "node:assert/strict";
import { empty, validate } from "../src/finance/model.ts";
import { addReadyCategories, configureCategory, deleteCategory, missingReadyCategories, READY_CATEGORIES } from "../src/finance/entry-system/catalog.ts";
import { emptyLedgerDraft } from "../src/finance/entry-system/contracts.ts";
import { activateEntryLedger } from "../src/finance/entry-system/state.ts";
import { mergeStates } from "../src/finance/sync/merge.ts";
import { syntheticLedgerState } from "./fixtures/entry-ledger.mjs";

const spending = ["Alimentação", "Mercado", "Moradia", "Aluguel", "Energia", "Água", "Internet", "Transporte", "Saúde", "Educação",
  "Lazer", "Viagens", "Compras", "Vestuário", "Eletrônicos", "Assinaturas", "Outros"];
const income = ["Salário", "Estágio", "Renda extra", "Comissão", "Bonificação", "Venda", "Outras receitas"];
const names = ledger => ledger.categories.map(row => row.name);
const fresh = () => activateEntryLedger(empty(), null, { emptyInstallation: true, legacyRaw: null });

// 1. Base nova: a lista aprovada, com ids fixos e recorrência pelo nome.
{
  const state = await fresh(), again = await fresh();
  validate(state);
  assert.deepEqual(names(state.entryLedger), [...spending, ...income]);
  assert.deepEqual(state.entryLedger, again.entryLedger, "dois aparelhos novos criam as mesmas categorias");
  assert.equal(new Set(READY_CATEGORIES.map(row => row.id)).size, 24);
  for (const row of state.entryLedger.categories) assert.deepEqual(row.types, spending.includes(row.name) ? ["expense", "card"] : ["income"]);
  assert.deepEqual(state.entryLedger.categories.filter(row => row.defaults).map(row => row.name),
    ["Aluguel", "Energia", "Água", "Internet", "Assinaturas", "Salário", "Estágio"]);
  assert.deepEqual(state.entryLedger.categories.filter(row => row.defaults?.income?.salary).map(row => row.name), ["Salário"]);
  state.entryLedger.categories[0].types.push("income");
  assert.deepEqual(READY_CATEGORIES[0].types, ["expense", "card"], "editar a base não altera a lista");
  console.log("PASS base nova: 24 categorias, iguais em qualquer aparelho.");
}
// 2. Quem já tem categorias: nada muda sozinho e o botão só completa.
{
  const old = syntheticLedgerState();
  assert.deepEqual(await activateEntryLedger(old, null, { emptyInstallation: true, legacyRaw: null }), old);
  const mine = [
    { id: "a", name: " agua ", types: ["income"], archived: false },
    { id: "b", name: "Lazer", types: ["expense"], archived: true },
    { id: "c", name: "Diversos", previousNames: ["Outros"], types: ["card"], archived: false },
  ];
  const ledger = { ...emptyLedgerDraft(), categories: mine }, next = addReadyCategories(ledger);
  assert.deepEqual(next.categories.slice(0, 3), mine);
  assert.equal(next.categories.length, 3 + 21);
  assert(!next.categories.slice(3).some(row => ["Água", "Lazer", "Outros"].includes(row.name)));
  assert.deepEqual(addReadyCategories(next), next, "repetir não acrescenta nada");
  console.log("PASS completar: ignora acento, arquivadas e nomes antigos; repetir não duplica.");
}
// 3. Renomear e excluir continuam valendo.
{
  let { entryLedger: ledger } = await fresh();
  const lazer = ledger.categories.find(row => row.name === "Lazer");
  ledger = configureCategory(ledger, { ...lazer, name: "Diversão" });
  assert.deepEqual(missingReadyCategories(ledger), []);
  ledger = deleteCategory(ledger, "ready-category-viagens");
  assert.deepEqual(missingReadyCategories(ledger).map(row => row.name), ["Viagens"]);
  assert.equal(addReadyCategories(ledger).categories.at(-1).id, "ready-category-viagens");
  console.log("PASS renomeada não volta; excluída só volta pelo botão.");
}
// 4. Sincronização: os dois aparelhos conectados criam as prontas antes de se falarem.
{
  const base = empty(), local = await fresh(), remote = await fresh();
  const merge = (a, b, from = base) => {
    const result = mergeStates({ base: from, local: a, remote: b });
    assert.equal(result.status, "ready", JSON.stringify(result.conflicts?.map(row => row.items.map(item => item.key))));
    validate(result.state);
    return result;
  };
  const edit = (state, id, change) => ({ ...state, revision: state.revision + 1,
    entryLedger: configureCategory(state.entryLedger, { ...state.entryLedger.categories.find(row => row.id === id), ...change }) });
  assert.equal(merge(local, remote).state.entryLedger.categories.length, 24);

  // Só um editou: a edição vale, sem pergunta, nos dois sentidos.
  const renamed = edit(edit(local, "ready-category-lazer", { name: "Diversão" }), "ready-category-viagens", { archived: true });
  const used = { ...remote, revision: 1, entryLedger: { ...remote.entryLedger,
    accounts: [{ id: "conta", name: "Conta sintética", type: "bank", archived: false }],
    operations: [{ id: "op", type: "expense", description: "Cinema sintético", amountCents: 3000, period: "2026-12",
      accountId: "conta", categoryId: "ready-category-lazer", cancelled: false }] } };
  for (const { state, notices } of [merge(renamed, used), merge(used, renamed)]) {
    assert.equal(state.entryLedger.categories.length, 24);
    assert.equal(state.entryLedger.categories.find(row => row.id === "ready-category-lazer").name, "Diversão");
    assert(state.entryLedger.categories.find(row => row.id === "ready-category-viagens").archived);
    assert.equal(state.entryLedger.operations[0].categoryId, "ready-category-lazer");
    assert.deepEqual(notices, []);
  }
  // Os dois editaram de formas diferentes: pergunta, não escolhe sozinho.
  const asked = mergeStates({ base, local: renamed, remote: edit(remote, "ready-category-lazer", { name: "Passeios" }) });
  assert.equal(asked.status, "choose");
  assert.deepEqual(asked.conflicts.map(row => row.items.map(item => item.key)), [["category:ready-category-lazer"]]);

  // Um criou a sua com o mesmo nome e o outro completou pelo botão: vira uma só, com o lançamento junto.
  const shared = { ...local, entryLedger: deleteCategory(local.entryLedger, "ready-category-mercado") };
  const own = { ...shared, revision: 2, entryLedger: { ...used.entryLedger,
    categories: [...shared.entryLedger.categories, { id: "minha", name: "mercado", types: ["expense"], archived: false }],
    operations: [{ ...used.entryLedger.operations[0], categoryId: "minha" }] } };
  const { state } = merge(own, { ...shared, revision: 3, entryLedger: addReadyCategories(shared.entryLedger) }, shared);
  const market = state.entryLedger.categories.filter(row => row.name.toLowerCase() === "mercado");
  assert.equal(market.length, 1);
  assert.equal(state.entryLedger.operations[0].categoryId, market[0].id);
  console.log("PASS sincronização: nenhuma categoria pronta duplica.");
}
