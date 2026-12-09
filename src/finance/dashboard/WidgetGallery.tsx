import { useRef } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Bell, CalendarDays, ChartColumn, ChartLine, CircleCheck, CreditCard, LayoutGrid, PiggyBank, Plus, Target, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { sizeLimits, widgets, widgetIds, type Breakpoint, type WidgetId } from "./layout";

const icons: Partial<Record<WidgetId, typeof LayoutGrid>> = {
  porquinho: PiggyBank, due: CalendarDays, notices: Bell, goals: Target, invoice: CreditCard, limits: CreditCard,
  spending: ChartColumn, categories: ChartColumn, comparison: ChartColumn, history: ChartLine,
};

export default function WidgetGallery({ mode, visible, breakpoint, returnFocus, onAdd, onReset, onClose }: {
  returnFocus: HTMLElement | null;
  mode: "gallery" | "reset"; visible: WidgetId[]; breakpoint: Breakpoint;
  onAdd: (id: WidgetId) => void; onReset: () => void; onClose: () => void;
}) {
  const close = useRef<HTMLButtonElement>(null);
  const reset = mode === "reset";
  return (
    <Dialog.Root open onOpenChange={open => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="widget-dialog-overlay" />
        <Dialog.Content className="widget-dialog" data-mode={mode}
          onCloseAutoFocus={event => { event.preventDefault(); returnFocus?.focus(); }}
          onOpenAutoFocus={event => { event.preventDefault(); close.current?.focus(); }}>
          <div className="widget-dialog-header">
            <Dialog.Title>{reset ? "Restaurar layout original?" : "Galeria de widgets"}</Dialog.Title>
            <Dialog.Close asChild><Button ref={close} variant="ghost" size="icon" aria-label="Fechar"><X aria-hidden="true" /></Button></Dialog.Close>
          </div>
          <Dialog.Description className="muted">{reset
            ? "A prévia voltará aos nove widgets iniciais em todas as resoluções. Salve para confirmar."
            : "Escolha quais indicadores aparecem na Visão Geral."}</Dialog.Description>
          {reset ? (
            <div className="dashboard-editor-actions">
              <Dialog.Close asChild><Button variant="ghost">Cancelar</Button></Dialog.Close>
              <Button onClick={onReset}>Restaurar na prévia</Button>
            </div>
          ) : (
            <ul className="widget-catalog">
              {widgetIds.map(id => {
                const { title, description } = widgets[id];
                const Icon = icons[id] ?? LayoutGrid;
                const added = visible.includes(id);
                const limits = sizeLimits(id, breakpoint);
                return (
                  <li key={id}>
                    <Icon aria-hidden="true" />
                    <div>
                      <h3>{title}</h3><p>{description}</p>
                      <small>{limits.minW === limits.maxW ? "Largura inteira · altura ajustável"
                        : limits.maxW === 12 ? "Compacto a largura inteira" : "Compacto a médio"}</small>
                    </div>
                    <Button variant="outline" size="icon" aria-label={`${added ? "Adicionado" : "Adicionar"}: ${title}`}
                      title={added ? "Já adicionado" : `Adicionar ${title}`} aria-disabled={added}
                      onClick={() => { if (!added) onAdd(id); }}>
                      {added ? <CircleCheck aria-hidden="true" /> : <Plus aria-hidden="true" />}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
