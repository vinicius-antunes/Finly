import type { Cell, ImportedContent, Range, Sheet } from "./contracts.ts";
import { ImportError, limits, type ReadBudget } from "./limits.ts";
import { checkedWorkbookZip } from "./xlsx-container.ts";
import { checkXlsContainer } from "./xls-container.ts";
import { read, SSF, utils, type CellObject, type Range as ExcelRange, type WorkSheet } from "@e965/xlsx";

function rangeOf(range: ExcelRange): Range {
  if (![range.s.r, range.s.c, range.e.r, range.e.c].every(value => Number.isSafeInteger(value) && value >= 0) ||
    range.s.r > range.e.r || range.s.c > range.e.c ||
    range.e.r >= limits.rows || range.e.c >= limits.columns)
    throw new ImportError("structure-limit");
  return { start: { row: range.s.r + 1, column: range.s.c + 1 }, end: { row: range.e.r + 1, column: range.e.c + 1 } };
}

function presentCells(sheet: WorkSheet, index: number, format: "xlsx" | "xls" | "ods", budget: ReadBudget): Sheet["rows"] {
  const rows = new Map<number, Cell[]>();
  for (const key of Object.keys(sheet)) {
    if (!/^[A-Z]{1,3}[1-9]\d{0,6}$/.test(key)) continue;
    const { r, c } = utils.decode_cell(key);
    if (r >= limits.rows || c >= limits.columns) throw new ImportError("structure-limit");
    const source = sheet[key] as CellObject;
    const v = source.v ?? null;
    if (typeof v !== "string" && typeof v !== "boolean" &&
      (v !== null && (typeof v !== "number" || !Number.isFinite(v)))) throw new ImportError("invalid-file");
    const formula = source.f ?? (source.F ? "" : undefined);
    const formatCode: string | undefined = typeof source.z === "number" ? SSF.get_table()[source.z] : source.z;
    budget.use(typeof v === "string" ? v : undefined, formula, formatCode);
    if (formula !== undefined) {
      const at = { row: r + 1, column: c + 1 };
      if (v === null || source.t === "z") budget.warn({ code: "formula-cache-missing", sheet: index, at });
      else if (v === "" && format === "xls") budget.warn({ code: "formula-cache-blank", sheet: index, at });
    }
    const kind = source.t === "z" || v === null ? "empty" : source.t === "e" ? "error"
      : typeof v === "number" ? (formatCode && SSF.is_date(formatCode) ? "excel-date" : "number")
        : typeof v === "boolean" ? "boolean" : "text";
    const cell: Cell = { column: c + 1, kind, value: source.t === "z" ? null : v };
    if (source.z !== undefined) cell.numberFormat = source.z;
    if (formula !== undefined) cell.formula = formula;
    const cells = rows.get(r + 1) ?? [];
    cells.push(cell);
    rows.set(r + 1, cells);
  }
  return [...rows].sort(([a], [b]) => a - b)
    .map(([row, cells]) => ({ row, cells: cells.sort((a, b) => a.column - b.column) }));
}

export function readExcel(bytes: Uint8Array, format: "xlsx" | "xls" | "ods", budget: ReadBudget): ImportedContent {
  if (format === "xls") checkXlsContainer(bytes);
  const book = read(format === "xls" ? bytes : checkedWorkbookZip(bytes, format), {
    type: "array", cellDates: false, cellFormula: true, cellNF: true, cellText: false,
    cellHTML: false, cellStyles: true, sheetStubs: true, dense: false, WTF: true,
  });
  if (!book.SheetNames.length) throw new ImportError("invalid-file");
  if (book.SheetNames.length > limits.sheets) throw new ImportError("structure-limit");
  const sheets = book.SheetNames.map((name, offset): Sheet => {
    const source = Object.hasOwn(book.Sheets, name) ? book.Sheets[name] : undefined;
    if (!source) throw new ImportError("invalid-file");
    const index = offset + 1;
    const metadata = book.Workbook?.Sheets?.[offset];
    const visibility = metadata?.Hidden === 2 ? "very-hidden" : metadata?.Hidden === 1 ? "hidden" : "visible";
    const merges = source["!merges"] ?? [];
    if (merges.length > limits.cells || (source["!rows"]?.length ?? 0) > limits.rows ||
      (source["!cols"]?.length ?? 0) > limits.columns) throw new ImportError("structure-limit");
    for (const _merge of merges) budget.use();
    budget.use(name);
    const hiddenRows = source["!rows"]?.flatMap((row, i) => row?.hidden ? [i + 1] : []) ?? [];
    const hiddenColumns = source["!cols"]?.flatMap((column, i) => column?.hidden ? [i + 1] : []) ?? [];
    for (const _row of hiddenRows) budget.use();
    for (const _column of hiddenColumns) budget.use();
    const rows = presentCells(source, index, format, budget);
    return {
      name, index, visibility, rows, merges: merges.map(rangeOf),
      range: source["!ref"] ? rangeOf(utils.decode_range(source["!ref"])) : undefined,
      hiddenRows, hiddenColumns,
    };
  });
  return { format, dateSystem: book.Workbook?.WBProps?.date1904 ? 1904 : 1900, sheets };
}
