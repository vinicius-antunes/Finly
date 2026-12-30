import { monthLabel, dayLabel } from "@/lib/date-labels";
import type { FinancialCommit } from "@/finance/persistence/runtime";
import { InstallmentPayments, type InstallmentPaymentAction } from "./entry-system/ui/InstallmentPayments";
import type { Operation } from "./entry-system/contracts";
import { useDisplayMoney } from "@/finance/privacy";
import { useState, type ReactNode } from "react";
import {
  Layers,
  Repeat,
  MoreHorizontal,
  ShoppingBag,
  Home,
  Gamepad2,
  Car,
  Heart,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { type State, type Entry } from "./model";
import { OperationsManager } from "./entry-system/ui/OperationsManager";
import { ReceiptManager } from "./receipts/ReceiptFields";
import { linked, type Target } from "./receipts/model";
import "./installments.css";
import { installmentPayment, pendingInstallments } from "./installment-summary";
function CategoryIcon({ name = "" }: { name?: string }) {
  const Icon = /jogo|lazer/i.test(name)
    ? Gamepad2
    : /casa|moradia/i.test(name)
      ? Home
      : /transporte|carro/i.test(name)
        ? Car
        : /saúde|saude/i.test(name)
          ? Heart
          : ShoppingBag;
  return <Icon aria-hidden="true" />;
}
export function InstallmentsWorkspace({
  state: s,
  tab,
  period,
  onCommit,
  onEdit,
  onLegacyRows,
  onDeleteGroup,
  onNew,
}: {
  state: State;
  tab: "purchases" | "recurrences";
  period: string;
  onCommit: FinancialCommit;
  onEdit: (id: string) => void;
  onLegacyRows: (rows: Entry[]) => ReactNode;
  onDeleteGroup: (id: string) => void;
  onNew: (recurring: boolean) => void;
}) {
  const displayMoney = useDisplayMoney();
  const [search, setSearch] = useState(""),
    // P1: Parcelamentos abre "Em aberto" (ativos e registros antigos); concluídos e
    // cancelados ficam no filtro Situação. Recorrências continuam mostrando todas.
    [filter, setFilter] = useState(tab === "recurrences" ? "all" : "open"),
    [monthOnly, setMonthOnly] = useState(false),
    [receipt, setReceipt] = useState<Target>();
  const [paymentAction, setPaymentAction] = useState<InstallmentPaymentAction>();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const l = s.entryLedger,
    today = new Date().toLocaleDateString("sv-SE");
  const purchases = (l?.purchases ?? [])
    .filter((p) => p.installmentIds.length > 0)
    .map((p) => {
      const ops = p.installmentIds
        .map((id) => l!.operations.find((o) => o.id === id)!)
        .filter(Boolean);
      const payments = ops.map((o) => installmentPayment(s, o));
      const complete = payments.filter(
        (b, i) => b.known && b.remaining === 0 && !ops[i].cancelled,
      ).length;
      return {
        p,
        ops,
        payments,
        complete,
        status: p.cancelled
          ? "cancelled"
          : complete === ops.length && ops.length > 0
            ? "completed"
            : "active",
        name: ops[0]?.description ?? "Compra sem descrição",
      };
    });
  function payableRows(operations: Operation[]) {
    return operations.flatMap(operation => {
      if (operation.cancelled || !l?.invoices.some(invoice => invoice.installmentIds.includes(operation.id))) return [];
      const limit = pendingInstallments(s, new Set([operation.id])).minimum;
      return limit > 0 ? [{ operation, limit }] : [];
    });
  }
  const groups = Array.from(
    new Set(
      s.transactions
        .filter((o) => o.legacyKind === "credit" && o.groupId)
        .map((o) => o.groupId!),
    ),
  ).map((id) => ({ id, rows: s.transactions.filter((o) => o.groupId === id) }));
  const matches = (name: string, status: string) =>
    name.toLocaleLowerCase().includes(search.toLocaleLowerCase()) &&
    (filter === "all" || filter === status || (filter === "open" && (status === "active" || status === "uncertain")));
  // Compra à vista não tem parcela a acompanhar: fica em Geral e na fatura, e aqui só pelo filtro.
  const single = (x: (typeof purchases)[number]) => x.ops.length === 1 && !x.p.downPaymentEntryId;
  const shown = purchases.filter(
    (x) =>
      (filter === "single" ? single(x) && matches(x.name, "single") : matches(x.name, x.status) && (filter === "all" || !single(x))) &&
      (!monthOnly || x.ops.some((o) => o.period === period)),
  );
  const recs = (l?.recurrences ?? []).map((r) => ({
    ...r,
    displayStatus:
      r.status === "cancelled"
        ? "cancelled"
        : r.endsOn && r.endsOn < today
          ? "ended"
          : r.status,
  }));
  const shownR = recs.filter(
    (r) =>
      matches(r.description ?? "", r.displayStatus) &&
      (!monthOnly ||
        r.occurrences.some(
          (x) =>
            l!.operations.find((o) => o.id === x.operationId)?.period ===
            period,
        )),
  );
  const active = purchases.filter((x) => x.status === "active" && !single(x));
  const pending = s.entryLedger
    ? pendingInstallments(
        s,
        new Set(active.flatMap((x) => x.ops.map((o) => o.id))),
      )
    : { minimum: 0, maximum: 0 };
  const monthly = (l?.operations ?? []).filter(
    (o) => o.recurrenceId && !o.cancelled && o.period === period,
  );
  const manager = (purchaseId?: string, recurrenceId?: string) => (
    <OperationsManager
      state={s}
      period={period}
      screen="installments"
      purchaseId={purchaseId}
      recurrenceId={recurrenceId}
      onCommit={onCommit}
      onEdit={onEdit}
      onNewTransfer={() => {}}
    />
  );
  const legacyVisible = groups.filter(
    (g) =>
      matches(g.rows[0]?.description ?? "", "uncertain") &&
      (!monthOnly || g.rows.some((o) => o.period === period)),
  );
  return (
    <section className="installments-workspace">
      <div>
        <div className="contract-indicators">
          {(tab === "purchases"
            ? [
                ["Compras parceladas", String(active.length)],
                [
                  "Parcelas restantes",
                  String(
                    active.reduce(
                      (n, x) =>
                        n +
                        x.ops.filter(
                          (o, i) =>
                            !o.cancelled &&
                            (!x.payments[i].known ||
                              x.payments[i].remaining > 0),
                        ).length,
                      0,
                    ),
                  ),
                ],
                [
                  "Falta pagar",
                  // Faixa só como nota: o valor principal é o máximo ainda devido.
                  pending.minimum === pending.maximum ? (
                    displayMoney(pending.maximum)
                  ) : (
                    <>
                      {displayMoney(pending.maximum)}
                      <small className="contract-indicator-note">
                        mínimo {displayMoney(pending.minimum)}, conforme o rateio da fatura
                      </small>
                    </>
                  ),
                ],
              ]
            : [
                [
                  "Recorrências ativas",
                  String(
                    recs.filter((r) => r.displayStatus === "active").length,
                  ),
                ],
                [
                  "Despesas do mês",
                  displayMoney(
                    monthly
                      .filter((o) => o.type === "expense" || o.type === "card")
                      .reduce((n, o) => n + (o.credit ? -o.amountCents : o.amountCents), 0),
                  ),
                ],
                [
                  "Receitas do mês",
                  displayMoney(
                    monthly
                      .filter((o) => o.type === "income" || o.type === "reimbursement")
                      .reduce((n, o) => n + o.amountCents, 0),
                  ),
                ],
              ]
          ).map(([name, value]) => (
            <div key={String(name)}>
              <span>{name}</span>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
        <details className="contract-help">
          <summary>{tab === "purchases" ? "Como os totais são calculados" : "Como as recorrências são contadas"}</summary>
          <p className="muted">
          {tab === "purchases"
            ? "Somam todas as compras parceladas, sem canceladas e sem compras à vista; independem dos filtros e do mês. Valores restantes referem-se às parcelas, sem entrada. Intervalos indicam pagamento compartilhado de fatura sem rateio por compra. Registros antigos ficam fora dos totais por não terem pagamento individual verificável. Pagamentos parciais de fatura não são rateados entre parcelas."
            : "Ativas: situação atual, independente do mês. Previsões: ocorrências já geradas no mês selecionado, incluindo despesas e receitas separadas; não representam pagamentos."}
          </p>
        </details>
        <div className="contract-filters">
          <label>
            <span className="sr-only">Pesquisar {tab === "purchases" ? "compra" : "recorrência"}</span>
            <input type="search" placeholder="Buscar" value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <label>
            <span className="sr-only">Situação</span>
            <select
              aria-label="Situação"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="all">Situação: todas</option>
              {(tab === "purchases"
                ? [
                    ["open", "Em aberto"],
                    ["active", "Ativos"],
                    ["completed", "Concluídos"],
                    ["cancelled", "Cancelados"],
                    ["single", "À vista"],
                    ["uncertain", "Classificação incerta"],
                  ]
                : [
                    ["active", "Ativas"],
                    ["paused", "Pausadas"],
                    ["cancelled", "Canceladas"],
                    ["ended", "Encerradas"],
                  ]
              ).map(([v, t]) => (
                <option key={v} value={v}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={monthOnly}
              onChange={(e) => setMonthOnly(e.target.checked)}
            />
            {tab === "purchases" ? "Só com parcela em" : "Só de"} {monthLabel(period)}
          </label>
        </div>
        {tab === "purchases" ? (
          <>
            {shown.map(({ p, ops, payments, complete, status, name }) => {
              const selectedRows = payableRows(ops.filter(operation => selected.has(operation.id)));
              return (
              <article className="contract-card" key={p.id}>
                <header>
                  <CategoryIcon
                    name={
                      l?.categories.find((c) => c.id === ops[0]?.categoryId)
                        ?.name
                    }
                  />
                  <div>
                    <h2>{name}</h2>
                    <p>
                      {/* P1: só o que foi informado (sem "não informada"). */}
                      {[
                        l?.cards.find((c) => c.id === ops[0]?.cardId)?.name,
                        l?.categories.find((c) => c.id === ops[0]?.categoryId)?.name,
                        p.responsibility === "shared"
                          ? "Compartilhada"
                          : p.responsibility === "other"
                            ? "De outra pessoa"
                            : p.responsibility === "personal"
                              ? "Pessoal"
                              : undefined,
                        ops.length > 1 && new Set(ops.map((o) => o.amountCents)).size === 1
                          ? `${ops.length}x de ${displayMoney(ops[0].amountCents)}`
                          : undefined,
                      ].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <strong>{displayMoney(p.contractedCents)}</strong>
                </header>
                {ops.length > 1 && (
                  <progress max={ops.length || 1} value={complete} aria-label={`Progresso de ${name}`} />
                )}
                <div className="contract-card-actions">
                <p className="contract-summary">
                  {(() => {
                    const next = ops.find((o, i) => !o.cancelled && (!payments[i].known || payments[i].remaining > 0));
                    const left = pendingInstallments(s, new Set(p.installmentIds)).maximum;
                    return [
                      ops.length === 1 ? "À vista" : `${complete} de ${ops.length} pagas`,
                      status === "cancelled" ? "Cancelada" : status === "completed" ? "Concluída" : left > 0 ? `Falta ${displayMoney(left)}` : "",
                      status === "active" && next && ops.length > 1 ? `Próxima em ${monthLabel(next.period)}` : "",
                      payments.some((x) => !x.known) ? "Pagamento da fatura sem rateio confirmado" : "",
                      p.goalId ? "Planejamento vinculado" : "",
                      l?.agreements?.some((x) => x.purchaseId === p.id) ? "Reembolsos vinculados" : "",
                    ].filter(Boolean).join(" · ");
                  })()}
                </p>
                <details id={`purchase-details-${p.id}`}>
                  <summary>Ver parcelas</summary>
                  <p>
                    Original: {displayMoney(p.originalCents)} · Contratado:{" "}
                    {displayMoney(p.contractedCents)} · Diferença contratual:{" "}
                    {displayMoney(p.contractedCents - p.originalCents)}.{" "}
                    {p.goalId &&
                      `Planejamento: ${s.planning?.goals.find((g) => g.id === p.goalId)?.name ?? p.goalId}`}
                  </p>
                  {p.downPaymentEntryId && (
                    <p>
                      Entrada:{" "}
                      {displayMoney(
                        l!.operations.find(
                          (o) => o.id === p.downPaymentEntryId,
                        )!.amountCents,
                      )}{" "}
                      · pagamentos registrados preservados.
                    </p>
                  )}
                  <p>
                    Parcelas pagas: {complete} · Pendentes ou sem quitação
                    individual:{" "}
                    {ops.filter((o) => !o.cancelled).length - complete} ·
                    Restante das parcelas:{" "}
                    {(() => {
                      const b = pendingInstallments(
                        s,
                        new Set(p.installmentIds),
                      );
                      return b.minimum === b.maximum
                        ? displayMoney(b.minimum)
                        : `${displayMoney(b.minimum)} a ${displayMoney(b.maximum)}`;
                    })()}
                  </p>
                  {selectedRows.length > 0 && <Button
                    variant="outline"
                    onClick={() => setPaymentAction({ rows: selectedRows })}
                  >Pagar parcelas selecionadas</Button>}
                  <div className="contract-table" role="region" aria-label="Parcelas da compra" tabIndex={0}>
                    <table>
                      <thead>
                        <tr>
                          {[
                            "Parcela",
                            "Mês de referência",
                            "Valor",
                            "Situação",
                            "Pago",
                            "Restante",
                            "Ações",
                          ].map((t) => (
                            <th key={t}>{t}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {ops.map((o, i) => {
                          const rows = payableRows([o]);
                          return <tr key={o.id}>
                            <td>
                              {o.installmentNumber ?? "?"} /{" "}
                              {o.installmentCount ?? ops.length}
                            </td>
                            <td>{monthLabel(o.period)}</td>
                            <td>{displayMoney(o.amountCents)}</td>
                            <td>
                              {o.cancelled
                                ? "Cancelada"
                                : !payments[i].known
                                  ? "Rateio indeterminado"
                                  : payments[i].remaining === 0
                                    ? "Paga"
                                    : payments[i].paid
                                      ? "Parcial"
                                      : "Pendente"}
                            </td>
                            <td>
                              {payments[i].known
                                ? displayMoney(payments[i].paid)
                                : payments[i].paid ? "Ao menos " + displayMoney(payments[i].paid) : "Indeterminado"}
                            </td>
                            <td>
                              {payments[i].known
                                ? displayMoney(payments[i].remaining)
                                : "Indeterminado"}
                            </td>
                            <td>
                              {!!rows.length && <>
                                <label><input type="checkbox" aria-label={`Selecionar parcela ${o.installmentNumber ?? i + 1}`}
                                  checked={selected.has(o.id)} onChange={event => {
                                    const checked = event.target.checked;
                                    setSelected(previous => {
                                      const next = new Set(previous);
                                      if (checked) next.add(o.id);
                                      else next.delete(o.id);
                                      return next;
                                    });
                                  }} /> Selecionar</label>
                                <Button variant="ghost" onClick={() => setPaymentAction({ rows })}>Pagar parcela</Button>
                              </>}
                              <Button
                                variant="ghost"
                                onClick={() => onEdit(o.id)}
                              >
                                Editar parcela
                              </Button>
                              <Button
                                variant="ghost"
                                onClick={() =>
                                  setReceipt({ kind: "operation", id: o.id })
                                }
                              >
                                Comprovantes (
                                {
                                  linked(s, { kind: "operation", id: o.id })
                                    .length
                                }
                                )
                              </Button>
                            </td>
                          </tr>;
                        })}
                      </tbody>
                    </table>
                  </div>
                  {l?.agreements?.some((a) => a.purchaseId === p.id) && <h3>Reembolsos vinculados</h3>}
                  {l?.agreements
                    ?.filter((a) => a.purchaseId === p.id)
                    .map((a) => (
                      <p key={a.id}>
                        {a.terms.personLabel} · {a.operationIds.length}{" "}
                        previsões vinculadas
                      </p>
                    ))}
                  <Button
                    variant="outline"
                    onClick={() => setReceipt({ kind: "purchase", id: p.id })}
                  >
                    Comprovantes da compra (
                    {linked(s, { kind: "purchase", id: p.id }).length})
                  </Button>
                  <h3>Histórico</h3>
                  {l?.corrections
                    .filter((c) => p.installmentIds.includes(c.operationId))
                    .map((c) => (
                      <p key={c.id}>
                        {dayLabel(c.at.slice(0, 10))} · {c.reason}
                      </p>
                    ))}
                  {p.revisions?.map((r) => (
                    <p key={r.id}>
                      {dayLabel(r.at.slice(0, 10))} · {r.reason} · anterior {displayMoney(r.previousCents)}
                    </p>
                  ))}
                  {l?.invoicePayments
                    .filter((pay) => {
                      const original = pay.reversesId ? l.invoicePayments.find(item => item.id === pay.reversesId) : pay;
                      return original?.allocations
                        ? original.allocations.some(row => p.installmentIds.includes(row.operationId))
                        : l.invoices.some(
                        (inv) =>
                          inv.id === pay.invoiceId &&
                          inv.installmentIds.some((id) =>
                            p.installmentIds.includes(id),
                          ),
                      );
                    })
                    .map((pay) => (
                      <p key={pay.id}>
                        {dayLabel(pay.date)} · {pay.reversesId ? "Estorno" : pay.advance ? "Antecipação" :
                          pay.allocations ? "Pagamento de parcelas" : "Pagamento da fatura sem rateio"} · {displayMoney(pay.amountCents)}
                        {pay.allocations?.some(row => p.installmentIds.includes(row.operationId)) &&
                          !l.invoicePayments.some(row => row.reversesId === pay.id) && <Button variant="ghost"
                            onClick={() => setPaymentAction({ reversal: pay })}
                          >Estornar pagamento</Button>}
                      </p>
                    ))}
                </details>
                <details className="contract-actions">
                  <summary aria-label={`Ações de ${name}`}>
                    <MoreHorizontal /> Ações
                  </summary>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      const d = document.getElementById(
                        `purchase-details-${p.id}`,
                      ) as HTMLDetailsElement;
                      d.open = true;
                      d.scrollIntoView({ block: "nearest" });
                    }}
                  >
                    Visualizar detalhes e histórico
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => setReceipt({ kind: "purchase", id: p.id })}
                  >
                    Consultar comprovantes
                  </Button>
                  {manager(p.id)}
                </details>
                </div>
              </article>
              );
            })}
            {legacyVisible.map((g) => (
              <article className="contract-card" key={"legacy:" + g.id}>
                <header>
                  <Layers />
                  <h2>{g.rows[0]?.description}</h2>
                </header>
                <p>
                  Registro anterior · classificação e pagamento individual não
                  disponíveis. Não incluído nos indicadores contratuais.
                </p>
                <details>
                  <summary>Consultar registros e vínculos</summary>
                  {onLegacyRows(g.rows)}
                </details>
                <details className="contract-actions">
                  <summary>
                    <MoreHorizontal /> Ações
                  </summary>
                  <Button
                    variant="destructive"
                    onClick={() => onDeleteGroup(g.id)}
                  >
                    Excluir grupo
                  </Button>
                </details>
              </article>
            ))}
            {!shown.length && !legacyVisible.length && (
              <div className="empty-state">
                <h2>Nenhum parcelamento encontrado.</h2>
                <p>Cadastre uma compra ou ajuste os filtros.</p>
                <Button onClick={() => onNew(false)}>
                  Cadastrar compra parcelada
                </Button>
              </div>
            )}
          </>
        ) : (
          <>
            {shownR.map((r) => {
              const next = r.occurrences
                .filter(
                  (x) =>
                    x.scheduledOn >= today &&
                    !l!.operations.find((o) => o.id === x.operationId)
                      ?.cancelled,
                )
                .sort((a, b) => a.scheduledOn.localeCompare(b.scheduledOn))[0];
              return (
                <article className="contract-card" key={r.id}>
                  <header>
                    <Repeat />
                    <div>
                      <h2>{r.description ?? "Recorrência sem descrição"}</h2>
                      <p>
                        {r.operationType === "income"
                          ? "Receita"
                          : r.operationType === "reimbursement"
                            ? "Reembolso"
                            : "Despesa"}
                        {(() => {
                          const category = l?.categories.find((c) => c.id === r.categoryId)?.name;
                          return category ? " · " + category : "";
                        })()}
                      </p>
                    </div>
                    <strong className={r.operationType === "income" || r.operationType === "reimbursement" ? "contract-income" : undefined}>
                      {r.operationType === "income" || r.operationType === "reimbursement" ? "+ " : ""}{displayMoney(r.amountCents)}
                    </strong>
                  </header>
                  <div className="contract-card-actions">
                  <p className="contract-summary">
                    {next ? <><b>Próxima: {dayLabel(next.scheduledOn)}</b> · </> : ""}
                    {r.frequency === "annual" ? "Anual" : "Mensal"}
                    {r.displayStatus === "active" ? "" : " · " + { paused: "Pausada", cancelled: "Cancelada", ended: "Encerrada" }[r.displayStatus]}
                    {(() => {
                      const origin = l?.cards.find((c) => c.id === r.cardId)?.name ??
                        l?.accounts.find((a) => a.id === r.accountId)?.name;
                      return origin ? " · " + origin : "";
                    })()}
                    {r.endsOn ? ` · Término: ${dayLabel(r.endsOn)}` : ""}
                  </p>
                  <details className="contract-actions">
                    <summary>
                      <MoreHorizontal /> Ver ocorrências e ações
                    </summary>
                    {manager(undefined, r.id)}
                    {r.events?.map((e) => (
                      <p key={e.id}>
                        {dayLabel(e.effectiveOn)} · {{ pause: "Pausada", resume: "Retomada", cancel: "Cancelada", amount: "Valor alterado", override: "Valor alterado só nesta data" }[e.kind as string] ?? e.kind}{" "}
                        {e.amountCents !== undefined
                          ? displayMoney(e.amountCents)
                          : ""}
                      </p>
                    ))}
                  </details>
                  </div>
                </article>
              );
            })}
            {!shownR.length && (
              <div className="empty-state">
                <h2>Nenhuma recorrência encontrada.</h2>
                <p>Cadastre uma recorrência ou ajuste os filtros.</p>
                <Button onClick={() => onNew(true)}>
                  Cadastrar recorrência
                </Button>
              </div>
            )}
          </>
        )}
      </div>
      {paymentAction && <InstallmentPayments state={s} action={paymentAction} onClose={() => setPaymentAction(undefined)}
        onCommit={async (next, options) => {
          const saved = await onCommit(next, options);
          if (saved) setSelected(new Set());
          return saved;
        }} />}
      {receipt && (
        <ReceiptManager
          state={s}
          target={receipt}
          onCommit={onCommit}
          onClose={() => setReceipt(undefined)}
        />
      )}
    </section>
  );
}
