import { useSyncExternalStore } from "react";
import { scopedName } from "../../../experimental/profile.ts";
import type { State } from "../../model";
import type { PendingReceipt } from "../../receipts/model";
import { getBlob } from "../../receipts/storage";
import { deviceConnection, type Connection } from "../connection";
import type { Choice, Conflict, Notice } from "../merge";
import { SyncError, syncServer } from "../server";
import { syncSession } from "../session";
import { deviceName } from "./device";

export const session = syncSession(syncServer(), deviceConnection,
  { get: hash => getBlob(hash), progress: text => publish({ progress: text }) }, deviceName);

export type Phase = "loading" | "off" | "idle" | "working" | "offline" | "waiting" | "choose" | "gone" | "problem";
export type Status = {
  phase: Phase;
  connection: Connection | null;
  /** Last time the server confirmed that nothing is missing. */
  checkedAt?: number;
  message?: string;
  /** Receipt being sent or received. */
  progress?: string;
  conflicts?: Conflict[];
};
/** What the open workspace lends to the sync. */
export type Host = {
  state: State;
  apply: (next: State, receipts: PendingReceipt[]) => Promise<boolean>;
  /** The base shown here is old because another tab saved. */
  stale: boolean;
  onReceived: (notices: Notice[]) => void;
};

let status: Status = { phase: "loading", connection: null };
let host: Host | undefined;
const listeners = new Set<() => void>();
const publish = (next: Partial<Status>) => {
  status = { ...status, message: undefined, progress: undefined, ...next };
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
export const useSyncStatus = () => useSyncExternalStore(subscribe, () => status);
export const lend = (next: Host | undefined) => { host = next; };

/** One operation at a time, in all tabs. */
async function exclusive<T>(work: () => Promise<T>, wait: boolean): Promise<T | undefined> {
  if (!navigator.locks) return work();
  return navigator.locks.request(scopedName("finly-sync"), { ifAvailable: !wait }, lock => lock ? work() : undefined) as Promise<T | undefined>;
}

/**
 * True while receiving could disturb the person: an open or minimized window, a field in use or a form not saved.
 * The sync screen itself does not count.
 */
export function busy() {
  if (document.querySelector("dialog, [role=alertdialog]")) return true;
  const outside = (element: Element) => !element.closest(".sync-panel");
  const active = document.activeElement;
  if (active?.matches("input:not([type=checkbox], [type=radio]), textarea, select, [contenteditable=true]") && outside(active)) return true;
  for (const form of edited) if (!form.isConnected) edited.delete(form);
  return edited.size > 0;
}

/** Forms with something typed and not saved. The Finly's money fields are controlled, so the DOM alone does not tell. */
const edited = new Set<HTMLFormElement>();
export function watchForms() {
  const typed = ({ target }: Event) => {
    const form = target instanceof Element ? target.closest<HTMLFormElement>("main form") : null;
    if (form && !form.closest(".sync-panel, [role=search]")) edited.add(form);
  };
  const saved = ({ target }: Event) => { edited.delete(target as HTMLFormElement); };
  document.addEventListener("input", typed);
  document.addEventListener("submit", saved);
  document.addEventListener("reset", saved);
  return () => {
    document.removeEventListener("input", typed);
    document.removeEventListener("submit", saved);
    document.removeEventListener("reset", saved);
  };
}

/** Reads what this device knows, after connecting or leaving. */
export async function refresh() {
  try {
    const connection = (await session.read()) ?? null;
    const phase = connection?.gone ? "gone" : connection?.version ? (status.phase === "loading" || status.phase === "off" ? "idle" : status.phase) : "off";
    publish({ connection, phase, ...(phase === "off" ? { checkedAt: undefined, conflicts: undefined } : {}) });
  } catch {
    publish({ phase: "problem", message: "Não foi possível ler a conexão deste aparelho." });
  }
}

/** Runs an action of the sync screen without the automatic sync in the way. */
export async function act<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await exclusive(work, true) as T;
  } finally {
    await refresh();
  }
}

/** Sends and receives. Resolves true when nothing is missing. */
export async function synchronize({ choices, wait = false }: { choices?: Record<string, Choice>; wait?: boolean } = {}): Promise<boolean> {
  const done = await exclusive(async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const current = host;
      if (!current || current.stale) return false;
      const before = status;
      if (before.phase === "off" || before.phase === "gone" || before.phase === "loading") return false;
      // A question or a notice on the screen stays there while the sync looks again.
      if (before.phase === "idle") publish({ phase: "working" });
      try {
        const outcome = await session.sync({ state: current.state, choices, busy, apply: (next, receipts) => host?.state === current.state ? current.apply(next, receipts) : Promise.resolve(false) });
        if (outcome.status === "retry") {
          // Lets the screen catch up with the base that changed in the meantime.
          await new Promise(resolve => setTimeout(resolve, 300));
          continue;
        }
        const connection = (await session.read()) ?? null;
        if (outcome.status === "done") {
          publish({ phase: "idle", connection, checkedAt: Date.now(), conflicts: undefined });
          if (outcome.received) current.onReceived(outcome.notices);
          return true;
        }
        publish({ phase: outcome.status, connection, conflicts: outcome.status === "choose" ? outcome.conflicts : undefined });
        return false;
      } catch (error) {
        const offline = error instanceof SyncError && error.code === "offline";
        publish({ phase: offline ? "offline" : "problem", message: error instanceof Error ? error.message : "Não foi possível sincronizar." });
        return false;
      }
    }
    publish({ phase: "idle" });
    return false;
  }, wait);
  return done === true;
}

export function ago(time: number, now = Date.now()) {
  const minutes = Math.floor((now - time) / 60_000);
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  if (minutes < 24 * 60) return `há ${Math.floor(minutes / 60)} h`;
  return new Date(time).toLocaleDateString("pt-BR");
}
/** One line about the situation, for the top bar and the sync screen. */
export function statusText({ phase, checkedAt, progress }: Status, now?: number) {
  if (progress) return progress;
  const last = checkedAt ? `Atualizado ${ago(checkedAt, now)}` : "Sincronização ligada";
  return ({
    loading: "", off: "", idle: last, working: checkedAt ? last : "Atualizando…",
    offline: checkedAt ? `Sem conexão. ${last}` : "Sem conexão",
    waiting: "Novidades de outro aparelho", choose: "Escolha qual versão fica", gone: "Aparelho desconectado", problem: "Sincronização parada",
  } satisfies Record<Phase, string>)[phase];
}
