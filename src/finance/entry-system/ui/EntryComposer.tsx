import type { FinancialCommit } from "@/finance/persistence/runtime";
import { useDisplayMoney } from "@/finance/privacy";
import { DatePicker } from "@/components/ui/date-picker";
import { PeriodInput } from "@/components/ui/month-picker";
import { deletableOperation, deleteOperation } from "../commands";
import { cancelPurchase } from "../credit/purchases";
import { today as todayDate } from "./money";
import { ReceiptFields, SavedReceipts } from "../../receipts/ReceiptFields";
import {
  allReceipts,
  withReceipts,
  entryTargets,
  type PendingReceipt,
  type Target,
} from "../../receipts/model";
import { coordinatedSave, currentSnapshot } from "../../receipts/storage";
import { EntryTabs } from "./EntryTabs";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import type { State } from "../../model";
import type { EntryType } from "../contracts";
import { EntryDialog } from "./EntryDialog";
import {
  initialDraft,
  draftKey,
  newPerson,
  prepareEntry,
  quoteDraft,
  FormProblem,
  defaultRecurrenceHorizon,
  type EntryDraft,
  type PreparedEntry,
} from "./draft";
import { FormField, MoneyInput, parseMoney } from "./fields";
import { recurrenceDates } from "../credit/recurrences";
import { dateInMonth } from "../credit/dates";
import { firstInvoice } from "../credit/dates";
import { CategoryPicker, CatalogSettings, categoryBehavior } from "./CatalogSettings";
import { PeopleFields } from "./PeopleFields";
import { Payments } from "./Payments";
import {
  InstallmentFields,
  PlanningFields,
  RecurrenceFields,
  EntryPreview,
} from "./EntrySections";
import { operationBalance } from "../finance";
export function EntryComposer({
  state,
  type,
  period,
  operationId,
  duplicate = false,
  compactLayout = false,
  initialMode,
  onCommit,
  onClose,
  onSaved,
  onDeleted,
  minimized = false,
  onMinimize,
  onRestore,
}: {
  state: State;
  type: EntryType;
  period: string;
  operationId?: string;
  duplicate?: boolean;
  compactLayout?: boolean;
  initialMode?: "installments" | "recurring";
  onCommit: FinancialCommit;
  onClose: () => void;
  onSaved: (period: string) => void;
  onDeleted: () => void;
  minimized?: boolean;
  onMinimize?: () => void;
  onRestore?: () => void;
}) {
  const displayMoney = useDisplayMoney();
  const [d, setD] = useState(() => ({
    ...initialDraft(state, type, period, operationId, duplicate),
    ...(initialMode && !operationId ? { paymentMode: initialMode } : {}),
  }));
  const [filesValidating, setFilesValidating] = useState(false);
  const [files, setFiles] = useState<PendingReceipt[]>([]);
  // O formulário como estaria sem nada preenchido: acompanha a troca de tipo e a conta automática.
  const [untouched, setUntouched] = useState(d);
  const [paymentDirty, setPaymentDirty] = useState(false),
    [catalogDirty, setCatalogDirty] = useState(false);
  const dirty =
    draftKey(d) !== draftKey(untouched) ||
    paymentDirty ||
    catalogDirty ||
    files.length > 0 ||
    filesValidating;
  const [errors, setErrors] = useState<Record<string, string>>({}),
    [preview, setPreview] = useState<PreparedEntry>(),
    [ack, setAck] = useState(false),
    [paidAck, setPaidAck] = useState(false),
    [saving, setSaving] = useState(false),
    [catalog, setCatalog] = useState(false);
  const sent = useRef(false),
    body = useRef<HTMLDivElement>(null),
    closeRequest = useRef<() => void>(() => {});
  const l = state.entryLedger!,
    old = !duplicate
      ? l.operations.find((o) => o.id === operationId)
      : undefined;
  const agreement = old
    ? l.agreements?.find((a) => a.operationIds.includes(old.id))
    : undefined;
  const signature = JSON.stringify([old, agreement?.terms]);
  const openingSignature = useRef(signature);
  const [conflict, setConflict] = useState(false);
  useEffect(() => {
    if (operationId && !duplicate && signature !== openingSignature.current) {
      setConflict(true);
      setPreview(undefined);
    }
  }, [signature, operationId, duplicate]);
  const isEdit = !!old;
  const catalogArea = useRef<HTMLDivElement>(null);
  const activeCash = l.accounts.filter((a) => a.type !== "credit_card" && !a.archived);
  const activeCards = l.cards.filter((c) => !c.archived);
  const missingSetup = isEdit
    ? ""
    : d.type === "card"
      ? activeCards.length ? "" : "Para salvar uma compra no cartão, cadastre primeiro um cartão."
      : d.type === "transfer"
        ? activeCash.length >= 2 ? "" : "Para transferir, cadastre pelo menos duas contas."
        : activeCash.length ? "" : "Para salvar, cadastre primeiro a conta de onde o dinheiro sai ou entra."
  ;
  function openCatalog() {
    setCatalog(true);
    requestAnimationFrame(() => catalogArea.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
  }
  // A conta ou o cartão recém-cadastrado entra sozinho quando é a única opção.
  useEffect(() => {
    if (isEdit) return;
    const next: Partial<EntryDraft> = {};
    if (!activeCash.some((a) => a.id === d.accountId) && activeCash.length === 1)
      next.accountId = activeCash[0].id;
    if (d.type === "card" && !activeCards.some((c) => c.id === d.cardId) && activeCards.length === 1)
      next.cardId = activeCards[0].id;
    if (Object.keys(next).length) {
      setD((x) => ({ ...x, ...next }));
      setUntouched((x) => ({ ...x, ...next }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [l.accounts, l.cards, d.type]);
  const paid =
    old && old.type !== "card" ? operationBalance(l, old.id) : undefined;
  useEffect(() => {
    if (!dirty) return;
    const protect = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [dirty]);
  const horizonCustomized = useRef(false);
  const categoryOverrides = useRef({ paymentMode: !!initialMode, frequency: false, salary: false });
  async function patch(v: Partial<EntryDraft>, suggestion = false) {
    if (!suggestion) {
      if (v.paymentMode !== undefined) categoryOverrides.current.paymentMode = true;
      if (v.frequency !== undefined) categoryOverrides.current.frequency = true;
      if (v.salary !== undefined) categoryOverrides.current.salary = true;
    }
    if (v.generateTo !== undefined && !suggestion) horizonCustomized.current = true;
    if (v.date !== undefined && !horizonCustomized.current) {
      const horizon = defaultRecurrenceHorizon(v.date);
      if (horizon) v = { ...v, generateTo: horizon };
    }
    if (
      v.paymentMode &&
      v.paymentMode !== d.paymentMode &&
      d.customInstallments.length
    ) {
      if (
        !(await confirmDialog({
          title: "Alterar a modalidade?",
          description: "Os ajustes individuais das parcelas serão descartados.",
          confirmLabel: "Alterar",
          destructive: true,
        }))
      )
        return false;
      v = { ...v, customInstallments: [] };
    }
    setD((x) => ({ ...x, ...v }));
    setPreview(undefined);
    setAck(false);
    setPaidAck(false);
    setErrors({});
    return true;
  }
  useEffect(() => {
    if (preview && preview.source !== JSON.stringify(state)) {
      setPreview(undefined);
      setAck(false);
      setPaidAck(false);
      setErrors({
        _form:
          "Os dados foram atualizados. Confira os campos e gere outra prévia.",
      });
    }
  }, [state, preview]);
  const errorFocus = (e: Record<string, string>) => {
    setErrors(e);
    requestAnimationFrame(() => {
      const key = Object.keys(e)[0];
      const node =
        body.current?.querySelector<HTMLElement>(`[data-field="${key}"]`) ??
        body.current?.querySelector<HTMLElement>('[data-field="_form"]');
      node?.closest("details")?.setAttribute("open", "");
      node?.focus();
    });
  };
  async function save(prepared: PreparedEntry) {
    if (sent.current || filesValidating) return;
    sent.current = true;
    setSaving(true);
    try {
      if (prepared.source !== JSON.stringify(state))
        throw Error("Os dados mudaram. Revise novamente.");
      const next = prepared.next;
      const ledger = next.entryLedger!;
      let receiptTarget: Target;
      if (d.type === "transfer") receiptTarget = { kind: "transfer", id: d.id };
      else {
        const op = old
          ? ledger.operations.find((o) => o.id === old.id)
          : (ledger.operations.find((o) => o.id === d.id) ??
            ledger.operations.find(
              (o) =>
                !state.entryLedger!.operations.some((x) => x.id === o.id) &&
                o.type === d.type,
            ));
        if (!op)
          throw Error(
            "Não foi possível identificar o vínculo dos comprovantes.",
          );
        receiptTarget = op.purchaseId
          ? { kind: "purchase", id: op.purchaseId }
          : { kind: "operation", id: op.id };
      }
      if (files.length)
        await coordinatedSave(
          withReceipts(next, [
            ...allReceipts(next),
            ...files.map((p) => ({ ...p.receipt, target: receiptTarget })),
          ]),
          files,
          currentSnapshot(state),
          onCommit,
        );
      else if (!await onCommit(next))
        throw Error(
          "Não foi possível salvar. Verifique o armazenamento e os dados de outra aba.",
        );
      const targetPeriod = old
        ? (prepared.next.entryLedger!.operations.find((o) => o.id === old.id)
            ?.period ?? d.period)
        : d.type === "transfer"
          ? d.date.slice(0, 7)
          : (prepared.rows[0]?.period ?? d.period);
      onSaved(targetPeriod);
    } catch (e) {
      errorFocus({
        _form: e instanceof Error ? e.message : "Não foi possível salvar.",
      });
      sent.current = false;
      setPreview(undefined);
    } finally {
      setSaving(false);
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (sent.current || conflict || filesValidating) return;
    if (paymentDirty || catalogDirty) {
      errorFocus({
        _form:
          "Conclua ou limpe o pagamento ou cadastro em preenchimento antes de salvar o lançamento.",
      });
      return;
    }
    try {
      const p = prepareEntry(state, d, old?.id);
      if (isEdit || !!p.paidInvoiceImpacts?.length || !!p.warnings?.length || !!d.goalId) {
        setPreview(p);
        setAck(false);
        setPaidAck(false);
      } else save(p);
    } catch (e) {
      errorFocus(
        e instanceof FormProblem
          ? e.fields
          : {
              _form:
                e instanceof Error
                  ? e.message
                  : "Confira os dados antes de salvar.",
            },
      );
    }
  }
  const text = (
    label: string,
    key: keyof EntryDraft,
    inputType = "text",
    wide = false,
  ) => {
    const Field = inputType === "date" ? DatePicker : PeriodInput;
    return <FormField label={label} name={key} error={errors[key]} wide={wide}>
      {(p) => (
        <Field
          {...p}
          required={inputType === "date" && key !== "endsOn"}
          type={inputType}
          maxLength={
            key === "description"
              ? 100
              : key === "note" || key === "reason"
                ? 500
                : undefined
          }
          disabled={
            key === "date" &&
            !!old &&
            (old.type === "card" || !!old.recurrenceId)
          }
          value={String(d[key])}
          onChange={(e) => patch({ [key]: e.target.value })}
        />
      )}
    </FormField>;
  };
  const cash = l.accounts.filter(
    (a) => a.type !== "credit_card" && !a.archived,
  );
  const account = (
    label: string,
    key: "accountId" | "destinationId" | "downAccountId",
  ) => (
    <FormField label={label} name={key} error={errors[key]}>
      {(p) => (
        <select
          {...p}
          value={d[key]}
          onChange={(e) => patch({ [key]: e.target.value })}
        >
          <option value="">Selecione a conta</option>
          {old &&
            !cash.some((a) => a.id === d[key]) &&
            l.accounts.some((a) => a.id === d[key]) && (
              <option value={d[key]}>
                {l.accounts.find((a) => a.id === d[key])?.name} · arquivada
              </option>
            )}
          {cash.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      )}
    </FormField>
  );
  const monetary = (
    label: string,
    key:
      "amount" | "paymentAmount" | "down" | "original" | "final" | "useReserve",
  ) => (
    <FormField label={label} name={key} error={errors[key]}>
      {(p) => (
        <MoneyInput
          {...p}
          value={d[key]}
          onChange={(v) => patch({ [key]: v })}
        />
      )}
    </FormField>
  );
  const select = (
    label: string,
    key: keyof EntryDraft,
    options: [string, string][],
  ) => (
    <FormField label={label} name={key} error={errors[key]}>
      {(p) => (
        <select
          {...p}
          value={String(d[key])}
          onChange={(e) => patch({ [key]: e.target.value })}
        >
          {options.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      )}
    </FormField>
  );
  async function switchType(type: EntryType) {
    if (type === d.type) return;
    if (
      (d.people.length ||
        d.down ||
        d.goalId ||
        d.paymentMode !== "single" ||
        d.salary ||
        d.destinationId ||
        d.paymentAmount ||
        d.status !== "pending" ||
        d.categoryId) &&
      !(await confirmDialog({
        title: "Trocar o tipo de lançamento?",
        description: "Os campos específicos incompatíveis serão limpos. Descrição, valor, data e observação serão preservados.",
        confirmLabel: "Trocar tipo",
      }))
    )
      return;
    const base = initialDraft(state, type, d.period);
    const converted = (x: EntryDraft, generateTo: string): EntryDraft => ({
      ...base,
      id: x.id,
      description: x.description,
      amount: x.amount,
      date: x.date,
      period: x.period,
      generateTo,
      note: x.note,
      accountId: cash.some((a) => a.id === x.accountId)
        ? x.accountId
        : base.accountId,
      categoryId: l.categories
        .find((c) => c.id === x.categoryId)
        ?.types.includes(type)
        ? x.categoryId
        : "",
    });
    categoryOverrides.current = { paymentMode: false, frequency: false, salary: false };
    if (await patch(converted(d, horizonCustomized.current ? d.generateTo : defaultRecurrenceHorizon(d.date)), true))
      setUntouched((x) => converted(x, defaultRecurrenceHorizon(x.date)));
  }
  let first = "",
    quote: ReturnType<typeof quoteDraft> | undefined,
    quoteError = "";
  if (d.type === "card" && !isEdit) {
    try {
      const card = l.cards.find((c) => c.id === d.cardId);
      if (card)
        first = firstInvoice(
          card,
          d.date,
          d.manualPeriod ? d.period : undefined,
        ).period;
    } catch (e) {
      first = e instanceof Error ? e.message : "Configure o cartão.";
    }
    if (d.paymentMode !== "recurring")
      try {
        quote = quoteDraft(d);
      } catch (e) {
        quoteError = e instanceof Error ? e.message : "Confira os valores.";
      }
  }
  let nextOccurrence = "Preencha as datas para conferir";
  if (d.paymentMode === "recurring")
    try {
      nextOccurrence =
        recurrenceDates(
          {
            startsOn: d.date,
            endsOn: d.endsOn || undefined,
            frequency: d.frequency,
          },
          d.date,
          dateInMonth(d.generateTo, 31),
        )[0] ?? "Nenhuma ocorrência neste intervalo";
    } catch {
      /* input errors are displayed on their fields */
    }
  return (
    <EntryDialog
      className={compactLayout ? "entries-editor" : undefined}
      title={
        duplicate
          ? "Duplicar lançamento"
          : isEdit
            ? "Editar lançamento"
            : "Novo lançamento"
      }
      description={
        isEdit
          ? "Revise o impacto antes de confirmar. O histórico será preservado."
          : {
              expense: "Registre gastos e pagamentos realizados ou previstos.",
              income: "Registre salários, recebimentos e outras entradas de dinheiro.",
              card: "Registre compras à vista, parceladas ou recorrentes no cartão de crédito.",
              reimbursement: "Registre valores que você tem a receber de terceiros.",
              transfer: "Movimente dinheiro entre suas contas sem alterar suas receitas e despesas.",
            }[d.type]
      }
      dirty={dirty}
      closeRequest={closeRequest}
      minimized={minimized}
      onMinimize={onMinimize ? () => { if (!saving && !filesValidating) onMinimize(); } : undefined}
      onRestore={onRestore}
      onClose={() => {
        if (!saving) onClose();
      }}
    >
      <EntryTabs value={d.type} editing={isEdit} onChange={switchType} />
      <form onSubmit={submit} noValidate>
        <div
          className="entry-body"
          ref={body}
          id="entry-panel"
          role="tabpanel"
          aria-labelledby={`entry-tab-${d.type}`}
        >
          {old?.type === "card" && !preview && (
            <p className="entry-hint">
              A data da compra não muda na edição. Para trocar a data, cancele
              a compra e lance de novo. Para mudar a fatura de todas as
              parcelas, escolha Toda a compra.
            </p>
          )}
          {duplicate && (
            <p className="entry-hint">
              A cópia recebe novos IDs, sem pagamentos, parcelas ou vínculos
              originais.
            </p>
          )}
          {missingSetup && !preview && (
            <div className="info-banner entry-setup-banner" role="note">
              <p>{missingSetup}</p>
              <Button type="button" variant="outline" size="sm" onClick={openCatalog}>
                Cadastrar agora
              </Button>
            </div>
          )}
          {preview ? (
            <EntryPreview
              d={d}
              ledger={l}
              preview={preview}
              isEdit={isEdit}
              ack={ack}
              setAck={setAck}
              paidAck={paidAck}
              setPaidAck={setPaidAck}
            />
          ) : (
            <>
              <div className="entry-grid">
                {d.type !== "transfer" &&
                  text("Descrição", "description", "text", true)}
                {monetary(
                  d.type === "card" && d.valueMode === "installment" && !isEdit
                    ? "Valor por parcela"
                    : "Valor (R$)",
                  "amount",
                )}
                {(d.type !== "reimbursement" ||
                  !d.people[0] ||
                  d.people[0].mode === "single") &&
                  text(
                    d.type === "card"
                      ? "Data da compra"
                      : d.type === "income" || d.type === "reimbursement"
                        ? "Data prevista"
                        : "Data da operação",
                    "date",
                    "date",
                  )}
                {d.type === "card" ? (
                  <>
                    <FormField
                      label="Cartão utilizado"
                      name="cardId"
                      error={errors.cardId}
                    >
                      {(p) => (
                        <select
                          {...p}
                          disabled={isEdit}
                          value={d.cardId}
                          onChange={(e) => patch({ cardId: e.target.value })}
                        >
                          <option value="">Selecione o cartão</option>
                          {l.cards
                            .filter((c) => !c.archived || c.id === d.cardId)
                            .map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                        </select>
                      )}
                    </FormField>
                    {isEdit || d.manualPeriod ? (
                      text("Primeira fatura", "period", "month")
                    ) : (
                      <div className="entry-field">
                        <label>Primeira fatura</label>
                        <p className="entry-preview" style={{ marginTop: 0 }}>
                          {first || "Selecione um cartão"}
                        </p>
                      </div>
                    )}
                    {!isEdit && (
                      <label>
                        <input
                          type="checkbox"
                          checked={d.manualPeriod}
                          onChange={(e) =>
                            patch({
                              manualPeriod: e.target.checked,
                              period: /^20\d\d-\d\d$/.test(first)
                                ? first
                                : d.period,
                            })
                          }
                        />{" "}
                        Ajustar primeira fatura manualmente
                      </label>
                    )}
                  </>
                ) : (
                  <>
                    {(d.type !== "reimbursement" ||
                      !d.people[0] ||
                      d.people[0].mode === "single") &&
                      text("Mês de referência", "period", "month")}
                    {account(
                      d.type === "transfer"
                        ? "Conta de origem"
                        : d.type === "expense"
                          ? "Conta de pagamento"
                          : "Conta de recebimento",
                      "accountId",
                    )}
                  </>
                )}
                {d.type === "transfer" ? (
                  <>
                    {account("Conta de destino", "destinationId")}
                    <FormField label="Situação da transferência">
                      {(p) => (
                        <select
                          {...p}
                          value={d.confirmed ? "confirmed" : "planned"}
                          onChange={(e) =>
                            patch({ confirmed: e.target.value === "confirmed" })
                          }
                        >
                          <option value="planned">Prevista</option>
                          <option value="confirmed">Efetivada</option>
                        </select>
                      )}
                    </FormField>
                  </>
                ) : (
                  <>
                    <CategoryPicker
                      state={state}
                      type={d.type}
                      value={d.categoryId}
                      onChange={(categoryId, category) => {
                        if (!category || isEdit || d.type === "transfer") {
                          patch({ categoryId });
                          return;
                        }
                        const defaults = categoryBehavior(category, d.type);
                        patch({
                          categoryId,
                          ...(!categoryOverrides.current.paymentMode && { paymentMode: defaults.mode }),
                          ...(!categoryOverrides.current.frequency && { frequency: defaults.frequency }),
                          ...(!categoryOverrides.current.salary && d.type === "income" && { salary: defaults.salary }),
                        }, true);
                      }}
                      error={errors.categoryId}
                      onCreate={onCommit}
                    />
                    {d.paymentMode === "recurring" ? (
                      <p className="entry-hint">
                        As ocorrências serão previstas. Confirme cada compra ou
                        pagamento individualmente depois.
                      </p>
                    ) : d.type === "card" ? (
                      <FormField label="Situação da compra">
                        {(p) => (
                          <select
                            {...p}
                            value={d.confirmed ? "confirmed" : "planned"}
                            onChange={(e) =>
                              patch({
                                confirmed: e.target.value === "confirmed",
                              })
                            }
                          >
                            <option value="confirmed">Compra confirmada</option>
                            <option value="planned">Compra prevista</option>
                          </select>
                        )}
                      </FormField>
                    ) : (
                      !isEdit &&
                      select("Situação", "status", [
                        [
                          "pending",
                          d.type === "expense" ? "Pendente" : "Prevista",
                        ],
                        [
                          "partial",
                          d.type === "expense"
                            ? "Parcialmente paga"
                            : "Parcialmente recebida",
                        ],
                        ["paid", d.type === "expense" ? "Paga" : "Recebida"],
                        ...(d.type === "reimbursement"
                          ? []
                          : [["cancelled", "Cancelada"] as [string, string]]),
                      ])
                    )}
                  </>
                )}
                {d.type === "income" && (
                  <label>
                    <input
                      type="checkbox"
                      checked={d.salary}
                      onChange={(e) => patch({ salary: e.target.checked })}
                    />{" "}
                    Esta receita é salário
                  </label>
                )}
                {isEdit &&
                  (old?.purchaseId || old?.recurrenceId) &&
                  select(
                    "Aplicar alteração a",
                    "scope",
                    old.purchaseId
                      ? [
                          ["one", "Esta parcela"],
                          ["following", "Esta e as próximas"],
                          ["all", "Toda a compra"],
                        ]
                      : [
                          ["one", "Esta ocorrência"],
                          ["following", "Esta e as próximas"],
                        ],
                  )}
                {!isEdit && ["expense", "income", "card"].includes(d.type) && (
                  <div className="entry-wide">
                    {select("Forma de lançamento", "paymentMode", [
                      [
                        "single",
                        d.type === "card" ? "Pagamento único" : "Único",
                      ],
                      ...(d.type === "card"
                        ? [["installments", "Parcelado"] as [string, string]]
                        : []),
                      ["recurring", "Recorrente"],
                    ])}
                  </div>
                )}
                {!isEdit && d.paymentMode === "recurring" && (
                  <RecurrenceFields
                    d={d}
                    errors={errors}
                    patch={patch}
                    fields={{ text, select, account, monetary }}
                    nextOccurrence={nextOccurrence}
                  />
                )}
                {!isEdit &&
                  d.type === "card" &&
                  d.paymentMode !== "recurring" && (
                    <InstallmentFields
                      d={d}
                      errors={errors}
                      patch={patch}
                      fields={{ text, select, account, monetary }}
                      quote={quote}
                      quoteError={quoteError}
                      first={first}
                    />
                  )}
                {!isEdit &&
                  d.type === "card" &&
                  d.paymentMode !== "recurring" && (
                    <details className="entry-section">
                      <summary>Responsável e reembolso</summary>
                      {select("Responsabilidade da compra", "responsibility", [
                        ["personal", "Compra pessoal"],
                        ["other", "Compra para outra pessoa"],
                        ["shared", "Compra compartilhada"],
                      ])}
                      {d.responsibility !== "personal" && (
                        <>
                          <p className="entry-hint">
                            Deixe o nome vazio se a identificação ainda estiver
                            pendente.
                          </p>
                          <PeopleFields
                            people={d.people}
                            onChange={(people) => patch({ people })}
                            error={errors.people}
                          />
                          <p className="entry-hint">
                            Total dos acordos:{" "}
                            {(() => {
                              try {
                                return displayMoney(
                                  d.people.reduce(
                                    (n, p) => n + parseMoney(p.amount),
                                    0,
                                  ),
                                );
                              } catch {
                                return "Preencha os valores";
                              }
                            })()}
                          </p>
                        </>
                      )}
                    </details>
                  )}
                {d.type === "reimbursement" && (!isEdit || !!agreement) && (
                  <section className="entry-section">
                    <h3>Acordo de reembolso</h3>
                    {!isEdit &&
                      select("Origem do reembolso", "purchaseId", [
                        ["", "Reembolso avulso"],
                        ...l.purchases
                          .filter((p) => !p.cancelled)
                          .map(
                            (p) =>
                              [
                                p.id,
                                l.operations.find((o) => o.purchaseId === p.id)
                                  ?.description ?? "Compra",
                              ] as [string, string],
                          ),
                      ])}
                    <PeopleFields
                      people={
                        d.people.length
                          ? d.people
                          : [
                              {
                                ...newPerson(),
                                id: `agreement:${d.id}`,
                                personId: `person:${d.id}`,
                                amount: d.amount,
                                date: d.date,
                                period: d.period,
                              },
                            ]
                      }
                      onChange={(people) =>
                        patch({
                          people: people.map((p) => ({
                            ...p,
                            amount: d.amount,
                          })),
                        })
                      }
                      standalone
                      error={errors.people}
                    />
                  </section>
                )}
                {!isEdit &&
                  d.type !== "card" &&
                  d.type !== "transfer" &&
                  d.paymentMode !== "recurring" &&
                  (d.status === "partial" || d.status === "paid") && (
                    <section className="entry-section">
                      <h3>
                        {d.type === "expense"
                          ? "Pagamento confirmado"
                          : "Recebimento confirmado"}
                      </h3>
                      <div className="entry-grid">
                        {d.status === "partial" &&
                          monetary("Valor já pago / recebido", "paymentAmount")}
                        {text("Data efetiva", "paymentDate", "date")}
                        {text("Forma de pagamento / recebimento", "method")}
                      </div>
                      <p className="entry-hint">
                        O valor será registrado na conta selecionada.
                      </p>
                    </section>
                  )}
                {!isEdit &&
                  (d.type === "expense" || d.type === "card") &&
                  d.paymentMode !== "recurring" && (
                    <PlanningFields
                      d={d}
                      errors={errors}
                      patch={patch}
                      fields={{ text, select, account, monetary }}
                      state={state}
                    />
                  )}
                <details className="entry-section">
                  <summary>Detalhes adicionais</summary>
                  {text("Observação", "note", "text", true)}
                  <p className="entry-hint">
                    Comprovantes serão disponibilizados em uma próxima fase.
                  </p>
                </details>
                {isEdit && (
                  <section className="entry-section">
                    {text("Motivo da alteração", "reason", "text", true)}
                    {paid && (
                      <p className="entry-hint">
                        Total {displayMoney(paid.total)} · pago / recebido{" "}
                        {displayMoney(paid.paid)} · pendente {displayMoney(paid.remaining)}.
                        Alterações exigem revisão.
                      </p>
                    )}
                    {agreement && (
                      <p className="entry-hint">
                        A alteração do valor combinado é feita no total do
                        acordo. As previsões e seus recebimentos serão
                        preservados.
                      </p>
                    )}
                  </section>
                )}
              </div>
              <ReceiptFields
                pending={files}
                onChange={setFiles}
                onBusyChange={setFilesValidating}
                known={allReceipts(state)}
                disabled={saving || filesValidating}
              />
              {old && (
                <SavedReceipts
                  state={state}
                  targets={entryTargets(state, old.id)}
                  onCommit={onCommit}
                />
              )}
              {old && (() => {
                const purchase = old.purchaseId
                  ? l.purchases.find((p) => p.id === old.purchaseId)
                  : undefined;
                const hasReceipts = allReceipts(state).some((r) => r.target.id === old.id);
                const canDelete = !purchase && !hasReceipts && deletableOperation(l, old.id);
                if (purchase?.cancelled || old.cancelled) return null;
                const run = async (title: string, description: string, confirmLabel: string, change: () => State["entryLedger"]) => {
                  try {
                    const next = { ...state, entryLedger: change() };
                    if (!(await confirmDialog({ title, description, confirmLabel, destructive: true }))) return;
                    if (!await onCommit(next))
                      throw Error("Não foi possível excluir. Revise os dados atuais.");
                    onDeleted();
                  } catch (e) {
                    errorFocus({ _form: e instanceof Error ? e.message : "Exclusão recusada." });
                  }
                };
                const busy = saving || filesValidating || files.length > 0 || paymentDirty || catalogDirty;
                return (
                  <details className="entry-section">
                    <summary>Excluir</summary>
                    {purchase ? (
                      <>
                        <p>
                          Exclui a compra inteira
                          {purchase.installmentIds.length > 1
                            ? ` (${purchase.installmentIds.length} parcelas)`
                            : ""}
                          . Ela sai das faturas e fica no histórico como cancelada.
                        </p>
                        <Button type="button" variant="outline" disabled={busy}
                          onClick={() => void run(`Excluir a compra ${old.description}?`, "Ela sai das faturas e fica no histórico como cancelada.", "Excluir compra", () =>
                            cancelPurchase(l, purchase.id, {
                              id: crypto.randomUUID(), date: todayDate(), reason: "Excluída pelo usuário", confirmed: true,
                            }))}>
                          Excluir compra
                        </Button>
                      </>
                    ) : canDelete ? (
                      <>
                        <p>Apaga este lançamento. Não dá para desfazer.</p>
                        <Button type="button" variant="outline" disabled={busy}
                          onClick={() => void run(`Excluir ${old.description}?`, "Não dá para desfazer.", "Excluir lançamento", () =>
                            deleteOperation(l, old.id))}>
                          Excluir lançamento
                        </Button>
                      </>
                    ) : (
                      <p>
                        {old.recurrenceId
                          ? "Este lançamento faz parte de uma recorrência. Para tirá-lo, pause ou encerre a recorrência em Lançamentos, na aba Recorrências."
                          : "Este lançamento tem pagamento, comprovante ou outro registro ligado a ele e não pode ser apagado. Para tirá-lo das contas, cancele em Gerenciar pagamentos e histórico."}
                      </p>
                    )}
                  </details>
                );
              })()}
              {isEdit && old.type !== "card" && (
                <details className="entry-section">
                  <summary>Gerenciar pagamentos e histórico</summary>
                  <Payments
                    state={state}
                    operationId={old.id}
                    onDirtyChange={setPaymentDirty}
                    onCommit={onCommit}
                  />
                </details>
              )}
              {!isEdit && (
                <>
                  <div className="entry-inline-actions">
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={async () => {
                        if (
                          !catalog ||
                          !catalogDirty ||
                          (await confirmDialog({ title: "Descartar o cadastro ainda não salvo?", confirmLabel: "Descartar", destructive: true }))
                        )
                          setCatalog(!catalog);
                      }}
                    >
                      {catalog
                        ? "Ocultar cadastros"
                        : "Cadastrar contas e cartões"}
                    </Button>
                  </div>
                  {catalog && (
                    <div ref={catalogArea}>
                    <CatalogSettings
                      state={state}
                      onCommit={onCommit}
                      onDirtyChange={setCatalogDirty}
                    />
                    </div>
                  )}
                </>
              )}
            </>
          )}
          {conflict && (
            <p role="alert" className="field-error">
              Este registro foi alterado em outra ação ou aba. Seus campos foram
              preservados; feche e reabra o registro para revisar os dados
              atuais.
            </p>
          )}
          {Object.keys(errors).length > 0 && (
            <p
              role="alert"
              className="field-error"
              tabIndex={-1}
              data-field="_form"
            >
              {errors._form || Object.values(errors)[0]}
            </p>
          )}
          {errors.categoryId && (
            <p role="alert" className="field-error">
              {errors.categoryId}
            </p>
          )}
        </div>
        <footer className="entry-footer">
          <Button
            type="button"
            variant="outline"
            disabled={saving || filesValidating}
            onClick={
              preview
                ? () => {
                    setPreview(undefined);
                    setAck(false);
                    setPaidAck(false);
                  }
                : () => closeRequest.current()
            }
          >
            {preview ? "Voltar e ajustar" : "Cancelar"}
          </Button>
          {preview ? (
            <Button
              type="button"
              disabled={
                !ack ||
                (!!preview.paidInvoiceImpacts?.length && !paidAck) ||
                saving ||
                filesValidating
              }
              onClick={() => save(preview)}
            >
              Confirmar e salvar
            </Button>
          ) : (
            <Button
              type="submit"
              disabled={
                saving || filesValidating || !!old?.cancelled || conflict
              }
            >
              {isEdit ? "Revisar alterações" : "Salvar lançamento"}
            </Button>
          )}
        </footer>
      </form>
    </EntryDialog>
  );
}
