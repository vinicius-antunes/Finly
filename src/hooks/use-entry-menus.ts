import { useEffect, type KeyboardEvent, type SyntheticEvent } from "react";

/** Menus "⋯" (.entry-menu): fecham ao tocar fora, rolar ou mudar o tamanho da janela. */
export function useEntryMenus() {
  useEffect(() => {
    const close = (event?: Event) =>
      document.querySelectorAll<HTMLDetailsElement>(".entry-menu[open]").forEach((menu) => {
        if (!event || !(event.target instanceof Node) || !menu.contains(event.target)) menu.open = false;
      });
    const dismiss = () => close();
    document.addEventListener("pointerdown", close);
    window.addEventListener("resize", dismiss);
    window.addEventListener("scroll", dismiss, true);
    return () => {
      document.removeEventListener("pointerdown", close);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("scroll", dismiss, true);
    };
  }, []);
}

/** Abre o menu junto do botão, sem sair da janela, e fecha com Esc. */
export const entryMenuProps = {
  onToggle(event: SyntheticEvent<HTMLDetailsElement>) {
    if (!event.currentTarget.open) return;
    const menu = event.currentTarget.querySelector<HTMLElement>(":scope>div"),
      button = event.currentTarget.querySelector("summary");
    if (!menu || !button) return;
    const r = button.getBoundingClientRect(), m = menu.getBoundingClientRect();
    menu.style.left = Math.max(12, Math.min(innerWidth - m.width - 12, r.right - m.width)) + "px";
    menu.style.top = Math.max(12, r.bottom + m.height + 8 > innerHeight ? r.top - m.height - 8 : r.bottom + 6) + "px";
  },
  onKeyDown(event: KeyboardEvent<HTMLDetailsElement>) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.currentTarget.removeAttribute("open");
    event.currentTarget.querySelector("summary")?.focus();
  },
};
