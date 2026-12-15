// 9B, 9C e 9D: revisão e gravação de aplicações e resgates no Importador. Dados sintéticos.
import assert from "node:assert/strict";
import { readContent } from "../src/finance/importer/read.ts";
import { interpret } from "../src/finance/importer/interpretation/engine.ts";
import { investmentDirection } from "../src/finance/importer/interpretation/classify.ts";
import { key } from "../src/finance/importer/interpretation/normalize.ts";
import { simulateImport } from "../src/finance/importer/integration/prepare.ts";
import { prepareBulkDraft } from "../src/finance/importer/integration/bulk.ts";
import { validationCatalog } from "../src/finance/importer/integration/validate.ts";
import { applyInvestment } from "../src/finance/investments/commands.ts";
import { empty, validate } from "../src/finance/model.ts";
import { totalInvestments } from "../src/finance/investments/model.ts";
import { prepareBackup } from "../src/finance/backup.ts";
import { validateImportHistory } from "../src/finance/importer/integration/history.ts";
import { simulateReversal } from "../src/finance/importer/integration/reversal.ts";
import { emptyLedgerDraft } from "../src/finance/entry-system/contracts.ts";

const at = "2026-12-25T12:00:00.000Z";
let state = empty();
state.settings.salary = 0;
const ledger = state.entryLedger = emptyLedgerDraft();
ledger.accounts.push({ id: "a", name: "Conta Teste", type: "bank", archived: false });
const create = (id, name) => ({ type: "create", item: { id, name, institution: "Banco sintético", product: "cdb",
  index: { kind: "cdi", percent: 100 }, startDate: "2026-12-01", liquidity: "diaria", tax: "ir-regressivo" } });
state = [
  create("cdb", "CDB sintético"), create("velho", "CDB arquivado"),
  { type: "post", id: "cdb", movement: { kind: "deposit", id: "dep-1", date: "2026-12-02", amountCents: 100000, accountId: "a" } },
  { type: "statement", id: "cdb", statement: { id: "st-1", date: "2026-12-10", balanceCents: 100500 } },
  { type: "archive", id: "velho", archived: true },
].reduce((current, command) => applyInvestment(current, command), state);

// 1. Direção: o texto decide; o sinal só entra quando o texto não diz.
assert.equal(investmentDirection(key("Resgate CDB"), -100), "withdrawal");
assert.equal(investmentDirection(key("Aplicação CDB"), 100), "deposit");
assert.equal(investmentDirection(key("CDB automático"), -100), "deposit");
assert.equal(investmentDirection(key("CDB automático"), 100), "withdrawal");
console.log("PASS direção: texto antes do sinal.");

const rows = [
  "data;competencia;descricao;tipo;valor;conta",
  "2026-12-12;2026-12;Aplicação CDB;despesa;-300,00;Conta Teste",
  "2026-12-13;2026-12;Resgate CDB;receita;900,00;Conta Teste",
  "2026-12-14;2026-12;Resgate CDB;receita;600,00;Conta Teste",
  "2026-12-05;2026-12;Aplicação CDB antiga;despesa;-50,00;Conta Teste",
  "2026-12-15;2026-12;Resgate CDB grande;receita;5000,00;Conta Teste",
];
const bytes = new TextEncoder().encode(rows.join("\n"));
const { result } = await readContent({ name: "inv.csv", index: 1, size: bytes.length }, bytes);
const catalogInput = { accounts: ledger.accounts, cards: [], categories: ledger.categories };
const file = interpret([result], { catalog: catalogInput });
assert.deepEqual(file.candidates.map(row => row.fields.nature.value), Array(5).fill("investment"));
console.log("PASS leitura: as 5 linhas viram Aplicação ou resgate.");

async function issues(fieldsFor) {
  const selection = file.candidates.map((candidate, index) => ({ candidateId: candidate.id, reviewed: true, fields: {
    nature: "investment", accountId: "a", ...fieldsFor(index) } }));
  const { preview } = await simulateImport(state, { interpretation: file, at, selection }, { at, id: "00000000-0000-4000-8000-000000000091" });
  return preview.rows.map(row => row.issues.join(" "));
}

