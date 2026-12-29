// Confirmação no visual do Finly, no lugar do confirm() do navegador.
// Uso: if (!(await confirmDialog({ title: "Excluir X?", ... }))) return;
import { useEffect, useRef, useState } from "react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogTitle,
} from "./alert-dialog";

export type ConfirmOptions = {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
};
type Request = ConfirmOptions & { resolve: (ok: boolean) => void };

let show: ((request: Request) => void) | null = null;
const waiting: Request[] = [];

export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const request = { ...options, resolve };
    if (show) show(request);
    else waiting.push(request);
  });
}

/** Diálogos nativos abertos com showModal() ficam na camada superior; a confirmação precisa entrar neles. */
function topModalDialog() {
  const open = [...document.querySelectorAll<HTMLDialogElement>("dialog[open]")].filter((d) => d.matches(":modal"));
  return open.at(-1) ?? null;
}

export function ConfirmHost() {
  const [request, setRequest] = useState<Request | null>(null);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    show = (next) => { opener.current = document.activeElement as HTMLElement | null; setContainer(topModalDialog()); setRequest(next); };
    const pending = waiting.shift();
    if (pending) show(pending);
    return () => { show = null; };
  }, []);
  const finish = (ok: boolean) => {
    request?.resolve(ok);
    setRequest(null);
  };
  // Esc fecha só a confirmação, nunca o diálogo que está por baixo dela.
  useEffect(() => {
    if (!request) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      request.resolve(false);
      setRequest(null);
    };
    // Clique fora da confirmação não chega ao diálogo de baixo (que fecharia).
    const onPointer = (event: PointerEvent) => {
      if ((event.target as Element | null)?.closest?.("[data-slot=alert-dialog-content]")) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, { capture: true });
    window.addEventListener("pointerdown", onPointer, { capture: true });
    return () => {
      window.removeEventListener("keydown", onKey, { capture: true });
      window.removeEventListener("pointerdown", onPointer, { capture: true });
    };
  }, [request]);
  return (
    <AlertDialog open={!!request} onOpenChange={(open) => { if (!open) finish(false); }}>
      {request && (
        <AlertDialogContent container={container} onCloseAutoFocus={() => {
          // Sem botão gatilho, o Radix deixaria o foco solto na página.
          if (document.activeElement === document.body) opener.current?.focus({ preventScroll: true });
        }}>
          <AlertDialogTitle>{request.title}</AlertDialogTitle>
          {request.description && <AlertDialogDescription>{request.description}</AlertDialogDescription>}
          {!request.description && <AlertDialogDescription className="sr-only">Confirme para continuar.</AlertDialogDescription>}
          <AlertDialogFooter>
            <AlertDialogCancel autoFocus onClick={() => finish(false)}>{request.cancelLabel ?? "Cancelar"}</AlertDialogCancel>
            <AlertDialogAction destructive={request.destructive} onClick={() => finish(true)}>
              {request.confirmLabel ?? "Confirmar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      )}
    </AlertDialog>
  );
}
