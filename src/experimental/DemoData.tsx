import { useState } from "react";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { notify } from "@/components/ui/sonner";
import { makeRecoveryPoint, protectAuthorityReplacement } from "../finance/backup-advanced/local";
import { today } from "../finance/entry-system/ui/money";
import type { State } from "../finance/model";
import type { FinancialCommit } from "../finance/persistence/runtime";
import { buildDemo } from "./demo";

/** Só existe no build do laboratório com IndexedDB: o Finly oficial não recebe este arquivo. */
export default function DemoButton({ state, commit, setError }: {
  state: State; commit: FinancialCommit; setError: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  async function load() {
    setBusy(true);
    try {
      if (makeRecoveryPoint(state, "restauração") && !await confirmDialog({
        title: "Trocar os dados deste site de testes?",
        description: "Tudo o que está neste navegador será trocado pelos dados fictícios. A cópia anterior fica em Configurações, Backup, Ponto de recuperação local.",
        confirmLabel: "Trocar pelos fictícios",
        destructive: true,
      })) return;
      if (await commit(buildDemo(today()), { recovery: protectAuthorityReplacement(state, "restauração") }))
        notify("Dados fictícios carregados.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível carregar os dados fictícios.");
    } finally { setBusy(false); }
  }
  return <Button variant="outline" disabled={busy} onClick={() => void load()}>Carregar dados fictícios</Button>;
}
