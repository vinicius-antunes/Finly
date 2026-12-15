import { firstInvoice, monthOffset } from "../../entry-system/credit/dates.ts";
import { dateOK, periodOK } from "../../entry-system/schema.ts";
import type { LedgerDraft } from "../../entry-system/contracts.ts";
import type { Candidate } from "../interpretation/contracts.ts";
import { key, rawText } from "../interpretation/normalize.ts";
import { investmentDirection, investmentMovement, investmentReason } from "../interpretation/classify.ts";
import { informedBalance, type Investments } from "../../investments/model.ts";
import type { ConfirmedFields, ImportSelection, PreparedCandidate } from "./contracts.ts";

export function reviewedFields(candidate: Candidate, selection: ImportSelection): ConfirmedFields {
  const { fields: f } = candidate;
  return {
    description: f.description.value, amountCents: f.amountCents.value, currency: f.currency.value,
    nature: f.nature.value, period: f.period.value, operationDate: f.operationDate.value,
    invoicePeriod: f.invoicePeriod.value, dueDate: f.dueDate.value, settlementDate: f.settlementDate.value,
    accountId: f.accountId.confidence === "secure" ? f.accountId.value : undefined,
    destinationId: f.destinationId.confidence === "secure" ? f.destinationId.value : undefined,
    cardId: f.cardId.confidence === "secure" ? f.cardId.value : undefined,
    categoryId: f.categoryId.confidence === "secure" ? f.categoryId.value : undefined,
    cardConfirmed: f.cardConfirmed?.value, status: f.status.value, ...selection.fields,
  };
}

export function validationCatalog(ledger: LedgerDraft, investments?: Investments) {
  return {
    accounts: new Map(ledger.accounts.map(account => [account.id, account])),
    cards: new Map(ledger.cards.map(card => [card.id, card])),
    categories: new Map(ledger.categories.map(category => [category.id, category])),
    investments: new Map((investments?.items ?? []).map(item => [item.id, item])),
  };
}
export type ValidationCatalog = ReturnType<typeof validationCatalog>;
export function comparisonFields(input: ConfirmedFields, candidate: Candidate, catalog: ValidationCatalog) {
  if (input.nature !== "card" || input.invoicePeriod || !input.cardId || !dateOK(input.operationDate)) return input;
  const card = catalog.cards.get(input.cardId);
  if (!card?.closingDay || !card.dueDay || !card.onClosingDay) return input;
  const part = candidate.fields.installment.value?.number ?? 1;
  try {
    return { ...input, invoicePeriod: monthOffset(firstInvoice(card, input.operationDate).period, part - 1) };
  } catch {
    // The row validator reports dates outside the supported ledger calendar.
    return input;
  }
}
/** Direction chosen in review, or read from the source text and sign. */
export function investmentKindOf(candidate: Candidate, f: ConfirmedFields) {
  return f.investmentKind ?? investmentDirection(key(rawText(candidate.original.kind) + " " + rawText(candidate.original.description)), f.amountCents);
}
const investmentDate = (f: ConfirmedFields) => f.settlementDate ?? f.operationDate;
/** Last date already recorded in the investment: new movements cannot come before it. */
export function investmentLastDate(item: Investments["items"][number]) {
  const dates = [item.startDate, item.movements.at(-1)?.date, item.statements.at(-1)?.date].filter((d): d is string => !!d).sort();
  return dates.at(-1)!;
}

export function activeCash(catalog: ValidationCatalog, id?: string) {
  const account = id && catalog.accounts.get(id);
  return !!account && !account.archived && account.type !== "credit_card";
}

export function validateCandidate(input: PreparedCandidate, catalog: ValidationCatalog, today: string) {
  rowProblems(input, catalog, today).forEach(problem => input.row.issues.push(problem.message));
}

