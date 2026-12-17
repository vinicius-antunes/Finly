import type { Cell, ImportedFile, Sheet } from "../contracts.ts";
import type { DateOrder, Field, Mapping, MappingOverride, Region, Separators, Source } from "./contracts.ts";
import { evidence, key, orderClue, periodClue, rawText, separatorClue } from "./normalize.ts";

const synonyms: Record<Field, string> = {
  description: "descricao|historico|historico do lancamento|estabelecimento|compra|lancamento|memo|description|merchant|details|narrative|payee|title|titulo|item|detalhe|detalhes",
  operationDate: "data|dia|data da compra|data compra|data da operacao|data operacao|data da transacao|data transacao|date|transaction date|purchase date",
  period: "competencia|mes de referencia|competencia financeira|periodo|reference month|period",
  invoicePeriod: "mes da fatura|competencia da fatura|fatura|invoice month|statement month|billing period",
  dueDate: "vencimento|data de vencimento|due date|dates vencimento",
  settlementDate: "pagamento|liquidacao|data de pagamento|data do pagamento|data de recebimento|data do recebimento|data liquidacao|data da liquidacao|data efetiva da liquidacao|data da quitacao|payment date|settlement date|dates pagamento",
  amount: "valor|quantia|total|amount|transaction amount|valor total|valor da parcela",
  debit: "debito|saida|valor debito|amount debit|debit|withdrawal|despesa|despesas",
  credit: "credito|entrada|valor credito|amount credit|credit|deposit|receita|receitas",
  currency: "moeda|currency|currency code",
  paymentMethod: "forma de pagamento|meio de pagamento|metodo de pagamento|payment method",
  kind: "tipo|operacao|natureza|tipo de movimentacao|movimentacao|type|transaction type|direction",
  category: "categoria|grupo|classificacao|category|group",
  institution: "banco|instituicao|instituicao financeira|bank|institution",
  account: "conta|carteira|conta origem|conta de origem|account|source account|from account|wallet",
  destination: "conta destino|conta de destino|destination account|to account",
  card: "cartao|cartao de credito|card|credit card",
  installment: "parcela|parcelamento|installment|instalment|installments",
  part: "numero da parcela|parcela atual|installment number",
  parts: "total de parcelas|numero de parcelas|quantidade de parcelas|qtd parcelas|qtde parcelas|qtd parc|qtde parc|quantidade parcela|installment count",
  status: "status|situacao|situacao financeira|situacao do pagamento|situacao da compra|status da compra|pago|paid|pendente|payment status|transaction status|purchase status",
  interestRate: "juros pct|juros percentual|juros ao mes|juros mensal|taxa de juros|taxa juros|taxa de juros ao mes|percentual de juros|interest rate|monthly interest",
  originalAmount: "valor a vista|valor original|valor sem juros|preco a vista|valor da compra a vista|original amount|cash price",
  reimbursementAmount: "reembolso valor|valor do reembolso|valor reembolso|valor a reembolsar|reembolso a receber|reimbursement amount|amount owed",
  reimbursementPerson: "reembolso pessoa|pessoa do reembolso|quem reembolsa|quem deve|reembolsado por|devedor|reimbursement person|owed by",
  externalId: "fitid|id externo|id da transacao|referencia|reference|transaction id|external id",
};
const aliases = new Map(Object.entries(synonyms).flatMap(([field, words]) => words.split("|").map(word => [word, field as Field] as const)));
// Spreadsheets exported by other tools often drop connectives: "total_parcelas", "forma_pagamento", "data_compra".
const connectives = /\b(?:de|da|do|das|dos)\b/g;
const compact = (label: string) => label.replace(connectives, " ").replace(/\s+/g, " ").trim();
const compactAliases = new Map<string, Field | null>();
for (const [word, field] of aliases) {
  const short = compact(word);
  if (short === word || aliases.has(short)) continue;
  const known = compactAliases.get(short);
  compactAliases.set(short, known === undefined || known === field ? field : null); // null: ambiguous, never guessed
}
const exact = (label: string) => aliases.get(label) ?? compactAliases.get(compact(label)) ?? undefined;
// Plural headers ("valores", "historicos", "datas") mean the same column as the singular label.
const singular = (label: string) => label.split(" ").map(word => word.length > 3 ? word.replace(/(?:es|s)$/, "") : word).join(" ");
const singularLoose = (label: string) => label.split(" ").map(word => word.length > 3 ? word.replace(/s$/, "") : word).join(" ");
// Abbreviations common in hand-made spreadsheets: "Vlr", "Dt. compra", "Hist.", "Venc.", "Valor (R$)".
// A Map, so a header such as "constructor" never reads a built-in property of a plain object.
const abbreviations = new Map(Object.entries({
  vlr: "valor", vl: "valor", dt: "data", desc: "descricao", descr: "descricao", hist: "historico", venc: "vencimento",
  vcto: "vencimento", vencto: "vencimento", parc: "parcela", parcs: "parcelas", cat: "categoria", lanc: "lancamento",
  estab: "estabelecimento", pgto: "pagamento", pagto: "pagamento", ref: "referencia", comp: "competencia", qtd: "quantidade",
  qtde: "quantidade", obs: "observacao", nr: "numero", num: "numero",
}));
const currency = /\s+(?:r|rs|brl|em reais|reais)$/;
const expand = (label: string) => label.replace(currency, "").split(" ").map(word => abbreviations.get(word) ?? word).join(" ");
const single = [...aliases.keys()].filter(word => !word.includes(" "));
// A truncated single word ("VENCIm", "categ") counts only when it starts exactly one known label.
function prefix(label: string) {
  if (label.includes(" ") || label.length < 5) return undefined;
  const fields = new Set(single.filter(word => word.startsWith(label)).map(word => aliases.get(word)));
  return fields.size === 1 ? [...fields][0] : undefined;
}
const variants = (label: string) => exact(label) ?? exact(singularLoose(label)) ?? exact(singular(label));
const alias = (label: string) => variants(label) ?? (expand(label) !== label ? variants(expand(label)) : undefined) ?? prefix(label);
const moneyFields = ["amount", "debit", "credit"] as const;
type Row = Sheet["rows"][number];

