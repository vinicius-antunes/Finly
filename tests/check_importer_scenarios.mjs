// 4.1G.4B · Etapa 3: cenários financeiros sintéticos do Importador, com cálculos independentes em centavos.
import assert from "node:assert/strict";
import { readContent } from "../src/finance/importer/read.ts";
import { interpret } from "../src/finance/importer/interpretation/engine.ts";
import { simulateImport } from "../src/finance/importer/integration/prepare.ts";
import { simulateReversal } from "../src/finance/importer/integration/reversal.ts";
import { empty, metrics } from "../src/finance/model.ts";
import { emptyLedgerDraft } from "../src/finance/entry-system/contracts.ts";
import { accountVariation, invoiceBalance } from "../src/finance/entry-system/finance.ts";

const at = "2026-12-25T12:00:00.000Z";
const base = empty();
base.settings.salary = 0;
const ledger = base.entryLedger = emptyLedgerDraft();
ledger.accounts.push({ id: "a", name: "Conta Corrente Teste", type: "bank", archived: false },
  { id: "b", name: "Poupança Teste", type: "savings", archived: false },
  { id: "account-card", name: "Cartão principal", type: "credit_card", archived: false });
ledger.cards.push({ id: "card", accountId: "account-card", name: "Cartão principal", closingDay: 25, dueDay: 5, onClosingDay: "next", limitCents: 500000 });
ledger.categories.push({ id: "transporte", name: "Transporte", archived: false, types: ["expense", "card"] },
  { id: "salario", name: "Salário", archived: false, types: ["income"] });
const catalog = { accounts: ledger.accounts, cards: ledger.cards, categories: ledger.categories };
const HEADER = "Data;Descrição;Valor;Tipo;Conta;Moeda;Status;Data de pagamento;Cartão;Mês da fatura;Parcela;Total de parcelas;Conta destino;Categoria;Vencimento";
let fileIndex = 0, sessionIndex = 0;

async function csv(rows) {
  const bytes = new TextEncoder().encode([HEADER, ...rows.map(row => row.join(";"))].join("\n"));
  const { result } = await readContent({ name: `cenario-${fileIndex + 1}.csv`, index: ++fileIndex, size: bytes.length }, bytes);
  assert.equal(result.status, "read", JSON.stringify(result));
  return interpret([result], { catalog });
}
const select = (interpretation, edits = () => ({})) => interpretation.candidates.map((candidate, i) =>
  ({ candidateId: candidate.id, reviewed: true, ...edits(candidate, i) }));
const simulate = (state, interpretation, selection = select(interpretation)) => simulateImport(state,
  { interpretation, selection, at }, { at, id: "00000000-0000-4000-8000-" + String(++sessionIndex).padStart(12, "0") });
const issues = result => result.preview.rows.map(row => row.issues.join(" ")).join(" | ");
function posted(result) {
  assert.ok(result.next, JSON.stringify({ issues: result.preview.issues, rows: result.preview.rows }));
  return result.next;
}
const results = [];
const pass = (name, detail) => { results.push(name); console.log("PASS", name, detail ?? ""); };

// 1. Compra no cartão: aumenta a fatura, não mexe no saldo bancário.
{
  const file = await csv([["2026-07-09", "Combustível", "-87,17", "Compra no cartão", "", "BRL", "", "", "Cartão principal", "", "", "", "", "Transporte"]]);
  const candidate = file.candidates[0];
  assert.equal(candidate.fields.nature.value, "card");
  // Simplificação: compra passada sem situação escrita já aconteceu e entra confirmada.
  const automatic = posted(await simulate(base, file));
  assert.equal(automatic.entryLedger.operations[0].type, "card");
  for (const status of ["Pendente", "Pago"]) {
    const labelled = await csv([["2026-07-09", "Combustível " + status, "-87,17", "Compra no cartão", "", "BRL", status, "", "Cartão principal", "", "", "", "", "Transporte"]]);
    assert.equal((await simulate(base, labelled)).next, undefined, `"${status}" sozinho não decide a situação da compra`);
  }
  const state = posted(await simulate(base, file, select(file, () => ({ fields: { cardConfirmed: true } }))));
  const operation = state.entryLedger.operations[0];
  assert.deepEqual([operation.type, operation.amountCents, operation.cardId, operation.period], ["card", 8717, "card", "2026-08"]);
  assert.equal(state.entryLedger.settlements.length, 0);
  assert.equal(state.entryLedger.invoicePayments.length, 0);
  assert.equal(accountVariation(state.entryLedger, "a"), 0);
  assert.equal(metrics(state, "2026-07").cash, 0);
  const invoice = state.entryLedger.invoices.find(row => row.period === "2026-08");
  assert.equal(invoiceBalance(state.entryLedger, invoice.id).remaining, 8717);
  pass("compra no cartão", "8.717 centavos na fatura com vencimento em 2026-08, zero saída de caixa");
}

