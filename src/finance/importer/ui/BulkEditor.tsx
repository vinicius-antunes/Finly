import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import type { LedgerDraft } from "../../entry-system/contracts";
import { usePrivacy } from "../../privacy";
import { associationSource, type Association, type BulkRules, type finishBulkDraft } from "../integration/bulk";
import type { Candidate } from "../interpretation/contracts";
import { fileName, location, sheetName } from "./presentation";

export type BulkScope = { id: string; label: string; candidates: Candidate[] };
export type BulkResult = ReturnType<typeof finishBulkDraft>;
const fields = {
  accountId: "Conta", cardId: "Cartão", categoryId: "Categoria", currency: "Moeda",
  status: "Situação financeira", settlementDate: "Data efetiva da liquidação",
};

export function BulkEditor({ scope, scopes, ledger, preview, rememberEnabled, busy, onPreview, onChange, onApply, onCancel }: {
  scope?: BulkScope; scopes: BulkScope[]; ledger: LedgerDraft; preview?: BulkResult; busy: boolean;
  onPreview: (candidates: Candidate[], rules: BulkRules) => void;
  onChange: () => void; onApply: () => void; onCancel: () => void;
  rememberEnabled?: boolean;
}) {
  const { hidden } = usePrivacy();
  const [origin, setOrigin] = useState("");
  const [rules, setRules] = useState<BulkRules>({});
  const [sourceLabels, setSourceLabels] = useState<Partial<Record<Association, string>>>({});
  const effective = scope ?? scopes.find(item => item.id === origin);
  const sourceValues = useMemo(() => {
    const map = { accountId: new Set<string>(), cardId: new Set<string>(), categoryId: new Set<string>() };
    for (const candidate of effective?.candidates ?? []) {
      for (const field of Object.keys(map) as Association[]) {
        const name = associationSource(candidate, field);
        if (name) map[field].add(name);
      }
    }
    return map;
  }, [effective]);

  function update<K extends keyof BulkRules>(field: K, value: BulkRules[K]) {
    onChange();
    setRules(previous => ({ ...previous, [field]: value }));
  }
  function associate(field: Association, entries: readonly { id: string; name: string }[], optional = false) {
    const label = fields[field], labels = [...sourceValues[field]];
    return <>
      <label>{label} na origem<select value={sourceLabels[field] ?? ""} onChange={event => {
        const value = event.currentTarget.value;
        const source = labels[Number(value || -1)] ?? "";
        setSourceLabels(previous => ({ ...previous, [field]: value }));
        if (rules[field]) update(field, { ...rules[field], source });
      }}>
        <option value="">Sem identificação na origem</option>
        {labels.map((name, index) => <option key={index} value={index}>{hidden ? `${label} da origem ${index + 1}` : name}</option>)}
      </select></label>
      <label>{label} a aplicar<select value={rules[field]?.value === null ? "none" : rules[field]?.value ?? ""} onChange={event => {
        const value = event.currentTarget.value;
        const source = labels[Number(sourceLabels[field] || -1)] ?? "";
        update(field, !value ? undefined : { source, value: value === "none" ? null : value });
      }}>
        <option value="">Manter como está</option>
        {optional && <option value="none">Sem categoria</option>}
        {entries.map((item, index) => <option key={item.id} value={item.id}>{hidden ? `${label} ${index + 1}` : item.name}</option>)}
      </select></label>
    </>;
  }
  const requestReady = rules.accountId || rules.cardId || rules.categoryId || rules.currency || rules.status || rules.settlement || rules.review;
  const requiresAuthorization = rules.status === "settled" || !!rules.settlement;
  const counts = new Map<string, number>();
  for (const change of preview?.changes ?? [])
    for (const field of change.fields)
      if (field in fields) counts.set(field, (counts.get(field) ?? 0) + 1);
  const byId = useMemo(() => new Map(effective?.candidates.map(candidate => [candidate.id, candidate])), [effective]);
  return <section className="finance-stack importer-panel" aria-label="Edição em massa">
    {scope ? <p><strong>{scope.label}</strong> · {scope.candidates.length} candidato(s)</p> :
      <label>Arquivo, planilha ou região<select autoFocus value={origin} onChange={event => {
        setOrigin(event.currentTarget.value);
        setRules({});
        setSourceLabels({});
        onChange();
      }}>
        <option value="">Escolher origem</option>
        {scopes.map(item => <option key={item.id} value={item.id}>{item.label} · {item.candidates.length}</option>)}
      </select></label>}
    <p className="muted">As regras preenchem campos pendentes e preservam escolhas manuais e evidências da origem.</p>
    <fieldset className="importer-fieldset" disabled={!effective || busy}>
      <div className="importer-grid">
        {associate("accountId", ledger.accounts.filter(item => !item.archived && item.type !== "credit_card"))}
        {associate("cardId", ledger.cards.filter(item => !item.archived))}
        {associate("categoryId", ledger.categories.filter(item => !item.archived), true)}
        <label>Moeda padrão<select value={rules.currency ?? ""} onChange={event => update("currency", event.currentTarget.value ? "BRL" : undefined)}>
          <option value="">Manter como está</option><option value="BRL">BRL para valores sem moeda identificada</option>
        </select></label>
        <label>Situação financeira pendente de revisão<select value={rules.status ?? ""} onChange={event =>
          update("status", (event.currentTarget.value || undefined) as BulkRules["status"])}>
          <option value="">Manter como está</option><option value="pending">Pendente</option><option value="settled">Liquidada</option>
        </select></label>
        <label>Regra da data efetiva<select value={rules.settlement?.mode ?? ""} onChange={event => {
          const mode = event.currentTarget.value;
          update("settlement", mode === "operation" ? { mode } : mode === "fixed" ? { mode, date: "" } : undefined);
        }}>
          <option value="">Manter como está</option><option value="operation">Mesma data de cada operação</option><option value="fixed">Usar uma data comprovada</option>
        </select></label>
        {rules.settlement?.mode === "fixed" && <label>Data efetiva da liquidação<DatePicker aria-label="Data efetiva da liquidação"
          value={rules.settlement.date} max={new Date().toISOString().slice(0, 10)}
          onChange={event => update("settlement", { mode: "fixed", date: event.currentTarget.value })} /></label>}
      </div>
      {requiresAuthorization && <label className="importer-check"><input type="checkbox" checked={rules.authorizeSettlement === true}
        onChange={event => update("authorizeSettlement", event.currentTarget.checked)} />
        Confirmo que as movimentações elegíveis foram liquidadas conforme as datas indicadas</label>}
      <label className="importer-check"><input type="checkbox" checked={rules.review === true}
        onChange={event => update("review", event.currentTarget.checked)} />
        Conferi as evidências e autorizo marcar como revisadas as linhas elegíveis</label>
      {rememberEnabled && <label className="importer-check"><input type="checkbox" checked={rules.remember === true}
        onChange={event => update("remember", event.currentTarget.checked)} />
        Memorizar associações identificadas e moeda para origens compatíveis</label>}
    </fieldset>
    {preview && <section className="finance-stack importer-summary" aria-label="Prévia da edição coletiva">
      <p role="status">{preview.changes.length} alterado(s) · {preview.preserved} preservado(s) · {preview.incompatible} ignorado(s) por incompatibilidade</p>
      {rules.review && <p>{preview.reviewed} revisão(ões) confirmável(is) · {preview.individualReview} linha(s) exigem revisão individual</p>}
      {!!counts.size && <p>{[...counts].map(([field, count]) => fields[field as keyof typeof fields] + " · " + count).join(" | ")}</p>}
      {!!preview.changes.length && <details><summary>Exemplos das linhas que serão alteradas</summary>
        <ul>{preview.changes.slice(0, 5).map(change => {
          const candidate = byId.get(change.id)!;
          return <li key={change.id}>{fileName(candidate.source.file, hidden)} · {sheetName(candidate.source, hidden)} · {location(candidate.source)}</li>;
        })}</ul>
      </details>}
      <p className="muted">A aplicação altera somente o rascunho. A gravação exige uma nova prévia financeira e confirmação final.</p>
    </section>}
    <div className="finance-actions">
      <Button variant={preview ? "outline" : "default"}
        disabled={!effective?.candidates.length || !requestReady || busy || (requiresAuthorization && !rules.authorizeSettlement) ||
          (rules.settlement?.mode === "fixed" && !rules.settlement.date)}
        onClick={() => effective && onPreview(effective.candidates, rules)}>Revisar edição coletiva</Button>
      {preview && <Button disabled={!preview.changes.length || busy} onClick={onApply}>Aplicar ao rascunho</Button>}
      <Button variant="outline" onClick={onCancel}>Cancelar edição coletiva</Button>
    </div>
  </section>;
}
