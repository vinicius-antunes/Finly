import type { Screen } from "@/components/navigation/FinanceSidebar";
import { notify } from "@/components/ui/sonner";
import { selectEntries, type EntryFilters } from "../entries";
import type { Entry, Kind, State } from "../model";
import type { FinancialCommit } from "../persistence/runtime";
import { EntryForm } from "./EntryForm";

/** Formulário de lançamento antigo (v2): cria, edita ou duplica e confere se o item aparece na lista. */
export function LegacyEntryDialog({
  s,
  editing,
  duplicating,
  newKind,
  screen,
  period,
  filters,
  commit,
  onClose,
  onSaved,
}: {
  s: State;
  editing: Entry | null;
  duplicating: boolean;
  newKind: Kind;
  screen: Screen;
  period: string;
  filters: EntryFilters;
  commit: FinancialCommit;
  onClose: () => void;
  onSaved: (openEntries: boolean) => void;
}) {
  return (
    <EntryForm
      compactLayout={screen === "entries"}
      entry={editing}
      duplicate={duplicating}
      categories={s.transactions}
      initialKind={newKind}
      period={period}
      onClose={onClose}
      onSave={async (rows) => {
        if (
          editing &&
          !duplicating &&
          JSON.stringify(editing) !==
            JSON.stringify(
              s.transactions.find((x) => x.id === editing.id),
            )
        )
          throw Error(
            "Este lançamento foi alterado em outra aba. Seus campos foram preservados; feche e reabra para revisar os dados atuais.",
          );
        const next =
          editing && !duplicating
            ? s.transactions.map((x) =>
                x.id === editing.id ? rows[0] : x,
              )
            : [...s.transactions, ...rows];
        if (await commit({ ...s, transactions: next })) {
          let visible = true;
          try {
            visible = selectEntries(next, period, filters).some((x) =>
              rows.some((r) => r.id === x.id),
            );
          } catch {
            visible = false;
          }
          notify(
            (editing && !duplicating
              ? "Lançamento atualizado"
              : "Lançamento cadastrado") +
              (visible
                ? "."
                : ". Ele não aparece na lista devido aos filtros ativos."),
          );
          onSaved(!editing || duplicating);
        } else
          throw Error(
            "Não foi possível salvar. Confira o armazenamento ou atualize os dados de outra aba.",
          );
      }}
    />
  );
}
