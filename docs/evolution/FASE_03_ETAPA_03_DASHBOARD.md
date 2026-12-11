# Finly Evolution · Fase 3 · Etapa 3.3

O botão de ajustes da Visão Geral abre o editor. O usuário pode mover, redimensionar, ocultar e adicionar widgets, desfazer e refazer ações e restaurar os nove iniciais mediante confirmação. A edição é uma prévia até **Salvar alterações**. Cancelar ou sair da página descarta o rascunho. Arraste pelo próprio card a partir de uma área sem controles. Com o card em foco, as setas movem o widget e Shift + setas alteram a largura ou a altura. [Ajustes AJ-002 e AJ-003](AJUSTES_MOVIMENTACAO_WIDGETS.md)

## Arquitetura e persistência

| Módulo | Responsabilidade |
| --- | --- |
| `dashboard/layout.ts` | Registro de 17 IDs, limites de tamanho e grade de 12 colunas. Mantém a configuração padrão e valida visibilidade, dimensões e colisões de preferências locais. Partes válidas são recuperadas individualmente. |
| `dashboard/WidgetGrid.tsx` | Grade, editor, encaixe, colisões, controles de teclado e histórico de até 40 ações. A grade resolve posições durante a interação. O histórico recebe a posição final após soltar. |
| `dashboard/WidgetGallery.tsx` | Galeria e confirmação de restauração em um diálogo com captura de foco, Escape e devolução do foco à ação de origem. |
| `dashboard/ExtraWidget.tsx`, `dashboard/readings.ts` | Widgets opcionais e leituras derivadas de calendário, notificações, projeções, faturas, recorrências, cofrinhos e lançamentos. |
| `HomeOverview.tsx`, `FinanceApp.tsx` | Reutilizam os nove cartões e o cabeçalho existentes. O arranjo CSS anterior permanece o padrão. |

A chave `finly-dashboard-v1` armazena somente IDs e coordenadas da interface. Desktop, tablet e celular mantêm posições e dimensões independentes. A visibilidade é compartilhada. Só há gravação ao salvar. Uma falha mantém a prévia editável. Backups financeiros e `finly-v2` continuam com os contratos anteriores. Novos widgets podem receber IDs e limites no registro e começar ocultos sem alterar os layouts já salvos.

