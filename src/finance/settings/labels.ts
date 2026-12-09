import type { Settings } from "../model";

export const settingsLabels: Record<keyof Settings, string> = {
  salary: "Salário líquido",
  reserve: "Reserva protegida",
  cushion: "Margem pessoal",
  goal: "Meta à vista",
  installmentCap: "Teto mensal de parcelas",
  dueDay: "Dia de vencimento",
  cardLabel: "Nome do cartão",
  includeExpectedRefunds: "Incluir reembolsos previstos nas projeções",
};
