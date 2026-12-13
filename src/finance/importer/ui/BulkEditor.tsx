import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import type { LedgerDraft } from "../../entry-system/contracts";
import { useDisplayMoney, usePrivacy } from "../../privacy";
import { associationFields, associationSource, canSetCardStatus, installmentPart, invoiceDiverges, isBulkEligible, sourceOriginal, sourceRate, sourceReimbursement, type Association, type BulkRules, type finishBulkDraft } from "../integration/bulk";
import type { ImportSelection, PreviewRow } from "../integration/contracts";
import { reviewedFields, validationCatalog, type ValidationCatalog } from "../integration/validate";
import type { Candidate } from "../interpretation/contracts";
import { rawText } from "../interpretation/normalize";
import { fileName, location, sheetName } from "./presentation";

export type BulkScope = { id: string; label: string; candidates: Candidate[] };
export type BulkResult = ReturnType<typeof finishBulkDraft>;
type Option = { id: string; label: string };
type Mapping = { id: number; source?: string; target: string };
const fields = {
  accountId: "Conta", cardId: "Cartão", categoryId: "Categoria", currency: "Moeda",
  cardConfirmed: "Situação da compra", status: "Situação financeira", settlementDate: "Data efetiva da liquidação",
  invoicePeriod: "Fatura do cartão", purchase: "Compra parcelada", interest: "Juros calculados",
  reimbursement: "Reembolsos a receber",
};
const emptySource = "Sem identificação na origem";
const cardActions = new Set(["cardConfirmed", "invoicePeriod", "purchase"]);