// 2. Fechamento dia 25 e vencimento dia 5: a fatura recebe o mês do vencimento; no dia do fechamento, a regra do cartão é "next".
{
  const days = [["2026-07-24", "2026-08"], ["2026-07-25", "2026-09"], ["2026-07-26", "2026-09"], ["2026-12-24", "2027-01"], ["2026-12-26", "2027-02"]];
  const file = await csv(days.map(([date], i) => [date, `Compra calendário ${i}`, "-10,00", "Compra no cartão", "", "BRL", "", "", "Cartão principal"]));
  const state = posted(await simulate(base, file, select(file, () => ({ fields: { cardConfirmed: true } }))));
  assert.deepEqual(state.entryLedger.operations.map(row => row.period), days.map(([, period]) => period));
  for (const [, period] of days) {
    const invoice = state.entryLedger.invoices.find(row => row.period === period);
    assert.ok(invoice, "fatura ausente: " + period);
  }
  pass("fechamento e vencimento", days.map(([d, p]) => `${d}→${p}`).join(", "));
}

// 3. Pagamento de fatura: reduz a conta, quita a obrigação e não cria segunda despesa.
{
  const purchases = await csv([
    ["2026-07-09", "Compra A", "-60,00", "Compra no cartão", "", "BRL", "", "", "Cartão principal", "2026-08"],
    ["2026-07-10", "Compra B", "-40,00", "Compra no cartão", "", "BRL", "", "", "Cartão principal", "2026-08"],
  ]);
  const withPurchases = posted(await simulate(base, purchases, select(purchases, () => ({ fields: { cardConfirmed: true } }))));
  const invoice = withPurchases.entryLedger.invoices.find(row => row.period === "2026-08");
  const payment = await csv([["2026-08-05", "Pagamento da fatura", "-100,00", "", "Conta Corrente Teste", "BRL", "Pago", "2026-08-05", "Cartão principal", "2026-08"]]);
  const paid = posted(await simulate(withPurchases, payment, select(payment, () => ({ fields: { invoiceId: invoice.id } }))));
  assert.equal(paid.entryLedger.operations.length, 2, "o pagamento não pode virar operação de despesa");
  assert.equal(paid.entryLedger.invoicePayments.length, 1);
  assert.equal(invoiceBalance(paid.entryLedger, invoice.id).remaining, 0);
  assert.equal(accountVariation(paid.entryLedger, "a"), -10000);
  const spent = ["2026-07", "2026-08"].reduce((sum, period) => sum + metrics(paid, period).invoice + metrics(paid, period).cash, 0);
  assert.equal(spent, 10000, "despesa contada uma única vez");
  // Com cartão e mês da fatura explícitos na origem, a conciliação é comprovável e gera só o pagamento.
  const linked = posted(await simulate(withPurchases, payment));
  assert.equal(linked.entryLedger.operations.length, 2);
  assert.equal(linked.entryLedger.invoicePayments[0].invoiceId, invoice.id);
  // Sem cartão nem fatura na origem, o pagamento não é conciliado nem vira despesa por conta própria.
  const vague = await csv([["2026-08-05", "Pagamento da fatura", "-100,00", "", "Conta Corrente Teste", "BRL", "Pago", "2026-08-05"]]);
  const vagueResult = await simulate(withPurchases, vague);
  assert.equal(vagueResult.next, undefined);
  assert.equal(vagueResult.preview.rows[0].status, "blocked");
  assert.match(vagueResult.preview.rows[0].issues.join(" "), /Identifique a fatura/);
  pass("pagamento de fatura", "fatura de 10.000 quitada, conta −10.000, despesa contada uma vez");
}

