import { informedBalance, investedCents, investmentHistory, type Investment } from "./model.ts";

/**
 * Estimated position today. Always an estimate: the latest quote of each index is applied to the
 * whole period, business days are weekdays (no holidays) and tax uses the age of the oldest lot.
 * Rules checked on 2026-12-14: IR regressive 22.5/20/17.5/15% (MP 1.303 lapsed), IOF regressive in
 * the first 30 days (Decreto 6.306/2007), LCI/LCA/poupança exempt for individuals, Tesouro custody
 * 0.20% a.a. with Tesouro Selic exempt up to R$ 10.000.
 */
export type Rates = {
  cdiDaily?: number; selicDaily?: number; ipcaMonthly?: number; poupancaPeriod?: number;
  referenceDates: Partial<Record<"cdi" | "selic" | "ipca" | "poupanca", string>>;
};
export type Estimate =
  | { status: "estimated"; grossCents: number; gainCents: number; iofCents: number; irCents: number;
      custodyCents: number; netCents: number; irPercent: number; referenceDate?: string }
  | { status: "unavailable"; reason: string };

const iofTable = [96, 93, 90, 86, 83, 80, 76, 73, 70, 66, 63, 60, 56, 53, 50, 46, 43, 40, 36, 33, 30, 26, 23, 20, 16, 13, 10, 6, 3, 0];
const dayMs = 86_400_000;
const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / dayMs);

export function businessDays(from: string, to: string) {
  let count = 0;
  for (let time = Date.parse(from); time < Date.parse(to); time += dayMs) {
    const weekday = new Date(time).getUTCDay();
    if (weekday !== 0 && weekday !== 6) count += 1;
  }
  return count;
}

function anniversaries(from: string, to: string) {
  const [y1, m1, d1] = from.split("-").map(Number), [y2, m2, d2] = to.split("-").map(Number);
  return Math.max(0, (y2 - y1) * 12 + (m2 - m1) - (d2 < Math.min(d1, 28) ? 1 : 0));
}

export function irPercent(heldDays: number) {
  return heldDays <= 180 ? 22.5 : heldDays <= 360 ? 20 : heldDays <= 720 ? 17.5 : 15;
}
export const iofPercent = (heldDays: number) => heldDays >= 30 ? 0 : iofTable[Math.max(0, heldDays - 1)];

function growth(item: Investment, from: string, to: string, rates: Rates): number | string {
  const bd = businessDays(from, to);
  const index = item.index;
  if (index.kind === "prefixado") return (1 + index.annualPercent / 100) ** (bd / 252);
  if (index.kind === "cdi") {
    if (rates.cdiDaily === undefined) return "CDI indisponível";
    return (1 + rates.cdiDaily / 100 * index.percent / 100) ** bd;
  }
  if (index.kind === "selic") {
    if (rates.selicDaily === undefined) return "Selic indisponível";
    return (1 + rates.selicDaily / 100) ** bd * (1 + index.spread / 100) ** (bd / 252);
  }
  if (index.kind === "ipca") {
    if (rates.ipcaMonthly === undefined) return "IPCA indisponível";
    return (1 + rates.ipcaMonthly / 100) ** (bd / 21) * (1 + index.spread / 100) ** (bd / 252);
  }
  if (rates.poupancaPeriod === undefined) return "Rendimento da poupança indisponível";
  return (1 + rates.poupancaPeriod / 100) ** anniversaries(from, to);
}

const referenceOf = (item: Investment, rates: Rates) => item.index.kind === "prefixado" ? undefined :
  rates.referenceDates[item.index.kind === "cdi" ? "cdi" : item.index.kind];

export function estimate(item: Investment, today: string, rates: Rates): Estimate {
  if (today < item.startDate) return { status: "unavailable", reason: "Início no futuro" };
  const statement = item.statements.at(-1);
  // Lots: the latest statement (or nothing) plus later aplicações; resgates consume the oldest first.
  const lots: { date: string; cents: number }[] = statement ? [{ date: statement.date, cents: statement.balanceCents }] : [];
  let index = 0;
  for (const row of investmentHistory(item)) {
    if (index++ < (statement?.movements ?? 0)) continue;
    if (row.effectCents > 0) { lots.push({ date: row.movement.date, cents: row.effectCents }); continue; }
    let left = -row.effectCents;
    while (left > 0 && lots.length) {
      const used = Math.min(left, lots[0].cents);
      lots[0].cents -= used;
      left -= used;
      if (!lots[0].cents) lots.shift();
    }
  }
  let gross = 0;
  for (const lot of lots) {
    const factor = growth(item, lot.date, today, rates);
    if (typeof factor === "string") return { status: "unavailable", reason: factor };
    gross += lot.cents * factor;
  }
  if (!lots.length) gross = informedBalance(item).cents;
  const grossCents = Math.round(gross);
  const firstDeposit = item.movements.find(row => row.kind === "deposit")?.date ?? item.startDate;
  const held = days(firstDeposit, today);
  const gainCents = Math.max(0, grossCents - investedCents(item));
  const taxed = item.tax === "ir-regressivo";
  const iofCents = taxed ? Math.round(gainCents * iofPercent(held) / 100) : 0;
  const ir = taxed ? irPercent(held) : 0;
  const irCents = Math.round((gainCents - iofCents) * ir / 100);
  const tesouro = item.product.startsWith("tesouro-");
  const custodyBase = !tesouro ? 0 : item.product === "tesouro-selic" ? Math.max(0, grossCents - 1_000_000) : grossCents;
  const custodyCents = Math.round(custodyBase * 0.002 * Math.max(0, days(lots[0]?.date ?? today, today)) / 365);
  return {
    status: "estimated", grossCents, gainCents, iofCents, irCents, custodyCents, irPercent: ir,
    netCents: grossCents - iofCents - irCents - custodyCents, referenceDate: referenceOf(item, rates),
  };
}

type Quoted = { status: string; snapshot?: { quotes: Record<string, { percent: string; referenceDate: string }> } };
/** Builds the rates from the CDI client and the SGS indicator client results. */
export function ratesFrom(cdiResult?: Quoted, indicatorResult?: Quoted): Rates {
  const cdi = cdiResult?.status !== "unavailable" ? cdiResult?.snapshot?.quotes.daily : undefined;
  const sgs = indicatorResult?.status !== "unavailable" ? indicatorResult?.snapshot?.quotes : undefined;
  return {
    cdiDaily: cdi ? Number(cdi.percent) : undefined,
    selicDaily: sgs ? Number(sgs.selicDaily.percent) : undefined,
    ipcaMonthly: sgs ? Number(sgs.ipca.percent) : undefined,
    poupancaPeriod: sgs ? Number(sgs.poupanca.percent) : undefined,
    referenceDates: { cdi: cdi?.referenceDate, selic: sgs?.selicDaily.referenceDate, ipca: sgs?.ipca.referenceDate,
      poupanca: sgs?.poupanca.referenceDate },
  };
}
