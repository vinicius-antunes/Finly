import { useState, type FormEvent } from "react";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDisplayMoney, usePrivacy } from "../privacy";
import { defaults, typeIds, types, type NoticeType, type Preferences, type Source } from "./rules";
import { parseNumbers } from "./storage";
import type { NotificationCenter } from "./useNotifications";
import "./notifications.css";

const groups: { label: string; members: NoticeType[] }[] = [
  { label: "Faturas do cartão", members: ["invoice", "closing", "purchase"] },
  { label: "Contas e despesas", members: ["expense", "overdue"] },
  { label: "Assinaturas e recorrências", members: ["recurring"] },
  { label: "Receitas e reembolsos", members: ["income", "refund"] },
  { label: "Planejamentos e metas", members: ["planning"] },
  { label: "Limite dos cartões", members: ["limit"] },
];

export function NotificationWelcome({ preferences, onContinue }: {
  preferences: Preferences; onContinue: (preferences: Preferences) => void;
}) {
  const [disabled, setDisabled] = useState(preferences.disabled);
  return <div className="notification-options">
    <p>O Finly organiza contas, cartões e lançamentos, e guarda tudo só neste aparelho. Para começar, escolha os lembretes que quer receber. Dá para mudar depois em Configurações.</p>
    {groups.map(group => <label key={group.label}>
      <input type="checkbox" checked={!group.members.every(type => disabled.includes(type))}
        onChange={event => setDisabled(previous => event.target.checked
          ? previous.filter(type => !group.members.includes(type))
          : [...new Set([...previous, ...group.members])])} />
      {group.label}
    </label>)}
    <Button onClick={() => onContinue({ ...preferences, disabled })}>Continuar para o Finly</Button>
  </div>;
}

export function NotificationSettings({ center }: { center: NotificationCenter }) {
  const [draft, setDraft] = useState(center.local.preferences);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [inputs, setInputs] = useState(() => Object.fromEntries(typeIds.map(type =>
    [type, (draft.days[type] ?? types[type][2]).join(", ")])));
  const [limits, setLimits] = useState(draft.limits.join(", "));
  const [backup, setBackup] = useState(String(draft.backupDays));
  function save(event: FormEvent) {
    event.preventDefault();
    const days: Preferences["days"] = {};
    for (const type of typeIds) {
      if (!types[type][2].length || type === "purchase") continue;
      const offsets = parseNumbers(inputs[type], 0, 90);
      if (!offsets) { setError("Informe antecedências de 0 a 90 dias, separadas por vírgulas."); return; }
      days[type] = offsets;
    }
    const thresholds = parseNumbers(limits, 1, 100);
    if (!thresholds || !/^\d+$/.test(backup) || Number(backup) > 90) {
      setError("Use percentuais inteiros de 1 a 100 e uma frequência de backup de 0 a 90 dias.");
      return;
    }
    center.configure({ ...draft, days, limits: thresholds, backupDays: Number(backup) });
    setError(""); setSaved(true);
  }
  return <section className="category-panel">
    <h2>Notificações</h2>
    <form className="notification-options" onSubmit={save} onChange={() => setSaved(false)}>
      <label><input type="checkbox" data-setting="notification-enabled" checked={draft.enabled}
        onChange={e => setDraft({ ...draft, enabled: e.target.checked })} /> Ativar notificações</label>
      <p className="muted">Antecedências em dias, separadas por vírgulas. Use 0 para a data do compromisso.</p>
      {typeIds.map(type => <div className="notification-setting" key={type}>
        <label><input type="checkbox" data-setting={"notification-" + type} checked={!draft.disabled.includes(type)}
          onChange={e => setDraft({ ...draft, disabled: e.target.checked
            ? draft.disabled.filter(item => item !== type) : [...draft.disabled, type] })} />
          {types[type][0]}</label>
        {types[type][2].length > 0 && type !== "purchase" && <Input
          aria-label={"Antecedências de " + types[type][0]} value={inputs[type]} maxLength={50}
          onChange={e => setInputs({ ...inputs, [type]: e.target.value })} />}
        {type === "limit" && <label>Percentuais do limite estimado <Input data-setting="notification-limits" value={limits} maxLength={60} onChange={e => setLimits(e.target.value)} /></label>}
        {type === "backup" && <label>Frequência do lembrete em dias <Input data-setting="notification-backup-days" type="number" min={0} max={90}
          value={backup} onChange={e => setBackup(e.target.value)} /></label>}
      </div>)}
      {error && <p role="alert">{error}</p>}
      {center.storageError && <p role="alert">O navegador não conseguiu salvar as preferências.</p>}
      {!center.storageError && saved && <p role="status">Preferências salvas.</p>}
      <div className="finance-actions">
        <Button type="submit">Salvar preferências</Button>
        <Button type="button" variant="outline" onClick={async () => {
          if (!(await confirmDialog({ title: "Restaurar as preferências padrão de notificações?", confirmLabel: "Restaurar" }))) return;
          center.configure(defaults); setDraft(defaults);
          setInputs(Object.fromEntries(typeIds.map(type => [type, types[type][2].join(", ")])));
          setLimits(defaults.limits.join(", ")); setBackup(String(defaults.backupDays));
          setSaved(true); setError("");
        }}>Restaurar padrões</Button>
      </div>
    </form>
  </section>;
}

