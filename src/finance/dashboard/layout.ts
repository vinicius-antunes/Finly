import { profileStorage as localStorage } from "../../experimental/profile.ts";
export const widgets = {
  balance: { title: "Saldo projetado", description: "Projeção, caixa registrado e margem de segurança.", min: 3, max: 12, rows: 5 },
  reserve: { title: "Reserva protegida", description: "Reserva de referência e dinheiro guardado nos cofrinhos.", min: 3, max: 8, rows: 5 },
  spending: { title: "Gastos mensais", description: "Despesas registradas nos últimos seis meses.", min: 4, max: 12, rows: 5 },
  invoice: { title: "Fatura do cartão", description: "Valor da fatura, situação e vencimentos registrados.", min: 3, max: 12, rows: 4 },
  expenses: { title: "Despesas fora do cartão", description: "Despesas pagas e pendentes.", min: 3, max: 8, rows: 4 },
  income: { title: "Entradas recebidas", description: "Valores recebidos e receitas previstas.", min: 3, max: 8, rows: 4 },
  refunds: { title: "Reembolsos a receber", description: "Valores em aberto e quantidade de reembolsos pendentes.", min: 3, max: 8, rows: 4 },
  budget: { title: "Comprometimento do orçamento", description: "Obrigações e margem em relação à receita de referência.", min: 4, max: 12, rows: 4 },
  attention: { title: "Atenção do mês", description: "Faturas, reembolsos e compras que precisam de atenção.", min: 4, max: 12, rows: 5 },
  due: { title: "Próximos vencimentos", description: "Obrigações em atraso ou com data definida.", min: 4, max: 12, rows: 5 },
  notices: { title: "Notificações", description: "Avisos ativos e não lidos da Central.", min: 4, max: 12, rows: 5 },
  goals: { title: "Planejamentos e metas", description: "Objetivos ativos, dinheiro guardado e aportes previstos.", min: 4, max: 12, rows: 5 },
  subscriptions: { title: "Assinaturas", description: "Recorrências categorizadas como assinaturas.", min: 4, max: 12, rows: 5 },
  limits: { title: "Utilização dos cartões", description: "Estimativas com base nos limites e nas faturas cadastradas.", min: 4, max: 12, rows: 5 },
  categories: { title: "Gastos por categoria", description: "Distribuição das despesas no mês de referência.", min: 5, max: 12, rows: 6 },
  comparison: { title: "Receitas × despesas", description: "Comparação entre valores realizados e não liquidados.", min: 5, max: 12, rows: 6 },
  porquinho: { title: "Porquinho", description: "Reservas guardadas, rendimento confirmado e evolução registrada.", min: 3, max: 12, rows: 5 },
  history: { title: "Evolução dos saldos registrados", description: "Variação mensal do caixa registrado e projeção do Finly.", min: 5, max: 12, rows: 6 },
} as const;

export type WidgetId = keyof typeof widgets;
export const widgetIds = Object.keys(widgets) as WidgetId[];
export const originalIds = widgetIds.slice(0, 9);
export const breakpoints = ["desktop", "tablet", "mobile"] as const;
export type Breakpoint = typeof breakpoints[number];
export type Placement = { i: WidgetId; x: number; y: number; w: number; h: number };
export type Dashboard = { version: 1; visible: WidgetId[]; layouts: Record<Breakpoint, Placement[]> };
export const dashboardKey = "finly-dashboard-v1";
export const columns = 12;
export const maxRows = 200;

export function sizeLimits(id: WidgetId, breakpoint: Breakpoint) {
  const spec = widgets[id];
  const minW = breakpoint === "mobile" ? 12 : breakpoint === "tablet" ? Math.max(6, spec.min) : spec.min;
  const maxW = Math.max(spec.max, minW);
  return { minW, maxW, minH: spec.rows, maxH: spec.rows + 4 };
}

const desktopWidths = [4, 3, 5, 3, 3, 3, 3, 6, 6];
const tabletWidths = [6, 6, 12, 6, 6, 6, 6, 12, 12];
export const overlaps = (a: Placement, b: Placement) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function append(layout: Placement[], id: WidgetId, bp: Breakpoint) {
  const { minW, maxW, minH } = sizeLimits(id, bp);
  const w = Math.min(maxW, Math.max(minW, 6));
  const y = layout.reduce((bottom, row) => Math.max(bottom, row.y + row.h), 0);
  const placement = { i: id, x: 0, y, w, h: minH };
  if (y + minH <= maxRows) return placement;
  for (let row = 0; row + minH <= maxRows; row++) {
    const candidate = { ...placement, y: row };
    if (!layout.some(item => overlaps(item, candidate))) return candidate;
  }
  // A fragmented or corrupted layout can be repacked without losing widget visibility.
  return placement;
}

