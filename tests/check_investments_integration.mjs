// 4.2E: Investimentos na Visão geral, no Importador e nos backups. Dados sintéticos.
import assert from "node:assert/strict";
import { syntheticCreditState } from "./fixtures/credit-ledger.mjs";
import { applyInvestment } from "../src/finance/investments/commands.ts";
import { overviewDetails } from "../src/finance/overview.ts";
import { prepareBackup } from "../src/finance/backup.ts";
import { readContent } from "../src/finance/importer/read.ts";
import { interpret } from "../src/finance/importer/interpretation/engine.ts";
import { investmentMovement } from "../src/finance/importer/interpretation/classify.ts";
import { key } from "../src/finance/importer/interpretation/normalize.ts";
import { simulateImport } from "../src/finance/importer/integration/prepare.ts";
import { empty } from "../src/finance/model.ts";
import { emptyLedgerDraft } from "../src/finance/entry-system/contracts.ts";

const month = "2026-12";
const base = JSON.parse(JSON.stringify(syntheticCreditState()));
const withInvestment = [
  { type: "create", item: { id: "inv", name: "CDB sintético", institution: "Banco sintético", product: "cdb",
    index: { kind: "cdi", percent: 100 }, startDate: "2026-12-01", liquidity: "diaria", tax: "ir-regressivo" } },
  { type: "post", id: "inv", movement: { kind: "deposit", id: "dep-1", date: "2026-12-02", amountCents: 150000, accountId: "cash-a" } },
  { type: "statement", id: "inv", statement: { id: "st-1", date: "2026-12-05", balanceCents: 151234 } },
].reduce((state, command) => applyInvestment(state, command), base);

// 1. Visão geral: o total dos investimentos aparece e o caixa registrado já tem a saída da aplicação.
{
  const before = overviewDetails(base, month), after = overviewDetails(withInvestment, month);
  assert.equal(before.investments, 0);
  assert.equal(after.investments, 151234);
  assert.equal(after.recordedCash - before.recordedCash, -150000);
  assert.equal(after.expensePaid, before.expensePaid, "aplicação virou despesa");
  assert.equal(after.incomeExpected, before.incomeExpected);
  console.log("PASS Visão geral: investimentos R$ 1.512,34, caixa -R$ 1.500,00, despesas iguais.");
}

// 2. Backup JSON: investimentos voltam iguais; registro adulterado é recusado.
{
  const restored = await prepareBackup(JSON.stringify(withInvestment));
  assert.deepEqual(restored.investments, withInvestment.investments);
  const broken = JSON.parse(JSON.stringify(withInvestment));
  broken.investments.items[0].movements[0].amountCents = -1;
  await assert.rejects(prepareBackup(JSON.stringify(broken)), /conferidos/);
  console.log("PASS backup: investimentos restaurados iguais; movimento negativo recusado.");
}

// 3. Importador: aplicação e resgate nunca viram receita ou despesa.
{
  for (const text of ["Aplicação CDB Banco", "RESGATE TESOURO SELIC", "Aplic automática", "Resgate poupança", "aplicacao renda fixa"])
    assert.ok(investmentMovement(key(text)), text);
  for (const text of ["Resgate de pontos", "Aplicativo de transporte", "Lâmpadas", "Transferência para Ana"])
    assert.ok(!investmentMovement(key(text)), text);

  const state = empty();
  state.settings.salary = 0;
  const ledger = state.entryLedger = emptyLedgerDraft();
  ledger.accounts.push({ id: "a", name: "Conta Teste", type: "bank", archived: false });
  ledger.categories.push({ id: "casa", name: "Casa", archived: false, types: ["expense", "income"] });
  const catalog = { accounts: ledger.accounts, cards: [], categories: ledger.categories };
  const rows = [
    "data;competencia;descricao;categoria;tipo;valor;forma_pagamento",
    "2026-12-02;2026-12;Aplicação CDB Banco;Casa;despesa;1500,00;Débito",
    "2026-12-03;2026-12;Resgate Tesouro Selic;Casa;receita;500,00;Débito",
    "2026-12-04;2026-12;Resgate de pontos;Casa;receita;20,00;Débito",
    "2026-12-05;2026-12;Lâmpadas;Casa;despesa;45,90;Débito",
  ];
  const bytes = new TextEncoder().encode(rows.join("\n"));
  const { result } = await readContent({ name: "investimentos.csv", index: 1, size: bytes.length }, bytes);
  const file = interpret([result], { catalog });
  const natures = file.candidates.map(row => row.fields.nature.value);
  assert.deepEqual(natures, ["investment", "investment", "income", "expense"]);
  for (const row of file.candidates.slice(0, 2)) assert.equal(row.fields.nature.confidence, "probable");

  // Forçar "despesa" ou "receita" na revisão é recusado; a linha comum passa.
  const at = "2026-12-25T12:00:00.000Z";
  const forced = file.candidates.map((candidate, index) => ({ candidateId: candidate.id, reviewed: true, fields: {
    nature: index === 1 ? "income" : index === 0 ? "expense" : candidate.fields.nature.value, accountId: "a", categoryId: "casa",
    status: "settled", settlementDate: candidate.fields.operationDate.value } }));
  const preview = (await simulateImport(state, { interpretation: file, at, selection: forced },
    { at, id: "00000000-0000-4000-8000-000000000042" })).preview;
  const issues = preview.rows.map(row => row.issues.join(" "));
  assert.match(issues[0], /não é receita nem despesa/);
  assert.match(issues[1], /não é receita nem despesa/);
  assert.equal(preview.rows[2].issues.length, 0, issues[2]);
  assert.equal(preview.rows[3].issues.length, 0, issues[3]);
  assert.equal(preview.canConfirm, false);
  console.log('PASS Importador: aplicação e resgate viram "Aplicação ou resgate" e são recusados como receita ou despesa.');
}
console.log("PASS integração dos investimentos.");
