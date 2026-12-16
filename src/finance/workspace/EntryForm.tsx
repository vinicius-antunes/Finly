import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { MonthPicker } from "@/components/ui/month-picker";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { useDisplayMoney } from "@/finance/privacy";
import { MoneyInput } from "../entry-system/ui/fields";
import { canonicalCategory, categoryOptions } from "../entries";
import { cents, generate, kinds, names, type Entry, type Kind } from "../model";
import { Field, Modal } from "./ui";

export function EntryForm({
  entry,
  initialKind,
  duplicate = false,
  compactLayout = false,
  categories,
  period,
  onSave,
  onClose,
}: {
  entry: Entry | null;
  initialKind: Kind;
  duplicate?: boolean;
  compactLayout?: boolean;
  categories: Entry[];
  period: string;
  onSave: (rows: Entry[]) => Promise<void>;
  onClose: () => void;
}) {
  const displayMoney = useDisplayMoney();
  const [kind, setKind] = useState<Kind>(entry?.legacyKind ?? initialKind),
    [parts, setParts] = useState(1),
    [repeat, setRepeat] = useState(1),
    [amount, setAmount] = useState(
      entry ? String(entry.amountCents / 100) : "",
    ),
    [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const submitting = useRef(false);
  const close = async () => {
    if (!dirty || (await confirmDialog({ title: "Descartar as alterações não salvas?", confirmLabel: "Descartar", destructive: true }))) onClose();
  };
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    try {
      const f = new FormData(e.currentTarget),
        description = String(f.get("description")).trim(),
        amountCents = cents(amount);
      if (!description || !amountCents)
        throw Error("Descrição e valor positivo obrigatórios");
      const input = {
        description,
        amountCents,
        period: String(f.get("period")),
        legacyKind: kind,
        category:
          entry && !duplicate && String(f.get("category")) === entry.category
            ? entry.category
            : canonicalCategory(String(f.get("category")), categories),
        owner:
          kind === "credit"
            ? String(f.get("owner"))
            : entry && !duplicate && entry.legacyKind === kind
              ? entry.owner
              : "self",
        status:
          kind === "credit"
            ? entry?.legacyKind === "credit" && !duplicate
              ? entry.status
              : "planned"
            : String(f.get("status")),
        confirmed:
          kind === "credit"
            ? f.has("confirmed")
            : entry && !duplicate && entry.legacyKind === kind
              ? entry.confirmed
              : true,
        note: String(f.get("note")),
      };
      await onSave(
        entry && !duplicate
          ? [
              {
                ...entry,
                ...input,
                accountId:
                  kind === entry.legacyKind
                    ? entry.accountId
                    : kind === "credit"
                      ? "legacy-credit"
                      : "legacy-cash",
              },
            ]
          : generate(input, parts, repeat, f.has("refund")),
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Não foi possível salvar. Confira os dados.",
      );
    } finally {
      submitting.current = false;
    }
  }
  return (
    <Modal
      className={compactLayout ? "entries-legacy-editor" : undefined}
      title={
        duplicate
          ? "Duplicar lançamento"
          : entry
            ? "Editar lançamento"
            : "Novo lançamento"
      }
      onClose={close}
    >
      <p className="entry-hint">
        Cadastro anterior: seus IDs, parcelas e dados originais serão
        preservados. Este registro não será convertido para o novo sistema.
      </p>
      <form
        className="finance-form"
        onChangeCapture={() => setDirty(true)}
        onSubmit={submit}
      >
        <Field label="Descrição">
          <input
            name="description"
            required
            maxLength={100}
            defaultValue={entry?.description}
          />
        </Field>
        <Field label="Tipo">
          <select
            name="kind"
            value={kind}
            onChange={(e) => setKind(e.target.value as Kind)}
          >
            {kinds.map((k) => (
              <option key={k} value={k}>
                {names[k]}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label={
            kind !== "credit"
              ? "Valor (R$)"
              : parts > 1 || (!duplicate && entry?.parts && entry.parts > 1)
                ? "Valor por parcela (R$)"
                : "Valor da compra (R$)"
          }
        >
          <MoneyInput required value={amount} onChange={setAmount} />
        </Field>
        <Field label="Mês de referência">
          <MonthPicker
            required
            name="period"
            type="month"
            defaultValue={entry?.period ?? period}
          />
        </Field>
        <Field label="Categoria">
          <input
            name="category"
            list="finance-categories"
            defaultValue={entry?.category ?? "Compras"}
          />
        </Field>
        <datalist id="finance-categories">
          {categoryOptions(categories).map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <p className="category-help">
          Categoria: escolha uma sugestão ou digite uma categoria personalizada.
        </p>
        {kind === "credit" && (
          <>
            {" "}
            <Field label="Responsável">
              <select name="owner" defaultValue={entry?.owner ?? "self"}>
                <option value="self">Eu</option>
                <option value="third">Outra pessoa</option>
                <option value="unknown">A confirmar</option>
              </select>
            </Field>
          </>
        )}
        {kind !== "credit" && (
          <>
            {" "}
            <Field label="Situação">
              <select name="status" defaultValue={entry?.status ?? "planned"}>
                {entry && !["planned", "received"].includes(entry.status) && (
                  <option value={entry.status}>
                    Pendente (situação importada)
                  </option>
                )}
                <option value="planned">
                  {kind === "out" ? "Pendente" : "A receber"}
                </option>
                <option value="received">
                  {kind === "out"
                    ? "Paga"
                    : kind === "income"
                      ? "Recebida"
                      : "Recebido"}
                </option>
              </select>
            </Field>
          </>
        )}{" "}
        {kind === "credit" && (
          <>
            <label>
              <input
                name="confirmed"
                type="checkbox"
                defaultChecked={entry?.confirmed ?? true}
              />{" "}
              Compra confirmada
            </label>
            {(!entry || duplicate) && (
              <>
                <Field label="Parcelas">
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={parts}
                    onChange={(e) => {
                      setParts(Number(e.target.value));
                      setRepeat(1);
                    }}
                  />
                </Field>
                <Field label="Ocorrências mensais (previsões após a primeira)">
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={repeat}
                    onChange={(e) => {
                      setRepeat(Number(e.target.value));
                      setParts(1);
                    }}
                  />
                </Field>
                <label>
                  <input
                    name="refund"
                    type="checkbox"
                    defaultChecked={!duplicate}
                  />{" "}
                  Gerar reembolsos se responsável for outra pessoa
                </label>
                <p role="status">
                  {parts} parcelas × valor informado. Total:{" "}
                  {(() => {
                    try {
                      return displayMoney(cents(amount) * parts);
                    } catch {
                      return "—";
                    }
                  })()}
                </p>
              </>
            )}
          </>
        )}
        <Field label="Observação">
          <textarea name="note" maxLength={400} defaultValue={entry?.note} />
        </Field>
        {entry && !duplicate && (
          <p>A edição modifica somente este registro e preserva o ID/grupo.</p>
        )}
        {error && <p role="alert">{error}</p>}
        {duplicate && (
          <p>
            A cópia será um lançamento independente. IDs e vínculos originais
            não são copiados.
          </p>
        )}
        <Button type="submit">
          {entry && !duplicate ? "Salvar alterações" : "Salvar lançamento"}
        </Button>
      </form>
    </Modal>
  );
}
