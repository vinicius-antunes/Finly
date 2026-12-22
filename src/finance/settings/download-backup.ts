import { notify } from "@/components/ui/sonner";
import { authorityEnabled } from "../../experimental/profile.ts";
import { recordExport } from "../backup-advanced/local";
import { BACKUP_LIMIT, megabytes } from "../backup";
import type { State } from "../model";
import { confirmedSnapshot } from "../persistence/runtime";
import { download } from "../storage";

/** Exports the confirmed base. `complete` always uses the ZIP, which carries the receipts too. */
export async function downloadBackup(s: State, setError: (message: string) => void, complete = false) {
  try {
    const source = authorityEnabled ? (await confirmedSnapshot())?.state : s;
    if (!source) throw Error("Nenhum estado confirmado está disponível.");
    const raw = JSON.stringify(source, null, 2);
    // Large bases exceed the plain JSON limit; the ZIP keeps the same state compressed.
    const large = new TextEncoder().encode(raw).byteLength > BACKUP_LIMIT;
    if (large || complete) {
      const { exportZip } = await import("../receipts/zip");
      download(new Blob([await exportZip(source)], { type: "application/zip" }), "Finly-v2-backup.zip");
    } else download(raw, "Finly-v2-backup.json");
    if (!recordExport(large || complete ? "ZIP" : "JSON"))
      setError("Backup gerado. Histórico local indisponível.");
    else if (large && !complete)
      notify(`A base passou de ${megabytes(BACKUP_LIMIT)} MiB. O backup foi gerado em ZIP comprimido.`);
    return true;
  } catch (cause) {
    setError(String(cause));
    return false;
  }
}