export function NotificationList({ center, onSource, onSettings, sourceExists }: {
  center: NotificationCenter; onSource: (source: Source) => void; onSettings: () => void;
  sourceExists: (source: Source) => boolean;
}) {
  const money = useDisplayMoney();
  const privacy = usePrivacy();
  const [filter, setFilter] = useState("all");
  const [category, setCategory] = useState("");
  const visible = center.groups.filter(group =>
    (!category || types[group.item.type][1] === category)
    && (filter === "all" || filter === "read" && group.siblings.some(row => row.read) || filter === "unread" && group.unread));
  return <>
    <div className="notification-filters">
      <label>Leitura<select value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="all">Todas</option><option value="unread">Não lidas</option><option value="read">Lidas</option>
      </select></label>
      <label>Categoria<select value={category} onChange={e => setCategory(e.target.value)}>
        <option value="">Todas</option>{["Financeiro", "Cartões", "Planejamentos", "Sistema"].map(value => <option key={value}>{value}</option>)}
      </select></label>
    </div>
    <div className="finance-actions">
      <Button variant="ghost" onClick={onSettings}>Preferências</Button>
      <Button variant="outline" disabled={!center.groups.some(g => g.siblings.some(row => !row.read))} onClick={() => center.mark()}>Marcar todas como lidas</Button>
    </div>
    {center.storageError && <p role="alert">O histórico não pôde ser salvo neste navegador.</p>}
    {!center.local.preferences.enabled && <p className="muted">Notificações desativadas. Você ainda pode consultar o histórico.</p>}
    {!visible.length && <p>Nenhuma notificação com estes filtros.</p>}
    {visible.map(({ item, current, siblings, unread }) => <article key={item.group}
      className={"notification-item" + (unread ? " unread" : "")}>
      <strong>{types[item.type][0]}</strong>
      <small>{item.referenceOnly ? "Mês de referência " + item.date.slice(0, 7).split("-").reverse().join("/") : item.date.split("-").reverse().join("/")} · {current ? item.urgent ? (!item.referenceOnly && item.date < center.today ? "Em atraso" : "Prioridade") : types[item.type][1] : "Histórico"}</small>
      {current && (!privacy.hidden && current.text || current.cents !== undefined) && <p>{!privacy.hidden && current.text}{current.cents !== undefined && <>{!privacy.hidden && current.text && " · "}{money(current.cents)}</>}</p>}
      {siblings.length > 1 && <details><summary>Avisos relacionados ({siblings.length})</summary>
        <ul>{siblings.filter(row => row.id !== item.id).map(row => <li key={row.id}>
          {types[row.type][0]} · {row.seen.split("-").reverse().join("/")}
          {!row.read && <Button variant="ghost" size="sm" onClick={() => center.mark([row.id])}>Marcar como lida</Button>}
        </li>)}</ul>
      </details>}
      <div className="finance-actions">
        {!item.read && <Button variant="ghost" onClick={() => center.mark([item.id])}>Marcar como lida</Button>}
        {sourceExists(item.source) && <Button variant="ghost" onClick={() => onSource(item.source)}>Abrir origem</Button>}
      </div>
    </article>)}
  </>;
}
