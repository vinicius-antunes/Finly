/** Cores prontas do cartão. Sem cor, a tela Cartões escolhe uma automática pelo id. */
export const CARD_COLORS = [
  { id: "grafite", label: "Grafite", hex: "#4a4f57" },
  { id: "azul", label: "Azul", hex: "#4a6a96" },
  { id: "verde", label: "Verde", hex: "#3c6f5c" },
  { id: "vinho", label: "Vinho", hex: "#7a3e52" },
  { id: "indigo", label: "Índigo", hex: "#4f4a96" },
  { id: "bronze", label: "Bronze", hex: "#7a6447" },
  { id: "petroleo", label: "Petróleo", hex: "#2f6670" },
  { id: "roxo", label: "Roxo", hex: "#6a4a8a" },
] as const;
export type CardColor = (typeof CARD_COLORS)[number]["id"];
export const isCardColor = (value: unknown): value is CardColor =>
  CARD_COLORS.some((color) => color.id === value);
