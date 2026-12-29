// Escolha da cor do cartão: "Automática" (sem cor gravada) e as cores prontas.
import { useSlidingSelection } from "@/hooks/use-sliding-selection";
import { useId } from "react";
import { CARD_COLORS, type CardColor } from "../entry-system/credit/colors";
import "./cards.css";

export function CardColorPicker({ value, onChange, autoTint }: {
  value?: CardColor;
  onChange: (color: CardColor | undefined) => void;
  /** Cor que a opção "Automática" mostra para este cartão. */
  autoTint: string;
}) {
  const name = useId();
  const slide = useSlidingSelection("ring");
  const options = [{ id: undefined, label: "Automática", hex: autoTint }, ...CARD_COLORS];
  return (
    <fieldset className="card-colors entry-wide">
      <legend>Cor do cartão</legend>
      <div ref={slide}>
        {options.map((o) => (
          <label key={o.id ?? "auto"} className="card-color" title={o.label}>
            <input
              type="radio"
              name={name}
              checked={value === o.id}
              onChange={() => onChange(o.id)}
            />
            <span className={"card-color-swatch" + (o.id ? "" : " is-auto")} style={{ background: o.hex }} aria-hidden="true" />
            <span className="card-color-label">{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
