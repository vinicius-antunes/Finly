import { useEffect, useState } from "react";
import { monthNow } from "@/lib/legacy";
import { monthOK } from "./model";
export const destinations = [
  { id: "overview", path: "visao-geral", label: "Visão geral" },
  { id: "entries", path: "lancamentos", label: "Lançamentos" },
  { id: "invoice", path: "cartoes", label: "Cartões" },
  { id: "installments", path: "parcelas", label: "Parcelas e recorrências" },
  { id: "refunds", path: "reembolsos", label: "Reembolsos" },
  { id: "planning", path: "planejamentos", label: "Planejamentos" },
  { id: "porquinho", path: "porquinho", label: "Porquinho" },
  { id: "investments", path: "investimentos", label: "Investimentos" },
  { id: "calendar", path: "calendario", label: "Calendário financeiro" },
  { id: "settings", path: "configuracoes", label: "Configurações" },
] as const;
/** Valor de ?cartao= que abre o cadastro de cartão novo em Configurações. */
export const NEW_CARD = "novo";
export type Screen = (typeof destinations)[number]["id"];
export const tabs = ["financeiro", "categorias", "aparencia", "privacidade", "notificacoes", "backup", "diagnostico", "sobre"] as const;
export type SettingsTab = (typeof tabs)[number];
export const tabLabels: Record<SettingsTab, string> = {
  financeiro: "Financeiro",
  categorias: "Categorias",
  aparencia: "Aparência",
  privacidade: "Privacidade",
  notificacoes: "Notificações",
  backup: "Backup",
  diagnostico: "Diagnóstico",
  sobre: "Sobre",
};
type Location = { screen: Screen; period: string; tab: SettingsTab; cardId?: string; porquinhoId?: string };
export function parseLocation(hash: string): Location {
  const base = "https://finly.local";
  // Treat the fragment as a local route even when it contains a malformed host.
  const path = hash.replace(/^#/, "").replace(/^[/\\]+/, "");
  const u = new URL(base + "/" + path);
  const segments = u.pathname.split("/").filter(Boolean);
  // "fatura" é o endereço antigo da tela Cartões: atalhos e notificações salvos continuam abrindo.
  const first = segments[0] === "fatura" ? "cartoes" : segments[0];
  const screen = destinations.find((d) => d.path === first)?.id ?? "overview";
  const cardId = (screen === "settings" && segments[1] === "financeiro") || screen === "invoice" ? u.searchParams.get("cartao") : null;
  return {
    screen,
    ...(cardId ? { cardId } : {}),
    ...(screen === "porquinho" && u.searchParams.get("reserva") ? { porquinhoId: u.searchParams.get("reserva")! } : {}),
    period: monthOK(u.searchParams.get("competencia"))
      ? u.searchParams.get("competencia")!
      : monthNow(),
    tab: tabs.includes(segments[1] as SettingsTab)
      ? (segments[1] as SettingsTab)
      : "financeiro",
  };
}
export function routeHref(
  screen: Screen,
  period: string,
  tab: SettingsTab = "financeiro",
  cardId?: string,
) {
  return (
    "#/" +
    destinations.find((d) => d.id === screen)!.path +
    (screen === "settings" ? "/" + tab : "") +
    "?competencia=" +
    encodeURIComponent(period) +
    (((screen === "settings" && tab === "financeiro") || screen === "invoice") && cardId ? "&cartao=" + encodeURIComponent(cardId) : "") +
    (screen === "porquinho" && cardId ? "&reserva=" + encodeURIComponent(cardId) : "")
  );
}
export function useNavigation() {
  const [route, setRoute] = useState(() => parseLocation(window.location.hash));
  useEffect(() => {
    const update = () =>
      setRoute((old) => {
        const next = parseLocation(window.location.hash);
        return JSON.stringify(next) === JSON.stringify(old) ? old : next;
      });
    window.addEventListener("hashchange", update);
    window.addEventListener("popstate", update);
    if (!window.location.hash)
      history.replaceState(
        null,
        "",
        routeHref(route.screen, route.period, route.tab),
      );
    return () => {
      window.removeEventListener("hashchange", update);
      window.removeEventListener("popstate", update);
    };
  }, []);
  function navigate(next: Location) {
    const href = routeHref(next.screen, next.period, next.tab, next.cardId ?? next.porquinhoId);
    if (window.location.hash !== href) history.pushState(null, "", href);
    setRoute(next);
  }
  return {
    ...route,
    setScreen: (screen: Screen) =>
      navigate({
        ...route,
        screen,
        cardId: undefined,
        porquinhoId: undefined,
        tab: screen === "settings" ? "financeiro" : route.tab,
      }),
    setPeriod: (period: string) => {
      if (monthOK(period)) navigate({ ...route, period });
    },
    setCard: (cardId: string) => navigate({ ...route, cardId }),
    /** Configurações > Financeiro com Gerenciar cartões aberto no cadastro de cartão novo. */
    openNewCard: () => navigate({ ...route, screen: "settings", tab: "financeiro", cardId: NEW_CARD, porquinhoId: undefined }),
    setTab: (tab: SettingsTab) =>
      navigate({ ...route, screen: "settings", tab, cardId: undefined }),
    href: (screen: Screen) => routeHref(screen, route.period),
  };
}
