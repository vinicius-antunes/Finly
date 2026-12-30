import type { RefObject } from "react";
import { ChevronLeft, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MonthPicker } from "@/components/ui/month-picker";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Screen } from "@/components/navigation/FinanceSidebar";
import type { Kind } from "../model";
import { inEntries, inInvestments, routeHref, tabLabels, type SettingsView } from "../navigation";
import { Field } from "./ui";

const subtitle: Partial<Record<Screen, string>> = {
  more: "As outras telas do Finly.",
};

/** Título da tela, mês de referência e ações principais (novo lançamento, importar, dashboard). */
export function PageHeading({
  screen,
  titles,
  period,
  onPeriod,
  onNewEntry,
  onImport,
  dashboardTrigger,
  editingDashboard,
  onToggleDashboard,
  settingsTab,
  onSettingsHome,
}: {
  settingsTab: SettingsView;
  onSettingsHome: () => void;
  screen: Screen;
  titles: Record<Screen, string>;
  period: string;
  onPeriod: (period: string) => void;
  onNewEntry: (kind: Kind) => void;
  onImport: () => void;
  dashboardTrigger: RefObject<HTMLButtonElement | null>;
  editingDashboard: boolean;
  onToggleDashboard: () => void;
}) {
  return (
    <div className="heading home-heading">
      <div>
        {screen === "settings" && settingsTab !== "inicio" && <a className="settings-back" href={routeHref("settings", period)}
          onClick={event => { event.preventDefault(); onSettingsHome(); }}><ChevronLeft aria-hidden="true" /><span className="sr-only">Voltar para </span>Configurações</a>}
        <h1 tabIndex={-1}>
          {screen === "settings" && settingsTab !== "inicio" ? tabLabels[settingsTab] : inEntries(screen) ? titles.entries : inInvestments(screen) ? titles.investments : titles[screen]}
        </h1>
        {subtitle[screen] && <p className="muted home-subtitle">{subtitle[screen]}</p>}
      </div>
      {/* N1: a página "Mais" é só uma lista de telas, sem mês nem novo lançamento. */}
      {screen !== "more" && screen !== "settings" && (
      <div className={"home-header-actions" + (inEntries(screen) ? " importer-header-actions" : "")}>
        <div className="finance-actions home-toolbar">
          <Field label="Mês de referência">
            <MonthPicker
              type="month"
              required
              value={period}
              onChange={(e) => {
                if (e.target.value) onPeriod(e.target.value);
              }}
            />
          </Field>
        </div>
        {!inInvestments(screen) && (
          <Button
            onClick={() =>
              onNewEntry(
                screen === "refunds"
                  ? "reimbursement"
                  : screen === "invoice"
                    ? "credit"
                    : "out",
              )
            }
          >
            Novo lançamento
          </Button>
        )}
        {inEntries(screen) && <Button variant="outline" onClick={onImport}>Importar</Button>}
        {screen === "overview" && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button ref={dashboardTrigger} className="dashboard-trigger" size="icon" variant="outline"
                aria-label="Personalizar dashboard" aria-pressed={editingDashboard}
                onClick={onToggleDashboard}>
                <SlidersHorizontal aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent sideOffset={6}>Personalizar dashboard</TooltipContent>
          </Tooltip>
        )}
      </div>
      )}
    </div>
  );
}
