// N2: página inicial de Configurações. Cada categoria vira um cartão com o que tem
// dentro; ao abrir, a seção mostra "Voltar". Mesma página no PC e no celular.
import type { LucideIcon } from "lucide-react";
import { Activity, Bell, ChevronRight, Download, Info, LayoutGrid, Palette, RefreshCw, Shield, Wallet } from "lucide-react";
import { routeHref, tabLabels, tabs, type SettingsTab } from "../navigation";

const details: Record<SettingsTab, { icon: LucideIcon; summary: string; items: string }> = {
  financeiro: { icon: Wallet, summary: "Contas, cartões e referências do mês", items: "Gerenciar contas · Gerenciar cartões · Renda e reserva · Importador Inteligente" },
  categorias: { icon: LayoutGrid, summary: "Organize seus gastos e receitas", items: "Gerenciar categorias · Modalidades · Padrões por modalidade" },
  aparencia: { icon: Palette, summary: "Tema, efeitos e menu", items: "Dark Aurora, Escuro ou Claro · Efeitos de luz · Reduzir animações" },
  privacidade: { icon: Shield, summary: "Proteja seus valores na tela", items: "Modo privacidade · Armazenamento local" },
  notificacoes: { icon: Bell, summary: "Lembretes de faturas e contas", items: "Ativar notificações · Tipos de aviso · Limite do cartão · Lembrete de backup" },
  backup: { icon: Download, summary: "Exportar, importar e comprovantes", items: "Backup ZIP ou JSON · Importar backup · Comprovantes · Limpar dados" },
  sincronizacao: { icon: RefreshCw, summary: "Conecte o PC e o celular", items: "Conectar aparelho · Código de recuperação · Desconectar" },
  diagnostico: { icon: Activity, summary: "Verifique a saúde do app", items: "Executar verificações · Relatório JSON · Registros" },
  sobre: { icon: Info, summary: "Versão e informações do Finly", items: "Versão · Licença · Créditos" },
};

export function SettingsHome({ period, onOpen }: { period: string; onOpen: (tab: SettingsTab) => void }) {
  return (
    <nav className="settings-home" aria-label="Categorias de Configurações">
      {tabs.map((tab) => {
        const { icon: Icon, summary, items } = details[tab];
        return (
          <a
            key={tab}
            className="settings-home-card"
            href={routeHref("settings", period, tab)}
            aria-labelledby={`settings-home-${tab}`}
            aria-describedby={`settings-home-${tab}-summary`}
            data-settings-tab={tab}
            onClick={(e) => {
              e.preventDefault();
              onOpen(tab);
            }}
          >
            <span className="settings-home-icon" aria-hidden="true"><Icon /></span>
            <strong id={`settings-home-${tab}`}>{tabLabels[tab]}</strong>
            <small id={`settings-home-${tab}-summary`}>{summary}</small>
            <em aria-hidden="true">{items}</em>
            <ChevronRight className="settings-home-chevron" aria-hidden="true" />
          </a>
        );
      })}
    </nav>
  );
}
