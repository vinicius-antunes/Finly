// Editar um cartão pela tela Cartões: os mesmos campos de Gerenciar cartões, mais a cor.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FinancialCommit } from "@/finance/persistence/runtime";
import type { State } from "../model";
import type { Card } from "../entry-system/contracts";
import { configureCard } from "../entry-system/credit/dates";
import { EntryDialog } from "../entry-system/ui/EntryDialog";
import { decimal, FormField, MoneyInput, parseMoney } from "../entry-system/ui/fields";
import { CardColorPicker } from "./CardColorPicker";
import { cardTint } from "./CardStrip";

export function CardEditDialog({ state, card, onCommit, onClose }: {
  state: State;
  card: Card;
  onCommit: FinancialCommit;
  onClose: () => void;
}) {
  const [name, setName] = useState(card.name);
  const [close, setClose] = useState(String(card.closingDay ?? ""));
  const [due, setDue] = useState(String(card.dueDay ?? ""));
  const [rule, setRule] = useState(card.onClosingDay);
  const [limit, setLimit] = useState(card.limitCents === undefined ? "" : decimal(card.limitCents));
  const [color, setColor] = useState(card.color);
  const [error, setError] = useState("");
  const dirty = name !== card.name || close !== String(card.closingDay ?? "") || due !== String(card.dueDay ?? "") ||
    rule !== card.onClosingDay || limit !== (card.limitCents === undefined ? "" : decimal(card.limitCents)) || color !== card.color;
  async function save() {
    if (!name.trim()) { setError("Informe o nome do cartão."); return; }
    try {
      const next: Card = {
        ...card, name: name.trim(),
        closingDay: close ? Number(close) : undefined,
        dueDay: due ? Number(due) : undefined,
        onClosingDay: rule,
        limitCents: limit ? parseMoney(limit) : undefined,
      };
      if (color) next.color = color; else delete next.color;
      const entryLedger = configureCard(state.entryLedger!, next);
      if (!await onCommit({ ...state, entryLedger }))
        throw Error("Não foi possível salvar. Os dados foram preservados.");
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Confira os dados.");
    }
  }
  return (
    <EntryDialog title="Editar cartão" closeLabel="Fechar edição do cartão"
      description="Fechamento e vencimento novos valem para as próximas compras; faturas já lançadas não mudam."
      onClose={onClose} dirty={dirty}>
      <div className="entry-body">
        <div className="entry-grid">
          <FormField label="Nome do cartão">
            {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} />}
          </FormField>
          <FormField label="Limite de crédito (opcional)">
            {(p) => <MoneyInput {...p} aria-label="Limite de crédito (opcional)" value={limit} onChange={setLimit} />}
          </FormField>
          <FormField label="Dia do fechamento">
            {(p) => <Input {...p} type="number" min={1} max={31} value={close} onChange={(e) => setClose(e.target.value)} />}
          </FormField>
          <FormField label="Dia do vencimento">
            {(p) => <Input {...p} type="number" min={1} max={31} value={due} onChange={(e) => setDue(e.target.value)} />}
          </FormField>
          <FormField label="Compra no fechamento">
            {(p) => (
              <select {...p} value={rule ?? ""} onChange={(e) => setRule((e.target.value || undefined) as Card["onClosingDay"])}>
                <option value="">A configurar</option>
                <option value="next">Próxima fatura</option>
                <option value="current">Fatura atual</option>
              </select>
            )}
          </FormField>
          <CardColorPicker value={color} onChange={setColor} autoTint={cardTint(card.id)} />
        </div>
        {error && <p role="alert" className="warning-banner">{error}</p>}
      </div>
      <footer className="entry-footer">
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button onClick={() => void save()}>Salvar cartão</Button>
      </footer>
    </EntryDialog>
  );
}
