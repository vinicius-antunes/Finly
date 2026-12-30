import { profileStorage as localStorage, scopedName } from "../../experimental/profile.ts";
import { useEffect, useMemo, useState } from "react";
import { exportHistory } from "../backup-advanced/local";
import { today as localToday } from "../entry-system/ui/money";
import type { State } from "../model";
import { generateNotices, type Preferences } from "./rules";
import { key, readLocal, reconcile } from "./storage";

export function useNotifications(state: State) {
  const [today, setToday] = useState(localToday);
  const [lastBackup, setLastBackup] = useState(() => exportHistory()[0]?.at);
  const [local, setLocal] = useState(() => readLocal(today));
  const [storageError, setStorageError] = useState(false);
  useEffect(() => {
    const refresh = () => { setToday(localToday()); setLastBackup(exportHistory()[0]?.at); };
    const timer = window.setInterval(refresh, 30_000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("finly-backup-updated", refresh);
    const sync = (event: StorageEvent) => {
      if (event.key === scopedName(key)) setLocal(readLocal(localToday()));
      refresh();
    };
    window.addEventListener("storage", sync);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("finly-backup-updated", refresh);
      window.removeEventListener("storage", sync);
    };
  }, []);
  const since = lastBackup ? new Date(lastBackup).toLocaleDateString("sv-SE") : local.started;
  const active = useMemo(() => local.onboarded ? generateNotices(state, today, local.preferences, since) : [],
    [state, today, local.preferences, local.onboarded, since]);
  const history = useMemo(() => reconcile(local.history, active, today), [local.history, active, today]);
  useEffect(() => {
    if (!local.onboarded) return;
    const next = JSON.stringify({ ...local, history });
    try {
      if (localStorage.getItem(key) !== next) localStorage.setItem(key, next);
      setStorageError(false);
    } catch { setStorageError(true); }
  }, [local, history]);
  useEffect(() => {
    if (JSON.stringify(local.history) !== JSON.stringify(history)) setLocal(previous => ({ ...previous, history }));
  }, [local.history, history]);
  const current = new Map(active.map(item => [item.id, item]));
  const rows = history.map(item => ({ item, current: current.get(item.id) }));
  return {
    local, storageError, rows, today, unread: rows.filter(row => row.current && !row.item.read).length,
    configure: (preferences: Preferences) => setLocal(previous => ({ ...previous, preferences, onboarded: true })),
    mark: (ids?: string[]) => setLocal(previous => ({
      ...previous, history: reconcile(previous.history, active, today).map(row =>
        !ids || ids.includes(row.id) ? { ...row, read: true } : row),
    })),
  };
}
export type NotificationCenter = ReturnType<typeof useNotifications>;
