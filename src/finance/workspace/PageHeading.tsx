import type { RefObject } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MonthPicker } from "@/components/ui/month-picker";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Screen } from "@/components/navigation/FinanceSidebar";
import type { Kind } from "../model";
import { inEntries, inInvestments } from "../navigation";
import { Field } from "./ui";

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
}: {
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
        {screen !== "overview" && !inEntries(screen) && (
          <p className="eyebrow">SEU ESPAÇO FINANCEIRO · LOCAL</p>
        )}
        <h1 tabIndex={-1}>
          {screen === "planning" ? "Meus planejamentos" : inEntries(screen) ? titles.entries : inInvestments(screen) ? titles.investments : titles[screen]}
        </h1>
        {screen !== "overview" && !inEntries(screen) && (
          <p className="muted home-subtitle">
            {screen === "planning"
              ? "Organize suas metas e planeje suas próximas conquistas."
              : screen === "porquinho" ? "Guarde dinheiro para cada objetivo."
              : screen === "investments" ? "Acompanhe suas aplicações e o saldo informado por cada instituição."
              : screen === "more" ? "As outras telas do Finly."
                : "Organize seus registros e referências financeiras."}
          </p>
        )}
      </div>
      {/* N1: a página "Mais" é só uma lista de telas, sem mês nem novo lançamento. */}
      {screen !== "more" && (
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
