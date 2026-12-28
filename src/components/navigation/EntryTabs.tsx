// Lançamentos reúne quatro telas. Cada aba tem endereço próprio, então links antigos continuam valendo.
import { entryTabs, routeHref, type Screen } from "@/finance/navigation";

export function EntryTabs({ screen, period, onNavigate }: {
  screen: Screen;
  period: string;
  onNavigate: (screen: Screen) => void;
}) {
  return (
    <nav className="entries-views" aria-label="Partes de Lançamentos">
      {entryTabs.map(({ id, label }) => (
        <a key={id} href={routeHref(id, period)} aria-current={screen === id ? "page" : undefined}
          onClick={(e) => {
            if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            onNavigate(id);
          }}>
          {label}
        </a>
      ))}
    </nav>
  );
}
