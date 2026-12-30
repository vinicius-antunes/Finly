import { dayLabel } from "@/lib/date-labels";
import { DatePicker } from "@/components/ui/date-picker";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { PrivateInput } from "@/finance/privacy";
import { useDisplayMoney } from "@/finance/privacy";
import { MonthPicker } from "@/components/ui/month-picker";
import { useState, type FormEvent } from "react";
import { cents } from "../model";
import { balance, type Goal } from "./data";
import { move, monthly, undo } from "./rules";
/** A nota de uma correção guarda o código da movimentação original, que não diz nada para quem lê. */
const movementNote = (note: string) => note.replace(/Correção de \S+$/, "Correção");
export function Movements({
  goal,
  period,
  save,
  porquinho,
  onOpenPorquinho,
}: {
  goal: Goal;
  period: string;
  save: (g: Goal, message?: string) => Promise<void>;
  porquinho?: { id: string };
  onOpenPorquinho: (id: string) => void;
}) {
  const displayMoney = useDisplayMoney();
  const [kind, setKind] = useState("deposit"),
    [error, setError] = useState("");
  const today = new Date().toISOString().slice(0, 10);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      const f = new FormData(e.currentTarget),
        value = cents(String(f.get("value"))),
        date = String(f.get("date")),
        p = String(f.get("period"));
      if (!value || !f.has("confirmed"))
        throw Error("Valor positivo e confirmação obrigatórios");
      let next: Goal;
      if (kind === "correction") {
        const id = String(f.get("original"));
        next = move(
          undo(goal, id, date, p),
          goal.movements.find((x) => x.id === id)!.delta > 0 ? value : -value,
          date,
          p,
          "Correção de " + id,
        );
      } else
        next =
          kind === "monthly"
            ? monthly(goal, value, date, p)
            : move(
                goal,
                kind === "withdraw" ? -value : value,
                date,
                p,
                String(f.get("note")),
              );
      const amount = displayMoney(value);
      await save(
        next,
        kind === "correction"
          ? "Movimentação corrigida."
          : kind === "withdraw"
            ? `Retirada de ${amount} registrada.`
            : kind === "monthly"
              ? `Contribuição mensal de ${amount} confirmada.`
              : `Aporte de ${amount} registrado.`,
      );
      setError("");
    } catch (e) {
      setError(String(e));
    }
  }
  let running = 0;
  return (
    <section className="planning-panel" aria-labelledby="planning-cofrinho">
      <h2 id="planning-cofrinho" tabIndex={-1}>
        Cofrinho
      </h2>
      {porquinho && !balance(goal) ? <>
        <p>O dinheiro desta meta fica no porquinho. Para usar na compra, resgate de lá primeiro.</p>
        <div className="planning-actions"><button type="button" onClick={() => onOpenPorquinho(porquinho.id)}>Abrir porquinho</button></div>
      </> : <>
      <p className="muted">{displayMoney(balance(goal))} separados. Guardar aqui não conta como despesa.</p>
      <form className="planning-form" onSubmit={submit}>
        <label>
          Operação
          <select
            aria-label="Operação"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            <option value="deposit">Guardar dinheiro</option>
            <option value="withdraw">Retirar dinheiro</option>
            <option value="monthly">Confirmar aporte do mês</option>
            <option value="correction">Corrigir movimentação</option>
          </select>
        </label>
        <label>
          Valor
          <PrivateInput currency
            name="value"
            inputMode="decimal"
            required
            defaultValue={goal.monthly / 100}
          />
        </label>
        <label>
          Data
          <DatePicker aria-label="Data" name="date" defaultValue={today} required />
        </label>
        <label>
          Mês de referência
          <MonthPicker
            type="month"
            name="period"
            defaultValue={period}
            required
          />
        </label>
        {kind === "correction" && (
          <label>
            Movimentação original
            <select aria-label="Movimentação original" name="original">
              {goal.movements
                .filter(
                  (m) =>
                    !m.purchase &&
                    !m.reversalOf &&
                    !m.porquinhoId &&
                    !goal.movements.some((x) => x.reversalOf === m.id),
                )
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {[dayLabel(m.date), m.note && movementNote(m.note), displayMoney(m.delta)].filter(Boolean).join(" · ")}
                  </option>
                ))}
            </select>
          </label>
        )}
        <label>
          Observação
          <input name="note" maxLength={400} />
        </label>
        <label>
          <input type="checkbox" name="confirmed" required />
          {kind === "withdraw" ? "Já retirei esse dinheiro" : kind === "correction" ? "Confirmo a correção" : "Já separei esse dinheiro"}
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="planning-actions">
          <button type="submit">Confirmar</button>
        </div>
      </form>
      </>}
      <h3>Histórico</h3>
      {goal.movements.length ? (
        <ul className="planning-history">
          {goal.movements.map((m) => {
            running += m.delta;
            return { m, after: running };
          }).reverse().map(({ m, after }) => (
            <li key={m.id}>
              <span><strong>{m.reversalOf ? "Ajuste" : m.delta > 0 ? "Aporte" : "Retirada"}</strong>
                <small>{dayLabel(m.date)}{m.note && ` · ${movementNote(m.note)}`}</small></span>
              <span><strong>{m.delta > 0 ? "+" : ""}{displayMoney(m.delta)}</strong><small>Saldo {displayMoney(after)}</small></span>
              {!m.purchase && !m.reversalOf && !m.porquinhoId && !goal.movements.some((x) => x.reversalOf === m.id) &&
                <button onClick={async () => {
                  try {
                    if (await confirmDialog({ title: "Desfazer esta movimentação?", description: "Será criado um lançamento de estorno, preservando o histórico.", confirmLabel: "Desfazer" }))
                      await save(undo(goal, m.id, today, period), "Movimentação desfeita com estorno.");
                  } catch (e) { setError(String(e)); }
                }}>Desfazer</button>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="planning-empty">Nenhum aporte ou retirada registrado.</p>
      )}
    </section>
  );
}
