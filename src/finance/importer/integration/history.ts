import { dateOK, periodOK } from "../../entry-system/schema.ts";

/** Essential provenance travels in the same state and backup as financial records. */
export type ImportTarget = {
  kind: "operation" | "settlement" | "transfer" | "purchase" | "invoice" | "invoicePayment" | "claim";
  id: string;
  existing?: true;
};
export type ImportStamp = {
  file: number;
  row: string;
  bank?: [scope: string, original: string];
  dates?: { operationDate: string; period: string; dueDate?: string };
  targets?: ImportTarget[];
};
export type ImportBatch = { id: string; at: string; files: string[]; rows: ImportStamp[] };
export type ImportHistory = { version: 1; batches: ImportBatch[] };

const digest = (value: unknown) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const id = (value: unknown) => typeof value === "string" && value.length > 0 && value.length <= 200;
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const allowed = (value: Record<string, unknown>, keys: string[]) => Object.keys(value).every(key => keys.includes(key));
const targets = ["operation", "settlement", "transfer", "purchase", "invoice", "invoicePayment", "claim"];

export function validateImportHistory(value: unknown): asserts value is ImportHistory {
  const reject = () => { throw Error("Metadados de importação inválidos."); };
  if (!object(value) || value.version !== 1 || !allowed(value, ["version", "batches"]) || !Array.isArray(value.batches)) {
    throw Error("Versão de metadados de importação inválida.");
  }
  const sessions = new Set<string>();
  for (const batch of value.batches) {
    if (!object(batch) || !allowed(batch, ["id", "at", "files", "rows"]) ||
      !id(batch.id) || typeof batch.at !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(batch.at) ||
      !Number.isFinite(Date.parse(batch.at)) || new Date(batch.at).toISOString() !== batch.at ||
      sessions.has(String(batch.id)) || !Array.isArray(batch.files) || !batch.files.length || batch.files.length > 12 ||
      !batch.files.every(digest) || new Set(batch.files).size !== batch.files.length ||
      !Array.isArray(batch.rows) || !batch.rows.length) throw Error("Sessão de importação inválida.");
    sessions.add(String(batch.id));
    for (const row of batch.rows) {
      if (!object(row) || !allowed(row, ["file", "row", "bank", "targets", "dates"]) || !Number.isInteger(row.file) ||
        Number(row.file) < 0 || Number(row.file) >= batch.files.length || !digest(row.row)) reject();
      if (row.bank !== undefined && (!Array.isArray(row.bank) || row.bank.length !== 2 || !row.bank.every(digest))) reject();
      if (row.dates !== undefined && (!row.targets || !object(row.dates) || !allowed(row.dates, ["operationDate", "period", "dueDate"]) ||
        !dateOK(row.dates.operationDate) || !periodOK(row.dates.period) ||
        (row.dates.dueDate !== undefined && !dateOK(row.dates.dueDate)))) reject();
      if (row.targets !== undefined && (!Array.isArray(row.targets) || !row.targets.length ||
        row.targets.some((target: unknown) => !object(target) || !allowed(target, ["kind", "id", "existing"]) ||
          !targets.includes(String(target.kind)) || !id(target.id) || (target.existing !== undefined && target.existing !== true)))) reject();
    }
  }
}