// 4. Parcelamento: soma igual ao contratado, com ajuste de centavos, e vínculo com a compra.
{
  const file = await csv([1, 2, 3].map(n => ["2026-07-09", `Notebook ${n}/3`, n === 1 ? "-33,34" : "-33,33", "Compra no cartão", "", "BRL", "", "",
    "Cartão principal", `2026-${String(7 + n).padStart(2, "0")}`, String(n), "3"]));
  const purchase = { key: "notebook", originalCents: 10000 };
  const partial = await simulate(base, file, select(file, () => ({ fields: { cardConfirmed: true, purchase } })).slice(0, 2));
  assert.equal(partial.next, undefined, "parcelamento incompleto não pode ser gravado como compra inteira");
  const state = posted(await simulate(base, file, select(file, () => ({ fields: { cardConfirmed: true, purchase } }))));
  const ops = state.entryLedger.operations;
  assert.equal(state.entryLedger.purchases.length, 1);
  assert.equal(state.entryLedger.purchases[0].contractedCents, 10000);
  assert.equal(ops.reduce((sum, row) => sum + row.amountCents, 0), 10000);
  assert.deepEqual(ops.map(row => [row.installmentNumber, row.period]), [[1, "2026-08"], [2, "2026-09"], [3, "2026-10"]]);
  assert.ok(ops.every(row => row.purchaseId === state.entryLedger.purchases[0].id));
  pass("parcelamento", "3 parcelas somando 10.000 centavos, vinculadas à compra");
}

// 5. Transferência: não é receita nem despesa.
{
  const file = await csv([
    ["2026-07-01", "Reserva", "-200,00", "Transferência", "Conta Corrente Teste", "BRL", "Pago", "2026-07-01", "", "", "", "", "Poupança Teste"],
  ]);
  const state = posted(await simulate(base, file));
  assert.equal(state.entryLedger.transfers.length, 1);
  assert.equal(state.entryLedger.operations.length, 0);
  assert.equal(accountVariation(state.entryLedger, "a"), -20000);
  assert.equal(accountVariation(state.entryLedger, "b"), 20000);
  assert.equal(metrics(state, "2026-07").income, 0);
  assert.equal(metrics(state, "2026-07").cash, 0);
  pass("transferência", "conta −20.000, poupança +20.000, sem receita nem despesa");
}

// 6. Reembolso prometido não é dinheiro recebido.
{
  const file = await csv([["2026-07-15", "Reembolso do jantar", "45,00", "Reembolso", "Conta Corrente Teste", "BRL", "Pendente"]]);
  const state = posted(await simulate(base, file));
  assert.equal(metrics(state, "2026-07").pending, 4500);
  assert.equal(metrics(state, "2026-07").received, 0);
  assert.equal(accountVariation(state.entryLedger, "a"), 0);
  pass("reembolso prometido", "4.500 pendentes, zero recebido, saldo intacto");
}

// 7. Receitas e despesas pendentes: só a liquidação mexe no saldo.
{
  const file = await csv([
    ["2026-07-05", "Salário", "3.200,00", "Receita", "Conta Corrente Teste", "BRL", "Recebido", "2026-07-05", "", "", "", "", "", "Salário"],
    ["2026-07-20", "Freelance", "500,00", "Receita", "Conta Corrente Teste", "BRL", "Pendente"],
    ["2026-07-10", "Energia", "-122,01", "Despesa", "Conta Corrente Teste", "BRL", "Pendente", "", "", "", "", "", "", "", "2026-07-15"],
    ["2026-07-08", "Ônibus", "-0,10", "Despesa", "Conta Corrente Teste", "BRL", "Pago", "2026-07-08", "", "", "", "", "", "Transporte"],
    ["2026-07-09", "Metrô", "-0,20", "Despesa", "Conta Corrente Teste", "BRL", "Pago", "2026-07-09", "", "", "", "", "", "Transporte"],
  ]);
  const state = posted(await simulate(base, file));
  const ops = state.entryLedger.operations;
  assert.deepEqual(ops.map(row => row.amountCents), [320000, 50000, 12201, 10, 20]);
  assert.equal(accountVariation(state.entryLedger, "a"), 320000 - 30, "pendentes não alteram o saldo; centavos exatos");
  assert.equal(metrics(state, "2026-07").income, 320000);
  pass("receitas e pendentes", "saldo +319.970 centavos; 0,10 + 0,20 = 30 centavos exatos");
}

