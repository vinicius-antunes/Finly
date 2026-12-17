import type { LedgerDraft } from "../contracts.ts";
import { validateFinancialLedger } from "../finance.ts";
import { dateOK, periodOK } from "../schema.ts";
import { dateInMonth } from "./dates.ts";
import { syncInvoices } from "./purchases.ts";

export type CardCreditInput = {
  id: string;
  cardId: string;
  description: string;
  amountCents: number;
  /** Day the credit or refund was granted. */
  operationDate: string;
  /** Invoice that receives the credit. */
  period: string;
  categoryId?: string;
  note?: string;
};

/**
 * A credit or refund on a card invoice. It is subtracted from the invoice it enters. When the credits are larger
 * than the purchases, the invoice keeps a balance in favour; nothing moves to the next invoice by itself.
 */
export function registerCardCredit(l: LedgerDraft, input: CardCreditInput) {
  const card = l.cards.find(item => item.id === input.cardId);
  if (!card || card.archived) throw Error("Escolha um cartão ativo.");
  if (!Number.isSafeInteger(input.amountCents) || input.amountCents <= 0) throw Error("Informe o valor do crédito.");
  if (!input.description.trim()) throw Error("Informe a descrição do crédito.");
  if (!dateOK(input.operationDate) || !periodOK(input.period)) throw Error("Confira a data e a fatura do crédito.");
  if (input.period < input.operationDate.slice(0, 7)) throw Error("A fatura do crédito não pode ser anterior à data do crédito.");
  if (l.operations.some(item => item.id === input.id)) throw Error("Crédito já registrado.");
  if (input.categoryId && !l.categories.some(item => item.id === input.categoryId && !item.archived))
    throw Error("Escolha uma categoria ativa.");
  const next = structuredClone(l);
  next.operations.push({
    id: input.id, type: "card", credit: true, description: input.description.trim(), amountCents: input.amountCents,
    operationDate: input.operationDate, period: input.period,
    ...(card.dueDay ? { dueDate: dateInMonth(input.period, card.dueDay) } : {}),
    cardId: card.id, accountId: card.accountId, confirmed: true, cancelled: false,
    ...(input.categoryId ? { categoryId: input.categoryId } : {}), ...(input.note ? { note: input.note } : {}),
  });
  const synced = syncInvoices(next);
  validateFinancialLedger(synced);
  return synced;
}
