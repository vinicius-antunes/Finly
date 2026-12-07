import type { LedgerDraft } from "../entry-system/contracts.ts";
import { dateOK } from "../entry-system/schema.ts";

const signs = {
  deposit: 1, withdrawal: -1, "yield-gross": 1, "yield-net": 1,
  tax: -1, fee: -1, "adjustment-credit": 1, "adjustment-debit": -1,
} as const;
export type MovementKind = keyof typeof signs;
type MovementBase = { id: string; date: string; amountCents: number; note?: string };
export type Posting = MovementBase & { kind: MovementKind; accountId?: string; appliesToId?: string };
type Reversal = MovementBase & { kind: "reversal"; reversesId: string };
export type PorquinhoMovement = Posting | Reversal;
export type RateChange = { id: string; effectiveOn: string; cdiPercent: number | null };
export type Porquinho = {
  id: string;
  name: string;
  institution: string;
  openingCents: number;
  referenceDate: string;
  initialCdiPercent: number | null;
  rates: RateChange[];
  archived: boolean;
  movements: PorquinhoMovement[];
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

export function porquinhoBalance(item: Porquinho) {
  const postings = new Map<string, Posting>();
  let balance = BigInt(item.openingCents);
  for (const movement of item.movements) {
    if (movement.kind === "reversal") balance -= delta(postings.get(movement.reversesId)!);
    else { postings.set(movement.id, movement); balance += delta(movement); }
  }
  return safe(balance);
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
        total += delta(posting) * (movement.kind === "reversal" ? 1n : -1n);
    }
  }
  return safe(total);
}

export function porquinhoRate(item: Porquinho, date: string) {
  if (!dateOK(date) || date < item.referenceDate) throw Error("Data fora da vigência do Porquinho");
  const change = item.rates.filter(row => row.effectiveOn <= date).at(-1);
  return change ? change.cdiPercent : item.initialCdiPercent;
}

export function validatePorquinhos(value: unknown, ledger?: LedgerDraft): asserts value is Porquinhos {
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
        if ("accountId" in row || "appliesToId" in row || !original || reversed.has(original.id) || original.amountCents !== row.amountCents ||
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
        if (row.appliesToId !== undefined) {
          const origin = postings.get(row.appliesToId);
          if ((row.kind !== "tax" && row.kind !== "fee") || !origin || reversed.has(origin.id) ||
            (origin.kind !== "yield-gross" && origin.kind !== "withdrawal"))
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
    total += balance;
  }
  safe(total);
}

export function isAccountMovement(posting: Posting) {
  return posting.accountId !== undefined && linked(posting.kind);
}