// 8. Duplicidades: coincidência de valor não basta; a mesma linha reimportada é bloqueada.
{
  const rows = [
    ["2026-07-11", "Padaria", "-12,34", "Despesa", "Conta Corrente Teste", "BRL", "Pago", "2026-07-11"],
    ["2026-07-11", "Farmácia", "-12,34", "Despesa", "Conta Corrente Teste", "BRL", "Pago", "2026-07-11"],
    ["2026-07-12", "Padaria", "-12,34", "Despesa", "Poupança Teste", "BRL", "Pago", "2026-07-12"],
  ];
  const first = await csv(rows);
  const check = await simulate(base, first);
  assert.deepEqual(check.preview.rows.map(row => row.duplicate.status), ["new", "new", "new"], "valores iguais com descrição ou conta diferente são novos");
  const state = posted(check);
  const again = await simulate(state, first);
  assert.ok(again.preview.rows.every(row => row.duplicate.status === "proven"));
  assert.equal(again.next, undefined);
  const otherFile = await csv([rows[0]]);
  const similar = await simulate(state, otherFile);
  assert.equal(similar.preview.rows[0].duplicate.status, "possible", "mesma movimentação em outro arquivo pede confirmação");
  assert.equal(similar.next, undefined);
  assert.equal(posted(await simulate(state, otherFile, select(otherFile, () => ({ allowSimilar: true })))).entryLedger.operations.length, 4);
  pass("duplicidades", "3 iguais em valor e novas; reimportação comprovada; semelhante só com autorização");
}

// 9. Dados incompletos, conta inexistente, categoria incompatível e moeda diferente.
{
  const file = await csv([
    ["", "Sem data", "-10,00", "Despesa", "Conta Corrente Teste", "BRL", "Pendente"],
    ["2026-07-10", "Sem valor", "", "Despesa", "Conta Corrente Teste", "BRL", "Pendente"],
    ["2026-02-30", "Data impossível", "-10,00", "Despesa", "Conta Corrente Teste", "BRL", "Pendente"],
    ["2026-07-10", "Conta inexistente", "-10,00", "Despesa", "Banco Que Não Existe", "BRL", "Pendente"],
    ["2026-07-10", "Categoria de receita", "-10,00", "Despesa", "Conta Corrente Teste", "BRL", "Pendente", "", "", "", "", "", "", "Salário"],
    ["2026-07-10", "Em dólar", "-10,00", "Despesa", "Conta Corrente Teste", "USD", "Pendente"],
  ]);
  const before = JSON.stringify(base);
  const result = await simulate(base, file);
  const byName = Object.fromEntries(file.candidates.map((candidate, i) => [candidate.fields.description.value, result.preview.rows[i]]));
  for (const name of ["Sem data", "Sem valor", "Data impossível", "Conta inexistente", "Em dólar"])
    assert.equal(byName[name]?.status ?? "ignored", name in byName ? "blocked" : "ignored", name + ": " + JSON.stringify(byName[name]));
  // Simplificação: a categoria incompatível nunca é gravada; a linha entra sem categoria (o painel "Falta só escolher" oferece associar).
  const incompatible = await csv([["2026-07-10", "Categoria de receita", "-10,00", "Despesa", "Conta Corrente Teste", "BRL", "Pendente", "", "", "", "", "", "", "Salário"]]);
  const withoutCategory = posted(await simulate(base, incompatible)).entryLedger.operations[0];
  assert.equal(withoutCategory.type, "expense");
  assert.equal(withoutCategory.categoryId ?? null, null, "categoria incompatível não pode ser aceita");
  assert.equal(result.next, undefined);
  assert.equal(JSON.stringify(base), before);
  assert.equal(base.entryLedger.accounts.length, 3, "nenhuma conta criada automaticamente");
  const statuses = ["Sem data", "Sem valor", "Data impossível", "Conta inexistente", "Categoria de receita", "Em dólar"]
    .map(name => `${name}: ${byName[name]?.status ?? "ignorada na leitura"}`);
  pass("dados inválidos", statuses.join("; "));
}

