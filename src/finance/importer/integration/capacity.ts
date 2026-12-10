import { BACKUP_LIMIT, prepareBackup } from "../../backup.ts";
import { ENCRYPTED_LIMIT } from "../../backup-advanced/encryption.ts";
import type { State } from "../../model.ts";
import { ZIP_LIMIT, allReceipts } from "../../receipts/model.ts";

export function capacityOf(raw: string) {
  return { jsonBytes: new TextEncoder().encode(raw).byteLength, jsonLimit: BACKUP_LIMIT,
    zipLimit: ZIP_LIMIT, encryptedLimit: ENCRYPTED_LIMIT };
}

export async function verifyBackupCapacity(state: State, raw: string) {
  const capacity = capacityOf(raw);
  if (capacity.jsonBytes > BACKUP_LIMIT)
    throw Error("A base proposta ultrapassa o limite de 4 MiB do backup. Selecione menos registros.");
  await prepareBackup(raw);
  // Without attachments, the bounded JSON and small manifest fit the existing ZIP and .finly.
  if (!allReceipts(state).length) return capacity;
  const { exportZip, inspectZip } = await import("../../receipts/zip.ts");
  const zip = await exportZip(state);
  inspectZip(zip);
  if (zip.byteLength + (ENCRYPTED_LIMIT - ZIP_LIMIT) > ENCRYPTED_LIMIT)
    throw Error("A base proposta ultrapassa o limite do backup criptografado.");
  return { ...capacity, zipBytes: zip.byteLength };
}
