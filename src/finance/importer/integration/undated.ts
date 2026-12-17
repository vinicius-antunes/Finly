import type { Card } from "../../entry-system/contracts.ts";
import { dateInMonth, firstInvoice, shiftDate } from "../../entry-system/credit/dates.ts";
import { periodOK } from "../../entry-system/schema.ts";
import type { Candidate } from "../interpretation/contracts.ts";
import { rawText } from "../interpretation/normalize.ts";
import type { ConfirmedFields } from "./contracts.ts";

/** A card row with no date or month in the file: the person says which invoice the whole table belongs to. */
export function undatedCardRow(candidate: Candidate, fields: ConfirmedFields) {
  return fields.nature === "card" && !rawText(candidate.original.operationDate) && !rawText(candidate.original.period) &&
    !rawText(candidate.original.invoicePeriod) && fields.operationDate === undefined;
}

/**
 * Fields for a card row placed in the invoice the person chose. The purchase day is not in the file, so it is
 * estimated as the last day that still enters that invoice, or today when that day has not come yet. A part such as "03/04" is only the charge of this
 * invoice: the other parts are not in the file and are not recreated.
 */
export function undatedInvoiceFields(candidate: Candidate, card: Card, invoice: string, today?: string): ConfirmedFields | undefined {
  if (!periodOK(invoice)) return undefined;
  const part = candidate.fields.installment.value;
  const first = invoice;
  let operationDate: string | undefined;
  try {
    // Latest day whose purchase falls in the first invoice: scanning back from the end of that month covers any closing day.
    // A purchase listed in the file already happened: the estimate never goes past today when the invoice allows it.
    let latest: string | undefined;
    for (let day = dateInMonth(first, 31), steps = 0; steps < 62; day = shiftDate(day, -1), steps++) {
      if (firstInvoice(card, day).period !== first) continue;
      latest ??= day;
      if (!today || day <= today) { operationDate = day; break; }
    }
    operationDate ??= latest;
  } catch {
    // Card without closing rules: the invoice stays the one chosen and the purchase is placed on its first day.
    operationDate = first + "-01";
  }
  if (!operationDate) return undefined;
  return { operationDate, period: invoice, invoicePeriod: invoice, ...(!candidate.creditOnCard && ((part?.count ?? 0) > 1 || (part?.number ?? 0) > 1) ? { standalonePart: true as const } : {}),
    ...(card.dueDay ? { dueDate: dateInMonth(invoice, card.dueDay) } : {}) };
}
