// Esqueleto da Home exibido enquanto os dados locais abrem.
import { Skeleton } from "./skeleton";

export function AppSkeleton({ label = "Carregando seus dados locais…" }: { label?: string }) {
  return (
    <div className="app-skeleton" role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      <div className="app-skeleton-rail" aria-hidden="true">
        {Array.from({ length: 7 }, (_, i) => <Skeleton key={i} className="app-skeleton-icon" />)}
      </div>
      <div className="app-skeleton-main" aria-hidden="true">
        <Skeleton className="app-skeleton-line short" />
        <div className="app-skeleton-heading">
          <Skeleton className="app-skeleton-title" />
          <Skeleton className="app-skeleton-button" />
        </div>
        <div className="app-skeleton-grid">
          <Skeleton className="app-skeleton-card tall" />
          <Skeleton className="app-skeleton-card tall" />
          <Skeleton className="app-skeleton-card tall" />
        </div>
        <div className="app-skeleton-grid four">
          {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="app-skeleton-card" />)}
        </div>
      </div>
    </div>
  );
}

export function PanelSkeleton({ label, className = "" }: { label: string; className?: string }) {
  return (
    <section className={"home-panel panel-skeleton " + className} role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      <Skeleton className="app-skeleton-line" aria-hidden="true" />
      <Skeleton className="app-skeleton-line short" aria-hidden="true" />
      <Skeleton className="panel-skeleton-body" aria-hidden="true" />
    </section>
  );
}
