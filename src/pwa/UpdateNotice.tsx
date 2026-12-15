import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { applyUpdate, useUpdateState } from "./register";

/** Uses the same toast as the other notices. Nothing changes until the person clicks. */
export function UpdateNotice() {
  const state = useUpdateState();
  if (state === "idle") return null;
  const elsewhere = state === "updated-elsewhere";
  return (
    <div className="success-toast update-toast" role="status">
      <RefreshCw aria-hidden="true" />
      <div>
        <strong>{elsewhere ? "Finly atualizado em outra aba" : "Nova versão disponível"}</strong>
        <p>{elsewhere ? "Recarregue para continuar com a versão nova." : "Salve o que estiver editando antes de atualizar."}</p>
      </div>
      <Button variant="outline" onClick={() => (elsewhere ? location.reload() : applyUpdate())}>
        {elsewhere ? "Recarregar" : "Atualizar"}
      </Button>
    </div>
  );
}
