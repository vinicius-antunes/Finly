import { profileStorage as localStorage } from "../experimental/profile.ts";
import { createContext, useContext, useSyncExternalStore } from "react";

export const APPEARANCE_KEY = "finly-react-appearance";
export const defaultAppearance = { lightRays: true, sidebarHover: true, reduceMotion: false };
export type Appearance = typeof defaultAppearance;

export function savedAppearance(): Appearance {
  try {
    const stored = JSON.parse(localStorage.getItem(APPEARANCE_KEY) ?? "null") as Partial<Appearance> | null;
    return {
      lightRays: typeof stored?.lightRays === "boolean" ? stored.lightRays : defaultAppearance.lightRays,
      sidebarHover: typeof stored?.sidebarHover === "boolean" ? stored.sidebarHover : defaultAppearance.sidebarHover,
      reduceMotion: typeof stored?.reduceMotion === "boolean" ? stored.reduceMotion : defaultAppearance.reduceMotion,
    };
  } catch {
    return defaultAppearance;
  }
}

const query = "(prefers-reduced-motion: reduce)";
function subscribe(listener: () => void) {
  const preference = window.matchMedia(query);
  preference.addEventListener("change", listener);
  return () => preference.removeEventListener("change", listener);
}
const reducedBySystem = () => window.matchMedia(query).matches;

export function useSystemReducedMotion() {
  return useSyncExternalStore(subscribe, reducedBySystem, () => false);
}

export const AppMotion = createContext(false);
export const useAppReducedMotion = () => useContext(AppMotion);
