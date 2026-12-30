import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { Button } from "@/components/ui/button";
import { useDisplayMoney, usePrivacy } from "../privacy";
import { defaults, types, type NoticeType, type Preferences, type Source } from "./rules";
import type { NotificationCenter } from "./useNotifications";
import "./notifications.css";

const groups: [string, NoticeType[]][] = [
  ["Cartões", ["invoice", "closing", "purchase", "limit"]],
  ["Contas e recebimentos", ["expense", "overdue", "recurring", "income", "refund"]],
  ["Metas e Porquinho", ["planning", "pig_contribution", "pig_goal", "pig_reconcile"]],
  ["Geral", ["summary", "backup"]],
];
const list = new Intl.ListFormat("pt-BR");
const union = (...rows: readonly number[][]) => [...new Set(rows.flat())].sort((a, b) => a - b);
function when(days: number[]) {
  const before = days.filter(day => day > 0).sort((a, b) => b - a);
  const text = before.length ? list.format(before.map(String)) + (before.length === 1 && before[0] === 1 ? " dia antes" : " dias antes") : "";
  return days.includes(0) ? text ? text + " e no dia" : "No dia" : text;
}

/** Opções que ligam e desligam, com pelo menos uma sempre marcada. */
function Choices({ label, options, value, name, onChange }: {
  label: string; options: number[]; value: number[]; name: (option: number) => string; onChange: (value: number[]) => void;
}) {
  return <div className="notification-choices" role="group" aria-label={label}>{options.map(option => {
    const on = value.includes(option);
    return <button key={option} type="button" aria-pressed={on} disabled={on && value.length === 1}
      onClick={() => onChange(on ? value.filter(item => item !== option) : [...value, option])}>{name(option)}</button>;
  })}</div>;
}

export function NotificationSettings({ center }: { center: NotificationCenter }) {
  const preferences = center.local.preferences;
  const [editing, setEditing] = useState<NoticeType>();
  const save = (change: Partial<Preferences>) => center.configure({ ...preferences, ...change });
  const toggle = (type: NoticeType, on: boolean) => save({ disabled: on ? preferences.disabled.filter(item => item !== type) : [...preferences.disabled, type] });
  return <>
    <section className="category-panel setting-rows">
      <label className="setting-row"><span>Ativar notificações<small>Aparecem no sino, dentro do Finly</small></span>
        <input type="checkbox" role="switch" aria-label="Ativar notificações" data-setting="notification-enabled" checked={preferences.enabled} onChange={event => save({ enabled: event.target.checked })} /></label>
      {center.storageError && <p role="alert">O navegador não conseguiu salvar as preferências.</p>}
    </section>
    <div className="notification-groups" data-off={!preferences.enabled || undefined}>
    {groups.map(([title, ids]) => <section key={title} className="category-panel setting-rows" aria-label={title}>
      <h2>{title}</h2>
      {ids.map(type => {
        const on = !preferences.disabled.includes(type);
        const timed = types[type][2].length > 0 && type !== "purchase";
        const days = [...(preferences.days[type] ?? types[type][2])];
        const summary = timed ? when(days) : type === "limit" ? `Ao chegar em ${list.format(preferences.limits.map(value => value + "%"))}`
          : type === "backup" ? preferences.backupDays ? `A cada ${preferences.backupDays} dias` : "Todo dia" : "";
        return <div key={type} className="notification-row">
          <div className="setting-row"><span>{types[type][0]}
            {summary && on && <button type="button" className="notification-when" data-setting={type === "limit" ? "notification-limits" : type === "backup" ? "notification-backup-days" : undefined}
              aria-label={`${types[type][0]}: ${summary}. Alterar`} aria-expanded={editing === type}
              onClick={() => setEditing(editing === type ? undefined : type)}>{summary}<ChevronDown aria-hidden="true" /></button>}</span>
            <input type="checkbox" role="switch" aria-label={types[type][0]} data-setting={"notification-" + type} checked={on} onChange={event => toggle(type, event.target.checked)} /></div>
          {editing === type && on && (timed ? <Choices label={"Quando avisar: " + types[type][0]} options={union([0, 1, 3, 7, 15], days)} value={days}
              name={day => day ? day + (day === 1 ? " dia antes" : " dias antes") : "No dia"} onChange={value => save({ days: { ...preferences.days, [type]: union(value) } })} />
            : type === "limit" ? <Choices label="Percentuais do limite" options={union([50, 70, 80, 90, 100], preferences.limits)} value={preferences.limits}
              name={value => value + "%"} onChange={value => save({ limits: union(value) })} />
            : <div className="notification-choices" role="group" aria-label="Frequência do lembrete de backup">{union([7, 15, 30, 90], [preferences.backupDays]).map(value =>
              <button key={value} type="button" aria-pressed={value === preferences.backupDays} onClick={() => save({ backupDays: value })}>{value ? value + " dias" : "Todo dia"}</button>)}</div>)}
        </div>;
      })}
    </section>)}
    </div>
    <div><Button type="button" variant="ghost" onClick={async () => {
      if (await confirmDialog({ title: "Restaurar as preferências padrão de notificações?", confirmLabel: "Restaurar" })) center.configure(defaults);
    }}>Restaurar padrões</Button></div>
  </>;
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
