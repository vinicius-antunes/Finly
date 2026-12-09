import { digest } from "../receipts/model.ts";
import type { ImportedFile, ImportResult } from "./contracts.ts";
import { readCsv } from "./csv.ts";
import { identifyFormat } from "./format.ts";
import { failureCode, limits, ReadBudget, type Capacity } from "./limits.ts";
import { readOfx } from "./ofx.ts";

export type ReadOutcome = { result: ImportResult; used?: Capacity };

export async function readContent(file: ImportedFile, bytes: Uint8Array, available: Capacity = limits): Promise<ReadOutcome> {
  try {
    if (file.size !== bytes.length || bytes.length > limits.fileBytes)
      return { result: { file, status: "failed", code: "file-limit" } };
    const format = identifyFormat(file.name, bytes);
    const budget = new ReadBudget(available);
    const content = format === "csv" ? readCsv(bytes, budget) : format === "ofx" ? readOfx(bytes, budget)
      : (await import("./excel.ts")).readExcel(bytes, format, budget);
    return {
      result: { file: { ...file, sha256: await digest(bytes.slice()) }, status: "read", content, diagnostics: budget.diagnostics, omittedDiagnostics: budget.omittedDiagnostics },
      used: budget.used,
    };
  } catch (error) {
    return { result: { file, status: "failed", code: failureCode(error) } };
  }
}
