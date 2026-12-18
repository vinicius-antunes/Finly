# N2 · Configurações com página inicial por categoria

Data: 18/12/2026 · Branch: `codex/finly-evolution` · Aprovado por Vinicius ("ok N2").

## Objetivo

Clicar em Configurações abre uma página inicial com as opções agrupadas em cartões por
categoria. Cada cartão abre a sua seção, que tem "Voltar". Substitui as abas. Vale no PC
e no celular (sugestão aprovada por ele).

## O que mudou

- `src/finance/navigation.ts`: `SettingsView = SettingsTab | "inicio"`. `#/configuracoes`
  (sem seção) é a página inicial; `#/configuracoes/<secao>` continua abrindo direto a
  seção (links antigos, busca, "Novo cartão" e notificações seguem funcionando).
  Rótulo "Backup" passa a "Backup e dados".
- `src/finance/settings/SettingsHome.tsx` (novo): 8 cartões (link com ícone, nome,
  resumo e, no PC, o que tem dentro).
- `src/finance/settings/SettingsPage.tsx`: sem `tablist`; na seção, barra com "Voltar" e
  painel `role="region"` rotulado "Configurações: <seção>". Busca continua no topo.
- `src/styles.css`: estilos da página inicial e do "Voltar" (lista enxuta até 600 px);
  removidos os estilos das abas de Configurações (F3 e remaining-screens.css).
- Testes: `tests/settings_helpers.py` (`open_settings_section`) e ajustes em
  catalog_settings, settings_search, navigation_ux, notifications, diagnostics,
  pwa_update, home, finance e backup.

## Validação

| Verificação | Dados | Esperado | Resultado | Situação |
|---|---|---|---|---|
| `tests/run.py all` | Fixtures sintéticas | Sem regressão | 117/118 após ajuste de check_notifications; `check_financial_authority_browser.py` falha igual na main (anotado na F6) | Aprovado |
| `check_navigation_ux.py` | Fixtures | 8 cartões, cada seção abre, Voltar e Enter pelo teclado | ok | Aprovado |
| Prints PC 1440 e iPhone 13 | `buildSeed` | Sem rolagem lateral | ok | Aprovado |
