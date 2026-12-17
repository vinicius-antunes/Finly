import { parseMoney } from "../../entry-system/ui/money.ts";
import type { DateOrder, Evidence, Separators, Source } from "./contracts.ts";

export function key(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
export function rawText(source?: Source) {
  if (source?.text !== undefined) return source.text.trim();
  return typeof source?.raw === "string" || typeof source?.raw === "number" ? String(source.raw).trim() : "";
}
export function evidence<T>(value: T | undefined, reason: string, sources: (Source | undefined)[] = [],
  confidence: Evidence<T>["confidence"] = value === undefined ? "insufficient" : "secure"): Evidence<T> {
  return { ...(value === undefined ? {} : { value }), confidence, reason, sources: sources.filter(s => s !== undefined) };
}

const supported = /^(BRL|R\$)$/i;
export function currencyOf(amount: Source | undefined, explicit: Source | undefined) {
  const text = rawText(amount);
  const token = /US\$|R\$|C\$|[€£¥$]|\b[A-Z]{3}\b/i.exec(text)?.[0] ??
    (typeof amount?.numberFormat === "string" ? /US\$|R\$|C\$|[€£¥$]/i.exec(amount.numberFormat)?.[0] : undefined);
  const declared = rawText(explicit);
  if ([declared, token].some(value => value && !supported.test(value))) {
    return evidence<string>(declared || token, "A moeda informada precisa de revisão. O Finly usa BRL.", [explicit, amount], "insufficient");
  }
  // Without any other currency in the file, the amount is in reais: no question to ask.
  return evidence("BRL", declared || token ? "A origem informa BRL." : "Moeda não informada: BRL.", [explicit, amount], "secure");
}

export function monetary(source?: Source, separator?: Separators, clues: Source[] = []): Evidence<number> {
  const raw = rawText(source);
  const fail = (reason: string) => evidence<number>(undefined, reason, [source]);
  if (!raw) return fail("Valor ausente.");
  let text = raw;
  const parentheses = /^\([^()]+\)$/.test(text);
  if (parentheses) text = text.slice(1, -1).trim();
  const firstSign = /^[+−-]/.exec(text)?.[0];
  if (firstSign) text = text.slice(1).trim();
  const prefix = /^(?:BRL\b|R\$)\s*/i.exec(text);
  if (prefix) text = text.slice(prefix[0].length).trim();
  else text = text.replace(/\s*(?:BRL|R\$)$/i, "").trim();
  const secondSign = /^[+−-]/.exec(text)?.[0];
  if ((parentheses && (firstSign || secondSign)) || (firstSign && secondSign))
    return fail("O valor contém sinais conflitantes.");
  if (secondSign) text = text.slice(1).trim();
  const sign = firstSign ?? secondSign;
  const negative = parentheses || sign === "-" || sign === "−";
  text = text.replace(/\u00a0|\u202f/g, " ");
  if (text.length > 64 || !/^\d[\d., ]*$/.test(text)) return fail("O valor contém caracteres inválidos ou moeda não suportada.");
  if (text.includes(" ")) {
    if (!/^\d{1,3}(?: \d{3})+(?:[.,]\d+)?$/.test(text)) return fail("Agrupamento de milhares inválido.");
    text = text.replaceAll(" ", "");
  }
  let decimal = "", inferred = false;
  const comma = text.lastIndexOf(","), dot = text.lastIndexOf(".");
  if (comma >= 0 && dot >= 0) decimal = comma > dot ? "," : ".";
  else if (comma >= 0 || dot >= 0) {
    const mark = comma >= 0 ? "," : ".";
    const last = Math.max(comma, dot);
    if (typeof source?.raw === "number" || text.length - last - 1 <= 2) decimal = mark;
    else if (text.indexOf(mark) === last) {
      const group = separator === "comma" ? "." : separator === "dot" ? "," : "";
      if (group !== mark || !/^\d{1,3}[.,]\d{3}$/.test(text))
        return fail(text.length - last - 1 === 3 && /^\d{1,3}[.,]\d{3}$/.test(text)
          ? "O separador pode indicar milhares ou casas decimais."
          : "O valor tem precisão incompatível com centavos.");
      inferred = true;
    }
  }
  const [whole, fraction = ""] = decimal ? text.split(decimal) : [text];
  const group = decimal === "," ? "." : decimal === "." ? "," : whole.includes(".") ? "." : ",";
  const grouped = group === "." ? /^\d{1,3}(?:\.\d{3})+$/ : /^\d{1,3}(?:,\d{3})+$/;
  if ((decimal && (text.split(decimal).length !== 2 || !/^\d{1,2}$/.test(fraction))) ||
    (!/^\d+$/.test(whole) && !grouped.test(whole))) return fail("Agrupamento inválido ou precisão incompatível com centavos.");
  try {
    const cents = parseMoney(whole.replaceAll(group, "") + (decimal ? "," + fraction : ""));
    return evidence(negative ? -cents : cents, inferred ? "Separador de milhares interpretado pelo formato da tabela." :
      "Valor convertido para centavos inteiros.", [source, ...(inferred ? clues : [])], inferred ? "probable" : "secure");
  } catch {
    return fail("O valor excede o limite seguro de centavos.");
  }
}

const months = ["janeiro jan january", "fevereiro fev february feb", "marco mar march", "abril abr april apr",
  "maio mai may", "junho jun june", "julho jul july", "agosto ago august aug", "setembro set september sep sept",
  "outubro out october oct", "novembro nov november", "dezembro dez december dec"];
const monthIndex = new Map(months.flatMap((names, index) => names.split(" ").map(name => [name, index + 1] as const)));
const pad = (value: number) => String(value).padStart(2, "0");
function civil(year: number, month: number, day: number) {
  if (year < 1000 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return undefined;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 ? year + "-" + pad(month) + "-" + pad(day) : undefined;
}
export type PeriodClue = { year?: number; month?: number };
export function periodClue(text: string): PeriodClue | undefined {
  const clean = text.trim();
  if (clean.length > 160) return undefined;
  const normalized = key(clean).replace(/^(?:extrato|statement|lancamentos|movimentacoes|relatorio|periodo|fatura|invoice|mes|ano)\s+/, "");
  const parts = normalized.split(" ").filter(word => word !== "de" && word !== "of");
  if (parts.length > 2 || !parts[0]) return undefined;
  const year = parts.find(word => /^\d{4}$/.test(word));
  const monthToken = parts.find(word => word !== year);
  const month = monthToken ? monthIndex.get(monthToken) ?? (/^\d{1,2}$/.test(monthToken) ? +monthToken : 0) : undefined;
  if (month === 0 || (month ?? 0) > 12 || (year && +year < 1000) || (!year && normalized.match(/^\d/))) return undefined;
  return { year: year ? +year : undefined, month };
}
export type ParsedDate = { day?: string; period?: string };
type DateOptions = { order?: DateOrder; year?: number; month?: number; dayOnly?: boolean; system?: 1900 | 1904; excel?: boolean; ofx?: boolean; periodOnly?: boolean };
export function dateValue(source: Source | undefined, options: DateOptions = {}): Evidence<ParsedDate> {
  const raw = rawText(source);
  const fail = (reason: string) => evidence<ParsedDate>(undefined, reason, [source]);
  if (!raw) return fail("Data ausente.");
  let date: string | undefined;
  let inferred = false;
  if (options.excel && typeof source?.raw === "number" && options.system) {
    const n = Math.floor(source.raw);
    if (n < (options.system === 1900 ? 1 : 0) || n > 2_958_465 || (options.system === 1900 && n === 60))
      return fail("O serial do Excel não representa uma data civil válida.");
    const base = options.system === 1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, n < 60 ? 31 : 30);
    const d = new Date(base + n * 86_400_000);
    date = civil(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  } else if (options.ofx) {
    const token = /^(\d{4})(\d{2})(\d{2})(?:(?:[01]\d|2[0-3])[0-5]\d[0-5]\d(?:\.\d+)?(?:\[[^\]\r\n]+\])?)?$/.exec(raw);
    if (token) date = civil(+token[1], +token[2], +token[3]);
  } else {
    const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.exec(raw);
    const local = /^(\d{1,2})([./-])(\d{1,2})(?:\2(\d{4}|\d{2}))?$/.exec(raw);
    // "13 de out", "13/out/26", "13-outubro-2026": month written as a word.
    const named = /^(\d{1,2})(?:\s+de\s+|\s*[./-]\s*|\s+)(\p{L}{3,9})\.?(?:(?:\s+de\s+|\s*[./-]\s*|\s+)(\d{4}|\d{2}))?$/u.exec(raw);
    const namedMonth = named ? monthIndex.get(key(named[2])) : undefined;
    const fullYear = (text?: string) => text === undefined ? undefined : text.length === 2 ? 2000 + +text : +text;
    if (iso) date = civil(+iso[1], +iso[2], +iso[3]);
    else if (named && namedMonth && !(options.periodOnly && !named[3])) {
      const year = fullYear(named[3]) ?? options.year;
      if (year === undefined) return fail("A data não informa o ano e a origem não oferece um ano consistente.");
      date = civil(year, namedMonth, +named[1]);
      inferred = !named[3];
    } else if (/^\d{1,2}$/.test(raw) && options.dayOnly && options.year && options.month && !options.periodOnly) {
      // A column with only the day ("5", "17"): the month and year come from the sheet name or a title.
      date = civil(options.year, options.month, +raw);
      inferred = true;
    } else if (local && !(options.periodOnly && !local[4])) {
      const a = +local[1], b = +local[3], year = fullYear(local[4]) ?? options.year;
      if (year === undefined) return fail("A data não informa o ano e a origem não oferece um ano consistente.");
      // Brazilian files write day first. The table's own dates (a day above 12) or a mapping choice can still say otherwise.
      const order = a > 12 ? "dmy" : b > 12 ? "mdy" : options.order ??
        (a !== b && options.month === a ? "mdy" : "dmy");
      date = civil(year, order === "mdy" ? a : b, order === "mdy" ? b : a);
      inferred = !local[4];
    } else {
      const clue = periodClue(raw);
      if (clue?.year && clue.month && civil(clue.year, clue.month, 1))
        return evidence({ period: clue.year + "-" + pad(clue.month) }, "A origem informa mês e ano.", [source]);
    }
  }
  if (!date) return fail("A data da origem é inválida ou não pôde ser interpretada.");
  return evidence({ day: date, period: date.slice(0, 7) }, inferred ? "Data interpretada com evidência de ano ou ordem da origem." : "Data civil válida na origem.",
    [source], inferred ? "probable" : "secure");
}

export function orderClue(raw: string): DateOrder | undefined {
  const pair = /^(\d{1,2})[./-](\d{1,2})(?:[./-]\d{4})?$/.exec(raw);
  return pair && +pair[1] > 12 && +pair[2] <= 12 ? "dmy"
    : pair && +pair[2] > 12 && +pair[1] <= 12 ? "mdy" : undefined;
}
export function separatorClue(raw: string): Separators | undefined {
  const pair = /([.,])\d{1,2}\s*\)?$/.exec(raw);
  return pair?.[1] === "," ? "comma" : pair?.[1] === "." ? "dot" : undefined;
}
