import { profileStorage as localStorage } from "../../experimental/profile.ts";
import { dateOK } from "../entry-system/schema.ts";
import { defaults, typeIds, type Notice, type Preferences } from "./rules.ts";

export const key = "finly-notifications-v1";
type StoredNotice = Omit<Notice, "text" | "cents"> & { seen: string; read: boolean };
export type Local = { started: string; onboarded: boolean; preferences: Preferences; history: StoredNotice[] };
const limit = 150;
function numbers(value: unknown, min: number, max: number): number[] | undefined {
  if (!Array.isArray(value) || !value.length || value.length > 12 ||
    !value.every(n => Number.isInteger(n) && n >= min && n <= max)) return;
  return [...new Set(value)].sort((a, b) => a - b);
}
export const parseNumbers = (text: string, min: number, max: number) =>
  /^\s*\d+\s*(,\s*\d+\s*)*$/.test(text) ? numbers(text.split(",").map(Number), min, max) : undefined;

export function readLocal(today: string): Local {
  const initial = { started: today, onboarded: false, preferences: defaults, history: [] };
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? "null");
    if (!raw || typeof raw !== "object") return initial;
    const prefs = raw.preferences;
    const days = Object.fromEntries(typeIds.flatMap(type => {
      const valid = numbers(prefs?.days?.[type], 0, 90);
      return valid ? [[type, valid]] : [];
    }));
    const history: StoredNotice[] = Array.isArray(raw.history) ? raw.history.filter((row: StoredNotice) =>
      row && typeof row.id === "string" && typeof row.group === "string" && typeIds.includes(row.type)
      && dateOK(row.seen) && dateOK(row.date) && typeof row.read === "boolean"
      && typeof row.source?.id === "string" && ["operation", "invoice", "card", "planning", "porquinho", "backup", "overview"].includes(row.source.kind)
    ).slice(0, limit) : [];
    return {
      started: dateOK(raw.started) && raw.started <= today ? raw.started : today,
      onboarded: raw.onboarded === true,
      preferences: {
        enabled: prefs?.enabled !== false,
        disabled: Array.isArray(prefs?.disabled) ? typeIds.filter(type => prefs.disabled.includes(type)) : [],
        days, limits: numbers(prefs?.limits, 1, 100) ?? defaults.limits,
        backupDays: Number.isInteger(prefs?.backupDays) && prefs.backupDays >= 0 && prefs.backupDays <= 90 ? prefs.backupDays : defaults.backupDays,
      },
      history,
    };
  } catch { return initial; }
}

export function reconcile(history: StoredNotice[], notices: Notice[], today: string) {
  const saved = new Map(history.map(row => [row.id, row]));
  const current = notices.map(({ text, cents, ...notice }) => {
    const previous = saved.get(notice.id);
    saved.delete(notice.id);
    return { ...notice, seen: previous?.seen ?? today, read: previous?.read ?? false };
  });
  return [...current, ...saved.values()].slice(0, limit);
}

export function groupNotices(history: StoredNotice[], notices: Notice[]) {
  const active = new Map(notices.map(item => [item.id, item]));
  const groups = new Map<string, { item: StoredNotice; current?: Notice; siblings: StoredNotice[] }>();
  for (const item of history) {
    const group = groups.get(item.group);
    if (group) group.siblings.push(item);
    else groups.set(item.group, { item, current: active.get(item.id), siblings: [item] });
  }
  return [...groups.values()].map(group => ({
    ...group, unread: group.siblings.some(row => active.has(row.id) && !row.read),
  }));
}
