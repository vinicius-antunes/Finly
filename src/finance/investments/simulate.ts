import { defaultTax, products, type Index, type Investment, type Product } from "./model.ts";
import { estimate, type Rates } from "./returns.ts";

export type Scenario = { product: Product; index: Index; label: string };
export type Simulation = {
  initialCents: number; monthlyCents: number; months: number; start: string;
  cdbPercent: number; lciPercent: number; prefixedPercent?: number; ipcaSpread?: number;
};
export type Row = Scenario & {
  investedCents: number; grossCents: number; irCents: number; iofCents: number; custodyCents: number; netCents: number;
  netGainCents: number;
} | (Scenario & { unavailable: string });

const number = (value: number) => String(value).replace(".", ",");
export function addMonths(iso: string, months: number) {
  const [y, m, d] = iso.split("-").map(Number);
  const total = y * 12 + (m - 1) + months, year = Math.floor(total / 12), month = total % 12 + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

export function scenarios(input: Simulation): Scenario[] {
  const rows: Scenario[] = [
    { product: "poupanca", index: { kind: "poupanca" }, label: "Poupança" },
    { product: "cdb", index: { kind: "cdi", percent: input.cdbPercent }, label: `CDB ${number(input.cdbPercent)}% do CDI` },
    { product: "lci", index: { kind: "cdi", percent: input.lciPercent }, label: `LCI/LCA ${number(input.lciPercent)}% do CDI` },
    { product: "tesouro-selic", index: { kind: "selic", spread: 0 }, label: products["tesouro-selic"] },
  ];
  if (input.prefixedPercent !== undefined)
    rows.push({ product: "tesouro-prefixado", index: { kind: "prefixado", annualPercent: input.prefixedPercent },
      label: `${products["tesouro-prefixado"]} ${number(input.prefixedPercent)}% a.a.` });
  if (input.ipcaSpread !== undefined)
    rows.push({ product: "tesouro-ipca", index: { kind: "ipca", spread: input.ipcaSpread },
      label: `${products["tesouro-ipca"]} IPCA + ${number(input.ipcaSpread)}% a.a.` });
  return rows;
}

/** Same rules as the estimate of registered investments, applied to hypothetical aplicações. Nothing is saved. */
export function simulate(input: Simulation, rates: Rates): Row[] {
  if (!Number.isSafeInteger(input.initialCents) || input.initialCents < 0 || !Number.isSafeInteger(input.monthlyCents) ||
    input.monthlyCents < 0 || !Number.isInteger(input.months) || input.months < 1 || input.months > 600 ||
    input.initialCents + input.monthlyCents === 0)
    throw RangeError("Informe valor, aporte e prazo válidos.");
  const end = addMonths(input.start, input.months);
  const deposits = [
    ...(input.initialCents ? [{ date: input.start, cents: input.initialCents }] : []),
    ...Array.from({ length: input.months - 1 }, (_, index) => ({ date: addMonths(input.start, index + 1), cents: input.monthlyCents }))
      .filter(row => row.cents),
  ];
  if (!input.initialCents && input.monthlyCents) deposits.unshift({ date: input.start, cents: input.monthlyCents });
  const investedCents = deposits.reduce((sum, row) => sum + row.cents, 0);
  return scenarios(input).map(scenario => {
    const item: Investment = {
      id: "sim", name: scenario.label, institution: "Simulação", product: scenario.product, index: scenario.index,
      startDate: input.start, liquidity: "vencimento", tax: defaultTax(scenario.product), archived: false, statements: [],
      movements: deposits.map((row, index) => ({ id: `sim-${index}`, date: row.date, kind: "deposit", amountCents: row.cents, accountId: "sim" })),
    };
    const result = estimate(item, end, rates);
    if (result.status === "unavailable") return { ...scenario, unavailable: result.reason };
    return { ...scenario, investedCents, grossCents: result.grossCents, irCents: result.irCents, iofCents: result.iofCents,
      custodyCents: result.custodyCents, netCents: result.netCents, netGainCents: result.netCents - investedCents };
  });
}