function originalLayout(bp: Breakpoint) {
  const grid: Placement[] = [];
  let x = 0, y = 0, height = 0;
  originalIds.forEach((i, index) => {
    const w = bp === "desktop" ? desktopWidths[index] : bp === "tablet" ? tabletWidths[index] : columns;
    if (x + w > columns) { x = 0; y += height; height = 0; }
    const h = widgets[i].rows;
    grid.push({ i, x, y, w, h });
    x += w;
    height = Math.max(height, h);
  });
  return grid;
}
export function originalDashboard(): Dashboard {
  return { version: 1, visible: [...originalIds], layouts: {
    desktop: originalLayout("desktop"), tablet: originalLayout("tablet"), mobile: originalLayout("mobile"),
  } };
}
export const visualOrder = (layout: Placement[]) => [...layout].sort((a, b) => a.y - b.y || a.x - b.x);
export const layoutSignature = (layout: Placement[]) =>
  JSON.stringify([...layout].sort((a, b) => a.i.localeCompare(b.i)).map(({ i, x, y, w, h }) => [i, x, y, w, h]));

export function isOriginal(dashboard: Dashboard, bp: Breakpoint) {
  return layoutSignature(dashboard.layouts[bp]) === layoutSignature(originalLayout(bp));
}

function isId(id: unknown): id is WidgetId {
  return typeof id === "string" && Object.hasOwn(widgets, id);
}

function safeLayout(value: unknown, visible: WidgetId[], bp: Breakpoint) {
  const rows: Placement[] = [];
  const seen = new Set<WidgetId>();
  if (Array.isArray(value)) for (const row of value.slice(0, widgetIds.length * 2)) {
    if (!row || !isId(row.i) || !visible.includes(row.i) || seen.has(row.i)) continue;
    const { i, x, y, w, h } = row;
    const { minW, maxW, minH, maxH } = sizeLimits(i, bp);
    if (![x, y, w, h].every(Number.isInteger) || x < 0 || y < 0 || y > 200 ||
      w < minW || w > maxW || x + w > columns || h < minH || h > maxH || y + h > maxRows) continue;
    const placement = { i, x, y, w, h };
    if (rows.some(existing => overlaps(existing, placement))) continue;
    rows.push(placement);
    seen.add(i);
  }
  for (const i of visible) if (!seen.has(i)) rows.push(append(rows, i, bp));
  if (rows.some(item => item.y + item.h > maxRows)) {
    const packed: Placement[] = [];
    for (const id of visible) packed.push(append(packed, id, bp));
    return packed;
  }
  return rows;
}

export function validateDashboard(input: unknown): Dashboard {
  const fallback = originalDashboard();
  if (!input || typeof input !== "object") return fallback;
  const raw = input as { version?: unknown; visible?: unknown; layouts?: Partial<Record<Breakpoint, unknown>> };
  if (raw.version !== 1) return fallback;
  const eligible = Array.isArray(raw.visible) ? raw.visible.filter(isId) : undefined;
  const visible = eligible?.length || (Array.isArray(raw.visible) && !raw.visible.length)
    ? [...new Set(eligible)] : fallback.visible;
  return { version: 1, visible, layouts: {
    desktop: safeLayout(raw.layouts?.desktop ?? fallback.layouts.desktop, visible, "desktop"),
    tablet: safeLayout(raw.layouts?.tablet ?? fallback.layouts.tablet, visible, "tablet"),
    mobile: safeLayout(raw.layouts?.mobile ?? fallback.layouts.mobile, visible, "mobile"),
  } };
}

export function readDashboard() {
  try { return validateDashboard(JSON.parse(localStorage.getItem(dashboardKey) ?? "null")); }
  catch { return originalDashboard(); }
}

export function setVisible(dashboard: Dashboard, id: WidgetId, show: boolean): Dashboard {
  if (dashboard.visible.includes(id) === show) return dashboard;
  const visible = show ? [...dashboard.visible, id] : dashboard.visible.filter(item => item !== id);
  const update = (bp: Breakpoint) => safeLayout(dashboard.layouts[bp], visible, bp);
  return { ...dashboard, visible, layouts: { desktop: update("desktop"), tablet: update("tablet"), mobile: update("mobile") } };
}
