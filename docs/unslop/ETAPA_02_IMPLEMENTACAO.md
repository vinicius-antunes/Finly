# Finly · Etapa 2 — Refinamento da Visão Geral

**1 de dezembro de 2026 · Branch `codex/finly-unslop-experimento`**

O refinamento segue a direção aprovada na auditoria. O saldo projetado e a reserva mantêm a primeira leitura da tela. O mês em foco conecta o seletor ao gráfico, e as pendências recebem ações próprias. O Graphite Green mantém o fundo iluminado, a tipografia Plus Jakarta Sans e a organização compacta dos nove blocos. [Auditoria da Etapa 1](ETAPA_01_AUDITORIA.md) · [Unslop de Damir Sokolovsky, CC BY 4.0](../../.agents/skills/unslop/SKILL.md)

## Melhorias realizadas

| Área | Implementação |
| --- | --- |
| Contraste do gráfico | O eixo usa os tokens de texto do tema para os rótulos de 12 px. Os seis meses ficam visíveis nas larguras verificadas. O gráfico também tem indicação explícita de foco de teclado. |
| Mês em foco | A barra selecionada recebe a cor de destaque, o rótulo ganha peso e a tabela acessível sinaliza o mês com `aria-current`. As barras históricas usam um tom neutro e preservam a proporção dos valores. A atualização da geometria das barras é imediata, o que mantém o alinhamento do gráfico quando a Sidebar muda de largura. |
| Seletor global | O cabeçalho usa o seletor como obrigatório. O painel mantém **Mês atual** e as opções de ano. **Limpar** continua disponível nos campos opcionais, com regressão cobrindo o mês de uma cobrança sem período atribuído. |
| Indicadores | As ações **Abrir fatura**, **Conferir despesas**, **Conferir entradas** e **Ver reembolsos** descrevem o destino da consulta. Cada uma mantém o encaminhamento existente e o período selecionado. |
| Atenção do mês | Cada pendência ocupa uma linha clicável, com indicador de navegação à direita e separação discreta. A lista fica logo abaixo do título. O estado vazio continua exibindo **Tudo em dia**. |
| Sidebar | Em desktops a partir de 1101 px com mouse, a abertura temporária por hover ou foco usa 240 px e aproveita 24 px da margem da área principal. A posição inicial do cabeçalho desloca **156 px**, ante **228 px**. O menu fixado conserva 288 px e o drawer de toque permanece disponível nas larguras menores. |
| Cabeçalho | **Finly** identifica a aplicação na faixa superior. O H1 **Visão geral** identifica a página, com os controles de mês e de Novo lançamento no alinhamento compartilhado. |
| Superfícies e efeitos | Os cards da Visão Geral usam um raio consistente de 18 px, bordas finas e menos brilho local por hover. Os ícones dos indicadores usam o tom de texto secundário. Light Rays mantém os fallbacks para telas pequenas e para movimento reduzido. |

## Arquivos modificados

- O cabeçalho e o uso do seletor global mudaram em [FinanceApp.tsx](../../src/finance/FinanceApp.tsx).
- As ações e a lista de pendências mudaram em [HomeOverview.tsx](../../src/finance/HomeOverview.tsx).
- As cores, o foco visual e a indicação do mês mudaram em [MonthlySpendingChart.tsx](../../src/finance/MonthlySpendingChart.tsx).
- O estado de fixação é exposto ao layout por [sidebar.tsx](../../src/components/ui/sidebar.tsx).
- A largura temporária da Sidebar, as superfícies, o foco e a densidade são definidos em [styles.css](../../src/styles.css).
- Os testes de Home, widgets, seletor, cabeçalho, Sidebar, efeitos e navegação acompanham os novos textos e dimensões. [Testes](../../tests/)
- O índice de verificação aponta para as duas etapas do experimento. [README](../../README.md)

## Antes e depois

As capturas usam os builds de produção da base `a0e4bf7` e desta etapa, com os mesmos registros sintéticos da auditoria e novembro de 2026 selecionado. Tablet e celular foram emulados no Chromium. As capturas de desktop e tablet mostram a área visível, e as de celular incluem a página inteira para mostrar os cards abaixo da dobra.

![Visão Geral Graphite Green após os ajustes, em 1440 × 900](evidence/etapa-02/graphite-1440-depois.webp)

| Tema | Resolução | Antes | Depois |
| --- | --- | --- | --- |
| Graphite Green | 1440 × 900 | [Antes](evidence/etapa-02/graphite-1440-antes.webp) | [Depois](evidence/etapa-02/graphite-1440-depois.webp) |
| Graphite Green | 1366 × 768 | [Antes](evidence/etapa-02/graphite-1366-antes.webp) | [Depois](evidence/etapa-02/graphite-1366-depois.webp) |
| Graphite Green | 768 × 1024 | [Antes](evidence/etapa-02/graphite-768-antes.webp) | [Depois](evidence/etapa-02/graphite-768-depois.webp) |
| Graphite Green | 390 × 844 | [Antes](evidence/etapa-02/graphite-390-antes.webp) | [Depois](evidence/etapa-02/graphite-390-depois.webp) |
| Escuro Padrão | 1440 × 900 | [Antes](evidence/etapa-02/dark-1440-antes.webp) | [Depois](evidence/etapa-02/dark-1440-depois.webp) |
| Escuro Padrão | 1366 × 768 | [Antes](evidence/etapa-02/dark-1366-antes.webp) | [Depois](evidence/etapa-02/dark-1366-depois.webp) |
| Escuro Padrão | 768 × 1024 | [Antes](evidence/etapa-02/dark-768-antes.webp) | [Depois](evidence/etapa-02/dark-768-depois.webp) |
| Escuro Padrão | 390 × 844 | [Antes](evidence/etapa-02/dark-390-antes.webp) | [Depois](evidence/etapa-02/dark-390-depois.webp) |
| Claro | 1440 × 900 | [Antes](evidence/etapa-02/light-1440-antes.webp) | [Depois](evidence/etapa-02/light-1440-depois.webp) |
| Claro | 1366 × 768 | [Antes](evidence/etapa-02/light-1366-antes.webp) | [Depois](evidence/etapa-02/light-1366-depois.webp) |
| Claro | 768 × 1024 | [Antes](evidence/etapa-02/light-768-antes.webp) | [Depois](evidence/etapa-02/light-768-depois.webp) |
| Claro | 390 × 844 | [Antes](evidence/etapa-02/light-390-antes.webp) | [Depois](evidence/etapa-02/light-390-depois.webp) |

