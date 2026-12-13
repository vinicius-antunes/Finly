import { prepareBackup } from "../../backup.ts";
import { ENCRYPTED_LIMIT } from "../../backup-advanced/encryption.ts";
import type { State } from "../../model.ts";
import { ZIP_LIMIT, allReceipts } from "../../receipts/model.ts";
import { STATE_LIMIT, megabytes } from "../../state-limits.ts";
import { authorityEnabled } from "../../../experimental/profile.ts";

export function capacityOf(raw: string) {
  return { jsonBytes: new TextEncoder().encode(raw).byteLength, jsonLimit: STATE_LIMIT,
    zipLimit: ZIP_LIMIT, encryptedLimit: ENCRYPTED_LIMIT };
}

type Estimate = () => Promise<{ quota?: number; usage?: number }>;
const browserEstimate: Estimate | undefined = globalThis.navigator?.storage?.estimate?.bind(globalThis.navigator.storage);

/** The authority keeps the confirmed state and a pending copy while the transaction commits. */
export async function verifyStorageSpace(bytes: number, estimate = authorityEnabled ? browserEstimate : undefined) {
  if (!estimate) return;
  let quota: number | undefined, usage: number | undefined;
  try {
    ({ quota, usage } = await estimate());
  } catch {
    return; // The browser still enforces its quota inside the transaction.
  }
  if (!Number.isFinite(quota) || !Number.isFinite(usage)) return;
  if (quota! - usage! < bytes * 2)
    throw Error("Espaço insuficiente no navegador para gravar esta importação. Exporte um backup e libere espaço.");
}

export async function verifyBackupCapacity(state: State, raw: string) {
  const capacity = capacityOf(raw);
  if (capacity.jsonBytes > STATE_LIMIT)
    throw Error(`A base proposta ultrapassa o limite de ${megabytes(STATE_LIMIT)} MiB desta base. Selecione menos registros.`);
  await verifyStorageSpace(capacity.jsonBytes);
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