// 2. Sem investimento ou com investimento arquivado: bloqueia.
{
  const found = await issues(index => index === 0 ? {} : { investmentId: "velho" });
  assert.doesNotMatch(found[0], /investimento/, "com um só investimento ativo, ele é usado sozinho");
  assert.match(found[1], /arquivado/);
  const two = applyInvestment(state, create("outro", "Outro CDB"));
  const selection = file.candidates.map(candidate => ({ candidateId: candidate.id, fields: { nature: "investment", accountId: "a" } }));
  const asked = (await simulateImport(two, { interpretation: file, at, selection }, { at, id: "00000000-0000-4000-8000-000000000099" })).preview;
  assert.match(asked.rows[0].issues.join(" "), /Escolha o investimento desta aplicação ou resgate/);
  const none = structuredClone(state);
  none.investments.items = [];
  const empty = (await simulateImport(none, { interpretation: file, at, selection }, { at, id: "00000000-0000-4000-8000-000000000100" })).preview;
  assert.match(empty.rows[0].issues.join(" "), /Cadastre o investimento/);
  console.log("PASS investimento: único ativo preenchido sozinho; com dois pergunta; sem nenhum pede cadastro; arquivado bloqueia.");
}

// 3. Data antiga, resgate maior que o saldo e resgates somados no lote.
{
  const found = await issues(() => ({ investmentId: "cdb" }));
  // Saldo informado 1.005,00 + aplicação 300,00 = 1.305,00. Resgate 900,00 cabe; o de 600,00 passa do saldo.
  assert.doesNotMatch(found[1], /saldo/, found[1]);
  assert.match(found[2], /resgate passa do saldo informado/);
  assert.match(found[3], /anterior à última movimentação/);
  assert.match(found[4], /resgate passa do saldo informado/);
  console.log("PASS bloqueio: data antiga, resgate grande e soma dos resgates do lote.");
}

// 4. Gravação (9C): aplicação e resgate entram no investimento; receita e despesa não mudam.
const valid = async () => {
  const selection = file.candidates.slice(0, 2).map(candidate => ({ candidateId: candidate.id, reviewed: true,
    fields: { nature: "investment", accountId: "a", investmentId: "cdb" } }));
  return simulateImport(state, { interpretation: file, at, selection }, { at, id: "00000000-0000-4000-8000-000000000092" });
};
let imported;
{
  const { preview, next } = await valid();
  assert.equal(preview.canConfirm, true, JSON.stringify(preview.rows.map(row => row.issues)));
  const moves = next.investments.items.find(item => item.id === "cdb").movements.slice(1);
  assert.deepEqual(moves.map(row => [row.kind, row.amountCents, row.date, row.accountId]),
    [["deposit", 30000, "2026-12-12", "a"], ["withdrawal", 90000, "2026-12-13", "a"]]);
  assert.equal(totalInvestments(next.investments) - totalInvestments(state.investments), -60000);
  assert.equal(preview.impact.investments, -60000);
  assert.deepEqual(preview.impact.accounts, [{ accountId: "a", cents: 60000 }]);
  for (const period of preview.impact.periods) {
    assert.equal(period.income, 0);
    assert.equal(period.expenses, 0);
  }
  assert.equal(next.importHistory.version, 3);
  assert.deepEqual(next.importHistory.batches[0].rows.flatMap(row => row.targets ?? []).map(t => [t.kind, t.investment]),
    [["investmentMovement", "cdb"], ["investmentMovement", "cdb"]]);
  validate(next);
  const restored = await prepareBackup(JSON.stringify(next));
  assert.deepEqual(restored.investments, next.investments);
  imported = next;
  console.log("PASS gravação: aplicação R$ 300,00 e resgate R$ 900,00 no CDB; conta +R$ 600,00; receita e despesa iguais; backup ok.");
}

