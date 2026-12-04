import { useDisplayMoney } from "@/finance/privacy";
import type { State } from "../../model";
export function CreditActivity({
  state,
  settings = false,
}: {
  state: State;
  settings?: boolean;
}) {
  const displayMoney = useDisplayMoney();
  const l = state.entryLedger;
  if (!l) return null;
  return (
    <section className="category-panel credit-activity">
      <h2>
        {settings
          ? "Cartões do novo motor"
          : "Contratos e recorrências do novo motor"}
      </h2>
      {!settings && <p>Consulte o histórico de parcelas e recorrências.</p>}
      {settings && !l.cards.length && (
        <p className="ledger-empty">
          Nenhum cartão cadastrado. Abra Gerenciar cartões para adicionar um.
        </p>
      )}
      {settings ? (
        l.cards.map((c) => (
          <article className="credit-summary" key={c.id}>
            <header>
              <h3>{c.name}</h3>
              <span>{c.archived ? "Arquivado" : "Ativo"}</span>
            </header>
            <dl className="credit-facts">
              <div>
                <dt>Fechamento</dt>
                <dd>{c.closingDay ?? "A configurar"}</dd>
              </div>
              <div>
                <dt>Vencimento</dt>
                <dd>{c.dueDay ?? "A configurar"}</dd>
              </div>
              <div>
                <dt>Compra no fechamento</dt>
                <dd>
                  {c.onClosingDay === "current"
                    ? "Fatura atual"
                    : c.onClosingDay === "next"
                      ? "Próxima fatura"
                      : "A configurar"}
                </dd>
              </div>
            </dl>
          </article>
        ))
      ) : (
        <>
          {l.purchases.map((p) => (
            <article key={p.id}>
              <h3>Compra {p.id}</h3>
              <p>
                Contrato {displayMoney(p.contractedCents)} · original{" "}
                {displayMoney(p.originalCents)} ·{" "}
                {p.cancelled ? "Cancelada" : "Registrada"}
              </p>
              <details>
                <summary>Parcelas e revisões</summary>
                {p.goalId && <p>Planejamento vinculado: {p.goalId}</p>}
                {p.downPaymentEntryId &&
                  (() => {
                    const entry = l.operations.find(
                      (o) => o.id === p.downPaymentEntryId,
                    )!;
                    return (
                      <p>
                        {entry.description} · {entry.period} ·{" "}
                        {displayMoney(entry.amountCents)} ·{" "}
                        {entry.cancelled ? "Cancelada" : "Registrada"}
                      </p>
                    );
                  })()}
                {p.installmentIds.map((id) => {
                  const o = l.operations.find((x) => x.id === id)!;
                  return (
                    <p key={id}>
                      {o.description} · {o.installmentNumber ?? "?"} /{" "}
                      {o.installmentCount ?? "?"} · {o.period} ·{" "}
                      {displayMoney(o.amountCents)} ·{" "}
                      {o.cancelled
                        ? "Cancelada"
                        : o.confirmed
                          ? "Confirmada"
                          : "Prevista"}
                    </p>
                  );
                })}
                {p.revisions?.map((r) => (
                  <p key={r.id}>
                    {r.at} · {r.reason} · contrato anterior{" "}
                    {displayMoney(r.previousCents)}
                  </p>
                ))}
              </details>
            </article>
          ))}
          {l.recurrences.map((r) => (
            <article key={r.id}>
              <h3>{r.description ?? "Recorrência sem descrição informada"}</h3>
              <p>
                {r.frequency === "annual" ? "Anual" : "Mensal"} ·{" "}
                {r.status === "active"
                  ? "Ativa"
                  : r.status === "paused"
                    ? "Pausada"
                    : "Cancelada"}{" "}
                · início {r.startsOn} · término {r.endsOn ?? "não informado"}
              </p>
              <details>
                <summary>Ocorrências e alterações</summary>
                {r.occurrences.map((o) => (
                  <p key={o.operationId}>
                    {o.scheduledOn} ·{" "}
                    {displayMoney(
                      l.operations.find((x) => x.id === o.operationId)!
                        .amountCents,
                    )}{" "}
                    · ID {o.operationId}
                  </p>
                ))}
                {r.events?.map((e) => (
                  <p key={e.id}>
                    {e.effectiveOn} · {e.kind} ·{" "}
                    {e.amountCents !== undefined ? displayMoney(e.amountCents) : ""}
                  </p>
                ))}
              </details>
            </article>
          ))}
        </>
      )}
    </section>
  );
}
