import { notify } from "@/components/ui/sonner";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { deleteOperation, restoreOperation } from "../entry-system/commands";
import { toggleSituation } from "../entries";
import type { Entry, State } from "../model";
import type { FinancialCommit } from "../persistence/runtime";
import { allReceipts } from "../receipts/model";

/**
 * Ações da lista de lançamentos: excluir (com desfazer), exclusão rápida do ledger
 * e alternar a situação de um lançamento antigo.
 */
export function entryActions({
  s,
  commit,
  editEntry,
  undoDelete,
  setError,
}: {
  s: State;
  commit: FinancialCommit;
  editEntry: (x: Entry) => void;
  undoDelete: (description: string, restore: (current: State) => State) => Promise<void>;
  setError: (message: string) => void;
}) {
  async function remove(x: Entry) {
    if (s.entryLedger?.operations.some((o) => o.id === x.id)) {
      editEntry(x);
      return;
    }
    if (
      await confirmDialog({
        title: `Excluir ${x.description}?`,
        description:
          allReceipts(s).filter(
            (r) => r.target.kind === "legacy" && r.target.id === x.id,
          ).length +
          " vínculo(s) de comprovantes serão removidos; arquivos permanecem recuperáveis até limpeza confirmada." +
          (x.groupId ||
          x.purchaseId ||
          s.transactions.some((e) => e.purchaseId === x.id)
            ? " Este registro tem vínculos. Somente ele será excluído; as demais parcelas e reembolsos serão mantidos."
            : ""),
        confirmLabel: "Excluir",
        destructive: true,
      })
    )
    {
      const index = s.transactions.findIndex((e) => e.id === x.id);
      const removed = s.transactions[index];
      const links = (s.receipts ?? []).filter(
        (r) => r.target.kind === "legacy" && r.target.id === x.id,
      );
      void commit({
        ...s,
        transactions: s.transactions.filter((e) => e.id !== x.id),
        receipts: (s.receipts ?? []).filter(
          (r) => r.target.kind !== "legacy" || r.target.id !== x.id,
        ),
      }).then((saved) => {
        if (saved && removed)
          notify({
            text: `Lançamento excluído: ${x.description}.`,
            actionLabel: "Desfazer",
            action: () => void undoDelete(x.description, (current) => {
              if (current.transactions.some((e) => e.id === removed.id))
                throw Error("O lançamento já voltou para a lista.");
              const transactions = [...current.transactions];
              transactions.splice(Math.min(index, transactions.length), 0, removed);
              const receipts = current.receipts ?? [];
              return {
                ...current,
                transactions,
                receipts: [...receipts, ...links.filter((r) => !receipts.some((x) => x.id === r.id))],
              };
            }),
          });
      });
    }
  }
  async function quickDelete(x: Entry) {
    if (!s.entryLedger || !(await confirmDialog({
      title: `Excluir ${x.description}?`,
      description: "Você poderá desfazer logo em seguida, pelo aviso.",
      confirmLabel: "Excluir",
      destructive: true,
    }))) return;
    try {
      const index = s.entryLedger.operations.findIndex((o) => o.id === x.id);
      const removed = s.entryLedger.operations[index];
      if (await commit({ ...s, entryLedger: deleteOperation(s.entryLedger, x.id) }))
        notify({
          text: `Lançamento excluído: ${x.description}.`,
          actionLabel: "Desfazer",
          action: () => void undoDelete(x.description, (current) => {
            if (!current.entryLedger) throw Error("Não foi possível desfazer.");
            return { ...current, entryLedger: restoreOperation(current.entryLedger, removed, index) };
          }),
        });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Exclusão recusada.");
    }
  }
  function toggle(x: Entry) {
    if (s.entryLedger?.operations.some((o) => o.id === x.id)) {
      editEntry(x);
      return;
    }
    commit({
      ...s,
      transactions: s.transactions.map((e) =>
        e.id === x.id ? toggleSituation(e) : e,
      ),
    });
  }
  return { remove, quickDelete, toggle };
}