// 5. Reimportar o mesmo arquivo acusa duplicidade; aplicação lançada à mão é semelhante.
{
  const selection = file.candidates.slice(0, 1).map(candidate => ({ candidateId: candidate.id, reviewed: true,
    fields: { nature: "investment", accountId: "a", investmentId: "cdb" } }));
  const again = (await simulateImport(imported, { interpretation: file, at, selection }, { at, id: "00000000-0000-4000-8000-000000000093" })).preview;
  assert.equal(again.rows[0].duplicate.status, "proven");
  const manual = applyInvestment(state, { type: "post", id: "cdb", movement: { kind: "deposit", id: "manual-1", date: "2026-12-12", amountCents: 30000, accountId: "a" } });
  const similar = (await simulateImport(manual, { interpretation: file, at, selection }, { at, id: "00000000-0000-4000-8000-000000000094" })).preview;
  assert.equal(similar.rows[0].duplicate.status, "possible");
  assert.deepEqual(similar.rows[0].duplicate.ids, ["manual-1"]);
  console.log("PASS duplicidade: reimportação comprovada; aplicação lançada à mão aparece como semelhante.");
}

// 6. Desfazer (9D): o investimento volta exatamente ao que era; registro posterior bloqueia.
{
  const id = imported.importHistory.batches[0].id, when = "2026-12-26T12:00:00.000Z";
  const undone = await simulateReversal(imported, id, when);
  assert.deepEqual(undone.next.investments, state.investments);
  assert.deepEqual(undone.next.entryLedger, state.entryLedger);
  assert.equal(undone.impact.investments, 60000);
  assert.deepEqual(undone.impact.accounts, [{ accountId: "a", cents: -60000 }]);
  assert.equal(undone.next.importHistory.batches[0].reversedAt, when);
  validate(undone.next);
  console.log("PASS desfazer: CDB e conta voltam ao estado anterior; prévia mostra Investimentos +R$ 600,00.");

  const later = applyInvestment(imported, { type: "post", id: "cdb", movement: { kind: "deposit", id: "depois", date: "2026-12-20", amountCents: 1000, accountId: "a" } });
  await assert.rejects(simulateReversal(later, id, when), /depois desta importação/);
  const statement = applyInvestment(imported, { type: "statement", id: "cdb", statement: { id: "st-2", date: "2026-12-20", balanceCents: 50000 } });
  await assert.rejects(simulateReversal(statement, id, when), /depois desta importação/);
  const reversed = applyInvestment(imported, { type: "reverse", id: "cdb", movementId: "est", reversesId: imported.investments.items[0].movements[1].id, date: "2026-12-20" });
  await assert.rejects(simulateReversal(reversed, id, when), /depois desta importação/);
  const edited = structuredClone(imported);
  edited.investments.items[0].movements[1].amountCents = 30100;
  await assert.rejects(simulateReversal(edited, id, when), /mudaram/);
  console.log("PASS desfazer bloqueado: movimentação, saldo do extrato ou estorno posterior; movimentação alterada.");

  // Depois de desfazer, o mesmo arquivo pode ser importado de novo.
  const selection = file.candidates.slice(0, 1).map(candidate => ({ candidateId: candidate.id, reviewed: true,
    fields: { nature: "investment", accountId: "a", investmentId: "cdb" } }));
  const again = (await simulateImport(undone.next, { interpretation: file, at, selection }, { at, id: "00000000-0000-4000-8000-000000000095" })).preview;
  assert.equal(again.rows[0].duplicate.status, "new");
  assert.equal(again.canConfirm, true);
  console.log("PASS reimportar depois de desfazer: linha nova e apta.");
}

