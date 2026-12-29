// Tela Cartões (etapa A): escolhe um cartão e mostra a fatura do mês, o limite,
// as próximas faturas e os lançamentos dele. Só reorganiza dados que já existem:
// nenhum cálculo de saldo ou de fatura é novo aqui.
import { useSlidingSelection } from "@/hooks/use-sliding-selection";
import { monthLabel } from "@/lib/date-labels";
import { useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { useDisplayMoney } from "@/finance/privacy";
import type { FinancialCommit } from "@/finance/persistence/runtime";
import type { State } from "../model";
import type { Card, InvoicePayment, LedgerDraft, Operation } from "../entry-system/contracts";
import { cardAmount, cardCommitted, invoiceBalance } from "../entry-system/finance";
import { monthOffset } from "../entry-system/credit/dates";
import { InvoicePayments } from "../entry-system/ui/Payments";
import { CardStrip } from "./CardStrip";
import { CardEditDialog } from "./CardEditDialog";
import { Pencil, Plus } from "lucide-react";

/** Identificador do cartão do formato antigo (antes do novo motor) na seleção. */
export const LEGACY_CARD = "formato-antigo";
const filters = [
  ["all", "Todos"],
  ["buy", "Compras"],
  ["inst", "Parcelas"],
  ["credit", "Créditos e pagamentos"],
] as const;
type Filter = (typeof filters)[number][0];
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const monthName = (period: string) => MONTHS[Number(period.slice(5, 7)) - 1] + "/" + period.slice(0, 4);
const shortDate = (iso?: string) => (iso ? iso.slice(8, 10) + "/" + iso.slice(5, 7) : "");

type Option = { id: string; label: string; card?: Card };

/** Cartões que aparecem na seleção: ativos, arquivados com fatura no mês e o cartão do formato antigo. */
export function cardOptions(state: State, period: string): Option[] {
  const l = state.entryLedger;
  const out: Option[] = [];
  for (const card of l?.cards ?? []) {
    if (card.archived && !l!.invoices.some((i) => i.cardId === card.id && i.period === period)) continue;
    out.push({ id: card.id, label: card.archived ? card.name + " (arquivado)" : card.name, card });
  }
  if (!l || state.transactions.some((x) => x.legacyKind === "credit"))
    out.push({ id: LEGACY_CARD, label: state.settings.cardLabel + (l ? " (formato antigo)" : "") });
  return out;
}

type Row =
  | { kind: "op"; op: Operation }
  | { kind: "pay"; pay: InvoicePayment };

function invoiceOf(l: LedgerDraft, cardId: string, period: string) {
  return l.invoices.find((i) => i.cardId === cardId && i.period === period);
}

export function CardsScreen({
  state,
  period,
  cardId,
  onCard,
  onCommit,
  onEdit,
  onNewCard,
  legacy,
}: {
  state: State;
  period: string;
  cardId?: string;
  onCard: (id: string) => void;
  onCommit: FinancialCommit;
  onEdit: (operationId: string) => void;
  /** Abre o cadastro de cartão novo (Configurações > Gerenciar cartões). */
  onNewCard: () => void;
  /** Painel da fatura do formato antigo, mostrado quando esse cartão está selecionado. */
  legacy: ReactNode;
}) {
  const displayMoney = useDisplayMoney();
  const slide = useSlidingSelection("fill");
  const [filter, setFilter] = useState<Filter>("all");
  const [paying, setPaying] = useState<string>();
  const [editing, setEditing] = useState(false);
  const options = useMemo(() => cardOptions(state, period), [state, period]);
  const selected = options.find((o) => o.id === cardId) ?? options[0];

  if (!selected)
    return (
      <section className="category-panel cards-screen">
        <Empty
          heading="h2"
          title="Nenhum cartão cadastrado"
          description="Cadastre um cartão para acompanhar a fatura, o limite e os lançamentos dele."
          action={<Button onClick={onNewCard}>Cadastrar cartão</Button>}
        />
      </section>
    );

  const picker = (options.length > 1 || !!selected.card) && (
    <CardStrip
      options={options.map((o) => ({ ...o, used: o.card ? cardCommitted(state.entryLedger!, o.card.id) : undefined }))}
      selected={selected.id}
      onSelect={onCard}
    />
  );

  if (!selected.card)
    return (
      <>
        {picker && <section className="category-panel cards-screen">{picker}</section>}
        {legacy}
      </>
    );

  const l = state.entryLedger!;
  const card = selected.card;
  const invoice = invoiceOf(l, card.id, period);
  const balance = invoice && invoiceBalance(l, invoice.id);
  const ops = (invoice?.installmentIds ?? [])
    .map((id) => l.operations.find((o) => o.id === id))
    .filter((o): o is Operation => !!o);
  const credits = ops.filter((o) => o.credit && !o.cancelled).reduce((n, o) => n + o.amountCents, 0);
  const payments = invoice ? l.invoicePayments.filter((p) => p.invoiceId === invoice.id) : [];
  const committed = cardCommitted(l, card.id);
  const next = [0, 1, 2, 3].map((n) => {
    const p = monthOffset(period, n);
    const inv = invoiceOf(l, card.id, p);
    return { period: p, total: inv ? invoiceBalance(l, inv.id).total : 0 };
  });
  const top = Math.max(1, ...next.map((x) => x.total));
  const categoryName = (id?: string) => l.categories.find((c) => c.id === id)?.name;

  const rows: Row[] = [
    ...ops.map((op) => ({ kind: "op" as const, op })),
    ...payments.map((pay) => ({ kind: "pay" as const, pay })),
  ].filter((r) => {
    if (filter === "all") return true;
    if (r.kind === "pay") return filter === "credit";
    const installment = (r.op.installmentCount ?? 1) > 1;
    if (filter === "credit") return !!r.op.credit;
    if (filter === "inst") return !r.op.credit && installment;
    return !r.op.credit && !installment;
  });

  return (
    <>
      <section className="category-panel cards-screen">
        {picker}
        <div className="cards-strip-actions">
          <Button variant="outline" onClick={onNewCard}>
            <Plus aria-hidden="true" /> Novo cartão
          </Button>
          <Button variant="outline" onClick={() => setEditing(true)}>
            <Pencil aria-hidden="true" /> Editar cartão
          </Button>
        </div>
        <dl className="credit-facts cards-facts">
          <div><dt>Fechamento</dt><dd>{card.closingDay ? "Dia " + card.closingDay : "A configurar"}</dd></div>
          <div><dt>Vencimento</dt><dd>{card.dueDay ? "Dia " + card.dueDay : "A configurar"}</dd></div>
          {card.limitCents !== undefined ? (
            <>
              <div><dt>Limite</dt><dd>{displayMoney(card.limitCents)}</dd></div>
              <div><dt>Limite usado</dt><dd>{displayMoney(committed)}</dd></div>
              <div><dt>Disponível</dt><dd>{displayMoney(card.limitCents - committed)}</dd></div>
            </>
          ) : (
            <div><dt>Em aberto nas faturas</dt><dd>{displayMoney(committed)}</dd></div>
          )}
        </dl>
        {card.limitCents ? (
          <div
            className="cards-meter"
            role="img"
            aria-label={"Limite usado: " + Math.round((committed / card.limitCents) * 100) + "%"}
          >
            <i style={{ width: Math.min(100, Math.max(0, (committed / card.limitCents) * 100)) + "%" }} />
          </div>
        ) : null}
      </section>

      <section className="category-panel invoice-panel">
        <h2>{card.name} · {monthLabel(period)}</h2>
        <dl className={"credit-facts invoice-balances" + (credits ? " has-credit" : "")}>
          <div><dt>Total</dt><dd>{displayMoney(balance?.total ?? 0)}</dd></div>
          {credits > 0 && <div><dt>Créditos</dt><dd>{displayMoney(-credits)}</dd></div>}
          <div><dt>Pago</dt><dd>{displayMoney(balance?.paid ?? 0)}</dd></div>
          <div><dt>Pendente</dt><dd>{displayMoney(balance?.remaining ?? 0)}</dd></div>
        </dl>
        {invoice && (
          <Button variant="outline" onClick={() => setPaying(invoice.id)}>
            Gerenciar pagamentos da fatura
          </Button>
        )}

        <h3>Próximas faturas</h3>
        <ol className="cards-next">
          {next.map((x) => (
            <li key={x.period}>
              <span>{monthName(x.period)}</span>
              <span className="cards-next-bar" aria-hidden="true">
                <i style={{ width: Math.max(0, (x.total / top) * 100) + "%" }} />
              </span>
              <strong>{displayMoney(x.total)}</strong>
            </li>
          ))}
        </ol>

        <div className="cards-list-head">
          <h3>Lançamentos da fatura</h3>
          <div ref={slide} className="cards-filters" role="group" aria-label="Filtrar lançamentos">
            {filters.map(([id, label]) => (
              <Button
                key={id}
                size="sm"
                variant={filter === id ? "secondary" : "ghost"}
                aria-pressed={filter === id}
                onClick={() => setFilter(id)}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
        {!invoice && <p className="ledger-empty">Nenhum lançamento neste cartão em {monthName(period)}.</p>}
        {invoice && !rows.length && <p className="ledger-empty">Nenhum lançamento neste filtro.</p>}
        {rows.map((r) =>
          r.kind === "op" ? (
            <article className="catalog-row cards-row" key={r.op.id}>
              <div>
                <span>
                  {r.op.description} ·{" "}
                  {r.op.credit
                    ? "Crédito na fatura · " + displayMoney(cardAmount(r.op))
                    : displayMoney(r.op.amountCents) + " · " + (r.op.confirmed ? "Confirmada" : "Prevista")}
                  {r.op.cancelled ? " · Cancelada" : ""}
                </span>
                <small>
                  {[
                    shortDate(r.op.operationDate),
                    categoryName(r.op.categoryId),
                    (r.op.installmentCount ?? 1) > 1 ? `Parcela ${r.op.installmentNumber}/${r.op.installmentCount}` : "",
                  ].filter(Boolean).join(" · ")}
                </small>
              </div>
              {!r.op.credit && (
                <Button variant="ghost" onClick={() => onEdit(r.op.id)}>
                  Editar compra
                </Button>
              )}
            </article>
          ) : (
            <article className="catalog-row cards-row" key={r.pay.id}>
              <div>
                <span>
                  {r.pay.reversesId ? "Estorno de pagamento" : "Pagamento da fatura"} ·{" "}
                  {displayMoney(r.pay.reversesId ? r.pay.amountCents : -r.pay.amountCents)}
                </span>
                <small>
                  {[shortDate(r.pay.date), l.accounts.find((a) => a.id === r.pay.accountId)?.name, "não entra no total"]
                    .filter(Boolean).join(" · ")}
                </small>
              </div>
            </article>
          ),
        )}
      </section>
      {editing && (
        <CardEditDialog state={state} card={card} onCommit={onCommit} onClose={() => setEditing(false)} />
      )}
      {paying && (
        <InvoicePayments state={state} invoiceId={paying} onCommit={onCommit} onClose={() => setPaying(undefined)} />
      )}
    </>
  );
}
