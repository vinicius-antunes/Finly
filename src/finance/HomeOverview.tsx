import { useDisplayMoney, usePrivacy } from "@/finance/privacy";
import { overviewDetails } from "./overview";
import { combinedInvoiceStatus, settlementTotals } from "./entry-system/finance";
import { ledgerChartEntries } from "./entry-system/state";
import { lazy, Suspense, useMemo } from "react";
import {
  CreditCard,
  ArrowUpRight,
  ArrowDownLeft,
  ChevronRight,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { MagicCard } from "@/components/visual/MagicCard";
import { ProgressBar } from "@/components/tremor/ProgressBar";
import { type metrics, type State } from "./model";
const Chart = lazy(() =>
  import("./MonthlySpendingChart").then((m) => ({
    default: m.MonthlySpendingChart,
  })),
);
type Props = {
  state: State;
  metrics: ReturnType<typeof metrics>;
  period: string;
  onEntries: () => void;
  onSettings: () => void;
  onInvoicePage: () => void;
  onRefunds: () => void;
};
export function HomeOverview({
  state: s,
  metrics: m,
  period,
  onEntries,
  onSettings,
  onInvoicePage,
  onRefunds,
}: Props) {
  const { hidden } = usePrivacy();
  const displayMoney = useDisplayMoney();
  const details = useMemo(() => overviewDetails(s, period), [s, period]);
  const chartEntries = useMemo(() => ledgerChartEntries(s), [s]);
  const ledger = s.entryLedger;
  const paid = useMemo(() => ledger ? settlementTotals(ledger) : null, [ledger]);
  const a = s.transactions.filter((x) => x.period === period),
    pending =
      (s.entryLedger?.operations.filter(
        (o) =>
          o.type === "reimbursement" &&
          o.period === period &&
          !o.cancelled &&
          (paid?.get(o.id) ?? 0) < o.amountCents,
      ).length ?? 0) +
      a.filter(
        (x) => x.legacyKind === "reimbursement" && x.status !== "received",
      ).length;
  const status = combinedInvoiceStatus(
    s.entryLedger,
    period,
    s.transactions
      .filter((x) => x.period === period && x.legacyKind === "credit")
      .reduce((n, x) => n + x.amountCents, 0),
    s.invoiceStatuses[period],
  );
  const attention = [
    ...(m.invoice > 0 && status !== "Paga"
      ? [{ text: "Fatura em aberto ou a confirmar", action: onInvoicePage }]
      : []),
    ...(pending
      ? [
          {
            text: pending === 1 ? "1 reembolso pendente" : `${pending} reembolsos pendentes`,
            action: onRefunds,
          },
        ]
      : []),
    ...(m.unconfirmed > 0
      ? [{ text: "Compras previstas para confirmar", action: onEntries }]
      : []),
    ...(s.pending.length
      ? [
          {
            text: s.pending.length === 1
              ? "1 pendência sem mês de referência"
              : `${s.pending.length} pendências sem mês de referência`,
            action: onInvoicePage,
          },
        ]
      : []),
  ];
  return (
    <div className="home-overview executive-dashboard">
      <div className="home-primary-grid">
        <MagicCard className="home-balance">
          <h2>Saldo projetado</h2>
          <strong
            className={m.available < 0 ? "home-negative" : "tone-positive"}
          >
            {displayMoney(m.available)}
          </strong>
          <p className="muted">
            {period} · Saldos dos registros, não do banco.
          </p>
          <div className="home-balance-bottom">
            <div>
              <span>Saldo atual registrado</span>
              <strong>{displayMoney(details.recordedCash)}</strong>
            </div>
            <div>
              <span>Margem de segurança</span>
              <strong>{displayMoney(s.settings.cushion)}</strong>
            </div>
          </div>
        </MagicCard>
        <MagicCard className="home-reserve">
          <h2>Reserva protegida</h2>
          <strong>{displayMoney(s.settings.reserve)}</strong>
          <p className="muted">
            Separada da projeção. Cofrinhos:{" "}
            <strong data-testid="goal-reserve">
              {displayMoney(details.goalReserve)}
            </strong>
          </p>
          <Button variant="ghost" onClick={onSettings}>
            Ajustar referências →
          </Button>
        </MagicCard>
        <Suspense
          fallback={
            <section className="home-panel">
              <h2>Gastos mensais</h2>
              <p>Carregando gráfico…</p>
            </section>
          }
        >
          <Chart entries={chartEntries} period={period} />
        </Suspense>
      </div>
      <div className="home-indicators">
        {[
          {
            label: "Fatura do cartão",
            value: m.invoice,
            detail: status,
            Icon: CreditCard,
            actionLabel: "Abrir fatura",
            action: onInvoicePage,
          },
          {
            label: "Despesas fora do cartão",
            value: m.cash,
            detail: `Pago ${displayMoney(details.expensePaid)} · pendente ${displayMoney(details.expensePending)}`,
            Icon: ArrowUpRight,
            actionLabel: "Conferir despesas",
            action: onEntries,
          },
          {
            label: "Entradas recebidas",
            value: m.income + m.received,
            detail:
              `Receitas previstas ${displayMoney(details.incomeExpected)}. ` +
              (s.entryLedger?.operations.some(
                (o) =>
                  o.type === "income" &&
                  o.salary &&
                  o.period === period &&
                  !o.cancelled &&
                  (paid?.get(o.id) ?? 0) > 0,
              )
                ? "Salário recebido substitui a previsão"
                : "Além da referência mensal"),
            Icon: ArrowDownLeft,
            actionLabel: "Conferir entradas",
            action: onEntries,
          },
          {
            label: "Reembolsos a receber",
            value: m.pending,
            detail: `${pending} pendentes`,
            Icon: RefreshCw,
            actionLabel: "Ver reembolsos",
            action: onRefunds,
          },
        ].map(({ label, value, detail, Icon, actionLabel, action }) => (
          <MagicCard key={label} className="home-indicator">
            <Icon aria-hidden="true" />
            <div>
              <h3>{label}</h3>
              <strong>{displayMoney(value)}</strong>
              <small>{detail}</small>
              <Button variant="ghost" onClick={action}>
                {actionLabel}
                <ChevronRight aria-hidden="true" />
              </Button>
            </div>
          </MagicCard>
        ))}
      </div>
      <div className="home-middle-grid">
        <MagicCard className="home-panel">
          <h2>Comprometimento do orçamento</h2>
          <div className="budget-amount">
            <strong>{displayMoney(m.commitment)}</strong>
            <span>
              {hidden ? "Percentual oculto" : m.revenue
                ? `${Math.round((m.commitment / m.revenue) * 100)}%`
                : "Sem referência"}
            </span>
          </div>
          {!hidden && <ProgressBar
            aria-label="Comprometimento do orçamento"
            value={
              m.revenue ? Math.min(100, (m.commitment / m.revenue) * 100) : 0
            }
          /> }
          <p className="muted">
            Obrigações e margem. A reserva não participa deste cálculo.
          </p>
        </MagicCard>
        <MagicCard className="home-panel home-attention">
          <h2>Atenção do mês</h2>
          {attention.length ? (
            <ul>
              {attention.map((x) => (
                <li key={x.text}>
                  <Button variant="ghost" onClick={x.action}>
                    {x.text}
                    <ChevronRight aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Tudo em dia</p>
          )}
        </MagicCard>
      </div>
    </div>
  );
}
