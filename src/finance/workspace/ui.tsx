import { cloneElement, useEffect, useId, useRef, useState, type ReactElement, type ReactNode } from "react";
import { FileSpreadsheet, Minus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HelpTip } from "@/components/ui/help-tip";
import { PrivateInput } from "@/finance/privacy";

export function SettingInput({ privateValue, ...props }: React.ComponentProps<"input"> & { privateValue: boolean }) {
  return privateValue ? <PrivateInput currency {...props} /> : <input {...props} />;
}

export function Field({
  label,
  children,
  setting,
  help,
}: {
  label: string;
  /** Explicação curta, aberta pelo "?" ao lado do nome. */
  help?: string;
  setting?: string;
  children: ReactElement<{ id?: string }>;
}) {
  const id = useId();
  return (
    <div className="finance-field" data-setting={setting}>
      {help
        ? <div className="field-label"><label htmlFor={id}>{label}</label><HelpTip label={label}>{help}</HelpTip></div>
        : <label htmlFor={id}>{label}</label>}
      {cloneElement(children, { id })}
    </div>
  );
}
export function Modal({
  title,
  children,
  onClose,
  compact = false,
  hideCancel = false,
  className = "",
  minimizeLabel,
  minimizeRequest,
}: {
  minimizeRequest?: React.RefObject<(() => void) | null>;
  /** Shows a minimize button: the window becomes a floating bubble and keeps its work until restored. */
  minimizeLabel?: string;
  compact?: boolean;
  hideCancel?: boolean;
  className?: string;
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    bubble = useRef<HTMLButtonElement>(null),
    titleId = useId();
  const [minimized, setMinimized] = useState(false);
  function minimize() {
    ref.current?.close();
    setMinimized(true);
    requestAnimationFrame(() => bubble.current?.focus({ preventScroll: true }));
  }
  if (minimizeRequest) minimizeRequest.current = minimizeLabel ? minimize : null;
  function restore() {
    setMinimized(false);
    ref.current?.showModal();
  }
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.showModal();
    return () => {
      ref.current?.close();
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return (
    <>
    <dialog
      className={`finance-dialog ${compact ? "notifications-panel" : ""} ${className}`}
      onClick={(e) => {
        if (compact && e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect();
          if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            onClose();
        }
      }}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      aria-labelledby={titleId}
      onKeyDown={(e) => {
        if (e.key !== "Tab") return;
        const nodes = Array.from(
          e.currentTarget.querySelectorAll<HTMLElement>(
            'button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])',
          ),
        ).filter((n) => n.getClientRects().length);
        const first = nodes[0],
          last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }}
    >
      <h2 id={titleId}>{title}</h2>
      {minimizeLabel && (
        <Button className="finance-dialog-minimize" variant="ghost" aria-label={"Minimizar " + minimizeLabel} onClick={minimize}>
          <Minus aria-hidden="true" />
        </Button>
      )}
      {compact && (
        <Button
          className="notifications-close"
          variant="ghost"
          aria-label="Fechar notificações"
          onClick={onClose}
        >
          <X aria-hidden="true" />
        </Button>
      )}
      {children}
      {!compact && !hideCancel && (
        <Button variant="outline" onClick={onClose}>
          Cancelar
        </Button>
      )}
    </dialog>
    {minimized && <button ref={bubble} type="button" className="entry-draft-button finance-dialog-bubble" onClick={restore}
      aria-label={"Restaurar " + minimizeLabel}><FileSpreadsheet aria-hidden="true" /></button>}
    </>
  );
}
