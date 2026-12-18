import { monthLabel } from "@/lib/date-labels";
import type { FinancialCommit } from "@/finance/persistence/runtime";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { PrivateInput } from "@/finance/privacy";
import { useDisplayMoney } from "@/finance/privacy";
import { MonthPicker } from "@/components/ui/month-picker";
import { useState, lazy, Suspense } from "react";
import { cents, type State } from "../model";
import { balance, type Goal } from "./data";
import { simulate, purchase, forecast } from "./rules";
const Impact = lazy(() =>
  import("./SimulationChart").then((m) => ({ default: m.SimulationChart })),
);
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
      <p>
        Simulação não grava lançamentos nem garante disponibilidade bancária.
      </p>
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
      <p>
        À vista: reservado {displayMoney(balance(goal))} · falta{" "}
        {displayMoney(Math.max(0, v.price - balance(goal)))} · contribuição{" "}
        {displayMoney(goal.monthly)} · prazo{" "}
        {forecast({ ...goal, target: v.price || goal.target }, period).months ??
          "indefinido"}{" "}
        meses. Informe um preço menor para simular desconto.
      </p>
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
              <th>Juros e arredondamento</th>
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
                      {k === "cash"
                        ? "À vista"
                        : k === "credit"
                          ? "Parcelado"
                          : "Entrada + parcelas"}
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
                    <td>{k}</td>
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
          <p role="status">
            Total {displayMoney(result.total)} · entrada {displayMoney(v.down)} · parcela{" "}
            {displayMoney(result.per)} · juros/arredondamento {displayMoney(result.interest)}
          </p>
          <p>
            Parcelas iguais, arredondadas para cima em centavos. Juros simples
            mensais sobre o principal, sem CET. Teto compara todas as compras do
            cartão já registradas.
          </p>
          <Suspense fallback={<p>Carregando impacto…</p>}>
            <Impact data={result.impact} />
          </Suspense>
          <p>
            Gráfico: primeiros 12 meses de referência. Tabela: todas as parcelas
            simuladas.
          </p>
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
                  <th>Compromissos existentes</th>
                  <th>Hipótese</th>
                  <th>Livre estimado</th>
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
          <label>
            <input
              type="checkbox"
              checked={create}
              onChange={(e) => setCreate(e.target.checked)}
            />
            Autorizo separadamente criar os lançamentos financeiros desta compra
          </label>
          <button
            onClick={finish}
            disabled={
              goal.purchaseIds !== undefined ||
              ["purchased", "cancelled", "archived"].includes(goal.status)
            }
          >
            Compra realizada
          </button>
        </>
      ) : (
        <p role="alert">Informe valores válidos para simular.</p>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
