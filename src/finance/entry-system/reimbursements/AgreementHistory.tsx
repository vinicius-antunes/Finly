import { monthLabel, dayLabel } from "@/lib/date-labels";
import { useDisplayMoney } from "@/finance/privacy";
import type { LedgerDraft } from "../contracts";

/** Cronograma e recebimentos em linguagem comum, sem identificadores técnicos. */
export function AgreementHistory({ ledger: l, agreement: a }: {
  ledger: LedgerDraft; agreement: NonNullable<LedgerDraft["agreements"]>[number];
}) {
  const displayMoney = useDisplayMoney();
  const purchase = a.purchaseId && l.operations.find((o) => o.purchaseId === a.purchaseId)?.description;
  return (
    <>
      {purchase && <p>Compra: {purchase}</p>}
      {a.terms.note && <p>{a.terms.note}</p>}
      {a.terms.schedule.map((r) => (
        <p key={r.id}>Previsto para {r.expectedDate ? dayLabel(r.expectedDate) : monthLabel(r.period)} · {displayMoney(r.amountCents)}</p>
      ))}
      {a.events.map((e) => (
        <p key={e.id}>{dayLabel(e.date)} · {e.kind === "cancel" ? "Cancelamento" : "Correção"} · {e.reason}</p>
      ))}
      {l.settlements.filter((p) => a.operationIds.includes(p.operationId)).map((p) => (
        <p key={p.id}>
          {[dayLabel(p.date), p.reversesId ? "Estorno" : "Recebimento", displayMoney(p.amountCents),
            l.accounts.find((c) => c.id === p.accountId)?.name, p.method, p.note].filter(Boolean).join(" · ")}
        </p>
      ))}
    </>
  );
}
