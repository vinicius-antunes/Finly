import { useCallback, useEffect, useRef } from "react";
import { useSlidingSelection } from "@/hooks/use-sliding-selection";
import type { EntryType } from "../contracts";
export function EntryTabs({
  value,
  editing,
  onChange,
}: {
  value: EntryType;
  editing: boolean;
  onChange: (type: EntryType) => void;
}) {
  const labels: [EntryType, string][] = [
    ["expense", "Despesa"],
    ["income", "Receita"],
    ["card", "Cartão"],
    ["reimbursement", "Reembolso"],
    ["transfer", "Transferência"],
  ];
  const strip = useRef<HTMLDivElement>(null);
  const slide = useSlidingSelection("fill");
  const stripRef = useCallback((node: HTMLDivElement | null) => { strip.current = node; return slide(node); }, [slide]);
  // No celular as abas deslizam para o lado; o esmaecido cresce na ponta conforme sobra opção escondida.
  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const update = () => {
      const fade = (hidden: number) => `${Math.max(0, Math.min(28, Math.round(hidden)))}px`;
      el.style.setProperty("--fade-start", fade(el.scrollLeft));
      el.style.setProperty("--fade-end", fade(el.scrollWidth - el.clientWidth - el.scrollLeft));
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    for (const tab of el.children) observer.observe(tab);
    return () => {
      el.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, []);
  // Centraliza a aba escolhida; se a opção depois da vizinha sumir, avança até um pedaço dela aparecer.
  useEffect(() => {
    const el = strip.current;
    const tab = el?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!el || !tab) return;
    const start = (item: Element) => item.getBoundingClientRect().left - el.getBoundingClientRect().left + el.scrollLeft;
    let left = start(tab) - (el.clientWidth - tab.offsetWidth) / 2;
    const later = tab.nextElementSibling?.nextElementSibling;
    // No fim da lista pode estar o destaque em movimento, que não é opção.
    if (later?.matches("button") && left > 0) left = Math.min(Math.max(left, start(later) + 56 - el.clientWidth), start(tab) - 28);
    el.scrollTo({
      left,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }, [value]);
  return (
    <div className="entry-tabs">
      <div ref={stripRef} role="tablist" aria-label="Tipo de lançamento" className="entry-tabs-strip">
        {labels.map(([type, label], i) => (
          <button
            type="button"
            key={type}
            role="tab"
            id={`entry-tab-${type}`}
            aria-selected={value === type}
            aria-controls="entry-panel"
            tabIndex={value === type ? 0 : -1}
            disabled={editing && type !== value}
            onClick={() => onChange(type)}
            onKeyDown={(e) => {
              if (editing) return;
              if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
                e.preventDefault();
                const index =
                  e.key === "Home"
                    ? 0
                    : e.key === "End"
                      ? 4
                      : (i + (e.key === "ArrowRight" ? 1 : 4)) % 5;
                onChange(labels[index][0]);
                document.getElementById(`entry-tab-${labels[index][0]}`)?.focus({ preventScroll: true });
              }
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
