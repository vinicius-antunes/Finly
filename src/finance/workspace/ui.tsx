import { cloneElement, useEffect, useId, useRef, type ReactElement, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PrivateInput } from "@/finance/privacy";

export function SettingInput({ privateValue, ...props }: React.ComponentProps<"input"> & { privateValue: boolean }) {
  return privateValue ? <PrivateInput currency {...props} /> : <input {...props} />;
}

export function Field({
  label,
  children,
  setting,
}: {
  label: string;
  setting?: string;
  children: ReactElement<{ id?: string }>;
}) {
  const id = useId();
  return (
    <div className="finance-field" data-setting={setting}>
      <label htmlFor={id}>{label}</label>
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
}: {
  compact?: boolean;
  hideCancel?: boolean;
  className?: string;
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    titleId = useId();
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.showModal();
    return () => {
      ref.current?.close();
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return (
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
  );
}
