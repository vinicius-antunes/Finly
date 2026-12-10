import { authorityEnabled } from "@/experimental/profile";
import type { FinancialCommit } from "@/finance/persistence/runtime";
import { DatePicker } from "@/components/ui/date-picker";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { useDisplayMoney } from "@/finance/privacy";
import type { State } from "../../model";
import { coordinatedSave, currentSnapshot } from "../../receipts/storage";
import { dateOK } from "../schema";
import type { InvoicePayment, Operation } from "../contracts";
import { recordInstallmentPayments, reverseInvoicePayment } from "../commands";
import { EntryDialog } from "./EntryDialog";
import { decimal, FormField, MoneyInput, parseMoney, today } from "./fields";

export type InstallmentPaymentAction =
  | { rows: { operation: Operation; limit: number }[] }
  | { reversal: InvoicePayment };

export function InstallmentPayments({ state, action, onCommit, onClose }: {
  state: State;
  action: InstallmentPaymentAction;
  onCommit: FinancialCommit;
  onClose: () => void;
}) {
  const ledger = state.entryLedger!;
  const rows = "rows" in action ? action.rows : [];
  const reversal = "reversal" in action ? action.reversal : undefined;
  const accounts = ledger.accounts.filter(account => !account.archived && account.type !== "credit_card");
  const [accountId, setAccountId] = useState("");
  const [date, setDate] = useState(today);
  const [advance, setAdvance] = useState(false);
  const [values, setValues] = useState(() => Object.fromEntries(rows.map(({ operation, limit }) => [
    operation.id, decimal(limit),
  ])));
  const [id] = useState(() => crypto.randomUUID());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const displayMoney = useDisplayMoney();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      if (!authorityEnabled && !navigator.locks) throw Error("Abra o Finly em um navegador atualizado para registrar pagamentos com segurança.");
      const currentDay = today();
      if (!dateOK(date) || date > currentDay) throw Error("Informe uma data efetiva até hoje.");
      const next = reversal
        ? reverseInvoicePayment(ledger, reversal, id, date, "Estorno de pagamento de parcela")
        : recordInstallmentPayments(ledger, {
          id, accountId, date, today: currentDay, advance,
          rows: rows.map(({ operation }) => ({
            operationId: operation.id,
            amountCents: parseMoney(values[operation.id]),
          })),
        });
      await coordinatedSave({ ...state, entryLedger: next }, [], currentSnapshot(state), onCommit, undefined, "installment");
      onClose();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Não foi possível registrar a movimentação.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return <EntryDialog
    title={reversal ? "Estornar pagamento" : "Registrar pagamento de parcelas"}
    description={reversal ? "O pagamento original ficará no histórico." : "Informe os valores efetivamente pagos."}
    onClose={() => { if (!saving.current) onClose(); }}
  >
    <form onSubmit={submit}>
      <div className="entry-body entry-grid">
        <FormField label={reversal ? "Data efetiva do estorno" : "Data efetiva do pagamento"}>
          {props => <DatePicker {...props} value={date} max={today()} required
            onChange={event => setDate(event.target.value)} />}
        </FormField>
        {reversal ? <p>Valor do estorno {displayMoney(reversal.amountCents)}</p> : <>
          <FormField label="Conta utilizada">
            {props => <select {...props} required value={accountId}
              onChange={event => setAccountId(event.target.value)}>
              <option value="">Selecione</option>
              {accounts.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}
            </select>}
          </FormField>
          {rows.map(({operation}) => <FormField key={operation.id}
            label={`Valor pago da parcela ${operation.installmentNumber ?? operation.period}`}>
            {props => <MoneyInput {...props} required value={values[operation.id]}
              onChange={value => setValues(previous => ({ ...previous, [operation.id]: value }))} />}
          </FormField>)}
          <label className="entry-wide"><input type="checkbox" checked={advance}
            onChange={event => setAdvance(event.target.checked)} /> Antecipação efetivada junto à instituição financeira</label>
        </>}
        {error && <p className="entry-wide field-error" role="alert">{error}</p>}
      </div>
      <footer className="entry-footer">
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button>
        <Button type="submit" disabled={busy}>{reversal ? "Confirmar estorno" : "Confirmar pagamento"}</Button>
      </footer>
    </form>
  </EntryDialog>;
}
