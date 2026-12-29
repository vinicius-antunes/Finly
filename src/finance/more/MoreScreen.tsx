// N1: página "Mais" do celular. Lista as telas que não estão na barra de baixo;
// ao tocar, a tela abre e a barra continua com "Mais" marcado.
import type { LucideIcon } from "lucide-react";
import { CalendarDays, ChevronRight, Settings, Target, TrendingUp } from "lucide-react";
import { destinations, routeHref, type Screen } from "../navigation";

/** Telas fora da barra de baixo (Início, Lançamentos e Cartões ficam na barra). */
export const moreScreens = ["planning", "investments", "calendar", "settings"] as const satisfies readonly Screen[];

const details: Record<(typeof moreScreens)[number], { icon: LucideIcon; summary: string }> = {
  planning: { icon: Target, summary: "Metas e orçamento do mês" },
  investments: { icon: TrendingUp, summary: "Porquinhos, poupança, CDB e Tesouro" },
  calendar: { icon: CalendarDays, summary: "Vencimentos e eventos do mês" },
  settings: { icon: Settings, summary: "Tema, backup, categorias e mais" },
};

export function MoreScreen({ period, onNavigate }: { period: string; onNavigate: (screen: Screen) => void }) {
  return (
    <nav className="settings-home more-screen" aria-label="Outras telas">
      {moreScreens.map((id) => {
        const { icon: Icon, summary } = details[id];
        // Investimentos abre pela primeira aba, Porquinhos.
        const first: Screen = id === "investments" ? "porquinho" : id;
        const label = destinations.find((d) => d.id === id)!.label;
        return (
          <a
            key={id}
            className="settings-home-card"
            href={routeHref(first, period)}
            aria-labelledby={`more-${id}`}
            aria-describedby={`more-${id}-summary`}
            onClick={(e) => {
              e.preventDefault();
              onNavigate(first);
            }}
          >
            <span className="settings-home-icon" aria-hidden="true"><Icon /></span>
            <strong id={`more-${id}`}>{label}</strong>
            <small id={`more-${id}-summary`}>{summary}</small>
            <ChevronRight className="settings-home-chevron" aria-hidden="true" />
          </a>
        );
      })}
    </nav>
  );
}
