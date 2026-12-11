import { profileStorage as localStorage } from "../../experimental/profile.ts";
import { lazy, memo, Suspense, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, Minus, Plus, Redo2, RotateCcw, Undo2 } from "lucide-react";
import { LazyMotion, domAnimation, m } from "motion/react";
import GridLayout, { moveElement, useContainerWidth, verticalCompactor, type Layout, type LayoutItem } from "react-grid-layout";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";
import { Button } from "@/components/ui/button";
import {
  columns, maxRows, dashboardKey, isOriginal, layoutSignature, originalDashboard, setVisible,
  sizeLimits, validateDashboard, visualOrder, widgets,
  type Breakpoint, type Dashboard, type Placement, type WidgetId,
} from "./layout";
import type { CoreWidgets, WidgetData } from "./types";
import "./dashboard.css";

const Gallery = lazy(() => import("./WidgetGallery"));
const ExtraWidget = lazy(() => import("./ExtraWidget"));
const gridConfig = { cols: columns, rowHeight: 38, margin: [12, 12] as [number, number],
  containerPadding: [0, 0] as [number, number], maxRows };
const spring = { type: "spring", stiffness: 360, damping: 29 } as const;
const dragCancel = "button, a[href], input, select, textarea, label, summary, [contenteditable]:not([contenteditable=false]), " +
  "[role=button], [role=link], [tabindex]:not(.widget-card-content)";

type Props = {
  dashboard: Dashboard;
  breakpoint: Breakpoint;
  reduceMotion: boolean;
  editing: boolean;
  onClose: () => void;
  onSave: (dashboard: Dashboard) => void;
  core: CoreWidgets;
  data: WidgetData;
  standard: ReactNode;
};
type History = { present: Dashboard; past: Dashboard[]; future: Dashboard[] };
type GridProps = Pick<Props, "breakpoint" | "reduceMotion" | "core" | "data"> & {
  dashboard: Dashboard; editing?: boolean;
  onChange?: (layout: Placement[]) => void;
  onRemove?: (id: WidgetId) => void;
};

function placements(layout: Layout): Placement[] {
  return layout.map(({ i, x, y, w, h }) => ({ i: i as WidgetId, x, y, w, h }));
}

const Surface = memo(function Surface({ id, content, data }: { id: WidgetId; content: ReactNode; data: WidgetData }) {
  if (id === "invoice") return (
    <Suspense fallback={content}><ExtraWidget id={id} data={data} coreInvoice={content} /></Suspense>
  );
  return content ?? (
    <Suspense fallback={<section className="home-panel"><h2>{widgets[id].title}</h2><p>Carregando…</p></section>}>
      <ExtraWidget id={id} data={data} />
    </Suspense>
  );
});

