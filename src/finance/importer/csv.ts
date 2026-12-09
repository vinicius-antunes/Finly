import type { ImportedContent, Sheet } from "./contracts.ts";
import { decodeText } from "./format.ts";
import { ImportError, limits, type ReadBudget } from "./limits.ts";

const separators = [",", ";", "\t"] as const;
type Delimiter = typeof separators[number];

function scan(text: string, delimiter: Delimiter, rowFound: (fields: string[], line: number) => boolean) {
  let row: string[] = [];
  let start = 0;
  let quoted = false;
  let close = -1;
  let escaping = false;
  let line = 1, rowStart = 1;

  for (let i = 0; i <= text.length; i++) {
    const char = text[i];
    if (char === "\n" || (char === "\r" && text[i + 1] !== "\n")) line++;
    if (i - start > limits.field + 2) throw new ImportError("structure-limit");
    if (i === start && char === '"') {
      quoted = true;
      continue;
    }
    if (quoted && close < 0) {
      if (char === undefined) throw new ImportError("invalid-file");
      if (char === '"') {
        if (text[i + 1] === '"') { escaping = true; i++; }
        else close = i;
      }
      continue;
    }
    const newline = char === "\n" || char === "\r";
    const end = char === undefined;
    if (char !== delimiter && !newline && !end) {
      if (quoted) throw new ImportError("invalid-file");
      continue;
    }
    if (end && start === i && row.length === 0) break;
    if (row.length >= limits.columns) throw new ImportError("structure-limit");
    row.push(quoted ? (escaping ? text.slice(start + 1, close).replaceAll('""', '"') : text.slice(start + 1, close))
      : text.slice(start, i));
    if (newline || end) {
      if (!rowFound(row, rowStart)) return;
      row = [];
      if (char === "\r" && text[i + 1] === "\n") { i++; line++; }
      rowStart = line;
    }
    start = i + 1;
    quoted = false;
    close = -1;
    escaping = false;
  }
}

function sample(text: string, delimiter: Delimiter) {
  const counts = new Map<number, number>();
  let seen = 0;
  try {
    scan(text, delimiter, row => {
      if (row.some(value => value.trim())) counts.set(row.length, (counts.get(row.length) ?? 0) + 1);
      return ++seen < 32;
    });
  } catch (error) {
    if (error instanceof ImportError) return { delimiter, score: -1, width: 1, issue: error.code };
    throw error;
  }
  const widths = [...counts].filter(([width]) => width > 1);
  const [width] = widths.sort((a, b) => b[1] - a[1])[0] ?? [1, 0];
  const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
  // A batch can contain tables of distinct widths. A decimal separator often
  // produces two columns, but offers less evidence than wider coherent rows.
  const score = widths.reduce((sum, [columns, votes]) => sum + votes * votes * Math.log2(columns), 0);
  return { delimiter, score: total ? score / total : 0, width };
}

export function readCsv(bytes: Uint8Array, budget: ReadBudget): ImportedContent {
  const { text, encoding } = decodeText(bytes, budget);
  if (/^\s*(?:OFXHEADER:|<\?xml\s|<(?:OFX|html)\b|%PDF-|<!DOCTYPE\b)/i.test(text))
    throw new ImportError("signature-mismatch");
  const candidates = separators.map(delimiter => sample(text, delimiter))
    .sort((a, b) => b.score - a.score || b.width - a.width);
  const [best, alternative] = candidates;
  if (best.score <= 0 && candidates.some(candidate => candidate.issue === "structure-limit"))
    throw new ImportError("structure-limit");
  if (best.score < 0) throw new ImportError("invalid-file");
  if (best.score === alternative.score || best.score === 0) budget.warn({ code: "delimiter-ambiguous", sheet: 1 });

  const sheet: Sheet = { index: 1, name: "CSV", visibility: "visible", rows: [], merges: [], hiddenRows: [], hiddenColumns: [] };
  let width = 0;
  scan(text, best.delimiter, (fields, sourceLine) => {
    const row = sheet.rows.length + 1;
    if (row > limits.rows) throw new ImportError("structure-limit");
    if (fields.length !== best.width && fields.some(value => value.trim()))
      budget.warn({ code: "irregular-columns", sheet: 1, at: { row: sourceLine, column: 1 } });
    sheet.rows.push({ row, sourceLine, cells: fields.map((value, index) => {
      budget.use(value);
      return { column: index + 1, kind: value === "" ? "empty" : "text", value };
    }) });
    width = Math.max(width, fields.length);
    return true;
  });
  sheet.range = { start: { row: 1, column: 1 }, end: { row: sheet.rows.length, column: width } };
  return { format: "csv", encoding, delimiter: best.delimiter, sheets: [sheet] };
}
