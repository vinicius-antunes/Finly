import type { Setting } from "./search";

const controls = 'input:not([type="hidden"]):not([hidden]):not(:disabled), button:not(:disabled):not([data-help]), select:not(:disabled), summary, a[href]';

export function focusSetting(panel: HTMLElement, setting: Setting) {
  const find = (id: string) => panel.querySelector<HTMLElement>(`[data-setting="${id}"]`);
  const primary = find(setting.target);
  const fallback = (setting.fallback ? find(setting.fallback) : null) ?? find("prepare-catalog");
  const target = primary && !primary.matches(":disabled,[hidden]") ? primary : fallback ?? primary;
  if (!target) return;
  for (let details = target.closest("details"); details; details = details.parentElement?.closest("details") ?? null) {
    details.open = true;
  }
  const focus = target.matches(controls) ? target : target.querySelector<HTMLElement>(controls) ?? target;
  if (!focus.matches(controls)) focus.tabIndex = -1;
  focus.focus({ preventScroll: true });
  focus.scrollIntoView({ block: "nearest" });
}
