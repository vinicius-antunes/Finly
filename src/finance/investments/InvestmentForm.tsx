import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { EntryDialog } from "../entry-system/ui/EntryDialog";
import { today } from "../entry-system/ui/money";
import { useDisplayMoney, usePrivacy } from "../privacy";
import type { State } from "../model";
import { amount, dateLabel, Field, MoneyField, percent, PercentField, text } from "../porquinho/fields";
import { saveInvestment, type InvestmentCommand } from "./commands";
import { movementLabels } from "./labels";
import { defaultTax, informedBalance, netWithdrawal, products, type Index, type Investment, type InvestmentPosting,
  type Liquidity, type Product, type TaxRule } from "./model";

export type Action = { type: "create" } | {
  type: "edit" | "archive" | "deposit" | "withdrawal" | "statement" | "reverse";
  item: Investment;
  original?: InvestmentPosting;
};
type Props = { action: Action; state: State; snapshot: string | null; onClose: () => void; onSaved: (state: State, serialized: string) => void };
type IndexKind = Index["kind"];

const indexOptions: Record<IndexKind, string> = {
  cdi: "Percentual do CDI", selic: "Selic + taxa", ipca: "IPCA + taxa", prefixado: "Prefixado", poupanca: "Regra da poupança",
};
const defaultIndex: Record<Product, IndexKind> = {
  poupanca: "poupanca", cdb: "cdi", lci: "cdi", lca: "cdi", "tesouro-selic": "selic", "tesouro-ipca": "ipca",
  "tesouro-prefixado": "prefixado", outro: "cdi",
};

function readIndex(kind: IndexKind, form: FormData): Index {
  if (kind === "cdi") return { kind, percent: percent(form, "rate") };
  if (kind === "selic" || kind === "ipca") return { kind, spread: text(form, "rate") ? percent(form, "rate") : 0 };
  if (kind === "prefixado") return { kind, annualPercent: percent(form, "rate") };
  return { kind: "poupanca" };
}
const rateValue = (index?: Index) => !index ? "" : index.kind === "cdi" ? String(index.percent).replace(".", ",") :
  index.kind === "selic" || index.kind === "ipca" ? String(index.spread).replace(".", ",") :
  index.kind === "prefixado" ? String(index.annualPercent).replace(".", ",") : "";

