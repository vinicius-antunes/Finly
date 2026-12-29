import type { LedgerDraft } from "../entry-system/contracts.ts";
import { dateOK, periodOK } from "../entry-system/schema.ts";

const signs = {
  deposit: 1, withdrawal: -1, "yield-gross": 1, "yield-net": 1,
  tax: -1, fee: -1, "adjustment-credit": 1, "adjustment-debit": -1,
} as const;
export type MovementKind = keyof typeof signs;
type MovementBase = { id: string; date: string; amountCents: number; note?: string };
type Withholding = { taxCents: number; feeCents: number };
export type Posting = MovementBase & {
  kind: MovementKind; accountId?: string; appliesToId?: string; withholding?: Withholding;
};
type Reversal = MovementBase & { kind: "reversal"; reversesId: string };
export type PorquinhoMovement = Posting | Reversal;
export type RateChange = { id: string; effectiveOn: string; cdiPercent: number | null };
export type Allocation = { goalId: string; amountCents: number };
export type ContributionPlan = {
  from: string; enabled: boolean; day: number;
  mode: "fixed" | "declared" | "received"; value: number;
};
export const pigIcons = ["travel", "reserve", "home", "car", "device", "study", "gift", "other"] as const;
export type PigIcon = (typeof pigIcons)[number];
export type Porquinho = {
  id: string;
  name: string;
  icon?: PigIcon;
  /** The whole balance counts towards this goal. Never together with allocations, or the money would count twice. */
  goalId?: string;
  institution: string;
  openingCents: number;
  referenceDate: string;
  initialCdiPercent: number | null;
  rates: RateChange[];
  archived: boolean;
  movements: PorquinhoMovement[];
  allocations?: Allocation[];
  plans?: ContributionPlan[];
  reconcileDays?: number;
  reconciledOn?: string;
};
export type Porquinhos = { version: 1; items: Porquinho[] };

const object = (value: unknown): value is object => !!value && typeof value === "object" && !Array.isArray(value);
const label = (value: unknown): value is string => typeof value === "string" && !!value.trim() && value.length <= 240;
const cents = (value: number) => Number.isSafeInteger(value) && value >= 0;
const rate = (value: unknown) => value === null ||
  (typeof value === "number" && Number.isFinite(value) && value >= 0);
const linked = (kind: MovementKind) => kind === "deposit" || kind === "withdrawal";
const safe = (value: bigint) => {
  const number = Number(value);
  if (!Number.isSafeInteger(number)) throw Error("Saldo do Porquinho excede o limite seguro");
  return number;
};
const delta = (posting: Posting) => BigInt(posting.amountCents) * BigInt(signs[posting.kind]);

export function netWithdrawal(posting: Posting) {
  const { taxCents, feeCents } = posting.withholding ?? { taxCents: 0, feeCents: 0 };
  return posting.amountCents - taxCents - feeCents;
}

export function* porquinhoHistory(item: Porquinho) {
  const postings = new Map<string, Posting>();
  let balance = BigInt(item.openingCents);
  for (const movement of item.movements) {
    if (movement.kind !== "reversal") postings.set(movement.id, movement);
    const posting = movement.kind === "reversal" ? postings.get(movement.reversesId)! : movement;
    const effect = delta(posting) * (movement.kind === "reversal" ? -1n : 1n);
    const origin = posting.appliesToId ? postings.get(posting.appliesToId) : undefined;
    const yieldEffect = posting.kind === "yield-net" || posting.kind === "yield-gross" ||
      origin?.kind === "yield-gross" ? effect : 0n;
    balance += effect;
    yield { movement, posting, balanceCents: safe(balance), effectCents: safe(effect), yieldEffect };
  }
}

export function porquinhoBalance(item: Porquinho) {
  let balance = item.openingCents;
  for (const row of porquinhoHistory(item)) balance = row.balanceCents;
  return balance;
}

