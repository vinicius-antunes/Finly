import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { State } from "../../model";
import { usePrivacy } from "../../privacy";
import { defaultFields, readPreferences, updatePreferences, type Defaults, type Preferences, type Rule, type Template } from "../preferences/local";
import { columnLabels } from "./presentation";

const names = { categoryId: "Categoria", accountId: "Conta", cardId: "Cartão" };
const suggested = { categoryId: "Categoria sugerida", accountId: "Conta sugerida", cardId: "Cartão sugerido" };
function EditPreference({ row, ledger, onSave, onCancel }: {
  row: Rule | Template; ledger: State["entryLedger"]; onSave: (row: Rule | Template) => void; onCancel: () => void;
}) {
  const { hidden } = usePrivacy();
  const choices = { categoryId: ledger?.categories.filter(row => !row.archived),
    accountId: ledger?.accounts.filter(row => !row.archived && row.type !== "credit_card"),
    cardId: ledger?.cards.filter(row => !row.archived) };
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const defaults: Defaults = Object.fromEntries(defaultFields.flatMap(field => data.get(field) ? [[field, data.get(field)]] : []));
    const result = { ...row, name: String(data.get("name")).trim(), defaults };
    if ("enabled" in result) return onSave({ ...result, enabled: data.has("rule-enabled"),
      currency: result.scope && data.has("currency") ? "BRL" : undefined });
    const columns = Object.fromEntries(Object.keys(columnLabels).flatMap(field => {
      const input = data.get(field);
      return input ? [[field, Number(input) - 1]] : [];
    }));
    const dateOrder = data.get("dateOrder"), separator = data.get("separator");
    onSave({ ...result, columns, disabled: data.has("template-disabled"), institution: String(data.get("institution")).trim() || undefined,
      dateOrder: dateOrder === "dmy" || dateOrder === "mdy" ? dateOrder : undefined,
      decimalSeparator: separator === "comma" || separator === "dot" ? separator : undefined });
  }
  return <form className="finance-stack importer-panel" onSubmit={save}>
    <h3>{"enabled" in row ? "Editar regra local" : "Editar modelo"}</h3>
    <label>Nome<Input name="name" defaultValue={row.name} type={hidden ? "password" : "text"} maxLength={80} required /></label>
    <div className="importer-grid">{defaultFields.filter(field => !("scope" in row && row.scope) || row.scope.sources[field]).map(field => <label key={field}>{suggested[field]}
      <select name={field} defaultValue={row.defaults[field] ?? ""}>
        <option value="">Sem sugestão</option>
        {row.defaults[field] && !choices[field]?.some(item => item.id === row.defaults[field]) &&
          <option value={row.defaults[field]}>Cadastro indisponível</option>}
        {choices[field]?.map((item, index) => <option key={item.id} value={item.id}>{hidden ? names[field] + " " + (index + 1) : item.name}</option>)}
      </select>
    </label>)}</div>
    {"enabled" in row
      ? <><label className="importer-check"><input name="rule-enabled" type="checkbox" defaultChecked={row.enabled} /> Regra ativa</label>
        {row.scope && <label className="importer-check"><input name="currency" type="checkbox" defaultChecked={row.currency === "BRL"} />
          Usar BRL em campos sem moeda identificada</label>}</>
      : <><label className="importer-check"><input name="template-disabled" type="checkbox" defaultChecked={row.disabled} /> Desativar modelo</label>
        <details><summary>Colunas e formatos</summary>
        <div className="importer-grid">
          <label>Instituição (opcional)<Input name="institution" type={hidden ? "password" : "text"} maxLength={80} defaultValue={row.institution} /></label>
          <label>Ordem da data<select name="dateOrder" defaultValue={row.dateOrder ?? ""}>
            <option value="">Automática</option><option value="dmy">Dia, mês, ano</option><option value="mdy">Mês, dia, ano</option>
          </select></label>
          <label>Separador decimal<select name="separator" defaultValue={row.decimalSeparator ?? ""}>
            <option value="">Automático</option><option value="comma">Vírgula</option><option value="dot">Ponto</option>
          </select></label>
          {Object.entries(columnLabels).map(([field, label]) => {
            const offset = row.columns[field as keyof Template["columns"]];
            return <label key={field}>{label}<Input type="number" min={1} max={row.width} step={1} name={field}
              defaultValue={offset === undefined ? "" : offset + 1} /></label>;
          })}
        </div>
      </details></>}
    <div className="finance-actions"><Button type="submit">Salvar preferências</Button>
      <Button type="button" variant="outline" onClick={onCancel}>Cancelar edição</Button></div>
  </form>;
}

