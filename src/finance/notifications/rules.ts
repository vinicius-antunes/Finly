import { financialEvents, shiftDate } from "../calendar/events.ts";
import { monthOffset } from "../entry-system/credit/dates.ts";
import { cardCommitted } from "../entry-system/finance.ts";
import { monthlyLeft } from "../planning/rules.ts";
import { goalAllocation, goalProgress } from "../porquinho/integrations.ts";
import { dateOK } from "../entry-system/schema.ts";
import { overviewDetails } from "../overview.ts";
import type { State } from "../model.ts";

export const types = {
  invoice: ["Vencimento de faturas", "Cartões", [7, 3, 1, 0]],
  closing: ["Fechamento de faturas", "Cartões", [1, 0]],
  purchase: ["Melhor dia de compra", "Cartões", [0]],
  expense: ["Despesas próximas", "Financeiro", [3, 1]],
  overdue: ["Despesas atrasadas", "Financeiro", []],
  recurring: ["Assinaturas e recorrências", "Financeiro", [3]],
  income: ["Recebimentos previstos", "Financeiro", [1, 0]],
  refund: ["Reembolsos pendentes", "Financeiro", [0]],
  planning: ["Planejamentos e metas", "Planejamentos", [7, 1, 0]],
  pig_contribution: ["Contribuições do Porquinho", "Porquinho", [3, 1, 0]],
  pig_goal: ["Progresso de metas do Porquinho", "Porquinho", []],
  pig_reconcile: ["Conciliação do Porquinho", "Porquinho", []],
  limit: ["Limite do cartão", "Cartões", []],
  backup: ["Backup dos dados", "Sistema", []],
  summary: ["Resumo financeiro mensal", "Sistema", []],
} as const;
export type NoticeType = keyof typeof types;
export const typeIds = Object.keys(types) as NoticeType[];
export type Preferences = {
  enabled: boolean;
  disabled: NoticeType[];
  days: Partial<Record<NoticeType, number[]>>;
  limits: number[];
  backupDays: number;
};
export const defaults: Preferences = { enabled: true, disabled: [], days: {}, limits: [80, 90, 100], backupDays: 7 };
export type Source = { kind: "operation" | "invoice" | "card" | "planning" | "porquinho" | "backup" | "overview"; id: string; period?: string };
export type Notice = {
  id: string; group: string; type: NoticeType; date: string; source: Source;
  urgent: boolean; referenceOnly?: boolean; text?: string; cents?: number;
};

