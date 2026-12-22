import { types, typeIds } from "../notifications/rules.ts";
import { settingsLabels } from "./labels.ts";
import type { SettingsTab } from "../navigation";
import { syncEnabled } from "../../experimental/profile.ts";

export type Setting = {
  tab: SettingsTab;
  target: string;
  label: string;
  terms?: string;
  fallback?: string;
};

const settings: Setting[] = [
  { tab: "financeiro", target: "intelligent-import", label: "Importador Inteligente", terms: "extrato planilha excel csv ofx revisão orientações" },
  ...Object.entries(settingsLabels).map(([target, label]): Setting => ({
    tab: "financeiro", target, label: target === "cardLabel" ? "Nome do cartão principal" : label,
    terms: "referências financeiras ajustes " + ({
      salary: "renda remuneração", reserve: "saldo de segurança", cushion: "folga",
      goal: "objetivo", installmentCap: "limite orçamento", dueDay: "fatura principal",
      cardLabel: "fatura principal", includeExpectedRefunds: "previsão recebimentos",
    }[target] ?? ""),
  })),
  { tab: "financeiro", target: "accounts", label: "Gerenciar contas", terms: "cadastro editar arquivar reativar conta bancária poupança dinheiro", fallback: "prepare-catalog" },
  { tab: "financeiro", target: "cards", label: "Gerenciar cartões", terms: "cadastro editar arquivar reativar nome cartão crédito melhor dia estimado de compra", fallback: "prepare-catalog" },
  { tab: "financeiro", target: "card-close", label: "Dia do fechamento", terms: "cartão crédito fechar fatura ciclo", fallback: "prepare-catalog" },
  { tab: "financeiro", target: "card-due", label: "Dia do vencimento do cartão", terms: "cartão crédito pagar fatura ciclo", fallback: "prepare-catalog" },
  { tab: "financeiro", target: "card-rule", label: "Compra no fechamento", terms: "cartão fatura atual próxima regra fechamento melhor dia", fallback: "prepare-catalog" },
  { tab: "financeiro", target: "card-limit", label: "Limite de crédito", terms: "cartão valor opcional limite bancário", fallback: "prepare-catalog" },
  { tab: "categorias", target: "categories", label: "Gerenciar categorias", terms: "nova categoria criar editar renomear arquivar reativar reclassificar excluir", fallback: "prepare-catalog" },
  { tab: "categorias", target: "category-types", label: "Modalidades de lançamento", terms: "categorias inteligentes despesa receita cartão reembolso", fallback: "categories" },
  { tab: "categorias", target: "category-defaults", label: "Padrões por modalidade", terms: "categorias inteligentes comportamento único recorrente frequência mensal anual salário", fallback: "categories" },
  { tab: "aparencia", target: "theme-graphite", label: "Graphite Green", terms: "aparência tema grafite verde prévia" },
  { tab: "aparencia", target: "theme-dark", label: "Escuro Padrão", terms: "aparência tema dark noturno prévia" },
  { tab: "aparencia", target: "theme-light", label: "Claro", terms: "aparência tema light prévia" },
  { tab: "aparencia", target: "light-rays", label: "Efeitos de luz", terms: "Light Rays iluminação fundo raios aparência" },
  { tab: "aparencia", target: "sidebar-hover", label: "Expandir menu lateral ao passar o mouse", terms: "sidebar hover expansão automática barra lateral navegação" },
  { tab: "aparencia", target: "reduce-motion", label: "Reduzir animações", terms: "movimento reduzido sistema operacional transição acessibilidade" },
  { tab: "notificacoes", target: "notification-enabled", label: "Ativar notificações", terms: "central sino avisos lembretes preferências" },
  ...typeIds.map((type): Setting => ({
    tab: "notificacoes", target: "notification-" + type, label: types[type][0],
    terms: "avisos notificações lembretes antecedências",
  })),
  { tab: "notificacoes", target: "notification-limits", label: "Percentuais do limite estimado", terms: "cartão limiares utilização crédito" },
  { tab: "notificacoes", target: "notification-backup-days", label: "Frequência do lembrete de backup", terms: "dias dados avisos notificações" },
  { tab: "privacidade", target: "privacy", label: "Modo privacidade", terms: "ocultar exibir revelar valores financeiros máscara proteção visual criptografia armazenamento local" },
  { tab: "backup", target: "storage-health", label: "Verificar integridade dos comprovantes", terms: "armazenamento local quota arquivos físicos órfãos" },
  { tab: "backup", target: "cleanup-orphans", label: "Limpar arquivos órfãos", terms: "comprovantes recuperar gravações pendentes armazenamento local", fallback: "storage-health" },
  { tab: "backup", target: "receipts", label: "Consultar comprovantes por registro", terms: "arquivos gerenciar anexos armazenamento local" },
  { tab: "backup", target: "backup-zip", label: "Backup completo ZIP", terms: "exportar dados comprovantes arquivos manifesto" },
  { tab: "backup", target: "backup-json", label: "Exportar backup JSON", terms: "salvar meus dados cópia privada download" },
  { tab: "backup", target: "backup-csv", label: "Exportar lançamentos CSV", terms: "salvar meus dados tabela planilha download" },
  { tab: "backup", target: "backup-print", label: "Imprimir", terms: "salvar meus dados impressão papel pdf" },
  { tab: "backup", target: "backup-import", label: "Importar backup JSON ou ZIP", terms: "recuperar meus dados restaurar finly criptografado substituir legado v1" },
  { tab: "backup", target: "backup-encrypted", label: "Backup criptografado por senha", terms: "backup avançado exportar criptografia dados comprovantes" },
  { tab: "backup", target: "backup-reminder", label: "Lembrar de exportar", terms: "backup avançado histórico e lembretes lembrete exportações dias" },
  { tab: "backup", target: "backup-recovery", label: "Ponto de recuperação local", terms: "backup avançado cópia anterior substituição limpeza" },
  { tab: "backup", target: "backup-clear", label: "Limpar dados v2", terms: "zona de cuidado apagar registros lixeira excluir" },
  ...(syncEnabled ? [{ tab: "sincronizacao", target: "sync", label: "Sincronização entre aparelhos",
    terms: "conectar celular pc computador qr code código de recuperação nuvem criptografia" } satisfies Setting] : []),
  { tab: "diagnostico", target: "diagnostics-check", label: "Executar verificações", terms: "diagnóstico integridade técnica instalação APIs versão relatório" },
  { tab: "diagnostico", target: "diagnostics-report", label: "Exportar relatório JSON", terms: "diagnóstico copiar relatório técnico contagens", fallback: "diagnostics-check" },
  { tab: "diagnostico", target: "diagnostics-records", label: "Registros e comprovantes", terms: "diagnóstico contagem dados técnicos", fallback: "diagnostics-check" },
  { tab: "diagnostico", target: "diagnostics-installation", label: "Instalação e APIs", terms: "diagnóstico navegador versão recursos capacidades" },
  { tab: "sobre", target: "about", label: "Sobre o Finly", terms: "finanças pessoais armazenamento local sincronização informações aplicativo" },
];

const normalize = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");
const index = settings.map(setting => ({
  setting, label: normalize(setting.label),
  content: normalize([setting.label, setting.tab, setting.terms].join(" ")),
}));

export function searchSettings(query: string): Setting[] {
  const normalized = normalize(query.trim());
  if (!normalized) return [];
  const words = normalized.split(/\s+/);
  return index
    .filter(entry => words.every(word => entry.content.includes(word)))
    .sort((a, b) => Number(b.label.includes(normalized)) - Number(a.label.includes(normalized)))
    .map(entry => entry.setting);
}
