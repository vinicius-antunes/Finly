import { useSlidingSelection } from "@/hooks/use-sliding-selection";
import { monthLabel } from "@/lib/date-labels";
import type { FinancialCommit } from "@/finance/persistence/runtime";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { goalAllocation, goalProgress, linkedPorquinhos, linkedSavings } from "../porquinho/integrations";
import { useDisplayMoney, usePrivacy } from "@/finance/privacy";
import { Fragment, useEffect, useState } from "react";
import { ProgressBar } from "@/components/tremor/ProgressBar";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { type State } from "../model";
import { balance, type Goal } from "./data";
import { planningTotals, forecast } from "./rules";
import { GoalForm } from "./GoalForm";
import { Movements } from "./Movements";
import { Simulator } from "./Simulator";
import { SpendingProjection } from "./SpendingProjection";
import "./planning.css";

type PlanningSection =
  "metas" | "objetivo" | "formulario" | "cofrinho" | "mensal" | "simulacoes";

const planningTabs = [
  ["goals", "Metas", "Junte dinheiro para algo que você quer, como um celular ou uma viagem."],
  ["projection", "Projeção de gastos", "Veja quanto seus gastos de hoje somam com o tempo. É só consulta: nada é criado nem alterado."],
] as const;
type PlanningTab = (typeof planningTabs)[number][0];

const statuses = {
  active: "Em andamento",
  paused: "Pausado",
  purchased: "Compra realizada",
  cancelled: "Cancelado",
  archived: "Arquivado",
};
function displayValue(value: string | number) {
  if (typeof value === "number") return value;
  const groups = value.split(".");
  return groups.map((group, index) => (
    <Fragment key={index}>
      {index > 0 && <wbr />}
      {group}
      {index < groups.length - 1 && "."}
    </Fragment>
  ));
}

function formatDate(date: string) {
  return date.split("-").reverse().join("/");
}