export const meaningful = (cell: Cell) => cell.formula !== undefined ||
  (cell.value !== null && !(typeof cell.value === "string" && !cell.value.trim()));
export function sourceOf(file: ImportedFile, sheet: Sheet, row?: Row, cell?: Cell): Source {
  return {
    file, sheet: { index: sheet.index, name: sheet.name },
    ...(row ? { at: { row: row.sourceLine ?? row.row, column: cell?.column ?? row.cells[0]?.column ?? 1 }, record: row.row } : {}),
    raw: cell ? cell.value : row ? null : sheet.name,
    ...(cell ? { cellKind: cell.kind } : {}),
    ...(cell?.formula === undefined ? {} : { formula: cell.formula }),
    ...(cell?.numberFormat === undefined ? {} : { numberFormat: cell.numberFormat }),
  };
}

function lookup(cell: Cell) {
  if (typeof cell.value !== "string" || cell.value.length > 96 || cell.formula !== undefined) return "";
  return key(cell.value);
}
function headerReliable(mapping: Mapping) {
  return moneyFields.some(field => mapping[field]?.value !== undefined) &&
    (!!mapping.description?.value || !!mapping.operationDate?.value || !!mapping.period?.value);
}
function mapCells(file: ImportedFile, sheet: Sheet, row: Row, cells: Cell[], parent?: Row, group?: Map<number, Cell>) {
  const mapping: Mapping = {};
  if (cells.some(cell => cell.kind === "excel-date" || typeof cell.value === "number" ||
    typeof cell.value === "string" && dateShape.test(cell.value.trim()))) return mapping;
  for (const cell of cells) {
    const label = lookup(cell);
    if (!label) continue;
    const ancestor = group?.get(cell.column);
    const parentLabel = ancestor && lookup(ancestor);
    const combined = parentLabel ? alias(parentLabel + " " + label) : undefined;
    const field = combined ?? alias(label);
    if (!field) continue;
    const source = sourceOf(file, sheet, row, cell);
    if (mapping[field]) mapping[field] = evidence<number>(undefined, "Há mais de uma coluna compatível com este campo.", [...mapping[field]!.sources, source]);
    else mapping[field] = evidence(cell.column, combined ? "Cabeçalho composto em duas linhas." : "Rótulo reconhecido no cabeçalho.",
      [combined && parent && ancestor ? sourceOf(file, sheet, parent, ancestor) : undefined, source],
      label === "total" || field === "debit" || field === "credit" ? "probable" : "secure");
  }
  return mapping;
}
function bands(cells: Cell[]) {
  const groups: Cell[][] = [];
  let previous = -2;
  for (const cell of cells) {
    if (!meaningful(cell)) continue;
    if (cell.column > previous + 1) groups.push([]);
    groups.at(-1)!.push(cell);
    previous = cell.column;
  }
  return groups;
}
function findHeaders(file: ImportedFile, sheet: Sheet, row: Row, parent: Row | undefined, merges: Sheet["merges"]) {
  const groups = bands(row.cells);
  const context = new Map<number, Cell>();
  if (parent) {
    for (const cell of parent.cells) if (lookup(cell)) context.set(cell.column, cell);
    for (const merge of merges) {
      const value = context.get(merge.start.column);
      if (value) for (let column = merge.start.column; column <= merge.end.column; column++) context.set(column, value);
    }
  }
  const headers = groups.map(cells => ({ cells, mapping: mapCells(file, sheet, row, cells, parent, context) })).filter(h => headerReliable(h.mapping));
  if (!headers.length && groups.length > 1) {
    const cells = groups.flat();
    const mapping = mapCells(file, sheet, row, cells, parent, context);
    if (headerReliable(mapping)) headers.push({ cells, mapping });
  }
  return headers;
}