export function PreferencesPanel({ ledger, onClose }: { ledger: State["entryLedger"]; onClose: () => void }) {
  const { hidden } = usePrivacy();
  const [preferences, setPreferences] = useState(() => { try { return readPreferences(); } catch { return undefined; } });
  const [editing, setEditing] = useState<Rule | Template>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [deleting, setDeleting] = useState<Rule | Template>();
  function store(update: (value: Preferences) => void, message: string) {
    try { setPreferences(updatePreferences(update)); setError(""); setNotice(message); return true; }
    catch { setError("Não foi possível salvar as preferências locais."); return false; }
  }
  const label = (row: Rule | Template, index: number) => {
    if (hidden) return ("enabled" in row ? "Regra " : "Modelo ") + (index + 1);
    return "scope" in row && row.scope && row.name === "Configuração coletiva" ? row.name + " " + (index + 1) : row.name;
  };
  return <div className="finance-stack importer-flow">
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    {!preferences ? <p role="alert">As preferências locais estão indisponíveis neste navegador.</p> : editing
      ? <EditPreference key={editing.id} row={editing} ledger={ledger} onCancel={() => setEditing(undefined)} onSave={row => {
        if (store(value => {
          if ("enabled" in row) value.rules = value.rules.map(item => item.id === row.id ? row : item);
          else value.templates = value.templates.map(item => item.id === row.id ? row : item);
        }, "Preferências salvas.")) setEditing(undefined);
      }} />
      : <>
        <section className="finance-stack importer-panel">
          <h3>Aprendizado local</h3>
          <label className="importer-check"><input type="checkbox" checked={preferences.enabled}
            onChange={event => { const checked = event.currentTarget.checked; store(value => { value.enabled = checked; },
              checked ? "Aprendizado ativado." : "Aprendizado desativado."); }} /> Ativar aprendizado local</label>
          <p className="muted">Correções individuais autorizadas viram sugestões. Configurações coletivas autorizadas são usadas em tabelas compatíveis.</p>
          {!preferences.rules.length && <p>Nenhuma regra aprendida.</p>}
          <ul className="importer-files">{preferences.rules.map((row, index) => <li key={row.id}>
            <span>{label(row, index)} · {row.enabled ? "Ativa" : "Desativada"}
              {row.scope && " · " + [...defaultFields.filter(field => row.defaults[field]).map(field => names[field]), ...(row.currency ? ["BRL"] : [])].join(", ")}</span>
            <div className="finance-actions"><Button size="sm" variant="outline" onClick={() => setEditing(row)} aria-label={"Editar " + label(row, index)}>Editar</Button>
              <Button size="sm" variant="ghost" onClick={() => setDeleting(row)} aria-label={"Excluir " + label(row, index)}>Excluir</Button></div>
          </li>)}</ul>
        </section>
        <section className="finance-stack importer-panel">
          <h3>Modelos salvos</h3>
          <p className="muted">Para criar ou reutilizar um modelo, abra o mapeamento de uma tabela no assistente.</p>
          {!preferences.templates.length && <p>Nenhum modelo salvo.</p>}
          <ul className="importer-files">{preferences.templates.map((row, index) => <li key={row.id}>
            <span>{label(row, index)} · {row.width} coluna(s){row.disabled && " · Desativado"}</span>
            <div className="finance-actions"><Button size="sm" variant="outline" onClick={() => setEditing(row)} aria-label={"Editar " + label(row, index)}>Editar</Button>
              <Button size="sm" variant="ghost" onClick={() => setDeleting(row)} aria-label={"Excluir " + label(row, index)}>Excluir</Button></div>
          </li>)}</ul>
        </section>
        {deleting && <section className="importer-panel finance-stack" aria-label="Confirmar exclusão">
          <p>{"enabled" in deleting ? "Excluir esta regra local?" : "Excluir este modelo?"}</p>
          <div className="finance-actions"><Button variant="destructive" onClick={() => {
            if (store(value => {
              if ("enabled" in deleting) value.rules = value.rules.filter(row => row.id !== deleting.id);
              else value.templates = value.templates.filter(row => row.id !== deleting.id);
            }, "Preferência excluída.")) setDeleting(undefined);
          }}>Confirmar exclusão</Button><Button variant="outline" onClick={() => setDeleting(undefined)}>Manter</Button></div>
        </section>}
      </>}
    <Button variant="outline" onClick={onClose}>Fechar</Button>
  </div>;
}
