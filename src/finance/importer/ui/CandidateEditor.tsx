import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { MonthPicker } from "@/components/ui/month-picker";
import { MoneyInput, decimal, parseMoney } from "../../entry-system/ui/fields";
import { CatalogSettings } from "../../entry-system/ui/CatalogSettings";
import { dateOK } from "../../entry-system/schema";
import type { FinancialCommit } from "../../persistence/runtime";
import { investmentKindOf, rowProblems, validationCatalog } from "../integration/validate";
import type { State } from "../../model";
import { PrivateInput, usePrivacy } from "../../privacy";
import { suggestTransferPairs } from "../integration";
import type { ConfirmedFields, ImportSelection, PreviewRow } from "../integration/contracts";
import type { Candidate, Nature } from "../interpretation/contracts";
import { defaultFields, learnedDefaults, readPreferences, rememberReview, validSuggestions, type Defaults } from "../preferences/local";
import { Evidence } from "./Evidence";
import { confidenceLabels, currentFields, isBlockedDuplicate, location, natureLabels } from "./presentation";

type Choice = { id: string; label: string };
function Picker({ label, value, choices, onChange, invalid, empty = "Selecione" }: {
  label: string; value?: string; choices: Choice[]; empty?: string; invalid?: boolean; onChange: (value: string) => void;
}) {
  return <label>{label}<select aria-label={label} aria-invalid={invalid || undefined} value={value ?? ""} onChange={event => onChange(event.currentTarget.value)}>
    <option value="">{empty}</option>
    {choices.map(choice => <option key={choice.id} value={choice.id}>{choice.label}</option>)}
  </select></label>;
}

