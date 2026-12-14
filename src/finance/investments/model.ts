import type { LedgerDraft } from "../entry-system/contracts.ts";
import { dateOK } from "../entry-system/schema.ts";

export const products = {
  poupanca: "Poupança", cdb: "CDB", lci: "LCI", lca: "LCA",
  "tesouro-selic": "Tesouro Selic", "tesouro-ipca": "Tesouro IPCA+", "tesouro-prefixado": "Tesouro Prefixado", outro: "Outro",
} as const;
export type Product = keyof typeof products;
export type Index =
  | { kind: "cdi"; percent: number }
  | { kind: "selic"; spread: number }
  | { kind: "ipca"; spread: number }
  | { kind: "prefixado"; annualPercent: number }
  | { kind: "poupanca" };
export type Liquidity = "diaria" | "vencimento";
export type TaxRule = "ir-regressivo" | "isento";
/** Aplicação leaves the account; resgate returns the net amount. Neither is income or expense. */
export type InvestmentPosting = {
  id: string; date: string; amountCents: number; note?: string;
  kind: "deposit" | "withdrawal"; accountId: string;
  withholding?: { taxCents: number; feeCents: number };
};
export type InvestmentReversal = { id: string; date: string; amountCents: number; note?: string; kind: "reversal"; reversesId: string };
export type InvestmentMovement = InvestmentPosting | InvestmentReversal;
/**
 * Balance read from the institution statement. Always prevails over estimates.
 * `movements` is how many movements already existed: later ones are added on top of it.
 */
export type Statement = { id: string; date: string; balanceCents: number; movements: number };
export type Investment = {
  id: string; name: string; institution: string; product: Product; index: Index;
  startDate: string; maturityDate?: string; liquidity: Liquidity; tax: TaxRule;
  archived: boolean; movements: InvestmentMovement[]; statements: Statement[];
};
export type Investments = { version: 1; items: Investment[] };

export const defaultTax = (product: Product): TaxRule =>
  product === "poupanca" || product === "lci" || product === "lca" ? "isento" : "ir-regressivo";

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const label = (value: unknown): value is string => typeof value === "string" && !!value.trim() && value.length <= 240;
const cents = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const finite = (value: unknown, min: number, max: number) => typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
const safe = (value: bigint) => {
  const number = Number(value);
  if (!Number.isSafeInteger(number)) throw Error("Saldo do investimento excede o limite seguro");
  return number;
};
export const netWithdrawal = (row: InvestmentPosting) =>
  row.amountCents - (row.withholding?.taxCents ?? 0) - (row.withholding?.feeCents ?? 0);

/** Applies movements in order; reversals undo the original posting on their own date. */
export function* investmentHistory(item: Investment) {
  const postings = new Map<string, InvestmentPosting>();
  for (const movement of item.movements) {
    if (movement.kind !== "reversal") postings.set(movement.id, movement);
    const posting = movement.kind === "reversal" ? postings.get(movement.reversesId)! : movement;
    const sign = (posting.kind === "deposit" ? 1n : -1n) * (movement.kind === "reversal" ? -1n : 1n);
    yield { movement, posting, effectCents: safe(BigInt(posting.amountCents) * sign) };
  }
}

/** Applied minus withdrawn (gross), ignoring any return. */
export function investedCents(item: Investment) {
  let total = 0n;
  for (const row of investmentHistory(item)) total += BigInt(row.effectCents);
  return safe(total);
}

/**
 * Informed position: the latest statement plus movements dated after it. Without a statement,
 * the net amount applied. Estimates of return are not part of this value.
 */
export function informedBalance(item: Investment) {
  const statement = item.statements.at(-1);
  let total = BigInt(statement?.balanceCents ?? 0), index = 0;
  for (const row of investmentHistory(item))
    if (index++ >= (statement?.movements ?? 0)) total += BigInt(row.effectCents);
  return { cents: safe(total), statementDate: statement?.date };
}

export function totalInvestments(data?: Investments) {
  return safe((data?.items ?? []).reduce((sum, item) => sum + BigInt(informedBalance(item).cents), 0n));
}

