import { authorityEnabled, profileStorage as localStorage } from "../../experimental/profile.ts";
import { V2_KEY, empty, validate, type State } from "../model.ts";
import type { RecoveryPoint } from "../persistence/index.ts";
import { financialAuthority } from "../persistence/runtime.ts";

const POINT_KEY = "finly-backup-recovery-v1";
const HISTORY_KEY = "finly-backup-history-v1";
const REMINDER_KEY = "finly-backup-reminder-v1";
const POINT_LIMIT = 768 * 1024;
const DAY = 86_400_000;
type Reason = "restauração" | "limpeza";
type Format = "JSON" | "ZIP" | "Criptografado";
type ExportEntry = { format: Format; at: string };

export function exportHistory(): ExportEntry[] {
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem(HISTORY_KEY) ?? "[]",
    );
    return Array.isArray(value)
      ? value
          .filter(
            (item): item is ExportEntry =>
              !!item &&
              ["JSON", "ZIP", "Criptografado"].includes(item.format) &&
              typeof item.at === "string" &&
              Number.isFinite(Date.parse(item.at)),
          )
          .slice(0, 10)
      : [];
  } catch {
    return [];
  }
}

export function recordExport(format: Format) {
  try {
    const history = [
      { format, at: new Date().toISOString() },
      ...exportHistory(),
    ];
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 10)));
    window.dispatchEvent(new Event("finly-backup-updated"));
    return true;
  } catch {
    return false;
  }
}

export function reminderDays() {
  try {
    const days = Number(localStorage.getItem(REMINDER_KEY));
    return [7, 30, 90].includes(days) ? days : 0;
  } catch {
    return 0;
  }
}

export function saveReminder(days: number) {
  if (![0, 7, 30, 90].includes(days)) return;
  localStorage.setItem(REMINDER_KEY, String(days));
}

export function reminderDue(days: number, last?: string) {
  return days > 0 && (!last || Date.now() - Date.parse(last) >= days * DAY);
}

export function recoveryPoint() {
  try {
    const raw = localStorage.getItem(POINT_KEY);
    if (!raw || raw.length > POINT_LIMIT) return null;
    const point = JSON.parse(raw);
    if (
      !point ||
      typeof point.raw !== "string" ||
      !["restauração", "limpeza"].includes(point.reason) ||
      typeof point.at !== "string" ||
      !Number.isFinite(Date.parse(point.at))
    )
      return null;
    const state: unknown = JSON.parse(point.raw);
    validate(state);
    return {
      raw: point.raw as string,
      at: point.at as string,
      reason: point.reason as Reason,
      state,
    };
  } catch {
    return null;
  }
}

export function readRecoveryPoint() {
  return authorityEnabled ? financialAuthority().then(store => store.recoveryPoint()) : Promise.resolve(recoveryPoint());
}

export function makeRecoveryPoint(state: State, reason: Reason, raw = JSON.stringify(state)): RecoveryPoint | undefined {
  const baseline = empty();
  if (
    !state.transactions.length && !state.pending.length && !state.entryLedger && !state.planning &&
    !state.porquinhos?.items.length && !state.investments?.items.length && !state.receipts?.length && !state.migration &&
    Object.keys(state.invoiceStatuses).length === 0 && Object.keys(state.notificationReads).length === 0 &&
    JSON.stringify(state.settings) === JSON.stringify(baseline.settings) &&
    JSON.stringify(state.accounts) === JSON.stringify(baseline.accounts)
  ) return;
  return { raw, reason, at: new Date().toISOString(), state };
}

const externalBackupConfirmation =
  "Não foi possível guardar o ponto de recuperação local. Só prossiga se já tiver um backup externo. Continuar sem ponto local?";

export function protectAuthorityReplacement(state: State, reason: Reason) {
  const point = makeRecoveryPoint(state, reason);
  if (!point || JSON.stringify(point).length * 2 <= POINT_LIMIT) return point;
  if (!window.confirm(externalBackupConfirmation)) throw Error("Operação cancelada. Os dados foram preservados.");
}

export function saveRecoveryPoint(expected: string | null, reason: Reason) {
  // Refuse to capture a different revision than the one being replaced.
  if (localStorage.getItem(V2_KEY) !== expected)
    throw Error("Os dados atuais mudaram. Confira novamente.");
  if (expected === null) return;
  let state: State;
  try {
    const parsed: unknown = JSON.parse(expected);
    validate(parsed);
    state = parsed;
  } catch {
    // The recovery screen already offers the existing raw download.
    return;
  }
  const point = makeRecoveryPoint(state, reason, expected);
  if (!point) return;
  const { raw, at } = point;
  const serialized = JSON.stringify({ raw, reason, at });
  if (serialized.length * 2 > POINT_LIMIT)
    throw Error("A base excede o limite de 768 KiB do ponto local.");
  localStorage.setItem(POINT_KEY, serialized);
  window.dispatchEvent(new Event("finly-backup-updated"));
}

export function protectReplacement(expected: string | null, reason: Reason) {
  // The caller's existing CAS still authorizes the replacement.
  try {
    saveRecoveryPoint(expected, reason);
  } catch {
    if (localStorage.getItem(V2_KEY) !== expected)
      throw Error("Os dados atuais mudaram. Confira novamente.");
    if (!window.confirm(externalBackupConfirmation))
      throw Error("Operação cancelada. Os dados foram preservados.");
  }
}
