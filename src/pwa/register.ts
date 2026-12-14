import { useSyncExternalStore } from "react";

/**
 * Offline service worker and safe updates. A new version downloads in the background and waits:
 * it only takes over when the person clicks "Atualizar". Other open tabs are then asked to reload,
 * so two versions never keep working side by side without notice. Failures never block the app.
 */
export type UpdateState = "idle" | "ready" | "updated-elsewhere";
let state: UpdateState = "idle";
let waiting: ServiceWorker | null = null;
let requested = false;
const listeners = new Set<() => void>();
const set = (next: UpdateState) => {
  state = next;
  listeners.forEach((listener) => listener());
};
const HOUR = 60 * 60 * 1000;

export const standalone = () =>
  matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** Asks the browser not to evict local data. Only in the installed app, where no prompt is shown to the person. */
export async function requestPersistentStorage() {
  if (!navigator.storage?.persist || !standalone()) return;
  try {
    if (!(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    // The browser keeps its default policy.
  }
}

function track(registration: ServiceWorkerRegistration) {
  const offer = (worker: ServiceWorker | null) => {
    if (worker && navigator.serviceWorker.controller) {
      waiting = worker;
      if (state === "idle") set("ready");
    }
  };
  offer(registration.waiting);
  registration.addEventListener("updatefound", () => {
    const worker = registration.installing;
    worker?.addEventListener("statechange", () => {
      if (worker.state === "installed") offer(worker);
    });
  });
  const check = () => void registration.update().catch(() => undefined);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") check();
  });
  window.setInterval(check, HOUR);
}

export function registerServiceWorker() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  let controlled = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    // The first installation takes control without a new version: nothing to reload.
    if (!controlled) {
      controlled = true;
      return;
    }
    if (requested) location.reload();
    else set("updated-elsewhere");
  });
  const register = () => void navigator.serviceWorker.register("/sw.js", { scope: "/" })
    .then(track).catch(() => undefined);
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
  void requestPersistentStorage();
}

export function applyUpdate() {
  if (!waiting || requested) return;
  requested = true;
  waiting.postMessage({ type: "finly-activate" });
}

export function useUpdateState() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}
