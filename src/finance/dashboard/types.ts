import type { ReactNode } from "react";
import type { FinancialEvent } from "../calendar/events";
import type { State, metrics } from "../model";
import type { NotificationCenter } from "../notifications/useNotifications";
import type { Screen } from "../navigation";
import type { WidgetId } from "./layout";

export type WidgetData = {
  state: State;
  period: string;
  metrics: ReturnType<typeof metrics>;
  notifications: NotificationCenter;
  navigate: (screen: Screen) => void;
  openNotifications: () => void;
  openEvent: (event: FinancialEvent) => void;
  openCard: (id: string) => void;
  openSubscriptions: () => void;
  openOperation: (id: string) => void;
};
export type CoreWidgets = Partial<Record<WidgetId, ReactNode>>;