- Sidebar ao passar o mouse, em Graphite Green. [Antes](evidence/etapa-02/sidebar-hover-antes.webp) · [Depois](evidence/etapa-02/sidebar-hover-depois.webp)
- Seletor global aberto, em Graphite Green. [Antes](evidence/etapa-02/seletor-antes.webp) · [Depois](evidence/etapa-02/seletor-depois.webp)
- Navegação por toque em 390 × 844. [Drawer aberto](evidence/etapa-02/menu-toque-depois.webp)

## Validação

Os rótulos ficaram acima de **4,5:1** em todos os temas. A medição usou as cores computadas sobre a superfície sólida do gráfico. [Medições](evidence/etapa-02/medicoes.json)

| Tema | Eixo antes | Rótulos históricos depois | Mês em foco depois |
| --- | --- | --- | --- |
| Graphite Green | 2,73:1 | 6,00:1 | 11,77:1 |
| Escuro Padrão | 2,87:1 | 7,43:1 | 9,82:1 |
| Claro | 5,64:1 | 7,68:1 | 7,49:1 |

- **TypeScript e produção.** `npm run check`, `npm run build`, `npm run test:static` e `python3 tests/check_public_release.py` passaram. Nenhuma dependência nova foi necessária.
- **Playwright.** As 12 combinações de tema e resolução mantiveram seis rótulos visíveis, controles e gráfico dentro da largura útil. Testei troca de mês e retorno de foco com Escape em toda a matriz, tooltip e navegação pelo teclado no desktop e abertura, navegação e fechamento do drawer por toque em tablet e celular. O movimento reduzido desligou o canvas e a transição da Sidebar. [Medições](evidence/etapa-02/medicoes.json)
- **Densidade.** Com os dados da auditoria, os nove blocos ficaram acima da dobra em 1440 × 900 e 1366 × 768, com o menu recolhido. Em 1440 × 900, a distância entre o título **Atenção do mês** e a primeira ação caiu de cerca de 89 px para 10 px. [Medições](evidence/etapa-02/medicoes.json)
- **Acessibilidade.** A suíte geral executou 39 verificações axe-core e a matriz, outras 12 na Visão Geral. Ambas reportaram zero violações nas regras executadas. As pendências de contraste classificadas como inconclusivas pelo axe-core foram complementadas com medição das cores do eixo sobre a superfície sólida do gráfico. [Suíte](../../tests/check_accessibility.py) · [Medições](evidence/etapa-02/medicoes.json)
- **Integridade financeira.** Indicadores e seis valores da série coincidiram entre os builds nas 12 combinações. As interações de leitura preservaram o conteúdo de `finly-v2` e `saldoclaro-v1` byte a byte. O navegador usou perfis descartáveis, dados sintéticos e conexão restrita ao servidor local. [Fixture de origem](../../tests/fixtures/reimbursement-ledger.mjs) · [Medições](evidence/etapa-02/medicoes.json)

## Regressões e pontos pendentes

As verificações ligadas às mudanças passaram, incluindo Visão Geral, gráfico, seletor, alinhamento do cabeçalho, Sidebar e Light Rays. A suíte ampla de scripts `tests/check_*` teve **37 aprovações em 45**. Repeti as oito falhas no build e nos testes originais do commit `a0e4bf7` e obtive os mesmos resultados. A tabela registra esses pontos para acompanhamento.

| Verificação | Falha reproduzida na base |
| --- | --- |
| `check_integration.mjs` | O total recebido no cenário de reembolsos retornou 0 centavos e o teste esperava 3.000. |
| `check_integration_browser.py` | O cenário de reembolso não encontrou a ação de edição da ocorrência sintética. |
| `check_reimbursements_browser.py` | O teste aguardou o título da compra sintética depois de seguir o vínculo do cofrinho. |
| `check_entry_ui_browser.py` | A busca da compra parcelada encontrou três linhas e o teste esperava uma. |
| `check_finance_browser.py` | O teste aguardou o botão **Excluir grupo** na página de parcelas. |
| `check_entries_browser.py`, `check_navigation_ux.py`, `check_startup.py` | As verificações chamam `input_value()` no botão do seletor personalizado. |

A expansão temporária ainda desloca o conteúdo em 156 px nos desktops medidos. Mantive espaço entre o menu e os cards para que saldo, ações e gráfico continuem visíveis enquanto a Sidebar está aberta. A validação móvel foi feita por emulação. A suíte ampla permanece com os oito pontos acima.
