import { monthLabel, dayLabel } from "@/lib/date-labels";
import { useDisplayMoney } from "@/finance/privacy";
import type { LedgerDraft } from "../contracts";
import { agreementBalance } from "./commands";
const labels: Record<string, string> = {
  planned: "Previsto",
  pending: "Pendente",
  partial: "Parcialmente recebido",
  received: "Totalmente recebido",
  cancelled: "Cancelado",
};
export function AgreementActivity({
  ledger: l,
  asOf,
}: {
  ledger: LedgerDraft;
  asOf: string;
}) {
  const displayMoney = useDisplayMoney();
  if (!l.agreements?.length) return null;
  return (
    <section className="category-panel agreement-activity">
      <h2>Acordos de reembolso</h2>
      {l.agreements.map((a) => {
        const b = agreementBalance(l, a.id, asOf);
        return (
          <article key={a.id} className="agreement-card">
            {/* P2: cartão curto. Pessoa e situação numa linha, valores numa linha;
                origem e IDs técnicos ficam no histórico. */}
            <header>
              <h3>{a.terms.description}</h3>
              <strong>{displayMoney(b.total)}</strong>
            </header>
            <p className="agreement-meta">
              {a.terms.personLabel || "Pessoa a identificar"} · {labels[b.status]}
            </p>
            <p className="agreement-values">
              Recebido {displayMoney(b.received)}
              {b.pending > 0 ? ` · Falta ${displayMoney(b.pending)}` : ""}
              {b.cancelled > 0 ? ` · Cancelado ${displayMoney(b.cancelled)}` : ""}
            </p>
            {b.total > 0 && (
              <progress max={b.total} value={b.received} aria-label={`Recebido de ${a.terms.description}`} />
            )}
            <details>
              <summary>Cronograma e histórico do acordo</summary>
              <p>
                {a.origin === "standalone" ? "Reembolso avulso" : `Compra ${a.purchaseId}`} · Responsável ID{" "}
                {a.terms.personId}
              </p>
              {a.terms.note && <p>{a.terms.note}</p>}
              {a.terms.schedule.map((r) => (
                <p key={r.id}>
                  {monthLabel(r.period)} · {r.expectedDate ? dayLabel(r.expectedDate) : "Data a definir"} ·{" "}
                  {displayMoney(r.amountCents)} · Obrigação {r.id}
                </p>
              ))}
              {a.events.map((e) => (
                <p key={e.id}>
                  {dayLabel(e.date)} · {e.kind === "cancel" ? "Cancelamento" : "Correção"}{" "}
                  · {e.reason} · ID {e.id}
                </p>
              ))}
              {l.settlements
                .filter((p) => a.operationIds.includes(p.operationId))
                .map((p) => (
                  <p key={p.id}>
                    {p.reversesId ? "Estorno" : "Recebimento"} ·{" "}
                    {displayMoney(p.amountCents)} · {dayLabel(p.date)} ·{" "}
                    {l.accounts.find((c) => c.id === p.accountId)?.name} ·{" "}
                    {p.method} · {p.note} · ID {p.id}
                  </p>
                ))}
            </details>
          </article>
        );
      })}
    </section>
  );
}
