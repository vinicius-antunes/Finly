// Estado vazio no formato do Empty do shadcn/ui (título, descrição e ação), com os tokens do Finly.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Empty({ title, description, action, className, heading = "h3", ...props }: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  heading?: "h2" | "h3" | "strong";
} & Omit<React.ComponentProps<"div">, "title">) {
  const Title = heading;
  return (
    <div data-slot="empty" className={cn("empty-state", className)} {...props}>
      <Title className="empty-state-title">{title}</Title>
      {description && <p className="empty-state-description">{description}</p>}
      {action && <div className="empty-state-action">{action}</div>}
    </div>
  );
}
