// F6 (facelift do celular): barra de abas fixa embaixo, só até 600 px (CSS).
// Início, Lançamentos, "+" (Novo lançamento), Cartões e Mais (N1: abre a página "Mais").
// F7 dá vidro no iPhone e F8 dá o visual Material no Android, só por CSS (html[data-platform]).
import { useSlidingSelection } from "@/hooks/use-sliding-selection";
import { CreditCard, House, Menu, Plus, ReceiptText } from "lucide-react";
import { useSidebar } from "@/components/ui/sidebar";
import { inEntries, routeHref, type Screen } from "@/finance/navigation";

const tabs = [
  { id: "overview", label: "Início", icon: House },
  { id: "entries", label: "Lançamentos", icon: ReceiptText },
  { id: "invoice", label: "Cartões", icon: CreditCard },
] as const;

export function MobileTabBar({
  screen,
  period,
  onNavigate,
  onNewEntry,
}: {
  screen: Screen;
  period: string;
  onNavigate: (screen: Screen) => void;
  onNewEntry: () => void;
}) {
  const { isMobile, setOpenMobile } = useSidebar();
  // No Android o destaque fica só atrás do ícone.
  const slide = useSlidingSelection("fill", 'html[data-platform="android"] .mobile-tabbar-icon');
  // Fora do celular a barra nem é montada (o CSS ainda a limita a 600 px).
  if (!isMobile) return null;
  const inMore = !tabs.some((t) => t.id === screen) && !inEntries(screen);
  const tab = (t: (typeof tabs)[number]) => {
    const Icon = t.icon;
    const current = screen === t.id || (t.id === "entries" && inEntries(screen));
    return (
      <a
        key={t.id}
        href={routeHref(t.id, period)}
        aria-current={current ? "page" : undefined}
        data-active={current || undefined}
        onClick={(e) => {
          e.preventDefault();
          setOpenMobile(false);
          onNavigate(t.id);
        }}
      >
        <span className="mobile-tabbar-icon">
          <Icon aria-hidden="true" />
        </span>
        <span>{t.label}</span>
      </a>
    );
  };
  return (
    <nav ref={slide} className="mobile-tabbar" aria-label="Navegação principal">
      {tab(tabs[0])}
      {tab(tabs[1])}
      <button type="button" className="mobile-tabbar-add" aria-label="Novo lançamento" onClick={onNewEntry}>
        <Plus aria-hidden="true" />
        {/* F8: no Android o "+" vira botão flutuante com o texto "Novo". */}
        <span className="mobile-tabbar-add-label" aria-hidden="true">Novo</span>
      </button>
      {tab(tabs[2])}
      <a
        href={routeHref("more", period)}
        aria-current={screen === "more" ? "page" : undefined}
        data-active={inMore || undefined}
        onClick={(e) => {
          e.preventDefault();
          setOpenMobile(false);
          onNavigate("more");
        }}
      >
        <span className="mobile-tabbar-icon">
          <Menu aria-hidden="true" />
        </span>
        <span>Mais</span>
      </a>
    </nav>
  );
}
