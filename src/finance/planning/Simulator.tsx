import { monthLabel } from "@/lib/date-labels";
import type { FinancialCommit } from "@/finance/persistence/runtime";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { PrivateInput } from "@/finance/privacy";
import { useDisplayMoney } from "@/finance/privacy";
import { MonthPicker } from "@/components/ui/month-picker";
import { useState, lazy, Suspense } from "react";
import { cents, type State } from "../model";
import { balance, type Goal } from "./data";
import { simulate, purchase } from "./rules";
const Impact = lazy(() =>
  import("./SimulationChart").then((m) => ({ default: m.SimulationChart })),
);
const modes: Record<string, string> = { cash: "À vista", credit: "Parcelado", down: "Entrada + parcelas" };
export function Simulator({
  state,
  goal,
  period,
  commit,
}: {
  state: State;
  goal: Goal;
  period: string;
  commit: FinancialCommit;
}) {
  const displayMoney = useDisplayMoney();
  const [mode, setMode] = useState("credit"),
    [price, setPrice] = useState(String(goal.target / 100)),
    [parts, setParts] = useState(10),
    [rate, setRate] = useState("0"),
    [down, setDown] = useState("0"),
    [first, setFirst] = useState(period),
    [create, setCreate] = useState(false),
    [error, setError] = useState("");
  let result: ReturnType<typeof simulate> | null = null;
  const v = {
    price: 0,
    down: 0,
    parts: mode === "cash" ? 1 : parts,
    rate: Number(rate.replace(",", ".")),
    period: first,
    cash: mode === "cash",
  };
  try {
    v.price = cents(price);
    v.down =
      mode === "cash"
        ? Math.min(balance(goal), v.price)
        : mode === "down"
          ? cents(down)
          : 0;
    result = simulate(state, goal, v);
  } catch {}
  async function finish() {
    try {
      if (!result) throw Error("Confira a simulação");
      if (
        !(await confirmDialog({
          title: `Confirmar compra ${mode === "cash" ? "à vista" : mode === "down" ? "com entrada" : "parcelada"} de ${displayMoney(result.total)}?`,
          description: `Usar ${displayMoney(v.down)} do cofrinho; restarão ${displayMoney(balance(goal) - v.down)}. ${create ? "Criar lançamentos conforme autorização marcada." : "Sem lançamentos: a projeção não incluirá esta compra."}`,
          confirmLabel: "Confirmar compra",
        }))
      )
        return;
      await commit(
        purchase(state, goal, v, create, new Date().toISOString().slice(0, 10)),
      );
    } catch (e) {
      setError(String(e));
    }
  }
  return (
    <section
      className="planning-simulator planning-panel"
      aria-labelledby="planning-simulacoes"
    >
      <h2 id="planning-simulacoes" tabIndex={-1}>
        Simular compra
      </h2>
      <p className="muted">É só uma conta: nada é lançado até você confirmar a compra.</p>
      <div className="planning-form">
        <label>
          Modalidade
          <select
            aria-label="Modalidade"
            value={mode}
            onChange={(e) => setMode(e.target.value)}
          >
            <option value="cash">À vista</option>
            <option value="credit">Parcelado</option>
            <option value="down">Entrada + parcelas</option>
          </select>
        </label>
        <label>
          Preço total no cartão
          <PrivateInput currency
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            inputMode="decimal"
          />
        </label>
        {mode !== "cash" && (
          <>
            <label>
              Número de parcelas
              <input
                type="number"
                min="1"
                max="120"
                value={parts}
                onChange={(e) => setParts(Number(e.target.value))}
              />
            </label>
            <label>
              Juros simples mensais (%)
              <input
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                inputMode="decimal"
              />
            </label>
          </>
        )}
        {mode === "down" && (
          <label>
            Entrada reservada
            <PrivateInput currency
              value={down}
              onChange={(e) => setDown(e.target.value)}
              inputMode="decimal"
            />
          </label>
        )}
        <label>
          Primeiro mês de referência
          <MonthPicker
            type="month"
            value={first}
            onChange={(e) => setFirst(e.target.value)}
          />
        </label>
      </div>
      <div
        className="planning-table"
        role="region"
        aria-label="Alternativas de compra"
        tabIndex={0}
      >
        <table aria-label="Comparação das modalidades">
          <thead>
            <tr>
              <th>Modalidade</th>
              <th>Total</th>
              <th>Entrada</th>
              <th>Parcela</th>
              <th>Juros</th>
            </tr>
          </thead>
          <tbody>
            {["cash", "credit", "down"].map((k) => {
              try {
                const r = simulate(state, goal, {
                  ...v,
                  cash: k === "cash",
                  parts: k === "cash" ? 1 : parts,
                  down:
                    k === "cash"
                      ? Math.min(balance(goal), v.price)
                      : k === "down"
                        ? cents(down)
                        : 0,
                });
                return (
                  <tr key={k}>
                    <td>
                      {modes[k]}
                    </td>
                    <td>{displayMoney(r.total)}</td>
                    <td>
                      {displayMoney(
                        k === "cash"
                          ? Math.min(balance(goal), v.price)
                          : k === "down"
                            ? cents(down)
                            : 0,
                      )}
                    </td>
                    <td>{displayMoney(r.per)}</td>
                    <td>{displayMoney(r.interest)}</td>
                  </tr>
                );
              } catch {
                return (
                  <tr key={k}>
                    <td>{modes[k]}</td>
                    <td colSpan={4}>Confira os parâmetros</td>
                  </tr>
                );
              }
            })}
          </tbody>
        </table>
      </div>
      {result ? (
        <>
          <p role="status" className="planning-result">
            <strong>{mode === "cash" ? displayMoney(result.total) : `${parts}x de ${displayMoney(result.per)}`}</strong>
            <span className="muted">Total {displayMoney(result.total)}{v.down > 0 && ` · entrada ${displayMoney(v.down)}`}{result.interest > 0 && ` · juros ${displayMoney(result.interest)}`}</span>
          </p>
          {mode !== "cash" && <p className="muted">Juros simples, sem CET. Cada parcela é arredondada para cima.</p>}
          <h3>Efeito no seu mês</h3>
          <Suspense fallback={<p>Carregando impacto…</p>}>
            <Impact data={result.impact} />
          </Suspense>
          <details className="planning-months"><summary>Ver mês a mês</summary>
          <p className="muted">O teto compara a fatura do mês, já com esta compra, com o limite das Referências financeiras.</p>
          <div
            className="planning-table"
            role="region"
            aria-label="Impacto no orçamento por mês"
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  <th>Mês</th>
                  <th>Já comprometido</th>
                  <th>Esta compra</th>
                  <th>Sobra estimada</th>
                  <th>Teto do cartão</th>
                </tr>
              </thead>
              <tbody>
                {result.impact.map((x) => (
                  <tr key={x.period}>
                    <td>{monthLabel(x.period)}</td>
                    <td>{displayMoney(x.existing)}</td>
                    <td>{displayMoney(x.hypothetical)}</td>
                    <td>{displayMoney(x.free)}</td>
                    <td>{x.capExceeded ? "Acima" : "Dentro"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </details>
          <label className="planning-check">
            <input
              type="checkbox"
              checked={create}
              onChange={(e) => setCreate(e.target.checked)}
            />
            Criar também os lançamentos desta compra
          </label>
          <button
            onClick={finish}
            disabled={
              goal.purchaseIds !== undefined ||
              ["purchased", "cancelled", "archived"].includes(goal.status)
            }
          >
            Já fiz esta compra
          </button>
        </>
      ) : (
        <p role="alert">Informe valores válidos para simular.</p>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
