import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import type { State } from "../../model";
import { MASKED_MONEY, usePrivacy } from "../../privacy";
import { describe } from "../describe";
import type { Choice, Conflict } from "../merge";

const labels: Record<Choice, string> = { local: "Neste aparelho", remote: "No outro aparelho", both: "Ficar com os dois" };

/** One question for each item that changed on both devices. Nothing is saved until every one has an answer. */
export function Conflicts({ conflicts, state, disabled, onApply }: {
  conflicts: Conflict[];
  state: State;
  disabled: boolean;
  onApply: (choices: Record<string, Choice>) => void;
}) {
  const questions = useMemo(() => conflicts.map(conflict => describe(conflict, state)), [conflicts, state]);
  const { hidden } = usePrivacy();
  const shown = (line: string) => hidden ? line.replace(/-?R\$ [\d.,]+\d/g, MASKED_MONEY) : line;
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const missing = questions.filter(question => !choices[question.id]).length;
  return (
    <form className="sync-questions" onSubmit={event => {
      event.preventDefault();
      if (!missing) onApply(choices);
    }}>
      <h3>Escolha qual versão fica</h3>
      <p>Uma cópia de segurança deste aparelho é guardada antes de aplicar.</p>
      {questions.map(question => (
        <fieldset key={question.id}>
          <legend>{question.title}</legend>
          <p className="muted">{question.reason}</p>
          {question.options.map(option => (
            <label key={option}>
              <input type="radio" name={question.id} value={option} checked={choices[question.id] === option}
                onChange={() => setChoices(current => ({ ...current, [question.id]: option }))} />
              <span>
                <strong>{labels[option]}</strong>
                {option !== "both" && question[option].map((line, index) => <small key={index}>{shown(line)}</small>)}
              </span>
            </label>
          ))}
        </fieldset>
      ))}
      <div className="finance-actions">
        <Button type="submit" disabled={disabled || missing > 0}>
          {missing ? missing === 1 ? "Falta 1 escolha" : `Faltam ${missing} escolhas` : "Aplicar escolhas"}
        </Button>
      </div>
    </form>
  );
}