export function rowProblems({ candidate, fields: f, selected }: Omit<PreparedCandidate, "row">,
  catalog: ValidationCatalog, today: string) {
  const problems: { message: string; field?: keyof ConfirmedFields }[] = [];
  const issue = (message: string, field?: keyof ConfirmedFields) => problems.push({ message, field });
  if ((candidate.needsReview || candidate.hidden || Object.keys(selected.fields ?? {}).length) && !selected.reviewed)
    issue("Confirme as evidências ou corrija os campos da linha.");
  if (f.currency !== "BRL" || (candidate.fields.currency.value && candidate.fields.currency.value !== "BRL"))
    issue("O arquivo indica moeda incompatível. Inclua somente valores comprovados em reais.", "currency");
  if (typeof f.description !== "string" || !f.description.trim() || f.description.trim().length > 100)
    issue("Informe uma descrição de até 100 caracteres.", "description");
  const originalDescription = key(rawText(candidate.original.description));
  if (/^(?:total|subtotal|saldo|valor(?: total)?) (?:da|desta) fatura$/.test(originalDescription) ||
    (/^(?:total a pagar|saldo anterior)$/.test(originalDescription) && (f.cardId || f.invoicePeriod || f.nature === "card")))
    issue("O total da fatura é um resumo. Selecione apenas as compras ou os pagamentos comprovados.");
  if (typeof f.amountCents !== "number" || !Number.isSafeInteger(f.amountCents) || (f.amountCents === 0 && !f.reimbursementOf))
    issue("Informe um valor diferente de zero em centavos inteiros seguros.", "amountCents");
  if (!f.nature || f.nature === "unknown") issue("Confirme a natureza da movimentação.", "nature");
  if ((f.nature === "income" || f.nature === "expense" || f.nature === "card") &&
    investmentMovement(key(rawText(candidate.original.kind) + " " + rawText(candidate.original.description))))
    issue(investmentReason + " Deixe esta linha fora do lote.", "nature");
  if (!periodOK(f.period)) issue("Informe uma competência válida entre 2000 e 2099.", "period");
  if (!dateOK(f.operationDate)) issue("Informe a data completa da operação comprovada na origem.", "operationDate");
  if (f.invoicePeriod !== undefined && !periodOK(f.invoicePeriod)) issue("A competência da fatura é inválida.", "invoicePeriod");
  if (f.dueDate !== undefined && !dateOK(f.dueDate)) issue("O vencimento informado é inválido.", "dueDate");
  if (f.settlementDate !== undefined && (!dateOK(f.settlementDate) || f.settlementDate > today ||
    (dateOK(f.operationDate) && f.settlementDate < f.operationDate)))
    issue("Confira a data efetiva. Ela deve estar entre a operação e a data da revisão.", "settlementDate");
  const investment = f.nature === "investment";
  if (f.status !== "settled" && f.status !== "pending" && f.nature !== "card" && !investment)
    issue("Confirme se a movimentação está pendente ou liquidada.", "status");
  if (f.status === "cancelled") issue("Revise o cancelamento no registro de origem.", "status");
  if (f.status === "settled" && f.nature !== "card" && !investment && !f.settlementDate)
    issue("Informe a data efetiva da liquidação.", "settlementDate");
  if (f.status === "pending" && f.nature !== "card" && !investment && f.settlementDate)
    issue("A data efetiva da liquidação diverge da situação pendente.", "status");
  if (f.nature === "invoice-payment" && !f.invoiceId && !(f.cardId && (f.invoicePeriod || dateOK(f.dueDate))))
    issue("Identifique a fatura correta por cartão, competência ou vencimento.", "invoiceId");
  if (f.nature === "reversal" && !f.reversesId)
    issue("Selecione a liquidação ou o pagamento original para estornar.", "reversesId");
  if (f.nature === "income" && (f.amountCents ?? 0) < 0)
    issue("Uma receita com sinal negativo exige revisão de natureza.", "nature");
  if (f.nature !== "card" && !activeCash(catalog, f.accountId)) issue("Escolha uma conta de caixa ativa.", "accountId");
  if (f.nature === "card") {
    const card = f.cardId ? catalog.cards.get(f.cardId) : undefined;
    const linkedAccount = card && catalog.accounts.get(card.accountId);
    if (!card || card.archived || linkedAccount?.type !== "credit_card" || linkedAccount.archived)
      issue("Escolha um cartão ativo.", "cardId");
    if (card && (f.accountId ? f.accountId !== card.accountId : rawText(candidate.original.account)))
      issue("A conta informada não corresponde ao cartão.", "accountId");
    if (typeof f.cardConfirmed !== "boolean") issue("Confirme a situação da compra no cartão.", "cardConfirmed");
    if (f.status === "settled" || f.settlementDate) issue("Registre a quitação do cartão como pagamento da fatura.", "status");
  }
  if (f.categoryId) {
    const category = catalog.categories.get(f.categoryId);
    if (!category || category.archived || !f.nature || f.nature === "unknown" || f.nature === "invoice-payment" ||
      f.nature === "reversal" || f.nature === "investment" || !category.types.includes(f.nature))
      issue("Escolha uma categoria ativa e compatível com a movimentação.", "categoryId");
  } else if (f.categoryId !== null && candidate.original.category && !investment)
    issue("Confira a categoria da origem ou indique que a linha ficará sem categoria.", "categoryId");
  if (f.nature !== "card" && f.nature !== "invoice-payment" && f.nature !== "reversal" &&
    (f.cardId || f.invoiceId || f.invoicePeriod)) issue("Revise os vínculos de cartão e fatura desta movimentação.");
  if (f.reimbursementOf && (f.amountCents !== 0 || !f.reimbursement))
    issue("Linha de reembolso sem compra de origem ou sem valor.", "reimbursement");
  if (f.reimbursement && (!f.reimbursement.personLabel.trim() || f.reimbursement.personLabel.length > 100 ||
    !Number.isSafeInteger(f.reimbursement.amountCents) || f.reimbursement.amountCents <= 0 ||
    (f.nature !== "card" && f.nature !== "expense")))
    issue("Confira o valor e a pessoa do reembolso.", "reimbursement");
  if (investment) {
    const item = f.investmentId ? catalog.investments.get(f.investmentId) : undefined;
    const kind = investmentKindOf(candidate, f);
    if (!item) issue("Escolha o investimento.", "investmentId");
    else if (item.archived) issue("Este investimento está arquivado. Escolha outro ou reative em Investimentos.", "investmentId");
    if (!kind) issue("Indique se é aplicação ou resgate.", "investmentKind");
    if (item && dateOK(investmentDate(f)) && investmentDate(f)! < investmentLastDate(item))
      issue("A data é anterior à última movimentação ou ao último saldo deste investimento.", "operationDate");
    if (item && kind === "withdrawal" && Math.abs(f.amountCents ?? 0) > informedBalance(item).cents)
      issue("O resgate é maior que o saldo informado do investimento.", "amountCents");
    if (f.status === "pending") issue("Aplicação ou resgate entra como já realizado.", "status");
  } else if (f.investmentId || f.investmentKind) issue("Investimento é usado apenas em aplicação ou resgate.");
  if (f.nature !== "transfer" && f.destinationId) issue("Conta de destino é usada apenas em transferências.");
  if (f.reimbursementOperationId && (f.nature !== "reimbursement" || f.status !== "settled"))
    issue("Vincule um reembolso existente somente para registrar um recebimento confirmado.", "reimbursementOperationId");
  if (candidate.ofxFields?.some(field => field.path?.at(-1) === "CORRECTFITID") ||
    /^(?:correcao|retificacao|cancellation|cancelamento|correction)$/.test(key(rawText(candidate.original.kind))))
    issue("A linha referencia uma correção bancária. Revise a operação original antes de incluí-la.");
  if (candidate.ofxFields?.some(field => field.path?.at(-1) === "REVERSALFITID") && f.nature !== "reversal")
    issue("A origem referencia um estorno. Confira o vínculo com a movimentação original.");
  if (f.nature !== "card" && candidate.fields.installment.sources.length)
    issue("Revise os dados de parcelamento e o vínculo com a compra antes de incluir.");
  return problems;
}

