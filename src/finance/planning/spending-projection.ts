import { normalizeCategory } from "../entry-system/catalog.ts";
import { cardAmount, checkedSum, invoiceBalance, settlementTotals } from "../entry-system/finance.ts";
import { dateInMonth } from "../entry-system/credit/dates.ts";
import { configurationAt, recurrenceDates } from "../entry-system/credit/recurrences.ts";
import { offset, type State } from "../model.ts";

export const projectionLengths = [6, 12, 60] as const;
export type ProjectionLength = (typeof projectionLengths)[number];
export type ProjectionItem = {
  id: string;
  title: string;
  /** monthly/annual: recurrence. installment: remaining parts of a purchase. variable: average of the closed months. */
  kind: "monthly" | "annual" | "installment" | "variable";
  /** One amount in cents for each projected month. */
  months: number[];
  total: number;
  /** Charges inside the projected window. */
  count: number;
  /** Amount of one charge, or the monthly average. Undefined when the charges differ. */
  unit?: number;
  lastPeriod?: string;
};
export type ProjectionCategory = {
  id: string;
  name: string;
  items: ProjectionItem[];
  months: number[];
  total: number;
  /** Fixed monthly charges plus the average, without annual charges and installments. */
  perMonth: number;
  /** Spending of each month used in the average. */
  history: number[];
};
export type SpendingProjection = {
  periods: string[];
  historyPeriods: string[];
  /** The average only has the current month, which is not over yet. */
  partialHistory: boolean;
  categories: ProjectionCategory[];
  unused: string[];
  total: number;
  fixed: number;
  variable: number;
  installments: number;
};

type OneOff = { category: string; period: string; amount: number };
type Part = OneOff & { purchase: string; title: string };
const NO_CATEGORY = "Sem categoria";
const HISTORY_MONTHS = 3;

/** Expenses only, read from what is already registered. Never saves, and never a forecast of balance.
 * Starts in the month after `today`. A card recurrence counts in the month of the charge. */
