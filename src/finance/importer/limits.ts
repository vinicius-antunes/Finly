import type { Diagnostic, ImportFailure } from "./contracts.ts";

const MiB = 1024 * 1024;
export const limits = {
  files: 12,
  fileBytes: 8 * MiB,
  batchBytes: 24 * MiB,
  expandedBytes: 32 * MiB,
  zipEntries: 512,
  sheets: 64,
  rows: 100_000,
  columns: 1_024,
  cells: 150_000,
  batchCells: 300_000,
  text: 8 * MiB,
  batchText: 16 * MiB,
  field: 65_536,
  diagnostics: 200,
  ofxDepth: 32,
  ofxTags: 200_000,
  timeoutMs: 20_000,
} as const;

export class ImportError extends Error {
  readonly code: ImportFailure;
  constructor(code: ImportFailure) {
    super(code);
    this.code = code;
  }
}
export const failureCode = (error: unknown): ImportFailure => error instanceof ImportError ? error.code : "invalid-file";

export type Capacity = { cells: number; text: number };
export class ReadBudget {
  readonly diagnostics: Diagnostic[] = [];
  omittedDiagnostics = 0;
  readonly used: Capacity = { cells: 0, text: 0 };

  private readonly available: Capacity;
  constructor(available: Capacity) {
    this.available = available;
  }

  use(...values: (string | undefined)[]) {
    const text = values.reduce((sum, value) => {
      if (value !== undefined && value.length > limits.field) throw new ImportError("structure-limit");
      return sum + (value?.length ?? 0);
    }, 0);
    this.used.cells++;
    this.used.text += text;
    if (this.used.cells > limits.cells || this.used.text > limits.text) throw new ImportError("structure-limit");
    if (this.used.cells > this.available.cells || this.used.text > this.available.text) throw new ImportError("batch-limit");
  }

  warn(diagnostic: Diagnostic) {
    if (this.diagnostics.length < limits.diagnostics) this.diagnostics.push(diagnostic);
    else this.omittedDiagnostics++;
  }
}
