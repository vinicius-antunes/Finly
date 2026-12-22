import { useEffect, useRef, useState } from "react";
import { authorityEnabled, profileStorage as localStorage, scopedName } from "../../experimental/profile.ts";
import { notify } from "@/components/ui/sonner";
import type { PendingReceipt } from "../receipts/model";
import type { State } from "../model";
import { load, save } from "../storage";
import {
  authorityRevision,
  authorityToken,
  confirmedSnapshot,
  financialAuthority,
  saveConfirmed,
  type FinancialCommit,
} from "../persistence/runtime";
import { PersistenceError } from "../persistence/index";

/**
 * Estado financeiro da tela principal: base atual, gravação confirmada (IndexedDB ou LocalStorage),
 * aviso de revisão mais recente em outra aba e desfazer de exclusão simples.
 */
export function useFinanceState(initial: State, setError: (message: string) => void) {
  const [s, setS] = useState(initial);
  const [initialRaw] = useState(() => {
    try {
      if (authorityEnabled) return authorityToken(initial);
      return localStorage.getItem("finly-v2");
    } catch {
      return null;
    }
  });
  const raw = useRef(initialRaw);
  const [newerData, setNewerData] = useState(false);
  const [refreshRequired, setRefreshRequired] = useState(false);
  const viewedSequence = useRef(authorityEnabled ? authorityRevision(initial).sequence : 0);
  const observedSequence = useRef(viewedSequence.current);
  function acceptConfirmed(next: State, token: string) {
    if (authorityEnabled) {
      const revision = authorityRevision(next);
      viewedSequence.current = revision.sequence;
      setRefreshRequired(revision.refreshRequired === true);
      setNewerData(observedSequence.current > viewedSequence.current);
    }
    raw.current = token;
    setS(next);
  }
  async function acceptImportReceipt(receipt: Awaited<ReturnType<typeof saveConfirmed>>["receipt"]) {
    const latest = await confirmedSnapshot();
    if (!latest || latest.sequence < receipt.sequence ||
      (latest.sequence === receipt.sequence && latest.token !== receipt.token)) return false;
    acceptConfirmed(latest.state, latest.token);
    return true;
  }
  useEffect(() => {
    if (authorityEnabled) {
      let active = true;
      let unsubscribe: (() => void) | undefined;
      const refresh = () => {
        void confirmedSnapshot().then(next => {
          if (!active || !next) return;
          observedSequence.current = Math.max(observedSequence.current, next.sequence);
          if (observedSequence.current > viewedSequence.current) setNewerData(true);
        }).catch(cause => { if (active) setError(String(cause)); });
      };
      void financialAuthority().then(store => { if (active) unsubscribe = store.subscribe(refresh); })
        .catch(cause => { if (active) setError(String(cause)); });
      const sourceChanged = (event: StorageEvent) => {
        if (event.key === null || event.key === scopedName("finly-v2")) refresh();
      };
      const visible = () => { if (!document.hidden) refresh(); };
      window.addEventListener("focus", refresh);
      window.addEventListener("storage", sourceChanged);
      document.addEventListener("visibilitychange", visible);
      return () => {
        active = false;
        unsubscribe?.();
        window.removeEventListener("focus", refresh);
        window.removeEventListener("storage", sourceChanged);
        document.removeEventListener("visibilitychange", visible);
      };
    }
    function changed(e: StorageEvent) {
      if (e.key === scopedName("finly-v2")) {
        try {
          const next = load();
          if (!next) throw Error("Dados removidos em outra aba");
          raw.current = e.newValue;
          setS(next);
        } catch (e) {
          setError(String(e));
        }
      }
    }
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, []);
  const commit: FinancialCommit = async (next, options) => {
    try {
      if (authorityEnabled) {
        const expected = authorityToken(s);
        if (refreshRequired)
          throw Error("A gravação foi confirmada. Abra a versão atual antes de gravar novamente.");
        if (newerData || expected !== raw.current || (options?.expected && options.expected !== expected))
          throw Error("Os dados mudaram. Revise a versão atual antes de gravar.");
        const saved = await saveConfirmed({ ...next, revision: s.revision + 1 }, expected, options);
        acceptConfirmed(saved.state, saved.token);
        setError("");
        return true;
      }
      if (
        JSON.stringify(s) !== JSON.stringify(JSON.parse(raw.current ?? "null"))
      )
        throw Error(
          "Os dados foram atualizados. Revise o estado atual antes de salvar.",
        );
      next = { ...next, revision: s.revision + 1 };
      raw.current = save(next, raw.current);
      setS(next);
      setError("");
      return true;
    } catch (e) {
      setError(String(e));
      return false;
    }
  };
  /** Saves what came from another device. False when this base changed in the meantime: nothing is saved then. */
  async function receive(next: State, receipts: PendingReceipt[]) {
    if (refreshRequired || newerData || authorityToken(s) !== raw.current) return false;
    try {
      const saved = await saveConfirmed({ ...next, revision: s.revision + 1 }, authorityToken(s), { receipts });
      acceptConfirmed(saved.state, saved.token);
      return true;
    } catch (cause) {
      if (cause instanceof PersistenceError && cause.code === "conflict") return false;
      if (cause instanceof PersistenceError && cause.code === "quota")
        throw Error("Os comprovantes não cabem neste aparelho. Libere espaço em Configurações, em Limpar arquivos órfãos, e sincronize de novo.");
      throw cause;
    }
  }
  const latest = useRef({ s, commit });
  latest.current = { s, commit };
  /** Desfazer de exclusão simples: regrava o item numa nova gravação, a partir da versão atual da base. */
  async function undoDelete(description: string, restore: (current: State) => State) {
    const { s: current, commit: save } = latest.current;
    try {
      if (await save(restore(current))) notify(`Lançamento restaurado: ${description}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível desfazer.");
    }
  }
  return { s, raw, newerData, refreshRequired, acceptConfirmed, acceptImportReceipt, commit, receive, undoDelete };
}