export function confirmedYield(items: readonly Porquinho[], period: string) {
  let result = 0n;
  for (const item of items) for (const row of porquinhoHistory(item))
    if (row.movement.date.startsWith(period + "-")) result += row.yieldEffect;
  return safe(result);
}

export function totalPorquinhos(data?: Porquinhos) {
  return safe((data?.items ?? []).reduce((sum, item) => sum + BigInt(porquinhoBalance(item)), 0n));
}

/** The account leg is derived from the same posting, including the actual date of reversals. */
export function porquinhoAccountDelta(data: Porquinhos | undefined, accountId: string, period?: string) {
  let total = 0n;
  for (const item of data?.items ?? []) {
    const postings = new Map<string, Posting>();
    for (const movement of item.movements) {
      if (movement.kind !== "reversal") postings.set(movement.id, movement);
      const posting = movement.kind === "reversal" ? postings.get(movement.reversesId)! : movement;
      if (posting.accountId === accountId && (!period || movement.date.slice(0, 7) === period))
        total += (posting.kind === "withdrawal" ? -BigInt(netWithdrawal(posting)) : delta(posting))
          * (movement.kind === "reversal" ? 1n : -1n);
    }
  }
  return safe(total);
}

export function porquinhoRate(item: Porquinho, date: string) {
  if (!dateOK(date) || date < item.referenceDate) throw Error("Data fora da vigência do Porquinho");
  const change = item.rates.filter(row => row.effectiveOn <= date).at(-1);
  return change ? change.cdiPercent : item.initialCdiPercent;
}

