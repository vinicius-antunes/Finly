import {
  CalendarDays,
  PiggyBank,
  TrendingUp,
  House,
  ReceiptText,
  CreditCard,
  Layers,
  RefreshCw,
  Target,
  Settings,
  X,
  Menu,
} from "lucide-react";
import { destinations, inEntries, inInvestments, type Screen, routeHref } from "@/finance/navigation";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar";
export type { Screen } from "@/finance/navigation";
const icons = {
  calendar: CalendarDays,
  overview: House,
  entries: ReceiptText,
  invoice: CreditCard,
  installments: Layers,
  recurrences: Layers,
  refunds: RefreshCw,
  planning: Target,
  porquinho: PiggyBank,
  investments: TrendingUp,
  settings: Settings,
  more: Menu,
};
export function FinanceSidebar({
  screen,
  onNavigate,
  period,
}: {
  screen: Screen;
  onNavigate: (screen: Screen) => void;
  period: string;
}) {
  const { setOpenMobile, isMobile } = useSidebar();
  return (
    <Sidebar collapsible="icon" className="finance-sidebar">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              className="finance-brand"
              aria-label="Finly — início"
              onClick={() => {
                onNavigate("overview");
                setOpenMobile(false);
              }}
            >
              <span className="brand-copy">
                <span className="finance-brand-mark" aria-hidden="true" />
                <small>FINANÇAS COM CLAREZA</small>
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarSeparator />
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>SEU ESPAÇO</SidebarGroupLabel>
          <SidebarMenu>
            {destinations.filter((d) => d.id !== "more" && d.id !== "porquinho" && (d.id === "entries" || !inEntries(d.id))).map((d) => {
              const Icon = icons[d.id];
              return (
                <SidebarMenuItem key={d.id}>
                  <SidebarMenuButton
                    asChild
                    tooltip={d.label}
                    isActive={screen === d.id || (d.id === "entries" && inEntries(screen)) || (d.id === "investments" && inInvestments(screen))}
                  >
                    <a
                      href={routeHref(d.id === "investments" ? "porquinho" : d.id, period)}
                      aria-label={d.label}
                      aria-current={screen === d.id || (d.id === "entries" && inEntries(screen)) || (d.id === "investments" && inInvestments(screen)) ? "page" : undefined}
                      onClick={(e) => {
                        if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)
                          return;
                        e.preventDefault();
                        onNavigate(d.id === "investments" ? "porquinho" : d.id);
                        setOpenMobile(false);
                      }}
                    >
                      <Icon />
                      <span>{d.label}</span>
                    </a>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      {isMobile && (
        <SidebarFooter>
          <SidebarMenuButton
            aria-label="Fechar menu"
            onClick={() => setOpenMobile(false)}
          >
            <X />
            <span>Fechar menu</span>
          </SidebarMenuButton>
        </SidebarFooter>
      )}
    </Sidebar>
  );
}
