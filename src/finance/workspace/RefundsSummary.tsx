import type { ReactNode } from "react";
import { useDisplayMoney } from "@/finance/privacy";
import { reimbursementTotals } from "../entry-system/reimbursements/totals";
import type { Entry, State } from "../model";

/** Resumo de reembolsos: totais a receber e recebidos, com as listas de cada um. */
export function RefundsSummary({
  s,
  views,
  rows,
}: {
  s: State;
  views: Entry[];
  rows: (es: Entry[], emptyMessage?: string) => ReactNode;
}) {
  const displayMoney = useDisplayMoney();
  return (
    <>
      {" "}
      <section className="category-panel refund-summary">
        <h2>Resumo de reembolsos</h2>
        <dl className="credit-facts">
          <div>
            <dt>Total a receber</dt>
            <dd>{displayMoney(reimbursementTotals(s).pending)}</dd>
          </div>
          <div>
            <dt>Total recebido</dt>
            <dd>{displayMoney(reimbursementTotals(s).received)}</dd>
          </div>
        </dl>
        <h3>Pendentes</h3>
        {rows(
          views.filter(
            (x) =>
              x.legacyKind === "reimbursement" &&
              x.status !== "received",
          ),
        )}
        <h3>Recebidos</h3>
        {rows(
          views.filter(
            (x) =>
              x.legacyKind === "reimbursement" &&
              x.status === "received",
          ),
        )}
      </section>
    </>
  );
}
