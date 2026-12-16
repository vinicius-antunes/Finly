import { useEffect, useState } from "react";
import { profileStorage as localStorage } from "../../experimental/profile.ts";
import { Button } from "@/components/ui/button";
import { prepareBackup } from "../backup";

export function LegacyBackupOption({ onSelect }: { onSelect: (raw: string) => void }) {
  const [raw, setRaw] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    try {
      const original = localStorage.getItem("saldoclaro-v1");
      if (
        original &&
        JSON.parse(original.replace(/^\uFEFF/, ""))?.version === 1
      )
        void prepareBackup(original)
          .then(() => {
            if (active) setRaw(original);
          })
          .catch(() => {});
    } catch {}
    return () => {
      active = false;
    };
  }, []);
  return raw ? (
    <details className="backup-advanced">
      <summary>Recuperação avançada</summary>
      <p>
        Há dados antigos compatíveis neste navegador. Eles não serão alterados
        nem apagados.
      </p>
      <Button variant="outline" onClick={() => onSelect(raw)}>
        Recuperar dados antigos deste navegador
      </Button>
    </details>
  ) : null;
}