// 10. "Pago" numa compra no cartão é evidência da origem, não quitação nem saída de caixa.
{
  const file = await csv([["2026-07-09", "Combustível", "-87,17", "Compra no cartão", "", "BRL", "Pago", "", "Cartão principal", "", "", "", "", "Transporte"]]);
  const state = posted(await simulate(base, file, select(file, () => ({ fields: { cardConfirmed: true } }))));
  assert.equal(state.entryLedger.operations[0].type, "card");
  assert.equal(state.entryLedger.settlements.length, 0);
  assert.equal(state.entryLedger.invoicePayments.length, 0);
  assert.equal(accountVariation(state.entryLedger, "a"), 0);
  pass("compra marcada como paga", "continua compra no cartão, sem liquidação nem pagamento de fatura");
}

// 11. Pagamento parcial e pagamento acima do saldo da fatura.
{
  const purchase = await csv([["2026-07-09", "Compra parcial", "-100,00", "Compra no cartão", "", "BRL", "", "", "Cartão principal", "2026-08"]]);
  const state = posted(await simulate(base, purchase, select(purchase, () => ({ fields: { cardConfirmed: true } }))));
  const invoice = state.entryLedger.invoices[0];
  const partial = await csv([["2026-08-05", "Pagamento da fatura", "-30,00", "", "Conta Corrente Teste", "BRL", "Pago", "2026-08-05", "Cartão principal", "2026-08"]]);
  const afterPartial = posted(await simulate(state, partial));
  assert.equal(invoiceBalance(afterPartial.entryLedger, invoice.id).remaining, 7000);
  const over = await csv([["2026-08-06", "Pagamento da fatura", "-80,00", "", "Conta Corrente Teste", "BRL", "Pago", "2026-08-06", "Cartão principal", "2026-08"]]);
  const overResult = await simulate(afterPartial, over);
  assert.equal(overResult.next, undefined, "pagamento acima do saldo da fatura exige revisão: " + issues(overResult));
  pass("pagamento parcial e excedente", "restam 7.000 após 3.000 pagos; pagamento de 8.000 bloqueado");
}

// 12. Reversão do lote devolve saldos, faturas e coleções ao estado anterior.
{
  const file = await csv([
    ["2026-07-05", "Salário", "3.200,00", "Receita", "Conta Corrente Teste", "BRL", "Recebido", "2026-07-05"],
    ["2026-07-09", "Combustível", "-87,17", "Compra no cartão", "", "BRL", "", "", "Cartão principal", "", "", "", "", "Transporte"],
    ["2026-07-01", "Reserva", "-200,00", "Transferência", "Conta Corrente Teste", "BRL", "Pago", "2026-07-01", "", "", "", "", "Poupança Teste"],
  ]);
  const state = posted(await simulate(base, file, select(file, () => ({ fields: { cardConfirmed: true } }))));
  assert.equal(accountVariation(state.entryLedger, "a"), 320000 - 20000);
  const reversal = await simulateReversal(state, state.importHistory.batches[0].id, "2026-12-26T12:00:00.000Z");
  const back = reversal.next;
  for (const key of ["operations", "settlements", "transfers", "invoicePayments", "purchases"])
    assert.deepEqual(back.entryLedger[key], base.entryLedger[key], key);
  assert.equal(accountVariation(back.entryLedger, "a"), 0);
  assert.equal(accountVariation(back.entryLedger, "b"), 0);
  assert.ok(back.importHistory.batches[0].reversedAt);
  pass("reversão", "receita, compra e transferência desfeitas; saldos zerados; histórico preservado");
}

console.log(`PASS ${results.length} cenários financeiros do Importador.`);
