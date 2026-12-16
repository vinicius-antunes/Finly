# UX · U3: estados vazios e carregamento (15/12)

Terceira etapa das correções da auditoria de UX (itens 6 e 9). Sem mudança de regra financeira nem de layout das telas com dados.

## O que mudou

| Antes | Agora |
|---|---|
| Gráfico de gastos sem despesas desenhava seis barras vazias e R$ 0,00 | Estado vazio no próprio card: "Nenhuma despesa nos últimos seis meses" |
| Modo privacidade trocava o card do gráfico por um texto solto, quebrando o grid | O card fica; só o conteúdo vira "Gráfico oculto pelo modo privacidade." |
| Planejamentos vazio: texto sem ação | Mesmo texto com o botão "Criar primeira meta", que abre o formulário |
| Porquinho e Investimentos vazios: frase em cinza | Estado vazio com título e botão "Criar primeiro porquinho" / "Criar primeiro investimento" |
| Abertura: "Carregando seus dados locais…" / "Conferindo armazenamento…" em texto solto; com IndexedDB aparecia o título "Migração para IndexedDB" durante a conferência normal | Esqueleto da Home (menu, cabeçalho e cards) com o texto só para leitor de tela. A tela de migração aparece só quando há migração a fazer ou erro |
| Gráfico, widgets, Porquinho e Investimentos carregando: texto solto | Esqueleto do painel na mesma posição |
| Laboratório abria claro antes de aplicar o tema (não carrega theme-init.js) | `main.tsx` aplica o tema salvo antes da primeira tela |

Componentes novos: `components/ui/empty.tsx` (formato do Empty do shadcn/ui: título, descrição e ação) e `components/ui/app-skeleton.tsx` (usa o `Skeleton` do shadcn/ui que já existia e não era usado). Estilos em `styles.css`, com os tokens de cada tema; animação desligada com movimento reduzido.

Arquivos: `FinanceApp.tsx`, `persistence/AuthorityRoot.tsx`, `HomeOverview.tsx`, `MonthlySpendingChart.tsx`, `planning/PlanningPage.tsx`, `porquinho/PorquinhoPage.tsx`, `investments/InvestmentsPage.tsx`, `main.tsx`.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| `check_ux_empty_states_browser.py` (novo, na crítica) | Instalação vazia; chunks do gráfico e do Porquinho atrasados 1,2 s | Esqueleto enquanto carrega; estado vazio do gráfico sem barras; privacidade mantém o card; botões de Planejamentos, Porquinho e Investimentos abrem o formulário | Conforme esperado | Executado e aprovado |
| Suíte completa (`run.py all`) | Fixtures permanentes | Todas aprovadas | 110 de 110 | Executado e aprovado |
| Repetição após aplicar o tema em `main.tsx`: `check_startup.py`, `check_stable_indexeddb_browser.py`, `check_pwa_offline_browser.py`, `check_security_browser.py`, `check_home.py`, `check_privacy_browser.py` | Fixtures permanentes | Aprovados | Aprovados | Executado e aprovado |
| Conferência visual | Build do laboratório com IndexedDB, abertura atrasada | Esqueleto no tema salvo (Dark Aurora escuro, Claro claro) | Conferido | Conferido |
