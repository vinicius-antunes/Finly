import type { Screen } from "@/components/navigation/FinanceSidebar";
import { notify } from "@/components/ui/sonner";
import type { EntryType } from "../entry-system/contracts";
import { Activation } from "../entry-system/ui/Activation";
import { EntryComposer } from "../entry-system/ui/EntryComposer";
import type { Kind, State } from "../model";
import { routeHref } from "../navigation";
import type { FinancialCommit } from "../persistence/runtime";

export type ComposerRequest = {
  type: EntryType;
  operationId?: string;
  duplicate?: boolean;
  mode?: "installments" | "recurring";
};

/** Janela de novo lançamento/edição no ledger, ou ativação dos cadastros quando a base ainda é antiga. */
export function ComposerDialog({
  s,
  composer,
  screen,
  period,
  commit,
  minimized,
  setMinimized,
  onClose,
  onLegacy,
}: {
  s: State;
  composer: ComposerRequest;
  screen: Screen;
  period: string;
  commit: FinancialCommit;
  minimized: boolean;
  setMinimized: (minimized: boolean) => void;
  onClose: () => void;
  onLegacy: (kind: Kind) => void;
}) {
  return (s.entryLedger ? (
    <EntryComposer
      compactLayout={screen === "entries"}
      minimized={minimized}
      onMinimize={() => setMinimized(true)}
      onRestore={() => setMinimized(false)}
      state={s}
      type={composer.type}
      initialMode={composer.mode}
      period={period}
      operationId={composer.operationId}
      duplicate={composer.duplicate}
      onCommit={commit}
      onClose={() => { setMinimized(false); onClose(); }}
      onDeleted={() => {
        setMinimized(false);
        onClose();
        notify(
          "Lançamento excluído. Os demais vínculos foram preservados.",
        );
      }}
      onSaved={(targetPeriod) => {
        setMinimized(false);
        onClose();
        const text = composer.operationId && !composer.duplicate
          ? "Lançamento atualizado."
          : "Lançamento criado.";
        if (screen === "entries") {
          notify(text + " Se não aparecer, confira os filtros da lista.");
          window.location.hash = routeHref("entries", targetPeriod);
        } else
          notify({
            text,
            actionLabel: "Ver na lista",
            action: () => { window.location.hash = routeHref("entries", targetPeriod); },
          });
      }}
    />
  ) : (
    <Activation
      state={s}
      onCommit={commit}
      onClose={() => onClose()}
      onLegacy={() => {
        onClose();
        onLegacy(
          composer.type === "expense"
            ? "out"
            : composer.type === "card"
              ? "credit"
              : composer.type === "transfer"
                ? "out"
                : composer.type,
        );
      }}
    />
  ));
}
