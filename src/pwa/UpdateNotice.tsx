import { useEffect, useSyncExternalStore } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { applyUpdate, useUpdateState, type UpdateState } from "./register";
import { hasTypedChanges, openDraft } from "./unsaved";

const watchPage = (listener: () => void) => {
  const observer = new MutationObserver(listener);
  observer.observe(document.body, { childList: true, subtree: true });
  return () => observer.disconnect();
};
const draftKind = () => {
  const draft = openDraft();
  return !draft ? "none" : draft.classList.contains("finance-dialog-bubble") ? "import" : "entry";
};

let placed = 0;
const placement = new Set<() => void>();
const watchPlacement = (listener: () => void) => {
  placement.add(listener);
  return () => placement.delete(listener);
};

function Strip({ state, floating }: { state: UpdateState; floating?: boolean }) {
  const elsewhere = state === "updated-elsewhere", updating = state === "updating";
  const draft = useSyncExternalStore(watchPage, draftKind);
  const update = async () => {
    if (hasTypedChanges() && !await confirmDialog({
      title: "Atualizar sem salvar?",
      description: "Há campos preenchidos nesta tela que ainda não foram salvos.",
      confirmLabel: "Atualizar mesmo assim",
      cancelLabel: "Continuar editando",
      destructive: true,
    })) return;
    if (elsewhere) location.reload();
    else applyUpdate();
  };
  const detail = draft === "entry" ? "Termine o lançamento aberto para atualizar."
    : draft === "import" ? "Termine a importação aberta para atualizar."
      : elsewhere ? "Recarregue para usar a versão nova." : "Seus dados continuam iguais.";
  return (
    <div className="update-strip" data-floating={floating || undefined} role="status">
      <RefreshCw aria-hidden="true" />
      <p>
        <strong>{elsewhere ? "Finly atualizado em outra aba" : "Nova versão pronta"}</strong>
        <span>{detail}</span>
      </p>
      {draft === "none"
        ? <Button disabled={updating} onClick={() => void update()}>
          {updating ? "Atualizando…" : elsewhere ? "Recarregar" : "Atualizar agora"}
        </Button>
        : <Button variant="outline" onClick={() => openDraft()?.click()}>
          {draft === "entry" ? "Abrir lançamento" : "Abrir importação"}
        </Button>}
    </div>
  );
}

/** Strip below the top bar, on every screen. An open draft always comes before the update. */
export function UpdateNotice() {
  const state = useUpdateState();
  useEffect(() => {
    placed++;
    placement.forEach((listener) => listener());
    return () => {
      placed--;
      placement.forEach((listener) => listener());
    };
  }, []);
  return state === "idle" ? null : <Strip state={state} />;
}

/** Same notice for screens without the top bar, such as a problem while opening the data. */
export function UpdateNoticeFallback() {
  const state = useUpdateState();
  const covered = useSyncExternalStore(watchPlacement, () => placed > 0);
  return state === "idle" || covered ? null : <Strip state={state} floating />;
}