A grade usa React Grid Layout 2.4.0 com a API e os tipos nativos da versão 2. O pacote declara React e React DOM ≥16.3 e foi verificado com React/React DOM 19.3.1, TypeScript 5.9.3, Vite 7.3.8 e Node.js 24.22.1. Motion 14.12.0 e Recharts 3.10.1 já estavam no projeto. A posição da grade usa um elemento externo, a mola de elevação usa um elemento interno e a oscilação usa keyframes em outro elemento. Container queries ajustam detalhes, valores e área dos gráficos. [API oficial 2.4.0](https://github.com/react-grid-layout/react-grid-layout/tree/2.4.0) · [Licenças distribuídas com o build](../../public/licenses/react-grid-layout.txt)

## Os 17 widgets

| Widget | Exibição e origem |
| --- | --- |
| Saldo projetado | Valor principal. As áreas maiores mostram a margem e o saldo dos registros. |
| Reserva protegida | Reserva de referência, ligação com os cofrinhos e ação de ajuste. |
| Gastos mensais | Total do mês em largura compacta e gráfico histórico de seis meses em larguras maiores. |
| Fatura do cartão | Valor, situação e vencimentos em aberto. A visualização maior inclui até duas compras por fatura. |
| Despesas fora do cartão | Valor do período, pagos e pendentes, com acesso a Lançamentos. |
| Entradas recebidas | Valor recebido e referências de previsão. |
| Reembolsos a receber | Valor pendente e quantidade de registros. |
| Comprometimento do orçamento | Valor e progresso calculados pela Visão Geral. |
| Atenção do mês | Itens que precisam de ação, com os atalhos existentes. |
| Próximos vencimentos | Despesas e faturas em atraso ou com vencimento nos próximos 30 dias. Abre a origem ou o Calendário. |
| Notificações | Quantidade não lida, avisos ativos e urgência, com acesso à Central. |
| Planejamentos e metas | Reserva efetivamente guardada, progresso das metas ativas e aportes previstos para o mês. |
| Assinaturas | Recorrências de despesa ou cartão categorizadas como assinatura. Mostra as ativas hoje, o previsto no mês e as próximas cobranças dos 60 dias seguintes. |
| Utilização dos cartões | Limites cadastrados e valores em aberto nas faturas. Percentual e disponível são estimativas do Finly. |
| Gastos por categoria | Principais categorias, grupo de demais categorias e despesas sem categoria. Pagamentos das faturas ficam fora da série. |
| Receitas × despesas | Receitas recebidas e despesas pagas, com o restante previsto ou em aberto. O pagamento reduz o previsto da fatura sem somar nova despesa. Transferências e reembolsos ficam fora. |
| Evolução dos saldos registrados | Variação mensal do caixa quando há registros e projeção no mês selecionado. A série não representa patrimônio líquido ou saldos de abertura. |

Os nove primeiros são visíveis por padrão. Cada widget aceita uma faixa de alturas e larguras conforme sua leitura. Em celulares, a largura é inteira e a altura é ajustável. Listas mostram até quatro itens e oferecem acesso às respectivas áreas quando aplicável. A galeria mostra metadados e ícones mesmo no modo privacidade. Nos widgets, esse modo mascara valores, omite descrições sensíveis e desmonta gráficos e indicadores proporcionais.

## Revisão Unslop

A skill local foi lida manualmente. A identidade continua sendo a de um painel de controle financeiro pessoal, com superfícies grafite discretas e verde concentrado em valores, gráficos e ações. As capturas da configuração padrão mantiveram a altura de 549,09 px e o início da grade em 196,59 px em 1366 × 768 com os mesmos registros sintéticos.

- O editor mantém o botão de ocultar no topo e o indicador de foco no corpo rolável. O controle de redimensionamento no canto tem uma área de toque maior. Os controles móveis se acomodam em linhas sem deslocamento horizontal.
- O movimento usa oscilação de ±0,24° com fases diferentes. Durante a interação, o cartão ativo para de oscilar, eleva ligeiramente e deixa a área de encaixe visível. A preferência do sistema ou do Finly desativa a oscilação e a mola.
- A primeira revisão encontrou a ação de fechar fora da área visível durante a rolagem da galeria. A lista passou a rolar internamente, com título e botão fixos. A revisão com axe encontrou um corpo de widget rolável sem acesso direto por teclado. Os corpos receberam foco com contorno visível.

[Antes em 1366 px](dashboard-evidencias/antes-1366.png) · [Padrão depois](dashboard-evidencias/padrao-1366.png) · [Personalizado](dashboard-evidencias/personalizado-1440.png) · [Galeria antes da revisão](dashboard-evidencias/galeria-antes-ajuste.png) · [Galeria revisada](dashboard-evidencias/galeria-1440.png) · [Tablet Escuro](dashboard-evidencias/editor-768-dark.png) · [Celular Claro](dashboard-evidencias/editor-390-light.png) · [Encaixe durante arraste](dashboard-evidencias/encaixe.png) · [Sequência de interação](dashboard-evidencias/interacao.mp4)

## Desempenho

| Métrica | Antes | Depois |
| --- | ---: | ---: |
| JavaScript principal minificado | 510,65 kB | 518,20 kB |
| JavaScript principal gzip | 164,53 kB | 167,03 kB |
| JavaScript solicitado para a Visão Geral padrão | 1.112.715 bytes | 1.121.317 bytes |
| Gráfico visível e fontes prontas | 814 ms | 916 ms |

Medições em Chromium com sete contextos limpos por build, fixture sintética idêntica e servidor local. A latência inclui espera do Playwright e carregamento de fontes. Os valores variam com a carga da máquina e não isolam o custo da renderização React. O aviso de tamanho do Vite permanece. A grade (188,86 kB minificados), a galeria (2,88 kB) e os widgets adicionais (28,57 kB) são carregados sob demanda. Na Visão Geral padrão, o teste confirma ausência de solicitação da grade. O arraste não regrava as preferências nem recalcula os seletores financeiros a cada frame.

## Testes

- `npm run test:quick` aprovou 28/28 scripts. `npm run test:critical` aprovou 46/46 scripts em 312,8 s, com TypeScript e build. `npm run test:static`, a infraestrutura de agentes e a verificação de publicação também passaram. O teste dirigido e a regressão dos nove cartões foram reexecutados após os últimos ajustes do editor.
- O teste dirigido de navegador cobre os três temas em 1440 × 900, 1366 × 768, 768 × 1024 e 390 × 844, arraste por mouse e toque, encaixe, redimensionamento, alternância entre total e gráfico no celular, teclado, histórico, galeria, restauração, máscara, movimento reduzido e falha de quota. A regressão compara o conteúdo de `finly-v2` byte a byte.
- O teste de leituras verifica preferências inválidas, separação entre resoluções, janela de datas, centavos, categorização de assinaturas e efeito de pagamentos nas séries.

## Limitações

A validação de interface foi feita em Chromium, com viewport móvel e toque emulados. Os layouts são locais à origem e ao perfil do navegador. O histórico de caixa omite meses sem registros e exibe projeção apenas para o mês selecionado. O painel não consulta bancos, nem inclui Porquinho ou investimentos.
