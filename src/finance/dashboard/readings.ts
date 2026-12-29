import { financialEvents, shiftDate } from "../calendar/events.ts";
import { cardCommitted, checkedSum, invoiceBalance } from "../entry-system/finance.ts";
import { configurationAt, recurrenceDates } from "../entry-system/credit/recurrences.ts";
import { dateInMonth } from "../entry-system/credit/dates.ts";
import { dateOK } from "../entry-system/schema.ts";
import { metrics, offset, type State } from "../model.ts";
import { overviewDetails } from "../overview.ts";
import { ledgerChartEntries } from "../entry-system/state.ts";
import { balance } from "../planning/data.ts";
import { linkedSavings } from "../porquinho/integrations.ts";
import { monthlyLeft, planningTotals } from "../planning/rules.ts";

export function dueReadings(state: State, today: string) {
  const outgoing = new Set(state.entryLedger?.operations.filter(operation =>
    operation.type === "expense").map(operation => operation.id));
  const horizon = shiftDate(today, 30);
  return financialEvents(state, today).filter(event =>
    (event.type === "invoice" || event.source.kind === "operation" && outgoing.has(event.source.id)) &&
    (event.status === "expected" || event.status === "overdue") &&
    event.dateKind !== "Data da operação" && event.date <= horizon
  ).sort((a, b) => Number(b.status === "overdue") - Number(a.status === "overdue") || a.date.localeCompare(b.date));
}

export function goalsReading(state: State, period: string) {
  const active = (state.planning?.goals ?? []).filter(goal => goal.status === "active");
  const totals = planningTotals(state, period);
  return {
    active: active.map(goal => ({ id: goal.id, title: goal.name, saved: balance(goal) + linkedSavings(state, goal.id), target: goal.target,
      planned: !goal.months[period] ? monthlyLeft(state, goal, period) : 0 })),
    reserved: totals.reserved + totals.linked,
  };
}

const normalize = (name: string) => name.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

export function subscriptionReadings(state: State, period: string, today: string) {
  const ledger = state.entryLedger;
  const end = shiftDate(today, 60);
  if (!ledger) return { count: 0, total: 0, next: [] };
  const categories = new Set(ledger.categories.filter(category =>
    [category.name, ...category.previousNames ?? []].some(name => ["assinatura", "assinaturas"].includes(normalize(name)))
  ).map(category => category.id));
  const operations = new Map(ledger.operations.map(operation => [operation.id, operation]));
  const recurrences = ledger.recurrences.filter(rule =>
    (rule.operationType === "expense" || rule.operationType === "card") && categories.has(rule.categoryId ?? "")
  );
  const scheduled = (from: string, to: string) => recurrences.flatMap(rule => recurrenceDates(rule, from, to).flatMap(date => {
    const config = configurationAt(rule, date);
    const occurrence = rule.occurrences.find(item => item.scheduledOn === date);
    const operation = occurrence && operations.get(occurrence.operationId);
    if (operation?.cancelled || !operation && config.status !== "active") return [];
    return [{ id: rule.id, operationId: operation?.id, date, title: operation?.description ?? rule.description ?? "Assinatura",
      amount: operation?.amountCents ?? config.amount }];
  })).sort((a, b) => a.date.localeCompare(b.date));
  return {
    count: recurrences.filter(rule => configurationAt(rule, today).status === "active" &&
      rule.startsOn <= today && (!rule.endsOn || rule.endsOn >= today)).length,
    total: checkedSum(scheduled(period + "-01", dateInMonth(period, 31)).map(item => item.amount)),
    next: scheduled(today, dateOK(end) ? end : "2099-12-31"),
  };
}

export function limitReadings(state: State) {
  const ledger = state.entryLedger;
  return ledger?.cards.filter(card => !card.archived).map(card => ({
    id: card.id, title: card.name, limit: card.limitCents, used: cardCommitted(ledger, card.id),
  })) ?? [];
}

export function categoryReadings(state: State, period: string) {
  const groups = new Map<string, number>();
  for (const row of ledgerChartEntries(state)) {
    if (row.period !== period || (row.legacyKind !== "out" && (row.legacyKind !== "credit" || !row.confirmed))) continue;
    const label = row.category.trim() || "Sem categoria";
    groups.set(label, checkedSum([groups.get(label) ?? 0, row.amountCents]));
  }
  return [...groups].map(([label, recorded]) => ({ label, recorded })).sort((a, b) => b.recorded - a.recorded);
}

export function comparisonReadings(state: State, period: string, month = metrics(state, period)) {
  const details = overviewDetails(state, period);
  const ledger = state.entryLedger;
  const paidInvoices = ledger?.invoices.filter(invoice => invoice.period === period)
    .map(invoice => invoiceBalance(ledger, invoice.id).paid) ?? [];
  const legacyPaid = state.invoiceStatuses[period] === "paid"
    ? state.transactions.filter(row => row.period === period && row.legacyKind === "credit").map(row => row.amountCents) : [];
  const paidExpenses = checkedSum([details.expensePaid, ...paidInvoices, ...legacyPaid]);
  return [
    { label: "Receitas", recorded: month.income, expected: Math.max(0, details.incomeExpected - month.income) },
    { label: "Despesas", recorded: paidExpenses, expected: Math.max(0, checkedSum([month.cash, month.invoice]) - paidExpenses) },
  ];
}

export function historyReadings(state: State, period: string) {
  const funds = new Set(state.entryLedger?.accounts.filter(account => account.type !== "credit_card").map(account => account.id));
  const dates = new Set([
    ...state.transactions.filter(row => row.status === "received" && row.legacyKind !== "credit").map(row => row.period),
    ...(state.entryLedger?.settlements ?? []).filter(item => funds.has(item.accountId)).map(item => item.date.slice(0, 7)),
    ...(state.entryLedger?.invoicePayments ?? []).filter(item => funds.has(item.accountId)).map(item => item.date.slice(0, 7)),
  ]);
  const [year, monthIndex] = period.split("-").map(Number);
  const length = Math.min(6, (year - 2000) * 12 + monthIndex);
  return Array.from({ length }, (_, index) => offset(period, index + 1 - length)).flatMap(month => {
    if (!dates.has(month) && month !== period) return [];
    const details = overviewDetails(state, month);
    return [{ label: month, recorded: dates.has(month) ? details.recordedCash : undefined,
      expected: month === period ? details.projection : undefined }];
  });
}