export function PlanningPage({
  state,
  period,
  commit,
  onOpenOperation,
  onOpenPorquinho,
  onBringGoal,
  onNotice,
}: {
  state: State;
  period: string;
  commit: FinancialCommit;
  onOpenOperation: (id: string) => void;
  onOpenPorquinho: (id: string) => void;
  onBringGoal: (goalId: string) => void;
  onNotice?: (message: string) => void;
}) {
  const { hidden } = usePrivacy();
  const displayMoney = useDisplayMoney();
  const slide = useSlidingSelection("line");
  const [selected, setSelected] = useState<string | null>(null),
    [form, setForm] = useState(false),
    [editing, setEditing] = useState(false),
    [filter, setFilter] = useState("active"),
    [error, setError] = useState(""),
    [tab, setTab] = useState<PlanningTab>("goals"),
    [destination, setDestination] = useState<PlanningSection | null>(null);
  const goals = state.planning?.goals ?? [],
    g = goals.find((x) => x.id === selected),
    totals = planningTotals(state, period);
  const visibleGoals = goals.filter(
    (goal) => filter === "all" || goal.status === filter,
  );

  useEffect(() => {
    if (!destination) return;
    document.getElementById(`planning-${destination}`)?.focus();
    setDestination(null);
  }, [destination]);

  function openGoal(id: string, section: PlanningSection) {
    setError("");
    setSelected(id);
    setDestination(section);
  }
  function linkedPurchase(goal: Goal) {
    if (!goal.ledgerPurchaseId) return null;
    const ledger = state.entryLedger;
    const purchase = ledger?.purchases.find(
      (p) => p.id === goal.ledgerPurchaseId,
    );
    const operationId =
      purchase?.installmentIds[0] ?? purchase?.downPaymentEntryId;
    const operation = ledger?.operations.find((o) => o.id === operationId);
    if (!operation) return null;
    return (
      <p className="planning-purchase">
        Compra vinculada:{" "}
        <button type="button" onClick={() => onOpenOperation(operation.id)}>
          {operation.description}
        </button>
      </p>
    );
  }
  async function save(goal: Goal, message?: string) {
    const created = !goals.some((x) => x.id === goal.id);
    if (
      !await commit({
        ...state,
        planning: {
          version: 1,
          goals: goals.some((x) => x.id === goal.id)
            ? goals.map((x) => (x.id === goal.id ? goal : x))
            : [...goals, goal],
        },
      })
    )
      throw Error("Não foi possível salvar. Dados preservados.");
    onNotice?.(
      message ??
        (created
          ? "Meta criada."
          : form || editing
            ? "Meta atualizada."
            : "Planejamento atualizado."),
    );
    setForm(false);
    setEditing(false);
    if (form || editing) setDestination(g ? "objetivo" : "metas");
  }
  // Inside a goal or the form, "Voltar" and "Cancelar" lead back to the tabs.
  const tabs = !g && !form && !editing && (
    <div className="planning-tabs">
      <div
        ref={slide}
        role="tablist"
        aria-label="Planejamentos"
        className="planning-views"
        onKeyDown={(event) => {
          if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
          event.preventDefault();
          const next = tab === "goals" ? "projection" : "goals";
          setTab(next);
          document.getElementById(`planning-tab-${next}`)?.focus();
        }}
      >
        {planningTabs.map(([id, name]) => (
          <button
            type="button"
            key={id}
            role="tab"
            id={`planning-tab-${id}`}
            aria-controls={tab === id ? "planning-tab-panel" : undefined}
            aria-selected={tab === id}
            tabIndex={tab === id ? 0 : -1}
            onClick={() => setTab(id)}
          >
            {name}
          </button>
        ))}
      </div>
      <p className="muted">{planningTabs.find(([id]) => id === tab)![2]}</p>
    </div>
  );
  const panel = tabs ? { role: "tabpanel", id: "planning-tab-panel", "aria-labelledby": `planning-tab-${tab}` } : {};
  if (tabs && tab === "projection")
    return (
      <div className="planning-page">
        {tabs}
        <div {...panel}><SpendingProjection state={state} /></div>
      </div>
    );
  return (
    <div className="planning-page">
      {tabs}
      <div className="planning-content" {...panel}>
      <dl className="planning-summary" aria-label="Resumo dos planejamentos">
        {[
          [
            "Objetivos ativos",
            goals.filter((x) => x.status === "active").length,
          ],
          ["Total reservado", displayMoney(totals.reserved + totals.linked)],
          [
            "Falta nas metas ativas",
            displayMoney(
              goals
                .filter((x) => x.status === "active")
                .reduce((n, g) => n + Math.max(0, g.target - Number(goalProgress(state, g))), 0),
            ),
          ],
          ["Contribuições planejadas", displayMoney(totals.planned)],
        ].map(([name, value]) => (
          <div key={name} className="planning-stat">
            <dt>{name}</dt>
            <dd>{displayValue(value)}</dd>
          </div>
        ))}
      </dl>
      <details className="planning-availability">
        <summary>
          Disponibilidade livre estimada <strong>{displayMoney(totals.free)}</strong>
        </summary>
        <p>
          Saldo projetado original: {displayMoney(totals.free + totals.allocation)} ·
          alocação líquida em {monthLabel(period)}: {displayMoney(totals.allocation)}.
        </p>
        <p className="muted">
          A estimativa de planejamento difere do saldo bancário. A reserva
          protegida exige liberação explícita. O cálculo desconta os saldos
          históricos uma única vez.
        </p>
      </details>
      {error && <p role="alert">{error}</p>}
      {form || editing ? (
        <GoalForm
          goal={editing ? g : undefined}
          period={period}
          save={save}
          cancel={() => {
            setForm(false);
            setEditing(false);
            setDestination(g ? "objetivo" : "metas");
          }}
        />
      ) : g ? (
        <>
          <nav
            className="planning-sections"
            aria-label="Seções de Planejamentos"
          >
            <button
              onClick={() => {
                setError("");
                setSelected(null);
                setDestination("metas");
              }}
            >
              Voltar aos planejamentos
            </button>
            <button onClick={() => setDestination("cofrinho")}>Cofrinho</button>
            <button onClick={() => setDestination("mensal")}>
              Plano mensal
            </button>
            <button onClick={() => setDestination("simulacoes")}>
              Simulações
            </button>
          </nav>
          <section className="planning-panel">
            <h2 id="planning-objetivo" tabIndex={-1}>
              {g.name}
            </h2>
            {g.note && <p>{g.note}</p>}
            <dl className="planning-facts">
              <div>
                <dt>Valor da meta</dt>
                <dd>{displayMoney(g.target)}</dd>
              </div>
              <div>
                <dt>Data desejada</dt>
                <dd>
                  {g.deadline ? formatDate(g.deadline) : "Sem prazo definido"}
                </dd>
              </div>
            </dl>
            {linkedPurchase(g)}
            <div className="planning-actions">
              <button
                onClick={() => {
                  setEditing(true);
                  setDestination("formulario");
                }}
              >
                Editar planejamento
              </button>
              <label>
                Situação do objetivo
                <select
                  aria-label="Situação do objetivo"
                  value={g.status}
                  onChange={async (e) => {
                    try {
                      if (
                        g.purchaseIds !== undefined &&
                        e.target.value !== "archived"
                      )
                        throw Error("Compra concluída mantém seu histórico");
                      const status = e.target.value as Goal["status"];
                      if (
                        await confirmDialog({
                          title: "Alterar situação?",
                          description: "Os valores permanecem reservados. Para liberar, registre uma retirada explícita.",
                          confirmLabel: "Alterar situação",
                        })
                      )
                        await save({ ...g, status });
                    } catch (e) {
                      setError(String(e));
                    }
                  }}
                >
                  {Object.entries(statuses)
                    .filter(([k]) =>
                      g.purchaseIds !== undefined
                        ? ["purchased", "archived"].includes(k)
                        : k !== "purchased",
                    )
                    .map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                </select>
              </label>
            </div>
          </section>
          <section className="planning-panel" aria-labelledby="planning-mensal">
            <h2 id="planning-mensal" tabIndex={-1}>
              Plano mensal
            </h2>
            <dl className="planning-facts">
              <div>
                <dt>Contribuição de {monthLabel(period)}</dt>
                <dd>{displayMoney(g.monthly)}</dd>
              </div>
              <div>
                <dt>Situação da contribuição</dt>
                <dd>
                  {g.months[period]
                    ? {
                        confirmed: "Confirmada",
                        deferred: "Adiada",
                        skipped: "Ignorada",
                      }[g.months[period].status]
                    : "Aguardando confirmação"}
                </dd>
              </div>
            </dl>
            <p className="muted">
              Ao pausar ou arquivar, o valor permanece reservado.
            </p>
            {g.status === "active" && !g.months[period] && (
              <div className="planning-actions">
                {["deferred", "skipped"].map((status, i) => (
                  <button
                    key={status}
                    onClick={async () => {
                      try {
                        await save({
                          ...g,
                          months: {
                            ...g.months,
                            [period]: {
                              status: status as "deferred" | "skipped",
                            },
                          },
                        });
                      } catch (e) {
                        setError(String(e));
                      }
                    }}
                  >
                    {i ? "Ignorar neste mês" : "Adiar contribuição"}
                  </button>
                ))}
              </div>
            )}
          </section>
          <Movements key={g.id} goal={g} period={period} save={save} porquinho={linkedPorquinhos(state, g.id)[0]} onOpenPorquinho={onOpenPorquinho} />
          <Simulator
            key={g.id + "sim"}
            goal={g}
            state={state}
            period={period}
            commit={commit}
          />
        </>
      ) : (
        <>
          <div className="planning-toolbar">
            <h2 id="planning-metas" tabIndex={-1}>
              Metas
            </h2>
            <button
              className="planning-primary"
              onClick={() => {
                setForm(true);
                setDestination("formulario");
              }}
            >
              Novo planejamento
            </button>
            <label>
              Mostrar objetivos
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="active">Ativos</option>
                <option value="all">Todos, incluindo históricos</option>
                {Object.entries(statuses)
                  .filter(([k]) => k !== "active")
                  .map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
              </select>
            </label>
          </div>
          <div className="planning-goals">
            {visibleGoals.map((g) => {
              const reserved = balance(g) + linkedSavings(state, g.id),
                linked = linkedPorquinhos(state, g.id)[0],
                allocated = goalAllocation(state, g.id) - linkedSavings(state, g.id),
                progress = Number(goalProgress(state, g)),
                remaining = Math.max(0, g.target - progress),
                f = forecast(g, period, linked ? progress : undefined);
              return (
                <article className="planning-goal" key={g.id}>
                  <header className="planning-goal-heading">
                    <span>{g.category}</span>
                    <span>
                      {g.status === "active" && !remaining
                        ? "Meta atingida"
                        : statuses[g.status]}
                    </span>
                  </header>
                  <h3>{g.name}</h3>
                  <div className="planning-reserved">
                    <strong>{displayValue(displayMoney(reserved))}</strong>
                    <span>{linked ? "No porquinho · Meta de " : allocated ? "No cofrinho · Meta de " : "reservados de "}{displayValue(displayMoney(g.target))}</span>
                  </div>
                  {allocated > 0 && <p className="muted">Destinado no Porquinho {displayMoney(allocated)}</p>}
                  {!hidden && <ProgressBar
                    value={Math.min(100, (progress / g.target) * 100)}
                    aria-label={`Progresso de ${g.name}`}
                  />}
                  <p>
                    {hidden ? "Percentual oculto" : `${Math.round((progress / g.target) * 100)}%`} · falta{" "}
                    {displayMoney(remaining)}
                  </p>
                  {/* P3: aporte, prazo e previsão numa linha só. */}
                  <p className="muted planning-goal-plan">
                    {displayMoney(g.monthly)}/mês ·{" "}
                    {g.deadline ? "prazo " + formatDate(g.deadline) : "sem prazo"} · previsão{" "}
                    {f.months === null
                      ? "a definir (informe o aporte mensal)"
                      : f.months === 0
                        ? "meta atingida"
                        : `${monthLabel(f.period ?? "")} (${f.months} ${f.months === 1 ? "mês" : "meses"})`}
                  </p>
                  {linkedPurchase(g)}
                  <div className="planning-actions">
                    {linked ? <button onClick={() => onOpenPorquinho(linked.id)}>Abrir porquinho</button> : <>
                      {["active", "paused"].includes(g.status) && <button onClick={() => onBringGoal(g.id)}>Levar para um porquinho</button>}
                      <button onClick={() => openGoal(g.id, "cofrinho")}>
                        Gerenciar cofrinho
                      </button>
                    </>}
                    <details>
                      <summary>Mais ações</summary>
                      <button
                        onClick={() => {
                          setSelected(g.id);
                          setEditing(true);
                          setDestination("formulario");
                        }}
                      >
                        Editar objetivo
                      </button>
                      <button onClick={() => openGoal(g.id, "simulacoes")}>
                        Simular compra
                      </button>
                      {linked && <button onClick={() => openGoal(g.id, "cofrinho")}>Ver histórico da meta</button>}
                    </details>
                  </div>
                </article>
              );
            })}
          </div>
          {!visibleGoals.length && (
            <Empty
              className="planning-empty"
              role="status"
              heading="strong"
              title={goals.length ? "Nenhum objetivo nesse filtro" : "Nenhum planejamento"}
              description={
                goals.length
                  ? "Escolha outra situação em Mostrar objetivos."
                  : "Crie uma meta para definir o valor desejado e acompanhar seus aportes."
              }
              action={!goals.length && (
                <Button variant="outline" onClick={() => { setForm(true); setDestination("formulario"); }}>
                  Criar primeira meta
                </Button>
              )}
            />
          )}
        </>
      )}
      </div>
    </div>
  );
}
