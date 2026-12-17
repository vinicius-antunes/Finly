import type { FinancialCommit } from "@/finance/persistence/runtime";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { DatePicker } from "@/components/ui/date-picker";
import { useDisplayMoney } from "@/finance/privacy";
import { MonthPicker } from "@/components/ui/month-picker";
import { ReceiptManager } from "../../receipts/ReceiptFields";
import { linked, type Target } from "../../receipts/model";
import { Paperclip } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { State } from "../../model";
import { confirmTransfer } from "../commands";
import { invoiceBalance } from "../finance";
import { changeRecurrence, generateOccurrences } from "../credit/recurrences";
import { cancelPurchase } from "../credit/purchases";
import { InvoicePayments } from "./Payments";
import { MoneyInput, parseMoney, today } from "./fields";
import { dateInMonth } from "../credit/dates";
export function OperationsManager({
  state,
  period,
  screen,
  onCommit,
  onEdit,
  onNewTransfer,
  purchaseId,
  recurrenceId,
}: {
  purchaseId?: string;
  recurrenceId?: string;
  state: State;
  period: string;
  screen: string;
  onCommit: FinancialCommit;
  onEdit: (id: string) => void;
  onNewTransfer: () => void;
}) {
  const displayMoney = useDisplayMoney();
  const [error, setError] = useState(""),
    [invoice, setInvoice] = useState<string>();
  const [receiptTarget, setReceiptTarget] = useState<Target>();
  const l = state.entryLedger;
  if (!l) return null;
  async function apply(fn: () => NonNullable<State["entryLedger"]>) {
    try {
      if (!await onCommit({ ...state, entryLedger: fn() }))
        throw Error(
          "Os dados não puderam ser salvos. Atualize e tente novamente.",
        );
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Confira os dados.");
    }
  }
  return (
    <>
      {receiptTarget && (
        <ReceiptManager
          state={state}
          target={receiptTarget}
          onCommit={onCommit}
          onClose={() => setReceiptTarget(undefined)}
        />
      )}
      {screen === "entries" && (
        <section className="category-panel">
          <div className="entry-inline-actions">
            <h2>Transferências entre contas</h2>
            <Button variant="outline" onClick={onNewTransfer}>
              Nova transferência
            </Button>
          </div>
          {l.transfers
            .filter((t) => t.date.slice(0, 7) === period)
            .map((t) => (
              <article key={t.id} className="catalog-row">
                <div>
                  <strong>
                    {l.accounts.find((a) => a.id === t.fromAccountId)?.name} →{" "}
                    {l.accounts.find((a) => a.id === t.toAccountId)?.name}
                  </strong>
                  <p>
                    {displayMoney(t.amountCents)} · {t.date} ·{" "}
                    {t.confirmed ? "Efetivada" : "Prevista"} · {t.note}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  aria-label={"Comprovantes da transferência " + t.id}
                  onClick={() =>
                    setReceiptTarget({ kind: "transfer", id: t.id })
                  }
                >
                  <Paperclip aria-hidden="true" />{" "}
                  {linked(state, { kind: "transfer", id: t.id }).length ||
                    "Comprovantes"}
                </Button>
                {!t.confirmed && (
                  <Button
                    variant="outline"
                    onClick={async () => {
                      if (
                        await confirmDialog({
                          title: `Efetivar a transferência de ${displayMoney(t.amountCents)}?`,
                          description: "Não haverá receita nem despesa.",
                          confirmLabel: "Efetivar",
                        })
                      )
                        apply(() => confirmTransfer(l, t.id));
                    }}
                  >
                    Efetivar transferência
                  </Button>
                )}
              </article>
            ))}
        </section>
      )}
      {screen === "invoice" &&
        l.invoices
          .filter((i) => i.period === period)
          .map((i) => {
            const b = invoiceBalance(l, i.id);
            return (
              <section key={i.id} className="category-panel invoice-panel">
                <h2>
                  {l.cards.find((c) => c.id === i.cardId)?.name} · {i.period}
                </h2>
                <dl className="credit-facts invoice-balances">
                  <div>
                    <dt>Total</dt>
                    <dd>{displayMoney(b.total)}</dd>
                  </div>
                  <div>
                    <dt>Pago</dt>
                    <dd>{displayMoney(b.paid)}</dd>
                  </div>
                  <div>
                    <dt>Pendente</dt>
                    <dd>{displayMoney(b.remaining)}</dd>
                  </div>
                </dl>
                <Button variant="outline" onClick={() => setInvoice(i.id)}>
                  Gerenciar pagamentos da fatura
                </Button>
                {i.installmentIds.map((id) => {
                  const o = l.operations.find((o) => o.id === id)!;
                  return (
                    <article className="catalog-row" key={id}>
                      <span>
                        {o.description} · {o.credit ? "Crédito na fatura · " + displayMoney(-o.amountCents) : displayMoney(o.amountCents) + " · " +
                          (o.confirmed ? "Confirmada" : "Prevista")}
                        {o.cancelled ? " · Cancelada" : ""}
                      </span>
                      {!o.credit && <Button variant="ghost" onClick={() => onEdit(id)}>
                        Editar compra
                      </Button>}
                    </article>
                  );
                })}
              </section>
            );
          })}
      {screen === "installments" && (
        <>
          {!recurrenceId && (
            <section className="category-panel">
              <h2>Gerenciar compras e parcelas</h2>
              {l.purchases
                .filter((p) => !purchaseId || p.id === purchaseId)
                .map((p) => (
                  <article className="catalog-row" key={p.id}>
                    <div>
                      <strong>
                        {l.operations.find((o) => o.purchaseId === p.id)
                          ?.description ?? "Compra"}
                      </strong>
                      <p>
                        {displayMoney(p.contractedCents)} ·{" "}
                        {p.installmentIds.length || 1} parcela(s)
                        {p.goalId ? " · Planejamento vinculado" : ""}
                        {p.cancelled ? " · Cancelada" : ""}
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      onClick={() =>
                        onEdit(p.installmentIds[0] ?? p.downPaymentEntryId!)
                      }
                    >
                      Editar parcelas
                    </Button>
                    {!p.cancelled && (
                      <Button
                        variant="ghost"
                        onClick={async () => {
                          const reason = prompt(
                            "Motivo do cancelamento da compra",
                          );
                          if (
                            reason &&
                            (await confirmDialog({
                              title: "Cancelar a compra?",
                              description: "Pagamentos e acordos ativos deverão ser regularizados antes. A reserva do cofrinho não será devolvida automaticamente.",
                              confirmLabel: "Cancelar compra",
                              cancelLabel: "Voltar",
                              destructive: true,
                            }))
                          )
                            apply(() =>
                              cancelPurchase(l, p.id, {
                                id: crypto.randomUUID(),
                                date: today(),
                                reason,
                                confirmed: true,
                              }),
                            );
                        }}
                      >
                        Cancelar compra
                      </Button>
                    )}
                  </article>
                ))}
            </section>
          )}
          {!purchaseId && (
            <section className="category-panel">
              <h2>Gerenciar recorrências</h2>
              {l.recurrences
                .filter((r) => !recurrenceId || r.id === recurrenceId)
                .map((r) => (
                  <RecurrenceControls
                    key={r.id}
                    state={state}
                    id={r.id}
                    onApply={apply}
                    onEdit={onEdit}
                  />
                ))}
            </section>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="warning-banner">
          {error}
        </p>
      )}
      {invoice && (
        <InvoicePayments
          state={state}
          invoiceId={invoice}
          onCommit={onCommit}
          onClose={() => setInvoice(undefined)}
        />
      )}
    </>
  );
}
function RecurrenceControls({
  state,
  id,
  onApply,
  onEdit,
}: {
  state: State;
  id: string;
  onApply: (fn: () => NonNullable<State["entryLedger"]>) => void;
  onEdit: (id: string) => void;
}) {
  const displayMoney = useDisplayMoney();
  const l = state.entryLedger!,
    r = l.recurrences.find((r) => r.id === id)!;
  const [date, setDate] = useState(today()),
    [to, setTo] = useState(today().slice(0, 7)),
    [amount, setAmount] = useState(""),
    [scope, setScope] = useState("amount");
  const event = async (
    kind: "pause" | "resume" | "cancel" | "amount" | "override",
  ) => {
    const verb = kind === "pause" ? "Pausar" : kind === "resume" ? "Retomar" : kind === "cancel" ? "Cancelar" : "Alterar valor de";
    if (
      await confirmDialog({
        title: `${verb} esta recorrência a partir de ${date}?`,
        description: "O histórico confirmado será preservado.",
        confirmLabel: kind === "cancel" ? "Cancelar recorrência" : verb === "Alterar valor de" ? "Alterar valor" : verb,
        cancelLabel: "Voltar",
        destructive: kind === "cancel",
      })
    )
      onApply(() =>
        changeRecurrence(
          l,
          id,
          {
            id: crypto.randomUUID(),
            kind,
            effectiveOn: date,
            ...(["amount", "override"].includes(kind)
              ? { amountCents: parseMoney(amount) }
              : {}),
          },
          true,
        ),
      );
  };
  return (
    <article className="entry-subcard">
      <h3>{r.description}</h3>
      <p>
        {r.frequency === "monthly" ? "Mensal" : "Anual"} ·{" "}
        {r.status === "active"
          ? "Ativa"
          : r.status === "paused"
            ? "Pausada"
            : "Cancelada"}{" "}
        · {displayMoney(r.amountCents)} · início {r.startsOn}
      </p>
      <details>
        <summary>Alterar recorrência e consultar ocorrências</summary>
        <label>
          Data da alteração
          <DatePicker
            aria-label="Data da alteração da recorrência"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <div className="entry-inline-actions">
          {r.status !== "cancelled" && (
            <>
              <Button
                variant="outline"
                onClick={() =>
                  event(r.status === "paused" ? "resume" : "pause")
                }
              >
                {r.status === "paused" ? "Retomar" : "Pausar"}
              </Button>
              <Button variant="outline" onClick={() => event("cancel")}>
                Cancelar recorrência
              </Button>
            </>
          )}
        </div>
        {r.status !== "cancelled" && (
          <>
            <MoneyInput
              aria-label="Novo valor da recorrência"
              value={amount}
              onChange={setAmount}
            />
            <select
              aria-label="Escopo da recorrência"
              value={scope}
              onChange={(e) => setScope(e.target.value)}
            >
              <option value="override">Somente a ocorrência desta data</option>
              <option value="amount">Esta e as próximas</option>
            </select>
            <Button
              variant="outline"
              onClick={() => event(scope as "amount" | "override")}
            >
              Revisar valor da recorrência
            </Button>
            <label>
              Prever até
              <MonthPicker
                aria-label="Gerar ocorrências até"
                type="month"
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </label>
            <Button
              variant="outline"
              onClick={async () => {
                if (
                  await confirmDialog({
                    title: `Gerar previsões de ${date} até ${to}?`,
                    description: "Nenhum pagamento será confirmado.",
                    confirmLabel: "Gerar previsões",
                  })
                )
                  onApply(() =>
                    generateOccurrences(
                      l,
                      id,
                      date,
                      dateInMonth(to, 31),
                      {},
                      {
                        acknowledgePaidInvoices: true,
                        correctionDate: today(),
                      },
                    ),
                  );
              }}
            >
              Gerar previsões
            </Button>
          </>
        )}
        {r.occurrences.map((x) => {
          const o = l.operations.find((o) => o.id === x.operationId)!;
          return (
            <div className="catalog-row" key={o.id}>
              <span>
                {x.scheduledOn} · {displayMoney(o.amountCents)} ·{" "}
                {o.cancelled
                  ? "Cancelada"
                  : o.confirmed
                    ? "Confirmada"
                    : "Prevista"}
              </span>
              <Button variant="ghost" onClick={() => onEdit(o.id)}>
                Editar ocorrência
              </Button>
            </div>
          );
        })}
      </details>
    </article>
  );
}
