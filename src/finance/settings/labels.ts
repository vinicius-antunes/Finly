import type { Settings } from "../model";

export const settingsLabels: Partial<Record<keyof Settings, string>> = {
  salary: "Salário líquido",
  reserve: "Reserva protegida",
  cushion: "Margem de segurança",
  installmentCap: "Teto mensal de parcelas",
  includeExpectedRefunds: "Incluir reembolsos previstos nas projeções",
};

/** Só valem para a fatura do formato antigo; aparecem quando ainda há compras nesse formato. */
export const legacyCardLabels: Partial<Record<keyof Settings, string>> = {
  dueDay: "Dia de vencimento",
  cardLabel: "Nome do cartão",
};

export const settingsHelp: Partial<Record<keyof Settings, string>> = {
  salary: "Quanto você recebe por mês, já com os descontos. O Finly usa esse valor na previsão até você registrar o salário recebido.",
  reserve: "Dinheiro guardado que você não quer gastar. É só um lembrete na Visão Geral e não muda seu saldo.",
  cushion: "Uma folga para imprevistos. O Finly desconta esse valor da previsão do mês. Exemplo: com R$ 200, o saldo projetado fica R$ 200 menor.",
  installmentCap: "O máximo que você quer pagar de fatura por mês. Ao simular uma compra, o Finly avisa se ela passa desse valor. Não bloqueia nada.",
  includeExpectedRefunds: "Marque para contar na previsão o dinheiro que ainda vão te devolver. Desmarcado, só conta depois que você receber.",
};