export default function InvestmentForm({ action, state, snapshot, onClose, onSaved }: Props) {
  const [id] = useState(() => crypto.randomUUID());
  const [expected, setExpected] = useState(snapshot);
  const original = action.type === "create" ? undefined : action.item;
  const item = state.investments?.items.find(row => row.id === original?.id);
  const [product, setProduct] = useState<Product>(original?.product ?? "cdb");
  const [indexKind, setIndexKind] = useState<IndexKind>(original?.index.kind ?? "cdi");
  const [tax, setTax] = useState<TaxRule>(original?.tax ?? "ir-regressivo");
  const [withholding, setWithholding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const [review, setReview] = useState<{ command: InvestmentCommand; movement: InvestmentPosting }>();
  const inFlight = useRef(false);
  const money = useDisplayMoney();
  const { hidden } = usePrivacy();
  const removed = !!original && !item;
  const stale = expected !== snapshot;
  const currentDate = today();
  const lastStatement = item?.statements.at(-1)?.date ?? item?.startDate;
  const lastMovement = [item?.movements.at(-1)?.date ?? item?.startDate, lastStatement].sort().at(-1);
  const accounts = state.entryLedger?.accounts.filter(row => !row.archived && row.type !== "credit_card") ?? [];
  const titles = { create: "Novo investimento", edit: "Editar investimento",
    archive: item?.archived ? "Reativar investimento" : "Arquivar investimento",
    deposit: "Aplicar", withdrawal: "Resgatar", statement: "Registrar saldo do extrato", reverse: "Estornar movimentação" };

  async function save(command: InvestmentCommand) {
    if (inFlight.current || stale || removed) return;
    if (!expected) { setError("Não foi possível ler a versão atual dos dados."); return; }
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await saveInvestment(expected, command, state);
      onSaved(result.state, result.raw);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível gravar o investimento.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (review || stale || removed || inFlight.current) return;
    const form = new FormData(event.currentTarget);
    const date = text(form, "date");
    const note = text(form, "note") || undefined;
    try {
      if (action.type === "create" || action.type === "edit") {
        const maturity = text(form, "maturity") || undefined;
        const details = {
          name: text(form, "name"), institution: text(form, "institution"), product, index: readIndex(indexKind, form),
          liquidity: text(form, "liquidity") as Liquidity, tax, ...(maturity ? { maturityDate: maturity } : {}),
        };
        if (action.type === "create") {
          if (date > currentDate) throw Error("Informe uma data de início até hoje.");
          if (maturity && maturity <= date) throw Error("O vencimento precisa ser depois do início.");
          void save({ type: "create", item: { id, startDate: date, ...details } });
        } else {
          if (!item) throw Error("Investimento indisponível.");
          if (maturity && maturity <= item.startDate) throw Error("O vencimento precisa ser depois do início.");
          void save({ type: "edit", id: item.id, details: { maturityDate: undefined, ...details } });
        }
        return;
      }
      if (!item) throw Error("Investimento indisponível.");
      if (action.type === "archive") { void save({ type: "archive", id: item.id, archived: !item.archived }); return; }
      if (date > currentDate) throw Error("Informe uma data até hoje.");
      if (action.type === "statement") {
        void save({ type: "statement", id: item.id, statement: { id, date, balanceCents: amount(form, "amount") } });
        return;
      }
      if (action.type === "reverse" && action.original) {
        void save({ type: "reverse", id: item.id, movementId: id, reversesId: action.original.id, date, note });
        return;
      }
      if (action.type !== "deposit" && action.type !== "withdrawal") return;
      const accountId = text(form, "account");
      if (!accountId) throw Error("Selecione a conta.");
      const movement: InvestmentPosting = { id, date, kind: action.type, amountCents: amount(form, "amount"), accountId, note };
      if (!movement.amountCents) throw Error("Informe um valor maior que zero.");
      if (action.type === "withdrawal" && withholding) {
        movement.withholding = { taxCents: amount(form, "tax", 0), feeCents: amount(form, "fee", 0) };
        const net = netWithdrawal(movement);
        if (net <= 0 || net === movement.amountCents) throw Error("A retenção precisa ser maior que zero e menor que o resgate bruto.");
      }
      setError("");
      setReview({ movement, command: { type: "post", id: item.id, movement } });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  const editing = action.type === "create" || action.type === "edit";
  const moving = action.type === "deposit" || action.type === "withdrawal";
  return <EntryDialog className="pig-dialog" title={titles[action.type]} closeLabel="Fechar formulário do investimento"
    description="Registre apenas valores que você conferiu."
    onClose={() => { if (!inFlight.current) onClose(); }} dirty={dirty && !busy}>
    {(error || stale || removed) && <p role="alert" className="warning-banner">
      {removed ? "O investimento foi removido em outra aba." : stale ? "Os dados mudaram em outra aba. Seu formulário foi mantido." : error}
    </p>}
    {stale && !removed && <Button variant="outline" type="button" onClick={() => {
      setExpected(snapshot); setReview(undefined); setError("");
    }}>Usar dados atualizados e revisar</Button>}
    <form className="pig-form" onSubmit={submit} onChange={() => setDirty(true)}>
      <fieldset disabled={busy || !!review || removed}>
        {editing && <>
          <Field label="Nome"><input required maxLength={240} name="name" defaultValue={original?.name} /></Field>
          <Field label="Instituição financeira"><input required maxLength={240} name="institution" defaultValue={original?.institution} /></Field>
          <Field label="Produto"><select value={product} onChange={event => {
            const next = event.target.value as Product;
            setProduct(next); setIndexKind(defaultIndex[next]); setTax(defaultTax(next));
          }}>
            {Object.entries(products).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></Field>
          <Field label="Rentabilidade"><select value={indexKind} onChange={event => setIndexKind(event.target.value as IndexKind)}>
            {Object.entries(indexOptions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></Field>
          {indexKind !== "poupanca" && <PercentField key={indexKind} name="rate" required={indexKind === "cdi" || indexKind === "prefixado"}
            label={indexKind === "cdi" ? "Percentual do CDI" : indexKind === "prefixado" ? "Taxa ao ano (%)" : "Taxa adicional ao ano (%)"}
            defaultValue={original?.index.kind === indexKind ? rateValue(original.index) : ""} />}
          {action.type === "create" && <Field label="Data de início"><DatePicker aria-label="Data de início" required name="date"
            defaultValue={currentDate} min="2000-01-01" max={currentDate} /></Field>}
          <Field label="Vencimento"><DatePicker aria-label="Vencimento" name="maturity" defaultValue={original?.maturityDate ?? ""}
            min="2000-01-02" max="2099-12-31" /></Field>
          <Field label="Liquidez"><select name="liquidity" defaultValue={original?.liquidity ?? "diaria"}>
            <option value="diaria">Diária</option><option value="vencimento">No vencimento</option>
          </select></Field>
          <Field label="Imposto de renda"><select value={tax} onChange={event => setTax(event.target.value as TaxRule)}>
            <option value="ir-regressivo">Tabela regressiva</option><option value="isento">Isento</option>
          </select></Field>
          <p className="muted">Aplicações e resgates entram depois, a partir de uma conta. O rendimento estimado chega em uma próxima versão.</p>
        </>}
        {action.type === "archive" && <p>{item?.archived ? "O investimento voltará a aceitar movimentações." :
          "O saldo continua no total e o histórico é preservado."}</p>}
        {moving && <>
          <MoneyField label={action.type === "withdrawal" && withholding ? "Valor bruto do resgate" : "Valor"} name="amount" required />
          <Field label={action.type === "deposit" ? "Conta de origem" : "Conta de destino"}>
            <select name="account" required defaultValue=""><option value="">Selecione a conta</option>
              {accounts.map((account, index) => <option key={account.id} value={account.id}>{hidden ? `Conta ${index + 1}` : account.name}</option>)}
            </select>
          </Field>
          {action.type === "withdrawal" && <>
            {item && <p className="muted">Saldo disponível <strong>{money(informedBalance(item).cents)}</strong></p>}
            <label className="pig-check"><input type="checkbox" checked={withholding} onChange={event => setWithholding(event.target.checked)} /> Houve imposto ou taxa no resgate</label>
            {withholding && <><MoneyField label="Imposto retido" name="tax" /><MoneyField label="Taxa retida" name="fee" /></>}
          </>}
        </>}
        {action.type === "statement" && item && <>
          <p>Saldo atual <strong>{money(informedBalance(item).cents)}</strong></p>
          <MoneyField label="Saldo informado pela instituição" name="amount" required />
          <p className="muted">O saldo do extrato passa a valer a partir desta data. Aplicações e resgates posteriores são somados a ele.</p>
        </>}
        {action.type === "reverse" && action.original && <p>
          {movementLabels[action.original.kind]} de {money(action.original.amountCents)} em {dateLabel(action.original.date)}.
        </p>}
        {!editing && action.type !== "archive" && <>
          <Field label="Data"><DatePicker aria-label="Data" name="date" required
            min={action.type === "statement" ? lastStatement : lastMovement} max={currentDate} defaultValue={currentDate} /></Field>
          {action.type !== "statement" && <Field label="Observação"><input name="note" maxLength={240} /></Field>}
        </>}
      </fieldset>
      {review && <section aria-label="Prévia da movimentação" className="pig-review">
        <p>{review.movement.kind === "deposit" ? <>Sai da conta <strong>{money(review.movement.amountCents)}</strong></> :
          <>Entra na conta <strong>{money(netWithdrawal(review.movement))}</strong> · Resgate bruto {money(review.movement.amountCents)}</>}</p>
        <p className="muted">Não conta como receita nem despesa.</p>
        <div className="pig-actions">
          <Button variant="outline" type="button" disabled={busy} onClick={() => setReview(undefined)}>Voltar à edição</Button>
          <Button type="button" disabled={busy || stale || removed} onClick={() => void save(review.command)}>Confirmar</Button>
        </div>
      </section>}
      {!review && <div className="pig-actions">
        <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>Cancelar</Button>
        <Button type="submit" disabled={busy || stale || removed}>{busy ? "Salvando…" :
          action.type === "archive" ? titles.archive : action.type === "reverse" ? "Confirmar estorno" :
          moving ? "Conferir" : "Salvar"}</Button>
      </div>}
    </form>
  </EntryDialog>;
}
