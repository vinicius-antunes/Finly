/**
 * What an update would throw away. A minimized entry or import is always on screen as a floating button.
 * Fields typed directly on a page (Configurações and other forms) are compared with the value they had on focus.
 */
const typed = new Map<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, string>();

const editable = (target: EventTarget | null) =>
  (target instanceof HTMLInputElement && !["checkbox", "radio", "search", "file", "button"].includes(target.type)) ||
  target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement ? target : null;

export function watchTyping() {
  document.addEventListener("focusin", (event) => {
    const field = editable(event.target);
    if (!field) return;
    for (const old of typed.keys()) if (!old.isConnected) typed.delete(old);
    const form = field.closest("form");
    if (form ? form.getAttribute("role") === "search" : !location.hash.startsWith("#/configuracoes")) return;
    if (!typed.has(field)) typed.set(field, field.value);
  });
}

export const hasTypedChanges = () => [...typed].some(([field, before]) => field.isConnected && field.value !== before);

export const openDraft = () => document.querySelector<HTMLButtonElement>(".entry-draft-button");
