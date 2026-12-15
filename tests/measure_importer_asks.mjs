// Mede o que sobra para a pessoa decidir em planilhas sintéticas de formatos comuns.
import { readContent } from "../src/finance/importer/read.ts";
import { interpret } from "../src/finance/importer/interpretation/engine.ts";
import { reviewedFields, rowProblems, validationCatalog } from "../src/finance/importer/integration/validate.ts";
import { emptyLedgerDraft } from "../src/finance/entry-system/contracts.ts";

const today = "2026-12-25";
const ledger = emptyLedgerDraft();
ledger.accounts.push({ id: "nu", name: "Nubank", type: "bank", archived: false }, { id: "itau", name: "Itaú", type: "bank", archived: false },
  { id: "acc-card", name: "Cartão Roxo", type: "credit_card", archived: false });
ledger.cards.push({ id: "roxo", accountId: "acc-card", name: "Cartão Roxo", closingDay: 25, dueDay: 5, onClosingDay: "next", limitCents: 900000 });
ledger.categories.push({ id: "mercado", name: "Mercado", archived: false, types: ["expense", "card"] },
  { id: "salario", name: "Salário", archived: false, types: ["income"] });
const catalog = { accounts: ledger.accounts, cards: ledger.cards, categories: ledger.categories };
const investments = { version: 1, items: [{ id: "cdb", name: "CDB", archived: false, movements: [], statements: [], startDate: "2026-01-01" }] };

const sheets = {
  "Finly antigo (data_compra, forma_pagamento, cartão, parcelas)": ["data_compra;competencia;descricao;categoria;tipo;valor;forma_pagamento;cartao;parcela_atual;total_parcelas",
    "2026-11-03;2026-11;Mercado;Mercado;despesa;120,00;Débito;;1;1", "2026-11-04;2026-11;Salário;Salário;receita;3000,00;Pix;;1;1",
    "2026-11-05;2026-11;Tênis;Mercado;despesa;300,00;Cartão de crédito;Cartão Roxo;1;1"],
  "Extrato de banco simples (Data;Histórico;Valor)": ["Data;Histórico;Valor", "03/11/2026;COMPRA MERCADO;-120,00", "04/11/2026;PIX RECEBIDO JOAO;250,00", "05/11/2026;APLICACAO CDB;-500,00"],
  "Planilha com conta e categoria de outro sistema": ["Data;Descrição;Valor;Conta;Categoria", "03/11/2026;Mercado;-120,00;Conta Corrente;Alimentação", "04/11/2026;Padaria;-15,00;Conta Corrente;Alimentação", "05/11/2026;Freela;800,00;Poupança;Renda extra"],
  "Fatura de cartão (data, título, valor)": ["date,title,amount", "2026-11-03,Mercado Livre,120.00", "2026-11-04,Uber,25.50", "2026-11-05,Netflix,39.90"],
  "Tipo escrito (Entrada/Saída)": ["Data;Descrição;Tipo;Valor;Conta", "03/11/2026;Aluguel;Saída;1500,00;Nubank", "04/11/2026;Salário;Entrada;3000,00;Nubank", "06/11/2026;Conta de luz;Saída;180,00;Itaú"],
};
let index = 0;
for (const [name, lines] of Object.entries(sheets)) {
  const bytes = new TextEncoder().encode(lines.join("\n"));
  const { result } = await readContent({ name: "planilha-" + (++index) + ".csv", index, size: bytes.length }, bytes);
  const file = interpret([result], { catalog, today });
  const check = validationCatalog(ledger, investments);
  const groups = new Map();
  for (const candidate of file.candidates) {
    const selected = { candidateId: candidate.id };
    for (const problem of rowProblems({ candidate, selected, fields: reviewedFields(candidate, selected) }, check, today))
      groups.set(problem.message, (groups.get(problem.message) ?? 0) + 1);
  }
  const notices = new Set(file.candidates.flatMap(row => row.issues));
  console.log("\n## " + name + " · " + file.candidates.length + " linhas");
  console.log("Naturezas:", file.candidates.map(row => row.fields.nature.value).join(", "));
  for (const [message, count] of groups) console.log("  IMPEDIMENTO", count + "x", message);
  for (const message of notices) console.log("  aviso", message);
}
