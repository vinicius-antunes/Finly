import { dateOK, periodOK } from "../../entry-system/schema.ts";

/** Essential provenance travels in the same state and backup as financial records. */
export type ImportTarget = {
  kind: "operation" | "settlement" | "transfer" | "purchase" | "invoice" | "invoicePayment" | "claim" | "agreement" | "investmentMovement";
  id: string;
  existing?: true;
  /** Only for investmentMovement: the investment that holds the movement. */
  investment?: string;
};
export type ImportStamp = {
  file: number;
  row: string;
  bank?: [scope: string, original: string];
  dates?: { operationDate: string; period: string; dueDate?: string };
  targets?: ImportTarget[];
};
export type ImportBatch = { id: string; at: string; files: string[]; rows: ImportStamp[];
  proof?: { hash: string; periods: string[]; files: number; ignored: number };
  reversedAt?: string;
};
export type ImportHistory = { version: 1 | 2 | 3; batches: ImportBatch[] };

const digest = (value: unknown) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const id = (value: unknown) => typeof value === "string" && value.length > 0 && value.length <= 200;
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const allowed = (value: Record<string, unknown>, keys: string[]) => Object.keys(value).every(key => keys.includes(key));
const targets = ["operation", "settlement", "transfer", "purchase", "invoice", "invoicePayment", "claim", "agreement", "investmentMovement"];
export const importTimestamp = (value: unknown): value is string => typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value && dateOK(value.slice(0, 10));

export function validateImportHistory(value: unknown): asserts value is ImportHistory {
  const reject = () => { throw Error("Metadados de importação inválidos."); };
  if (!object(value) || (value.version !== 1 && value.version !== 2 && value.version !== 3) || !allowed(value, ["version", "batches"]) || !Array.isArray(value.batches)) {
    throw Error("Versão de metadados de importação inválida.");
  }
  const sessions = new Set<string>();
  for (const batch of value.batches) {
    if (!object(batch) || !allowed(batch, value.version !== 1 ? ["id", "at", "files", "rows", "proof", "reversedAt"] : ["id", "at", "files", "rows"]) ||
      !id(batch.id) || !importTimestamp(batch.at) ||
      sessions.has(String(batch.id)) || !Array.isArray(batch.files) || !batch.files.length || batch.files.length > 12 ||
      !batch.files.every(digest) || new Set(batch.files).size !== batch.files.length ||
      !Array.isArray(batch.rows) || !batch.rows.length) throw Error("Sessão de importação inválida.");
    sessions.add(String(batch.id));
    if (batch.proof !== undefined && (!object(batch.proof) || !allowed(batch.proof, ["hash", "periods", "files", "ignored"]) ||
      !digest(batch.proof.hash) || !Array.isArray(batch.proof.periods) || !batch.proof.periods.every(periodOK) ||
      new Set(batch.proof.periods).size !== batch.proof.periods.length || !Number.isSafeInteger(batch.proof.files) ||
      Number(batch.proof.files) < batch.files.length || Number(batch.proof.files) > 12 || !Number.isSafeInteger(batch.proof.ignored) ||
      Number(batch.proof.ignored) < 0)) reject();
    if (batch.reversedAt !== undefined && (!batch.proof || !importTimestamp(batch.reversedAt) || batch.reversedAt < String(batch.at))) reject();
    for (const row of batch.rows) {
      if (!object(row) || !allowed(row, ["file", "row", "bank", "targets", "dates"]) || !Number.isInteger(row.file) ||
        Number(row.file) < 0 || Number(row.file) >= batch.files.length || !digest(row.row)) reject();
      if (row.bank !== undefined && (!Array.isArray(row.bank) || row.bank.length !== 2 || !row.bank.every(digest))) reject();
      if (row.dates !== undefined && (!row.targets || !object(row.dates) || !allowed(row.dates, ["operationDate", "period", "dueDate"]) ||
        !dateOK(row.dates.operationDate) || !periodOK(row.dates.period) ||
        (row.dates.dueDate !== undefined && !dateOK(row.dates.dueDate)))) reject();
      if (row.targets !== undefined && (!Array.isArray(row.targets) || !row.targets.length ||
        row.targets.some((target: unknown) => !object(target) || !allowed(target, ["kind", "id", "existing", "investment"]) ||
          !targets.includes(String(target.kind)) || !id(target.id) || (target.existing !== undefined && target.existing !== true) ||
          // Investment movements exist only from version 3 and always name their investment.
          ((target.kind === "investmentMovement") !== (target.investment !== undefined)) ||
          (target.kind === "investmentMovement" && (value.version !== 3 || !id(target.investment) || target.existing !== undefined))))) reject();
    }
  }
}