export function spendingProjection(state: State, today: string, length: ProjectionLength): SpendingProjection {
  const current = today.slice(0, 7);
  const periods = Array.from({ length }, (_, index) => offset(current, index + 1));
  const position = new Map(periods.map((period, index) => [period, index]));
  const ledger = state.entryLedger;
  const names = new Map<string, string>();
  const categoryKey = (name: string) => {
    const label = name.trim() || NO_CATEGORY;
    const key = normalizeCategory(label);
    if (!names.has(key)) names.set(key, label);
    return key;
  };
  const ledgerCategories = new Map(ledger?.categories.map((category) => [category.id, category.name]) ?? []);
  // The registered name wins over the spelling of an older entry.
  for (const name of ledgerCategories.values()) categoryKey(name);
  const ledgerKey = (id?: string) => categoryKey(ledgerCategories.get(id ?? "") ?? "");

  const oneOff: OneOff[] = [];
  const parts: Part[] = [];
  for (const row of state.transactions) {
    if (row.legacyKind !== "out" && row.legacyKind !== "credit") continue;
    const entry = { category: categoryKey(row.category), period: row.period, amount: row.amountCents };
    if ((row.parts ?? 1) > 1) {
      const paid = row.legacyKind === "credit" ? state.invoiceStatuses[row.period] === "paid" : row.status === "received";
      if (!paid) parts.push({ ...entry, purchase: row.groupId ?? row.id, title: row.description });
    } else if (row.legacyKind === "out" || row.confirmed) oneOff.push(entry);
  }
  const items = new Map<string, ProjectionItem[]>();
  const addItem = (category: string, item: ProjectionItem) => {
    if (item.total > 0) items.set(category, [...(items.get(category) ?? []), item]);
  };
  if (ledger) {
    const settled = settlementTotals(ledger);
    const invoiceOf = new Map(ledger.invoices.flatMap((invoice) => invoice.installmentIds.map((id) => [id, invoice.id] as const)));
    const openInvoices = new Map<string, boolean>();
    const cardOpen = (id: string) => {
      const invoice = invoiceOf.get(id);
      if (!invoice) return true;
      if (!openInvoices.has(invoice)) {
        const balance = invoiceBalance(ledger, invoice);
        openInvoices.set(invoice, balance.paid === 0 || balance.remaining > 0);
      }
      return openInvoices.get(invoice)!;
    };
    const operations = new Map(ledger.operations.map((operation) => [operation.id, operation]));
    for (const operation of ledger.operations) {
      if (operation.cancelled || operation.recurrenceId || (operation.type !== "expense" && operation.type !== "card")) continue;
      const entry = { category: ledgerKey(operation.categoryId), period: operation.period };
      if ((operation.installmentCount ?? 1) > 1) {
        if (!position.has(operation.period)) continue;
        const amount = operation.type === "card"
          ? cardOpen(operation.id) ? operation.amountCents : 0
          : operation.amountCents - (settled.get(operation.id) ?? 0);
        if (amount > 0) parts.push({ ...entry, amount, purchase: operation.purchaseId!, title: operation.description });
      } else if (operation.type === "expense" || operation.confirmed !== false)
        oneOff.push({ ...entry, amount: cardAmount(operation) });
    }
    for (const rule of ledger.recurrences) {
      if (rule.operationType !== "expense" && rule.operationType !== "card") continue;
      const months = periods.map(() => 0);
      const charges: number[] = [];
      let lastPeriod: string | undefined;
      const generated = new Map(rule.occurrences.map((occurrence) => [occurrence.scheduledOn, operations.get(occurrence.operationId)]));
      // recurrenceDates accepts at most 24 months in each call.
      for (let from = 0; from < length; from += 12) {
        const to = periods[Math.min(from + 11, length - 1)];
        for (const date of recurrenceDates(rule, periods[from] + "-01", dateInMonth(to, 31))) {
          const operation = generated.get(date);
          const config = configurationAt(rule, date);
          if (operation ? operation.cancelled : config.status !== "active") continue;
          const amount = operation?.amountCents ?? config.amount;
          months[position.get(date.slice(0, 7))!] += amount;
          charges.push(amount);
          lastPeriod = date.slice(0, 7);
        }
      }
      addItem(ledgerKey(rule.categoryId), {
        id: "recurrence:" + rule.id, title: rule.description?.trim() || "Recorrência",
        kind: rule.frequency === "annual" ? "annual" : "monthly",
        months, total: checkedSum(charges), count: charges.length, unit: sameAmount(charges), lastPeriod,
      });
    }
  }

  const purchases = new Map<string, Part[]>();
  for (const part of parts) {
    if (!position.has(part.period)) continue;
    const key = JSON.stringify([part.purchase, part.category]);
    purchases.set(key, [...(purchases.get(key) ?? []), part]);
  }
  for (const [key, rows] of purchases) {
    const months = periods.map(() => 0);
    for (const row of rows) months[position.get(row.period)!] += row.amount;
    const amounts = rows.map((row) => row.amount);
    addItem(rows[0].category, {
      id: "purchase:" + key, title: rows[0].title, kind: "installment", months, total: checkedSum(amounts),
      count: rows.length, unit: sameAmount(amounts), lastPeriod: rows.map((row) => row.period).sort().at(-1),
    });
  }

  // Closed months since the first expense, up to three. A new base only has the current month.
  const first = [...oneOff.map((row) => row.period), ...(ledger?.operations.filter((operation) =>
    !operation.cancelled && (operation.type === "expense" || operation.type === "card")).map((operation) => operation.period) ?? [])]
    .reduce((oldest, period) => (period < oldest ? period : oldest), current);
  const closed = Array.from({ length: HISTORY_MONTHS }, (_, index) => offset(current, index - HISTORY_MONTHS))
    .filter((period) => period >= first);
  const partialHistory = !closed.length;
  const historyPeriods = partialHistory ? [current] : closed;
  const history = new Map<string, number[]>();
  const registered = new Map<string, number[]>();
  const addTo = (target: Map<string, number[]>, category: string, size: number, index: number, amount: number) => {
    const row = target.get(category) ?? Array<number>(size).fill(0);
    row[index] += amount;
    target.set(category, row);
  };
  for (const row of oneOff) {
    const past = historyPeriods.indexOf(row.period);
    if (past >= 0) addTo(history, row.category, historyPeriods.length, past, row.amount);
    const next = position.get(row.period);
    if (next !== undefined) addTo(registered, row.category, length, next, row.amount);
  }
  for (const category of new Set([...history.keys(), ...registered.keys()])) {
    const past = history.get(category) ?? [];
    const average = Math.max(0, Math.round(checkedSum(past) / historyPeriods.length));
    // A month that already has more than the average registered keeps the registered amount.
    const known = registered.get(category);
    const months = periods.map((_, index) => Math.max(average, known?.[index] ?? 0));
    addItem(category, { id: "variable:" + category, title: "Gastos variáveis", kind: "variable",
      months, total: checkedSum(months), count: length, unit: average });
  }

  const categories = [...items].map(([id, rows]): ProjectionCategory => ({
    id, name: names.get(id)!, items: rows.sort((a, b) => b.total - a.total),
    months: periods.map((_, index) => checkedSum(rows.map((row) => row.months[index]))),
    total: checkedSum(rows.map((row) => row.total)),
    perMonth: checkedSum(rows.flatMap((row) => row.kind === "monthly" || row.kind === "variable" ? [row.unit ?? row.months[0]] : [])),
    history: history.get(id) ?? historyPeriods.map(() => 0),
  })).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "pt-BR"));
  const sumOf = (...kinds: ProjectionItem["kind"][]) => checkedSum(categories.flatMap((category) =>
    category.items.filter((item) => kinds.includes(item.kind)).map((item) => item.total)));
  return {
    periods, historyPeriods, partialHistory, categories,
    unused: (ledger?.categories ?? []).filter((category) => !category.archived &&
      category.types.some((type) => type === "expense" || type === "card") && !items.has(normalizeCategory(category.name)))
      .map((category) => category.name).sort((a, b) => a.localeCompare(b, "pt-BR")),
    total: checkedSum(categories.map((category) => category.total)),
    fixed: sumOf("monthly", "annual"), variable: sumOf("variable"), installments: sumOf("installment"),
  };
}
function sameAmount(amounts: number[]) {
  return amounts.length && amounts.every((amount) => amount === amounts[0]) ? amounts[0] : undefined;
}
