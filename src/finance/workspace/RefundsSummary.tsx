import { Button } from "@/components/ui/button";
import { monthLabel } from "@/lib/date-labels";
import { useDisplayMoney } from "@/finance/privacy";
import { reimbursementTotals } from "../entry-system/reimbursements/totals";
import { AgreementHistory } from "../entry-system/reimbursements/AgreementHistory";
import { agreementBalance } from "../entry-system/reimbursements/commands";
import { settled } from "../entry-system/finance";
import { entrySituation } from "../entries";
import type { Entry, State } from "../model";

/** Reembolsos numa lista só: cada acordo aparece uma vez, com o que falta e as ações. */
export function RefundsSummary({ s, views, asOf, onEdit, onRemove, onToggle }: {
  s: State; views: Entry[]; asOf: string;
  onEdit: (x: Entry) => void; onRemove: (x: Entry) => void; onToggle: (x: Entry) => void;
}) {
  const displayMoney = useDisplayMoney();
  const totals = reimbursementTotals(s), l = s.entryLedger;
  const entries = views.filter((x) => x.legacyKind === "reimbursement");
  const agreements = (l?.agreements ?? []).map((a) => {
    const b = agreementBalance(l!, a.id, asOf);
    return { id: a.id, a, title: a.terms.description, person: a.terms.personLabel || "Pessoa a identificar",
      total: b.total || b.cancelled, received: b.received, left: b.pending, dropped: b.total ? b.cancelled : 0, cancelled: b.status === "cancelled",
      rows: entries.filter((x) => a.operationIds.includes(x.id)) };
  });
  const loose = entries.filter((x) => !agreements.some((g) => g.a.operationIds.includes(x.id))).map((x) => {
    const operation = l?.operations.find((o) => o.id === x.id);
    const got = operation ? settled(l!, x.id) : x.status === "received" ? x.amountCents : 0;
    return { id: x.id, a: undefined, title: x.description, person: x.category, total: x.amountCents,
      received: got, left: x.amountCents - got, dropped: 0, cancelled: !!operation?.cancelled, rows: [x] };
  });
  const all = [...agreements, ...loose];
  const groups = [
    ["A receber", all.filter((g) => g.left > 0 && !g.cancelled)],
    ["Recebidos", all.filter((g) => g.left <= 0 && !g.cancelled)],
    ["Cancelados", all.filter((g) => g.cancelled)],
  ] as const;
  // Registro antigo alterna a situação no próprio botão; o do ledger abre a edição, com os recebimentos.
  const label = (x: Entry) => {
    if (x.status === "cancelled") return "Consultar";
    if (x.ledgerManaged) return x.status === "received" ? "Ver recebimentos" : "Registrar recebimento";
    return x.status === "received" ? "Desfazer recebimento" : "Marcar recebido";
  };
  const actions = (x: Entry) => (
    <div className="refund-actions" role="group" aria-label={"Ações de " + x.description}>
      <Button variant="outline" onClick={() => onToggle(x)}>
        {label(x)}
      </Button>
      {x.status !== "cancelled" && (
        <>
          <Button variant="ghost" onClick={() => onEdit(x)}>Editar</Button>
          <Button variant="ghost" onClick={() => onRemove(x)}>{x.ledgerManaged ? "Cancelar" : "Excluir"}</Button>
        </>
      )}
    </div>
  );
  return (
    <section className="refunds-workspace">
      <div className="contract-indicators">
        <div><span>A receber</span><strong>{displayMoney(totals.pending)}</strong></div>
        <div><span>Já recebido</span><strong>{displayMoney(totals.received)}</strong></div>
      </div>
      {!all.length && <p className="ledger-empty">Nenhum reembolso cadastrado.</p>}
      {groups.map(([name, list]) => !!list.length && (
        <section key={name}>
          <h2 className="refunds-group">{name} <small aria-hidden="true">{list.length}</small></h2>
          {list.map((g) => (
            <article className="contract-card refund-card" key={g.id}>
              <header>
                <div>
                  <h3>{g.title}</h3>
                  <p>{[g.person, g.rows.length === 1 ? monthLabel(g.rows[0].period) : g.rows.length ? `${g.rows.length} parcelas` : "",
                    g.dropped > 0 ? `${displayMoney(g.dropped)} cancelados` : ""].filter(Boolean).join(" · ")}</p>
                </div>
                <strong>{displayMoney(g.left > 0 ? g.left : g.total)}
                  {g.left > 0 && g.received > 0 && <small>de {displayMoney(g.total)}</small>}
                </strong>
              </header>
              {g.left > 0 && g.received > 0 && (
                <>
                  <progress max={g.total} value={g.received} aria-label={`Recebido de ${g.title}`} />
                  <p className="refund-values">Recebido {displayMoney(g.received)}</p>
                </>
              )}
              <div className="refund-foot">
                {g.a && (
                  <details><summary>Histórico</summary><AgreementHistory ledger={l!} agreement={g.a} /></details>
                )}
                {g.rows.length === 1 && actions(g.rows[0])}
              </div>
              {g.rows.length > 1 && g.rows.map((x) => (
                <div className="refund-row" key={x.id}>
                  <span>{monthLabel(x.period)} · {displayMoney(x.amountCents)} · {entrySituation(x).label}</span>
                  {actions(x)}
                </div>
              ))}
            </article>
          ))}
        </section>
      ))}
    </section>
  );
}