/** Resgates of one batch, in date order, cannot take an investment below zero. */
export function investmentBatchProblems(entries: readonly Omit<PreparedCandidate, "row">[], catalog: ValidationCatalog) {
  const problems = new Map<string, string>();
  const byInvestment = new Map<string, Omit<PreparedCandidate, "row">[]>();
  for (const entry of entries) if (entry.fields.nature === "investment" && entry.fields.investmentId)
    byInvestment.set(entry.fields.investmentId, [...byInvestment.get(entry.fields.investmentId) ?? [], entry]);
  for (const [id, rows] of byInvestment) {
    const item = catalog.investments.get(id);
    if (!item) continue;
    let balance = BigInt(informedBalance(item).cents);
    const ordered = [...rows].sort((a, b) => (investmentDate(a.fields) ?? "").localeCompare(investmentDate(b.fields) ?? "") ||
      (investmentKindOf(a.candidate, a.fields) === "deposit" ? -1 : 1));
    for (const entry of ordered) {
      const cents = BigInt(Math.abs(entry.fields.amountCents ?? 0));
      if (investmentKindOf(entry.candidate, entry.fields) === "deposit") balance += cents;
      else if ((balance -= cents) < 0n) problems.set(entry.candidate.id, "Os resgates deste lote passam do saldo informado do investimento.");
    }
  }
  return problems;
}