function Grid({ dashboard, editing = false, breakpoint, reduceMotion, core, data, onChange, onRemove }: GridProps) {
  const { width, containerRef, mounted } = useContainerWidth({ measureBeforeMount: true });
  const [active, setActive] = useState<string | undefined>();
  const layout = dashboard.layouts[breakpoint];
  const ordered = useMemo(() => visualOrder(layout), [layout]);
  const constrained = useMemo(() => layout.map(item => ({ ...item, ...sizeLimits(item.i, breakpoint) })), [layout, breakpoint]);
  function finish(layout: Layout) {
    setActive(undefined);
    onChange?.(placements(verticalCompactor.compact(layout, columns)));
  }
  function keyboard(item: Placement, key: string, resize: boolean) {
    const dx = Number(key === "ArrowRight") - Number(key === "ArrowLeft");
    const dy = Number(key === "ArrowDown") - Number(key === "ArrowUp");
    const working = constrained.map(row => ({ ...row }));
    const current = working.find(row => row.i === item.i)!;
    if (resize) {
      const w = Math.max(current.minW, Math.min(current.maxW, current.w + dx));
      const h = Math.max(current.minH, Math.min(current.maxH, current.h + dy));
      if (w === current.w && h === current.h) return;
      current.x = Math.min(current.x, columns - w);
      current.w = w;
      current.h = h;
      finish(working);
      return;
    }
    // A vertical keyboard move swaps with the neighboring row so compaction preserves the intent.
    if (dy) {
      const neighbors = ordered.filter(row => row.i !== item.i && row.x < item.x + item.w && row.x + row.w > item.x);
      const neighbor = dy < 0 ? neighbors.filter(row => row.y < item.y).at(-1) : neighbors.find(row => row.y > item.y);
      const next = neighbor ? working.find(row => row.i === neighbor.i) : undefined;
      if (next) {
        const y = Math.min(current.y, next.y);
        const first = dy < 0 ? current : next;
        const second = dy < 0 ? next : current;
        first.y = y;
        second.y = y + first.h;
        finish(working);
      }
      return;
    }
    const x = Math.max(0, Math.min(columns - current.w, current.x + dx));
    if (x !== current.x) finish(moveElement(working, current, x, current.y, true, false, "vertical", columns));
  }
  const start = (_layout: Layout, _old: LayoutItem | null, item: LayoutItem | null) => setActive(item?.i);
  return (
    <LazyMotion features={domAnimation}>
    <div ref={containerRef} className="dashboard-grid" data-editing={editing}>
      {!layout.length && <p className="muted">Nenhum widget visível. {editing ? "Escolha um na galeria." : "Abra a personalização para adicionar widgets."}</p>}
      {mounted && width > 0 && layout.length > 0 && (
        <GridLayout key={breakpoint} width={width} layout={constrained} gridConfig={gridConfig}
          compactor={verticalCompactor} dragConfig={{ enabled: editing, cancel: dragCancel, threshold: 4, enableUserSelectHack: false }}
          resizeConfig={{ enabled: editing, handles: ["se"] }}
          onDragStart={start} onResizeStart={start} onDragStop={finish} onResizeStop={finish}>
          {ordered.map((item, index) => {
            const held = active === item.i;
            return (
              <article key={item.i} data-widget={item.i} aria-label={widgets[item.i].title}>
                {editing && (
                  <div className="widget-tools">
                    <Button variant="outline" size="icon" className="widget-remove"
                      aria-label={`Ocultar ${widgets[item.i].title}`}
                      title={`Ocultar ${widgets[item.i].title}`}
                      onClick={() => onRemove?.(item.i)}><Minus aria-hidden="true" /></Button>
                  </div>
                )}
                <m.div className="widget-positioned-content" initial={false} transition={spring}
                  animate={reduceMotion || !editing ? undefined : { scale: held ? 1.018 : 1 }}>
                  <div className="widget-container" data-jiggle={editing && !reduceMotion && !held}
                    style={{ "--widget-delay": `${-(index % 7) * 47}ms`, "--widget-duration": `${290 + (index % 5) * 31}ms` } as React.CSSProperties}>
                    <div className="widget-card-content" tabIndex={0} role={editing ? "group" : undefined}
                      aria-label={editing ? `Mover ou redimensionar ${widgets[item.i].title}` : undefined}
                      aria-describedby={editing ? "dashboard-keyboard" : undefined}
                      aria-keyshortcuts={editing ? "ArrowUp ArrowDown ArrowLeft ArrowRight Shift+ArrowUp Shift+ArrowDown Shift+ArrowLeft Shift+ArrowRight" : undefined}
                      onKeyDown={editing ? event => {
                        if (event.target !== event.currentTarget || !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
                        event.preventDefault();
                        keyboard(item, event.key, event.shiftKey);
                        const card = event.currentTarget;
                        requestAnimationFrame(() => card.focus({ preventScroll: true }));
                      } : undefined}>
                      <Surface id={item.i} content={core[item.i]} data={data} />
                    </div>
                  </div>
                </m.div>
              </article>
            );
          })}
        </GridLayout>
      )}
    </div>
    </LazyMotion>
  );
}

function Editor({ dashboard, breakpoint, reduceMotion, core, data, onSave, onClose }: Props) {
  const [history, setHistory] = useState<History>(() => ({ present: dashboard, past: [], future: [] }));
  const [dialog, setDialog] = useState<"gallery" | "reset">();
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const addButton = useRef<HTMLButtonElement>(null);
  const dialogOpener = useRef<HTMLButtonElement>(null);
  const { present } = history;
  function change(update: (current: Dashboard) => Dashboard, message: string) {
    setHistory(previous => {
      const next = update(previous.present);
      return next === previous.present ? previous : {
        present: next, past: [...previous.past.slice(-39), previous.present], future: [],
      };
    });
    setStatus(message);
  }
  function undo() {
    setHistory(previous => previous.past.length ? {
      present: previous.past.at(-1)!, past: previous.past.slice(0, -1), future: [previous.present, ...previous.future],
    } : previous);
    setStatus("Última alteração desfeita.");
  }
  function redo() {
    setHistory(previous => previous.future.length ? {
      present: previous.future[0], past: [...previous.past, previous.present], future: previous.future.slice(1),
    } : previous);
    setStatus("Alteração refeita.");
  }
  function save() {
    try {
      const validated = validateDashboard(present);
      localStorage.setItem(dashboardKey, JSON.stringify(validated));
      onSave(validated);
      onClose();
    } catch { setError("Não foi possível salvar o layout neste navegador. As alterações continuam disponíveis nesta edição."); }
  }
  return (
    <>
      <section className="dashboard-editor" aria-label="Editor do dashboard">
        <div>
          <h2>Organizar widgets</h2>
          <p id="dashboard-keyboard" className="muted">Arraste o card ou use as setas com o card em foco. Shift + setas ajusta o tamanho.</p>
        </div>
        <div className="dashboard-editor-actions">
          <Button ref={addButton} variant="outline" size="icon" aria-label="Adicionar widgets" title="Adicionar widgets"
            onClick={event => { dialogOpener.current = event.currentTarget; setDialog("gallery"); }}><Plus aria-hidden="true" /></Button>
          <Button variant="outline" size="icon" aria-label="Desfazer" title="Desfazer"
            disabled={!history.past.length} onClick={undo}><Undo2 aria-hidden="true" /></Button>
          <Button variant="outline" size="icon" aria-label="Refazer" title="Refazer"
            disabled={!history.future.length} onClick={redo}><Redo2 aria-hidden="true" /></Button>
          <Button variant="outline" size="icon" aria-label="Restaurar layout original" title="Restaurar layout original"
            onClick={event => { dialogOpener.current = event.currentTarget; setDialog("reset"); }}><RotateCcw aria-hidden="true" /></Button>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button onClick={save}><Check aria-hidden="true" /> Salvar alterações</Button>
        </div>
        {error && <p role="alert">{error}</p>}
      </section>
      <p role="status" className="sr-only">{status}</p>
      <Grid dashboard={present} editing breakpoint={breakpoint} reduceMotion={reduceMotion} core={core} data={data}
        onChange={layout => change(previous => layoutSignature(previous.layouts[breakpoint]) === layoutSignature(layout)
          ? previous : { ...previous, layouts: { ...previous.layouts, [breakpoint]: layout } }, "Posição ou tamanho atualizado.")}
        onRemove={id => { change(previous => setVisible(previous, id, false), `${widgets[id].title} ocultado.`); addButton.current?.focus(); }} />
      {dialog && <Suspense fallback={<p role="status">Carregando…</p>}>
        <Gallery returnFocus={dialogOpener.current} mode={dialog} visible={present.visible} breakpoint={breakpoint}
          onClose={() => setDialog(undefined)}
          onAdd={id => change(previous => setVisible(previous, id, true), `${widgets[id].title} adicionado.`)}
          onReset={() => { change(originalDashboard, "Layout original restaurado na prévia."); setDialog(undefined); }} />
      </Suspense>}
    </>
  );
}

export default function WidgetGrid(props: Props) {
  if (props.editing) return <Editor {...props} />;
  if (isOriginal(props.dashboard, props.breakpoint)) return props.standard;
  return <Grid {...props} />;
}
