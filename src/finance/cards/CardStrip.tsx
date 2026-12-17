// Tela Cartões (etapa B): faixa de cartões desenhados em CSS. O selecionado fica em
// destaque; os outros aparecem menores. É também o visual de reserva do efeito da etapa C.
import { lazy, Suspense, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useAppReducedMotion } from "@/theme/appearance";
import { useDisplayMoney } from "@/finance/privacy";
import type { Card } from "../entry-system/contracts";
import { CARD_COLORS, type CardColor } from "../entry-system/credit/colors";
import "./cards.css";

const ReflectivePlate = lazy(() => import("@/components/visual/ReflectivePlate"));

/** Efeito reflexivo (etapa C) só em tela larga, com mouse, sem economia de dados e sem reduzir movimento. */
function useReflective(reduceMotion: boolean) {
  const [capable, setCapable] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const wide = matchMedia("(min-width: 601px) and (pointer: fine)");
    const connection = (navigator as Navigator & { connection?: EventTarget & { saveData?: boolean } }).connection;
    const update = () => setCapable(wide.matches && !connection?.saveData && typeof WebGL2RenderingContext !== "undefined");
    update();
    wide.addEventListener("change", update);
    connection?.addEventListener("change", update);
    return () => {
      wide.removeEventListener("change", update);
      connection?.removeEventListener("change", update);
    };
  }, []);
  return { on: capable && !failed && !reduceMotion, fail: () => setFailed(true) };
}

/** Tons automáticos do metal, para cartão sem cor escolhida: sai do id, sempre o mesmo para o mesmo cartão. */
const TINTS = ["#55677f", "#3c6f5c", "#7a4e66", "#4a5a96", "#7a6447", "#3f6c78"];
export function cardTint(id: string, color?: CardColor) {
  const chosen = CARD_COLORS.find((c) => c.id === color);
  if (chosen) return chosen.hex;
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TINTS[h % TINTS.length];
}

export type StripOption = { id: string; label: string; card?: Card; used?: number };

export function CardStrip({
  options,
  selected,
  onSelect,
}: {
  options: StripOption[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  const displayMoney = useDisplayMoney();
  const reduceMotion = useAppReducedMotion();
  const reflective = useReflective(reduceMotion);
  const strip = useRef<HTMLDivElement>(null);
  const placed = useRef(false);
  useEffect(() => {
    const el = strip.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    const box = strip.current;
    if (!el || !box) return;
    // Centraliza o cartão escolhido só dentro da faixa, sem rolar a página.
    const a = el.getBoundingClientRect(), b = box.getBoundingClientRect();
    box.scrollTo({ left: box.scrollLeft + a.left - b.left - (b.width - a.width) / 2, behavior: reduceMotion || !placed.current ? "auto" : "smooth" });
    placed.current = true;
  }, [selected, reduceMotion]);
  function key(event: KeyboardEvent) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const i = options.findIndex((o) => o.id === selected);
    const next = options[(i + (event.key === "ArrowRight" ? 1 : -1) + options.length) % options.length];
    onSelect(next.id);
    requestAnimationFrame(() =>
      strip.current?.querySelector<HTMLElement>(`[data-card-id="${CSS.escape(next.id)}"]`)?.focus());
  }
  return (
    <div
      ref={strip}
      className="card-strip"
      role="group"
      aria-label="Cartões"
      data-reduce-motion={reduceMotion || undefined}
      onKeyDown={key}
    >
      {options.map((o) => {
        const c = o.card;
        const limit = c?.limitCents;
        const low = limit !== undefined && o.used !== undefined && limit - o.used < limit * 0.2;
        return (
          <button
            key={o.id}
            type="button"
            className="card-slot"
            data-card-id={o.id}
            aria-label={o.label}
            aria-pressed={o.id === selected}
            tabIndex={o.id === selected ? 0 : -1}
            onClick={() => onSelect(o.id)}
          >
            <span className="finly-card" style={{ "--card-tint": cardTint(o.id, c?.color) } as React.CSSProperties} aria-hidden="true">
              {reflective.on && o.id === selected && (
                <Suspense fallback={null}>
                  <ReflectivePlate key={o.id} tint={cardTint(o.id, c?.color)} onFail={reflective.fail} />
                </Suspense>
              )}
              <span className="finly-card-face">
                <span className="finly-card-top">
                  <span className={"finly-card-status" + (c?.archived ? " is-off" : low ? " is-low" : "")}>
                    {c ? (c.archived ? "Arquivado" : low ? "Limite baixo" : "Ativo") : "Formato antigo"}
                  </span>
                  {c && (c.closingDay || c.dueDay) && (
                    <span>
                      {[c.closingDay && "Fecha " + c.closingDay, c.dueDay && "vence " + c.dueDay].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </span>
                <span className="finly-card-chip" />
                <span className="finly-card-name">{c?.name ?? o.label}</span>
                {limit !== undefined && o.used !== undefined && (
                  <span className="finly-card-limit">
                    <span>Disponível<b>{displayMoney(limit - o.used)}</b></span>
                    <span>Limite<b>{displayMoney(limit)}</b></span>
                  </span>
                )}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
