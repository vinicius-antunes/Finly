import { useState } from "react";
import { Check, CheckCheck, ChevronDown, Settings2 } from "lucide-react";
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

type Row = NotificationCenter["rows"][number];
const short = (date: string) => date.slice(8) + "/" + date.slice(5, 7);
const prefixes = /^(Aporte previsto|Contribuição pendente|Caixa realizado) · /;

/** "Vence amanhã", "Venceu em 19/12": o que acontece e quando, no lugar do nome do tipo de aviso. */
function describe({ item, current }: Row, today: string): { title: string; note: string; group: "late" | "soon" | "other"; sign?: string } {
  const { type, date } = item;
  const days = Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
  const near = days === 0 ? "hoje" : days === 1 ? "amanhã" : days > 1 ? `em ${days} dias` : "em " + short(date);
  const text = current?.text?.replace(prefixes, "") ?? types[type][0];
  const income = type === "income" || type === "refund";
  if (days < 0 && !item.referenceOnly && current?.urgent)
    return { title: text, note: income ? "Era para receber em " + short(date) : "Venceu em " + short(date), group: "late" };
  switch (type) {
    case "invoice": case "expense": case "recurring": case "overdue": return { title: text, note: "Vence " + near, group: "soon" };
    case "income": case "refund": return { title: text, note: "A receber " + near, group: "soon", sign: "+" };
    case "closing": return { title: text, note: "Fecha " + near, group: "soon" };
    case "purchase": return { title: text, note: "Hoje é o melhor dia de compra", group: "soon" };
    case "planning": return item.referenceOnly ? { title: text, note: "Aporte deste mês", group: "other" } : { title: text, note: "Prazo da meta " + near, group: "soon" };
    case "pig_contribution": return { title: text, note: days < 0 ? "Contribuição pendente" : "Contribuição " + near, group: days < 0 ? "other" : "soon" };
    case "pig_reconcile": return { title: text, note: "Hora de conferir o saldo", group: "other" };
    case "pig_goal": return { title: text.split(" · ")[0], note: text.endsWith("meta atingida") ? "Meta atingida" : "Passou da metade da meta", group: "other" };
    case "limit": return { title: text.replace(" · uso estimado", ""), note: `Passou de ${JSON.parse(item.id)[3]}% do limite`, group: "other" };
    case "backup": return { title: "Faça uma cópia dos seus dados", note: "Lembrete de backup", group: "other" };
    case "summary": return { title: "Resumo do mês anterior", note: "Saldo realizado", group: "other" };
  }
}

export function NotificationList({ center, onSource, onSettings, sourceExists }: {
  center: NotificationCenter; onSource: (source: Source) => void; onSettings: () => void;
  sourceExists: (source: Source) => boolean;
}) {
  const money = useDisplayMoney();
  const privacy = usePrivacy();
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [open, setOpen] = useState<string[]>([]);
  const active = center.rows.filter(row => row.current).map(row => ({ ...row, ...describe(row, center.today) }));
  const older = center.rows.filter(row => !row.current);
  const visible = active.filter(row => !onlyUnread || !row.item.read);
  return <>
    <div className="notification-top">
      <div className="notification-tabs" role="group" aria-label="Mostrar">
        <button type="button" aria-pressed={!onlyUnread} onClick={() => setOnlyUnread(false)}>Todas</button>
        <button type="button" aria-pressed={onlyUnread} onClick={() => setOnlyUnread(true)}>Não lidas{center.unread > 0 && " (" + center.unread + ")"}</button>
      </div>
      <button type="button" className="notification-icon" aria-label="Marcar todas como lidas" title="Marcar todas como lidas"
        disabled={!active.some(row => !row.item.read)} onClick={() => center.mark()}><CheckCheck aria-hidden="true" /></button>
      <button type="button" className="notification-icon" aria-label="Preferências" title="Preferências" onClick={onSettings}><Settings2 aria-hidden="true" /></button>
    </div>
    {center.storageError && <p role="alert">O histórico não pôde ser salvo neste navegador.</p>}
    {!center.local.preferences.enabled && <p className="muted">Notificações desativadas. Você ainda pode consultar as anteriores.</p>}
    {!visible.length && <p className="notification-empty">{onlyUnread && active.length ? "Você já leu tudo." : "Nenhum aviso por enquanto."}</p>}
    {([["late", "Em atraso"], ["soon", "Próximos dias"], ["other", "Outros avisos"]] as const).map(([id, name]) => {
      const rows = visible.filter(row => row.group === id);
      return rows.length > 0 && <section key={id} className="notification-section" aria-label={name}>
        <h3>{name}<span>{rows.length}</span></h3>
        <ul>{(open.includes(id) ? rows : rows.slice(0, rows.length > 5 ? 4 : 5)).map(({ item, current, title, note, sign }) => {
          const content = <><i aria-hidden="true" /><span><strong>{privacy.hidden ? types[item.type][0] : title}</strong><small>{note}</small></span>
            {current?.cents !== undefined && <b>{!privacy.hidden && sign}{money(current.cents)}</b>}</>;
          return <li key={item.id} className="notification-item" data-tone={id} data-income={sign ? "" : undefined} data-read={item.read || undefined}>
            {sourceExists(item.source) ? <button type="button" className="notification-open" onClick={() => { center.mark([item.id]); onSource(item.source); }}>{content}</button>
              : <div className="notification-open">{content}</div>}
            {!item.read && <button type="button" className="notification-icon" aria-label={"Marcar como lida: " + (privacy.hidden ? types[item.type][0] : title)} title="Marcar como lida"
              onClick={event => {
                (event.currentTarget.previousElementSibling as HTMLElement).focus();
                center.mark([item.id]);
              }}><Check aria-hidden="true" /></button>}
          </li>;
        })}</ul>
        {rows.length > 5 && <button type="button" className="notification-more" aria-expanded={open.includes(id)}
          onClick={() => setOpen(open.includes(id) ? open.filter(item => item !== id) : [...open, id])}>{open.includes(id) ? "Mostrar menos" : `Ver mais ${rows.length - 4}`}</button>}
      </section>;
    })}
    {!onlyUnread && older.length > 0 && <details className="notification-older"><summary>Avisos anteriores ({older.length})</summary>
      <ul>{older.map(({ item }) => <li key={item.id}>{types[item.type][0]}<small>{short(item.date)}</small></li>)}</ul></details>}
  </>;
}