// 6b. Aplicação e resgate no mesmo arquivo, num investimento sem saldo: o resgate cabe na aplicação.
{
  const fresh = applyInvestment(state, create("novo", "CDB novo"));
  const selection = file.candidates.slice(0, 2).map(candidate => ({ candidateId: candidate.id, reviewed: true,
    fields: { nature: "investment", accountId: "a", investmentId: "novo" } }));
  const small = structuredClone(selection);
  small[1].fields.amountCents = 20000;
  const ok = (await simulateImport(fresh, { interpretation: file, at, selection: small }, { at, id: "00000000-0000-4000-8000-000000000096" })).preview;
  assert.equal(ok.canConfirm, true, JSON.stringify(ok.rows.map(row => row.issues)));
  const tooMuch = (await simulateImport(fresh, { interpretation: file, at, selection }, { at, id: "00000000-0000-4000-8000-000000000097" })).preview;
  assert.match(tooMuch.rows[1].issues.join(" "), /resgate passa do saldo informado/);
  console.log("PASS mesmo arquivo: resgate R$ 200,00 cabe na aplicação R$ 300,00; resgate R$ 900,00 bloqueado.");
}

// 6c. Planilha do roteiro manual (tests/fixtures/importador-investimentos.csv).
{
  const raw = await import("node:fs").then(fs => fs.readFileSync(new URL("./fixtures/importador-investimentos.csv", import.meta.url)));
  const read = await readContent({ name: "importador-investimentos.csv", index: 1, size: raw.length }, new Uint8Array(raw));
  const roteiro = interpret([read.result], { catalog: catalogInput });
  assert.deepEqual(roteiro.candidates.map(row => row.fields.nature.value), ["investment", "investment", "expense"]);
  const fresh = applyInvestment(state, create("roteiro", "CDB do roteiro"));
  const selection = roteiro.candidates.map((candidate, index) => ({ candidateId: candidate.id, reviewed: true, fields: index < 2
    ? { nature: "investment", accountId: "a", investmentId: "roteiro" }
    : { nature: "expense", accountId: "a", categoryId: null, status: "settled", settlementDate: "2026-12-14" } }));
  const { preview } = await simulateImport(fresh, { interpretation: roteiro, at, selection }, { at, id: "00000000-0000-4000-8000-000000000098" });
  assert.equal(preview.canConfirm, true, JSON.stringify(preview.rows.map(row => row.issues)));
  assert.equal(preview.impact.investments, 20000);
  assert.equal(preview.impact.periods.reduce((sum, row) => sum + row.expenses, 0), 4590);
  console.log("PASS planilha do roteiro: Investimentos +R$ 200,00 e despesa R$ 45,90.");
}

// 7. Receita, despesa ou categoria numa linha de investimento são recusadas.
{
  const found = await issues(index => index === 0 ? { nature: "expense", status: "settled", settlementDate: "2026-12-12" } : { investmentId: "cdb" });
  assert.match(found[0], /não é receita nem despesa/);
  console.log("PASS recusa: aplicação lançada como despesa.");
}

// 8. Edição coletiva: escolhe o investimento das linhas sem investimento; arquivado não é aplicado.
{
  const catalog = validationCatalog(ledger, state.investments);
  const draft = prepareBulkDraft(file.candidates, { investmentId: "cdb" }, new Map(), new Map(), catalog, new Map(), at.slice(0, 10));
  assert.equal(draft.changes.size, 5);
  assert.ok([...draft.changes.values()].every(change => change.after.fields.investmentId === "cdb"));
  assert.equal(draft.fieldCounts.investment, 5);
  const archived = prepareBulkDraft(file.candidates, { investmentId: "velho" }, new Map(), new Map(), catalog, new Map(), at.slice(0, 10));
  assert.equal(archived.changes.size, 0);
  assert.equal(archived.incompatible, 5);
  console.log("PASS edição coletiva: Investimento aplicado em 5 linhas; arquivado recusado.");
}
{
  const old = JSON.parse(JSON.stringify(imported.importHistory));
  old.version = 2;
  assert.throws(() => validateImportHistory(old), /inválid/);
  console.log("PASS histórico: movimentação de investimento só existe na versão 3.");
}
console.log("PASS revisão e gravação de aplicações e resgates (9B, 9C e 9D).");
