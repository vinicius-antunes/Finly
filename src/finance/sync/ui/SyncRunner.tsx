import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { notify } from "@/components/ui/sonner";
import type { State } from "../../model";
import { lend, refresh, statusText, synchronize, useSyncStatus, watchForms, type Host } from "./controller";

const AFTER_CHANGE = 2_000, EVERY = 30_000, SLOWEST = 5 * 60_000;

/** Keeps this device up to date while the Finly is open. Lives in the workspace and only shows what needs the person. */
export default function SyncRunner({ state, stale, apply, onOpen }: {
  state: State;
  stale: boolean;
  apply: Host["apply"];
  onOpen: () => void;
}) {
  const { phase, conflicts } = useSyncStatus();
  const on = phase !== "loading" && phase !== "off" && phase !== "gone";
  const failures = useRef(0);
  lend({ state, stale, apply, onReceived: notices => {
    const similar = notices.filter(notice => notice.type === "possibleDuplicate").length;
    notify(similar
      ? `Dados recebidos de outro aparelho. ${similar === 1 ? "1 lançamento parecido veio" : `${similar} lançamentos parecidos vieram`} dos dois: confira se não está repetido.`
      : "Dados recebidos de outro aparelho.");
  } });
  useEffect(() => {
    void refresh();
    const stop = watchForms();
    return () => { stop(); lend(undefined); };
  }, []);
  useEffect(() => {
    if (!on) return;
    const timer = window.setTimeout(() => void synchronize(), AFTER_CHANGE);
    return () => window.clearTimeout(timer);
  }, [on, state]);
  useEffect(() => {
    if (!on) return;
    let timer = 0, active = true;
    const next = () => {
      window.clearTimeout(timer);
      if (active) timer = window.setTimeout(() => void look(), Math.min(SLOWEST, EVERY * 2 ** failures.current));
    };
    const look = async () => {
      // A question already on the screen does not need to be asked again.
      if (!document.hidden) failures.current = await synchronize() ? 0 : Math.min(4, failures.current + 1);
      next();
    };
    const now = () => {
      if (document.hidden) return;
      failures.current = 0;
      window.clearTimeout(timer);
      void look();
    };
    next();
    document.addEventListener("visibilitychange", now);
    window.addEventListener("online", now);
    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", now);
      window.removeEventListener("online", now);
    };
  }, [on]);
  // Something is waiting for the person to finish: looks again soon after.
  useEffect(() => {
    if (phase !== "waiting") return;
    const timer = window.setInterval(() => void synchronize(), 5_000);
    return () => window.clearInterval(timer);
  }, [phase]);
  if (phase !== "choose") return null;
  return (
    <p role="alert" className="warning-banner sync-banner">
      {conflicts?.length === 1 ? "Um item mudou" : `${conflicts?.length ?? "Alguns"} itens mudaram`} neste e em outro aparelho. Escolha o que fica para continuar atualizando.{" "}
      <Button variant="outline" onClick={onOpen}>Escolher</Button>
    </p>
  );
}

/** Takes the place of "Armazenamento local" in the top bar while the sync is on. */
export function SyncLabel() {
  const status = useSyncStatus();
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => tick(value => value + 1), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return <>{statusText(status) || "Armazenamento local"}</>;
}
