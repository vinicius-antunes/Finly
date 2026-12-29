// Ao trocar a opção escolhida de um grupo, o destaque desliza da anterior até a nova.
// O visual parado continua sendo o do CSS de cada tela: durante a troca, uma cópia do
// destaque se move e some no fim. Com movimento reduzido (sistema ou Finly), nada é animado.
import { useCallback } from "react";

/** fill: fundo atrás do texto. ring: contorno em opções que têm fundo próprio. line: traço embaixo. */
export type SlideKind = "fill" | "ring" | "line";

const SELECTED = ':is([aria-pressed="true"],[aria-selected="true"],[aria-current="page"],[aria-current="true"],[data-active],label:has(input:checked))';
const TIMING = { duration: 240, easing: "cubic-bezier(.3,.7,.2,1)" };
const COPIED = ["backgroundColor", "backgroundImage", "boxShadow", "borderRadius",
  "borderTop", "borderRight", "borderBottom", "borderLeft"] as const;
const EDGES = ["borderTopColor", "borderRightColor", "borderBottomColor", "borderLeftColor"] as const;

const reduced = () => document.documentElement.hasAttribute("data-finly-reduce-motion")
  || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type Look = Record<(typeof COPIED)[number] | (typeof EDGES)[number] | "color", string>;

/** Aparência final do elemento, sem pegar uma transição de CSS no meio do caminho. */
function look(el: HTMLElement): Look {
  const previous = el.style.transition;
  el.style.transition = "none";
  const style = getComputedStyle(el);
  const result = Object.fromEntries([...COPIED, ...EDGES, "color" as const].map(key => [key, style[key]])) as Look;
  el.style.transition = previous;
  return result;
}

function attach(box: HTMLElement, kind: SlideKind, part?: string) {
  const find = () => box.querySelector<HTMLElement>(SELECTED);
  const painted = (el: HTMLElement) => (part && el.querySelector<HTMLElement>(part)) || el;
  let last = find();
  let ghost: HTMLElement | undefined;
  let running: Animation[] = [];

  const stop = () => {
    running.forEach(animation => animation.cancel());
    running = [];
    ghost?.remove();
    ghost = undefined;
  };

  const update = () => {
    const next = find();
    if (next === last) return;
    const from = last;
    last = next;
    // Clique no meio do caminho: parte de onde o destaque está agora.
    const midway = ghost?.getBoundingClientRect();
    stop();
    if (!next || !from?.isConnected || reduced()) return;
    const target = painted(next), origin = painted(from);
    const a = midway ?? origin.getBoundingClientRect(), b = target.getBoundingClientRect();
    if (!a.width || !b.width) return;

    const chosen = look(target), idle = look(origin);
    const base = box.getBoundingClientRect();
    const place = (rect: DOMRect) =>
      `translate(${rect.left - base.left - box.clientLeft + box.scrollLeft}px,${rect.top - base.top - box.clientTop + box.scrollTop}px)`;
    const element = document.createElement(box.matches("ul") ? "li" : "span");
    element.setAttribute("aria-hidden", "true");
    element.dataset.slideGhost = kind;
    for (const key of COPIED) element.style[key] = chosen[key];
    if (kind === "ring") element.style.background = "none";
    Object.assign(element.style, { width: b.width + "px", height: b.height + "px", transform: place(b) });
    box.append(element);
    ghost = element;

    // Tamanho só entra na animação quando muda; sem ele, o movimento não depende do layout.
    const resize = Math.abs(a.width - b.width) > .5 || Math.abs(a.height - b.height) > .5;
    const frame = (rect: DOMRect): Keyframe => ({ transform: place(rect),
      ...(resize && { width: rect.width + "px", height: rect.height + "px" }) });
    const slide = element.animate([frame(a), frame(b)], TIMING);

    // A opção nova espera o destaque chegar; texto e fundo próprio mudam aos poucos.
    const held: Keyframe = kind === "ring"
      ? { ...Object.fromEntries(EDGES.map(key => [key, idle[key]])), boxShadow: idle.boxShadow }
      : { backgroundColor: "transparent", backgroundImage: "none", boxShadow: "none",
        ...Object.fromEntries(EDGES.map(key => [key, "transparent"])) };
    const fade = (look: Look): Keyframe => ({ color: look.color, ...(kind === "ring" && { backgroundColor: look.backgroundColor }) });
    running = [slide, target.animate([held, held], TIMING),
      target.animate([fade(idle), fade(chosen)], TIMING), origin.animate([fade(chosen), fade(idle)], TIMING)];
    slide.onfinish = stop;
  };

  box.dataset.slide = kind;
  const observer = new MutationObserver(update);
  observer.observe(box, { subtree: true, attributeFilter: ["aria-pressed", "aria-selected", "aria-current", "data-active"] });
  box.addEventListener("change", update);
  return () => {
    observer.disconnect();
    box.removeEventListener("change", update);
    stop();
  };
}

/** Use como `ref` do elemento que agrupa as opções. `part` é o pedaço da opção que recebe o destaque. */
export function useSlidingSelection(kind: SlideKind, part?: string) {
  return useCallback((box: HTMLElement | null) => box ? attach(box, kind, part) : undefined, [kind, part]);
}
