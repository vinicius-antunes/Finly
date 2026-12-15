// 9B: revisão de aplicações e resgates no Importador. Dados sintéticos.
import assert from "node:assert/strict";
import { readContent } from "../src/finance/importer/read.ts";
import { interpret } from "../src/finance/importer/interpretation/engine.ts";
import { investmentDirection } from "../src/finance/importer/interpretation/classify.ts";
import { key } from "../src/finance/importer/interpretation/normalize.ts";
import { simulateImport } from "../src/finance/importer/integration/prepare.ts";
import { prepareBulkDraft } from "../src/finance/importer/integration/bulk.ts";
import { validationCatalog } from "../src/finance/importer/integration/validate.ts";
import { applyInvestment } from "../src/finance/investments/commands.ts";
import { empty } from "../src/finance/model.ts";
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
  assert.match(found[0], /Escolha o investimento/);
  assert.match(found[1], /arquivado/);
  console.log("PASS bloqueio: sem investimento e investimento arquivado.");
}

// 3. Data antiga, resgate maior que o saldo e resgates somados no lote.
{
  const found = await issues(() => ({ investmentId: "cdb" }));
  // Saldo informado 1.005,00 + aplicação 300,00 = 1.305,00. Resgate 900,00 cabe; o de 600,00 passa do saldo.
  assert.doesNotMatch(found[1], /saldo/, found[1]);
  assert.match(found[2], /resgates deste lote passam do saldo/);
  assert.match(found[3], /anterior à última movimentação/);
  assert.match(found[4], /maior que o saldo informado/);
  console.log("PASS bloqueio: data antiga, resgate grande e soma dos resgates do lote.");
}

// 4. Linhas certas ficam aguardando a gravação (9C) e não entram em receita ou despesa.
{
  const found = await issues(index => index < 2 ? { investmentId: "cdb" } : { investmentId: "cdb", investmentKind: "deposit" });
  assert.match(found[0], /ainda não está disponível/);
  assert.match(found[1], /ainda não está disponível/);
  console.log("PASS 9B: linha válida fica fora do lote até a gravação existir.");
}

// 5. Receita, despesa ou categoria numa linha de investimento são recusadas.
{
  const found = await issues(index => index === 0 ? { nature: "expense", status: "settled", settlementDate: "2026-12-12" } : { investmentId: "cdb" });
  assert.match(found[0], /não é receita nem despesa/);
  console.log("PASS recusa: aplicação lançada como despesa.");
}

// 6. Edição coletiva: escolhe o investimento das linhas sem investimento; arquivado não é aplicado.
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
console.log("PASS revisão de aplicações e resgates (9B).");
