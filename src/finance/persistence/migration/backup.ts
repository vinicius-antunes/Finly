import { ensureExperimentOrigin } from "../../../experimental/profile.ts";
import { BACKUP_LIMIT, prepareBackup } from "../../backup.ts";
import { decryptBackup, encryptBackup, ENCRYPTED_LIMIT } from "../../backup-advanced/encryption.ts";
import type { State } from "../../model.ts";
import { allReceipts, digest, ZIP_LIMIT } from "../../receipts/model.ts";
import { exportZip, importZip } from "../../receipts/zip.ts";
import type { BackupFormat } from "../index.ts";
import { MigrationError, type MigrationBackup } from "./contracts.ts";
import { sameState } from "./source.ts";

export async function generateBackup(raw: string, state: State, format: BackupFormat, password?: string) {
  if (format === "json") {
    if (allReceipts(state).length) throw new MigrationError("backup-needs-files");
    return new Blob([raw], { type: "application/json" });
  }
  if (format !== "zip" && format !== "finly") throw new MigrationError("invalid-backup");
  try {
    const zip = await exportZip(state, true, true);
    return format === "zip" ? new Blob([zip], { type: "application/zip" }) : await encryptBackup(zip, password ?? "");
  } catch {
    throw new MigrationError("invalid-backup");
  }
}

function fileLimit(format: BackupFormat) {
  if (format === "json") return BACKUP_LIMIT;
  if (format === "zip") return ZIP_LIMIT;
  if (format === "finly") return ENCRYPTED_LIMIT;
  throw new MigrationError("invalid-backup");
}

async function restoreBackup(format: BackupFormat, file: Blob, password?: string) {
  if (!file.size || file.size > fileLimit(format)) throw new MigrationError("invalid-backup");
  try {
    if (format === "json") return { state: await prepareBackup(await file.text()), pending: [] };
    return await importZip(format === "finly" ? await decryptBackup(file, password ?? "") : file);
  } catch {
    throw new MigrationError("invalid-backup");
  }
}

/** Prepare the existing recovery flow without writing LocalStorage or IndexedDB. */
export function prepareMigrationRecovery({ format, file, password }: MigrationBackup) {
  ensureExperimentOrigin();
  return restoreBackup(format, file, password);
}

export async function inspectMigrationBackup(state: State, { format, file, password }: MigrationBackup) {
  const receipts = allReceipts(state).length;
  if (format === "json" && receipts) throw new MigrationError("backup-needs-files");
  if (!file.size || file.size > fileLimit(format)) throw new MigrationError("invalid-backup");

  // Hash and restore the same captured bytes, including encrypted input.
  let bytes: ArrayBuffer;
  try { bytes = await file.arrayBuffer(); }
  catch { throw new MigrationError("invalid-backup"); }
  const restored = await restoreBackup(format, new Blob([bytes]), password);
  if (!sameState(restored.state, state)) throw new MigrationError("backup-different");
  if (restored.pending.length !== receipts) throw new MigrationError("backup-needs-files");
  return { format, fileHash: await digest(bytes), bytes: bytes.byteLength, receipts };
}