const dateShape = /^(?:\d{4}-\d{2}-\d{2}|\d{1,2}[./-]\d{1,2}(?:[./-](?:\d{4}|\d{2}))?|\d{1,2}(?:\s+de\s+|\s*[./-]\s*|\s+)(?:jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\p{L}*\.?(?:(?:\s+de\s+|\s*[./-]\s*|\s+)(?:\d{4}|\d{2}))?)$/iu;
const amountShape = /^(?:\()?\s*(?:R\$\s*)?[-−+]?\d[\d., ]*\)?$/i;
function infer(file: ImportedFile, sheet: Sheet, rows: Row[]): Mapping {
  const samples = new Map<number, { date: number; amount: number; description: number; sources: Source[] }>();
  for (const row of rows) for (const cell of row.cells) {
    if (!meaningful(cell)) continue;
    const text = rawText({ file, raw: cell.value });
    if (text.length > 128) continue;
    const type = cell.kind === "excel-date" || dateShape.test(text) ? "date" : amountShape.test(text) ? "amount" :
      typeof cell.value === "string" && /\p{L}/u.test(text) && !periodClue(text) ? "description" : undefined;
    if (!type) continue;
    const sample = samples.get(cell.column) ?? { date: 0, amount: 0, description: 0, sources: [] };
    sample[type]++;
    if (sample.sources.length < 3) sample.sources.push(sourceOf(file, sheet, row, cell));
    samples.set(cell.column, sample);
  }
  const mapping: Mapping = {};
  for (const [field, type] of [["operationDate", "date"], ["amount", "amount"], ["description", "description"]] as const) {
    const viable = [...samples].filter(([, v]) => v[type] >= 2 && v[type] > (v.amount + v.date + v.description) / 2);
    if (viable.length === 1) mapping[field] = evidence(viable[0][0], "Amostra de linhas com valores consistentes.", viable[0][1].sources, "probable");
  }
  return mapping;
}

export type RegionPlan = { region: Region; order?: DateOrder; separator?: Separators; dateEvidence?: Source[]; moneyEvidence?: Source[] };
export function planSheet(file: ImportedFile, sheet: Sheet, overrides: readonly MappingOverride[],
  checkpoint: () => void): RegionPlan[] {
  const plans: RegionPlan[] = [];
  const mergedRows = new Map<number, Sheet["merges"]>();
  for (const merge of sheet.merges) {
    const current = mergedRows.get(merge.start.row) ?? [];
    current.push(merge);
    mergedRows.set(merge.start.row, current);
  }
  const mapped = new Map<string, MappingOverride>();
  for (const override of overrides) mapped.set(override.headerRow + ":" + (override.firstColumn ?? "*"), override);
  const active: RegionPlan[] = [];
  function start(row: number, first: number, last: number, suggested: Mapping, headerRows: number[], title?: Source) {
    const override = mapped.get(row + ":" + first) ?? mapped.get(row + ":*");
    const mapping: Mapping = override?.columns ? {} : suggested;
    for (const [field, column] of Object.entries(override?.columns ?? {})) {
      if (Number.isInteger(column) && column >= 1 && column <= 1024 && Object.hasOwn(synonyms, field))
        mapping[field as Field] = evidence(column, "Coluna indicada na revisão.");
    }
    const selected = Object.values(mapping).flatMap(entry => entry.value === undefined ? [] : [entry.value]);
    const region: Region = {
      id: [file.index, sheet.index, row, first].join(":"), file, sheet: { index: sheet.index, name: sheet.name },
      start: { row: row + 1, column: Math.min(first, ...selected) },
      end: { row: sheet.rows.at(-1)?.row ?? row, column: Math.max(last, ...selected) },
      headerRows, hidden: sheet.visibility !== "visible", mapping, ...(title ? { title } : {}),
    };
    const plan = { region, order: override?.dateOrder, separator: override?.decimalSeparator };
    plans.push(plan);
    active.push(plan);
  }
  let parent: Row | undefined;
  const above: Row[] = [];
  // Side-by-side tables often carry their own name right above the header: "LATAM INFINITY", "VISA - FECHA DIA 06".
  function titleOf(first: number, last: number, headerRows: number[]): Source | undefined {
    for (const candidate of above) {
      if (headerRows.includes(candidate.row)) continue;
      const cells = candidate.cells.filter(cell => meaningful(cell) && cell.column >= first && cell.column <= last);
      if (!cells.length) continue;
      const text = cells.map(cell => typeof cell.value === "string" && cell.formula === undefined ? cell.value.trim() : "");
      if (cells.length > 2 || text.some(value => !value || value.length > 64 || alias(key(value)) || periodClue(value))) return undefined;
      return { ...sourceOf(file, sheet, candidate, cells[0]), text: text.join(" ") };
    }
    return undefined;
  }
  for (const row of sheet.rows) {
    checkpoint();
    const found = findHeaders(file, sheet, row, parent?.row === row.row - 1 ? parent : undefined,
      mergedRows.get(row.row - 1) ?? []);
    const manual = !found.length && (mapped.get(row.row + ":*") ??
      mapped.get(row.row + ":" + (row.cells.find(meaningful)?.column ?? 1)));
    if (manual) found.push({ cells: row.cells.filter(meaningful), mapping: {} });
    if (found.length) {
      for (const { cells, mapping } of found) {
        const first = cells[0]?.column ?? 1, last = cells.at(-1)?.column ?? first;
        const hasParent = Object.values(mapping).some(item => item?.reason === "Cabeçalho composto em duas linhas.");
        for (let i = active.length - 1; i >= 0; i--) {
          const region = active[i].region;
          if (region.start.column <= last && region.end.column >= first) {
            region.end.row = row.row - (hasParent ? 2 : 1);
            active.splice(i, 1);
          }
        }
        const headerRows = hasParent && parent ? [parent.row, row.row] : [row.row];
        start(row.row, first, last, mapping, headerRows, titleOf(first, last, headerRows));
      }
    }
    parent = row;
    if (row.cells.some(meaningful)) above.unshift(row);
    if (above.length > 3) above.pop();
  }
  if (!plans.length) {
    const sample = sheet.rows.slice(0, 32);
    const mapping = infer(file, sheet, sample);
    if (headerReliable(mapping) || mapped.has("0:*") || mapped.has("0:" + (sheet.range?.start.column ?? 1)))
      start(0, sheet.range?.start.column ?? 1, sheet.range?.end.column ?? 1024, mapping, []);
  }
  return plans;
}

export function updateClues(plan: RegionPlan, file: ImportedFile, sheet: Sheet, samples: readonly Row[]) {
  const dateVotes = new Map<DateOrder, Source>(), moneyVotes = new Map<Separators, Source>();
  const date = plan.region.mapping.operationDate?.value;
  const amounts = moneyFields.map(field => plan.region.mapping[field]?.value).filter(column => column !== undefined);
  for (const row of samples) for (const cell of row.cells) {
    if (typeof cell.value !== "string") continue;
    const raw = cell.value.trim();
    const order = cell.column === date && orderClue(raw);
    const style = amounts.includes(cell.column) && separatorClue(raw);
    if (order && !dateVotes.has(order)) dateVotes.set(order, sourceOf(file, sheet, row, cell));
    if (style && !moneyVotes.has(style)) moneyVotes.set(style, sourceOf(file, sheet, row, cell));
  }
  if (!plan.order && dateVotes.size === 1) {
    plan.order = [...dateVotes.keys()][0];
    plan.dateEvidence = [...dateVotes.values()];
  }
  if (!plan.separator && moneyVotes.size === 1) {
    plan.separator = [...moneyVotes.keys()][0];
    plan.moneyEvidence = [...moneyVotes.values()];
  }
}