/** Account leg of each posting, dated by the movement (reversals on their own date). */
export function investmentAccountDelta(data: Investments | undefined, accountId: string, period?: string) {
  let total = 0n;
  for (const item of data?.items ?? []) {
    const postings = new Map<string, InvestmentPosting>();
    for (const movement of item.movements) {
      if (movement.kind !== "reversal") postings.set(movement.id, movement);
      const posting = movement.kind === "reversal" ? postings.get(movement.reversesId)! : movement;
      if (posting.accountId !== accountId || (period && movement.date.slice(0, 7) !== period)) continue;
      const leg = posting.kind === "deposit" ? -BigInt(posting.amountCents) : BigInt(netWithdrawal(posting));
      total += movement.kind === "reversal" ? -leg : leg;
    }
  }
  return safe(total);
}

function validIndex(index: unknown) {
  if (!object(index)) return false;
  if (index.kind === "cdi") return finite(index.percent, 0, 1000);
  if (index.kind === "selic" || index.kind === "ipca") return finite(index.spread, -100, 100);
  if (index.kind === "prefixado") return finite(index.annualPercent, 0, 1000);
  return index.kind === "poupanca" && Object.keys(index).length === 1;
}

export function validateInvestments(value: unknown, ledger?: LedgerDraft, reserved: ReadonlySet<string> = new Set()): asserts value is Investments {
  const fail = (reason: string): never => { throw Error(`Investimento: ${reason}`); };
  if (!object(value) || value.version !== 1 || !Array.isArray(value.items) || value.items.length > 1000)
    fail("versão ou lista inválida");
  const ids = new Set([...(ledger?.transfers.map(row => row.id) ?? []), ...reserved]);
  const accounts = new Set(ledger?.accounts.filter(row => row.type !== "credit_card").map(row => row.id));
  const useId = (id: unknown) => {
    if (!label(id) || ids.has(id)) fail("identificador inválido ou duplicado");
    ids.add(id as string);
  };
  let total = 0n, count = 0;
  for (const item of (value as Investments).items) {
    if (!object(item) || !label(item.name) || !label(item.institution) || !Object.hasOwn(products, item.product) ||
      !validIndex(item.index) || !dateOK(item.startDate) || typeof item.archived !== "boolean" ||
      (item.maturityDate !== undefined && (!dateOK(item.maturityDate) || item.maturityDate <= item.startDate)) ||
      (item.liquidity !== "diaria" && item.liquidity !== "vencimento") || (item.tax !== "ir-regressivo" && item.tax !== "isento") ||
      !Array.isArray(item.movements) || !Array.isArray(item.statements))
      fail("cadastro inválido");
    useId(item.id);
    count += item.movements.length + item.statements.length;
    if (count > 20000) fail("histórico excede o limite");
    let last = item.startDate;
    const postings = new Map<string, InvestmentPosting>();
    const reversed = new Set<string>();
    for (const row of item.movements) {
      if (!object(row) || !dateOK(row.date) || row.date < last || !cents(row.amountCents) || !row.amountCents ||
        (row.note !== undefined && !label(row.note)))
        fail("movimentação inválida ou fora da ordem cronológica");
      useId(row.id);
      last = row.date;
      if (row.kind === "reversal") {
        const original = postings.get(row.reversesId);
        if ("accountId" in row || "withholding" in row || !original || reversed.has(original.id) ||
          original.amountCents !== row.amountCents) fail("estorno inválido ou repetido");
        reversed.add(original!.id);
        continue;
      }
      if ((row.kind !== "deposit" && row.kind !== "withdrawal") || "reversesId" in row || !accounts.has(row.accountId))
        fail("aplicação ou resgate sem conta válida");
      if (row.withholding !== undefined) {
        const cut = row.withholding;
        if (row.kind !== "withdrawal" || !object(cut) || !cents(cut.taxCents) || !cents(cut.feeCents) ||
          netWithdrawal(row) <= 0 || netWithdrawal(row) === row.amountCents)
          fail("retenções inválidas ou sem resgate líquido");
      }
      postings.set(row.id, row);
    }
    last = item.startDate;
    let covered = 0;
    for (const row of item.statements) {
      const before = item.movements[row.movements - 1], after = item.movements[row.movements];
      if (!object(row) || !dateOK(row.date) || row.date < last || !cents(row.balanceCents) ||
        !Number.isSafeInteger(row.movements) || row.movements < covered || row.movements > item.movements.length ||
        (before && before.date > row.date) || (after && after.date < row.date))
        fail("saldo informado inválido ou fora da ordem cronológica");
      useId(row.id);
      last = row.date;
      covered = row.movements;
    }
    const balance = BigInt(informedBalance(item).cents);
    if (balance < 0n) fail("resgate maior que o saldo");
    total += balance;
  }
  safe(total);
}
