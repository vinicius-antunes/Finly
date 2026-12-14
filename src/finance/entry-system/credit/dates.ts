import type { Card, LedgerDraft } from "../contracts.ts";
import { dateOK, periodOK } from "../schema.ts";
import { validateFinancialLedger } from "../finance.ts";
export function monthOffset(period: string, delta: number) {
  if (!periodOK(period) || !Number.isInteger(delta))
    throw Error("Mês de referência inválido");
  const [y, m] = period.split("-").map(Number),
    d = new Date(Date.UTC(y, m - 1 + delta, 1));
  const result = d.toISOString().slice(0, 7);
  if (!periodOK(result)) throw Error("Mês de referência fora do intervalo suportado");
  return result;
}
export function dateInMonth(period: string, day: number) {
  if (!periodOK(period) || !Number.isInteger(day) || day < 1 || day > 31)
    throw Error("Data inválida");
  const [y, m] = period.split("-").map(Number),
    last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${period}-${String(Math.min(day, last)).padStart(2, "0")}`;
}
export const invoiceBeforePurchase = "A fatura não pode ser anterior ao mês da compra.";
export function firstInvoice(card: Card, date: string, manualPeriod?: string) {
  if (!dateOK(date)) throw Error("Data da compra inválida");
  if (manualPeriod !== undefined) {
    if (!periodOK(manualPeriod)) throw Error("Mês de referência manual inválido");
    if (manualPeriod < date.slice(0, 7)) throw Error(invoiceBeforePurchase);
    return {
      period: manualPeriod,
      dueDate: card.dueDay ? dateInMonth(manualPeriod, card.dueDay) : undefined,
      manual: true,
    };
  }
  if (!card.closingDay || !card.dueDay || !card.onClosingDay)
    throw Error(
      "Configure fechamento, vencimento e regra de fechamento, ou informe o mês de referência manual",
    );
  let closingMonth = date.slice(0, 7);
  const closing = dateInMonth(closingMonth, card.closingDay);
  if (date > closing || (date === closing && card.onClosingDay === "next"))
    closingMonth = monthOffset(closingMonth, 1);
  const period =
    dateInMonth(closingMonth, card.dueDay) <=
    dateInMonth(closingMonth, card.closingDay)
      ? monthOffset(closingMonth, 1)
      : closingMonth;
  return { period, dueDate: dateInMonth(period, card.dueDay), manual: false };
}
export function shiftDate(date: string, days: number) {
  const value = new Date(date + "T12:00:00Z");
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0,10);
}

/** A purchase estimate is useful only if the configuration moves its due date later. */
export function bestPurchaseDay(card: Card, closing: string) {
  if (!card.closingDay || !card.dueDay || !card.onClosingDay) return;
  const candidate = card.onClosingDay === "next" ? closing : shiftDate(closing, 1);
  const previous = shiftDate(candidate, -1);
  if (!dateOK(candidate) || !dateOK(previous)) return;
  try {
    const nextDue = firstInvoice(card, candidate).dueDate!;
    const priorDue = firstInvoice(card, previous).dueDate!;
    return nextDue > priorDue ? candidate : undefined;
  } catch {
    // At the end of the supported calendar the next invoice may fall outside it.
    return undefined;
  }
}

/** Find the first upcoming date from the same estimates shown in the calendar. */
export function nextBestPurchaseDay(card: Card, today: string) {
  if (!card.closingDay || !card.dueDay || !card.onClosingDay || !dateOK(today)) return;
  // Include last month's closing when its candidate is the first of this month.
  const yesterday = shiftDate(today, -1);
  let period = (dateOK(yesterday) ? yesterday : today).slice(0, 7);
  // A shortened month can make two close cycles fall on the same invoice.
  for (let i = 0; i < 4; i++) {
    const date = bestPurchaseDay(card, dateInMonth(period, card.closingDay));
    if (date && date >= today) return date;
    if (period === "2099-12") return;
    period = monthOffset(period, 1);
  }
}

export function configureCard(l: LedgerDraft, card: Card) {
  const account = l.accounts.find((x) => x.id === card.accountId);
  if (!account || account.type !== "credit_card")
    throw Error("Selecione uma conta de cartão existente");
  const old = l.cards.find((x) => x.id === card.id);
  if (
    old &&
    old.accountId !== card.accountId &&
    l.operations.some((x) => x.cardId === card.id)
  )
    throw Error("Cartão com histórico não pode trocar de conta");
  const next = {
    ...l,
    cards: old
      ? l.cards.map((x) => (x.id === card.id ? structuredClone(card) : x))
      : [...l.cards, structuredClone(card)],
  };
  validateFinancialLedger(next);
  return next;
}
