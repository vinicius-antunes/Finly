import { DatePicker } from "@/components/ui/date-picker";
import { PrivateInput } from "@/finance/privacy";
import { useState, type FormEvent } from "react";
import { cents } from "../model";
import { move } from "./rules";
import type { Goal } from "./data";
export function GoalForm({
  goal,
  period,
  save,
  cancel,
}: {
  goal?: Goal;
  period: string;
  save: (g: Goal) => Promise<void>;
  cancel: () => void;
}) {
  const [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      const f = new FormData(e.currentTarget),
        text = (k: string) => String(f.get(k) ?? ""),
        initial = goal ? 0 : cents(text("initial") || "0");
      if (initial && !f.has("separated"))
        throw Error("Confirme que o dinheiro inicial já está separado");
      const g: Goal = {
        ...(goal ?? {
          id: crypto.randomUUID(),
          status: "active",
          movements: [],
          months: {},
        }),
        name: text("name").trim(),
        category: text("category"),
        target: cents(text("target")),
        monthly: cents(text("monthly") || "0"),
        deadline: text("deadline"),
        note: text("note"),
      };
      if (!g.name || !g.target)
        throw Error("Nome e meta positiva obrigatórios");
      await save(
        initial
          ? move(
              g,
              initial,
              new Date().toISOString().slice(0, 10),
              period,
              "Aporte inicial confirmado",
            )
          : g,
      );
    } catch (e) {
      setError(String(e));
    }
  }
  return (
    <form className="planning-form" onSubmit={submit}>
      <h2 id="planning-formulario" tabIndex={-1}>
        {goal ? "Editar planejamento" : "Novo planejamento"}
      </h2>
      <label>
        Nome do objetivo
        <input name="name" required maxLength={100} defaultValue={goal?.name} />
      </label>
      <label>
        Categoria
        <input
          aria-label="Categoria"
          name="category"
          list="goal-categories"
          defaultValue={goal?.category ?? "Eletrônicos"}
        />
        <datalist id="goal-categories">
          {["Eletrônicos", "Viagem", "Veículo", "Estudos", "Casa", "Lazer"].map(
            (x) => (
              <option key={x}>{x}</option>
            ),
          )}
        </datalist>
      </label>
      <label>
        Preço estimado
        <PrivateInput currency
          name="target"
          inputMode="decimal"
          required
          defaultValue={goal ? goal.target / 100 : ""}
        />
      </label>
      <label>
        Contribuição mensal
        <PrivateInput currency
          name="monthly"
          inputMode="decimal"
          defaultValue={(goal?.monthly ?? 0) / 100}
        />
      </label>
      {!goal && (
        <>
          <label>
            Valor inicial
            <PrivateInput currency name="initial" inputMode="decimal" defaultValue="0" />
          </label>
          <label>
            <input name="separated" type="checkbox" />O dinheiro inicial já foi
            separado
          </label>
        </>
      )}
      <label>
        Data desejada
        <DatePicker aria-label="Data desejada" name="deadline" defaultValue={goal?.deadline} />
      </label>
      <label>
        Observações
        <textarea name="note" maxLength={400} defaultValue={goal?.note} />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="planning-actions">
        <button type="button" onClick={cancel}>
          Cancelar
        </button>
        <button type="submit">Salvar planejamento</button>
      </div>
    </form>
  );
}