export function CandidateEditor({ candidate, selection, report, candidates, edits, state, modelDefaults, onSave, onCancel, onCatalogCommit }: {
  candidate: Candidate; selection?: ImportSelection; report?: PreviewRow;
  candidates: Candidate[]; edits: Map<string, ImportSelection>; state: State;
  modelDefaults?: Defaults; onCatalogCommit?: FinancialCommit;
  onSave: (selection: ImportSelection) => void; onCancel: () => void;
}) {
  const { hidden } = usePrivacy();
  const ledger = state.entryLedger;
  const [fields, setFields] = useState(() => currentFields(candidate, selection));
  const [amount, setAmount] = useState(() => fields.amountCents === undefined ? "" : decimal(Math.abs(fields.amountCents)));
  const [negative, setNegative] = useState((fields.amountCents ?? 0) < 0);
  const [purchaseValue, setPurchaseValue] = useState(fields.purchase ? decimal(fields.purchase.originalCents) : "");
  const [purchaseKey, setPurchaseKey] = useState(fields.purchase?.key ?? "");
  const [peer, setPeer] = useState(selection?.pairedCandidateId ?? "");
  const [reviewed, setReviewed] = useState(selection?.reviewed === true);
  const [allowSimilar, setAllowSimilar] = useState(selection?.allowSimilar === true);
  const [acceptPeriod, setAcceptPeriod] = useState(selection?.acceptInvoicePeriod === true);
  const [error, setError] = useState("");
  const [changedSincePreview, setChangedSincePreview] = useState(false);
  const [learned, setLearned] = useState<Defaults>({});
  const [learning] = useState(() => { try { return readPreferences().enabled; } catch { return false; } });
  const [learn, setLearn] = useState(false);
  const [saving, setSaving] = useState(false);
  const [creation, setCreation] = useState<"finance" | "categories">();
  const catalogSection = useRef<HTMLDivElement>(null);
  const catalogTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (creation) catalogSection.current?.querySelector("input")?.focus();
  }, [creation]);
  const catalog = useMemo(() => ledger && validationCatalog(ledger, state.investments), [ledger, state.investments]);
  const [manual, setManual] = useState<Set<string>>(new Set());
  useEffect(() => {
    let current = true;
    void learnedDefaults(candidate).then(value => { if (current) setLearned(value); }, () => {});
    return () => { current = false; };
  }, [candidate]);
  function revise() {
    setChangedSincePreview(true);
    setReviewed(false);
    setAllowSimilar(false);
    setAcceptPeriod(false);
    setLearn(false);
  }
  function set<K extends keyof ConfirmedFields>(name: K, value: ConfirmedFields[K]) {
    revise();
    if (defaultFields.some(field => field === name)) setManual(previous => new Set(previous).add(name));
    setFields(previous => ({ ...previous, [name]: value }));
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true); setError("");
    try {
      const changed = draftFields();
      if (amount && changed.amountCents === undefined) parseMoney(amount);
      if (fields.nature === "card" && (purchaseKey.trim() || purchaseValue)) {
        if (!purchaseKey.trim()) throw Error("Informe a referência comum às parcelas.");
        changed.purchase = { key: purchaseKey.trim(), originalCents: parseMoney(purchaseValue) };
      }
      if (learn && reviewed) await rememberReview(candidate, validSuggestions(Object.fromEntries(defaultFields.flatMap(field =>
        manual.has(field) && changed[field] && changed[field] !== candidate.fields[field].value ? [[field, changed[field]]] : [])), ledger, changed.nature));
      onSave({
        candidateId: candidate.id, fields: changed, reviewed: reviewed ? true : undefined,
        allowSimilar: allowSimilar ? true : undefined, acceptInvoicePeriod: acceptPeriod ? true : undefined,
        pairedCandidateId: changed.nature === "transfer" ? peer || undefined : undefined,
      });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Confira a edição."); }
    finally { setSaving(false); }
  }
  const accountChoices = ledger?.accounts.filter(item => !item.archived && item.type !== "credit_card")
    .map((item, i) => ({ id: item.id, label: hidden ? "Conta " + (i + 1) : item.name })) ?? [];
  const cards = ledger?.cards.filter(item => !item.archived) ?? [];
  const ops = ledger?.operations ?? [];
  const operationLabels = new Map(ops.map(item => [item.id, item.description]));
  const invoices = ledger?.invoices.filter(item => !fields.cardId || item.cardId === fields.cardId) ?? [];
  const related = report?.duplicate.ids?.flatMap(id => {
    const description = operationLabels.get(id) ?? state.transactions.find(row => row.id === id)?.description
      ?? ledger?.transfers.find(row => row.id === id)?.note ?? ledger?.invoicePayments.find(row => row.id === id)?.note;
    return description ? [{ id, description }] : [];
  }) ?? [];
  const asChoices = (input: readonly { id: string; name: string }[], label: string) =>
    input.map((item, index) => ({ id: item.id, label: hidden ? label + " " + (index + 1) : item.name }));
  const reversals = [...ledger?.settlements ?? [], ...ledger?.invoicePayments ?? []]
    .filter(item => !item.reversesId && (!fields.accountId || item.accountId === fields.accountId))
    .map((item, i) => ({
      id: item.id,
      label: hidden ? "Liquidação " + (i + 1) : item.date + " · " +
        ("operationId" in item ? operationLabels.get(item.operationId) ?? "Liquidação" : "Pagamento de fatura"),
    }));
  function peerChoices() {
    if (fields.nature !== "transfer") return [];
    const materialized = [candidate, ...candidates.filter(row => row.id !== candidate.id &&
      (edits.get(row.id)?.fields?.nature ?? row.fields.nature.value) === "transfer")].map(row => {
      const input = row === candidate ? { ...fields, amountCents: amount ? safeAmount() : undefined } : currentFields(row, edits.get(row.id));
      return { ...row, fields: { ...row.fields,
        nature: { ...row.fields.nature, value: input.nature },
        amountCents: { ...row.fields.amountCents, value: input.amountCents },
        currency: input.currency === "BRL" ? { ...row.fields.currency, value: input.currency, confidence: "secure" as const } : row.fields.currency,
        operationDate: { ...row.fields.operationDate, value: input.operationDate },
        accountId: { ...row.fields.accountId, value: input.accountId },
        destinationId: { ...row.fields.destinationId, value: input.destinationId },
      } };
    });
    const group = suggestTransferPairs(materialized).find(pair => pair.outgoingIds.includes(candidate.id) || pair.incomingIds.includes(candidate.id));
    const ids = new Set(group?.outgoingIds.includes(candidate.id) ? group.incomingIds : group?.outgoingIds);
    if (peer) ids.add(peer);
    return candidates.filter(row => ids.has(row.id)).map(row => ({
      id: row.id, label: "Arquivo " + row.source.file.index + " · " + location(row.source) +
        (hidden ? "" : " · " + (currentFields(row, edits.get(row.id)).description ?? "Linha")),
    }));
  }
  function draftFields(): ConfirmedFields {
    const changed: ConfirmedFields = { ...fields, amountCents: amount ? safeAmount() : undefined, purchase: undefined };
    if (changed.nature !== "transfer") changed.destinationId = undefined;
    if (changed.nature !== "card") changed.cardConfirmed = undefined;
    if (changed.nature !== "invoice-payment") changed.advance = undefined;
    if (changed.nature !== "reversal") changed.reversesId = undefined;
    if (changed.nature !== "reimbursement") changed.reimbursementOperationId = undefined;
    if (changed.nature !== "investment") { changed.investmentId = undefined; changed.investmentKind = undefined; }
    if (changed.nature !== "card" && changed.nature !== "invoice-payment" && changed.nature !== "reversal") {
      changed.cardId = undefined;
      changed.invoicePeriod = undefined;
      changed.invoiceId = undefined;
    }
    return changed;
  }
  const today = new Date().toISOString().slice(0, 10);
  const draft = draftFields();
  const problems = catalog ? rowProblems({ candidate, fields: draft, selected: {
    candidateId: candidate.id, fields: changedSincePreview ? draft : selection?.fields, reviewed: reviewed ? true : undefined,
  } }, catalog, today) : [];
  const originalProblems = catalog && report && !changedSincePreview ? rowProblems({
    candidate, fields: currentFields(candidate, selection), selected: selection ?? { candidateId: candidate.id },
  }, catalog, today) : [];
  const preparedIssues = changedSincePreview ? [] : report?.issues.filter(issue =>
    !originalProblems.some(problem => problem.message === issue) &&
    !(allowSimilar && report.duplicate.status === "possible" && issue === report.duplicate.reason)) ?? [];
  const blocked = [...new Set([...problems.map(problem => problem.message), ...preparedIssues])];
  const invalid = (field: keyof ConfirmedFields) => problems.some(problem => problem.field === field) || undefined;
  const copyDate = fields.status === "settled" && fields.nature && fields.nature !== "unknown" &&
    fields.nature !== "card" && !fields.settlementDate && !candidate.fields.settlementDate.value &&
    !selection?.fields?.settlementDate && dateOK(fields.operationDate) && fields.operationDate <= today;
  function openCatalog(kind: "finance" | "categories", button: HTMLButtonElement) {
    catalogTrigger.current = button;
    setCreation(kind);
  }
  function closeCatalog() {
    setCreation(undefined);
    requestAnimationFrame(() => catalogTrigger.current?.focus());
  }
  function safeAmount() {
    try { return parseMoney(amount) * (negative ? -1 : 1); } catch { return undefined; }
  }
  const date = (label: string, field: "operationDate" | "dueDate" | "settlementDate") =>
    <label>{label}<DatePicker aria-label={label} aria-invalid={invalid(field)} value={fields[field] ?? ""} onChange={event => set(field, event.currentTarget.value || undefined)} /></label>;
  const period = (label: string, field: "period" | "invoicePeriod") =>
    <label>{label}<MonthPicker aria-label={label} aria-invalid={invalid(field)} value={fields[field] ?? ""} onChange={event => set(field, event.currentTarget.value || undefined)} /></label>;
  const inferred = Object.fromEntries(defaultFields.flatMap(field => {
    const evidence = candidate.fields[field];
    return evidence.confidence === "probable" && evidence.value ? [[field, evidence.value]] : [];
  }));
  const suggestions = Object.fromEntries(Object.entries({ ...validSuggestions(inferred, ledger, fields.nature),
    ...validSuggestions(learned, ledger, fields.nature), ...validSuggestions(modelDefaults ?? {}, ledger, fields.nature) })
    .filter(([field, value]) => !manual.has(field) && !Object.hasOwn(selection?.fields ?? {}, field) &&
      fields[field as keyof Defaults] !== value));
  return <><form className="importer-panel" onSubmit={submit}><fieldset className="finance-stack importer-fieldset" disabled={saving}>
    <div><h3>Revisar candidato</h3><p className="muted">{confidenceLabels[candidate.confidence]} · {location(candidate.source)}</p></div>
    <Evidence candidate={candidate} selection={selection} />
    {!!Object.keys(suggestions).length && <div className="finance-actions"><Button type="button" variant="outline" onClick={() => {
      revise();
      const suggested = suggestions as Defaults;
      const card = cards.find(row => row.id === suggested.cardId);
      setFields(previous => ({ ...previous, ...suggested, ...(card ? {
        invoiceId: undefined, ...(previous.nature === "card" ? { accountId: card.accountId } : {}),
      } : {}) }));
    }}>Preencher sugestões locais</Button></div>}
    {related.length > 0 && <p><strong>Registros relacionados</strong> · {hidden ? related.length + " vínculo(s)" : related.map(row => row.description).join(" · ")}</p>}
    {candidate.issues.length > 0 && <div className="importer-issue" data-severity="notice">
      <strong>Avisos da origem</strong><ul>{[...new Set(candidate.issues)].map(issue => <li key={issue}>{issue}</li>)}</ul>
    </div>}
    <div aria-live="polite">
      {blocked.length > 0 && <div className="importer-issue" data-severity="blocked">
        <strong>Impedimentos da linha</strong><ul>{blocked.map(issue => <li key={issue}>{issue}</li>)}</ul>
      </div>}
    </div>
    <div className="importer-grid">
      <label>Descrição<PrivateInput as={Input} aria-label="Descrição" aria-invalid={invalid("description")} maxLength={100} value={fields.description ?? ""}
        onChange={event => set("description", event.currentTarget.value)} /></label>
      {date("Data da operação", "operationDate")}
      {period("Mês de referência", "period")}
      <label>Valor<MoneyInput aria-label="Valor" aria-invalid={invalid("amountCents")} value={amount} onChange={value => { revise(); setAmount(value); }} /></label>
      <Picker label="Sinal do valor" value={negative ? "−" : "+"} choices={[{ id: "+", label: "Positivo" }, { id: "−", label: "Negativo" }]}
        onChange={value => { revise(); setNegative(value === "−"); }} />
      <Picker label="Tipo" invalid={invalid("nature")} value={fields.nature} choices={Object.entries(natureLabels).map(([id, label]) => ({ id, label }))}
        onChange={value => set("nature", value as Nature || undefined)} />
      <Picker label="Moeda" invalid={invalid("currency")} value={fields.currency} choices={[...new Set(["BRL", fields.currency].filter((v): v is string => !!v))]
        .map(id => ({ id, label: id }))} onChange={value => set("currency", value || undefined)} />
      <Picker label="Categoria" invalid={invalid("categoryId")} value={fields.categoryId === null ? "none" : fields.categoryId} choices={[
        { id: "none", label: "Sem categoria" }, ...asChoices(ledger?.categories.filter(item => !item.archived) ?? [], "Categoria"),
      ]} onChange={value => set("categoryId", value === "none" ? null : value || undefined)} />
      {fields.nature !== "card" && <Picker label="Conta" invalid={invalid("accountId")} value={fields.accountId} choices={accountChoices} onChange={value => set("accountId", value || undefined)} />}
      {fields.nature === "investment" && <>
        <Picker label="Investimento" invalid={invalid("investmentId")} value={fields.investmentId} choices={(state.investments?.items ?? [])
          .filter(item => !item.archived || item.id === fields.investmentId)
          .map((item, i) => ({ id: item.id, label: hidden ? "Investimento " + (i + 1) : item.name }))}
          onChange={value => set("investmentId", value || undefined)} />
        <Picker label="Aplicação ou resgate" invalid={invalid("investmentKind")} value={investmentKindOf(candidate, draft)}
          choices={[{ id: "deposit", label: "Aplicação (sai da conta)" }, { id: "withdrawal", label: "Resgate (volta para a conta)" }]}
          onChange={value => set("investmentKind", (value || undefined) as ConfirmedFields["investmentKind"])} />
      </>}
      {fields.nature !== "card" && fields.nature !== "investment" && <Picker label="Situação" invalid={invalid("status")} value={fields.status} choices={[{ id: "pending", label: "Pendente" },
        { id: "settled", label: "Liquidada" }, { id: "cancelled", label: "Cancelada – revisar na origem" }]}
        onChange={value => set("status", (value || undefined) as ConfirmedFields["status"])} />}
      {date("Vencimento", "dueDate")}
      {((fields.nature !== "card" && fields.nature !== "investment") || fields.settlementDate) && date("Data efetiva da liquidação", "settlementDate")}
      {fields.nature === "transfer" && <>
        <Picker label="Conta de destino" invalid={invalid("destinationId")} value={fields.destinationId} choices={accountChoices} onChange={value => set("destinationId", value || undefined)} />
        <Picker label="Outro lado da transferência" value={peer} choices={peerChoices()} empty="Sem correspondência selecionada"
          onChange={value => { revise(); setPeer(value); }} />
        <p className="muted">Para vincular dois lados, revise e selecione também a outra linha.</p>
      </>}
      {(fields.nature === "card" || fields.nature === "invoice-payment" || fields.nature === "reversal") && <>
        <Picker label="Cartão" invalid={invalid("cardId")} value={fields.cardId} choices={asChoices(cards, "Cartão")} onChange={value => {
          revise();
          setManual(previous => new Set(previous).add("cardId"));
          const card = cards.find(item => item.id === value);
          setFields(previous => ({ ...previous, cardId: card?.id, invoiceId: undefined,
            accountId: previous.nature === "card" ? card?.accountId : previous.accountId }));
        }} />
        {period("Mês da fatura", "invoicePeriod")}
      </>}
      {fields.nature === "card" && <>
        <p className="muted">Indique se a compra foi lançada ou ainda é prevista. A quitação da fatura é outra movimentação.</p>
        {invalid("accountId") && cards.some(card => card.id === fields.cardId &&
          ledger?.accounts.some(account => account.id === card.accountId && account.type === "credit_card" && !account.archived)) &&
          <div className="finance-actions"><Button type="button" variant="outline"
            onClick={() => set("accountId", cards.find(card => card.id === fields.cardId)?.accountId)}>
            Usar conta vinculada ao cartão
          </Button></div>}
        <Picker label="Compra no cartão" invalid={invalid("cardConfirmed")} value={fields.cardConfirmed === undefined ? "" : String(fields.cardConfirmed)}
          choices={[{ id: "true", label: "Confirmada" }, { id: "false", label: "Prevista" }]}
          onChange={value => set("cardConfirmed", value ? value === "true" : undefined)} />
        {candidate.fields.installment.value && <p>Parcela {candidate.fields.installment.value.number ?? "?"} de {candidate.fields.installment.value.count ?? "?"}</p>}
        <label>Referência comum às parcelas<PrivateInput as={Input} aria-label="Referência comum às parcelas" value={purchaseKey}
          maxLength={100} onChange={event => { revise(); setPurchaseKey(event.currentTarget.value); }} /></label>
        <label>Valor original da compra<MoneyInput aria-label="Valor original da compra" value={purchaseValue}
          onChange={value => { revise(); setPurchaseValue(value); }} /></label>
      </>}
      {fields.nature === "invoice-payment" && <>
        <Picker label="Fatura existente" invalid={invalid("invoiceId")} value={fields.invoiceId} choices={invoices.map((invoice, i) => ({
          id: invoice.id, label: hidden ? "Fatura " + (i + 1) : invoice.period + " · " + (cards.find(card => card.id === invoice.cardId)?.name ?? "Cartão"),
        }))} onChange={value => set("invoiceId", value || undefined)} />
        <label className="importer-check"><input type="checkbox" checked={fields.advance === true} onChange={event => set("advance", event.currentTarget.checked)} /> Pagamento antecipado</label>
      </>}
      {fields.nature === "reversal" && <Picker label="Movimentação original do estorno" invalid={invalid("reversesId")} value={fields.reversesId} choices={reversals} onChange={value => set("reversesId", value || undefined)} />}
      {fields.nature === "reimbursement" && <Picker label="Reembolso existente" invalid={invalid("reimbursementOperationId")} value={fields.reimbursementOperationId} choices={asChoices(
        ops.filter(item => item.type === "reimbursement" && !item.cancelled).map(item => ({ id: item.id, name: item.description })), "Reembolso",
      )} onChange={value => set("reimbursementOperationId", value || undefined)} />}
    </div>
    {(copyDate || onCatalogCommit) && <div className="finance-actions">
      {copyDate && <Button type="button" variant="outline" disabled={saving} onClick={() => {
        if (window.confirm("Você confirma que a liquidação ocorreu na mesma data da operação?"))
          set("settlementDate", fields.operationDate);
      }}>Copiar data da operação para a liquidação</Button>}
      {onCatalogCommit && <>
        {fields.nature !== "card" && <Button type="button" variant="outline" disabled={saving}
          onClick={event => openCatalog("finance", event.currentTarget)}>Cadastrar conta</Button>}
        <Button type="button" variant="outline" disabled={saving}
          onClick={event => openCatalog("categories", event.currentTarget)}>Cadastrar categoria</Button>
      </>}
    </div>}
    {(fields.nature === "card" || fields.nature === "invoice-payment") && <label className="importer-check">
      <input type="checkbox" checked={acceptPeriod} onChange={event => setAcceptPeriod(event.currentTarget.checked)} /> Confirmo o mês e o vencimento indicados pela origem
    </label>}
    {report?.duplicate.status === "possible" && changedSincePreview &&
      <p className="muted">Prepare o impacto novamente para conferir a duplicidade com os campos atualizados.</p>}
    {report?.duplicate.status === "possible" && !changedSincePreview && <label className="importer-check">
      <input type="checkbox" checked={allowSimilar} onChange={event => setAllowSimilar(event.currentTarget.checked)} /> Confirmei que é uma movimentação diferente da existente
    </label>}
    <label className="importer-check"><input type="checkbox" checked={reviewed} onChange={event => setReviewed(event.currentTarget.checked)} /> Conferi as informações desta linha</label>
    {learning && reviewed && manual.size > 0 && <label className="importer-check"><input type="checkbox" checked={learn}
      onChange={event => setLearn(event.currentTarget.checked)} /> Aprender com minhas correções de conta, cartão ou categoria</label>}
    {error && <p role="alert" className="field-error">{error}</p>}
    <div className="finance-actions"><Button type="submit" disabled={saving || isBlockedDuplicate(report?.duplicate.status)}>Salvar revisão</Button>
      <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>Voltar à lista</Button></div>
  </fieldset></form>{creation && onCatalogCommit && <div ref={catalogSection} className="finance-stack importer-panel">
    <fieldset className="importer-fieldset" disabled={saving}>
      <CatalogSettings key={creation} section={creation} creationOnly state={state} onCommit={async next => {
        setSaving(true);
        try {
          if (!await onCatalogCommit(next)) return false;
          const account = next.entryLedger?.accounts.find(item => !ledger?.accounts.some(row => row.id === item.id));
          const category = next.entryLedger?.categories.find(item => !ledger?.categories.some(row => row.id === item.id));
          if (account && !fields.accountId) set("accountId", account.id);
          if (category && fields.nature && category.types.some(type => type === fields.nature) && fields.categoryId === undefined)
            set("categoryId", category.id);
          closeCatalog();
          return true;
        } finally { setSaving(false); }
      }} />
    </fieldset>
    <Button type="button" variant="outline" disabled={saving} onClick={closeCatalog}>Voltar à edição da linha</Button>
  </div>}</>;
}