export function validatePorquinhos(value: unknown, ledger?: LedgerDraft, goalIds: ReadonlySet<string> = new Set()): asserts value is Porquinhos {
  const fail = (reason: string): never => { throw Error(`Porquinho: ${reason}`); };
  if (!object(value)) fail("estrutura inválida");
  const data = value as Porquinhos;
  if (data.version !== 1 || !Array.isArray(data.items) || data.items.length > 1000)
    fail("versão ou lista inválida");
  const ids = new Set(ledger?.transfers.map(row => row.id));
  const accounts = new Set(ledger?.accounts.filter(row => row.type !== "credit_card").map(row => row.id));
  function useId(id: string) {
    if (!label(id) || ids.has(id)) fail("identificador inválido ou duplicado");
    ids.add(id);
  }
  let total = 0n, count = 0;
  for (const item of data.items) {
    if (!object(item) || !label(item.name) || !label(item.institution) || !cents(item.openingCents) ||
      !dateOK(item.referenceDate) || !rate(item.initialCdiPercent) || typeof item.archived !== "boolean" ||
      !Array.isArray(item.rates) || !Array.isArray(item.movements))
      fail("cadastro inválido");
    useId(item.id);
    count += item.rates.length + item.movements.length;
    if (count > 20000) fail("histórico excede o limite");
    let last = item.referenceDate;
    for (const change of item.rates) {
      if (!object(change) || !dateOK(change.effectiveOn) || change.effectiveOn < last || !rate(change.cdiPercent))
        fail("histórico de remuneração inválido");
      useId(change.id);
      last = change.effectiveOn;
    }
    last = item.referenceDate;
    let balance = BigInt(item.openingCents);
    const postings = new Map<string, Posting>();
    const reversed = new Set<string>();
    const deductions = new Map<string, bigint>();
    for (const row of item.movements) {
      if (!object(row) || !dateOK(row.date) || row.date < last || !cents(row.amountCents) ||
        row.amountCents === 0 || (row.note !== undefined && !label(row.note)))
        fail("movimentação inválida ou fora da ordem cronológica");
      useId(row.id);
      last = row.date;
      if (row.kind === "reversal") {
        const original = postings.get(row.reversesId);
        if ("accountId" in row || "appliesToId" in row || "withholding" in row || !original || reversed.has(original.id) || original.amountCents !== row.amountCents ||
          (deductions.get(row.reversesId) ?? 0n) > 0n)
          throw Error("Porquinho: estorno inválido, repetido ou com deduções ativas");
        reversed.add(original.id);
        if (original.appliesToId)
          deductions.set(original.appliesToId, deductions.get(original.appliesToId)! + delta(original));
        balance -= delta(original);
      } else {
        if (typeof row.kind !== "string" || !Object.hasOwn(signs, row.kind) || "reversesId" in row ||
          (row.accountId !== undefined && (!linked(row.kind) || !accounts.has(row.accountId))) ||
          (row.kind.startsWith("adjustment-") && !label(row.note)) ||
          (row.kind === "tax" && !row.appliesToId)) fail("classificação ou vínculo inválido");
        if (row.withholding !== undefined) {
          const cut = row.withholding;
          if (row.kind !== "withdrawal" || !object(cut) ||
            !cents(cut.taxCents) || !cents(cut.feeCents) || netWithdrawal(row) <= 0 ||
            netWithdrawal(row) === row.amountCents)
            fail("retenções inválidas ou sem resgate líquido");
        }
        if (row.appliesToId !== undefined) {
          const origin = postings.get(row.appliesToId);
          if ((row.kind !== "tax" && row.kind !== "fee") || !origin || reversed.has(origin.id) ||
            (origin.kind !== "yield-gross" && origin.kind !== "withdrawal") || origin.withholding)
            throw Error("Porquinho: dedução exige rendimento bruto ou retirada válida");
          const amount = (deductions.get(origin.id) ?? 0n) - delta(row);
          if (amount > BigInt(origin.amountCents)) fail("deduções excedem o valor original");
          deductions.set(origin.id, amount);
        }
        postings.set(row.id, row);
        balance += delta(row);
      }
      if (balance < 0n) fail("saldo insuficiente");
      safe(balance);
    }
    let allocated = 0n;
    if (item.allocations !== undefined) {
      if (!Array.isArray(item.allocations) || item.allocations.length > 1000) fail("destinações inválidas");
      const seen = new Set<string>();
      for (const row of item.allocations) {
        if (!object(row) || !label(row.goalId) || !goalIds.has(row.goalId) || seen.has(row.goalId) ||
          !cents(row.amountCents) || !row.amountCents) fail("meta indisponível ou destinação inválida");
        seen.add(row.goalId);
        allocated += BigInt(row.amountCents);
      }
    }
    if (item.icon !== undefined && !pigIcons.includes(item.icon)) fail("ícone inválido");
    if (item.goalId !== undefined && (!label(item.goalId) || !goalIds.has(item.goalId) || item.allocations?.length))
      fail("meta indisponível ou já atendida por destinações");
    if (allocated > balance) fail("saldo comprometido. Revise as destinações antes de movimentar");
    if (item.plans !== undefined) {
      if (!Array.isArray(item.plans) || item.plans.length > 1200) fail("contribuições inválidas");
      let previous = "";
      for (const plan of item.plans) {
        if (!object(plan) || !periodOK(plan.from) || plan.from <= previous || plan.from < item.referenceDate.slice(0, 7) ||
          typeof plan.enabled !== "boolean" || !Number.isInteger(plan.day) || plan.day < 1 || plan.day > 31 ||
          !["fixed", "declared", "received"].includes(plan.mode) || !cents(plan.value) || (plan.enabled && !plan.value) ||
          (plan.mode !== "fixed" && plan.value > 10000)) fail("contribuição planejada inválida");
        previous = plan.from;
      }
    }
    if (item.reconcileDays !== undefined &&
      (!Number.isInteger(item.reconcileDays) || item.reconcileDays < 0 || item.reconcileDays > 365))
      fail("intervalo de conciliação inválido");
    if (item.reconciledOn !== undefined && (!dateOK(item.reconciledOn) || item.reconciledOn < item.referenceDate))
      fail("data da conciliação inválida");
    total += balance;
  }
  safe(total);
}

export function isAccountMovement(posting: Posting) {
  return posting.accountId !== undefined && linked(posting.kind);
}
