import { useSyncExternalStore } from "react";

/**
 * Offline service worker and safe updates. A new version downloads in the background and waits:
 * it takes over when the person clicks "Atualizar agora", or when Finly is opened or reloaded in its
 * only tab, before anything is on screen. Other open tabs are asked to reload, so two versions never
 * keep working side by side without notice. Failures never block the app.
 */
export type UpdateState = "idle" | "ready" | "updating" | "updated-elsewhere";
let state: UpdateState = "idle";
let waiting: ServiceWorker | null = null;
let requested = false;
/** The change asked for on opening came only after the screen was in use: the reload then waits for the person. */
let late = false;
let taken = false;
const listeners = new Set<() => void>();
const set = (next: UpdateState) => {
  state = next;
  listeners.forEach((listener) => listener());
};
/** How long to wait for the browser to change versions before reloading anyway. */
const HELD = 1500;
const RETRY = "finly-update-retry";
const CHECK_EVERY = 10 * 60 * 1000;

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
    // After Ctrl + Shift + R the page has no controller, but an installed version still means there is a new one.
    if (worker && registration.active) {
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
  // A window side by side with another one never becomes hidden: coming back to it also checks.
  window.addEventListener("focus", check);
  window.setInterval(check, CHECK_EVERY);
}

const ask = (worker: ServiceWorker, type: string, limit: number) => new Promise<{ alone?: boolean } | null>((resolve) => {
  const channel = new MessageChannel();
  const timer = window.setTimeout(() => resolve(null), limit);
  channel.port1.onmessage = (event) => {
    clearTimeout(timer);
    resolve(event.data);
  };
  worker.postMessage({ type }, [channel.port2]);
});

/**
 * Runs before the first render: a version that already finished downloading takes over here, when there is
 * nothing being edited. Resolves true when the page is about to reload. With another Finly tab open, or on
 * any doubt, nothing changes and the notice offers the update as usual.
 */
export async function updateOnOpen(): Promise<boolean> {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator) || !navigator.serviceWorker.controller) return false;
  try {
    const worker = (await navigator.serviceWorker.getRegistration("/"))?.waiting;
    const retried = sessionStorage.getItem(RETRY) !== null;
    sessionStorage.removeItem(RETRY);
    if (!worker || !(await ask(worker, "finly-alone", 2500))?.alone) return false;
    const changed = new Promise<boolean>((resolve) => {
      navigator.serviceWorker.addEventListener("controllerchange", () => resolve(true), { once: true });
      window.setTimeout(() => resolve(false), HELD);
    });
    worker.postMessage({ type: "finly-activate" });
    if (!await changed) {
      // Chrome can hold the old version until the page leaves: one more reload lets it go. Never more than one.
      if (retried) {
        late = true;
        return false;
      }
      sessionStorage.setItem(RETRY, "1");
    }
    location.reload();
    return true;
  } catch {
    return false;
  }
}

export function registerServiceWorker() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  let controlled = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    // The first installation takes control without a new version: nothing to reload.
    if (!controlled && !requested) {
      controlled = true;
      return;
    }
    if (requested) location.reload();
    else if (late) {
      late = false;
      taken = true;
      set("ready");
    } else set("updated-elsewhere");
  });
  const register = () => void navigator.serviceWorker.register("/sw.js", { scope: "/" })
    .then(track).catch(() => undefined);
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
  void requestPersistentStorage();
}

export function applyUpdate() {
  if (taken) return location.reload();
  if (!waiting || requested) return;
  requested = true;
  set("updating");
  waiting.postMessage({ type: "finly-activate" });
  // The page leaving is what frees a version the browser is holding. If it is still waiting, the notice comes back.
  window.setTimeout(() => location.reload(), HELD);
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
