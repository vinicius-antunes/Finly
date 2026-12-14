import { products, type Index, type Investment } from "./model.ts";

const number = (value: number) => String(value).replace(".", ",");
export function indexLabel(index: Index) {
  if (index.kind === "cdi") return `${number(index.percent)}% do CDI`;
  if (index.kind === "selic") return index.spread ? `Selic ${index.spread > 0 ? "+" : ""}${number(index.spread)}% a.a.` : "Selic";
  if (index.kind === "ipca") return `IPCA ${index.spread >= 0 ? "+" : ""}${number(index.spread)}% a.a.`;
  if (index.kind === "prefixado") return `${number(index.annualPercent)}% a.a. prefixado`;
  return "Regra da poupança";
}
export const productLabel = (item: Pick<Investment, "product">) => products[item.product];
export const movementLabels = { deposit: "Aplicação", withdrawal: "Resgate", reversal: "Estorno" } as const;
