import { Suspense, lazy } from "react";
import { Bell, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import type { Screen } from "@/components/navigation/FinanceSidebar";
import { inEntries, inInvestments } from "@/finance/navigation";
import { usePrivacy } from "@/finance/privacy";

const SyncLabel = typeof __FINLY_SYNC__ === "boolean" && __FINLY_SYNC__
  ? lazy(() => import("../sync/ui/SyncRunner").then(module => ({ default: module.SyncLabel }))) : null;

/** Barra do topo: menu, trilha, armazenamento local, privacidade e notificações. */
export function WorkspaceTop({
  screen,
  titles,
  notificationsOpen,
  unread,
  onOpenNotifications,
}: {
  screen: Screen;
  titles: Record<Screen, string>;
  notificationsOpen: boolean;
  unread: number;
  onOpenNotifications: () => void;
}) {
  const privacy = usePrivacy();
  return (
    <header className="workspace-top">
      <SidebarTrigger className="finance-sidebar-trigger" />
      <span className="breadcrumbs">
        {screen === "overview" || inEntries(screen) ? "Finly" : `FINLY / ${inInvestments(screen) ? titles.investments : titles[screen]}`}
      </span>
      <span className="home-local-status">
        <i /> {SyncLabel ? <Suspense fallback="Armazenamento local"><SyncLabel /></Suspense> : "Armazenamento local"}
      </span>
      <Button
        className="notification-bell"
        data-privacy-toggle
        variant="outline"
        aria-label="Modo privacidade"
        aria-pressed={privacy.hidden}
        title={privacy.hidden ? "Revelar valores financeiros" : "Ocultar valores financeiros"}
        onClick={privacy.toggle}
      >
        {privacy.hidden ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
      </Button>
      <Button
        className="notification-bell"
        variant="outline"
        aria-label="Notificações"
        title="Notificações"
        aria-haspopup="dialog"
        aria-expanded={notificationsOpen}
        onClick={onOpenNotifications}
      >
        <Bell aria-hidden="true" />
        {unread > 0 && (
          <span className="notification-count" aria-label="não lidas">
            {unread}
          </span>
        )}
      </Button>
    </header>
  );
}
