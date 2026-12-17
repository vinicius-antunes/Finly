export type ImportFormat = "xlsx" | "xls" | "ods" | "csv" | "ofx";
export type Encoding = "utf-8" | "utf-16le" | "utf-16be" | "windows-1252";
export type ImportedFile = { index: number; name: string; size: number; sha256?: string };
export type Point = { row: number; column: number };
export type Range = { start: Point; end: Point };
export type Diagnostic = {
  code: string;
  sheet?: number;
  at?: Point;
};
export type Cell = {
  column: number;
  kind: "empty" | "text" | "number" | "boolean" | "error" | "excel-date";
  value: string | number | boolean | null;
  numberFormat?: string | number;
  formula?: string;
};
export type Sheet = {
  index: number;
  name: string;
  visibility: "visible" | "hidden" | "very-hidden";
  range?: Range;
  rows: { row: number; sourceLine?: number; cells: Cell[] }[];
  merges: Range[];
  hiddenRows: number[];
  hiddenColumns: number[];
};
export type OfxField = { path: string[]; at: Point; raw: string; value: string };
export type OfxStatement = {
  kind: "bank" | "credit-card" | "investment";
  at: Point;
  fields: OfxField[];
  transactions: { at: Point; fields: OfxField[]; externalIds: OfxField[] }[];
  balances: OfxField[];
};
export type ImportedContent =
  | { format: "xlsx" | "xls" | "ods"; dateSystem: 1900 | 1904; sheets: Sheet[] }
  | { format: "csv"; encoding: Encoding; delimiter: "," | ";" | "\t"; sheets: Sheet[] }
  | { format: "ofx"; encoding: Encoding; syntax: "sgml" | "xml"; fields: OfxField[]; statements: OfxStatement[] };

export type ImportFailure = "unsupported-format" | "signature-mismatch" | "empty-file" | "invalid-file"
  | "unsafe-content" | "file-limit" | "batch-limit" | "structure-limit" | "expanded-limit"
  | "timeout" | "worker-unavailable";
export type ImportResult =
  | { file: ImportedFile; status: "read"; content: ImportedContent; diagnostics: Diagnostic[]; omittedDiagnostics: number }
  | { file: ImportedFile; status: "failed"; code: ImportFailure }
  | { file: ImportedFile; status: "cancelled" };
export type ImportProgress = { file: ImportedFile; stage: "reading" | "parsing" | "done" };
