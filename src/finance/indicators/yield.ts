import type { Quotes } from "./cdi.ts";

type CdiQuote = Pick<Quotes["daily"], "code" | "percent"> | Pick<Quotes["annualized"], "code" | "percent">;
type Timing = "start" | "end";
const year = 252;
const month = 21;
const maxPeriods = 100_000;
// Cent values up to this bound keep sub-cent resolution in IEEE 754.
const maxCents = 2 ** 51;

function money(cents: number) {
  if (!Number.isSafeInteger(cents) || cents < 0 || cents > maxCents)
    throw new RangeError("Valor em centavos fora do intervalo");
  return cents;
}

function length(periods: number) {
  if (!Number.isInteger(periods) || periods < 0 || periods > maxPeriods)
    throw new RangeError("Prazo fora do intervalo");
  return periods;
}

function rate(percent: number) {
  if (!Number.isFinite(percent) || percent <= -100)
    throw new RangeError("Taxa percentual inválida");
  return percent / 100;
}

export function annualCdiToDailyPercent(annualPercent: number) {
  return 100 * Math.expm1(Math.log1p(rate(annualPercent)) / year);
}

/** Adapts a quote already obtained from the SGS module. */
export function cdiQuoteToDailyPercent(quote: CdiQuote) {
  if (!/^-?\d+(\.\d+)?$/.test(quote.percent)) throw new RangeError("Cotação CDI inválida");
  const percent = Number(quote.percent);
  if (quote.code === 4389) return annualCdiToDailyPercent(percent);
  if (quote.code !== 12) throw new RangeError("Série CDI inválida");
  rate(percent);
  return percent;
}

type Projection = { initialCents: number; contributionsCents: number; earningsCents: number; finalCents: number };

function project(initialCents: number, periods: Iterable<{ rate: number; deposit?: number; timing?: Timing }>): Projection {
  let capital = money(initialCents);
  let earned = 0;
  for (const period of periods) {
    const deposit = money(period.deposit ?? 0);
    if (period.timing === "start") capital = money(capital + deposit);
    earned += (capital + earned) * period.rate;
    if (period.timing !== "start") capital = money(capital + deposit);
    if (!Number.isFinite(earned) || capital + earned > maxCents)
      throw new RangeError("Saldo projetado fora do intervalo");
  }
  // Round the final balance once and derive earnings for exact reconciliation.
  const finalCents = money(Math.round(capital + earned));
  return { initialCents, contributionsCents: capital - initialCents, earningsCents: finalCents - capital, finalCents };
}

export function compoundPeriods(initialCents: number, periodPercent: number, periods: number) {
  const fraction = rate(periodPercent);
  return project(initialCents, Array.from({ length: length(periods) }, () => ({ rate: fraction })));
}

/** Each element is one consecutive observed business day, oldest first. */
export function projectDailyCdi(initialCents: number, dailyPercents: readonly number[], percentOfCdi: number) {
  const multiple = cdiMultiple(percentOfCdi);
  length(dailyPercents.length);
  return project(initialCents, Array.from(dailyPercents, percent => {
    rate(percent);
    return { rate: rate(percent * multiple) };
  }));
}

function cdiMultiple(percentOfCdi: number) {
  if (!Number.isFinite(percentOfCdi) || percentOfCdi < 0)
    throw new RangeError("Percentual contratado do CDI inválido");
  return percentOfCdi / 100;
}

export function estimateCdi(initialCents: number, dailyPercent: number, percentOfCdi: number) {
  rate(dailyPercent);
  const contracted = dailyPercent * cdiMultiple(percentOfCdi);
  return {
    daily: compoundPeriods(initialCents, contracted, 1),
    monthlyApproximation: compoundPeriods(initialCents, contracted, month),
    annual: compoundPeriods(initialCents, contracted, year),
  };
}

export function compareCdi(initialCents: number, dailyPercent: number, percentages: readonly number[]) {
  return percentages.map(percentOfCdi => ({ percentOfCdi, ...estimateCdi(initialCents, dailyPercent, percentOfCdi) }));
}

/** Each simulated month represents approximately 21 business days. */
export function projectMonthlyCdi(options: {
  initialCents: number; contributionCents: number; months: number;
  dailyPercent: number; percentOfCdi: number; timing: Timing;
}) {
  const { initialCents, contributionCents, months, dailyPercent, percentOfCdi, timing } = options;
  if (timing !== "start" && timing !== "end") throw new RangeError("Momento do aporte inválido");
  money(contributionCents);
  rate(dailyPercent);
  const daily = rate(dailyPercent * cdiMultiple(percentOfCdi));
  const monthly = Math.expm1(month * Math.log1p(daily));
  if (!Number.isFinite(monthly)) throw new RangeError("Taxa mensal fora do intervalo");
  return project(initialCents, Array.from({ length: length(months) }, () => ({ rate: monthly, deposit: contributionCents, timing })));
}
