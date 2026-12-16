import { useState } from "react";
import { Button } from "@/components/ui/button";
import { MonthPicker } from "@/components/ui/month-picker";
import { useDisplayMoney } from "@/finance/privacy";
import type { State } from "../model";

export function PendingRow({
  x,
  period,
  assign,
  discard,
}: {
  x: State["pending"][number];
  period: string;
  assign: (p: string) => void;
  discard: () => void;
}) {
  const displayMoney = useDisplayMoney();
  const [p, setP] = useState(period);
  return (
    <article className="finance-actions">
      <p>
        {x.description} · {displayMoney(x.amountCents)} · {x.chargedAt} · {x.note}
      </p>
      <MonthPicker
        aria-label={"Mês de referência de " + x.description}
        type="month"
        value={p}
        onChange={(e) => setP(e.target.value)}
      />
      <Button onClick={() => assign(p)}>Atribuir à fatura</Button>
      <Button variant="outline" onClick={discard}>
        Descartar
      </Button>
    </article>
  );
}
