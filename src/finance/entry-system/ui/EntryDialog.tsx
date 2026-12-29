// Dialog composition follows the project's shadcn/ui + Radix primitives (MIT).
import * as Dialog from "@radix-ui/react-dialog";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { X, Minus, Maximize2, Minimize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
export function EntryDialog({
  title,
  closeLabel = "Fechar lançamento",
  description,
  className = "",
  children,
  onClose,
  dirty = false,
  minimized = false,
  onMinimize,
  onRestore,
  closeRequest,
}: {
  title: string;
  closeLabel?: string;
  description?: string;
  className?: string;
  children: ReactNode;
  onClose: () => void;
  dirty?: boolean;
  minimized?: boolean;
  onMinimize?: () => void;
  onRestore?: () => void;
  closeRequest?: RefObject<() => void>;
}) {
  const opener = useRef(document.activeElement as HTMLElement | null);
  const [maximized, setMaximized] = useState(false);
  const content = useRef<HTMLDivElement>(null);
  const dirtyRef = useRef(dirty);
  useEffect(() => {
    if (!onMinimize) return;
    if (minimized) opener.current?.focus({ preventScroll: true });
    else requestAnimationFrame(() => content.current?.querySelector<HTMLElement>("button, input, select, textarea")?.focus());
  }, [minimized, !!onMinimize]);
  dirtyRef.current = dirty;
  const requestClose = async () => {
    if (!dirtyRef.current || (await confirmDialog({
      title: "Descartar as alterações não salvas?",
      // Com o minimizar disponível, guardar para depois é papel dele, não deste aviso.
      cancelLabel: onMinimize ? "Continuar editando" : undefined,
      confirmLabel: "Descartar",
      destructive: true,
    }))) onClose();
  };
  if (closeRequest) closeRequest.current = requestClose;
  return (
    <Dialog.Root
      open
      modal={!onMinimize}
      onOpenChange={(open) => {
        if (!open) requestClose();
      }}
    >
      <Dialog.Portal>
        {onMinimize
          ? !minimized && <div className="entry-overlay" aria-hidden="true" onPointerDown={onMinimize} />
          : <Dialog.Overlay className="entry-overlay" />}
        <Dialog.Content
          ref={content}
          style={minimized ? { display: "none" } : undefined}
          aria-modal={onMinimize && !minimized ? true : undefined}
          className={`entry-dialog ${className} ${maximized ? "entry-maximized" : ""}`}
          onFocusOutside={(event) => { if (onMinimize) event.preventDefault(); }}
          onKeyDown={(event) => {
            if (!onMinimize || minimized || event.key !== "Tab") return;
            const focusable = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])')].filter(node => node.getClientRects().length > 0);
            if (!focusable.length) return;
            const first = focusable[0], last = focusable[focusable.length - 1];
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            opener.current?.focus({ preventScroll: true });
          }}
          onEscapeKeyDown={(e) => {
            e.preventDefault();
            if (!minimized) requestClose();
          }}
          onPointerDownOutside={(e) => {
            e.preventDefault();
            if (!onMinimize) requestClose();
          }}
        >
          <header className="entry-dialog-header">
            <div>
              <Dialog.Title>{title}</Dialog.Title>
              <Dialog.Description>
                {description || "Organize sua movimentação com clareza."}
              </Dialog.Description>
            </div>
            <div className="entry-window-actions">
            {onMinimize && <>
              <Button variant="ghost" aria-label="Minimizar lançamento" onClick={onMinimize}><Minus aria-hidden="true" /></Button>
              <Button variant="ghost" aria-label={maximized ? "Restaurar tamanho" : "Maximizar lançamento"} aria-pressed={maximized} onClick={() => setMaximized(value => !value)}>
                {maximized ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
              </Button>
            </>}
            <Button
              variant="ghost"
              aria-label={closeLabel}
              onClick={requestClose}
            >
              <X aria-hidden="true" />
            </Button>
            </div>
          </header>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
      {onMinimize && minimized && <button type="button" className="entry-draft-button" onClick={onRestore} aria-label="Restaurar rascunho de lançamento"><span aria-hidden="true">$</span><span className="entry-draft-count" aria-hidden="true">1</span></button>}
    </Dialog.Root>
  );
}