function FullSelect({ label, value, options, onChange, disabled, invalid }: {
  label: string; value: string; options: Option[]; onChange: (value: string) => void; disabled?: boolean; invalid?: boolean;
}) {
  return <label>{label}<span className="importer-select">
    <select aria-label={label} value={value} disabled={disabled} aria-invalid={invalid || undefined}
      onChange={event => onChange(event.currentTarget.value)}>
      {options.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
    </select>
    <span aria-hidden="true" className="importer-select-text">{options.find(item => item.id === value)?.label}</span>
  </span></label>;
}

export function bulkOpportunities(candidates: readonly Candidate[], edits: ReadonlyMap<string, ImportSelection>,
  reports: ReadonlyMap<string, PreviewRow>, catalog?: ValidationCatalog) {
  const sources = { accountId: new Set<string>(), cardId: new Set<string>(), categoryId: new Set<string>() };
  const natures = new Set<string>();
  let currency = false, status = false, settlement = false, settlementAfterStatus = false, cardStatus = false, eligible = 0;
  let invoiceFromCard = false, installments = false, interest = false, reimbursements = false;
  for (const candidate of candidates) {
    const edit = edits.get(candidate.id);
    const fields = reviewedFields(candidate, edit ?? { candidateId: candidate.id });
    if (edit?.reviewed || !isBulkEligible(candidate, fields, reports.get(candidate.id))) continue;
    eligible++;
    cardStatus ||= canSetCardStatus(candidate, fields, edit);
    invoiceFromCard ||= !!catalog && invoiceDiverges(candidate, fields, catalog);
    installments ||= !!installmentPart(candidate, fields);
    reimbursements ||= !fields.reimbursement && !!sourceReimbursement(candidate);
    interest ||= !!installmentPart(candidate, fields) && sourceOriginal(candidate) === undefined && (sourceRate(candidate) ?? 0) > 0;
    const cash = fields.nature !== "card";
    for (const field of associationFields) {
      if (fields[field] === undefined && !Object.hasOwn(edit?.fields ?? {}, field) &&
        (field === "categoryId" || (field === "accountId" ? cash : !cash)))
        sources[field].add(associationSource(candidate, field));
    }
    if (fields.nature && fields.categoryId === undefined) natures.add(fields.nature);
    currency ||= candidate.fields.currency.confidence !== "secure" && !Object.hasOwn(edit?.fields ?? {}, "currency");
    const statusPending = fields.status === undefined && typeof candidate.original.status?.raw !== "boolean" && !rawText(candidate.original.status);
    const datePending = fields.settlementDate === undefined && !rawText(candidate.original.settlementDate);
    status ||= cash && statusPending;
    settlement ||= cash && datePending && fields.status === "settled";
    settlementAfterStatus ||= cash && datePending && statusPending;
  }
  return { sources, natures, currency, status, settlement, settlementAfterStatus, cardStatus, invoiceFromCard, installments, interest, reimbursements, eligible };
}

export function BulkEditor({ scope, scopes, ledger, issueField, edits, reports, preview, rememberEnabled, automatic, busy, onPreview, onChange, onApply, onCancel }: {
  scope?: BulkScope; scopes: BulkScope[]; ledger: LedgerDraft; preview?: BulkResult; busy: boolean; automatic: boolean;
  issueField?: string; edits: ReadonlyMap<string, ImportSelection>; reports: ReadonlyMap<string, PreviewRow>;
  onPreview: (candidates: Candidate[], rules: BulkRules) => void;
  onChange: () => void; onApply: () => void; onCancel: () => void; rememberEnabled?: boolean;
}) {
  const { hidden } = usePrivacy();
  const money = useDisplayMoney();
  const [origin, setOrigin] = useState("");
  const [settings, setSettings] = useState<BulkRules>({});
  const [mappings, setMappings] = useState<Partial<Record<Association, Mapping[]>>>({});
  const nextId = useRef(1);
  const effective = scope ?? (scopes.length === 1 ? scopes[0] : scopes.find(item => item.id === origin));
  const catalog = useMemo(() => validationCatalog(ledger), [ledger]);
  const opportunities = useMemo(() => bulkOpportunities(effective?.candidates ?? [], edits, reports, catalog), [effective, edits, reports, catalog]);
  // Card problems usually come together: opening one of them also offers the other card actions.
  const show = (field: string) => !issueField || issueField === field ||
    (cardActions.has(issueField) && cardActions.has(field));
  const targets = {
    accountId: ledger.accounts.filter(item => !item.archived && item.type !== "credit_card"),
    cardId: ledger.cards.filter(item => !item.archived && ledger.accounts.some(
      account => account.id === item.accountId && account.type === "credit_card" && !account.archived)),
    categoryId: ledger.categories.filter(item => !item.archived && item.types.some(type => opportunities.natures.has(type))),
  };
  function changeSetting<K extends keyof BulkRules>(field: K, value: BulkRules[K]) {
    onChange();
    setSettings(previous => ({
      ...previous,
      ...(field === "status" || field === "settlement" ? { authorizeSettlement: undefined } : {}),
      ...(field === "cardConfirmed" ? { authorizeCardStatus: undefined } : {}),
      ...(field === "invoiceFromCard" ? { authorizeInvoiceFromCard: undefined } : {}),
      ...(field === "groupInstallments" ? { authorizeInstallments: undefined, interestFromRate: undefined, authorizeInterest: undefined } : {}),
      ...(field === "interestFromRate" ? { authorizeInterest: undefined } : {}),
      ...(field === "reimbursementsFromSource" ? { authorizeReimbursements: undefined } : {}),
      [field]: value,
    }));
  }
  function changeMappings(field: Association, rows: Mapping[]) {
    onChange();
    setMappings(previous => ({ ...previous, [field]: rows }));
  }
  function sourceLabel(field: Association, source: string) {
    return !source ? emptySource : hidden ? fields[field] + " da origem " + ([...opportunities.sources[field]].indexOf(source) + 1) : source;
  }
  function targetLabel(field: Association, id: string | null) {
    if (id === null) return "Sem categoria";
    const index = targets[field].findIndex(entry => entry.id === id);
    return index < 0 ? "Cadastro indisponível" : hidden ? fields[field] + " " + (index + 1) : targets[field][index].name;
  }
  const available = associationFields.filter(field => show(field) && opportunities.sources[field].size > 0 &&
    (field === "categoryId" || targets[field].length > 0));
  const canSetDate = (show("settlementDate") || issueField === "status") &&
    (opportunities.settlement || (opportunities.settlementAfterStatus && settings.status === "settled"));
  const showCardStatus = show("cardConfirmed") && opportunities.cardStatus;
  const showInvoice = (show("invoicePeriod") || issueField === "period") && opportunities.invoiceFromCard;
  const showInstallments = show("purchase") && opportunities.installments;
  const showReimbursements = show("reimbursement") && opportunities.reimbursements;
  const showInterest = showInstallments && opportunities.interest && settings.groupInstallments === true;
  const rules: BulkRules = {
    currency: show("currency") && opportunities.currency ? settings.currency : undefined,
    status: show("status") && opportunities.status ? settings.status : undefined,
    settlement: canSetDate ? settings.settlement : undefined,
    cardConfirmed: showCardStatus ? settings.cardConfirmed : undefined,
    authorizeCardStatus: settings.authorizeCardStatus,
    authorizeSettlement: settings.authorizeSettlement,
    invoiceFromCard: showInvoice ? settings.invoiceFromCard : undefined,
    authorizeInvoiceFromCard: settings.authorizeInvoiceFromCard,
    groupInstallments: showInstallments ? settings.groupInstallments : undefined,
    authorizeInstallments: settings.authorizeInstallments,
    interestFromRate: showInterest ? settings.interestFromRate : undefined,
    authorizeInterest: settings.authorizeInterest,
    reimbursementsFromSource: showReimbursements ? settings.reimbursementsFromSource : undefined,
    authorizeReimbursements: settings.authorizeReimbursements,
    review: !automatic && opportunities.eligible > 0 && settings.review,
    remember: settings.remember,
  };
  let incomplete = false, hasAssociation = false, canRemember = false;
  for (const field of available) {
    const rows = mappings[field]?.filter(row => row.target) ?? [];
    incomplete ||= rows.some(row => row.source === undefined);
    const associations = rows.flatMap(row => row.source === undefined ? [] :
      [{ source: row.source, value: row.target === "none" ? null : row.target }]);
    if (associations.length) {
      rules[field] = associations;
      hasAssociation = true;
      canRemember ||= associations.some(({ source, value }) => !!source && value !== null);
    }
  }
  const requestReady = hasAssociation || rules.currency || rules.status || rules.settlement || rules.review || typeof rules.cardConfirmed === "boolean" ||
    rules.invoiceFromCard || rules.groupInstallments || rules.reimbursementsFromSource;
  const requiresAuthorization = rules.status === "settled" || !!rules.settlement;
  const generalRules = ([["cardConfirmed", typeof rules.cardConfirmed === "boolean"], ["currency", rules.currency], ["status", rules.status], ["settlementDate", rules.settlement],
    ["invoicePeriod", rules.invoiceFromCard], ["purchase", rules.groupInstallments], ["interest", rules.interestFromRate], ["reimbursement", rules.reimbursementsFromSource]] as const)
    .filter(([, configured]) => configured);
  const byId = useMemo(() => new Map(effective?.candidates.map(candidate => [candidate.id, candidate])), [effective]);

  return <section className="finance-stack importer-panel" aria-label="Edição em massa">
    {effective && (scope || scopes.length === 1) && <p><strong>{effective.label}</strong> · {effective.candidates.length} candidato(s)</p>}
    {!scope && scopes.length > 1 && <FullSelect label="Arquivo, planilha ou região" value={origin} disabled={busy}
      options={[{ id: "", label: "Escolher origem" }, ...scopes.map(item => ({
        id: item.id, label: item.label + " · " + item.candidates.length + " candidato(s)",
      }))]} onChange={value => {
        setOrigin(value);
        setSettings({});
        setMappings({});
        onChange();
      }} />}
    {effective && <p className="muted">Os vínculos preenchem campos pendentes e preservam escolhas manuais e dados comprovados.</p>}
    {(!effective && !scopes.length || effective && !opportunities.eligible) &&
      <p className="muted">Nenhuma movimentação deste escopo aceita edição coletiva. Confira as pendências na revisão individual.</p>}
    <fieldset className="importer-fieldset finance-stack" disabled={!effective || busy}>
      {available.map(field => {
        const label = fields[field];
        const sources = [...opportunities.sources[field]];
        const rows = mappings[field] ?? [{ id: 0, source: sources.length === 1 ? sources[0] : sources.includes("") ? "" : undefined, target: "" }];
        const sourceOptions = [{ id: "", label: "Escolher identificação" }, ...sources.map((source, index) => ({
          id: String(index), label: sourceLabel(field, source),
        }))];
        const targetOptions = [{ id: "", label: "Manter como está" },
          ...(field === "categoryId" ? [{ id: "none", label: "Sem categoria" }] : []),
          ...targets[field].map(item => ({ id: item.id, label: targetLabel(field, item.id) }))];
        return <fieldset key={field} className="importer-bulk-associations">
          <legend>{label}</legend>
          {rows.map((row, index) => {
            const suffix = index ? " " + (index + 1) : "";
            const conflicting = preview?.conflicts.some(conflict => conflict.field === field && conflict.source === row.source);
            function update(patch: Partial<Mapping>) {
              changeMappings(field, rows.map(item => item.id === row.id ? { ...item, ...patch } : item));
            }
            return <div className="finance-stack" key={row.id}>
              <div className="importer-grid">
                <FullSelect label={label + " na origem" + suffix} value={row.source === undefined ? "" : String(sources.indexOf(row.source))}
                  options={sourceOptions} invalid={conflicting}
                  onChange={value => update({ source: value ? sources[Number(value)] : undefined })} />
                <FullSelect label={label + " a aplicar" + suffix} value={row.target} options={targetOptions} invalid={conflicting}
                  onChange={target => update({ target })} />
              </div>
              {rows.length > 1 && <div className="finance-actions"><Button variant="ghost" size="sm"
                aria-label={"Remover associação de " + label.toLowerCase() + " " + (index + 1)}
                onClick={() => changeMappings(field, rows.filter(item => item.id !== row.id))}>Remover associação</Button></div>}
            </div>;
          })}
          {rows.length < sources.length && <div className="finance-actions"><Button variant="outline" size="sm"
            onClick={() => {
              const source = sources.find(value => !rows.some(row => row.source === value));
              changeMappings(field, [...rows, { id: nextId.current++, source, target: "" }]);
            }}>Adicionar associação de {label.toLowerCase()}</Button></div>}
        </fieldset>;
      })}
      {((show("currency") && opportunities.currency) || (show("status") && opportunities.status) || canSetDate || showCardStatus ||
        showInvoice || showInstallments || showReimbursements) && <div className="importer-grid">
        {show("currency") && opportunities.currency && <FullSelect label="Moeda padrão" value={rules.currency ?? ""}
          options={[{ id: "", label: "Manter como está" }, { id: "BRL", label: "BRL quando a origem não informa a moeda" }]}
          onChange={value => changeSetting("currency", value ? "BRL" : undefined)} />}
        {show("status") && opportunities.status && <FullSelect label="Situação financeira pendente de revisão" value={rules.status ?? ""}
          options={[{ id: "", label: "Manter como está" }, { id: "pending", label: "Pendente" }, { id: "settled", label: "Liquidada" }]}
          onChange={value => changeSetting("status", (value || undefined) as BulkRules["status"])} />}
        {showCardStatus && <FullSelect label="Situação da compra" value={typeof rules.cardConfirmed === "boolean" ? String(rules.cardConfirmed) : ""}
          options={[{ id: "", label: "Manter como está" }, { id: "true", label: "Confirmada" }, { id: "false", label: "Prevista" }]}
          onChange={value => changeSetting("cardConfirmed", value ? value === "true" : undefined)} />}
        {showInvoice && <FullSelect label="Fatura das compras no cartão" value={rules.invoiceFromCard ? "card" : ""}
          options={[{ id: "", label: "Manter como está" }, { id: "card", label: "Usar a fatura calculada pelo cartão" }]}
          onChange={value => changeSetting("invoiceFromCard", value ? true : undefined)} />}
        {showInstallments && <FullSelect label="Parcelas da mesma compra" value={rules.groupInstallments ? "group" : ""}
          options={[{ id: "", label: "Manter como está" }, { id: "group", label: "Agrupar parcelas completas e somar o valor" }]}
          onChange={value => changeSetting("groupInstallments", value ? true : undefined)} />}
        {showInterest && <FullSelect label="Valor à vista das compras com juros" value={rules.interestFromRate ? "rate" : ""}
          options={[{ id: "", label: "Usar a soma das parcelas" }, { id: "rate", label: "Calcular pela taxa de juros da origem" }]}
          onChange={value => changeSetting("interestFromRate", value ? true : undefined)} />}
        {showReimbursements && <FullSelect label="Reembolsos informados na origem" value={rules.reimbursementsFromSource ? "pending" : ""}
          options={[{ id: "", label: "Manter como está" }, { id: "pending", label: "Registrar como a receber" }]}
          onChange={value => changeSetting("reimbursementsFromSource", value ? true : undefined)} />}
        {canSetDate && <FullSelect label="Regra da data efetiva" value={rules.settlement?.mode ?? ""}
          options={[{ id: "", label: "Manter como está" }, { id: "operation", label: "Mesma data de cada operação" },
            { id: "fixed", label: "Usar uma data comprovada" }]}
          onChange={mode => changeSetting("settlement", mode === "operation" ? { mode } : mode === "fixed" ? { mode, date: "" } : undefined)} />}
        {rules.settlement?.mode === "fixed" && <label>Data efetiva da liquidação<DatePicker aria-label="Data efetiva da liquidação"
          value={rules.settlement.date} max={new Date().toISOString().slice(0, 10)}
          onChange={event => changeSetting("settlement", { mode: "fixed", date: event.currentTarget.value })} /></label>}
      </div>}
      {typeof rules.cardConfirmed === "boolean" && <label className="importer-check">
        <input type="checkbox" checked={rules.authorizeCardStatus === true}
          onChange={event => changeSetting("authorizeCardStatus", event.currentTarget.checked)} />
        Confirmei a situação indicada para as compras elegíveis. Rótulos como “Pago” ou “Pendente” não comprovam essa situação.
      </label>}
      {rules.invoiceFromCard && <label className="importer-check">
        <input type="checkbox" checked={rules.authorizeInvoiceFromCard === true}
          onChange={event => changeSetting("authorizeInvoiceFromCard", event.currentTarget.checked)} />
        Confirmo usar a fatura calculada pelo fechamento e vencimento do cartão no lugar da competência informada na origem.
      </label>}
      {rules.groupInstallments && <label className="importer-check">
        <input type="checkbox" checked={rules.authorizeInstallments === true}
          onChange={event => changeSetting("authorizeInstallments", event.currentTarget.checked)} />
        Confirmo que as parcelas de cada grupo pertencem à mesma compra e que o valor da compra é a soma delas. Se houve juros, ajuste o valor individualmente.
      </label>}
      {rules.interestFromRate && <label className="importer-check">
        <input type="checkbox" checked={rules.authorizeInterest === true}
          onChange={event => changeSetting("authorizeInterest", event.currentTarget.checked)} />
        Confirmo calcular o valor à vista pela taxa mensal informada na origem, pela tabela Price, com a primeira parcela um mês após a compra.
      </label>}
      {rules.reimbursementsFromSource && <label className="importer-check">
        <input type="checkbox" checked={rules.authorizeReimbursements === true}
          onChange={event => changeSetting("authorizeReimbursements", event.currentTarget.checked)} />
        Confirmo registrar os reembolsos informados na origem como valores a receber das pessoas indicadas. Nada é marcado como recebido.
      </label>}
      {requiresAuthorization && <label className="importer-check"><input type="checkbox" checked={rules.authorizeSettlement === true}
        onChange={event => changeSetting("authorizeSettlement", event.currentTarget.checked)} />
        Confirmo que as movimentações elegíveis foram liquidadas conforme as datas indicadas</label>}
      {!automatic && opportunities.eligible > 0 && <label className="importer-check"><input type="checkbox" checked={rules.review === true}
        onChange={event => changeSetting("review", event.currentTarget.checked)} />
        Conferi as evidências e autorizo marcar como revisadas as linhas elegíveis</label>}
      {rememberEnabled && (canRemember || rules.currency) && <label className="importer-check"><input type="checkbox" checked={rules.remember === true}
        onChange={event => changeSetting("remember", event.currentTarget.checked)} />
        Memorizar associações identificadas e moeda para origens compatíveis</label>}
    </fieldset>
    {preview && <section className="finance-stack importer-summary" aria-label="Prévia da edição coletiva">
      {preview.conflicts.length > 0 ? <div role="alert" className="importer-issue" data-severity="blocked">
        <p>Escolha um destino por identificação em cada tipo de vínculo.</p>
        <ul>{preview.conflicts.map(({ field, source }) => <li key={field + ":" + source}>
          {fields[field]} da origem “{sourceLabel(field, source)}” tem mais de um destino.
        </li>)}</ul>
      </div> : <>
        <p role="status">{preview.changes.length} alterado(s) · {preview.preserved} preservado(s) · {preview.incompatible} ignorado(s) por incompatibilidade</p>
        {rules.review && <p>{preview.reviewed} revisão(ões) confirmável(is) · {preview.individualReview} linha(s) exigem revisão individual</p>}
        {preview.associationCounts.length + generalRules.length > 0 &&
          <ul aria-label="Movimentações afetadas por regra" className="importer-rule-counts">
          {preview.associationCounts.map(({ field, source, value, affected }) => <li key={field + ":" + source}>
            {fields[field]} · {sourceLabel(field, source)} → {targetLabel(field, value)} · {affected} movimentação(ões)
          </li>)}
          {generalRules.map(([field]) => <li key={field}>
              {field === "interest"
                ? <>{fields[field]} · {preview.fieldCounts.interest ?? 0} compra(s) · {money(preview.interestCents)}</>
                : <>{fields[field]} · {preview.fieldCounts[field] ?? 0} movimentação(ões)</>}
            </li>)}
        </ul>}
        {!!preview.changes.length && <details><summary>Exemplos das linhas que serão alteradas</summary>
          <ul>{preview.changes.slice(0, 5).map(change => {
            const candidate = byId.get(change.id)!;
            return <li key={change.id}>{fileName(candidate.source.file, hidden)} · {sheetName(candidate.source, hidden)} · {location(candidate.source)}</li>;
          })}</ul>
        </details>}
        <p className="muted">Aplicar atualiza o rascunho. Para gravar, prepare e confirme o impacto financeiro.</p>
      </>}
    </section>}
    <div className="finance-actions">
      <Button variant={preview ? "outline" : "default"}
        disabled={(typeof rules.cardConfirmed === "boolean" && !rules.authorizeCardStatus) ||
          (rules.invoiceFromCard && !rules.authorizeInvoiceFromCard) || (rules.groupInstallments && !rules.authorizeInstallments) ||
          (rules.interestFromRate && !rules.authorizeInterest) ||
          (rules.reimbursementsFromSource && !rules.authorizeReimbursements) || !effective?.candidates.length || !requestReady || incomplete || busy || (requiresAuthorization && !rules.authorizeSettlement) ||
          (rules.settlement?.mode === "fixed" && !rules.settlement.date)}
        onClick={() => effective && onPreview(effective.candidates, { ...rules, remember: (canRemember || !!rules.currency) && rules.remember })}>Revisar edição coletiva</Button>
      {preview && !preview.conflicts.length && <Button disabled={!preview.changes.length || busy} onClick={onApply}>Aplicar ao rascunho</Button>}
      <Button variant="outline" onClick={onCancel}>Cancelar edição coletiva</Button>
    </div>
  </section>;
}
