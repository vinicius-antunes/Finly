import { monthLabel } from "@/lib/date-labels";
import { Button } from "@/components/ui/button";
import { useDisplayMoney } from "@/finance/privacy";
import type { Screen } from "@/components/navigation/FinanceSidebar";
import { entrySituation } from "../entries";
import { names, type Entry, type Kind } from "../model";

/** Tabela dos lançamentos no formato antigo (v2), usada em Fatura, Reembolsos e Parcelas. */
export function LegacyEntryTable({
  es,
  emptyMessage = "Nenhum lançamento neste grupo.",
  screen,
  onEdit,
  onRemove,
  onToggle,
  onNew,
}: {
  es: Entry[];
  emptyMessage?: string;
  screen: Screen;
  onEdit: (x: Entry) => void;
  onRemove: (x: Entry) => void;
  onToggle: (x: Entry) => void;
  onNew: (kind: Kind) => void;
}) {
  const displayMoney = useDisplayMoney();
  if (!es.length) return <p className="ledger-empty">{emptyMessage}</p>;
  return (
    <div
      className="table-scroll"
      role="region"
      aria-label="Lista de lançamentos"
      tabIndex={0}
    >
      <table className="entries-table legacy-entry-table">
        <thead>
          <tr>
            <th>Descrição / mês de referência</th>
            <th>Tipo / responsável</th>
            <th>Valor</th>
            <th>Situação</th>
            <th>Ações</th>
          </tr>
        </thead>
        <tbody>
          {es.map((x) => (
            <tr key={x.id}>
              <td className="legacy-entry-main">
                <strong>{x.description}</strong>
                <small>
                  {monthLabel(x.period)} · {x.category}{" "}
                  {x.part ? `· ${x.part}/${x.parts}` : ""}
                </small>
                <small>{x.note}</small>
              </td>
              <td data-label="Tipo">
                {names[x.legacyKind]} ·{" "}
                {x.owner === "third"
                  ? "Outra pessoa"
                  : x.owner === "unknown"
                    ? "A confirmar"
                    : "Eu"}
              </td>
              <td className="legacy-entry-value">{displayMoney(x.amountCents)}</td>
              <td data-label="Situação">
                {x.ledgerManaged
                  ? entrySituation(x).label
                  : !x.confirmed
                    ? "Previsão"
                    : x.status === "received"
                      ? "Pago / recebido"
                      : "Registrado / pendente"}
              </td>
              <td className="legacy-entry-actions">
                <div
                  className="finance-actions"
                  aria-label={"Ações de " + x.description}
                >
                  <Button variant="outline" onClick={() => onEdit(x)}>
                    Editar
                  </Button>
                  <Button variant="outline" onClick={() => onRemove(x)}>
                    {x.ledgerManaged ? "Cancelar / regularizar" : "Excluir"}
                  </Button>
                  {x.legacyKind !== "credit" && (
                    <Button variant="outline" onClick={() => onToggle(x)}>
                      {x.ledgerManaged
                        ? "Gerenciar recebimentos"
                        : x.status === "received"
                          ? x.legacyKind === "out"
                            ? "Marcar pendente"
                            : "Desfazer recebimento"
                          : x.legacyKind === "out"
                            ? "Marcar pago"
                            : "Marcar recebido"}
                    </Button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!es.length && (
        <div className="empty-state">
          <p>
            Nenhum registro nesta lista. Ajuste os filtros ou cadastre seu
            primeiro lançamento.
          </p>
          <Button
            onClick={() => {
              onNew(screen === "refunds" ? "reimbursement" : "credit");
            }}
          >
            Adicionar lançamento
          </Button>
        </div>
      )}
    </div>
  );
}
