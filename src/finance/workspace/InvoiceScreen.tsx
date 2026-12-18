import { monthLabel } from "@/lib/date-labels";
import type { ReactNode } from "react";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { useDisplayMoney } from "@/finance/privacy";
import { generate, type Entry, type State } from "../model";
import type { FinancialCommit } from "../persistence/runtime";
import { PendingRow } from "./PendingRow";
import { Field } from "./ui";

type Rows = (es: Entry[], emptyMessage?: string) => ReactNode;

/** Fatura do mês no formato antigo: total, status e lançamentos de cartão. */
export function InvoicePanel({
  s,
  period,
  entries,
  commit,
  rows,
}: {
  s: State;
  period: string;
  entries: Entry[];
  commit: FinancialCommit;
  rows: Rows;
}) {
  const displayMoney = useDisplayMoney();
  return (
    <>
      {" "}
      <section className="category-panel invoice-panel">
        <h2>
          {s.settings.cardLabel} · fatura de {monthLabel(period)}
        </h2>
        <div className="invoice-summary">
          <div>
            <span>Total da fatura</span>
            <strong className="invoice-total">
              {displayMoney(
                entries
                  .filter((x) => x.legacyKind === "credit")
                  .reduce((n, x) => n + x.amountCents, 0),
              )}
            </strong>
            <p>Vencimento estimado no dia {s.settings.dueDay}</p>
          </div>
          <div>
            <Field label="Status da fatura">
              <select
                value={s.invoiceStatuses[period] ?? "unknown"}
                onChange={(e) =>
                  commit({
                    ...s,
                    invoiceStatuses: {
                      ...s.invoiceStatuses,
                      [period]: e.target.value,
                    },
                  })
                }
              >
                <option value="unknown">A confirmar</option>
                <option value="unpaid">Em aberto</option>
                <option value="paid">Paga</option>
              </select>
            </Field>
            <p>Marcar como paga preserva o total de despesas.</p>
          </div>
        </div>
        <h3>Lançamentos da fatura</h3>
        {rows(
          entries.filter((x) => x.legacyKind === "credit"),
          "Nenhum lançamento de cartão neste mês.",
        )}
      </section>
    </>
  );
}

/** Pendências sem mês de referência, que ficam fora da fatura até serem atribuídas. */
export function InvoicePending({ s, period, commit }: { s: State; period: string; commit: FinancialCommit }) {
  return (
    <section className="category-panel">
      <h2>Pendências sem mês de referência (fora da fatura)</h2>
      {s.pending.map((x) => (
        <PendingRow
          key={x.id}
          x={x}
          period={period}
          assign={async (p) => {
            if (
              await confirmDialog({
                title: "Conferiu a fatura e verificou que não é duplicata?",
                confirmLabel: "Lançar na fatura",
              })
            ) {
              const row = generate({
                description: x.description,
                amountCents: x.amountCents,
                period: p,
                legacyKind: "credit",
                category: "Assinatura",
                owner: "self",
                status: "planned",
                confirmed: true,
                note: x.note ?? "",
              });
              commit({
                ...s,
                transactions: [...s.transactions, ...row],
                pending: s.pending.filter((a) => a.id !== x.id),
              });
            }
          }}
          discard={async () => {
            if (await confirmDialog({ title: "Descartar esta pendência?", confirmLabel: "Descartar", destructive: true }))
              commit({
                ...s,
                pending: s.pending.filter((a) => a.id !== x.id),
              });
          }}
        />
      ))}
    </section>
  );
}