export function generateNotices(state: State, today: string, preferences: Preferences, backupSince: string): Notice[] {
  const notices: Notice[] = [];
  if (!preferences.enabled) return notices;
  const period = today.slice(0, 7);
  const ledger = state.entryLedger;
  const operations = new Map(ledger?.operations.map(item => [item.id, item]));
  const invoices = new Map(ledger?.invoices.map(item => [item.id, item]));
  const dayDistance = (date: string) => Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
  function add(type: NoticeType, source: Source, date: string, text?: string, cents?: number, milestone = "", urgent = false, referenceOnly = false) {
    if (preferences.disabled.includes(type)) return;
    const group = JSON.stringify([source.kind, source.id]);
    notices.push({ id: JSON.stringify([group, type, type === "pig_goal" ? "" : type === "pig_contribution" ? source.period : date, milestone]), group, type, source, date, text, cents, urgent, referenceOnly });
  }
  function scheduled(type: NoticeType, source: Source, date: string, text?: string, cents?: number, overdue = false) {
    const distance = dayDistance(date);
    if (distance < 0 && overdue) {
      add(type, source, date, text, cents, "late", true);
      return;
    }
    if (distance < 0) return;
    // Keep the latest eligible reminder, without replaying missed thresholds.
    const threshold = [...(preferences.days[type] ?? types[type][2])].sort((a, b) => a - b).find(n => n >= distance);
    if (threshold !== undefined) add(type, source, date, text, cents, type === "pig_contribution" ? "planned" : String(threshold), type !== "pig_contribution" && distance <= 1);
  }
  const upcoming = shiftDate(today, 90);
  const monthStart = period + "-01";
  const archived = new Set(ledger?.cards.filter(c => c.archived).map(c => c.id));
  for (const event of financialEvents(state, today, { start: monthStart, end: dateOK(upcoming) ? upcoming : "2099-12-31" })) {
    const source = { ...event.source, period: event.period };
    if (event.status === "informational") {
      if (event.cardDate === "closing") scheduled("closing", source, event.date, event.title);
      if (event.cardDate === "bestPurchase" && event.date === today) add("purchase", source, event.date, event.title);
      continue;
    }
    if (event.type === "porquinho") {
      if (!event.amountCents || event.status === "contribution-done") continue;
      if (event.date < today) {
        add("pig_contribution", source, event.date, "Contribuição pendente · " + event.title, undefined, "pending");
      } else scheduled("pig_contribution", source, event.date, event.title);
      continue;
    }
    if (event.status === "paid" || event.status === "received") continue;
    const { date, type, title, amountCents, dateKind } = event;
    if (type === "invoice" && !archived.has(invoices.get(source.id)?.cardId ?? "")) {
      scheduled("invoice", source, date, title, amountCents, true);
    } else if (type === "planning") {
      const goal = state.planning?.goals.find(g => g.id === source.id);
      if (goal && goalProgress(state, goal) < BigInt(goal.target)) scheduled("planning", source, date, goal.name);
    } else if (type === "subscription" && dateKind !== "Data da operação") {
      const operationType = operations.get(source.id)?.type;
      if (operationType === "income") scheduled("income", source, date, title, amountCents);
      else if (operationType === "reimbursement") scheduled("refund", source, date, title, amountCents, true);
      else if (dayDistance(date) < 0) add("overdue", source, date, title, amountCents, "", true);
      else scheduled("recurring", source, date, title, amountCents);
    } else if (type === "reimbursement") {
      if (dateKind !== "Data da operação") scheduled("refund", source, date, title, amountCents, true);
    } else if (type === "income" && dateKind !== "Data da operação") {
      scheduled("income", source, date, title, amountCents);
    } else if (type === "expense" && dateKind !== "Data da operação") {
      if (dayDistance(date) < 0) add("overdue", source, date, title, amountCents, "", true);
      else scheduled("expense", source, date, title, amountCents);
    }
  }
  for (const goal of state.planning?.goals ?? []) {
    if (goal.status === "active" && goal.monthly > 0 && goalProgress(state, goal) < BigInt(goal.target) && !goal.months[period] &&
      monthlyLeft(state, goal, period) > 0) {
      add("planning", { kind: "planning", id: goal.id, period }, period + "-01", "Aporte previsto · " + goal.name, monthlyLeft(state, goal, period), "monthly", false, true);
    }
  }
  for (const goal of state.planning?.goals ?? []) {
    if (goal.status !== "active" || !goalAllocation(state, goal.id)) continue;
    const progress = goalProgress(state, goal) * 100n;
    const milestone = progress >= BigInt(goal.target) * 100n ? "100" : progress >= BigInt(goal.target) * 50n ? "50" : "";
    if (milestone) add("pig_goal", { kind: "planning", id: goal.id }, today,
      goal.name + (milestone === "100" ? " · meta atingida" : " · metade da meta"), undefined, milestone);
  }
  for (const item of state.porquinhos?.items ?? []) {
    if (item.archived || !item.reconcileDays) continue;
    const due = shiftDate(item.reconciledOn ?? item.referenceDate, item.reconcileDays);
    if (dateOK(due) && due <= today) add("pig_reconcile", { kind: "porquinho", id: item.id }, due, item.name);
  }
  if (ledger) for (const card of ledger.cards) {
    if (card.archived || !card.limitCents) continue;
    const used = cardCommitted(ledger, card.id);
    const threshold = [...preferences.limits].sort((a, b) => b - a).find(n => BigInt(used) * 100n >= BigInt(card.limitCents!) * BigInt(n));
    if (threshold !== undefined) add("limit", { kind: "card", id: card.id, period }, period + "-01", card.name + " · uso estimado", used, String(threshold), threshold === 100, true);
  }
  if (preferences.backupDays && dayDistance(backupSince) <= -preferences.backupDays) {
    add("backup", { kind: "backup", id: "backup" }, shiftDate(backupSince, preferences.backupDays));
  }
  const previous = period === "2000-01" ? undefined : monthOffset(period, -1);
  if (previous && today.endsWith("-01") &&
    (state.transactions.some(e => e.period === previous) || ledger?.operations.some(e => !e.cancelled && e.period === previous))) {
    add("summary", { kind: "overview", id: previous, period: previous }, today, "Caixa realizado · " + previous, overviewDetails(state, previous).recordedCash);
  }
  // Limit old overdue notices separately so they cannot crowd out upcoming commitments.
  let late = 0;
  return notices.sort((a, b) => Number(b.urgent) - Number(a.urgent) ||
    Math.abs(dayDistance(a.date)) - Math.abs(dayDistance(b.date)))
    .filter(item => !item.urgent || item.date >= today || ++late <= 12)
    .slice(0, 100);
}
